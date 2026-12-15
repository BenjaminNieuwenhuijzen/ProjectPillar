/* Pillar Draw — meetkunde zonder scherm: vormen, verbindingslijnen, uitlijnen en tekst afbreken.
   Werkt in de browser (window.PillarGeometry) en in Node (module.exports) voor de tests. */
(function (root) {
  'use strict';

  const SHAPES = {
    rect: 'Rechthoek', round: 'Afgeronde rechthoek', pill: 'Begin of einde', ellipse: 'Ellips', diamond: 'Ruit (beslissing)',
    para: 'Parallellogram (invoer)', hex: 'Zeshoek', triangle: 'Driehoek', cyl: 'Cilinder (gegevens)', note: 'Notitie',
  };
  const r2 = (n) => Math.round(n * 100) / 100;

  /* De omtrek van een vorm binnen een vak van w bij h. extra is een lijn die niet wordt opgevuld. */
  function shapePath(kind, w, h) {
    const p = (...xs) => xs.map(r2).join(' ');
    if (kind === 'round' || kind === 'pill') {
      const r = kind === 'pill' ? Math.min(w, h) / 2 : Math.min(14, w / 2, h / 2);
      return { d: `M${p(r, 0)}H${p(w - r)}A${p(r, r)} 0 0 1 ${p(w, r)}V${p(h - r)}A${p(r, r)} 0 0 1 ${p(w - r, h)}H${p(r)}A${p(r, r)} 0 0 1 ${p(0, h - r)}V${p(r)}A${p(r, r)} 0 0 1 ${p(r, 0)}Z` };
    }
    if (kind === 'ellipse') return { d: `M0 ${p(h / 2)}A${p(w / 2, h / 2)} 0 1 1 ${p(w, h / 2)}A${p(w / 2, h / 2)} 0 1 1 0 ${p(h / 2)}Z` };
    if (kind === 'diamond') return { d: `M${p(w / 2, 0)}L${p(w, h / 2)}L${p(w / 2, h)}L${p(0, h / 2)}Z` };
    if (kind === 'triangle') return { d: `M${p(w / 2, 0)}L${p(w, h)}L${p(0, h)}Z` };
    if (kind === 'para') return { d: `M${p(w * 0.2, 0)}H${p(w)}L${p(w * 0.8, h)}H0Z` };
    if (kind === 'hex') return { d: `M${p(w * 0.22, 0)}H${p(w * 0.78)}L${p(w, h / 2)}L${p(w * 0.78, h)}H${p(w * 0.22)}L${p(0, h / 2)}Z` };
    if (kind === 'cyl') {
      const ry = Math.min(h * 0.16, 18);
      return {
        d: `M0 ${p(ry)}A${p(w / 2, ry)} 0 0 1 ${p(w, ry)}V${p(h - ry)}A${p(w / 2, ry)} 0 0 1 0 ${p(h - ry)}Z`,
        extra: `M0 ${p(ry)}A${p(w / 2, ry)} 0 0 0 ${p(w, ry)}`,
      };
    }
    if (kind === 'note') {
      const c = Math.min(18, w / 3, h / 3);
      return { d: `M0 0H${p(w - c)}L${p(w, c)}V${p(h)}H0Z`, extra: `M${p(w - c, 0)}V${p(c)}H${p(w)}` };
    }
    return { d: `M0 0H${p(w)}V${p(h)}H0Z` };
  }
  /* Het deel van de vorm waar tekst in past. */
  function textBox(kind, w, h) {
    const pad = 8;
    const inset = { ellipse: [0.15, 0.15], diamond: [0.22, 0.22], triangle: [0.24, 0.4], para: [0.2, 0], hex: [0.16, 0], pill: [0.08, 0] }[kind] || [0, 0];
    const cyl = kind === 'cyl' ? Math.min(h * 0.16, 18) : 0;
    const x = Math.max(pad, w * inset[0]);
    const top = kind === 'triangle' ? h * 0.4 : Math.max(pad, h * inset[1]) + cyl * 1.6;
    const bottom = kind === 'triangle' ? pad : Math.max(pad, h * inset[1]);
    return { x, y: top, w: Math.max(10, w - 2 * x), h: Math.max(10, h - top - bottom) };
  }

  const center = (s) => ({ x: s.x + s.w / 2, y: s.y + s.h / 2 });
  /* Het punt op de rand van de vorm in de richting van (tx, ty). */
  function anchor(s, tx, ty) {
    const c = center(s);
    const dx = tx - c.x;
    const dy = ty - c.y;
    if (!dx && !dy) return c;
    const a = s.w / 2;
    const b = s.h / 2;
    if (!a || !b) return c;
    let t;
    if (s.kind === 'ellipse') t = 1 / Math.sqrt((dx * dx) / (a * a) + (dy * dy) / (b * b));
    else if (s.kind === 'diamond') t = 1 / (Math.abs(dx) / a + Math.abs(dy) / b);
    else t = Math.min(dx ? a / Math.abs(dx) : Infinity, dy ? b / Math.abs(dy) : Infinity);
    return { x: r2(c.x + dx * t), y: r2(c.y + dy * t) };
  }
  function sideMid(s, side) {
    const c = center(s);
    if (side === 'left') return { x: s.x, y: c.y };
    if (side === 'right') return { x: s.x + s.w, y: c.y };
    if (side === 'top') return { x: c.x, y: s.y };
    return { x: c.x, y: s.y + s.h };
  }
  /* De punten van een lijn. Een eind dat aan een vorm vastzit, volgt die vorm. byId geeft de vorm bij een id. */
  function route(line, byId) {
    const A = line.a && line.a.id ? byId(line.a.id) : null;
    const B = line.b && line.b.id ? byId(line.b.id) : null;
    const pa = A ? center(A) : { x: line.a.x, y: line.a.y };
    const pb = B ? center(B) : { x: line.b.x, y: line.b.y };
    let pts;
    if (line.route === 'hv' || line.route === 'vh') {
      /* Eén hoek: 'hv' gaat eerst opzij en dan op of neer, 'vh' andersom. */
      const h = line.route === 'hv';
      const s = A ? sideMid(A, h ? (pb.x >= pa.x ? 'right' : 'left') : pb.y >= pa.y ? 'bottom' : 'top') : pa;
      const e = B ? sideMid(B, h ? (pb.y >= pa.y ? 'top' : 'bottom') : pb.x >= pa.x ? 'left' : 'right') : pb;
      pts = [s, h ? { x: e.x, y: s.y } : { x: s.x, y: e.y }, e];
    } else if (line.route === 'elbow') {
      /* Twee hoeken. De lijn loopt door de grootste ruimte tussen de vormen; bij gelijke ruimte van boven naar beneden. */
      const ba = A || { x: pa.x, y: pa.y, w: 0, h: 0 };
      const bb = B || { x: pb.x, y: pb.y, w: 0, h: 0 };
      const hgap = Math.max(bb.x - ba.x - ba.w, ba.x - bb.x - bb.w);
      const vgap = Math.max(bb.y - ba.y - ba.h, ba.y - bb.y - bb.h);
      const sideways = hgap <= 0 && vgap <= 0 ? Math.abs(pb.x - pa.x) >= Math.abs(pb.y - pa.y) : hgap > vgap;
      if (sideways) {
        const right = pb.x >= pa.x;
        const s = A ? sideMid(A, right ? 'right' : 'left') : pa;
        const e = B ? sideMid(B, right ? 'left' : 'right') : pb;
        const mid = (s.x + e.x) / 2;
        pts = [s, { x: mid, y: s.y }, { x: mid, y: e.y }, e];
      } else {
        const down = pb.y >= pa.y;
        const s = A ? sideMid(A, down ? 'bottom' : 'top') : pa;
        const e = B ? sideMid(B, down ? 'top' : 'bottom') : pb;
        const mid = (s.y + e.y) / 2;
        pts = [s, { x: s.x, y: mid }, { x: e.x, y: mid }, e];
      }
    } else pts = [A ? anchor(A, pb.x, pb.y) : pa, B ? anchor(B, pa.x, pa.y) : pb];
    return pts.filter((p, i) => i === 0 || p.x !== pts[i - 1].x || p.y !== pts[i - 1].y);
  }
  /* Het punt halverwege een lijn, gemeten langs de lijn; daar staat het bijschrift. */
  function midpoint(pts) {
    if (pts.length < 2) return pts[0] || { x: 0, y: 0 };
    const lens = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y));
    let half = lens.reduce((a, b) => a + b, 0) / 2;
    for (let i = 0; i < lens.length; i++) {
      if (half <= lens[i] || i === lens.length - 1) {
        const t = lens[i] ? Math.min(1, half / lens[i]) : 0;
        return { x: r2(pts[i].x + (pts[i + 1].x - pts[i].x) * t), y: r2(pts[i].y + (pts[i + 1].y - pts[i].y) * t) };
      }
      half -= lens[i];
    }
    return pts[0];
  }
  /* De drie hoekpunten van een pijlpunt die in 'to' eindigt. */
  function arrowHead(from, to, size) {
    const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const ux = (to.x - from.x) / len;
    const uy = (to.y - from.y) / len;
    const bx = to.x - ux * size;
    const by = to.y - uy * size;
    const half = size * 0.45;
    return [{ x: r2(to.x), y: r2(to.y) }, { x: r2(bx - uy * half), y: r2(by + ux * half) }, { x: r2(bx + uy * half), y: r2(by - ux * half) }];
  }

  function distToSegment(p, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }
  const hitLine = (pts, p, tol) => pts.slice(1).some((q, i) => distToSegment(p, pts[i], q) <= tol);
  function normRect(x1, y1, x2, y2) {
    return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
  }
  const intersects = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const contains = (s, p) => p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h;
  const snap = (v, grid) => (grid > 0 ? Math.round(v / grid) * grid : v);
  /* Het kleinste vak om een stel vakken (elk { x, y, w, h }). */
  function bounds(rects) {
    if (!rects.length) return null;
    const x = Math.min(...rects.map((r) => r.x));
    const y = Math.min(...rects.map((r) => r.y));
    return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
  }
  function lineBox(pts) {
    return bounds(pts.map((p) => ({ x: p.x, y: p.y, w: 0, h: 0 })));
  }

  /* Vormen ten opzichte van elkaar uitlijnen: left, center, right, top, middle, bottom. Past x en y aan. */
  function align(shapes, mode) {
    const b = bounds(shapes);
    if (!b) return;
    for (const s of shapes) {
      if (mode === 'left') s.x = b.x;
      else if (mode === 'center') s.x = r2(b.x + (b.w - s.w) / 2);
      else if (mode === 'right') s.x = b.x + b.w - s.w;
      else if (mode === 'top') s.y = b.y;
      else if (mode === 'middle') s.y = r2(b.y + (b.h - s.h) / 2);
      else if (mode === 'bottom') s.y = b.y + b.h - s.h;
    }
  }
  /* Verdeelt de ruimte tussen de vormen gelijk; de buitenste twee blijven staan. axis: 'x' of 'y'. */
  function distribute(shapes, axis) {
    if (shapes.length < 3) return;
    const size = axis === 'x' ? 'w' : 'h';
    const sorted = shapes.slice().sort((a, b) => a[axis] - b[axis]);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const free = last[axis] + last[size] - first[axis] - sorted.reduce((n, s) => n + s[size], 0);
    const gap = free / (sorted.length - 1);
    let at = first[axis];
    for (const s of sorted) {
      s[axis] = r2(at);
      at += s[size] + gap;
    }
  }
  /* Een vak verslepen aan een greep ('nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'). keep houdt de verhouding vast. */
  function resize(rect, handle, dx, dy, min, keep) {
    let { x, y, w, h } = rect;
    const m = min || 8;
    if (handle.includes('e')) w = Math.max(m, rect.w + dx);
    if (handle.includes('s')) h = Math.max(m, rect.h + dy);
    if (handle.includes('w')) {
      w = Math.max(m, rect.w - dx);
      x = rect.x + rect.w - w;
    }
    if (handle.includes('n')) {
      h = Math.max(m, rect.h - dy);
      y = rect.y + rect.h - h;
    }
    if (keep && handle.length === 2 && rect.w && rect.h) {
      const ratio = rect.w / rect.h;
      if (w / h > ratio) h = w / ratio;
      else w = h * ratio;
      if (handle.includes('w')) x = rect.x + rect.w - w;
      if (handle.includes('n')) y = rect.y + rect.h - h;
    }
    return { x: r2(x), y: r2(y), w: r2(w), h: r2(h) };
  }

  /* Breekt tekst af op woordgrenzen. measure(tekst) geeft de breedte in pixels. */
  function wrap(text, maxWidth, measure) {
    const out = [];
    for (const para of String(text == null ? '' : text).split('\n')) {
      let line = '';
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const next = line ? line + ' ' + word : word;
        if (line && measure(next) > maxWidth) {
          out.push(line);
          line = word;
        } else line = next;
        /* Een woord dat alleen al te breed is, wordt in stukken geknipt. */
        while (measure(line) > maxWidth && line.length > 1) {
          let cut = line.length - 1;
          while (cut > 1 && measure(line.slice(0, cut)) > maxWidth) cut--;
          out.push(line.slice(0, cut));
          line = line.slice(cut);
        }
      }
      out.push(line);
    }
    return out;
  }

  const api = { SHAPES, shapePath, textBox, center, anchor, sideMid, route, midpoint, arrowHead, distToSegment, hitLine, normRect, intersects, contains, snap, bounds, lineBox, align, distribute, resize, wrap };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PillarGeometry = api;
})(typeof window !== 'undefined' ? window : globalThis);
