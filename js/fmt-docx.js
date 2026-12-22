/* Pillar — Word-documenten (.docx) lezen en schrijven voor Pillar Write.
   Een .docx is een zip met XML. Dit bestand bevat drie delen:
   1. het tussenmodel: het document van Write als een rij blokken (alinea's, tabellen, pagina-einden …),
      met de omzetting van en naar de html van Write. js/fmt-odt.js gebruikt hetzelfde model;
   2. lezen: stijlen, lijsten, tabellen, afbeeldingen, koppelingen, pagina-instelling, kop- en voetteksten,
      voetnoten, opmerkingen en de inhoudsopgave;
   3. schrijven: een document met echte stijlen, lijsten, velden, voetnoten en opmerkingen, dat Word en
      LibreOffice zonder herstelmelding openen.
   Zonder DOM, zodat het ook buiten de browser te testen is. */
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const X = NODE ? require('./xml.js') : root.PillarXml;
  const Z = NODE ? require('./zip.js') : root.PillarZip;
  const Pages = NODE ? require('./pages.js') : root.PillarPages;
  const { esc, tag } = X;

  /* ====================== Hulpjes ====================== */
  const round = (v, d) => {
    const f = Math.pow(10, d || 0);
    return Math.round(v * f) / f;
  };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const int = (v, fallback) => {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? n : fallback;
  };

  function styleMap(node) {
    const out = {};
    const s = node && node.attrs && node.attrs.style;
    if (!s) return out;
    for (const part of String(s).split(';')) {
      const i = part.indexOf(':');
      if (i < 0) continue;
      const k = part.slice(0, i).trim().toLowerCase();
      if (k) out[k] = part.slice(i + 1).trim();
    }
    return out;
  }
  const hasClass = (node, c) => (' ' + ((node.attrs && node.attrs.class) || '') + ' ').includes(' ' + c + ' ');

  const NAMED = {
    black: '000000', white: 'ffffff', red: 'ff0000', green: '008000', blue: '0000ff', yellow: 'ffff00', gray: '808080', grey: '808080',
    silver: 'c0c0c0', maroon: '800000', navy: '000080', purple: '800080', teal: '008080', olive: '808000', orange: 'ffa500', lime: '00ff00',
    aqua: '00ffff', cyan: '00ffff', fuchsia: 'ff00ff', magenta: 'ff00ff', pink: 'ffc0cb', brown: 'a52a2a',
  };
  const hex2 = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  /* CSS-kleur → 'rrggbb', of null bij geen (of een doorzichtige) kleur. */
  function cssColor(v) {
    if (!v) return null;
    const s = String(v).trim().toLowerCase();
    let m = /^#([0-9a-f]{3})$/.exec(s);
    if (m) return m[1].split('').map((c) => c + c).join('');
    m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(s);
    if (m) return m[2] === '00' ? null : m[1];
    m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(s);
    if (m) {
      if (m[4] != null && parseFloat(m[4]) === 0) return null;
      return hex2(+m[1]) + hex2(+m[2]) + hex2(+m[3]);
    }
    return NAMED[s] || null;
  }
  /* CSS-lengte → punten, of null. */
  function cssPt(v, em) {
    const m = /^(-?[\d.]+)\s*(pt|px|cm|mm|in|em|rem|pc)?$/.exec(String(v == null ? '' : v).trim().toLowerCase());
    if (!m) return null;
    const n = parseFloat(m[1]);
    if (!Number.isFinite(n)) return null;
    switch (m[2]) {
      case 'px': return n * 0.75;
      case 'cm': return (n * 72) / 2.54;
      case 'mm': return (n * 72) / 25.4;
      case 'in': return n * 72;
      case 'pc': return n * 12;
      case 'em': case 'rem': return n * (em || 11);
      case 'pt': return n;
      default: return n === 0 ? 0 : null;
    }
  }
  const PT_CM = 2.54 / 72;

  /* Afmetingen van een afbeelding uit de eerste bytes: { w, h } in pixels, of null. */
  function imageSize(b, type) {
    try {
      const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
      if (b[0] === 0x89 && b[1] === 0x50) return { w: v.getUint32(16), h: v.getUint32(20) };
      if (b[0] === 0x47 && b[1] === 0x49) return { w: v.getUint16(6, true), h: v.getUint16(8, true) };
      if (b[0] === 0x42 && b[1] === 0x4d) return { w: Math.abs(v.getInt32(18, true)), h: Math.abs(v.getInt32(22, true)) };
      if (b[0] === 0xff && b[1] === 0xd8) {
        let i = 2;
        while (i + 9 < b.length) {
          if (b[i] !== 0xff) {
            i++;
            continue;
          }
          const mk = b[i + 1];
          if (mk >= 0xc0 && mk <= 0xcf && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) return { w: v.getUint16(i + 7), h: v.getUint16(i + 5) };
          if (mk === 0xd8 || (mk >= 0xd0 && mk <= 0xd7) || mk === 0x01 || mk === 0xff) i += 2;
          else i += 2 + v.getUint16(i + 2);
        }
        return null;
      }
      if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57) { // RIFF … WEBP
        const kind = String.fromCharCode(b[12], b[13], b[14], b[15]);
        if (kind === 'VP8X') return { w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
        if (kind === 'VP8 ') return { w: v.getUint16(26, true) & 0x3fff, h: v.getUint16(28, true) & 0x3fff };
        if (kind === 'VP8L') {
          const n = v.getUint32(21, true);
          return { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 };
        }
      }
      if (/svg/.test(type || '') || b[0] === 0x3c) {
        const head = new TextDecoder('utf-8').decode(b.subarray(0, 4000));
        const open = /<svg\b[^>]*>/i.exec(head);
        if (!open) return null;
        const w = /\bwidth\s*=\s*["']([^"']+)/i.exec(open[0]);
        const h = /\bheight\s*=\s*["']([^"']+)/i.exec(open[0]);
        const wp = w && !/%/.test(w[1]) ? cssPt(/[a-z]/i.test(w[1]) ? w[1] : w[1] + 'px') : null;
        const hp = h && !/%/.test(h[1]) ? cssPt(/[a-z]/i.test(h[1]) ? h[1] : h[1] + 'px') : null;
        if (wp && hp) return { w: wp / 0.75, h: hp / 0.75 };
        const vb = /\bviewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(open[0]);
        if (vb) return { w: +vb[1], h: +vb[2] };
        return { w: 300, h: 150 };
      }
    } catch (e) { /* onleesbaar: geen maat */ }
    return null;
  }

  const FONT_CSS = {
    arial: 'Arial, Helvetica, sans-serif', helvetica: 'Arial, Helvetica, sans-serif', georgia: 'Georgia, serif',
    'times new roman': "'Times New Roman', Times, serif", times: "'Times New Roman', Times, serif",
    garamond: "Garamond, 'Palatino Linotype', serif", verdana: 'Verdana, Geneva, sans-serif', 'trebuchet ms': "'Trebuchet MS', sans-serif",
    tahoma: 'Tahoma, sans-serif', 'courier new': "'Courier New', Courier, monospace", courier: "'Courier New', Courier, monospace",
  };
  const MONO = /courier|consolas|mono|menlo|lucida console|source code|fixedsys|terminal/i;
  const SERIF = /times|georgia|garamond|cambria|palatino|book antiqua|baskerville|serif|liberation serif|century|minion|constantia|didot|bodoni/i;
  function fontCss(name) {
    const n = String(name || '').replace(/["';<>{}]/g, '').trim();
    if (!n) return null;
    if (FONT_CSS[n.toLowerCase()]) return FONT_CSS[n.toLowerCase()];
    const q = /[^a-z0-9-]/i.test(n) ? "'" + n + "'" : n;
    return q + (MONO.test(n) ? ', monospace' : SERIF.test(n) && !/sans/i.test(n) ? ', serif' : ', sans-serif');
  }
  const fontName = (css) => String(css || '').split(',')[0].replace(/["']/g, '').trim();

  /* ====================== Het tussenmodel ======================
     model = { title, page, hf, blocks, notes: Map(id → runs), comments, lists: { [inst]: [{ ordered, type, start }] } }
     blok  = { t: 'p', style, runs, align, lineHeight, before, after, indent, firstLine, keepNext, id, list }
             style: normal | title | subtitle | h1 … h6 | quote | code
             list:  { inst, level, ordered, type, start, cont } (cont: vervolgalinea in hetzelfde lijstpunt)
           | { t: 'table', rows: [{ cells: [{ blocks, header, colspan, rowspan, fill, width, align }] }] }
           | { t: 'pb' } | { t: 'hr' } | { t: 'toc', title, items: [{ level, text, page, id }] }
     run   = { t: 'text', text, b, i, u, s, va, color, back, font, size, href, cmt: [id] }
           | { t: 'br' } | { t: 'tab' } | { t: 'fn', id } | { t: 'img', src, w, h, pct, alt, href } */

  const BLOCK = /^(p|div|h[1-6]|blockquote|pre|ul|ol|li|table|thead|tbody|tfoot|tr|td|th|hr|section|article|header|footer|figure|figcaption|address|main|aside|nav|dl|dt|dd|center|form|fieldset)$/;
  const isBlock = (n) => typeof n !== 'string' && BLOCK.test(n.name);
  const hasBlockKids = (n) => n.kids.some(isBlock);
  const FONT_SIZES = [0, 8, 10, 12, 14, 18, 24, 36];

  /* De opmaak die een element aan zijn inhoud meegeeft. */
  function fmtOf(n, fmt) {
    const f = Object.assign({}, fmt);
    switch (n.name) {
      case 'b': case 'strong': f.b = true; break;
      case 'i': case 'em': case 'cite': case 'var': case 'dfn': f.i = true; break;
      case 'u': case 'ins': f.u = true; break;
      case 's': case 'strike': case 'del': f.s = true; break;
      case 'sup': f.va = 'sup'; break;
      case 'sub': f.va = 'sub'; break;
      case 'code': case 'tt': case 'kbd': case 'samp': f.font = 'Courier New'; break;
      case 'mark': f.back = 'ffff00'; break;
      case 'a': if (n.attrs.href) f.href = n.attrs.href; break;
      case 'font':
        if (cssColor(n.attrs.color)) f.color = cssColor(n.attrs.color);
        if (n.attrs.face) f.font = fontName(n.attrs.face);
        if (FONT_SIZES[int(n.attrs.size, 0)]) f.size = FONT_SIZES[int(n.attrs.size, 0)];
        break;
      case 'span':
        if (hasClass(n, 'cmt') && n.attrs['data-cmt']) f.cmt = (f.cmt || []).concat(n.attrs['data-cmt']);
        break;
      default:
    }
    const st = styleMap(n);
    const w = st['font-weight'];
    if (w) f.b = /^(bold|bolder)$/.test(w) || parseInt(w, 10) >= 600;
    if (st['font-style']) f.i = /italic|oblique/.test(st['font-style']);
    const deco = st['text-decoration-line'] || st['text-decoration'];
    if (deco) {
      if (/underline/.test(deco)) f.u = true;
      if (/line-through/.test(deco)) f.s = true;
      if (/^none/.test(deco)) f.u = f.s = false;
    }
    if (st.color) f.color = cssColor(st.color) || f.color;
    const bg = st['background-color'] || (st.background && st.background.split(/\s+(?![^(]*\))/)[0]);
    if (bg && !/^(td|th|table|tr)$/.test(n.name)) {
      const c = cssColor(bg);
      if (c) f.back = c;
      else if (/transparent|rgba\(.*,\s*0\)/.test(bg)) f.back = null;
    }
    if (st['font-family']) f.font = fontName(st['font-family']);
    if (st['font-size']) {
      const pt = cssPt(st['font-size'], f.size || 11);
      if (pt) f.size = round(pt, 1);
    }
    if (st['vertical-align'] === 'super') f.va = 'sup';
    if (st['vertical-align'] === 'sub') f.va = 'sub';
    if (/^pre/.test(st['white-space'] || '')) f.pre = true;
    return f;
  }

  const KEYS = ['b', 'i', 'u', 's', 'va', 'color', 'back', 'font', 'size', 'href'];
  function textRun(text, f) {
    const r = { t: 'text', text };
    for (const k of KEYS) if (f[k]) r[k] = f[k];
    if (f.cmt && f.cmt.length) r.cmt = f.cmt.slice();
    return r;
  }
  const sameFmt = (a, b) => KEYS.every((k) => (a[k] || null) === (b[k] || null)) && String(a.cmt || '') === String(b.cmt || '');

  function imageRun(n, f) {
    const st = styleMap(n);
    const r = { t: 'img', src: n.attrs.src || '', alt: n.attrs.alt || '' };
    const w = st.width || n.attrs.width;
    if (w && /%$/.test(w)) r.pct = clamp(parseFloat(w), 1, 100);
    else if (w && cssPt(/[a-z]/i.test(w) ? w : w + 'px')) r.w = cssPt(/[a-z]/i.test(w) ? w : w + 'px') / 0.75;
    const h = st.height || n.attrs.height;
    if (h && !/%|auto/.test(h) && cssPt(/[a-z]/i.test(h) ? h : h + 'px')) r.h = cssPt(/[a-z]/i.test(h) ? h : h + 'px') / 0.75;
    if (f.href) r.href = f.href;
    if (f.cmt && f.cmt.length) r.cmt = f.cmt.slice();
    return r;
  }

  function inline(kids, fmt, runs, pre) {
    for (const k of kids) {
      if (typeof k === 'string') {
        if (pre || fmt.pre) {
          const lines = k.replace(/\r\n?/g, '\n').split('\n');
          lines.forEach((line, i) => {
            if (i) runs.push({ t: 'br' });
            line.split('\t').forEach((part, j) => {
              if (j) runs.push({ t: 'tab' });
              if (part) runs.push(Object.assign(textRun(part, fmt), { pre: true }));
            });
          });
        } else {
          const text = k.replace(/[ \t\r\n\f]+/g, ' ');
          if (text) runs.push(textRun(text, fmt));
        }
        continue;
      }
      if (k.name === 'br') runs.push({ t: 'br' });
      else if (k.name === 'img') runs.push(imageRun(k, fmt));
      else if (k.name === 'sup' && hasClass(k, 'fn-ref') && k.attrs['data-fn']) runs.push({ t: 'fn', id: k.attrs['data-fn'] });
      else if (/^(script|style|template|head|title|meta|link|svg|math|select|button|input|textarea|iframe|object)$/.test(k.name)) continue;
      else if (isBlock(k)) {
        /* Een blok midden in een regel (ontstaat bij plakken): als nieuwe regel. */
        if (runs.length && runs[runs.length - 1].t !== 'br') runs.push({ t: 'br' });
        inline(k.kids, fmtOf(k, fmt), runs, pre || k.name === 'pre');
        runs.push({ t: 'br' });
      } else inline(k.kids, fmtOf(k, fmt), runs, pre);
    }
  }

  /* Witruimte zoals de browser die toont: nooit dubbel, niet aan het begin of eind van een regel. */
  function tidyRuns(runs) {
    while (runs.length && runs[runs.length - 1].t === 'br') {
      runs.pop();
      break; // één afsluitende <br> is de lege regel van de browser en telt niet mee
    }
    let lead = true;
    for (let i = 0; i < runs.length; i++) {
      const r = runs[i];
      if (r.t !== 'text') {
        lead = r.t === 'br';
        continue;
      }
      if (r.pre) {
        lead = false;
        continue;
      }
      if (lead) r.text = r.text.replace(/^ +/, '');
      if (!r.text) {
        runs.splice(i--, 1);
        continue;
      }
      lead = / $/.test(r.text);
    }
    for (let i = runs.length - 1; i >= 0; i--) {
      const r = runs[i];
      const next = runs[i + 1];
      if (r.t !== 'text' || r.pre) continue;
      if (!next || next.t === 'br') r.text = r.text.replace(/ +$/, '');
      if (!r.text) runs.splice(i, 1);
    }
    /* Buren met dezelfde opmaak worden één stuk tekst. */
    for (let i = 1; i < runs.length; i++) {
      const a = runs[i - 1];
      const b = runs[i];
      if (a.t === 'text' && b.t === 'text' && !a.pre === !b.pre && sameFmt(a, b)) {
        a.text += b.text;
        runs.splice(i--, 1);
      }
    }
    return runs;
  }

  function newPara(env, n) {
    const p = { t: 'p', style: env.style || 'normal', runs: [] };
    if (env.list) {
      p.list = { inst: env.list.inst, level: env.list.level, ordered: env.list.ordered, cont: env.list.used };
      env.list.used = true;
    }
    if (env.align) p.align = env.align;
    if (!n) return p;
    const st = styleMap(n);
    const al = (st['text-align'] || n.attrs.align || '').toLowerCase();
    if (/^(left|center|right|justify)$/.test(al)) p.align = al;
    else if (al === 'start') p.align = 'left';
    else if (al === 'end') p.align = 'right';
    const lh = st['line-height'];
    if (lh) {
      if (/^[\d.]+$/.test(lh)) p.lineHeight = parseFloat(lh);
      else if (/%$/.test(lh)) p.lineHeight = parseFloat(lh) / 100;
      else if (cssPt(lh)) p.lineHeight = round(cssPt(lh) / 11, 2);
      if (!(p.lineHeight > 0.5 && p.lineHeight < 10)) delete p.lineHeight;
    }
    const mt = cssPt(st['margin-top']);
    const mb = cssPt(st['margin-bottom']);
    const ml = cssPt(st['margin-left'] || st['padding-left']);
    const ti = cssPt(st['text-indent']);
    if (mt != null) p.before = round(mt, 1);
    if (mb != null) p.after = round(mb, 1);
    if (ml) p.indent = round(ml * PT_CM, 2);
    if (ti) p.firstLine = round(ti * PT_CM, 2);
    if (hasClass(n, 'keep-next')) p.keepNext = true;
    if (/^h[1-6]$/.test(n.name) && /^h-[a-z0-9]+$/i.test(n.attrs.id || '')) p.id = n.attrs.id;
    return p;
  }

  function collect(kids, env, out, m) {
    let pend = null;
    const flush = () => {
      if (!pend) return;
      tidyRuns(pend.runs);
      if (pend.runs.length || pend.keep) out.push(pend);
      pend = null;
    };
    for (const k of kids) {
      if (!isBlock(k)) {
        if (typeof k === 'string' && !pend && !k.trim()) continue;
        if (typeof k !== 'string' && /^(script|style|template|head|title|meta|link)$/.test(k.name)) continue;
        if (!pend) pend = Object.assign(newPara(env), { loose: true });
        if (typeof k !== 'string' && k.name === 'br' && !pend.runs.length) pend.keep = true;
        inline([k], env.fmt || {}, pend.runs, env.pre);
        continue;
      }
      flush();
      block(k, env, out, m);
    }
    flush();
  }

  function block(n, env, out, m) {
    const name = n.name;
    if (name === 'hr') {
      out.push({ t: hasClass(n, 'pb') ? 'pb' : 'hr' });
      return;
    }
    if (name === 'table') {
      out.push(tableOf(n, env, m));
      return;
    }
    if (name === 'ul' || name === 'ol') {
      if (hasClass(n, 'footnotes')) {
        for (const li of n.children('li')) {
          const runs = [];
          inline(li.kids, {}, runs, false);
          if (li.attrs['data-fn']) m.notes.set(li.attrs['data-fn'], tidyRuns(runs));
        }
        return;
      }
      listOf(n, env, out, m);
      return;
    }
    if (name === 'div' && hasClass(n, 'toc')) {
      const toc = { t: 'toc', title: 'Inhoudsopgave', items: [] };
      for (const p of n.children('p')) {
        const lvl = /\btoc-l([1-3])\b/.exec(p.attrs.class || '');
        if (hasClass(p, 'toc-title')) toc.title = p.text().trim() || toc.title;
        else if (lvl) {
          const a = p.find('a');
          const pg = p.children('span').find((s) => hasClass(s, 'toc-page')) || p.findAll('span').find((s) => hasClass(s, 'toc-page'));
          const href = a && a.attrs.href ? a.attrs.href : '';
          toc.items.push({ level: +lvl[1], text: (a ? a.text() : p.text()).replace(/\s+/g, ' ').trim(), page: pg ? pg.text().trim() : '', id: href.startsWith('#') ? href.slice(1) : '' });
        }
      }
      out.push(toc);
      return;
    }
    const fmt = fmtOf(n, env.fmt || {});
    if (name === 'pre') {
      const p = newPara(Object.assign({}, env, { style: 'code' }), n);
      inline(n.kids, fmt, p.runs, true);
      tidyRuns(p.runs);
      out.push(p);
      return;
    }
    const heading = /^h[1-6]$/.test(name);
    let style = env.style;
    if (heading) style = name;
    else if (name === 'blockquote') style = 'quote';
    else if (name === 'p' && hasClass(n, 'title')) style = 'title';
    else if (name === 'p' && hasClass(n, 'subtitle')) style = 'subtitle';
    const env2 = Object.assign({}, env, { style, fmt });
    if (!heading && hasBlockKids(n)) {
      const al = styleMap(n)['text-align'];
      if (al && /^(left|center|right|justify)$/.test(al)) env2.align = al;
      collect(n.kids, env2, out, m);
      return;
    }
    if (name === 'tr' || name === 'td' || name === 'th' || name === 'thead' || name === 'tbody' || name === 'tfoot') {
      collect(n.kids, env2, out, m); // tabelresten zonder tabel
      return;
    }
    const p = newPara(env2, n);
    inline(n.kids, fmt, p.runs, false);
    tidyRuns(p.runs);
    out.push(p);
  }

  const OL_TYPES = { a: 'a', A: 'A', i: 'i', I: 'I' };
  function listOf(n, env, out, m) {
    const level = env.list ? Math.min(8, env.list.level + 1) : 0;
    const inst = env.list ? env.list.inst : ++m.listCount;
    const ordered = n.name === 'ol';
    const defs = m.lists[inst] || (m.lists[inst] = []);
    if (!defs[level]) defs[level] = { ordered, type: OL_TYPES[n.attrs.type] || null, start: Math.max(0, int(n.attrs.start, 1)) };
    for (const li of n.children()) {
      if (li.name === 'ul' || li.name === 'ol') {
        listOf(li, Object.assign({}, env, { list: { inst, level, ordered, used: true } }), out, m);
        continue;
      }
      const lenv = Object.assign({}, env, { style: 'normal', fmt: fmtOf(li, env.fmt || {}), align: null, list: { inst, level, ordered, used: false } });
      const al = styleMap(li)['text-align'];
      if (al && /^(left|center|right|justify)$/.test(al)) lenv.align = al;
      collect(li.kids, lenv, out, m);
      if (!lenv.list.used) out.push(newPara(lenv));
    }
  }

  function tableOf(n, env, m) {
    const trs = [];
    for (const k of n.children()) {
      if (k.name === 'tr') trs.push(k);
      else if (/^(thead|tbody|tfoot)$/.test(k.name)) trs.push(...k.children('tr'));
    }
    const rows = [];
    for (const tr of trs) {
      const cells = [];
      for (const c of tr.children()) {
        if (c.name !== 'td' && c.name !== 'th') continue;
        const st = styleMap(c);
        const cell = {
          blocks: [], header: c.name === 'th', colspan: clamp(int(c.attrs.colspan, 1), 1, 63), rowspan: clamp(int(c.attrs.rowspan, 1), 1, 999),
          fill: cssColor(st['background-color'] || st.background || c.attrs.bgcolor),
        };
        const w = st.width || c.attrs.width || '';
        if (/%$/.test(w)) cell.width = clamp(parseFloat(w), 1, 100);
        const al = (st['text-align'] || c.attrs.align || '').toLowerCase();
        const cenv = { style: 'normal', fmt: fmtOf(c, c.name === 'th' ? { b: true } : {}), align: /^(center|right|justify)$/.test(al) ? al : null };
        collect(c.kids, cenv, cell.blocks, m);
        if (!cell.blocks.length) cell.blocks.push({ t: 'p', style: 'normal', runs: [] });
        cells.push(cell);
      }
      if (cells.length) rows.push({ cells });
    }
    return { t: 'table', rows };
  }

  function cleanComments(list) {
    const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
    const out = [];
    for (const c of Array.isArray(list) ? list : []) {
      if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !/^[a-z0-9]{4,40}$/i.test(c.id)) continue;
      out.push({
        id: c.id, author: str(c.author, 40), text: str(c.text, 4000), created: Number(c.created) || Date.now(), resolved: !!c.resolved,
        replies: (Array.isArray(c.replies) ? c.replies : []).filter((r) => r && typeof r === 'object')
          .map((r) => ({ author: str(r.author, 40), text: str(r.text, 4000), created: Number(r.created) || Date.now() })),
      });
    }
    return out;
  }

  /* doc.data van Write → model. */
  function fromData(data, title) {
    data = data && typeof data === 'object' ? data : {};
    const html = data.v >= 2 ? data.html : Pages.migrateHtml(data.html);
    const m = {
      title: String(title || 'Document'), page: Pages.normalizePage(data.page), hf: Pages.normalizeHf(data),
      blocks: [], notes: new Map(), comments: cleanComments(data.comments), lists: {}, listCount: 0,
    };
    collect(X.parseHtml(String(html || '')).kids, { style: 'normal', fmt: {} }, m.blocks, m);
    return m;
  }

  /* ---------- Model → html van Write ---------- */
  const escAttr = (s) => esc(s).replace(/"/g, '&quot;');
  const escText = (s) => esc(s).replace(/ {2}/g, ' \u00a0');
  const safeHref = (h) => (/^(https?:|mailto:|tel:|#)/i.test(h || '') ? h : '');

  function runHtml(r, st) {
    if (r.t === 'br') return st.pre ? '\n' : '<br>';
    if (r.t === 'tab') return st.pre ? '\t' : '<span style="white-space:pre">\t</span>';
    if (r.t === 'fn') {
      if (!st.m.notes.has(r.id) || st.noNotes) return '';
      if (!st.noteOrder.includes(r.id)) st.noteOrder.push(r.id);
      return '<sup class="fn-ref" data-fn="' + escAttr(r.id) + '">' + (st.noteOrder.indexOf(r.id) + 1) + '</sup>';
    }
    if (r.t === 'img') {
      if (!/^(data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]|https?:)/i.test(r.src || '')) return '';
      let style = '';
      if (r.pct) style = 'width:' + round(r.pct, 1) + '%';
      else if (r.w) {
        /* Een kwart, de helft of driekwart van de regel: de breedtes die Write zelf aanbiedt. */
        const frac = st.avail ? r.w / st.avail : 0;
        const snap = [0.25, 0.5, 0.75].find((f) => Math.abs(frac - f) < 0.012);
        style = frac >= 0.98 ? 'width:100%' : snap ? 'width:' + snap * 100 + '%' : 'width:' + Math.round(r.w) + 'px';
      }
      return '<img src="' + escAttr(r.src) + '" alt="' + escAttr(r.alt || '') + '"' + (style ? ' style="' + style + '"' : '') + '>';
    }
    let h = st.pre ? esc(r.text) : escText(r.text);
    if (r.va === 'sup') h = '<sup>' + h + '</sup>';
    else if (r.va === 'sub') h = '<sub>' + h + '</sub>';
    if (r.s) h = '<s>' + h + '</s>';
    if (r.u) h = '<u>' + h + '</u>';
    if (r.i) h = '<i>' + h + '</i>';
    if (r.b) h = '<b>' + h + '</b>';
    const css = [];
    if (r.color) css.push('color:#' + r.color);
    if (r.back) css.push('background-color:#' + r.back);
    if (r.font && fontCss(r.font)) css.push('font-family:' + fontCss(r.font));
    if (r.size) css.push('font-size:' + round(r.size, 1) + 'pt');
    if (css.length) h = '<span style="' + escAttr(css.join(';')) + '">' + h + '</span>';
    return h;
  }

  /* Koppelingen en opmerkingen omsluiten elk in één keer alle stukken tekst die erbij horen. */
  function runsHtml(runs, st) {
    let out = '';
    let i = 0;
    while (i < runs.length) {
      const href = safeHref(runs[i].href);
      let j = i;
      let inner = '';
      while (j < runs.length && safeHref(runs[j].href) === href) {
        const key = String(runs[j].cmt || '');
        let k = j;
        let part = '';
        while (k < runs.length && safeHref(runs[k].href) === href && String(runs[k].cmt || '') === key) part += runHtml(runs[k++], st);
        for (const id of (runs[j].cmt || []).slice().reverse()) {
          const c = st.m.comments.find((x) => x.id === id);
          if (c && part) part = '<span class="cmt' + (c.resolved ? ' resolved' : '') + '" data-cmt="' + escAttr(id) + '">' + part + '</span>';
        }
        inner += part;
        j = k;
      }
      out += href && inner ? '<a href="' + escAttr(href) + '">' + inner + '</a>' : inner;
      i = j;
    }
    return out;
  }

  function paraStyle(p, forList) {
    const css = [];
    if (p.align && p.align !== 'left') css.push('text-align:' + p.align);
    if (p.lineHeight) css.push('line-height:' + round(p.lineHeight, 2));
    if (p.before != null) css.push('margin-top:' + round(p.before, 1) + 'pt');
    if (p.after != null) css.push('margin-bottom:' + round(p.after, 1) + 'pt');
    if (!forList && p.indent) css.push('margin-left:' + round(p.indent, 2) + 'cm');
    if (!forList && p.firstLine) css.push('text-indent:' + round(p.firstLine, 2) + 'cm');
    return css.length ? ' style="' + css.join(';') + '"' : '';
  }

  function paraHtml(p, st) {
    const body = runsHtml(p.runs, st) || '<br>';
    const cls = [];
    let name = 'p';
    if (/^h[1-6]$/.test(p.style)) name = p.style;
    else if (p.style === 'quote') name = 'blockquote';
    else if (p.style === 'title' || p.style === 'subtitle') cls.push(p.style);
    if (p.keepNext && name === 'p') cls.push('keep-next');
    return '<' + name + (cls.length ? ' class="' + cls.join(' ') + '"' : '') + (p.id && name !== 'p' ? ' id="' + escAttr(p.id) + '"' : '') + paraStyle(p) + '>' + body + '</' + name + '>';
  }

  function listHtml(items, st) {
    let out = '';
    const stack = []; // { tag, inst, open: er staat een <li> open }
    const closeTop = () => {
      const top = stack.pop();
      out += (top.open ? '</li>' : '') + '</' + top.tag + '>';
    };
    for (const p of items) {
      const L = p.list.level;
      const tg = p.list.ordered ? 'ol' : 'ul';
      while (stack.length - 1 > L) closeTop();
      if (stack.length - 1 === L) {
        const top = stack[L];
        if (top.tag !== tg || top.inst !== p.list.inst) closeTop();
      }
      while (stack.length - 1 < L) {
        if (stack.length && !stack[stack.length - 1].open) {
          out += '<li>';
          stack[stack.length - 1].open = true;
        }
        const last = stack.length === L;
        let attrs = '';
        if (last && tg === 'ol') {
          if (p.list.type) attrs += ' type="' + p.list.type + '"';
          if (p.list.start != null && p.list.start !== 1) attrs += ' start="' + p.list.start + '"';
        }
        const t = last ? tg : 'ul';
        out += '<' + t + attrs + '>';
        stack.push({ tag: t, inst: p.list.inst, open: false });
      }
      const top = stack[L];
      const body = runsHtml(p.runs, st);
      if (p.list.cont && top.open) out += '<br>' + body;
      else {
        if (top.open) out += '</li>';
        out += '<li' + paraStyle(p, true) + '>' + (body || '<br>');
        top.open = true;
      }
    }
    while (stack.length) closeTop();
    return out;
  }

  function tableHtml(t, st) {
    const cols = Math.max(1, ...t.rows.map((r) => r.cells.reduce((n, c) => n + (c.colspan || 1), 0)));
    let out = '<table><tbody>';
    for (const row of t.rows) {
      out += '<tr>';
      for (const c of row.cells) {
        const name = c.header ? 'th' : 'td';
        const css = [];
        if (c.width) css.push('width:' + round(c.width, 1) + '%');
        if (c.fill) css.push('background-color:#' + c.fill);
        const plain = c.blocks.every((b) => b.t === 'p' && b.style === 'normal' && !b.list);
        const aligns = [...new Set(c.blocks.map((b) => b.align || 'left'))];
        const cst = Object.assign({}, st, { avail: st.avail ? (st.avail * (c.width || (100 * (c.colspan || 1)) / cols)) / 100 - 16 : 0 });
        let body;
        if (plain && aligns.length === 1) {
          if (aligns[0] !== 'left') css.push('text-align:' + aligns[0]);
          const hdr = c.header && c.blocks.every((b) => b.runs.every((r) => r.t !== 'text' || r.b));
          body = c.blocks.map((b) => runsHtml(hdr ? b.runs.map((r) => (r.t === 'text' ? Object.assign({}, r, { b: false }) : r)) : b.runs, cst)).join('<br>') || '<br>';
        } else body = blocksHtml(c.blocks, cst, false);
        out += '<' + name + (c.colspan > 1 ? ' colspan="' + c.colspan + '"' : '') + (c.rowspan > 1 ? ' rowspan="' + c.rowspan + '"' : '') +
          (css.length ? ' style="' + css.join(';') + '"' : '') + '>' + body + '</' + name + '>';
      }
      out += '</tr>';
    }
    return out + '</tbody></table>';
  }

  function tocHtml(t) {
    let out = '<div class="toc"><p class="toc-title">' + esc(t.title || 'Inhoudsopgave') + '</p>';
    if (!t.items.length) out += '<p class="toc-empty">Geef tekst de stijl Kop 1, Kop 2 of Kop 3; daarna verschijnen de koppen hier.</p>';
    for (const it of t.items) {
      out += '<p class="toc-l' + clamp(it.level || 1, 1, 3) + '"><a href="#' + escAttr(it.id || '') + '">' + esc(it.text) + '</a><span class="toc-page">' + esc(it.page || '') + '</span></p>';
    }
    return out + '</div>';
  }

  function blocksHtml(blocks, st, top) {
    let out = '';
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.t === 'p' && b.list) {
        let j = i;
        while (j < blocks.length && blocks[j].t === 'p' && blocks[j].list) j++;
        out += listHtml(blocks.slice(i, j), st);
        i = j - 1;
      } else if (b.t === 'p' && b.style === 'code') {
        /* Regels code staan in Word elk in een eigen alinea; in Write vormen ze samen één blok. */
        const pst = Object.assign({}, st, { pre: true });
        const lines = [];
        let j = i;
        while (j < blocks.length && blocks[j].t === 'p' && blocks[j].style === 'code' && !blocks[j].list) lines.push(runsHtml(blocks[j++].runs, pst));
        out += '<pre>' + (lines.join('\n') || '<br>') + '</pre>';
        i = j - 1;
      } else if (b.t === 'p') out += paraHtml(b, st);
      else if (b.t === 'table') out += tableHtml(b, st);
      else if (b.t === 'hr') out += '<hr>';
      else if (b.t === 'pb') out += top ? '<hr class="pb">' : '';
      else if (b.t === 'toc') out += top ? tocHtml(b) : '';
    }
    return out;
  }

  const plainText = (runs) => runs.map((r) => (r.t === 'text' ? r.text : r.t === 'br' ? '\n' : r.t === 'tab' ? ' ' : '')).join('');

  /* Maakt het model af na het lezen: koppen krijgen een id, de inhoudsopgave haar regels, en
     pagina-einden die niets doen (dubbel, aan het begin of eind) vallen weg. */
  function finish(m) {
    const heads = [];
    let seq = 0;
    const used = new Set();
    for (const b of m.blocks) {
      if (b.t !== 'p' || !/^h[1-6]$/.test(b.style)) continue;
      const text = plainText(b.runs).replace(/\s+/g, ' ').trim();
      if (!text) continue;
      if (!b.id || !/^h-[a-z0-9]+$/.test(b.id) || used.has(b.id)) {
        do b.id = 'h-d' + (++seq).toString(36);
        while (used.has(b.id));
      }
      used.add(b.id);
      heads.push({ id: b.id, level: +b.style[1], text });
    }
    for (const b of m.blocks) {
      if (b.t !== 'toc') continue;
      const cached = b.cached || b.items || [];
      const pool = cached.slice();
      b.items = Pages.tocLevels(heads).map((h) => {
        /* De regel in de opgave kan het nummer van de kop missen of juist dragen. */
        let at = pool.findIndex((c) => c.text === h.text || (c.id && c.id === h.id));
        if (at < 0) at = pool.findIndex((c) => c.text && (h.text.endsWith(' ' + c.text) || c.text.endsWith(' ' + h.text)));
        const page = at >= 0 ? pool.splice(at, 1)[0].page : '';
        return { level: h.level, text: h.text, id: h.id, page: page || '' };
      });
      delete b.cached;
    }
    const out = [];
    for (const b of m.blocks) {
      if (b.t === 'pb' && (!out.length || out[out.length - 1].t === 'pb')) continue;
      out.push(b);
    }
    while (out.length && out[out.length - 1].t === 'pb') out.pop();
    m.blocks = out;
    return m;
  }

  /* Model → doc.data van Write. */
  function toData(m) {
    const st = { m, noteOrder: [], avail: Pages.dims(m.page).cw };
    let html = blocksHtml(m.blocks, st, true);
    const last = m.blocks[m.blocks.length - 1];
    if (!last || last.t !== 'p' || last.list) html += '<p><br></p>';
    if (st.noteOrder.length) {
      html += '<ol class="footnotes">';
      for (const id of st.noteOrder) {
        const text = plainText(m.notes.get(id)).trim();
        html += '<li data-fn="' + escAttr(id) + '">' + (text ? text.split('\n').map(esc).join('<br>') : '<br>') + '</li>';
      }
      html += '</ol>';
    }
    const marked = new Set();
    const mark = (blocks) => {
      for (const b of blocks) {
        if (b.t === 'p') b.runs.forEach((r) => (r.cmt || []).forEach((id) => marked.add(id)));
        else if (b.t === 'table') b.rows.forEach((r) => r.cells.forEach((c) => mark(c.blocks)));
      }
    };
    mark(m.blocks);
    const data = { v: 2, html, page: m.page, header: m.hf.header, footer: m.hf.footer, firstPage: m.hf.firstPage };
    const comments = m.comments.filter((c) => marked.has(c.id));
    if (comments.length) data.comments = comments;
    return data;
  }

  /* De dichtstbijzijnde papiersoort en de stand, uit een breedte en hoogte in millimeter. */
  function pageFromMm(w, h, margins) {
    const land = w > h;
    const a = Math.min(w, h);
    const b = Math.max(w, h);
    let best = 'A4';
    let score = Infinity;
    for (const k of Object.keys(Pages.SIZES)) {
      const s = Pages.SIZES[k];
      const d = Math.abs(s.w - a) + Math.abs(s.h - b);
      if (d < score) {
        score = d;
        best = k;
      }
    }
    return Pages.normalizePage({ size: best, orientation: land ? 'landscape' : 'portrait', margins });
  }

  /* Eén regel kop- of voettekst → { left, center, right }: delen gescheiden door tabs. */
  function hfSplit(parts, firstTab) {
    const t = parts.map((s) => s.replace(/\s+/g, ' ').trim());
    if (t.length >= 3) return { left: t[0], center: t[1], right: t.slice(2).filter(Boolean).join(' ') };
    if (t.length === 2) return firstTab === 'right' ? { left: t[0], center: '', right: t[1] } : { left: t[0], center: t[1], right: '' };
    return { left: t[0] || '', center: '', right: '' };
  }
  function hfMerge(target, add) {
    for (const k of ['left', 'center', 'right']) {
      if (add[k]) target[k] = (target[k] ? target[k] + ' · ' : '') + add[k];
    }
    return target;
  }

  const model = {
    fromData, toData, finish, pageFromMm, hfSplit, hfMerge, plainText, tidyRuns, imageSize, cssColor, cssPt, fontCss, styleMap, hasClass,
    cleanComments, round, clamp, int, safeHref,
  };

  /* ====================== Lezen ====================== */
  const TW_MM = 25.4 / 1440;
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const HIGHLIGHT = {
    yellow: 'ffff00', green: '00ff00', cyan: '00ffff', magenta: 'ff00ff', blue: '0000ff', red: 'ff0000', darkBlue: '000080', darkCyan: '008080',
    darkGreen: '008000', darkMagenta: '800080', darkRed: '800000', darkYellow: '808000', darkGray: '808080', lightGray: 'c0c0c0', black: '000000', white: 'ffffff',
  };
  const on = (n) => !!n && !/^(0|false|off)$/i.test(n.attr('val', '1'));

  function isOle(b) {
    return b.length > 8 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
  }
  /* Een beveiligd Office-bestand is geen zip maar een OLE-container met daarin 'EncryptedPackage'. */
  function oleReason(b, what) {
    const needle = 'EncryptedPackage';
    outer: for (let i = 0; i + needle.length * 2 < b.length; i++) {
      if (b[i] !== 0x45 || b[i + 1] !== 0) continue;
      for (let k = 0; k < needle.length; k++) if (b[i + k * 2] !== needle.charCodeAt(k) || b[i + k * 2 + 1] !== 0) continue outer;
      return 'het bestand is met een wachtwoord beveiligd; open het in het programma waarmee het is gemaakt en sla het op zonder wachtwoord';
    }
    return 'dit is geen ' + what + ' maar een bestand in een ouder formaat met een verkeerde extensie';
  }

  const dirOf = (p) => p.replace(/[^/]*$/, '');
  function resolvePath(base, target) {
    if (target.startsWith('/')) return target.slice(1);
    const parts = (dirOf(base) + target).split('/');
    const out = [];
    for (const p of parts) {
      if (p === '..') out.pop();
      else if (p && p !== '.') out.push(p);
    }
    return out.join('/');
  }
  async function relsOf(zip, part) {
    const path = dirOf(part) + '_rels/' + part.slice(dirOf(part).length) + '.rels';
    const map = new Map();
    const text = zip.has(path) ? await zip.text(path) : null;
    if (!text) return map;
    for (const r of X.parse(text).children('Relationship')) {
      const ext = r.attr('TargetMode') === 'External';
      map.set(r.attr('Id'), { type: r.attr('Type') || '', external: ext, target: ext ? r.attr('Target') : resolvePath(part, r.attr('Target') || '') });
    }
    return map;
  }
  async function partXml(zip, path) {
    if (!path || !zip.has(path)) return null;
    try {
      return X.parse(await zip.text(path));
    } catch (e) {
      return null;
    }
  }

  /* Tekenopmaak uit <w:rPr>: alleen wat er werkelijk staat. */
  function rProps(rPr, theme) {
    const o = {};
    if (!rPr) return o;
    for (const k of rPr.children()) {
      switch (k.local) {
        case 'b': o.b = on(k); break;
        case 'i': o.i = on(k); break;
        case 'strike': case 'dstrike': o.s = on(k); break;
        case 'caps': o.caps = on(k); break;
        case 'vanish': o.hidden = on(k); break;
        case 'u': o.u = k.attr('val', 'single') !== 'none'; break;
        case 'color': {
          const v = k.attr('val', 'auto');
          o.color = /^[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : '';
          break;
        }
        case 'sz': if (k.num('val')) o.size = k.num('val') / 2; break;
        case 'highlight': o.back = HIGHLIGHT[k.attr('val')] || ''; break;
        case 'shd': {
          const f = k.attr('fill', 'auto');
          if (/^[0-9a-f]{6}$/i.test(f)) o.back = f.toLowerCase();
          break;
        }
        case 'vertAlign': o.va = k.attr('val') === 'superscript' ? 'sup' : k.attr('val') === 'subscript' ? 'sub' : ''; break;
        case 'rFonts': {
          const th = k.attr('asciiTheme') || k.attr('hAnsiTheme');
          const f = k.attr('ascii') || k.attr('hAnsi') || (th && theme ? theme[/major/i.test(th) ? 'major' : 'minor'] : null);
          if (f) o.font = f;
          break;
        }
        case 'rStyle': o.rStyle = k.attr('val'); break;
        default:
      }
    }
    return o;
  }

  /* Alinea-opmaak uit <w:pPr>: alleen wat er werkelijk staat. Maten in twips. */
  function pProps(pPr) {
    const o = {};
    if (!pPr) return o;
    for (const k of pPr.children()) {
      switch (k.local) {
        case 'pStyle': o.pStyle = k.attr('val'); break;
        case 'jc': {
          const v = k.attr('val');
          o.align = v === 'center' ? 'center' : v === 'right' || v === 'end' ? 'right' : v === 'both' || v === 'distribute' ? 'justify' : 'left';
          break;
        }
        case 'spacing':
          if (k.attr('before') != null) o.before = k.num('before', 0);
          if (k.attr('after') != null) o.after = k.num('after', 0);
          if (k.attr('line') != null) {
            o.line = k.num('line', 240);
            o.lineRule = k.attr('lineRule', 'auto');
          }
          break;
        case 'ind':
          if (k.attr('left') != null || k.attr('start') != null) o.left = k.num('left', k.num('start', 0));
          if (k.attr('firstLine') != null) o.first = k.num('firstLine', 0);
          if (k.attr('hanging') != null) o.first = -k.num('hanging', 0);
          break;
        case 'keepNext': o.keepNext = on(k); break;
        case 'pageBreakBefore': o.pbBefore = on(k); break;
        case 'outlineLvl': o.outline = k.num('val', 9); break;
        case 'numPr':
          if (k.child('numId')) o.numId = k.child('numId').attr('val');
          if (k.child('ilvl')) o.ilvl = k.child('ilvl').num('val', 0);
          break;
        case 'pBdr': o.bdr = k.children().map((b) => b.local).filter((l) => /^(top|bottom|left|right|between)$/.test(l)); break;
        case 'sectPr': o.sectPr = k; break;
        default:
      }
    }
    return o;
  }

  function categoryOf(name) {
    const n = String(name || '').toLowerCase().trim();
    let m;
    if (n === 'title') return 'title';
    if (n === 'subtitle') return 'subtitle';
    if ((m = /^heading (\d)$/.exec(n))) return 'h' + clamp(+m[1], 1, 6);
    if (/^(quote|intense quote|block text|quotations|block quotation)$/.test(n)) return 'quote';
    if (/^(html preformatted|preformatted text|macro text|plain text|source code|code|verbatim char|source text)$/.test(n) || /\bcode\b/.test(n)) return 'code';
    if (/^(toc|contents) heading$/.test(n)) return 'tochead';
    if ((m = /^(?:toc|contents) (\d)$/.exec(n))) return 'toc' + m[1];
    return null;
  }

  function parseStyles(node, theme) {
    const S = { byId: new Map(), dr: {}, dp: {}, defP: null, cache: new Map() };
    if (!node) return S;
    const dd = node.child('docDefaults');
    if (dd) {
      S.dr = rProps(dd.path('rPrDefault', 'rPr'), theme);
      S.dp = pProps(dd.path('pPrDefault', 'pPr'));
    }
    for (const s of node.children('style')) {
      const id = s.attr('styleId');
      if (!id) continue;
      const st = {
        id, type: s.attr('type', 'paragraph'), name: s.child('name') ? s.child('name').attr('val', '') : id,
        based: s.child('basedOn') ? s.child('basedOn').attr('val') : null, p: pProps(s.child('pPr')), r: rProps(s.child('rPr'), theme),
        firstRow: s.children('tblStylePr').some((t) => t.attr('type') === 'firstRow'),
      };
      S.byId.set(id, st);
      if (st.type === 'paragraph' && /^(1|true|on)$/.test(s.attr('default', '')) && !S.defP) S.defP = id;
    }
    return S;
  }
  /* De opmaak van een stijl met alles wat ze erft: { p, r, cat }. */
  function resolveStyle(S, id) {
    if (S.cache.has(id)) return S.cache.get(id);
    const chain = [];
    const seen = new Set();
    let cur = S.byId.get(id);
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      chain.unshift(cur);
      cur = cur.based ? S.byId.get(cur.based) : null;
    }
    const para = !chain.length || chain[0].type === 'paragraph';
    const res = { p: Object.assign({}, para ? S.dp : {}), r: Object.assign({}, para ? S.dr : {}), cat: null, firstRow: false };
    for (const st of chain) {
      Object.assign(res.p, st.p);
      Object.assign(res.r, st.r);
      res.cat = categoryOf(st.name) || res.cat;
      const deep = /^list(?: bullet| number| continue)? ([2-5])$/i.exec(String(st.name).trim());
      if (deep) res.listDepth = +deep[1] - 1;
      res.firstRow = res.firstRow || st.firstRow;
    }
    delete res.p.pStyle;
    S.cache.set(id, res);
    return res;
  }

  function parseNumbering(node) {
    const N = { abs: new Map(), nums: new Map(), counters: new Map() };
    if (!node) return N;
    const lvlOf = (l) => ({
      fmt: l.child('numFmt') ? l.child('numFmt').attr('val', 'decimal') : 'decimal', text: l.child('lvlText') ? l.child('lvlText').attr('val', '') : '',
      start: l.child('start') ? l.child('start').num('val', 1) : 1, legal: on(l.child('isLgl')),
    });
    const links = new Map();
    for (const a of node.children('abstractNum')) {
      const levels = [];
      for (const l of a.children('lvl')) levels[l.num('ilvl', 0)] = lvlOf(l);
      const abs = { levels, link: a.child('numStyleLink') ? a.child('numStyleLink').attr('val') : null };
      N.abs.set(a.attr('abstractNumId'), abs);
      if (a.child('styleLink')) links.set(a.child('styleLink').attr('val'), abs);
    }
    for (const abs of N.abs.values()) if (abs.link && links.has(abs.link) && !abs.levels.length) abs.levels = links.get(abs.link).levels;
    for (const n of node.children('num')) {
      const abs = N.abs.get(n.child('abstractNumId') ? n.child('abstractNumId').attr('val') : '');
      const levels = abs ? abs.levels.slice() : [];
      for (const o of n.children('lvlOverride')) {
        const i = o.num('ilvl', 0);
        if (o.child('lvl')) levels[i] = lvlOf(o.child('lvl'));
        if (o.child('startOverride')) levels[i] = Object.assign({}, levels[i] || { fmt: 'decimal', text: '%' + (i + 1) + '.' }, { start: o.child('startOverride').num('val', 1) });
      }
      N.nums.set(n.attr('numId'), levels);
    }
    return N;
  }
  const ROMAN = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  function numText(n, fmt) {
    if (fmt === 'lowerLetter' || fmt === 'upperLetter') {
      let s = '';
      for (let v = Math.max(1, n); v > 0; v = Math.floor((v - 1) / 26)) s = String.fromCharCode(97 + ((v - 1) % 26)) + s;
      return fmt === 'upperLetter' ? s.toUpperCase() : s;
    }
    if (fmt === 'lowerRoman' || fmt === 'upperRoman') {
      let s = '';
      let v = clamp(n, 1, 3999);
      for (const [val, sym] of ROMAN) {
        while (v >= val) {
          s += sym;
          v -= val;
        }
      }
      return fmt === 'upperRoman' ? s.toUpperCase() : s;
    }
    if (fmt === 'decimalZero') return String(n).padStart(2, '0');
    return String(n);
  }
  /* Telt een genummerde alinea mee en geeft haar nummer en het opschrift ("2.1"). */
  function countNum(N, numId, ilvl) {
    const levels = N.nums.get(numId);
    const lvl = levels && levels[ilvl];
    if (!lvl) return null;
    const c = N.counters.get(numId) || [];
    N.counters.set(numId, c);
    c[ilvl] = c[ilvl] == null ? lvl.start : c[ilvl] + 1;
    c.length = ilvl + 1;
    for (let i = 0; i < ilvl; i++) if (c[i] == null) c[i] = levels[i] ? levels[i].start : 1;
    const label = lvl.fmt === 'bullet' || lvl.fmt === 'none' ? '' : lvl.text.replace(/%(\d)/g, (mm, d) => {
      const i = +d - 1;
      const l = levels[i] || lvl;
      return c[i] == null ? '' : numText(c[i], lvl.legal && i < ilvl ? 'decimal' : l.fmt);
    });
    return { fmt: lvl.fmt, value: c[ilvl], label };
  }

  const IMG_EXT = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jpe: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp' };
  async function loadImages(zip, rels) {
    const out = new Map();
    for (const [id, r] of rels) {
      if (r.external || !/\/image$/.test(r.type)) continue;
      const ext = (/\.([a-z0-9]+)$/i.exec(r.target) || [])[1];
      const type = IMG_EXT[String(ext || '').toLowerCase()];
      if (!type || !zip.has(r.target) || zip.size(r.target) > 40e6) continue; // emf, wmf, tiff: niet te tonen
      const bytes = await zip.bytes(r.target);
      out.set(id, { src: 'data:' + type + ';base64,' + Z.toBase64(bytes), size: imageSize(bytes, type) });
    }
    return out;
  }

  const SYMBOL = { f0b7: '•', f0a7: '▪', f0d8: '➢', f0fc: '✓', f0e0: '→', f0df: '←', f06f: '○', f0a8: '◆', f076: '❖', f0b0: '°', f0d7: '×', f0b1: '±', f0a3: '≤', f0b3: '≥', f0ae: '→' };

  /* De lezer: loopt door het document en bouwt de blokken van het model. */
  function makeReader(env) {
    const { S, N, rels, images } = env;
    const normal = resolveStyle(S, S.defP || 'Normal');
    const R = {
      m: env.m, sects: [], fields: [], openCmts: [], marked: new Set(), pendingBm: [], bmHead: new Map(), toc: null, noteIds: new Set(),
      tocBlocks: [], stats: { images: 0, tracked: false, boxes: 0, drawings: 0, math: 0, endnotes: false, hfImages: false },
    };

    const fieldHref = () => {
      for (let i = R.fields.length - 1; i >= 0; i--) if (R.fields[i].href) return R.fields[i].href;
      return null;
    };
    const fieldSkips = () => R.fields.some((f) => f.phase === 'instr' || f.skip);
    function startField(instr, hf) {
      const f = { instr, phase: 'result', href: null, skip: false, token: null };
      const m = /^\s*(\w+)/.exec(instr);
      const kind = m ? m[1].toUpperCase() : '';
      if (kind === 'HYPERLINK') {
        const local = /\\l\s+"([^"]*)"/.exec(instr);
        const url = /HYPERLINK\s+"([^"]*)"/i.exec(instr) || /HYPERLINK\s+([^\s\\]+)/i.exec(instr);
        f.href = local ? '#bm:' + local[1] : url ? url[1] : null;
      } else if (kind === 'TOC') f.toc = true;
      else if (hf) {
        if (kind === 'PAGE') f.token = '{pagina}';
        else if (kind === 'NUMPAGES' || kind === 'SECTIONPAGES') f.token = '{paginas}';
        else if (/^(DATE|TIME|CREATEDATE|SAVEDATE|PRINTDATE)$/.test(kind)) f.token = '{datum}';
        else if (kind === 'TITLE' || /^DOCPROPERTY\s+"?Title/i.test(instr.trim())) f.token = '{titel}';
        if (f.token) f.skip = true;
      }
      return f;
    }

    function pushText(ctx, text, eff) {
      if (!text) return;
      if (eff.hidden) return;
      const r = { t: 'text', text: eff.caps ? text.toUpperCase() : text };
      for (const k of ['b', 'i', 'u', 's', 'va', 'color', 'back', 'font', 'size']) if (eff[k]) r[k] = eff[k];
      const href = ctx.href || fieldHref();
      if (href) r.href = href;
      if (R.openCmts.length) {
        r.cmt = R.openCmts.slice();
        r.cmt.forEach((id) => R.marked.add(id));
      }
      ctx.runs.push(r);
    }

    /* De zichtbare opmaak van een stukje tekst: wat afwijkt van de stijl waarmee Write de alinea toont. */
    function runFmt(rPr, ctx) {
      const direct = rProps(rPr, env.theme);
      const cs = direct.rStyle ? resolveStyle(S, direct.rStyle).r : {};
      const eff = Object.assign({}, ctx.base, cs, direct);
      const ref = ctx.ref;
      const linked = !!(ctx.href || fieldHref());
      const out = { hidden: eff.hidden, caps: eff.caps };
      if (eff.b && !ref.b) out.b = true;
      if (eff.i && !ref.i) out.i = true;
      if (eff.s && !ref.s) out.s = true;
      if (linked ? direct.u : eff.u && !ref.u) out.u = true;
      const color = linked ? direct.color : eff.color;
      if (color && color !== (ref.color || '') && !(color === '000000' && !ref.color)) out.color = color;
      if (eff.back) out.back = eff.back;
      if (eff.va) out.va = eff.va;
      if (eff.size && ref.size && Math.abs(eff.size - ref.size) >= 0.5 && !eff.va) out.size = eff.size;
      else if (eff.size && !ref.size && Math.abs(eff.size - 10) >= 0.5 && (direct.size || cs.size)) out.size = eff.size;
      if (eff.font && String(eff.font).toLowerCase() !== String(ref.font || '').toLowerCase()) out.font = eff.font;
      return out;
    }

    function drawing(d, ctx) {
      const ext = d.find('extent');
      const docPr = d.find('docPr');
      const pics = d.findAll('pic');
      for (const pic of pics.length ? pics : [d]) {
        const blip = pic.find('blip');
        if (!blip) continue;
        const svg = blip.find('svgBlip');
        const img = (svg && images.get(svg.attr('r:embed'))) || images.get(blip.attr('r:embed'));
        if (!img) {
          if (!ctx.hf) R.stats.images++;
          continue;
        }
        if (ctx.hf) { // kop- en voettekst zijn in Write alleen tekst
          R.stats.hfImages = true;
          continue;
        }
        const own = pics.length > 1 ? pic.path('spPr', 'xfrm', 'ext') : null;
        const size = own || ext;
        const run = { t: 'img', src: img.src, alt: docPr ? docPr.attr('descr') || docPr.attr('title') || '' : '' };
        if (size && size.num('cx')) run.w = size.num('cx') / 9525;
        else if (img.size) run.w = img.size.w;
        const href = ctx.href || fieldHref();
        if (href) run.href = href;
        ctx.runs.push(run);
      }
      const boxes = d.findAll('txbxContent');
      for (const box of boxes) blocks(box.children(), Object.assign({}, ctx.bctx, { nested: true }), ctx.after);
      if (!ctx.hf) {
        R.stats.boxes += boxes.length;
        /* Een grafiek, diagram of losse vorm zonder tekst: Write kan die niet tonen. */
        if (!boxes.length && !pics.length && !d.find('blip')) R.stats.drawings++;
      }
    }
    function pict(p, ctx) {
      for (const im of p.findAll('imagedata')) {
        const img = images.get(im.attr('r:id') || im.attr('id'));
        if (!img) {
          if (!ctx.hf) R.stats.images++;
          continue;
        }
        if (ctx.hf) {
          R.stats.hfImages = true;
          continue;
        }
        const run = { t: 'img', src: img.src, alt: im.attr('title') || '' };
        const w = /(?:^|;)\s*width:\s*([\d.]+)(pt|in|px|cm|mm)/i.exec((im.parent && im.parent.attr('style')) || '');
        if (w) run.w = cssPt(w[1] + w[2].toLowerCase()) / 0.75;
        else if (img.size) run.w = img.size.w;
        ctx.runs.push(run);
      }
      const boxes = p.findAll('txbxContent');
      for (const box of boxes) blocks(box.children(), Object.assign({}, ctx.bctx, { nested: true }), ctx.after);
      if (!ctx.hf) R.stats.boxes += boxes.length;
    }

    function runContent(r, ctx) {
      const eff = runFmt(r.child('rPr'), ctx);
      for (const k of r.children()) {
        const top = R.fields[R.fields.length - 1];
        switch (k.local) {
          case 'fldChar': {
            const type = k.attr('fldCharType');
            if (type === 'begin') R.fields.push({ instr: '', phase: 'instr' });
            else if (type === 'separate' && top && top.phase === 'instr') {
              const f = startField(top.instr, ctx.hf);
              R.fields[R.fields.length - 1] = f;
              if (f.token) ctx.runs.push({ t: 'text', text: f.token });
              if (f.toc && !R.toc && !ctx.hf) R.toc = { depth: R.fields.length, entries: [], title: null };
            } else if (type === 'end' && top) {
              if (top.phase === 'instr') {
                const f = startField(top.instr, ctx.hf);
                if (f.token) ctx.runs.push({ t: 'text', text: f.token });
              }
              R.fields.pop();
              if (R.toc && R.fields.length < R.toc.depth) R.toc.done = true;
            }
            break;
          }
          case 'instrText': if (top && top.phase === 'instr') top.instr += k.text(); break;
          case 't': if (!fieldSkips()) pushText(ctx, k.text(), eff); break;
          case 'tab': if (!fieldSkips()) ctx.runs.push({ t: 'tab' }); break;
          case 'ptab': if (!fieldSkips()) ctx.runs.push({ t: 'tab', to: k.attr('alignment', 'center') }); break; // tab naar het midden of de rechterkant
          case 'br': case 'cr': {
            if (fieldSkips()) break;
            const type = k.attr('type');
            if (type === 'page') ctx.runs.push({ t: 'pagebreak' });
            else if (type !== 'column') ctx.runs.push({ t: 'br' });
            break;
          }
          case 'noBreakHyphen': pushText(ctx, '\u2011', eff); break;
          case 'softHyphen': pushText(ctx, '\u00ad', eff); break;
          case 'sym': {
            const code = String(k.attr('char', '')).toLowerCase();
            const ch = SYMBOL[code] || (/^f0[2-7]/.test(code) && !/wingdings|webdings/i.test(k.attr('font', '')) ? String.fromCharCode(parseInt(code, 16) & 0xff) : '');
            if (ch && !fieldSkips()) pushText(ctx, ch, eff);
            break;
          }
          case 'pgNum': if (ctx.hf) ctx.runs.push({ t: 'text', text: '{pagina}' }); break;
          case 'drawing': if (!fieldSkips()) drawing(k, ctx); break;
          case 'pict': case 'object': if (!fieldSkips()) pict(k, ctx); break;
          case 'AlternateContent': {
            const pick = k.child('Choice') || k.child('Fallback');
            if (pick && !fieldSkips()) {
              for (const d of pick.children()) {
                if (d.local === 'drawing') drawing(d, ctx);
                else if (d.local === 'pict') pict(d, ctx);
              }
            }
            break;
          }
          case 'footnoteReference': case 'endnoteReference': {
            const id = (k.local === 'footnoteReference' ? 'fn' : 'en') + k.attr('id');
            if (!k.attr('customMarkFollows') && R.m.notes.has(id) && !ctx.hf && !ctx.note) {
              ctx.runs.push({ t: 'fn', id });
              if (k.local === 'endnoteReference') R.stats.endnotes = true;
            }
            break;
          }
          case 'commentReference': {
            const id = env.cmtId.get(k.attr('id'));
            if (id && !R.marked.has(id)) {
              /* Een opmerking zonder bereik hoort bij de tekst die eraan voorafgaat. */
              for (let i = ctx.runs.length - 1; i >= 0; i--) {
                if (ctx.runs[i].t !== 'text') continue;
                ctx.runs[i].cmt = (ctx.runs[i].cmt || []).concat(id);
                R.marked.add(id);
                break;
              }
            }
            break;
          }
          default:
        }
      }
    }

    function inlineKids(kids, ctx) {
      for (const k of kids) {
        switch (k.local) {
          case 'r': runContent(k, ctx); break;
          case 'hyperlink': {
            const rel = k.attr('r:id') ? rels.get(k.attr('r:id')) : null;
            const anchor = k.attr('anchor');
            const href = rel && rel.external ? rel.target + (anchor ? '#' + anchor : '') : anchor ? '#bm:' + anchor : null;
            inlineKids(k.children(), Object.assign({}, ctx, { href: href || ctx.href, runs: ctx.runs }));
            break;
          }
          case 'fldSimple': {
            const f = startField(k.attr('instr', ''), ctx.hf);
            if (f.token) ctx.runs.push({ t: 'text', text: f.token });
            else {
              R.fields.push(f);
              inlineKids(k.children(), ctx);
              R.fields.pop();
            }
            break;
          }
          case 'ins': case 'moveTo': R.stats.tracked = true; // bijgehouden wijzigingen: de nieuwe tekst geldt
          // falls through
          case 'smartTag': case 'customXml': case 'dir': case 'bdo': inlineKids(k.children(), ctx); break;
          case 'del': case 'moveFrom': R.stats.tracked = true; break;
          case 'sdt': if (k.child('sdtContent')) inlineKids(k.child('sdtContent').children(), ctx); break;
          case 'bookmarkStart': if (k.attr('name') && !/^_GoBack$/.test(k.attr('name'))) ctx.bookmarks.push(k.attr('name')); break;
          case 'commentRangeStart': {
            const id = env.cmtId.get(k.attr('id'));
            if (id && !R.openCmts.includes(id)) R.openCmts.push(id);
            break;
          }
          case 'commentRangeEnd': {
            const id = env.cmtId.get(k.attr('id'));
            R.openCmts = R.openCmts.filter((x) => x !== id);
            break;
          }
          case 'oMath': case 'oMathPara': {
            const text = k.findAll('t').map((t) => t.text()).join('');
            if (text) pushText(ctx, text, {});
            if (text && !ctx.hf) R.stats.math++;
            break;
          }
          default:
        }
      }
    }

    function cssLine(line, rule, size) {
      if (line == null) return null;
      if (rule === 'exact' || rule === 'atLeast') return round(line / 20 / (size || 11), 2);
      return round((line / 240) * 1.15, 2);
    }

    function para(pNode, bctx, out) {
      const direct = pProps(pNode.child('pPr'));
      const sid = direct.pStyle || S.defP || 'Normal';
      const st = resolveStyle(S, sid);
      const eff = Object.assign({}, st.p, direct);
      let cat = st.cat;
      if (!cat && eff.outline != null && eff.outline < 9) cat = 'h' + clamp(eff.outline + 1, 1, 6);
      const tocCat = cat && /^toc/.test(cat) ? cat : null;
      if (tocCat) cat = 'normal';
      cat = cat || 'normal';
      const ref = cat === 'normal' ? normal : st;
      const ctx = {
        runs: [], after: [], bookmarks: R.pendingBm.splice(0), base: st.r, ref: ref.r, bctx, hf: bctx.hf, note: bctx.note, href: null,
      };
      const startedInToc = !!R.toc;
      inlineKids(pNode.children(), ctx);

      /* Regels van een inhoudsopgave: bewaar de tekst en het paginanummer, Write bouwt de opgave zelf op. */
      if ((R.toc || startedInToc) && !bctx.hf && !bctx.note) {
        const toc = R.toc;
        const parts = plainText(ctx.runs.filter((r) => r.t !== 'pagebreak')).split(/\s{2,}|\u00a0{2,}/);
        const text = plainText(ctx.runs.filter((r) => r.t !== 'tab' && r.t !== 'pagebreak'));
        const tabAt = ctx.runs.map((r) => r.t).lastIndexOf('tab');
        let label = text;
        let page = '';
        if (tabAt >= 0) {
          label = plainText(ctx.runs.slice(0, tabAt));
          page = plainText(ctx.runs.slice(tabAt + 1)).trim();
        } else if (/\s\d+$/.test(text) && parts.length) {
          page = /(\d+)$/.exec(text)[1];
          label = text.replace(/\s*\d+$/, '');
        }
        label = label.replace(/\s+/g, ' ').trim();
        if (tocCat === 'tochead' || (st.cat === 'tochead')) toc.title = label || toc.title;
        else if (label) toc.entries.push({ text: label, page: /^\d+$/.test(page) ? page : '' });
        if (toc.done) {
          flushToc(out);
        }
        return;
      }

      /* Een lege alinea van hooguit een paar punten hoog is opvulling (Pillar zet die zelf na een tabel). */
      if (direct.lineRule === 'exact' && direct.line <= 200 && !ctx.runs.length && !direct.bdr && !direct.sectPr) return;

      const p = { t: 'p', style: cat, runs: [] };
      if (st.cat === 'tochead') p.tochead = true;
      if (eff.align && eff.align !== 'left') p.align = eff.align;
      const size0 = st.r.size || 11;
      const lh = cssLine(eff.line, eff.lineRule, size0);
      const lhRef = cssLine(ref.p.line, ref.p.lineRule, ref.r.size || 11);
      if (lh != null && (lhRef == null ? Math.abs(lh - 1.15) > 0.04 : Math.abs(lh - lhRef) > 0.04)) p.lineHeight = clamp(lh, 0.6, 5);
      const spaced = { before: null, after: null };
      if (Math.abs((eff.before || 0) - (ref.p.before || 0)) >= 20) spaced.before = round((eff.before || 0) / 20, 1);
      if (Math.abs((eff.after || 0) - (ref.p.after || 0)) >= 20) spaced.after = round((eff.after || 0) / 20, 1);
      if (eff.keepNext && cat === 'normal') p.keepNext = true;

      /* Nummering: een lijst, of bij een kop het nummer ervoor. */
      const numId = eff.numId;
      let listed = false;
      if (numId && numId !== '0' && !bctx.hf && !bctx.note) {
        const ilvl = clamp(eff.ilvl || 0, 0, 8);
        const c = countNum(N, numId, ilvl);
        if (c && c.fmt !== 'none') {
          if (cat === 'normal') {
            const types = { lowerLetter: 'a', upperLetter: 'A', lowerRoman: 'i', upperRoman: 'I' };
            p.list = { inst: 'n' + numId, level: ilvl, ordered: c.fmt !== 'bullet', type: types[c.fmt] || null, start: c.value, cont: false };
            /* "List Bullet 2" is in Word een eigen lijst met meer inspringing; in Write een niveau dieper. */
            const prev = out[out.length - 1];
            if (ilvl === 0 && st.listDepth && prev && prev.t === 'p' && prev.list && prev.list.level >= st.listDepth - 1) {
              p.list.level = st.listDepth;
              p.list.inst = prev.list.inst;
              p.list.start = 1;
            }
            listed = true;
          } else if (c.label && /^h\d$/.test(cat)) ctx.runs.unshift({ t: 'text', text: c.label + ' ' });
        }
      }
      /* Lijstpunten houden de afstanden van Write; alleen losse alinea's nemen die van het document over. */
      if (!listed) {
        if (spaced.before != null) p.before = spaced.before;
        if (spaced.after != null) p.after = spaced.after;
        const left = (eff.left || 0) - (ref.p.left || 0);
        const first = (eff.first || 0) - (ref.p.first || 0);
        if (Math.abs(left) >= 57 && left > 0) p.indent = round(left / 567, 2);
        if (Math.abs(first) >= 57) p.firstLine = round(first / 567, 2);
        if (p.firstLine < 0 && !(p.indent > 0)) delete p.firstLine;
      }

      /* Een lege alinea met alleen een lijn eronder is een horizontale lijn. */
      const onlyBreaks = ctx.runs.length > 0 && ctx.runs.every((r) => r.t === 'pagebreak');
      const empty = !ctx.runs.some((r) => r.t === 'text' ? r.text.trim() : r.t !== 'br');
      if (eff.pbBefore && !bctx.nested) out.push({ t: 'pb' });
      if (direct.bdr && direct.bdr.length === 1 && /^(bottom|top)$/.test(direct.bdr[0]) && empty && !bctx.hf) {
        out.push({ t: 'hr' });
      } else if (onlyBreaks) {
        if (!bctx.nested) out.push({ t: 'pb' });
      } else {
        /* Een pagina-einde midden in een alinea splitst haar in tweeën. */
        let cur = Object.assign({}, p, { runs: [] });
        for (const r of ctx.runs) {
          if (r.t === 'pagebreak') {
            if (bctx.nested) continue;
            if (cur.runs.length) out.push(cur);
            out.push({ t: 'pb' });
            cur = Object.assign({}, p, { runs: [] });
            if (cur.list) cur.list = Object.assign({}, cur.list, { cont: true });
          } else cur.runs.push(r);
        }
        if (cat === 'code') cur.runs.forEach((r) => (r.t === 'text' ? (r.pre = true) : 0));
        else tidySpaces(cur.runs);
        const split = ctx.runs.some((r) => r.t === 'pagebreak');
        /* Niets meer na het pagina-einde, of een lege alinea die alleen een sectie afsluit: geen lege regel. */
        if (cur.runs.length || !(split || (direct.sectPr && !bctx.nested))) out.push(cur);
        if (/^h\d$/.test(cat)) for (const name of ctx.bookmarks) R.bmHead.set(name, cur);
        cur.bookmarks = ctx.bookmarks;
      }
      for (const b of ctx.after) out.push(b);
      if (direct.sectPr && !bctx.nested) {
        R.sects.push(direct.sectPr);
        out.push({ t: 'sect', n: R.sects.length });
      }
    }
    /* Samenvoegen van buren met gelijke opmaak; spaties blijven zoals ze in het document staan. */
    function tidySpaces(runs) {
      for (let i = 1; i < runs.length; i++) {
        const a = runs[i - 1];
        const b = runs[i];
        if (a.t === 'text' && b.t === 'text' && sameFmt(a, b)) {
          a.text += b.text;
          runs.splice(i--, 1);
        }
      }
      const last = runs[runs.length - 1];
      if (last && last.t === 'br') runs.push({ t: 'br' }); // een regeleinde aan het eind moet zichtbaar blijven
    }

    function flushToc(out) {
      if (!R.toc) return;
      const prev = out[out.length - 1];
      let title = R.toc.title;
      if (!title && prev && prev.t === 'p' && prev.tochead) {
        title = plainText(prev.runs).trim();
        out.pop();
      }
      out.push({ t: 'toc', title: title || 'Inhoudsopgave', cached: R.toc.entries });
      R.toc = null;
    }

    function table(tbl, bctx, out) {
      const tblPr = tbl.child('tblPr');
      const grid = tbl.child('tblGrid') ? tbl.child('tblGrid').children('gridCol').map((g) => g.num('w', 0)) : [];
      const st = tblPr && tblPr.child('tblStyle') ? resolveStyle(S, tblPr.child('tblStyle').attr('val')) : null;
      const look = tblPr ? tblPr.child('tblLook') : null;
      const lookFirst = look ? (look.attr('firstRow') != null ? /^(1|true|on)$/.test(look.attr('firstRow')) : (parseInt(look.attr('val', '0'), 16) & 0x20) !== 0) : false;
      const styledHead = !!(st && st.firstRow && lookFirst);
      const rowsOf = (node) => {
        const list = [];
        for (const k of node.children()) {
          if (k.local === 'tr') list.push(k);
          else if (k.local === 'sdt' && k.child('sdtContent')) list.push(...rowsOf(k.child('sdtContent')));
          else if (k.local === 'ins' || k.local === 'customXml') list.push(...rowsOf(k));
        }
        return list;
      };
      const cellsOf = (node) => {
        const list = [];
        for (const k of node.children()) {
          if (k.local === 'tc') list.push(k);
          else if (k.local === 'sdt' && k.child('sdtContent')) list.push(...cellsOf(k.child('sdtContent')));
          else if (k.local === 'ins' || k.local === 'customXml') list.push(...cellsOf(k));
        }
        return list;
      };
      const total = grid.reduce((a, b) => a + b, 0);
      const even = grid.length > 0 && grid.every((g) => Math.abs(g - total / grid.length) <= total * 0.02);
      const rows = [];
      const above = []; // per kolom: de cel waarmee een verticale samenvoeging begon
      const trs = rowsOf(tbl);
      trs.forEach((tr, ri) => {
        const trPr = tr.child('trPr');
        const header = !!(trPr && on(trPr.child('tblHeader'))) || (ri === 0 && styledHead);
        const cells = [];
        let col = trPr && trPr.child('gridBefore') ? trPr.child('gridBefore').num('val', 0) : 0;
        if (col) cells.push({ blocks: [{ t: 'p', style: 'normal', runs: [] }], colspan: col, rowspan: 1, header: false });
        for (const tc of cellsOf(tr)) {
          const tcPr = tc.child('tcPr');
          const span = tcPr && tcPr.child('gridSpan') ? clamp(tcPr.child('gridSpan').num('val', 1), 1, 63) : 1;
          const vm = tcPr ? tcPr.child('vMerge') : null;
          if (vm && vm.attr('val', 'continue') !== 'restart' && above[col]) {
            above[col].rowspan++;
            col += span;
            continue;
          }
          const cell = { blocks: [], colspan: span, rowspan: 1, header };
          const shd = tcPr ? tcPr.child('shd') : null;
          if (shd && /^[0-9a-f]{6}$/i.test(shd.attr('fill', '')) && !/^ffffff$/i.test(shd.attr('fill'))) cell.fill = shd.attr('fill').toLowerCase();
          if (cell.fill === 'f4f2ed') { // de kleur van een kopcel in Write
            cell.header = true;
            delete cell.fill;
          }
          if (total && !even && ri === 0) {
            const w = grid.slice(col, col + span).reduce((a, b) => a + b, 0);
            if (w) cell.width = round((w / total) * 100, 1);
          }
          blocks(tc.children(), Object.assign({}, bctx, { nested: true }), cell.blocks);
          /* Elke cel sluit in Word af met een alinea; een lege na een tabel of lijst is alleen opvulling. */
          if (cell.blocks.length > 1) {
            const lastB = cell.blocks[cell.blocks.length - 1];
            if (lastB.t === 'p' && !lastB.runs.length && !lastB.list && cell.blocks[cell.blocks.length - 2].t === 'table') cell.blocks.pop();
          }
          while (cell.blocks.length > 1) {
            const lastB = cell.blocks[cell.blocks.length - 1];
            if (lastB.t === 'p' && !lastB.runs.length && !lastB.list) cell.blocks.pop();
            else break;
          }
          if (!cell.blocks.length) cell.blocks.push({ t: 'p', style: 'normal', runs: [] });
          for (let c = col; c < col + span; c++) above[c] = vm ? cell : null;
          cells.push(cell);
          col += span;
        }
        if (cells.length) rows.push({ cells });
      });
      if (rows.length) out.push({ t: 'table', rows });
    }

    function blocks(kids, bctx, out) {
      for (const k of kids) {
        switch (k.local) {
          case 'p': para(k, bctx, out); break;
          case 'tbl': table(k, bctx, out); break;
          case 'sdt': {
            const content = k.child('sdtContent');
            if (!content) break;
            const gallery = k.path('sdtPr', 'docPartObj', 'docPartGallery');
            if (gallery && /table of contents/i.test(gallery.attr('val', '')) && !bctx.nested && !R.toc) {
              /* Een inhoudsopgave in haar eigen kader: titel en regels horen bij elkaar. */
              R.toc = { depth: 0, entries: [], title: null, boxed: true };
              blocks(content.children(), bctx, out);
              if (R.toc) {
                R.toc.done = true;
                flushToc(out);
              }
            } else blocks(content.children(), bctx, out);
            break;
          }
          case 'ins': case 'moveTo': R.stats.tracked = true;
          // falls through
          case 'customXml': case 'smartTag': blocks(k.children(), bctx, out); break;
          case 'del': case 'moveFrom': R.stats.tracked = true; break;
          case 'AlternateContent': {
            const pick = k.child('Choice') || k.child('Fallback');
            if (pick) blocks(pick.children(), bctx, out);
            break;
          }
          case 'bookmarkStart': if (k.attr('name')) R.pendingBm.push(k.attr('name')); break;
          case 'sectPr': R.sects.push(k); break;
          default:
        }
      }
    }

    return { R, blocks, flushToc };
  }

  /* Kop- of voettekst uit een eigen onderdeel van het bestand → { left, center, right }. */
  function readHf(node, reader) {
    const res = { left: '', center: '', right: '' };
    if (!node) return res;
    const paraParts = (p) => {
      const out = [];
      reader.blocks([p], { hf: true, nested: true }, out);
      const b = out.find((x) => x.t === 'p');
      if (!b) return null;
      const parts = [''];
      let to = null;
      for (const r of b.runs) {
        if (r.t === 'tab') {
          parts.push('');
          to = to || r.to || 'tab';
        } else if (r.t === 'text') parts[parts.length - 1] += r.text;
        else if (r.t === 'br') parts[parts.length - 1] += ' ';
      }
      return { parts, align: b.align || 'left', to: to && to !== 'tab' ? to : null };
    };
    const walk = (kids) => {
      for (const k of kids) {
        if (k.local === 'p') {
          const got = paraParts(k);
          if (!got || !got.parts.some((s) => s.trim())) continue;
          const tabs = k.path('pPr', 'tabs');
          const firstTab = tabs ? (tabs.children('tab').filter((t) => t.attr('val') !== 'clear')[0] || { attr: () => 'center' }).attr('val') : 'center';
          if (got.parts.length === 1) hfMerge(res, { [got.align === 'center' ? 'center' : got.align === 'right' ? 'right' : 'left']: got.parts[0].replace(/\s+/g, ' ').trim() });
          else hfMerge(res, hfSplit(got.parts, got.to || firstTab));
        } else if (k.local === 'tbl') {
          for (const tr of k.children('tr')) {
            const cells = tr.children('tc').map((tc) => tc.findAll('p').map((p) => {
              const got = paraParts(p);
              return got ? got.parts.join(' ') : '';
            }).join(' ').replace(/\s+/g, ' ').trim());
            if (cells.length === 1) hfMerge(res, { left: cells[0] });
            else if (cells.length === 2) hfMerge(res, { left: cells[0], right: cells[1] });
            else if (cells.length >= 3) hfMerge(res, { left: cells[0], center: cells[1], right: cells.slice(2).join(' ') });
          }
        } else if (k.local === 'sdt' && k.child('sdtContent')) walk(k.child('sdtContent').children());
      }
    };
    walk(node.children());
    return res;
  }

  async function read(bytes, info) {
    if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
    if (isOle(bytes)) throw new Error(oleReason(bytes, 'Word-document (.docx)'));
    let zip;
    try {
      zip = await Z.read(bytes);
    } catch (e) {
      throw new Error('dit is geen Word-document (.docx) of het bestand is beschadigd');
    }
    const top = await relsOf(zip, '');
    let main = [...top.values()].find((r) => /\/officeDocument$/.test(r.type));
    main = main ? main.target : 'word/document.xml';
    if (!zip.has(main)) {
      if (zip.has('content.xml') && zip.has('mimetype')) throw new Error('dit is een OpenDocument-bestand met de extensie van Word; geef het de extensie .odt');
      throw new Error('dit is geen Word-document (.docx)');
    }
    let doc;
    try {
      doc = X.parse(await zip.text(main));
    } catch (e) {
      throw new Error('het document is beschadigd');
    }
    const body = doc.child('body');
    if (!body) throw new Error('het document is beschadigd');
    const rels = await relsOf(zip, main);
    const byType = (re) => {
      const r = [...rels.values()].find((x) => re.test(x.type) && !x.external);
      return r ? r.target : null;
    };
    const themeXml = await partXml(zip, byType(/\/theme$/));
    let theme = null;
    if (themeXml) {
      const fs = themeXml.find('fontScheme');
      const face = (n) => (fs && fs.path(n, 'latin') ? fs.path(n, 'latin').attr('typeface') : null);
      theme = { major: face('majorFont'), minor: face('minorFont') };
    }
    const S = parseStyles(await partXml(zip, byType(/\/styles$/)), theme);
    const N = parseNumbering(await partXml(zip, byType(/\/numbering$/)));
    const images = await loadImages(zip, rels);

    const m = { title: info && info.title, page: null, hf: null, blocks: [], notes: new Map(), comments: [], lists: {}, listCount: 0 };

    /* Opmerkingen, met antwoorden en "opgelost" uit commentsExtended. */
    const cmtId = new Map();
    const cmtXml = await partXml(zip, byType(/\/comments$/));
    if (cmtXml) {
      const exXml = await partXml(zip, byType(/\/commentsExtended$/));
      const ex = new Map();
      if (exXml) for (const e of exXml.children('commentEx')) ex.set(e.attr('paraId'), { parent: e.attr('paraIdParent'), done: /^(1|true)$/.test(e.attr('done', '0')) });
      const list = [];
      for (const c of cmtXml.children('comment')) {
        const paras = c.findAll('p');
        const text = paras.map((p) => p.findAll('r').map((r) => r.children().map((k) => (k.local === 't' ? k.text() : k.local === 'br' || k.local === 'cr' ? '\n' : k.local === 'tab' ? ' ' : '')).join('')).join('')).join('\n').trim();
        const paraIds = paras.map((p) => p.attr('paraId')).filter(Boolean);
        const meta = paraIds.map((id) => ex.get(id)).find(Boolean) || {};
        list.push({
          wid: c.attr('id'), paraIds, parent: meta.parent || null, done: !!meta.done,
          author: (c.attr('author') || '').slice(0, 40), text: text.slice(0, 4000), created: Date.parse(c.attr('date') || '') || Date.now(),
        });
      }
      const rootOf = (c) => {
        let cur = c;
        for (let i = 0; i < 20 && cur.parent; i++) {
          const up = list.find((x) => x.paraIds.includes(cur.parent));
          if (!up || up === cur) break;
          cur = up;
        }
        return cur;
      };
      for (const c of list) {
        const rt = rootOf(c);
        if (rt === c) {
          c.out = { id: 'dcm' + String(m.comments.length + 1).padStart(3, '0'), author: c.author, text: c.text, created: c.created, resolved: c.done, replies: [] };
          m.comments.push(c.out);
          cmtId.set(c.wid, c.out.id);
        }
      }
      for (const c of list) {
        const rt = rootOf(c);
        if (rt !== c && rt.out) rt.out.replies.push({ author: c.author, text: c.text, created: c.created });
      }
    }

    const reader = makeReader({ S, N, rels, images, theme, m, cmtId });

    /* Voetnoten en eindnoten worden de noten van Write. */
    for (const [re, tagName, prefix] of [[/\/footnotes$/, 'footnote', 'fn'], [/\/endnotes$/, 'endnote', 'en']]) {
      const xml = await partXml(zip, byType(re));
      if (!xml) continue;
      for (const n of xml.children(tagName)) {
        if (/separator|continuationNotice/i.test(n.attr('type', ''))) continue;
        const out = [];
        reader.blocks(n.children(), { note: true, nested: true }, out);
        const runs = [];
        for (const b of out) {
          if (b.t !== 'p') continue;
          if (runs.length) runs.push({ t: 'br' });
          for (const r of b.runs) if (r.t === 'text' || r.t === 'br') runs.push(r.t === 'br' ? r : { t: 'text', text: r.text });
        }
        m.notes.set(prefix + n.attr('id'), runs);
      }
    }

    reader.blocks(body.children(), {}, m.blocks);
    if (reader.R.toc) {
      reader.R.toc.done = true;
      reader.flushToc(m.blocks);
    }

    /* Sectie-einden: de soort staat bij de sectie die erop volgt. */
    const sects = reader.R.sects;
    m.blocks = m.blocks.flatMap((b) => {
      if (b.t !== 'sect') return [b];
      const next = sects[b.n];
      const type = next && next.child('type') ? next.child('type').attr('val') : 'nextPage';
      return type === 'continuous' ? [] : [{ t: 'pb' }];
    });

    /* Pagina-instelling en kop- en voettekst van de eerste sectie (die van pagina 1). */
    const sect = sects[0];
    const setup = (x) => {
      const sz = x.child('pgSz');
      const mar = x.child('pgMar');
      return [sz && sz.attr('w'), sz && sz.attr('h'), mar && mar.attr('top'), mar && mar.attr('right'), mar && mar.attr('bottom'), mar && mar.attr('left')].join('/');
    };
    const differs = sects.some((x) => setup(x) !== setup(sect) || (x !== sect && (x.child('headerReference') || x.child('footerReference'))));
    let margins;
    let wmm = 210;
    let hmm = 297;
    const hf = { header: null, footer: null, firstPage: { different: false, header: null, footer: null } };
    if (sect) {
      const sz = sect.child('pgSz');
      if (sz && sz.num('w') && sz.num('h')) {
        wmm = sz.num('w') * TW_MM;
        hmm = sz.num('h') * TW_MM;
      }
      const mar = sect.child('pgMar');
      if (mar) {
        margins = {};
        for (const k of ['top', 'right', 'bottom', 'left']) margins[k] = round(Math.abs(mar.num(k, 1440)) * TW_MM, 1);
      }
      const titlePg = on(sect.child('titlePg'));
      for (const refNode of sect.children()) {
        if (refNode.local !== 'headerReference' && refNode.local !== 'footerReference') continue;
        const rel = rels.get(refNode.attr('r:id'));
        const type = refNode.attr('type', 'default');
        if (!rel || (type !== 'default' && !(type === 'first' && titlePg))) continue;
        const xml = await partXml(zip, rel.target);
        const partRels = await relsOf(zip, rel.target);
        const hr = makeReader({ S, N, rels: partRels, images: new Map(), theme, m: { notes: new Map(), comments: [] }, cmtId: new Map() });
        const val = readHf(xml, hr);
        const key = refNode.local === 'headerReference' ? 'header' : 'footer';
        if (type === 'first') hf.firstPage[key] = val;
        else hf[key] = val;
      }
      if (titlePg) hf.firstPage.different = true;
    }
    m.page = pageFromMm(wmm, hmm, margins);
    m.hf = Pages.normalizeHf(hf);

    /* Koppelingen naar een bladwijzer werken in Write alleen naar een kop. Een bladwijzer die Pillar
       zelf schreef (h_…) geeft de kop haar oude id terug. */
    const bm = reader.R.bmHead;
    for (const [name, p] of bm) {
      const own = /^h_([a-z0-9]+)$/.exec(name);
      if (own && !p.id) p.id = 'h-' + own[1];
    }
    finish(m);
    const fixLinks = (list) => {
      for (const b of list) {
        if (b.t === 'table') b.rows.forEach((r) => r.cells.forEach((c) => fixLinks(c.blocks)));
        if (b.t !== 'p') continue;
        for (const r of b.runs) {
          if (!r.href || !r.href.startsWith('#bm:')) continue;
          const target = bm.get(r.href.slice(4));
          if (target && target.id) r.href = '#' + target.id;
          else delete r.href;
        }
        delete b.bookmarks;
        delete b.tochead;
      }
    };
    fixLinks(m.blocks);

    /* Wat de gebruiker moet weten over wat anders is dan in het bestand. */
    if (info) {
      const st = reader.R.stats;
      const n = (count, one, many) => (count === 1 ? '1 ' + one : count + ' ' + many);
      const notes = [];
      if (st.tracked) notes.push('bijgehouden wijzigingen zijn doorgevoerd: ingevoegde tekst staat erin, verwijderde tekst niet');
      if (st.images) notes.push(n(st.images, 'afbeelding in een formaat dat Pillar niet kent is overgeslagen', 'afbeeldingen in een formaat dat Pillar niet kent zijn overgeslagen'));
      if (st.drawings) notes.push(n(st.drawings, 'grafiek of tekening is overgeslagen', 'grafieken of tekeningen zijn overgeslagen'));
      if (differs) notes.push('het document heeft secties met een eigen pagina-instelling; die van de eerste sectie geldt nu voor het hele document');
      if (st.hfImages) notes.push('afbeeldingen in de kop- of voettekst zijn weggelaten');
      if (st.boxes) notes.push(n(st.boxes, 'tekstvak staat als gewone alinea in de tekst', 'tekstvakken staan als gewone alinea\'s in de tekst'));
      if (st.endnotes) notes.push('eindnoten zijn voetnoten geworden');
      if (st.math) notes.push(n(st.math, 'formule is als platte tekst overgenomen', 'formules zijn als platte tekst overgenomen'));
      if (notes.length) info.notes = (Array.isArray(info.notes) ? info.notes : []).concat(notes);
    }
    return toData(m);
  }

  const api = { model, read, write: null, isOle, oleReason, relsOf, resolvePath };
  /* ====================== Schrijven ====================== */
  const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const ROOT_NS = ' xmlns:w="' + W_NS + '" xmlns:r="' + REL + '"' +
    ' xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"' +
    ' xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"' +
    ' xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" mc:Ignorable="w14"';
  const CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
  const tw = (pt) => Math.round(pt * 20);
  const mmTw = (mm) => Math.round(mm / TW_MM);
  const cmTw = (cm) => Math.round(cm * 567);
  /* Write rekent de regelafstand als veelvoud van de lettergrootte; Word als veelvoud van de regelhoogte
     van het lettertype (bij Arial 1,15 keer de lettergrootte). */
  const wordLine = (lh) => Math.round((lh / 1.15) * 240);
  const UP = (c) => String(c).toUpperCase();
  const STYLE_ID = { title: 'Title', subtitle: 'Subtitle', h1: 'Heading1', h2: 'Heading2', h3: 'Heading3', h4: 'Heading4', h5: 'Heading5', h6: 'Heading6', quote: 'Quote', code: 'HTMLPreformatted' };
  const LIST_IND = 520; // 26 pt per niveau, zoals in Write
  const TINY = '<w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr>';
  const BREAK_P = '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>' + TINY + '</w:pPr><w:r>' + TINY + '<w:br w:type="page"/></w:r></w:p>';
  const GAP_P = '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="160" w:lineRule="exact"/>' + TINY + '</w:pPr></w:p>';
  const HR_P = '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="B9B5AA"/></w:pBdr><w:spacing w:before="100" w:after="160" w:line="20" w:lineRule="exact"/>' + TINY + '</w:pPr></w:p>';

  function stylesXml() {
    const rpr = (o) => (o.font ? '<w:rFonts w:ascii="' + o.font + '" w:hAnsi="' + o.font + '" w:cs="' + o.font + '"/>' : '') +
      (o.b ? '<w:b/><w:bCs/>' : '') + (o.i ? '<w:i/><w:iCs/>' : '') + (o.color ? '<w:color w:val="' + o.color + '"/>' : '') +
      (o.size ? '<w:sz w:val="' + o.size * 2 + '"/><w:szCs w:val="' + o.size * 2 + '"/>' : '') + (o.u ? '<w:u w:val="single"/>' : '') + (o.va ? '<w:vertAlign w:val="' + o.va + '"/>' : '');
    const ps = (id, name, o) => '<w:style w:type="paragraph"' + (o.def ? ' w:default="1"' : '') + ' w:styleId="' + id + '"><w:name w:val="' + name + '"/>' +
      (o.def ? '' : '<w:basedOn w:val="' + (o.based || 'Normal') + '"/>') + (o.next ? '<w:next w:val="' + o.next + '"/>' : '') +
      (o.prio != null ? '<w:uiPriority w:val="' + o.prio + '"/>' : '') + (o.hide ? '<w:unhideWhenUsed/>' : '') + '<w:qFormat/>' +
      '<w:pPr>' + (o.keep ? '<w:keepNext/><w:keepLines/>' : '') + (o.pPrPre || '') +
      (o.before != null || o.after != null || o.line ? '<w:spacing' + (o.before != null ? ' w:before="' + o.before + '"' : '') + (o.after != null ? ' w:after="' + o.after + '"' : '') +
        (o.line ? ' w:line="' + o.line + '" w:lineRule="auto"' : '') + '/>' : '') +
      (o.ind || '') + (o.contextual ? '<w:contextualSpacing/>' : '') + (o.outline != null ? '<w:outlineLvl w:val="' + o.outline + '"/>' : '') + '</w:pPr>' +
      '<w:rPr>' + rpr(o) + '</w:rPr></w:style>';
    const cs = (id, name, o) => '<w:style w:type="character" w:styleId="' + id + '"><w:name w:val="' + name + '"/><w:basedOn w:val="DefaultParagraphFont"/>' +
      (o.prio != null ? '<w:uiPriority w:val="' + o.prio + '"/>' : '') + '<w:unhideWhenUsed/><w:rPr>' + rpr(o) + '</w:rPr></w:style>';
    const head = (n, o) => ps('Heading' + n, 'heading ' + n, Object.assign({ next: 'Normal', prio: 9, keep: true, outline: n - 1, b: true }, o));
    const bdr = (side, sz, space, color) => '<w:' + side + ' w:val="single" w:sz="' + sz + '" w:space="' + space + '" w:color="' + color + '"/>';
    return X.DECL + '<w:styles xmlns:w="' + W_NS + '">' +
      '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/>' +
      '<w:lang w:val="nl-NL" w:eastAsia="nl-NL" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>' +
      '<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="' + wordLine(1.5) + '" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
      ps('Normal', 'Normal', { def: true }) +
      '<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/><w:unhideWhenUsed/></w:style>' +
      '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/>' +
      '<w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
      '<w:style w:type="numbering" w:default="1" w:styleId="NoList"><w:name w:val="No List"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/></w:style>' +
      ps('Title', 'Title', { next: 'Normal', prio: 10, size: 26, b: true, after: 200, line: wordLine(1.2) }) +
      ps('Subtitle', 'Subtitle', { next: 'Normal', prio: 11, size: 14, color: '666666', after: 240, line: wordLine(1.3) }) +
      head(1, { size: 18, before: 320, after: 120, line: wordLine(1.25) }) +
      head(2, { size: 14, before: 280, after: 80, line: wordLine(1.3) }) +
      head(3, { size: 12, color: '444444', before: 240, after: 80, line: wordLine(1.3) }) +
      head(4, { size: 11, i: true, color: '444444', before: 200, after: 80, line: wordLine(1.3) }) +
      head(5, { size: 11, i: true, color: '444444', before: 200, after: 80, line: wordLine(1.3) }) +
      head(6, { size: 11, i: true, color: '444444', before: 200, after: 80, line: wordLine(1.3) }) +
      ps('Quote', 'Quote', { next: 'Normal', prio: 29, i: true, color: '444444', before: 160, after: 160, pPrPre: '<w:pBdr>' + bdr('left', 18, 9, 'C9C5BA') + '</w:pBdr>', ind: '<w:ind w:left="240"/>' }) +
      ps('HTMLPreformatted', 'HTML Preformatted', {
        prio: 99, font: 'Courier New', size: 10, after: 160, line: 300,
        pPrPre: '<w:pBdr>' + bdr('top', 4, 8, 'F4F2ED') + bdr('left', 4, 10, 'F4F2ED') + bdr('bottom', 4, 8, 'F4F2ED') + bdr('right', 4, 10, 'F4F2ED') + '</w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F4F2ED"/>',
        ind: '<w:ind w:left="200" w:right="200"/>',
      }) +
      ps('ListParagraph', 'List Paragraph', { prio: 34, after: 40 }) +
      ps('Header', 'header', { prio: 99, size: 9, color: '555555', after: 0, line: 240, hide: true }) +
      ps('Footer', 'footer', { prio: 99, size: 9, color: '555555', after: 0, line: 240, hide: true }) +
      ps('FootnoteText', 'footnote text', { prio: 99, size: 9, after: 40, line: 264, hide: true }) +
      ps('CommentText', 'annotation text', { prio: 99, size: 10, after: 0, line: 240, hide: true }) +
      ps('TOCHeading', 'TOC Heading', { next: 'Normal', prio: 39, size: 14, b: true, after: 120, line: wordLine(1.3), hide: true }) +
      ps('TOC1', 'toc 1', { next: 'Normal', prio: 39, after: 60, hide: true }) +
      ps('TOC2', 'toc 2', { next: 'Normal', prio: 39, after: 60, ind: '<w:ind w:left="320"/>', hide: true }) +
      ps('TOC3', 'toc 3', { next: 'Normal', prio: 39, after: 60, ind: '<w:ind w:left="640"/>', hide: true }) +
      cs('Hyperlink', 'Hyperlink', { prio: 99, color: '2B5FC7', u: true }) +
      cs('FootnoteReference', 'footnote reference', { prio: 99, color: '2B5FC7', va: 'superscript' }) +
      cs('CommentReference', 'annotation reference', { prio: 99, size: 8 }) +
      '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:uiPriority w:val="39"/>' +
      '<w:tblPr><w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => bdr(s, 6, 0, '9A968C')).join('') + '</w:tblBorders></w:tblPr></w:style>' +
      '</w:styles>';
  }

  function numberingXml(m, numIds) {
    const bullets = ['\u2022', '\u25E6', '\u25AA'];
    const fmtOfType = { a: 'lowerLetter', A: 'upperLetter', i: 'lowerRoman', I: 'upperRoman' };
    let abs = '';
    let nums = '';
    for (const [inst, id] of numIds) {
      const defs = m.lists[inst] || [];
      let lvls = '';
      let prev = defs.find(Boolean) || { ordered: false };
      for (let l = 0; l < 9; l++) {
        const d = defs[l] || prev;
        prev = d;
        const fmt = d.ordered ? fmtOfType[d.type] || (l % 3 === 1 && !defs[l] ? 'lowerLetter' : 'decimal') : 'bullet';
        lvls += '<w:lvl w:ilvl="' + l + '"><w:start w:val="' + (d.ordered && defs[l] ? d.start || 1 : 1) + '"/><w:numFmt w:val="' + fmt + '"/>' +
          '<w:lvlText w:val="' + (d.ordered ? '%' + (l + 1) + '.' : bullets[l % 3]) + '"/><w:lvlJc w:val="left"/>' +
          '<w:pPr><w:ind w:left="' + LIST_IND * (l + 1) + '" w:hanging="' + (d.ordered ? 360 : 280) + '"/></w:pPr>' +
          (d.ordered ? '' : '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:hint="default"/></w:rPr>') + '</w:lvl>';
      }
      abs += '<w:abstractNum w:abstractNumId="' + id + '"><w:multiLevelType w:val="hybridMultilevel"/>' + lvls + '</w:abstractNum>';
      nums += '<w:num w:numId="' + id + '"><w:abstractNumId w:val="' + id + '"/></w:num>';
    }
    return X.DECL + '<w:numbering xmlns:w="' + W_NS + '">' + abs + nums + '</w:numbering>';
  }

  function textXml(text) {
    let out = '';
    for (const part of String(text).split(/(\t|\n)/)) {
      if (part === '\t') out += '<w:tab/>';
      else if (part === '\n') out += '<w:br/>';
      else if (part) out += '<w:t xml:space="preserve">' + esc(part) + '</w:t>';
    }
    return out;
  }
  function rPrXml(r, link, base) {
    let s = link ? '<w:rStyle w:val="Hyperlink"/>' : '';
    if (r.font) s += '<w:rFonts w:ascii="' + X.attr(r.font) + '" w:hAnsi="' + X.attr(r.font) + '" w:cs="' + X.attr(r.font) + '"/>';
    if (r.b) s += '<w:b/><w:bCs/>';
    if (r.i) s += '<w:i/><w:iCs/>';
    if (r.s) s += '<w:strike/>';
    if (r.color) s += '<w:color w:val="' + UP(r.color) + '"/>';
    if (r.size) s += '<w:sz w:val="' + Math.round(r.size * 2) + '"/><w:szCs w:val="' + Math.round(r.size * 2) + '"/>';
    if (r.u) s += '<w:u w:val="single"/>';
    if (r.back) s += '<w:shd w:val="clear" w:color="auto" w:fill="' + UP(r.back) + '"/>';
    if (r.va) s += '<w:vertAlign w:val="' + (r.va === 'sup' ? 'superscript' : 'subscript') + '"/>';
    return s || base ? '<w:rPr>' + (base || '') + s + '</w:rPr>' : '';
  }

  /* Afbeeldingen die Word niet kent (webp, svg) worden in de browser eerst een png. */
  async function rasterize(src, size) {
    if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
    try {
      const img = new Image();
      await new Promise((ok, fail) => {
        img.onload = ok;
        img.onerror = fail;
        img.src = src;
      });
      const w = img.naturalWidth || (size && size.w) || 300;
      const h = img.naturalHeight || (size && size.h) || 150;
      const scale = Math.min(2, 3000 / Math.max(w, h));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * scale));
      c.height = Math.max(1, Math.round(h * scale));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const got = Z.parseDataUrl(c.toDataURL('image/png'));
      return got && got.bytes.length ? got.bytes : null;
    } catch (e) {
      return null;
    }
  }
  function eachRun(blocks, fn) {
    for (const b of blocks) {
      if (b.t === 'p') b.runs.forEach((r) => fn(r, b));
      else if (b.t === 'table') b.rows.forEach((row) => row.cells.forEach((c) => eachRun(c.blocks, fn)));
    }
  }
  /* Haalt de afbeeldingen uit het document: src → { bytes, ext, type, size, svg }. */
  async function gatherImages(m, convert) {
    const map = new Map();
    const list = [];
    eachRun(m.blocks, (r) => {
      if (r.t === 'img' && !map.has(r.src)) {
        map.set(r.src, null);
        list.push(r.src);
      }
    });
    for (const src of list) {
      const d = /^data:image\//i.test(src) ? Z.parseDataUrl(src) : null;
      if (!d || !d.bytes.length || !/^image\/(png|jpeg|gif|webp|svg\+xml|bmp)$/.test(d.type)) continue;
      const im = { bytes: d.bytes, type: d.type, ext: d.type === 'image/svg+xml' ? 'svg' : d.type === 'image/jpeg' ? 'jpeg' : d.type.slice(6), size: imageSize(d.bytes, d.type) || { w: 300, h: 150 } };
      if (convert && /webp|svg/.test(d.type)) {
        const png = await rasterize(src, im.size);
        if (png) {
          if (d.type === 'image/svg+xml') im.svg = d.bytes;
          im.bytes = png;
          im.type = 'image/png';
          im.ext = 'png';
        }
      }
      map.set(src, im);
    }
    return map;
  }
  /* De maat waarop een afbeelding in het document staat, in pixels. */
  function imageBox(r, im, avail) {
    const ratio = im.size.h / Math.max(1, im.size.w);
    let w = r.pct ? (avail * r.pct) / 100 : r.w || im.size.w;
    let h = !r.pct && r.w && r.h ? r.h : w * ratio;
    if (w > avail) {
      h *= avail / w;
      w = avail;
    }
    return { w: Math.max(1, w), h: Math.max(1, h) };
  }

  async function write(data, info) {
    const m = fromData(data, info && info.title);
    const d = Pages.dims(m.page);
    const images = await gatherImages(m, true);
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const files = [];
    const overrides = [];
    const exts = new Set();
    const rels = []; // van document.xml
    const rel = (type, target, external) => {
      rels.push({ id: 'rId' + (rels.length + 1), type, target, external });
      return 'rId' + rels.length;
    };
    const relsXml = (list) => X.DECL + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      list.map((r) => tag('Relationship', { Id: r.id, Type: r.type, Target: r.target, TargetMode: r.external ? 'External' : null })).join('') + '</Relationships>';
    const part = (name, xml, type) => {
      files.push({ name, data: xml });
      if (type) overrides.push({ name: '/' + name, type });
    };

    rel(REL + '/styles', 'styles.xml');
    rel(REL + '/settings', 'settings.xml');

    /* Koppen krijgen een bladwijzer, zodat de inhoudsopgave en koppelingen ernaar kunnen wijzen. */
    const heads = new Map();
    for (const b of m.blocks) if (b.t === 'p' && b.id) heads.set(b.id, 'h_' + b.id.slice(2));
    let bmSeq = 0;
    let drawSeq = 0;

    /* Opmerkingen: waar elk begint en eindigt, en welke nummers Word ervoor krijgt. */
    const first = new Map();
    const last = new Map();
    eachRun(m.blocks, (r) => {
      for (const id of r.cmt || []) {
        if (!first.has(id)) first.set(id, r);
        last.set(id, r);
      }
    });
    const cmtNums = new Map();
    const cmtList = [];
    for (const c of m.comments) {
      if (!first.has(c.id)) {
        let host = m.blocks.filter((b) => b.t === 'p').pop();
        if (!host) m.blocks.push((host = { t: 'p', style: 'normal', runs: [] }));
        const r = { t: 'text', text: '', cmt: [c.id] };
        host.runs.push(r);
        first.set(c.id, r);
        last.set(c.id, r);
      }
      const nums = [];
      const paraId = (n) => (0x10000000 + n * 7919).toString(16).toUpperCase().padStart(8, '0');
      const root0 = { n: cmtList.length, author: c.author, text: c.text, created: c.created, done: c.resolved, parent: null };
      root0.paraId = paraId(root0.n);
      cmtList.push(root0);
      nums.push(root0.n);
      for (const rp of c.replies) {
        const item = { n: cmtList.length, author: rp.author, text: rp.text, created: rp.created, done: c.resolved, parent: root0.paraId };
        item.paraId = paraId(item.n);
        cmtList.push(item);
        nums.push(item.n);
      }
      cmtNums.set(c.id, nums);
    }
    const noteNums = new Map(); // id van de noot → nummer in footnotes.xml
    const numIds = new Map(); // lijst in het model → numId

    const mediaOf = new Map();
    function media(src) {
      if (mediaOf.has(src)) return mediaOf.get(src);
      const im = images.get(src);
      let res = null;
      if (im) {
        const n = mediaOf.size + 1;
        files.push({ name: 'word/media/image' + n + '.' + im.ext, data: im.bytes, store: true });
        exts.add(im.ext);
        res = { rid: rel(REL + '/image', 'media/image' + n + '.' + im.ext), im };
        if (im.svg) {
          files.push({ name: 'word/media/image' + n + '.svg', data: im.svg });
          exts.add('svg');
          res.svgRid = rel(REL + '/image', 'media/image' + n + '.svg');
        }
      }
      mediaOf.set(src, res);
      return res;
    }

    function imageXml(r, ctx) {
      const got = media(r.src);
      if (!got) {
        const label = r.alt || (/^https?:/i.test(r.src) ? r.src : '');
        return label ? '<w:r>' + textXml('[' + label + ']') + '</w:r>' : '';
      }
      const box = imageBox(r, got.im, ctx.width);
      const cx = Math.round(box.w * 9525);
      const cy = Math.round(box.h * 9525);
      const id = ++drawSeq;
      const svgExt = got.svgRid
        ? '<a:extLst><a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}"><asvg:svgBlip xmlns:asvg="http://schemas.microsoft.com/office/drawing/2016/SVG/main" r:embed="' + got.svgRid + '"/></a:ext></a:extLst>'
        : '';
      return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + cx + '" cy="' + cy + '"/>' +
        tag('wp:docPr', { id, name: 'Afbeelding ' + id, descr: r.alt || null }) +
        '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>' +
        '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>' +
        '<pic:nvPicPr>' + tag('pic:cNvPr', { id, name: 'Afbeelding ' + id }) + '<pic:cNvPicPr/></pic:nvPicPr>' +
        '<pic:blipFill>' + (svgExt ? '<a:blip r:embed="' + got.rid + '">' + svgExt + '</a:blip>' : '<a:blip r:embed="' + got.rid + '"/>') + '<a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
        '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
        '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
    }

    function runXml(r, ctx, link) {
      let pre = '';
      let post = '';
      for (const id of r.cmt || []) {
        const nums = cmtNums.get(id);
        if (!nums) continue;
        if (first.get(id) === r) pre += nums.map((n) => '<w:commentRangeStart w:id="' + n + '"/>').join('');
        if (last.get(id) === r) {
          post += nums.map((n) => '<w:commentRangeEnd w:id="' + n + '"/>').join('') +
            nums.map((n) => '<w:r><w:rPr><w:rStyle w:val="CommentReference"/></w:rPr><w:commentReference w:id="' + n + '"/></w:r>').join('');
        }
      }
      let body = '';
      if (r.t === 'br') body = '<w:r><w:br/></w:r>';
      else if (r.t === 'tab') body = '<w:r><w:tab/></w:r>';
      else if (r.t === 'img') body = imageXml(r, ctx);
      else if (r.t === 'fn') {
        if (m.notes.has(r.id) && !ctx.note) {
          if (!noteNums.has(r.id)) noteNums.set(r.id, noteNums.size + 1);
          body = '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="' + noteNums.get(r.id) + '"/></w:r>';
        }
      } else if (r.t === 'text') body = '<w:r>' + rPrXml(r, link) + textXml(r.text) + '</w:r>';
      return pre + body + post;
    }
    function runsXml(runs, ctx) {
      let out = '';
      let i = 0;
      while (i < runs.length) {
        const href = safeHref(runs[i].href);
        const anchor = href && href[0] === '#' ? heads.get(href.slice(1)) : null;
        if (!href || (href[0] === '#' && !anchor)) {
          out += runXml(runs[i++], ctx, false);
          continue;
        }
        let inner = '';
        while (i < runs.length && safeHref(runs[i].href) === href) inner += runXml(runs[i++], ctx, true);
        out += anchor ? tag('w:hyperlink', { 'w:anchor': anchor, 'w:history': 1 }, inner)
          : tag('w:hyperlink', { 'r:id': rel(REL + '/hyperlink', href, true), 'w:history': 1 }, inner);
      }
      return out;
    }

    function pXml(p, ctx, o) {
      let pPr = '';
      const sid = STYLE_ID[p.style] || (p.list ? 'ListParagraph' : null);
      if (sid) pPr += '<w:pStyle w:val="' + sid + '"/>';
      if (p.keepNext && !/^h\d$/.test(p.style)) pPr += '<w:keepNext/>';
      if (o.pbBefore) pPr += '<w:pageBreakBefore/>';
      if (p.list && !p.list.cont) {
        if (!numIds.has(p.list.inst)) numIds.set(p.list.inst, numIds.size + 1);
        pPr += '<w:numPr><w:ilvl w:val="' + p.list.level + '"/><w:numId w:val="' + numIds.get(p.list.inst) + '"/></w:numPr>';
      }
      let before = p.before;
      let after = p.after;
      if (after == null && o.endList) after = 10;
      if (after == null && p.loose && ctx.cell && !p.list) after = 0;
      if (before != null || after != null || p.lineHeight) {
        pPr += '<w:spacing' + (before != null ? ' w:before="' + tw(before) + '"' : '') + (after != null ? ' w:after="' + tw(after) + '"' : '') +
          (p.lineHeight ? ' w:line="' + wordLine(p.lineHeight) + '" w:lineRule="auto"' : '') + '/>';
      }
      if (p.list && p.list.cont) pPr += '<w:ind w:left="' + LIST_IND * (p.list.level + 1) + '"/>';
      else if (!p.list && (p.indent || p.firstLine)) {
        pPr += '<w:ind' + (p.indent ? ' w:left="' + cmTw(p.indent) + '"' : '') +
          (p.firstLine > 0 ? ' w:firstLine="' + cmTw(p.firstLine) + '"' : p.firstLine < 0 ? ' w:hanging="' + cmTw(-p.firstLine) + '"' : '') + '/>';
      }
      if (p.align && p.align !== 'left') pPr += '<w:jc w:val="' + (p.align === 'justify' ? 'both' : p.align) + '"/>';
      let body = runsXml(p.runs, ctx);
      const bm = p.id && heads.get(p.id);
      if (bm) {
        const n = ++bmSeq;
        body = '<w:bookmarkStart w:id="' + n + '" w:name="' + bm + '"/>' + body + '<w:bookmarkEnd w:id="' + n + '"/>';
      }
      return '<w:p>' + (pPr ? '<w:pPr>' + pPr + '</w:pPr>' : '') + body + '</w:p>';
    }

    function tblXml(t, ctx) {
      const ncols = Math.max(1, ...t.rows.map((r) => r.cells.reduce((n, c) => n + c.colspan, 0)));
      const pct = new Array(ncols).fill(null);
      /* Breedtes staan in Write op de cellen; een cel over één kolom bepaalt de breedte van die kolom. */
      const occupied = [];
      t.rows.forEach((row, ri) => {
        let col = 0;
        for (const c of row.cells) {
          while (occupied[ri] && occupied[ri][col]) col++;
          if (c.width && c.colspan === 1 && pct[col] == null && col < ncols) pct[col] = c.width;
          for (let rr = 1; rr < c.rowspan; rr++) {
            occupied[ri + rr] = occupied[ri + rr] || [];
            for (let cc = 0; cc < c.colspan; cc++) occupied[ri + rr][col + cc] = true;
          }
          col += c.colspan;
        }
      });
      const known = pct.reduce((a, b) => a + (b || 0), 0);
      const open = pct.filter((v) => v == null).length;
      const rest = Math.max(open ? 5 * open : 0, 100 - known);
      const all = pct.map((v) => (v == null ? rest / open : v));
      const sum = all.reduce((a, b) => a + b, 0);
      const total = Math.round(ctx.width * 15);
      const widths = all.map((v) => Math.max(120, Math.round((total * v) / sum)));
      const wOf = (col, span) => widths.slice(col, col + span).reduce((a, b) => a + b, 0);

      let out = '<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="' + widths.reduce((a, b) => a + b, 0) + '" w:type="dxa"/><w:tblLayout w:type="fixed"/>' +
        '<w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar>' +
        '<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr>' +
        '<w:tblGrid>' + widths.map((w) => '<w:gridCol w:w="' + w + '"/>').join('') + '</w:tblGrid>';
      const carry = []; // per kolom: een cel van hierboven die nog doorloopt
      let headRows = true;
      for (const row of t.rows) {
        let cells = '';
        let col = 0;
        const cont = () => {
          while (col < ncols && carry[col] && carry[col].left > 0) {
            const c = carry[col];
            c.left--;
            cells += '<w:tc><w:tcPr><w:tcW w:w="' + wOf(col, c.span) + '" w:type="dxa"/>' + (c.span > 1 ? '<w:gridSpan w:val="' + c.span + '"/>' : '') +
              '<w:vMerge/>' + (c.fill ? '<w:shd w:val="clear" w:color="auto" w:fill="' + c.fill + '"/>' : '') + '</w:tcPr><w:p/></w:tc>';
            col += c.span;
          }
        };
        for (const c of row.cells) {
          cont();
          if (col >= ncols) break;
          const span = Math.min(c.colspan, ncols - col);
          const fill = c.fill ? UP(c.fill) : c.header ? 'F4F2ED' : null;
          if (c.rowspan > 1) carry[col] = { left: c.rowspan - 1, span, fill };
          const w = wOf(col, span);
          let inner = bodyXml(c.blocks, { width: Math.max(20, w / 15 - 16), cell: true, nested: true });
          if (!/<\/w:p>$/.test(inner)) inner += '<w:p/>';
          cells += '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/>' + (span > 1 ? '<w:gridSpan w:val="' + span + '"/>' : '') +
            (c.rowspan > 1 ? '<w:vMerge w:val="restart"/>' : '') + (fill ? '<w:shd w:val="clear" w:color="auto" w:fill="' + fill + '"/>' : '') + '</w:tcPr>' + inner + '</w:tc>';
          col += span;
        }
        cont();
        while (col < ncols) {
          cells += '<w:tc><w:tcPr><w:tcW w:w="' + wOf(col, 1) + '" w:type="dxa"/></w:tcPr><w:p/></w:tc>';
          col++;
        }
        headRows = headRows && row.cells.every((c) => c.header);
        out += '<w:tr><w:trPr><w:cantSplit/>' + (headRows ? '<w:tblHeader/>' : '') + '</w:trPr>' + cells + '</w:tr>';
      }
      return out + '</w:tbl>';
    }

    function tocXml(t, ctx) {
      const right = Math.round(ctx.width * 15);
      const fld = (type) => '<w:r><w:fldChar w:fldCharType="' + type + '"/></w:r>';
      const instr = (s) => '<w:r><w:instrText xml:space="preserve">' + esc(s) + '</w:instrText></w:r>';
      let out = '<w:sdt><w:sdtPr><w:docPartObj><w:docPartGallery w:val="Table of Contents"/><w:docPartUnique/></w:docPartObj></w:sdtPr><w:sdtContent>' +
        '<w:p><w:pPr><w:pStyle w:val="TOCHeading"/></w:pPr><w:r><w:t xml:space="preserve">' + esc(t.title || 'Inhoudsopgave') + '</w:t></w:r></w:p>';
      const open = fld('begin') + instr(' TOC \\o "1-3" \\h \\z \\u ') + fld('separate');
      if (!t.items.length) {
        out += '<w:p>' + open + '<w:r><w:t>Dit document heeft nog geen koppen.</w:t></w:r>' + fld('end') + '</w:p>';
      }
      t.items.forEach((it, i) => {
        const bm = heads.get(it.id);
        const page = bm
          ? fld('begin') + instr(' PAGEREF ' + bm + ' \\h ') + fld('separate') + '<w:r><w:t>' + esc(it.page || '') + '</w:t></w:r>' + fld('end')
          : '<w:r><w:t>' + esc(it.page || '') + '</w:t></w:r>';
        const line = '<w:r><w:t xml:space="preserve">' + esc(it.text) + '</w:t></w:r><w:r><w:tab/></w:r>' + page;
        out += '<w:p><w:pPr><w:pStyle w:val="TOC' + clamp(it.level, 1, 3) + '"/><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="' + right + '"/></w:tabs></w:pPr>' +
          (i === 0 ? open : '') + (bm ? tag('w:hyperlink', { 'w:anchor': bm, 'w:history': 1 }, line) : line) + (i === t.items.length - 1 ? fld('end') : '') + '</w:p>';
      });
      return out + '</w:sdtContent></w:sdt>';
    }

    function bodyXml(blocks, ctx) {
      let out = '';
      let pb = false;
      let afterTable = false;
      for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        if (b.t === 'pb') {
          pb = !ctx.nested;
          continue;
        }
        if (b.t === 'p') {
          const next = blocks[i + 1];
          const endList = !!b.list && !(next && next.t === 'p' && next.list && next.list.inst === b.list.inst && next.list.level >= b.list.level);
          out += pXml(b, ctx, { pbBefore: pb, endList, afterTable });
          pb = afterTable = false;
          continue;
        }
        if (pb) out += BREAK_P;
        pb = false;
        if (b.t === 'table') {
          /* Na een tabel houdt Write 8 pt afstand; in Word doet een lage, lege alinea dat. */
          out += tblXml(b, ctx);
          if (!ctx.cell || (blocks[i + 1] && blocks[i + 1].t === 'table')) out += GAP_P;
          afterTable = true;
          continue;
        }
        afterTable = false;
        if (b.t === 'hr') out += HR_P;
        else if (b.t === 'toc' && !ctx.nested) out += tocXml(b, ctx);
      }
      if (pb) out += BREAK_P;
      return out;
    }

    const body = bodyXml(m.blocks, { width: d.cw });

    /* Kop- en voettekst: links, midden en rechts met tabs, en echte velden voor nummer, aantal en datum. */
    const center = Math.round((d.cw * 15) / 2);
    const rightPos = Math.round(d.cw * 15);
    const today = new Date().toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
    function hfRuns(text) {
      let out = '';
      for (const piece of String(text || '').split(/(\{pagina\}|\{paginas\}|\{datum\}|\{titel\})/gi)) {
        if (!piece) continue;
        const key = piece.toLowerCase();
        const simple = (instr, shown) => '<w:fldSimple w:instr="' + X.attr(instr) + '"><w:r><w:t xml:space="preserve">' + esc(shown) + '</w:t></w:r></w:fldSimple>';
        if (key === '{pagina}') out += simple(' PAGE ', '1');
        else if (key === '{paginas}') out += simple(' NUMPAGES ', '1');
        else if (key === '{datum}') out += simple(' DATE \\@ "d MMMM yyyy" ', today);
        else if (key === '{titel}') out += simple(' TITLE ', m.title);
        else out += '<w:r><w:t xml:space="preserve">' + esc(piece) + '</w:t></w:r>';
      }
      return out;
    }
    const hfParts = [];
    function hfPart(kind, val) {
      const n = hfParts.filter((x) => x.startsWith(kind)).length + 1;
      const root0 = kind === 'header' ? 'w:hdr' : 'w:ftr';
      const xml = X.DECL + '<' + root0 + ' xmlns:w="' + W_NS + '" xmlns:r="' + REL + '"><w:p><w:pPr><w:pStyle w:val="' + (kind === 'header' ? 'Header' : 'Footer') + '"/>' +
        '<w:tabs><w:tab w:val="center" w:pos="' + center + '"/><w:tab w:val="right" w:pos="' + rightPos + '"/></w:tabs></w:pPr>' +
        hfRuns(val.left) + (val.center || val.right ? '<w:r><w:tab/></w:r>' + hfRuns(val.center) : '') + (val.right ? '<w:r><w:tab/></w:r>' + hfRuns(val.right) : '') +
        '</w:p></' + root0 + '>';
      const name = kind + n + '.xml';
      hfParts.push(name);
      part('word/' + name, xml, CT + kind + '+xml');
      return rel(REL + '/' + kind, name);
    }
    let refs = '';
    const hf = m.hf;
    const diff = hf.firstPage.different;
    if (!Pages.emptyHf(hf.header)) refs += '<w:headerReference w:type="default" r:id="' + hfPart('header', hf.header) + '"/>';
    if (diff && !Pages.emptyHf(hf.firstPage.header)) refs += '<w:headerReference w:type="first" r:id="' + hfPart('header', hf.firstPage.header) + '"/>';
    if (!Pages.emptyHf(hf.footer)) refs += '<w:footerReference w:type="default" r:id="' + hfPart('footer', hf.footer) + '"/>';
    if (diff && !Pages.emptyHf(hf.firstPage.footer)) refs += '<w:footerReference w:type="first" r:id="' + hfPart('footer', hf.firstPage.footer) + '"/>';
    const mg = m.page.margins;
    const sect = '<w:sectPr>' + refs + '<w:pgSz w:w="' + mmTw(d.wmm) + '" w:h="' + mmTw(d.hmm) + '"' + (m.page.orientation === 'landscape' ? ' w:orient="landscape"' : '') + '/>' +
      '<w:pgMar w:top="' + mmTw(mg.top) + '" w:right="' + mmTw(mg.right) + '" w:bottom="' + mmTw(mg.bottom) + '" w:left="' + mmTw(mg.left) + '"' +
      ' w:header="' + Math.max(120, Math.round(mmTw(mg.top) / 2 - 110)) + '" w:footer="' + Math.max(120, Math.round(mmTw(mg.bottom) / 2 - 110)) + '" w:gutter="0"/>' +
      (diff ? '<w:titlePg/>' : '') + '</w:sectPr>';

    if (numIds.size) {
      rel(REL + '/numbering', 'numbering.xml');
      part('word/numbering.xml', numberingXml(m, numIds), CT + 'numbering+xml');
    }
    if (noteNums.size) {
      const sep = (id, type, el) => '<w:footnote w:type="' + type + '" w:id="' + id + '"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:' + el + '/></w:r></w:p></w:footnote>';
      let notes = sep(-1, 'separator', 'separator') + sep(0, 'continuationSeparator', 'continuationSeparator');
      for (const [id, n] of noteNums) {
        notes += '<w:footnote w:id="' + n + '"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/></w:pPr><w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r>' +
          '<w:r><w:t xml:space="preserve"> </w:t></w:r><w:r>' + textXml(plainText(m.notes.get(id))) + '</w:r></w:p></w:footnote>';
      }
      rel(REL + '/footnotes', 'footnotes.xml');
      part('word/footnotes.xml', X.DECL + '<w:footnotes xmlns:w="' + W_NS + '" xmlns:r="' + REL + '">' + notes + '</w:footnotes>', CT + 'footnotes+xml');
    }
    if (cmtList.length) {
      const initials = (a) => (String(a || '').match(/\b\p{L}/gu) || ['P']).slice(0, 3).join('').toUpperCase();
      let cx = '';
      let ex = '';
      for (const c of cmtList) {
        const lines = String(c.text || '').split('\n');
        cx += tag('w:comment', { 'w:id': c.n, 'w:author': c.author || 'Pillar', 'w:date': new Date(c.created || Date.now()).toISOString().replace(/\.\d+Z$/, 'Z'), 'w:initials': initials(c.author) },
          lines.map((line, i) => '<w:p' + (i === lines.length - 1 ? ' w14:paraId="' + c.paraId + '"' : '') + '><w:pPr><w:pStyle w:val="CommentText"/></w:pPr>' +
            (i === 0 ? '<w:r><w:rPr><w:rStyle w:val="CommentReference"/></w:rPr><w:annotationRef/></w:r>' : '') +
            '<w:r><w:t xml:space="preserve">' + esc(line) + '</w:t></w:r></w:p>').join(''));
        ex += tag('w15:commentEx', { 'w15:paraId': c.paraId, 'w15:paraIdParent': c.parent, 'w15:done': c.done ? 1 : 0 });
      }
      rel(REL + '/comments', 'comments.xml');
      part('word/comments.xml', X.DECL + '<w:comments' + ROOT_NS + '>' + cx + '</w:comments>', CT + 'comments+xml');
      rel('http://schemas.microsoft.com/office/2011/relationships/commentsExtended', 'commentsExtended.xml');
      part('word/commentsExtended.xml', X.DECL + '<w15:commentsEx xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="w15">' + ex + '</w15:commentsEx>',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtended+xml');
    }

    part('word/document.xml', X.DECL + '<w:document' + ROOT_NS + '><w:body>' + body + sect + '</w:body></w:document>', CT + 'document.main+xml');
    part('word/styles.xml', stylesXml(), CT + 'styles+xml');
    part('word/settings.xml', X.DECL + '<w:settings xmlns:w="' + W_NS + '"><w:zoom w:percent="100"/><w:defaultTabStop w:val="708"/>' +
      (noteNums.size ? '<w:footnotePr><w:footnote w:id="-1"/><w:footnote w:id="0"/></w:footnotePr>' : '') +
      '<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>', CT + 'settings+xml');
    files.push({ name: 'word/_rels/document.xml.rels', data: relsXml(rels) });
    part('docProps/core.xml', X.DECL + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"' +
      ' xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      '<dc:title>' + esc(m.title) + '</dc:title><dc:creator>Pillar</dc:creator><cp:lastModifiedBy>Pillar</cp:lastModifiedBy>' +
      '<dcterms:created xsi:type="dcterms:W3CDTF">' + now + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + now + '</dcterms:modified></cp:coreProperties>',
    'application/vnd.openxmlformats-package.core-properties+xml');
    part('docProps/app.xml', X.DECL + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Pillar Write</Application></Properties>',
      'application/vnd.openxmlformats-officedocument.extended-properties+xml');
    files.push({
      name: '_rels/.rels', data: relsXml([
        { id: 'rId1', type: REL + '/officeDocument', target: 'word/document.xml' },
        { id: 'rId2', type: 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', target: 'docProps/core.xml' },
        { id: 'rId3', type: REL + '/extended-properties', target: 'docProps/app.xml' },
      ]),
    });
    const mimes = { png: 'image/png', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp', bmp: 'image/bmp' };
    const types = X.DECL + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      [...exts].map((e) => '<Default Extension="' + e + '" ContentType="' + mimes[e] + '"/>').join('') +
      overrides.map((o) => '<Override PartName="' + o.name + '" ContentType="' + o.type + '"/>').join('') + '</Types>';
    files.unshift({ name: '[Content_Types].xml', data: types });
    return Z.write(files);
  }
  api.write = write;
  api.gatherImages = gatherImages;
  api.imageBox = imageBox;
  api.eachRun = eachRun;
  api.categoryOf = categoryOf;
  api.SYMBOL = SYMBOL;
  api.sameFmt = sameFmt;
  api.numText = numText;
  if (NODE) module.exports = api;
  else root.PillarFmtDocx = api;
  if (root.Pillar && root.Pillar.formats) {
    root.Pillar.formats.register({
      id: 'docx', ext: ['docx', 'docm', 'dotx', 'dotm'], name: 'Word-document', app: 'write', binary: true,
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      read: api.read, write: (data, info) => api.write(data, info),
    });
  }
})(typeof window !== 'undefined' ? window : globalThis);
