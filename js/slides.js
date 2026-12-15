/* Pillar Slides — presentaties */
(function () {
  'use strict';
  const P = Pillar;
  const el = P.el;
  const $ = (id) => document.getElementById(id);
  const W = 960;
  const H = 540;

  const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif';
  const FONTS = {
    arial: 'Arial, Helvetica, sans-serif', georgia: 'Georgia, serif', times: '"Times New Roman", Times, serif',
    verdana: 'Verdana, Geneva, sans-serif', trebuchet: '"Trebuchet MS", sans-serif', courier: '"Courier New", Courier, monospace',
  };
  const THEMES = {
    marmer: { name: 'Marmer', bg: '#f5f3ee', fg: '#24222b', accent: '#5b4bdb', title: SERIF, body: SANS },
    krijt: { name: 'Krijt', bg: '#ffffff', fg: '#16151a', accent: '#c8325e', title: SANS, body: SANS },
    zand: { name: 'Zand', bg: '#f3e7d3', fg: '#3a2a1a', accent: '#b4532a', title: SERIF, body: SERIF },
    nacht: { name: 'Nacht', bg: '#15172b', fg: '#f2f1f7', accent: '#f2b84b', title: SANS, body: SANS },
    bos: { name: 'Bos', bg: '#12372f', fg: '#f0f5ee', accent: '#9bd4a4', title: SERIF, body: SANS },
    oceaan: { name: 'Oceaan', bg: '#0b4f6c', fg: '#ffffff', accent: '#7fd6e8', title: SANS, body: SANS },
  };
  const SHAPES = [
    ['rect', 'Rechthoek'], ['round', 'Afgeronde rechthoek'], ['ellipse', 'Ovaal'], ['triangle', 'Driehoek'],
    ['diamond', 'Ruit'], ['arrow', 'Pijl'], ['star', 'Ster'], ['line', 'Lijn'],
  ];

  /* ---------- Elementen en indelingen ---------- */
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
        S({ x: 80, y: 236, w: 72, h: 8 }),
        T({ role: 'title', x: 72, y: 256, w: 816, h: 96, fs: 48, va: 'top', ph: 'Naam van de sectie', html: t || '' }),
        T({ x: 72, y: 352, w: 816, h: 50, fs: 22, muted: true, ph: 'Korte toelichting', html: sub || '' }),
      ],
    },
    only: { label: 'Alleen titel', make: (t) => [titleBox(t)] },
    blank: { label: 'Leeg', make: () => [] },
  };
  const slide = (layout, ...args) => ({ id: P.uid(), bg: null, notes: '', els: LAYOUTS[layout].make(...args) });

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

  /* ---------- Document laden ---------- */
  const doc = P.openDoc('slides', templates);
  if (!doc) return;
  let data = doc.data;
  function normalize(d) {
    if (!d || !Array.isArray(d.slides) || !d.slides.length) d = templates.blank.data();
    if (!THEMES[d.theme]) d.theme = 'marmer';
    for (const s of d.slides) {
      s.id = s.id || P.uid();
      s.els = Array.isArray(s.els) ? s.els.filter((e) => e && ['text', 'shape', 'image'].includes(e.type)) : [];
      for (const e of s.els) {
        e.id = e.id || P.uid();
        for (const k of ['x', 'y', 'w', 'h']) e[k] = Number.isFinite(+e[k]) ? +e[k] : 100;
      }
    }
    return d;
  }
  data = doc.data = normalize(data);
  const touch = P.autosave(doc, () => data);

  const stage = $('stage');
  const stageWrap = $('stage-wrap');
  const thumbs = $('thumbs');
  const notes = $('notes');
  const present = $('present');

  let cur = 0; // index van de huidige dia
  let selId = null;
  let editingId = null;
  let scale = 1;
  let slideNode = null;
  let overlay = null;
  let clip = null;

  const theme = () => THEMES[data.theme];
  const curSlide = () => data.slides[cur];
  const findEl = (id) => curSlide().els.find((e) => e.id === id) || null;
  const selEl = () => (selId ? findEl(selId) : null);
  const safeColor = (c) => (typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c) ? c : '');
  const safeSrc = (s) => (typeof s === 'string' && /^(data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]|https?:\/\/)/i.test(s) ? s : '');
  const isEmptyHtml = (html) => !html || (!/<img/i.test(html) && html.replace(/<[^>]*>/g, '').replace(/&nbsp;|\s/g, '') === '');

  /* ---------- Tekenen ---------- */
  function shapeSvg(e) {
    const th = theme();
    const fill = e.fill === 'none' ? 'none' : safeColor(e.fill) || th.accent;
    const stroke = safeColor(e.stroke) || 'none';
    const sw = stroke === 'none' ? 0 : P.clamp(+e.sw || 3, 1, 40);
    const w = Math.max(1, e.w);
    const h = Math.max(1, e.h);
    const o = sw / 2;
    const paint = 'fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '" stroke-linejoin="round"';
    const pts = (list) => '<polygon ' + paint + ' points="' + list.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ') + '"/>';
    let body;
    switch (e.shape) {
      case 'ellipse':
        body = '<ellipse ' + paint + ' cx="' + w / 2 + '" cy="' + h / 2 + '" rx="' + Math.max(0, w / 2 - o) + '" ry="' + Math.max(0, h / 2 - o) + '"/>';
        break;
      case 'triangle':
        body = pts([[w / 2, o], [w - o, h - o], [o, h - o]]);
        break;
      case 'diamond':
        body = pts([[w / 2, o], [w - o, h / 2], [w / 2, h - o], [o, h / 2]]);
        break;
      case 'arrow': {
        const head = Math.min(w * 0.45, h * 0.7);
        body = pts([[o, h * 0.3], [w - head, h * 0.3], [w - head, o], [w - o, h / 2], [w - head, h - o], [w - head, h * 0.7], [o, h * 0.7]]);
        break;
      }
      case 'star': {
        const list = [];
        for (let i = 0; i < 10; i++) {
          const rad = i % 2 ? 0.4 : 1;
          const ang = -Math.PI / 2 + (i * Math.PI) / 5;
          list.push([w / 2 + Math.cos(ang) * (w / 2 - o) * rad, h / 2 + Math.sin(ang) * (h / 2 - o) * rad]);
        }
        body = pts(list);
        break;
      }
      default: {
        const rx = e.shape === 'round' ? Math.min(w, h) * 0.18 : 0;
        body = '<rect ' + paint + ' x="' + o + '" y="' + o + '" width="' + Math.max(0, w - sw) + '" height="' + Math.max(0, h - sw) + '" rx="' + rx + '"/>';
      }
    }
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" aria-hidden="true">' + body + '</svg>';
  }

  function elNode(e, interactive) {
    const th = theme();
    const n = el('div', { class: 'el ' + e.type, 'data-id': e.id });
    Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
    if (e.type === 'text') {
      const t = el('div', { class: 'el-text' });
      t.innerHTML = P.sanitize(e.html || '');
      n.style.justifyContent = { middle: 'center', bottom: 'flex-end' }[e.va] || 'flex-start';
      if (safeColor(e.fill)) n.style.background = e.fill;
      t.style.fontSize = P.clamp(+e.fs || 24, 6, 300) + 'px';
      t.style.color = safeColor(e.color) || th.fg;
      t.style.textAlign = ['left', 'center', 'right'].includes(e.al) ? e.al : 'left';
      t.style.fontFamily = FONTS[e.font] || (e.role === 'title' ? th.title : th.body);
      t.style.fontWeight = (e.b == null ? e.role === 'title' : e.b) ? '700' : '400';
      if (e.i) t.style.fontStyle = 'italic';
      if (e.u) t.style.textDecoration = 'underline';
      if (e.muted && !e.color) t.style.opacity = '0.72';
      if (e.role === 'title') t.style.lineHeight = '1.1';
      if (interactive && isEmptyHtml(e.html)) {
        n.classList.add('empty');
        t.textContent = '';
        t.dataset.ph = e.ph || 'Klik om tekst toe te voegen';
      }
      n.append(t);
    } else if (e.type === 'shape') {
      n.innerHTML = shapeSvg(e);
    } else {
      n.append(el('img', { src: safeSrc(e.src), alt: '', draggable: 'false' }));
    }
    return n;
  }

  function renderSlide(s, interactive) {
    const node = el('div', { class: 'slide' });
    node.style.background = safeColor(s.bg) || theme().bg;
    for (const e of s.els) node.append(elNode(e, interactive));
    return node;
  }

  const thumbScale = () => (matchMedia('(max-width: 820px)').matches ? 84 : 168) / W;
  function thumbFrame(s) {
    const f = el('div', { class: 'thumb-frame' });
    const node = renderSlide(s, false);
    node.style.transform = 'scale(' + thumbScale() + ')';
    f.append(node);
    return f;
  }

  function renderThumbs() {
    thumbs.textContent = '';
    data.slides.forEach((s, i) => {
      const t = el('div', {
        class: 'thumb' + (i === cur ? ' on' : ''), draggable: 'true', tabindex: '0', role: 'button',
        'aria-label': 'Dia ' + (i + 1), 'aria-current': i === cur ? 'true' : null,
      }, el('span', { class: 'thumb-n', text: i + 1 }), thumbFrame(s));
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
        P.showMenu([
          { label: 'Nieuwe dia hierna', icon: 'plus', action: () => addSlide('content') },
          { label: 'Dupliceren', icon: 'copy', action: () => duplicateSlide(i) },
          '-',
          { label: 'Omhoog', icon: 'arrowUp', disabled: i === 0, action: () => moveSlide(i, i - 1) },
          { label: 'Omlaag', icon: 'arrowDown', disabled: i === data.slides.length - 1, action: () => moveSlide(i, i + 1) },
          '-',
          { label: 'Verwijderen', icon: 'trash', danger: true, disabled: data.slides.length < 2, action: () => deleteSlide(i) },
        ], e.clientX, e.clientY);
      });
      t.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', String(i));
        e.dataTransfer.effectAllowed = 'move';
        dragFrom = i;
      });
      t.addEventListener('dragover', (e) => {
        if (dragFrom == null) return;
        e.preventDefault();
        const r = t.getBoundingClientRect();
        const after = e.clientY > r.top + r.height / 2;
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
      thumbs.append(t);
    });
    thumbs.append(el('button', { type: 'button', class: 'thumb-add', text: '+ Nieuwe dia', onclick: () => addSlide('content') }));
  }
  let dragFrom = null;

  function renderThumb(i) {
    const t = thumbs.children[i == null ? cur : i];
    if (!t || !t.classList.contains('thumb')) return;
    t.querySelector('.thumb-frame').replaceWith(thumbFrame(data.slides[i == null ? cur : i]));
  }

  function fit() {
    const r = stageWrap.getBoundingClientRect();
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
  function showSelection() {
    overlay.textContent = '';
    const e = selEl();
    if (e) {
      const box = el('div', { class: 'sel-box' });
      Object.assign(box.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
      if (!editingId) for (const d of DIRS) box.append(el('div', { class: 'handle', 'data-dir': d }));
      overlay.append(box);
    }
    refreshToolbar();
  }

  function renderAll() {
    cur = P.clamp(cur, 0, data.slides.length - 1);
    renderThumbs();
    renderStage();
    notes.value = curSlide().notes || '';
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
    selId = null;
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
    renderStage();
    renderThumb();
    touch();
  }
  function mutateSel(fn) {
    if (editingId) stopEditing();
    const e = selEl();
    if (e) change(() => fn(e));
  }

  /* ---------- Dia's ---------- */
  function goTo(i) {
    if (editingId) stopEditing();
    cur = P.clamp(i, 0, data.slides.length - 1);
    selId = null;
    renderAll();
  }
  function addSlide(layout) {
    if (editingId) stopEditing();
    pushUndo();
    data.slides.splice(cur + 1, 0, slide(layout));
    cur++;
    selId = null;
    renderAll();
    touch();
    thumbs.children[cur].scrollIntoView({ block: 'nearest' });
  }
  function duplicateSlide(i) {
    if (editingId) stopEditing();
    pushUndo();
    const copy = JSON.parse(JSON.stringify(data.slides[i]));
    copy.id = P.uid();
    copy.els.forEach((e) => (e.id = P.uid()));
    data.slides.splice(i + 1, 0, copy);
    cur = i + 1;
    selId = null;
    renderAll();
    touch();
  }
  function deleteSlide(i) {
    if (data.slides.length < 2) return P.toast('Een presentatie heeft minstens één dia.');
    if (editingId) stopEditing();
    pushUndo();
    data.slides.splice(i, 1);
    cur = Math.min(i, data.slides.length - 1);
    selId = null;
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
  notes.addEventListener('input', () => {
    curSlide().notes = notes.value;
    touch();
  });

  /* ---------- Elementen toevoegen ---------- */
  function addEl(e, edit) {
    change(() => {
      curSlide().els.push(e);
      selId = e.id;
    });
    stageWrap.focus({ preventScroll: true });
    if (edit) startEditing(e.id);
  }
  $('btn-text').addEventListener('click', () => addEl(T({ ph: 'Typ hier je tekst' }), true));
  P.attachMenu($('btn-shape'), () =>
    SHAPES.map(([shape, label]) => ({
      label,
      action: () => addEl(shape === 'line' ? S({ shape: 'rect', x: 330, y: 268, w: 300, h: 4 }) : S({ shape, ...(shape === 'arrow' ? { w: 260, h: 140, y: 200, x: 350 } : {}) })),
    }))
  );
  async function addImageFile(file) {
    try {
      const img = await P.readImage(file, 1600);
      const k = Math.min(1, (W * 0.7) / img.w, (H * 0.7) / img.h);
      const w = Math.round(img.w * k);
      const h = Math.round(img.h * k);
      addEl({ id: P.uid(), type: 'image', src: img.src, x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h });
    } catch (e) {
      P.toast(e.message);
    }
  }
  $('btn-image').addEventListener('click', async () => {
    const f = await P.pickFile('image/*');
    if (f) addImageFile(f);
  });
  P.attachMenu($('btn-new-slide'), () => Object.keys(LAYOUTS).map((k) => ({ label: LAYOUTS[k].label, action: () => addSlide(k) })));

  /* ---------- Selecteren, verslepen, formaat wijzigen ---------- */
  function selectEl(id) {
    if (selId === id) return;
    selId = id;
    showSelection();
  }
  const nodeOf = (id) => slideNode.querySelector('.el[data-id="' + id + '"]');
  let drag = null;

  stage.addEventListener('mousedown', (ev) => {
    if (ev.button !== 0) return;
    const handle = ev.target.closest('.handle');
    const node = ev.target.closest('.el');
    if (editingId) {
      if (node && node.dataset.id === editingId) return; // cursor plaatsen in de tekst
      stopEditing();
    }
    stageWrap.focus({ preventScroll: true });
    if (handle && selEl()) {
      ev.preventDefault();
      const e = selEl();
      drag = { type: 'resize', dir: handle.dataset.dir, sx: ev.clientX, sy: ev.clientY, start: { x: e.x, y: e.y, w: e.w, h: e.h }, moved: false };
      return;
    }
    if (node) {
      ev.preventDefault();
      // Het bovenste element onder de muis kan door renderStage vervangen zijn; zoek het opnieuw op.
      selectEl(node.dataset.id);
      const e = selEl();
      drag = { type: 'move', sx: ev.clientX, sy: ev.clientY, ox: e.x, oy: e.y, moved: false };
    } else selectEl(null);
  });
  stageWrap.addEventListener('mousedown', (ev) => {
    if (ev.target === stageWrap) {
      if (editingId) stopEditing();
      selectEl(null);
    }
  });

  function snap(v, size, max, guides, cls) {
    const SNAP = 7 / scale;
    for (const [pos, line] of [[max / 2 - size / 2, max / 2], [0, 0], [max - size, max]]) {
      if (Math.abs(v - pos) < SNAP) {
        guides.push([cls, line]);
        return pos;
      }
    }
    return v;
  }

  document.addEventListener('mousemove', (ev) => {
    if (!drag) return;
    const e = selEl();
    if (!e) return (drag = null);
    const dx = (ev.clientX - drag.sx) / scale;
    const dy = (ev.clientY - drag.sy) / scale;
    if (!drag.moved) {
      if (Math.hypot(ev.clientX - drag.sx, ev.clientY - drag.sy) < 3) return;
      pushUndo();
      drag.moved = true;
    }
    const guides = [];
    if (drag.type === 'move') {
      e.x = Math.round(snap(drag.ox + dx, e.w, W, guides, 'v'));
      e.y = Math.round(snap(drag.oy + dy, e.h, H, guides, 'h'));
    } else {
      const st = drag.start;
      const dir = drag.dir;
      let { x, y, w, h } = st;
      if (dir.includes('e')) w = st.w + dx;
      if (dir.includes('w')) w = st.w - dx;
      if (dir.includes('s')) h = st.h + dy;
      if (dir.includes('n')) h = st.h - dy;
      const minW = 12;
      const minH = e.type === 'shape' ? 2 : 12;
      w = Math.max(minW, w);
      h = Math.max(minH, h);
      if (dir.length === 2 && (e.type === 'image') !== ev.shiftKey) h = Math.max(minH, (w * st.h) / st.w);
      if (dir.includes('w')) x = st.x + st.w - w;
      if (dir.includes('n')) y = st.y + st.h - h;
      Object.assign(e, { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });
    }
    const node = nodeOf(e.id);
    Object.assign(node.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
    if (e.type === 'shape') node.innerHTML = shapeSvg(e);
    showSelection();
    for (const [cls, pos] of guides) {
      const g = el('div', { class: 'guide ' + cls });
      g.style[cls === 'v' ? 'left' : 'top'] = pos + 'px';
      overlay.append(g);
    }
  });
  document.addEventListener('mouseup', () => {
    if (!drag) return;
    const moved = drag.moved;
    drag = null;
    if (moved) {
      showSelection();
      renderThumb();
      touch();
    }
  });

  /* ---------- Tekst bewerken ---------- */
  stage.addEventListener('dblclick', (ev) => {
    const node = ev.target.closest('.el.text');
    if (node && !editingId) startEditing(node.dataset.id);
  });

  function startEditing(id, keepCaret) {
    const e = findEl(id);
    if (!e || e.type !== 'text') return;
    selId = id;
    editingId = id;
    const node = nodeOf(id);
    const t = node.querySelector('.el-text');
    node.classList.remove('empty');
    node.classList.add('editing');
    if (isEmptyHtml(e.html)) t.innerHTML = e.bullets ? '<ul><li><br></li></ul>' : '';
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
    t.addEventListener('blur', () => setTimeout(() => editingId === id && stopEditing(), 0));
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
    const e = findEl(id);
    const node = slideNode && nodeOf(id);
    if (e && node) {
      const t = node.querySelector('.el-text');
      let html = P.sanitize(t.innerHTML);
      if (isEmptyHtml(html)) html = '';
      if (html !== (e.html || '')) {
        pushUndo();
        e.html = html;
        const needed = Math.ceil(t.scrollHeight);
        if (needed > e.h) e.h = Math.min(needed, H);
        touch();
      }
    }
    renderStage();
    renderThumb();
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
    const e = selEl();
    const isText = !!e && e.type === 'text';
    $('grp-text').classList.toggle('off', !isText);
    for (const id of ['btn-front', 'btn-back', 'btn-dup', 'btn-del']) $(id).disabled = !e;
    $('btn-fill').disabled = !e || e.type === 'image';
    $('btn-stroke').disabled = !e || e.type !== 'shape';
    $('btn-undo').disabled = !undoStack.length;
    $('btn-redo').disabled = !redoStack.length;
    if (isText) {
      selFont.value = FONTS[e.font] ? e.font : '';
      if (!SIZES.includes(e.fs) && !selSize.querySelector('option[value="' + e.fs + '"]')) selSize.append(el('option', { value: e.fs, text: e.fs }));
      selSize.value = String(e.fs);
      const bold = e.b == null ? e.role === 'title' : e.b;
      toolbar.querySelector('[data-style="b"]').classList.toggle('on', !!bold && !editingId);
      toolbar.querySelector('[data-style="i"]').classList.toggle('on', !!e.i && !editingId);
      toolbar.querySelector('[data-style="u"]').classList.toggle('on', !!e.u && !editingId);
      toolbar.querySelectorAll('[data-align]').forEach((b) => b.classList.toggle('on', (e.al || 'left') === b.dataset.align));
    }
  }

  toolbar.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.style) {
      const key = b.dataset.style;
      if (editingId) return document.execCommand({ b: 'bold', i: 'italic', u: 'underline' }[key]);
      mutateSel((e) => {
        if (e.type !== 'text') return;
        if (key === 'b') e.b = !(e.b == null ? e.role === 'title' : e.b);
        else e[key] = !e[key];
      });
    } else if (b.dataset.align) {
      const wasEditing = editingId;
      mutateSel((e) => (e.al = b.dataset.align));
      if (wasEditing) startEditing(wasEditing);
    }
  });
  $('btn-bullets').addEventListener('click', () => {
    const e = selEl();
    if (!e || e.type !== 'text') return;
    if (!editingId) startEditing(e.id);
    document.execCommand('insertUnorderedList');
  });
  selFont.addEventListener('change', () => mutateSel((e) => (e.font = selFont.value || null)));
  selSize.addEventListener('change', () => mutateSel((e) => (e.fs = +selSize.value)));

  P.colorButton($('btn-color'), {
    value: '#000000', allowNone: true, noneLabel: 'Themakleur',
    onPick: (c) => {
      if (editingId && c !== 'none') return document.execCommand('foreColor', false, c);
      mutateSel((e) => (e.color = c === 'none' ? null : c));
    },
  });
  P.colorButton($('btn-fill'), {
    value: '#5b4bdb', allowNone: true, noneLabel: 'Geen opvulling',
    onPick: (c) => mutateSel((e) => {
      if (e.type === 'text') e.fill = c === 'none' ? null : c;
      else if (e.type === 'shape') e.fill = c;
    }),
  });
  P.colorButton($('btn-stroke'), {
    value: 'none', allowNone: true, noneLabel: 'Geen rand',
    onPick: (c) => mutateSel((e) => (e.stroke = c === 'none' ? null : c)),
  });
  P.colorButton($('btn-bg'), {
    value: 'none', allowNone: true, noneLabel: 'Themakleur',
    onPick: (c) => change(() => (curSlide().bg = c === 'none' ? null : c)),
  });

  function reorder(toFront) {
    mutateSel((e) => {
      const els = curSlide().els;
      els.splice(els.indexOf(e), 1);
      if (toFront) els.push(e);
      else els.unshift(e);
    });
  }
  function duplicateEl() {
    const e = selEl();
    if (!e) return;
    const copy = { ...JSON.parse(JSON.stringify(e)), id: P.uid(), x: Math.min(W - 20, e.x + 18), y: Math.min(H - 20, e.y + 18) };
    change(() => {
      curSlide().els.push(copy);
      selId = copy.id;
    });
  }
  function deleteEl() {
    const e = selEl();
    if (!e) return;
    change(() => {
      const els = curSlide().els;
      els.splice(els.indexOf(e), 1);
      selId = null;
    });
  }
  $('btn-front').addEventListener('click', () => reorder(true));
  $('btn-back').addEventListener('click', () => reorder(false));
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
        if (editingId) stopEditing();
        pushUndo();
        data.theme = key;
        renderAll();
        touch();
      });
      grid.append(card);
    }
    const menu = el('div', { class: 'menu' }, grid);
    const r = $('btn-theme').getBoundingClientRect();
    P.showMenu(menu, r.left, r.bottom + 4, $('btn-theme'));
  });

  /* ---------- Toetsenbord en klembord ---------- */
  const typingTarget = (t) => /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable;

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
    if (editingId) {
      if (ev.key === 'Escape') {
        stopEditing();
        stageWrap.focus({ preventScroll: true });
      }
      return;
    }
    if (typingTarget(ev.target) || ev.target.closest('.thumb, .menu')) return;
    const e = selEl();
    if (mod) {
      if (k === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); }
      else if (k === 'y') { ev.preventDefault(); redo(); }
      else if (k === 'd' && e) { ev.preventDefault(); duplicateEl(); }
      else if (k === 'm') { ev.preventDefault(); addSlide('content'); }
      else if (k === 'c' && e) { clip = JSON.stringify(e); }
      else if (k === 'x' && e) { clip = JSON.stringify(e); deleteEl(); }
      else if ((k === 'b' || k === 'i' || k === 'u') && e && e.type === 'text') { ev.preventDefault(); toolbar.querySelector('[data-style="' + k + '"]').click(); }
      return;
    }
    const NUDGE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (NUDGE[ev.key]) {
      ev.preventDefault();
      if (e) {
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
      case 'Backspace': if (e) { ev.preventDefault(); deleteEl(); } break;
      case 'Escape': selectEl(null); break;
      case 'PageDown': ev.preventDefault(); goTo(cur + 1); break;
      case 'PageUp': ev.preventDefault(); goTo(cur - 1); break;
      case 'Enter': if (e && e.type === 'text') { ev.preventDefault(); startEditing(e.id); } break;
      case 'Tab': {
        const els = curSlide().els;
        if (!els.length) break;
        ev.preventDefault();
        const i = els.indexOf(e);
        selectEl(els[(i + (ev.shiftKey ? -1 : 1) + els.length) % els.length].id);
        break;
      }
      default:
        if (e && e.type === 'text' && ev.key.length === 1 && !ev.altKey) startEditing(e.id);
    }
  });

  document.addEventListener('paste', (ev) => {
    if (presenting || editingId || typingTarget(ev.target) || document.querySelector('dialog[open]')) return;
    const file = ev.clipboardData && [...ev.clipboardData.files].find((f) => f.type.startsWith('image/'));
    if (file) {
      ev.preventDefault();
      return addImageFile(file);
    }
    if (clip) {
      ev.preventDefault();
      const copy = { ...JSON.parse(clip), id: P.uid() };
      if (findEl(JSON.parse(clip).id) || curSlide().els.some((x) => x.x === copy.x && x.y === copy.y)) {
        copy.x = Math.min(W - 20, copy.x + 18);
        copy.y = Math.min(H - 20, copy.y + 18);
      }
      clip = JSON.stringify(copy);
      change(() => {
        curSlide().els.push(copy);
        selId = copy.id;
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
  function showPresent() {
    present.textContent = '';
    const i = presenting.i;
    if (i >= data.slides.length) {
      present.append(el('div', { class: 'present-end', text: 'Einde van de presentatie — klik of druk op Esc om af te sluiten' }));
      return;
    }
    const node = renderSlide(data.slides[i], false);
    const k = Math.min(innerWidth / W, innerHeight / H);
    node.style.transform = 'translate(-50%, -50%) scale(' + k + ')';
    present.append(node, el('div', { class: 'present-count', text: i + 1 + ' / ' + data.slides.length }));
  }
  function startPresent(from) {
    if (editingId) stopEditing();
    presenting = { i: from };
    present.hidden = false;
    showPresent();
    if (present.requestFullscreen) present.requestFullscreen().catch(() => {});
  }
  function stopPresent() {
    if (!presenting) return;
    const i = Math.min(presenting.i, data.slides.length - 1);
    presenting = null;
    present.hidden = true;
    present.textContent = '';
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    goTo(i);
  }
  function stepPresent(d) {
    if (presenting.i >= data.slides.length && d > 0) return stopPresent();
    presenting.i = P.clamp(presenting.i + d, 0, data.slides.length);
    showPresent();
  }
  function presentKey(ev) {
    switch (ev.key) {
      case 'ArrowRight': case 'ArrowDown': case 'PageDown': case ' ': case 'Enter': ev.preventDefault(); stepPresent(1); break;
      case 'ArrowLeft': case 'ArrowUp': case 'PageUp': case 'Backspace': ev.preventDefault(); stepPresent(-1); break;
      case 'Home': presenting.i = 0; showPresent(); break;
      case 'End': presenting.i = data.slides.length - 1; showPresent(); break;
      case 'Escape': ev.preventDefault(); stopPresent(); break;
    }
  }
  present.addEventListener('click', () => presenting && stepPresent(1));
  present.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (presenting) stepPresent(-1);
  });
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && presenting) stopPresent();
    else if (presenting) showPresent();
  });
  window.addEventListener('resize', () => {
    if (presenting) showPresent();
    else {
      fit();
      renderThumbs();
    }
  });
  new ResizeObserver(fit).observe(stageWrap);

  /* ---------- Afdrukken en bestand ---------- */
  window.addEventListener('beforeprint', () => {
    if (editingId) stopEditing();
    const area = $('print-area');
    area.textContent = '';
    for (const s of data.slides) area.append(el('div', { class: 'print-slide' }, renderSlide(s, false)));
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
          common.pdf,
          '-',
          { label: 'Afdrukken of opslaan als pdf', icon: 'print', kbd: 'Ctrl+P', action: () => window.print() },
          common.reveal,
          '-',
          common.toHub,
        ],
      },
      {
        label: 'Dia',
        items: () => [
          { head: 'Nieuwe dia' },
          ...Object.keys(LAYOUTS).map((k) => ({ label: LAYOUTS[k].label, action: () => addSlide(k) })),
          '-',
          { label: 'Dia dupliceren', icon: 'copy', action: () => duplicateSlide(cur) },
          { label: 'Dia omhoog', icon: 'arrowUp', disabled: cur === 0, action: () => moveSlide(cur, cur - 1) },
          { label: 'Dia omlaag', icon: 'arrowDown', disabled: cur === data.slides.length - 1, action: () => moveSlide(cur, cur + 1) },
          { label: 'Dia verwijderen', icon: 'trash', danger: true, disabled: data.slides.length < 2, action: () => deleteSlide(cur) },
        ],
      },
      {
        label: 'Presenteren',
        items: [
          { label: 'Vanaf het begin', icon: 'play', kbd: 'F5', action: () => startPresent(0) },
          { label: 'Vanaf deze dia', icon: 'play', kbd: 'Shift+F5', action: () => startPresent(cur) },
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
