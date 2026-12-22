/* Pillar Draw — van en naar de neutrale vorm (zie neutral.js).
   Wordt op de pagina's van alle apps geladen: alleen functies op de gegevens, niets van de Draw-pagina zelf.
   tekening = { pages: [{ id, name, w, h, bg, items: [vorm of lijn] }] }
   vorm     = { id, kind, x, y, w, h, fill, stroke, sw, dash, text, size, color, bold, align, src }
   lijn     = { id, kind: 'line', a, b, route, start, end, stroke, sw, dash, text, size, color } */
(function () {
  'use strict';
  const P = window.Pillar;
  const N = P && P.neutral;
  const G = window.PillarGeometry;
  if (!N || !G) return;

  const FONT = 'Inter, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const A4 = { p: { w: 794, h: 1123 }, l: { w: 1123, h: 794 } };
  const MARGIN = 60;
  const INK = '#1d1c22';
  const GREY = '#55535e';
  const MAX_PAGES = 200;

  const shape = (kind, x, y, w, h, text, extra) => ({ id: P.uid(), kind, x, y, w, h, fill: '#ffffff', stroke: INK, sw: 2, dash: '', text: text || '', size: 15, color: INK, bold: false, align: 'center', ...extra });
  const label = (x, y, w, h, text, extra) => shape('text', x, y, w, h, text, { fill: 'none', stroke: 'none', sw: 0, align: 'left', ...extra });
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);

  /* ---------- Tekening → neutraal ----------
     Per pagina een kop, daaronder de teksten van de vormen in leesvolgorde (van boven naar beneden, van links
     naar rechts), de afbeeldingen, en de verbindingen tussen vormen als opsomming "van → naar". */
  function to(data) {
    const pages = list(data && data.pages);
    let html = '';
    const texts = [['Pagina', 'Tekst']];
    const links = [['Pagina', 'Van', 'Naar', 'Bijschrift']];
    const para = (t) => P.esc(t).replace(/\n/g, '<br>');
    for (const pg of pages) {
      const name = String(pg.name || 'Pagina');
      const items = list(pg.items);
      const shapes = items.filter((it) => it.kind !== 'line');
      const byId = new Map(shapes.map((s) => [s.id, s]));
      html += '<h2>' + P.esc(name) + '</h2>';
      const ordered = shapes.slice().sort((a, b) => (Math.abs(a.y - b.y) > 12 ? a.y - b.y : a.x - b.x));
      let any = false;
      for (const it of ordered) {
        if (it.kind === 'image' && /^data:image\//.test(it.src || '')) {
          html += '<p><img src="' + P.esc(it.src) + '" alt=""></p>';
          any = true;
        } else if (String(it.text || '').trim()) {
          const big = it.kind === 'text' && it.size >= 22;
          html += (big ? '<h3>' : '<p>') + para(it.text.trim()) + (big ? '</h3>' : '</p>');
          texts.push([name, it.text.trim()]);
          any = true;
        }
      }
      const end = (e) => (e && e.id && byId.get(e.id) ? String(byId.get(e.id).text || '').replace(/\s+/g, ' ').trim() : '');
      const rows = items.filter((it) => it.kind === 'line').map((ln) => [end(ln.a), end(ln.b), String(ln.text || '').trim()]).filter((r) => (r[0] && r[1]) || r[2]);
      if (rows.length) {
        html += '<ul>' + rows.map((r) => '<li>' + P.esc(r[0] && r[1] ? r[0] + ' → ' + r[1] + (r[2] ? ' (' + r[2] + ')' : '') : r[2]) + '</li>').join('') + '</ul>';
        for (const r of rows) links.push([name, r[0], r[1], r[2]]);
        any = true;
      }
      if (!any) html += '<p><br></p>';
    }
    const tables = [{ name: 'Teksten', rows: texts }];
    if (links.length > 1) tables.push({ name: 'Verbindingen', rows: links });
    return { html: html || '<p><br></p>', tables };
  }

  /* ---------- Afmetingen van een afbeelding uit de data-URL ---------- */
  function imageSize(src) {
    const m = /^data:(image\/[a-z+.-]+)((?:;[^;,]*)*?)(;base64)?,/i.exec(src);
    if (!m) return null;
    const type = m[1].toLowerCase();
    const body = src.slice(m[0].length);
    /* Het begin van de inhoud als bytes (base64 gaat per vier tekens). */
    const head = (chars) => {
      const clean = body.slice(0, chars).replace(/[^A-Za-z0-9+/]/g, '');
      return atob(clean.slice(0, clean.length - (clean.length % 4)));
    };
    try {
      if (type === 'image/svg+xml') {
        const text = m[3] ? head(8000) : decodeURIComponent(body.slice(0, 6000).replace(/%[0-9a-f]?$/i, ''));
        const tag = /<svg\b[^>]*>/i.exec(text);
        if (!tag) return null;
        const num = (name) => {
          const a = new RegExp('\\s' + name + '\\s*=\\s*["\']\\s*([\\d.]+)(px)?\\s*["\']', 'i').exec(tag[0]);
          return a ? Number(a[1]) : 0;
        };
        const vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(tag[0]);
        const w = num('width') || (vb ? Number(vb[1]) : 0);
        const h = num('height') || (vb ? Number(vb[2]) : 0);
        return w > 0 && h > 0 ? { w, h } : null;
      }
      if (!m[3]) return null;
      /* De eerste 256 kB zijn genoeg: bij JPEG kan er veel EXIF voor de afmetingen staan. */
      const bin = head(349524);
      const b = (i) => bin.charCodeAt(i) & 0xff;
      const be16 = (i) => (b(i) << 8) | b(i + 1);
      const be32 = (i) => ((b(i) << 24) | (b(i + 1) << 16) | (b(i + 2) << 8) | b(i + 3)) >>> 0;
      const le16 = (i) => b(i) | (b(i + 1) << 8);
      if (type === 'image/png' && bin.length >= 24) return { w: be32(16), h: be32(20) };
      if (type === 'image/gif' && bin.length >= 10) return { w: le16(6), h: le16(8) };
      if (type === 'image/jpeg' || type === 'image/jpg') {
        let i = 2;
        while (i + 9 < bin.length) {
          if (b(i) !== 0xff) {
            i++;
            continue;
          }
          const marker = b(i + 1);
          if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { w: be16(i + 7), h: be16(i + 5) };
          if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0xff) i += marker === 0xff ? 1 : 2;
          else i += 2 + be16(i + 2);
        }
      }
      if (type === 'image/webp' && bin.length >= 30) {
        const kind = bin.slice(12, 16);
        if (kind === 'VP8X') return { w: 1 + (b(24) | (b(25) << 8) | (b(26) << 16)), h: 1 + (b(27) | (b(28) << 8) | (b(29) << 16)) };
        if (kind === 'VP8 ') return { w: le16(26) & 0x3fff, h: le16(28) & 0x3fff };
        if (kind === 'VP8L') {
          const v = b(21) | (b(22) << 8) | (b(23) << 16) | (b(24) << 24);
          return { w: 1 + (v & 0x3fff), h: 1 + ((v >>> 14) & 0x3fff) };
        }
      }
    } catch (e) { /* onleesbaar: de standaardmaat hieronder */ }
    return null;
  }

  /* ---------- Neutraal → tekening ----------
     Tekst loopt als tekstvakken van boven naar beneden over staande A4-pagina's; koppen worden grote tekst,
     tabellen een raster van rechthoeken, en elke afbeelding krijgt een eigen pagina waarop ze past. */
  const HEAD = { 1: 32, 2: 26, 3: 20, 4: 17, 5: 15, 6: 15 };
  const CONTAINER = /^(DIV|SECTION|ARTICLE|MAIN|HEADER|FOOTER|FIGURE|ASIDE|NAV|DETAILS|SPAN|A|B|I|EM|STRONG|U|FONT|CENTER)$/;

  function from(n) {
    const meter = document.createElement('canvas').getContext('2d');
    const measure = (size, bold) => {
      meter.font = (bold ? '700 ' : '400 ') + size + 'px ' + FONT;
      return (t) => meter.measureText(t).width;
    };
    const pages = [];
    let pg = null; // de lopende tekstpagina
    let y = MARGIN;
    const width = A4.p.w - 2 * MARGIN;
    const bottom = A4.p.h - MARGIN;
    const full = () => pages.length >= MAX_PAGES;
    const newPage = (size, name) => {
      const p = { id: P.uid(), name: name || '', w: size.w, h: size.h, bg: '#ffffff', items: [] };
      pages.push(p);
      return p;
    };
    const textPage = () => {
      pg = newPage(A4.p);
      y = MARGIN;
    };
    const room = (h) => {
      if (!pg || (y + h > bottom && pg.items.length)) textPage();
    };

    /* Zet tekst neer; een stuk dat niet op één pagina past, wordt per regel over pagina's verdeeld. */
    function addText(text, opts) {
      text = String(text || '').replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').trim();
      if (!text || full()) return;
      const size = opts.size || 15;
      const lh = size * 1.3;
      const x = MARGIN + (opts.indent || 0);
      const w = width - (opts.indent || 0);
      let lines = G.wrap(text, w - 8, measure(size, opts.bold));
      if (opts.gap && pg && pg.items.length) y += opts.gap;
      const whole = Math.ceil(lines.length * lh + 8);
      const style = { size, bold: !!opts.bold, color: opts.color || INK };
      if (whole <= bottom - MARGIN) {
        room(whole);
        if (!pg.name && opts.heading) pg.name = text.replace(/\s+/g, ' ').slice(0, 40);
        pg.items.push(label(x, Math.round(y), w, whole, text, style));
        y += whole + (opts.after == null ? 6 : opts.after);
        return;
      }
      while (lines.length && !full()) {
        room(lh + 8);
        const fit = Math.max(1, Math.floor((bottom - y - 8) / lh));
        const part = lines.slice(0, fit);
        lines = lines.slice(fit);
        const h = Math.ceil(part.length * lh + 8);
        pg.items.push(label(x, Math.round(y), w, h, part.join('\n'), style));
        y += h + 6;
      }
    }

    function addImage(src, alt) {
      if (!/^data:image\//.test(src || '') || full()) return;
      const dim = imageSize(src) || { w: 800, h: 600 };
      const size = dim.w >= dim.h ? A4.l : A4.p;
      const caption = String(alt || '').replace(/\s+/g, ' ').trim().slice(0, 200);
      const p = newPage(size, caption.slice(0, 40) || 'Afbeelding');
      const pad = 40;
      const availH = size.h - 2 * pad - (caption ? 40 : 0);
      const scale = Math.min(1, (size.w - 2 * pad) / dim.w, availH / dim.h);
      const w = Math.max(4, Math.round(dim.w * scale));
      const h = Math.max(4, Math.round(dim.h * scale));
      const x = Math.round((size.w - w) / 2);
      const top = Math.round(pad + (availH - h) / 2);
      p.items.push({ ...shape('image', x, top, w, h, '', { fill: 'none', stroke: INK, sw: 0 }), src });
      if (caption) p.items.push(label(pad, top + h + 10, size.w - 2 * pad, 30, caption, { size: 13, color: GREY, align: 'center' }));
      pg = null; // tekst na de afbeelding begint op een nieuwe pagina
    }

    function addTable(table) {
      const rows = [];
      for (const tr of table.querySelectorAll('tr')) {
        if (tr.closest('table') !== table) continue;
        const cells = [...tr.children].filter((c) => c.nodeName === 'TD' || c.nodeName === 'TH');
        if (cells.length) rows.push(cells.map((c) => ({ text: N.htmlToText(c.innerHTML).replace(/\n+/g, '\n'), head: c.nodeName === 'TH' })));
      }
      if (!rows.length) return;
      let cols = rows.reduce((m, r) => Math.max(m, r.length), 0);
      /* In een brede tabel vervallen de kolommen waar buiten de kopregel niets in staat: die nemen alleen ruimte in. */
      const headRow = rows.length > 1 && rows[0].every((c) => c.head);
      for (let c = cols - 1; c >= 0 && cols > 6; c--) {
        if (rows.slice(headRow ? 1 : 0).every((r) => !r[c] || !r[c].text.trim())) {
          for (const r of rows) r.splice(c, 1);
          cols--;
        }
      }
      /* Een heel brede of heel lange tabel past niet als raster: die wordt tekst, een regel per rij. */
      if (cols > 9 || rows.length * cols > 800) {
        const shown = rows.slice(0, 300).map((r) => r.map((c) => c.text.replace(/\n/g, ' ').trim()).filter(Boolean).join('  ·  '));
        if (rows.length > 300) shown.push('… en nog ' + (rows.length - 300) + ' rijen');
        addText(shown.join('\n'), { size: 13, gap: 6 });
        return;
      }
      /* Elke kolom krijgt minstens de ruimte van haar langste woord; wat over is, gaat naar de kolommen
         met de langste regels. Samen vullen ze de breedte van de pagina. Passen de langste woorden niet
         naast elkaar, dan wordt de letter een maat kleiner. */
      const sum = (list) => list.reduce((a, b) => a + b, 0);
      let size, m, mb, need, want;
      for (size of cols > 6 ? [11, 10, 9] : [13, 11, 10, 9]) {
        m = measure(size, false);
        mb = measure(size, true);
        need = [];
        want = [];
        for (let c = 0; c < cols; c++) {
          let word = 30;
          let line = 30;
          for (const r of rows.slice(0, 200)) {
            const cell = r[c];
            if (!cell) continue;
            const mm = cell.head ? mb : m;
            for (const l of cell.text.split('\n')) {
              line = Math.max(line, mm(l) + 18);
              for (const w of l.split(/\s+/)) word = Math.max(word, mm(w) + 18);
            }
          }
          need.push(Math.min(word, 220));
          want.push(Math.max(Math.min(line, 300), need[c]));
        }
        if (sum(need) <= width) break;
      }
      const spare = width - sum(need);
      const extra = sum(want) - sum(need);
      const cw = need.map((w, c) => Math.floor(spare <= 0 ? (w * width) / sum(need) : extra > 0 ? w + ((want[c] - w) * spare) / extra : w + spare / cols));
      const left = [];
      cw.reduce((x, w, c) => ((left[c] = x), x + w), MARGIN);
      if (pg && pg.items.length) y += 8;
      rows.forEach((r, ri) => {
        if (full()) return;
        let h = Math.round(size * 1.3 + 14);
        r.forEach((c, ci) => {
          h = Math.max(h, Math.ceil(G.wrap(c.text, cw[ci] - 16, c.head ? mb : m).length * size * 1.3 + 14));
        });
        h = Math.min(h, bottom - MARGIN);
        room(h);
        for (let c = 0; c < cols; c++) {
          const cell = r[c] || { text: '', head: headRow && ri === 0 };
          /* Getallen rechts; telefoonnummers en postcodes (met een voorloopnul) niet. */
          const numeric = /^[-+€\s]*\d[\d.,\s]*%?$/.test(cell.text.trim()) && !/^0\d/.test(cell.text.trim());
          pg.items.push(shape('rect', left[c], Math.round(y), cw[c], h, cell.text, {
            sw: 1, stroke: '#8a8794', size, bold: cell.head, fill: cell.head ? '#ebe8e0' : '#ffffff', align: cell.head ? 'center' : numeric ? 'right' : 'left',
          }));
        }
        y += h;
      });
      y += 14;
    }

    function listText(node, depth) {
      const lines = [];
      let nr = 0;
      for (const li of node.children) {
        if (li.nodeName !== 'LI') continue;
        nr++;
        const own = li.cloneNode(true);
        own.querySelectorAll('ul, ol').forEach((x) => x.remove());
        const text = N.htmlToText(own.innerHTML).replace(/\n+/g, ' ');
        if (text) lines.push('   '.repeat(depth) + (node.nodeName === 'OL' ? nr + '. ' : /^[☐☑☒]/.test(text) ? '' : '• ') + text);
        for (const sub of li.children) if (sub.nodeName === 'UL' || sub.nodeName === 'OL') lines.push(...listText(sub, depth + 1));
      }
      return lines;
    }

    function walk(parent) {
      let loose = '';
      const flush = () => {
        if (loose.trim()) addText(loose, {});
        loose = '';
      };
      for (const node of parent.childNodes) {
        if (full()) break;
        if (node.nodeType === 3) {
          loose += node.nodeValue.replace(/\s+/g, ' ');
          continue;
        }
        if (node.nodeType !== 1) continue;
        const name = node.nodeName;
        if (name === 'BR') {
          loose += '\n';
          continue;
        }
        if (name === 'IMG') {
          flush();
          addImage(node.getAttribute('src'), node.getAttribute('alt'));
          continue;
        }
        if (CONTAINER.test(name) && (node.querySelector('img, table, h1, h2, h3, h4, h5, h6, p, ul, ol, div') || /^(DIV|SECTION|ARTICLE|MAIN|HEADER|FOOTER|FIGURE|ASIDE|NAV|DETAILS)$/.test(name))) {
          flush();
          walk(node);
          continue;
        }
        if (CONTAINER.test(name)) {
          loose += node.textContent.replace(/\s+/g, ' ');
          continue;
        }
        flush();
        if (/^H[1-6]$/.test(name)) {
          const level = Number(name[1]);
          addText(N.htmlToText(node.innerHTML), { size: HEAD[level], bold: true, gap: level <= 2 ? 16 : 10, after: 8, heading: true });
        } else if (name === 'TABLE') {
          addTable(node);
        } else if (name === 'UL' || name === 'OL') {
          addText(listText(node, 0).join('\n'), { indent: 12 });
        } else if (name === 'HR') {
          room(20);
          pg.items.push({ id: P.uid(), kind: 'line', a: { x: MARGIN, y: Math.round(y + 8) }, b: { x: MARGIN + width, y: Math.round(y + 8) }, route: 'straight', start: 'none', end: 'none', stroke: '#8a8794', sw: 1, dash: '', text: '', size: 13, color: INK });
          y += 20;
        } else {
          /* Een alinea, citaat of codeblok; afbeeldingen erin krijgen daarna hun eigen pagina. */
          const imgs = [...node.querySelectorAll('img')];
          const text = name === 'PRE' ? node.textContent : N.htmlToText(node.innerHTML);
          addText(text, name === 'BLOCKQUOTE' ? { indent: 20, color: GREY } : name === 'PRE' ? { size: 13, color: GREY } : {});
          for (const img of imgs) addImage(img.getAttribute('src'), img.getAttribute('alt'));
        }
      }
      flush();
    }

    const tpl = document.createElement('template');
    tpl.innerHTML = P.sanitize(n.html || '');
    walk(tpl.content);

    if (!pages.length) newPage(A4.l, 'Pagina 1');
    pages.forEach((p, i) => {
      if (!p.name || (p.name === 'Afbeelding' && pages.length > 1)) p.name = (p.name === 'Afbeelding' ? 'Afbeelding ' : 'Pagina ') + (i + 1);
    });
    return { pages, cur: pages[0].id };
  }

  N.register('draw', { to, from });
})();
