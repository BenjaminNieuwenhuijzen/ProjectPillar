/* Pillar Slides — omzetting van en naar de neutrale tussenvorm (zie js/neutral.js).
   Dit bestand staat los van de Slides-pagina: het werkt alleen op `data` en mag dus ook op de
   pagina's van andere apps geladen worden. Nodig vooraf: js/core.js en js/neutral.js. */
(function () {
  'use strict';
  const P = window.Pillar;
  if (!P || !P.neutral) return;
  const N = P.neutral;
  const H = 540;
  const PER_SLIDE = 7; // opsommingen per dia
  const ROWS = 9; // tabelrijen per dia (zonder koprij)
  const COLS = 8;

  const esc = (s) => P.esc(s == null ? '' : s);
  const plain = (html) => N.htmlToText(html || '').replace(/\s+/g, ' ').trim();
  const okSrc = (s) => typeof s === 'string' && /^(data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]|https?:\/\/)/i.test(s);
  const hasBlocks = (html) => /<(p|div|ul|ol|h[1-6]|table|blockquote|pre)[\s>]/i.test(html || '');

  /* ---------- Presentatie → document ---------- */
  function to(data) {
    const slides = (data && Array.isArray(data.slides) ? data.slides : []).filter((s) => s && Array.isArray(s.els));
    const tables = [];
    let html = '';
    slides.forEach((s, i) => {
      const texts = s.els.filter((e) => e && e.type === 'text' && plain(e.html));
      const title = texts.find((e) => e.role === 'title') || null;
      const name = title ? plain(title.html) : 'Dia ' + (i + 1);
      html += '<h2>' + esc(name) + '</h2>';
      const rest = s.els.filter((e) => e && e !== title).slice().sort((a, b) => (a.y || 0) - (b.y || 0) || (a.x || 0) - (b.x || 0));
      for (const e of rest) {
        if (e.type === 'text' || (e.type === 'shape' && e.shape !== 'line')) {
          if (!plain(e.html)) continue;
          const body = P.sanitize(e.html, { strip: true });
          html += hasBlocks(body) ? body : '<p>' + body + '</p>';
        } else if (e.type === 'image') {
          if (okSrc(e.src)) html += '<p><img src="' + esc(e.src) + '" alt=""></p>';
        } else if (e.type === 'table' && Array.isArray(e.cells)) {
          const t = { name: (name + (tables.some((x) => x.name === name) ? ' (' + (tables.length + 1) + ')' : '')).slice(0, 60), header: !!e.head, rows: e.cells.map((row) => row.map((c) => N.cellValue(plain(c && c.html)))) };
          tables.push(t);
          html += N.tablesToHtml([t]);
        } else if (e.type === 'chart' && Array.isArray(e.series)) {
          const cats = Array.isArray(e.cats) ? e.cats : [];
          const t = {
            name: String(e.title || name + ' (grafiek)').slice(0, 60),
            rows: [['', ...e.series.map((sr) => sr.name || '')], ...cats.map((c, k) => [c, ...e.series.map((sr) => (Array.isArray(sr.values) && Number.isFinite(+sr.values[k]) ? +sr.values[k] : null))])],
          };
          tables.push(t);
          if (e.title) html += '<p><b>' + esc(e.title) + '</b></p>';
          html += N.tablesToHtml([t]);
        }
      }
      if (s.notes && s.notes.trim()) html += '<p><em>Notities: ' + esc(s.notes.trim()).replace(/\n+/g, '<br>') + '</em></p>';
    });
    return { html, tables };
  }

  /* ---------- Document → presentatie ---------- */
  const text = (o) => ({ id: P.uid(), type: 'text', html: '', fs: 24, ...o });
  const titleBox = (html) => text({ role: 'title', x: 60, y: 36, w: 840, h: 84, fs: 38, va: 'middle', ph: 'Klik om een titel toe te voegen', html });
  const mk = (layout, els, notes) => ({ id: P.uid(), bg: null, notes: notes || '', layout, els });

  function titleSlide(title, sub) {
    return mk('title', [
      text({ role: 'title', x: 80, y: 150, w: 800, h: 140, fs: 58, al: 'center', va: 'bottom', ph: 'Klik om een titel toe te voegen', html: esc(title) }),
      text({ x: 80, y: 304, w: 800, h: 60, fs: 24, al: 'center', muted: true, ph: 'Klik om een ondertitel toe te voegen', html: esc(sub || '') }),
    ]);
  }
  function sectionSlide(title) {
    return mk('section', [
      { id: P.uid(), type: 'shape', shape: 'rect', x: 80, y: 236, w: 72, h: 8, deco: true },
      text({ role: 'title', x: 72, y: 256, w: 816, h: 96, fs: 48, va: 'top', ph: 'Naam van de sectie', html: esc(title) }),
      text({ x: 72, y: 352, w: 816, h: 50, fs: 22, muted: true, ph: 'Korte toelichting', html: '' }),
    ]);
  }

  /* Haalt uit het stuk onder één kop de opsommingen, afbeeldingen en tabellen. */
  function parts(html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = P.sanitize(html || '', { strip: true });
    const items = [];
    const images = [];
    const tables = [];
    const inline = (node) => {
      const c = node.cloneNode(true);
      c.querySelectorAll('img, table').forEach((n) => n.remove());
      return c.innerHTML.replace(/<\/?(p|div|h[1-6]|blockquote|pre|section|article)[^>]*>/gi, ' ').replace(/\s+/g, ' ').trim();
    };
    const walk = (parent) => {
      for (const n of parent.childNodes) {
        if (n.nodeType === 3) {
          if (n.nodeValue.trim()) items.push({ kind: 'p', html: esc(n.nodeValue.trim()) });
          continue;
        }
        if (n.nodeType !== 1) continue;
        if (n.nodeName === 'TABLE') {
          const t = N.htmlToTables(n.outerHTML, { onlyTables: true })[0];
          if (t) tables.push(t);
          continue;
        }
        n.querySelectorAll('img[src]').forEach((img) => okSrc(img.getAttribute('src')) && images.push(img.getAttribute('src')));
        if (n.nodeName === 'IMG') {
          if (okSrc(n.getAttribute('src'))) images.push(n.getAttribute('src'));
        } else if (n.nodeName === 'UL' || n.nodeName === 'OL') {
          for (const li of n.children) {
            if (li.nodeName !== 'LI') continue;
            const c = li.cloneNode(true);
            c.querySelectorAll('img, table').forEach((x) => x.remove());
            if (c.textContent.trim()) items.push({ kind: 'li', html: c.innerHTML.trim() });
          }
        } else if (n.querySelector('table, ul, ol')) walk(n);
        else {
          const h = inline(n);
          if (h.replace(/<[^>]*>/g, '').trim()) items.push({ kind: 'p', html: h });
        }
      }
    };
    walk(tpl.content);
    return { items, images, tables };
  }

  function bodyHtml(items) {
    if (items.every((it) => it.kind === 'p') && items.length <= 2) return { html: items.map((it) => '<p>' + it.html + '</p>').join(''), bullets: false };
    return { html: '<ul>' + items.map((it) => '<li>' + it.html + '</li>').join('') + '</ul>', bullets: true };
  }
  const sizeFor = (items, base) => {
    const len = items.reduce((s, it) => s + it.html.replace(/<[^>]*>/g, '').length, 0);
    return len > 520 ? base - 6 : len > 360 ? base - 4 : len > 240 ? base - 2 : base;
  };
  const image = (src, box) => ({ id: P.uid(), type: 'image', src, fit: 'contain', ...box });

  function contentSlides(title, p) {
    const out = [];
    const chunks = [];
    for (let i = 0; i < p.items.length; i += PER_SLIDE) chunks.push(p.items.slice(i, i + PER_SLIDE));
    const images = p.images.slice();
    chunks.forEach((items, i) => {
      const name = esc(title) + (i ? ' (vervolg)' : '');
      const b = bodyHtml(items);
      /* Eén afbeelding bij weinig tekst: tekst links, afbeelding rechts. */
      if (images.length === 1 && chunks.length === 1 && items.length <= 5) {
        out.push(mk('two', [
          titleBox(name),
          text({ x: 60, y: 140, w: 405, h: 350, fs: sizeFor(items, 21), bullets: b.bullets, ph: 'Klik om tekst toe te voegen', html: b.html }),
          image(images.shift(), { x: 495, y: 140, w: 405, h: 350 }),
        ]));
      } else {
        out.push(mk('content', [titleBox(name), text({ x: 60, y: 140, w: 840, h: 350, fs: sizeFor(items, 23), bullets: b.bullets, ph: 'Klik om tekst toe te voegen', html: b.html })]));
      }
    });
    for (const src of images) out.push(mk('only', [titleBox(esc(title)), image(src, { x: 130, y: 136, w: 700, h: 370 })]));
    return out;
  }

  function tableSlides(title, t) {
    const out = [];
    const rows = (t.rows || []).filter((r) => Array.isArray(r));
    if (!rows.length) return out;
    const cols = Math.min(COLS, Math.max(1, ...rows.map((r) => r.length)));
    const header = t.header !== false && rows.length > 1;
    const head = header ? rows[0] : null;
    const body = header ? rows.slice(1) : rows;
    const cell = (v) => ({ html: esc(N.cellText(v)) });
    for (let i = 0; i < Math.max(1, body.length); i += ROWS) {
      const part = body.slice(i, i + ROWS);
      const cells = (head ? [head] : []).concat(part).map((r) => Array.from({ length: cols }, (_, c) => cell(r[c])));
      const n = cells.length;
      const h = Math.min(370, Math.max(44, n * 40));
      out.push(mk('only', [
        titleBox(esc(title) + (i ? ' (vervolg)' : '')),
        { id: P.uid(), type: 'table', x: 60, y: 136, w: 840, h, fs: n > 7 || cols > 5 ? 15 : 18, cells, cw: Array(cols).fill(1 / cols), head: header, band: true },
      ]));
    }
    return out;
  }

  function from(n) {
    const title = String((n && n.title) || 'Naamloze presentatie');
    const slides = [titleSlide(title, '')];
    const sections = N.outline((n && n.html) || '');
    let used = false;
    sections.forEach((sec, i) => {
      const name = sec.title || title;
      const p = parts(sec.html);
      if (!p.items.length && !p.images.length && !p.tables.length) {
        /* Een kop zonder inhoud: de documenttitel bovenaan hoeft niet nog eens, andere koppen worden een sectiedia. */
        if (sec.title && !(i === 0 && sec.title.toLowerCase() === title.toLowerCase())) slides.push(sectionSlide(sec.title));
        return;
      }
      used = true;
      if (p.items.length || p.images.length) slides.push(...contentSlides(name, p.items.length ? p : { ...p, items: [] }));
      for (const t of p.tables) slides.push(...tableSlides(p.tables.length > 1 || !sec.title ? t.name || name : name, t));
    });
    /* Geen bruikbare tekst: toon dan de tabellen zelf. */
    if (!used) for (const t of (n && n.tables) || []) slides.push(...tableSlides(t.name || title, t));
    return { theme: 'marmer', slides };
  }

  N.register('slides', { to, from });
  /* Voor tests en voor wie de omzetting los wil aanroepen. */
  P.neutralSlides = { to, from, H };
})();
