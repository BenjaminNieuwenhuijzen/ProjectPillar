/* Pillar Sheets — spreadsheet */
(function () {
  'use strict';
  const P = Pillar;
  const F = PillarFormula;
  const el = P.el;
  const $ = (id) => document.getElementById(id);
  const DEF_W = 100;
  const HDR_W = 46;
  const MIN_W = 28;

  /* ---------- Gegevensmodel ----------
     book  = { sheets: [sheet], active }
     sheet = { name, rows, cols, colW: {kolomindex: px}, cells: { A1: { v: 'invoer', s: {opmaak} } } }
     opmaak: b, i, u, al (left|center|right), c (tekstkleur), bg, fs (pt), fmt, dec */
  const newSheet = (name) => ({ name, cells: {}, colW: {}, rows: 100, cols: 26 });

  function sheetFrom(name, rows, colW) {
    const s = newSheet(name);
    rows.forEach((row, r) =>
      row.forEach((cell, c) => {
        if (cell == null || cell === '') return;
        const o = {};
        const raw = Array.isArray(cell) ? cell[0] : cell;
        if (raw != null && raw !== '') o.v = String(raw);
        if (Array.isArray(cell) && cell[1]) o.s = { ...cell[1] };
        s.cells[F.addr(c, r)] = o;
      })
    );
    if (colW) s.colW = colW;
    return s;
  }

  const HEAD = { b: 1, bg: '#cdebe6' };
  const TOTAL = { b: 1, bg: '#efefef', fmt: 'currency' };
  const EUR = { fmt: 'currency' };
  const eurRow = (label, a, b, c, r) => [label, [a, EUR], [b, EUR], [c, EUR], ['=SOM(B' + r + ':D' + r + ')', EUR], ['=GEMIDDELDE(B' + r + ':D' + r + ')', EUR]];
  const totalRow = (label, from, to) => [[label, TOTAL], ...['B', 'C', 'D', 'E', 'F'].map((k) => ['=SOM(' + k + from + ':' + k + to + ')', TOTAL])];
  const nlDate = (d) => String(d.getDate()).padStart(2, '0') + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + d.getFullYear();

  const templates = {
    blank: { title: 'Naamloze spreadsheet', data: () => ({ sheets: [newSheet('Blad1')], active: 0 }) },
    begroting: {
      title: 'Begroting',
      data: () => ({
        active: 0,
        sheets: [
          sheetFrom('Begroting', [
            [['Huishoudbegroting eerste kwartaal', { b: 1, fs: 16 }]],
            [['Vul je eigen bedragen in; de totalen rekenen automatisch mee.', { i: 1, c: '#666666' }]],
            [],
            [['Post', HEAD], ['Januari', { ...HEAD, al: 'right' }], ['Februari', { ...HEAD, al: 'right' }], ['Maart', { ...HEAD, al: 'right' }], ['Kwartaal', { ...HEAD, al: 'right' }], ['Gemiddeld', { ...HEAD, al: 'right' }]],
            [['Inkomsten', { b: 1 }]],
            eurRow('Salaris', 3200, 3200, 3350, 6),
            eurRow('Toeslagen', 180, 180, 180, 7),
            eurRow('Overige inkomsten', 50, 0, 120, 8),
            totalRow('Totaal inkomsten', 6, 8),
            [],
            [['Uitgaven', { b: 1 }]],
            eurRow('Huur of hypotheek', 1150, 1150, 1150, 12),
            eurRow('Energie en water', 210, 195, 180, 13),
            eurRow('Boodschappen', 480, 455, 510, 14),
            eurRow('Verzekeringen', 240, 240, 240, 15),
            eurRow('Vervoer', 130, 160, 125, 16),
            eurRow('Vrije tijd', 150, 220, 90, 17),
            totalRow('Totaal uitgaven', 12, 17),
            [],
            [['Saldo', { b: 1 }], ...['B', 'C', 'D', 'E', 'F'].map((k) => ['=' + k + '9-' + k + '18', { b: 1, fmt: 'currency' }])],
            [['Spaarquote', { i: 1 }], ...['B', 'C', 'D', 'E'].map((k) => ['=ALS(' + k + '9=0;0;' + k + '20/' + k + '9)', { i: 1, fmt: 'percent', dec: 1 }])],
          ], { 0: 210, 4: 110, 5: 110 }),
        ],
      }),
    },
    urenstaat: {
      title: 'Urenstaat',
      data: () => {
        const now = new Date();
        const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
        const day = (i) => nlDate(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
        const D = { fmt: 'date' };
        const line = (i, project, what, hours, rate, r) => [[day(i), D], project, what, [hours, { fmt: 'number', dec: 1 }], [rate, EUR], ['=D' + r + '*E' + r, EUR]];
        return {
          active: 0,
          sheets: [
            sheetFrom('Uren', [
              [['Urenstaat', { b: 1, fs: 16 }]],
              [['Week van', { c: '#666666' }], [day(0), { fmt: 'date', al: 'left' }]],
              [],
              [['Datum', HEAD], ['Project', HEAD], ['Omschrijving', HEAD], ['Uren', { ...HEAD, al: 'right' }], ['Tarief', { ...HEAD, al: 'right' }], ['Bedrag', { ...HEAD, al: 'right' }]],
              line(0, 'Website', 'Ontwerp startpagina', 6, 85, 5),
              line(1, 'Website', 'Bouw contactformulier', '7,5', 85, 6),
              line(2, 'Advies', 'Workshop met het team', 4, 110, 7),
              line(3, 'Website', 'Testen en opleveren', 5, 85, 8),
              line(4, 'Advies', 'Rapportage schrijven', '3,5', 110, 9),
              [],
              [['Totaal', TOTAL], ['', TOTAL], ['', TOTAL], ['=SOM(D5:D9)', { b: 1, bg: '#efefef', fmt: 'number', dec: 1 }], ['', TOTAL], ['=SOM(F5:F9)', TOTAL]],
              [],
              [['Per project', { b: 1 }]],
              ['Website', '', '', ['=SOM.ALS(B5:B9;A14;D5:D9)', { fmt: 'number', dec: 1 }], '', ['=SOM.ALS(B5:B9;A14;F5:F9)', EUR]],
              ['Advies', '', '', ['=SOM.ALS(B5:B9;A15;D5:D9)', { fmt: 'number', dec: 1 }], '', ['=SOM.ALS(B5:B9;A15;F5:F9)', EUR]],
            ], { 0: 110, 2: 220 }),
          ],
        };
      },
    },
    factuur: {
      title: 'Factuur',
      data: () => ({
        active: 0,
        sheets: [
          sheetFrom('Factuur', [
            [['FACTUUR', { b: 1, fs: 18 }]],
            [],
            ['Factuurnummer', ['2027-001', { al: 'left', fmt: 'text' }]],
            ['Factuurdatum', ['=VANDAAG()', { fmt: 'date', al: 'left' }]],
            ['Vervaldatum', ['=B4+30', { fmt: 'date', al: 'left' }]],
            [],
            [['Omschrijving', HEAD], ['Aantal', { ...HEAD, al: 'right' }], ['Prijs', { ...HEAD, al: 'right' }], ['Bedrag', { ...HEAD, al: 'right' }]],
            ['Advies en ontwerp', 12, [85, EUR], ['=B8*C8', EUR]],
            ['Ontwikkeling', 20, [95, EUR], ['=B9*C9', EUR]],
            ['Hosting (per maand)', 3, [25, EUR], ['=B10*C10', EUR]],
            [],
            ['', '', 'Subtotaal', ['=SOM(D8:D10)', EUR]],
            ['', '', 'Btw 21%', ['=D12*21%', EUR]],
            ['', '', ['Totaal', { b: 1 }], ['=D12+D13', { b: 1, fmt: 'currency', bg: '#cdebe6' }]],
          ], { 0: 220, 3: 120 }),
        ],
      }),
    },
  };

  /* ---------- Document laden ---------- */
  const doc = P.openDoc('sheets', templates);
  if (!doc) return;
  let book = doc.data;
  if (!book || !Array.isArray(book.sheets) || !book.sheets.length) book = doc.data = templates.blank.data();
  for (const s of book.sheets) {
    s.cells = s.cells || {};
    s.colW = s.colW || {};
    s.rows = P.clamp(s.rows | 0 || 100, 1, 5000);
    s.cols = P.clamp(s.cols | 0 || 26, 1, 200);
    s.name = String(s.name || 'Blad');
  }
  book.active = P.clamp(book.active | 0, 0, book.sheets.length - 1);
  let sh = book.sheets[book.active];
  const touch = P.autosave(doc, () => book);

  const wrap = $('wrap');
  const table = $('grid');
  const ed = $('cell-editor');
  const fbar = $('fbar-input');
  const namebox = $('namebox');
  const selRange = $('sel-range');
  const selActive = $('sel-active');
  const fillPreview = $('fill-preview');
  let tbody = null;

  /* ---------- Rekenen ---------- */
  const cache = new Map();
  const visiting = new Set();
  const astCache = new Map();
  const usedRowsCache = new Map();
  const sheetIdx = (name) => book.sheets.findIndex((s) => s.name.toLowerCase() === name.toLowerCase());
  const hasValue = (cell) => !!cell && cell.v != null && cell.v !== '';

  function usedRows(si) {
    if (usedRowsCache.has(si)) return usedRowsCache.get(si);
    let max = 0;
    for (const a in book.sheets[si].cells) {
      if (!hasValue(book.sheets[si].cells[a])) continue;
      const p = F.parseAddr(a);
      if (p && p.r + 1 > max) max = p.r + 1;
    }
    usedRowsCache.set(si, max);
    return max;
  }

  function ctxFor(si) {
    const resolve = (sheet) => {
      if (!sheet) return si;
      const i = sheetIdx(sheet);
      if (i < 0) throw new F.FError(F.E.REF);
      return i;
    };
    return {
      cell: (c, r, sheet) => valueAt(resolve(sheet), c, r),
      range(c1, r1, c2, r2, sheet) {
        const i = resolve(sheet);
        if (r2 < 0) r2 = usedRows(i) - 1;
        const rows = [];
        for (let r = r1; r <= r2; r++) {
          const row = [];
          for (let c = c1; c <= c2; c++) row.push(valueAt(i, c, r));
          rows.push(row);
        }
        return rows;
      },
    };
  }

  function valueAt(si, c, r) {
    const a = F.addr(c, r);
    const key = si + '!' + a;
    if (cache.has(key)) return cache.get(key);
    const cell = book.sheets[si].cells[a];
    let v = null;
    if (hasValue(cell)) {
      const raw = String(cell.v);
      if (cell.s && cell.s.fmt === 'text') v = raw;
      else if (raw[0] === '=' && raw.length > 1) {
        if (visiting.has(key)) return new F.FError(F.E.CIRC);
        visiting.add(key);
        try {
          let ast = astCache.get(raw);
          if (ast === undefined) {
            if (astCache.size > 5000) astCache.clear();
            try {
              ast = F.parse(raw.slice(1));
            } catch (e) {
              ast = e instanceof F.FError ? e : new F.FError(F.E.SYNTAX);
            }
            astCache.set(raw, ast);
          }
          v = ast instanceof F.FError ? ast : F.evaluate(ast, ctxFor(si));
        } catch (e) {
          v = e instanceof F.FError ? e : new F.FError(F.E.SYNTAX);
        }
        visiting.delete(key);
      } else v = F.parseLiteral(raw).v;
    }
    cache.set(key, v);
    return v;
  }
  const val = (r, c) => valueAt(book.active, c, r);

  /* ---------- Raster opbouwen en tekenen ---------- */
  const colW = (c) => sh.colW[c] || DEF_W;
  const tdAt = (r, c) => tbody.rows[r].cells[c + 1];
  const safeColor = (c) => (typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c) ? c : '');
  let painted = new Set();

  function tableWidth() {
    let w = HDR_W;
    for (let c = 0; c < sh.cols; c++) w += colW(c);
    table.style.width = w + 'px';
  }

  function build() {
    const parts = ['<colgroup><col style="width:' + HDR_W + 'px">'];
    for (let c = 0; c < sh.cols; c++) parts.push('<col style="width:' + colW(c) + 'px">');
    parts.push('</colgroup><thead><tr><th class="corner" title="Alles selecteren"></th>');
    for (let c = 0; c < sh.cols; c++) parts.push('<th class="ch" data-c="' + c + '" scope="col">' + F.colName(c) + '<i class="col-resize" data-c="' + c + '"></i></th>');
    parts.push('</tr></thead><tbody>');
    for (let r = 0; r < sh.rows; r++) {
      parts.push('<tr><th class="rh" data-r="' + r + '" scope="row">' + (r + 1) + '</th>');
      for (let c = 0; c < sh.cols; c++) parts.push('<td data-r="' + r + '" data-c="' + c + '"></td>');
      parts.push('</tr>');
    }
    parts.push('</tbody>');
    table.innerHTML = parts.join('');
    tbody = table.tBodies[0];
    tableWidth();
    painted = new Set();
  }

  function cellCss(s) {
    let css = '';
    if (s.b) css += 'font-weight:700;';
    if (s.i) css += 'font-style:italic;';
    if (s.u) css += 'text-decoration:underline;';
    if (s.al === 'left' || s.al === 'center' || s.al === 'right') css += 'text-align:' + s.al + ';';
    if (safeColor(s.c)) css += 'color:' + s.c + ';';
    if (safeColor(s.bg)) css += 'background:' + s.bg + ';';
    if (s.fs >= 6 && s.fs <= 48) css += 'font-size:' + +s.fs + 'pt;line-height:1.3;';
    return css;
  }
  const display = (cell, v) => F.format(v, cell && cell.s ? cell.s.fmt : undefined, cell && cell.s ? cell.s.dec : undefined);

  function paint() {
    cache.clear();
    usedRowsCache.clear();
    const next = new Set();
    for (const a in sh.cells) {
      const p = F.parseAddr(a);
      if (!p || p.r >= sh.rows || p.c >= sh.cols) continue;
      const cell = sh.cells[a];
      const v = val(p.r, p.c);
      const td = tdAt(p.r, p.c);
      const text = display(cell, v);
      td.className = v instanceof F.FError ? 'err' : typeof v === 'number' ? 'num' : typeof v === 'boolean' ? 'bool' : '';
      td.style.cssText = cell.s ? cellCss(cell.s) : '';
      // Lange tekst loopt door over lege cellen rechts ervan, net als in andere rekenbladen.
      let room = 0;
      if (typeof v === 'string' && !(cell.s && (cell.s.al === 'center' || cell.s.al === 'right'))) {
        for (let c = p.c + 1; c < sh.cols && c <= p.c + 30 && !hasValue(sh.cells[F.addr(c, p.r)]); c++) room += colW(c);
      }
      if (room) {
        td.textContent = '';
        td.style.overflow = 'visible';
        td.append(el('span', { class: 'spill', text, style: { maxWidth: colW(p.c) + room - 10 + 'px' } }));
      } else td.textContent = text;
      next.add(a);
    }
    for (const a of painted) {
      if (next.has(a)) continue;
      const p = F.parseAddr(a);
      if (!p || p.r >= sh.rows || p.c >= sh.cols) continue;
      const td = tdAt(p.r, p.c);
      td.textContent = '';
      td.className = '';
      td.removeAttribute('style');
    }
    painted = next;
  }

  /* ---------- Selectie ---------- */
  const sel = { ar: 0, ac: 0, fr: 0, fc: 0 };
  const rng = () => ({
    r1: Math.min(sel.ar, sel.fr), r2: Math.max(sel.ar, sel.fr),
    c1: Math.min(sel.ac, sel.fc), c2: Math.max(sel.ac, sel.fc),
  });
  const rangeName = (g) => F.addr(g.c1, g.r1) + (g.r1 !== g.r2 || g.c1 !== g.c2 ? ':' + F.addr(g.c2, g.r2) : '');

  function box(node, r1, c1, r2, c2) {
    const a = tdAt(r1, c1);
    const b = tdAt(r2, c2);
    node.style.left = a.offsetLeft - 1 + 'px';
    node.style.top = a.offsetTop - 1 + 'px';
    node.style.width = b.offsetLeft + b.offsetWidth - a.offsetLeft + 1 + 'px';
    node.style.height = b.offsetTop + b.offsetHeight - a.offsetTop + 1 + 'px';
  }

  function reveal(r, c) {
    const td = tdAt(r, c);
    const top = td.offsetTop - table.tHead.offsetHeight;
    const left = td.offsetLeft - HDR_W;
    if (top < wrap.scrollTop) wrap.scrollTop = top;
    else if (td.offsetTop + td.offsetHeight > wrap.scrollTop + wrap.clientHeight) wrap.scrollTop = td.offsetTop + td.offsetHeight - wrap.clientHeight;
    if (left < wrap.scrollLeft) wrap.scrollLeft = left;
    else if (td.offsetLeft + td.offsetWidth > wrap.scrollLeft + wrap.clientWidth) wrap.scrollLeft = td.offsetLeft + td.offsetWidth - wrap.clientWidth;
  }

  function updateSel(scroll) {
    sel.ar = P.clamp(sel.ar, 0, sh.rows - 1);
    sel.fr = P.clamp(sel.fr, 0, sh.rows - 1);
    sel.ac = P.clamp(sel.ac, 0, sh.cols - 1);
    sel.fc = P.clamp(sel.fc, 0, sh.cols - 1);
    const g = rng();
    box(selRange, g.r1, g.c1, g.r2, g.c2);
    box(selActive, sel.ar, sel.ac, sel.ar, sel.ac);
    selRange.classList.toggle('single', g.r1 === g.r2 && g.c1 === g.c2);
    table.querySelectorAll('th.on').forEach((th) => th.classList.remove('on'));
    const heads = table.tHead.rows[0].cells;
    for (let c = g.c1; c <= g.c2; c++) heads[c + 1].classList.add('on');
    for (let r = g.r1; r <= g.r2; r++) tbody.rows[r].cells[0].classList.add('on');
    if (scroll) reveal(sel.fr, sel.fc);
    if (!edit) {
      namebox.value = rangeName(g);
      const cell = sh.cells[F.addr(sel.ac, sel.ar)];
      fbar.value = hasValue(cell) ? cell.v : '';
    }
    refreshToolbar();
    updateStats();
  }

  function select(r, c, extend) {
    r = P.clamp(r, 0, sh.rows - 1);
    c = P.clamp(c, 0, sh.cols - 1);
    if (!extend) {
      sel.ar = r;
      sel.ac = c;
    }
    sel.fr = r;
    sel.fc = c;
    updateSel(true);
  }

  const styleOf = (r, c) => {
    const cell = sh.cells[F.addr(c, r)];
    return (cell && cell.s) || {};
  };

  function refreshToolbar() {
    const s = styleOf(sel.ar, sel.ac);
    document.querySelectorAll('[data-style]').forEach((b) => {
      b.classList.toggle('on', !!s[b.dataset.style]);
      b.setAttribute('aria-pressed', String(!!s[b.dataset.style]));
    });
    document.querySelectorAll('[data-align]').forEach((b) => b.classList.toggle('on', s.al === b.dataset.align));
    $('sel-format').value = s.fmt || '';
    $('sel-size').value = String(s.fs || 10);
    $('btn-undo').disabled = !undoStack.length;
    $('btn-redo').disabled = !redoStack.length;
  }

  function updateStats() {
    const g = rng();
    const out = $('stats');
    if (g.r1 === g.r2 && g.c1 === g.c2) return (out.textContent = '');
    let sum = 0;
    let n = 0;
    let filled = 0;
    for (const a in sh.cells) {
      const p = F.parseAddr(a);
      if (!p || p.r < g.r1 || p.r > g.r2 || p.c < g.c1 || p.c > g.c2 || !hasValue(sh.cells[a])) continue;
      filled++;
      const v = val(p.r, p.c);
      if (typeof v === 'number') {
        sum += v;
        n++;
      }
    }
    const fmt = styleOf(sel.ar, sel.ac).fmt;
    const show = (x) => F.format(+x.toPrecision(12), fmt === 'currency' || fmt === 'percent' ? fmt : undefined);
    out.textContent = n
      ? 'Som: ' + show(sum) + '   ·   Gemiddelde: ' + show(sum / n) + '   ·   Aantal: ' + filled
      : filled ? 'Aantal: ' + filled : '';
  }

  /* ---------- Wijzigen, ongedaan maken ---------- */
  const undoStack = [];
  const redoStack = [];
  function pushUndo() {
    undoStack.push(JSON.stringify(book));
    if (undoStack.length > 60) undoStack.shift();
    redoStack.length = 0;
  }
  function restoreBook(json) {
    book = doc.data = JSON.parse(json);
    book.active = P.clamp(book.active | 0, 0, book.sheets.length - 1);
    sh = book.sheets[book.active];
    build();
    paint();
    renderTabs();
    updateSel(true);
    touch();
  }
  function undo() {
    if (edit) endEdit(false);
    if (!undoStack.length) return;
    redoStack.push(JSON.stringify(book));
    restoreBook(undoStack.pop());
  }
  function redo() {
    if (edit) endEdit(false);
    if (!redoStack.length) return;
    undoStack.push(JSON.stringify(book));
    restoreBook(redoStack.pop());
  }
  function afterChange() {
    paint();
    updateSel(false);
    touch();
  }

  const numRaw = (n) => String(n).replace('.', ',');

  function setRaw(s, r, c, raw) {
    const a = F.addr(c, r);
    let cell = s.cells[a];
    raw = raw == null ? '' : String(raw);
    if (raw === '') {
      if (cell) {
        delete cell.v;
        if (!cell.s || !Object.keys(cell.s).length) delete s.cells[a];
      }
      return;
    }
    if (!cell) cell = s.cells[a] = {};
    cell.v = raw;
    if (cell.s && cell.s.fmt) return;
    let fmt = null;
    if (raw[0] === '=') {
      if (/^=\s*(VANDAAG|TODAY|DATUM|DATE)\s*\(/i.test(raw)) fmt = 'date';
      else fmt = inheritFormat(s, raw);
    } else fmt = F.parseLiteral(raw).fmt;
    if (fmt) (cell.s || (cell.s = {})).fmt = fmt;
  }

  /* Een formule neemt de notatie over van de cellen waarnaar ze verwijst:
     datum bij optellen en aftrekken van één datum, valuta zolang er niet gedeeld wordt. */
  function inheritFormat(s, raw) {
    let toks;
    try {
      toks = F.tokenize(raw.slice(1));
    } catch (e) {
      return null;
    }
    const fmts = [];
    toks.forEach((t, k) => {
      if (t.t !== 'ref' || (k > 0 && toks[k - 1].t === 'sheet')) return;
      const cell = s.cells[F.addr(t.c, t.r)];
      if (cell && cell.s && cell.s.fmt) fmts.push(cell.s.fmt);
    });
    const ops = new Set(toks.filter((t) => t.t === 'op').map((t) => t.v));
    const calls = toks.some((t) => t.t === 'id');
    if (fmts.filter((f) => f === 'date').length === 1 && !ops.has('*') && !ops.has('/') && !calls) return 'date';
    if (fmts.includes('currency') && !fmts.includes('date') && !ops.has('/')) return 'currency';
    return null;
  }

  function eachInRange(g, fn) {
    for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) fn(r, c, F.addr(c, r));
  }

  function applyStyle(fn) {
    pushUndo();
    eachInRange(rng(), (r, c, a) => {
      const cell = sh.cells[a] || (sh.cells[a] = {});
      const s = cell.s || (cell.s = {});
      fn(s);
      for (const k in s) if (s[k] == null || s[k] === false || s[k] === '') delete s[k];
      if (!Object.keys(s).length) delete cell.s;
      if (!cell.s && !hasValue(cell)) delete sh.cells[a];
    });
    afterChange();
  }

  function clearRange(what) {
    pushUndo();
    eachInRange(rng(), (r, c, a) => {
      const cell = sh.cells[a];
      if (!cell) return;
      if (what === 'style') delete cell.s;
      else delete cell.v;
      if (!cell.s && !hasValue(cell)) delete sh.cells[a];
    });
    afterChange();
  }

  /* ---------- Bewerken van een cel ---------- */
  let edit = null; // { r, c, mode: 'enter' | 'edit', via: 'cell' | 'bar', point }
  const activeInput = () => (edit && edit.via === 'bar' ? fbar : ed);
  let measureCtx = null;
  function textWidth(text, font) {
    measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
    measureCtx.font = font || '13px ' + getComputedStyle(document.body).fontFamily;
    return measureCtx.measureText(text).width;
  }
  function sizeEditor() {
    if (!edit) return;
    const td = tdAt(edit.r, edit.c);
    const max = Math.max(td.offsetWidth, wrap.clientWidth + wrap.scrollLeft - td.offsetLeft - 12);
    ed.style.width = Math.min(max, Math.max(td.offsetWidth + 1, textWidth(ed.value) + 22)) + 'px';
  }

  function startEdit(mode, initial, viaBar) {
    if (edit) return;
    const cell = sh.cells[F.addr(sel.ac, sel.ar)];
    const raw = initial != null ? initial : hasValue(cell) ? cell.v : '';
    sel.fr = sel.ar;
    sel.fc = sel.ac;
    edit = { r: sel.ar, c: sel.ac, mode, via: viaBar ? 'bar' : 'cell', point: null };
    updateSel(true);
    const td = tdAt(edit.r, edit.c);
    ed.style.left = td.offsetLeft - 1 + 'px';
    ed.style.top = td.offsetTop - 1 + 'px';
    ed.style.height = td.offsetHeight + 1 + 'px';
    ed.value = raw;
    fbar.value = raw;
    ed.hidden = false;
    sizeEditor();
    if (!viaBar) {
      ed.focus({ preventScroll: true });
      ed.setSelectionRange(raw.length, raw.length);
    }
  }

  function endEdit(commit, dr, dc, refocus) {
    if (!edit) return;
    const e = edit;
    const raw = activeInput().value;
    edit = null;
    ed.hidden = true;
    if (commit) {
      const cell = sh.cells[F.addr(e.c, e.r)];
      const old = hasValue(cell) ? cell.v : '';
      if (raw !== old) {
        pushUndo();
        setRaw(sh, e.r, e.c, raw);
        paint();
        touch();
      }
    }
    if (refocus !== false) wrap.focus({ preventScroll: true });
    select(e.r + (dr || 0), e.c + (dc || 0));
  }

  function syncFrom(input) {
    const other = input === ed ? fbar : ed;
    other.value = input.value;
    if (edit) edit.point = null;
    sizeEditor();
  }
  ed.addEventListener('input', () => syncFrom(ed));
  fbar.addEventListener('input', () => syncFrom(fbar));
  fbar.addEventListener('focus', () => {
    if (!edit) startEdit('edit', null, true);
    else edit.via = 'bar';
  });
  ed.addEventListener('focus', () => edit && (edit.via = 'cell'));
  function onEditorBlur() {
    setTimeout(() => {
      if (!edit) return;
      const a = document.activeElement;
      if (a === ed || a === fbar) return;
      endEdit(true, 0, 0, false);
    }, 0);
  }
  ed.addEventListener('blur', onEditorBlur);
  fbar.addEventListener('blur', onEditorBlur);

  function editorKey(e) {
    if (!edit) return;
    e.stopPropagation();
    const input = e.currentTarget;
    if (e.key === 'Enter') {
      e.preventDefault();
      endEdit(true, e.shiftKey ? -1 : 1, 0);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      endEdit(true, 0, e.shiftKey ? -1 : 1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      endEdit(false);
    } else if (e.key === 'F2') {
      edit.mode = 'edit';
    } else if (edit.mode === 'enter' && input === ed && ed.value[0] !== '=' && e.key.startsWith('Arrow')) {
      e.preventDefault();
      const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
      endEdit(true, d[0], d[1]);
    }
  }
  ed.addEventListener('keydown', editorKey);
  fbar.addEventListener('keydown', editorKey);

  /* Tijdens het typen van een formule: klik op cellen om verwijzingen in te voegen. */
  function canPoint() {
    if (!edit) return false;
    const input = activeInput();
    const v = input.value;
    if (v[0] !== '=') return false;
    const pos = input.selectionStart;
    if (edit.point && pos === edit.point.e) return true;
    const prev = v.slice(0, pos).replace(/\s+$/, '').slice(-1);
    return prev !== '' && '=+-*/^&(,;:<>'.includes(prev);
  }
  function pointTo(r1, c1, r2, c2) {
    const input = activeInput();
    const text = rangeName({ r1: Math.min(r1, r2), r2: Math.max(r1, r2), c1: Math.min(c1, c2), c2: Math.max(c1, c2) });
    const v = input.value;
    let s = input.selectionStart;
    let e = input.selectionEnd;
    if (edit.point && s === edit.point.e) {
      s = edit.point.s;
      e = edit.point.e;
    }
    input.value = v.slice(0, s) + text + v.slice(e);
    const end = s + text.length;
    input.setSelectionRange(end, end);
    (input === ed ? fbar : ed).value = input.value;
    edit.point = { s, e: end };
    sizeEditor();
  }

  /* ---------- Muis ---------- */
  let drag = null;
  const cellFromPoint = (x, y) => {
    const n = document.elementFromPoint(x, y);
    const td = n && n.closest ? n.closest('#grid td') : null;
    return td ? { r: +td.dataset.r, c: +td.dataset.c } : null;
  };

  wrap.addEventListener('mousedown', (e) => {
    if (e.target === ed || e.target.id === 'btn-grow') return;
    if (e.target.classList.contains('col-resize')) return startColResize(e);
    if (e.target.id === 'fill-handle') return startFill(e);
    const td = e.target.closest('td');
    const th = e.target.closest('th');
    if (e.button === 2) {
      if (edit) endEdit(true, 0, 0);
      const g = rng();
      if (td && !(+td.dataset.r >= g.r1 && +td.dataset.r <= g.r2 && +td.dataset.c >= g.c1 && +td.dataset.c <= g.c2)) select(+td.dataset.r, +td.dataset.c);
      else if (th && th.classList.contains('ch') && !(+th.dataset.c >= g.c1 && +th.dataset.c <= g.c2)) selectCols(+th.dataset.c, +th.dataset.c);
      else if (th && th.classList.contains('rh') && !(+th.dataset.r >= g.r1 && +th.dataset.r <= g.r2)) selectRows(+th.dataset.r, +th.dataset.r);
      return;
    }
    if (td) {
      const r = +td.dataset.r;
      const c = +td.dataset.c;
      e.preventDefault();
      if (edit && canPoint()) {
        drag = { type: 'point', r, c };
        pointTo(r, c, r, c);
        return;
      }
      if (edit) endEdit(true, 0, 0);
      wrap.focus({ preventScroll: true });
      select(r, c, e.shiftKey);
      drag = { type: 'sel' };
    } else if (th) {
      e.preventDefault();
      if (edit) endEdit(true, 0, 0);
      wrap.focus({ preventScroll: true });
      if (th.classList.contains('ch')) {
        const c = +th.dataset.c;
        selectCols(e.shiftKey ? sel.ac : c, c);
        drag = { type: 'cols' };
      } else if (th.classList.contains('rh')) {
        const r = +th.dataset.r;
        selectRows(e.shiftKey ? sel.ar : r, r);
        drag = { type: 'rows' };
      } else {
        sel.ar = 0;
        sel.ac = 0;
        sel.fr = sh.rows - 1;
        sel.fc = sh.cols - 1;
        updateSel(false);
      }
    }
  });
  function selectCols(a, b) {
    sel.ar = 0;
    sel.fr = sh.rows - 1;
    sel.ac = a;
    sel.fc = b;
    updateSel(false);
  }
  function selectRows(a, b) {
    sel.ac = 0;
    sel.fc = sh.cols - 1;
    sel.ar = a;
    sel.fr = b;
    updateSel(false);
  }

  document.addEventListener('mousemove', (e) => {
    if (!drag) return;
    if (drag.type === 'resize') return moveColResize(e);
    const hit = cellFromPoint(e.clientX, e.clientY);
    if (!hit) return;
    if (drag.type === 'sel') {
      if (hit.r !== sel.fr || hit.c !== sel.fc) select(hit.r, hit.c, true);
    } else if (drag.type === 'cols') {
      if (hit.c !== sel.fc) selectCols(sel.ac, hit.c);
    } else if (drag.type === 'rows') {
      if (hit.r !== sel.fr) selectRows(sel.ar, hit.r);
    } else if (drag.type === 'point') {
      pointTo(drag.r, drag.c, hit.r, hit.c);
    } else if (drag.type === 'fill') moveFill(hit);
  });
  document.addEventListener('mouseup', () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.type === 'resize') endColResize(d);
    else if (d.type === 'fill') endFill(d);
  });

  wrap.addEventListener('dblclick', (e) => {
    if (e.target.classList.contains('col-resize')) return autoFit(+e.target.dataset.c);
    if (e.target.closest('td') && !edit) startEdit('edit');
  });

  wrap.addEventListener('contextmenu', (e) => {
    if (e.target === ed) return;
    e.preventDefault();
    const g = rng();
    const nRows = g.r2 - g.r1 + 1;
    const nCols = g.c2 - g.c1 + 1;
    const rowsLabel = nRows > 1 ? nRows + ' rijen' : 'Rij';
    const colsLabel = nCols > 1 ? nCols + ' kolommen' : 'Kolom';
    P.showMenu([
      { label: rowsLabel + ' erboven invoegen', action: () => insertRows(false) },
      { label: rowsLabel + ' eronder invoegen', action: () => insertRows(true) },
      { label: colsLabel + ' links invoegen', action: () => insertCols(false) },
      { label: colsLabel + ' rechts invoegen', action: () => insertCols(true) },
      '-',
      { label: rowsLabel + ' verwijderen', danger: true, action: deleteRows },
      { label: colsLabel + ' verwijderen', danger: true, action: deleteCols },
      '-',
      { label: 'Inhoud wissen', kbd: 'Del', action: () => clearRange('value') },
      { label: 'Opmaak wissen', action: () => clearRange('style') },
    ], e.clientX, e.clientY);
  });

  /* Kolombreedte */
  function startColResize(e) {
    e.preventDefault();
    const c = +e.target.dataset.c;
    drag = { type: 'resize', c, x: e.clientX, w: colW(c) };
  }
  function moveColResize(e) {
    const w = Math.max(MIN_W, drag.w + e.clientX - drag.x);
    sh.colW[drag.c] = Math.round(w);
    table.querySelector('colgroup').children[drag.c + 1].style.width = sh.colW[drag.c] + 'px';
    tableWidth();
    updateSel(false);
  }
  function endColResize() {
    touch();
  }
  function autoFit(c) {
    let w = 40;
    const base = getComputedStyle(document.body).fontFamily;
    for (const a in sh.cells) {
      const p = F.parseAddr(a);
      if (!p || p.c !== c || !hasValue(sh.cells[a])) continue;
      const s = sh.cells[a].s || {};
      const font = (s.b ? '700 ' : '') + ((s.fs || 9.75) * 4) / 3 + 'px ' + base;
      w = Math.max(w, textWidth(display(sh.cells[a], val(p.r, p.c)), font) + 16);
    }
    sh.colW[c] = Math.min(600, Math.ceil(w));
    table.querySelector('colgroup').children[c + 1].style.width = sh.colW[c] + 'px';
    tableWidth();
    updateSel(false);
    touch();
  }

  /* ---------- Doorvoeren met de vulgreep ---------- */
  function startFill(e) {
    e.preventDefault();
    e.stopPropagation();
    if (edit) endEdit(true, 0, 0);
    drag = { type: 'fill', src: rng(), tgt: null };
  }
  function moveFill(hit) {
    const s = drag.src;
    const down = hit.r - s.r2;
    const right = hit.c - s.c2;
    if (down <= 0 && right <= 0) {
      drag.tgt = null;
      fillPreview.hidden = true;
      return;
    }
    drag.tgt = down >= right ? { ...s, r2: hit.r, axis: 'row' } : { ...s, c2: hit.c, axis: 'col' };
    fillPreview.hidden = false;
    box(fillPreview, drag.tgt.r1, drag.tgt.c1, drag.tgt.r2, drag.tgt.c2);
  }
  function endFill(d) {
    fillPreview.hidden = true;
    if (!d.tgt) return;
    pushUndo();
    const s = d.src;
    const t = d.tgt;
    const byRow = t.axis === 'row';
    const lanes = byRow ? [s.c1, s.c2] : [s.r1, s.r2];
    const from = byRow ? s.r1 : s.c1;
    const to = byRow ? s.r2 : s.c2;
    const end = byRow ? t.r2 : t.c2;
    const n = to - from + 1;
    for (let lane = lanes[0]; lane <= lanes[1]; lane++) {
      const at = (k) => (byRow ? F.addr(lane, k) : F.addr(k, lane));
      const src = [];
      for (let k = from; k <= to; k++) src.push(sh.cells[at(k)] || null);
      // Reeks: twee of meer getallen worden doorgeteld, één datum loopt per dag op.
      const lits = src.map((cell) => (hasValue(cell) && cell.v[0] !== '=' && !(cell.s && cell.s.fmt === 'text') ? F.parseLiteral(cell.v) : null));
      const numeric = lits.every((l) => l && typeof l.v === 'number');
      const isDate = numeric && lits[0].fmt === 'date';
      let step = 0;
      if (numeric && n >= 2) step = lits[n - 1].v - lits[n - 2].v;
      else if (isDate) step = 1;
      for (let k = to + 1; k <= end; k++) {
        const i = (k - from) % n;
        const cell = src[i];
        const a = at(k);
        if (!cell) {
          delete sh.cells[a];
          continue;
        }
        const copy = JSON.parse(JSON.stringify(cell));
        if (hasValue(cell)) {
          if (step) {
            const v = +(lits[n - 1].v + step * (k - to)).toPrecision(15);
            const fmt = lits[n - 1].fmt;
            copy.v = fmt === 'date' ? F.format(v, 'date') : fmt === 'percent' ? numRaw(+(v * 100).toPrecision(15)) + '%' : numRaw(v);
          } else if (cell.v[0] === '=') {
            copy.v = F.shift(cell.v, byRow ? k - (from + i) : 0, byRow ? 0 : k - (from + i));
          }
        }
        sh.cells[a] = copy;
      }
    }
    sel.ar = t.r1;
    sel.ac = t.c1;
    sel.fr = t.r2;
    sel.fc = t.c2;
    afterChange();
  }

  /* ---------- Rijen en kolommen invoegen / verwijderen ---------- */
  function structural(axis, at, n) {
    const si = book.active;
    const name = sh.name.toLowerCase();
    const moved = {};
    for (const a in sh.cells) {
      const p = F.parseAddr(a);
      if (!p) continue;
      let v = axis === 'row' ? p.r : p.c;
      if (n < 0 && v === at) continue;
      if (n > 0 && v >= at) v++;
      else if (n < 0 && v > at) v--;
      moved[axis === 'row' ? F.addr(p.c, v) : F.addr(v, p.r)] = sh.cells[a];
    }
    sh.cells = moved;
    if (axis === 'col') {
      const widths = {};
      for (const k in sh.colW) {
        let c = +k;
        if (n < 0 && c === at) continue;
        if (n > 0 && c >= at) c++;
        else if (n < 0 && c > at) c--;
        widths[c] = sh.colW[k];
      }
      sh.colW = widths;
      if (n > 0) sh.cols++;
    } else if (n > 0) sh.rows++;
    book.sheets.forEach((s, i) => {
      for (const a in s.cells) {
        const cell = s.cells[a];
        if (hasValue(cell) && cell.v[0] === '=') {
          cell.v = F.adjust(cell.v, { axis, at, n }, (sheet) => (sheet == null ? i === si : sheet.toLowerCase() === name));
        }
      }
    });
  }
  function restructure(fn) {
    if (edit) endEdit(true, 0, 0);
    pushUndo();
    fn(rng());
    astCache.clear();
    build();
    paint();
    updateSel(false);
    touch();
  }
  const insertRows = (below) => restructure((g) => {
    for (let i = 0; i <= g.r2 - g.r1; i++) structural('row', below ? g.r2 + 1 : g.r1, 1);
  });
  const insertCols = (right) => restructure((g) => {
    for (let i = 0; i <= g.c2 - g.c1; i++) structural('col', right ? g.c2 + 1 : g.c1, 1);
  });
  const deleteRows = () => restructure((g) => {
    for (let i = 0; i <= g.r2 - g.r1; i++) structural('row', g.r1, -1);
    sel.ar = sel.fr = g.r1;
  });
  const deleteCols = () => restructure((g) => {
    for (let i = 0; i <= g.c2 - g.c1; i++) structural('col', g.c1, -1);
    sel.ac = sel.fc = g.c1;
  });

  /* ---------- Sorteren ---------- */
  function currentRegion() {
    const has = (r, c) => r >= 0 && c >= 0 && r < sh.rows && c < sh.cols && hasValue(sh.cells[F.addr(c, r)]);
    const g = { r1: sel.ar, r2: sel.ar, c1: sel.ac, c2: sel.ac };
    let grew = true;
    while (grew) {
      grew = false;
      const rowHas = (r) => { for (let c = g.c1 - 1; c <= g.c2 + 1; c++) if (has(r, c)) return true; return false; };
      const colHas = (c) => { for (let r = g.r1 - 1; r <= g.r2 + 1; r++) if (has(r, c)) return true; return false; };
      if (g.r1 > 0 && rowHas(g.r1 - 1)) { g.r1--; grew = true; }
      if (g.r2 < sh.rows - 1 && rowHas(g.r2 + 1)) { g.r2++; grew = true; }
      if (g.c1 > 0 && colHas(g.c1 - 1)) { g.c1--; grew = true; }
      if (g.c2 < sh.cols - 1 && colHas(g.c2 + 1)) { g.c2++; grew = true; }
    }
    return g;
  }
  function sortRange(desc) {
    if (edit) endEdit(true, 0, 0);
    let g = rng();
    if (g.r1 === g.r2 && g.c1 === g.c2) g = currentRegion();
    const keyCol = sel.ac >= g.c1 && sel.ac <= g.c2 ? sel.ac : g.c1;
    // Een tekstkop boven een kolom met getallen blijft bovenaan staan.
    if (g.r2 > g.r1 && typeof val(g.r1, keyCol) === 'string' && typeof val(g.r1 + 1, keyCol) === 'number') g.r1++;
    if (g.r1 >= g.r2) return P.toast('Selecteer de rijen die je wilt sorteren.');
    pushUndo();
    const rank = (v) => (v == null || v === '' ? 3 : v instanceof F.FError ? 2 : typeof v === 'number' ? 0 : 1);
    const rows = [];
    for (let r = g.r1; r <= g.r2; r++) {
      const cells = [];
      for (let c = g.c1; c <= g.c2; c++) cells.push(sh.cells[F.addr(c, r)] || null);
      rows.push({ r, key: val(r, keyCol), cells });
    }
    rows.sort((a, b) => {
      const ra = rank(a.key);
      const rb = rank(b.key);
      if (ra === 3 || rb === 3) return ra - rb || a.r - b.r;
      let d = ra - rb;
      if (!d && ra === 0) d = a.key - b.key;
      else if (!d && ra === 1) d = String(a.key).localeCompare(String(b.key), 'nl', { numeric: true, sensitivity: 'base' });
      return (desc ? -d : d) || a.r - b.r;
    });
    rows.forEach((row, i) => {
      const r = g.r1 + i;
      row.cells.forEach((cell, j) => {
        const a = F.addr(g.c1 + j, r);
        if (!cell) return delete sh.cells[a];
        if (hasValue(cell) && cell.v[0] === '=') cell.v = F.shift(cell.v, r - row.r, 0);
        sh.cells[a] = cell;
      });
    });
    sel.ar = g.r1;
    sel.fr = g.r2;
    sel.ac = g.c1;
    sel.fc = g.c2;
    sel.ac = keyCol;
    sel.ar = g.r1;
    afterChange();
  }

  /* ---------- Klembord ---------- */
  let clip = null;
  const norm = (t) => t.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  const gridFocused = () => document.activeElement === wrap && !edit;

  function copyToClipboard(e, cut) {
    if (!gridFocused()) return;
    e.preventDefault();
    const g = rng();
    const lines = [];
    const cells = [];
    for (let r = g.r1; r <= g.r2; r++) {
      const line = [];
      for (let c = g.c1; c <= g.c2; c++) {
        const cell = sh.cells[F.addr(c, r)];
        line.push(hasValue(cell) ? display(cell, val(r, c)).replace(/[\t\n]/g, ' ') : '');
        cells.push(cell ? JSON.parse(JSON.stringify(cell)) : null);
      }
      lines.push(line.join('\t'));
    }
    const text = lines.join('\n');
    e.clipboardData.setData('text/plain', text);
    clip = { text: norm(text), g, cells, cut, si: book.active };
  }
  document.addEventListener('copy', (e) => copyToClipboard(e, false));
  document.addEventListener('cut', (e) => copyToClipboard(e, true));
  document.addEventListener('paste', (e) => {
    if (!gridFocused()) return;
    e.preventDefault();
    const text = norm(e.clipboardData.getData('text/plain') || '');
    if (!text && !clip) return;
    pushUndo();
    const g = rng();
    if (clip && clip.text === text) {
      const h = clip.g.r2 - clip.g.r1 + 1;
      const w = clip.g.c2 - clip.g.c1 + 1;
      if (clip.cut) {
        const src = book.sheets[clip.si];
        if (src) eachInRange(clip.g, (r, c, a) => delete src.cells[a]);
      }
      const th = (g.r2 - g.r1 + 1) % h === 0 ? g.r2 - g.r1 + 1 : h;
      const tw = (g.c2 - g.c1 + 1) % w === 0 ? g.c2 - g.c1 + 1 : w;
      for (let i = 0; i < th; i++) {
        for (let j = 0; j < tw; j++) {
          const r = g.r1 + i;
          const c = g.c1 + j;
          if (r >= sh.rows || c >= sh.cols) continue;
          const src = clip.cells[(i % h) * w + (j % w)];
          const a = F.addr(c, r);
          if (!src) {
            delete sh.cells[a];
            continue;
          }
          const copy = JSON.parse(JSON.stringify(src));
          if (!clip.cut && hasValue(copy) && copy.v[0] === '=') {
            copy.v = F.shift(copy.v, r - (clip.g.r1 + (i % h)), c - (clip.g.c1 + (j % w)));
          }
          sh.cells[a] = copy;
        }
      }
      sel.ar = g.r1;
      sel.ac = g.c1;
      sel.fr = Math.min(sh.rows - 1, g.r1 + th - 1);
      sel.fc = Math.min(sh.cols - 1, g.c1 + tw - 1);
      if (clip.cut) clip = null;
    } else {
      const rows = text.split('\n').map((l) => l.split('\t'));
      if (rows.length === 1 && rows[0].length === 1) {
        eachInRange(g, (r, c) => setRaw(sh, r, c, rows[0][0]));
      } else {
        rows.forEach((row, i) =>
          row.forEach((v, j) => {
            if (g.r1 + i < sh.rows && g.c1 + j < sh.cols) setRaw(sh, g.r1 + i, g.c1 + j, v);
          })
        );
        sel.ar = g.r1;
        sel.ac = g.c1;
        sel.fr = Math.min(sh.rows - 1, g.r1 + rows.length - 1);
        sel.fc = Math.min(sh.cols - 1, g.c1 + Math.max(...rows.map((r) => r.length)) - 1);
      }
    }
    afterChange();
  });

  /* ---------- Toetsenbord ---------- */
  function jump(r, c, dr, dc) {
    const has = (y, x) => hasValue(sh.cells[F.addr(x, y)]);
    const inb = (y, x) => y >= 0 && x >= 0 && y < sh.rows && x < sh.cols;
    let nr = r + dr;
    let nc = c + dc;
    if (!inb(nr, nc)) return [r, c];
    if (has(r, c) && has(nr, nc)) {
      while (inb(nr + dr, nc + dc) && has(nr + dr, nc + dc)) {
        nr += dr;
        nc += dc;
      }
      return [nr, nc];
    }
    while (inb(nr, nc) && !has(nr, nc)) {
      nr += dr;
      nc += dc;
    }
    if (!inb(nr, nc)) {
      nr -= dr;
      nc -= dc;
    }
    return [nr, nc];
  }

  wrap.addEventListener('keydown', (e) => {
    if (edit || e.target !== wrap) return;
    const mod = e.ctrlKey || e.metaKey;
    const ARROWS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (ARROWS[e.key]) {
      e.preventDefault();
      const [dr, dc] = ARROWS[e.key];
      const r0 = e.shiftKey ? sel.fr : sel.ar;
      const c0 = e.shiftKey ? sel.fc : sel.ac;
      const [r, c] = mod ? jump(r0, c0, dr, dc) : [r0 + dr, c0 + dc];
      select(r, c, e.shiftKey);
      return;
    }
    const k = e.key.toLowerCase();
    if (mod) {
      if (k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if (k === 'y') { e.preventDefault(); redo(); }
      else if (k === 'b' || k === 'i' || k === 'u') { e.preventDefault(); toggleStyle(k); }
      else if (k === 'a') { e.preventDefault(); sel.ar = 0; sel.ac = 0; sel.fr = sh.rows - 1; sel.fc = sh.cols - 1; updateSel(false); }
      else if (e.key === 'Home') { e.preventDefault(); select(0, 0); }
      return;
    }
    switch (e.key) {
      case 'Enter': e.preventDefault(); select(sel.ar + (e.shiftKey ? -1 : 1), sel.ac); break;
      case 'Tab': e.preventDefault(); select(sel.ar, sel.ac + (e.shiftKey ? -1 : 1)); break;
      case 'Home': e.preventDefault(); select(sel.ar, 0, e.shiftKey); break;
      case 'PageDown': e.preventDefault(); select(sel.ar + 20, sel.ac); break;
      case 'PageUp': e.preventDefault(); select(sel.ar - 20, sel.ac); break;
      case 'Delete':
      case 'Backspace': e.preventDefault(); clearRange('value'); break;
      case 'F2': e.preventDefault(); startEdit('edit'); break;
      default:
        if (e.key.length === 1 && !e.altKey) startEdit('enter', '');
    }
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      common.save(e.shiftKey);
    }
  });

  namebox.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const m = /^([A-Za-z]{1,3})(\d{1,5})(?::([A-Za-z]{1,3})(\d{1,5}))?$/.exec(namebox.value.trim());
    wrap.focus({ preventScroll: true });
    if (!m) return updateSel(false);
    sel.ar = +m[2] - 1;
    sel.ac = F.colIndex(m[1]);
    sel.fr = m[3] ? +m[4] - 1 : sel.ar;
    sel.fc = m[3] ? F.colIndex(m[3]) : sel.ac;
    updateSel(true);
    reveal(sel.ar, sel.ac);
  });
  namebox.addEventListener('focus', () => namebox.select());
  namebox.addEventListener('blur', () => updateSel(false));

  /* ---------- Werkbalk ---------- */
  const toolbar = $('toolbar');
  toolbar.addEventListener('mousedown', (e) => {
    if (!e.target.closest('select, input')) e.preventDefault();
  });
  function commitPending() {
    if (edit) endEdit(true, 0, 0);
  }
  function toggleStyle(key) {
    commitPending();
    const on = !styleOf(sel.ar, sel.ac)[key];
    applyStyle((s) => (s[key] = on ? 1 : null));
  }
  toolbar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.style) toggleStyle(b.dataset.style);
    else if (b.dataset.align) {
      commitPending();
      const same = styleOf(sel.ar, sel.ac).al === b.dataset.align;
      applyStyle((s) => (s.al = same ? null : b.dataset.align));
    }
  });
  $('btn-undo').addEventListener('click', undo);
  $('btn-redo').addEventListener('click', redo);
  $('sel-format').addEventListener('change', (e) => {
    commitPending();
    const fmt = e.target.value;
    applyStyle((s) => {
      s.fmt = fmt || null;
      s.dec = null;
    });
    wrap.focus({ preventScroll: true });
  });
  const selSize = $('sel-size');
  for (const s of [8, 9, 10, 11, 12, 14, 16, 18, 20, 24]) selSize.append(el('option', { value: s, text: s }));
  selSize.addEventListener('change', () => {
    commitPending();
    const fs = +selSize.value;
    applyStyle((s) => (s.fs = fs === 10 ? null : fs));
    wrap.focus({ preventScroll: true });
  });
  function changeDecimals(d) {
    commitPending();
    const s0 = styleOf(sel.ar, sel.ac);
    let base = s0.dec;
    if (base == null) {
      if (s0.fmt === 'number' || s0.fmt === 'currency') base = 2;
      else if (s0.fmt === 'percent') base = 0;
      else {
        const v = val(sel.ar, sel.ac);
        const text = typeof v === 'number' ? F.format(v) : '';
        base = text.includes(',') ? Math.min(10, text.split(',')[1].length) : 0;
      }
    }
    const dec = P.clamp(base + d, 0, 10);
    applyStyle((s) => {
      if (s.fmt !== 'date' && s.fmt !== 'text') s.dec = dec;
    });
  }
  $('btn-dec-less').addEventListener('click', () => changeDecimals(-1));
  $('btn-dec-more').addEventListener('click', () => changeDecimals(1));
  P.colorButton($('btn-color'), {
    value: '#000000', allowNone: true, noneLabel: 'Standaard',
    onPick: (c) => { commitPending(); applyStyle((s) => (s.c = c === 'none' ? null : c)); },
  });
  P.colorButton($('btn-fill'), {
    value: '#fbedc4', allowNone: true, noneLabel: 'Geen opvulling',
    onPick: (c) => { commitPending(); applyStyle((s) => (s.bg = c === 'none' ? null : c)); },
  });

  /* Σ Som: stelt een somformule voor over de getallen boven of links van de cel. */
  $('btn-sum').addEventListener('click', () => {
    commitPending();
    const r = sel.ar;
    const c = sel.ac;
    const isNum = (y, x) => y >= 0 && x >= 0 && typeof val(y, x) === 'number';
    let formula = '=SOM()';
    if (isNum(r - 1, c)) {
      let top = r - 1;
      while (isNum(top - 1, c)) top--;
      formula = '=SOM(' + F.addr(c, top) + ':' + F.addr(c, r - 1) + ')';
    } else if (isNum(r, c - 1)) {
      let left = c - 1;
      while (isNum(r, left - 1)) left--;
      formula = '=SOM(' + F.addr(left, r) + ':' + F.addr(c - 1, r) + ')';
    }
    startEdit('edit', formula);
    if (formula === '=SOM()') ed.setSelectionRange(5, 5);
  });
  $('btn-sort-asc').addEventListener('click', () => sortRange(false));

  const FN_DOCS = [
    ['SOM', 'SUM', '=SOM(A1:A10)', 'Telt getallen op'],
    ['GEMIDDELDE', 'AVERAGE', '=GEMIDDELDE(A1:A10)', 'Gemiddelde van de getallen'],
    ['MIN, MAX, MEDIAAN', 'MIN, MAX, MEDIAN', '=MAX(A1:A10)', 'Kleinste, grootste of middelste waarde'],
    ['AANTAL, AANTALARG', 'COUNT, COUNTA', '=AANTAL(A1:A10)', 'Aantal cellen met een getal, of met inhoud'],
    ['ALS', 'IF', '=ALS(A1>10;"ja";"nee")', 'Kiest een uitkomst op basis van een voorwaarde'],
    ['ALS.FOUT', 'IFERROR', '=ALS.FOUT(A1/B1;0)', 'Vangt een foutwaarde op'],
    ['EN, OF, NIET', 'AND, OR, NOT', '=EN(A1>0;B1>0)', 'Combineert voorwaarden'],
    ['SOM.ALS', 'SUMIF', '=SOM.ALS(A1:A10;"Huur";B1:B10)', 'Telt op wat aan een criterium voldoet'],
    ['AANTAL.ALS', 'COUNTIF', '=AANTAL.ALS(A1:A10;">5")', 'Telt cellen die aan een criterium voldoen'],
    ['GEMIDDELDE.ALS', 'AVERAGEIF', '=GEMIDDELDE.ALS(A1:A10;">0")', 'Gemiddelde met criterium'],
    ['VERT.ZOEKEN', 'VLOOKUP', '=VERT.ZOEKEN(D1;A1:B10;2;ONWAAR)', 'Zoekt een waarde op in de eerste kolom'],
    ['X.ZOEKEN', 'XLOOKUP', '=X.ZOEKEN(D1;A1:A10;B1:B10)', 'Zoekt in de ene kolom, geeft de andere terug'],
    ['INDEX, VERGELIJKEN', 'INDEX, MATCH', '=INDEX(B1:B10;VERGELIJKEN(D1;A1:A10;0))', 'Positie zoeken en waarde ophalen'],
    ['AFRONDEN', 'ROUND', '=AFRONDEN(A1;2)', 'Rondt af op een aantal decimalen'],
    ['ABS, WORTEL, MACHT, REST', 'ABS, SQRT, POWER, MOD', '=WORTEL(16)', 'Rekenfuncties'],
    ['LENGTE, LINKS, RECHTS, DEEL', 'LEN, LEFT, RIGHT, MID', '=LINKS(A1;3)', 'Delen van een tekst'],
    ['HOOFDLETTERS, KLEINE.LETTERS', 'UPPER, LOWER', '=HOOFDLETTERS(A1)', 'Zet tekst om'],
    ['TEKST.SAMENVOEGEN', 'CONCAT', '=TEKST.SAMENVOEGEN(A1;" ";B1)', 'Plakt teksten aan elkaar (of gebruik &)'],
    ['VANDAAG, NU', 'TODAY, NOW', '=VANDAAG()', 'Huidige datum of datum en tijd'],
    ['DATUM, JAAR, MAAND, DAG', 'DATE, YEAR, MONTH, DAY', '=DATUM(2027;1;31)', 'Datums opbouwen en uitpluizen'],
    ['WEEKDAG, DAGEN', 'WEEKDAY, DAYS', '=DAGEN(B1;A1)', 'Dag van de week, dagen tussen twee datums'],
  ];
  function showFunctions() {
    const tbl = el('table', { class: 'fn-table' },
      el('thead', null, el('tr', null, el('th', { text: 'Functie' }), el('th', { text: 'Voorbeeld' }), el('th', { text: 'Wat het doet' }))),
      el('tbody', null, FN_DOCS.map((f) =>
        el('tr', null,
          el('td', null, f[0], el('div', { style: { fontWeight: '400', color: 'var(--ink-3)', fontSize: '11px' }, text: f[1] })),
          el('td', null, el('code', { text: f[2] })),
          el('td', { text: f[3] })
        )
      ))
    );
    P.dialog({
      title: 'Functies in Pillar Sheets', wide: true,
      content: el('div', null,
        el('p', { text: 'Begin een formule met =. Nederlandse en Engelse functienamen werken allebei. Scheid argumenten met ; en gebruik een komma voor decimalen. Verwijs naar een ander blad met Bladnaam!A1.' }),
        tbl
      ),
      buttons: [{ label: 'Sluiten', primary: true, value: null }],
    });
  }
  $('btn-functions').addEventListener('click', showFunctions);

  /* ---------- Werkbladen ---------- */
  const tabs = $('tabs');
  function renderTabs() {
    tabs.textContent = '';
    book.sheets.forEach((s, i) => {
      const b = el('button', { type: 'button', role: 'tab', class: 'tab' + (i === book.active ? ' on' : ''), text: s.name, 'aria-selected': String(i === book.active), title: 'Dubbelklik om de naam te wijzigen' });
      b.addEventListener('click', () => switchSheet(i));
      b.addEventListener('dblclick', () => renameSheet(i));
      b.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        P.showMenu([
          { label: 'Naam wijzigen', icon: 'edit', action: () => renameSheet(i) },
          { label: 'Dupliceren', icon: 'copy', action: () => duplicateSheet(i) },
          '-',
          { label: 'Verwijderen', icon: 'trash', danger: true, disabled: book.sheets.length < 2, action: () => deleteSheet(i) },
        ], e.clientX, e.clientY);
      });
      tabs.append(b);
    });
  }
  function switchSheet(i) {
    if (edit) endEdit(true, 0, 0);
    if (i === book.active) return;
    book.active = i;
    sh = book.sheets[i];
    sel.ar = sel.ac = sel.fr = sel.fc = 0;
    build();
    paint();
    renderTabs();
    wrap.scrollTop = wrap.scrollLeft = 0;
    updateSel(false);
    touch();
  }
  function uniqueName(base) {
    let n = book.sheets.length + 1;
    let name = base || 'Blad' + n;
    while (sheetIdx(name) >= 0) name = (base ? base + ' ' : 'Blad') + ++n;
    return name;
  }
  async function renameSheet(i) {
    const old = book.sheets[i].name;
    const input = await P.prompt({ title: 'Blad een andere naam geven', label: 'Naam', value: old, okLabel: 'Opslaan' });
    if (input == null) return;
    const name = input.trim().slice(0, 40);
    if (!name || name === old) return;
    if (/['!:[\]*?/\\]/.test(name)) return P.toast('Een bladnaam mag deze tekens niet bevatten: \' ! : [ ] * ? / \\');
    const j = sheetIdx(name);
    if (j >= 0 && j !== i) return P.toast('Er bestaat al een blad met deze naam.');
    pushUndo();
    for (const s of book.sheets) {
      for (const a in s.cells) {
        const cell = s.cells[a];
        if (hasValue(cell) && cell.v[0] === '=') cell.v = F.renameSheet(cell.v, old, name);
      }
    }
    book.sheets[i].name = name;
    astCache.clear();
    renderTabs();
    afterChange();
  }
  function addSheet() {
    if (edit) endEdit(true, 0, 0);
    pushUndo();
    book.sheets.push(newSheet(uniqueName()));
    switchSheet(book.sheets.length - 1);
  }
  function duplicateSheet(i) {
    pushUndo();
    const copy = JSON.parse(JSON.stringify(book.sheets[i]));
    copy.name = uniqueName(copy.name + ' kopie');
    book.sheets.splice(i + 1, 0, copy);
    book.active = -1;
    switchSheet(i + 1);
  }
  async function deleteSheet(i) {
    if (book.sheets.length < 2) return;
    const ok = await P.confirm({ title: 'Blad verwijderen?', text: '“' + book.sheets[i].name + '” en alle inhoud ervan worden verwijderd.', okLabel: 'Verwijderen', danger: true });
    if (!ok) return;
    pushUndo();
    book.sheets.splice(i, 1);
    book.active = -1;
    switchSheet(Math.min(i, book.sheets.length - 1));
  }
  $('btn-add-sheet').addEventListener('click', addSheet);
  $('btn-grow').addEventListener('click', () => {
    if (sh.rows >= 5000) return P.toast('Het maximum van 5000 rijen is bereikt.');
    pushUndo();
    sh.rows = Math.min(5000, sh.rows + 100);
    build();
    paint();
    updateSel(false);
    touch();
  });

  /* ---------- CSV, afdrukken en bestand ---------- */
  function usedRange(s) {
    let r = -1;
    let c = -1;
    for (const a in s.cells) {
      if (!hasValue(s.cells[a])) continue;
      const p = F.parseAddr(a);
      if (!p) continue;
      r = Math.max(r, p.r);
      c = Math.max(c, p.c);
    }
    return { r, c };
  }

  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const firstLine = text.split(/\r?\n/, 1)[0];
    const count = (d) => firstLine.split(d).length - 1;
    const delim = [';', '\t', ','].sort((a, b) => count(b) - count(a))[0];
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i++;
          } else quoted = false;
        } else field += ch;
      } else if (ch === '"' && field === '') quoted = true;
      else if (ch === delim) {
        row.push(field);
        field = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else field += ch;
    }
    if (field !== '' || row.length) {
      row.push(field);
      rows.push(row);
    }
    return rows;
  }

  async function importCSV() {
    const f = await P.pickFile('.csv,.tsv,.txt,text/csv');
    if (!f) return;
    const rows = parseCSV(await f.text());
    if (!rows.length) return P.toast('Dit bestand bevat geen gegevens.');
    if (rows.length > 5000) return P.toast('Dit bestand heeft meer dan 5000 rijen en is te groot voor deze demo.');
    if (edit) endEdit(true, 0, 0);
    pushUndo();
    const s = newSheet(uniqueName(f.name.replace(/\.[^.]+$/, '').replace(/['!:[\]*?/\\]/g, ' ').slice(0, 30) || null));
    const width = Math.max(...rows.map((r) => r.length));
    s.rows = Math.max(100, rows.length + 20);
    s.cols = P.clamp(width, 26, 200);
    rows.forEach((row, r) => row.forEach((v, c) => c < s.cols && v !== '' && setRaw(s, r, c, v[0] === '=' ? "'" + v : v)));
    book.sheets.push(s);
    switchSheet(book.sheets.length - 1);
    P.toast(rows.length + ' rijen geïmporteerd in blad “' + s.name + '”');
  }

  function exportCSV() {
    if (edit) endEdit(true, 0, 0);
    const u = usedRange(sh);
    const lines = [];
    for (let r = 0; r <= u.r; r++) {
      const line = [];
      for (let c = 0; c <= u.c; c++) {
        const cell = sh.cells[F.addr(c, r)];
        const v = val(r, c);
        const fmt = cell && cell.s ? cell.s.fmt : undefined;
        let text = v == null ? '' : typeof v === 'number' && fmt !== 'date' && fmt !== 'percent' ? F.format(v) : display(cell, v);
        if (/[";\n\r]/.test(text)) text = '"' + text.replace(/"/g, '""') + '"';
        line.push(text);
      }
      lines.push(line.join(';'));
    }
    P.download(P.safeName(doc.title) + (book.sheets.length > 1 ? ' - ' + P.safeName(sh.name) : '') + '.csv', '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');
  }

  window.addEventListener('beforeprint', () => {
    const area = $('print-area');
    area.textContent = '';
    const u = usedRange(sh);
    area.append(el('h1', { text: doc.title + (book.sheets.length > 1 ? ' — ' + sh.name : '') }));
    const t = el('table');
    for (let r = 0; r <= u.r; r++) {
      const tr = el('tr');
      for (let c = 0; c <= u.c; c++) {
        const cell = sh.cells[F.addr(c, r)];
        const v = val(r, c);
        const td = el('td', { text: display(cell, v) });
        td.style.cssText = (typeof v === 'number' ? 'text-align:right;' : '') + (cell && cell.s ? cellCss(cell.s) : '');
        tr.append(td);
      }
      t.append(tr);
    }
    area.append(t);
  });

  const common = P.fileMenuCommon(doc, () => {
    if (edit) endEdit(true, 0, 0);
    touch.flush();
    doc.data = book;
  });
  P.mountAppBar({
    type: 'sheets', doc, onTitle: touch, file: common,
    menus: [
      {
        label: 'Bestand',
        items: () => [
          common.newDoc,
          common.openPillar,
          { label: 'CSV-bestand importeren…', icon: 'upload', action: importCSV },
          '-',
          common.savePillar,
          common.saveAs,
          { label: 'Dit blad ' + P.exportVerb.toLowerCase() + ' als CSV', icon: 'download', action: exportCSV },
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
          { label: 'Inhoud wissen', kbd: 'Del', action: () => clearRange('value') },
          { label: 'Opmaak wissen', icon: 'clear', action: () => clearRange('style') },
        ],
      },
      {
        label: 'Invoegen',
        items: [
          { label: 'Rij erboven', action: () => insertRows(false) },
          { label: 'Rij eronder', action: () => insertRows(true) },
          { label: 'Kolom links', action: () => insertCols(false) },
          { label: 'Kolom rechts', action: () => insertCols(true) },
          '-',
          { label: 'Rij verwijderen', danger: true, action: deleteRows },
          { label: 'Kolom verwijderen', danger: true, action: deleteCols },
          '-',
          { label: 'Nieuw blad', icon: 'plus', action: addSheet },
        ],
      },
      {
        label: 'Gegevens',
        items: [
          { label: 'Sorteren van A naar Z', icon: 'sort', action: () => sortRange(false) },
          { label: 'Sorteren van Z naar A', icon: 'sort', action: () => sortRange(true) },
          '-',
          { label: 'Overzicht van functies', icon: 'fx', action: showFunctions },
        ],
      },
    ],
  });

  /* ---------- Start ---------- */
  P.hydrateIcons();
  build();
  paint();
  renderTabs();
  updateSel(false);
  P.showStatus(doc, 'Nieuwe spreadsheet');
  wrap.focus({ preventScroll: true });
  window.addEventListener('resize', () => updateSel(false));
})();
