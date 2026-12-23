/* Pillar — OpenDocument-tekst (.odt) lezen en schrijven voor Pillar Write.
   Een .odt is een zip met content.xml (de tekst), styles.xml (stijlen, pagina-indeling, kop- en voettekst)
   en meta.xml (de titel). Het tussenmodel — het document als een rij blokken — komt uit js/fmt-docx.js;
   dit bestand zet dat model om van en naar OpenDocument.
   Zonder DOM, zodat het ook buiten de browser te testen is. */
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const X = NODE ? require('./xml.js') : root.PillarXml;
  const Z = NODE ? require('./zip.js') : root.PillarZip;
  const Pages = NODE ? require('./pages.js') : root.PillarPages;
  const D = NODE ? require('./fmt-docx.js') : root.PillarFmtDocx;
  const M = D.model;
  const { esc, tag } = X;
  const { round, clamp, plainText } = M;

  const MIME = 'application/vnd.oasis.opendocument.text';
  const IMG = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp' };
  /* Write rekent de regelafstand als veelvoud van de lettergrootte; OpenDocument als percentage van de
     regelhoogte van het lettertype (bij Arial 1,15 keer de lettergrootte). */
  const LINE = 1.15;

  /* Een lengte ("2.5cm", "0.4in", "12pt") in punten. */
  function pt(v) {
    const m = /^(-?[\d.]+)\s*(pt|in|inch|cm|mm|pc|px)?$/.exec(String(v == null ? '' : v).trim());
    if (!m) return null;
    const n = parseFloat(m[1]);
    if (!isFinite(n)) return null;
    switch (m[2]) {
      case 'in': case 'inch': return n * 72;
      case 'cm': return (n * 72) / 2.54;
      case 'mm': return (n * 72) / 25.4;
      case 'pc': return n * 12;
      case 'px': return n * 0.75;
      default: return n;
    }
  }
  const hex = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v.slice(1).toLowerCase() : null);
  /* Stijlnamen staan gecodeerd in het bestand: "Heading_20_1" is "Heading 1". */
  const decodeName = (n) => String(n || '').replace(/_([0-9a-f]{2})_/gi, (all, h) => String.fromCharCode(parseInt(h, 16)));

  /* ====================== Lezen ====================== */

  function textProps(n, fonts) {
    const o = {};
    if (!n) return o;
    const a = (k) => (Object.prototype.hasOwnProperty.call(n.attrs, k) ? n.attrs[k] : null);
    const w = a('fo:font-weight');
    if (w != null) o.b = w === 'bold' || parseInt(w, 10) >= 600;
    const fs = a('fo:font-style');
    if (fs != null) o.i = /italic|oblique/.test(fs);
    const u = a('style:text-underline-style');
    if (u != null) o.u = u !== 'none';
    const s = a('style:text-line-through-style') || a('style:text-line-through-type');
    if (s != null) o.s = s !== 'none';
    const pos = a('style:text-position');
    if (pos != null) o.va = /^super|^[1-9]/.test(pos) ? 'sup' : /^sub|^-/.test(pos) ? 'sub' : null;
    if (a('fo:color') != null) o.color = hex(a('fo:color'));
    if (a('style:use-window-font-color') === 'true') o.color = null;
    const bg = a('fo:background-color');
    if (bg != null) o.back = hex(bg);
    const fn = a('style:font-name');
    if (fn != null) o.font = (fonts && fonts.get(fn)) || fn;
    else if (a('fo:font-family') != null) o.font = a('fo:font-family').split(',')[0].replace(/["']/g, '').trim();
    const size = pt(a('fo:font-size'));
    if (size) o.size = round(size, 1);
    if (a('text:display') === 'none') o.hidden = true;
    return o;
  }

  function paraProps(n) {
    const o = {};
    if (!n) return o;
    const a = (k) => (Object.prototype.hasOwnProperty.call(n.attrs, k) ? n.attrs[k] : null);
    const al = a('fo:text-align');
    if (al != null) o.align = al === 'center' || al === 'justify' ? al : al === 'end' || al === 'right' ? 'right' : 'left';
    const lh = a('fo:line-height');
    if (lh != null) o.line = /%$/.test(lh) ? { pct: parseFloat(lh) / 100 } : pt(lh) ? { pt: pt(lh) } : null;
    for (const [key, name] of [['before', 'fo:margin-top'], ['after', 'fo:margin-bottom'], ['left', 'fo:margin-left'], ['firstLine', 'fo:text-indent']]) {
      if (a(name) != null && pt(a(name)) != null) o[key] = pt(a(name));
    }
    if (a('fo:keep-with-next') != null) o.keepNext = a('fo:keep-with-next') === 'always';
    if (a('fo:break-before') != null) o.breakBefore = a('fo:break-before') === 'page';
    if (a('fo:break-after') != null) o.breakAfter = a('fo:break-after') === 'page';
    const line = (v) => v != null && v !== 'none' && !/^0[a-z]*\s/.test(v);
    if (a('fo:border') != null) o.rule = false;
    if (a('fo:border-bottom') != null) o.rule = line(a('fo:border-bottom')) && !line(a('fo:border-top')) && !line(a('fo:border-left'));
    const tabs = n.child('tab-stops');
    if (tabs) o.tabs = tabs.children('tab-stop').map((t) => t.attr('style:type', 'left'));
    return o;
  }

  /* Leest de stijlen uit één blok (office:styles of office:automatic-styles). */
  function readStyles(node, into, fonts, auto) {
    if (!node) return;
    for (const s of node.children()) {
      if (s.local === 'style' || s.local === 'default-style') {
        const family = s.attr('style:family', 'paragraph');
        const def = s.local === 'default-style';
        const name = def ? '\u0000default' : s.attr('style:name', '');
        const tp = s.child('table-properties');
        const cp = s.child('table-cell-properties');
        const col = s.child('table-column-properties');
        into.set(family + '|' + name, {
          name, family, auto: !!auto, parent: def ? null : s.attr('style:parent-style-name', null),
          display: s.attr('style:display-name', null) || decodeName(name),
          p: paraProps(s.child('paragraph-properties')), t: textProps(s.child('text-properties'), fonts),
          master: Object.prototype.hasOwnProperty.call(s.attrs, 'style:master-page-name') ? s.attrs['style:master-page-name'] : null,
          outline: s.num('style:default-outline-level', 0) || null,
          list: s.attr('style:list-style-name', null),
          fill: cp ? hex(cp.attr('fo:background-color', '')) : null,
          colWidth: col ? pt(col.attr('style:column-width', '')) : null,
          colRel: col ? parseFloat(col.attr('style:rel-column-width', '')) || null : null,
          breakBefore: tp ? tp.attr('fo:break-before', '') === 'page' : false,
        });
      } else if (s.local === 'list-style') {
        const levels = [];
        for (const l of s.children()) {
          const lvl = l.num('text:level', 0) - 1;
          if (lvl < 0 || lvl > 9) continue;
          if (l.local === 'list-level-style-number') {
            const f = l.attr('style:num-format', '');
            levels[lvl] = { ordered: true, none: !f, fmt: f, type: /^[aAiI]$/.test(f) ? f : null, start: l.num('text:start-value', 1), prefix: l.attr('style:num-prefix', ''), suffix: l.attr('style:num-suffix', ''), display: l.num('text:display-levels', 1) };
          } else levels[lvl] = { ordered: false, start: 1 };
        }
        into.set('list|' + s.attr('style:name', ''), { levels });
      } else if (s.local === 'outline-style') {
        const levels = [];
        for (const l of s.children('outline-level-style')) {
          const f = l.attr('style:num-format', '');
          levels[l.num('text:level', 1) - 1] = { ordered: true, none: !f, fmt: f, start: l.num('text:start-value', 1), prefix: l.attr('style:num-prefix', ''), suffix: l.attr('style:num-suffix', ''), display: l.num('text:display-levels', 1) };
        }
        into.set('outline|', { levels });
      }
    }
  }

  const NUM_FMT = { 1: 'decimal', a: 'lowerLetter', A: 'upperLetter', i: 'lowerRoman', I: 'upperRoman' };
  /* Het nummer dat voor een genummerde kop staat, bijvoorbeeld "2.1". */
  function numberLabel(levels, counters, lvl) {
    const def = levels[lvl];
    if (!def || !def.ordered || def.none) return '';
    const parts = [];
    for (let l = Math.max(0, lvl - (def.display || 1) + 1); l <= lvl; l++) {
      const d = levels[l];
      if (!d || !d.ordered || d.none) continue;
      parts.push(D.numText(counters[l] == null ? d.start || 1 : counters[l], NUM_FMT[d.fmt] || 'decimal'));
    }
    return parts.length ? (def.prefix || '') + parts.join('.') + (def.suffix || '') : '';
  }

  function makeReader(env) {
    const { images, m } = env;
    const cache = new Map();
    const R = {
      seq: 0, lists: 0, notes: 0, counters: {}, lastByStyle: {}, outline: [], bookmarks: new Map(), pendingBm: [], open: new Set(), point: [],
      annos: new Map(), order: [], marked: new Set(), firstMaster: undefined, after: [],
      masters: new Set(), stats: { images: 0, tracked: false, boxes: 0, drawings: 0, endnotes: false, hfImages: false },
    };

    /* Zoekt een stijl op: eerst de automatische van dit deel, dan de benoemde. */
    function lookup(family, name, scope) {
      const key = family + '|' + name;
      return (scope === 'styles' ? env.autoStyles.get(key) : env.autoContent.get(key)) || env.named.get(key) || null;
    }
    /* De stijl met alles wat zij erft. */
    function resolve(family, name, scope) {
      const ck = (scope || '') + '|' + family + '|' + name;
      if (cache.has(ck)) return cache.get(ck);
      const res = { p: {}, t: {}, cat: null, outline: null, base: null, master: null, list: null, fill: null, colWidth: null, colRel: null, breakBefore: false, found: false };
      const chain = [];
      let cur = name ? lookup(family, name, scope) : null;
      const seen = new Set();
      while (cur && !seen.has(cur)) {
        seen.add(cur);
        chain.push(cur);
        cur = cur.parent ? lookup(family, cur.parent, scope) : null;
      }
      res.found = chain.length > 0;
      const def = env.named.get(family + '|\u0000default');
      if (def) chain.push(def);
      for (let i = chain.length - 1; i >= 0; i--) {
        const s = chain[i];
        Object.assign(res.p, s.p);
        Object.assign(res.t, s.t);
        if (s.fill) res.fill = s.fill;
        if (s.colWidth) res.colWidth = s.colWidth;
        if (s.colRel) res.colRel = s.colRel;
      }
      for (const s of chain) {
        if (s === def) continue;
        if (!res.cat) res.cat = D.categoryOf(s.display) || D.categoryOf(decodeName(s.name));
        const deep = /^list(?: bullet| number| continue)? ([2-5])$/i.exec(String(s.display).trim());
        if (deep && res.listDepth == null) res.listDepth = +deep[1] - 1;
        if (/^table heading$/i.test(String(s.display).trim())) res.tableHead = true;
        if (res.outline == null && s.outline) res.outline = s.outline;
        if (!res.base && !s.auto) res.base = s.name;
        if (res.master == null && s.master != null) res.master = s.master;
        if (!res.list && s.list) res.list = s.list;
        if (s.breakBefore) res.breakBefore = true;
      }
      cache.set(ck, res);
      return res;
    }
    const normal = () => resolve('paragraph', env.named.has('paragraph|Standard') ? 'Standard' : '\u0000geen', null);

    function runFmt(eff, ref, linked) {
      const out = {};
      if (eff.b && !ref.b) out.b = true;
      if (eff.i && !ref.i) out.i = true;
      if (eff.s && !ref.s) out.s = true;
      /* In een koppeling horen kleur en streep bij de koppeling zelf; Write tekent die al. */
      if (!linked && eff.u && !ref.u) out.u = true;
      const color = linked ? null : eff.color;
      if (color && color !== (ref.color || '') && !(color === '000000' && !ref.color)) out.color = color;
      if (eff.back && eff.back !== 'ffffff') out.back = eff.back;
      if (eff.va) out.va = eff.va;
      if (eff.size && ref.size && Math.abs(eff.size - ref.size) >= 0.5 && !eff.va) out.size = eff.size;
      if (eff.font && String(eff.font).toLowerCase() !== String(ref.font || '').toLowerCase()) out.font = eff.font;
      return out;
    }

    function pushText(text, ctx) {
      if (!text || ctx.eff.hidden) return;
      let eff = ctx.eff;
      if (/wingdings|webdings|symbol/i.test(eff.font || '') && /[\uf000-\uf0ff]/.test(text)) {
        /* Tekens uit een symboollettertype: het gewone teken dat erop lijkt, in het lettertype van de tekst. */
        text = text.replace(/[\uf000-\uf0ff]/g, (c) => D.SYMBOL[c.charCodeAt(0).toString(16)] || '\u2022');
        eff = Object.assign({}, eff, { font: ctx.ref.font });
      }
      const r = Object.assign({ t: 'text', text }, runFmt(eff, ctx.ref, !!ctx.href));
      if (ctx.href) r.href = ctx.href;
      const ids = [...R.open];
      /* Een opmerking zonder bereik hangt aan het eerstvolgende woord. */
      if (R.point.length && text.trim()) {
        const cut = /^\s*\S+/.exec(text)[0].length;
        const head = Object.assign({}, r, { text: text.slice(0, cut), cmt: ids.concat(R.point.splice(0)) });
        head.cmt.forEach((id) => R.marked.add(id));
        ctx.runs.push(head);
        if (cut >= text.length) return;
        r.text = text.slice(cut);
      }
      if (ids.length) {
        r.cmt = ids;
        ids.forEach((id) => R.marked.add(id));
      }
      ctx.runs.push(r);
    }

    function frame(f, ctx) {
      const w = pt(f.attr('svg:width', ''));
      const h = pt(f.attr('svg:height', ''));
      const alt = (f.child('title') && f.child('title').text().trim()) || (f.child('desc') && f.child('desc').text().trim()) || '';
      let unknown = false;
      for (const k of f.children()) {
        if (k.local === 'object' || k.local === 'object-ole') {
          /* Een ingesloten grafiek of formule; het plaatje dat erbij staat is alleen een voorvertoning. */
          if (!ctx.bctx.hf) R.stats.drawings++;
          return;
        }
        if (k.local === 'image') {
          let src = null;
          const href = k.attr('xlink:href', '').replace(/^\.\//, '');
          const bin = k.child('binary-data');
          if (href && images.has(href)) src = images.get(href).src;
          else if (bin) {
            const type = k.attr('draw:mime-type', '') || 'image/png';
            if (/^image\/(png|jpeg|gif|webp|svg\+xml|bmp)$/.test(type)) src = 'data:' + type + ';base64,' + bin.text().replace(/\s+/g, '');
          } else if (/^https?:/i.test(href)) src = href;
          if (!src) { // een formaat dat Write niet kan tonen: probeer de volgende vorm in dit kader
            unknown = true;
            continue;
          }
          if (ctx.bctx.hf) { // kop- en voettekst zijn in Write alleen tekst
            R.stats.hfImages = true;
            return;
          }
          const r = { t: 'img', src, alt };
          if (w) r.w = w / 0.75;
          if (w && h) r.h = h / 0.75;
          if (ctx.href) r.href = ctx.href;
          ctx.runs.push(r);
          return;
        }
        if (k.local === 'text-box') {
          blocks(k.children(), { nested: true }, ctx.after);
          if (!ctx.bctx.hf) R.stats.boxes++;
          return;
        }
      }
      if (unknown && !ctx.bctx.hf) R.stats.images++;
    }

    function note(n, ctx) {
      const body = n.child('note-body');
      if (!body || ctx.bctx.hf || ctx.bctx.note) return;
      const out = [];
      blocks(body.children(), { nested: true, note: true }, out);
      const runs = [];
      for (const b of out) {
        if (b.t !== 'p') continue;
        if (runs.length) runs.push({ t: 'br' });
        runs.push(...b.runs.filter((r) => r.t === 'text' || r.t === 'br' || r.t === 'tab').map((r) => (r.t === 'text' ? { t: 'text', text: r.text } : r)));
      }
      const id = 'fn' + (++R.notes);
      if (n.attr('text:note-class', '') === 'endnote') R.stats.endnotes = true;
      m.notes.set(id, runs);
      ctx.runs.push({ t: 'fn', id });
    }

    function annotation(n) {
      const name = n.attr('office:name', '');
      const parent = n.attr('loext:parent-name', '');
      const id = parent ? 'antw' + R.order.length : 'ocm' + String(++R.seq).padStart(3, '0');
      const lines = [];
      for (const k of n.children()) {
        if (k.local === 'p') lines.push(k.text());
        else if (k.local === 'list') k.findAll('p').forEach((p) => lines.push('• ' + p.text()));
      }
      const when = Date.parse((n.child('date') && n.child('date').text().trim()) || '');
      const c = {
        id, name, parent, author: ((n.child('creator') && n.child('creator').text().trim()) || '').slice(0, 40),
        text: lines.join('\n').trim().slice(0, 4000), created: isFinite(when) ? when : Date.now(), resolved: n.attr('loext:resolved', '') === 'true', replies: [],
      };
      R.order.push(c);
      if (name) R.annos.set(name, c);
      return c;
    }

    const FIELD = { 'page-number': '{pagina}', 'page-count': '{paginas}', date: '{datum}', title: '{titel}' };
    function inline(kids, ctx) {
      for (const k of kids) {
        if (typeof k === 'string') {
          pushText(ctx.pre ? k : k.replace(/[ \t\r\n]+/g, ' '), ctx);
          continue;
        }
        switch (k.local) {
          case 'span': {
            const st = resolve('text', k.attr('text:style-name', ''), ctx.bctx.scope);
            inline(k.kids, Object.assign({}, ctx, { eff: Object.assign({}, ctx.eff, st.t), direct: Object.assign({}, ctx.direct, st.t) }));
            break;
          }
          case 'a': {
            const href = k.attr('xlink:href', '');
            if (k.name.startsWith('draw:')) {
              inline(k.kids, Object.assign({}, ctx, { href: href || ctx.href }));
              break;
            }
            inline(k.kids, Object.assign({}, ctx, { href: href.startsWith('#') ? '#bm:' + href.slice(1) : href, direct: {} }));
            break;
          }
          case 's': pushText(' '.repeat(clamp(k.num('text:c', 1), 1, 200)), Object.assign({}, ctx, { pre: true })); break;
          case 'tab': ctx.runs.push({ t: 'tab' }); break;
          case 'line-break': ctx.runs.push({ t: 'br' }); break;
          case 'soft-page-break': case 'change': case 'change-start': case 'change-end': case 'bookmark-end': case 'reference-mark-end':
          case 'toc-mark': case 'toc-mark-start': case 'toc-mark-end': case 'alphabetical-index-mark': case 'alphabetical-index-mark-start':
          case 'alphabetical-index-mark-end': case 'user-index-mark': case 'title': case 'desc': case 'forms': case 'script': case 'hidden-text':
            if (k.local === 'title' && k.name === 'text:title') pushText(ctx.bctx.hf ? '{titel}' : k.text(), ctx);
            break;
          case 'bookmark': case 'bookmark-start': ctx.bookmarks.push(k.attr('text:name', '')); break;
          case 'note': note(k, ctx); break;
          case 'annotation': {
            const c = annotation(k);
            if (c.parent) break; // een antwoord: hoort bij de opmerking waarop het antwoordt
            if (c.name) R.open.add(c.id);
            else R.point.push(c.id);
            break;
          }
          case 'annotation-end': {
            const c = R.annos.get(k.attr('office:name', ''));
            if (c) R.open.delete(c.id);
            break;
          }
          case 'frame': frame(k, ctx); break;
          case 'page-number': case 'page-count': case 'date':
            if (k.name.startsWith('text:')) pushText(ctx.bctx.hf ? FIELD[k.local] : k.text(), ctx);
            break;
          case 'ruby': if (k.child('ruby-base')) inline(k.child('ruby-base').kids, ctx); break;
          case 'custom-shape': case 'rect': case 'ellipse': case 'g': case 'line': case 'connector': case 'polygon': case 'path': case 'caption':
            /* Tekst in een vorm komt als gewone alinea's na deze alinea; een vorm zonder tekst vervalt. */
            if (!k.findAll('p').some((p) => p.text().trim())) {
              if (!ctx.bctx.hf) R.stats.drawings++;
              break;
            }
            if (!ctx.bctx.hf) R.stats.boxes++;
            for (const p of k.findAll('p')) if (!p.parent || p.parent.local !== 'note-body') blocks([p], { nested: true }, ctx.after);
            break;
          default:
            inline(k.kids, ctx); // velden en omhulsels: de getoonde tekst
        }
      }
    }

    function cssLine(line, size) {
      if (!line) return null;
      if (line.pct) return line.pct * LINE;
      return line.pt && size ? line.pt / size : null;
    }

    function para(node, bctx, out, li) {
      const heading = node.local === 'h';
      const st = resolve('paragraph', node.attr('text:style-name', ''), bctx.scope);
      let cat = heading ? 'h' + clamp(node.num('text:outline-level', st.outline || 1), 1, 6) : st.cat || (st.outline ? 'h' + clamp(st.outline, 1, 6) : null);
      const tocCat = cat && /^toc/.test(cat) ? cat : null;
      if (tocCat || bctx.hf || bctx.note) cat = 'normal';
      cat = cat || 'normal';
      const ref = cat === 'normal' || !st.base ? normal() : resolve('paragraph', st.base, null);
      const ctx = { runs: [], after: [], bookmarks: R.pendingBm.splice(0), eff: st.t, ref: ref.t, direct: {}, href: null, bctx, pre: cat === 'code' };
      inline(node.kids, ctx);
      const eff = st.p;

      /* Een nieuwe pagina: een eigen paginastijl, of een pagina-einde voor de alinea. */
      if (!bctx.nested && !bctx.hf) {
        if (R.firstMaster === undefined) R.firstMaster = st.master || '';
        else if (st.master || eff.breakBefore) out.push({ t: 'pb' });
        if (st.master) R.masters.add(st.master);
      }
      const small = (st.t.size || 11) <= 3;
      if (!ctx.runs.length && eff.rule && !bctx.nested) {
        out.push({ t: 'hr' });
        if (eff.breakAfter) out.push({ t: 'pb' });
        return;
      }
      if (!ctx.runs.length && small) { // opvulling, bijvoorbeeld de drager van een pagina-einde
        out.push(...ctx.after);
        if (eff.breakAfter && !bctx.nested) out.push({ t: 'pb' });
        return;
      }

      const p = { t: 'p', style: cat, runs: ctx.runs };
      if (eff.align && eff.align !== 'left') p.align = eff.align;
      const lh = cssLine(eff.line, st.t.size || 11);
      const lhRef = cssLine(ref.p.line, ref.t.size || 11);
      if (lh != null && (lhRef == null ? Math.abs(lh - LINE) > 0.04 : Math.abs(lh - lhRef) > 0.04)) p.lineHeight = round(clamp(lh, 0.6, 5), 2);
      if (eff.keepNext && cat === 'normal') p.keepNext = true;
      if (li && li.list) p.list = li.list;
      else if (!bctx.hf) {
        /* Lijstpunten houden de afstanden van Write; losse alinea's nemen die van het document over. */
        if (Math.abs((eff.before || 0) - (ref.p.before || 0)) >= 1) p.before = round(eff.before || 0, 1);
        if (Math.abs((eff.after || 0) - (ref.p.after || 0)) >= 1) p.after = round(eff.after || 0, 1);
        const left = (eff.left || 0) - (ref.p.left || 0);
        const first = (eff.firstLine || 0) - (ref.p.firstLine || 0);
        if (Math.abs(left) >= 2 && left > 0) p.indent = round(left / 28.35, 2);
        if (Math.abs(first) >= 2) p.firstLine = round(first / 28.35, 2);
      }
      if (/^h\d$/.test(cat)) {
        const label = li && li.label != null ? li.label : heading && node.attr('text:is-list-header', '') !== 'true' ? outlineLabel(clamp(node.num('text:outline-level', 1), 1, 10) - 1) : '';
        if (label && ctx.runs.length) ctx.runs.unshift({ t: 'text', text: label + ' ' });
      }
      if (cat === 'code') ctx.runs.forEach((r) => (r.t === 'text' ? (r.pre = true) : 0));
      else tidy(ctx.runs);
      if (tocCat || st.cat === 'tochead') p.tocCat = tocCat || 'tochead';
      if (st.tableHead) p.tableHead = true;
      if (st.listDepth && p.list && p.list.level === 0) {
        /* "List Bullet 2" is in Word een eigen lijst met meer inspringing; in Write een niveau dieper. */
        const prev = out[out.length - 1];
        if (prev && prev.t === 'p' && prev.list && prev.list.level >= st.listDepth - 1) Object.assign(p.list, { level: st.listDepth, inst: prev.list.inst, start: 1 });
      }
      p.tabs = eff.tabs;
      out.push(p);
      for (const name of ctx.bookmarks) if (name) R.bookmarks.set(name, p);
      out.push(...ctx.after);
      if (eff.breakAfter && !bctx.nested && !bctx.hf) out.push({ t: 'pb' });
    }

    /* Buren met dezelfde opmaak samenvoegen; spaties aan het begin en eind van de alinea tellen niet. */
    function tidy(runs) {
      for (let i = 1; i < runs.length; i++) {
        const a = runs[i - 1];
        const b = runs[i];
        if (a.t === 'text' && b.t === 'text' && D.sameFmt(a, b)) {
          a.text += b.text;
          runs.splice(i--, 1);
        }
      }
      const first = runs[0];
      if (first && first.t === 'text') first.text = first.text.replace(/^ +/, '');
      const last = runs[runs.length - 1];
      if (last && last.t === 'text') last.text = last.text.replace(/ +$/, '');
      for (let i = runs.length - 1; i >= 0; i--) if (runs[i].t === 'text' && !runs[i].text) runs.splice(i, 1);
      const end = runs[runs.length - 1];
      if (end && end.t === 'br') runs.push({ t: 'br' }); // een regeleinde aan het eind moet zichtbaar blijven
    }

    function outlineLabel(lvl) {
      const o = env.named.get('outline|');
      if (!o || !o.levels[lvl] || o.levels[lvl].none) return '';
      const def = o.levels[lvl];
      R.outline[lvl] = R.outline[lvl] == null ? def.start || 1 : R.outline[lvl] + 1;
      R.outline.length = lvl + 1;
      return numberLabel(o.levels, R.outline, lvl);
    }

    function list(node, lc, bctx, out) {
      const top = !lc;
      const styleName = node.attr('text:style-name', '') || (lc && lc.styleName) || '';
      const level = top ? 0 : Math.min(9, lc.level + 1);
      let inst;
      if (top) {
        inst = 'o' + (++R.lists);
        const prev = R.lastByStyle[styleName];
        /* Doornummeren na een onderbreking: de teller van de vorige lijst met deze stijl loopt door. */
        R.counters[inst] = node.attr('text:continue-numbering', '') === 'true' && prev ? R.counters[prev].slice() : [];
        R.lastByStyle[styleName] = inst;
      } else inst = lc.inst;
      const ls = env.autoContent.get('list|' + styleName) || env.named.get('list|' + styleName) || env.autoStyles.get('list|' + styleName);
      const def = (ls && ls.levels[level]) || { ordered: false, start: 1 };
      const counters = R.counters[inst];
      for (const item of node.children()) {
        if (item.local !== 'list-item' && item.local !== 'list-header') continue;
        const header = item.local === 'list-header' || def.none;
        if (!header) {
          const start = item.num('text:start-value', NaN);
          counters[level] = isFinite(start) ? start : counters[level] == null ? def.start || 1 : counters[level] + 1;
          counters.length = level + 1;
        }
        let used = false;
        for (const k of item.children()) {
          if (k.local === 'p' || k.local === 'h') {
            const heads = k.local === 'h' || /^h\d$/.test(resolve('paragraph', k.attr('text:style-name', ''), bctx.scope).cat || '');
            if (header || heads) {
              para(k, bctx, out, { label: header || !def.ordered ? '' : numberLabel(ls ? ls.levels : [], counters, level) });
              continue;
            }
            para(k, bctx, out, { list: { inst, level, ordered: def.ordered, type: def.type || null, start: counters[level], cont: used } });
            used = true;
          } else if (k.local === 'list') list(k, { inst, level, styleName }, bctx, out);
          else blocks([k], bctx, out);
        }
      }
    }

    function table(node, bctx, out) {
      const tst = resolve('table', node.attr('table:style-name', ''), bctx.scope);
      if (!bctx.nested && !bctx.hf) {
        if (R.firstMaster === undefined) R.firstMaster = tst.master || '';
        else if (tst.master || tst.breakBefore) out.push({ t: 'pb' });
      }
      const widths = [];
      const rows = [];
      const walk = (kids, header) => {
        for (const k of kids) {
          if (k.local === 'table-column') {
            const cs = resolve('table-column', k.attr('table:style-name', ''), bctx.scope);
            const n = clamp(k.num('table:number-columns-repeated', 1), 1, 63);
            for (let i = 0; i < n && widths.length < 63; i++) widths.push(cs.colWidth || cs.colRel || 0);
          } else if (k.local === 'table-columns' || k.local === 'table-header-columns' || k.local === 'table-column-group') walk(k.children(), header);
          else if (k.local === 'table-header-rows') walk(k.children(), true);
          else if (k.local === 'table-rows' || k.local === 'table-row-group') walk(k.children(), header);
          else if (k.local === 'table-row') rows.push({ node: k, header });
        }
      };
      walk(node.children(), false);
      const total = widths.reduce((a, b) => a + b, 0);
      const known = widths.length && widths.every((w) => w > 0);
      const t = { t: 'table', rows: [] };
      const sized = new Set();
      for (const row of rows) {
        const cells = [];
        let col = 0;
        for (const c of row.node.children()) {
          if (c.local === 'covered-table-cell') {
            col += clamp(c.num('table:number-columns-repeated', 1), 1, 63);
            continue;
          }
          if (c.local !== 'table-cell') continue;
          const cs = resolve('table-cell', c.attr('table:style-name', ''), bctx.scope);
          const cell = {
            blocks: [], header: row.header, colspan: clamp(c.num('table:number-columns-spanned', 1), 1, 63), rowspan: clamp(c.num('table:number-rows-spanned', 1), 1, 999),
            fill: cs.fill && cs.fill !== 'ffffff' ? cs.fill : null,
          };
          if (cell.fill === 'f4f2ed') { // de kleur van een kopcel in Write
            cell.header = true;
            cell.fill = null;
          }
          /* Write bewaart de kolombreedte op de eerste cel van de kolom. */
          if (known && cell.colspan === 1 && !sized.has(col)) {
            sized.add(col);
            cell.width = round((widths[col] / total) * 100, 1);
          }
          blocks(c.children(), Object.assign({}, bctx, { nested: true, cell: true }), cell.blocks);
          while (cell.blocks.length > 1) {
            const last = cell.blocks[cell.blocks.length - 1];
            if (last.t === 'p' && !last.runs.length && !last.list) cell.blocks.pop();
            else break;
          }
          if (!cell.blocks.length) cell.blocks.push({ t: 'p', style: 'normal', runs: [] });
          /* LibreOffice geeft kopcellen de alineastijl "Table Heading" (vet en gecentreerd). */
          if (cell.blocks.every((b) => b.t === 'p' && b.tableHead)) {
            cell.header = true;
            cell.blocks.forEach((b) => delete b.align);
          }
          cells.push(cell);
          col += cell.colspan;
        }
        if (cells.length) t.rows.push({ cells });
      }
      if (t.rows.length) out.push(t);
    }

    function toc(node, bctx, out) {
      const res = { t: 'toc', title: 'Inhoudsopgave', cached: [] };
      const body = node.child('index-body');
      const inner = [];
      if (body) blocks(body.children(), { nested: true, scope: bctx.scope, toc: true }, inner);
      for (const b of inner) {
        if (b.t !== 'p') continue;
        const at = b.runs.map((r) => r.t).lastIndexOf('tab');
        const label = plainText(at >= 0 ? b.runs.slice(0, at) : b.runs).replace(/\s+/g, ' ').trim();
        const page = at >= 0 ? plainText(b.runs.slice(at + 1)).trim() : '';
        if (b.inTitle || b.tocCat === 'tochead') res.title = label || res.title;
        else if (label) res.cached.push({ text: label, page: /^\d+$/.test(page) ? page : '' });
      }
      if (bctx.nested) return;
      out.push(res);
    }

    function blocks(kids, bctx, out) {
      for (const k of kids) {
        if (typeof k === 'string') continue;
        switch (k.local) {
          case 'p': case 'h': para(k, bctx, out); break;
          case 'list': list(k, null, bctx, out); break;
          case 'table': table(k, bctx, out); break;
          case 'table-of-content': toc(k, bctx, out); break;
          case 'index-title': {
            const from = out.length;
            blocks(k.children(), bctx, out);
            for (let i = from; i < out.length; i++) out[i].inTitle = true;
            break;
          }
          case 'section': case 'index-body': case 'alphabetical-index': case 'illustration-index': case 'table-index': case 'object-index':
          case 'user-index': case 'bibliography': case 'numbered-paragraph':
            blocks(k.children(), bctx, out);
            break;
          case 'frame': case 'a': {
            /* Een afbeelding die aan de pagina hangt in plaats van in een alinea staat. */
            const ctx = { runs: [], after: [], bookmarks: [], eff: {}, ref: {}, direct: {}, href: null, bctx };
            inline([k], ctx);
            if (ctx.runs.length) out.push({ t: 'p', style: 'normal', runs: ctx.runs });
            out.push(...ctx.after);
            break;
          }
          case 'tracked-changes': if (k.children('changed-region').length) R.stats.tracked = true; break; // de tekst zelf staat al in de eindvorm
          default: // formulieren, declaraties: niets om te tonen
        }
      }
    }

    return { blocks, resolve, R };
  }

  /* Eén kop- of voettekst → { left, center, right }. */
  function readHf(node, reader) {
    const res = { left: '', center: '', right: '' };
    if (!node) return res;
    const out = [];
    reader.blocks(node.children(), { hf: true, nested: true, scope: 'styles' }, out);
    for (const b of out) {
      if (b.t === 'table') {
        for (const row of b.rows) {
          const cells = row.cells.map((c) => c.blocks.map((x) => (x.t === 'p' ? plainText(x.runs) : '')).join(' ').replace(/\s+/g, ' ').trim());
          if (cells.length === 1) M.hfMerge(res, { left: cells[0] });
          else if (cells.length === 2) M.hfMerge(res, { left: cells[0], right: cells[1] });
          else if (cells.length >= 3) M.hfMerge(res, { left: cells[0], center: cells[1], right: cells.slice(2).join(' ') });
        }
        continue;
      }
      if (b.t !== 'p') continue;
      const parts = [''];
      for (const r of b.runs) {
        if (r.t === 'tab') parts.push('');
        else if (r.t === 'text') parts[parts.length - 1] += r.text;
        else if (r.t === 'br') parts[parts.length - 1] += ' ';
      }
      if (!parts.some((s) => s.trim())) continue;
      const align = b.align || 'left';
      if (parts.length === 1) M.hfMerge(res, { [align === 'center' ? 'center' : align === 'right' ? 'right' : 'left']: parts[0].replace(/\s+/g, ' ').trim() });
      else M.hfMerge(res, M.hfSplit(parts, (b.tabs && b.tabs[0]) || 'center'));
    }
    for (const k of ['left', 'center', 'right']) res[k] = res[k].slice(0, 300);
    return res;
  }

  const startsWith = (b, at, text) => {
    for (let i = 0; i < text.length; i++) if (b[at + i] !== text.charCodeAt(i)) return false;
    return true;
  };
  /* Een .odt begint met het onverpakte bestand "mimetype"; daaraan is het ook met een andere extensie te herkennen. */
  function sniff(b) {
    return !!b && b.length > 80 && b[0] === 0x50 && b[1] === 0x4b && startsWith(b, 30, 'mimetype') &&
      (startsWith(b, 38, MIME) && !/[a-z-]/.test(String.fromCharCode(b[38 + MIME.length])) || startsWith(b, 38, MIME + '-template'));
  }

  async function read(bytes, info) {
    bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (D.isOle(bytes)) throw new Error(D.oleReason(bytes, 'OpenDocument-bestand'));
    let zip;
    try {
      zip = await Z.read(bytes);
    } catch (e) {
      throw new Error('dit is geen OpenDocument-bestand (het is geen zip)');
    }
    if (!zip.has('content.xml')) {
      if (zip.has('[Content_Types].xml') && zip.names.some((n) => /^word\//.test(n))) return D.read(bytes, info); // een Word-document met de verkeerde extensie
      throw new Error('dit is geen OpenDocument-tekstbestand (content.xml ontbreekt)');
    }
    const type = zip.has('mimetype') ? (await zip.text('mimetype')).trim() : MIME;
    if (/opendocument\.(spreadsheet|presentation|graphics)/.test(type)) {
      throw new Error('dit is geen tekstdocument maar een ' + (/spreadsheet/.test(type) ? 'rekenblad' : /presentation/.test(type) ? 'presentatie' : 'tekening') + ' in OpenDocument-formaat');
    }
    if (zip.has('META-INF/manifest.xml') && /<manifest:encryption-data\b/.test(await zip.text('META-INF/manifest.xml'))) {
      throw new Error('het bestand is met een wachtwoord beveiligd; open het in het programma waarmee het is gemaakt en sla het op zonder wachtwoord');
    }
    const parse = async (name) => {
      if (!zip.has(name)) return null;
      try {
        return X.parse(await zip.text(name));
      } catch (e) {
        throw new Error('het bestand is beschadigd (' + name + ' is niet te lezen)');
      }
    };
    const content = await parse('content.xml');
    const styles = await parse('styles.xml');
    const body = content.path('body', 'text');
    if (!body) throw new Error('dit OpenDocument-bestand bevat geen tekstdocument');

    const fonts = new Map();
    for (const doc of [styles, content]) {
      const decls = doc && doc.child('font-face-decls');
      for (const f of decls ? decls.children('font-face') : []) {
        fonts.set(f.attr('style:name', ''), f.attr('svg:font-family', f.attr('style:name', '')).split(',')[0].replace(/["']/g, '').trim());
      }
    }
    const named = new Map();
    const autoStyles = new Map();
    const autoContent = new Map();
    if (styles) {
      readStyles(styles.child('styles'), named, fonts, false);
      readStyles(styles.child('automatic-styles'), autoStyles, fonts, true);
    }
    readStyles(content.child('styles'), named, fonts, false); // plat xml: alles in één bestand
    readStyles(content.child('automatic-styles'), autoContent, fonts, true);

    const images = new Map();
    for (const name of zip.names) {
      const ext = (/\.([a-z0-9]+)$/i.exec(name) || [])[1];
      const mime = IMG[String(ext || '').toLowerCase()];
      if (!mime || /^(META-INF|Thumbnails)\//.test(name) || zip.size(name) > 40e6) continue;
      images.set(name, { src: 'data:' + mime + ';base64,' + Z.toBase64(await zip.bytes(name)) });
    }

    const m = { title: (info && info.title) || 'Document', page: Pages.normalizePage(), hf: Pages.normalizeHf({}), blocks: [], notes: new Map(), comments: [], lists: {}, listCount: 0 };
    const reader = makeReader({ images, m, named, autoStyles, autoContent });
    const R = reader.R;
    reader.blocks(body.children(), {}, m.blocks);

    /* Opmerkingen: antwoorden bij hun opmerking, en alleen wat aan tekst hangt. */
    for (const c of R.order) {
      const parent = c.parent && R.annos.get(c.parent);
      if (parent && parent !== c) {
        let top = parent;
        for (let i = 0; i < 20 && top.parent && R.annos.get(top.parent); i++) top = R.annos.get(top.parent);
        top.replies.push({ author: c.author, text: c.text, created: c.created });
        c.reply = true;
      }
    }
    for (const c of R.order) {
      if (c.reply || !R.marked.has(c.id)) continue;
      c.replies.sort((a, b) => a.created - b.created);
      m.comments.push({ id: c.id, author: c.author, text: c.text, created: c.created, resolved: c.resolved, replies: c.replies });
    }

    /* Pagina-instelling en kop- en voettekst: van de paginastijl waarmee het document begint. */
    const masters = styles && styles.child('master-styles') ? styles.child('master-styles').children('master-page') : [];
    const master = masters.find((x) => x.attr('style:name') === R.firstMaster) || masters.find((x) => x.attr('style:name') === 'Standard') || masters[0];
    let differs = false;
    if (master) {
      const layouts = styles.child('automatic-styles') ? styles.child('automatic-styles').children('page-layout') : [];
      const layoutOf = (mp) => layouts.find((l) => l.attr('style:name') === mp.attr('style:page-layout-name'));
      const setup = (mp) => {
        const pr = layoutOf(mp) && layoutOf(mp).child('page-layout-properties');
        return pr ? ['page-width', 'page-height', 'margin-top', 'margin-bottom', 'margin-left', 'margin-right'].map((k) => pr.attr('fo:' + k, '')).join('/') : '';
      };
      differs = masters.some((x) => R.masters.has(x.attr('style:name')) && x !== master && setup(x) !== setup(master));
      const next = masters.find((x) => x.attr('style:name') === master.attr('style:next-style-name', '') && x !== master);
      const main = next || master; // de stijl van de vervolgpagina's bepaalt de gewone kop- en voettekst
      const lay = layoutOf(master) || layoutOf(main);
      const pr = lay && lay.child('page-layout-properties');
      const shown = (n) => n && n.attr('style:display', 'true') !== 'false';
      const header = shown(main.child('header')) ? main.child('header') : null;
      const footer = shown(main.child('footer')) ? main.child('footer') : null;
      if (pr) {
        const mm = (v, fallback) => (pt(v) == null ? fallback : (pt(v) * 25.4) / 72);
        const all = pr.attr('fo:margin', '');
        const side = (k) => mm(pr.attr('fo:margin-' + k, all), 20);
        /* De ruimte voor de kop- en voettekst hoort in Write bij de marge. */
        const room = (n, el) => {
          const hp = n && lay.child(el) && lay.child(el).child('header-footer-properties');
          return hp ? mm(hp.attr('svg:height', hp.attr('fo:min-height', '')), 0) || 0 : 0;
        };
        const w = mm(pr.attr('fo:page-width', ''), 210);
        const h = mm(pr.attr('fo:page-height', ''), 297);
        m.page = M.pageFromMm(w, h, {
          top: round(side('top') + room(main.child('header'), 'header-style'), 1), bottom: round(side('bottom') + room(main.child('footer'), 'footer-style'), 1),
          left: round(side('left'), 1), right: round(side('right'), 1),
        });
      }
      m.hf.header = readHf(header, reader);
      m.hf.footer = readHf(footer, reader);
      const hFirst = next ? master.child('header') : main.child('header-first');
      const fFirst = next ? master.child('footer') : main.child('footer-first');
      if (next || hFirst || fFirst) {
        m.hf.firstPage = { different: true, header: readHf(shown(hFirst) ? hFirst : null, reader), footer: readHf(shown(fFirst) ? fFirst : null, reader) };
      }
    }

    /* Bladwijzers op koppen: Pillar schrijft er zelf een bij elke kop (h_…) en vindt zo de oude id terug. */
    for (const [name, p] of R.bookmarks) {
      const own = /^h_([a-z0-9]+)$/.exec(name);
      if (own && /^h\d$/.test(p.style) && !p.id) p.id = 'h-' + own[1];
    }
    M.finish(m);
    const heads = m.blocks.filter((b) => b.t === 'p' && /^h\d$/.test(b.style) && b.id);
    const target = (name) => {
      const p = R.bookmarks.get(name);
      if (p && p.id) return '#' + p.id;
      /* LibreOffice verwijst naar een kop met haar tekst: "#1.Inleiding|outline". */
      const text = decodeURIComponent(name.replace(/\|outline$/, '').replace(/%(?![0-9a-f]{2})/gi, '%25')).replace(/\s+/g, ' ').trim();
      const h = heads.find((x) => plainText(x.runs).replace(/\s+/g, ' ').trim() === text) || heads.find((x) => text.endsWith(plainText(x.runs).replace(/\s+/g, ' ').trim()));
      return h ? '#' + h.id : '';
    };
    D.eachRun(m.blocks, (r) => {
      if (r.href && r.href.startsWith('#bm:')) r.href = target(r.href.slice(4));
    });

    if (info) {
      const st = R.stats;
      const n = (count, one, many) => (count === 1 ? '1 ' + one : count + ' ' + many);
      const notes = [];
      if (st.tracked) notes.push('bijgehouden wijzigingen zijn doorgevoerd: ingevoegde tekst staat erin, verwijderde tekst niet');
      if (st.images) notes.push(n(st.images, 'afbeelding in een formaat dat Pillar niet kent is overgeslagen', 'afbeeldingen in een formaat dat Pillar niet kent zijn overgeslagen'));
      if (st.drawings) notes.push(n(st.drawings, 'grafiek of tekening is overgeslagen', 'grafieken of tekeningen zijn overgeslagen'));
      if (differs) notes.push('het document heeft pagina\'s met een eigen pagina-instelling; die van de eerste pagina geldt nu voor het hele document');
      if (st.hfImages) notes.push('afbeeldingen in de kop- of voettekst zijn weggelaten');
      if (st.boxes) notes.push(n(st.boxes, 'tekstvak staat als gewone alinea in de tekst', 'tekstvakken staan als gewone alinea\'s in de tekst'));
      if (st.endnotes) notes.push('eindnoten zijn voetnoten geworden');
      if (notes.length) info.notes = (Array.isArray(info.notes) ? info.notes : []).concat(notes);
    }
    if (zip.has('meta.xml') && info) {
      try {
        const meta = X.parse(await zip.text('meta.xml'));
        const t = meta.find('title');
        if (t && t.text().trim() && !info.title) info.title = t.text().trim().slice(0, 120);
      } catch (e) { /* zonder titel verder */ }
    }
    return M.toData(m);
  }

  const api = { read, write: null, sniff, pt };
  /* ====================== Schrijven ====================== */
  const NS = ' xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"' +
    ' xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"' +
    ' xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"' +
    ' xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0"' +
    ' xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"' +
    ' xmlns:loext="urn:org:documentfoundation:names:experimental:office:xmlns:loext:1.0" office:version="1.3"';
  const P = (v) => round(v, 2) + 'pt';
  const pct = (lh) => Math.round((lh / LINE) * 100) + '%';
  const PARENT = { normal: 'Standard', title: 'Title', subtitle: 'Subtitle', quote: 'Quotations', code: 'Preformatted_20_Text' };
  const LIST_IND = 26; // punten per niveau, zoals in Write

  function textXml(text) {
    let out = '';
    for (const part of String(text).split(/(\t|\n)/)) {
      if (part === '\t') out += '<text:tab/>';
      else if (part === '\n') out += '<text:line-break/>';
      else if (part) {
        out += esc(part).replace(/^ /, '<text:s/>').replace(/ {2,}/g, (s) => ' <text:s' + (s.length > 2 ? ' text:c="' + (s.length - 1) + '"' : '') + '/>');
      }
    }
    return out;
  }
  const fontFace = (name) => tag('style:font-face', {
    'style:name': name, 'svg:font-family': / /.test(name) ? "'" + name + "'" : name,
    'style:font-family-generic': /courier|mono|consol/i.test(name) ? 'modern' : /times|georgia|garamond|serif/i.test(name) && !/sans/i.test(name) ? 'roman' : 'swiss',
    'style:font-pitch': /courier|mono|consol/i.test(name) ? 'fixed' : 'variable',
  });

  /* De vaste stijlen: wat Write toont als gewone tekst, titel, koppen, citaat en code. */
  function namedStyles() {
    const ps = (name, o) => tag('style:style', {
      'style:name': name, 'style:display-name': /_/.test(name) ? decodeName(name) : null, 'style:family': 'paragraph', 'style:parent-style-name': o.parent === undefined ? 'Standard' : o.parent,
      'style:next-style-name': o.next || null, 'style:default-outline-level': o.outline || null, 'style:class': o.cls || 'text',
    }, '<style:paragraph-properties' + (o.p || '') + '/>' + (o.t ? '<style:text-properties' + o.t + '/>' : ''));
    const sp = (before, after, lh) => ' fo:margin-top="' + P(before) + '" fo:margin-bottom="' + P(after) + '"' + (lh ? ' fo:line-height="' + pct(lh) + '"' : '');
    const size = (n) => ' fo:font-size="' + n + 'pt" style:font-size-asian="' + n + 'pt" style:font-size-complex="' + n + 'pt"';
    const bold = ' fo:font-weight="bold" style:font-weight-asian="bold" style:font-weight-complex="bold"';
    const ital = ' fo:font-style="italic" style:font-style-asian="italic" style:font-style-complex="italic"';
    const head = (n, o) => ps('Heading_20_' + n, { next: 'Standard', outline: n, p: sp(o.before, o.after, o.lh) + ' fo:keep-with-next="always"', t: size(o.size) + bold + (o.i ? ital : '') + (o.color ? ' fo:color="#' + o.color + '"' : '') });
    const ts = (name, t) => tag('style:style', { 'style:name': name, 'style:display-name': /_/.test(name) ? decodeName(name) : null, 'style:family': 'text' }, t ? '<style:text-properties' + t + '/>' : '');
    let levels = '';
    for (let l = 1; l <= 10; l++) levels += '<text:outline-level-style text:level="' + l + '" style:num-format=""/>';
    return '<style:default-style style:family="paragraph"><style:paragraph-properties fo:orphans="2" fo:widows="2" style:tab-stop-distance="1.25cm" style:writing-mode="lr-tb"/>' +
      '<style:text-properties style:font-name="Arial" fo:font-size="11pt" fo:language="nl" fo:country="NL" style:font-name-asian="Arial" style:font-size-asian="11pt" style:font-name-complex="Arial" style:font-size-complex="11pt" fo:hyphenate="false"/></style:default-style>' +
      '<style:default-style style:family="table"><style:table-properties table:border-model="collapsing"/></style:default-style>' +
      '<style:default-style style:family="graphic"><style:graphic-properties draw:shadow="hidden"/></style:default-style>' +
      ps('Standard', { parent: null, p: sp(0, 8, 1.5) }) +
      ps('Title', { next: 'Standard', cls: 'chapter', p: sp(0, 10, 1.2), t: size(26) + bold }) +
      ps('Subtitle', { next: 'Standard', cls: 'chapter', p: sp(0, 12, 1.3), t: size(14) + ' fo:color="#666666"' }) +
      head(1, { size: 18, before: 16, after: 6, lh: 1.25 }) + head(2, { size: 14, before: 14, after: 4, lh: 1.3 }) +
      head(3, { size: 12, before: 12, after: 4, lh: 1.3, color: '444444' }) + head(4, { size: 11, before: 10, after: 4, lh: 1.3, color: '444444', i: true }) +
      head(5, { size: 11, before: 10, after: 4, lh: 1.3, color: '444444', i: true }) + head(6, { size: 11, before: 10, after: 4, lh: 1.3, color: '444444', i: true }) +
      ps('Quotations', { cls: 'html', p: sp(8, 8) + ' fo:margin-left="0pt" fo:margin-right="0pt" fo:padding-left="11pt" fo:padding-right="0pt" fo:padding-top="0pt" fo:padding-bottom="0pt"' +
        ' fo:border-left="2.25pt solid #c9c5ba" fo:border-right="none" fo:border-top="none" fo:border-bottom="none"', t: ital + ' fo:color="#444444"' }) +
      ps('Preformatted_20_Text', { cls: 'html', p: sp(0, 8, 1.45) + ' fo:background-color="#f4f2ed" fo:padding-top="8pt" fo:padding-bottom="8pt" fo:padding-left="10pt" fo:padding-right="10pt" fo:border="0.06pt solid #f4f2ed"',
        t: ' style:font-name="Courier New" style:font-name-asian="Courier New" style:font-name-complex="Courier New"' + size(10) }) +
      ps('List_20_Paragraph', { cls: 'list', p: sp(0, 2) }) +
      ps('Table_20_Contents', { cls: 'extra', p: sp(0, 0) }) +
      ps('Header', { cls: 'extra', p: sp(0, 0, LINE), t: size(9) + ' fo:color="#555555"' }) +
      ps('Footer', { cls: 'extra', p: sp(0, 0, LINE), t: size(9) + ' fo:color="#555555"' }) +
      ps('Footnote', { cls: 'extra', p: sp(0, 2, 1.3) + ' fo:margin-left="0.5cm" fo:margin-right="0cm" fo:text-indent="-0.5cm" style:auto-text-indent="false"', t: size(9) }) +
      ps('Contents_20_Heading', { cls: 'index', p: sp(0, 6, 1.3), t: size(14) + bold }) +
      ps('Contents_20_1', { cls: 'index', p: sp(0, 3) + ' fo:margin-left="0pt"' }) +
      ps('Contents_20_2', { cls: 'index', p: sp(0, 3) + ' fo:margin-left="16pt"' }) +
      ps('Contents_20_3', { cls: 'index', p: sp(0, 3) + ' fo:margin-left="32pt"' }) +
      ts('Internet_20_link', ' fo:color="#2b5fc7" style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"') +
      ts('Index_20_Link', '') + ts('Footnote_20_Symbol', '') + ts('Footnote_20_anchor', ' style:text-position="super 58%" fo:color="#2b5fc7"') +
      '<text:outline-style style:name="Outline">' + levels + '</text:outline-style>' +
      '<text:notes-configuration text:note-class="footnote" text:citation-style-name="Footnote_20_Symbol" text:citation-body-style-name="Footnote_20_anchor" style:num-format="1" text:start-value="0" text:footnotes-position="page" text:start-numbering-at="document"/>';
  }

  async function write(data, info) {
    const m = M.fromData(data, info && info.title);
    const d = Pages.dims(m.page);
    const images = await D.gatherImages(m, true);
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const files = [];
    const manifest = [];
    const fonts = new Set(['Arial', 'Courier New']);

    /* Automatische stijlen: elke eigen combinatie van opmaak krijgt één stijl. */
    const pStyles = new Map();
    const tStyles = new Map();
    let auto = '';
    function pStyle(parent, o) {
      let attrs = '';
      let kids = '';
      let text = '';
      if (o.align) attrs += ' fo:text-align="' + ({ left: 'start', right: 'end' }[o.align] || o.align) + '"';
      if (o.lineHeight) attrs += ' fo:line-height="' + pct(o.lineHeight) + '"';
      if (o.before != null) attrs += ' fo:margin-top="' + P(o.before) + '"';
      if (o.after != null) attrs += ' fo:margin-bottom="' + P(o.after) + '"';
      if (o.indent || o.firstLine) attrs += ' fo:margin-left="' + round(o.indent || 0, 3) + 'cm" fo:margin-right="0cm" fo:text-indent="' + round(o.firstLine || 0, 3) + 'cm" style:auto-text-indent="false"';
      if (o.keepNext) attrs += ' fo:keep-with-next="always"';
      if (o.pb) attrs += ' fo:break-before="page"';
      if (o.rule) attrs += ' fo:border-bottom="0.75pt solid #b9b5aa" fo:border-top="none" fo:border-left="none" fo:border-right="none" fo:padding="0pt"';
      if (o.tiny) text = ' fo:font-size="2pt" style:font-size-asian="2pt" style:font-size-complex="2pt"';
      if (o.tabs) kids = '<style:tab-stops>' + o.tabs.map((t) => tag('style:tab-stop', { 'style:position': P(t.pos), 'style:type': t.type, 'style:leader-style': t.dots ? 'dotted' : null, 'style:leader-text': t.dots ? '.' : null })).join('') + '</style:tab-stops>';
      if (!attrs && !kids && !text) return parent;
      const key = parent + attrs + kids + text;
      if (!pStyles.has(key)) {
        const name = 'P' + (pStyles.size + 1);
        pStyles.set(key, name);
        auto += '<style:style style:name="' + name + '" style:family="paragraph" style:parent-style-name="' + parent + '"><style:paragraph-properties' + attrs + (kids ? '>' + kids + '</style:paragraph-properties>' : '/>') +
          (text ? '<style:text-properties' + text + '/>' : '') + '</style:style>';
      }
      return pStyles.get(key);
    }
    function tStyle(r) {
      let a = '';
      if (r.font) {
        fonts.add(r.font);
        a += ' style:font-name="' + X.attr(r.font) + '" style:font-name-asian="' + X.attr(r.font) + '" style:font-name-complex="' + X.attr(r.font) + '"';
      }
      if (r.b) a += ' fo:font-weight="bold" style:font-weight-asian="bold" style:font-weight-complex="bold"';
      if (r.i) a += ' fo:font-style="italic" style:font-style-asian="italic" style:font-style-complex="italic"';
      if (r.u) a += ' style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"';
      if (r.s) a += ' style:text-line-through-style="solid" style:text-line-through-type="single"';
      if (r.va) a += ' style:text-position="' + (r.va === 'sup' ? 'super' : 'sub') + ' 58%"';
      if (r.color) a += ' fo:color="#' + r.color + '"';
      if (r.back) a += ' fo:background-color="#' + r.back + '"';
      if (r.size) a += ' fo:font-size="' + P(r.size) + '" style:font-size-asian="' + P(r.size) + '" style:font-size-complex="' + P(r.size) + '"';
      if (!a) return null;
      if (!tStyles.has(a)) {
        tStyles.set(a, 'T' + (tStyles.size + 1));
        auto += '<style:style style:name="' + tStyles.get(a) + '" style:family="text"><style:text-properties' + a + '/></style:style>';
      }
      return tStyles.get(a);
    }

    /* Koppen krijgen een bladwijzer, zodat de inhoudsopgave en koppelingen ernaar kunnen wijzen. */
    const heads = new Map();
    for (const b of m.blocks) if (b.t === 'p' && b.id) heads.set(b.id, 'h_' + b.id.slice(2));

    /* Opmerkingen: waar elk begint en eindigt. */
    const first = new Map();
    const last = new Map();
    D.eachRun(m.blocks, (r) => {
      for (const id of r.cmt || []) {
        if (!first.has(id)) first.set(id, r);
        last.set(id, r);
      }
    });
    const cmts = new Map();
    m.comments.forEach((c, i) => {
      if (!first.has(c.id)) {
        let host = m.blocks.filter((b) => b.t === 'p').pop();
        if (!host) m.blocks.push((host = { t: 'p', style: 'normal', runs: [] }));
        const r = { t: 'text', text: '', cmt: [c.id] };
        host.runs.push(r);
        first.set(c.id, r);
        last.set(c.id, r);
      }
      cmts.set(c.id, { c, name: 'pillar_cmt_' + (i + 1) });
    });
    const annotation = (name, c, parent, resolved) => tag('office:annotation', { 'office:name': name, 'loext:parent-name': parent || null, 'loext:resolved': resolved ? 'true' : null },
      '<dc:creator>' + esc(c.author || 'Pillar') + '</dc:creator><dc:date>' + new Date(c.created || Date.now()).toISOString().replace(/\.\d+Z$/, 'Z') + '</dc:date>' +
      String(c.text || '').split('\n').map((line) => '<text:p>' + textXml(line) + '</text:p>').join(''));

    const mediaOf = new Map();
    function media(src) {
      if (mediaOf.has(src)) return mediaOf.get(src);
      const im = images.get(src);
      let res = null;
      if (im) {
        const svg = !!im.svg; // LibreOffice toont svg zelf; de png is alleen voor Word nodig
        const ext = svg ? 'svg' : im.ext;
        const name = 'Pictures/image' + (mediaOf.size + 1) + '.' + ext;
        files.push({ name, data: svg ? im.svg : im.bytes, store: !svg });
        manifest.push({ path: name, type: svg ? 'image/svg+xml' : im.type });
        res = { name, type: svg ? 'image/svg+xml' : im.type, im };
      }
      mediaOf.set(src, res);
      return res;
    }
    let drawSeq = 0;
    let frameStyle = false;
    function imageXml(r, ctx) {
      const got = media(r.src);
      if (!got) {
        const label = r.alt || (/^https?:/i.test(r.src) ? r.src : '');
        return label ? textXml('[' + label + ']') : '';
      }
      const box = D.imageBox(r, got.im, ctx.width);
      frameStyle = true;
      const xml = tag('draw:frame', { 'draw:style-name': 'fr1', 'draw:name': 'Afbeelding ' + (++drawSeq), 'text:anchor-type': 'as-char', 'svg:width': P(box.w * 0.75), 'svg:height': P(box.h * 0.75), 'draw:z-index': 0 },
        tag('draw:image', { 'xlink:href': got.name, 'xlink:type': 'simple', 'xlink:show': 'embed', 'xlink:actuate': 'onLoad', 'draw:mime-type': got.type }) +
        (r.alt ? '<svg:desc>' + esc(r.alt) + '</svg:desc>' : ''));
      const href = M.safeHref(r.href);
      return href && href[0] !== '#' ? tag('draw:a', { 'xlink:type': 'simple', 'xlink:href': href }, xml) : xml;
    }

    const noteNums = new Map();
    function runXml(r, ctx) {
      let pre = '';
      let post = '';
      for (const id of r.cmt || []) {
        const got = cmts.get(id);
        if (!got) continue;
        if (first.get(id) === r) {
          pre += annotation(got.name, got.c, null, got.c.resolved) + got.c.replies.map((rp, i) => annotation(got.name + '_' + (i + 1), rp, got.name, got.c.resolved)).join('');
        }
        if (last.get(id) === r) post += got.c.replies.map((rp, i) => '<office:annotation-end office:name="' + got.name + '_' + (i + 1) + '"/>').join('') + '<office:annotation-end office:name="' + got.name + '"/>';
      }
      let body = '';
      if (r.t === 'br') body = '<text:line-break/>';
      else if (r.t === 'tab') body = '<text:tab/>';
      else if (r.t === 'img') body = imageXml(r, ctx);
      else if (r.t === 'fn') {
        if (m.notes.has(r.id) && !ctx.cellNote) {
          if (!noteNums.has(r.id)) noteNums.set(r.id, noteNums.size + 1);
          const n = noteNums.get(r.id);
          body = '<text:note text:id="ftn' + n + '" text:note-class="footnote"><text:note-citation>' + n + '</text:note-citation><text:note-body><text:p text:style-name="Footnote">' +
            textXml(plainText(m.notes.get(r.id))) + '</text:p></text:note-body></text:note>';
        }
      } else if (r.t === 'text' && r.text) {
        const st = tStyle(r);
        body = st ? '<text:span text:style-name="' + st + '">' + textXml(r.text) + '</text:span>' : textXml(r.text);
      }
      return pre + body + post;
    }
    function runsXml(runs, ctx) {
      let out = '';
      let i = 0;
      while (i < runs.length) {
        const href = M.safeHref(runs[i].href);
        const anchor = href && href[0] === '#' ? heads.get(href.slice(1)) : null;
        if (!href || (href[0] === '#' && !anchor) || runs[i].t === 'img') {
          out += runXml(runs[i++], ctx);
          continue;
        }
        let inner = '';
        while (i < runs.length && M.safeHref(runs[i].href) === href && runs[i].t !== 'img') inner += runXml(runs[i++], ctx);
        out += tag('text:a', { 'xlink:type': 'simple', 'xlink:href': anchor ? '#' + anchor : href, 'text:style-name': 'Internet_20_link', 'text:visited-style-name': 'Internet_20_link' }, inner);
      }
      return out;
    }

    function pXml(p, ctx, o) {
      const heading = /^h[1-6]$/.test(p.style);
      const parent = heading ? 'Heading_20_' + p.style[1] : p.list ? 'List_20_Paragraph' : p.loose && ctx.cell && p.style === 'normal' ? 'Table_20_Contents' : PARENT[p.style] || 'Standard';
      const props = { align: p.align && p.align !== 'left' ? p.align : null, lineHeight: p.lineHeight, before: p.before, after: p.after, pb: o.pb };
      if (props.after == null && o.endList) props.after = 10;
      if (!p.list) Object.assign(props, { indent: p.indent, firstLine: p.firstLine });
      if (p.keepNext && !heading) props.keepNext = true;
      const style = pStyle(parent, props);
      let body = runsXml(p.runs, ctx);
      const bm = p.id && heads.get(p.id);
      if (bm) body = '<text:bookmark-start text:name="' + bm + '"/>' + body + '<text:bookmark-end text:name="' + bm + '"/>';
      return heading ? '<text:h text:style-name="' + style + '" text:outline-level="' + p.style[1] + '">' + body + '</text:h>' : '<text:p text:style-name="' + style + '">' + body + '</text:p>';
    }

    /* Lijsten: elk lijstpunt een text:list-item, een dieper niveau als lijst binnen het punt. */
    const listNames = new Map();
    let listStyles = '';
    function listStyle(inst) {
      if (listNames.has(inst)) return listNames.get(inst);
      const name = 'L' + (listNames.size + 1);
      listNames.set(inst, name);
      const defs = m.lists[inst] || [];
      const bullets = ['\u2022', '\u25E6', '\u25AA'];
      let prev = defs.find(Boolean) || { ordered: false };
      let lv = '';
      for (let l = 0; l < 10; l++) {
        const def = defs[l] || prev;
        prev = def;
        const place = '<style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" text:list-tab-stop-position="' +
          P(LIST_IND * (l + 1)) + '" fo:text-indent="' + P(def.ordered ? -18 : -14) + '" fo:margin-left="' + P(LIST_IND * (l + 1)) + '"/></style:list-level-properties>';
        lv += def.ordered
          ? tag('text:list-level-style-number', { 'text:level': l + 1, 'style:num-suffix': '.', 'style:num-format': def.type || '1', 'text:start-value': defs[l] && def.start !== 1 ? def.start : null }, place)
          : tag('text:list-level-style-bullet', { 'text:level': l + 1, 'text:bullet-char': bullets[l % 3] }, place + '<style:text-properties style:font-name="Arial"/>');
      }
      listStyles += '<text:list-style style:name="' + name + '">' + lv + '</text:list-style>';
      return name;
    }
    function listXml(items, ctx, pb) {
      let out = '';
      const stack = [];
      const close = () => {
        const top = stack.pop();
        out += (top.open ? '</text:list-item>' : '') + '</text:list>';
      };
      items.forEach((p, i) => {
        const L = p.list.level;
        if (stack.length && stack[0].inst !== p.list.inst) while (stack.length) close();
        while (stack.length - 1 > L) close();
        while (stack.length - 1 < L) {
          const top = stack[stack.length - 1];
          if (top && !top.open) {
            out += '<text:list-item>';
            top.open = true;
          }
          out += stack.length ? '<text:list>' : '<text:list text:style-name="' + listStyle(p.list.inst) + '">';
          stack.push({ inst: p.list.inst, open: false });
        }
        const top = stack[L];
        const next = items[i + 1];
        const xml = pXml(p, ctx, { pb: pb && i === 0, endList: !(next && next.list.inst === p.list.inst && next.list.level >= L) });
        if (p.list.cont && top.open) out += xml;
        else {
          out += (top.open ? '</text:list-item>' : '') + '<text:list-item>' + xml;
          top.open = true;
        }
      });
      while (stack.length) close();
      return out;
    }

    let tblSeq = 0;
    const cellStyles = new Map();
    function cellStyle(fill) {
      const key = fill || '';
      if (!cellStyles.has(key)) {
        cellStyles.set(key, 'Cel' + (cellStyles.size + 1));
        auto += '<style:style style:name="' + cellStyles.get(key) + '" style:family="table-cell"><style:table-cell-properties fo:padding-top="4pt" fo:padding-bottom="4pt" fo:padding-left="6pt" fo:padding-right="6pt"' +
          ' fo:border="0.75pt solid #9a968c"' + (fill ? ' fo:background-color="#' + fill + '"' : '') + '/></style:style>';
      }
      return cellStyles.get(key);
    }
    function tblXml(t, ctx, pb) {
      /* Eerst het raster: welke cel op welke plek begint, en welke plekken een samengevoegde cel bedekt. */
      const grid = [];
      t.rows.forEach((row, ri) => {
        grid[ri] = grid[ri] || [];
        let col = 0;
        for (const c of row.cells) {
          while (grid[ri][col]) col++;
          const span = clamp(c.colspan, 1, 63 - Math.min(62, col));
          for (let dr = 0; dr < c.rowspan && ri + dr < t.rows.length; dr++) {
            grid[ri + dr] = grid[ri + dr] || [];
            for (let dc = 0; dc < span; dc++) grid[ri + dr][col + dc] = dr || dc ? 'covered' : { c, span, rows: Math.min(c.rowspan, t.rows.length - ri) };
          }
          col += span;
        }
      });
      const ncols = Math.max(1, ...grid.map((r) => r.length));
      const share = new Array(ncols).fill(null);
      grid.forEach((row) => row.forEach((g, col) => {
        if (g && g !== 'covered' && g.c.width && g.span === 1 && share[col] == null) share[col] = g.c.width;
      }));
      const known = share.reduce((a, b) => a + (b || 0), 0);
      const open = share.filter((v) => v == null).length;
      const rest = Math.max(open ? 5 * open : 0, 100 - known);
      const all = share.map((v) => (v == null ? rest / open : v));
      const sum = all.reduce((a, b) => a + b, 0);
      const total = ctx.width * 0.75;
      const widths = all.map((v) => Math.max(6, (total * v) / sum));
      const name = 'Tabel' + (++tblSeq);
      auto += '<style:style style:name="' + name + '" style:family="table"><style:table-properties style:width="' + P(widths.reduce((a, b) => a + b, 0)) + '" table:align="left" fo:margin-top="0pt" fo:margin-bottom="' + (ctx.cell ? '0pt' : '8pt') + '"' +
        ' table:border-model="collapsing"' + (pb ? ' fo:break-before="page"' : '') + '/></style:style>';
      let cols = '';
      widths.forEach((w, i) => {
        auto += '<style:style style:name="' + name + '.' + (i + 1) + '" style:family="table-column"><style:table-column-properties style:column-width="' + P(w) + '"/></style:style>';
        cols += '<table:table-column table:style-name="' + name + '.' + (i + 1) + '"/>';
      });
      let headRows = '';
      let rows = '';
      let inHead = true;
      grid.forEach((row, ri) => {
        let cells = '';
        for (let col = 0; col < ncols; col++) {
          const g = row[col];
          if (g === 'covered') cells += '<table:covered-table-cell/>';
          else if (!g) cells += '<table:table-cell table:style-name="' + cellStyle(null) + '" office:value-type="string"><text:p text:style-name="Table_20_Contents"/></table:table-cell>';
          else {
            const w = widths.slice(col, col + g.span).reduce((a, b) => a + b, 0) / 0.75;
            let inner = bodyXml(g.c.blocks, { width: Math.max(20, w - 16), cell: true, nested: true });
            if (!inner) inner = '<text:p text:style-name="Table_20_Contents"/>';
            cells += tag('table:table-cell', {
              'table:style-name': cellStyle(g.c.fill || (g.c.header ? 'f4f2ed' : null)), 'table:number-columns-spanned': g.span > 1 ? g.span : null,
              'table:number-rows-spanned': g.rows > 1 ? g.rows : null, 'office:value-type': 'string',
            }, inner);
          }
        }
        const xml = '<table:table-row>' + cells + '</table:table-row>';
        inHead = inHead && t.rows[ri].cells.every((c) => c.header) && ri < t.rows.length - 1 && !row.some((g) => g && g !== 'covered' && g.rows > 1);
        if (inHead) headRows += xml;
        else rows += xml;
      });
      return '<table:table table:name="' + name + '" table:style-name="' + name + '">' + cols + (headRows ? '<table:table-header-rows>' + headRows + '</table:table-header-rows>' : '') + rows + '</table:table>';
    }

    let tocSeq = 0;
    function tocXml(t, ctx, pb) {
      const n = ++tocSeq;
      const right = [{ pos: ctx.width * 0.75, type: 'right', dots: true }];
      let templates = '';
      for (let l = 1; l <= 10; l++) {
        templates += '<text:table-of-content-entry-template text:outline-level="' + l + '" text:style-name="Contents_20_' + Math.min(l, 3) + '"><text:index-entry-link-start text:style-name="Index_20_Link"/>' +
          '<text:index-entry-chapter/><text:index-entry-text/><text:index-entry-tab-stop style:type="right" style:leader-char="."/><text:index-entry-page-number/><text:index-entry-link-end/></text:table-of-content-entry-template>';
      }
      const title = esc(t.title || 'Inhoudsopgave');
      let body = '<text:index-title text:name="Inhoudsopgave' + n + '_Head"><text:p text:style-name="' + pStyle('Contents_20_Heading', { pb }) + '">' + title + '</text:p></text:index-title>';
      for (const it of t.items) {
        const line = textXml(it.text) + '<text:tab/>' + esc(it.page || '');
        const bm = heads.get(it.id);
        body += '<text:p text:style-name="' + pStyle('Contents_20_' + clamp(it.level, 1, 3), { tabs: right }) + '">' +
          (bm ? tag('text:a', { 'xlink:type': 'simple', 'xlink:href': '#' + bm, 'text:style-name': 'Index_20_Link', 'text:visited-style-name': 'Index_20_Link' }, line) : line) + '</text:p>';
      }
      if (!t.items.length) body += '<text:p text:style-name="Contents_20_1">Dit document heeft nog geen koppen.</text:p>';
      return '<text:table-of-content text:name="Inhoudsopgave' + n + '" text:protected="true"><text:table-of-content-source text:outline-level="3"><text:index-title-template text:style-name="Contents_20_Heading">' + title +
        '</text:index-title-template>' + templates + '</text:table-of-content-source><text:index-body>' + body + '</text:index-body></text:table-of-content>';
    }

    function bodyXml(blocks, ctx) {
      let out = '';
      let pb = false;
      for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        if (b.t === 'pb') {
          pb = !ctx.nested;
          continue;
        }
        if (b.t === 'p' && b.list) {
          let j = i;
          while (j < blocks.length && blocks[j].t === 'p' && blocks[j].list) j++;
          out += listXml(blocks.slice(i, j), ctx, pb);
          i = j - 1;
        } else if (b.t === 'p') out += pXml(b, ctx, { pb });
        else if (b.t === 'table') out += tblXml(b, ctx, pb);
        else if (b.t === 'hr') out += '<text:p text:style-name="' + pStyle('Standard', { rule: true, tiny: true, before: 5, after: 8, pb }) + '"/>';
        else if (b.t === 'toc' && !ctx.nested) out += tocXml(b, ctx, pb);
        else continue;
        pb = false;
      }
      /* Een pagina-einde waar niets meer op volgt: een lege, lage alinea draagt het. */
      if (pb) out += '<text:p text:style-name="' + pStyle('Standard', { tiny: true, before: 0, after: 0, pb: true }) + '"/>';
      return out;
    }

    const body = bodyXml(m.blocks, { width: d.cw });
    const faces = () => '<office:font-face-decls>' + [...fonts].map(fontFace).join('') + '</office:font-face-decls>';
    if (frameStyle) {
      auto += '<style:style style:name="fr1" style:family="graphic"><style:graphic-properties style:vertical-pos="top" style:vertical-rel="baseline" style:run-through="foreground" style:wrap="none"' +
        ' fo:margin-left="0pt" fo:margin-right="0pt" fo:margin-top="0pt" fo:margin-bottom="0pt" fo:padding="0pt" fo:border="none"/></style:style>';
    }
    const content = X.DECL + '<office:document-content' + NS + '><office:scripts/>' + faces() + '<office:automatic-styles>' + auto + listStyles + '</office:automatic-styles>' +
      '<office:body><office:text>' + body + '</office:text></office:body></office:document-content>';

    /* Pagina-indeling met kop- en voettekst: links, midden en rechts met tabs, en echte velden. */
    const mmPt = (v) => (v * 72) / 25.4;
    const mg = m.page.margins;
    const hf = m.hf;
    const diff = hf.firstPage.different;
    const hasHeader = !Pages.emptyHf(hf.header) || (diff && !Pages.emptyHf(hf.firstPage.header));
    const hasFooter = !Pages.emptyHf(hf.footer) || (diff && !Pages.emptyHf(hf.firstPage.footer));
    const top = mmPt(mg.top);
    const bottom = mmPt(mg.bottom);
    const headAt = hasHeader ? Math.min(top, Math.max(6, top / 2 - 5.5)) : top;
    const footAt = hasFooter ? Math.min(bottom, Math.max(6, bottom / 2 - 5.5)) : bottom;
    const today = new Date();
    const shown = today.toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
    const hfText = (text) => {
      let out = '';
      for (const piece of String(text || '').split(/(\{pagina\}|\{paginas\}|\{datum\}|\{titel\})/gi)) {
        const key = piece.toLowerCase();
        if (key === '{pagina}') out += '<text:page-number text:select-page="current">1</text:page-number>';
        else if (key === '{paginas}') out += '<text:page-count>1</text:page-count>';
        else if (key === '{datum}') out += '<text:date style:data-style-name="ND1" text:date-value="' + today.toISOString().slice(0, 10) + '">' + esc(shown) + '</text:date>';
        else if (key === '{titel}') out += '<text:title>' + esc(m.title) + '</text:title>';
        else out += textXml(piece);
      }
      return out;
    };
    const cw = d.cw * 0.75;
    const tabs = '<style:tab-stops><style:tab-stop style:position="' + P(cw / 2) + '" style:type="center"/><style:tab-stop style:position="' + P(cw) + '" style:type="right"/></style:tab-stops>';
    const hfP = (val, style) => '<text:p text:style-name="' + style + '">' + hfText(val.left) + (val.center || val.right ? '<text:tab/>' + hfText(val.center) : '') + (val.right ? '<text:tab/>' + hfText(val.right) : '') + '</text:p>';
    let master = '';
    if (hasHeader) master += '<style:header>' + hfP(hf.header, 'MP1') + '</style:header>' + (diff ? '<style:header-first>' + hfP(hf.firstPage.header, 'MP1') + '</style:header-first>' : '');
    if (hasFooter) master += '<style:footer>' + hfP(hf.footer, 'MP2') + '</style:footer>' + (diff ? '<style:footer-first>' + hfP(hf.firstPage.footer, 'MP2') + '</style:footer-first>' : '');
    const room = (total, at, side) => '<style:header-footer-properties fo:min-height="' + P(total - at) + '" fo:margin-left="0pt" fo:margin-right="0pt" fo:margin-' + side + '="' + P(Math.max(0, total - at - 6)) + '" style:dynamic-spacing="true"/>';
    const styles = X.DECL + '<office:document-styles' + NS + '>' + faces() + '<office:styles>' + namedStyles() + '</office:styles><office:automatic-styles>' +
      '<style:style style:name="MP1" style:family="paragraph" style:parent-style-name="Header"><style:paragraph-properties>' + tabs + '</style:paragraph-properties></style:style>' +
      '<style:style style:name="MP2" style:family="paragraph" style:parent-style-name="Footer"><style:paragraph-properties>' + tabs + '</style:paragraph-properties></style:style>' +
      '<number:date-style style:name="ND1" number:automatic-order="false"><number:day/><number:text> </number:text><number:month number:style="long" number:textual="true"/><number:text> </number:text><number:year number:style="long"/></number:date-style>' +
      '<style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="' + round(d.wmm, 2) + 'mm" fo:page-height="' + round(d.hmm, 2) + 'mm" style:num-format="1" style:print-orientation="' + m.page.orientation + '"' +
      ' fo:margin-top="' + P(headAt) + '" fo:margin-bottom="' + P(footAt) + '" fo:margin-left="' + round(mg.left, 2) + 'mm" fo:margin-right="' + round(mg.right, 2) + 'mm" style:writing-mode="lr-tb" style:footnote-max-height="0cm">' +
      '<style:footnote-sep style:width="0.018cm" style:distance-before-sep="0.1cm" style:distance-after-sep="0.1cm" style:line-style="solid" style:adjustment="left" style:rel-width="25%" style:color="#000000"/></style:page-layout-properties>' +
      (hasHeader ? '<style:header-style>' + room(top, headAt, 'bottom') + '</style:header-style>' : '<style:header-style/>') +
      (hasFooter ? '<style:footer-style>' + room(bottom, footAt, 'top') + '</style:footer-style>' : '<style:footer-style/>') + '</style:page-layout></office:automatic-styles>' +
      '<office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1">' + master + '</style:master-page></office:master-styles></office:document-styles>';
    const meta = X.DECL + '<office:document-meta' + NS + '><office:meta><dc:title>' + esc(m.title) + '</dc:title><meta:generator>Pillar Write</meta:generator>' +
      '<meta:creation-date>' + now + '</meta:creation-date><dc:date>' + now + '</dc:date></office:meta></office:document-meta>';
    const entry = (path, type) => '<manifest:file-entry manifest:full-path="' + X.attr(path) + '"' + (path === '/' ? ' manifest:version="1.3"' : '') + ' manifest:media-type="' + type + '"/>';
    const mf = X.DECL + '<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">' + entry('/', MIME) +
      entry('content.xml', 'text/xml') + entry('styles.xml', 'text/xml') + entry('meta.xml', 'text/xml') + manifest.map((f) => entry(f.path, f.type)).join('') + '</manifest:manifest>';
    return Z.write([
      { name: 'mimetype', data: MIME, store: true }, { name: 'META-INF/manifest.xml', data: mf }, { name: 'content.xml', data: content },
      { name: 'styles.xml', data: styles }, { name: 'meta.xml', data: meta }, ...files,
    ]);
  }
  api.write = write;
  if (NODE) module.exports = api;
  else root.PillarFmtOdt = api;
  if (root.Pillar && root.Pillar.formats) {
    root.Pillar.formats.register({
      id: 'odt', ext: ['odt', 'ott'], name: 'OpenDocument-tekst', app: 'write', binary: true, mime: MIME,
      sniff: (bytes) => api.sniff(bytes), read: api.read, write: (data, info) => api.write(data, info),
    });
  }
})(typeof window !== 'undefined' ? window : globalThis);
