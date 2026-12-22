/* Pillar Sheets — grafieken: van een blok cellen naar een SVG-tekening.
   Pure module zonder DOM: draait in de browser en in Node (tests). */
(function (root) {
  'use strict';

  const TYPES = {
    column: 'Kolommen', bar: 'Staven', line: 'Lijnen', area: 'Vlakken', pie: 'Cirkel', donut: 'Ring', scatter: 'Spreiding',
  };
  const PALETTES = {
    pillar: ['#0e8f7e', '#2b7fd9', '#e8a80c', '#c8325e', '#5b4bdb', '#e0562f', '#5d7c1d', '#9c3fc4'],
    zee: ['#174d88', '#2b7fd9', '#0e8f7e', '#6fb7e9', '#085a4f', '#8fd3c8', '#362c8c', '#a9c4ee'],
    aarde: ['#8e3319', '#e0562f', '#e8a80c', '#8a6406', '#5d7c1d', '#c9a26b', '#7e1d3a', '#b8b08d'],
    bes: ['#7e1d3a', '#c8325e', '#9c3fc4', '#5b4bdb', '#e58aa6', '#5f2579', '#b79bea', '#f0b6c6'],
    grijs: ['#2f2e36', '#55535e', '#7c7a86', '#a3a1ab', '#c5c3cb', '#434343', '#8a8794', '#dcd8cd'],
  };
  const PALETTE_NAMES = { pillar: 'Pillar', zee: 'Zee', aarde: 'Aarde', bes: 'Bes', grijs: 'Grijs' };
  const FONT = 'system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif';
  const INK = '#1d1c22';
  const INK2 = '#55535e';
  const GRID = '#e6e3db';
  const AXIS = '#a9a59a';

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const r2 = (x) => Math.round(x * 100) / 100;
  const fix = (x) => +x.toPrecision(12);

  /* ---------- Asverdeling ---------- */
  function niceNum(x, round) {
    const exp = Math.floor(Math.log10(x));
    const f = x / Math.pow(10, exp);
    let nf;
    if (round) nf = f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10;
    else nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
    return nf * Math.pow(10, exp);
  }

  /* Ronde grenzen en stappen voor een as die lo..hi moet tonen. */
  function niceScale(lo, hi, maxTicks) {
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      lo = 0;
      hi = 1;
    }
    if (lo > hi) [lo, hi] = [hi, lo];
    if (lo === hi) {
      if (lo === 0) hi = 1;
      else if (lo > 0) lo = 0;
      else hi = 0;
    }
    const n = Math.max(2, maxTicks || 6);
    const step = niceNum(niceNum(hi - lo, false) / (n - 1), true);
    const min = fix(Math.floor(fix(lo / step)) * step);
    const max = fix(Math.ceil(fix(hi / step)) * step);
    const ticks = [];
    for (let i = 0; i <= Math.round((max - min) / step) && i < 100; i++) ticks.push(fix(min + i * step));
    return { min, max, step, ticks };
  }

  const NL = typeof Intl !== 'undefined' ? new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 6 }) : null;
  const plain = (v) => (NL ? NL.format(v) : String(v));

  /* ---------- Gegevens uit het celblok ----------
     values: 2D-array met getal | tekst | boolean | null; texts: dezelfde cellen als weergavetekst.
     Reeksen staan in kolommen (of in rijen met spec.byRows). */
  function extract(spec, values, texts) {
    let v = values || [];
    let t = texts || v.map((row) => row.map((x) => (x == null ? '' : String(x))));
    let headerRow = !!spec.headerRow;
    let headerCol = !!spec.headerCol;
    if (spec.byRows) {
      const flip = (m) => (m.length ? m[0].map((_, c) => m.map((row) => row[c])) : []);
      v = flip(v);
      t = flip(t);
      [headerRow, headerCol] = [headerCol, headerRow];
    }
    const r0 = headerRow ? 1 : 0;
    const scatter = spec.type === 'scatter';
    const c0 = headerCol || scatter ? 1 : 0;
    const rows = v.length;
    const cols = rows ? v[0].length : 0;
    const numOf = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
    const categories = [];
    for (let r = r0; r < rows; r++) categories.push(c0 ? String(t[r][0] == null ? '' : t[r][0]) : String(r - r0 + 1));
    const series = [];
    for (let c = c0; c < cols; c++) {
      const name = headerRow && t[0][c] != null && String(t[0][c]) !== '' ? String(t[0][c]) : 'Reeks ' + (c - c0 + 1);
      const vals = [];
      for (let r = r0; r < rows; r++) vals.push(numOf(v[r][c]));
      series.push({ name, values: vals });
    }
    const out = { categories, series };
    if (scatter) {
      out.xs = [];
      for (let r = r0; r < rows; r++) out.xs.push(numOf(v[r][0]));
    }
    return out;
  }

  /* Raadt of het blok een koprij en een kopkolom heeft. */
  function guessHeaders(values) {
    const rows = values.length;
    const cols = rows ? values[0].length : 0;
    const isText = (x) => typeof x === 'string' && x !== '';
    const isNum = (x) => typeof x === 'number';
    let headerRow = false;
    let headerCol = false;
    if (rows > 1) {
      const first = values[0].filter((x) => x != null && x !== '');
      const restNum = values.slice(1).some((row) => row.some(isNum));
      headerRow = first.length > 0 && first.every(isText) && restNum;
    }
    if (cols > 1) {
      const col = values.slice(headerRow ? 1 : 0).map((row) => row[0]).filter((x) => x != null && x !== '');
      headerCol = col.length > 0 && col.every(isText);
    }
    return { headerRow, headerCol };
  }

  /* ---------- Tekenen ---------- */
  const textW = (s, size) => String(s).length * size * 0.56;
  function fit(s, size, max) {
    s = String(s);
    if (textW(s, size) <= max) return s;
    const n = Math.max(1, Math.floor(max / (size * 0.56)) - 1);
    return s.slice(0, n) + '…';
  }
  const text = (x, y, s, o) =>
    '<text x="' + r2(x) + '" y="' + r2(y) + '" font-size="' + (o.size || 11) + '" fill="' + (o.fill || INK2) + '"' +
    (o.anchor ? ' text-anchor="' + o.anchor + '"' : '') + (o.bold ? ' font-weight="600"' : '') +
    (o.rot ? ' transform="rotate(' + o.rot + ' ' + r2(x) + ' ' + r2(y) + ')"' : '') + '>' + esc(s) + '</text>';
  const line = (x1, y1, x2, y2, stroke) =>
    '<line x1="' + r2(x1) + '" y1="' + r2(y1) + '" x2="' + r2(x2) + '" y2="' + r2(y2) + '" stroke="' + stroke + '"/>';

  function colorsFor(spec, n) {
    const base = (Array.isArray(spec.colors) && spec.colors.length ? spec.colors : PALETTES[spec.palette] || PALETTES.pillar)
      .filter((c) => typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c));
    const pal = base.length ? base : PALETTES.pillar;
    const out = [];
    for (let i = 0; i < n; i++) out.push(pal[i % pal.length]);
    return out;
  }

  function legendLayout(items, pos, W, top) {
    if (pos === 'none' || !items.length) return null;
    const widths = items.map((s) => 18 + Math.min(160, textW(s, 11)) + 12);
    if (pos === 'right') {
      const w = Math.min(Math.max(...widths), W * 0.34);
      return { pos, w, x: W - w - 6, y: top, widths };
    }
    /* boven of onder: regels vullen tot de breedte op is */
    const rows = [[]];
    let x = 0;
    items.forEach((s, i) => {
      if (x + widths[i] > W - 24 && rows[rows.length - 1].length) {
        rows.push([]);
        x = 0;
      }
      rows[rows.length - 1].push(i);
      x += widths[i];
    });
    return { pos, rows, h: rows.length * 18 + 4, widths };
  }

  function drawLegend(lg, items, colors, W, y0, round) {
    const out = [];
    const mark = (x, y, c) =>
      round
        ? '<circle cx="' + r2(x + 5) + '" cy="' + r2(y - 4) + '" r="5" fill="' + c + '"/>'
        : '<rect x="' + r2(x) + '" y="' + r2(y - 9) + '" width="10" height="10" rx="2" fill="' + c + '"/>';
    if (lg.pos === 'right') {
      items.forEach((s, i) => {
        const y = lg.y + 12 + i * 18;
        out.push(mark(lg.x, y, colors[i]), text(lg.x + 16, y, fit(s, 11, lg.w - 20), { fill: INK }));
      });
      return out.join('');
    }
    lg.rows.forEach((row, k) => {
      const total = row.reduce((s, i) => s + lg.widths[i], 0);
      let x = (W - total) / 2 + 6;
      const y = y0 + 13 + k * 18;
      for (const i of row) {
        out.push(mark(x, y, colors[i]), text(x + 16, y, fit(items[i], 11, 160), { fill: INK }));
        x += lg.widths[i];
      }
    });
    return out.join('');
  }

  /* Hoeken van de taartpunten: alleen positieve waarden tellen mee. */
  function pieSlices(values) {
    const total = values.reduce((s, v) => s + (v > 0 ? v : 0), 0);
    let a = -Math.PI / 2;
    return values.map((v) => {
      const share = total > 0 && v > 0 ? v / total : 0;
      const slice = { start: a, end: a + share * Math.PI * 2, share };
      a = slice.end;
      return slice;
    });
  }

  function drawPie(out, type, s, colors, box, spec) {
    const cx = (box.left + box.right) / 2;
    const cy = (box.top + box.bottom) / 2;
    const R = Math.max(10, Math.min(box.right - box.left, box.bottom - box.top) / 2 - 6);
    const r = type === 'donut' ? R * 0.56 : 0;
    const slices = pieSlices(s.values.map((v) => v || 0));
    const pt = (a, rad) => r2(cx + Math.cos(a) * rad) + ' ' + r2(cy + Math.sin(a) * rad);
    slices.forEach((sl, i) => {
      if (sl.share <= 0) return;
      if (sl.share >= 0.9999) {
        out.push('<circle cx="' + r2(cx) + '" cy="' + r2(cy) + '" r="' + r2(R) + '" fill="' + colors[i] + '"/>');
        if (r) out.push('<circle cx="' + r2(cx) + '" cy="' + r2(cy) + '" r="' + r2(r) + '" fill="#fff"/>');
      } else {
        const big = sl.end - sl.start > Math.PI ? 1 : 0;
        let d = 'M' + pt(sl.start, R) + 'A' + r2(R) + ' ' + r2(R) + ' 0 ' + big + ' 1 ' + pt(sl.end, R);
        d += r ? 'L' + pt(sl.end, r) + 'A' + r2(r) + ' ' + r2(r) + ' 0 ' + big + ' 0 ' + pt(sl.start, r) + 'Z' : 'L' + r2(cx) + ' ' + r2(cy) + 'Z';
        out.push('<path d="' + d + '" fill="' + colors[i] + '" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/>');
      }
      if (spec.labels !== false && sl.share >= 0.05) {
        const mid = (sl.start + sl.end) / 2;
        const rad = r ? (R + r) / 2 : R * 0.64;
        out.push(text(cx + Math.cos(mid) * rad, cy + Math.sin(mid) * rad + 4, Math.round(sl.share * 100) + '%', { size: 11, fill: '#fff', anchor: 'middle', bold: true }));
      }
    });
  }

  /* Tekent de grafiek. data komt uit extract(); opts: { width, height, format(getal) → tekst }. */
  function render(spec, data, opts) {
    opts = opts || {};
    const W = Math.max(160, Math.round(opts.width || 480));
    const H = Math.max(120, Math.round(opts.height || 300));
    const fmt = opts.format || plain;
    const type = TYPES[spec.type] ? spec.type : 'column';
    const round = type === 'pie' || type === 'donut';
    const out = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H +
      '" font-family="' + FONT + '" role="img" aria-label="' + esc(spec.title || 'Grafiek') + '">',
      '<rect width="' + W + '" height="' + H + '" fill="#ffffff"/>',
    ];
    let top = 10;
    if (spec.title) {
      out.push(text(W / 2, 24, fit(spec.title, 15, W - 24), { size: 15, fill: INK, anchor: 'middle', bold: true }));
      top = 38;
    }
    const series = data.series.filter((s) => s.values.some((v) => v != null));
    if (!series.length || !data.categories.length) {
      out.push(text(W / 2, H / 2, 'Geen getallen in het gekozen bereik', { size: 12, anchor: 'middle' }), '</svg>');
      return out.join('');
    }
    const items = round ? data.categories : series.map((s) => s.name);
    const colors = colorsFor(spec, items.length);
    let legendPos = spec.legend || 'auto';
    if (legendPos === 'auto') legendPos = round ? 'right' : series.length > 1 ? 'bottom' : 'none';
    const lg = legendLayout(items, legendPos, W, top + 4);
    let left = 12;
    let right = W - 12;
    let bottom = H - 10;
    if (lg && lg.pos === 'right') {
      right = lg.x - 10;
      out.push(drawLegend(lg, items, colors, W, 0, round));
    } else if (lg && lg.pos === 'top') {
      out.push(drawLegend(lg, items, colors, W, top - 4, round));
      top += lg.h;
    } else if (lg) {
      bottom -= lg.h;
      out.push(drawLegend(lg, items, colors, W, bottom, round));
    }

    if (round) {
      drawPie(out, type, series[0], colors, { left, right, top, bottom }, spec);
      out.push('</svg>');
      return out.join('');
    }

    /* Assen */
    const horizontal = type === 'bar';
    const scatter = type === 'scatter';
    const stacked = !!spec.stacked && (type === 'column' || type === 'bar' || type === 'area');
    const n = data.categories.length;
    let lo = Infinity;
    let hi = -Infinity;
    if (stacked) {
      for (let i = 0; i < n; i++) {
        let pos = 0;
        let neg = 0;
        for (const s of series) {
          const v = s.values[i] || 0;
          if (v >= 0) pos += v;
          else neg += v;
        }
        lo = Math.min(lo, neg);
        hi = Math.max(hi, pos);
      }
    } else {
      for (const s of series) for (const v of s.values) if (v != null) {
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
    }
    if (type !== 'line' && type !== 'scatter') {
      lo = Math.min(0, lo);
      hi = Math.max(0, hi);
    } else if (lo > 0 && lo < hi * 0.6) lo = 0;
    const xTitle = horizontal ? spec.yTitle : spec.xTitle;
    const yTitle = horizontal ? spec.xTitle : spec.yTitle;
    if (yTitle) left += 16;
    if (xTitle) bottom -= 16;
    const vs = niceScale(lo, hi, horizontal ? P(3, 8, (right - left) / 80) : P(3, 8, (bottom - top - 30) / 34));
    const vLabels = vs.ticks.map((t) => fmt(t));
    let xs = null;
    if (scatter) {
      const list = (data.xs || []).filter((v) => v != null);
      let xlo = list.length ? Math.min(...list) : 0;
      const xhi = list.length ? Math.max(...list) : 1;
      if (xlo > 0 && xlo < xhi * 0.6) xlo = 0;
      xs = niceScale(xlo, xhi, P(3, 8, (right - left) / 80));
    }
    const cats = data.categories;
    if (horizontal) {
      left += Math.min((right - left) * 0.34, Math.max(...cats.map((s) => textW(s, 11))) + 10);
      bottom -= 18;
      right -= textW(vLabels[vLabels.length - 1], 11) / 2;
    } else {
      left += Math.max(...vLabels.map((s) => textW(s, 11))) + 10;
      bottom -= 20;
    }
    top += 6;
    right -= 6;
    const pw = Math.max(10, right - left);
    const ph = Math.max(10, bottom - top);
    const vPos = (v) => (horizontal ? left + ((v - vs.min) / (vs.max - vs.min)) * pw : bottom - ((v - vs.min) / (vs.max - vs.min)) * ph);

    /* Rasterlijnen en waardelabels */
    vs.ticks.forEach((t, i) => {
      const p = vPos(t);
      if (horizontal) out.push(line(p, top, p, bottom, t === 0 ? AXIS : GRID), text(p, bottom + 14, vLabels[i], { anchor: 'middle' }));
      else out.push(line(left, p, right, p, t === 0 ? AXIS : GRID), text(left - 6, p + 4, vLabels[i], { anchor: 'end' }));
    });
    if (yTitle) out.push(text(13, (top + bottom) / 2, fit(yTitle, 11, ph), { anchor: 'middle', rot: -90 }));
    if (xTitle) out.push(text((left + right) / 2, bottom + (horizontal ? 32 : 34), fit(xTitle, 11, pw), { anchor: 'middle' }));

    const zeroV = Math.max(vs.min, Math.min(vs.max, 0));
    const labels = [];
    const label = (x, y, v, anchor, fill) => spec.labels && v != null && labels.push(text(x, y, fmt(v), { size: 10, fill: fill || INK, anchor: anchor || 'middle' }));
    /* Leesbare tekstkleur op een gekleurd vlak. */
    const onColor = (hex) => {
      const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
      if (!m) return '#fff';
      const n = parseInt(m[1], 16);
      return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 ? INK : '#fff';
    };

    if (scatter) {
      const xPos = (v) => left + ((v - xs.min) / (xs.max - xs.min)) * pw;
      xs.ticks.forEach((t) => out.push(line(xPos(t), top, xPos(t), bottom, GRID), text(xPos(t), bottom + 14, plain(t), { anchor: 'middle' })));
      series.forEach((s, k) => {
        s.values.forEach((v, i) => {
          const x = data.xs[i];
          if (v == null || x == null) return;
          out.push('<circle cx="' + r2(xPos(x)) + '" cy="' + r2(vPos(v)) + '" r="4" fill="' + colors[k] + '" fill-opacity="0.85" stroke="#fff"/>');
          label(xPos(x), vPos(v) - 8, v);
        });
      });
    } else if (type === 'column' || type === 'bar') {
      const band = (horizontal ? ph : pw) / n;
      const groups = stacked ? 1 : series.length;
      const inner = band * 0.72;
      const bw = Math.max(1, inner / groups);
      /* categorielabels: sla over wat niet past */
      const widest = Math.max(...cats.map((s) => Math.min(textW(s, 11), 64)));
      const every = Math.max(1, Math.ceil(horizontal ? 14 / band : (widest + 6) / band));
      for (let i = 0; i < n; i++) {
        const start = (horizontal ? top : left) + band * i + (band - inner) / 2;
        let pos = 0;
        let neg = 0;
        series.forEach((s, k) => {
          const v = s.values[i];
          if (v == null) return;
          let a = 0;
          let b = v;
          if (stacked) {
            a = v >= 0 ? pos : neg;
            b = a + v;
            if (v >= 0) pos = b;
            else neg = b;
          }
          const p1 = vPos(a);
          const p2 = vPos(b);
          const off = start + (stacked ? 0 : k * bw);
          const thick = Math.max(1, stacked ? inner : bw - (groups > 1 ? 1 : 0));
          if (horizontal) {
            out.push('<rect x="' + r2(Math.min(p1, p2)) + '" y="' + r2(off) + '" width="' + r2(Math.abs(p2 - p1)) + '" height="' + r2(thick) + '" rx="2" fill="' + colors[k] + '"/>');
            /* Gestapeld: het getal in het vlak zelf, als het past. */
            if (!stacked) label(Math.max(p1, p2) + 4, off + thick / 2 + 3.5, v, 'start');
            else if (Math.abs(p2 - p1) > textW(fmt(v), 10) + 6 && thick >= 12) label((p1 + p2) / 2, off + thick / 2 + 3.5, v, 'middle', onColor(colors[k]));
          } else {
            out.push('<rect x="' + r2(off) + '" y="' + r2(Math.min(p1, p2)) + '" width="' + r2(thick) + '" height="' + r2(Math.abs(p2 - p1)) + '" rx="2" fill="' + colors[k] + '"/>');
            if (!stacked) label(off + thick / 2, v >= 0 ? Math.min(p1, p2) - 4 : Math.max(p1, p2) + 11, v);
            else if (Math.abs(p2 - p1) >= 14 && thick > textW(fmt(v), 10) + 2) label(off + thick / 2, (p1 + p2) / 2 + 3.5, v, 'middle', onColor(colors[k]));
          }
        });
        if (i % every === 0) {
          if (horizontal) out.push(text(left - 6, top + band * i + band / 2 + 4, fit(cats[i], 11, left - 22), { anchor: 'end' }));
          else out.push(text(left + band * i + band / 2, bottom + 14, fit(cats[i], 11, Math.max(band * every - 4, 28)), { anchor: 'middle' }));
        }
      }
    } else {
      /* lijn en vlak */
      const stepX = n > 1 ? pw / (n - 1) : 0;
      const xAt = (i) => (n > 1 ? left + stepX * i : left + pw / 2);
      const widest = Math.max(...cats.map((s) => Math.min(textW(s, 11), 70)));
      const every = Math.max(1, Math.ceil((widest + 8) / Math.max(1, stepX || pw)));
      for (let i = 0; i < n; i += every) {
        out.push(text(xAt(i), bottom + 14, fit(cats[i], 11, Math.max(40, stepX * every - 4)), { anchor: n > 1 && i === 0 ? 'start' : n > 1 && i === n - 1 ? 'end' : 'middle' }));
      }
      const base = new Array(n).fill(0);
      series.forEach((s, k) => {
        const pts = [];
        const floor = [];
        s.values.forEach((v, i) => {
          if (v == null && !stacked) return pts.push(null);
          const b = stacked ? base[i] : 0;
          const y = (v || 0) + b;
          pts.push([xAt(i), vPos(y), v]);
          floor.push([xAt(i), vPos(stacked ? b : zeroV)]);
          if (stacked) base[i] = y;
        });
        /* Onderbroken lijn bij lege cellen: elk stuk apart. */
        const runs = [];
        let run = [];
        pts.forEach((p) => {
          if (p) run.push(p);
          else if (run.length) {
            runs.push(run);
            run = [];
          }
        });
        if (run.length) runs.push(run);
        const join = (list) => list.map((p) => r2(p[0]) + ' ' + r2(p[1])).join('L');
        if (type === 'area' && floor.length) {
          out.push('<path d="M' + join(pts.filter(Boolean)) + 'L' + join(floor.slice().reverse()) + 'Z" fill="' + colors[k] + '" fill-opacity="' + (stacked ? 0.85 : 0.3) + '"/>');
        }
        for (const seg of runs) {
          out.push('<path d="M' + join(seg) + '" fill="none" stroke="' + colors[k] + '" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>');
        }
        pts.forEach((p) => {
          if (!p) return;
          if (type === 'line' && n <= 40) out.push('<circle cx="' + r2(p[0]) + '" cy="' + r2(p[1]) + '" r="3" fill="#fff" stroke="' + colors[k] + '" stroke-width="2"/>');
          label(p[0], p[1] - 8, p[2]);
        });
      });
    }
    if (horizontal) out.push(line(vPos(zeroV), top, vPos(zeroV), bottom, AXIS));
    else out.push(line(left, vPos(zeroV), right, vPos(zeroV), AXIS));
    out.push(labels.join(''), '</svg>');
    return out.join('');
  }
  function P(lo, hi, v) {
    return Math.max(lo, Math.min(hi, Math.floor(v)));
  }

  const api = { TYPES, PALETTES, PALETTE_NAMES, niceScale, extract, guessHeaders, pieSlices, render };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PillarChart = api;
})(typeof window !== 'undefined' ? window : globalThis);
