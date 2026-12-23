/* Pillar Sheets — spreadsheet */
(function () {
  'use strict';
  const P = Pillar;
  const F = PillarFormula;
  const O = PillarSheetOps;
  const C = PillarChart;
  const el = P.el;
  const $ = (id) => document.getElementById(id);
  const DEF_W = 100;
  const HDR_W = 46;
  const MIN_W = 28;
  const DEF_H = 24;
  const MAX_FREEZE_ROWS = 20;
  const MAX_FREEZE_COLS = 10;

  P.addIcons({
    wrapText: 'M4 6h16M4 12h13a3 3 0 0 1 0 6h-4M15 16l-2 2 2 2M4 18h5',
    mergeCells: 'M4 5h16v14H4zM9 12H5.5M7.5 10l-2 2 2 2M15 12h3.5M16.5 10l2 2-2 2M12 5v3M12 16v3',
    borders: 'M4 4h16v16H4zM12 4v16M4 12h16',
    freeze: 'M4 4h16v16H4zM4 9h16M9 4v16',
    filter: 'M4 5h16l-6.5 7.5V18l-3 1.5v-7z',
    vTop: 'M5 5h14M12 19V9M8.5 12.5 12 9l3.5 3.5',
    vMiddle: 'M5 12h14M12 3v5M9.5 5.5 12 8l2.5-2.5M12 21v-5M9.5 18.5 12 16l2.5 2.5',
    vBottom: 'M5 19h14M12 5v10M8.5 11.5 12 15l3.5-3.5',
  });

  /* ---------- Gegevensmodel ----------
     Alle rij- en kolomnummers tellen vanaf 0; bereiken zijn tekst in A1-notatie ('B2:D9'); maten zijn pixels.
     book  = { sheets: [sheet], active }
     sheet = { name, rows, cols,
               cells:  { A1: { v: 'invoer als tekst', s: {opmaak} } }   formules beginnen met =, getallen met een komma
               colW:   { kolomindex: px }   (standaard 100)      rowH: { rijindex: px }   (minimale hoogte, standaard 24)
               merges: [{ r, c, rs, cs }]   linkerbovencel en aantal rijen en kolommen; alleen die cel heeft een waarde
               freeze: { rows, cols }       aantal vastgezette rijen en kolommen
               cf:     [{ range, kind: 'cell', op, v1, v2, s: { c, bg, b, i, u } }
                        | { range, kind: 'scale', min, mid, max }   kleuren, mid mag null zijn
                        | { range, kind: 'bar', color }]            de bovenste regel wint
               valid:  [{ range, type: 'list', list: [tekst] | src: 'F2:F9', strict: 1|0 }
                        | { range, type: 'number'|'whole', min, max, strict: 1|0 }]
               filter: null | { range, hide: { kolomindex: [weergaveteksten die verborgen zijn] } }   eerste rij = koprij
               charts: [{ id, type, range, x, y, w, h, title, xTitle, yTitle, legend, palette,
                          headerRow, headerCol, byRows, stacked, labels }]   x en y vanaf de linkerbovenhoek van A1 }
     opmaak: b, i, u (1), al (left|center|right), va (top|bottom, anders midden), wrap (1), c (tekstkleur), bg,
             fs (pt, standaard 10), fmt (number|currency|percent|date|time|datetime|text), dec (decimalen),
             bd: { t, r, b, l } met per zijde { w: 1–3 px, st: solid|dashed|dotted|double, c: kleur }.
     Een lijn tussen twee cellen staat bij één van beide; randen van een samengevoegd blok staan bij de cellen
     aan de rand van het blok. */
  const newSheet = (name) => ({
    name, cells: {}, colW: {}, rowH: {}, rows: 100, cols: 26,
    merges: [], freeze: { rows: 0, cols: 0 }, cf: [], valid: [], filter: null, charts: [],
  });

  /* Vult ontbrekende velden aan (oudere bestanden) en gooit weg wat niet klopt. */
  function normSheet(s) {
    const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
    const list = (x) => (Array.isArray(x) ? x.filter((y) => y && typeof y === 'object') : []);
    s.cells = obj(s.cells);
    s.colW = obj(s.colW);
    s.rowH = obj(s.rowH);
    s.rows = P.clamp(s.rows | 0 || 100, 1, 5000);
    s.cols = P.clamp(s.cols | 0 || 26, 1, 200);
    s.name = String(s.name || 'Blad');
    s.merges = O.cleanMerges(s.merges, s.rows, s.cols);
    const fz = obj(s.freeze);
    s.freeze = { rows: P.clamp(fz.rows | 0, 0, Math.min(MAX_FREEZE_ROWS, s.rows - 1)), cols: P.clamp(fz.cols | 0, 0, Math.min(MAX_FREEZE_COLS, s.cols - 1)) };
    s.cf = list(s.cf).filter((r) => O.parseRange(r.range));
    s.valid = list(s.valid).filter((r) => O.parseRange(r.range));
    s.charts = list(s.charts);
    for (const ch of s.charts) {
      ch.id = String(ch.id || P.uid());
      ch.x = Math.max(0, +ch.x || 0);
      ch.y = Math.max(0, +ch.y || 0);
      ch.w = P.clamp(+ch.w || 480, 200, 1600);
      ch.h = P.clamp(+ch.h || 300, 140, 1200);
    }
    s.filter = s.filter && O.parseRange(s.filter.range) ? { range: s.filter.range, hide: obj(s.filter.hide) } : null;
    return s;
  }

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
  book.sheets = book.sheets.filter((s) => s && typeof s === 'object');
  if (!book.sheets.length) book.sheets.push(newSheet('Blad1'));
  book.sheets.forEach(normSheet);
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
  const chartLayer = $('charts');
  const dvBtn = $('dv-btn');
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
  const mergeOf = (r, c) => (sh.merges.length ? O.mergeAt(sh.merges, r, c) : null);
  /* De cel die op het scherm staat: bij een samenvoeging de linkerbovencel. */
  function anchorOf(r, c) {
    const m = mergeOf(r, c);
    return m ? { r: m.r, c: m.c } : { r, c };
  }
  let hiddenRows = new Set(); // rijen die het filter verbergt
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
      const h = +sh.rowH[r];
      parts.push('<tr' + (h > DEF_H ? ' style="height:' + Math.min(600, h) + 'px"' : '') + '><th class="rh" data-r="' + r + '" scope="row">' + (r + 1) + '<i class="row-resize" data-r="' + r + '"></i></th>');
      for (let c = 0; c < sh.cols; c++) parts.push('<td data-r="' + r + '" data-c="' + c + '"></td>');
      parts.push('</tr>');
    }
    parts.push('</tbody>');
    table.innerHTML = parts.join('');
    tbody = table.tBodies[0];
    for (const m of sh.merges) {
      const td = tdAt(m.r, m.c);
      td.rowSpan = m.rs;
      td.colSpan = m.cs;
      for (let r = m.r; r < m.r + m.rs; r++) for (let c = m.c; c < m.c + m.cs; c++) if (r !== m.r || c !== m.c) tdAt(r, c).hidden = true;
    }
    tableWidth();
    painted = new Set();
    hiddenRows = new Set();
    applyFreeze();
  }

  /* ---------- Titels blokkeren ----------
     De vastgezette rijen en kolommen blijven staan met position: sticky; de regels daarvoor staan in
     een eigen stijlblad, zodat het tekenen van de cellen er niets van hoeft te weten. */
  const freezeCss = document.head.appendChild(document.createElement('style'));
  const frozen = { rows: 0, cols: 0 };
  function applyFreeze() {
    frozen.rows = Math.min(sh.freeze.rows, sh.rows - 1);
    frozen.cols = Math.min(sh.freeze.cols, sh.cols - 1);
    const rules = [];
    if (frozen.rows) {
      rules.push('#grid tbody tr:nth-child(-n+' + frozen.rows + ') > td { position: sticky; top: var(--ft); z-index: 2; background-color: #fff; }');
      rules.push('#grid tbody tr:nth-child(-n+' + frozen.rows + ') > th { top: var(--ft); z-index: 7; }');
      rules.push('#grid tbody tr:nth-child(' + frozen.rows + ') > * { border-bottom-color: #a9a59a; }');
    }
    let left = HDR_W;
    for (let c = 0; c < frozen.cols; c++) {
      const nth = ':nth-child(' + (c + 2) + ')';
      rules.push('#grid tbody tr > td' + nth + ' { position: sticky; left: ' + left + 'px; z-index: 2; background-color: #fff; }');
      rules.push('#grid thead tr > th' + nth + ' { left: ' + left + 'px; z-index: 7; }');
      if (frozen.rows) rules.push('#grid tbody tr:nth-child(-n+' + frozen.rows + ') > td' + nth + ' { z-index: 4; }');
      if (c === frozen.cols - 1) rules.push('#grid tr > *' + nth + ' { border-right-color: #a9a59a; }');
      left += colW(c);
    }
    freezeCss.textContent = rules.join('\n');
    placeFrozenRows();
  }
  /* De bovenkant van elke vastgezette rij hangt af van de hoogte van de rijen erboven. */
  function placeFrozenRows() {
    if (!frozen.rows || !tbody) return;
    let top = table.tHead.offsetHeight;
    for (let r = 0; r < frozen.rows; r++) {
      const tr = tbody.rows[r];
      tr.style.setProperty('--ft', top + 'px');
      top += tr.offsetHeight;
    }
  }

  function cellCss(s) {
    let css = '';
    if (s.b) css += 'font-weight:700;';
    if (s.i) css += 'font-style:italic;';
    if (s.u) css += 'text-decoration:underline;';
    if (s.al === 'left' || s.al === 'center' || s.al === 'right') css += 'text-align:' + s.al + ';';
    if (s.va === 'top' || s.va === 'bottom') css += 'vertical-align:' + s.va + ';';
    if (s.wrap) css += 'white-space:pre-wrap;overflow-wrap:anywhere;';
    if (safeColor(s.c)) css += 'color:' + s.c + ';';
    if (safeColor(s.bg)) css += 'background:' + s.bg + ';';
    if (s.fs >= 6 && s.fs <= 48) css += 'font-size:' + +s.fs + 'pt;line-height:1.3;';
    return css;
  }
  const display = (cell, v) => F.format(v, cell && cell.s ? cell.s.fmt : undefined, cell && cell.s ? cell.s.dec : undefined);

  /* Bij welke cel op het scherm een opgeslagen rand hoort. Een lijn tussen twee cellen is op het
     scherm de onder- of rechterrand van de cel erboven of links ervan. */
  const SIDE_CSS = { t: 'border-top', r: 'border-right', b: 'border-bottom', l: 'border-left' };
  function edgeTarget(r, c, side) {
    const m = mergeOf(r, c);
    if (m) {
      if ((side === 'b' && r !== m.r + m.rs - 1) || (side === 't' && r !== m.r) ||
        (side === 'r' && c !== m.c + m.cs - 1) || (side === 'l' && c !== m.c)) return null;
    }
    if (side === 't' && r > 0) {
      const a = anchorOf(r - 1, c);
      return [F.addr(a.c, a.r), 'b'];
    }
    if (side === 'l' && c > 0) {
      const a = anchorOf(r, c - 1);
      return [F.addr(a.c, a.r), 'r'];
    }
    const a = anchorOf(r, c);
    return [F.addr(a.c, a.r), side];
  }

  let cfStyles = null; // uitkomst van de voorwaardelijke opmaak bij de laatste keer tekenen

  function paint() {
    cache.clear();
    usedRowsCache.clear();
    cfStyles = sh.cf.length ? O.evalRules(sh.cf, (r, c) => val(r, c), sh) : null;
    const edges = new Map();
    const todo = new Set();
    for (const a in sh.cells) {
      todo.add(a);
      const bd = sh.cells[a].s && sh.cells[a].s.bd;
      if (!bd) continue;
      const p = F.parseAddr(a);
      if (!p) continue;
      for (const side in SIDE_CSS) {
        const css = bd[side] && O.borderCss(bd[side]);
        const hit = css && edgeTarget(p.r, p.c, side);
        if (!hit) continue;
        edges.set(hit[0], (edges.get(hit[0]) || '') + SIDE_CSS[hit[1]] + ':' + css + ';');
        todo.add(hit[0]);
      }
    }
    if (cfStyles) for (const a of cfStyles.keys()) todo.add(a);
    const fg = sh.filter ? O.parseRange(sh.filter.range) : null;
    if (fg) for (let c = fg.c1; c <= fg.c2; c++) todo.add(F.addr(c, fg.r1));
    const next = new Set();
    for (const a of todo) {
      const p = F.parseAddr(a);
      if (!p || p.r >= sh.rows || p.c >= sh.cols) continue;
      const m = mergeOf(p.r, p.c);
      if (m && (m.r !== p.r || m.c !== p.c)) continue;
      const cell = sh.cells[a];
      const s = (cell && cell.s) || null;
      const v = hasValue(cell) ? val(p.r, p.c) : null;
      const td = tdAt(p.r, p.c);
      const text = display(cell, v);
      const extra = cfStyles && cfStyles.get(a);
      let cls = v instanceof F.FError ? 'err' : typeof v === 'number' ? 'num' : typeof v === 'boolean' ? 'bool' : '';
      let css = s ? cellCss(s) : '';
      if (extra) {
        css += cellCss(extra);
        if (extra.bar && safeColor(extra.bar.color)) {
          const tint = 'color-mix(in srgb, ' + extra.bar.color + ' 55%, white)';
          css += 'background-image:linear-gradient(90deg,' + tint + ',' + tint + ');background-repeat:no-repeat;background-size:' + P.clamp(+extra.bar.pct || 0, 0, 100) + '% calc(100% - 4px);background-position:0 2px;';
        }
      }
      if (edges.has(a)) css += edges.get(a);
      const rule = sh.valid.length && hasValue(cell) ? validationFor(p.r, p.c) : null;
      if (rule && !O.validate(rule, v, rule.type === 'list' ? listValues(rule) : null)) cls += ' invalid';
      td.className = cls;
      td.style.cssText = css;
      // Lange tekst loopt door over lege cellen rechts ervan, net als in andere rekenbladen.
      let room = 0;
      if (typeof v === 'string' && !m && !(s && (s.wrap || s.al === 'center' || s.al === 'right'))) {
        for (let c = p.c + 1; c < sh.cols && c <= p.c + 30 && !hasValue(sh.cells[F.addr(c, p.r)]) && !mergeOf(p.r, c); c++) room += colW(c);
      }
      if (room) {
        td.textContent = '';
        td.style.overflow = 'visible';
        td.append(el('span', { class: 'spill', text, style: { maxWidth: colW(p.c) + room - 10 + 'px' } }));
      } else td.textContent = text;
      if (fg && p.r === fg.r1 && p.c >= fg.c1 && p.c <= fg.c2) {
        const on = Array.isArray(sh.filter.hide[p.c]) && sh.filter.hide[p.c].length > 0;
        td.classList.add('has-flt');
        td.append(el('button', { type: 'button', class: 'flt-btn' + (on ? ' on' : ''), 'data-c': p.c, tabindex: '-1', title: 'Filteren en sorteren', 'aria-label': 'Filter voor kolom ' + F.colName(p.c), html: P.icon(on ? 'filter' : 'chevronDown') }));
      }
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
    applyFilter();
    placeFrozenRows();
    renderCharts();
  }

  /* Verbergt de rijen die het automatische filter wegfiltert. */
  function applyFilter() {
    const hide = sh.filter ? O.filteredRows(sh.filter, (r, c) => display(sh.cells[F.addr(c, r)], val(r, c)), sh) : new Set();
    for (const r of hiddenRows) if (!hide.has(r) && r < sh.rows) tbody.rows[r].hidden = false;
    for (const r of hide) tbody.rows[r].hidden = true;
    hiddenRows = hide;
    wrap.classList.toggle('filtered', hide.size > 0);
  }

  /* ---------- Selectie ---------- */
  const sel = { ar: 0, ac: 0, fr: 0, fc: 0 };
  const rng = () => O.expandRange(sh.merges, {
    r1: Math.min(sel.ar, sel.fr), r2: Math.max(sel.ar, sel.fr),
    c1: Math.min(sel.ac, sel.fc), c2: Math.max(sel.ac, sel.fc),
  });
  /* Eén cel, of precies één samengevoegd blok. */
  function isSingle(g) {
    if (g.r1 === g.r2 && g.c1 === g.c2) return true;
    const m = mergeOf(g.r1, g.c1);
    return !!m && m.r === g.r1 && m.c === g.c1 && m.r + m.rs - 1 === g.r2 && m.c + m.cs - 1 === g.c2;
  }
  const rangeName = (g) => F.addr(g.c1, g.r1) + (g.r1 !== g.r2 || g.c1 !== g.c2 ? ':' + F.addr(g.c2, g.r2) : '');

  /* Plaats en maat van een cel binnen het schuifvlak; bij een samenvoeging van het hele blok.
     Gemeten op het scherm, zodat het ook klopt voor vastgezette rijen en kolommen. */
  function rect(r, c) {
    const a = anchorOf(r, c);
    const b = tdAt(a.r, a.c).getBoundingClientRect();
    const w = wrap.getBoundingClientRect();
    return { l: b.left - w.left + wrap.scrollLeft - wrap.clientLeft, t: b.top - w.top + wrap.scrollTop - wrap.clientTop, w: b.width, h: b.height };
  }
  function box(node, r1, c1, r2, c2) {
    while (r1 < r2 && hiddenRows.has(r1)) r1++;
    while (r2 > r1 && hiddenRows.has(r2)) r2--;
    const a = rect(r1, c1);
    const b = r1 === r2 && c1 === c2 ? a : rect(r2, c2);
    node.style.left = Math.round(a.l) - 1 + 'px';
    node.style.top = Math.round(a.t) - 1 + 'px';
    node.style.width = Math.max(0, Math.round(b.l + b.w - a.l) + 1) + 'px';
    node.style.height = Math.max(0, Math.round(b.t + b.h - a.t) + 1) + 'px';
  }

  function reveal(r, c) {
    const a = anchorOf(r, c);
    const td = tdAt(a.r, a.c);
    if (a.r >= frozen.rows) {
      let top = td.offsetTop - table.tHead.offsetHeight;
      for (let i = 0; i < frozen.rows; i++) top -= tbody.rows[i].offsetHeight;
      if (top < wrap.scrollTop) wrap.scrollTop = top;
      else if (td.offsetTop + td.offsetHeight > wrap.scrollTop + wrap.clientHeight) wrap.scrollTop = td.offsetTop + td.offsetHeight - wrap.clientHeight;
    }
    if (a.c >= frozen.cols) {
      let left = td.offsetLeft - HDR_W;
      for (let i = 0; i < frozen.cols; i++) left -= colW(i);
      if (left < wrap.scrollLeft) wrap.scrollLeft = left;
      else if (td.offsetLeft + td.offsetWidth > wrap.scrollLeft + wrap.clientWidth) wrap.scrollLeft = td.offsetLeft + td.offsetWidth - wrap.clientWidth;
    }
  }

  /* Zet de selectiekaders op hun plek. Kaders in het vastgezette deel liggen boven de vaste cellen. */
  function placeSel() {
    const g = rng();
    box(selRange, g.r1, g.c1, g.r2, g.c2);
    box(selActive, sel.ar, sel.ac, sel.ar, sel.ac);
    const depth = (sel.ar < frozen.rows ? 1 : 0) + (sel.ac < frozen.cols ? 1 : 0);
    selRange.style.zIndex = selActive.style.zIndex = depth === 2 ? '5' : depth === 1 ? '3' : '';
    placeDvBtn();
  }
  wrap.addEventListener('scroll', () => {
    if (frozen.rows || frozen.cols) placeSel();
  }, { passive: true });

  function updateSel(scroll) {
    sel.ar = P.clamp(sel.ar, 0, sh.rows - 1);
    sel.fr = P.clamp(sel.fr, 0, sh.rows - 1);
    sel.ac = P.clamp(sel.ac, 0, sh.cols - 1);
    sel.fc = P.clamp(sel.fc, 0, sh.cols - 1);
    /* De actieve cel is altijd een cel die op het scherm staat: bij een samenvoeging de linkerbovencel. */
    const home = anchorOf(sel.ar, sel.ac);
    if (home.r !== sel.ar || home.c !== sel.ac) {
      if (sel.fr === sel.ar && sel.fc === sel.ac) {
        sel.fr = home.r;
        sel.fc = home.c;
      }
      sel.ar = home.r;
      sel.ac = home.c;
    }
    if (hiddenRows.has(sel.ar) && sel.ar === sel.fr) {
      let r = sel.ar;
      while (r > 0 && hiddenRows.has(r)) r--;
      sel.ar = sel.fr = r;
    }
    const g = rng();
    placeSel();
    selRange.classList.toggle('single', isSingle(g));
    table.querySelectorAll('th.on').forEach((th) => th.classList.remove('on'));
    const heads = table.tHead.rows[0].cells;
    for (let c = g.c1; c <= g.c2; c++) heads[c + 1].classList.add('on');
    for (let r = g.r1; r <= g.r2; r++) tbody.rows[r].cells[0].classList.add('on');
    if (scroll) reveal(sel.fr, sel.fc);
    if (!edit) {
      namebox.value = isSingle(g) ? F.addr(g.c1, g.r1) : rangeName(g);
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
      const a = anchorOf(r, c);
      sel.ar = r = a.r;
      sel.ac = c = a.c;
    }
    sel.fr = r;
    sel.fc = c;
    updateSel(true);
  }

  /* Eén stap vanaf een cel: over een samenvoeging heen en langs weggefilterde rijen. */
  function step(r, c, dr, dc) {
    const m = mergeOf(r, c);
    let nr = r + dr;
    let nc = c + dc;
    if (m) {
      if (dr > 0) nr = m.r + m.rs;
      else if (dr < 0) nr = m.r - 1;
      if (dc > 0) nc = m.c + m.cs;
      else if (dc < 0) nc = m.c - 1;
    }
    while (dr && nr >= 0 && nr < sh.rows && hiddenRows.has(nr)) nr += dr;
    if (nr < 0 || nr >= sh.rows || nc < 0 || nc >= sh.cols) return [r, c];
    return [nr, nc];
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
    $('btn-wrap').classList.toggle('on', !!s.wrap);
    $('btn-merge').classList.toggle('on', !!mergeOf(sel.ar, sel.ac));
    $('btn-filter').classList.toggle('on', !!sh.filter);
    $('sel-format').value = s.fmt || '';
    $('sel-size').value = String(s.fs || 10);
    $('btn-undo').disabled = !undoStack.length;
    $('btn-redo').disabled = !redoStack.length;
  }

  function updateStats() {
    const g = rng();
    const out = $('stats');
    if (isSingle(g)) return (out.textContent = '');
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
    const days = fmts.filter((f) => f === 'date' || f === 'datetime');
    const plain = !ops.has('*') && !ops.has('/') && !calls;
    if (days.length === 1 && plain) return days[0] === 'datetime' || fmts.includes('time') ? 'datetime' : 'date';
    if (!days.length && fmts.includes('time') && plain) return 'time';
    if (fmts.includes('currency') && !days.length && !ops.has('/')) return 'currency';
    return null;
  }

  function eachInRange(g, fn) {
    for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) fn(r, c, F.addr(c, r));
  }

  function applyStyle(fn) {
    pushUndo();
    eachInRange(rng(), (r, c, a) => {
      const m = mergeOf(r, c);
      if (m && (m.r !== r || m.c !== c)) return;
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
    const q = rect(edit.r, edit.c);
    const max = Math.max(q.w, wrap.clientWidth + wrap.scrollLeft - q.l - 12);
    ed.style.width = Math.min(max, Math.max(q.w + 1, textWidth(ed.value) + 22)) + 'px';
  }

  function startEdit(mode, initial, viaBar) {
    if (edit) return;
    const cell = sh.cells[F.addr(sel.ac, sel.ar)];
    const raw = initial != null ? initial : hasValue(cell) ? cell.v : '';
    sel.fr = sel.ar;
    sel.fc = sel.ac;
    edit = { r: sel.ar, c: sel.ac, mode, via: viaBar ? 'bar' : 'cell', point: null };
    updateSel(true);
    const q = rect(edit.r, edit.c);
    ed.style.left = Math.round(q.l) - 1 + 'px';
    ed.style.top = Math.round(q.t) - 1 + 'px';
    ed.style.height = Math.round(q.h) + 1 + 'px';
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
        const a = F.addr(e.c, e.r);
        const before = cell ? JSON.stringify(cell) : null;
        pushUndo();
        setRaw(sh, e.r, e.c, raw);
        /* Gegevensvalidatie: een waarde die niet mag, komt er niet in. */
        const rule = raw !== '' && sh.valid.length ? validationFor(e.r, e.c) : null;
        if (rule && rule.strict !== 0) {
          cache.clear();
          if (!O.validate(rule, val(e.r, e.c), rule.type === 'list' ? listValues(rule) : null)) {
            undoStack.pop();
            if (before) sh.cells[a] = JSON.parse(before);
            else delete sh.cells[a];
            dr = dc = 0;
            P.toast('Deze invoer mag hier niet. ' + O.describeValidation(rule), 4500);
          }
        }
        paint();
        touch();
      }
    }
    if (refocus !== false) wrap.focus({ preventScroll: true });
    const to = step(e.r, e.c, dr || 0, dc || 0);
    select(to[0], to[1]);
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
    if (e.target.closest('.chart, #dv-btn')) return;
    if (e.target.closest('.flt-btn')) return e.preventDefault();
    selectChart(null);
    if (e.target.classList.contains('col-resize')) return startColResize(e);
    if (e.target.classList.contains('row-resize')) return startRowResize(e);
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
    if (drag.type === 'rowsize') return moveRowResize(e);
    if (drag.type === 'chart') return moveChart(e);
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
    else if (d.type === 'rowsize' || (d.type === 'chart' && d.moved)) touch();
    else if (d.type === 'fill') endFill(d);
  });

  wrap.addEventListener('dblclick', (e) => {
    if (e.target.classList.contains('col-resize')) return autoFit(+e.target.dataset.c);
    if (e.target.classList.contains('row-resize')) return autoRowHeight(+e.target.dataset.r, +e.target.dataset.r);
    if (e.target.closest('.chart, .flt-btn, #dv-btn')) return;
    if (e.target.closest('td') && !edit) startEdit('edit');
  });

  wrap.addEventListener('contextmenu', (e) => {
    if (e.target === ed) return;
    e.preventDefault();
    if (e.target.closest('.chart')) return;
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
      '-',
      isSingle(g) && mergeOf(g.r1, g.c1)
        ? { label: 'Samenvoeging opheffen', icon: 'mergeCells', action: unmergeCells }
        : { label: 'Cellen samenvoegen', icon: 'mergeCells', disabled: isSingle(g), action: () => mergeCells(false) },
      { label: 'Grafiek van deze cellen…', icon: 'chart', action: insertChart },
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
    if (frozen.cols) applyFreeze();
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
    if (frozen.cols) applyFreeze();
    updateSel(false);
    touch();
  }

  /* Rijhoogte: slepen aan de onderrand van het rijnummer; dubbelklikken maakt de hoogte weer automatisch. */
  function startRowResize(e) {
    e.preventDefault();
    if (edit) endEdit(true, 0, 0);
    const r = +e.target.dataset.r;
    drag = { type: 'rowsize', r, y: e.clientY, h: tbody.rows[r].offsetHeight };
  }
  function moveRowResize(e) {
    const h = Math.round(P.clamp(drag.h + e.clientY - drag.y, DEF_H, 600));
    if (h > DEF_H) sh.rowH[drag.r] = h;
    else delete sh.rowH[drag.r];
    tbody.rows[drag.r].style.height = h > DEF_H ? h + 'px' : '';
    placeFrozenRows();
    updateSel(false);
  }
  function autoRowHeight(r1, r2) {
    for (let r = r1; r <= r2; r++) {
      delete sh.rowH[r];
      tbody.rows[r].style.height = '';
    }
    placeFrozenRows();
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
    const inSrc = (m) => m.r >= s.r1 && m.c >= s.c1 && m.r + m.rs - 1 <= s.r2 && m.c + m.cs - 1 <= s.c2;
    const unmerged = dropMerges(t, inSrc);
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
    if (unmerged) build();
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
    const shiftKeys = (map) => {
      const out = {};
      for (const k in map) {
        let i = +k;
        if (n < 0 && i === at) continue;
        if (n > 0 && i >= at) i++;
        else if (n < 0 && i > at) i--;
        out[i] = map[k];
      }
      return out;
    };
    const adj = (text) => O.adjustRangeText(text, axis, at, n);
    const which = axis === 'row' ? 'rows' : 'cols';
    if (n > 0 && at < sh.freeze[which]) sh.freeze[which]++;
    else if (n < 0 && at < sh.freeze[which]) sh.freeze[which]--;
    sh.merges = O.adjustMerges(sh.merges, axis, at, n);
    sh.cf = sh.cf.filter((rule) => (rule.range = adj(rule.range)));
    sh.valid = sh.valid.filter((rule) => {
      if (rule.src) rule.src = adj(rule.src) || rule.src;
      return (rule.range = adj(rule.range));
    });
    for (const ch of sh.charts) ch.range = adj(ch.range) || '';
    if (sh.filter) {
      const head = O.parseRange(sh.filter.range).r1;
      const range = adj(sh.filter.range);
      if (!range || (axis === 'row' && n < 0 && at === head)) sh.filter = null;
      else {
        sh.filter.range = range;
        if (axis === 'col') sh.filter.hide = shiftKeys(sh.filter.hide);
      }
    }
    if (axis === 'col') {
      sh.colW = shiftKeys(sh.colW);
      if (n > 0) sh.cols++;
    } else {
      sh.rowH = shiftKeys(sh.rowH);
      if (n > 0) sh.rows++;
    }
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
  /* Sorteert de selectie (of het blok rond de cel); given en key zijn voor het filtermenu. */
  function sortRange(desc, given, key) {
    if (edit) endEdit(true, 0, 0);
    let g = given || rng();
    if (!given && isSingle(g)) g = currentRegion();
    const keyCol = key != null ? key : sel.ac >= g.c1 && sel.ac <= g.c2 ? sel.ac : g.c1;
    // Een tekstkop boven een kolom met getallen blijft bovenaan staan; de koprij van het filter ook.
    const fg = sh.filter ? O.parseRange(sh.filter.range) : null;
    if (!given && g.r2 > g.r1 && ((typeof val(g.r1, keyCol) === 'string' && typeof val(g.r1 + 1, keyCol) === 'number') || (fg && fg.r1 === g.r1 && O.overlaps(fg, g)))) g.r1++;
    if (g.r1 >= g.r2) return P.toast('Selecteer de rijen die je wilt sorteren.');
    if (sh.merges.some((m) => O.overlaps(O.mergeRange(m), g))) return P.toast('Sorteren kan niet zolang er samengevoegde cellen in het bereik staan.');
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
    if (!given) {
      sel.fr = g.r2;
      sel.fc = g.c2;
      sel.ac = keyCol;
      sel.ar = g.r1;
    }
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
    const rows = [];
    for (let r = g.r1; r <= g.r2; r++) {
      if (hiddenRows.has(r)) continue; // weggefilterde rijen gaan niet mee
      rows.push(r);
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
    const merges = rows.length === g.r2 - g.r1 + 1
      ? sh.merges.filter((m) => O.overlaps(O.mergeRange(m), g)).map((m) => ({ r: m.r - g.r1, c: m.c - g.c1, rs: m.rs, cs: m.cs }))
      : [];
    clip = { text: norm(text), g, rows, merges, cells, cut, si: book.active };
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
    let rebuilt = false;
    /* Eén waarde in een samengevoegd blok plakken laat het blok heel. */
    const intoMerge = isSingle(g) && !!mergeOf(g.r1, g.c1);
    if (clip && clip.text === text) {
      const h = clip.rows.length;
      const w = clip.g.c2 - clip.g.c1 + 1;
      const single = h === 1 && w === 1;
      if (clip.cut) {
        const src = book.sheets[clip.si];
        if (src) {
          for (const r of clip.rows) for (let c = clip.g.c1; c <= clip.g.c2; c++) delete src.cells[F.addr(c, r)];
          if (clip.merges.length) {
            src.merges = src.merges.filter((m) => !O.overlaps(O.mergeRange(m), clip.g));
            rebuilt = true;
          }
        }
      }
      let th = (g.r2 - g.r1 + 1) % h === 0 ? g.r2 - g.r1 + 1 : h;
      let tw = (g.c2 - g.c1 + 1) % w === 0 ? g.c2 - g.c1 + 1 : w;
      if (single && intoMerge) th = tw = 1;
      else if (dropMerges({ r1: g.r1, c1: g.c1, r2: g.r1 + th - 1, c2: g.c1 + tw - 1 })) rebuilt = true;
      if (clip.merges.length && th === h && tw === w) {
        for (const m of clip.merges) {
          if (g.r1 + m.r + m.rs <= sh.rows && g.c1 + m.c + m.cs <= sh.cols) sh.merges.push({ r: g.r1 + m.r, c: g.c1 + m.c, rs: m.rs, cs: m.cs });
        }
        rebuilt = true;
      }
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
            copy.v = F.shift(copy.v, r - clip.rows[i % h], c - (clip.g.c1 + (j % w)));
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
        eachInRange(g, (r, c) => {
          const m = mergeOf(r, c);
          if (!m || (m.r === r && m.c === c)) setRaw(sh, r, c, rows[0][0]);
        });
      } else {
        const width = Math.max(...rows.map((r) => r.length));
        if (dropMerges({ r1: g.r1, c1: g.c1, r2: g.r1 + rows.length - 1, c2: g.c1 + width - 1 })) rebuilt = true;
        rows.forEach((row, i) =>
          row.forEach((v, j) => {
            if (g.r1 + i < sh.rows && g.c1 + j < sh.cols) setRaw(sh, g.r1 + i, g.c1 + j, v);
          })
        );
        sel.ar = g.r1;
        sel.ac = g.c1;
        sel.fr = Math.min(sh.rows - 1, g.r1 + rows.length - 1);
        sel.fc = Math.min(sh.cols - 1, g.c1 + width - 1);
      }
    }
    if (rebuilt) build();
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
    if (chartSel) {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        return deleteChart(chartSel);
      }
      if (e.key === 'Escape') return selectChart(null);
      if (!mod) selectChart(null);
    }
    if (e.altKey && e.key === 'ArrowDown' && !dvBtn.hidden) {
      e.preventDefault();
      return openValidationList();
    }
    const ARROWS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (ARROWS[e.key]) {
      e.preventDefault();
      const [dr, dc] = ARROWS[e.key];
      const r0 = e.shiftKey ? sel.fr : sel.ar;
      const c0 = e.shiftKey ? sel.fc : sel.ac;
      const [r, c] = mod ? jump(r0, c0, dr, dc) : step(r0, c0, dr, dc);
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
      case 'Enter': e.preventDefault(); select(...step(sel.ar, sel.ac, e.shiftKey ? -1 : 1, 0)); break;
      case 'Tab': e.preventDefault(); select(...step(sel.ar, sel.ac, 0, e.shiftKey ? -1 : 1)); break;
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
  /* Na een menukeuze of het hertekenen van een grafiek kan de focus even nergens staan (of nog op een
     knop van de grafiek). Toetsen horen dan toch bij het blad: zet de focus terug en geef de toets door. */
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (edit || document.querySelector('dialog[open]') || document.querySelector('.menu')) return;
    const onChart = t instanceof Element && !!t.closest('.chart') && ['Delete', 'Backspace', 'Escape'].includes(e.key);
    if (t !== document.body && !onChart) return;
    wrap.focus({ preventScroll: true });
    const copy = new KeyboardEvent('keydown', { key: e.key, code: e.code, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey, cancelable: true });
    if (!wrap.dispatchEvent(copy)) e.preventDefault();
  });
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 's') {
      e.preventDefault();
      common.save(e.shiftKey);
    } else if ((k === 'f' || k === 'h') && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      openFind(k === 'h');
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
  $('btn-wrap').addEventListener('click', () => toggleStyle('wrap'));
  $('btn-merge').addEventListener('click', () => (isSingle(rng()) && mergeOf(sel.ar, sel.ac) ? unmergeCells() : mergeCells(true)));
  $('btn-filter').addEventListener('click', toggleFilter);
  $('btn-chart').addEventListener('click', insertChart);
  $('btn-borders').addEventListener('click', (e) => {
    commitPending();
    const b = e.currentTarget.getBoundingClientRect();
    P.showMenu(borderMenu(), b.left, b.bottom + 4, e.currentTarget);
  });
  const setValign = (va) => {
    commitPending();
    applyStyle((s) => (s.va = va));
  };
  $('btn-valign').addEventListener('click', (e) => {
    const now = styleOf(sel.ar, sel.ac).va || 'middle';
    const b = e.currentTarget.getBoundingClientRect();
    P.showMenu([
      { label: 'Boven', icon: 'vTop', checked: now === 'top', action: () => setValign('top') },
      { label: 'Midden', icon: 'vMiddle', checked: now === 'middle', action: () => setValign(null) },
      { label: 'Onder', icon: 'vBottom', checked: now === 'bottom', action: () => setValign('bottom') },
    ], b.left, b.bottom + 4, e.currentTarget);
  });

  /* Kolombreedte passend maken voor alle kolommen van de selectie. */
  function fitColumns() {
    commitPending();
    const g = rng();
    for (let c = g.c1; c <= g.c2; c++) autoFit(c);
  }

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
    ['SOMMEN.ALS, AANTALLEN.ALS', 'SUMIFS, COUNTIFS', '=SOMMEN.ALS(C1:C10;A1:A10;"Huur";B1:B10;">2026")', 'Optellen of tellen met meer voorwaarden'],
    ['GEMIDDELDEN.ALS', 'AVERAGEIFS, MAXIFS, MINIFS', '=GEMIDDELDEN.ALS(C1:C10;A1:A10;"Huur")', 'Gemiddelde, grootste of kleinste met voorwaarden'],
    ['ALS.VOORWAARDEN, SCHAKELEN', 'IFS, SWITCH', '=ALS.VOORWAARDEN(A1>=8;"goed";A1>=6;"voldoende";WAAR;"onvoldoende")', 'Meer voorwaarden na elkaar, of kiezen op waarde'],
    ['ALS.NB, KIEZEN, EX.OF', 'IFNA, CHOOSE, XOR', '=KIEZEN(2;"a";"b";"c")', 'Ontbrekende waarde opvangen, kiezen op nummer'],
    ['HORIZ.ZOEKEN', 'HLOOKUP', '=HORIZ.ZOEKEN("mrt";A1:F2;2;ONWAAR)', 'Zoekt een waarde op in de eerste rij'],
    ['RIJ, KOLOM, RIJEN, KOLOMMEN', 'ROW, COLUMN, ROWS, COLUMNS', '=RIJEN(A1:A10)', 'Positie en omvang van een bereik'],
    ['SOMPRODUCT, KWADRATENSOM', 'SUMPRODUCT, SUMSQ', '=SOMPRODUCT(A1:A5;B1:B5)', 'Vermenigvuldigt per rij en telt op'],
    ['GROOTSTE, KLEINSTE, RANG', 'LARGE, SMALL, RANK', '=GROOTSTE(A1:A10;2)', 'De op één na grootste, of de plaats in een rij'],
    ['MODUS, VAR, STDEV.P, CORRELATIE', 'MODE, VAR, STDEVP, CORREL', '=CORRELATIE(A1:A10;B1:B10)', 'Statistiek van een reeks getallen'],
    ['PERCENTIEL, KWARTIEL', 'PERCENTILE, QUARTILE', '=PERCENTIEL(A1:A10;0,9)', 'Grens waaronder een deel van de waarden valt'],
    ['AFRONDEN.NAAR.BOVEN, GEHEEL', 'ROUNDUP, ROUNDDOWN, TRUNC, INT', '=GEHEEL(7,8)', 'Naar boven of beneden afronden, afkappen'],
    ['AFRONDEN.N.VEELVOUD', 'MROUND, CEILING, FLOOR', '=AFRONDEN.N.VEELVOUD(17;5)', 'Afronden op een veelvoud'],
    ['EXP, LN, LOG, SIN, COS, TAN', 'EXP, LN, LOG, SIN, COS, TAN', '=LOG(1000;10)', 'Machten, logaritmen en goniometrie'],
    ['FACULTEIT, COMBINATIES, GGD, KGV', 'FACT, COMBIN, GCD, LCM', '=COMBINATIES(5;2)', 'Tellen en delers'],
    ['TEKST', 'TEXT', '=TEKST(A1;"dd-mm-jjjj")', 'Maakt van een getal of datum tekst in een notatie'],
    ['VIND.SPEC, VERVANGEN, HERHALING', 'SEARCH, REPLACE, REPT', '=VIND.SPEC("a";A1)', 'Zoeken en vervangen binnen tekst'],
    ['TEKST.COMBINEREN, GELIJK', 'TEXTJOIN, EXACT', '=TEKST.COMBINEREN(", ";WAAR;A1:A5)', 'Teksten samenvoegen met een scheidingsteken'],
    ['WEEKNUMMER, ISO.WEEKNUMMER', 'WEEKNUM, ISOWEEKNUM', '=ISO.WEEKNUMMER(A1)', 'Weeknummer van een datum'],
    ['NETTO.WERKDAGEN, WERKDAG', 'NETWORKDAYS, WORKDAY', '=NETTO.WERKDAGEN(A1;B1)', 'Rekenen met werkdagen'],
    ['ZELFDE.DAG, LAATSTE.DAG', 'EDATE, EOMONTH', '=LAATSTE.DAG(A1;0)', 'Maanden verder, laatste dag van de maand'],
    ['DATUMVERSCHIL', 'DATEDIF', '=DATUMVERSCHIL(A1;VANDAAG();"Y")', 'Hele jaren, maanden of dagen tussen datums'],
    ['TIJD, UUR, MINUUT, SECONDE', 'TIME, HOUR, MINUTE, SECOND', '=TIJD(9;30;0)', 'Rekenen met tijden'],
    ['BET, IBET, PBET', 'PMT, IPMT, PPMT', '=BET(4%/12;360;250000)', 'Termijnbedrag van een lening, rente- en aflossingsdeel'],
    ['TW, HW, NPER, RENTE', 'FV, PV, NPER, RATE', '=TW(3%;10;-1200)', 'Toekomstige en huidige waarde, looptijd en rente'],
    ['NHW, IR, LIN.AFSCHR', 'NPV, IRR, SLN', '=IR(A1:A6)', 'Investeringen beoordelen en afschrijven'],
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

  /* ---------- Samengevoegde cellen ---------- */
  /* Heft samenvoegingen op die het bereik raken; keep(m) spaart er een paar. Geeft true als er iets verdween. */
  function dropMerges(g, keep) {
    const before = sh.merges.length;
    sh.merges = sh.merges.filter((m) => !O.overlaps(O.mergeRange(m), g) || (keep && keep(m)));
    return sh.merges.length !== before;
  }
  function rebuild() {
    build();
    afterChange();
  }
  function mergeCells(center) {
    commitPending();
    const g = rng();
    if (isSingle(g)) {
      if (!mergeOf(g.r1, g.c1)) return P.toast('Selecteer twee of meer cellen om samen te voegen.');
      if (center) applyStyle((s) => (s.al = 'center'));
      return;
    }
    pushUndo();
    dropMerges(g);
    /* De eerste gevulde cel (van links naar rechts, van boven naar beneden) blijft over. */
    let keep = null;
    let filled = 0;
    eachInRange(g, (r, c, a) => {
      if (!hasValue(sh.cells[a])) return;
      filled++;
      if (!keep) keep = sh.cells[a];
    });
    const first = F.addr(g.c1, g.r1);
    const style = { ...((sh.cells[first] && sh.cells[first].s) || (keep && keep.s) || {}) };
    if (center) style.al = 'center';
    eachInRange(g, (r, c, a) => {
      const bd = sh.cells[a] && sh.cells[a].s && sh.cells[a].s.bd;
      if (a !== first && bd) sh.cells[a] = { s: { bd } };
      else if (a !== first) delete sh.cells[a];
    });
    const top = {};
    if (keep) top.v = keep.v;
    if (Object.keys(style).length) top.s = style;
    if (Object.keys(top).length) sh.cells[first] = top;
    else delete sh.cells[first];
    sh.merges.push({ r: g.r1, c: g.c1, rs: g.r2 - g.r1 + 1, cs: g.c2 - g.c1 + 1 });
    sel.ar = sel.fr = g.r1;
    sel.ac = sel.fc = g.c1;
    rebuild();
    if (filled > 1) P.toast('Samengevoegd: alleen de eerste waarde is bewaard.');
  }
  function unmergeCells() {
    commitPending();
    const g = rng();
    if (!sh.merges.some((m) => O.overlaps(O.mergeRange(m), g))) return P.toast('Hier staan geen samengevoegde cellen.');
    pushUndo();
    dropMerges(g);
    rebuild();
  }

  /* ---------- Celranden ---------- */
  const borderLine = { w: 1, st: 'solid', c: '#000000' };
  function applyBorders(preset) {
    commitPending();
    pushUndo();
    for (const p of O.borderPatch(rng(), preset, borderLine)) {
      if (p.r < 0 || p.c < 0 || p.r >= sh.rows || p.c >= sh.cols) continue;
      const a = F.addr(p.c, p.r);
      let cell = sh.cells[a];
      if (!p.line) {
        if (!cell || !cell.s || !cell.s.bd) continue;
        delete cell.s.bd[p.side];
        if (!Object.keys(cell.s.bd).length) delete cell.s.bd;
        if (!Object.keys(cell.s).length) delete cell.s;
        if (!cell.s && !hasValue(cell)) delete sh.cells[a];
        continue;
      }
      if (!cell) cell = sh.cells[a] = {};
      const s = cell.s || (cell.s = {});
      (s.bd || (s.bd = {}))[p.side] = { w: p.line.w, st: p.line.st, c: p.line.c };
    }
    afterChange();
  }
  const BORDER_PRESETS = [
    ['all', 'Alle randen', 'tblrhv'], ['outer', 'Buitenrand', 'tblr'], ['inner', 'Binnenlijnen', 'hv'],
    ['horizontal', 'Horizontale binnenlijnen', 'h'], ['vertical', 'Verticale binnenlijnen', 'v'],
    ['top', 'Bovenrand', 't'], ['bottom', 'Onderrand', 'b'], ['left', 'Linkerrand', 'l'], ['right', 'Rechterrand', 'r'],
    ['none', 'Geen randen', ''],
  ];
  const BORDER_SEGMENTS = { t: 'M2 2h14', b: 'M2 16h14', l: 'M2 2v14', r: 'M16 2v14', h: 'M2 9h14', v: 'M9 2v14' };
  function borderIcon(on) {
    let faint = '';
    let strong = '';
    for (const k in BORDER_SEGMENTS) {
      if (on.includes(k)) strong += BORDER_SEGMENTS[k];
      else faint += BORDER_SEGMENTS[k];
    }
    return '<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true" fill="none">' +
      '<path d="' + faint + '" stroke="#b9b5aa" stroke-width="1" stroke-dasharray="1.5 1.5"/>' +
      '<path d="' + strong + '" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"/></svg>';
  }
  const BORDER_LINES = [
    ['Dun', 1, 'solid'], ['Middel', 2, 'solid'], ['Dik', 3, 'solid'], ['Streepjes', 1, 'dashed'], ['Stippen', 1, 'dotted'], ['Dubbel', 3, 'double'],
  ];
  const BORDER_COLORS = ['#000000', '#666666', '#b9b5aa', '#c8325e', '#e0562f', '#e8a80c', '#0e8f7e', '#2b7fd9', '#5b4bdb'];
  function borderMenu() {
    const grid = el('div', { class: 'bd-grid' }, BORDER_PRESETS.map(([key, label, on]) =>
      el('button', { type: 'button', class: 'bd-btn', title: label, 'aria-label': label, 'data-border': key, html: borderIcon(on), onclick: () => { P.closeMenu(); applyBorders(key); } })));
    const line = el('select', { 'aria-label': 'Lijnsoort' }, BORDER_LINES.map(([label, w, st], i) =>
      el('option', { value: i, text: label, selected: borderLine.w === w && borderLine.st === st })));
    line.addEventListener('change', () => {
      const pick = BORDER_LINES[+line.value];
      borderLine.w = pick[1];
      borderLine.st = pick[2];
    });
    const colors = el('div', { class: 'bd-colors' }, BORDER_COLORS.map((c) => {
      const b = el('button', { type: 'button', class: 'swatch' + (borderLine.c === c ? ' on' : ''), title: c, style: { background: c } });
      b.addEventListener('click', () => {
        borderLine.c = c;
        colors.querySelectorAll('.swatch').forEach((n) => n.classList.toggle('on', n === b));
      });
      return b;
    }));
    const node = el('div', { class: 'menu bd-menu' }, grid, el('div', { class: 'bd-row' }, el('span', { text: 'Lijn' }), line), colors);
    node.addEventListener('mousedown', (e) => e.target !== line && e.preventDefault());
    return node;
  }

  /* ---------- Titels blokkeren ---------- */
  function setFreeze(rows, cols) {
    commitPending();
    pushUndo();
    sh.freeze = { rows: P.clamp(rows, 0, Math.min(MAX_FREEZE_ROWS, sh.rows - 1)), cols: P.clamp(cols, 0, Math.min(MAX_FREEZE_COLS, sh.cols - 1)) };
    applyFreeze();
    updateSel(false);
    touch();
    if (rows > MAX_FREEZE_ROWS || cols > MAX_FREEZE_COLS) P.toast('Je kunt hooguit ' + MAX_FREEZE_ROWS + ' rijen en ' + MAX_FREEZE_COLS + ' kolommen blokkeren.');
  }

  /* ---------- Voorwaardelijke opmaak ---------- */
  const CF_PRESETS = [
    ['Rood', { bg: '#f6d5df', c: '#7e1d3a' }], ['Oranje', { bg: '#f9ddd3', c: '#8e3319' }], ['Geel', { bg: '#fbedc4', c: '#8a6406' }],
    ['Groen', { bg: '#cdebe6', c: '#085a4f' }], ['Blauw', { bg: '#d3e5f8', c: '#174d88' }], ['Vette rode tekst', { c: '#c8325e', b: 1 }],
  ];
  const CF_SCALES = [
    ['Rood – geel – groen', '#f6b0a8', '#fcecb0', '#a9dcb6'], ['Groen – geel – rood', '#a9dcb6', '#fcecb0', '#f6b0a8'],
    ['Wit – groen', '#ffffff', null, '#0e8f7e'], ['Wit – blauw', '#ffffff', null, '#2b7fd9'], ['Wit – rood', '#ffffff', null, '#c8325e'],
  ];
  const CF_BARS = [['Groen', '#0e8f7e'], ['Blauw', '#2b7fd9'], ['Oranje', '#e0562f'], ['Paars', '#5b4bdb']];

  function ruleSwatch(rule) {
    const n = el('span', { class: 'cf-swatch', text: rule.kind === 'bar' ? '' : 'Abc' });
    if (rule.kind === 'scale') n.style.background = 'linear-gradient(90deg,' + [rule.min, rule.mid, rule.max].filter(Boolean).join(',') + ')';
    else if (rule.kind === 'bar') n.style.background = 'linear-gradient(90deg,' + rule.color + ' 60%, #fff 60%)';
    else n.style.cssText = cellCss(rule.s || {});
    if (rule.kind === 'scale') n.textContent = '';
    return n;
  }

  function conditionalDialog() {
    commitPending();
    /* Alle wijzigingen in dit venster vormen samen één stap voor Ongedaan maken. */
    let changed = false;
    const begin = () => {
      if (!changed) pushUndo();
      changed = true;
    };
    const done = () => {
      afterChange();
      renderList();
    };
    const list = el('div', { class: 'cf-list' });
    function renderList() {
      list.textContent = '';
      if (!sh.cf.length) return list.append(el('p', { class: 'cf-empty', text: 'Dit blad heeft nog geen regels.' }));
      sh.cf.forEach((rule, i) => {
        list.append(el('div', { class: 'cf-rule' },
          ruleSwatch(rule),
          el('span', { class: 'cf-what', text: O.describeRule(rule) }),
          el('span', { class: 'cf-range', text: rule.range }),
          el('button', { type: 'button', class: 'tb-btn', title: 'Hoger zetten (wint van regels eronder)', 'aria-label': 'Regel hoger zetten', disabled: i === 0, html: P.icon('arrowUp'), onclick: () => { begin(); sh.cf.splice(i - 1, 0, sh.cf.splice(i, 1)[0]); done(); } }),
          el('button', { type: 'button', class: 'tb-btn', title: 'Regel verwijderen', 'aria-label': 'Regel verwijderen', html: P.icon('trash'), onclick: () => { begin(); sh.cf.splice(i, 1); done(); } })
        ));
      });
    }
    const range = el('input', { type: 'text', id: 'cf-range', value: rangeName(rng()), spellcheck: 'false' });
    const kind = el('select', { id: 'cf-kind' },
      el('optgroup', { label: 'Cellen markeren' }, Object.keys(O.CF_OPS).map((op) => el('option', { value: op, text: O.CF_OPS[op] }))),
      el('optgroup', { label: 'Alle cellen in het bereik' }, el('option', { value: 'scale', text: 'Kleurenschaal' }), el('option', { value: 'bar', text: 'Gegevensbalken' })));
    const v1 = el('input', { type: 'text', id: 'cf-v1', placeholder: 'Waarde' });
    const v2 = el('input', { type: 'text', id: 'cf-v2', placeholder: 'en waarde' });
    const look = el('select', { id: 'cf-look' });
    function syncForm() {
      const k = kind.value;
      const n = k === 'scale' || k === 'bar' ? 0 : O.cfArgs(k);
      v1.hidden = n < 1;
      v2.hidden = n < 2;
      v1.placeholder = k === 'top' || k === 'bottom' ? 'Aantal (10)' : 'Waarde';
      const options = k === 'scale' ? CF_SCALES.map((x) => x[0]) : k === 'bar' ? CF_BARS.map((x) => x[0]) : CF_PRESETS.map((x) => x[0]);
      look.textContent = '';
      options.forEach((label, i) => look.append(el('option', { value: i, text: label })));
    }
    kind.addEventListener('change', syncForm);
    syncForm();
    const add = el('button', {
      type: 'button', class: 'btn primary', id: 'cf-add', text: 'Regel toevoegen',
      onclick: () => {
        const g = O.parseRange(range.value);
        if (!g) return P.toast('Vul een geldig bereik in, bijvoorbeeld B2:B20.');
        const k = kind.value;
        const rule = { range: O.rangeText(g) };
        if (k === 'scale') {
          const pick = CF_SCALES[+look.value];
          Object.assign(rule, { kind: 'scale', min: pick[1], mid: pick[2], max: pick[3] });
        } else if (k === 'bar') Object.assign(rule, { kind: 'bar', color: CF_BARS[+look.value][1] });
        else {
          const n = O.cfArgs(k);
          if ((n >= 1 && v1.value.trim() === '' && k !== 'top' && k !== 'bottom') || (n === 2 && v2.value.trim() === '')) return P.toast('Vul de waarde van de voorwaarde in.');
          Object.assign(rule, { kind: 'cell', op: k, s: { ...CF_PRESETS[+look.value][1] } });
          if (n >= 1) rule.v1 = v1.value.trim() || '10';
          if (n === 2) rule.v2 = v2.value.trim();
        }
        begin();
        sh.cf.unshift(rule);
        done();
      },
    });
    renderList();
    return P.dialog({
      title: 'Voorwaardelijke opmaak', wide: true,
      content: el('div', { class: 'cf-dialog' },
        el('p', { text: 'Een regel kleurt cellen op basis van hun waarde. Staan er meer regels op dezelfde cel, dan wint de bovenste.' }),
        list,
        el('div', { class: 'cf-new' },
          el('h3', { text: 'Nieuwe regel' }),
          el('div', { class: 'dlg-row' },
            el('div', null, el('label', { for: 'cf-range', text: 'Bereik' }), range),
            el('div', { style: { flex: '2' } }, el('label', { for: 'cf-kind', text: 'Voorwaarde' }), kind)),
          el('div', { class: 'dlg-row cf-values' }, v1, v2),
          el('div', { class: 'dlg-row cf-end' },
            el('div', null, el('label', { for: 'cf-look', text: 'Opmaak' }), look),
            el('div', { class: 'cf-add' }, add)))),
      buttons: [{ label: 'Sluiten', primary: true, value: null }],
    });
  }

  /* ---------- Gegevensvalidatie ---------- */
  function validationFor(r, c) {
    for (const rule of sh.valid) {
      const g = O.parseRange(rule.range);
      if (g && O.inRange(g, r, c)) return rule;
    }
    return null;
  }
  /* De waarden waaruit je in een keuzelijst kunt kiezen: de vaste lijst of de cellen van het bronbereik. */
  function listValues(rule) {
    if (!rule.src) return Array.isArray(rule.list) ? rule.list.map(String) : [];
    const g = O.parseRange(rule.src);
    const out = [];
    if (!g) return out;
    for (let r = g.r1; r <= Math.min(g.r2, sh.rows - 1) && out.length < 500; r++) {
      for (let c = g.c1; c <= Math.min(g.c2, sh.cols - 1); c++) {
        const text = display(sh.cells[F.addr(c, r)], val(r, c));
        if (text !== '' && !out.includes(text)) out.push(text);
      }
    }
    return out;
  }
  function placeDvBtn() {
    const rule = !edit && sh.valid.length ? validationFor(sel.ar, sel.ac) : null;
    dvBtn.hidden = !(rule && rule.type === 'list');
    if (dvBtn.hidden) return;
    const q = rect(sel.ar, sel.ac);
    dvBtn.style.left = Math.round(q.l + q.w) - 20 + 'px';
    dvBtn.style.top = Math.round(q.t + (q.h - 18) / 2) + 'px';
  }
  function setCell(r, c, raw) {
    pushUndo();
    setRaw(sh, r, c, raw);
    afterChange();
  }
  function openValidationList() {
    const rule = validationFor(sel.ar, sel.ac);
    if (!rule) return;
    const cell = sh.cells[F.addr(sel.ac, sel.ar)];
    const now = hasValue(cell) ? display(cell, val(sel.ar, sel.ac)) : '';
    const r = sel.ar;
    const c = sel.ac;
    const items = listValues(rule).map((text) => ({ label: text, checked: text === now, action: () => setCell(r, c, text) }));
    if (!items.length) items.push({ label: 'De lijst is leeg', disabled: true });
    const b = dvBtn.getBoundingClientRect();
    P.showMenu(items, b.right - 210, b.bottom + 3, dvBtn);
  }
  dvBtn.addEventListener('mousedown', (e) => e.preventDefault());
  dvBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openValidationList();
  });

  async function validationDialog() {
    commitPending();
    const g = rng();
    const old = validationFor(sel.ar, sel.ac);
    const range = el('input', { type: 'text', id: 'dv-range', value: old ? old.range : rangeName(g), spellcheck: 'false' });
    const type = el('select', { id: 'dv-type' },
      el('option', { value: 'list', text: 'Keuzelijst' }), el('option', { value: 'number', text: 'Getal' }), el('option', { value: 'whole', text: 'Geheel getal' }));
    type.value = old ? old.type : 'list';
    const values = el('textarea', { id: 'dv-values', rows: '4', placeholder: 'Eén waarde per regel' });
    values.value = old && Array.isArray(old.list) ? old.list.join('\n') : '';
    const src = el('input', { type: 'text', id: 'dv-src', value: (old && old.src) || '', placeholder: 'Bijvoorbeeld F2:F10', spellcheck: 'false' });
    const min = el('input', { type: 'text', id: 'dv-min', value: old && old.min != null ? numRaw(old.min) : '' });
    const max = el('input', { type: 'text', id: 'dv-max', value: old && old.max != null ? numRaw(old.max) : '' });
    const strict = el('input', { type: 'checkbox', id: 'dv-strict', checked: !old || old.strict !== 0 });
    const listPart = el('div', null,
      el('label', { for: 'dv-values', text: 'Waarden in de lijst' }), values,
      el('label', { for: 'dv-src', text: 'Of haal de waarden uit dit bereik' }), src);
    const numPart = el('div', { class: 'dlg-row' },
      el('div', null, el('label', { for: 'dv-min', text: 'Minimaal' }), min),
      el('div', null, el('label', { for: 'dv-max', text: 'Maximaal' }), max));
    const sync = () => {
      listPart.hidden = type.value !== 'list';
      numPart.hidden = type.value === 'list';
    };
    type.addEventListener('change', sync);
    sync();
    const choice = await P.dialog({
      title: 'Gegevensvalidatie',
      content: el('div', null,
        el('div', { class: 'dlg-row' },
          el('div', null, el('label', { for: 'dv-range', text: 'Bereik' }), range),
          el('div', null, el('label', { for: 'dv-type', text: 'Toegestaan' }), type)),
        listPart, numPart,
        el('label', { class: 'dlg-check' }, strict, 'Invoer weigeren die niet klopt')),
      buttons: [
        { label: 'Validatie verwijderen', left: true, value: 'remove' },
        { label: 'Annuleren', value: null },
        { label: 'Opslaan', primary: true, value: 'save' },
      ],
    });
    if (!choice) return;
    const target = O.parseRange(range.value);
    if (!target) return P.toast('Vul een geldig bereik in, bijvoorbeeld B2:B20.');
    if (choice === 'remove') {
      if (!sh.valid.some((rule) => O.overlaps(O.parseRange(rule.range), target))) return;
      pushUndo();
      sh.valid = sh.valid.filter((rule) => !O.overlaps(O.parseRange(rule.range), target));
      return afterChange();
    }
    const rule = { range: O.rangeText(target), type: type.value, strict: strict.checked ? 1 : 0 };
    if (rule.type === 'list') {
      const from = O.parseRange(src.value);
      if (from) rule.src = O.rangeText(from);
      else rule.list = values.value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).slice(0, 500);
      if (!rule.src && !rule.list.length) return P.toast('Vul ten minste één waarde in, of een bereik met waarden.');
    } else {
      const lo = F.parseNumber(min.value);
      const hi = F.parseNumber(max.value);
      if (lo != null) rule.min = lo;
      if (hi != null) rule.max = hi;
    }
    pushUndo();
    sh.valid = sh.valid.filter((x) => x !== old && x.range !== rule.range);
    sh.valid.unshift(rule);
    afterChange();
  }

  /* ---------- Automatisch filter ---------- */
  function toggleFilter() {
    commitPending();
    if (sh.filter) {
      pushUndo();
      sh.filter = null;
      return afterChange();
    }
    let g = rng();
    if (isSingle(g)) g = currentRegion();
    if (g.r1 === g.r2) return P.toast('Zet de cel in een tabel met een koprij en ten minste één rij eronder.');
    pushUndo();
    sh.filter = { range: O.rangeText(g), hide: {} };
    afterChange();
  }
  wrap.addEventListener('click', (e) => {
    const b = e.target.closest('.flt-btn');
    if (b && sh.filter) openFilterMenu(+b.dataset.c, b);
  });
  function openFilterMenu(c, btn) {
    commitPending();
    const g = O.parseRange(sh.filter.range);
    const last = Math.min(g.r2, sh.rows - 1);
    const hidden = new Set((sh.filter.hide[c] || []).map(String));
    const seen = new Set();
    for (let r = g.r1 + 1; r <= last; r++) seen.add(display(sh.cells[F.addr(c, r)], val(r, c)));
    const keys = [...seen].sort((a, b) => a.localeCompare(b, 'nl', { numeric: true, sensitivity: 'base' }));
    const boxes = keys.map((k) => el('input', { type: 'checkbox', value: k, checked: !hidden.has(k) }));
    const all = el('input', { type: 'checkbox', checked: !hidden.size });
    const rows = keys.map((k, i) => el('label', { class: 'flt-opt' }, boxes[i], el('span', { text: k === '' ? '(Leeg)' : k })));
    const search = el('input', { type: 'search', class: 'flt-search', placeholder: 'Zoeken', 'aria-label': 'Zoeken in de waarden' });
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase();
      rows.forEach((row, i) => (row.hidden = !!q && !keys[i].toLowerCase().includes(q)));
    });
    all.addEventListener('change', () => boxes.forEach((b, i) => !rows[i].hidden && (b.checked = all.checked)));
    const body = { r1: g.r1 + 1, c1: g.c1, r2: last, c2: Math.min(g.c2, sh.cols - 1) };
    const sortItem = (label, desc) => el('button', { type: 'button', class: 'menu-item', html: P.icon('sort'), onclick: () => { P.closeMenu(); sortRange(desc, body, c); } }, el('span', { text: label }));
    const apply = () => {
      const hide = keys.filter((k, i) => !boxes[i].checked);
      P.closeMenu();
      if (hide.length === keys.length && keys.length) return P.toast('Kies ten minste één waarde.');
      pushUndo();
      if (hide.length) sh.filter.hide[c] = hide;
      else delete sh.filter.hide[c];
      afterChange();
    };
    const node = el('div', { class: 'menu flt-menu' },
      sortItem('Sorteren van A naar Z', false), sortItem('Sorteren van Z naar A', true),
      el('div', { class: 'menu-sep' }),
      search,
      el('label', { class: 'flt-opt flt-all' }, all, el('span', { text: 'Alles selecteren' })),
      el('div', { class: 'flt-list' }, rows),
      el('div', { class: 'flt-foot' },
        el('button', { type: 'button', class: 'btn', text: 'Annuleren', onclick: () => P.closeMenu() }),
        el('button', { type: 'button', class: 'btn primary', id: 'flt-apply', text: 'Toepassen', onclick: apply })));
    const b = btn.getBoundingClientRect();
    P.showMenu(node, b.left, b.bottom + 3, btn);
  }

  /* ---------- Zoeken en vervangen ---------- */
  const findbar = $('findbar');
  const findText = $('find-text');
  const findRepl = $('find-repl');
  const findCount = $('find-count');
  const findOpts = () => ({ matchCase: $('find-case').checked, whole: $('find-whole').checked });
  function hits(re, text) {
    re.lastIndex = 0;
    return re.test(text);
  }
  /* Alle cellen waarvan de invoer of de weergave de zoektekst bevat, in leesvolgorde. */
  function findMatches() {
    const re = O.searchPattern(findText.value, findOpts());
    const out = [];
    if (!re) return out;
    for (const a in sh.cells) {
      const cell = sh.cells[a];
      const p = hasValue(cell) ? F.parseAddr(a) : null;
      if (!p || p.r >= sh.rows || p.c >= sh.cols || hiddenRows.has(p.r)) continue;
      if (hits(re, String(cell.v)) || hits(re, display(cell, val(p.r, p.c)))) out.push(p);
    }
    return out.sort((x, y) => x.r - y.r || x.c - y.c);
  }
  function findStep(dir) {
    const list = findMatches();
    if (!list.length) {
      findCount.textContent = findText.value ? 'Niet gevonden' : '';
      return false;
    }
    const after = (p) => p.r > sel.ar || (p.r === sel.ar && p.c > sel.ac);
    const before = (p) => p.r < sel.ar || (p.r === sel.ar && p.c < sel.ac);
    let i = dir > 0 ? list.findIndex(after) : list.length - 1 - list.slice().reverse().findIndex(before);
    if (i < 0 || i >= list.length) i = dir > 0 ? 0 : list.length - 1;
    select(list[i].r, list[i].c);
    findCount.textContent = i + 1 + ' van ' + list.length;
    return true;
  }
  /* Vervangt in de invoer van één cel; geeft true als er iets veranderde. */
  function replaceInCell(p) {
    const cell = sh.cells[F.addr(p.c, p.r)];
    const raw = String(cell.v);
    const next = O.replaceIn(raw, findText.value, findRepl.value, findOpts());
    if (next === raw) return false;
    setRaw(sh, p.r, p.c, next);
    return true;
  }
  function replaceOne() {
    const here = findMatches().find((p) => p.r === sel.ar && p.c === sel.ac);
    if (here) {
      pushUndo();
      if (replaceInCell(here)) afterChange();
      else undoStack.pop();
    }
    findStep(1);
  }
  function replaceAll() {
    const list = findMatches();
    if (!list.length) return (findCount.textContent = findText.value ? 'Niet gevonden' : '');
    pushUndo();
    const n = list.filter(replaceInCell).length;
    if (n) afterChange();
    else undoStack.pop();
    findCount.textContent = n + (n === 1 ? ' cel aangepast' : ' cellen aangepast');
  }
  function openFind(replace) {
    commitPending();
    findbar.hidden = false;
    const input = replace ? findRepl : findText;
    if (replace && !findText.value) findText.focus();
    else input.focus();
    document.activeElement.select();
    updateSel(false);
  }
  function closeFind() {
    findbar.hidden = true;
    findCount.textContent = '';
    wrap.focus({ preventScroll: true });
    updateSel(false);
  }
  $('find-next').addEventListener('click', () => findStep(1));
  $('find-prev').addEventListener('click', () => findStep(-1));
  $('find-one').addEventListener('click', replaceOne);
  $('find-all').addEventListener('click', replaceAll);
  $('find-close').addEventListener('click', closeFind);
  findbar.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') closeFind();
    else if (e.key === 'Enter' && e.target === findText) {
      e.preventDefault();
      findStep(e.shiftKey ? -1 : 1);
    } else if (e.key === 'Enter' && e.target === findRepl) {
      e.preventDefault();
      replaceOne();
    } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'h')) {
      e.preventDefault();
      openFind(e.key.toLowerCase() === 'h');
    }
  });
  findText.addEventListener('input', () => (findCount.textContent = ''));

  /* ---------- Grafieken ----------
     grafiek = { id, type, range, x, y, w, h (px vanaf de linkerbovenhoek van A1), title, xTitle, yTitle,
                 legend (auto|right|bottom|top|none), palette, headerRow, headerCol, byRows, stacked, labels } */
  let chartSel = null;
  const chartById = (id) => sh.charts.find((ch) => ch.id === id) || null;
  const nearInt = (x) => Math.abs(x - Math.round(x)) < 1e-9;

  /* De cellen van het gegevensbereik als waarden en als weergavetekst, plus de notatie van de getallen. */
  function chartCells(range) {
    const g = O.parseRange(range);
    const out = { values: [], texts: [], fmt: undefined };
    if (!g) return out;
    for (let r = g.r1; r <= Math.min(g.r2, sh.rows - 1); r++) {
      const rowV = [];
      const rowT = [];
      for (let c = g.c1; c <= Math.min(g.c2, sh.cols - 1); c++) {
        const cell = sh.cells[F.addr(c, r)];
        const v = val(r, c);
        rowV.push(v instanceof F.FError ? null : v);
        rowT.push(display(cell, v));
        if (out.fmt === undefined && typeof v === 'number' && (r > g.r1 || g.r1 === g.r2) && (c > g.c1 || g.c1 === g.c2)) out.fmt = (cell && cell.s && cell.s.fmt) || null;
      }
      out.values.push(rowV);
      out.texts.push(rowT);
    }
    return out;
  }
  function chartSvg(ch, w, h) {
    const d = chartCells(ch.range);
    const fmt = d.fmt === 'currency' || d.fmt === 'percent' ? d.fmt : null;
    const format = fmt ? (v) => F.format(v, fmt, nearInt(fmt === 'percent' ? v * 100 : v) ? 0 : undefined) : undefined;
    return C.render(ch, C.extract(ch, d.values, d.texts), { width: w || ch.w, height: h || ch.h, format });
  }

  function renderCharts() {
    const top = table.tHead ? table.tHead.offsetHeight : DEF_H;
    const nodes = new Map([...chartLayer.children].map((n) => [n.dataset.id, n]));
    for (const ch of sh.charts) {
      let node = nodes.get(ch.id);
      nodes.delete(ch.id);
      if (!node) {
        node = el('div', { class: 'chart', 'data-id': ch.id },
          el('div', { class: 'chart-body' }),
          el('div', { class: 'chart-tools' },
            el('button', { type: 'button', class: 'tb-btn', 'data-act': 'edit', title: 'Grafiek bewerken', 'aria-label': 'Grafiek bewerken', html: P.icon('edit') }),
            el('button', { type: 'button', class: 'tb-btn', 'data-act': 'more', title: 'Meer acties', 'aria-label': 'Meer acties voor de grafiek', html: P.icon('more') })),
          ['nw', 'ne', 'sw', 'se'].map((k) => el('i', { class: 'chart-handle ' + k, 'data-corner': k })));
        chartLayer.append(node);
      }
      node.style.left = HDR_W + ch.x + 'px';
      node.style.top = top + ch.y + 'px';
      node.style.width = ch.w + 'px';
      node.style.height = ch.h + 'px';
      node.firstChild.innerHTML = chartSvg(ch);
      node.classList.toggle('on', chartSel === ch.id);
    }
    for (const node of nodes.values()) node.remove();
    if (chartSel && !chartById(chartSel)) chartSel = null;
  }
  function selectChart(id) {
    if (chartSel === id) return;
    chartSel = id;
    for (const n of chartLayer.children) n.classList.toggle('on', n.dataset.id === id);
  }
  function chartMenu(ch) {
    return [
      { label: 'Grafiek bewerken…', icon: 'edit', action: () => editChart(ch.id) },
      { label: 'Dupliceren', icon: 'copy', action: () => { pushUndo(); const copy = { ...JSON.parse(JSON.stringify(ch)), id: P.uid(), x: ch.x + 24, y: ch.y + 24 }; sh.charts.push(copy); chartSel = copy.id; afterChange(); } },
      '-',
      { label: P.exportVerb + ' als PNG', icon: 'download', action: () => exportChart(ch, 'png') },
      { label: P.exportVerb + ' als SVG', icon: 'download', action: () => exportChart(ch, 'svg') },
      '-',
      { label: 'Verwijderen', icon: 'trash', danger: true, kbd: 'Del', action: () => deleteChart(ch.id) },
    ];
  }
  function deleteChart(id) {
    if (!chartById(id)) return;
    pushUndo();
    sh.charts = sh.charts.filter((ch) => ch.id !== id);
    chartSel = null;
    afterChange();
  }
  chartLayer.addEventListener('mousedown', (e) => {
    const node = e.target.closest('.chart');
    const ch = node && chartById(node.dataset.id);
    if (!ch) return;
    if (edit) endEdit(true, 0, 0, false);
    selectChart(ch.id);
    wrap.focus({ preventScroll: true });
    if (e.button !== 0 || e.target.closest('.chart-tools')) return;
    e.preventDefault();
    drag = { type: 'chart', ch, node, corner: e.target.dataset.corner || '', x: e.clientX, y: e.clientY, ox: ch.x, oy: ch.y, ow: ch.w, oh: ch.h, moved: false };
  });
  function moveChart(e) {
    const d = drag;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved) {
      if (Math.abs(dx) + Math.abs(dy) < 3) return;
      pushUndo();
      d.moved = true;
    }
    const ch = d.ch;
    if (!d.corner) {
      ch.x = Math.max(0, d.ox + dx);
      ch.y = Math.max(0, d.oy + dy);
    } else {
      const west = d.corner.includes('w');
      const north = d.corner.includes('n');
      ch.w = P.clamp(d.ow + (west ? -dx : dx), 200, 1600);
      ch.h = P.clamp(d.oh + (north ? -dy : dy), 140, 1200);
      if (west) ch.x = Math.max(0, d.ox + d.ow - ch.w);
      if (north) ch.y = Math.max(0, d.oy + d.oh - ch.h);
      d.node.firstChild.innerHTML = chartSvg(ch);
    }
    d.node.style.left = HDR_W + ch.x + 'px';
    d.node.style.top = table.tHead.offsetHeight + ch.y + 'px';
    d.node.style.width = ch.w + 'px';
    d.node.style.height = ch.h + 'px';
  }
  chartLayer.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    const node = e.target.closest('.chart');
    const ch = b && node && chartById(node.dataset.id);
    if (!ch) return;
    if (b.dataset.act === 'edit') return editChart(ch.id);
    const r = b.getBoundingClientRect();
    P.showMenu(chartMenu(ch), r.left, r.bottom + 4, b);
  });
  chartLayer.addEventListener('dblclick', (e) => {
    const node = e.target.closest('.chart');
    if (node && !e.target.closest('.chart-tools')) editChart(node.dataset.id);
  });
  chartLayer.addEventListener('contextmenu', (e) => {
    const node = e.target.closest('.chart');
    const ch = node && chartById(node.dataset.id);
    if (!ch) return;
    e.preventDefault();
    e.stopPropagation();
    selectChart(ch.id);
    P.showMenu(chartMenu(ch), e.clientX, e.clientY);
  });

  /* Venster voor een nieuwe of bestaande grafiek, met een voorbeeld dat meteen meebeweegt. */
  function chartDialog(spec, title, okLabel) {
    const work = { ...spec };
    const preview = el('div', { class: 'chart-preview' });
    const draw = () => (preview.innerHTML = chartSvg(work, 620, 260));
    const field = (id, label, node) => el('div', null, el('label', { for: id, text: label }), node);
    const text = (id, key, placeholder) => {
      const n = el('input', { type: 'text', id, value: work[key] || '', placeholder: placeholder || '', spellcheck: 'false' });
      n.addEventListener('input', () => {
        work[key] = n.value;
        draw();
      });
      return n;
    };
    const pick = (id, key, options) => {
      const n = el('select', { id }, Object.keys(options).map((k) => el('option', { value: k, text: options[k] })));
      n.value = work[key] || Object.keys(options)[0];
      n.addEventListener('change', () => {
        work[key] = n.value;
        draw();
      });
      return n;
    };
    const check = (id, key, label) => {
      const n = el('input', { type: 'checkbox', id, checked: !!work[key] });
      n.addEventListener('change', () => {
        work[key] = n.checked;
        draw();
      });
      return el('label', { class: 'dlg-check' }, n, label);
    };
    draw();
    return P.dialog({
      title, wide: true,
      content: el('div', { class: 'chart-dialog' },
        preview,
        el('div', { class: 'dlg-row' },
          field('ch-type', 'Soort grafiek', pick('ch-type', 'type', C.TYPES)),
          field('ch-range', 'Gegevensbereik', text('ch-range', 'range', 'Bijvoorbeeld A1:D8')),
          field('ch-palette', 'Kleuren', pick('ch-palette', 'palette', C.PALETTE_NAMES))),
        el('div', { class: 'dlg-row' },
          field('ch-title', 'Titel', text('ch-title', 'title')),
          field('ch-legend', 'Legenda', pick('ch-legend', 'legend', { auto: 'Automatisch', right: 'Rechts', bottom: 'Onder', top: 'Boven', none: 'Geen' }))),
        el('div', { class: 'dlg-row' },
          field('ch-xtitle', 'Titel horizontale as', text('ch-xtitle', 'xTitle')),
          field('ch-ytitle', 'Titel verticale as', text('ch-ytitle', 'yTitle'))),
        el('div', { class: 'chart-checks' },
          check('ch-header-row', 'headerRow', 'Eerste rij bevat namen'),
          check('ch-header-col', 'headerCol', 'Eerste kolom bevat categorieën'),
          check('ch-by-rows', 'byRows', 'Reeksen staan in rijen'),
          check('ch-stacked', 'stacked', 'Gestapeld'),
          check('ch-labels', 'labels', 'Waarden tonen'))),
      buttons: [
        { label: 'Annuleren', value: null },
        { label: okLabel, primary: true, value: () => work },
      ],
    });
  }
  async function insertChart() {
    commitPending();
    let g = rng();
    if (isSingle(g)) g = currentRegion();
    const range = O.rangeText(g);
    const guess = C.guessHeaders(chartCells(range).values);
    const spec = await chartDialog({ type: 'column', range, title: '', xTitle: '', yTitle: '', legend: 'auto', palette: 'pillar', headerRow: guess.headerRow, headerCol: guess.headerCol, byRows: false, stacked: false, labels: false }, 'Grafiek invoegen', 'Invoegen');
    if (!spec) return;
    const picked = O.parseRange(spec.range);
    if (!picked) return P.toast('Het gegevensbereik is niet geldig. Gebruik bijvoorbeeld A1:D8.');
    spec.range = O.rangeText(picked);
    const q = rect(Math.min(g.r1, sh.rows - 1), Math.min(g.c2, sh.cols - 1));
    const head = table.tHead.offsetHeight;
    let x = q.l + q.w - HDR_W + 24;
    if (x + 480 > wrap.scrollLeft + wrap.clientWidth - HDR_W) x = Math.max(0, wrap.scrollLeft + wrap.clientWidth - HDR_W - 500);
    const y = Math.max(wrap.scrollTop + 16, Math.min(q.t - head, wrap.scrollTop + wrap.clientHeight - 340));
    pushUndo();
    const ch = { id: P.uid(), ...spec, x: Math.round(x), y: Math.round(Math.max(0, y)), w: 480, h: 300 };
    sh.charts.push(ch);
    chartSel = ch.id;
    afterChange();
    wrap.focus({ preventScroll: true });
  }
  async function editChart(id) {
    const ch = chartById(id);
    if (!ch) return;
    const spec = await chartDialog(ch, 'Grafiek bewerken', 'Opslaan');
    if (!spec || !chartById(id)) return;
    const picked = O.parseRange(spec.range);
    if (!picked) return P.toast('Het gegevensbereik is niet geldig. Gebruik bijvoorbeeld A1:D8.');
    pushUndo();
    Object.assign(chartById(id), spec, { range: O.rangeText(picked), id });
    afterChange();
  }
  function exportChart(ch, kind) {
    const svg = chartSvg(ch);
    const name = P.safeName(ch.title || doc.title + ' grafiek');
    if (kind === 'svg') return P.download(name + '.svg', svg, 'image/svg+xml');
    const img = new Image();
    img.onerror = () => P.toast('De grafiek kon niet als afbeelding worden gemaakt.');
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = ch.w * 2;
      canvas.height = ch.h * 2;
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => (blob ? P.download(name + '.png', blob, 'image/png') : img.onerror()), 'image/png');
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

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
        const asShown = fmt === 'date' || fmt === 'percent' || fmt === 'time' || fmt === 'datetime';
        let text = v == null ? '' : typeof v === 'number' && !asShown ? F.format(v) : display(cell, v);
        if (/[";\n\r]/.test(text)) text = '"' + text.replace(/"/g, '""') + '"';
        line.push(text);
      }
      lines.push(line.join(';'));
    }
    P.download(P.safeName(doc.title) + (book.sheets.length > 1 ? ' - ' + P.safeName(sh.name) : '') + '.csv', '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');
  }

  /* De lijn aan één zijde van een cel: de eigen rand, of die van de buurcel aan de andere kant. */
  function sideLine(r, c, side) {
    const bd = (a) => (sh.cells[a] && sh.cells[a].s && sh.cells[a].s.bd) || null;
    const own = bd(F.addr(c, r));
    if (own && own[side]) return own[side];
    const dr = side === 't' ? -1 : side === 'b' ? 1 : 0;
    const dc = side === 'l' ? -1 : side === 'r' ? 1 : 0;
    if (r + dr < 0 || c + dc < 0) return null;
    const other = bd(F.addr(c + dc, r + dr));
    return (other && other[{ t: 'b', b: 't', l: 'r', r: 'l' }[side]]) || null;
  }

  /* Bouwt de afdrukversie van het blad: samenvoegingen, randen, voorwaardelijke opmaak en grafieken. */
  function buildPrint() {
    if (edit) endEdit(true, 0, 0, false);
    const area = $('print-area');
    area.textContent = '';
    let lastR = -1;
    let lastC = -1;
    for (const a in sh.cells) {
      const cell = sh.cells[a];
      if (!hasValue(cell) && !(cell.s && (cell.s.bg || cell.s.bd))) continue;
      const p = F.parseAddr(a);
      if (!p || p.r >= sh.rows || p.c >= sh.cols) continue;
      const m = mergeOf(p.r, p.c);
      lastR = Math.max(lastR, m ? m.r + m.rs - 1 : p.r);
      lastC = Math.max(lastC, m ? m.c + m.cs - 1 : p.c);
    }
    area.append(el('h1', { text: doc.title + (book.sheets.length > 1 ? ' — ' + sh.name : '') }));
    if (lastR >= 0) {
      const t = el('table');
      for (let r = 0; r <= lastR; r++) {
        if (hiddenRows.has(r)) continue;
        const tr = el('tr');
        if (+sh.rowH[r] > DEF_H) tr.style.height = Math.round(sh.rowH[r] * 0.75) + 'pt';
        for (let c = 0; c <= lastC; c++) {
          const m = mergeOf(r, c);
          if (m && (m.r !== r || m.c !== c)) continue;
          const a = F.addr(c, r);
          const cell = sh.cells[a];
          const v = val(r, c);
          const s = (cell && cell.s) || {};
          const td = el('td', { text: display(cell, v) });
          let css = (typeof v === 'number' ? 'text-align:right;' : '') + cellCss(s);
          const extra = cfStyles && cfStyles.get(a);
          if (extra) {
            css += cellCss(extra);
            if (extra.bar && safeColor(extra.bar.color)) {
              const tint = 'color-mix(in srgb, ' + extra.bar.color + ' 55%, white)';
              css += 'background-image:linear-gradient(90deg,' + tint + ',' + tint + ');background-repeat:no-repeat;background-size:' + P.clamp(+extra.bar.pct || 0, 0, 100) + '% calc(100% - 4px);background-position:0 2px;';
            }
          }
          if (s.wrap) css += 'max-width:' + Math.round(colW(c) * 0.75) + 'pt;';
          const r2 = m ? m.r + m.rs - 1 : r;
          const c2 = m ? m.c + m.cs - 1 : c;
          const sides = { t: sideLine(r, c, 't'), l: sideLine(r, c, 'l'), b: sideLine(r2, c, 'b'), r: sideLine(r, c2, 'r') };
          for (const side in sides) {
            const line = sides[side] && O.borderCss(sides[side]);
            if (line) css += SIDE_CSS[side] + ':' + line + ';';
          }
          td.style.cssText = css;
          if (m) {
            let rs = 0;
            for (let i = m.r; i <= Math.min(m.r + m.rs - 1, lastR); i++) if (!hiddenRows.has(i)) rs++;
            td.rowSpan = Math.max(1, rs);
            td.colSpan = Math.min(m.cs, lastC - c + 1);
          }
          tr.append(td);
        }
        t.append(tr);
      }
      area.append(t);
    }
    for (const ch of sh.charts) area.append(el('div', { class: 'print-chart', html: chartSvg(ch), style: { width: Math.round(ch.w * 0.75) + 'pt' } }));
  }
  window.addEventListener('beforeprint', buildPrint);

  const common = P.fileMenuCommon(doc, () => {
    if (edit) endEdit(true, 0, 0);
    touch.flush();
    doc.data = book;
  });
  /* Echte Excel- en OpenDocument-bestanden komen van de omzetters (js/fmt-xlsx.js en js/fmt-ods.js). */
  function exportTo(id) {
    if (edit) endEdit(true, 0, 0);
    touch.flush();
    doc.data = book;
    P.withFormats().then((F) => F.exportDoc(doc, id)).then(
      (res) => P.download(res.name, res.content),
      (e) => P.toast('Exporteren mislukt: ' + ((e && e.message) || 'onbekende fout') + '.', 7000)
    );
  }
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
          { label: P.exportVerb + ' als Excel (.xlsx)', icon: 'download', action: () => exportTo('xlsx') },
          { label: P.exportVerb + ' als OpenDocument (.ods)', icon: 'download', action: () => exportTo('ods') },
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
          '-',
          { label: 'Zoeken…', icon: 'search', kbd: 'Ctrl+F', action: () => openFind(false) },
          { label: 'Zoeken en vervangen…', icon: 'search', kbd: 'Ctrl+H', action: () => openFind(true) },
        ],
      },
      {
        label: 'Beeld',
        items: () => {
          const fz = sh.freeze;
          return [
            { head: 'Titels blokkeren' },
            { label: 'Bovenste rij blokkeren', icon: 'freeze', checked: fz.rows === 1 && !fz.cols, action: () => setFreeze(1, 0) },
            { label: 'Eerste kolom blokkeren', icon: 'freeze', checked: fz.cols === 1 && !fz.rows, action: () => setFreeze(0, 1) },
            { label: 'Blokkeren tot aan cel ' + F.addr(sel.ac, sel.ar), icon: 'freeze', disabled: !sel.ar && !sel.ac, action: () => setFreeze(sel.ar, sel.ac) },
            { label: 'Blokkering opheffen', disabled: !fz.rows && !fz.cols, action: () => setFreeze(0, 0) },
          ];
        },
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
          { label: 'Grafiek…', icon: 'chart', action: insertChart },
          { label: 'Nieuw blad', icon: 'plus', action: addSheet },
        ],
      },
      {
        label: 'Opmaak',
        items: () => {
          const g = rng();
          const s = styleOf(sel.ar, sel.ac);
          return [
            { label: 'Cellen samenvoegen', icon: 'mergeCells', disabled: isSingle(g), action: () => mergeCells(false) },
            { label: 'Samenvoegen en centreren', icon: 'mergeCells', disabled: isSingle(g), action: () => mergeCells(true) },
            { label: 'Samenvoeging opheffen', disabled: !sh.merges.some((m) => O.overlaps(O.mergeRange(m), g)), action: unmergeCells },
            '-',
            { label: 'Tekstterugloop', icon: 'wrapText', checked: !!s.wrap, action: () => toggleStyle('wrap') },
            { label: 'Voorwaardelijke opmaak…', icon: 'grid', action: conditionalDialog },
            '-',
            { label: 'Kolombreedte passend maken', action: fitColumns },
            { label: 'Rijhoogte automatisch', action: () => { commitPending(); autoRowHeight(g.r1, g.r2); } },
          ];
        },
      },
      {
        label: 'Gegevens',
        items: () => [
          { label: 'Sorteren van A naar Z', icon: 'sort', action: () => sortRange(false) },
          { label: 'Sorteren van Z naar A', icon: 'sort', action: () => sortRange(true) },
          '-',
          { label: 'Filter', icon: 'filter', checked: !!sh.filter, action: toggleFilter },
          { label: 'Gegevensvalidatie…', icon: 'listUl', action: validationDialog },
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

  /* Na een keuze uit een menu of het sluiten van een venster gaat de focus terug naar het blad,
     zodat het toetsenbord blijft werken. */
  const backToGrid = () => {
    const a = document.activeElement;
    if ((!a || a === document.body || !a.isConnected) && !document.querySelector('dialog[open]')) wrap.focus({ preventScroll: true });
  };
  const refocus = () => {
    backToGrid();
    setTimeout(backToGrid, 0);
  };
  document.addEventListener('click', (e) => e.target.closest('.menu') && refocus());
  document.addEventListener('close', refocus, true);

  /* Voor de eigen tests: een blik in het model zonder de app te storen. */
  window.PillarSheetsApp = { book: () => book, sheet: () => sh, printHtml: () => (buildPrint(), $('print-area').innerHTML) };
})();
