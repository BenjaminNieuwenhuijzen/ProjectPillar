/* Pillar Sheets — van en naar de neutrale vorm (zie neutral.js).
   Wordt op de pagina's van alle apps geladen: alleen functies op de gegevens, niets van de Sheets-pagina zelf.
   Nodig, in deze volgorde: core.js, formula.js, sheetops.js, neutral.js; chart.js mag erbij (dan gaan grafieken
   als afbeelding mee in het document). Het model van een spreadsheet staat beschreven bovenaan sheets.js. */
(function () {
  'use strict';
  const P = window.Pillar;
  const N = P && P.neutral;
  const F = window.PillarFormula;
  const O = window.PillarSheetOps;
  if (!N || !F || !O) return;

  const MAX_ROWS = 5000;
  const MAX_COLS = 200;
  const safeColor = (c) => typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c);
  const sheetName = (name, n) => String(name || '').replace(/['!:[\]*?/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30) || 'Blad' + n;

  /* ---------- Spreadsheet → neutraal ---------- */
  /* Celwaarde voor de tabellen: getallen blijven getallen, datums en tijden worden leesbare tekst. */
  function plain(v, text, fmt) {
    if (v == null || v === '') return null;
    if (v instanceof F.FError) return text;
    if (typeof v === 'number') return fmt === 'date' || fmt === 'time' || fmt === 'datetime' ? text : v;
    return v;
  }

  function cellStyle(s, v) {
    let css = '';
    if (s.b) css += 'font-weight:700;';
    if (s.i) css += 'font-style:italic;';
    if (s.u) css += 'text-decoration:underline;';
    if (safeColor(s.c)) css += 'color:' + s.c + ';';
    if (safeColor(s.bg)) css += 'background-color:' + s.bg + ';';
    const al = s.al === 'left' || s.al === 'center' || s.al === 'right' ? s.al : typeof v === 'number' ? 'right' : '';
    if (al) css += 'text-align:' + al + ';';
    return css;
  }

  function to(data) {
    const sheets = (data && Array.isArray(data.sheets) ? data.sheets : []).filter((s) => s && typeof s === 'object');
    const k = O.calc({ sheets });
    const tables = [];
    let html = '';
    sheets.forEach((s, si) => {
      const cells = s.cells && typeof s.cells === 'object' ? s.cells : {};
      const merges = O.cleanMerges(s.merges, MAX_ROWS, MAX_COLS);
      const u = k.used(si);
      const height = Math.min(u.rows, MAX_ROWS);
      const width = Math.min(u.cols, MAX_COLS);
      const name = sheetName(s.name, si + 1);
      const rows = [];
      let body = '';
      for (let r = 0; r < height; r++) {
        const row = [];
        body += '<tr>';
        for (let c = 0; c < width; c++) {
          const cell = cells[F.addr(c, r)];
          const st = (cell && cell.s) || {};
          const v = k.value(si, r, c);
          const text = k.text(si, r, c);
          row.push(plain(v, text, st.fmt));
          const m = merges.length ? O.mergeAt(merges, r, c) : null;
          if (m && (m.r !== r || m.c !== c)) continue;
          const css = cellStyle(st, v);
          const span = m ? (m.cs > 1 ? ' colspan="' + Math.min(m.cs, width - c) + '"' : '') + (m.rs > 1 ? ' rowspan="' + Math.min(m.rs, height - r) + '"' : '') : '';
          body += '<td' + span + (css ? ' style="' + css + '"' : '') + '>' + (P.esc(text).replace(/\n/g, '<br>') || '<br>') + '</td>';
        }
        body += '</tr>';
        rows.push(row);
      }
      /* Een eerste rij met alleen tekst boven andere rijen is een koprij. */
      const header = rows.length > 1 && rows[0].some((x) => x != null) && rows[0].every((x) => x == null || typeof x === 'string');
      tables.push({ name, header, rows });
      if (sheets.length > 1) html += '<h2>' + P.esc(name) + '</h2>';
      html += rows.length ? '<table><tbody>' + body + '</tbody></table>' : '<p><br></p>';
      html += chartsHtml(s, si, k);
    });
    return { html: html || '<p><br></p>', tables };
  }

  /* Grafieken gaan als afbeelding mee, als de grafiekmodule op de pagina staat. */
  function chartsHtml(s, si, k) {
    const C = window.PillarChart;
    if (!C || !Array.isArray(s.charts)) return '';
    let out = '';
    for (const ch of s.charts) {
      const g = ch && O.parseRange(ch.range);
      if (!g) continue;
      const values = [];
      const texts = [];
      for (let r = g.r1; r <= Math.min(g.r2, g.r1 + MAX_ROWS); r++) {
        const rowV = [];
        const rowT = [];
        for (let c = g.c1; c <= Math.min(g.c2, g.c1 + MAX_COLS); c++) {
          const v = k.value(si, r, c);
          rowV.push(v instanceof F.FError ? null : v);
          rowT.push(k.text(si, r, c));
        }
        values.push(rowV);
        texts.push(rowT);
      }
      let svg = '';
      try {
        svg = C.render(ch, C.extract(ch, values, texts), { width: 640, height: 400 });
      } catch (e) {
        continue;
      }
      out += '<p><img src="data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) + '" alt="' + P.esc(ch.title || 'Grafiek') + '" style="width:640px"></p>';
    }
    return out;
  }

  /* ---------- Neutraal → spreadsheet ---------- */
  function from(n) {
    const tables = (n && Array.isArray(n.tables) ? n.tables : []).filter((t) => t && Array.isArray(t.rows));
    const names = new Set();
    const sheets = tables.map((t, i) => {
      const rows = t.rows.slice(0, MAX_ROWS).map((r) => (Array.isArray(r) ? r.slice(0, MAX_COLS) : [r]));
      const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
      let name = sheetName(t.name, i + 1);
      for (let k = 2; names.has(name.toLowerCase()); k++) name = sheetName(t.name, i + 1).slice(0, 26) + ' ' + k;
      names.add(name.toLowerCase());
      const s = {
        name, cells: {}, colW: {}, rowH: {}, rows: Math.max(100, rows.length + 20), cols: Math.max(26, width),
        merges: [], freeze: { rows: 0, cols: 0 }, cf: [], valid: [], filter: null, charts: [],
      };
      rows.forEach((row, r) => row.forEach((v, c) => O.putValue(s, r, c, v)));
      /* De koprij vet, en kolommen met lange tekst wat breder. */
      if (t.header !== false && rows.length > 1) {
        rows[0].forEach((v, c) => {
          const cell = s.cells[F.addr(c, 0)];
          if (cell) (cell.s || (cell.s = {})).b = 1;
        });
      }
      for (let c = 0; c < width; c++) {
        let len = 0;
        for (let r = 0; r < Math.min(rows.length, 200); r++) len = Math.max(len, N.cellText(rows[r][c]).length);
        if (len > 12) s.colW[c] = Math.min(360, Math.round(len * 7.2 + 16));
      }
      return s;
    });
    if (!sheets.length) {
      sheets.push({
        name: 'Blad1', cells: {}, colW: {}, rowH: {}, rows: 100, cols: 26,
        merges: [], freeze: { rows: 0, cols: 0 }, cf: [], valid: [], filter: null, charts: [],
      });
    }
    return { sheets, active: 0 };
  }

  N.register('sheets', { to, from });
})();
