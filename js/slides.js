/* Pillar Slides — presentaties */
(function () {
  'use strict';
  const P = Pillar;
  const D = PillarDeck;
  const el = P.el;
  const $ = (id) => document.getElementById(id);
  const H = D.H;
  let W = 960; // 960 bij 16:9, 720 bij 4:3; zie setSize()

  P.addIcons({
    layers: 'M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4',
    sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
    transition: 'M3 6h10v12H3zM16 8v8M20 10v4',
    sparkle: 'M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9zM18.5 15l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z',
    eyeOff: 'M4 4l16 16M9.9 5.8A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.500a17 17 0 0 1-2.7 3.400M6.3 7.700A16.5 16.5 0 0 0 2.5 12S6 18.5 12 18.500a9.3 9.3 0 0 0 3.8-.800M9.9 9.900a3 3 0 0 0 4.2 4.2',
    crop: 'M7 3v14h14M3 7h14v14',
    group: 'M4 4h7v7H4zM13 13h7v7h-7zM11 8h5v5M8 11v5h5',
    laser: 'M12 9.500a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.600l2 2M16.4 16.400l2 2M5.6 18.400l2-2M16.4 7.600l2-2',
    screen: 'M3 5h18v12H3zM9 21h6M12 17v4',
    speaker: 'M3 4h13v9H3zM18 8h3v12H8v-4M6 20h.01',
    pause: 'M8 5v14M16 5v14',
  });

  const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif';
  const FONTS = {
    arial: 'Arial, Helvetica, sans-serif', georgia: 'Georgia, serif', times: '"Times New Roman", Times, serif',
    verdana: 'Verdana, Geneva, sans-serif', trebuchet: '"Trebuchet MS", sans-serif', courier: '"Courier New", Courier, monospace',
  };
  const LIGHT = ['#5b4bdb', '#0e8f7e', '#e0562f', '#e8a80c', '#2b7fd9', '#c8325e', '#7a8794'];
  const DARK = ['#f2b84b', '#7fd6e8', '#9bd4a4', '#f59a8b', '#c7b8ff', '#ffffff', '#8fb0c8'];
  const THEMES = {
    marmer: { name: 'Marmer', bg: '#f5f3ee', fg: '#24222b', accent: '#5b4bdb', title: SERIF, body: SANS, pal: LIGHT },
    krijt: { name: 'Krijt', bg: '#ffffff', fg: '#16151a', accent: '#c8325e', title: SANS, body: SANS, pal: LIGHT },
    zand: { name: 'Zand', bg: '#f3e7d3', fg: '#3a2a1a', accent: '#b4532a', title: SERIF, body: SERIF, pal: LIGHT },
    nacht: { name: 'Nacht', bg: '#15172b', fg: '#f2f1f7', accent: '#f2b84b', title: SANS, body: SANS, pal: DARK },
    bos: { name: 'Bos', bg: '#12372f', fg: '#f0f5ee', accent: '#9bd4a4', title: SERIF, body: SANS, pal: DARK },
    oceaan: { name: 'Oceaan', bg: '#0b4f6c', fg: '#ffffff', accent: '#7fd6e8', title: SANS, body: SANS, pal: DARK },
  };
  const TYPES = ['text', 'shape', 'image', 'table', 'chart'];
  const ALIGNS = ['left', 'center', 'right'];
  const FREE_TEXT = 'Typ hier je tekst';

  /* ---------- Elementen en indelingen ----------
     De maten hieronder gelden voor een dia van 960 breed; bij 4:3 schaalt fitW ze mee. */
  const T = (o) => ({ id: P.uid(), type: 'text', x: 280, y: 230, w: 400, h: 60, html: '', fs: 24, ...o });
  const S = (o) => ({ id: P.uid(), type: 'shape', shape: 'rect', x: 380, y: 170, w: 200, h: 200, ...o });
  const ul = (...items) => '<ul>' + items.map((i) => '<li>' + i + '</li>').join('') + '</ul>';
  const titleBox = (html) => T({ role: 'title', x: 60, y: 36, w: 840, h: 84, fs: 38, va: 'middle', ph: 'Klik om een titel toe te voegen', html: html || '' });

  const LAYOUTS = {
    title: {
      label: 'Titeldia',
      make: (t, sub) => [
        T({ role: 'title', x: 80, y: 150, w: 800, h: 140, fs: 58, al: 'center', va: 'bottom', ph: 'Klik om een titel toe te voegen', html: t || '' }),
        T({ x: 80, y: 304, w: 800, h: 60, fs: 24, al: 'center', muted: true, ph: 'Klik om een ondertitel toe te voegen', html: sub || '' }),
      ],
    },
    content: {
      label: 'Titel en inhoud',
      make: (t, body) => [titleBox(t), T({ x: 60, y: 140, w: 840, h: 350, fs: 23, bullets: true, ph: 'Klik om tekst toe te voegen', html: body || '' })],
    },
    two: {
      label: 'Twee kolommen',
      make: (t, a, b) => [
        titleBox(t),
        T({ x: 60, y: 140, w: 405, h: 350, fs: 21, bullets: true, ph: 'Klik om tekst toe te voegen', html: a || '' }),
        T({ x: 495, y: 140, w: 405, h: 350, fs: 21, bullets: true, ph: 'Klik om tekst toe te voegen', html: b || '' }),
      ],
    },
    section: {
      label: 'Sectiekop',
      make: (t, sub) => [
        S({ x: 80, y: 236, w: 72, h: 8, deco: true }),
        T({ role: 'title', x: 72, y: 256, w: 816, h: 96, fs: 48, va: 'top', ph: 'Naam van de sectie', html: t || '' }),
        T({ x: 72, y: 352, w: 816, h: 50, fs: 22, muted: true, ph: 'Korte toelichting', html: sub || '' }),
      ],
    },
    quote: {
      label: 'Citaat',
      make: (t, who) => [
        T({ role: 'title', x: 110, y: 130, w: 740, h: 220, fs: 40, al: 'center', va: 'middle', i: true, b: false, ph: '“Typ hier het citaat”', html: t || '' }),
        S({ x: 444, y: 366, w: 72, h: 6, deco: true }),
        T({ x: 110, y: 384, w: 740, h: 44, fs: 20, al: 'center', muted: true, ph: 'Naam van de spreker', html: who || '' }),
      ],
    },
    big: {
      label: 'Groot getal',
      make: (t, n, sub) => [
        titleBox(t),
        T({ role: 'title', x: 130, y: 160, w: 700, h: 190, fs: 130, al: 'center', va: 'middle', ph: '42', html: n || '' }),
        T({ x: 130, y: 360, w: 700, h: 60, fs: 24, al: 'center', muted: true, ph: 'Wat dit getal betekent', html: sub || '' }),
      ],
    },
    closing: {
      label: 'Slotdia',
      make: (t, sub) => [
        T({ role: 'title', x: 80, y: 170, w: 800, h: 120, fs: 54, al: 'center', va: 'bottom', ph: 'Bedankt', html: t || '' }),
        S({ x: 444, y: 308, w: 72, h: 6, deco: true }),
        T({ x: 80, y: 330, w: 800, h: 60, fs: 22, al: 'center', muted: true, ph: 'Contactgegevens of volgende stap', html: sub || '' }),
      ],
    },
    only: { label: 'Alleen titel', make: (t) => [titleBox(t)] },
    blank: { label: 'Leeg', make: () => [] },
  };
  const KEEP_RATIO = ['ellipse', 'star', 'heart', 'pentagon', 'hexagon', 'plus', 'diamond'];
  /* Zet elementen die voor 960 breed zijn getekend om naar de huidige diabreedte. */
  function fitW(els, from, to) {
    const k = to / from;
    if (k === 1) return els;
    for (const e of els) {
      if (e.type === 'image' || (e.type === 'shape' && KEEP_RATIO.includes(e.shape))) {
        /* Afbeeldingen en vormen als een cirkel of ster houden hun verhouding; de rest rekt mee. */
        const cx = (e.x + e.w / 2) * k;
        const cy = e.y + e.h / 2;
        e.w = Math.round(e.w * k);
        e.h = Math.round(e.h * k);
        e.x = Math.round(cx - e.w / 2);
        e.y = Math.round(cy - e.h / 2);
      } else {
        e.x = Math.round(e.x * k);
        e.w = Math.round(e.w * k);
      }
    }
    return els;
  }
  const slide = (layout, ...args) => ({ id: P.uid(), bg: null, notes: '', layout, els: LAYOUTS[layout].make(...args) });

  const templates = {
    blank: { title: 'Naamloze presentatie', data: () => ({ theme: 'marmer', slides: [slide('title')] }) },
    pitch: {
      title: 'Pitch',
      data: () => {
        const pillars = slide('only', 'Drie zuilen onder één dak');
        [['Write', 'Documenten'], ['Sheets', 'Spreadsheets'], ['Slides', 'Presentaties']].forEach(([name, sub], i) => {
          const x = 110 + i * 260;
          pillars.els.push(
            S({ x: x - 10, y: 150, w: 240, h: 16 }),
            S({ shape: 'rect', x, y: 166, w: 220, h: 270, fill: 'none', stroke: '#f2b84b', sw: 2 }),
            S({ x: x - 10, y: 436, w: 240, h: 16 }),
            T({ role: 'title', x, y: 236, w: 220, h: 60, fs: 34, al: 'center', va: 'middle', html: name }),
            T({ x, y: 300, w: 220, h: 40, fs: 18, al: 'center', muted: true, html: sub })
          );
        });
        const numbers = slide('only', 'Pillar in cijfers');
        [['3', 'apps in één suite'], ['0', 'installaties nodig'], ['100%', 'in je browser']].forEach(([n, label], i) => {
          const x = 70 + i * 280;
          numbers.els.push(
            T({ role: 'title', x, y: 190, w: 260, h: 110, fs: 84, al: 'center', va: 'middle', color: '#f2b84b', html: n }),
            T({ x, y: 310, w: 260, h: 44, fs: 20, al: 'center', muted: true, html: label })
          );
        });
        const s1 = slide('title', 'Pillar', 'De kantoorsuite die gewoon in je browser werkt');
        s1.notes = 'Welkom. In vijf dia’s laat ik zien wat Pillar is en waarom het telt.';
        return {
          theme: 'nacht',
          slides: [
            s1,
            slide('content', 'Het probleem', ul('Kantoorsoftware is zwaar en vraagt installatie en licenties', 'Bestanden zwerven rond in bijlagen en versies', 'Voor een snelle notitie of berekening is dat te veel gedoe')),
            pillars,
            numbers,
            slide('content', 'Volgende stappen', ul('Probeer de demo met je eigen documenten', 'Deel wat je mist of wat beter kan', 'Samen bepalen we wat er in versie 2 komt')),
          ],
        };
      },
    },
    update: {
      title: 'Projectupdate',
      data: () => ({
        theme: 'krijt',
        slides: [
          slide('title', 'Projectupdate', '[Projectnaam] · ' + new Date().toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' })),
          slide('two', 'Waar staan we?', ul('<b>Afgerond</b>', '[Mijlpaal of resultaat]', '[Mijlpaal of resultaat]'), ul('<b>Loopt nu</b>', '[Activiteit en eigenaar]', '[Activiteit en eigenaar]')),
          slide('content', 'Risico’s en aandachtspunten', ul('[Risico] — [wat we eraan doen]', '[Afhankelijkheid] — [wie beslist en wanneer]', '[Open vraag voor deze groep]')),
          slide('section', 'Planning', 'De komende vier weken'),
          slide('content', 'Volgende stappen', ul('[Actie] — [eigenaar] — [datum]', '[Actie] — [eigenaar] — [datum]', 'Volgende update: [datum]')),
        ],
      }),
    },
  };

  /* ---------- Document laden ----------
     Met ?presenter=<id> is dit venster de sprekersweergave van een presentatie die in een ander
     venster loopt: het leest het document alleen en bewerkt niets. */
  const presenterId = new URLSearchParams(location.search).get('presenter');
  let doc = null;
  let data;

  function normalize(d) {
    if (!d || typeof d !== 'object' || !Array.isArray(d.slides)) d = templates.blank.data();
    d.slides = d.slides.filter((s) => s && typeof s === 'object');
    if (!d.slides.length) d.slides = templates.blank.data().slides;
    if (!THEMES[d.theme]) d.theme = 'marmer';
    if (d.size !== '4:3') delete d.size;
    if (d.footer && typeof d.footer === 'object') {
      d.footer = { text: String(d.footer.text || '').slice(0, 200), num: !!d.footer.num, skipTitle: d.footer.skipTitle !== false };
    } else delete d.footer;
    for (const s of d.slides) {
      s.id = s.id || P.uid();
      s.notes = typeof s.notes === 'string' ? s.notes : '';
      s.els = Array.isArray(s.els) ? s.els.filter((e) => e && TYPES.includes(e.type)) : [];
      const ids = new Set();
      for (const e of s.els) {
        if (!e.id || ids.has(e.id)) e.id = P.uid();
        ids.add(e.id);
        for (const k of ['x', 'y', 'w', 'h']) e[k] = Number.isFinite(+e[k]) ? +e[k] : 100;
        e.w = Math.max(0, e.w);
        e.h = Math.max(0, e.h);
        if (e.rot != null) {
          e.rot = Number.isFinite(+e.rot) ? ((Math.round(+e.rot) % 360) + 360) % 360 : 0;
          if (!e.rot) delete e.rot;
        }
        if (e.type === 'shape' && !D.SHAPE_KEYS.includes(e.shape)) e.shape = 'rect';
        if (e.type === 'table') D.fixTable(e);
        if (e.type === 'chart') D.fixChart(e);
      }
      const t = D.fixTransition(s.trans);
      if (t) s.trans = t;
      else delete s.trans;
      const an = D.fixAnims(s.anims, ids, P.uid);
      if (an.length) s.anims = an;
      else delete s.anims;
      if (s.hidden) s.hidden = true;
      else delete s.hidden;
    }
    return d;
  }

  if (presenterId) {
    const found = P.store.get(presenterId);
    if (!found || found.type !== 'slides') {
      document.body.textContent = 'Deze presentatie is niet gevonden.';
      return;
    }
    data = normalize(found.data);
  } else {
    doc = P.openDoc('slides', templates);
    if (!doc) return;
    data = doc.data = normalize(doc.data);
  }

  const printStyle = el('style');
  document.head.append(printStyle);
  function setSize() {
    W = D.widthOf(data.size);
    document.documentElement.style.setProperty('--sw', W + 'px');
    printStyle.textContent = '@media print { @page { size: ' + W + 'px ' + H + 'px; margin: 0; } }';
  }
  setSize();

  const theme = () => THEMES[data.theme];
  const safeColor = (c) => (D.isColor(c) ? c : '');
  const safeSrc = (s) => (typeof s === 'string' && /^(data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]|https?:\/\/)/i.test(s) ? s : '');
  const isEmptyHtml = (html) => !html || (!/<img/i.test(html) && html.replace(/<[^>]*>/g, '').replace(/&nbsp;|\s/g, '') === '');
  const isLine = (e) => e.type === 'shape' && e.shape === 'line';
  const hasText = (e) => e.type === 'text' || (e.type === 'shape' && e.shape !== 'line');
  const plain = (html) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

  /* ---------- Tekenen ---------- */
  function shapeSvg(e) {
    const th = theme();
    const w = Math.max(1, e.w);
    const h = Math.max(1, e.h);
    if (isLine(e)) {
      const stroke = safeColor(e.stroke) || th.accent;
      const sw = P.clamp(+e.sw || 3, 1, 40);
      const p = D.lineParts(e, sw);
      const dash = D.dashArray(e.dash, sw);
      const at = 'x1="' + p.x1.toFixed(1) + '" y1="' + p.y1.toFixed(1) + '" x2="' + p.x2.toFixed(1) + '" y2="' + p.y2.toFixed(1) + '"';
      let body = '<line class="hit" ' + at + ' stroke="transparent" stroke-width="' + Math.max(16, sw + 10) + '"/>' +
        '<line ' + at + ' stroke="' + stroke + '" stroke-width="' + sw + '" stroke-linecap="round"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>';
      for (const tri of p.heads) body += '<polygon fill="' + stroke + '" points="' + tri.map((q) => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ') + '"/>';
      return '<svg width="' + w + '" height="' + h + '" aria-hidden="true">' + body + '</svg>';
    }
    const fill = e.fill === 'none' ? 'none' : safeColor(e.fill) || th.accent;
    const stroke = safeColor(e.stroke) || 'none';
    const sw = stroke === 'none' ? 0 : P.clamp(+e.sw || 3, 1, 40);
    const dash = sw ? D.dashArray(e.dash, sw) : '';
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" aria-hidden="true"><path d="' + D.shapePath(e.shape, w, h, sw / 2) +
      '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '" stroke-linejoin="round"' + (dash ? ' stroke-dasharray="' + dash + '" stroke-linecap="round"' : '') + '/></svg>';
  }

  /* Standaardwaarden van tekst per soort element. */
  function textDefaults(e) {
    const th = theme();
    if (e.type === 'shape') {
      const fill = e.fill === 'none' ? null : safeColor(e.fill) || th.accent;
      return { fs: 20, al: 'center', va: 'middle', color: fill ? D.contrast(fill) : th.fg };
    }
    if (e.type === 'table') return { fs: 18, al: 'left', va: 'middle', color: th.fg };
    return { fs: 24, al: 'left', va: 'top', color: th.fg };
  }
  function styleText(t, e) {
    const th = theme();
    const def = textDefaults(e);
    t.style.fontSize = P.clamp(+e.fs || def.fs, 6, 300) + 'px';
    t.style.color = safeColor(e.color) || def.color;
    t.style.textAlign = ALIGNS.includes(e.al) ? e.al : def.al;
    t.style.fontFamily = FONTS[e.font] || (e.role === 'title' ? th.title : th.body);
    t.style.fontWeight = (e.b == null ? e.role === 'title' : e.b) ? '700' : '400';
    if (e.i) t.style.fontStyle = 'italic';
    if (e.u) t.style.textDecoration = 'underline';
    if (e.muted && !e.color) t.style.opacity = '0.72';
    if (e.role === 'title') t.style.lineHeight = '1.1';
  }
  const JUSTIFY = { top: 'flex-start', middle: 'center', bottom: 'flex-end' };

  function tableNode(e) {
    const th = theme();
    const tbl = el('table', { class: 'el-table' });
    tbl.style.fontSize = P.clamp(+e.fs || 18, 6, 120) + 'px';
    tbl.style.fontFamily = FONTS[e.font] || th.body;
    tbl.style.color = safeColor(e.color) || th.fg;
    tbl.style.setProperty('--tb', th.fg);
    const cg = el('colgroup');
    for (const w of e.cw) cg.append(el('col', { style: { width: (w * 100).toFixed(3) + '%' } }));
    tbl.append(cg);
    const body = el('tbody');
    e.cells.forEach((row, r) => {
      const tr = el('tr');
      row.forEach((cell, c) => {
        const head = e.head && r === 0;
        const td = el('td', { 'data-r': r, 'data-c': c });
        const fill = safeColor(cell.fill);
        if (fill) {
          td.style.background = fill;
          td.style.color = D.contrast(fill);
        } else if (head) {
          td.style.background = th.accent;
          td.style.color = D.contrast(th.accent);
        } else if (e.band && (r - (e.head ? 1 : 0)) % 2 === 1) td.classList.add('band');
        if (head) td.style.fontWeight = '700';
        if (ALIGNS.includes(cell.al)) td.style.textAlign = cell.al;
        const inner = el('div', { class: 'cell' });
        inner.innerHTML = P.sanitize(cell.html || '');
        td.append(inner);
        tr.append(td);
      });
      body.append(tr);
    });
    tbl.append(body);
    return tbl;
  }

  const chartOpts = () => {
    const th = theme();
    return { fg: th.fg, palette: [th.accent, ...th.pal.filter((c) => c !== th.accent)], font: th.body };
  };

  function elNode(e, interactive) {
    const n = el('div', { class: 'el ' + e.type, 'data-id': e.id });
    Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
    if (e.rot) n.style.rotate = e.rot + 'deg';
    if (e.op != null && +e.op < 1) n.style.opacity = String(P.clamp(+e.op, 0.05, 1));
    if (e.shadow) n.classList.add('shadow');
    if (e.type === 'text') {
      const t = el('div', { class: 'el-text' });
      t.innerHTML = P.sanitize(e.html || '');
      n.style.justifyContent = JUSTIFY[e.va] || 'flex-start';
      if (safeColor(e.fill)) n.style.background = e.fill;
      styleText(t, e);
      if (interactive && isEmptyHtml(e.html)) {
        n.classList.add('empty');
        t.textContent = '';
        t.dataset.ph = e.ph || 'Klik om tekst toe te voegen';
      }
      n.append(t);
    } else if (e.type === 'shape') {
      n.innerHTML = shapeSvg(e);
      if (isLine(e)) n.classList.add('line');
      else if (interactive || !isEmptyHtml(e.html)) {
        const ins = D.textInset(e.shape);
        const wrap = el('div', { class: 'shape-text' });
        Object.assign(wrap.style, { left: ins[0] * 100 + '%', top: ins[1] * 100 + '%', right: ins[2] * 100 + '%', bottom: ins[3] * 100 + '%', justifyContent: JUSTIFY[e.va] || 'center' });
        const t = el('div', { class: 'el-text' });
        t.innerHTML = P.sanitize(e.html || '');
        styleText(t, e);
        wrap.append(t);
        n.append(wrap);
      }
    } else if (e.type === 'image') {
      const c = D.cropOf(e);
      const kw = 1 - c.l - c.r;
      const kh = 1 - c.t - c.b;
      const pos = { width: 100 / kw + '%', height: 100 / kh + '%', left: (-c.l / kw) * 100 + '%', top: (-c.t / kh) * 100 + '%' };
      const img = el('img', { src: safeSrc(e.src), alt: '', draggable: 'false' });
      Object.assign(img.style, pos);
      if (e.fit === 'contain') {
        img.style.objectFit = 'contain';
        if (interactive) img.addEventListener('load', () => settleImage(e, img));
      }
      if (interactive && cropId === e.id) {
        const ghost = el('img', { class: 'crop-ghost', src: safeSrc(e.src), alt: '', draggable: 'false' });
        Object.assign(ghost.style, pos);
        n.append(ghost);
        n.classList.add('cropping');
      }
      n.append(el('div', { class: 'img-box' }, img));
    } else if (e.type === 'table') {
      n.append(tableNode(e));
    } else if (e.type === 'chart') {
      n.innerHTML = D.chartSvg(e, e.w, e.h, chartOpts());
    }
    return n;
  }

  function renderSlide(s, interactive) {
    const th = theme();
    const node = el('div', { class: 'slide' });
    node.style.background = safeColor(s.bg) || th.bg;
    for (const e of s.els) node.append(elNode(e, interactive));
    const f = data.footer;
    if (f && (f.text || f.num) && !(f.skipTitle && s.layout === 'title')) {
      node.append(el('div', { class: 'slide-foot', style: { color: th.fg, fontFamily: th.body } },
        el('span', { text: f.text || '' }),
        f.num ? el('span', { class: 'slide-num', text: String(data.slides.indexOf(s) + 1) }) : null));
    }
    return node;
  }

  /* ---------- Afspelen: overgangen en animaties ----------
     Een weergave is een vak van W × H dat als geheel geschaald wordt; de dia's liggen er op ware grootte in. */
  function makeView() {
    const v = el('div', { class: 'present-view' });
    v.style.width = W + 'px';
    v.style.height = H + 'px';
    return v;
  }

  function runTransition(oldNode, newNode, t) {
    const ms = t.dur * 1000;
    const ease = 'cubic-bezier(.4, 0, .2, 1)';
    const anims = [];
    const go = (node, frames, extra) => anims.push(node.animate(frames, { duration: ms, easing: ease, ...extra }));
    switch (t.type) {
      case 'fade':
        go(newNode, [{ opacity: 0 }, { opacity: 1 }]);
        break;
      case 'push': {
        const v = { left: [W, 0], right: [-W, 0], up: [0, H], down: [0, -H] }[t.dir || 'left'];
        go(newNode, [{ translate: v[0] + 'px ' + v[1] + 'px' }, { translate: '0px 0px' }]);
        go(oldNode, [{ translate: '0px 0px' }, { translate: -v[0] + 'px ' + -v[1] + 'px' }], { fill: 'forwards' });
        break;
      }
      case 'wipe': {
        const from = { left: 'inset(0 0 0 100%)', right: 'inset(0 100% 0 0)', up: 'inset(100% 0 0 0)', down: 'inset(0 0 100% 0)' }[t.dir || 'left'];
        go(newNode, [{ clipPath: from }, { clipPath: 'inset(0 0 0 0)' }]);
        break;
      }
      case 'zoom':
        go(newNode, [{ scale: '0.55', opacity: 0 }, { scale: '1', opacity: 1 }]);
        go(oldNode, [{ opacity: 1 }, { opacity: 0 }], { fill: 'forwards' });
        break;
      case 'flip':
        go(oldNode, [{ transform: 'perspective(1800px) rotateY(0deg)' }, { transform: 'perspective(1800px) rotateY(-90deg)' }], { duration: ms / 2, easing: 'ease-in', fill: 'forwards' });
        go(newNode, [{ transform: 'perspective(1800px) rotateY(90deg)' }, { transform: 'perspective(1800px) rotateY(0deg)' }], { duration: ms / 2, delay: ms / 2, easing: 'ease-out', fill: 'backwards' });
        break;
    }
    return {
      done: Promise.all(anims.map((a) => a.finished)).then(() => true, () => false),
      finish: () => anims.forEach((a) => {
        try {
          a.finish();
        } catch (e) { /* al afgelopen */ }
      }),
    };
  }

  /* Speelt de animaties van één dia af op een getekende dia. */
  function makePlayer(node, s) {
    const anims = s.anims || [];
    const plan = D.buildSteps(anims);
    const target = (id) => node.querySelector('.el[data-id="' + id + '"]');
    let timers = [];
    let running = [];
    let after = null; // de toestand waarin de lopende stap eindigt
    let wake = null;
    const api = {
      plan,
      busy: false,
      /* Zet de dia direct in de toestand na n kliks (-1: nog niets gespeeld). */
      apply(n) {
        const hidden = D.hiddenAfter(anims, n);
        for (const e of s.els) {
          const t = target(e.id);
          if (t) t.style.visibility = hidden.has(e.id) ? 'hidden' : '';
        }
      },
      play(items, n) {
        api.finish();
        /* Niets te bewegen (alleen "verschijnen" zonder vertraging): meteen de eindtoestand. */
        if (!D.stepLength(items)) {
          api.apply(n);
          return Promise.resolve();
        }
        api.busy = true;
        after = n;
        for (const it of items) timers.push(setTimeout(() => run(it), it.at));
        return new Promise((resolve) => {
          wake = resolve;
          timers.push(setTimeout(api.finish, D.stepLength(items) + 40));
        });
      },
      /* Rondt de lopende stap direct af. */
      finish() {
        timers.forEach(clearTimeout);
        timers = [];
        running.forEach((a) => a.cancel());
        running = [];
        if (api.busy) api.apply(after);
        api.busy = false;
        if (wake) {
          const w = wake;
          wake = null;
          w();
        }
      },
    };
    function run(it) {
      const t = target(it.a.el);
      const e = s.els.find((x) => x.id === it.a.el);
      if (!t || !e) return;
      const fx = D.effectFrom(it.a, e, W);
      if (it.a.kind === 'in') {
        t.style.visibility = '';
        if (fx) running.push(t.animate([fx.from, fx.to], { duration: it.dur, easing: 'cubic-bezier(.2, .7, .2, 1)' }));
      } else if (!fx) t.style.visibility = 'hidden';
      else {
        const an = t.animate([fx.to, fx.from], { duration: it.dur, easing: 'cubic-bezier(.5, 0, .8, .4)', fill: 'forwards' });
        an.onfinish = () => {
          t.style.visibility = 'hidden';
          an.cancel();
        };
        running.push(an);
      }
    }
    return api;
  }

  /* De dia's die in de presentatie meedoen, als nummers in data.slides. */
  const visibleOrder = () => {
    const out = data.slides.map((s, i) => i).filter((i) => !data.slides[i].hidden);
    return out.length ? out : data.slides.map((s, i) => i);
  };
  const clockText = () => new Date().toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const spanText = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    const pad = (v) => String(v).padStart(2, '0');
    return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + pad(Math.floor((s % 3600) / 60)) + ':' + pad(s % 60);
  };

  /* Het zijpaneel van de sprekersweergave: klok, verstreken tijd, volgende dia en notities.
     send(cmd) stuurt 'next', 'prev' of 'end'. */
  function speakerPanel(send) {
    let started = Date.now();
    let pausedAt = null;
    let noteSize = 18;
    const clock = el('span', { class: 'sp-clock' });
    const elapsed = el('span', { class: 'sp-elapsed' });
    const pauseBtn = el('button', { type: 'button', class: 'sp-btn', title: 'Tijd pauzeren of hervatten', html: P.icon('pause') });
    const where = el('div', { class: 'sp-where' });
    const nextFrame = el('div', { class: 'sp-next-frame' });
    const nextLabel = el('div', { class: 'sp-label', text: 'Volgende' });
    const notesBox = el('div', { class: 'sp-notes' });
    const tick = () => {
      clock.textContent = clockText();
      elapsed.textContent = spanText((pausedAt || Date.now()) - started);
      elapsed.classList.toggle('paused', !!pausedAt);
    };
    pauseBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (pausedAt) {
        started += Date.now() - pausedAt;
        pausedAt = null;
      } else pausedAt = Date.now();
      tick();
    });
    const btn = (icon, title, fn) => {
      const b = el('button', { type: 'button', class: 'sp-btn', title, 'aria-label': title, html: P.icon(icon) });
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        fn();
      });
      return b;
    };
    const size = (d) => {
      noteSize = P.clamp(noteSize + d, 12, 40);
      notesBox.style.fontSize = noteSize + 'px';
    };
    const node = el('div', { class: 'speaker-side' },
      el('div', { class: 'sp-top' },
        el('div', { class: 'sp-time' }, clock, el('span', { class: 'sp-timer' }, elapsed, pauseBtn,
          btn('refresh', 'Tijd op nul zetten', () => {
            started = Date.now();
            pausedAt = pausedAt ? started : null;
            tick();
          }))),
        where),
      nextLabel, nextFrame,
      el('div', { class: 'sp-label sp-notes-head' }, 'Notities',
        el('span', { class: 'sp-zoom' }, btn('minus', 'Notities kleiner', () => size(-2)), btn('plus', 'Notities groter', () => size(2)))),
      notesBox,
      el('div', { class: 'sp-nav' },
        btn('chevronLeft', 'Vorige (←)', () => send('prev')),
        btn('chevronRight', 'Volgende (→)', () => send('next')),
        el('span', { class: 'spacer' }),
        el('button', { type: 'button', class: 'sp-btn txt', text: 'Presentatie beëindigen', onclick: (ev) => { ev.stopPropagation(); send('end'); } })));
    node.addEventListener('click', (ev) => ev.stopPropagation());
    node.addEventListener('contextmenu', (ev) => ev.stopPropagation());
    const timer = setInterval(tick, 500);
    tick();
    return {
      node,
      stop: () => clearInterval(timer),
      /* st = { order, pos, step, steps } */
      update(st) {
        const total = st.order.length;
        const ended = st.pos >= total;
        where.textContent = ended ? 'Einde' : 'Dia ' + (st.pos + 1) + ' van ' + total + (st.steps ? ' · stap ' + st.step + ' van ' + st.steps : '');
        nextFrame.textContent = '';
        notesBox.textContent = '';
        if (ended) {
          nextLabel.textContent = 'Volgende';
          nextFrame.append(el('div', { class: 'sp-end', text: 'Einde van de presentatie' }));
          return;
        }
        const s = data.slides[st.order[st.pos]];
        const more = st.step < st.steps;
        const nextIdx = more ? st.order[st.pos] : st.order[st.pos + 1];
        nextLabel.textContent = more ? 'Volgende: animatie op deze dia' : 'Volgende dia';
        if (nextIdx == null) nextFrame.append(el('div', { class: 'sp-end', text: 'Einde van de presentatie' }));
        else {
          const ns = data.slides[nextIdx];
          const n = renderSlide(ns, false);
          if (more) makePlayer(n, ns).apply(st.step + 1);
          else makePlayer(n, ns).apply(0);
          const k = 300 / W;
          n.style.transform = 'scale(' + k + ')';
          nextFrame.style.height = H * k + 'px';
          nextFrame.append(n);
        }
        if (s.notes && s.notes.trim()) notesBox.textContent = s.notes;
        else notesBox.append(el('span', { class: 'sp-empty', text: 'Geen notities bij deze dia.' }));
      },
    };
  }

  const channelName = (id) => 'pillar-slides-' + id;

  /* ---------- Sprekersweergave in een eigen venster ---------- */
  if (presenterId) return presenterWindow();

  function presenterWindow() {
    document.body.className = 'presenter';
    document.body.textContent = '';
    document.title = 'Sprekersweergave – Pillar Slides';
    document.documentElement.style.setProperty('--app', P.APPS.slides.color);
    const bc = new BroadcastChannel(channelName(presenterId));
    const send = (cmd) => bc.postMessage({ t: 'cmd', cmd });
    const stageBox = el('div', { class: 'pw-stage' });
    const view = makeView();
    const waiting = el('div', { class: 'pw-wait', text: 'Wachten op de presentatie…' });
    stageBox.append(view, waiting);
    const panel = speakerPanel(send);
    document.body.append(el('div', { class: 'pw-main' }, el('div', { class: 'sp-label', text: 'Nu op het scherm' }), stageBox), panel.node);
    let last = null;
    let rev = 0;
    function layout() {
      const r = stageBox.getBoundingClientRect();
      const k = Math.max(0.05, Math.min(r.width / W, r.height / H));
      Object.assign(view.style, { left: (r.width - W * k) / 2 + 'px', top: (r.height - H * k) / 2 + 'px', transform: 'scale(' + k + ')' });
    }
    function show(st) {
      last = st;
      if (st.rev !== rev) {
        /* Het document is intussen opgeslagen: lees het opnieuw. */
        const fresh = P.store.get(presenterId);
        if (fresh) data = normalize(fresh.data);
        rev = st.rev;
        setSize();
        view.style.width = W + 'px';
      }
      waiting.hidden = true;
      view.textContent = '';
      if (st.pos < st.order.length) {
        const s = data.slides[st.order[st.pos]];
        if (s) {
          const node = renderSlide(s, false);
          makePlayer(node, s).apply(st.step);
          view.append(node);
        }
      } else view.append(el('div', { class: 'present-end', text: 'Einde van de presentatie' }));
      panel.update(st);
      layout();
    }
    bc.onmessage = (ev) => {
      const m = ev.data || {};
      if (m.t === 'state') show(m);
      else if (m.t === 'end') window.close();
    };
    bc.postMessage({ t: 'hello' });
    window.addEventListener('resize', () => (last ? show(last) : layout()));
    document.addEventListener('keydown', (ev) => {
      switch (ev.key) {
        case 'ArrowRight': case 'ArrowDown': case 'PageDown': case ' ': case 'Enter': ev.preventDefault(); send('next'); break;
        case 'ArrowLeft': case 'ArrowUp': case 'PageUp': case 'Backspace': ev.preventDefault(); send('prev'); break;
        case 'Home': send('home'); break;
        case 'End': send('last'); break;
        case 'b': case 'B': case '.': send('black'); break;
        case 'Escape': send('end'); break;
      }
    });
    layout();
  }

  /* ---------- De editor ---------- */
  const touch = P.autosave(doc, () => data);

  const stage = $('stage');
  const stageWrap = $('stage-wrap');
  const thumbs = $('thumbs');
  const notes = $('notes');
  const present = $('present');
  const side = $('side');
  const sorter = $('sorter');

  let cur = 0; // index van de huidige dia
  let sel = []; // id's van de geselecteerde elementen
  let editingId = null;
  let editCell = null; // { r, c } van de tabelcel die bewerkt wordt
  let editToken = null;
  let tableCell = null; // de actieve cel van de geselecteerde tabel
  let cropId = null; // de afbeelding die wordt bijgesneden
  let scale = 1;
  let slideNode = null;
  let overlay = null;
  let clip = null;
  let view = 'normal'; // of 'sorter'
  let panel = null; // 'format', 'slide' of 'anim'
  let animSel = null; // id van de animatie die in het paneel is uitgeklapt

  const curSlide = () => data.slides[cur];
  const findEl = (id) => curSlide().els.find((e) => e.id === id) || null;
  const selEls = () => sel.map(findEl).filter(Boolean);
  const selEl = () => (sel.length === 1 ? findEl(sel[0]) : null);
  const withGroup = (id) => {
    const e = findEl(id);
    return e && e.group ? curSlide().els.filter((x) => x.group === e.group).map((x) => x.id) : [id];
  };

  const thumbW = () => (matchMedia('(max-width: 820px)').matches ? 84 : 168);
  function thumbFrame(s, width) {
    const w = width || thumbW();
    const f = el('div', { class: 'thumb-frame', style: { width: w + 'px', height: (w * H) / W + 'px' } });
    const node = renderSlide(s, false);
    node.style.transform = 'scale(' + w / W + ')';
    f.append(node);
    return f;
  }
  const slideMarks = (s) => [
    s.hidden ? el('span', { class: 'mark', title: 'Verborgen in de presentatie', html: P.icon('eyeOff') }) : null,
    s.trans ? el('span', { class: 'mark', title: 'Heeft een overgang', html: P.icon('transition') }) : null,
    s.anims ? el('span', { class: 'mark', title: 'Heeft animaties', html: P.icon('sparkle') }) : null,
  ];
  const slideMenu = (i) => {
    const s = data.slides[i];
    return [
      { label: 'Nieuwe dia hierna', icon: 'plus', action: () => addSlide('content') },
      { label: 'Dupliceren', icon: 'copy', action: () => duplicateSlide(i) },
      { label: s.hidden ? 'Dia weer tonen' : 'Dia verbergen', icon: s.hidden ? 'eye' : 'eyeOff', action: () => toggleHidden(i) },
      '-',
      { label: 'Omhoog', icon: 'arrowUp', disabled: i === 0, action: () => moveSlide(i, i - 1) },
      { label: 'Omlaag', icon: 'arrowDown', disabled: i === data.slides.length - 1, action: () => moveSlide(i, i + 1) },
      '-',
      { label: 'Verwijderen', icon: 'trash', danger: true, disabled: data.slides.length < 2, action: () => deleteSlide(i) },
    ];
  };

  let dragFrom = null;
  /* Maakt van een miniatuur een versleepbaar onderdeel; axis bepaalt of links/rechts of boven/onder telt. */
  function dragSort(t, i, axis) {
    t.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', String(i));
      e.dataTransfer.effectAllowed = 'move';
      dragFrom = i;
    });
    t.addEventListener('dragover', (e) => {
      if (dragFrom == null) return;
      e.preventDefault();
      const r = t.getBoundingClientRect();
      const after = axis === 'x' ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
      t.classList.toggle('drop-before', !after);
      t.classList.toggle('drop-after', after);
    });
    t.addEventListener('dragleave', () => t.classList.remove('drop-before', 'drop-after'));
    t.addEventListener('drop', (e) => {
      e.preventDefault();
      const after = t.classList.contains('drop-after');
      t.classList.remove('drop-before', 'drop-after');
      if (dragFrom == null) return;
      let to = after ? i + 1 : i;
      if (dragFrom < to) to--;
      moveSlide(dragFrom, to);
      dragFrom = null;
    });
    t.addEventListener('dragend', () => (dragFrom = null));
  }

  function renderThumbs() {
    thumbs.textContent = '';
    data.slides.forEach((s, i) => {
      const t = el('div', {
        class: 'thumb' + (i === cur ? ' on' : '') + (s.hidden ? ' is-hidden' : ''), draggable: 'true', tabindex: '0', role: 'button',
        'aria-label': 'Dia ' + (i + 1) + (s.hidden ? ' (verborgen)' : ''), 'aria-current': i === cur ? 'true' : null,
      }, el('span', { class: 'thumb-n' }, el('span', { text: i + 1 }), slideMarks(s)), thumbFrame(s));
      t.addEventListener('click', () => goTo(i));
      t.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          goTo(i);
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          e.stopPropagation();
          deleteSlide(i);
        }
      });
      t.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        goTo(i);
        P.showMenu(slideMenu(i), e.clientX, e.clientY);
      });
      dragSort(t, i, 'y');
      thumbs.append(t);
    });
    thumbs.append(el('button', { type: 'button', class: 'thumb-add', text: '+ Nieuwe dia', onclick: () => addSlide('content') }));
  }

  function renderThumb(i) {
    const t = thumbs.children[i == null ? cur : i];
    if (!t || !t.classList.contains('thumb')) return;
    t.querySelector('.thumb-frame').replaceWith(thumbFrame(data.slides[i == null ? cur : i]));
  }

  function fit() {
    const r = stageWrap.getBoundingClientRect();
    if (!r.width || !r.height) return;
    scale = Math.max(0.15, Math.min((r.width - 56) / W, (r.height - 48) / H));
    stage.style.width = W * scale + 'px';
    stage.style.height = H * scale + 'px';
    stage.style.setProperty('--inv', String(1 / scale));
    if (slideNode) slideNode.style.transform = overlay.style.transform = 'scale(' + scale + ')';
  }

  function renderStage() {
    stage.textContent = '';
    slideNode = renderSlide(curSlide(), true);
    overlay = el('div', { class: 'overlay' });
    stage.append(slideNode, overlay);
    fit();
    showSelection();
  }

  const DIRS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  /* Tekent de selectie. Tijdens het slepen (light) blijven werkbalk en zijpaneel met rust. */
  function showSelection(light) {
    overlay.textContent = '';
    const list = selEls();
    const single = list.length === 1 && !editingId;
    for (const e of list) {
      const box = el('div', { class: 'sel-box' + (isLine(e) ? ' line' : '') + (cropId === e.id ? ' crop' : '') });
      Object.assign(box.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
      if (e.rot) box.style.rotate = e.rot + 'deg';
      if (single) {
        if (isLine(e)) {
          const p = D.linePoints(e);
          box.append(
            el('div', { class: 'handle', 'data-dir': 'p1', style: { left: p.x1 + 'px', top: p.y1 + 'px' } }),
            el('div', { class: 'handle', 'data-dir': 'p2', style: { left: p.x2 + 'px', top: p.y2 + 'px' } }));
        } else {
          for (const d of DIRS) box.append(el('div', { class: 'handle', 'data-dir': d }));
          if (cropId !== e.id) box.append(el('div', { class: 'handle rot', 'data-dir': 'rot', title: 'Draaien' }));
        }
      }
      overlay.append(box);
    }
    if (panel === 'anim') {
      /* Volgnummers van de animaties bij hun element. */
      const count = {};
      (curSlide().anims || []).forEach((a, i) => {
        const e = findEl(a.el);
        if (!e) return;
        const k = (count[a.el] = (count[a.el] || 0) + 1);
        const tag = el('div', { class: 'anim-tag' + (a.kind === 'out' ? ' out' : '') + (a.id === animSel ? ' on' : ''), text: i + 1, style: { left: e.x + 'px', top: e.y + 'px' } });
        tag.style.setProperty('--k', String(k - 1));
        overlay.append(tag);
      });
    }
    const tbl = selEl();
    slideNode.querySelectorAll('td.active').forEach((td) => td.classList.remove('active'));
    if (tbl && tbl.type === 'table' && tableCell && !editingId) {
      const td = slideNode.querySelector('.el[data-id="' + tbl.id + '"] td[data-r="' + tableCell.r + '"][data-c="' + tableCell.c + '"]');
      if (td) td.classList.add('active');
    }
    if (light) return;
    refreshToolbar();
    if (panel) renderPanel();
  }

  function renderAll() {
    cur = P.clamp(cur, 0, data.slides.length - 1);
    renderThumbs();
    renderStage();
    notes.value = curSlide().notes || '';
    if (view === 'sorter') renderSorter();
  }

  function setSel(ids) {
    const next = [...new Set(ids)].filter(findEl);
    const dropCrop = cropId && !(next.length === 1 && next[0] === cropId);
    if (!(next.length === 1 && findEl(next[0]).type === 'table' && sel.length === 1 && sel[0] === next[0])) tableCell = null;
    sel = next;
    if (dropCrop) {
      cropId = null;
      renderStage();
    } else showSelection();
  }

  /* ---------- Ongedaan maken ---------- */
  const undoStack = [];
  const redoStack = [];
  function pushUndo() {
    undoStack.push(JSON.stringify(data));
    if (undoStack.length > 40) undoStack.shift();
    redoStack.length = 0;
  }
  function restore(json) {
    data = doc.data = normalize(JSON.parse(json));
    sel = [];
    cropId = null;
    setSize();
    renderAll();
    touch();
  }
  function undo() {
    if (editingId) stopEditing();
    if (!undoStack.length) return;
    redoStack.push(JSON.stringify(data));
    restore(undoStack.pop());
  }
  function redo() {
    if (editingId) stopEditing();
    if (!redoStack.length) return;
    undoStack.push(JSON.stringify(data));
    restore(redoStack.pop());
  }
  /* Wijzigt de huidige dia en tekent alles opnieuw. */
  function change(fn) {
    if (editingId) stopEditing();
    pushUndo();
    fn();
    sel = sel.filter(findEl);
    renderStage();
    renderThumb();
    touch();
  }
  /* Wijzigt iets wat alle dia's raakt. */
  function changeAll(fn) {
    if (editingId) stopEditing();
    pushUndo();
    fn();
    renderAll();
    touch();
  }
  function mutateSel(fn) {
    if (editingId) stopEditing();
    const list = selEls();
    if (list.length) change(() => list.forEach(fn));
  }

  /* ---------- Dia's ---------- */
  function goTo(i) {
    if (editingId) stopEditing();
    cur = P.clamp(i, 0, data.slides.length - 1);
    sel = [];
    cropId = null;
    animSel = null;
    renderAll();
  }
  const newSlide = (layout, ...args) => {
    const s = slide(layout, ...args);
    fitW(s.els, 960, W);
    return s;
  };
  function addSlide(layout) {
    if (editingId) stopEditing();
    pushUndo();
    data.slides.splice(cur + 1, 0, newSlide(layout));
    cur++;
    sel = [];
    renderAll();
    touch();
    if (thumbs.children[cur]) thumbs.children[cur].scrollIntoView({ block: 'nearest' });
  }
  function duplicateSlide(i) {
    if (editingId) stopEditing();
    pushUndo();
    const copy = JSON.parse(JSON.stringify(data.slides[i]));
    copy.id = P.uid();
    reId(copy.els, copy.anims);
    data.slides.splice(i + 1, 0, copy);
    cur = i + 1;
    sel = [];
    renderAll();
    touch();
  }
  /* Geeft gekopieerde elementen nieuwe id's en houdt groepen en animaties bij elkaar. */
  function reId(els, anims) {
    const map = {};
    const groups = {};
    for (const e of els) {
      map[e.id] = P.uid();
      e.id = map[e.id];
      if (e.group) e.group = groups[e.group] = groups[e.group] || P.uid();
    }
    for (const a of anims || []) {
      a.id = P.uid();
      a.el = map[a.el] || a.el;
    }
    return map;
  }
  function deleteSlide(i) {
    if (data.slides.length < 2) return P.toast('Een presentatie heeft minstens één dia.');
    if (editingId) stopEditing();
    pushUndo();
    data.slides.splice(i, 1);
    cur = Math.min(i, data.slides.length - 1);
    sel = [];
    renderAll();
    touch();
  }
  function moveSlide(from, to) {
    to = P.clamp(to, 0, data.slides.length - 1);
    if (from === to) return;
    if (editingId) stopEditing();
    pushUndo();
    const [s] = data.slides.splice(from, 1);
    data.slides.splice(to, 0, s);
    cur = to;
    renderAll();
    touch();
  }
  function toggleHidden(i) {
    changeAll(() => {
      const s = data.slides[i];
      if (s.hidden) delete s.hidden;
      else s.hidden = true;
    });
  }
  /* Zet de dia om naar een andere indeling: titel en tekstvakken verhuizen mee, de rest blijft staan. */
  function applyLayout(key) {
    change(() => {
      const s = curSlide();
      /* Tijdelijke aanduidingen van de indeling; een los tekstvak van de gebruiker blijft staan waar het staat. */
      const holders = s.els.filter((e) => e.type === 'text' && e.ph && e.ph !== FREE_TEXT);
      const title = holders.find((e) => e.role === 'title');
      const bodies = holders.filter((e) => e !== title);
      const keep = s.els.filter((e) => !holders.includes(e) && !e.deco);
      const fresh = fitW(LAYOUTS[key].make(title ? title.html : '', ...bodies.map((b) => b.html)), 960, W);
      /* Tekst die in de nieuwe indeling geen plek heeft, blijft als los tekstvak bestaan. */
      const slots = fresh.filter((e) => e.type === 'text').length - (fresh.some((e) => e.role === 'title') ? 1 : 0);
      const lost = bodies.slice(slots).filter((b) => !isEmptyHtml(b.html));
      const ids = new Set([...fresh, ...keep, ...lost].map((e) => e.id));
      s.els = [...fresh, ...keep, ...lost];
      s.layout = key;
      if (s.anims) s.anims = s.anims.filter((a) => ids.has(a.el));
      if (s.anims && !s.anims.length) delete s.anims;
      sel = [];
    });
  }
  notes.addEventListener('input', () => {
    curSlide().notes = notes.value;
    touch();
  });

  /* ---------- Elementen toevoegen ---------- */
  function addEl(e, edit) {
    change(() => {
      curSlide().els.push(e);
      sel = [e.id];
    });
    stageWrap.focus({ preventScroll: true });
    if (edit) startEditing(e.id);
  }
  const center = (w, h) => ({ x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h });
  $('btn-text').addEventListener('click', () => addEl(T({ ...center(Math.min(400, W - 80), 60), ph: FREE_TEXT }), true));

  function addShape(shape) {
    if (shape === 'line' || shape === 'lineArrow' || shape === 'lineBoth') {
      const w = Math.min(300, W - 120);
      return addEl(S({ shape: 'line', x: Math.round((W - w) / 2), y: 270, w, h: 0, sw: 3, heads: shape === 'line' ? 'none' : shape === 'lineArrow' ? 'end' : 'both' }));
    }
    const wide = /^arrow(Left|2)?$|^chevron$|^callout/.test(shape);
    const tall = /^arrow(Up|Down)$/.test(shape);
    addEl(S({ shape, ...center(wide ? 260 : tall ? 140 : 200, wide ? 140 : tall ? 240 : 200) }));
  }
  $('btn-shape').addEventListener('mousedown', (e) => e.preventDefault());
  $('btn-shape').addEventListener('click', (ev) => {
    ev.stopPropagation();
    const grid = el('div', { class: 'shape-grid' });
    const card = (key, label, svg) => {
      const b = el('button', { type: 'button', class: 'shape-card', title: label, 'aria-label': label, html: svg });
      b.addEventListener('click', () => {
        P.closeMenu();
        addShape(key);
      });
      return b;
    };
    for (const [key, label] of D.SHAPES) {
      grid.append(card(key, label, '<svg viewBox="0 0 32 24" aria-hidden="true"><path d="' + D.shapePath(key, 32, 24, 1) + '"/></svg>'));
    }
    const lines = el('div', { class: 'shape-grid' },
      card('line', 'Lijn', '<svg viewBox="0 0 32 24"><path d="M3 20L29 4"/></svg>'),
      card('lineArrow', 'Lijn met pijlpunt', '<svg viewBox="0 0 32 24"><path d="M3 20L29 4M21 4h8v8"/></svg>'),
      card('lineBoth', 'Lijn met twee pijlpunten', '<svg viewBox="0 0 32 24"><path d="M3 20L29 4M21 4h8v8M3 12v8h8"/></svg>'));
    const menu = el('div', { class: 'menu' }, el('div', { class: 'menu-head', text: 'Vormen' }), grid, el('div', { class: 'menu-head', text: 'Lijnen' }), lines);
    const r = $('btn-shape').getBoundingClientRect();
    P.showMenu(menu, r.left, r.bottom + 4, $('btn-shape'));
  });

  async function addImageFile(file) {
    try {
      const img = await P.readImage(file, 1600);
      const k = Math.min(1, (W * 0.7) / img.w, (H * 0.7) / img.h);
      const w = Math.round(img.w * k);
      const h = Math.round(img.h * k);
      addEl({ id: P.uid(), type: 'image', src: img.src, ...center(w, h) });
    } catch (e) {
      P.toast(e.message);
    }
  }
  $('btn-image').addEventListener('click', async () => {
    const f = await P.pickFile('image/*');
    if (f) addImageFile(f);
  });
  /* Een afbeelding uit een ander bestand heeft nog geen eigen maat: pas het vak aan zodra ze geladen is. */
  let settleTimer = null;
  function settleImage(e, img) {
    if (e.fit !== 'contain' || !img.naturalWidth || !img.naturalHeight) return;
    const k = Math.min(e.w / img.naturalWidth, e.h / img.naturalHeight);
    const w = Math.max(1, Math.round(img.naturalWidth * k));
    const h = Math.max(1, Math.round(img.naturalHeight * k));
    e.x += Math.round((e.w - w) / 2);
    e.y += Math.round((e.h - h) / 2);
    e.w = w;
    e.h = h;
    delete e.fit;
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      if (editingId || drag) return;
      renderStage();
      renderThumb();
      touch();
    }, 30);
  }

  function addTable(rows, cols) {
    const w = Math.min(W - 120, Math.max(240, cols * 150));
    const h = Math.min(H - 160, rows * 44);
    addEl({ id: P.uid(), type: 'table', ...center(w, h), fs: 18, ...D.makeTable(rows, cols) });
    tableCell = { r: 0, c: 0 };
    showSelection();
  }
  $('btn-table').addEventListener('mousedown', (e) => e.preventDefault());
  $('btn-table').addEventListener('click', (ev) => {
    ev.stopPropagation();
    const label = el('div', { class: 'pick-label', text: 'Kies het aantal rijen en kolommen' });
    const grid = el('div', { class: 'tbl-pick' });
    const cells = [];
    const mark = (R, C) => {
      cells.forEach((b) => b.classList.toggle('on', +b.dataset.r <= R && +b.dataset.c <= C));
      label.textContent = R + 1 + ' rijen × ' + (C + 1) + ' kolommen';
    };
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 8; c++) {
        const b = el('button', { type: 'button', 'data-r': r, 'data-c': c, 'aria-label': r + 1 + ' rijen, ' + (c + 1) + ' kolommen' });
        b.addEventListener('mouseenter', () => mark(r, c));
        b.addEventListener('focus', () => mark(r, c));
        b.addEventListener('click', () => {
          P.closeMenu();
          addTable(r + 1, c + 1);
        });
        cells.push(b);
        grid.append(b);
      }
    }
    const r = $('btn-table').getBoundingClientRect();
    P.showMenu(el('div', { class: 'menu' }, grid, label), r.left, r.bottom + 4, $('btn-table'));
  });

  function addChart(kind) {
    addEl({ id: P.uid(), type: 'chart', ...center(Math.min(520, W - 120), 320), ...D.makeChart(kind) });
  }
  P.attachMenu($('btn-chart'), () => D.CHART_KINDS.map(([k, label]) => ({ label, icon: 'chart', action: () => addChart(k) })));
  P.attachMenu($('btn-new-slide'), () => Object.keys(LAYOUTS).map((k) => ({ label: LAYOUTS[k].label, action: () => addSlide(k) })));

  /* Gegevens van een grafiek bewerken in een klein raster. */
  async function editChart(id) {
    const e = findEl(id);
    if (!e || e.type !== 'chart') return;
    const draft = JSON.parse(JSON.stringify({ kind: e.kind, title: e.title, cats: e.cats, series: e.series, legend: e.legend, labels: e.labels }));
    const kind = el('select', null, D.CHART_KINDS.map(([k, label]) => el('option', { value: k, text: label, selected: k === draft.kind })));
    const title = el('input', { type: 'text', value: draft.title || '', placeholder: 'Titel van de grafiek' });
    const legend = el('input', { type: 'checkbox', checked: draft.legend !== false });
    const labels = el('input', { type: 'checkbox', checked: !!draft.labels });
    const grid = el('table', { class: 'chart-grid' });
    const read = () => {
      grid.querySelectorAll('input[data-k]').forEach((inp) => {
        const k = inp.dataset.k;
        const i = +inp.dataset.i;
        const j = +inp.dataset.j;
        if (k === 'cat') draft.cats[i] = inp.value;
        else if (k === 'name') draft.series[j].name = inp.value;
        else draft.series[j].values[i] = parseNum(inp.value);
      });
    };
    const draw = () => {
      grid.textContent = '';
      const head = el('tr', null, el('th'));
      draft.series.forEach((s, j) => head.append(el('th', null,
        el('input', { type: 'text', value: s.name, 'data-k': 'name', 'data-j': j, 'aria-label': 'Naam van reeks ' + (j + 1) }),
        draft.series.length > 1 ? el('button', { type: 'button', class: 'mini', title: 'Reeks verwijderen', html: P.icon('x'), onclick: () => { read(); draft.series.splice(j, 1); draw(); } }) : null)));
      grid.append(head);
      draft.cats.forEach((cat, i) => {
        const tr = el('tr', null, el('th', null,
          el('input', { type: 'text', value: cat, 'data-k': 'cat', 'data-i': i, 'aria-label': 'Categorie ' + (i + 1) }),
          draft.cats.length > 1 ? el('button', { type: 'button', class: 'mini', title: 'Rij verwijderen', html: P.icon('x'), onclick: () => { read(); draft.cats.splice(i, 1); draft.series.forEach((s) => s.values.splice(i, 1)); draw(); } }) : null));
        draft.series.forEach((s, j) => tr.append(el('td', null, el('input', { type: 'text', inputmode: 'decimal', value: D.fmt(s.values[i] || 0).replace(/\./g, ''), 'data-k': 'val', 'data-i': i, 'data-j': j, 'aria-label': (s.name || 'Reeks') + ', ' + (cat || 'rij ' + (i + 1)) }))));
        grid.append(tr);
      });
    };
    /* Plakken uit een spreadsheet vult het raster vanaf de cel waar de cursor staat. */
    grid.addEventListener('paste', (ev) => {
      const text = ev.clipboardData.getData('text/plain');
      const inp = ev.target.closest('input[data-k="val"]');
      if (!inp || !/[\t\n]/.test(text)) return;
      ev.preventDefault();
      read();
      const rows = text.replace(/\r/g, '').split('\n').filter((l) => l !== '').map((l) => l.split('\t'));
      rows.forEach((row, dr) => row.forEach((v, dc) => {
        const i = +inp.dataset.i + dr;
        const j = +inp.dataset.j + dc;
        if (j >= 12 || i >= 40) return;
        while (draft.cats.length <= i) {
          draft.cats.push('');
          draft.series.forEach((s) => s.values.push(0));
        }
        while (draft.series.length <= j) draft.series.push({ name: 'Reeks ' + (draft.series.length + 1), values: draft.cats.map(() => 0) });
        draft.series[j].values[i] = parseNum(v);
      }));
      draw();
    });
    draw();
    const content = el('div', { class: 'chart-edit' },
      el('div', { class: 'dlg-row' }, el('div', null, el('label', { text: 'Soort grafiek' }), kind), el('div', null, el('label', { text: 'Titel' }), title)),
      el('label', { text: 'Gegevens' }),
      el('div', { class: 'chart-grid-wrap' }, grid),
      el('div', { class: 'chart-add' },
        el('button', { type: 'button', class: 'btn', text: '+ Rij', onclick: () => { read(); if (draft.cats.length < 40) { draft.cats.push(''); draft.series.forEach((s) => s.values.push(0)); } draw(); } }),
        el('button', { type: 'button', class: 'btn', text: '+ Reeks', onclick: () => { read(); if (draft.series.length < 12) draft.series.push({ name: 'Reeks ' + (draft.series.length + 1), values: draft.cats.map(() => 0) }); draw(); } })),
      el('label', { class: 'dlg-check' }, legend, 'Legenda tonen'),
      el('label', { class: 'dlg-check' }, labels, 'Waarden bij de punten tonen'));
    const ok = await P.dialog({
      title: 'Grafiek bewerken', wide: true, content,
      buttons: [{ label: 'Annuleren', value: null }, { label: 'Toepassen', primary: true, value: () => { read(); return true; } }],
    });
    if (!ok || !findEl(id)) return;
    change(() => Object.assign(findEl(id), D.fixChart({ ...draft, kind: kind.value, title: title.value.trim(), legend: legend.checked, labels: labels.checked })));
  }
  const parseNum = (v) => {
    const t = String(v).trim().replace(/\s/g, '');
    const n = Number(/,/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t);
    return Number.isFinite(n) ? n : 0;
  };

  /* ---------- Selecteren, verslepen, formaat wijzigen ---------- */
  const nodeOf = (id) => slideNode.querySelector('.el[data-id="' + id + '"]');
  const refreshNode = (e) => {
    const n = nodeOf(e.id);
    if (n) n.replaceWith(elNode(e, true));
  };
  const slidePoint = (ev) => {
    const r = stage.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / scale, y: (ev.clientY - r.top) / scale };
  };
  let drag = null;

  stage.addEventListener('mousedown', (ev) => {
    if (ev.button !== 0) return;
    const handle = ev.target.closest('.handle');
    const node = ev.target.closest('.el');
    if (editingId) {
      if (node && node.dataset.id === editingId) {
        const td = ev.target.closest('td');
        if (!editCell || !td || (+td.dataset.r === editCell.r && +td.dataset.c === editCell.c)) return; // cursor plaatsen in de tekst
        ev.preventDefault();
        const id = editingId;
        stopEditing();
        return startEditing(id, { r: +td.dataset.r, c: +td.dataset.c });
      }
      stopEditing();
    }
    stageWrap.focus({ preventScroll: true });
    if (handle && selEl()) {
      ev.preventDefault();
      const e = selEl();
      const dir = handle.dataset.dir;
      const start = { x: e.x, y: e.y, w: e.w, h: e.h, rot: e.rot || 0 };
      if (dir === 'rot') drag = { type: 'rotate', moved: false, sx: ev.clientX, sy: ev.clientY };
      else if (dir === 'p1' || dir === 'p2') {
        const p = D.linePoints(e);
        drag = { type: 'line', end: dir, moved: false, sx: ev.clientX, sy: ev.clientY, a: { x: e.x + p.x1, y: e.y + p.y1 }, b: { x: e.x + p.x2, y: e.y + p.y2 } };
      } else drag = { type: 'resize', dir, sx: ev.clientX, sy: ev.clientY, start, full: cropId === e.id ? D.fullRect(e) : null, moved: false };
      return;
    }
    if (node && findEl(node.dataset.id)) {
      ev.preventDefault();
      const id = node.dataset.id;
      const ids = withGroup(id);
      let narrow = false;
      if (ev.shiftKey) {
        if (ids.every((x) => sel.includes(x))) setSel(sel.filter((x) => !ids.includes(x)));
        else setSel([...sel, ...ids]);
      } else if (!sel.includes(id)) setSel(ids);
      else narrow = sel.length > ids.length;
      const e = findEl(id);
      if (e.type === 'table' && sel.length === 1) {
        const td = ev.target.closest('td');
        if (td) {
          tableCell = { r: +td.dataset.r, c: +td.dataset.c };
          showSelection();
        }
      }
      if (!sel.includes(id)) return;
      drag = { type: 'move', sx: ev.clientX, sy: ev.clientY, items: selEls().map((x) => ({ e: x, ox: x.x, oy: x.y })), moved: false, narrow: narrow ? ids : null };
    } else {
      if (!ev.shiftKey) setSel([]);
      const p = slidePoint(ev);
      drag = { type: 'marquee', sx: ev.clientX, sy: ev.clientY, x0: p.x, y0: p.y, base: sel.slice(), moved: false };
    }
  });
  stageWrap.addEventListener('mousedown', (ev) => {
    if (ev.target === stageWrap) {
      if (editingId) stopEditing();
      setSel([]);
    }
  });

  /* Zoekt de dichtstbijzijnde hulplijn voor een vak dat op pos begint en size groot is. */
  function snapAxis(pos, size, lines, guides, cls) {
    const SNAP = 6 / scale;
    let best = null;
    for (const line of lines) {
      for (const off of [0, size / 2, size]) {
        const d = line - (pos + off);
        if (Math.abs(d) < SNAP && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, line };
      }
    }
    if (!best) return pos;
    guides.push([cls, best.line]);
    return pos + best.d;
  }
  function snapLines() {
    const xs = [0, W / 2, W];
    const ys = [0, H / 2, H];
    for (const e of curSlide().els) {
      if (sel.includes(e.id) || e.rot) continue;
      xs.push(e.x, e.x + e.w / 2, e.x + e.w);
      ys.push(e.y, e.y + e.h / 2, e.y + e.h);
    }
    return { xs, ys };
  }
  function drawGuides(guides) {
    for (const [cls, pos] of guides) {
      const g = el('div', { class: 'guide ' + cls });
      g.style[cls === 'v' ? 'left' : 'top'] = pos + 'px';
      overlay.append(g);
    }
  }

  document.addEventListener('mousemove', (ev) => {
    if (!drag) return;
    const dx = (ev.clientX - drag.sx) / scale;
    const dy = (ev.clientY - drag.sy) / scale;
    if (!drag.moved) {
      if (Math.hypot(ev.clientX - drag.sx, ev.clientY - drag.sy) < 3) return;
      if (drag.type !== 'marquee') pushUndo();
      drag.moved = true;
      if (drag.type === 'move') drag.lines = snapLines();
    }
    if (drag.type === 'marquee') {
      const p = slidePoint(ev);
      const box = { x: Math.min(p.x, drag.x0), y: Math.min(p.y, drag.y0), w: Math.abs(p.x - drag.x0), h: Math.abs(p.y - drag.y0) };
      const hit = curSlide().els.filter((e) => e.x < box.x + box.w && e.x + Math.max(e.w, 1) > box.x && e.y < box.y + box.h && e.y + Math.max(e.h, 1) > box.y);
      sel = [...new Set([...drag.base, ...hit.flatMap((e) => withGroup(e.id))])];
      showSelection(true);
      overlay.append(el('div', { class: 'marquee', style: { left: box.x + 'px', top: box.y + 'px', width: box.w + 'px', height: box.h + 'px' } }));
      return;
    }
    const guides = [];
    if (drag.type === 'move') {
      const x0 = Math.min(...drag.items.map((it) => it.ox));
      const y0 = Math.min(...drag.items.map((it) => it.oy));
      const x1 = Math.max(...drag.items.map((it) => it.ox + it.e.w));
      const y1 = Math.max(...drag.items.map((it) => it.oy + it.e.h));
      const nx = ev.altKey ? x0 + dx : snapAxis(x0 + dx, x1 - x0, drag.lines.xs, guides, 'v');
      const ny = ev.altKey ? y0 + dy : snapAxis(y0 + dy, y1 - y0, drag.lines.ys, guides, 'h');
      for (const it of drag.items) {
        it.e.x = Math.round(it.ox + nx - x0);
        it.e.y = Math.round(it.oy + ny - y0);
        const n = nodeOf(it.e.id);
        if (n) Object.assign(n.style, { left: it.e.x + 'px', top: it.e.y + 'px' });
      }
    } else {
      const e = selEl();
      if (!e) return (drag = null);
      if (drag.type === 'rotate') {
        const p = slidePoint(ev);
        const rot = D.angleTo(e.x + e.w / 2, e.y + e.h / 2, p.x, p.y, ev.shiftKey ? 15 : 0);
        if (rot) e.rot = rot;
        else delete e.rot;
      } else if (drag.type === 'line') {
        let p = slidePoint(ev);
        const fixed = drag.end === 'p1' ? drag.b : drag.a;
        if (ev.shiftKey) p = D.snapAngle(fixed, p);
        p = { x: Math.round(p.x), y: Math.round(p.y) };
        Object.assign(e, drag.end === 'p1' ? D.lineFromPoints(p, fixed) : D.lineFromPoints(fixed, p));
        if (!e.fx) delete e.fx;
        if (!e.fy) delete e.fy;
      } else {
        const st = drag.start;
        const cropping = !!drag.full;
        const ratio = !cropping && drag.dir.length === 2 && ((e.type === 'image' || e.type === 'chart') !== ev.shiftKey);
        const res = D.resizeBox(st, drag.dir, dx, dy, {
          keepRatio: ratio, minW: 12, minH: e.type === 'shape' ? 2 : 12, bounds: drag.full,
        });
        Object.assign(e, { x: res.x, y: res.y, w: res.w, h: res.h });
        if (cropping) {
          const cx = st.x + st.w / 2;
          const cy = st.y + st.h / 2;
          const c = D.cropFrom({ x: drag.full.x - cx, y: drag.full.y - cy, w: drag.full.w, h: drag.full.h }, { x: res.l, y: res.t, w: res.w, h: res.h });
          if (c.l + c.t + c.r + c.b > 0.0005) e.crop = c;
          else delete e.crop;
        }
      }
      refreshNode(e);
    }
    showSelection(true);
    drawGuides(guides);
  });
  document.addEventListener('mouseup', () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.type === 'marquee') return showSelection();
    if (d.moved) {
      showSelection();
      renderThumb();
      touch();
    } else if (d.narrow) setSel(d.narrow);
  });

  /* ---------- Tekst bewerken ---------- */
  stage.addEventListener('dblclick', (ev) => {
    const node = ev.target.closest('.el');
    if (!node || editingId) return;
    const e = findEl(node.dataset.id);
    if (!e) return;
    if (hasText(e)) startEditing(e.id);
    else if (e.type === 'table') {
      const td = ev.target.closest('td');
      startEditing(e.id, td ? { r: +td.dataset.r, c: +td.dataset.c } : null);
    } else if (e.type === 'chart') editChart(e.id);
    else if (e.type === 'image') toggleCrop(e.id);
  });

  function startEditing(id, cellPos, keepCaret) {
    const e = findEl(id);
    if (!e) return;
    let t;
    sel = [id];
    if (cropId) {
      cropId = null;
      renderStage();
    }
    const node = nodeOf(id);
    if (e.type === 'table') {
      const pos = cellPos || tableCell || { r: 0, c: 0 };
      t = node.querySelector('td[data-r="' + pos.r + '"][data-c="' + pos.c + '"] .cell');
      if (!t) return;
      editCell = tableCell = { r: pos.r, c: pos.c };
    } else if (hasText(e)) {
      t = node.querySelector('.el-text');
      editCell = null;
      if (isEmptyHtml(e.html)) t.innerHTML = e.type === 'text' && e.bullets ? '<ul><li><br></li></ul>' : '';
    } else return;
    editingId = id;
    const token = (editToken = {});
    node.classList.remove('empty');
    node.classList.add('editing');
    t.contentEditable = 'true';
    t.spellcheck = true;
    showSelection();
    t.focus({ preventScroll: true });
    if (!keepCaret) {
      const r = document.createRange();
      r.selectNodeContents(t);
      r.collapse(false);
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
    }
    t.addEventListener('blur', () => setTimeout(() => editToken === token && editingId === id && stopEditing(), 0));
    t.addEventListener('paste', (ev) => {
      ev.preventDefault();
      const text = ev.clipboardData.getData('text/plain');
      document.execCommand('insertText', false, text);
    });
  }

  function stopEditing() {
    const id = editingId;
    if (!id) return;
    editingId = null;
    editToken = null;
    const pos = editCell;
    editCell = null;
    const e = findEl(id);
    const node = slideNode && nodeOf(id);
    const t = node && node.querySelector('[contenteditable="true"]');
    if (e && t) {
      let html = P.sanitize(t.innerHTML);
      if (isEmptyHtml(html)) html = '';
      const cell = pos && e.cells[pos.r] && e.cells[pos.r][pos.c];
      const old = pos ? (cell ? cell.html : '') : e.html || '';
      if (html !== old && (!pos || cell)) {
        pushUndo();
        if (pos) cell.html = html;
        else e.html = html;
        const needed = Math.ceil(pos ? node.querySelector('table').offsetHeight : e.type === 'text' ? t.scrollHeight : 0);
        if (needed > e.h) e.h = Math.min(needed, H);
        touch();
      }
    }
    renderStage();
    renderThumb();
  }

  /* ---------- Bijsnijden ---------- */
  function toggleCrop(id) {
    if (editingId) stopEditing();
    const e = findEl(id);
    if (!e || e.type !== 'image') return;
    sel = [id];
    cropId = cropId === id ? null : id;
    renderStage();
    if (cropId) P.toast('Sleep de grepen om bij te snijden. Druk op Esc of Enter als je klaar bent.');
  }

  /* ---------- Werkbalk ---------- */
  const toolbar = $('toolbar');
  toolbar.addEventListener('mousedown', (e) => {
    if (!e.target.closest('select, input')) e.preventDefault();
  });

  const selFont = $('sel-font');
  const selSize = $('sel-size');
  const SIZES = [12, 14, 16, 18, 20, 22, 24, 28, 32, 38, 44, 54, 66, 80, 96, 120];
  for (const s of SIZES) selSize.append(el('option', { value: s, text: s }));

  function refreshToolbar() {
    const list = selEls();
    const e = selEl();
    const textish = !!e && (hasText(e) || e.type === 'table');
    $('grp-text').classList.toggle('off', !textish);
    for (const id of ['btn-dup', 'btn-del']) $(id).disabled = !list.length;
    $('btn-fill').disabled = !list.some((x) => hasText(x) || x.type === 'table');
    $('btn-stroke').disabled = !list.some((x) => x.type === 'shape');
    $('btn-undo').disabled = !undoStack.length;
    $('btn-redo').disabled = !redoStack.length;
    if (textish) {
      const fs = +e.fs || textDefaults(e).fs;
      selFont.value = FONTS[e.font] ? e.font : '';
      if (!selSize.querySelector('option[value="' + fs + '"]')) selSize.append(el('option', { value: fs, text: fs }));
      selSize.value = String(fs);
      const bold = e.b == null ? e.role === 'title' : e.b;
      toolbar.querySelector('[data-style="b"]').classList.toggle('on', !!bold && !editingId && e.type !== 'table');
      toolbar.querySelector('[data-style="i"]').classList.toggle('on', !!e.i && !editingId);
      toolbar.querySelector('[data-style="u"]').classList.toggle('on', !!e.u && !editingId);
      const cell = e.type === 'table' && tableCell && e.cells[tableCell.r] ? e.cells[tableCell.r][tableCell.c] : null;
      const al = e.type === 'table' ? (cell && cell.al) || 'left' : e.al || textDefaults(e).al;
      toolbar.querySelectorAll('[data-align]').forEach((b) => b.classList.toggle('on', al === b.dataset.align));
    }
    toolbar.querySelectorAll('[data-panel]').forEach((b) => {
      b.classList.toggle('on', panel === b.dataset.panel);
      b.setAttribute('aria-pressed', String(panel === b.dataset.panel));
    });
  }

  toolbar.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.style) {
      const key = b.dataset.style;
      if (editingId) return document.execCommand({ b: 'bold', i: 'italic', u: 'underline' }[key]);
      mutateSel((e) => {
        if (!hasText(e)) return;
        if (key === 'b') e.b = !(e.b == null ? e.role === 'title' : e.b);
        else e[key] = !e[key];
      });
    } else if (b.dataset.align) {
      const wasEditing = editingId;
      const cellPos = editCell;
      mutateSel((e) => {
        if (e.type === 'table') {
          /* Zonder actieve cel geldt de uitlijning voor de hele tabel. */
          const cells = tableCell && e.cells[tableCell.r] && e.cells[tableCell.r][tableCell.c] ? [e.cells[tableCell.r][tableCell.c]] : e.cells.flat();
          cells.forEach((c) => (c.al = b.dataset.align));
        } else if (hasText(e)) e.al = b.dataset.align;
      });
      if (wasEditing) startEditing(wasEditing, cellPos);
    } else if (b.dataset.panel) togglePanel(b.dataset.panel);
  });
  $('btn-bullets').addEventListener('click', () => {
    const e = selEl();
    if (!e || !(hasText(e) || e.type === 'table')) return;
    if (!editingId) startEditing(e.id);
    document.execCommand('insertUnorderedList');
  });
  selFont.addEventListener('change', () => mutateSel((e) => (hasText(e) || e.type === 'table') && (e.font = selFont.value || null)));
  selSize.addEventListener('change', () => mutateSel((e) => (hasText(e) || e.type === 'table') && (e.fs = +selSize.value)));

  P.colorButton($('btn-color'), {
    value: '#000000', allowNone: true, noneLabel: 'Themakleur',
    onPick: (c) => {
      if (editingId && c !== 'none') return document.execCommand('foreColor', false, c);
      mutateSel((e) => (hasText(e) || e.type === 'table') && (e.color = c === 'none' ? null : c));
    },
  });
  P.colorButton($('btn-fill'), {
    value: '#5b4bdb', allowNone: true, noneLabel: 'Geen opvulling',
    onPick: (c) => mutateSel((e) => {
      if (e.type === 'text') e.fill = c === 'none' ? null : c;
      else if (e.type === 'shape' && !isLine(e)) e.fill = c;
      else if (e.type === 'table') {
        const cells = tableCell && e.cells[tableCell.r] && e.cells[tableCell.r][tableCell.c] ? [e.cells[tableCell.r][tableCell.c]] : e.cells.flat();
        cells.forEach((cell) => {
          if (c === 'none') delete cell.fill;
          else cell.fill = c;
        });
      }
    }),
  });
  P.colorButton($('btn-stroke'), {
    value: 'none', allowNone: true, noneLabel: 'Geen rand',
    onPick: (c) => mutateSel((e) => {
      if (e.type !== 'shape') return;
      if (isLine(e) && c === 'none') delete e.stroke;
      else e.stroke = c === 'none' ? null : c;
    }),
  });
  P.colorButton($('btn-bg'), {
    value: 'none', allowNone: true, noneLabel: 'Themakleur',
    onPick: (c) => change(() => (curSlide().bg = c === 'none' ? null : c)),
  });

  /* ---------- Schikken ---------- */
  function reorder(how) {
    const list = selEls();
    if (!list.length) return;
    change(() => {
      const els = curSlide().els;
      const ids = new Set(list.map((e) => e.id));
      if (how === 'front' || how === 'back') {
        const rest = els.filter((e) => !ids.has(e.id));
        const picked = els.filter((e) => ids.has(e.id));
        curSlide().els = how === 'front' ? [...rest, ...picked] : [...picked, ...rest];
      } else if (how === 'up') {
        for (let i = els.length - 2; i >= 0; i--) if (ids.has(els[i].id) && !ids.has(els[i + 1].id)) [els[i], els[i + 1]] = [els[i + 1], els[i]];
      } else {
        for (let i = 1; i < els.length; i++) if (ids.has(els[i].id) && !ids.has(els[i - 1].id)) [els[i], els[i - 1]] = [els[i - 1], els[i]];
      }
    });
  }
  function alignSel(mode) {
    const list = selEls();
    if (!list.length) return;
    change(() => D.align(list, mode, W, H).forEach((p, i) => Object.assign(list[i], p)));
  }
  function distributeSel(axis) {
    const list = selEls();
    if (list.length < 3) return P.toast('Selecteer minstens drie elementen om te verdelen.');
    change(() => D.distribute(list, axis).forEach((p, i) => Object.assign(list[i], p)));
  }
  function groupSel() {
    const list = selEls();
    if (list.length < 2) return P.toast('Selecteer minstens twee elementen om te groeperen (Shift+klik).');
    const g = P.uid();
    change(() => list.forEach((e) => (e.group = g)));
  }
  function ungroupSel() {
    const list = selEls().filter((e) => e.group);
    if (list.length) change(() => list.forEach((e) => delete e.group));
  }
  const arrangeMenu = () => {
    const n = selEls().length;
    const grouped = selEls().some((e) => e.group);
    return [
      { label: 'Naar voorgrond', icon: 'front', disabled: !n, action: () => reorder('front') },
      { label: 'Eén laag naar voren', disabled: !n, action: () => reorder('up') },
      { label: 'Eén laag naar achteren', disabled: !n, action: () => reorder('down') },
      { label: 'Naar achtergrond', icon: 'back', disabled: !n, action: () => reorder('back') },
      '-',
      { head: n > 1 ? 'Uitlijnen op elkaar' : 'Uitlijnen op de dia' },
      { label: 'Links', icon: 'alignLeft', disabled: !n, action: () => alignSel('left') },
      { label: 'Horizontaal centreren', icon: 'alignCenter', disabled: !n, action: () => alignSel('center') },
      { label: 'Rechts', icon: 'alignRight', disabled: !n, action: () => alignSel('right') },
      { label: 'Boven', disabled: !n, action: () => alignSel('top') },
      { label: 'Verticaal centreren', disabled: !n, action: () => alignSel('middle') },
      { label: 'Onder', disabled: !n, action: () => alignSel('bottom') },
      '-',
      { label: 'Horizontaal verdelen', disabled: n < 3, action: () => distributeSel('h') },
      { label: 'Verticaal verdelen', disabled: n < 3, action: () => distributeSel('v') },
      '-',
      { label: 'Groeperen', icon: 'group', kbd: 'Ctrl+G', disabled: n < 2, action: groupSel },
      { label: 'Groep opheffen', kbd: 'Ctrl+Shift+G', disabled: !grouped, action: ungroupSel },
    ];
  };
  P.attachMenu($('btn-arrange'), arrangeMenu);

  function duplicateEl() {
    const list = selEls();
    if (!list.length) return;
    const copies = JSON.parse(JSON.stringify(list));
    const map = reId(copies);
    for (const c of copies) {
      c.x = Math.min(W - 20, c.x + 18);
      c.y = Math.min(H - 20, c.y + 18);
    }
    change(() => {
      curSlide().els.push(...copies);
      sel = copies.map((c) => c.id);
    });
    return map;
  }
  function deleteEl() {
    const ids = new Set(sel);
    if (!ids.size) return;
    change(() => {
      const s = curSlide();
      s.els = s.els.filter((e) => !ids.has(e.id));
      if (s.anims) {
        s.anims = s.anims.filter((a) => !ids.has(a.el));
        if (!s.anims.length) delete s.anims;
      }
      sel = [];
    });
  }
  $('btn-dup').addEventListener('click', duplicateEl);
  $('btn-del').addEventListener('click', deleteEl);
  $('btn-undo').addEventListener('click', undo);
  $('btn-redo').addEventListener('click', redo);

  $('btn-theme').addEventListener('mousedown', (e) => e.preventDefault());
  $('btn-theme').addEventListener('click', (ev) => {
    ev.stopPropagation();
    const grid = el('div', { class: 'theme-grid' });
    for (const key in THEMES) {
      const th = THEMES[key];
      const card = el('button', { type: 'button', class: 'theme-card' + (key === data.theme ? ' on' : ''), 'aria-label': 'Thema ' + th.name },
        el('div', { class: 'swatch-slide', style: { background: th.bg, color: th.fg, fontFamily: th.title } }, 'Aa', el('i', { style: { background: th.accent } })),
        el('span', { class: 'name', text: th.name })
      );
      card.addEventListener('click', () => {
        P.closeMenu();
        changeAll(() => (data.theme = key));
      });
      grid.append(card);
    }
    const menu = el('div', { class: 'menu' }, grid);
    const r = $('btn-theme').getBoundingClientRect();
    P.showMenu(menu, r.left, r.bottom + 4, $('btn-theme'));
  });

  /* ---------- Zijpaneel: opmaak, overgang en animaties ---------- */
  function togglePanel(key) {
    panel = panel === key ? null : key;
    side.hidden = !panel;
    animSel = null;
    if (panel) renderPanel();
    fit();
    showSelection();
  }
  const row = (label, ...controls) => el('label', { class: 'sd-row' }, el('span', { class: 'sd-label', text: label }), ...controls);
  const numField = (value, opts, onChange) => {
    const inp = el('input', { type: 'number', value: String(value), min: opts.min, max: opts.max, step: opts.step || 1, 'aria-label': opts.label || null });
    inp.addEventListener('change', () => {
      const v = P.clamp(Number(String(inp.value).replace(',', '.')), opts.min == null ? -1e6 : opts.min, opts.max == null ? 1e6 : opts.max);
      if (Number.isFinite(v)) onChange(v);
    });
    return inp;
  };
  const pick = (options, value, onChange) => {
    const s = el('select', null, options.map(([v, label]) => el('option', { value: v, text: label, selected: v === value })));
    s.addEventListener('change', () => onChange(s.value));
    return s;
  };
  const check = (label, checked, onChange) => {
    const inp = el('input', { type: 'checkbox', checked: !!checked });
    inp.addEventListener('change', () => onChange(inp.checked));
    return el('label', { class: 'sd-check' }, inp, label);
  };
  const sdBtn = (label, icon, onClick, opts) => {
    const b = el('button', { type: 'button', class: 'btn sd-btn' + (opts && opts.on ? ' on' : ''), disabled: opts && opts.disabled, title: (opts && opts.title) || null });
    if (icon) b.insertAdjacentHTML('beforeend', P.icon(icon));
    b.append(label);
    b.addEventListener('click', onClick);
    return b;
  };
  const head = (text) => el('h3', { class: 'sd-head', text });

  /* Tab in het paneel: eerst de wijziging van het veld doorvoeren (het paneel wordt dan opnieuw
     opgebouwd), daarna door naar het veld dat aan de beurt is. */
  const panelFields = () => [...side.querySelectorAll('.sd-body input, .sd-body select, .sd-body button')];
  side.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Tab' || ev.ctrlKey || ev.altKey || ev.metaKey) return;
    const dir = ev.shiftKey ? -1 : 1;
    const from = panelFields().indexOf(ev.target);
    const next = (list) => {
      let i = from + dir;
      while (list[i] && list[i].disabled) i += dir;
      return list[i] || null;
    };
    if (from < 0 || !next(panelFields())) return;
    ev.preventDefault();
    ev.target.blur();
    const to = next(panelFields());
    if (!to) return;
    to.focus({ preventScroll: true });
    if (to.tagName === 'INPUT' && /^(text|number)$/.test(to.type)) to.select();
  });
  function renderPanel() {
    const keepScroll = side.querySelector('.sd-body') ? side.querySelector('.sd-body').scrollTop : 0;
    /* Het paneel wordt opnieuw opgebouwd; onthoud welk veld de focus had, zodat het toetsenbord bruikbaar blijft. */
    const focused = side.dataset.panel === panel && side.contains(document.activeElement) ? panelFields().indexOf(document.activeElement) : -1;
    side.dataset.panel = panel;
    side.textContent = '';
    const tabs = el('div', { class: 'sd-tabs', role: 'tablist' });
    for (const [key, label] of [['format', 'Opmaak'], ['slide', 'Dia'], ['anim', 'Animaties']]) {
      tabs.append(el('button', {
        type: 'button', role: 'tab', class: 'sd-tab' + (panel === key ? ' on' : ''), 'aria-selected': String(panel === key), text: label,
        onclick: () => {
          if (panel !== key) togglePanel(key);
        },
      }));
    }
    tabs.append(el('button', { type: 'button', class: 'sd-close', title: 'Paneel sluiten', 'aria-label': 'Paneel sluiten', html: P.icon('x'), onclick: () => togglePanel(panel) }));
    const body = el('div', { class: 'sd-body' });
    if (panel === 'format') panelFormat(body);
    else if (panel === 'slide') panelSlide(body);
    else panelAnim(body);
    side.append(tabs, body);
    body.scrollTop = keepScroll;
    const again = focused >= 0 ? panelFields()[focused] : null;
    if (again && !again.disabled) again.focus({ preventScroll: true });
  }

  function panelFormat(body) {
    const list = selEls();
    const e = selEl();
    if (!list.length) {
      body.append(el('p', { class: 'sd-empty', text: 'Selecteer een element op de dia om de opmaak te wijzigen. Met Shift+klik selecteer je er meerdere.' }));
      return;
    }
    if (!e) body.append(el('p', { class: 'sd-note', text: list.length + ' elementen geselecteerd' }));
    const set = (fn) => mutateSel(fn);
    if (e) {
      body.append(head('Positie en grootte'),
        el('div', { class: 'sd-grid' },
          row('X', numField(e.x, { min: -2000, max: 4000, label: 'X-positie' }, (v) => set((x) => (x.x = Math.round(v))))),
          row('Y', numField(e.y, { min: -2000, max: 4000, label: 'Y-positie' }, (v) => set((x) => (x.y = Math.round(v))))),
          row('Breedte', numField(e.w, { min: isLine(e) ? 0 : 2, max: 4000, label: 'Breedte' }, (v) => set((x) => (x.w = Math.round(v))))),
          row('Hoogte', numField(e.h, { min: isLine(e) ? 0 : 2, max: 4000, label: 'Hoogte' }, (v) => set((x) => (x.h = Math.round(v)))))));
      if (!isLine(e)) {
        body.append(row('Draaiing (°)', numField(e.rot || 0, { min: -360, max: 360, label: 'Draaiing in graden' }, (v) => set((x) => {
          const r = ((Math.round(v) % 360) + 360) % 360;
          if (r) x.rot = r;
          else delete x.rot;
        }))));
      }
    }
    body.append(head('Weergave'));
    const first = list[0];
    const opInput = el('input', { type: 'range', min: '0', max: '95', step: '5', value: String(Math.round((1 - (first.op == null ? 1 : first.op)) * 100)), 'aria-label': 'Doorzichtigheid' });
    const opOut = el('output', { text: opInput.value + '%' });
    opInput.addEventListener('input', () => {
      opOut.textContent = opInput.value + '%';
      for (const x of selEls()) {
        const n = nodeOf(x.id);
        if (n) n.style.opacity = String(1 - opInput.value / 100);
      }
    });
    opInput.addEventListener('change', () => set((x) => {
      const op = 1 - opInput.value / 100;
      if (op >= 0.999) delete x.op;
      else x.op = Math.round(op * 100) / 100;
    }));
    body.append(row('Doorzichtigheid', opInput, opOut),
      check('Schaduw', list.every((x) => x.shadow), (v) => set((x) => {
        if (v) x.shadow = true;
        else delete x.shadow;
      })));

    const shapes = list.filter((x) => x.type === 'shape');
    if (shapes.length) {
      const s0 = shapes[0];
      body.append(head(shapes.every(isLine) ? 'Lijn' : 'Rand'),
        row('Dikte', numField(s0.sw || 3, { min: 1, max: 40, label: 'Lijndikte' }, (v) => set((x) => x.type === 'shape' && (x.sw = v)))),
        row('Stijl', pick([['solid', 'Doorgetrokken'], ['dash', 'Streepjes'], ['dot', 'Stippen']], s0.dash || 'solid', (v) => set((x) => {
          if (x.type !== 'shape') return;
          if (v === 'solid') delete x.dash;
          else x.dash = v;
        }))));
      if (shapes.some(isLine)) {
        body.append(row('Pijlpunten', pick([['none', 'Geen'], ['end', 'Aan het einde'], ['start', 'Aan het begin'], ['both', 'Aan beide kanten']], shapes.find(isLine).heads || 'none', (v) => set((x) => isLine(x) && (x.heads = v)))));
      }
      if (shapes.some((x) => !isLine(x) && !safeColor(x.stroke))) body.append(el('p', { class: 'sd-note', text: 'Kies een randkleur in de werkbalk om de rand te zien.' }));
    }
    if (list.some(hasText)) {
      const t0 = list.find(hasText);
      body.append(head('Tekst'),
        row('Verticaal', pick([['top', 'Boven'], ['middle', 'Midden'], ['bottom', 'Onder']], t0.va || textDefaults(t0).va, (v) => set((x) => hasText(x) && (x.va = v)))));
    }
    if (e && e.type === 'image') {
      body.append(head('Afbeelding'),
        el('div', { class: 'sd-btns' },
          sdBtn(cropId === e.id ? 'Klaar met bijsnijden' : 'Bijsnijden', 'crop', () => toggleCrop(e.id), { on: cropId === e.id }),
          sdBtn('Bijsnijden herstellen', null, () => {
            cropId = null;
            set((x) => {
              const full = D.fullRect(x);
              Object.assign(x, { x: Math.round(full.x), y: Math.round(full.y), w: Math.round(full.w), h: Math.round(full.h) });
              delete x.crop;
            });
          }, { disabled: !D.isCropped(e) }),
          sdBtn('Afbeelding vervangen…', 'image', async () => {
            const f = await P.pickFile('image/*');
            if (!f) return;
            try {
              const img = await P.readImage(f, 1600);
              set((x) => {
                x.src = img.src;
                delete x.crop;
                x.h = Math.round((x.w * img.h) / img.w);
              });
            } catch (err) {
              P.toast(err.message);
            }
          })));
    }
    if (e && e.type === 'table') {
      const pos = tableCell || { r: e.cells.length - 1, c: e.cw.length - 1 };
      const op = (fn) => () => {
        const keep = tableCell;
        set((x) => {
          fn(x);
          const rows = x.cells.length;
          if (rows * 30 > x.h) x.h = Math.min(H, rows * 34);
        });
        tableCell = keep && { r: Math.min(keep.r, e.cells.length - 1), c: Math.min(keep.c, e.cw.length - 1) };
        showSelection();
      };
      body.append(head('Tabel'),
        el('p', { class: 'sd-note', text: tableCell ? 'Actieve cel: rij ' + (pos.r + 1) + ', kolom ' + (pos.c + 1) + '. Dubbelklik op een cel om te typen.' : 'Klik op een cel om die te kiezen; dubbelklik om te typen.' }),
        el('div', { class: 'sd-btns two' },
          sdBtn('+ Rij erboven', null, op((x) => D.tableInsertRow(x, pos.r))),
          sdBtn('+ Rij eronder', null, op((x) => D.tableInsertRow(x, pos.r + 1))),
          sdBtn('+ Kolom links', null, op((x) => D.tableInsertCol(x, pos.c))),
          sdBtn('+ Kolom rechts', null, op((x) => D.tableInsertCol(x, pos.c + 1))),
          sdBtn('Rij verwijderen', null, op((x) => D.tableDeleteRow(x, pos.r)), { disabled: e.cells.length < 2 }),
          sdBtn('Kolom verwijderen', null, op((x) => D.tableDeleteCol(x, pos.c)), { disabled: e.cw.length < 2 })),
        sdBtn('Kolommen even breed', null, op((x) => (x.cw = x.cw.map(() => 1 / x.cw.length)))),
        check('Koprij', e.head, (v) => set((x) => (x.head = v))),
        check('Gestreepte rijen', e.band, (v) => set((x) => (x.band = v))));
    }
    if (e && e.type === 'chart') {
      body.append(head('Grafiek'),
        row('Soort', pick(D.CHART_KINDS, e.kind, (v) => set((x) => (x.kind = v)))),
        check('Legenda', e.legend !== false, (v) => set((x) => (x.legend = v))),
        check('Waarden tonen', e.labels, (v) => set((x) => (x.labels = v))),
        sdBtn('Gegevens bewerken…', 'table', () => editChart(e.id)));
    }
  }

  function panelSlide(body) {
    const s = curSlide();
    const t = s.trans || { type: 'none', dur: 0.6 };
    const setTrans = (patch) => change(() => {
      const next = D.fixTransition({ ...t, ...patch });
      if (next) s.trans = next;
      else delete s.trans;
      renderThumbs();
    });
    body.append(head('Overgang naar deze dia'),
      row('Effect', pick(D.TRANSITIONS, t.type, (v) => {
        setTrans({ type: v });
        previewTransition();
      })));
    if (t.type === 'push' || t.type === 'wipe') body.append(row('Richting', pick(D.TRANS_DIRS, t.dir || 'left', (v) => setTrans({ dir: v }))));
    if (t.type !== 'none') body.append(row('Duur (s)', numField(t.dur, { min: 0.1, max: 5, step: 0.1, label: 'Duur van de overgang in seconden' }, (v) => setTrans({ dur: v }))));
    body.append(el('div', { class: 'sd-btns' },
      sdBtn('Voorbeeld', 'play', previewTransition, { disabled: t.type === 'none' }),
      sdBtn('Toepassen op alle dia’s', null, () => {
        changeAll(() => data.slides.forEach((x) => {
          if (s.trans) x.trans = { ...s.trans };
          else delete x.trans;
        }));
        P.toast(s.trans ? 'Overgang toegepast op alle dia’s' : 'Overgang van alle dia’s verwijderd');
      })));

    body.append(head('Deze dia'),
      row('Indeling', pick([['', 'Kies een indeling…'], ...Object.keys(LAYOUTS).map((k) => [k, LAYOUTS[k].label])], '', (v) => v && applyLayout(v))),
      check('Verbergen in de presentatie', s.hidden, () => toggleHidden(cur)));

    const f = data.footer || { text: '', num: false, skipTitle: true };
    const setFooter = (patch) => changeAll(() => {
      const next = { ...f, ...patch };
      if (next.text || next.num) data.footer = next;
      else delete data.footer;
    });
    const foot = el('input', { type: 'text', value: f.text, placeholder: 'Bijvoorbeeld de naam van je organisatie', 'aria-label': 'Voettekst', maxlength: '200' });
    foot.addEventListener('change', () => setFooter({ text: foot.value.trim() }));
    body.append(head('Alle dia’s'),
      row('Voettekst', foot),
      check('Dianummers tonen', f.num, (v) => setFooter({ num: v })),
      check('Niet op titeldia’s', f.skipTitle !== false, (v) => setFooter({ skipTitle: v })),
      row('Formaat', pick([['16:9', 'Breedbeeld (16:9)'], ['4:3', 'Standaard (4:3)']], data.size || '16:9', setDeckSize)));
  }

  function setDeckSize(size) {
    const from = W;
    const to = D.widthOf(size);
    if (from === to) return;
    changeAll(() => {
      if (size === '4:3') data.size = size;
      else delete data.size;
      for (const s of data.slides) fitW(s.els, from, to);
      setSize();
    });
    fit();
  }

  /* --- Animaties --- */
  const effectName = (a) => {
    const fx = D.EFFECTS.find((x) => x[0] === a.fx) || D.EFFECTS[0];
    return (a.kind === 'out' ? 'Uitgang: ' : 'Ingang: ') + fx[a.kind === 'out' ? 2 : 1].toLowerCase();
  };
  function elLabel(e) {
    if (!e) return 'Verwijderd element';
    const text = (s) => (s.length > 26 ? s.slice(0, 25) + '…' : s);
    if (e.type === 'text') return plain(e.html) ? text(plain(e.html)) : e.role === 'title' ? 'Titel' : 'Tekstvak';
    if (e.type === 'shape') return plain(e.html) ? text(plain(e.html)) : isLine(e) ? 'Lijn' : (D.SHAPES.find((x) => x[0] === e.shape) || ['', 'Vorm'])[1];
    if (e.type === 'image') return 'Afbeelding';
    if (e.type === 'table') return 'Tabel';
    return e.title ? text('Grafiek: ' + e.title) : 'Grafiek';
  }
  function addAnim(kind, fx) {
    const list = selEls();
    if (!list.length) return P.toast('Selecteer eerst het element dat je wilt animeren.');
    change(() => {
      const s = curSlide();
      s.anims = s.anims || [];
      list.forEach((e, i) => {
        const a = { id: P.uid(), el: e.id, kind, fx, start: i ? 'with' : 'click', delay: 0, dur: 0.5 };
        if (fx === 'fly') a.dir = 'left';
        s.anims.push(a);
        animSel = a.id;
      });
    });
    renderThumbs();
  }
  function editAnims(fn) {
    change(() => {
      const s = curSlide();
      s.anims = s.anims || [];
      fn(s.anims);
      if (!s.anims.length) delete s.anims;
    });
    renderThumbs();
  }
  let animDrag = null;
  function panelAnim(body) {
    const s = curSlide();
    const anims = s.anims || [];
    const add = sdBtn('Animatie toevoegen', 'plus', () => {}, { disabled: !sel.length });
    add.classList.add('primary');
    P.attachMenu(add, () => [
      { head: 'Ingang' },
      ...D.EFFECTS.map((fx) => ({ label: fx[1], action: () => addAnim('in', fx[0]) })),
      '-',
      { head: 'Uitgang' },
      ...D.EFFECTS.map((fx) => ({ label: fx[2], action: () => addAnim('out', fx[0]) })),
    ]);
    body.append(el('div', { class: 'sd-btns' }, add, sdBtn('Voorbeeld afspelen', 'play', previewAnims, { disabled: !anims.length })));
    if (!sel.length) body.append(el('p', { class: 'sd-note', text: 'Selecteer een element op de dia om er een animatie aan te geven.' }));
    if (!anims.length) {
      body.append(el('p', { class: 'sd-empty', text: 'Deze dia heeft nog geen animaties. Animaties spelen tijdens de presentatie in de volgorde van deze lijst.' }));
      return;
    }
    const list = el('div', { class: 'anim-list', role: 'list' });
    let click = 0;
    anims.forEach((a, i) => {
      if (a.start === 'click') click++;
      const open = animSel === a.id;
      const item = el('div', { class: 'anim-item' + (open ? ' open' : '') + (sel.includes(a.el) ? ' of-sel' : ''), role: 'listitem', draggable: 'true', 'data-id': a.id });
      const headRow = el('button', { type: 'button', class: 'anim-head', 'aria-expanded': String(open) },
        el('span', { class: 'anim-n' + (a.kind === 'out' ? ' out' : ''), text: i + 1 }),
        el('span', { class: 'anim-what' }, el('b', { text: elLabel(findEl(a.el)) }), el('small', { text: effectName(a) + ' · ' + (a.start === 'click' ? 'klik ' + click : D.STARTS.find((x) => x[0] === a.start)[1].toLowerCase()) })));
      headRow.addEventListener('click', () => {
        animSel = open ? null : a.id;
        if (!open && findEl(a.el)) sel = [a.el];
        showSelection();
      });
      item.append(headRow);
      if (open) {
        const upd = (patch) => editAnims((arr) => Object.assign(arr.find((x) => x.id === a.id), patch));
        const fxList = D.EFFECTS.map((fx) => [fx[0], fx[a.kind === 'out' ? 2 : 1]]);
        const det = el('div', { class: 'anim-detail' },
          row('Soort', pick([['in', 'Ingang'], ['out', 'Uitgang']], a.kind, (v) => upd({ kind: v }))),
          row('Effect', pick(fxList, a.fx, (v) => upd(v === 'fly' ? { fx: v, dir: a.dir || 'left' } : { fx: v }))),
          a.fx === 'fly' ? row('Richting', pick(D.FLY_DIRS.map((d) => [d[0], d[a.kind === 'out' ? 2 : 1]]), a.dir || 'left', (v) => upd({ dir: v }))) : null,
          row('Start', pick(D.STARTS, a.start, (v) => upd({ start: v }))),
          a.fx !== 'appear' ? row('Duur (s)', numField(a.dur, { min: 0.1, max: 10, step: 0.1, label: 'Duur in seconden' }, (v) => upd({ dur: v }))) : null,
          row('Vertraging (s)', numField(a.delay, { min: 0, max: 30, step: 0.1, label: 'Vertraging in seconden' }, (v) => upd({ delay: v }))),
          el('div', { class: 'sd-btns three' },
            sdBtn('Eerder', 'arrowUp', () => editAnims((arr) => arr.splice(i - 1, 0, arr.splice(i, 1)[0])), { disabled: i === 0 }),
            sdBtn('Later', 'arrowDown', () => editAnims((arr) => arr.splice(i + 1, 0, arr.splice(i, 1)[0])), { disabled: i === anims.length - 1 }),
            sdBtn('Verwijderen', null, () => {
              animSel = null;
              editAnims((arr) => arr.splice(i, 1));
            })));
        item.append(det);
      }
      item.addEventListener('dragstart', (ev) => {
        animDrag = i;
        ev.dataTransfer.effectAllowed = 'move';
        ev.dataTransfer.setData('text/plain', a.id);
      });
      item.addEventListener('dragover', (ev) => {
        if (animDrag == null) return;
        ev.preventDefault();
        const r = item.getBoundingClientRect();
        const after = ev.clientY > r.top + r.height / 2;
        item.classList.toggle('drop-before', !after);
        item.classList.toggle('drop-after', after);
      });
      item.addEventListener('dragleave', () => item.classList.remove('drop-before', 'drop-after'));
      item.addEventListener('drop', (ev) => {
        ev.preventDefault();
        if (animDrag == null) return;
        let to = item.classList.contains('drop-after') ? i + 1 : i;
        const from = animDrag;
        animDrag = null;
        if (from < to) to--;
        if (from !== to) editAnims((arr) => arr.splice(to, 0, arr.splice(from, 1)[0]));
      });
      item.addEventListener('dragend', () => (animDrag = null));
      list.append(item);
    });
    body.append(list, el('p', { class: 'sd-note', text: 'Sleep een animatie om de volgorde te wijzigen.' }));
  }

  /* --- Voorbeelden op het werkvlak --- */
  let preview = null;
  function stopPreview() {
    if (!preview) return;
    const p = preview;
    preview = null;
    p.cancelled = true;
    if (p.trans) p.trans.finish();
    if (p.player) p.player.finish();
    clearTimeout(p.timer);
    p.box.remove();
  }
  function startPreview() {
    stopPreview();
    if (editingId) stopEditing();
    const v = makeView();
    v.style.transform = 'scale(' + scale + ')';
    const box = el('div', { class: 'stage-preview' }, v);
    stage.append(box);
    preview = { box, view: v };
    return preview;
  }
  function previewTransition() {
    const s = curSlide();
    if (!s.trans) return;
    const p = startPreview();
    const oldNode = cur > 0 ? renderSlide(data.slides[cur - 1], false) : el('div', { class: 'slide', style: { background: '#000' } });
    const newNode = renderSlide(s, false);
    p.view.append(oldNode, newNode);
    p.trans = runTransition(oldNode, newNode, s.trans);
    p.trans.done.then(() => {
      if (preview === p) p.timer = setTimeout(stopPreview, 250);
    });
  }
  async function previewAnims() {
    const s = curSlide();
    if (!s.anims) return;
    const p = startPreview();
    const node = renderSlide(s, false);
    p.view.append(node);
    const player = (p.player = makePlayer(node, s));
    const wait = (ms) => new Promise((r) => (p.timer = setTimeout(r, ms)));
    player.apply(-1);
    await wait(250);
    if (p.cancelled) return;
    await player.play(player.plan.auto, 0);
    for (let i = 0; i < player.plan.steps.length; i++) {
      if (p.cancelled) return;
      await wait(350);
      if (p.cancelled) return;
      await player.play(player.plan.steps[i], i + 1);
    }
    if (p.cancelled) return;
    await wait(700);
    if (preview === p) stopPreview();
  }
  stage.addEventListener('mousedown', stopPreview, true);

  /* ---------- Diasorteerder ---------- */
  function setView(v) {
    if (editingId) stopEditing();
    stopPreview();
    view = v;
    document.body.classList.toggle('sorting', v === 'sorter');
    $('main').hidden = v === 'sorter';
    sorter.hidden = v !== 'sorter';
    $('btn-sorter').classList.toggle('on', v === 'sorter');
    $('btn-sorter').setAttribute('aria-pressed', String(v === 'sorter'));
    if (v === 'sorter') {
      sel = [];
      renderSorter();
      sorter.focus({ preventScroll: true });
    } else {
      fit();
      renderAll();
      stageWrap.focus({ preventScroll: true });
    }
  }
  function renderSorter() {
    sorter.textContent = '';
    const grid = el('div', { class: 'sorter-grid' });
    data.slides.forEach((s, i) => {
      const item = el('div', {
        class: 'sorter-item' + (i === cur ? ' on' : '') + (s.hidden ? ' is-hidden' : ''), draggable: 'true', tabindex: '0', role: 'button',
        'aria-label': 'Dia ' + (i + 1) + (s.hidden ? ' (verborgen)' : ''), 'data-i': i,
      }, thumbFrame(s, 232), el('div', { class: 'sorter-cap' }, el('span', { class: 'sorter-n', text: i + 1 }), el('span', { class: 'sorter-title', text: slideTitle(s) }), slideMarks(s)));
      item.addEventListener('click', () => {
        cur = i;
        sorter.querySelectorAll('.sorter-item').forEach((n) => n.classList.toggle('on', +n.dataset.i === i));
      });
      item.addEventListener('dblclick', () => {
        cur = i;
        setView('normal');
      });
      item.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        cur = i;
        renderSorter();
        P.showMenu(slideMenu(i), e.clientX, e.clientY);
      });
      dragSort(item, i, 'x');
      grid.append(item);
    });
    sorter.append(
      el('div', { class: 'sorter-head' }, el('h2', { text: 'Diasorteerder' }),
        el('span', { text: 'Sleep dia’s om de volgorde te wijzigen. Dubbelklik om een dia te bewerken.' }),
        el('span', { class: 'spacer' }),
        el('button', { type: 'button', class: 'btn', text: 'Terug naar bewerken', onclick: () => setView('normal') })),
      grid);
  }
  const slideTitle = (s) => {
    const t = s.els.find((e) => e.type === 'text' && e.role === 'title' && plain(e.html)) || s.els.find((e) => e.type === 'text' && plain(e.html));
    return t ? plain(t.html) : 'Zonder titel';
  };
  $('btn-sorter').addEventListener('click', () => setView(view === 'sorter' ? 'normal' : 'sorter'));
  sorter.addEventListener('keydown', (ev) => {
    if (document.querySelector('dialog[open]')) return;
    const cols = Math.max(1, Math.floor((sorter.clientWidth - 32) / 256));
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[ev.key];
    if (step) {
      ev.preventDefault();
      cur = P.clamp(cur + step, 0, data.slides.length - 1);
      renderSorter();
      const n = sorter.querySelector('.sorter-item.on');
      if (n) n.focus();
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      setView('normal');
    } else if (ev.key === 'Delete' || ev.key === 'Backspace') {
      ev.preventDefault();
      deleteSlide(cur);
    } else if (ev.key === 'Escape') setView('normal');
  });

  /* ---------- Toetsenbord en klembord ---------- */
  const typingTarget = (t) => /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable;
  const textTarget = (t) => t.isContentEditable || t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !/^(checkbox|radio|range|button)$/.test(t.type));

  document.addEventListener('keydown', (ev) => {
    if (presenting) return presentKey(ev);
    if (document.querySelector('dialog[open]')) return;
    const mod = ev.ctrlKey || ev.metaKey;
    const k = ev.key.toLowerCase();
    if (mod && k === 's') {
      ev.preventDefault();
      common.save(ev.shiftKey);
      return;
    }
    if (ev.key === 'F5') {
      ev.preventDefault();
      return startPresent(ev.shiftKey ? cur : 0);
    }
    if (preview && ev.key === 'Escape') return stopPreview();
    if (editingId) {
      if (ev.key === 'Escape') {
        stopEditing();
        stageWrap.focus({ preventScroll: true });
      } else if (ev.key === 'Tab') {
        ev.preventDefault();
        if (editCell) moveCell(ev.shiftKey ? -1 : 1);
        else document.execCommand(ev.shiftKey ? 'outdent' : 'indent');
      }
      return;
    }
    if (view === 'sorter') {
      if (mod && k === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); } else if (mod && k === 'y') { ev.preventDefault(); redo(); } else if (mod && k === 'm') { ev.preventDefault(); addSlide('content'); }
      return;
    }
    if (typingTarget(ev.target) || ev.target.closest('.thumb, .menu, .side')) {
      /* Ongedaan maken werkt ook vanuit een keuzelijst of vinkje in het zijpaneel. */
      if (mod && (k === 'z' || k === 'y') && !textTarget(ev.target)) {
        ev.preventDefault();
        if (k === 'y' || ev.shiftKey) redo();
        else undo();
      }
      return;
    }
    const list = selEls();
    const e = selEl();
    if (mod) {
      if (k === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); }
      else if (k === 'y') { ev.preventDefault(); redo(); }
      else if (k === 'd' && list.length) { ev.preventDefault(); duplicateEl(); }
      else if (k === 'm') { ev.preventDefault(); addSlide('content'); }
      else if (k === 'a') { ev.preventDefault(); setSel(curSlide().els.map((x) => x.id)); }
      else if (k === 'g') { ev.preventDefault(); ev.shiftKey ? ungroupSel() : groupSel(); }
      else if (k === 'c' && list.length) { clip = JSON.stringify(list); }
      else if (k === 'x' && list.length) { clip = JSON.stringify(list); deleteEl(); }
      else if ((k === 'b' || k === 'i' || k === 'u') && e && hasText(e)) { ev.preventDefault(); toolbar.querySelector('[data-style="' + k + '"]').click(); }
      return;
    }
    const NUDGE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (NUDGE[ev.key]) {
      ev.preventDefault();
      if (list.length) {
        const step = ev.shiftKey ? 10 : 1;
        mutateSel((x) => {
          x.x += NUDGE[ev.key][0] * step;
          x.y += NUDGE[ev.key][1] * step;
        });
      } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') goTo(cur - 1);
      else goTo(cur + 1);
      return;
    }
    switch (ev.key) {
      case 'Delete':
      case 'Backspace': if (list.length) { ev.preventDefault(); deleteEl(); } break;
      case 'Escape':
        if (cropId) {
          cropId = null;
          renderStage();
        } else setSel([]);
        break;
      case 'PageDown': ev.preventDefault(); goTo(cur + 1); break;
      case 'PageUp': ev.preventDefault(); goTo(cur - 1); break;
      case 'Enter':
        if (cropId) {
          ev.preventDefault();
          cropId = null;
          renderStage();
        } else if (e && (hasText(e) || e.type === 'table')) {
          ev.preventDefault();
          startEditing(e.id);
        } else if (e && e.type === 'chart') {
          ev.preventDefault();
          editChart(e.id);
        }
        break;
      case 'Tab': {
        const els = curSlide().els;
        if (!els.length) break;
        ev.preventDefault();
        const i = e ? els.indexOf(e) : -1;
        setSel(withGroup(els[(i + (ev.shiftKey ? -1 : 1) + els.length) % els.length].id));
        break;
      }
      default:
        if (e && (hasText(e) || e.type === 'table') && ev.key.length === 1 && !ev.altKey) startEditing(e.id);
    }
  });

  /* Tab in een tabel: naar de volgende of vorige cel; na de laatste cel komt er een rij bij. */
  function moveCell(d) {
    const id = editingId;
    const pos = editCell;
    stopEditing();
    const e = findEl(id);
    if (!e) return;
    const cols = e.cw.length;
    let i = pos.r * cols + pos.c + d;
    if (i < 0) i = 0;
    if (i >= e.cells.length * cols) {
      change(() => {
        D.tableInsertRow(e, e.cells.length);
        if (e.cells.length * 30 > e.h) e.h = Math.min(H, e.cells.length * 34);
      });
    }
    startEditing(id, { r: Math.floor(i / cols), c: i % cols });
    document.execCommand('selectAll');
  }

  document.addEventListener('paste', (ev) => {
    if (presenting || editingId || view === 'sorter' || typingTarget(ev.target) || document.querySelector('dialog[open]')) return;
    const file = ev.clipboardData && [...ev.clipboardData.files].find((f) => f.type.startsWith('image/'));
    if (file) {
      ev.preventDefault();
      return addImageFile(file);
    }
    if (clip) {
      ev.preventDefault();
      const src = JSON.parse(clip);
      const copies = Array.isArray(src) ? src : [src];
      const clash = copies.some((c) => findEl(c.id) || curSlide().els.some((x) => x.x === c.x && x.y === c.y && x.type === c.type));
      reId(copies);
      if (clash) {
        for (const c of copies) {
          c.x = Math.min(W - 20, c.x + 18);
          c.y = Math.min(H - 20, c.y + 18);
        }
      }
      clip = JSON.stringify(copies);
      change(() => {
        curSlide().els.push(...JSON.parse(clip));
        sel = copies.map((c) => c.id);
      });
    }
  });
  stageWrap.addEventListener('dragover', (e) => e.preventDefault());
  stageWrap.addEventListener('drop', (e) => {
    e.preventDefault();
    const file = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'));
    if (file) addImageFile(file);
  });

  /* ---------- Presenteren ---------- */
  let presenting = null;
  let bc = null;
  function channel() {
    if (bc || typeof BroadcastChannel === 'undefined') return bc;
    bc = new BroadcastChannel(channelName(doc.id));
    bc.onmessage = (ev) => {
      const m = ev.data || {};
      if (!presenting) return;
      if (m.t === 'hello') postState();
      else if (m.t === 'cmd') presentCommand(m.cmd);
    };
    return bc;
  }
  const presentState = () => {
    const p = presenting;
    return { t: 'state', order: p.order, pos: p.pos, step: p.step, steps: p.player ? p.player.plan.steps.length : 0, rev: doc.updated };
  };
  function postState() {
    const p = presenting;
    if (!p) return;
    const st = presentState();
    if (bc) bc.postMessage(st);
    if (p.side) p.side.update(st);
    p.count.textContent = p.pos < p.order.length ? p.pos + 1 + ' / ' + p.order.length : '';
  }

  function layoutPresent() {
    const p = presenting;
    if (!p) return;
    const speaker = !!p.side;
    present.classList.toggle('speaker', speaker);
    const area = speaker
      ? { x: 24, y: 48, w: Math.max(200, innerWidth - 24 - 372), h: Math.max(120, innerHeight - 72) }
      : { x: 0, y: 0, w: innerWidth, h: innerHeight };
    const k = Math.min(area.w / W, area.h / H);
    Object.assign(p.view.style, { left: area.x + (area.w - W * k) / 2 + 'px', top: area.y + (area.h - H * k) / 2 + 'px', transform: 'scale(' + k + ')' });
  }

  /* Toont dia nummer pos van de presentatie. how: 'forward' speelt overgang en animaties,
     'final' toont de dia zoals die na alle animaties is (terugbladeren), 'jump' toont de beginstand. */
  function presentSlide(pos, how) {
    const p = presenting;
    if (p.trans) p.trans.finish();
    if (p.player) p.player.finish();
    p.trans = null;
    p.token = {};
    const token = p.token;
    p.pos = P.clamp(pos, 0, p.order.length);
    p.view.querySelectorAll('.present-end').forEach((n) => n.remove());
    if (p.pos >= p.order.length) {
      p.view.textContent = '';
      p.view.append(el('div', { class: 'present-end', text: 'Einde van de presentatie — klik of druk op Esc om af te sluiten' }));
      p.node = null;
      p.player = null;
      p.step = 0;
      return postState();
    }
    const s = data.slides[p.order[p.pos]];
    const node = renderSlide(s, false);
    const player = makePlayer(node, s);
    const old = p.node;
    p.node = node;
    p.player = player;
    const swap = () => {
      [...p.view.children].forEach((n) => n !== node && n.remove());
      if (!node.isConnected) p.view.append(node);
    };
    if (how === 'final') {
      p.step = player.plan.steps.length;
      player.apply(p.step);
      swap();
    } else if (how === 'jump' || !s.trans) {
      p.step = 0;
      swap();
      if (how === 'jump') player.apply(0);
      else {
        player.apply(-1);
        player.play(player.plan.auto, 0);
      }
    } else {
      /* De eerste dia komt op vanuit een zwart beeld. */
      const from = old && old.isConnected ? old : el('div', { class: 'slide', style: { background: '#000' } });
      p.step = 0;
      player.apply(-1);
      [...p.view.children].forEach((n) => n !== from && n.remove());
      if (!from.isConnected) p.view.append(from);
      p.view.append(node);
      p.trans = runTransition(from, node, s.trans);
      p.trans.done.then(() => {
        if (presenting !== p || p.token !== token) return;
        p.trans = null;
        swap();
        player.play(player.plan.auto, 0);
      });
    }
    postState();
  }

  function startPresent(from, opts) {
    if (editingId) stopEditing();
    stopPreview();
    if (view === 'sorter') setView('normal');
    touch.flush();
    const order = visibleOrder();
    let pos = order.findIndex((i) => i >= from);
    if (pos < 0) pos = 0;
    const v = makeView();
    const count = el('div', { class: 'present-count' });
    const dot = el('div', { class: 'laser-dot', hidden: true });
    const blank = el('div', { class: 'present-blank', hidden: true });
    const tool = (icon, title, fn, key) => {
      const b = el('button', { type: 'button', title, 'aria-label': title, 'data-key': key || null, html: P.icon(icon) });
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        fn();
      });
      return b;
    };
    const bar = el('div', { class: 'present-bar' },
      tool('chevronLeft', 'Vorige (←)', () => stepPresent(-1)),
      tool('chevronRight', 'Volgende (→)', () => stepPresent(1)),
      tool('laser', 'Laserpointer (L)', toggleLaser, 'laser'),
      tool('screen', 'Zwart scherm (B)', () => toggleBlank('b'), 'black'),
      tool('speaker', 'Sprekersweergave (S)', toggleSpeaker, 'speaker'),
      tool('x', 'Presentatie beëindigen (Esc)', stopPresent));
    bar.addEventListener('contextmenu', (ev) => ev.stopPropagation());
    present.textContent = '';
    present.className = 'present';
    present.append(v, blank, count, bar, dot);
    presenting = { order, pos, step: 0, view: v, count, dot, blank, bar, node: null, player: null, trans: null, side: null, popup: null, laser: false, idle: null, keepUntil: 0 };
    present.hidden = false;
    channel();
    if (opts && opts.speaker) openSpeaker();
    layoutPresent();
    presentSlide(pos, 'forward');
    wakeBar();
    if (present.requestFullscreen) present.requestFullscreen().catch(() => {});
  }
  /* Sprekersweergave: liefst in een eigen venster (voor een tweede scherm); lukt dat niet, dan naast de dia. */
  function openSpeaker() {
    const p = presenting;
    let win = null;
    /* Een nieuw venster haalt de browser soms uit volledig scherm; dat is geen reden om te stoppen. */
    p.keepUntil = Date.now() + 1500;
    /* In de Windows-app heeft een eigen venster alleen zin met een tweede scherm: de presentatie vult
       het ene scherm, de sprekersweergave komt op het andere. Met één scherm staat ze naast de dia. */
    const ownWindow = !P.desktop || !!(window.screen && window.screen.isExtended);
    try {
      if (ownWindow) win = window.open(location.pathname.split('/').pop() + '?presenter=' + doc.id, 'pillar-presenter-' + doc.id, 'popup,width=1100,height=680');
    } catch (e) {
      win = null;
    }
    if (win) {
      p.popup = win;
      return;
    }
    p.side = speakerPanel((cmd) => presentCommand(cmd));
    present.append(p.side.node);
    p.side.node.before(el('div', { class: 'sp-label sp-now', text: 'Nu op het scherm' }));
  }
  function toggleSpeaker() {
    const p = presenting;
    if (!p) return;
    if (p.side) {
      p.side.stop();
      p.side.node.remove();
      present.querySelectorAll('.sp-now').forEach((n) => n.remove());
      p.side = null;
    } else if (p.popup && !p.popup.closed) {
      p.popup.close();
      p.popup = null;
    } else openSpeaker();
    layoutPresent();
    postState();
  }
  function stopPresent() {
    if (!presenting) return;
    const p = presenting;
    const i = p.order[Math.min(p.pos, p.order.length - 1)];
    if (p.trans) p.trans.finish();
    if (p.player) p.player.finish();
    if (p.side) p.side.stop();
    clearTimeout(p.idle);
    presenting = null;
    if (bc) bc.postMessage({ t: 'end' });
    if (p.popup && !p.popup.closed) p.popup.close();
    present.hidden = true;
    present.textContent = '';
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    goTo(i);
  }
  function stepPresent(d) {
    const p = presenting;
    if (!p) return;
    if (!p.blank.hidden) return toggleBlank();
    if (p.trans) return p.trans.finish();
    if (p.player && p.player.busy) return p.player.finish();
    if (d > 0) {
      if (p.pos >= p.order.length) return stopPresent();
      const steps = p.player.plan.steps;
      if (p.step < steps.length) {
        p.player.play(steps[p.step], p.step + 1);
        p.step++;
        postState();
      } else presentSlide(p.pos + 1, 'forward');
    } else if (p.pos >= p.order.length) presentSlide(p.order.length - 1, 'final');
    else if (p.step > 0) {
      p.step--;
      p.player.apply(p.step);
      postState();
    } else if (p.pos > 0) presentSlide(p.pos - 1, 'final');
  }
  function toggleBlank(kind) {
    const p = presenting;
    const show = p.blank.hidden || (kind && p.blank.dataset.kind !== kind);
    p.blank.hidden = !show || !kind;
    p.blank.dataset.kind = kind || '';
    p.blank.style.background = kind === 'w' ? '#fff' : '#000';
  }
  function toggleLaser() {
    const p = presenting;
    p.laser = !p.laser;
    present.classList.toggle('laser', p.laser);
    p.dot.hidden = !p.laser;
    p.bar.querySelector('[data-key="laser"]').classList.toggle('on', p.laser);
  }
  function presentCommand(cmd) {
    const p = presenting;
    if (!p) return;
    if (cmd === 'next') stepPresent(1);
    else if (cmd === 'prev') stepPresent(-1);
    else if (cmd === 'home') presentSlide(0, 'jump');
    else if (cmd === 'last') presentSlide(p.order.length - 1, 'jump');
    else if (cmd === 'black') toggleBlank('b');
    else if (cmd === 'end') stopPresent();
  }
  function presentKey(ev) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    switch (ev.key) {
      case 'ArrowRight': case 'ArrowDown': case 'PageDown': case ' ': case 'Enter': case 'n': case 'N': ev.preventDefault(); stepPresent(1); break;
      case 'ArrowLeft': case 'ArrowUp': case 'PageUp': case 'Backspace': case 'p': case 'P': ev.preventDefault(); stepPresent(-1); break;
      case 'Home': ev.preventDefault(); presentSlide(0, 'jump'); break;
      case 'End': ev.preventDefault(); presentSlide(presenting.order.length - 1, 'jump'); break;
      case 'b': case 'B': case '.': toggleBlank('b'); break;
      case 'w': case 'W': toggleBlank('w'); break;
      case 'l': case 'L': toggleLaser(); break;
      case 's': case 'S': toggleSpeaker(); break;
      case 'f': case 'F':
        presenting.keepUntil = Date.now() + 1500;
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else if (present.requestFullscreen) present.requestFullscreen().catch(() => {});
        break;
      case 'Escape': ev.preventDefault(); stopPresent(); break;
    }
  }
  function wakeBar() {
    const p = presenting;
    if (!p) return;
    present.classList.remove('idle');
    clearTimeout(p.idle);
    p.idle = setTimeout(() => present.classList.add('idle'), 2600);
  }
  present.addEventListener('click', () => presenting && stepPresent(1));
  present.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (presenting) stepPresent(-1);
  });
  present.addEventListener('mousemove', (ev) => {
    const p = presenting;
    if (!p) return;
    wakeBar();
    if (p.laser) Object.assign(p.dot.style, { left: ev.clientX + 'px', top: ev.clientY + 'px' });
  });
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && presenting && Date.now() < presenting.keepUntil) return layoutPresent();
    if (!document.fullscreenElement && presenting) stopPresent();
    else if (presenting) layoutPresent();
  });
  window.addEventListener('resize', () => {
    if (presenting) layoutPresent();
    else if (view === 'normal') {
      fit();
      renderThumbs();
    }
  });
  new ResizeObserver(fit).observe(stageWrap);

  function showShortcuts() {
    const keys = [
      ['→, spatie, Enter, klik', 'Volgende animatie of dia'], ['←, Backspace, rechtermuisknop', 'Vorige'],
      ['Home / End', 'Eerste / laatste dia'], ['B of .', 'Zwart scherm'], ['W', 'Wit scherm'],
      ['L', 'Laserpointer aan of uit'], ['S', 'Sprekersweergave aan of uit'], ['F', 'Volledig scherm aan of uit'], ['Esc', 'Presentatie beëindigen'],
    ];
    P.dialog({
      title: 'Sneltoetsen tijdens het presenteren',
      content: el('table', { class: 'keys' }, keys.map(([k, what]) => el('tr', null, el('th', { text: k }), el('td', { text: what })))),
    });
  }

  /* ---------- Afdrukken en bestand ---------- */
  window.addEventListener('beforeprint', () => {
    if (editingId) stopEditing();
    const area = $('print-area');
    area.textContent = '';
    for (const i of visibleOrder()) area.append(el('div', { class: 'print-slide' }, renderSlide(data.slides[i], false)));
  });

  const common = P.fileMenuCommon(doc, () => {
    if (editingId) stopEditing();
    touch.flush();
    doc.data = data;
  });
  P.mountAppBar({
    type: 'slides', doc, onTitle: touch, file: common,
    menus: [
      {
        label: 'Bestand',
        items: () => [
          common.newDoc,
          common.openPillar,
          '-',
          common.savePillar,
          common.saveAs,
          /* Echte PowerPoint- en OpenDocument-bestanden komen van de omzetters (js/fmt-pptx.js en js/fmt-odp.js). */
          ...[['pptx', 'PowerPoint (.pptx)'], ['odp', 'OpenDocument (.odp)']].map(([id, name]) => ({
            label: P.exportVerb + ' als ' + name, icon: 'download',
            action: () => {
              if (editingId) stopEditing();
              touch.flush();
              doc.data = data;
              P.withFormats().then((F) => F.exportDoc(doc, id)).then(
                (out) => P.download(out.name, out.content),
                (e) => P.toast('Exporteren mislukt: ' + ((e && e.message) || 'onbekende fout') + '.', 7000)
              );
            },
          })),
          common.pdf,
          '-',
          { label: 'Afdrukken of opslaan als pdf', icon: 'print', kbd: 'Ctrl+P', action: () => window.print() },
          common.reveal,
          '-',
          common.toHub,
        ],
      },
      {
        label: 'Invoegen',
        items: () => [
          { label: 'Tekstvak', icon: 'text', action: () => $('btn-text').click() },
          { label: 'Afbeelding…', icon: 'image', action: () => $('btn-image').click() },
          { label: 'Tabel (3 × 3)', icon: 'table', action: () => addTable(3, 3) },
          '-',
          { head: 'Grafiek' },
          ...D.CHART_KINDS.map(([k, label]) => ({ label, icon: 'chart', action: () => addChart(k) })),
          '-',
          { head: 'Vorm of lijn' },
          { label: 'Rechthoek', action: () => addShape('rect') },
          { label: 'Ovaal', action: () => addShape('ellipse') },
          { label: 'Tekstballon', action: () => addShape('callout') },
          { label: 'Pijl', action: () => addShape('arrow') },
          { label: 'Lijn met pijlpunt', action: () => addShape('lineArrow') },
        ],
      },
      {
        label: 'Dia',
        items: () => [
          { head: 'Nieuwe dia' },
          ...Object.keys(LAYOUTS).map((k) => ({ label: LAYOUTS[k].label, action: () => addSlide(k) })),
          '-',
          { label: 'Dia dupliceren', icon: 'copy', action: () => duplicateSlide(cur) },
          { label: curSlide().hidden ? 'Dia weer tonen' : 'Dia verbergen', icon: curSlide().hidden ? 'eye' : 'eyeOff', action: () => toggleHidden(cur) },
          { label: 'Dia omhoog', icon: 'arrowUp', disabled: cur === 0, action: () => moveSlide(cur, cur - 1) },
          { label: 'Dia omlaag', icon: 'arrowDown', disabled: cur === data.slides.length - 1, action: () => moveSlide(cur, cur + 1) },
          { label: 'Dia verwijderen', icon: 'trash', danger: true, disabled: data.slides.length < 2, action: () => deleteSlide(cur) },
          '-',
          { label: 'Overgang, dianummers en voettekst…', icon: 'transition', action: () => panel !== 'slide' && togglePanel('slide') },
        ],
      },
      { label: 'Schikken', items: arrangeMenu },
      {
        label: 'Beeld',
        items: () => [
          { label: 'Normaal', icon: 'edit', checked: view === 'normal', action: () => setView('normal') },
          { label: 'Diasorteerder', icon: 'grid', checked: view === 'sorter', action: () => setView('sorter') },
          '-',
          { label: 'Paneel Opmaak', icon: 'sliders', checked: panel === 'format', action: () => { setView('normal'); togglePanel('format'); } },
          { label: 'Paneel Dia en overgang', icon: 'transition', checked: panel === 'slide', action: () => { setView('normal'); togglePanel('slide'); } },
          { label: 'Paneel Animaties', icon: 'sparkle', checked: panel === 'anim', action: () => { setView('normal'); togglePanel('anim'); } },
        ],
      },
      {
        label: 'Presenteren',
        items: [
          { label: 'Vanaf het begin', icon: 'play', kbd: 'F5', action: () => startPresent(0) },
          { label: 'Vanaf deze dia', icon: 'play', kbd: 'Shift+F5', action: () => startPresent(cur) },
          { label: 'Met sprekersweergave', icon: 'speaker', action: () => startPresent(0, { speaker: true }) },
          '-',
          { label: 'Sneltoetsen', icon: 'help', action: showShortcuts },
        ],
      },
    ],
    actions: [{ label: 'Presenteren', icon: 'play', primary: true, title: 'Presentatie starten (F5)', onClick: () => startPresent(0) }],
  });

  /* ---------- Start ---------- */
  P.hydrateIcons();
  renderAll();
  P.showStatus(doc, 'Nieuwe presentatie');
  stageWrap.focus({ preventScroll: true });
})();
