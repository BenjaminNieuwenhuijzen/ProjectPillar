/* Pillar — PowerPoint (.pptx) lezen en schrijven voor Pillar Slides.
   Een .pptx is een zip met XML: per dia een bestand, met daaronder een indeling, een diamodel en een thema
   waar plaats, kleur en lettergrootte van worden geërfd.

   Lezen: diaformaat (elk formaat wordt in 16:9 of 4:3 gepast), volgorde, verborgen dia's, achtergrond,
   themakleuren en -lettertypen, tekstvakken en tijdelijke aanduidingen (met overerving), vormen, lijnen,
   afbeeldingen (ook bijgesneden), groepen, tabellen, grafieken, SmartArt (de uitgetekende vormen), notities,
   overgangen en eenvoudige animaties. Schrijven: een bestand dat PowerPoint, LibreOffice en Keynote openen,
   met echte tekstvakken, vormen, tabellen en grafieken (met een ingebedde werkmap, zodat de gegevens te
   bewerken blijven). Zonder DOM; werkt in de browser (PillarFmtPptx) en in Node (tests). */
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const X = NODE ? require('./xml.js') : root.PillarXml;
  const Z = NODE ? require('./zip.js') : root.PillarZip;
  const D = NODE ? require('./deck.js') : root.PillarDeck;
  const T = X.tag;
  const esc = X.esc;

  const H = 540;
  const PASSWORD = 'het bestand is beveiligd met een wachtwoord; bewaar het eerst zonder wachtwoord';

  /* ---------- Thema's van Pillar Slides (zelfde waarden als in js/slides.js) ---------- */
  const LIGHT = ['#5b4bdb', '#0e8f7e', '#e0562f', '#e8a80c', '#2b7fd9', '#c8325e', '#7a8794'];
  const DARK = ['#f2b84b', '#7fd6e8', '#9bd4a4', '#f59a8b', '#c7b8ff', '#ffffff', '#8fb0c8'];
  const THEMES = {
    marmer: { name: 'Marmer', bg: '#f5f3ee', fg: '#24222b', accent: '#5b4bdb', serifTitle: true, serifBody: false, pal: LIGHT },
    krijt: { name: 'Krijt', bg: '#ffffff', fg: '#16151a', accent: '#c8325e', serifTitle: false, serifBody: false, pal: LIGHT },
    zand: { name: 'Zand', bg: '#f3e7d3', fg: '#3a2a1a', accent: '#b4532a', serifTitle: true, serifBody: true, pal: LIGHT },
    nacht: { name: 'Nacht', bg: '#15172b', fg: '#f2f1f7', accent: '#f2b84b', serifTitle: false, serifBody: false, pal: DARK },
    bos: { name: 'Bos', bg: '#12372f', fg: '#f0f5ee', accent: '#9bd4a4', serifTitle: true, serifBody: false, pal: DARK },
    oceaan: { name: 'Oceaan', bg: '#0b4f6c', fg: '#ffffff', accent: '#7fd6e8', serifTitle: false, serifBody: false, pal: DARK },
  };
  const SANS = 'Arial';
  const SERIF = 'Georgia';
  const paletteOf = (th) => [th.accent, ...th.pal.filter((c) => c !== th.accent)];

  /* De lettertypen die Slides kent, met hun naam in een bestand en in CSS. */
  const FONT_NAMES = { arial: 'Arial', georgia: 'Georgia', times: 'Times New Roman', verdana: 'Verdana', trebuchet: 'Trebuchet MS', courier: 'Courier New' };
  const FONT_CSS = {
    arial: 'Arial, Helvetica, sans-serif', georgia: 'Georgia, serif', times: "'Times New Roman', Times, serif",
    verdana: 'Verdana, Geneva, sans-serif', trebuchet: "'Trebuchet MS', sans-serif", courier: "'Courier New', Courier, monospace",
  };
  /* Het dichtstbijzijnde lettertype van Slides; null betekent: het lettertype van het thema. */
  function fontKey(name) {
    const n = String(name || '').replace(/["']/g, '').split(',')[0].trim().toLowerCase();
    if (!n) return null;
    if (/courier|consolas|mono|menlo|lucida console/.test(n)) return 'courier';
    if (/times|liberation serif|tinos|nimbus roman/.test(n)) return 'times';
    if (/georgia|palatino|book antiqua|garamond|cambria|constantia|baskerville|didot|bodoni|playfair|merriweather|serif$|^serif/.test(n) && !/sans/.test(n)) return 'georgia';
    if (/verdana|tahoma|dejavu sans|bitstream vera/.test(n)) return 'verdana';
    if (/trebuchet|candara|corbel|century gothic|futura|gill sans/.test(n)) return 'trebuchet';
    if (/arial|helvetica|liberation sans|arimo|nimbus sans/.test(n)) return 'arial';
    return null;
  }

  /* ---------- Kleine hulpjes ---------- */
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const r1 = (v) => Math.round(v * 10) / 10;
  const r2 = (v) => Math.round(v * 100) / 100;
  const flag = (v) => v === '1' || v === 'true';
  let seq = 0;
  const uid = () => Date.now().toString(36) + (seq++ % 46656).toString(36).padStart(3, '0') + Math.random().toString(36).slice(2, 5);
  const hex2 = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  const toHex = (r, g, b) => '#' + hex2(r) + hex2(g) + hex2(b);
  const rgbOf = (hex) => D.rgb(hex);
  /* Mengt twee kleuren; t is het aandeel van b. */
  const mix = (a, b, t) => {
    const p = rgbOf(a);
    const q = rgbOf(b);
    return toHex(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t);
  };
  const isDark = (hex) => {
    const [r, g, b] = rgbOf(hex);
    return r * 0.299 + g * 0.587 + b * 0.114 < 128;
  };
  /* '#abc', '#aabbcc', 'rgb(1, 2, 3)' → '#aabbcc'; anders null. */
  const NAMED = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', gray: '#808080', grey: '#808080', orange: '#ffa500', purple: '#800080' };
  function cssColor(v) {
    const s = String(v || '').trim().toLowerCase();
    if (/^#[0-9a-f]{3}$/.test(s)) return '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    if (/^#[0-9a-f]{6}/.test(s)) return s.slice(0, 7);
    const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(s);
    if (m) return toHex(+m[1], +m[2], +m[3]);
    return NAMED[s] || null;
  }
  const hexNoHash = (c) => (cssColor(c) || '#000000').slice(1).toUpperCase();

  function rgbToHsl(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return [h / 6, s, l];
  }
  function hslToRgb(h, s, l) {
    if (s === 0) return [l * 255, l * 255, l * 255];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const f = (t) => {
      t = ((t % 1) + 1) % 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
  }

  /* ---------- Tekst: van HTML naar alinea's en terug ----------
     Een alinea is { al, list: null | 'ul' | 'ol', lvl, runs: [{ t, b, i, u, color, fs, font } | { br: true }] }.
     Bij het lezen van HTML zijn eigenschappen die niet in de HTML staan undefined: het element bepaalt ze. */
  const BLOCK = /^(div|p|li|h[1-6]|blockquote|pre|section|article|header|footer|tr|table|tbody|td|th)$/;
  const ALIGNS = { left: 'left', start: 'left', center: 'center', right: 'right', end: 'right', justify: 'left' };
  const FONT_SIZES = [0, 10, 13, 16, 18, 24, 32, 48];
  function styleOf(node) {
    const out = {};
    const s = node.attrs.style;
    if (!s) return out;
    for (const part of s.split(';')) {
      const i = part.indexOf(':');
      if (i > 0) out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
    }
    return out;
  }
  function htmlToParas(html, baseFs) {
    const frag = X.parseHtml(String(html || ''));
    const paras = [];
    const lists = [];
    let cur = null;
    let blockAl = null;
    const open = () => {
      cur = { al: blockAl, list: lists.length ? lists[lists.length - 1] : null, lvl: Math.max(0, lists.length - 1), runs: [] };
      paras.push(cur);
      return cur;
    };
    function inline(k, st, f) {
      const g = { ...f };
      const name = k.name;
      if (name === 'b' || name === 'strong' || /^h[1-6]$/.test(name)) g.b = true;
      if (name === 'i' || name === 'em') g.i = true;
      if (name === 'u' || name === 'ins') g.u = true;
      if (name === 'font') {
        if (cssColor(k.attrs.color)) g.color = cssColor(k.attrs.color);
        if (FONT_SIZES[+k.attrs.size]) g.fs = FONT_SIZES[+k.attrs.size];
        if (fontKey(k.attrs.face)) g.font = fontKey(k.attrs.face);
      }
      const fw = st['font-weight'];
      if (fw) g.b = /bold/.test(fw) || +fw >= 600;
      const fst = st['font-style'];
      if (fst) g.i = /italic|oblique/.test(fst);
      const td = st['text-decoration-line'] || st['text-decoration'];
      if (td) g.u = /underline/.test(td);
      if (cssColor(st.color)) g.color = cssColor(st.color);
      const size = /^([\d.]+)(px|pt|em|%)$/.exec(st['font-size'] || '');
      if (size) {
        const v = +size[1];
        const rel = g.fs || baseFs || 24;
        g.fs = r2(size[2] === 'px' ? v : size[2] === 'pt' ? (v * 96) / 72 : size[2] === 'em' ? v * rel : (v / 100) * rel);
      }
      if (st['font-family'] && fontKey(st['font-family'])) g.font = fontKey(st['font-family']);
      return g;
    }
    function walk(node, f) {
      for (const k of node.kids) {
        if (typeof k === 'string') {
          let s = k.replace(/[ \t\r\n]+/g, ' ');
          const last = cur && cur.runs[cur.runs.length - 1];
          if (!last || last.br || (last.t && / $/.test(last.t))) s = s.replace(/^ /, '');
          if (s) (cur || open()).runs.push({ t: s, ...f });
          continue;
        }
        const name = k.name;
        if (name === 'br') {
          (cur || open()).runs.push({ br: true });
          continue;
        }
        if (name === 'ul' || name === 'ol') {
          cur = null;
          lists.push(name);
          walk(k, f);
          lists.pop();
          cur = null;
          continue;
        }
        const st = styleOf(k);
        const g = inline(k, st, f);
        if (BLOCK.test(name)) {
          const before = blockAl;
          const al = ALIGNS[st['text-align'] || k.attrs.align];
          if (al) blockAl = al;
          cur = null;
          const count = paras.length;
          walk(k, g);
          if (name === 'li' && paras.length === count) open();
          cur = null;
          blockAl = before;
        } else walk(k, g);
      }
    }
    walk(frag, {});
    for (const p of paras) {
      /* De browser toont één afsluitende <br> in een blok niet. */
      if (p.runs.length && p.runs[p.runs.length - 1].br) p.runs.pop();
      const last = p.runs[p.runs.length - 1];
      if (last && last.t) {
        last.t = last.t.replace(/ +$/, '');
        if (!last.t) p.runs.pop();
      }
    }
    return paras;
  }

  /* Telt per eigenschap wat het vaakst voorkomt: dat wordt de opmaak van het element als geheel. */
  function summarize(paras) {
    const tally = { fs: new Map(), color: new Map(), font: new Map(), b: new Map(), i: new Map(), al: new Map(), a: new Map() };
    const add = (map, key, w) => map.set(key, (map.get(key) || 0) + w);
    const top = (map) => {
      let best;
      let most = -1;
      for (const [k, w] of map) {
        if (w > most) {
          most = w;
          best = k;
        }
      }
      return best;
    };
    let total = 0;
    let under = 0;
    for (const p of paras) {
      let n = 0;
      for (const r of p.runs) {
        if (!r.t) continue;
        const w = r.t.length;
        n += w;
        if (r.fs != null) add(tally.fs, r.fs, w);
        if (r.color) add(tally.color, r.color, w);
        add(tally.font, r.font || '', w);
        add(tally.b, !!r.b, w);
        add(tally.i, !!r.i, w);
        add(tally.a, r.a == null ? 1 : r.a, w);
        if (r.u) under += w;
      }
      if (n) add(tally.al, p.al || 'left', n);
      total += n;
    }
    return {
      fs: top(tally.fs), color: top(tally.color), font: top(tally.font) || null, b: top(tally.b) === true, i: top(tally.i) === true,
      u: total > 0 && under === total, al: top(tally.al) || 'left', a: top(tally.a) == null ? 1 : top(tally.a), total,
    };
  }

  /* Een spatie aan het begin van een regel en een tweede spatie op rij zou de browser anders weglaten. */
  const textHtml = (s, atStart) => esc(s).replace(/ {2}/g, ' \u00a0').replace(/^ /, atStart ? '\u00a0' : ' ');
  /* Alinea's → HTML zoals Slides die bewaart. el is de opmaak van het element (uit summarize);
     alleen wat daarvan afwijkt, komt in de HTML. */
  function parasToHtml(paras, el) {
    const sameRun = (a, b) => !a.br && !b.br && a.fs === b.fs && a.color === b.color && a.font === b.font && !!a.b === !!b.b && !!a.i === !!b.i && !!a.u === !!b.u;
    function inline(p) {
      const runs = [];
      for (const r of p.runs) {
        const last = runs[runs.length - 1];
        if (last && sameRun(last, r)) last.t += r.t;
        else runs.push({ ...r });
      }
      let out = '';
      for (const r of runs) {
        if (r.br) {
          out += '<br>';
          continue;
        }
        let s = textHtml(r.t, !out || out.endsWith('<br>'));
        const css = [];
        if (r.fs != null && el.fs != null && Math.abs(r.fs - el.fs) > 0.05) css.push('font-size:' + r2(r.fs) + 'px');
        if (r.color && r.color !== el.color) css.push('color:' + r.color);
        if (r.font && r.font !== el.font) css.push('font-family:' + FONT_CSS[r.font]);
        if (el.b && r.b === false) css.push('font-weight:400');
        if (el.i && r.i === false) css.push('font-style:normal');
        if (css.length) s = '<span style="' + css.join(';') + '">' + s + '</span>';
        if (r.b && !el.b) s = '<b>' + s + '</b>';
        if (r.i && !el.i) s = '<i>' + s + '</i>';
        if (r.u && !el.u) s = '<u>' + s + '</u>';
        out += s;
      }
      return out;
    }
    const alStyle = (p) => (p.al && p.al !== (el.al || 'left') ? ' style="text-align:' + p.al + '"' : '');
    if (!paras.length) return '';
    if (paras.length === 1 && !paras[0].list && !alStyle(paras[0])) return inline(paras[0]);
    let out = '';
    const stack = [];
    const closeTo = (depth) => {
      while (stack.length > depth) {
        const l = stack.pop();
        out += (l.open ? '</li>' : '') + '</' + l.type + '>';
      }
    };
    let prevLvl = -1;
    for (const p of paras) {
      if (!p.list) {
        closeTo(0);
        prevLvl = -1;
        out += '<div' + alStyle(p) + '>' + (inline(p) || '<br>') + '</div>';
        continue;
      }
      const depth = Math.min(p.lvl || 0, prevLvl + 1) + 1;
      prevLvl = depth - 1;
      closeTo(depth);
      if (stack.length === depth && stack[depth - 1].type !== p.list) closeTo(depth - 1);
      while (stack.length < depth) {
        out += '<' + p.list + '>';
        stack.push({ type: p.list, open: false });
      }
      const topList = stack[depth - 1];
      if (topList.open) out += '</li>';
      out += '<li' + alStyle(p) + '>' + inline(p);
      topList.open = true;
    }
    closeTo(0);
    return out;
  }
  const parasText = (paras) => paras.map((p) => p.runs.map((r) => (r.br ? '\n' : r.t)).join('')).join('\n');

  /* ---------- Afbeeldingen ---------- */
  const startsWith = (b, sig, at) => sig.every((v, i) => b[(at || 0) + i] === v);
  /* Het soort afbeelding aan de inhoud: 'png', 'jpg', 'gif', 'webp', 'svg', 'bmp', 'emf', 'wmf', 'tiff' of null. */
  function imageKind(b) {
    if (!b || b.length < 12) return null;
    if (startsWith(b, [0x89, 0x50, 0x4e, 0x47])) return 'png';
    if (startsWith(b, [0xff, 0xd8])) return 'jpg';
    if (startsWith(b, [0x47, 0x49, 0x46, 0x38])) return 'gif';
    if (startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8)) return 'webp';
    if (startsWith(b, [0x42, 0x4d])) return 'bmp';
    if (startsWith(b, [0xd7, 0xcd, 0xc6, 0x9a]) || startsWith(b, [0x01, 0x00, 0x09, 0x00])) return 'wmf';
    if (b.length > 44 && startsWith(b, [0x20, 0x45, 0x4d, 0x46], 40)) return 'emf';
    if (startsWith(b, [0x49, 0x49, 0x2a, 0x00]) || startsWith(b, [0x4d, 0x4d, 0x00, 0x2a])) return 'tiff';
    const head = Z.decodeText(b.subarray(0, Math.min(b.length, 2048)));
    if (/<svg[\s>]/i.test(head)) return 'svg';
    return null;
  }
  const SHOWN = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
  /* Afmetingen in beeldpunten en de resolutie, voor formaten die bijsnijden in lengtematen opgeven (ODF).
     Geeft { w, h, dpi } of null. */
  function imageSize(b) {
    const kind = imageKind(b);
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    try {
      if (kind === 'png') {
        let dpi = 96;
        for (let at = 8; at + 12 <= b.length;) {
          const len = v.getUint32(at);
          const type = String.fromCharCode(b[at + 4], b[at + 5], b[at + 6], b[at + 7]);
          if (type === 'pHYs' && b[at + 16] === 1) dpi = v.getUint32(at + 8) * 0.0254;
          if (type === 'IDAT' || type === 'IEND') break;
          at += 12 + len;
        }
        return { w: v.getUint32(16), h: v.getUint32(20), dpi: dpi > 10 ? dpi : 96 };
      }
      if (kind === 'gif') return { w: v.getUint16(6, true), h: v.getUint16(8, true), dpi: 96 };
      if (kind === 'jpg') {
        let dpi = 96;
        for (let at = 2; at + 9 < b.length;) {
          if (b[at] !== 0xff) break;
          const m = b[at + 1];
          const len = v.getUint16(at + 2);
          if (m === 0xe0 && startsWith(b, [0x4a, 0x46, 0x49, 0x46], at + 4)) {
            const units = b[at + 11];
            const xd = v.getUint16(at + 12);
            if (units === 1 && xd > 10) dpi = xd;
            if (units === 2 && xd > 4) dpi = xd * 2.54;
          }
          if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: v.getUint16(at + 7), h: v.getUint16(at + 5), dpi };
          at += 2 + len;
        }
      }
    } catch (e) { /* beschadigde afbeelding: geen afmetingen */ }
    return null;
  }
  /* Een afbeelding als png, voor programma's die svg of webp niet kennen. Kan alleen in de browser. */
  async function rasterize(src, w, h) {
    if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
    try {
      const img = new Image();
      img.src = src;
      await img.decode();
      const k = clamp(1600 / Math.max(w, h, 1), 1, 3);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * k));
      canvas.height = Math.max(1, Math.round(h * k));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      const parsed = Z.parseDataUrl(canvas.toDataURL('image/png'));
      return parsed && parsed.bytes.length > 100 ? parsed.bytes : null;
    } catch (e) {
      return null;
    }
  }
  const BLANK_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const missingImage = (box, what) => ({
    id: uid(), type: 'shape', shape: 'rect', ...box, fill: '#ececf1', stroke: '#a8a8b4', sw: 1, dash: 'dash',
    html: 'Afbeelding (' + what + ') kan niet worden getoond', fs: 14, color: '#6a6a78',
  });

  /* Bestandsnamen in een zip: paden ten opzichte van het bestand dat ernaar verwijst. */
  const dirOf = (p) => p.slice(0, p.lastIndexOf('/') + 1);
  function resolvePath(base, target) {
    let t = String(target || '');
    try {
      t = decodeURIComponent(t);
    } catch (e) { /* laat staan */ }
    if (t.startsWith('/')) return t.slice(1);
    const out = [];
    for (const s of (dirOf(base) + t).split('/')) {
      if (s === '..') out.pop();
      else if (s && s !== '.') out.push(s);
    }
    return out.join('/');
  }
  /* Wat er mis is met een zip die niet te lezen is, in woorden voor wie het bestand probeerde te openen. */
  const zipMessage = (e) => {
    const m = String((e && e.message) || '');
    if (/wachtwoord/i.test(m)) return PASSWORD;
    if (/te groot/i.test(m)) return 'het bestand is te groot om te openen';
    return 'het bestand is beschadigd';
  };
  const isOle = (b) => b.length > 8 && startsWith(b, [0xd0, 0xcf, 0x11, 0xe0]);

  /* ====================== Lezen ====================== */
  const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  async function openPackage(bytes) {
    const zip = await Z.read(bytes);
    const names = new Map(zip.names.map((n) => [n.toLowerCase(), n]));
    const real = (p) => names.get(String(p).toLowerCase()) || null;
    const xmlCache = new Map();
    const relCache = new Map();
    const pkg = {
      has: (p) => !!real(p),
      bytes: (p) => (real(p) ? zip.bytes(real(p)) : Promise.resolve(null)),
      size: (p) => (real(p) ? zip.size(real(p)) : 0),
      async xml(p) {
        if (xmlCache.has(p)) return xmlCache.get(p);
        let node = null;
        if (real(p)) {
          try {
            node = X.parse(await zip.text(real(p)));
          } catch (e) {
            node = null;
          }
        }
        xmlCache.set(p, node);
        return node;
      },
      /* De verwijzingen van een bestand: { byId: Map(id → rel), list: [rel] } met rel = { id, type, target, external }. */
      async rels(p) {
        if (relCache.has(p)) return relCache.get(p);
        const out = { byId: new Map(), list: [] };
        const node = await pkg.xml(dirOf(p) + '_rels/' + p.slice(p.lastIndexOf('/') + 1) + '.rels');
        if (node) {
          for (const r of node.children('Relationship')) {
            const external = r.attr('TargetMode') === 'External';
            const rel = { id: r.attr('Id'), type: r.attr('Type') || '', target: external ? r.attr('Target') : resolvePath(p, r.attr('Target')), external };
            out.byId.set(rel.id, rel);
            out.list.push(rel);
          }
        }
        relCache.set(p, out);
        return out;
      },
    };
    return pkg;
  }

  /* --- Kleuren --- */
  const PRESET_COLORS = {
    black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', gray: '#808080', grey: '#808080',
    orange: '#ffa500', purple: '#800080', navy: '#000080', teal: '#008080', lime: '#00ff00', aqua: '#00ffff', cyan: '#00ffff', magenta: '#ff00ff',
    fuchsia: '#ff00ff', maroon: '#800000', olive: '#808000', silver: '#c0c0c0', ltGray: '#d3d3d3', dkGray: '#a9a9a9', darkGray: '#a9a9a9',
    lightGray: '#d3d3d3', dkBlue: '#00008b', dkRed: '#8b0000', dkGreen: '#006400', pink: '#ffc0cb', brown: '#a52a2a', gold: '#ffd700',
  };
  /* Leest de kleur die in dit element staat (srgbClr, schemeClr, …) met de bewerkingen erop.
     ctx = { theme, clrMap }; phClr is de kleur waar 'phClr' in een stijl voor staat. Geeft { hex, a } of null. */
  function colorIn(holder, ctx, phClr) {
    if (!holder) return null;
    for (const c of holder.children()) {
      let rgb = null;
      let a = 1;
      if (c.local === 'srgbClr') rgb = rgbOf('#' + c.attr('val', '000000'));
      else if (c.local === 'sysClr') rgb = rgbOf('#' + (c.attr('lastClr') || (/window$/i.test(c.attr('val', '')) ? 'ffffff' : '000000')));
      else if (c.local === 'schemeClr') {
        const v = c.attr('val', '');
        if (v === 'phClr') {
          if (!phClr) return null;
          rgb = rgbOf(phClr.hex);
          a = phClr.a == null ? 1 : phClr.a;
        } else {
          const key = (ctx.clrMap && ctx.clrMap[v]) || v;
          const hex = ctx.theme.colors[key] || ctx.theme.colors[{ bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' }[key]];
          if (!hex) return null;
          rgb = rgbOf(hex);
        }
      } else if (c.local === 'prstClr') rgb = PRESET_COLORS[c.attr('val')] ? rgbOf(PRESET_COLORS[c.attr('val')]) : null;
      else if (c.local === 'scrgbClr') rgb = ['r', 'g', 'b'].map((k) => 255 * Math.pow(clamp(c.num(k, 0) / 100000, 0, 1), 1 / 2.2));
      else if (c.local === 'hslClr') rgb = hslToRgb(c.num('hue', 0) / 21600000, c.num('sat', 0) / 100000, c.num('lum', 0) / 100000);
      else continue;
      if (!rgb) return null;
      for (const m of c.children()) {
        const v = m.num('val', 100000) / 100000;
        if (m.local === 'alpha') a = v;
        else if (m.local === 'tint') rgb = rgb.map((x) => x + (255 - x) * (1 - v));
        else if (m.local === 'shade') rgb = rgb.map((x) => x * v);
        else if (m.local === 'lumMod' || m.local === 'lumOff' || m.local === 'satMod' || m.local === 'lum' || m.local === 'sat') {
          const hsl = rgbToHsl(rgb[0], rgb[1], rgb[2]);
          if (m.local === 'lumMod') hsl[2] = clamp(hsl[2] * v, 0, 1);
          else if (m.local === 'lumOff') hsl[2] = clamp(hsl[2] + v, 0, 1);
          else if (m.local === 'lum') hsl[2] = clamp(v, 0, 1);
          else if (m.local === 'satMod') hsl[1] = clamp(hsl[1] * v, 0, 1);
          else hsl[1] = clamp(v, 0, 1);
          rgb = hslToRgb(hsl[0], hsl[1], hsl[2]);
        }
      }
      return { hex: toHex(rgb[0], rgb[1], rgb[2]), a: clamp(a, 0, 1) };
    }
    return null;
  }
  /* De vulling die rechtstreeks in dit element staat: { kind: 'none' | 'solid' | 'blip', hex, a, node } of null. */
  function fillIn(holder, ctx, phClr) {
    if (!holder) return null;
    for (const c of holder.children()) {
      if (c.local === 'noFill') return { kind: 'none' };
      if (c.local === 'solidFill') {
        const col = colorIn(c, ctx, phClr);
        return col ? { kind: 'solid', ...col } : null;
      }
      if (c.local === 'gradFill') {
        /* Een kleurverloop wordt de eerste kleur ervan. */
        const gs = c.path('gsLst') ? c.child('gsLst').children('gs') : [];
        const col = gs.length ? colorIn(gs[0], ctx, phClr) : null;
        return col ? { kind: 'solid', ...col } : null;
      }
      if (c.local === 'pattFill') {
        const col = colorIn(c.child('fgClr'), ctx, phClr);
        return col ? { kind: 'solid', ...col } : null;
      }
      if (c.local === 'blipFill') return { kind: 'blip', node: c };
    }
    return null;
  }
  const DASHES = { dash: 'dash', lgDash: 'dash', sysDash: 'dash', dashDot: 'dash', lgDashDot: 'dash', lgDashDotDot: 'dash', sysDashDot: 'dash', sysDashDotDot: 'dash', dot: 'dot', sysDot: 'dot' };
  /* De lijn in <a:ln>: none is true (geen lijn), false (wel) of null (niet opgegeven). */
  function lineIn(ln, ctx, phClr) {
    const out = { none: null, hex: null, a: 1, w: null, dash: null, head: false, tail: false };
    if (!ln) return out;
    if (ln.attr('w') != null) out.w = ln.num('w', 9525);
    const f = fillIn(ln, ctx, phClr);
    if (f) {
      out.none = f.kind !== 'solid';
      if (f.kind === 'solid') {
        out.hex = f.hex;
        out.a = f.a;
      }
    }
    const d = ln.child('prstDash');
    if (d) out.dash = DASHES[d.attr('val')] || null;
    else if (ln.child('custDash')) out.dash = 'dash';
    const end = (n) => !!n && n.attr('type', 'none') !== 'none';
    out.head = end(ln.child('headEnd'));
    out.tail = end(ln.child('tailEnd'));
    return out;
  }

  function xfrmOf(n) {
    if (!n) return null;
    const off = n.child('off');
    const ext = n.child('ext');
    if (!off || !ext) return null;
    const chOff = n.child('chOff');
    const chExt = n.child('chExt');
    return {
      x: off.num('x', 0), y: off.num('y', 0), w: ext.num('cx', 0), h: ext.num('cy', 0),
      rot: n.num('rot', 0) / 60000, fh: flag(n.attr('flipH')), fv: flag(n.attr('flipV')),
      chX: chOff ? chOff.num('x', 0) : null, chY: chOff ? chOff.num('y', 0) : null,
      chW: chExt ? chExt.num('cx', 0) : null, chH: chExt ? chExt.num('cy', 0) : null,
    };
  }
  /* Zet een vak uit het bestand (in de ruimte van zijn groep) om naar de dia. */
  function place(xf, tf) {
    const c = tf.pt(xf.x + xf.w / 2, xf.y + xf.h / 2);
    const w = xf.w * Math.abs(tf.sx);
    const h = xf.h * Math.abs(tf.sy);
    return {
      x: c[0] - w / 2, y: c[1] - h / 2, w, h,
      rot: (tf.fh !== tf.fv ? -xf.rot : xf.rot) + tf.rot, fh: xf.fh !== tf.fh, fv: xf.fv !== tf.fv,
    };
  }
  function groupTf(g, parent) {
    const sx = g.chW ? g.w / g.chW : 1;
    const sy = g.chH ? g.h / g.chH : 1;
    const chX = g.chX == null ? g.x : g.chX;
    const chY = g.chY == null ? g.y : g.chY;
    const gx = g.x + g.w / 2;
    const gy = g.y + g.h / 2;
    const rad = (g.rot * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    return {
      pt(x, y) {
        let px = g.x + (x - chX) * sx;
        let py = g.y + (y - chY) * sy;
        if (g.fh) px = 2 * gx - px;
        if (g.fv) py = 2 * gy - py;
        if (g.rot) {
          const dx = px - gx;
          const dy = py - gy;
          px = gx + dx * cos - dy * sin;
          py = gy + dx * sin + dy * cos;
        }
        return parent.pt(px, py);
      },
      sx: sx * parent.sx, sy: sy * parent.sy,
      rot: (parent.fh !== parent.fv ? -g.rot : g.rot) + parent.rot, fh: g.fh !== parent.fh, fv: g.fv !== parent.fv,
    };
  }
  const normRot = (deg) => ((Math.round(deg) % 360) + 360) % 360;
  function boxOf(b) {
    const out = { x: r1(b.x), y: r1(b.y), w: r1(Math.max(0, b.w)), h: r1(Math.max(0, b.h)) };
    const rot = normRot(b.rot || 0);
    if (rot) out.rot = rot;
    return out;
  }

  /* --- Vormen: de dichtstbijzijnde vorm van Slides bij een vorm uit PowerPoint --- */
  const PRST = {};
  const prst = (key, names) => names.split(' ').forEach((n) => (PRST[n] = key));
  prst('rect', 'rect flowChartProcess snip1Rect snip2SameRect snip2DiagRect frame bevel foldedCorner plaque cube flowChartDocument flowChartPredefinedProcess flowChartInternalStorage flowChartManualInput flowChartInputOutput parallelogram trapezoid flowChartManualOperation flowChartMultidocument flowChartPunchedCard flowChartPunchedTape actionButtonBlank');
  prst('round', 'roundRect round1Rect round2SameRect round2DiagRect snipRoundRect flowChartAlternateProcess flowChartTerminator can flowChartMagneticDisk flowChartDelay flowChartDisplay');
  prst('ellipse', 'ellipse flowChartConnector donut pie chord smileyFace moon cloud flowChartOr flowChartSummingJunction teardrop noSmoking blockArc arc sun');
  prst('triangle', 'triangle flowChartExtract flowChartMerge');
  prst('rtriangle', 'rtTriangle');
  prst('diamond', 'diamond flowChartDecision flowChartSort flowChartCollate');
  prst('pentagon', 'pentagon');
  prst('hexagon', 'hexagon heptagon octagon decagon dodecagon flowChartPreparation');
  prst('star', 'star4 star5 star6 star7 star8 star10 star12 star16 star24 star32 irregularSeal1 irregularSeal2');
  prst('heart', 'heart');
  prst('plus', 'plus mathPlus');
  prst('chevron', 'chevron homePlate');
  prst('arrow', 'rightArrow notchedRightArrow stripedRightArrow bentArrow curvedRightArrow rightArrowCallout uturnArrow');
  prst('arrowLeft', 'leftArrow curvedLeftArrow leftArrowCallout');
  prst('arrowUp', 'upArrow upArrowCallout curvedUpArrow bentUpArrow');
  prst('arrowDown', 'downArrow downArrowCallout curvedDownArrow');
  prst('arrow2', 'leftRightArrow upDownArrow leftRightArrowCallout');
  prst('callout', 'wedgeRectCallout wedgeRoundRectCallout borderCallout1 borderCallout2 borderCallout3 accentCallout1 accentCallout2 accentCallout3 callout1 callout2 callout3');
  prst('calloutRound', 'wedgeEllipseCallout cloudCallout');
  const LINE_PRST = /^(line|straightConnector1|bentConnector[2-5]|curvedConnector[2-5])$/;
  const MIRROR = { arrow: 'arrowLeft', arrowLeft: 'arrow' };
  const CALLOUT_BODY = { callout: 0.78, calloutRound: 0.82 };
  /* Een tekstballon is in Slides één vak met de punt erin; in PowerPoint en OpenDocument is het vak alleen de
     ballon en steekt de punt eronder uit. Beide richtingen, ook voor een gedraaide vorm (rot in graden). */
  function calloutFull(box, body, rot) {
    const full = box.h / body;
    const d = (full - box.h) / 2;
    const rad = ((rot || 0) * Math.PI) / 180;
    const cx = box.x + box.w / 2 - d * Math.sin(rad);
    const cy = box.y + box.h / 2 + d * Math.cos(rad);
    return { ...box, x: cx - box.w / 2, y: cy - full / 2, h: full };
  }
  function calloutBody(box, body, rot) {
    const part = box.h * body;
    const d = (box.h - part) / 2;
    const rad = ((rot || 0) * Math.PI) / 180;
    const cx = box.x + box.w / 2 + d * Math.sin(rad);
    const cy = box.y + box.h / 2 - d * Math.cos(rad);
    return { ...box, x: cx - box.w / 2, y: cy - part / 2, h: part };
  }

  /* Een vrije vorm (custGeom) als SVG-pad binnen een vak van w × h, of null als het pad formules gebruikt. */
  function customPath(cust, xf, w, h) {
    const list = cust.child('pathLst');
    if (!list) return null;
    let d = '';
    for (const p of list.children('path')) {
      const sx = w / (p.num('w', 0) || xf.w || 1);
      const sy = h / (p.num('h', 0) || xf.h || 1);
      let cx = 0;
      let cy = 0;
      for (const c of p.children()) {
        const pts = [];
        for (const q of c.children('pt')) {
          const x = Number(q.attr('x'));
          const y = Number(q.attr('y'));
          if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
          pts.push([x * sx, y * sy]);
        }
        const str = pts.map((q) => r1(q[0]) + ' ' + r1(q[1])).join(' ');
        if (c.local === 'moveTo' && pts.length) d += 'M' + str;
        else if (c.local === 'lnTo' && pts.length) d += 'L' + str;
        else if (c.local === 'cubicBezTo' && pts.length === 3) d += 'C' + str;
        else if (c.local === 'quadBezTo' && pts.length === 2) d += 'Q' + str;
        else if (c.local === 'close') d += 'Z';
        else if (c.local === 'arcTo') {
          const wr = Number(c.attr('wR')) * sx;
          const hr = Number(c.attr('hR')) * sy;
          const st = (Number(c.attr('stAng')) / 60000) * (Math.PI / 180);
          const sw = (Number(c.attr('swAng')) / 60000) * (Math.PI / 180);
          if (![wr, hr, st, sw].every(Number.isFinite)) return null;
          const ex = cx - wr * Math.cos(st) + wr * Math.cos(st + sw);
          const ey = cy - hr * Math.sin(st) + hr * Math.sin(st + sw);
          d += 'A' + r1(wr) + ' ' + r1(hr) + ' 0 ' + (Math.abs(sw) > Math.PI ? 1 : 0) + ' ' + (sw > 0 ? 1 : 0) + ' ' + r1(ex) + ' ' + r1(ey);
          pts.push([ex, ey]);
        } else continue;
        if (pts.length) {
          cx = pts[pts.length - 1][0];
          cy = pts[pts.length - 1][1];
        }
      }
    }
    return d || null;
  }
  const svgUrl = (svg) => 'data:image/svg+xml;base64,' + Z.toBase64(new TextEncoder().encode(svg));

  const PH_BASE = { ctrTitle: 'title', subTitle: 'body', obj: 'body', tbl: 'body', chart: 'body', dgm: 'body', media: 'body', clipArt: 'body', pic: 'body' };
  const phBase = (t) => PH_BASE[t] || t || 'body';
  function phOf(node) {
    const nv = node.children().find((c) => c.local.startsWith('nv'));
    const pr = nv && nv.child('nvPr');
    return pr ? pr.child('ph') : null;
  }
  const phList = (part) => {
    const tree = part && part.path('cSld', 'spTree');
    const out = [];
    if (tree) {
      for (const n of tree.children()) {
        const ph = phOf(n);
        if (ph) out.push({ node: n, idx: ph.attr('idx'), type: ph.attr('type') });
      }
    }
    return out;
  };
  const TEXT_ALIGN = { l: 'left', ctr: 'center', r: 'right', just: 'left', dist: 'left' };
  const LAYOUT_IN = { title: 'title', obj: 'content', tx: 'content', objTx: 'content', txObj: 'content', twoObj: 'two', twoTxTwoObj: 'two', twoColTx: 'two', secHead: 'section', titleOnly: 'only', blank: 'blank' };
  const TRANS_IN = {
    fade: 'fade', dissolve: 'fade', random: 'fade', push: 'push', cover: 'push', pull: 'push', pan: 'push', conveyor: 'push', gallery: 'push', ferris: 'push',
    wipe: 'wipe', split: 'wipe', blinds: 'wipe', checker: 'wipe', comb: 'wipe', strips: 'wipe', randomBar: 'wipe', wheel: 'wipe', reveal: 'wipe',
    zoom: 'zoom', circle: 'zoom', diamond: 'zoom', plus: 'zoom', wedge: 'zoom', newsflash: 'zoom', warp: 'zoom',
    flip: 'flip', prism: 'flip', doors: 'flip', window: 'flip', switch: 'flip', flythrough: 'zoom',
  };
  const DIRS_IN = { l: 'left', r: 'right', u: 'up', d: 'down', lu: 'left', ld: 'left', ru: 'right', rd: 'right' };

  /* Wat bij het inlezen verviel, als korte zinnen voor de gebruiker (zie info.notes in js/formats.js). */
  function importNotes(dropped) {
    const n = (key) => dropped[key] || 0;
    const say = (count, one, many) => (count === 1 ? one : count + ' ' + many);
    const out = [];
    if (n('afbeeldingen')) out.push(say(n('afbeeldingen'), 'een afbeelding in een formaat dat Pillar niet kent is vervangen door een leeg vak', 'afbeeldingen in een formaat dat Pillar niet kent zijn vervangen door een leeg vak'));
    if (n('media')) out.push('video en geluid zijn niet overgenomen; van een video staat alleen het plaatje op de dia');
    if (n('SmartArt')) out.push(say(n('SmartArt'), 'een SmartArt-diagram is niet overgenomen', 'SmartArt-diagrammen zijn niet overgenomen'));
    if (n('ingesloten objecten')) out.push(say(n('ingesloten objecten'), 'een ingesloten object is niet overgenomen', 'ingesloten objecten zijn niet overgenomen'));
    if (n('alle animaties')) out.push('animaties zijn niet overgenomen');
    else if (n('animaties')) out.push(say(n('animaties'), 'een animatie die Pillar niet kent is weggelaten', 'animaties die Pillar niet kent zijn weggelaten'));
    if (n('macro')) out.push('macro\u2019s zijn niet overgenomen');
    if (n('inkt')) out.push('handgeschreven aantekeningen zijn niet overgenomen');
    return out;
  }
  const giveNotes = (info, dropped) => {
    const notes = importNotes(dropped);
    if (info && typeof info === 'object' && notes.length) info.notes = (Array.isArray(info.notes) ? info.notes : []).concat(notes);
  };

  async function readPptx(input, info) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (isOle(bytes)) throw new Error(PASSWORD);
    if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) throw new Error('dit is geen PowerPoint-presentatie');
    let pkg;
    try {
      pkg = await openPackage(bytes);
    } catch (e) {
      throw new Error(zipMessage(e));
    }
    const rootRels = await pkg.rels('');
    const mainRel = rootRels.list.find((r) => /\/officeDocument$/.test(r.type));
    const main = mainRel ? mainRel.target : 'ppt/presentation.xml';
    const pres = await pkg.xml(main);
    if (!pres || pres.local !== 'presentation') {
      if (pkg.has('word/document.xml')) throw new Error('dit is een Word-document, geen presentatie');
      if (pkg.has('xl/workbook.xml')) throw new Error('dit is een Excel-werkmap, geen presentatie');
      throw new Error('dit bestand bevat geen presentatie');
    }
    const presRels = await pkg.rels(main);
    const sz = pres.child('sldSz');
    const cx = (sz && sz.num('cx', 0)) || 9144000;
    const cy = (sz && sz.num('cy', 0)) || 6858000;
    const wide = Math.abs(cx / cy - 16 / 9) < Math.abs(cx / cy - 4 / 3);
    const W = wide ? 960 : 720;
    const k = Math.min(W / cx, H / cy);
    const ox = (W - cx * k) / 2;
    const oy = (H - cy * k) / 2;
    const deck = { pkg, k, W, defaultText: pres.child('defaultTextStyle'), pillar: false, th: THEMES.krijt, dropped: {} };
    const baseTf = { pt: (x, y) => [ox + x * k, oy + y * k], sx: k, sy: k, rot: 0, fh: false, fv: false };
    const drop = (what) => (deck.dropped[what] = (deck.dropped[what] || 0) + 1);

    /* --- Thema, diamodel en indeling (elk één keer gelezen) --- */
    const themes = new Map();
    async function loadTheme(path) {
      if (themes.has(path)) return themes.get(path);
      const out = { name: '', colors: { dk1: '#000000', lt1: '#ffffff', dk2: '#1f497d', lt2: '#eeece1' }, major: '', minor: '', lnW: [9525, 25400, 38100] };
      const node = path ? await pkg.xml(path) : null;
      const el = node && node.child('themeElements');
      if (el) {
        out.name = node.attr('name', '');
        const plain = { theme: out, clrMap: null };
        const cs = el.child('clrScheme');
        if (cs) {
          for (const c of cs.children()) {
            const col = colorIn(c, plain);
            if (col) out.colors[c.local] = col.hex;
          }
        }
        const face = (n) => (n && n.child('latin') ? n.child('latin').attr('typeface', '') : '');
        const fs = el.child('fontScheme');
        if (fs) {
          out.major = face(fs.child('majorFont'));
          out.minor = face(fs.child('minorFont'));
        }
        const lns = el.path('fmtScheme', 'lnStyleLst');
        if (lns) out.lnW = lns.children('ln').map((l) => l.num('w', 9525));
      }
      themes.set(path, out);
      return out;
    }
    const clrMapOf = (node) => {
      if (!node) return null;
      const out = {};
      for (const key in node.attrs) out[X.localOf(key)] = node.attrs[key];
      return out;
    };
    const masters = new Map();
    async function loadMaster(path) {
      if (masters.has(path)) return masters.get(path);
      const xml = await pkg.xml(path);
      const rels = await pkg.rels(path);
      const themeRel = rels.list.find((r) => /\/theme$/.test(r.type));
      const theme = await loadTheme(themeRel ? themeRel.target : null);
      const out = {
        path, xml, rels, theme, clrMap: clrMapOf(xml && xml.child('clrMap')) || {}, phs: phList(xml),
        txStyles: (xml && xml.child('txStyles')) || null,
      };
      masters.set(path, out);
      return out;
    }
    const layouts = new Map();
    async function loadLayout(path) {
      if (layouts.has(path)) return layouts.get(path);
      const xml = await pkg.xml(path);
      const rels = await pkg.rels(path);
      const masterRel = rels.list.find((r) => /\/slideMaster$/.test(r.type));
      const master = await loadMaster(masterRel ? masterRel.target : '');
      const out = {
        path, xml, rels, master, phs: phList(xml), type: xml ? xml.attr('type') : null,
        name: xml && xml.child('cSld') ? xml.child('cSld').attr('name', '') : '',
        clrMap: clrMapOf(xml && xml.path('clrMapOvr', 'overrideClrMapping')),
        showMaster: !xml || xml.attr('showMasterSp') !== '0',
      };
      layouts.set(path, out);
      return out;
    }

    /* --- Tekst --- */
    function runStyle(src, env, o) {
      const first = (name) => {
        for (const n of src) {
          const v = n.attr(name);
          if (v != null) return v;
        }
        return null;
      };
      const out = {};
      const size = first('sz');
      out.fs = r2((size != null ? +size / 100 : 18) * 12700 * deck.k * (o.scale || 1));
      const own = o.cell ? src.slice(0, o.own) : src;
      const firstOwn = (name) => {
        for (const n of own) {
          const v = n.attr(name);
          if (v != null) return v;
        }
        return null;
      };
      out.b = flag(firstOwn('b'));
      out.i = flag(first('i'));
      const u = first('u');
      out.u = !!u && u !== 'none';
      /* Volgorde: de tekst zelf en de lijststijlen van de vorm, dan de stijl van de vorm, dan het diamodel. */
      const near = o.near == null ? src.length : o.near;
      const fillOf = (list) => {
        for (const n of list) {
          const f = fillIn(n, env.ctx);
          if (f) return f.kind === 'solid' ? f : { none: true };
        }
        return null;
      };
      let col = fillOf(own.slice(0, near));
      if (!col && !o.cell) col = o.refColor || fillOf(own.slice(near)) || colorIn(TX1, env.ctx) || { hex: '#000000', a: 1 };
      if (col && col.none) col = null;
      if (col) {
        out.color = col.hex;
        if (col.a < 1) out.a = col.a;
      }
      const faceOf = (list) => {
        for (const n of list) {
          const l = n.child('latin');
          if (l && l.attr('typeface')) return l.attr('typeface');
        }
        return null;
      };
      let face = faceOf(src.slice(0, near));
      if (!face && o.refFont) face = o.refFont === 'major' ? '+mj-lt' : '+mn-lt';
      if (!face) face = faceOf(src.slice(near));
      let themed = !face;
      if (face === '+mj-lt' || face === '+mn-lt') {
        themed = true;
        face = face === '+mj-lt' ? env.ctx.theme.major : env.ctx.theme.minor;
      }
      out.font = deck.pillar && themed ? null : fontKey(face);
      return out;
    }
    const lvlNode = (lst, lvl) => lst.child('lvl' + (lvl + 1) + 'pPr');
    const TX1 = X.parse('<x><schemeClr val="tx1"/></x>');
    /* De alinea's van een tekstvak; lists zijn de <a:lstStyle>'s waarvan geërfd wordt, de dichtstbijzijnde eerst. */
    function textOf(txBody, lists, env, o) {
      const paras = [];
      let firstBullet = null;
      const far = Math.min(lists.length, o.far || 0);
      for (const p of txBody.children('p')) {
        const pPr = p.child('pPr');
        const lvl = clamp(pPr ? pPr.num('lvl', 0) : 0, 0, 8);
        const nearLv = lists.slice(0, lists.length - far).map((l) => lvlNode(l, lvl)).filter(Boolean);
        const lv = nearLv.concat(lists.slice(lists.length - far).map((l) => lvlNode(l, lvl)).filter(Boolean));
        const nearDefs = nearLv.map((n) => n.child('defRPr')).filter(Boolean).length;
        const own = pPr ? [pPr, ...lv] : lv;
        const alN = own.find((n) => n.attr('algn') != null);
        const buN = own.find((n) => n.child('buNone') || n.child('buChar') || n.child('buAutoNum') || n.child('buBlip'));
        const list = !buN || buN.child('buNone') ? null : buN.child('buAutoNum') ? 'ol' : 'ul';
        if (firstBullet == null) firstBullet = list || '';
        const defs = lv.map((n) => n.child('defRPr')).filter(Boolean);
        const runs = [];
        for (const r of p.children()) {
          if (r.local === 'br') {
            runs.push({ br: true });
            continue;
          }
          if (r.local !== 'r' && r.local !== 'fld') continue;
          const t = r.child('t');
          const s = t ? t.text().replace(/[\t\u000b\r\n]/g, ' ') : '';
          if (!s) continue;
          const rPr = r.child('rPr');
          runs.push({ t: s, ...runStyle(rPr ? [rPr, ...defs] : defs, env, { ...o, own: rPr ? 1 : 0, near: nearDefs + (rPr ? 1 : 0) }) });
        }
        const filled = runs.some((r) => r.t);
        paras.push({ al: TEXT_ALIGN[alN ? alN.attr('algn') : 'l'] || 'left', list: filled ? list : null, lvl, runs });
      }
      while (paras.length && !paras[paras.length - 1].runs.some((r) => r.t)) paras.pop();
      const first = lists.map((l) => lvlNode(l, 0)).filter(Boolean);
      const firstNear = lists.slice(0, lists.length - far).map((l) => lvlNode(l, 0)).filter((n) => n && n.child('defRPr')).length;
      const firstP = txBody.child('p');
      const firstPr = firstP && firstP.child('pPr');
      const alN = (firstPr ? [firstPr, ...first] : first).find((n) => n.attr('algn') != null);
      return {
        paras, bullets: firstBullet === 'ul' || firstBullet === 'ol',
        /* De opmaak van een leeg vak: die van het eerste niveau. */
        base: { ...runStyle(first.map((n) => n.child('defRPr')).filter(Boolean), env, { ...o, own: 0, near: firstNear }), al: TEXT_ALIGN[alN ? alN.attr('algn') : 'l'] || 'left' },
      };
    }
    /* Zet de tekst en de opmaak ervan in een element. def = wat Slides zelf zou kiezen. */
    function applyText(el, text, def) {
      const paras = text.paras;
      const filled = paras.some((p) => p.runs.some((r) => r.t));
      const sum = filled ? summarize(paras) : { ...text.base, a: text.base.a == null ? 1 : text.base.a };
      if (sum.fs == null) sum.fs = text.base.fs;
      if (!sum.color) sum.color = text.base.color;
      el.html = filled ? parasToHtml(paras, sum) : '';
      el.fs = clamp(r1(sum.fs), 6, 300);
      if (sum.color && sum.color !== def.color) el.color = sum.color;
      if (sum.al !== def.al) el.al = sum.al;
      if (!!sum.b !== !!def.b) el.b = !!sum.b;
      if (sum.i) el.i = true;
      if (sum.u) el.u = true;
      if (sum.font) el.font = sum.font;
      return sum;
    }

    /* --- De onderdelen van een dia --- */
    const dataUrls = new Map();
    async function loadBlip(blip, env, small) {
      if (!blip) return null;
      const svg = blip.find('svgBlip');
      let what = null;
      /* Een svg-tekening staat er met een png-kopie voor oudere programma's bij; de tekening zelf is scherper. */
      for (const id of [svg && (svg.attr('r:embed') || svg.attr('embed')), blip.attr('r:embed') || blip.attr('embed')]) {
        const rel = id && env.ctx.rels.byId.get(id);
        if (!rel || rel.external) continue;
        if (dataUrls.has(rel.target)) return { src: dataUrls.get(rel.target) };
        if (small && pkg.size(rel.target) > 300000) return null;
        const data = await pkg.bytes(rel.target);
        const kind = imageKind(data);
        if (data && SHOWN[kind]) {
          const src = 'data:' + SHOWN[kind] + ';base64,' + Z.toBase64(data);
          dataUrls.set(rel.target, src);
          return { src };
        }
        what = what || kind || (/\.([a-z0-9]+)$/i.exec(rel.target) || [])[1] || 'onbekend';
      }
      return what ? { missing: what } : null;
    }
    const cropOf = (blipFill) => {
      const r = blipFill && blipFill.child('srcRect');
      if (!r) return null;
      const f = (name) => clamp(r.num(name, 0) / 100000, 0, 0.95);
      const crop = { l: f('l'), t: f('t'), r: f('r'), b: f('b') };
      return crop.l + crop.t + crop.r + crop.b > 0.0005 && crop.l + crop.r < 0.95 && crop.t + crop.b < 0.95 ? crop : null;
    };
    const shadowIn = (spPr) => !!(spPr && spPr.path('effectLst', 'outerShdw'));

    /* De keten waar een tijdelijke aanduiding van erft: de dia, de indeling en het diamodel. */
    function chainOf(node, env) {
      const ph = phOf(node);
      if (!ph || !env.layout) return { ph, chain: [node], type: ph ? ph.attr('type') || 'body' : null };
      const idx = ph.attr('idx');
      const type = ph.attr('type');
      const inLayout = (idx != null && env.layout.phs.find((p) => p.idx === idx)) ||
        (type && (env.layout.phs.find((p) => p.type === type) || env.layout.phs.find((p) => phBase(p.type) === phBase(type)))) || null;
      const real = type || (inLayout && inLayout.type) || 'body';
      const inMaster = env.layout.master.phs.find((p) => p.type === real) || env.layout.master.phs.find((p) => phBase(p.type) === phBase(real)) || null;
      return { ph, chain: [node, inLayout && inLayout.node, inMaster && inMaster.node].filter(Boolean), type: real };
    }
    const firstOf = (list, fn) => {
      for (const item of list) {
        const v = fn(item);
        if (v) return v;
      }
      return null;
    };
    const push = (env, node, el) => {
      if (env.group) el.group = env.group;
      if (env.level !== 'slide') el.deco = true;
      env.out.push(el);
      const nv = node && node.children().find((c) => c.local.startsWith('nv'));
      const id = nv && nv.child('cNvPr') ? nv.child('cNvPr').attr('id') : null;
      if (id != null && env.ids) env.ids.set(id, (env.ids.get(id) || []).concat(el.id));
    };

    async function readSp(sp, env) {
      const { ph, chain, type } = chainOf(sp, env);
      if (ph && env.level !== 'slide') return;
      const txBody = sp.child('txBody');
      if (ph && /^(dt|ftr|sldNum|hdr)$/.test(type)) {
        const text = txBody ? txBody.findAll('t').map((t) => t.text()).join('').trim() : '';
        if (type === 'ftr' && text) env.foot.text = text;
        if (type === 'sldNum') env.foot.num = true;
        return;
      }
      const spPrs = chain.map((s) => s.child('spPr')).filter(Boolean);
      const xf = firstOf(spPrs, (p) => xfrmOf(p.child('xfrm')));
      if (!xf) return;
      const geom = spPrs.find((p) => p.child('prstGeom') || p.child('custGeom'));
      const cust = geom && geom.child('custGeom');
      const preset = geom && geom.child('prstGeom') ? geom.child('prstGeom').attr('prst', 'rect') : 'rect';
      const style = sp.child('style');
      const ref = (name) => {
        const r = style && style.child(name);
        return r ? { idx: r.attr('idx'), color: colorIn(r, env.ctx) } : null;
      };
      const fillRef = ref('fillRef');
      const lnRef = ref('lnRef');
      const fontRef = ref('fontRef');
      let fill = firstOf(spPrs, (p) => fillIn(p, env.ctx, fillRef && fillRef.color));
      if (!fill && flag(sp.attr('useBgFill'))) fill = { kind: 'solid', hex: env.bg, a: 1 };
      if (!fill && fillRef && +fillRef.idx > 0 && fillRef.color) fill = { kind: 'solid', ...fillRef.color };
      const line = lineIn(firstOf(spPrs, (p) => p.child('ln')), env.ctx, lnRef && lnRef.color);
      if (line.none == null) {
        if (lnRef && +lnRef.idx > 0 && lnRef.color) {
          line.none = false;
          line.hex = lnRef.color.hex;
          line.a = lnRef.color.a;
          if (line.w == null) line.w = env.ctx.theme.lnW[+lnRef.idx - 1] || 9525;
        } else line.none = true;
      }
      const sw = clamp(r1((line.w == null ? 9525 : line.w) * deck.k), 1, 40);
      const b = place(xf, env.tf);

      /* Lijnen en verbindingslijnen: van begin- naar eindpunt. */
      if (sp.local === 'cxnSp' || LINE_PRST.test(preset)) {
        if (line.none) return;
        const cxm = xf.x + xf.w / 2;
        const cym = xf.y + xf.h / 2;
        const rad = (xf.rot * Math.PI) / 180;
        const turn = (x, y) => {
          const dx = x - cxm;
          const dy = y - cym;
          return env.tf.pt(cxm + dx * Math.cos(rad) - dy * Math.sin(rad), cym + dx * Math.sin(rad) + dy * Math.cos(rad));
        };
        const p1 = turn(xf.fh ? xf.x + xf.w : xf.x, xf.fv ? xf.y + xf.h : xf.y);
        const p2 = turn(xf.fh ? xf.x : xf.x + xf.w, xf.fv ? xf.y : xf.y + xf.h);
        const el = {
          id: uid(), type: 'shape', shape: 'line', x: r1(Math.min(p1[0], p2[0])), y: r1(Math.min(p1[1], p2[1])),
          w: r1(Math.abs(p1[0] - p2[0])), h: r1(Math.abs(p1[1] - p2[1])), stroke: line.hex, sw,
        };
        if (p1[0] > p2[0]) el.fx = true;
        if (p1[1] > p2[1]) el.fy = true;
        if (line.dash) el.dash = line.dash;
        el.heads = line.head && line.tail ? 'both' : line.tail ? 'end' : line.head ? 'start' : 'none';
        if (el.stroke === deck.th.accent) delete el.stroke;
        if (line.a < 1) el.op = clamp(r2(line.a), 0.05, 1);
        if (shadowIn(spPrs[0])) el.shadow = true;
        push(env, sp, el);
        return;
      }

      const bodyPrs = chain.map((s) => s.path('txBody', 'bodyPr')).filter(Boolean);
      const bodyAttr = (name) => firstOf(bodyPrs, (n) => n.attr(name));
      const anchor = { t: 'top', ctr: 'middle', b: 'bottom' }[bodyAttr('anchor')] || 'top';
      const fit = bodyPrs[0] && bodyPrs[0].child('normAutofit');
      const cat = /^(title|ctrTitle)$/.test(type || '') ? 'titleStyle' : /^(dt|ftr|sldNum)$/.test(type || '') ? 'otherStyle' : 'bodyStyle';
      const lists = chain.map((s) => s.path('txBody', 'lstStyle')).filter(Boolean);
      const farLists = [ph && env.layout && env.layout.master.txStyles ? env.layout.master.txStyles.child(cat) : null, deck.defaultText].filter(Boolean);
      lists.push(...farLists);
      const text = txBody
        ? textOf(txBody, lists, env, { far: ph ? 0 : farLists.length, scale: fit ? fit.num('fontScale', 100000) / 100000 : 1, refColor: fontRef && fontRef.color, refFont: fontRef && fontRef.idx })
        : { paras: [], bullets: false, base: { fs: 24, al: 'left' } };
      const hasText = text.paras.some((p) => p.runs.some((r) => r.t));
      const noFill = !fill || fill.kind === 'none';
      /* Een leeg vak zonder kleur of lijn is onzichtbaar; alleen in een eigen bestand is het een vak om nog in te vullen. */
      if (!ph && noFill && line.none && !hasText && !(deck.pillar && sp.path('nvSpPr', 'cNvSpPr') && flag(sp.path('nvSpPr', 'cNvSpPr').attr('txBox')))) return;
      const cNv = sp.path('nvSpPr', 'cNvSpPr');
      const th = deck.th;
      const els = [];

      /* Een vorm met een afbeelding als vulling wordt een afbeelding; tekst erin komt er als tekstvak overheen. */
      let picture = null;
      if (fill && fill.kind === 'blip') {
        const img = await loadBlip(fill.node.child('blip'), env, env.level !== 'slide');
        if (img && img.src) {
          picture = { id: uid(), type: 'image', ...boxOf(b), src: img.src };
          const crop = cropOf(fill.node);
          if (crop) picture.crop = crop;
        }
        fill = null;
      } else if (cust && !ph) {
        const w = Math.max(1, b.w);
        const h = Math.max(1, b.h);
        const d = customPath(cust, xf, w, h);
        if (d) {
          const stroke = line.none ? '' : ' stroke="' + line.hex + '" stroke-width="' + sw + '" stroke-linejoin="round"';
          const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + r1(-sw / 2) + ' ' + r1(-sw / 2) + ' ' + r1(w + sw) + ' ' + r1(h + sw) + '" preserveAspectRatio="none">' +
            '<path d="' + d + '" fill="' + (fill && fill.kind === 'solid' ? fill.hex : 'none') + '" fill-rule="evenodd"' + stroke + '/></svg>';
          picture = { id: uid(), type: 'image', ...boxOf({ ...b, x: b.x - sw / 2, y: b.y - sw / 2, w: w + sw, h: h + sw }), src: svgUrl(svg) };
          if (fill && fill.a < 1) picture.op = clamp(r2(fill.a), 0.05, 1);
        }
      }
      if (picture) {
        if (shadowIn(spPrs[0])) picture.shadow = true;
        els.push(picture);
        if (!hasText) {
          push(env, sp, picture);
          return;
        }
      }

      const key = PRST[preset] || (/callout/i.test(preset) ? 'callout' : /arrow/i.test(preset) ? 'arrow' : /star|seal/i.test(preset) ? 'star' : 'rect');
      const asText = !!picture || !!ph || (cNv && flag(cNv.attr('txBox'))) || (key === 'rect' && noFill && line.none);
      if (asText) {
        const el = { id: uid(), type: 'text', ...boxOf(b) };
        if (!picture && fill && fill.kind === 'solid') el.fill = fill.hex;
        const title = /^(title|ctrTitle)$/.test(type || '');
        if (title) el.role = 'title';
        const sum = applyText(el, text, { color: th.fg, al: 'left', b: title });
        if (anchor !== 'top') el.va = anchor;
        if (text.bullets && (!hasText || text.paras.every((p) => p.list || !p.runs.length))) el.bullets = true;
        if (sum.a < 1) {
          if (!el.color && Math.abs(sum.a - 0.72) < 0.02) el.muted = true;
          else el.op = clamp(r2(sum.a), 0.05, 1);
        }
        /* Tekst die in PowerPoint niet afbreekt, krijgt de ruimte die ze nodig heeft. */
        if (hasText && bodyAttr('wrap') === 'none' && !el.rot) {
          const need = Math.max(...text.paras.map((p) => p.runs.reduce((n, r) => n + (r.t ? r.t.length * (r.fs || el.fs) * 0.56 : 0), 0))) + 18;
          if (need > el.w) {
            const al = el.al || 'left';
            if (al === 'center') el.x = r1(el.x - (need - el.w) / 2);
            else if (al === 'right') el.x = r1(el.x - (need - el.w));
            el.w = r1(need);
          }
        }
        if (!picture && shadowIn(spPrs[0])) el.shadow = true;
        els.push(el);
      } else {
        let box = { ...b };
        let shape = key;
        /* Gespiegeld: een pijl wijst de andere kant op; ondersteboven is een halve slag gedraaid en gespiegeld. */
        let fh = box.fh;
        if (box.fv) {
          box.rot += 180;
          fh = !fh;
        }
        if (fh && MIRROR[shape]) shape = MIRROR[shape];
        if (preset === 'upDownArrow') {
          box = { ...box, x: box.x + box.w / 2 - box.h / 2, y: box.y + box.h / 2 - box.w / 2, w: box.h, h: box.w, rot: box.rot + 90 };
        }
        if (preset === 'flowChartMerge') box.rot += 180;
        if (CALLOUT_BODY[shape] && /^wedge|cloudCallout/.test(preset)) box = calloutFull(box, CALLOUT_BODY[shape], box.rot);
        /* In PowerPoint valt de lijn half buiten het vak, in Slides erbinnen. */
        if (!line.none) box = { ...box, x: box.x - sw / 2, y: box.y - sw / 2, w: box.w + sw, h: box.h + sw };
        const el = { id: uid(), type: 'shape', shape, ...boxOf(box) };
        const color = fill && fill.kind === 'solid' ? fill.hex : null;
        if (!color) el.fill = 'none';
        else if (color !== th.accent) el.fill = color;
        if (!line.none) {
          el.stroke = line.hex;
          el.sw = sw;
          if (line.dash) el.dash = line.dash;
        }
        if (hasText) {
          applyText(el, text, { color: color ? D.contrast(color) : th.fg, al: 'center', b: false });
          if (el.fs === 20) delete el.fs;
          if (anchor !== 'middle') el.va = anchor;
        }
        const a = color ? fill.a : line.a;
        if (a < 1) el.op = clamp(r2(a), 0.05, 1);
        if (shadowIn(spPrs[0])) el.shadow = true;
        els.push(el);
      }
      for (const el of els) push(env, sp, el);
    }

    async function readPic(pic, env, frame) {
      const { ph, chain } = chainOf(pic, env);
      if (ph && env.level !== 'slide') return;
      const xf = frame || firstOf(chain.map((s) => s.child('spPr')).filter(Boolean), (p) => xfrmOf(p.child('xfrm')));
      if (!xf) return;
      const blipFill = pic.child('blipFill');
      const blip = blipFill && blipFill.child('blip');
      if (env.level === 'slide' && (pic.find('videoFile') || pic.find('audioFile'))) drop('media');
      const img = await loadBlip(blip, env, env.level !== 'slide');
      if (!img) return;
      const b = place(xf, env.tf);
      if (b.fv) b.rot += 180;
      if (img.missing) {
        drop('afbeeldingen');
        push(env, pic, missingImage(boxOf(b), img.missing));
        return;
      }
      const el = { id: uid(), type: 'image', ...boxOf(b), src: img.src };
      const crop = cropOf(blipFill);
      if (crop) el.crop = crop;
      const alpha = blip.child('alphaModFix');
      if (alpha && alpha.num('amt', 100000) < 100000) el.op = clamp(r2(alpha.num('amt', 100000) / 100000), 0.05, 1);
      if (shadowIn(pic.child('spPr'))) el.shadow = true;
      push(env, pic, el);
    }

    async function readGroup(grp, env) {
      const xf = xfrmOf(grp.path('grpSpPr', 'xfrm'));
      const inner = { ...env, tf: xf ? groupTf(xf, env.tf) : env.tf, group: env.group || uid(), out: [] };
      await readTree(grp, inner);
      /* Eén onderdeel is geen groep. */
      if (inner.out.length === 1 && !env.group) delete inner.out[0].group;
      env.out.push(...inner.out);
      const nv = grp.child('nvGrpSpPr');
      const id = nv && nv.child('cNvPr') ? nv.child('cNvPr').attr('id') : null;
      if (id != null && env.ids) env.ids.set(id, inner.out.map((e) => e.id));
    }

    function readTable(tbl, gf, xf, env) {
      const pr = tbl.child('tblPr');
      const grid = tbl.child('tblGrid') ? tbl.child('tblGrid').children('gridCol').map((c) => Math.max(1, c.num('w', 1))) : [];
      const lists = [deck.defaultText].filter(Boolean);
      const rows = tbl.children('tr').map((tr) => tr.children('tc').map((tc) => {
        const text = tc.child('txBody') ? textOf(tc.child('txBody'), lists, env, { cell: true }) : { paras: [] };
        const fill = fillIn(tc.child('tcPr'), env.ctx);
        return { paras: text.paras, fill: fill && fill.kind === 'solid' ? fill.hex : null };
      }));
      if (!rows.length || !grid.length) return;
      const all = summarize(rows.flat().flatMap((c) => c.paras));
      const head = !!pr && flag(pr.attr('firstRow'));
      const band = !!pr && flag(pr.attr('bandRow'));
      const b = place(xf, env.tf);
      const el = { id: uid(), type: 'table', ...boxOf({ ...b, rot: 0 }) };
      const th = deck.th;
      const bandFill = mix(env.bg, th.fg, 0.08);
      el.cells = rows.map((row, r) => row.map((c) => {
        const al = summarize(c.paras).al;
        const top = head && r === 0;
        const paras = c.paras.map((p) => ({ ...p, al: al, runs: top ? p.runs.map((x) => (x.br ? x : { ...x, b: true })) : p.runs }));
        const own = top ? th.accent : band && (r - (head ? 1 : 0)) % 2 === 1 ? bandFill : null;
        const filled = c.fill && c.fill !== own && c.fill !== env.bg ? c.fill : null;
        /* Slides kleurt de tekst in een gevulde cel en in de kopregel zelf, en zet de kopregel vet. */
        const shown = filled ? D.contrast(filled) : top ? D.contrast(th.accent) : all.color;
        const cell = { html: parasToHtml(paras, { fs: all.fs, al, b: top, i: false, u: false, font: all.font, color: shown }) };
        if (al !== 'left') cell.al = al;
        if (filled) cell.fill = filled;
        return cell;
      }));
      const sum = grid.reduce((s, v) => s + v, 0);
      el.cw = grid.map((v) => v / sum);
      el.head = head;
      el.band = band;
      el.fs = clamp(r1(all.fs || 18 * 12700 * deck.k), 6, 120);
      if (all.font) el.font = all.font;
      if (all.color && all.color !== th.fg) el.color = all.color;
      D.fixTable(el);
      push(env, gf, el);
    }

    async function readChart(path, gf, xf, env) {
      const space = await pkg.xml(path);
      const chart = space && space.child('chart');
      const plot = chart && chart.child('plotArea');
      const groups = plot ? plot.children().filter((n) => /Chart$/.test(n.local)) : [];
      if (!groups.length) return;
      const g = groups[0];
      let kind = 'column';
      if (/^bar/.test(g.local)) kind = g.child('barDir') && g.child('barDir').attr('val') === 'bar' ? 'bar' : 'column';
      else if (/^(line|area|scatter|radar|stock|bubble)/.test(g.local)) kind = 'line';
      else if (/^(pie|doughnut|ofPie)/.test(g.local)) kind = 'pie';
      const ctx = { ...env.ctx, rels: await pkg.rels(path) };
      const pts = (holder) => {
        const cache = holder && (holder.find('strCache') || holder.find('numCache') || holder.find('strLit') || holder.find('numLit') || holder.find('lvl'));
        const out = [];
        if (cache) for (const pt of cache.children('pt')) out[pt.num('idx', out.length)] = pt.child('v') ? pt.child('v').text() : '';
        for (let i = 0; i < out.length; i++) if (out[i] == null) out[i] = '';
        return out;
      };
      let cats = [];
      const th = deck.th;
      const pal = paletteOf(th);
      const series = groups.flatMap((x) => x.children('ser')).map((s, i) => {
        const c = pts(s.child('cat') || s.child('xVal'));
        if (c.length > cats.length) cats = c;
        const out = { name: s.child('tx') ? pts(s.child('tx')).join(' ') || s.child('tx').text().trim() : 'Reeks ' + (i + 1), values: pts(s.child('val') || s.child('yVal')).map((v) => (Number.isFinite(+v) ? +v : 0)) };
        const spPr = s.child('spPr');
        const f = spPr && (kind === 'line' ? fillIn(spPr.child('ln'), ctx) : fillIn(spPr, ctx));
        /* Zonder eigen kleur neemt een reeks in PowerPoint de accentkleuren van het thema van het bestand. */
        const hex = f && f.kind === 'solid' ? f.hex : !f && ctx.theme && ctx.theme.colors ? cssColor(ctx.theme.colors['accent' + ((i % 6) + 1)]) : null;
        if (kind !== 'pie' && hex && hex !== pal[i % pal.length]) out.color = hex;
        return out;
      });
      if (!series.length) return;
      if (!cats.length) cats = series[0].values.map((_, i) => String(i + 1));
      /* In PowerPoint staat de eerste categorie van een staafgrafiek onderaan, in Slides bovenaan. */
      const catAx = plot.child('catAx');
      const reversed = catAx && catAx.path('scaling', 'orientation') && catAx.path('scaling', 'orientation').attr('val') === 'maxMin';
      if (kind === 'bar' && !reversed) {
        cats.reverse();
        for (const s of series) {
          while (s.values.length < cats.length) s.values.push(0);
          s.values.reverse();
        }
      }
      const title = chart.child('title');
      const shows = (name) => space.findAll(name).some((n) => flag(n.attr('val')));
      const el = {
        id: uid(), type: 'chart', ...boxOf({ ...place(xf, env.tf), rot: 0 }), kind,
        /* Zonder eigen titel toont PowerPoint bij één reeks de naam van die reeks. */
        title: flag(chart.child('autoTitleDeleted') && chart.child('autoTitleDeleted').attr('val')) ? ''
          : (title && title.findAll('t').map((t) => t.text()).join('').trim()) || (series.length === 1 ? series[0].name : ''),
        cats, series, legend: !!chart.child('legend'), labels: shows('showVal') || shows('showPercent'),
      };
      D.fixChart(el);
      push(env, gf, el);
    }

    async function readFrame(gf, env) {
      const { ph, chain } = chainOf(gf, env);
      if (ph && env.level !== 'slide') return;
      const xf = firstOf(chain, (n) => xfrmOf(n.child('xfrm')) || xfrmOf(n.path('spPr', 'xfrm')));
      const data = gf.path('graphic', 'graphicData');
      if (!xf || !data) return;
      if (data.child('tbl')) return readTable(data.child('tbl'), gf, xf, env);
      const chart = data.child('chart');
      if (chart) {
        const rel = env.ctx.rels.byId.get(chart.attr('r:id') || chart.attr('id'));
        if (rel && !rel.external) return readChart(rel.target, gf, xf, env);
        return;
      }
      if (data.child('relIds')) {
        /* SmartArt: PowerPoint bewaart de uitgetekende vormen in een apart bestand. */
        const drawings = env.ctx.rels.list.filter((r) => /diagramDrawing$/.test(r.type));
        const rel = drawings[env.counter.dgm++];
        const xml = rel ? await pkg.xml(rel.target) : null;
        const tree = xml && xml.child('spTree');
        if (!tree) return drop('SmartArt');
        const inner = {
          ...env, ctx: { ...env.ctx, rels: await pkg.rels(rel.target) }, group: env.group || uid(), out: [], ids: null,
          tf: groupTf({ x: xf.x, y: xf.y, w: xf.w, h: xf.h, rot: 0, fh: false, fv: false, chX: 0, chY: 0, chW: xf.w, chH: xf.h }, env.tf),
        };
        await readTree(tree, inner);
        env.out.push(...inner.out);
        const nv = gf.child('nvGraphicFramePr');
        const id = nv && nv.child('cNvPr') ? nv.child('cNvPr').attr('id') : null;
        if (id != null && env.ids) env.ids.set(id, inner.out.map((e) => e.id));
        return;
      }
      /* Een ingesloten object (bijvoorbeeld een Excel-blad): alleen het plaatje ervan. */
      const pic = data.find('pic');
      if (pic) return readPic(pic, env, xf);
      drop('ingesloten objecten');
    }

    async function readTree(tree, env) {
      for (const n of tree.children()) {
        if (n.local === 'sp' || n.local === 'cxnSp') await readSp(n, env);
        else if (n.local === 'pic') await readPic(n, env);
        else if (n.local === 'grpSp') await readGroup(n, env);
        else if (n.local === 'graphicFrame') await readFrame(n, env);
        else if (n.local === 'AlternateContent') {
          /* Nieuwere onderdelen (formules, inkt, 3D) hebben een terugvalversie voor oudere programma's. */
          const alt = n.child('Fallback') || n.child('Choice');
          if (alt) await readTree(alt, env);
        } else if (n.local === 'contentPart') drop('inkt');
      }
    }

    /* --- Achtergrond, overgang, animaties, notities --- */
    function bgIn(part, ctx) {
      const bg = part && part.path('cSld', 'bg');
      if (!bg) return null;
      const f = fillIn(bg.child('bgPr'), ctx);
      if (f && f.kind === 'solid') return { hex: f.hex };
      if (f && f.kind === 'blip') return { blip: f.node, ctx };
      if (f) return null;
      const col = colorIn(bg.child('bgRef'), ctx);
      return col ? { hex: col.hex } : null;
    }
    function transitionIn(sld) {
      let t = sld.child('transition');
      if (!t) {
        const alt = sld.children('AlternateContent').find((a) => a.find('transition'));
        if (alt) t = (alt.child('Choice') || alt).find('transition');
      }
      if (!t) return null;
      const fx = t.children().find((c) => c.local !== 'sndAc' && c.local !== 'extLst');
      if (!fx || fx.local === 'cut') return null;
      const ms = t.num('dur', null);
      const out = { type: TRANS_IN[fx.local] || 'fade', dur: ms != null ? ms / 1000 : { slow: 1, med: 0.75, fast: 0.5 }[t.attr('spd')] || 0.5 };
      const dir = DIRS_IN[fx.attr('dir')];
      if (dir) out.dir = dir;
      return D.fixTransition(out);
    }
    const FLY_IN = { 8: 'left', 2: 'right', 1: 'top', 4: 'bottom', 9: 'left', 12: 'left', 3: 'right', 6: 'right' };
    function animsIn(timing, ids) {
      const out = [];
      const main = timing.findAll('cTn').find((n) => n.attr('nodeType') === 'mainSeq');
      if (!main) return out;
      for (const fx of main.findAll('cTn')) {
        const cls = fx.attr('presetClass');
        if (!cls) continue;
        if (cls !== 'entr' && cls !== 'exit') {
          drop('animaties');
          continue;
        }
        const tgt = fx.find('spTgt');
        const els = tgt ? ids.get(tgt.attr('spid')) || [] : [];
        if (!els.length) {
          drop('animaties');
          continue;
        }
        const kind = cls === 'entr' ? 'in' : 'out';
        /* Tekst die per alinea verschijnt, is in Slides één animatie van het hele vak. */
        if (tgt.child('txEl') && out.some((a) => a.el === els[0] && a.kind === kind)) continue;
        const pid = +fx.attr('presetID');
        const node = fx.attr('nodeType');
        const cond = fx.path('stCondLst', 'cond');
        const durs = fx.child('childTnLst') ? fx.child('childTnLst').findAll('cTn').map((n) => +n.attr('dur')).filter((n) => Number.isFinite(n) && n > 1) : [];
        els.forEach((id, i) => {
          const a = {
            id: uid(), el: id, kind, fx: pid === 1 ? 'appear' : pid === 2 ? 'fly' : pid === 10 ? 'fade' : [53, 23, 31, 21, 6].includes(pid) ? 'zoom' : 'fade',
            start: i > 0 ? 'with' : node === 'clickEffect' ? 'click' : node === 'afterEffect' ? 'after' : 'with',
            delay: cond && Number.isFinite(+cond.attr('delay')) ? +cond.attr('delay') / 1000 : 0,
            dur: durs.length ? Math.max(...durs) / 1000 : 0.5,
          };
          if (a.fx === 'fly') a.dir = FLY_IN[+fx.attr('presetSubtype')] || 'left';
          out.push(a);
        });
      }
      return out;
    }
    async function notesIn(rels) {
      const rel = rels.list.find((r) => /\/notesSlide$/.test(r.type));
      const xml = rel ? await pkg.xml(rel.target) : null;
      const tree = xml && xml.path('cSld', 'spTree');
      if (!tree) return '';
      const body = tree.children('sp').find((s) => {
        const ph = phOf(s);
        return ph && ph.attr('type') === 'body';
      });
      const tx = body && body.child('txBody');
      if (!tx) return '';
      return tx.children('p').map((p) => p.children().map((r) => (r.local === 'br' ? '\n' : r.local === 'r' && r.child('t') ? r.child('t').text() : '')).join('')).join('\n').trim();
    }

    /* --- De dia's --- */
    const slideRels = pres.child('sldIdLst') ? pres.child('sldIdLst').children('sldId').map((s) => presRels.byId.get(s.attr('r:id') || s.attr('id'))).filter((r) => r && !r.external) : [];
    const loaded = [];
    for (const rel of slideRels) {
      const xml = await pkg.xml(rel.target);
      if (!xml || xml.local !== 'sld') continue;
      const rels = await pkg.rels(rel.target);
      const layoutRel = rels.list.find((r) => /\/slideLayout$/.test(r.type));
      loaded.push({ path: rel.target, xml, rels, layout: await loadLayout(layoutRel ? layoutRel.target : '') });
    }
    if (!loaded.length) throw new Error('deze presentatie bevat geen dia\u2019s');

    /* Het thema van Slides: dat van Pillar zelf als het bestand uit Pillar komt, anders licht of donker. */
    const firstMaster = loaded[0].layout.master;
    const own = /^Pillar (.+)$/.exec(firstMaster.theme.name || '');
    const ownKey = own && Object.keys(THEMES).find((key) => THEMES[key].name === own[1]);
    const masterBg = bgIn(firstMaster.xml, { theme: firstMaster.theme, clrMap: firstMaster.clrMap });
    let themeKey = masterBg && masterBg.hex && isDark(masterBg.hex) ? 'nacht' : 'krijt';
    if (ownKey) {
      themeKey = ownKey;
      deck.pillar = true;
    }
    deck.th = THEMES[themeKey];
    const LAYOUT_NAMES = Object.fromEntries(Object.entries(LAYOUT_OUT).map(([key, v]) => [v[1], key]));

    const data = { theme: themeKey, slides: [] };
    if (!wide) data.size = '4:3';
    const feet = [];
    for (const s of loaded) {
      const master = s.layout.master;
      const ctxOf = (part, map) => ({ theme: master.theme, clrMap: map, rels: part.rels, path: part.path });
      const slideMap = clrMapOf(s.xml.path('clrMapOvr', 'overrideClrMapping')) || s.layout.clrMap || master.clrMap;
      const ctx = ctxOf(s, slideMap);
      const layoutCtx = ctxOf(s.layout, s.layout.clrMap || master.clrMap);
      const masterCtx = ctxOf(master, master.clrMap);
      const bg = bgIn(s.xml, ctx) || bgIn(s.layout.xml, layoutCtx) || bgIn(master.xml, masterCtx) || { hex: '#ffffff' };
      const bgHex = bg.hex || '#ffffff';
      const slide = { id: uid(), bg: bgHex === deck.th.bg ? null : bgHex, notes: await notesIn(s.rels), els: [] };
      const env = {
        ctx, tf: baseTf, group: null, level: 'slide', layout: s.layout, out: slide.els, ids: new Map(), foot: {}, bg: bgHex, counter: { dgm: 0 },
      };
      if (bg.blip) {
        const img = await loadBlip(bg.blip.child('blip'), { ctx: bg.ctx });
        if (img && img.src) slide.els.push({ id: uid(), type: 'image', x: 0, y: 0, w: W, h: H, src: img.src, deco: true });
      }
      /* Wat op het diamodel en de indeling getekend is (logo's, balken) hoort bij het beeld van elke dia. */
      const showMaster = s.xml.attr('showMasterSp') !== '0';
      if (showMaster && s.layout.showMaster && master.xml && master.xml.path('cSld', 'spTree')) {
        await readTree(master.xml.path('cSld', 'spTree'), { ...env, ctx: masterCtx, level: 'master', layout: null, ids: null });
      }
      if (showMaster && s.layout.xml && s.layout.xml.path('cSld', 'spTree')) {
        await readTree(s.layout.xml.path('cSld', 'spTree'), { ...env, ctx: layoutCtx, level: 'layout', layout: null, ids: null });
      }
      const tree = s.xml.path('cSld', 'spTree');
      if (tree) await readTree(tree, env);
      const layout = deck.pillar ? LAYOUT_NAMES[s.layout.name] : LAYOUT_IN[s.layout.type];
      if (layout) slide.layout = layout;
      if (s.xml.attr('show') === '0') slide.hidden = true;
      const trans = transitionIn(s.xml);
      if (trans) slide.trans = trans;
      const timing = s.xml.child('timing') || firstOf(s.xml.children('AlternateContent'), (a) => a.find('timing'));
      if (timing) {
        const anims = D.fixAnims(animsIn(timing, env.ids), new Set(slide.els.map((e) => e.id)), uid);
        if (anims.length) slide.anims = anims;
      }
      /* Alleen de eerste titel is in PowerPoint de titel; in een bestand van Pillar zegt de naam het. */
      if (deck.pillar && tree) {
        for (const sp of tree.findAll('sp')) {
          const nv = sp.path('nvSpPr', 'cNvPr');
          if (nv && /^Titel /.test(nv.attr('name', ''))) {
            for (const id of env.ids.get(nv.attr('id')) || []) {
              const el = slide.els.find((e) => e.id === id && e.type === 'text');
              if (el && !el.role) {
                el.role = 'title';
                if (el.b === true) delete el.b;
                else if (el.b == null) el.b = false;
              }
            }
          }
        }
      }
      feet.push({ ...env.foot, title: layout === 'title' });
      data.slides.push(slide);
    }
    const withFoot = feet.filter((f) => f.text || f.num);
    if (withFoot.length) {
      const texts = withFoot.map((f) => f.text).filter(Boolean);
      data.footer = { text: texts[0] || '', num: withFoot.some((f) => f.num), skipTitle: !withFoot.some((f) => f.title) };
    }
    if (pkg.has('ppt/vbaProject.bin')) drop('macro');
    Object.defineProperty(data, 'dropped', { value: deck.dropped, enumerable: false });
    giveNotes(info, deck.dropped);
    return data;
  }

  /* ====================== Schrijven ====================== */
  const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const NS_P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
  const NS_C = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
  const NS_P14 = 'http://schemas.microsoft.com/office/powerpoint/2010/main';
  const NS_MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
  const NS_PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const REL = R_NS + '/';
  const CT = 'application/vnd.openxmlformats-officedocument.';
  const ROOT_NS = { 'xmlns:a': NS_A, 'xmlns:r': R_NS, 'xmlns:p': NS_P };
  /* De indelingen van Slides: [soort in PowerPoint, naam]. De lege sleutel is een dia zonder vaste indeling. */
  const LAYOUT_OUT = {
    title: ['title', 'Titeldia'], content: ['obj', 'Titel en inhoud'], two: ['twoObj', 'Twee kolommen'], section: ['secHead', 'Sectiekop'],
    quote: [null, 'Citaat'], big: [null, 'Groot getal'], closing: [null, 'Slotdia'], only: ['titleOnly', 'Alleen titel'], blank: ['blank', 'Leeg'],
    '': [null, 'Vrije indeling'],
  };
  const GROUP_HEAD = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
  const relsXml = (list) => X.DECL + T('Relationships', { xmlns: NS_PKG_REL }, list.map((r) => T('Relationship', { Id: r.id, Type: r.type, Target: r.target, TargetMode: r.external ? 'External' : null })));

  /* De vorm in PowerPoint bij een vorm van Slides: { prst, av: [[naam, waarde]], body } — body is het deel van
     de hoogte dat het vak van een tekstballon inneemt (de punt steekt eronder uit). */
  function presetOf(e) {
    const w = Math.max(1, +e.w || 1);
    const h = Math.max(1, +e.h || 1);
    const ss = Math.min(w, h);
    const f = (v) => Math.round(v * 100000);
    switch (e.shape) {
      case 'round': return { prst: 'roundRect', av: [['adj', 18000]] };
      case 'ellipse': return { prst: 'ellipse' };
      case 'triangle': return { prst: 'triangle' };
      case 'rtriangle': return { prst: 'rtTriangle' };
      case 'diamond': return { prst: 'diamond' };
      case 'pentagon': return { prst: 'pentagon' };
      case 'hexagon': return { prst: 'hexagon', av: [['adj', f(Math.min(w * 0.25, h / 2) / ss)], ['vf', 115470]] };
      case 'star': return { prst: 'star5', av: [['adj', 20000], ['hf', 105146], ['vf', 110557]] };
      case 'heart': return { prst: 'heart' };
      case 'plus': return { prst: 'plus', av: [['adj', 33333]] };
      case 'chevron': return { prst: 'chevron', av: [['adj', f(Math.min(w * 0.35, h / 2) / ss)]] };
      case 'arrow': return { prst: 'rightArrow', av: [['adj1', 40000], ['adj2', f(Math.min(w * 0.45, h * 0.7) / ss)]] };
      case 'arrowLeft': return { prst: 'leftArrow', av: [['adj1', 40000], ['adj2', f(Math.min(w * 0.45, h * 0.7) / ss)]] };
      case 'arrowUp': return { prst: 'upArrow', av: [['adj1', 40000], ['adj2', f(Math.min(h * 0.45, w * 0.7) / ss)]] };
      case 'arrowDown': return { prst: 'downArrow', av: [['adj1', 40000], ['adj2', f(Math.min(h * 0.45, w * 0.7) / ss)]] };
      case 'arrow2': return { prst: 'leftRightArrow', av: [['adj1', 40000], ['adj2', f(Math.min(w * 0.3, h * 0.7) / Math.min(w, h))]] };
      case 'callout': return { prst: 'wedgeRoundRectCallout', av: [['adj1', -36000], ['adj2', 78205], ['adj3', 12000]], body: CALLOUT_BODY.callout };
      case 'calloutRound': return { prst: 'wedgeEllipseCallout', av: [['adj1', -36000], ['adj2', 71951]], body: CALLOUT_BODY.calloutRound };
      default: return { prst: 'rect' };
    }
  }

  async function writePptx(data, info) {
    data = data && Array.isArray(data.slides) ? data : { slides: [] };
    const slides = data.slides.filter((s) => s && typeof s === 'object');
    /* Een presentatie zonder dia's kan geen programma openen. */
    if (!slides.length) slides.push({ els: [] });
    const th = THEMES[data.theme] || THEMES.marmer;
    const wide = data.size !== '4:3';
    const W = wide ? 960 : 720;
    const K = wide ? 9525 : 12700;
    const emu = (px) => Math.round((+px || 0) * K);
    const size = (px) => clamp(Math.round(((+px || 18) * K) / 127), 100, 400000);
    const col = (c) => (D.isColor(c) ? cssColor(c) : null);
    const title = String((info && info.title) || 'Presentatie');
    const stamp = new Date().toISOString().replace(/\.\d+Z$/, 'Z');

    const files = [];
    const types = [];
    const part = (name, type, body) => {
      files.push({ name, data: body });
      if (type) types.push({ name, type });
    };
    const alpha = (a) => (a != null && a < 1 ? T('a:alpha', { val: Math.round(clamp(a, 0, 1) * 100000) }) : null);
    const srgb = (hex, a) => T('a:srgbClr', { val: hexNoHash(hex) }, alpha(a));
    const scheme = (name, a) => T('a:schemeClr', { val: name }, alpha(a));
    const solid = (c) => T('a:solidFill', null, c);
    const shadowXml = (e) => (e.shadow ? T('a:effectLst', null, T('a:outerShdw', { blurRad: emu(10), dist: emu(6), dir: 5400000, algn: 'ctr', rotWithShape: 0 }, srgb('#000000', 0.32))) : null);
    const opOf = (e) => (e.op != null && +e.op < 1 ? clamp(+e.op, 0.05, 1) : 1);
    const xfrm = (b, rot, extra) => T('a:xfrm', { rot: rot ? normRot(rot) * 60000 : null, ...extra },
      T('a:off', { x: emu(b.x), y: emu(b.y) }), T('a:ext', { cx: Math.max(0, emu(b.w)), cy: Math.max(0, emu(b.h)) }));
    const geom = (prstName, av) => T('a:prstGeom', { prst: prstName }, T('a:avLst', null, (av || []).map((g) => T('a:gd', { name: g[0], fmla: 'val ' + g[1] }))) || '<a:avLst/>');

    /* --- Tekst --- */
    /* base = de opmaak van het element: { fs, color (null = themakleur), b, i, u, font, al, title, a } */
    function rPr(name, r, base) {
      const pick = (key) => (r[key] != null ? r[key] : base[key]);
      const font = pick('font');
      const color = pick('color');
      const kids = [solid(color ? srgb(color, base.a) : scheme('tx1', base.a))];
      if (font && FONT_NAMES[font]) kids.push(T('a:latin', { typeface: FONT_NAMES[font] }), T('a:cs', { typeface: FONT_NAMES[font] }));
      else if (base.title) kids.push(T('a:latin', { typeface: '+mj-lt' }), T('a:cs', { typeface: '+mj-cs' }));
      return T(name, { lang: 'nl-NL', sz: size(pick('fs')), b: pick('b') ? 1 : 0, i: pick('i') ? 1 : 0, u: pick('u') ? 'sng' : null, dirty: 0 }, kids);
    }
    function paraXml(p, base) {
      const al = p.al || base.al || 'left';
      const attrs = { marL: 0, indent: 0, algn: al === 'center' ? 'ctr' : al === 'right' ? 'r' : 'l' };
      const kids = [];
      if (base.title) kids.push(T('a:lnSpc', null, T('a:spcPct', { val: 90000 })));
      kids.push(T('a:spcBef', null, T('a:spcPts', { val: 0 })));
      if (p.list) {
        attrs.marL = emu(1.15 * base.fs * ((p.lvl || 0) + 1));
        attrs.indent = -emu((p.list === 'ol' ? 1.15 : 0.85) * base.fs);
        if (p.lvl) attrs.lvl = clamp(p.lvl, 0, 8);
        kids.push(T('a:spcAft', null, T('a:spcPts', { val: Math.round((0.35 * base.fs * K) / 127) })));
        if (p.list === 'ol') kids.push(T('a:buFont', { typeface: '+mj-lt' }), T('a:buAutoNum', { type: 'arabicPeriod' }));
        else kids.push(T('a:buFont', { typeface: 'Arial' }), T('a:buChar', { char: '\u2022' }));
      } else kids.push(T('a:buNone'));
      let out = T('a:pPr', attrs, kids);
      for (const r of p.runs) {
        if (r.br) out += T('a:br', null, rPr('a:rPr', {}, base));
        else out += T('a:r', null, rPr('a:rPr', r, base), T('a:t', null, esc(r.t.replace(/\u00a0/g, ' '))));
      }
      return T('a:p', null, out, rPr('a:endParaRPr', {}, base));
    }
    const txBody = (name, paras, base, body) => T(name, null, T('a:bodyPr', body, body ? T('a:noAutofit') : null) || '<a:bodyPr/>', T('a:lstStyle') || '<a:lstStyle/>',
      (paras.length ? paras : [{ runs: [] }]).map((p) => paraXml(p, base)));
    const anchorOf = (va, fallback) => ({ top: 't', middle: 'ctr', bottom: 'b' }[va] || fallback);
    const alignOf = (al, fallback) => (al === 'left' || al === 'center' || al === 'right' ? al : fallback);

    /* --- Afbeeldingen en andere bijlagen --- */
    const media = new Map();
    let mediaCount = 0;
    function mediaPart(key, ext, bytes) {
      if (media.has(key)) return media.get(key);
      const name = 'ppt/media/image' + ++mediaCount + '.' + ext;
      files.push({ name, data: bytes, store: true });
      media.set(key, name);
      return name;
    }

    /* --- Onderdelen van een dia; st is de toestand van de dia die geschreven wordt --- */
    const nvPr = (st, e, name, kind, inner, ph) => T('p:nv' + kind + 'Pr', null, T('p:cNvPr', { id: st.spid(e), name }), inner || '<p:cNv' + kind + 'Pr/>', ph ? T('p:nvPr', null, ph) : '<p:nvPr/>');

    function textSp(e, st) {
      const isTitle = e.role === 'title';
      const usePh = isTitle && !st.titleDone && st.layoutKey !== 'blank' && !st.inGroup;
      if (usePh) st.titleDone = true;
      const color = col(e.color);
      const base = {
        fs: clamp(+e.fs || 24, 6, 300), color, b: e.b == null ? isTitle : !!e.b, i: !!e.i, u: !!e.u, font: e.font, al: alignOf(e.al, 'left'), title: isTitle,
        a: opOf(e) * (e.muted && !color ? 0.72 : 1),
      };
      let paras = htmlToParas(e.html, base.fs);
      if (!paras.length && e.bullets) paras = [{ list: 'ul', lvl: 0, runs: [] }];
      const n = ++st.count;
      const nv = usePh
        ? nvPr(st, e, 'Titel ' + n, 'Sp', T('p:cNvSpPr', null, T('a:spLocks', { noGrp: 1 })), T('p:ph', { type: st.layoutKey === 'title' ? 'ctrTitle' : 'title' }))
        : nvPr(st, e, (isTitle ? 'Titel ' : 'Tekstvak ') + n, 'Sp', T('p:cNvSpPr', { txBox: 1 }));
      const fill = col(e.fill);
      return T('p:sp', null, nv,
        T('p:spPr', null, xfrm(e, e.rot), geom('rect'), fill ? solid(srgb(fill, opOf(e))) : T('a:noFill'), shadowXml(e)),
        txBody('p:txBody', paras, base, { wrap: 'square', lIns: emu(8), tIns: emu(4), rIns: emu(8), bIns: emu(4), rtlCol: 0, anchor: anchorOf(e.va, 't') }));
    }

    function lineSp(e, st) {
      const stroke = col(e.stroke);
      const sw = clamp(+e.sw || 3, 1, 40);
      const heads = e.heads || 'none';
      const end = (name, on) => (on ? T(name, { type: 'triangle', w: 'med', len: 'med' }) : null);
      return T('p:cxnSp', null, nvPr(st, e, 'Lijn ' + ++st.count, 'CxnSp'),
        T('p:spPr', null, xfrm(e, 0, { flipH: e.fx ? 1 : null, flipV: e.fy ? 1 : null }), geom('line'),
          T('a:ln', { w: emu(sw), cap: 'rnd' }, solid(stroke ? srgb(stroke, opOf(e)) : scheme('accent1', opOf(e))),
            e.dash === 'dash' || e.dash === 'dot' ? T('a:prstDash', { val: e.dash === 'dot' ? 'sysDot' : 'dash' }) : null, T('a:round'),
            end('a:headEnd', heads === 'start' || heads === 'both'), end('a:tailEnd', heads === 'end' || heads === 'both')),
          shadowXml(e)));
    }

    function shapeSp(e, st) {
      if (e.shape === 'line') return lineSp(e, st);
      const g = presetOf(e);
      const stroke = col(e.stroke);
      const sw = stroke ? clamp(+e.sw || 3, 1, 40) : 0;
      let box = { x: +e.x || 0, y: +e.y || 0, w: +e.w || 0, h: +e.h || 0 };
      if (sw) box = { x: box.x + sw / 2, y: box.y + sw / 2, w: Math.max(0, box.w - sw), h: Math.max(0, box.h - sw) };
      if (g.body) box = calloutBody(box, g.body, e.rot);
      const op = opOf(e);
      const own = e.fill === 'none' ? null : col(e.fill);
      const fillHex = e.fill === 'none' ? null : own || th.accent;
      const base = {
        fs: clamp(+e.fs || 20, 6, 300), color: col(e.color) || (fillHex ? D.contrast(fillHex) : null), b: !!e.b, i: !!e.i, u: !!e.u, font: e.font,
        al: alignOf(e.al, 'center'), a: op,
      };
      return T('p:sp', null, nvPr(st, e, 'Vorm ' + ++st.count, 'Sp'),
        T('p:spPr', null, xfrm(box, e.rot), geom(g.prst, g.av),
          e.fill === 'none' ? T('a:noFill') : solid(own ? srgb(own, op) : scheme('accent1', op)),
          stroke ? T('a:ln', { w: emu(sw), cap: e.dash ? 'rnd' : null }, solid(srgb(stroke, op)), e.dash === 'dash' || e.dash === 'dot' ? T('a:prstDash', { val: e.dash === 'dot' ? 'sysDot' : 'dash' }) : null, T('a:round')) : T('a:ln', null, T('a:noFill')),
          shadowXml(e)),
        txBody('p:txBody', htmlToParas(e.html, base.fs), base, { wrap: 'square', lIns: emu(4), tIns: emu(2), rIns: emu(4), bIns: emu(2), rtlCol: 0, anchor: anchorOf(e.va, 'ctr') }));
    }

    async function imagePic(e, st) {
      const src = String(e.src || '');
      const parsed = /^data:/i.test(src) ? Z.parseDataUrl(src) : null;
      let kind = parsed ? imageKind(parsed.bytes) : null;
      if (!parsed || !SHOWN[kind]) {
        /* Een afbeelding van internet zit niet in het document; er komt een vak met het adres voor in de plaats. */
        if (!/^https?:/i.test(src)) return '';
        return shapeSp({ ...e, type: 'shape', shape: 'rect', fill: '#ececf1', stroke: '#a8a8b4', sw: 1, dash: 'dash', color: '#6a6a78', fs: 12, html: esc('Afbeelding van internet: ' + src), crop: null }, st);
      }
      let bytes = parsed.bytes;
      let svgRel = null;
      if (kind === 'svg' || kind === 'webp') {
        const png = await rasterize(src, +e.w || 100, +e.h || 100);
        if (kind === 'svg') {
          svgRel = st.rel('image', '../media/' + mediaPart(src, 'svg', bytes).split('/').pop());
          bytes = png || Z.fromBase64(BLANK_PNG);
          kind = 'png';
        } else if (png) {
          bytes = png;
          kind = 'png';
        }
      }
      const rid = st.rel('image', '../media/' + mediaPart(kind + ':' + src, kind, bytes).split('/').pop());
      const c = D.cropOf(e);
      const cropped = c.l + c.t + c.r + c.b > 0.0005;
      const pct = (v) => Math.round(v * 100000);
      const op = opOf(e);
      return T('p:pic', null, nvPr(st, e, 'Afbeelding ' + ++st.count, 'Pic', T('p:cNvPicPr', null, T('a:picLocks', { noChangeAspect: 1 }))),
        T('p:blipFill', null,
          T('a:blip', { 'r:embed': rid }, op < 1 ? T('a:alphaModFix', { amt: pct(op) }) : null,
            svgRel ? T('a:extLst', null, T('a:ext', { uri: '{96DAC541-7B7A-43D3-8B79-37D633B846F1}' }, T('asvg:svgBlip', { 'xmlns:asvg': 'http://schemas.microsoft.com/office/drawing/2016/SVG/main', 'r:embed': svgRel }))) : null),
          cropped ? T('a:srcRect', { l: pct(c.l), t: pct(c.t), r: pct(c.r), b: pct(c.b) }) : null, T('a:stretch', null, T('a:fillRect'))),
        T('p:spPr', null, xfrm(e, e.rot), geom('rect'), shadowXml(e)));
    }

    function tableFrame(e, st) {
      const t = D.fixTable({ cells: e.cells, cw: e.cw });
      const fs = clamp(+e.fs || 18, 6, 120);
      const rows = t.cells.length;
      const cols = t.cw.length;
      const spread = (total, parts) => {
        const out = parts.map((p) => Math.floor(total * p));
        out[out.length - 1] += total - out.reduce((s, v) => s + v, 0);
        return out;
      };
      const widths = spread(emu(e.w), t.cw);
      const heights = spread(emu(e.h), Array(rows).fill(1 / rows));
      const edge = (name) => T(name, { w: emu(1), cap: 'flat', cmpd: 'sng', algn: 'ctr' }, solid(srgb(mix(st.bg, th.fg, 0.26))), T('a:prstDash', { val: 'solid' }));
      const borders = edge('a:lnL') + edge('a:lnR') + edge('a:lnT') + edge('a:lnB');
      const tr = t.cells.map((row, r) => T('a:tr', { h: heights[r] }, row.map((cell) => {
        const head = !!e.head && r === 0;
        const own = col(cell.fill);
        const fill = own || (head ? th.accent : e.band && (r - (e.head ? 1 : 0)) % 2 === 1 ? mix(st.bg, th.fg, 0.08) : null);
        const base = { fs, color: own ? D.contrast(own) : head ? D.contrast(th.accent) : col(e.color), b: head, i: false, u: false, font: e.font, al: alignOf(cell.al, 'left'), a: 1 };
        return T('a:tc', null, txBody('a:txBody', htmlToParas(cell.html, fs), base, null),
          T('a:tcPr', { marL: emu(0.55 * fs), marR: emu(0.55 * fs), marT: emu(0.3 * fs), marB: emu(0.3 * fs), anchor: 'ctr' }, borders, fill ? solid(srgb(fill)) : T('a:noFill')));
      })));
      return T('p:graphicFrame', null,
        nvPr(st, e, 'Tabel ' + ++st.count, 'GraphicFrame', T('p:cNvGraphicFramePr', null, T('a:graphicFrameLocks', { noGrp: 1 }))),
        T('p:xfrm', null, T('a:off', { x: emu(e.x), y: emu(e.y) }), T('a:ext', { cx: emu(e.w), cy: emu(e.h) })),
        T('a:graphic', null, T('a:graphicData', { uri: NS_A.replace(/main$/, 'table') },
          T('a:tbl', null, T('a:tblPr', { firstRow: e.head ? 1 : null, bandRow: e.band ? 1 : null }) || '<a:tblPr/>',
            T('a:tblGrid', null, widths.map((w) => T('a:gridCol', { w }))), tr.slice(0, rows), cols ? null : null))));
    }

    let chartCount = 0;
    async function chartFrame(e, st) {
      const c = D.fixChart({ kind: e.kind, title: e.title, cats: Array.isArray(e.cats) ? e.cats.slice() : [], series: (Array.isArray(e.series) ? e.series : []).map((s) => ({ ...s })), legend: e.legend, labels: e.labels });
      const pal = paletteOf(th);
      const pie = c.kind === 'pie';
      const line = c.kind === 'line';
      const series = pie ? c.series.slice(0, 1) : c.series;
      const n = c.cats.length;
      const L = (i) => String.fromCharCode(66 + i);
      const fg = th.fg;
      const px = clamp(Math.min(+e.w || 300, +e.h || 200) / 22, 9, 15);
      const strCache = (items) => T('c:strCache', null, T('c:ptCount', { val: items.length }), items.map((v, i) => T('c:pt', { idx: i }, T('c:v', null, esc(v)))));
      const textPr = (name, k, bold) => T(name, null, '<a:bodyPr/><a:lstStyle/>', T('a:p', null, T('a:pPr', null, T('a:defRPr', { sz: size(px * k), b: bold ? 1 : 0 }, solid(srgb(fg)))), T('a:endParaRPr', { lang: 'nl-NL' })));
      const flagEl = (name, on) => T(name, { val: on ? 1 : 0 });
      const labels = T('c:dLbls', null, textPr('c:txPr', 0.85, pie), flagEl('c:showLegendKey', 0), flagEl('c:showVal', c.labels && !pie), flagEl('c:showCatName', 0), flagEl('c:showSerName', 0),
        flagEl('c:showPercent', c.labels && pie), flagEl('c:showBubbleSize', 0));
      const hairline = (a, w) => T('c:spPr', null, T('a:ln', { w: emu(w || 1) }, solid(srgb(fg, a))));
      const ser = series.map((s, i) => {
        const color = col(s.color) || pal[i % pal.length];
        const head = T('c:idx', { val: i }) + T('c:order', { val: i }) + T('c:tx', null, T('c:strRef', null, T('c:f', null, 'Sheet1!$' + L(i) + '$1'), strCache([s.name])));
        const cat = T('c:cat', null, T('c:strRef', null, T('c:f', null, 'Sheet1!$A$2:$A$' + (n + 1)), strCache(c.cats)));
        const val = T('c:val', null, T('c:numRef', null, T('c:f', null, 'Sheet1!$' + L(i) + '$2:$' + L(i) + '$' + (n + 1)),
          T('c:numCache', null, T('c:formatCode', null, 'General'), T('c:ptCount', { val: n }), s.values.map((v, k) => T('c:pt', { idx: k }, T('c:v', null, String(v)))))));
        if (pie) {
          return T('c:ser', null, head, c.cats.map((_, k) => T('c:dPt', null, T('c:idx', { val: k }), T('c:bubble3D', { val: 0 }), T('c:spPr', null, solid(srgb(pal[k % pal.length])), T('a:ln', null, T('a:noFill'))))), cat, val);
        }
        if (line) {
          return T('c:ser', null, head, T('c:spPr', null, T('a:ln', { w: emu(2.5), cap: 'rnd' }, solid(srgb(color)), T('a:round'))),
            T('c:marker', null, T('c:symbol', { val: 'circle' }), T('c:size', { val: 6 }), T('c:spPr', null, solid(srgb(color)), T('a:ln', null, T('a:noFill')))), cat, val, T('c:smooth', { val: 0 }));
        }
        return T('c:ser', null, head, T('c:spPr', null, solid(srgb(color))), T('c:invertIfNegative', { val: 0 }), cat, val);
      });
      const horizontal = c.kind === 'bar';
      const axes = T('c:axId', { val: 111111111 }) + T('c:axId', { val: 222222222 });
      let plot;
      if (pie) plot = T('c:pieChart', null, T('c:varyColors', { val: 1 }), ser, labels, T('c:firstSliceAng', { val: 0 }));
      else if (line) plot = T('c:lineChart', null, T('c:grouping', { val: 'standard' }), T('c:varyColors', { val: 0 }), ser, labels, T('c:marker', { val: 1 }), axes);
      else plot = T('c:barChart', null, T('c:barDir', { val: horizontal ? 'bar' : 'col' }), T('c:grouping', { val: 'clustered' }), T('c:varyColors', { val: 0 }), ser, labels, T('c:gapWidth', { val: 40 }), T('c:overlap', { val: 0 }), axes);
      if (!pie) {
        plot += T('c:catAx', null, T('c:axId', { val: 111111111 }), T('c:scaling', null, T('c:orientation', { val: horizontal ? 'maxMin' : 'minMax' })), T('c:delete', { val: 0 }),
          T('c:axPos', { val: horizontal ? 'l' : 'b' }), T('c:numFmt', { formatCode: 'General', sourceLinked: 0 }), T('c:majorTickMark', { val: 'none' }), T('c:minorTickMark', { val: 'none' }),
          T('c:tickLblPos', { val: 'nextTo' }), hairline(0.55), textPr('c:txPr', 1), T('c:crossAx', { val: 222222222 }), T('c:crosses', { val: 'autoZero' }), T('c:auto', { val: 1 }),
          T('c:lblAlgn', { val: 'ctr' }), T('c:lblOffset', { val: 100 }), T('c:noMultiLvlLbl', { val: 0 }));
        plot += T('c:valAx', null, T('c:axId', { val: 222222222 }), T('c:scaling', null, T('c:orientation', { val: 'minMax' })), T('c:delete', { val: 0 }),
          T('c:axPos', { val: horizontal ? 'b' : 'l' }), T('c:majorGridlines', null, hairline(0.16)), T('c:numFmt', { formatCode: 'General', sourceLinked: 0 }),
          T('c:majorTickMark', { val: 'none' }), T('c:minorTickMark', { val: 'none' }), T('c:tickLblPos', { val: 'nextTo' }), T('c:spPr', null, T('a:ln', null, T('a:noFill'))), textPr('c:txPr', 1),
          T('c:crossAx', { val: 111111111 }), T('c:crosses', { val: horizontal ? 'max' : 'autoZero' }), T('c:crossBetween', { val: 'between' }));
      }
      const legend = c.legend && (pie || series.length > 1);
      const xml = X.DECL + T('c:chartSpace', { 'xmlns:c': NS_C, 'xmlns:a': NS_A, 'xmlns:r': R_NS }, T('c:date1904', { val: 0 }), T('c:roundedCorners', { val: 0 }),
        T('c:chart', null,
          c.title ? T('c:title', null, T('c:tx', null, T('c:rich', null, '<a:bodyPr/><a:lstStyle/>', T('a:p', null, T('a:pPr', null, T('a:defRPr', { sz: size(px * 1.35), b: 1 }, solid(srgb(fg)))),
            T('a:r', null, T('a:rPr', { lang: 'nl-NL', sz: size(px * 1.35), b: 1 }, solid(srgb(fg))), T('a:t', null, esc(c.title)))))), T('c:overlay', { val: 0 })) : null,
          T('c:autoTitleDeleted', { val: c.title ? 0 : 1 }), T('c:plotArea', null, '<c:layout/>', plot),
          legend ? T('c:legend', null, T('c:legendPos', { val: 'b' }), T('c:overlay', { val: 0 }), textPr('c:txPr', 1)) : null,
          T('c:plotVisOnly', { val: 1 }), T('c:dispBlanksAs', { val: 'gap' })),
        T('c:spPr', null, T('a:noFill'), T('a:ln', null, T('a:noFill'))), textPr('c:txPr', 1), T('c:externalData', { 'r:id': 'rId1' }, T('c:autoUpdate', { val: 0 })));

      /* De gegevens als kleine werkmap erbij, zodat "Gegevens bewerken" in PowerPoint werkt. */
      const NS_S = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
      const cell = (ref, v) => (typeof v === 'number' ? T('c', { r: ref }, T('v', null, String(v))) : T('c', { r: ref, t: 'inlineStr' }, T('is', null, T('t', null, esc(v)))));
      const sheetRows = [T('row', { r: 1 }, cell('A1', ''), series.map((s, i) => cell(L(i) + '1', s.name)))];
      c.cats.forEach((name, k) => sheetRows.push(T('row', { r: k + 2 }, cell('A' + (k + 2), name), series.map((s, i) => cell(L(i) + (k + 2), s.values[k])))));
      const book = await Z.write([
        { name: '[Content_Types].xml', data: X.DECL + T('Types', { xmlns: 'http://schemas.openxmlformats.org/package/2006/content-types' }, T('Default', { Extension: 'rels', ContentType: 'application/vnd.openxmlformats-package.relationships+xml' }),
          T('Default', { Extension: 'xml', ContentType: 'application/xml' }), T('Override', { PartName: '/xl/workbook.xml', ContentType: CT + 'spreadsheetml.sheet.main+xml' }),
          T('Override', { PartName: '/xl/worksheets/sheet1.xml', ContentType: CT + 'spreadsheetml.worksheet+xml' })) },
        { name: '_rels/.rels', data: relsXml([{ id: 'rId1', type: REL + 'officeDocument', target: 'xl/workbook.xml' }]) },
        { name: 'xl/workbook.xml', data: X.DECL + T('workbook', { xmlns: NS_S, 'xmlns:r': R_NS }, T('sheets', null, T('sheet', { name: 'Sheet1', sheetId: 1, 'r:id': 'rId1' }))) },
        { name: 'xl/_rels/workbook.xml.rels', data: relsXml([{ id: 'rId1', type: REL + 'worksheet', target: 'worksheets/sheet1.xml' }]) },
        { name: 'xl/worksheets/sheet1.xml', data: X.DECL + T('worksheet', { xmlns: NS_S }, T('sheetData', null, sheetRows)) },
      ]);
      const num = ++chartCount;
      files.push({ name: 'ppt/embeddings/Microsoft_Excel_Sheet' + num + '.xlsx', data: book, store: true });
      part('ppt/charts/chart' + num + '.xml', CT + 'drawingml.chart+xml', xml);
      files.push({ name: 'ppt/charts/_rels/chart' + num + '.xml.rels', data: relsXml([{ id: 'rId1', type: REL + 'package', target: '../embeddings/Microsoft_Excel_Sheet' + num + '.xlsx' }]) });
      const rid = st.rel('chart', '../charts/chart' + num + '.xml');
      return T('p:graphicFrame', null, nvPr(st, e, 'Grafiek ' + ++st.count, 'GraphicFrame', T('p:cNvGraphicFramePr', null, T('a:graphicFrameLocks', { noGrp: 1 }))),
        T('p:xfrm', null, T('a:off', { x: emu(e.x), y: emu(e.y) }), T('a:ext', { cx: emu(e.w), cy: emu(e.h) })),
        T('a:graphic', null, T('a:graphicData', { uri: NS_C }, T('c:chart', { 'xmlns:c': NS_C, 'xmlns:r': R_NS, 'r:id': rid }))));
    }

    async function elementXml(e, st) {
      if (!e || typeof e !== 'object') return '';
      if (e.type === 'text') return textSp(e, st);
      if (e.type === 'shape') return shapeSp(e, st);
      if (e.type === 'image') return imagePic(e, st);
      if (e.type === 'table' && Array.isArray(e.cells)) return tableFrame(e, st);
      if (e.type === 'chart') return chartFrame(e, st);
      return '';
    }

    /* --- Overgang en animaties --- */
    function transitionXml(trans) {
      const t = D.fixTransition(trans);
      if (!t) return '';
      const ms = Math.round(t.dur * 1000);
      const spd = t.dur >= 0.9 ? 'slow' : t.dur >= 0.6 ? 'med' : 'fast';
      const d = { left: 'l', right: 'r', up: 'u', down: 'd' }[t.dir] || 'l';
      const old = t.type === 'push' ? T('p:push', { dir: d }) : t.type === 'wipe' ? T('p:wipe', { dir: d }) : t.type === 'zoom' ? T('p:zoom', { dir: 'in' }) : '<p:fade/>';
      return T('mc:AlternateContent', { 'xmlns:mc': NS_MC },
        T('mc:Choice', { 'xmlns:p14': NS_P14, Requires: 'p14' }, T('p:transition', { spd, 'p14:dur': ms }, t.type === 'flip' ? T('p14:flip', { dir: 'l' }) : old)),
        T('mc:Fallback', null, T('p:transition', { spd }, old)));
    }
    function timingXml(anims, st) {
      const list = [];
      for (const a of D.fixAnims(anims, new Set(st.ids.keys()))) {
        const spid = st.ids.get(a.el);
        const prev = list[list.length - 1];
        /* Een groep is in PowerPoint één doel: de animaties van de onderdelen vallen samen. */
        if (list.some((it) => it.spid === spid && it.a.kind === a.kind) && prev && prev.spid === spid) continue;
        list.push({ a, spid });
      }
      if (!list.length) return '';
      let n = 2;
      const id = () => ++n;
      const ms = (s) => Math.round(s * 1000);
      const groups = [];
      for (const it of list) {
        if (it.a.start === 'click' || !groups.length) groups.push({ auto: it.a.start !== 'click', inner: [[it]] });
        else if (it.a.start === 'after') groups[groups.length - 1].inner.push([it]);
        else groups[groups.length - 1].inner[groups[groups.length - 1].inner.length - 1].push(it);
      }
      function effect(it, nodeType) {
        const a = it.a;
        const dur = Math.max(2, ms(a.dur));
        const tgt = T('p:tgtEl', null, T('p:spTgt', { spid: it.spid }));
        const set = (val, delay) => T('p:set', null, T('p:cBhvr', null, T('p:cTn', { id: id(), dur: 1, fill: 'hold' }, T('p:stCondLst', null, T('p:cond', { delay }))), tgt,
          T('p:attrNameLst', null, T('p:attrName', null, 'style.visibility'))), T('p:to', null, T('p:strVal', { val })));
        const anim = (attr, from, to) => T('p:anim', { calcmode: 'lin', valueType: 'num' }, T('p:cBhvr', { additive: 'base' }, T('p:cTn', { id: id(), dur, fill: 'hold' }), tgt,
          T('p:attrNameLst', null, T('p:attrName', null, attr))), T('p:tavLst', null, T('p:tav', { tm: 0 }, T('p:val', null, T('p:strVal', { val: from }))), T('p:tav', { tm: 100000 }, T('p:val', null, T('p:strVal', { val: to })))));
        const fade = (way) => T('p:animEffect', { transition: way, filter: 'fade' }, T('p:cBhvr', null, T('p:cTn', { id: id(), dur }), tgt));
        const inn = a.kind !== 'out';
        let preset = 10;
        let sub = 0;
        let kids;
        if (a.fx === 'appear') {
          preset = 1;
          kids = set(inn ? 'visible' : 'hidden', 0);
        } else if (a.fx === 'fly') {
          preset = 2;
          sub = { left: 8, right: 2, top: 1, bottom: 4 }[a.dir] || 8;
          const horiz = sub === 8 || sub === 2;
          const off = sub === 8 ? '0-#ppt_w/2' : sub === 2 ? '1+#ppt_w/2' : sub === 1 ? '0-#ppt_h/2' : '1+#ppt_h/2';
          const ax = horiz ? [off, '#ppt_x'] : ['#ppt_x', '#ppt_x'];
          const ay = horiz ? ['#ppt_y', '#ppt_y'] : [off, '#ppt_y'];
          kids = inn ? set('visible', 0) + anim('ppt_x', ax[0], ax[1]) + anim('ppt_y', ay[0], ay[1]) : anim('ppt_x', ax[1], ax[0]) + anim('ppt_y', ay[1], ay[0]) + set('hidden', dur - 1);
        } else if (a.fx === 'zoom') {
          preset = 53;
          sub = inn ? 16 : 32;
          kids = inn ? set('visible', 0) + anim('ppt_w', '0', '#ppt_w') + anim('ppt_h', '0', '#ppt_h') + fade('in') : anim('ppt_w', '#ppt_w', '0') + anim('ppt_h', '#ppt_h', '0') + fade('out') + set('hidden', dur - 1);
        } else kids = inn ? set('visible', 0) + fade('in') : fade('out') + set('hidden', dur - 1);
        return T('p:par', null, T('p:cTn', { id: id(), presetID: preset, presetClass: inn ? 'entr' : 'exit', presetSubtype: sub, fill: 'hold', grpId: 0, nodeType },
          T('p:stCondLst', null, T('p:cond', { delay: ms(a.delay) })), T('p:childTnLst', null, kids)));
      }
      let out = '';
      for (const g of groups) {
        let at = 0;
        let inner = '';
        g.inner.forEach((par, pi) => {
          let end = at;
          let fx = '';
          par.forEach((it, i) => {
            const first = pi === 0 && i === 0;
            fx += effect(it, first ? (g.auto ? (it.a.start === 'after' ? 'afterEffect' : 'withEffect') : 'clickEffect') : i === 0 ? 'afterEffect' : 'withEffect');
            end = Math.max(end, at + ms(it.a.delay) + (it.a.fx === 'appear' ? 0 : ms(it.a.dur)));
          });
          inner += T('p:par', null, T('p:cTn', { id: id(), fill: 'hold' }, T('p:stCondLst', null, T('p:cond', { delay: at })), T('p:childTnLst', null, fx)));
          at = end;
        });
        out += T('p:par', null, T('p:cTn', { id: id(), fill: 'hold' },
          T('p:stCondLst', null, T('p:cond', { delay: 'indefinite' }), g.auto ? T('p:cond', { evt: 'onBegin', delay: 0 }, T('p:tn', { val: 2 })) : null), T('p:childTnLst', null, inner)));
      }
      const cond = (evt) => T('p:cond', { evt, delay: 0 }, T('p:tgtEl', null, '<p:sldTgt/>'));
      return T('p:timing', null, T('p:tnLst', null, T('p:par', null, T('p:cTn', { id: 1, dur: 'indefinite', restart: 'never', nodeType: 'tmRoot' }, T('p:childTnLst', null,
        T('p:seq', { concurrent: 1, nextAc: 'seek' }, T('p:cTn', { id: 2, dur: 'indefinite', nodeType: 'mainSeq' }, T('p:childTnLst', null, out)),
          T('p:prevCondLst', null, cond('onPrev')), T('p:nextCondLst', null, cond('onNext'))))))));
    }

    /* --- Thema, diamodel en indelingen --- */
    const dark = isDark(th.bg);
    const pal = paletteOf(th);
    const themeXml = X.DECL + T('a:theme', { 'xmlns:a': NS_A, name: 'Pillar ' + th.name },
      T('a:themeElements', null,
        T('a:clrScheme', { name: 'Pillar ' + th.name },
          T('a:dk1', null, srgb(dark ? th.bg : th.fg)), T('a:lt1', null, srgb(dark ? th.fg : th.bg)), T('a:dk2', null, srgb(dark ? th.bg : th.fg)), T('a:lt2', null, srgb(dark ? th.fg : th.bg)),
          [0, 1, 2, 3, 4, 5].map((i) => T('a:accent' + (i + 1), null, srgb(pal[i % pal.length]))), T('a:hlink', null, srgb(th.accent)), T('a:folHlink', null, srgb(mix(th.accent, th.fg, 0.4)))),
        T('a:fontScheme', { name: 'Pillar' },
          T('a:majorFont', null, T('a:latin', { typeface: th.serifTitle ? SERIF : SANS }), '<a:ea typeface=""/><a:cs typeface=""/>'),
          T('a:minorFont', null, T('a:latin', { typeface: th.serifBody ? SERIF : SANS }), '<a:ea typeface=""/><a:cs typeface=""/>')),
        T('a:fmtScheme', { name: 'Pillar' },
          T('a:fillStyleLst', null, [0, 1, 2].map(() => solid(scheme('phClr')))),
          T('a:lnStyleLst', null, [9525, 19050, 28575].map((w) => T('a:ln', { w, cap: 'flat', cmpd: 'sng', algn: 'ctr' }, solid(scheme('phClr')), T('a:prstDash', { val: 'solid' })))),
          T('a:effectStyleLst', null, [0, 1, 2].map(() => '<a:effectStyle><a:effectLst/></a:effectStyle>')),
          T('a:bgFillStyleLst', null, [0, 1, 2].map(() => solid(scheme('phClr')))))),
      '<a:objectDefaults/><a:extraClrSchemeLst/>');
    const clrMap = T('p:clrMap', { bg1: dark ? 'dk1' : 'lt1', tx1: dark ? 'lt1' : 'dk1', bg2: dark ? 'dk2' : 'lt2', tx2: dark ? 'lt2' : 'dk2', accent1: 'accent1', accent2: 'accent2', accent3: 'accent3', accent4: 'accent4', accent5: 'accent5', accent6: 'accent6', hlink: 'hlink', folHlink: 'folHlink' });
    const fx = W / 960;
    const TITLE_BOX = { x: 60 * fx, y: 36, w: 840 * fx, h: 84 };
    const FOOT_BOX = { x: 36, y: H - 34, w: W - 72 - 70, h: 20 };
    const NUM_BOX = { x: W - 36 - 60, y: H - 34, w: 60, h: 20 };
    const footBase = (al) => ({ fs: 13, color: null, b: false, i: false, u: false, font: null, al, a: 0.62 });
    const holder = (id, name, ph, box, text, base, anchor) => T('p:sp', null,
      T('p:nvSpPr', null, T('p:cNvPr', { id, name }), T('p:cNvSpPr', null, T('a:spLocks', { noGrp: 1 })), T('p:nvPr', null, T('p:ph', ph))),
      T('p:spPr', null, box ? xfrm(box) : null) || '<p:spPr/>',
      T('p:txBody', null, T('a:bodyPr', { lIns: emu(8), tIns: emu(4), rIns: emu(8), bIns: emu(4), anchor: anchor || 't' }, T('a:noAutofit')), '<a:lstStyle/>', text(base)));
    const plainP = (s) => () => T('a:p', null, T('a:r', null, T('a:rPr', { lang: 'nl-NL' }), T('a:t', null, esc(s))));
    const footP = (s) => (base) => T('a:p', null, T('a:pPr', { algn: base.al === 'right' ? 'r' : 'l' }), s == null
      ? T('a:fld', { id: '{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}', type: 'slidenum' }, rPr('a:rPr', {}, base), T('a:t', null, '\u2039nr.\u203a'))
      : T('a:r', null, rPr('a:rPr', {}, base), T('a:t', null, esc(s))));
    const footHolders = (first, text, num) => (text == null ? '' : holder(first, 'Voettekst', { type: 'ftr', sz: 'quarter', idx: 11 }, FOOT_BOX, footP(text), footBase('left'), 'ctr')) +
      (num ? holder(first + 1, 'Dianummer', { type: 'sldNum', sz: 'quarter', idx: 12 }, NUM_BOX, footP(null), footBase('right'), 'ctr') : '');
    const lvlStyle = (attrs, def) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => T('a:lvl' + n + 'pPr', { marL: 0, indent: 0, algn: 'l', defTabSz: 914400, rtl: 0, eaLnBrk: 1, latinLnBrk: 0, hangingPunct: 1, ...attrs }, '<a:buNone/>', def));
    const defRPr = (px, bold, face) => T('a:defRPr', { sz: size(px), b: bold ? 1 : 0, kern: 1200 }, solid(scheme('tx1')), T('a:latin', { typeface: '+' + face + '-lt' }), T('a:ea', { typeface: '+' + face + '-ea' }), T('a:cs', { typeface: '+' + face + '-cs' }));

    const layoutKeys = [];
    for (const s of slides) {
      const key = Object.prototype.hasOwnProperty.call(LAYOUT_OUT, s.layout) ? s.layout : '';
      if (!layoutKeys.includes(key)) layoutKeys.push(key);
    }
    if (!layoutKeys.length) layoutKeys.push('');
    layoutKeys.forEach((key, i) => {
      const [kind, name] = LAYOUT_OUT[key];
      const titlePh = key === 'blank' ? '' : holder(2, 'Titel', { type: key === 'title' ? 'ctrTitle' : 'title' }, TITLE_BOX, plainP('Klik om de titel te bewerken'), null, 'ctr');
      part('ppt/slideLayouts/slideLayout' + (i + 1) + '.xml', CT + 'presentationml.slideLayout+xml', X.DECL + T('p:sldLayout', { ...ROOT_NS, type: kind, preserve: 1 },
        T('p:cSld', { name }, T('p:spTree', null, GROUP_HEAD, titlePh, footHolders(3, '', true))), '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>'));
      files.push({ name: 'ppt/slideLayouts/_rels/slideLayout' + (i + 1) + '.xml.rels', data: relsXml([{ id: 'rId1', type: REL + 'slideMaster', target: '../slideMasters/slideMaster1.xml' }]) });
    });
    part('ppt/slideMasters/slideMaster1.xml', CT + 'presentationml.slideMaster+xml', X.DECL + T('p:sldMaster', ROOT_NS,
      T('p:cSld', null, T('p:bg', null, T('p:bgPr', null, solid(scheme('bg1')), '<a:effectLst/>')),
        T('p:spTree', null, GROUP_HEAD,
          holder(2, 'Titel', { type: 'title' }, TITLE_BOX, plainP('Klik om de titel te bewerken'), null, 'ctr'),
          holder(3, 'Tekst', { type: 'body', idx: 1 }, { x: 60 * fx, y: 140, w: 840 * fx, h: 350 }, plainP('Klik om tekst te bewerken')),
          footHolders(4, '', true))),
      clrMap,
      T('p:sldLayoutIdLst', null, layoutKeys.map((_, i) => T('p:sldLayoutId', { id: 2147483649 + i, 'r:id': 'rId' + (i + 1) }))),
      T('p:txStyles', null,
        T('p:titleStyle', null, T('a:lvl1pPr', { algn: 'l', defTabSz: 914400, rtl: 0, eaLnBrk: 1, latinLnBrk: 0, hangingPunct: 1 }, T('a:lnSpc', null, T('a:spcPct', { val: 90000 })), '<a:buNone/>', defRPr(38, true, 'mj'))),
        T('p:bodyStyle', null, lvlStyle({}, defRPr(24, false, 'mn'))),
        T('p:otherStyle', null, lvlStyle({}, defRPr(24, false, 'mn'))))));
    files.push({ name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: relsXml([
      ...layoutKeys.map((_, i) => ({ id: 'rId' + (i + 1), type: REL + 'slideLayout', target: '../slideLayouts/slideLayout' + (i + 1) + '.xml' })),
      { id: 'rId' + (layoutKeys.length + 1), type: REL + 'theme', target: '../theme/theme1.xml' },
    ]) });
    part('ppt/theme/theme1.xml', CT + 'theme+xml', themeXml);

    /* --- De dia's --- */
    const foot = data.footer && typeof data.footer === 'object' && (data.footer.text || data.footer.num) ? data.footer : null;
    let anyNotes = false;
    for (let i = 0; i < slides.length; i++) {
      const s = slides[i];
      const els = Array.isArray(s.els) ? s.els.filter((e) => e && typeof e === 'object') : [];
      const rels = [];
      const layoutKey = Object.prototype.hasOwnProperty.call(LAYOUT_OUT, s.layout) ? s.layout : '';
      let nextId = 1;
      const st = {
        bg: col(s.bg) || th.bg, layoutKey, titleDone: false, inGroup: false, count: 0, ids: new Map(), groupId: null,
        spid(e) {
          const id = ++nextId;
          if (e && e.id != null) st.ids.set(e.id, st.groupId || id);
          return id;
        },
        rel(kind, target) {
          const id = 'rId' + (rels.length + 2);
          rels.push({ id, type: REL + kind, target });
          return id;
        },
      };
      let tree = '';
      const done = new Set();
      for (const e of els) {
        if (done.has(e)) continue;
        const members = e.group ? els.filter((x) => x.group === e.group) : [e];
        if (members.length < 2) {
          done.add(e);
          tree += await elementXml(e, st);
          continue;
        }
        /* Een groep: het omhullende vak in dia-eenheden, de onderdelen houden hun eigen plaats. */
        const x0 = Math.min(...members.map((m) => +m.x || 0));
        const y0 = Math.min(...members.map((m) => +m.y || 0));
        const x1 = Math.max(...members.map((m) => (+m.x || 0) + (+m.w || 0)));
        const y1 = Math.max(...members.map((m) => (+m.y || 0) + (+m.h || 0)));
        const gid = ++nextId;
        st.groupId = gid;
        st.inGroup = true;
        let inner = '';
        for (const m of members) {
          done.add(m);
          inner += await elementXml(m, st);
        }
        st.groupId = null;
        st.inGroup = false;
        const off = T('a:off', { x: emu(x0), y: emu(y0) });
        const ext = T('a:ext', { cx: emu(x1 - x0), cy: emu(y1 - y0) });
        tree += T('p:grpSp', null, T('p:nvGrpSpPr', null, T('p:cNvPr', { id: gid, name: 'Groep ' + ++st.count }), '<p:cNvGrpSpPr/><p:nvPr/>'),
          T('p:grpSpPr', null, T('a:xfrm', null, off, ext, off.replace('a:off', 'a:chOff'), ext.replace('a:ext', 'a:chExt'))), inner);
      }
      if (foot && !(foot.skipTitle !== false && s.layout === 'title')) {
        const first = nextId + 1;
        nextId += 2;
        tree += footHolders(first, foot.text ? String(foot.text) : null, !!foot.num);
      }
      const bg = col(s.bg);
      const trans = transitionXml(s.trans);
      const timing = Array.isArray(s.anims) && s.anims.length ? timingXml(s.anims, st) : '';
      const notes = typeof s.notes === 'string' ? s.notes.trim() : '';
      const all = [{ id: 'rId1', type: REL + 'slideLayout', target: '../slideLayouts/slideLayout' + (layoutKeys.indexOf(layoutKey) + 1) + '.xml' }, ...rels];
      if (notes) {
        anyNotes = true;
        all.push({ id: 'rId' + (all.length + 1), type: REL + 'notesSlide', target: '../notesSlides/notesSlide' + (i + 1) + '.xml' });
        part('ppt/notesSlides/notesSlide' + (i + 1) + '.xml', CT + 'presentationml.notesSlide+xml', X.DECL + T('p:notes', ROOT_NS, T('p:cSld', null, T('p:spTree', null, GROUP_HEAD,
          T('p:sp', null, T('p:nvSpPr', null, T('p:cNvPr', { id: 2, name: 'Dia-afbeelding' }), T('p:cNvSpPr', null, T('a:spLocks', { noGrp: 1, noRot: 1, noChangeAspect: 1 })), T('p:nvPr', null, T('p:ph', { type: 'sldImg' }))), '<p:spPr/>'),
          T('p:sp', null, T('p:nvSpPr', null, T('p:cNvPr', { id: 3, name: 'Notities' }), T('p:cNvSpPr', null, T('a:spLocks', { noGrp: 1 })), T('p:nvPr', null, T('p:ph', { type: 'body', idx: 1 }))), '<p:spPr/>',
            T('p:txBody', null, '<a:bodyPr/><a:lstStyle/>', notes.split(/\r?\n/).map((line) => T('a:p', null, line ? T('a:r', null, T('a:rPr', { lang: 'nl-NL', dirty: 0 }), T('a:t', null, esc(line))) : T('a:endParaRPr', { lang: 'nl-NL' }))))))),
        '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>'));
        files.push({ name: 'ppt/notesSlides/_rels/notesSlide' + (i + 1) + '.xml.rels', data: relsXml([
          { id: 'rId1', type: REL + 'notesMaster', target: '../notesMasters/notesMaster1.xml' }, { id: 'rId2', type: REL + 'slide', target: '../slides/slide' + (i + 1) + '.xml' },
        ]) });
      }
      part('ppt/slides/slide' + (i + 1) + '.xml', CT + 'presentationml.slide+xml', X.DECL + T('p:sld', { ...ROOT_NS, show: s.hidden ? 0 : null },
        T('p:cSld', null, bg ? T('p:bg', null, T('p:bgPr', null, solid(srgb(bg)), '<a:effectLst/>')) : null, T('p:spTree', null, GROUP_HEAD, tree)),
        '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>', trans, timing));
      files.push({ name: 'ppt/slides/_rels/slide' + (i + 1) + '.xml.rels', data: relsXml(all) });
    }

    /* --- Notitiemodel (alleen als er notities zijn), presentatie en de rest van het pakket --- */
    const presRels = [{ id: 'rId1', type: REL + 'slideMaster', target: 'slideMasters/slideMaster1.xml' }];
    slides.forEach((_, i) => presRels.push({ id: 'rId' + (i + 2), type: REL + 'slide', target: 'slides/slide' + (i + 1) + '.xml' }));
    const more = (kind, target) => {
      const id = 'rId' + (presRels.length + 1);
      presRels.push({ id, type: REL + kind, target });
      return id;
    };
    let notesMasterId = null;
    if (anyNotes) {
      notesMasterId = more('notesMaster', 'notesMasters/notesMaster1.xml');
      part('ppt/theme/theme2.xml', CT + 'theme+xml', themeXml);
      part('ppt/notesMasters/notesMaster1.xml', CT + 'presentationml.notesMaster+xml', X.DECL + T('p:notesMaster', ROOT_NS,
        T('p:cSld', null, T('p:bg', null, T('p:bgRef', { idx: 1001 }, scheme('bg1'))), T('p:spTree', null, GROUP_HEAD,
          T('p:sp', null, T('p:nvSpPr', null, T('p:cNvPr', { id: 2, name: 'Dia-afbeelding' }), T('p:cNvSpPr', null, T('a:spLocks', { noGrp: 1, noRot: 1, noChangeAspect: 1 })), T('p:nvPr', null, T('p:ph', { type: 'sldImg', idx: 2 }))),
            T('p:spPr', null, T('a:xfrm', null, T('a:off', { x: wide ? 685800 : 1143000, y: 1143000 }), T('a:ext', { cx: wide ? 5486400 : 4572000, cy: wide ? 3086100 : 3429000 })), geom('rect'), '<a:noFill/>', T('a:ln', { w: 12700 }, solid(scheme('tx1'))))),
          T('p:sp', null, T('p:nvSpPr', null, T('p:cNvPr', { id: 3, name: 'Notities' }), T('p:cNvSpPr', null, T('a:spLocks', { noGrp: 1 })), T('p:nvPr', null, T('p:ph', { type: 'body', sz: 'quarter', idx: 3 }))),
            T('p:spPr', null, T('a:xfrm', null, T('a:off', { x: 685800, y: 4400550 }), T('a:ext', { cx: 5486400, cy: 3600450 })), geom('rect')),
            T('p:txBody', null, '<a:bodyPr/><a:lstStyle/>', plainP('Klik om tekst te bewerken')())))),
        clrMap,
        T('p:notesStyle', null, T('a:lvl1pPr', { marL: 0, algn: 'l', defTabSz: 914400, rtl: 0, eaLnBrk: 1, latinLnBrk: 0, hangingPunct: 1 }, T('a:defRPr', { sz: 1200, kern: 1200 }, solid(scheme('tx1')), T('a:latin', { typeface: '+mn-lt' }), T('a:ea', { typeface: '+mn-ea' }), T('a:cs', { typeface: '+mn-cs' }))))));
      files.push({ name: 'ppt/notesMasters/_rels/notesMaster1.xml.rels', data: relsXml([{ id: 'rId1', type: REL + 'theme', target: '../theme/theme2.xml' }]) });
    }
    more('presProps', 'presProps.xml');
    more('tableStyles', 'tableStyles.xml');
    more('theme', 'theme/theme1.xml');
    part('ppt/presProps.xml', CT + 'presentationml.presProps+xml', X.DECL + T('p:presentationPr', ROOT_NS));
    part('ppt/tableStyles.xml', CT + 'presentationml.tableStyles+xml', X.DECL + T('a:tblStyleLst', { 'xmlns:a': NS_A, def: '{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}' }));
    part('ppt/presentation.xml', CT + 'presentationml.presentation.main+xml', X.DECL + T('p:presentation', { ...ROOT_NS, saveSubsetFonts: 1 },
      T('p:sldMasterIdLst', null, T('p:sldMasterId', { id: 2147483648, 'r:id': 'rId1' })),
      notesMasterId ? T('p:notesMasterIdLst', null, T('p:notesMasterId', { 'r:id': notesMasterId })) : null,
      slides.length ? T('p:sldIdLst', null, slides.map((_, i) => T('p:sldId', { id: 256 + i, 'r:id': 'rId' + (i + 2) }))) : null,
      T('p:sldSz', { cx: 9144000, cy: wide ? 5143500 : 6858000, type: wide ? 'screen16x9' : 'screen4x3' }), T('p:notesSz', { cx: 6858000, cy: 9144000 }),
      T('p:defaultTextStyle', null, T('a:defPPr', null, T('a:defRPr', { lang: 'nl-NL' })), lvlStyle({}, defRPr(24, false, 'mn')))));
    files.push({ name: 'ppt/_rels/presentation.xml.rels', data: relsXml(presRels) });
    part('docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml', X.DECL + T('cp:coreProperties', {
      'xmlns:cp': 'http://schemas.openxmlformats.org/package/2006/metadata/core-properties', 'xmlns:dc': 'http://purl.org/dc/elements/1.1/', 'xmlns:dcterms': 'http://purl.org/dc/terms/',
      'xmlns:dcmitype': 'http://purl.org/dc/dcmitype/', 'xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance',
    }, T('dc:title', null, esc(title)), T('dc:creator', null, 'Pillar'), T('cp:lastModifiedBy', null, 'Pillar'),
    T('dcterms:created', { 'xsi:type': 'dcterms:W3CDTF' }, stamp), T('dcterms:modified', { 'xsi:type': 'dcterms:W3CDTF' }, stamp)));
    part('docProps/app.xml', CT + 'extended-properties+xml', X.DECL + T('Properties', { xmlns: 'http://schemas.openxmlformats.org/officeDocument/2006/extended-properties' },
      T('TotalTime', null, '0'), T('Application', null, 'Pillar'), T('PresentationFormat', null, wide ? 'Breedbeeld' : 'Diavoorstelling (4:3)'),
      T('Slides', null, String(slides.length)), T('Notes', null, String(slides.filter((s) => typeof s.notes === 'string' && s.notes.trim()).length)),
      T('HiddenSlides', null, String(slides.filter((s) => s.hidden).length))));
    files.push({ name: '_rels/.rels', data: relsXml([
      { id: 'rId1', type: REL + 'officeDocument', target: 'ppt/presentation.xml' },
      { id: 'rId2', type: 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', target: 'docProps/core.xml' },
      { id: 'rId3', type: REL + 'extended-properties', target: 'docProps/app.xml' },
    ]) });
    const EXT_TYPES = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp', xlsx: CT + 'spreadsheetml.sheet' };
    const exts = new Set(files.map((f) => (/\.([a-z0-9]+)$/.exec(f.name) || [])[1]).filter((x) => EXT_TYPES[x]));
    const contentTypes = X.DECL + T('Types', { xmlns: 'http://schemas.openxmlformats.org/package/2006/content-types' },
      T('Default', { Extension: 'rels', ContentType: 'application/vnd.openxmlformats-package.relationships+xml' }), T('Default', { Extension: 'xml', ContentType: 'application/xml' }),
      [...exts].map((x) => T('Default', { Extension: x, ContentType: EXT_TYPES[x] })), types.map((t) => T('Override', { PartName: '/' + t.name, ContentType: t.type })));
    return Z.write([{ name: '[Content_Types].xml', data: contentTypes }, ...files]);
  }

  /* ====================== Aanmelden ====================== */
  const FORMAT = {
    id: 'pptx', ext: ['pptx', 'ppsx', 'potx', 'pptm'], name: 'PowerPoint-presentatie', app: 'slides', binary: true,
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    read: (bytes, info) => readPptx(bytes, info), write: (data, info) => writePptx(data, info),
  };
  const api = {
    readPptx, writePptx, format: FORMAT,
    /* Gedeeld met de OpenDocument-omzetter (js/fmt-odp.js). */
    util: {
      THEMES, FONT_NAMES, FONT_CSS, fontKey, paletteOf, uid, clamp, r1, r2, mix, isDark, cssColor, toHex, htmlToParas, parasToHtml, summarize, parasText,
      imageKind, imageSize, rasterize, SHOWN, missingImage, resolvePath, zipMessage, isOle, normRot, PASSWORD, importNotes, giveNotes, BLANK_PNG, svgUrl,
      /* De vorm van Slides bij de naam van een vorm uit PowerPoint (ook gebruikt door LibreOffice: 'ooxml-…'). */
      CALLOUT_BODY, calloutFull, calloutBody, MIRROR,
      shapeOfPreset: (name) => PRST[name] || (/callout/i.test(name) ? 'callout' : /arrow/i.test(name) ? 'arrow' : /star|seal/i.test(name) ? 'star' : 'rect'),
      isLinePreset: (name) => LINE_PRST.test(name),
    },
  };
  if (NODE) module.exports = api;
  else root.PillarFmtPptx = api;
  if (root.Pillar && root.Pillar.formats) root.Pillar.formats.register(FORMAT);
})(typeof window !== 'undefined' ? window : globalThis);
