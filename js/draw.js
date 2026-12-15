/* Pillar Draw — diagrammen en posters op een tekenvlak */
(function () {
  'use strict';
  const P = Pillar;
  const G = PillarGeometry;
  const el = P.el;
  const $ = (id) => document.getElementById(id);

  const NS = 'http://www.w3.org/2000/svg';
  const FONT = 'Inter, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const GRID = 10;
  const SIZES = {
    a4l: { name: 'A4 liggend', w: 1123, h: 794 }, a4p: { name: 'A4 staand', w: 794, h: 1123 },
    a3l: { name: 'A3 liggend', w: 1587, h: 1123 }, a3p: { name: 'A3 staand', w: 1123, h: 1587 },
    wide: { name: 'Breedbeeld 16:9', w: 1280, h: 720 }, square: { name: 'Vierkant', w: 1080, h: 1080 },
  };
  const DEFAULT_SIZE = { rect: [160, 80], round: [160, 80], pill: [150, 60], ellipse: [150, 90], diamond: [160, 110], para: [170, 80], hex: [160, 90], triangle: [130, 110], cyl: [110, 130], note: [150, 130], text: [240, 40] };
  const DASH = { dash: '8 6', dot: '2 6' };
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const isLine = (it) => it.kind === 'line';

  function svg(tag, attrs, ...kids) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs || {}) if (attrs[k] != null && attrs[k] !== false) n.setAttribute(k, attrs[k]);
    for (const kid of kids.flat()) if (kid != null) n.append(kid);
    return n;
  }

  /* ---------- Gegevensmodel ----------
     tekening = { pages: [pagina], cur: pagina-id }
     pagina   = { id, name, w, h, bg, items: [vorm of lijn] }  (de laatste in de lijst ligt bovenop)
     vorm     = { id, kind, x, y, w, h, fill, stroke, sw, dash, text, size, color, bold, align, src }
     lijn     = { id, kind: 'line', a, b, route, start, end, stroke, sw, dash, text, size, color }
                a en b zijn een los punt { x, y } of zitten vast aan een vorm { id } */
  const shape = (kind, x, y, w, h, text, extra) => ({ id: P.uid(), kind, x, y, w, h, fill: '#ffffff', stroke: '#1d1c22', sw: 2, dash: '', text: text || '', size: 15, color: '#1d1c22', bold: false, align: 'center', ...extra });
  const label = (x, y, w, h, text, extra) => shape('text', x, y, w, h, text, { fill: 'none', stroke: 'none', sw: 0, align: 'left', ...extra });
  const line = (a, b, extra) => ({ id: P.uid(), kind: 'line', a, b, route: 'straight', start: 'none', end: 'arrow', stroke: '#1d1c22', sw: 2, dash: '', text: '', size: 13, color: '#1d1c22', ...extra });
  const link = (A, B, extra) => line({ id: A.id }, { id: B.id }, extra);
  const page = (name, size, items) => ({ id: P.uid(), name, w: SIZES[size].w, h: SIZES[size].h, bg: '#ffffff', items: items || [] });

  const templates = {
    blank: { title: 'Naamloze tekening', data: () => ({ pages: [page('Pagina 1', 'a4l')] }) },
    stroomschema: {
      title: 'Stroomschema',
      data: () => {
        const blue = { fill: '#dce8fa', stroke: '#2470c9' };
        const green = { fill: '#d5efe9', stroke: '#0e8f7e' };
        const yellow = { fill: '#fbedc4', stroke: '#a8720b' };
        const start = shape('pill', 480, 70, 160, 60, 'Aanvraag komt binnen', green);
        const check = shape('rect', 470, 180, 180, 80, 'Gegevens controleren', blue);
        const ok = shape('diamond', 460, 310, 200, 130, 'Alles compleet?', yellow);
        const ask = shape('rect', 760, 335, 190, 80, 'Ontbrekende gegevens opvragen', blue);
        const work = shape('rect', 470, 500, 180, 80, 'Aanvraag verwerken', blue);
        const store = shape('cyl', 200, 480, 120, 120, 'Dossier', { fill: '#e4e0fa', stroke: '#5b4bdb' });
        const end = shape('pill', 480, 640, 160, 60, 'Bevestiging sturen', green);
        return {
          pages: [page('Aanvraag', 'a4l', [
            label(60, 50, 320, 44, 'Aanvraag afhandelen', { size: 28, bold: true }),
            label(60, 100, 300, 60, 'Voorbeeld van een stroomschema. Sleep de vormen; de pijlen bewegen mee.', { size: 13, color: '#55535e' }),
            start, check, ok, ask, work, store, end,
            link(start, check), link(check, ok), link(ok, work, { text: 'ja' }), link(ok, ask, { text: 'nee' }),
            link(ask, check, { route: 'vh', dash: 'dash' }), link(work, store, { start: 'arrow' }), link(work, end),
          ])],
        };
      },
    },
    organogram: {
      title: 'Organogram',
      data: () => {
        const top = { fill: '#1d1c22', stroke: '#1d1c22', color: '#ffffff', bold: true };
        const mid = { fill: '#dce8fa', stroke: '#2470c9', bold: true };
        const low = { fill: '#ffffff', stroke: '#8a8794' };
        const boss = shape('round', 462, 110, 200, 70, 'Directie', top);
        const teams = ['Verkoop', 'Uitvoering', 'Administratie'].map((t, i) => shape('round', 162 + i * 300, 280, 200, 70, t, mid));
        const people = [['Accountmanager', 'Binnendienst'], ['Projectleider', 'Monteurs'], ['Boekhouding', 'Personeelszaken']];
        const items = [label(60, 40, 400, 44, 'Organogram', { size: 28, bold: true }), boss, ...teams];
        teams.forEach((team, i) => {
          items.push(link(boss, team, { route: 'elbow', end: 'none' }));
          /* De medewerkers hangen onder elkaar aan hun team. */
          let above = team;
          people[i].forEach((p, j) => {
            const s = shape('round', team.x + 20, 420 + j * 90, 160, 56, p, low);
            items.push(s, link(above, s, { end: 'none', stroke: '#8a8794' }));
            above = s;
          });
        });
        return { pages: [page('Organisatie', 'a4l', items)] };
      },
    },
    poster: {
      title: 'Poster',
      data: () => ({
        pages: [{
          ...page('Poster', 'a3p'), bg: '#fdfcfa',
          items: [
            shape('rect', 0, 0, 1123, 470, '', { fill: '#b0409c', stroke: 'none', sw: 0 }),
            shape('ellipse', 760, 250, 420, 420, '', { fill: '#fbedc4', stroke: 'none', sw: 0 }),
            label(90, 110, 760, 230, 'Zomerfeest\nin de buurt', { size: 96, bold: true, color: '#ffffff' }),
            label(90, 360, 640, 60, 'Zaterdag 20 juni · vanaf 15.00 uur', { size: 36, color: '#ffffff' }),
            label(90, 560, 620, 80, 'Wat is er te doen?', { size: 48, bold: true }),
            label(90, 660, 620, 260, 'Muziek van eigen bodem\nSpelletjes voor de kinderen\nLange tafel: neem iets lekkers mee\nRommelmarkt op het plein', { size: 28 }),
            shape('round', 90, 1000, 440, 190, 'Waar?\nHet plein achter de bibliotheek', { fill: '#ffffff', stroke: '#b0409c', sw: 3, size: 28 }),
            shape('round', 590, 1000, 440, 190, 'Meehelpen?\nLaat het weten bij nummer 12', { fill: '#b0409c', stroke: '#b0409c', sw: 3, size: 28, color: '#ffffff' }),
            label(90, 1440, 940, 50, 'Iedereen is welkom. Bij regen verplaatsen we naar de gymzaal.', { size: 22, color: '#55535e' }),
          ],
        }],
      }),
    },
  };

  /* ---------- Tekening laden ---------- */
  const doc = P.openDoc('draw', templates);
  if (!doc) return;
  let data = doc.data;
  function normalize(d) {
    const obj = (v) => v && typeof v === 'object';
    const num = (v, fallback) => (typeof v === 'number' && isFinite(v) ? v : fallback);
    const color = (v, fallback) => (v === 'none' || /^#[0-9a-f]{3,8}$/i.test(v) ? v : fallback);
    if (!obj(d) || !Array.isArray(d.pages) || !d.pages.filter(obj).length) d = templates.blank.data();
    d.pages = d.pages.filter(obj).map((p) => {
      const end = (e) => (obj(e) ? (e.id ? { id: String(e.id), x: num(e.x, 0), y: num(e.y, 0) } : { x: num(e.x, 0), y: num(e.y, 0) }) : { x: 0, y: 0 });
      const items = (Array.isArray(p.items) ? p.items : []).filter(obj).map((it) => {
        const base = { id: String(it.id || P.uid()), stroke: color(it.stroke, '#1d1c22'), sw: P.clamp(num(it.sw, 2), 0, 20), dash: DASH[it.dash] ? it.dash : '', text: String(it.text || ''), size: P.clamp(num(it.size, 15), 6, 200), color: color(it.color, '#1d1c22') };
        if (it.kind === 'line') return { ...base, kind: 'line', a: end(it.a), b: end(it.b), route: ['elbow', 'hv', 'vh'].includes(it.route) ? it.route : 'straight', start: it.start === 'arrow' ? 'arrow' : 'none', end: it.end === 'none' ? 'none' : 'arrow' };
        const kind = G.SHAPES[it.kind] || it.kind === 'text' || (it.kind === 'image' && /^data:image\//.test(it.src || '')) ? it.kind : 'rect';
        return { ...base, kind, x: num(it.x, 0), y: num(it.y, 0), w: Math.max(4, num(it.w, 100)), h: Math.max(4, num(it.h, 60)), fill: color(it.fill, '#ffffff'), bold: !!it.bold, align: ['left', 'center', 'right'].includes(it.align) ? it.align : 'center', ...(kind === 'image' ? { src: it.src } : {}) };
      });
      return { id: String(p.id || P.uid()), name: String(p.name || 'Pagina'), w: P.clamp(num(p.w, 1123), 100, 6000), h: P.clamp(num(p.h, 794), 100, 6000), bg: color(p.bg, '#ffffff'), items };
    });
    return d;
  }
  data = doc.data = normalize(data);

  let pg = data.pages.find((p) => p.id === data.cur) || data.pages[0];
  let sel = new Set();
  let tool = 'select';
  let zoom = 1;
  let zoomMode = 'fit';
  let editing = null; /* id van het object waarvan de tekst wordt bewerkt */
  let drag = null;
  let clipboard = null;
  const style = { fill: '#ffffff', stroke: '#1d1c22', sw: 2, dash: '', size: 15, color: '#1d1c22', bold: false, align: 'center', route: 'straight' };

  const scroll = $('scroll');
  const wrap = $('stage-wrap');
  const touch = P.autosave(doc, () => data);
  const byId = (id) => pg.items.find((it) => it.id === id && !isLine(it)) || null;
  const item = (id) => pg.items.find((it) => it.id === id) || null;
  const chosen = () => pg.items.filter((it) => sel.has(it.id));
  const pointsOf = (ln) => G.route(ln, byId);
  const boxOf = (it) => (isLine(it) ? G.lineBox(pointsOf(it)) : { x: it.x, y: it.y, w: it.w, h: it.h });

  /* ---------- Ongedaan maken ----------
     Afbeeldingen zijn groot; in de kopieën staat alleen een verwijzing naar de afbeelding. */
  const images = new Map();
  const undoStack = [];
  const redoStack = [];
  function freeze() {
    return JSON.stringify(data, (k, v) => {
      if (k !== 'src' || typeof v !== 'string') return v;
      let key = [...images].find(([, src]) => src === v);
      if (!key) images.set((key = ['img' + images.size])[0], v);
      return key[0];
    });
  }
  const thaw = (text) => JSON.parse(text, (k, v) => (k === 'src' && images.has(v) ? images.get(v) : v));
  function mark() {
    undoStack.push(freeze());
    if (undoStack.length > 60) undoStack.shift();
    redoStack.length = 0;
  }
  function restore(from, to) {
    endText(true);
    if (!from.length) return P.toast(from === undoStack ? 'Er is niets om ongedaan te maken.' : 'Er is niets om opnieuw te doen.');
    to.push(freeze());
    data = doc.data = thaw(from.pop());
    pg = data.pages.find((p) => p.id === pg.id) || data.pages[0];
    sel = new Set([...sel].filter((id) => item(id)));
    touch();
    renderAll();
  }
  const undo = () => restore(undoStack, redoStack);
  const redo = () => restore(redoStack, undoStack);
  function commit() {
    touch();
    render();
  }

  /* ---------- Tekenen in SVG ---------- */
  const meter = document.createElement('canvas').getContext('2d');
  function measure(size, bold) {
    meter.font = (bold ? '700 ' : '400 ') + size + 'px ' + FONT;
    return (t) => meter.measureText(t).width;
  }
  /* Regels tekst binnen een vak; valign 'top' of 'middle'. */
  function textNodes(text, box, it, valign) {
    if (!text) return [];
    const lh = it.size * 1.3;
    const lines = G.wrap(text, box.w, measure(it.size, it.bold));
    const top = valign === 'top' ? box.y : box.y + (box.h - lines.length * lh) / 2;
    const x = it.align === 'left' ? box.x : it.align === 'right' ? box.x + box.w : box.x + box.w / 2;
    return lines.map((ln, i) => svg('text', {
      x: Math.round(x * 100) / 100, y: Math.round((top + i * lh + lh / 2 + it.size * 0.35) * 100) / 100,
      'text-anchor': it.align === 'left' ? 'start' : it.align === 'right' ? 'end' : 'middle',
      'font-family': FONT, 'font-size': it.size, 'font-weight': it.bold ? 700 : 400, fill: it.color, 'xml:space': 'preserve',
    }, ln));
  }
  const strokeAttrs = (it) => ({ stroke: it.sw ? it.stroke : 'none', 'stroke-width': it.sw || null, 'stroke-dasharray': it.sw && DASH[it.dash] ? DASH[it.dash] : null, 'stroke-linejoin': 'round' });

  /* Eén object als SVG. hideText laat de tekst weg zolang die wordt bewerkt. */
  function itemNode(it, hideText) {
    const g = svg('g', { 'data-id': it.id });
    if (isLine(it)) {
      const pts = pointsOf(it);
      if (pts.length < 2) return g;
      const head = 7 + it.sw * 2.5;
      const draw = pts.map((p) => ({ ...p }));
      /* De lijn stopt iets voor de punt, zodat de pijlpunt scherp blijft. */
      const shorten = (i, j) => {
        const len = Math.hypot(draw[i].x - draw[j].x, draw[i].y - draw[j].y);
        if (len > head) {
          draw[i].x -= ((draw[i].x - draw[j].x) / len) * head * 0.7;
          draw[i].y -= ((draw[i].y - draw[j].y) / len) * head * 0.7;
        }
      };
      const n = pts.length - 1;
      if (it.end === 'arrow') shorten(n, n - 1);
      if (it.start === 'arrow') shorten(0, 1);
      const d = draw.map((p, i) => (i ? 'L' : 'M') + Math.round(p.x * 100) / 100 + ' ' + Math.round(p.y * 100) / 100).join('');
      g.append(svg('path', { d, fill: 'none', stroke: 'transparent', 'stroke-width': Math.max(14, it.sw + 10), class: 'hit' }));
      g.append(svg('path', { d, fill: 'none', ...strokeAttrs({ ...it, sw: it.sw || 1 }), 'stroke-linecap': 'round' }));
      const tip = (from, to) => svg('polygon', { points: G.arrowHead(from, to, head).map((p) => p.x + ',' + p.y).join(' '), fill: it.stroke });
      if (it.end === 'arrow') g.append(tip(pts[n - 1], pts[n]));
      if (it.start === 'arrow') g.append(tip(pts[1], pts[0]));
      if (it.text && !hideText) {
        const m = G.midpoint(pts);
        const w = Math.min(220, Math.max(...it.text.split('\n').map(measure(it.size, false))) + 12);
        const lines = G.wrap(it.text, w, measure(it.size, false));
        const h = lines.length * it.size * 1.3 + 4;
        g.append(svg('rect', { x: m.x - w / 2, y: m.y - h / 2, width: w, height: h, rx: 3, fill: pg.bg === 'none' ? '#ffffff' : pg.bg }));
        g.append(...textNodes(it.text, { x: m.x - w / 2, y: m.y - h / 2, w, h }, { ...it, bold: false, align: 'center' }, 'middle'));
      }
      return g;
    }
    g.setAttribute('transform', 'translate(' + it.x + ' ' + it.y + ')');
    if (it.kind === 'image') {
      g.append(svg('image', { href: it.src, width: it.w, height: it.h, preserveAspectRatio: 'none' }));
      if (it.sw) g.append(svg('rect', { width: it.w, height: it.h, fill: 'none', ...strokeAttrs(it) }));
      return g;
    }
    if (it.kind === 'text') {
      g.append(svg('rect', { width: it.w, height: it.h, fill: it.fill === 'none' ? 'transparent' : it.fill, class: 'hit', ...strokeAttrs(it) }));
      if (!hideText) g.append(...textNodes(it.text, { x: 4, y: 4, w: it.w - 8, h: it.h - 8 }, it, 'top'));
      return g;
    }
    const path = G.shapePath(it.kind, it.w, it.h);
    g.append(svg('path', { d: path.d, fill: it.fill === 'none' ? 'transparent' : it.fill, class: it.fill === 'none' ? 'hit' : null, ...strokeAttrs(it) }));
    if (path.extra) g.append(svg('path', { d: path.extra, fill: 'none', ...strokeAttrs(it) }));
    if (!hideText) g.append(...textNodes(it.text, G.textBox(it.kind, it.w, it.h), it, 'middle'));
    return g;
  }
  /* Een hele pagina als losse SVG, voor export, afdrukken en de tabjes. */
  function pageSvg(p) {
    const keep = pg;
    pg = p;
    const root = svg('svg', { xmlns: NS, viewBox: '0 0 ' + p.w + ' ' + p.h, width: p.w, height: p.h });
    root.append(svg('rect', { width: p.w, height: p.h, fill: p.bg }));
    for (const it of p.items) root.append(itemNode(it));
    for (const n of root.querySelectorAll('.hit')) {
      if (n.getAttribute('stroke') === 'transparent') n.remove();
      else n.removeAttribute('class');
    }
    for (const n of root.querySelectorAll('[data-id]')) n.removeAttribute('data-id');
    pg = keep;
    return root;
  }

  /* ---------- Het tekenvlak ---------- */
  const stage = svg('svg', { id: 'stage', class: 'stage' });
  const defs = svg('defs', null, svg('pattern', { id: 'dots', width: GRID * 2, height: GRID * 2, patternUnits: 'userSpaceOnUse' }, svg('circle', { cx: 1, cy: 1, r: 0.8, fill: '#c9c5ba' })));
  const paper = svg('rect', { class: 'paper' });
  const dots = svg('rect', { fill: 'url(#dots)', 'pointer-events': 'none' });
  const layer = svg('g', { id: 'items' });
  const overlay = svg('g', { id: 'overlay' });
  stage.append(defs, paper, dots, layer, overlay);
  wrap.append(stage);
  const nodes = new Map(); /* id → { g, sig } */

  function fitZoom() {
    const z = Math.min((scroll.clientWidth - 64) / pg.w, (scroll.clientHeight - 64) / pg.h);
    return P.clamp(Math.round(z * 100) / 100, 0.1, 2);
  }
  function render() {
    if (zoomMode === 'fit') zoom = fitZoom();
    stage.setAttribute('viewBox', '0 0 ' + pg.w + ' ' + pg.h);
    stage.setAttribute('width', Math.round(pg.w * zoom));
    stage.setAttribute('height', Math.round(pg.h * zoom));
    for (const r of [paper, dots]) {
      r.setAttribute('width', pg.w);
      r.setAttribute('height', pg.h);
    }
    paper.setAttribute('fill', pg.bg);
    dots.style.display = zoom < 0.5 ? 'none' : ''; /* te klein om nog rustig te ogen */

    /* Alleen objecten die veranderd zijn, worden opnieuw getekend. */
    const seen = new Set();
    let prev = null;
    for (const it of pg.items) {
      seen.add(it.id);
      const sig = JSON.stringify(it, (k, v) => (k === 'src' ? v.length : v)) + (isLine(it) ? JSON.stringify(pointsOf(it)) + pg.bg : '') + (editing === it.id);
      let n = nodes.get(it.id);
      if (!n || n.sig !== sig) {
        const g = itemNode(it, editing === it.id);
        if (n) n.g.replaceWith(g);
        nodes.set(it.id, (n = { g, sig }));
      }
      if (n.g.previousSibling !== prev || n.g.parentNode !== layer) layer.insertBefore(n.g, prev ? prev.nextSibling : layer.firstChild);
      prev = n.g;
    }
    for (const [id, n] of nodes) {
      if (!seen.has(id)) {
        n.g.remove();
        nodes.delete(id);
      }
    }
    renderOverlay();
    syncToolbar();
    renderInfo();
  }

  const HANDLES = { nw: [0, 0], n: [0.5, 0], ne: [1, 0], e: [1, 0.5], se: [1, 1], s: [0.5, 1], sw: [0, 1], w: [0, 0.5] };
  function renderOverlay() {
    overlay.textContent = '';
    const k = 1 / zoom; /* grepen blijven even groot op het scherm */
    const items = chosen();
    for (const it of items) {
      if (isLine(it)) {
        const pts = pointsOf(it);
        overlay.append(svg('path', { d: pts.map((p, i) => (i ? 'L' : 'M') + p.x + ' ' + p.y).join(''), class: 'sel-line', 'stroke-width': k }));
        if (items.length === 1 && pts.length > 1) {
          [['a', pts[0]], ['b', pts[pts.length - 1]]].forEach(([which, p]) => overlay.append(svg('circle', { cx: p.x, cy: p.y, r: 5.5 * k, class: 'handle end' + (it[which].id ? ' fixed' : ''), 'stroke-width': 1.5 * k, 'data-end': which })));
        }
      } else {
        overlay.append(svg('rect', { x: it.x, y: it.y, width: it.w, height: it.h, class: 'sel-box', 'stroke-width': k }));
        if (items.length === 1 && editing !== it.id) {
          for (const h in HANDLES) {
            overlay.append(svg('rect', { x: it.x + it.w * HANDLES[h][0] - 4.5 * k, y: it.y + it.h * HANDLES[h][1] - 4.5 * k, width: 9 * k, height: 9 * k, rx: 2 * k, class: 'handle ' + h, 'stroke-width': 1.5 * k, 'data-handle': h }));
          }
        }
      }
    }
    if (drag && drag.type === 'marquee' && drag.box) overlay.append(svg('rect', { x: drag.box.x, y: drag.box.y, width: drag.box.w, height: drag.box.h, class: 'marquee', 'stroke-width': k }));
    if (drag && drag.type === 'draw' && drag.box) overlay.append(svg('rect', { x: drag.box.x, y: drag.box.y, width: drag.box.w, height: drag.box.h, class: 'draft', 'stroke-width': 1.5 * k }));
    if (drag && drag.over) {
      const s = byId(drag.over);
      if (s) overlay.append(svg('rect', { x: s.x - 4 * k, y: s.y - 4 * k, width: s.w + 8 * k, height: s.h + 8 * k, rx: 6 * k, class: 'attach', 'stroke-width': 2 * k }));
    }
  }
  function renderInfo() {
    const items = chosen();
    let text = pg.name + ' · ' + plural(pg.items.length, 'object', 'objecten');
    if (items.length === 1 && !isLine(items[0])) text = Math.round(items[0].w) + ' × ' + Math.round(items[0].h) + ' op (' + Math.round(items[0].x) + ', ' + Math.round(items[0].y) + ')';
    else if (items.length) text = plural(items.length, 'object', 'objecten') + ' gekozen';
    $('st-info').textContent = text;
  }

  /* ---------- Werkbalk ---------- */
  const fillBtn = P.colorButton($('btn-fill'), { value: style.fill, allowNone: true, noneLabel: 'Geen vulling', onPick: (c) => apply('fill', c) });
  const strokeBtn = P.colorButton($('btn-stroke'), { value: style.stroke, onPick: (c) => apply('stroke', c) });
  const colorBtn = P.colorButton($('btn-color'), { value: style.color, onPick: (c) => apply('color', c) });
  function syncToolbar() {
    const items = chosen();
    const first = items[0] || null;
    const shapeSel = items.find((it) => !isLine(it)) || null;
    const lineSel = items.find(isLine) || null;
    const v = (prop, from) => (from && from[prop] !== undefined ? from[prop] : style[prop]);
    for (const b of document.querySelectorAll('#toolbar [data-tool]')) {
      b.classList.toggle('on', b.dataset.tool === tool);
      b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
    }
    fillBtn.set(v('fill', shapeSel));
    strokeBtn.set(v('stroke', first));
    colorBtn.set(v('color', first));
    $('sel-sw').value = String(v('sw', first));
    $('sel-dash').value = v('dash', first);
    const size = String(v('size', first));
    if (![...$('sel-size').options].some((o) => o.value === size)) $('sel-size').append(el('option', { text: size }));
    $('sel-size').value = size;
    $('btn-bold').classList.toggle('on', !!v('bold', shapeSel));
    for (const b of document.querySelectorAll('#toolbar [data-align]')) b.classList.toggle('on', b.dataset.align === v('align', shapeSel));
    $('sel-route').value = lineSel ? lineSel.route : style.route;
    $('sel-ends').value = lineSel ? (lineSel.end === 'arrow' ? (lineSel.start === 'arrow' ? 'both' : 'end') : 'none') : $('sel-ends').value || 'end';
    const none = !items.length;
    for (const id of ['btn-front', 'btn-back', 'btn-dup', 'btn-del']) $(id).disabled = none;
    $('btn-align').disabled = items.filter((it) => !isLine(it)).length < 2;
    $('btn-fill').disabled = !!items.length && !shapeSel;
    $('btn-bold').disabled = !!items.length && !shapeSel;
    for (const b of document.querySelectorAll('#toolbar [data-align]')) b.disabled = !!items.length && !shapeSel;
    $('sel-route').disabled = $('sel-ends').disabled = !!items.length && !lineSel;
  }
  /* Past een eigenschap toe op de gekozen objecten en onthoudt hem voor nieuwe objecten. */
  function apply(prop, value) {
    const items = chosen().filter((it) => (isLine(it) ? ['stroke', 'sw', 'dash', 'size', 'color', 'route'].includes(prop) : prop !== 'route' && !(it.kind === 'image' && ['fill', 'size', 'color', 'bold', 'align'].includes(prop))));
    if (!items.length) {
      style[prop] = value;
      return syncToolbar();
    }
    mark();
    for (const it of items) {
      it[prop] = value;
      /* Een lijn of rand die je een kleur geeft, moet ook zichtbaar zijn. */
      if (prop === 'stroke' && !it.sw && !isLine(it)) it.sw = 2;
      if (it.kind === 'text' && (prop === 'size' || prop === 'bold')) fitText(it);
    }
    if (!(prop === 'fill' && items.every((it) => it.kind === 'text'))) style[prop] = value;
    commit();
  }
  $('sel-sw').addEventListener('change', () => apply('sw', Number($('sel-sw').value)));
  $('sel-dash').addEventListener('change', () => apply('dash', $('sel-dash').value));
  $('sel-size').addEventListener('change', () => apply('size', Number($('sel-size').value)));
  $('btn-bold').addEventListener('click', () => apply('bold', !$('btn-bold').classList.contains('on')));
  $('sel-route').addEventListener('change', () => apply('route', $('sel-route').value));
  $('sel-ends').addEventListener('change', () => {
    const lines = chosen().filter(isLine);
    if (!lines.length) return;
    mark();
    for (const ln of lines) {
      ln.end = $('sel-ends').value === 'none' ? 'none' : 'arrow';
      ln.start = $('sel-ends').value === 'both' ? 'arrow' : 'none';
    }
    commit();
  });
  for (const b of document.querySelectorAll('#toolbar [data-align]')) b.addEventListener('click', () => apply('align', b.dataset.align));
  for (const b of document.querySelectorAll('#toolbar [data-tool]')) b.addEventListener('click', () => setTool(b.dataset.tool));
  $('toolbar').addEventListener('mousedown', (e) => !e.target.closest('select') && e.preventDefault());
  /* Na een keuzelijst gaat de focus terug naar de tekening, zodat Delete en de pijltjes blijven werken. */
  $('toolbar').addEventListener('change', () => scroll.focus({ preventScroll: true }));
  function setTool(t) {
    endText(true);
    tool = t;
    wrap.dataset.tool = t;
    if (t !== 'select') sel = new Set();
    render();
  }

  /* ---------- Vormen toevoegen ---------- */
  function viewCenter() {
    const r = stage.getBoundingClientRect();
    const s = scroll.getBoundingClientRect();
    const x = (Math.max(r.left, s.left) + Math.min(r.right, s.right)) / 2;
    const y = (Math.max(r.top, s.top) + Math.min(r.bottom, s.bottom)) / 2;
    return { x: P.clamp((x - r.left) / zoom, 0, pg.w), y: P.clamp((y - r.top) / zoom, 0, pg.h) };
  }
  function place(it) {
    /* Zet een nieuwe vorm niet precies bovenop een bestaande. */
    while (pg.items.some((o) => !isLine(o) && Math.abs(o.x - it.x) < 4 && Math.abs(o.y - it.y) < 4)) {
      it.x += 20;
      it.y += 20;
    }
    pg.items.push(it);
    sel = new Set([it.id]);
    tool = 'select';
    wrap.dataset.tool = 'select';
    commit();
    scroll.focus({ preventScroll: true });
  }
  function addShape(kind, at) {
    endText(true);
    mark();
    const [w, h] = DEFAULT_SIZE[kind];
    const c = at || viewCenter();
    const base = { fill: style.fill, stroke: style.stroke, sw: style.sw, dash: style.dash, size: style.size, color: style.color, bold: style.bold };
    const it = kind === 'text'
      ? label(G.snap(c.x - w / 2, GRID), G.snap(c.y - h / 2, GRID), w, h, '', { size: style.size, color: style.color, bold: style.bold })
      : shape(kind, G.snap(c.x - w / 2, GRID), G.snap(c.y - h / 2, GRID), w, h, '', base);
    place(it);
    return it;
  }
  async function addImage(file) {
    const f = file || (await P.pickFile('image/*'));
    if (!f) return;
    let img;
    try {
      img = await P.readImage(f, 1600);
    } catch (e) {
      return P.toast(e.message);
    }
    mark();
    const scale = Math.min(1, (pg.w * 0.5) / img.w, (pg.h * 0.5) / img.h);
    const w = Math.round(img.w * scale);
    const h = Math.round(img.h * scale);
    const c = viewCenter();
    place({ ...shape('image', Math.round(c.x - w / 2), Math.round(c.y - h / 2), w, h, '', { fill: 'none', stroke: '#1d1c22', sw: 0 }), src: img.src });
  }
  for (const kind of Object.keys(G.SHAPES)) {
    const p = G.shapePath(kind, 36, kind === 'cyl' || kind === 'note' ? 30 : 24);
    const icon = svg('svg', { viewBox: '-2 -2 40 ' + (kind === 'cyl' || kind === 'note' ? 34 : 28), width: 40, height: 30, 'aria-hidden': 'true' }, svg('path', { d: p.d }), p.extra ? svg('path', { d: p.extra, class: 'x' }) : null);
    $('shapes').append(el('button', { type: 'button', class: 'dw-shape', title: G.SHAPES[kind], 'aria-label': G.SHAPES[kind], onclick: () => addShape(kind) }, icon));
  }
  $('btn-image').addEventListener('click', () => addImage());

  /* ---------- Tekst bewerken ---------- */
  /* Een tekstvak groeit mee met de tekst die erin staat. */
  function fitText(it) {
    const lines = G.wrap(it.text || ' ', it.w - 8, measure(it.size, it.bold));
    it.h = Math.max(it.h, Math.ceil(lines.length * it.size * 1.3 + 8));
  }
  function startText(id, typed) {
    const it = item(id);
    if (!it || it.kind === 'image') return;
    endText(true);
    editing = id;
    sel = new Set([id]);
    render();
    let box;
    if (isLine(it)) {
      const m = G.midpoint(pointsOf(it));
      box = { x: m.x - 90, y: m.y - it.size * 1.3, w: 180, h: it.size * 2.6 };
    } else if (it.kind === 'text') box = { x: it.x, y: it.y, w: it.w, h: it.h };
    else {
      const t = G.textBox(it.kind, it.w, it.h);
      box = { x: it.x + t.x, y: it.y + t.y, w: t.w, h: t.h };
    }
    const ta = el('textarea', { class: 'dw-edit', 'aria-label': 'Tekst', spellcheck: 'true', rows: '1' });
    ta.value = it.text + (typed || '');
    Object.assign(ta.style, {
      left: box.x * zoom + 'px', width: box.w * zoom + 'px',
      fontSize: it.size * zoom + 'px', fontWeight: it.bold ? '700' : '400', color: it.color, textAlign: isLine(it) ? 'center' : it.align,
      padding: (it.kind === 'text' ? 4 * zoom : 0) + 'px',
    });
    /* Het invoervak is zo hoog als de tekst en staat waar de tekst straks komt: bovenaan in een tekstvak, anders in het midden. */
    const fit = () => {
      ta.style.height = 'auto';
      const h = Math.max(ta.scrollHeight, it.kind === 'text' ? box.h * zoom : 0);
      ta.style.height = h + 'px';
      ta.style.top = (it.kind === 'text' ? box.y * zoom : (box.y + box.h / 2) * zoom - h / 2) + 'px';
    };
    wrap.append(ta);
    fit();
    ta.focus();
    ta.setSelectionRange(typed ? ta.value.length : 0, ta.value.length);
    ta.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') endText(false);
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) endText(true);
    });
    ta.addEventListener('input', fit);
    ta.addEventListener('blur', () => editing === id && endText(true));
  }
  function endText(save) {
    if (!editing) return;
    const id = editing;
    const ta = wrap.querySelector('.dw-edit');
    const it = item(id);
    editing = null;
    if (ta) {
      const value = ta.value.replace(/\s+$/, '');
      ta.remove();
      if (it && save && value !== it.text) {
        mark();
        it.text = value;
        if (it.kind === 'text') fitText(it);
        touch();
      }
      /* Een leeg tekstvak dat net is neergezet, hoeft niet te blijven staan. */
      if (it && it.kind === 'text' && !it.text) {
        pg.items = pg.items.filter((x) => x !== it);
        sel.delete(id);
        touch();
      }
    }
    render();
    scroll.focus({ preventScroll: true });
  }

  /* ---------- Muis ---------- */
  function point(e) {
    const r = stage.getBoundingClientRect();
    return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom };
  }
  const snapPoint = (p, e) => (e.altKey ? p : { x: G.snap(p.x, GRID), y: G.snap(p.y, GRID) });
  /* De bovenste vorm onder een punt; daar kan een lijn aan vastzitten. */
  function shapeAt(p, except) {
    for (let i = pg.items.length - 1; i >= 0; i--) {
      const it = pg.items[i];
      if (!isLine(it) && it.kind !== 'text' && it.id !== except && G.contains(it, p)) return it;
    }
    return null;
  }
  const endAt = (p, e) => {
    const s = shapeAt(p);
    return s ? { id: s.id, x: p.x, y: p.y } : snapPoint(p, e);
  };

  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    endText(true);
    const p = point(e);
    const target = e.target;
    stage.setPointerCapture(e.pointerId);
    e.preventDefault();
    scroll.focus({ preventScroll: true });

    if (tool === 'line' || tool === 'arrow') {
      const ln = line(endAt(p, e), snapPoint(p, e), { end: tool === 'arrow' ? 'arrow' : 'none', stroke: style.stroke, sw: style.sw || 2, dash: style.dash, route: style.route });
      drag = { type: 'line', ln, start: p, moved: false };
      return;
    }
    if (tool === 'text') {
      drag = { type: 'draw', kind: 'text', start: p, box: null };
      return;
    }
    if (target.dataset.handle) {
      const it = chosen()[0];
      drag = { type: 'resize', it, handle: target.dataset.handle, start: p, orig: { x: it.x, y: it.y, w: it.w, h: it.h }, moved: false };
      return;
    }
    if (target.dataset.end) {
      drag = { type: 'end', ln: chosen()[0], which: target.dataset.end, moved: false };
      return;
    }
    const g = target.closest('[data-id]');
    if (g) {
      const id = g.dataset.id;
      if (e.shiftKey) {
        if (sel.has(id)) sel.delete(id);
        else sel.add(id);
      } else if (!sel.has(id)) sel = new Set([id]);
      const moving = chosen();
      drag = {
        type: 'move', start: p, moved: false, lead: item(id),
        orig: moving.map((it) => (isLine(it) ? { it, a: { ...it.a }, b: { ...it.b } } : { it, x: it.x, y: it.y })),
      };
      render();
      return;
    }
    if (!e.shiftKey) sel = new Set();
    drag = { type: 'marquee', start: p, box: null, keep: new Set(sel) };
    render();
  });

  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const p = point(e);
    const far = Math.hypot(p.x - drag.start?.x, p.y - drag.start?.y) * zoom > 3;
    if (drag.type === 'move') {
      if (!drag.moved && !far) return;
      if (!drag.moved) mark();
      drag.moved = true;
      let dx = p.x - drag.start.x;
      let dy = p.y - drag.start.y;
      /* De vorm die je vasthoudt, springt naar het rooster; de rest schuift even ver mee. */
      const lead = drag.orig.find((o) => o.it === drag.lead && o.x !== undefined);
      if (lead && !e.altKey) {
        dx = G.snap(lead.x + dx, GRID) - lead.x;
        dy = G.snap(lead.y + dy, GRID) - lead.y;
      }
      for (const o of drag.orig) {
        if (o.x !== undefined) {
          o.it.x = o.x + dx;
          o.it.y = o.y + dy;
        } else {
          for (const which of ['a', 'b']) if (!o[which].id) o.it[which] = { x: o[which].x + dx, y: o[which].y + dy };
        }
      }
      render();
    } else if (drag.type === 'resize') {
      if (!drag.moved && !far) return;
      if (!drag.moved) mark();
      drag.moved = true;
      const q = snapPoint(p, e);
      const start = snapPoint(drag.start, e);
      Object.assign(drag.it, G.resize(drag.orig, drag.handle, q.x - start.x, q.y - start.y, drag.it.kind === 'text' ? 30 : 10, e.shiftKey || drag.it.kind === 'image'));
      render();
    } else if (drag.type === 'end') {
      if (!drag.moved) mark();
      drag.moved = true;
      const other = drag.ln[drag.which === 'a' ? 'b' : 'a'];
      const s = shapeAt(p, other.id);
      drag.ln[drag.which] = s ? { id: s.id, x: p.x, y: p.y } : snapPoint(p, e);
      drag.over = s ? s.id : null;
      render();
    } else if (drag.type === 'line') {
      if (!drag.moved && !far) return;
      if (!drag.moved) {
        mark();
        pg.items.push(drag.ln);
      }
      drag.moved = true;
      const s = shapeAt(p, drag.ln.a.id);
      drag.ln.b = s ? { id: s.id, x: p.x, y: p.y } : snapPoint(p, e);
      drag.over = s ? s.id : null;
      render();
    } else if (drag.type === 'marquee' || drag.type === 'draw') {
      if (!far && !drag.box) return;
      drag.box = G.normRect(drag.start.x, drag.start.y, p.x, p.y);
      if (drag.type === 'marquee') sel = new Set([...drag.keep, ...pg.items.filter((it) => G.intersects(boxOf(it), drag.box) || (isLine(it) && G.contains(drag.box, pointsOf(it)[0]))).map((it) => it.id)]);
      render();
    }
  });

  function endDrag(e) {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.type === 'line') {
      if (!d.moved) {
        /* Alleen geklikt: zet een lijn van standaardlengte neer. */
        mark();
        d.ln.b = { x: d.start.x + 140, y: d.start.y };
        if (d.ln.a.id) d.ln.a = { x: d.start.x, y: d.start.y };
        pg.items.push(d.ln);
      }
      sel = new Set([d.ln.id]);
      tool = 'select';
      wrap.dataset.tool = 'select';
      return commit();
    }
    if (d.type === 'draw') {
      const p = point(e);
      const it = addShape('text', d.box && d.box.w > 30 ? { x: d.box.x + d.box.w / 2, y: d.box.y + DEFAULT_SIZE.text[1] / 2 } : { x: p.x + DEFAULT_SIZE.text[0] / 2, y: p.y });
      if (d.box && d.box.w > 30) {
        it.x = G.snap(d.box.x, GRID);
        it.w = Math.max(60, G.snap(d.box.w, GRID));
      }
      return startText(it.id);
    }
    if (d.moved) touch();
    render();
  }
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('dblclick', (e) => {
    /* Tijdens het slepen krijgt het tekenvlak alle muisgebeurtenissen; zoek daarom zelf op wat er onder de muis ligt. */
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const g = under && under.closest('#items [data-id]');
    if (g && tool === 'select') startText(g.dataset.id);
  });
  stage.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const g = e.target.closest('[data-id]');
    if (g && !sel.has(g.dataset.id)) sel = new Set([g.dataset.id]);
    render();
    const any = sel.size > 0;
    P.showMenu([
      { label: 'Tekst bewerken', icon: 'text', disabled: sel.size !== 1 || chosen()[0].kind === 'image', action: () => startText([...sel][0]) },
      '-',
      { label: 'Kopiëren', icon: 'copy', kbd: 'Ctrl+C', disabled: !any, action: copy },
      { label: 'Plakken', icon: 'file', kbd: 'Ctrl+V', disabled: !clipboard, action: paste },
      { label: 'Dupliceren', icon: 'copy', kbd: 'Ctrl+D', disabled: !any, action: duplicate },
      '-',
      { label: 'Naar voren', icon: 'front', disabled: !any, action: () => order(true) },
      { label: 'Naar achteren', icon: 'back', disabled: !any, action: () => order(false) },
      '-',
      { label: 'Verwijderen', icon: 'trash', danger: true, disabled: !any, action: remove },
    ], e.clientX, e.clientY);
  });
  scroll.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setZoom(P.clamp(Math.round((zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)) * 100) / 100, 0.1, 4));
  }, { passive: false });
  scroll.addEventListener('dragover', (e) => e.preventDefault());
  scroll.addEventListener('drop', (e) => {
    const f = e.dataTransfer && [...e.dataTransfer.files].find((x) => x.type.startsWith('image/'));
    if (f) {
      e.preventDefault();
      addImage(f);
    }
  });

  /* ---------- Bewerkingen op de keuze ---------- */
  /* Kopie van objecten met nieuwe nummers; lijnen blijven vastzitten aan vormen die meegaan. */
  function clones(items, dx, dy) {
    const ids = new Map(items.map((it) => [it.id, P.uid()]));
    return items.map((it) => {
      const c = JSON.parse(JSON.stringify(it, (k, v) => (k === 'src' ? undefined : v)));
      if (it.src) c.src = it.src;
      c.id = ids.get(it.id);
      if (isLine(c)) {
        const pts = it.pts || pointsOf(it);
        [['a', pts[0]], ['b', pts[pts.length - 1]]].forEach(([which, p]) => {
          c[which] = ids.has(c[which].id) ? { id: ids.get(c[which].id), x: 0, y: 0 } : { x: p.x + dx, y: p.y + dy };
        });
        delete c.pts;
      } else {
        c.x += dx;
        c.y += dy;
      }
      return c;
    });
  }
  function addClones(list) {
    mark();
    pg.items.push(...list);
    sel = new Set(list.map((it) => it.id));
    commit();
  }
  function duplicate() {
    if (sel.size) addClones(clones(chosen(), 20, 20));
  }
  function copy() {
    if (!sel.size) return;
    /* Bewaar bij lijnen waar de einden nu liggen; de vormen kunnen straks weg zijn. */
    clipboard = { items: chosen().map((it) => (isLine(it) ? { ...it, pts: pointsOf(it) } : it)), n: 0 };
    clipboard.items = JSON.parse(JSON.stringify(clipboard.items, (k, v) => (k === 'src' ? undefined : v))).map((c, i) => ({ ...c, src: clipboard.items[i].src }));
    P.toast(plural(sel.size, 'object', 'objecten') + ' gekopieerd');
  }
  function paste() {
    if (!clipboard) return;
    clipboard.n++;
    addClones(clones(clipboard.items, 20 * clipboard.n, 20 * clipboard.n));
  }
  function remove() {
    if (!sel.size) return;
    mark();
    const gone = new Set(sel);
    /* Lijnen die aan een verwijderde vorm vastzaten, blijven op hun plek liggen. */
    for (const ln of pg.items.filter((it) => isLine(it) && !gone.has(it.id))) {
      const pts = pointsOf(ln);
      if (gone.has(ln.a.id)) ln.a = { ...pts[0] };
      if (gone.has(ln.b.id)) ln.b = { ...pts[pts.length - 1] };
    }
    pg.items = pg.items.filter((it) => !gone.has(it.id));
    sel = new Set();
    commit();
  }
  function order(front) {
    if (!sel.size) return;
    mark();
    const picked = chosen();
    const rest = pg.items.filter((it) => !sel.has(it.id));
    pg.items = front ? rest.concat(picked) : picked.concat(rest);
    commit();
  }
  function nudge(dx, dy) {
    const items = chosen();
    if (!items.length) return;
    mark();
    for (const it of items) {
      if (isLine(it)) {
        for (const which of ['a', 'b']) if (!it[which].id) it[which] = { x: it[which].x + dx, y: it[which].y + dy };
      } else {
        it.x += dx;
        it.y += dy;
      }
    }
    commit();
  }
  function arrange(fn, arg) {
    const shapes = chosen().filter((it) => !isLine(it));
    if (shapes.length < 2) return;
    mark();
    fn(shapes, arg);
    commit();
  }
  P.attachMenu($('btn-align'), () => {
    const n = chosen().filter((it) => !isLine(it)).length;
    return [
      { head: 'Uitlijnen' },
      { label: 'Links', icon: 'alignLeft', action: () => arrange(G.align, 'left') },
      { label: 'Midden (horizontaal)', icon: 'alignCenter', action: () => arrange(G.align, 'center') },
      { label: 'Rechts', icon: 'alignRight', action: () => arrange(G.align, 'right') },
      { label: 'Boven', icon: 'arrowUp', action: () => arrange(G.align, 'top') },
      { label: 'Midden (verticaal)', icon: 'minus', action: () => arrange(G.align, 'middle') },
      { label: 'Onder', icon: 'arrowDown', action: () => arrange(G.align, 'bottom') },
      { head: 'Verdelen' },
      { label: 'Gelijke ruimte horizontaal', icon: 'grid', disabled: n < 3, action: () => arrange(G.distribute, 'x') },
      { label: 'Gelijke ruimte verticaal', icon: 'grid', disabled: n < 3, action: () => arrange(G.distribute, 'y') },
    ];
  });
  $('btn-front').addEventListener('click', () => order(true));
  $('btn-back').addEventListener('click', () => order(false));
  $('btn-dup').addEventListener('click', duplicate);
  $('btn-del').addEventListener('click', remove);

  /* ---------- Toetsenbord ---------- */
  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && key === 's') {
      e.preventDefault();
      common.save(e.shiftKey);
      return;
    }
    if (document.querySelector('dialog[open]') || e.target.closest('input, textarea, select')) return;
    const step = e.shiftKey ? GRID : 1;
    const moves = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] };
    if (mod && key === 'z') e.shiftKey ? redo() : undo();
    else if (mod && key === 'y') redo();
    else if (mod && key === 'a') {
      sel = new Set(pg.items.map((it) => it.id));
      render();
    } else if (mod && key === 'c') copy();
    else if (mod && key === 'x') {
      copy();
      remove();
    } else if (mod && key === 'v') paste();
    else if (mod && key === 'd') duplicate();
    else if (mod && key === 'b') apply('bold', !$('btn-bold').classList.contains('on'));
    else if (mod && key === ']') order(true);
    else if (mod && key === '[') order(false);
    else if (mod || e.altKey) return;
    else if (key === 'delete' || key === 'backspace') remove();
    else if (key === 'escape') {
      sel = new Set();
      setTool('select');
    } else if (moves[key] && sel.size) nudge(...moves[key]);
    else if (key === 'enter' && sel.size === 1) startText([...sel][0]);
    else if (sel.size === 1 && e.key.length === 1 && e.key !== ' ' && chosen()[0].kind !== 'image') startText([...sel][0], e.key);
    else if (key === 'v') setTool('select');
    else if (key === 't') setTool('text');
    else if (key === 'l') setTool('line');
    else if (key === 'p') setTool('arrow');
    else return;
    e.preventDefault();
  });

  /* ---------- Zoom ---------- */
  function setZoom(z) {
    endText(true);
    zoomMode = z === 'fit' ? 'fit' : 'fixed';
    if (z !== 'fit') zoom = z;
    render();
    const pick = $('sel-zoom');
    const value = zoomMode === 'fit' ? 'fit' : String(zoom);
    if (![...pick.options].some((o) => o.value === value)) {
      for (const o of [...pick.options]) if (o.dataset.own) o.remove();
      const o = el('option', { value, text: Math.round(zoom * 100) + '%' });
      o.dataset.own = '1';
      pick.append(o);
    }
    pick.value = value;
  }
  $('sel-zoom').addEventListener('change', () => setZoom($('sel-zoom').value === 'fit' ? 'fit' : Number($('sel-zoom').value)));
  window.addEventListener('resize', P.debounce(() => zoomMode === 'fit' && render(), 120));

  /* ---------- Pagina's ---------- */
  function renderTabs() {
    const root = $('tabs');
    root.textContent = '';
    data.pages.forEach((p, i) => {
      const tab = el('button', { type: 'button', class: 'dw-tab' + (p === pg ? ' on' : ''), role: 'tab', 'aria-selected': String(p === pg), text: p.name, title: p.name + ' · rechtsklik voor meer', onclick: () => (p === pg ? pageMenu(p, i, tab) : openPage(p)) });
      tab.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        pageMenu(p, i, tab);
      });
      root.append(tab);
    });
    root.append(el('button', { type: 'button', class: 'dw-tab add', title: 'Pagina toevoegen', 'aria-label': 'Pagina toevoegen', html: P.icon('plus'), onclick: addPage }));
  }
  function pageMenu(p, i, anchor) {
    const r = anchor.getBoundingClientRect();
    const swap = (to) => () => {
      mark();
      data.pages.splice(to, 0, data.pages.splice(i, 1)[0]);
      touch();
      renderTabs();
    };
    const menu = P.showMenu([
      { label: 'Naam wijzigen', icon: 'edit', action: () => renamePage(p) },
      { label: 'Formaat en achtergrond…', icon: 'grid', action: () => pageSetup(p) },
      { label: 'Dupliceren', icon: 'copy', action: () => duplicatePage(p) },
      { label: 'Naar links', icon: 'chevronLeft', disabled: i === 0, action: swap(i - 1) },
      { label: 'Naar rechts', icon: 'chevronRight', disabled: i === data.pages.length - 1, action: swap(i + 1) },
      '-',
      { label: 'Pagina verwijderen', icon: 'trash', danger: true, disabled: data.pages.length < 2, action: () => deletePage(p) },
    ], r.left, r.top - 4, anchor);
    /* Het menu hoort boven het tabje te staan, niet eronder. */
    menu.style.top = Math.max(8, r.top - menu.offsetHeight - 4) + 'px';
  }
  function openPage(p) {
    endText(true);
    pg = p;
    data.cur = p.id;
    sel = new Set();
    renderAll();
    scroll.scrollTop = scroll.scrollLeft = 0;
  }
  function addPage() {
    mark();
    const names = data.pages.map((x) => x.name);
    let n = data.pages.length + 1;
    while (names.includes('Pagina ' + n)) n++;
    const p = { id: P.uid(), name: 'Pagina ' + n, w: pg.w, h: pg.h, bg: pg.bg, items: [] };
    data.pages.splice(data.pages.indexOf(pg) + 1, 0, p);
    touch();
    openPage(p);
  }
  async function renamePage(p) {
    const name = await P.prompt({ title: 'Naam van de pagina wijzigen', label: 'Naam', value: p.name, okLabel: 'Opslaan' });
    if (name == null || !name.trim()) return;
    mark();
    p.name = name.trim().slice(0, 60);
    touch();
    renderAll();
  }
  function duplicatePage(p) {
    mark();
    const keep = pg;
    pg = p;
    const copyPage = { id: P.uid(), name: p.name + ' (kopie)', w: p.w, h: p.h, bg: p.bg, items: clones(p.items, 0, 0) };
    pg = keep;
    data.pages.splice(data.pages.indexOf(p) + 1, 0, copyPage);
    touch();
    openPage(copyPage);
  }
  async function deletePage(p) {
    if (p.items.length && !(await P.confirm({ title: 'Pagina verwijderen?', text: '“' + p.name + '” met ' + plural(p.items.length, 'object', 'objecten') + ' wordt verwijderd.', okLabel: 'Verwijderen', danger: true }))) return;
    mark();
    const i = data.pages.indexOf(p);
    data.pages = data.pages.filter((x) => x !== p);
    touch();
    openPage(data.pages[Math.min(i, data.pages.length - 1)]);
  }
  async function pageSetup(p) {
    const current = Object.keys(SIZES).find((k) => SIZES[k].w === p.w && SIZES[k].h === p.h) || 'custom';
    const size = el('select', null, Object.entries(SIZES).map(([k, s]) => el('option', { value: k, text: s.name + ' (' + s.w + ' × ' + s.h + ')', selected: k === current })), el('option', { value: 'custom', text: 'Eigen formaat', selected: current === 'custom' }));
    const w = el('input', { type: 'number', min: '100', max: '6000', value: String(p.w) });
    const h = el('input', { type: 'number', min: '100', max: '6000', value: String(p.h) });
    const bg = el('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(p.bg) ? p.bg : '#ffffff', class: 'dw-color' });
    const custom = el('div', { class: 'dlg-row' }, el('div', null, el('label', { text: 'Breedte (px)' }), w), el('div', null, el('label', { text: 'Hoogte (px)' }), h));
    const sync = () => (custom.hidden = size.value !== 'custom');
    size.addEventListener('change', sync);
    sync();
    const ok = await P.dialog({
      title: 'Formaat en achtergrond',
      content: el('div', null, el('label', { text: 'Formaat van de pagina' }), size, custom, el('label', { text: 'Achtergrondkleur' }), bg, el('p', { class: 'dw-hint', text: 'Een A4 is 794 × 1123 pixels. Objecten blijven op hun plek staan als je het formaat wijzigt.' })),
      buttons: [{ label: 'Annuleren', value: null }, { label: 'Toepassen', primary: true, value: true }],
    });
    if (!ok) return;
    mark();
    const s = SIZES[size.value];
    p.w = s ? s.w : P.clamp(Math.round(Number(w.value)) || p.w, 100, 6000);
    p.h = s ? s.h : P.clamp(Math.round(Number(h.value)) || p.h, 100, 6000);
    p.bg = bg.value;
    touch();
    renderAll();
  }

  /* ---------- Exporteren en afdrukken ---------- */
  const svgText = (p) => '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(pageSvg(p));
  const fileName = (ext) => P.safeName(doc.title + (data.pages.length > 1 ? ' - ' + pg.name : '')) + ext;
  function exportSVG() {
    endText(true);
    P.download(fileName('.svg'), svgText(pg), 'image/svg+xml;charset=utf-8');
  }
  function exportPNG() {
    endText(true);
    const scale = Math.min(2, 8000 / Math.max(pg.w, pg.h));
    const url = URL.createObjectURL(new Blob([svgText(pg)], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = Math.round(pg.w * scale);
      c.height = Math.round(pg.h * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((blob) => (blob ? P.download(fileName('.png'), blob, 'image/png') : P.toast('De afbeelding kon niet worden gemaakt.')), 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      P.toast('De afbeelding kon niet worden gemaakt.');
    };
    img.src = url;
  }
  /* Bij afdrukken komt elke pagina van de tekening op een eigen vel, in het formaat van de pagina. */
  window.addEventListener('beforeprint', () => {
    endText(true);
    const area = $('print-area');
    area.textContent = '';
    let rule = document.getElementById('print-page');
    if (!rule) document.head.append((rule = el('style', { id: 'print-page' })));
    const first = data.pages[0];
    rule.textContent = '@page { size: ' + first.w + 'px ' + first.h + 'px; margin: 0; }';
    for (const p of data.pages) {
      const s = pageSvg(p);
      s.removeAttribute('width');
      s.removeAttribute('height');
      area.append(el('div', { class: 'sheet', style: { width: first.w + 'px', height: first.h + 'px' } }, s));
    }
  });
  window.addEventListener('afterprint', () => ($('print-area').textContent = ''));

  function renderAll() {
    data.cur = pg.id;
    for (const [, n] of nodes) n.g.remove();
    nodes.clear();
    renderTabs();
    render();
  }

  /* ---------- Bestand ---------- */
  const common = P.fileMenuCommon(doc, () => {
    endText(true);
    touch.flush();
    doc.data = data;
  });
  const verb = P.exportVerb.toLowerCase();
  P.mountAppBar({
    type: 'draw', doc, onTitle: touch, file: common,
    menus: [
      {
        label: 'Bestand',
        items: () => [
          common.newDoc,
          common.openPillar,
          '-',
          common.savePillar,
          common.saveAs,
          { label: 'Deze pagina ' + verb + ' als afbeelding (.png)', icon: 'download', action: exportPNG },
          { label: 'Deze pagina ' + verb + ' als vectortekening (.svg)', icon: 'download', action: exportSVG },
          common.pdf,
          '-',
          { label: 'Afdrukken of opslaan als pdf', icon: 'print', kbd: 'Ctrl+P', action: () => window.print() },
          common.reveal,
          '-',
          common.toHub,
        ],
      },
      {
        label: 'Bewerken',
        items: () => [
          { label: 'Ongedaan maken', icon: 'undo', kbd: 'Ctrl+Z', disabled: !undoStack.length, action: undo },
          { label: 'Opnieuw', icon: 'redo', kbd: 'Ctrl+Y', disabled: !redoStack.length, action: redo },
          '-',
          { label: 'Kopiëren', icon: 'copy', kbd: 'Ctrl+C', disabled: !sel.size, action: copy },
          { label: 'Plakken', icon: 'file', kbd: 'Ctrl+V', disabled: !clipboard, action: paste },
          { label: 'Dupliceren', icon: 'copy', kbd: 'Ctrl+D', disabled: !sel.size, action: duplicate },
          { label: 'Verwijderen', icon: 'trash', kbd: 'Delete', disabled: !sel.size, action: remove },
          '-',
          { label: 'Alles selecteren', kbd: 'Ctrl+A', action: () => {
            sel = new Set(pg.items.map((it) => it.id));
            render();
          } },
        ],
      },
      {
        label: 'Invoegen',
        items: [
          { label: 'Tekstvak', icon: 'text', kbd: 'T', action: () => startText(addShape('text').id) },
          { label: 'Lijn', icon: 'line', kbd: 'L', action: () => setTool('line') },
          { label: 'Pijl', icon: 'arrow', kbd: 'P', action: () => setTool('arrow') },
          { label: 'Afbeelding…', icon: 'image', action: () => addImage() },
          '-',
          ...Object.keys(G.SHAPES).map((kind) => ({ label: G.SHAPES[kind], icon: 'shapes', action: () => addShape(kind) })),
        ],
      },
      {
        label: 'Pagina',
        items: () => [
          { label: 'Nieuwe pagina', icon: 'plus', action: addPage },
          { label: 'Pagina dupliceren', icon: 'copy', action: () => duplicatePage(pg) },
          { label: 'Naam wijzigen', icon: 'edit', action: () => renamePage(pg) },
          { label: 'Formaat en achtergrond…', icon: 'grid', action: () => pageSetup(pg) },
          '-',
          { label: 'Pagina verwijderen', icon: 'trash', danger: true, disabled: data.pages.length < 2, action: () => deletePage(pg) },
        ],
      },
    ],
    actions: [{ label: 'Tekstvak', icon: 'text', primary: true, title: 'Tekstvak toevoegen (T)', onClick: () => startText(addShape('text').id) }],
  });

  /* ---------- Start ---------- */
  P.hydrateIcons();
  wrap.dataset.tool = tool;
  $('sel-ends').value = 'end';
  renderAll();
  setZoom('fit');
  P.showStatus(doc, 'Nieuwe tekening');
})();
