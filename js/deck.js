/* Pillar Slides — rekenwerk zonder DOM: vormen, lijnen, grafieken, tabellen, animatiestappen,
   formaat wijzigen met draaiing en uitlijnen. Werkt in de browser (PillarDeck) en in Node (tests). */
(function (root) {
  'use strict';

  const H = 540;
  const SIZES = { '16:9': 960, '4:3': 720 };
  const widthOf = (size) => SIZES[size] || 960;

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const n1 = (v) => String(Math.round(v * 10) / 10);
  const esc = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c);

  /* ---------- Kleur ---------- */
  function rgb(hex) {
    let h = String(hex || '').replace('#', '');
    if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
    const v = parseInt(h.slice(0, 6), 16);
    return Number.isFinite(v) ? [(v >> 16) & 255, (v >> 8) & 255, v & 255] : [0, 0, 0];
  }
  /* Leesbare tekstkleur (licht of donker) op een gekleurde ondergrond. */
  function contrast(hex) {
    const [r, g, b] = rgb(hex);
    return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#1d1c22' : '#ffffff';
  }

  /* ---------- Vormen ---------- */
  const SHAPES = [
    ['rect', 'Rechthoek'], ['round', 'Afgeronde rechthoek'], ['ellipse', 'Ovaal'], ['triangle', 'Driehoek'],
    ['rtriangle', 'Rechthoekige driehoek'], ['diamond', 'Ruit'], ['pentagon', 'Vijfhoek'], ['hexagon', 'Zeshoek'],
    ['star', 'Ster'], ['heart', 'Hart'], ['plus', 'Kruis'], ['chevron', 'Punthaak'],
    ['arrow', 'Pijl naar rechts'], ['arrowLeft', 'Pijl naar links'], ['arrowUp', 'Pijl omhoog'], ['arrowDown', 'Pijl omlaag'],
    ['arrow2', 'Dubbele pijl'], ['callout', 'Tekstballon'], ['calloutRound', 'Ronde tekstballon'],
  ];
  const SHAPE_KEYS = SHAPES.map((s) => s[0]).concat('line');

  const poly = (pts) => 'M' + pts.map((p) => n1(p[0]) + ' ' + n1(p[1])).join('L') + 'Z';

  /* Het SVG-pad van een vorm in een vak van w × h; o is de halve lijndikte, zodat de rand binnen het vak valt. */
  function shapePath(shape, w, h, o) {
    w = Math.max(1, w);
    h = Math.max(1, h);
    o = Math.min(o || 0, w / 2, h / 2);
    const x0 = o;
    const y0 = o;
    const x1 = w - o;
    const y1 = h - o;
    const cx = w / 2;
    const cy = h / 2;
    switch (shape) {
      case 'ellipse': {
        const rx = Math.max(0.1, cx - o);
        const ry = Math.max(0.1, cy - o);
        return 'M' + n1(x0) + ' ' + n1(cy) + 'A' + n1(rx) + ' ' + n1(ry) + ' 0 1 0 ' + n1(x1) + ' ' + n1(cy) +
          'A' + n1(rx) + ' ' + n1(ry) + ' 0 1 0 ' + n1(x0) + ' ' + n1(cy) + 'Z';
      }
      case 'round': {
        const r = Math.min(Math.min(w, h) * 0.18, (x1 - x0) / 2, (y1 - y0) / 2);
        return roundRect(x0, y0, x1, y1, r) + 'Z';
      }
      case 'triangle': return poly([[cx, y0], [x1, y1], [x0, y1]]);
      case 'rtriangle': return poly([[x0, y0], [x1, y1], [x0, y1]]);
      case 'diamond': return poly([[cx, y0], [x1, cy], [cx, y1], [x0, cy]]);
      case 'pentagon': return poly([[cx, y0], [x1, y0 + (y1 - y0) * 0.38], [x0 + (x1 - x0) * 0.81, y1], [x0 + (x1 - x0) * 0.19, y1], [x0, y0 + (y1 - y0) * 0.38]]);
      case 'hexagon': {
        const q = Math.min(w * 0.25, h / 2);
        return poly([[q, y0], [w - q, y0], [x1, cy], [w - q, y1], [q, y1], [x0, cy]]);
      }
      case 'star': {
        const pts = [];
        for (let i = 0; i < 10; i++) {
          const rad = i % 2 ? 0.4 : 1;
          const ang = -Math.PI / 2 + (i * Math.PI) / 5;
          pts.push([cx + Math.cos(ang) * (cx - o) * rad, cy + Math.sin(ang) * (cy - o) * rad]);
        }
        return poly(pts);
      }
      case 'heart': {
        const X = (f) => n1(x0 + (x1 - x0) * f);
        const Y = (f) => n1(y0 + (y1 - y0) * f);
        return 'M' + X(0.5) + ' ' + Y(1) + 'C' + X(0.1) + ' ' + Y(0.7) + ' ' + X(0) + ' ' + Y(0.45) + ' ' + X(0) + ' ' + Y(0.28) +
          'C' + X(0) + ' ' + Y(0.1) + ' ' + X(0.14) + ' ' + Y(0) + ' ' + X(0.27) + ' ' + Y(0) +
          'C' + X(0.37) + ' ' + Y(0) + ' ' + X(0.46) + ' ' + Y(0.06) + ' ' + X(0.5) + ' ' + Y(0.18) +
          'C' + X(0.54) + ' ' + Y(0.06) + ' ' + X(0.63) + ' ' + Y(0) + ' ' + X(0.73) + ' ' + Y(0) +
          'C' + X(0.86) + ' ' + Y(0) + ' ' + X(1) + ' ' + Y(0.1) + ' ' + X(1) + ' ' + Y(0.28) +
          'C' + X(1) + ' ' + Y(0.45) + ' ' + X(0.9) + ' ' + Y(0.7) + ' ' + X(0.5) + ' ' + Y(1) + 'Z';
      }
      case 'plus': {
        const a = (x1 - x0) / 3;
        const b = (y1 - y0) / 3;
        return poly([[x0 + a, y0], [x1 - a, y0], [x1 - a, y0 + b], [x1, y0 + b], [x1, y1 - b], [x1 - a, y1 - b], [x1 - a, y1], [x0 + a, y1], [x0 + a, y1 - b], [x0, y1 - b], [x0, y0 + b], [x0 + a, y0 + b]]);
      }
      case 'chevron': {
        const q = Math.min(w * 0.35, h / 2);
        return poly([[x0, y0], [w - q, y0], [x1, cy], [w - q, y1], [x0, y1], [q, cy]]);
      }
      case 'arrow': {
        const head = Math.min(w * 0.45, h * 0.7);
        return poly([[x0, h * 0.3], [w - head, h * 0.3], [w - head, y0], [x1, cy], [w - head, y1], [w - head, h * 0.7], [x0, h * 0.7]]);
      }
      case 'arrowLeft': {
        const head = Math.min(w * 0.45, h * 0.7);
        return poly([[x1, h * 0.3], [head, h * 0.3], [head, y0], [x0, cy], [head, y1], [head, h * 0.7], [x1, h * 0.7]]);
      }
      case 'arrowUp': {
        const head = Math.min(h * 0.45, w * 0.7);
        return poly([[w * 0.3, y1], [w * 0.3, head], [x0, head], [cx, y0], [x1, head], [w * 0.7, head], [w * 0.7, y1]]);
      }
      case 'arrowDown': {
        const head = Math.min(h * 0.45, w * 0.7);
        return poly([[w * 0.3, y0], [w * 0.3, h - head], [x0, h - head], [cx, y1], [x1, h - head], [w * 0.7, h - head], [w * 0.7, y0]]);
      }
      case 'arrow2': {
        const head = Math.min(w * 0.3, h * 0.7);
        return poly([[x0, cy], [head, y0], [head, h * 0.3], [w - head, h * 0.3], [w - head, y0], [x1, cy], [w - head, y1], [w - head, h * 0.7], [head, h * 0.7], [head, y1]]);
      }
      case 'callout': {
        const by = y0 + (y1 - y0) * 0.78;
        const r = Math.min(Math.min(w, h) * 0.12, (x1 - x0) / 2, (by - y0) / 2);
        return 'M' + n1(x0 + r) + ' ' + n1(y0) + 'H' + n1(x1 - r) + 'Q' + n1(x1) + ' ' + n1(y0) + ' ' + n1(x1) + ' ' + n1(y0 + r) +
          'V' + n1(by - r) + 'Q' + n1(x1) + ' ' + n1(by) + ' ' + n1(x1 - r) + ' ' + n1(by) +
          'H' + n1(w * 0.36) + 'L' + n1(w * 0.14) + ' ' + n1(y1) + 'L' + n1(w * 0.2) + ' ' + n1(by) +
          'H' + n1(x0 + r) + 'Q' + n1(x0) + ' ' + n1(by) + ' ' + n1(x0) + ' ' + n1(by - r) +
          'V' + n1(y0 + r) + 'Q' + n1(x0) + ' ' + n1(y0) + ' ' + n1(x0 + r) + ' ' + n1(y0) + 'Z';
      }
      case 'calloutRound': {
        const by = y0 + (y1 - y0) * 0.82;
        const rx = Math.max(0.1, (x1 - x0) / 2);
        const ry = Math.max(0.1, (by - y0) / 2);
        const my = y0 + ry;
        /* Een ovaal met onderaan links een punt; de boog loopt van het ene aanhechtpunt naar het andere. */
        const ax = cx - rx * 0.62;
        const bx = cx - rx * 0.28;
        const yOn = (x) => my + ry * Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2));
        return 'M' + n1(bx) + ' ' + n1(yOn(bx)) + 'A' + n1(rx) + ' ' + n1(ry) + ' 0 1 0 ' + n1(ax) + ' ' + n1(yOn(ax)) +
          'L' + n1(cx - rx * 0.72) + ' ' + n1(y1) + 'Z';
      }
      default:
        return poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
    }
  }
  function roundRect(x0, y0, x1, y1, r) {
    return 'M' + n1(x0 + r) + ' ' + n1(y0) + 'H' + n1(x1 - r) + 'A' + n1(r) + ' ' + n1(r) + ' 0 0 1 ' + n1(x1) + ' ' + n1(y0 + r) +
      'V' + n1(y1 - r) + 'A' + n1(r) + ' ' + n1(r) + ' 0 0 1 ' + n1(x1 - r) + ' ' + n1(y1) +
      'H' + n1(x0 + r) + 'A' + n1(r) + ' ' + n1(r) + ' 0 0 1 ' + n1(x0) + ' ' + n1(y1 - r) +
      'V' + n1(y0 + r) + 'A' + n1(r) + ' ' + n1(r) + ' 0 0 1 ' + n1(x0 + r) + ' ' + n1(y0);
  }

  /* Het vak binnen een vorm waar tekst mooi past, als fracties [links, boven, rechts, onder] van het vak. */
  function textInset(shape) {
    switch (shape) {
      case 'ellipse': case 'diamond': case 'hexagon': case 'pentagon': return [0.15, 0.15, 0.15, 0.15];
      case 'triangle': return [0.25, 0.4, 0.25, 0.06];
      case 'rtriangle': return [0.05, 0.45, 0.45, 0.05];
      case 'star': return [0.28, 0.32, 0.28, 0.28];
      case 'heart': return [0.2, 0.18, 0.2, 0.35];
      case 'arrow': case 'chevron': return [0.06, 0.3, 0.3, 0.3];
      case 'arrowLeft': return [0.3, 0.3, 0.06, 0.3];
      case 'arrow2': return [0.2, 0.3, 0.2, 0.3];
      case 'arrowUp': return [0.3, 0.3, 0.3, 0.05];
      case 'arrowDown': return [0.3, 0.05, 0.3, 0.3];
      case 'callout': return [0.04, 0.04, 0.04, 0.26];
      case 'calloutRound': return [0.14, 0.12, 0.14, 0.3];
      default: return [0.03, 0.03, 0.03, 0.03];
    }
  }

  /* ---------- Lijnen ----------
     Een lijn is een vorm met een vak (x, y, w, h) en twee vlaggen: fx = begint rechts, fy = begint onder. */
  function linePoints(e) {
    const w = Math.max(0, +e.w || 0);
    const h = Math.max(0, +e.h || 0);
    return { x1: e.fx ? w : 0, y1: e.fy ? h : 0, x2: e.fx ? 0 : w, y2: e.fy ? 0 : h };
  }
  function lineFromPoints(a, b) {
    return {
      x: Math.round(Math.min(a.x, b.x)), y: Math.round(Math.min(a.y, b.y)),
      w: Math.round(Math.abs(a.x - b.x)), h: Math.round(Math.abs(a.y - b.y)),
      fx: a.x > b.x, fy: a.y > b.y,
    };
  }
  /* Houdt een lijn op veelvouden van 45 graden (Shift tijdens het slepen). */
  function snapAngle(fixed, moving) {
    const dx = moving.x - fixed.x;
    const dy = moving.y - fixed.y;
    const len = Math.hypot(dx, dy);
    const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    return { x: fixed.x + Math.cos(ang) * len, y: fixed.y + Math.sin(ang) * len };
  }
  /* De lijn zelf (ingekort waar een pijlpunt zit) en de driehoeken van de pijlpunten. */
  function lineParts(e, sw) {
    const p = linePoints(e);
    const len = Math.hypot(p.x2 - p.x1, p.y2 - p.y1) || 1;
    const ux = (p.x2 - p.x1) / len;
    const uy = (p.y2 - p.y1) / len;
    const L = Math.min(len * 0.6, Math.max(10, sw * 3.6));
    const hw = L * 0.42;
    const heads = [];
    const out = { ...p, heads };
    const head = (tx, ty, sx, sy) => [[tx, ty], [tx - sx * L - sy * hw, ty - sy * L + sx * hw], [tx - sx * L + sy * hw, ty - sy * L - sx * hw]];
    if (e.heads === 'end' || e.heads === 'both') {
      heads.push(head(p.x2, p.y2, ux, uy));
      out.x2 = p.x2 - ux * L * 0.9;
      out.y2 = p.y2 - uy * L * 0.9;
    }
    if (e.heads === 'start' || e.heads === 'both') {
      heads.push(head(p.x1, p.y1, -ux, -uy));
      out.x1 = p.x1 + ux * L * 0.9;
      out.y1 = p.y1 + uy * L * 0.9;
    }
    return out;
  }
  const DASH = { dash: (sw) => sw * 3 + ' ' + sw * 2, dot: (sw) => '0.1 ' + sw * 2 };
  const dashArray = (dash, sw) => (DASH[dash] ? DASH[dash](Math.max(1, sw)) : '');

  /* ---------- Formaat wijzigen en draaien ----------
     start = { x, y, w, h, rot }, dir = 'n', 'se', …; dx en dy zijn de muisverplaatsing in dia-eenheden.
     opts: keepRatio, minW, minH en bounds (een vak { x, y, w, h } in dezelfde, niet-gedraaide ruimte
     waarbinnen het resultaat moet blijven; gebruikt bij bijsnijden). */
  function resizeBox(start, dir, dx, dy, opts) {
    opts = opts || {};
    const rad = ((start.rot || 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    /* Muisverplaatsing in het gedraaide stelsel van het element. */
    const lx = dx * cos + dy * sin;
    const ly = -dx * sin + dy * cos;
    const minW = opts.minW || 12;
    const minH = opts.minH || 12;
    let l = -start.w / 2;
    let r = start.w / 2;
    let t = -start.h / 2;
    let b = start.h / 2;
    if (dir.includes('e')) r = Math.max(l + minW, r + lx);
    if (dir.includes('w')) l = Math.min(r - minW, l + lx);
    if (dir.includes('s')) b = Math.max(t + minH, b + ly);
    if (dir.includes('n')) t = Math.min(b - minH, t + ly);
    if (opts.keepRatio && dir.length === 2 && start.w > 0) {
      const nh = Math.max(minH, ((r - l) * start.h) / start.w);
      if (dir.includes('n')) t = b - nh;
      else b = t + nh;
    }
    if (opts.bounds) {
      /* bounds staat in dia-eenheden rond hetzelfde middelpunt; reken om naar het lokale stelsel. */
      const bl = opts.bounds.x - (start.x + start.w / 2);
      const bt = opts.bounds.y - (start.y + start.h / 2);
      l = Math.max(l, bl);
      t = Math.max(t, bt);
      r = Math.min(r, bl + opts.bounds.w);
      b = Math.min(b, bt + opts.bounds.h);
    }
    const w = r - l;
    const h = b - t;
    const mx = (l + r) / 2;
    const my = (t + b) / 2;
    const cx = start.x + start.w / 2 + mx * cos - my * sin;
    const cy = start.y + start.h / 2 + mx * sin + my * cos;
    /* l en t: de linkerbovenhoek in het gedraaide stelsel rond het oude middelpunt (nodig bij bijsnijden). */
    return { x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w: Math.round(w), h: Math.round(h), l, t };
  }

  /* De hoek (in hele graden, 0 = rechtop) van het middelpunt naar de muis; plakt aan veelvouden van 15 of 45. */
  function angleTo(cx, cy, px, py, step) {
    let deg = (Math.atan2(py - cy, px - cx) * 180) / Math.PI + 90;
    deg = ((deg % 360) + 360) % 360;
    if (step) deg = Math.round(deg / step) * step;
    else {
      const near = Math.round(deg / 45) * 45;
      if (Math.abs(deg - near) < 4) deg = near;
    }
    return Math.round(deg) % 360;
  }

  /* ---------- Bijsnijden ----------
     crop = { l, t, r, b }: het deel van de afbeelding dat aan elke kant is weggesneden (0–0,95). */
  function cropOf(e) {
    const c = (e && e.crop) || {};
    const f = (v) => clamp(Number.isFinite(+v) ? +v : 0, 0, 0.95);
    let l = f(c.l);
    let r = f(c.r);
    let t = f(c.t);
    let b = f(c.b);
    if (l + r > 0.95) r = 0.95 - l;
    if (t + b > 0.95) b = 0.95 - t;
    return { l, t, r, b };
  }
  /* Het vak van de hele (onbesneden) afbeelding, in dia-eenheden. */
  function fullRect(e) {
    const c = cropOf(e);
    const fw = e.w / (1 - c.l - c.r);
    const fh = e.h / (1 - c.t - c.b);
    return { x: e.x - c.l * fw, y: e.y - c.t * fh, w: fw, h: fh };
  }
  function cropFrom(full, box) {
    const r4 = (v) => Math.round(clamp(v, 0, 0.95) * 10000) / 10000;
    return {
      l: r4((box.x - full.x) / full.w), t: r4((box.y - full.y) / full.h),
      r: r4((full.x + full.w - box.x - box.w) / full.w), b: r4((full.y + full.h - box.y - box.h) / full.h),
    };
  }
  const isCropped = (e) => {
    const c = cropOf(e);
    return c.l + c.t + c.r + c.b > 0.0005;
  };

  /* ---------- Uitlijnen en verdelen ----------
     boxes = [{ x, y, w, h }]; geeft per vak de nieuwe { x, y }. Eén vak lijnt uit op de dia. */
  function align(boxes, mode, W, Hh) {
    if (!boxes.length) return [];
    let x0 = 0;
    let y0 = 0;
    let x1 = W;
    let y1 = Hh;
    if (boxes.length > 1) {
      x0 = Math.min(...boxes.map((b) => b.x));
      y0 = Math.min(...boxes.map((b) => b.y));
      x1 = Math.max(...boxes.map((b) => b.x + b.w));
      y1 = Math.max(...boxes.map((b) => b.y + b.h));
    }
    return boxes.map((b) => {
      let x = b.x;
      let y = b.y;
      if (mode === 'left') x = x0;
      else if (mode === 'center') x = (x0 + x1) / 2 - b.w / 2;
      else if (mode === 'right') x = x1 - b.w;
      else if (mode === 'top') y = y0;
      else if (mode === 'middle') y = (y0 + y1) / 2 - b.h / 2;
      else if (mode === 'bottom') y = y1 - b.h;
      return { x: Math.round(x), y: Math.round(y) };
    });
  }
  /* Verdeelt de ruimte tussen drie of meer vakken gelijk; axis is 'h' of 'v'. */
  function distribute(boxes, axis) {
    const pos = axis === 'v' ? 'y' : 'x';
    const size = axis === 'v' ? 'h' : 'w';
    const out = boxes.map((b) => ({ x: b.x, y: b.y }));
    if (boxes.length < 3) return out;
    const order = boxes.map((b, i) => i).sort((a, b) => boxes[a][pos] - boxes[b][pos]);
    const first = boxes[order[0]];
    const last = boxes[order[order.length - 1]];
    const total = boxes.reduce((s, b) => s + b[size], 0);
    const gap = (last[pos] + last[size] - first[pos] - total) / (boxes.length - 1);
    let at = first[pos];
    for (const i of order) {
      out[i][pos] = Math.round(at);
      at += boxes[i][size] + gap;
    }
    return out;
  }

  /* ---------- Tabellen ----------
     Een tabel is { cells: [[{ html, fill?, al? }]], cw: [fracties die samen 1 zijn], head, band }. */
  const cell = (html) => ({ html: html || '' });
  function makeTable(rows, cols, texts) {
    rows = clamp(rows | 0, 1, 40);
    cols = clamp(cols | 0, 1, 16);
    const cells = [];
    for (let r = 0; r < rows; r++) {
      const row = [];
      for (let c = 0; c < cols; c++) row.push(cell(texts && texts[r] && texts[r][c] != null ? String(texts[r][c]) : ''));
      cells.push(row);
    }
    return { cells, cw: Array(cols).fill(1 / cols), head: true, band: true };
  }
  /* Maakt van een tabel uit een bestand een geldige tabel: rechthoekig en met kolombreedtes die samen 1 zijn. */
  function fixTable(t) {
    let cells = Array.isArray(t.cells) ? t.cells.filter(Array.isArray) : [];
    if (!cells.length) cells = [[cell()]];
    const cols = clamp(Math.max(1, ...cells.map((r) => r.length)), 1, 16);
    cells = cells.slice(0, 40).map((row) => {
      const out = [];
      for (let c = 0; c < cols; c++) {
        const v = row[c];
        out.push(v && typeof v === 'object' ? { ...v, html: String(v.html == null ? '' : v.html) } : cell(v == null ? '' : String(v)));
      }
      return out;
    });
    let cw = Array.isArray(t.cw) && t.cw.length === cols && t.cw.every((v) => Number.isFinite(+v) && +v > 0) ? t.cw.map(Number) : Array(cols).fill(1);
    const sum = cw.reduce((s, v) => s + v, 0);
    cw = cw.map((v) => v / sum);
    t.cells = cells;
    t.cw = cw;
    return t;
  }
  function tableInsertRow(t, at) {
    const cols = t.cw.length;
    at = clamp(at, 0, t.cells.length);
    t.cells.splice(at, 0, Array.from({ length: cols }, () => cell()));
    return t;
  }
  function tableDeleteRow(t, at) {
    if (t.cells.length > 1 && t.cells[at]) t.cells.splice(at, 1);
    return t;
  }
  function tableInsertCol(t, at) {
    const cols = t.cw.length;
    at = clamp(at, 0, cols);
    for (const row of t.cells) row.splice(at, 0, cell());
    const k = cols / (cols + 1);
    t.cw = t.cw.map((v) => v * k);
    t.cw.splice(at, 0, 1 / (cols + 1));
    return t;
  }
  function tableDeleteCol(t, at) {
    if (t.cw.length < 2 || at < 0 || at >= t.cw.length) return t;
    for (const row of t.cells) row.splice(at, 1);
    t.cw.splice(at, 1);
    const sum = t.cw.reduce((s, v) => s + v, 0);
    t.cw = t.cw.map((v) => v / sum);
    return t;
  }

  /* ---------- Grafieken ----------
     Een grafiek is { kind: 'column' | 'bar' | 'line' | 'pie', title, cats: [..], series: [{ name, values: [..] }],
     legend, labels }. */
  const CHART_KINDS = [['column', 'Kolommen'], ['bar', 'Staven'], ['line', 'Lijnen'], ['pie', 'Cirkel']];
  function makeChart(kind) {
    return {
      kind: CHART_KINDS.some((k) => k[0] === kind) ? kind : 'column',
      title: '',
      cats: ['Q1', 'Q2', 'Q3', 'Q4'],
      series: kind === 'pie'
        ? [{ name: 'Omzet', values: [42, 28, 18, 12] }]
        : [{ name: 'Reeks 1', values: [12, 19, 14, 23] }, { name: 'Reeks 2', values: [8, 11, 17, 15] }],
      legend: true,
      labels: kind === 'pie',
    };
  }
  function fixChart(c) {
    if (!CHART_KINDS.some((k) => k[0] === c.kind)) c.kind = 'column';
    c.cats = (Array.isArray(c.cats) ? c.cats : []).slice(0, 40).map((v) => String(v == null ? '' : v));
    if (!c.cats.length) c.cats = [''];
    c.series = (Array.isArray(c.series) ? c.series : []).filter((s) => s && typeof s === 'object').slice(0, 12).map((s) => ({
      ...s,
      name: String(s.name == null ? '' : s.name),
      values: c.cats.map((_, i) => (Array.isArray(s.values) && Number.isFinite(+s.values[i]) && s.values[i] !== '' && s.values[i] != null ? +s.values[i] : 0)),
    }));
    if (!c.series.length) c.series = [{ name: 'Reeks 1', values: c.cats.map(() => 0) }];
    c.title = String(c.title == null ? '' : c.title);
    return c;
  }

  /* Een ronde schaal van (minstens) min tot max met ongeveer `count` stappen. */
  function niceScale(min, max, count) {
    if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1, step: 1 };
    if (min > 0) min = 0;
    if (max < 0) max = 0;
    if (max === min) max = min + 1;
    const raw = (max - min) / (count || 5);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
    const fix = (v) => Math.round(v * 1e9) / 1e9;
    return { min: fix(Math.floor(min / step) * step), max: fix(Math.ceil(max / step) * step), step: fix(step) };
  }
  const fmt = (v) => {
    const r = Math.round(v * 100) / 100;
    const [int, dec] = String(Math.abs(r)).split('.');
    return (r < 0 ? '-' : '') + int.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (dec ? ',' + dec : '');
  };
  const textW = (s, fs) => String(s).length * fs * 0.56;

  /* Tekent de grafiek als SVG-tekst. opt: { fg, palette: [kleuren], font }. */
  function chartSvg(chart, w, h, opt) {
    const c = fixChart({ ...chart });
    opt = opt || {};
    const fg = isColor(opt.fg) ? opt.fg : '#24222b';
    const palette = (opt.palette || []).filter(isColor);
    if (!palette.length) palette.push('#5b4bdb', '#0e8f7e', '#e0562f', '#e8a80c', '#2b7fd9', '#c8325e');
    const color = (i, s) => (s && isColor(s.color) ? s.color : palette[i % palette.length]);
    const font = esc(opt.font || 'system-ui, sans-serif');
    w = Math.max(60, w);
    h = Math.max(40, h);
    const fs = clamp(Math.min(w, h) / 22, 9, 15);
    let out = '<svg viewBox="0 0 ' + n1(w) + ' ' + n1(h) + '" width="' + n1(w) + '" height="' + n1(h) + '" font-family="' + font + '" font-size="' + n1(fs) + '" fill="' + fg + '" role="img" aria-label="' + esc(c.title || 'Grafiek') + '">';
    let top = 8;
    if (c.title) {
      const tfs = fs * 1.35;
      out += '<text x="' + n1(w / 2) + '" y="' + n1(top + tfs) + '" text-anchor="middle" font-size="' + n1(tfs) + '" font-weight="700">' + esc(c.title) + '</text>';
      top += tfs + 10;
    }
    let bottom = h - 8;
    const pie = c.kind === 'pie';
    const legendItems = pie ? c.cats.map((name, i) => ({ name, color: color(i) })) : c.series.map((s, i) => ({ name: s.name, color: color(i, s) }));
    if (c.legend && legendItems.length && (pie || c.series.length > 1)) {
      /* Legenda onderaan, gecentreerd; loopt over meerdere regels als het niet past. */
      const rows = [[]];
      let rowW = 0;
      for (const it of legendItems) {
        const iw = fs * 1.5 + textW(it.name || '–', fs) + fs * 1.2;
        if (rowW + iw > w - 16 && rows[rows.length - 1].length) {
          rows.push([]);
          rowW = 0;
        }
        rows[rows.length - 1].push({ ...it, w: iw });
        rowW += iw;
      }
      const lh = fs * 1.6;
      bottom -= rows.length * lh;
      rows.forEach((row, ri) => {
        let x = (w - row.reduce((s, it) => s + it.w, 0)) / 2;
        const y = bottom + 6 + ri * lh;
        for (const it of row) {
          out += '<rect x="' + n1(x) + '" y="' + n1(y) + '" width="' + n1(fs * 0.9) + '" height="' + n1(fs * 0.9) + '" rx="2" fill="' + it.color + '"/>';
          out += '<text x="' + n1(x + fs * 1.3) + '" y="' + n1(y + fs * 0.82) + '">' + esc(it.name || '–') + '</text>';
          x += it.w;
        }
      });
      bottom -= 4;
    }

    if (pie) {
      const vals = c.series[0].values.map((v) => Math.max(0, v));
      const total = vals.reduce((s, v) => s + v, 0);
      const r = Math.max(4, Math.min(w - 24, bottom - top - 8) / 2);
      const cx = w / 2;
      const cy = top + (bottom - top) / 2;
      let ang = -Math.PI / 2;
      if (total <= 0) out += '<circle cx="' + n1(cx) + '" cy="' + n1(cy) + '" r="' + n1(r) + '" fill="none" stroke="' + fg + '" stroke-opacity="0.3"/>';
      vals.forEach((v, i) => {
        if (v <= 0 || total <= 0) return;
        const a2 = ang + (v / total) * Math.PI * 2;
        const col = color(i);
        if (v === total) out += '<circle cx="' + n1(cx) + '" cy="' + n1(cy) + '" r="' + n1(r) + '" fill="' + col + '"/>';
        else {
          out += '<path d="M' + n1(cx) + ' ' + n1(cy) + 'L' + n1(cx + Math.cos(ang) * r) + ' ' + n1(cy + Math.sin(ang) * r) +
            'A' + n1(r) + ' ' + n1(r) + ' 0 ' + (a2 - ang > Math.PI ? 1 : 0) + ' 1 ' + n1(cx + Math.cos(a2) * r) + ' ' + n1(cy + Math.sin(a2) * r) + 'Z" fill="' + col + '"/>';
        }
        if (c.labels && v / total >= 0.04) {
          const mid = (ang + a2) / 2;
          out += '<text x="' + n1(cx + Math.cos(mid) * r * 0.66) + '" y="' + n1(cy + Math.sin(mid) * r * 0.66 + fs * 0.35) + '" text-anchor="middle" font-weight="700" fill="' + contrast(col) + '">' + Math.round((v / total) * 100) + '%</text>';
        }
        ang = a2;
      });
      return out + '</svg>';
    }

    const all = c.series.flatMap((s) => s.values);
    const scale = niceScale(Math.min(0, ...all), Math.max(0, ...all), 5);
    const ticks = [];
    for (let v = scale.min; v <= scale.max + scale.step / 1000; v += scale.step) ticks.push(Math.round(v * 1e9) / 1e9);
    const horizontal = c.kind === 'bar';
    const valW = Math.max(...ticks.map((t) => textW(fmt(t), fs))) + 8;
    const catW = Math.max(...c.cats.map((t) => textW(t, fs))) + 8;
    const left = 8 + (horizontal ? Math.min(catW, w * 0.3) : valW);
    const right = w - 12;
    top += c.labels ? fs : 4;
    bottom -= fs * 1.5;
    const pw = Math.max(10, right - left);
    const ph = Math.max(10, bottom - top);
    const span = scale.max - scale.min;
    const grid = 'stroke="' + fg + '" stroke-opacity="0.16" stroke-width="1"';
    const axis = 'stroke="' + fg + '" stroke-opacity="0.55" stroke-width="1"';
    const n = c.cats.length;
    const m = c.series.length;

    if (horizontal) {
      const X = (v) => left + ((v - scale.min) / span) * pw;
      for (const t of ticks) {
        out += '<line x1="' + n1(X(t)) + '" y1="' + n1(top) + '" x2="' + n1(X(t)) + '" y2="' + n1(bottom) + '" ' + grid + '/>';
        out += '<text x="' + n1(X(t)) + '" y="' + n1(bottom + fs * 1.2) + '" text-anchor="middle" fill-opacity="0.75">' + fmt(t) + '</text>';
      }
      const band = ph / n;
      const bar = (band * 0.72) / m;
      c.cats.forEach((cat, i) => {
        out += '<text x="' + n1(left - 6) + '" y="' + n1(top + band * (i + 0.5) + fs * 0.35) + '" text-anchor="end" fill-opacity="0.85">' + esc(cat) + '</text>';
        c.series.forEach((s, j) => {
          const v = s.values[i];
          const y = top + band * i + band * 0.14 + bar * j;
          const xa = X(Math.min(0, v));
          const xb = X(Math.max(0, v));
          out += '<rect x="' + n1(xa) + '" y="' + n1(y) + '" width="' + n1(Math.max(0.5, xb - xa)) + '" height="' + n1(Math.max(1, bar - 1)) + '" fill="' + color(j, s) + '"/>';
          if (c.labels) out += '<text x="' + n1(v < 0 ? xa - 4 : xb + 4) + '" y="' + n1(y + bar / 2 + fs * 0.3) + '" text-anchor="' + (v < 0 ? 'end' : 'start') + '" font-size="' + n1(fs * 0.85) + '">' + fmt(v) + '</text>';
        });
      });
      out += '<line x1="' + n1(X(0)) + '" y1="' + n1(top) + '" x2="' + n1(X(0)) + '" y2="' + n1(bottom) + '" ' + axis + '/>';
      return out + '</svg>';
    }

    const Y = (v) => bottom - ((v - scale.min) / span) * ph;
    for (const t of ticks) {
      out += '<line x1="' + n1(left) + '" y1="' + n1(Y(t)) + '" x2="' + n1(right) + '" y2="' + n1(Y(t)) + '" ' + grid + '/>';
      out += '<text x="' + n1(left - 6) + '" y="' + n1(Y(t) + fs * 0.35) + '" text-anchor="end" fill-opacity="0.75">' + fmt(t) + '</text>';
    }
    const band = pw / n;
    /* Categorienamen: sla er zoveel over als nodig is om ze niet te laten overlappen. */
    const skip = Math.max(1, Math.ceil(catW / band));
    c.cats.forEach((cat, i) => {
      if (i % skip) return;
      out += '<text x="' + n1(left + band * (i + 0.5)) + '" y="' + n1(bottom + fs * 1.25) + '" text-anchor="middle" fill-opacity="0.85">' + esc(cat) + '</text>';
    });
    if (c.kind === 'line') {
      c.series.forEach((s, j) => {
        const col = color(j, s);
        const pts = s.values.map((v, i) => [left + band * (i + 0.5), Y(v)]);
        out += '<polyline fill="none" stroke="' + col + '" stroke-width="' + n1(Math.max(2, fs / 5)) + '" stroke-linejoin="round" stroke-linecap="round" points="' + pts.map((p) => n1(p[0]) + ',' + n1(p[1])).join(' ') + '"/>';
        pts.forEach((p, i) => {
          out += '<circle cx="' + n1(p[0]) + '" cy="' + n1(p[1]) + '" r="' + n1(Math.max(2.5, fs / 4)) + '" fill="' + col + '"/>';
          if (c.labels) out += '<text x="' + n1(p[0]) + '" y="' + n1(p[1] - fs * 0.6) + '" text-anchor="middle" font-size="' + n1(fs * 0.85) + '">' + fmt(s.values[i]) + '</text>';
        });
      });
    } else {
      const bar = (band * 0.72) / m;
      c.series.forEach((s, j) => {
        s.values.forEach((v, i) => {
          const x = left + band * i + band * 0.14 + bar * j;
          const ya = Y(Math.max(0, v));
          const yb = Y(Math.min(0, v));
          out += '<rect x="' + n1(x) + '" y="' + n1(ya) + '" width="' + n1(Math.max(1, bar - 1)) + '" height="' + n1(Math.max(0.5, yb - ya)) + '" fill="' + color(j, s) + '"/>';
          if (c.labels) out += '<text x="' + n1(x + bar / 2) + '" y="' + n1(v < 0 ? yb + fs : ya - 4) + '" text-anchor="middle" font-size="' + n1(fs * 0.85) + '">' + fmt(v) + '</text>';
        });
      });
    }
    out += '<line x1="' + n1(left) + '" y1="' + n1(Y(0)) + '" x2="' + n1(right) + '" y2="' + n1(Y(0)) + '" ' + axis + '/>';
    return out + '</svg>';
  }

  /* ---------- Overgangen en animaties ---------- */
  const TRANSITIONS = [['none', 'Geen'], ['fade', 'Vervagen'], ['push', 'Schuiven'], ['wipe', 'Vegen'], ['zoom', 'Zoomen'], ['flip', 'Omslaan']];
  const TRANS_DIRS = [['left', 'Naar links'], ['right', 'Naar rechts'], ['up', 'Omhoog'], ['down', 'Omlaag']];
  const EFFECTS = [['appear', 'Verschijnen', 'Verdwijnen'], ['fade', 'Vervagen', 'Vervagen'], ['fly', 'Invliegen', 'Uitvliegen'], ['zoom', 'Zoomen', 'Zoomen']];
  const FLY_DIRS = [['left', 'Van links', 'Naar links'], ['right', 'Van rechts', 'Naar rechts'], ['top', 'Van boven', 'Naar boven'], ['bottom', 'Van onder', 'Naar onder']];
  const STARTS = [['click', 'Bij klik'], ['with', 'Met vorige'], ['after', 'Na vorige']];
  const has = (list, key) => list.some((x) => x[0] === key);

  function fixTransition(t) {
    if (!t || typeof t !== 'object' || !has(TRANSITIONS, t.type) || t.type === 'none') return null;
    const out = { type: t.type, dur: clamp(Number.isFinite(+t.dur) ? +t.dur : 0.6, 0.1, 5) };
    if (t.type === 'push' || t.type === 'wipe') out.dir = has(TRANS_DIRS, t.dir) ? t.dir : 'left';
    return out;
  }
  /* Houdt alleen geldige animaties over; ids is de verzameling element-id's op de dia. */
  function fixAnims(anims, ids, uid) {
    const out = [];
    for (const a of Array.isArray(anims) ? anims : []) {
      if (!a || typeof a !== 'object' || !ids.has(a.el)) continue;
      const fx = has(EFFECTS, a.fx) ? a.fx : 'fade';
      const item = {
        id: a.id || (uid ? uid() : String(out.length)),
        el: a.el,
        kind: a.kind === 'out' ? 'out' : 'in',
        fx,
        start: has(STARTS, a.start) ? a.start : 'click',
        delay: clamp(Number.isFinite(+a.delay) ? +a.delay : 0, 0, 30),
        dur: clamp(Number.isFinite(+a.dur) ? +a.dur : 0.5, 0.1, 10),
      };
      if (fx === 'fly') item.dir = has(FLY_DIRS, a.dir) ? a.dir : 'left';
      out.push(item);
    }
    return out;
  }

  /* Deelt de animaties van een dia in: auto speelt vanzelf als de dia verschijnt, daarna één stap per klik.
     Elk onderdeel is { a, at, dur } met tijden in milliseconden vanaf het begin van de stap. */
  function buildSteps(anims) {
    const auto = [];
    const steps = [];
    let bucket = auto;
    let base = 0; // het moment waarop de vorige animatie werd gestart (zonder haar vertraging)
    let end = 0; // het moment waarop de vorige animatie klaar is
    for (const a of anims || []) {
      const delay = (a.delay || 0) * 1000;
      const dur = a.fx === 'appear' ? 0 : (a.dur || 0.5) * 1000;
      if (a.start === 'click') {
        bucket = [];
        steps.push(bucket);
        base = 0;
      } else if (a.start === 'after') base = end;
      const at = base + delay;
      bucket.push({ a, at, dur });
      end = at + dur;
    }
    return { auto, steps };
  }
  /* De elementen die onzichtbaar zijn na `n` kliks (n = 0: de automatische animaties zijn gespeeld,
     n = -1: nog helemaal niets gespeeld). Een element dat met een ingang begint, is vooraf verborgen. */
  function hiddenAfter(anims, n) {
    const hidden = new Set();
    const seen = new Set();
    for (const a of anims || []) {
      if (!seen.has(a.el) && a.kind === 'in') hidden.add(a.el);
      seen.add(a.el);
    }
    if (n < 0) return hidden;
    const plan = buildSteps(anims);
    const played = plan.auto.concat(...plan.steps.slice(0, n));
    for (const it of played) {
      if (it.a.kind === 'in') hidden.delete(it.a.el);
      else hidden.add(it.a.el);
    }
    return hidden;
  }
  /* Hoe lang een stap duurt, in milliseconden. */
  const stepLength = (items) => items.reduce((m, it) => Math.max(m, it.at + it.dur), 0);

  /* De begintoestand van een effect (de eindtoestand is het element zoals het op de dia staat).
     e is het element, W de breedte van de dia. Een uitgang speelt hetzelfde in omgekeerde richting. */
  function effectFrom(a, e, W) {
    const op = e.op == null ? 1 : clamp(+e.op, 0.05, 1);
    if (a.fx === 'fade') return { from: { opacity: 0 }, to: { opacity: op } };
    if (a.fx === 'zoom') return { from: { opacity: 0, scale: '0.3' }, to: { opacity: op, scale: '1' } };
    if (a.fx === 'fly') {
      const far = { left: [-(e.x + e.w + 40), 0], right: [W - e.x + 40, 0], top: [0, -(e.y + e.h + 40)], bottom: [0, H - e.y + 40] }[a.dir || 'left'];
      return { from: { translate: Math.round(far[0]) + 'px ' + Math.round(far[1]) + 'px' }, to: { translate: '0px 0px' } };
    }
    return null;
  }

  const api = {
    H, SIZES, widthOf, clamp, esc, isColor, rgb, contrast,
    SHAPES, SHAPE_KEYS, shapePath, textInset,
    linePoints, lineFromPoints, lineParts, snapAngle, dashArray,
    resizeBox, angleTo, cropOf, fullRect, cropFrom, isCropped, align, distribute,
    makeTable, fixTable, tableInsertRow, tableDeleteRow, tableInsertCol, tableDeleteCol,
    CHART_KINDS, makeChart, fixChart, niceScale, chartSvg, fmt,
    TRANSITIONS, TRANS_DIRS, EFFECTS, FLY_DIRS, STARTS, fixTransition, fixAnims, buildSteps, hiddenAfter, stepLength, effectFrom,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PillarDeck = api;
})(typeof window !== 'undefined' ? window : globalThis);
