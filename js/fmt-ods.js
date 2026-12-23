/* Pillar — OpenDocument-spreadsheets (.ods) lezen en schrijven voor Pillar Sheets.
   Een .ods is een zip met content.xml (de bladen en hun opmaak), styles.xml en settings.xml.
   Gelezen en geschreven worden: bladen, getypeerde celwaarden, formules, basisopmaak, kolombreedtes,
   rijhoogtes, samengevoegde cellen, vastgezette rijen en kolommen en het filterbereik.
   Grafieken, voorwaardelijke opmaak en gegevensvalidatie komen niet mee. Pure module zonder DOM. */
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const Z = NODE ? require('./zip.js') : root.PillarZip;
  const X = NODE ? require('./xml.js') : root.PillarXml;
  const F = NODE ? require('./formula.js') : root.PillarFormula;
  const O = NODE ? require('./sheetops.js') : root.PillarSheetOps;
  const XL = NODE ? require('./fmt-xlsx.js') : root.PillarFmtXlsx;
  const U = XL.util;
  const { MAX_ROWS, MAX_COLS, DEF_W, DEF_H, clamp, isHex } = U;
  const MIME = 'application/vnd.oasis.opendocument.spreadsheet';
  const PX_PER_CM = 96 / 2.54;
  const pad2 = (x) => String(x).padStart(2, '0');
  const e = X.esc;
  const q = X.attr;

  /* ====================== Formules ======================
     OpenDocument schrijft verwijzingen tussen rechte haken ([.A1:.B2], [$Blad.A1]), scheidt argumenten
     met een puntkomma en gebruikt een punt in getallen. */
  const sheetText = (name) => "'" + String(name).replace(/'/g, "''") + "'!";

  /* '.A1', '$Blad.A1' of "'Mijn blad'.$A$1" → { sheet, cell }; null als het geen verwijzing is. */
  function splitAddress(part) {
    let s = part.trim();
    let sheet = null;
    if (s[0] === '$' && s[1] !== '.' && !/^\$[A-Za-z]{1,3}\$?\d/.test(s)) s = s.slice(1);
    if (s[0] === "'") {
      let j = 1;
      let name = '';
      for (;;) {
        if (j >= s.length) return null;
        if (s[j] === "'") {
          if (s[j + 1] === "'") {
            name += "'";
            j += 2;
            continue;
          }
          j++;
          break;
        }
        name += s[j++];
      }
      sheet = name;
      s = s.slice(j);
    } else {
      const dot = s.indexOf('.');
      if (dot > 0) {
        sheet = s.slice(0, dot);
        s = s.slice(dot);
      }
    }
    if (s[0] !== '.') return null;
    return { sheet, cell: s.slice(1) };
  }
  /* De inhoud van [ ... ] → verwijzing in de schrijfwijze van Excel ('Blad'!A1:B2), of null. */
  function refToExcel(inner) {
    const parts = inner.split(':');
    if (parts.length > 2) return null;
    const a = splitAddress(parts[0]);
    const b = parts.length === 2 ? splitAddress(parts[1]) : null;
    if (!a || (parts.length === 2 && !b)) return null;
    if (b && b.sheet != null && a.sheet != null && b.sheet.toLowerCase() !== a.sheet.toLowerCase()) return null;
    if (!/^\$?[A-Za-z]{0,3}\$?\d*$/.test(a.cell) || (b && !/^\$?[A-Za-z]{0,3}\$?\d*$/.test(b.cell))) return null;
    return (a.sheet != null ? sheetText(a.sheet) : '') + a.cell + (b ? ':' + b.cell : '');
  }
  /* Een celbereik zoals het in een attribuut staat ($Blad.$A$1:.$C$5) → { sheet, g }. */
  function addressRange(text) {
    const ref = refToExcel(String(text || '').trim());
    if (!ref) return null;
    const m = /^(?:'((?:[^']|'')*)'!)?(.*)$/.exec(ref);
    const g = U.rangeIn(m[2]);
    return g ? { sheet: m[1] != null ? m[1].replace(/''/g, "'") : null, g } : null;
  }

  /* Formule uit een .ods (met of zonder 'of:=') → schrijfwijze van Pillar zonder =, of null. */
  function formulaIn(src, ctx) {
    let s = String(src == null ? '' : src).trim().replace(/^[A-Za-z]+:/, '');
    if (s[0] === '=') s = s.slice(1);
    let out = '';
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '"') {
        let j = i + 1;
        for (;;) {
          if (j >= s.length) return null;
          if (s[j] === '"') {
            if (s[j + 1] === '"') {
              j += 2;
              continue;
            }
            break;
          }
          j++;
        }
        out += s.slice(i, j + 1);
        i = j;
      } else if (ch === '[') {
        const end = s.indexOf(']', i);
        if (end < 0) return null;
        const ref = refToExcel(s.slice(i + 1, end));
        if (ref == null) return null;
        out += ref;
        i = end;
      } else if (ch === ',' || ch === '~' || ch === '!') return null; // andere scheidingstekens en bewerkingen op bereiken
      else out += ch;
    }
    const toks = U.lexForeign(out, ctx || {}, 0, ';');
    return toks ? U.finishIn(toks) : null;
  }

  /* Functies die LibreOffice in een .ods met een voorvoegsel bewaart. */
  const MS = new Set(['CONCAT', 'IFS', 'SWITCH', 'TEXTJOIN', 'MAXIFS', 'MINIFS', 'XLOOKUP']);
  const cellOut = (t) => '.' + (t.ac ? '$' : '') + F.colName(t.c) + (t.ar ? '$' : '') + (t.r + 1);
  const sheetOut = (name) => '$' + (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : "'" + String(name).replace(/'/g, "''") + "'");

  /* Formule van Pillar (met =) → 'of:=…' voor een .ods, of null. */
  function formulaOut(formula) {
    let toks;
    try {
      toks = F.tokenize(String(formula).slice(1));
    } catch (err) {
      return null;
    }
    if (!toks.length) return null;
    let out = '';
    const stack = [];
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k];
      const next = toks[k + 1];
      const top = stack.length ? stack[stack.length - 1] : null;
      if (top && !(t.t === 'op' && t.v === ')')) top.empty = false;
      if (t.t === 'sheet' || t.t === 'ref' || t.t === 'colrange') {
        let sheet = '';
        let r = t;
        if (t.t === 'sheet') {
          sheet = sheetOut(t.v);
          r = toks[++k];
          if (!r || (r.t !== 'ref' && r.t !== 'colrange')) return null;
        }
        if (r.t === 'colrange') {
          out += '[' + sheet + '.' + (r.a1 ? '$' : '') + F.colName(r.c1) + '$1:.' + (r.a2 ? '$' : '') + F.colName(r.c2) + '$1048576]';
          continue;
        }
        const colon = toks[k + 1] && toks[k + 1].t === 'op' && toks[k + 1].v === ':' && toks[k + 2] && toks[k + 2].t === 'ref' ? toks[k + 2] : null;
        out += '[' + sheet + cellOut(r) + (colon ? ':' + cellOut(colon) : '') + ']';
        if (colon) k += 2;
        continue;
      }
      switch (t.t) {
        case 'num': {
          const s = String(t.v);
          out += /e/.test(s) ? s.toUpperCase() : s;
          break;
        }
        case 'str':
          out += '"' + t.v.replace(/"/g, '""') + '"';
          break;
        case 'err':
          out += U.errOut(t.v);
          break;
        case 'id':
          if (next && next.t === 'op' && next.v === '(') {
            const name = U.englishName(t.v);
            out += (MS.has(name) ? 'COM.MICROSOFT.' : '') + name + '(';
            stack.push({ name, args: 1, empty: true });
            k++;
          } else if (t.v === 'WAAR' || t.v === 'TRUE') out += 'TRUE()';
          else if (t.v === 'ONWAAR' || t.v === 'FALSE') out += 'FALSE()';
          else out += t.v;
          break;
        default:
          if (t.v === '(') {
            stack.push(null);
            out += '(';
          } else if (t.v === ')') {
            const call = stack.pop();
            if (call && call.args === 1 && !call.empty && U.ADD_ARG[call.name]) out += ';' + U.ADD_ARG[call.name];
            out += ')';
          } else if (t.v === ';' || t.v === ',') {
            if (top) top.args++;
            out += ';';
          } else out += t.v;
      }
    }
    return 'of:=' + out;
  }

  /* ====================== Lezen: maten en opmaak ====================== */
  /* '2.5cm', '12pt', '1in' → pixels. */
  function px(len) {
    const m = /^(-?[\d.]+)\s*(cm|mm|in|pt|px|pc)?$/.exec(String(len || '').trim());
    if (!m) return null;
    const n = parseFloat(m[1]);
    const unit = m[2] || 'px';
    return unit === 'cm' ? n * PX_PER_CM : unit === 'mm' ? (n * PX_PER_CM) / 10 : unit === 'in' ? n * 96 : unit === 'pt' ? (n * 96) / 72 : unit === 'pc' ? n * 16 : n;
  }
  const pt = (len) => {
    const v = px(len);
    return v == null ? null : (v * 72) / 96;
  };
  function hex(c) {
    c = String(c || '').trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(c)) return c;
    if (/^#[0-9a-f]{3}$/.test(c)) return '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
    return null;
  }
  /* '0.74pt solid #000000' → { w, st, c }. */
  function borderIn(text) {
    const s = String(text || '').trim();
    if (!s || /^none|hidden$/.test(s)) return null;
    const width = /(-?[\d.]+(?:cm|mm|in|pt|px))/.exec(s);
    const w = width ? px(width[1]) : 1;
    if (!(w > 0)) return null;
    const st = /double/.test(s) ? 'double' : /dash/.test(s) ? 'dashed' : /dot/.test(s) ? 'dotted' : 'solid';
    const color = /#[0-9a-fA-F]{3,6}\b/.exec(s);
    return { w: st === 'double' ? 3 : w < 1.5 ? 1 : w < 2.7 ? 2 : 3, st, c: (color && hex(color[0])) || '#000000' };
  }

  /* De getalnotaties (number:…-style) uit een stuk XML: naam → { fmt, dec }. */
  function readDataStyles(node, into) {
    if (!node) return;
    for (const n of node.children()) {
      const name = n.attr('style:name');
      if (!name || !/-style$/.test(n.local) || n.name.indexOf('number:') !== 0) continue;
      const num = n.child('number');
      const dec = num && num.attr('number:decimal-places') != null ? clamp(+num.attr('number:decimal-places') || 0, 0, 15) : null;
      let look = {};
      if (n.local === 'percentage-style') look = { fmt: 'percent', dec: dec == null ? 0 : dec };
      else if (n.local === 'currency-style') {
        const sym = n.child('currency-symbol') ? n.child('currency-symbol').text().trim() : '';
        look = { fmt: sym === '€' || /^EUR$/i.test(sym) || sym === '' ? 'currency' : 'number', dec: dec == null ? 2 : dec };
      } else if (n.local === 'date-style') look = { fmt: n.child('hours') ? 'datetime' : 'date' };
      else if (n.local === 'time-style') look = { fmt: 'time', long: n.attr('number:truncate-on-overflow') === 'false' };
      else if (n.local === 'text-style') look = { fmt: 'text' };
      else if (n.local === 'number-style' && num && !n.child('scientific-number') && !n.child('fraction')) {
        /* Een euroteken als losse tekst in de notatie: voor Pillar is dat valuta. */
        if (n.children('text').some((t) => /€|EUR/.test(t.text()))) look = { fmt: 'currency', dec: dec == null ? 2 : dec };
        else if (/^true$/.test(num.attr('number:grouping', ''))) look = { fmt: 'number', dec: dec == null ? 0 : dec };
        else if (dec != null && num.attr('number:min-decimal-places') !== '0') look = { dec };
      }
      into.set(name, look);
    }
  }

  /* De celopmaak uit <style:style style:family="table-cell">: naam → { s, data, parent }. */
  function readCellStyles(node, into) {
    if (!node) return;
    for (const n of node.children('style')) {
      if (n.attr('style:family') !== 'table-cell') continue;
      const s = {};
      const cp = n.child('table-cell-properties');
      const pp = n.child('paragraph-properties');
      const tp = n.child('text-properties');
      if (tp) {
        if (tp.attr('fo:font-weight')) s.b = /bold|[6-9]00/.test(tp.attr('fo:font-weight')) ? 1 : 0;
        if (tp.attr('fo:font-style')) s.i = /italic|oblique/.test(tp.attr('fo:font-style')) ? 1 : 0;
        if (tp.attr('style:text-underline-style')) s.u = tp.attr('style:text-underline-style') === 'none' ? 0 : 1;
        const size = pt(tp.attr('fo:font-size'));
        if (size) s.fs = size;
        const c = hex(tp.attr('fo:color'));
        if (c) s.c = c;
      }
      if (cp) {
        const bg = cp.attr('fo:background-color');
        if (bg) s.bg = hex(bg) || '';
        const va = cp.attr('style:vertical-align');
        if (va) s.va = va;
        if (cp.attr('fo:wrap-option')) s.wrap = cp.attr('fo:wrap-option') === 'wrap' ? 1 : 0;
        const all = cp.attr('fo:border');
        const bd = {};
        for (const [key, side] of [['t', 'top'], ['r', 'right'], ['b', 'bottom'], ['l', 'left']]) {
          const text = cp.attr('fo:border-' + side) != null ? cp.attr('fo:border-' + side) : all;
          if (text != null) bd[key] = borderIn(text);
        }
        if (Object.keys(bd).length) s.bd = bd;
      }
      if (pp && pp.attr('fo:text-align')) s.al = pp.attr('fo:text-align');
      into.set(n.attr('style:name'), { s, data: n.attr('style:data-style-name'), parent: n.attr('style:parent-style-name') });
    }
  }

  /* Bouwt de opzoeker voor celopmaak: naam → { s (opmaak van Pillar of null), look }. */
  function styleLookup(cellStyles, dataStyles, defaults) {
    const cache = new Map();
    const chain = (name, seen) => {
      const st = cellStyles.get(name);
      if (!st || seen.has(name)) return { s: {}, data: null };
      seen.add(name);
      const base = st.parent ? chain(st.parent, seen) : { s: {}, data: null };
      const s = { ...base.s, ...st.s };
      if (base.s.bd || st.s.bd) s.bd = { ...(base.s.bd || {}), ...(st.s.bd || {}) };
      return { s, data: st.data || base.data };
    };
    return (name) => {
      if (!name) name = 'Default';
      if (cache.has(name)) return cache.get(name);
      const raw = chain(name, new Set());
      const s = {};
      if (raw.s.b) s.b = 1;
      if (raw.s.i) s.i = 1;
      if (raw.s.u) s.u = 1;
      if (raw.s.fs && Math.abs(raw.s.fs - defaults.size) >= 0.5) s.fs = clamp(Math.round(raw.s.fs), 6, 72);
      if (raw.s.c && raw.s.c !== '#000000') s.c = raw.s.c;
      if (raw.s.bg) s.bg = raw.s.bg;
      if (raw.s.wrap) s.wrap = 1;
      if (raw.s.al === 'center') s.al = 'center';
      else if (raw.s.al === 'end' || raw.s.al === 'right') s.al = 'right';
      else if (raw.s.al === 'start' || raw.s.al === 'left') s.al = 'left';
      if (raw.s.va === 'top') s.va = 'top';
      else if (raw.s.va === 'bottom' && defaults.middle) s.va = 'bottom';
      if (raw.s.bd) {
        const bd = {};
        for (const k in raw.s.bd) if (raw.s.bd[k]) bd[k] = raw.s.bd[k];
        if (Object.keys(bd).length) s.bd = bd;
      }
      const out = { s: Object.keys(s).length ? s : null, look: (raw.data && dataStyles.get(raw.data)) || {} };
      cache.set(name, out);
      return out;
    };
  }

  /* ====================== Lezen: cellen ====================== */
  const RE_ATTR = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  function attrsOf(text) {
    const out = {};
    if (!text) return out;
    RE_ATTR.lastIndex = 0;
    let m;
    while ((m = RE_ATTR.exec(text))) out[m[1]] = m[2] != null ? m[2] : m[3];
    return out;
  }
  /* De tekst van een cel: alinea's onder elkaar, zonder opmerkingen en tekeningen. */
  function cellText(inner) {
    if (inner.indexOf('<office:annotation') >= 0) inner = inner.replace(/<office:annotation\b[\s\S]*?<\/office:annotation>/g, '');
    if (inner.indexOf('<draw:') >= 0) inner = inner.replace(/<draw:frame\b[\s\S]*?<\/draw:frame>/g, '').replace(/<draw:[\w-]+\b[^>]*\/>/g, '');
    const lines = [];
    const re = /<text:(p|h)\b[^>]*?(?:\/>|>([\s\S]*?)<\/text:\1>)/g;
    let m;
    while ((m = re.exec(inner))) {
      let t = m[2] || '';
      if (t.indexOf('<') >= 0) {
        t = t.replace(/<text:s\b[^>]*?text:c="(\d+)"[^>]*\/>/g, (x, n) => ' '.repeat(Math.min(+n, 1000)))
          .replace(/<text:s\b[^>]*\/>/g, ' ').replace(/<text:tab\b[^>]*\/>/g, '\t').replace(/<text:line-break\b[^>]*\/>/g, '\n').replace(/<[^>]+>/g, '');
      }
      lines.push(t.indexOf('&') >= 0 ? X.decode(t) : t);
    }
    return lines.join('\n');
  }
  /* 'PT09H30M15S' → deel van een dag. */
  function durationDays(text) {
    const m = /^(-)?P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:([\d.,]+)S)?$/.exec(String(text || '').trim());
    if (!m) return null;
    const secs = (+m[2] || 0) * 86400 + (+m[3] || 0) * 3600 + (+m[4] || 0) * 60 + (parseFloat(String(m[5] || '0').replace(',', '.')) || 0);
    return ((m[1] ? -1 : 1) * secs) / 86400;
  }
  function dateSerial(text) {
    const m = /^(-?\d{1,6})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}(?:[.,]\d+)?))?)?/.exec(String(text || '').trim());
    if (!m) return null;
    return F.toSerial(+m[1], +m[2], +m[3]) + (m[4] ? (+m[4] * 3600 + +m[5] * 60 + parseFloat(String(m[6] || '0').replace(',', '.'))) / 86400 : 0);
  }

  /* Leest één <table:table>. tableXml is de tekst van het element, env = { styleOf, fctx, notes }. */
  function readTable(tableXml, name, env) {
    const sheet = U.blankSheet(name);
    const cached = new Map();
    const notes = env.notes;
    const re = /<(\/?)table:(table-row|table-cell|covered-table-cell|table-column)\b([^>]*?)(\/?)>/g;
    const colStyles = []; // per kolom de standaardcelstijl
    const colWidths = [];
    let colAt = 0;
    let lastColRepeat = 0;
    let lastColWidth = null;
    let r = 0;
    let row = null; // { repeat, attrs, cells: [{ repeat, cell, span }] }
    let usedR = 0;
    let usedC = 0;
    let cut = false;

    const makeCell = (a, inner) => {
      const type = a['calcext:value-type'] === 'error' ? 'error' : a['office:value-type'] || '';
      const rawFormula = a['table:formula'];
      let kind = null;
      let value = null;
      if (type === 'float' || type === 'percentage' || type === 'currency') {
        value = parseFloat(a['office:value']);
        kind = Number.isFinite(value) ? 'n' : null;
      } else if (type === 'date') {
        value = dateSerial(a['office:date-value']);
        kind = value == null ? null : 'n';
      } else if (type === 'time') {
        value = durationDays(a['office:time-value']);
        kind = value == null ? null : 'n';
      } else if (type === 'boolean') {
        value = a['office:boolean-value'] === 'true';
        kind = 'b';
      } else if (type === 'error') {
        value = cellText(inner).trim() || '#VALUE!';
        if (!/^#/.test(value)) value = /Err:5(02|03)/.test(value) ? '#NUM!' : /Err:5(08|09|10|11|16)/.test(value) ? '#VALUE!' : '#VALUE!';
        kind = 'e';
      } else if (type === 'string' || (!type && inner)) {
        value = a['office:string-value'] != null ? X.decode(a['office:string-value']) : cellText(inner);
        kind = value === '' ? null : 's';
      }
      return { kind, value, type, rawFormula: rawFormula != null ? X.decode(rawFormula) : null, style: a['table:style-name'] || null,
        cs: +a['table:number-columns-spanned'] || 1, rs: +a['table:number-rows-spanned'] || 1 };
    };

    const place = (rr, c, info) => {
      const st = env.styleOf(info.style || colStyles[c] || null);
      const look = { ...st.look };
      /* Het soort waarde zegt meer dan de notatie: een datum blijft een datum, ook met een eigen notatie. */
      if (info.type === 'date' && look.fmt !== 'date' && look.fmt !== 'datetime') look.fmt = Number.isInteger(info.value) ? 'date' : 'datetime';
      else if (info.type === 'time' && look.fmt !== 'time') look.fmt = 'time';
      else if (info.type === 'percentage' && look.fmt !== 'percent') look.fmt = 'percent';
      else if (info.type === 'currency' && !look.fmt) look.fmt = 'currency';
      let s = st.s ? U.cloneLook(st.s) : null;
      let cell = null;
      let formula = null;
      if (info.rawFormula != null) formula = formulaIn(info.rawFormula, env.fctx);
      if (formula != null) {
        cell = { v: '=' + formula };
        if (look.fmt || look.dec != null) U.applyLook(s || (s = {}), look);
        if (info.kind) cached.set(F.addr(c, rr), { kind: info.kind, value: info.value, look });
      } else if (info.kind) {
        const inp = XL.inputFor(info.kind, info.value, look);
        cell = { v: inp.v };
        if (inp.fmt || inp.dec != null) {
          s = s || {};
          if (inp.fmt) s.fmt = inp.fmt;
          if (inp.dec != null) s.dec = inp.dec;
        }
        if (info.rawFormula != null) notes.formulas = (notes.formulas || 0) + 1;
      } else if (info.rawFormula != null) {
        cell = { v: '=' + info.rawFormula.replace(/^[A-Za-z]+:=?/, '').replace(/^=/, '') };
        notes.broken = (notes.broken || 0) + 1;
      } else if (s) cell = {};
      if (!cell) return;
      if (s && Object.keys(s).length) cell.s = s;
      if (cell.v == null && !cell.s) return;
      sheet.cells[F.addr(c, rr)] = cell;
      if (cell.v != null) {
        if (rr + 1 > usedR) usedR = rr + 1;
        if (c + 1 > usedC) usedC = c + 1;
      }
      if ((info.cs > 1 || info.rs > 1) && rr + info.rs <= MAX_ROWS && c + info.cs <= MAX_COLS) sheet.merges.push({ r: rr, c, rs: info.rs, cs: info.cs });
    };

    const flushRow = () => {
      const filled = row.cells.some((x) => x.info && (x.info.kind || x.info.rawFormula != null));
      const styled = row.cells.some((x) => x.info);
      const times = Math.min(row.repeat, MAX_ROWS - r);
      if (r + (filled || styled ? 1 : 0) > MAX_ROWS || (r >= MAX_ROWS && (filled || styled))) cut = cut || filled;
      if (times > 0 && (filled || (styled && row.repeat <= 64))) {
        for (let k = 0; k < times; k++) {
          let c = 0;
          for (const x of row.cells) {
            if (x.info) {
              const content = x.info.kind || x.info.rawFormula != null;
              if (content || x.repeat <= 64) {
                const n = Math.min(x.repeat, MAX_COLS - c);
                for (let i = 0; i < n; i++) place(r + k, c + i, x.info);
                if (content && c + x.repeat > MAX_COLS) (notes.colsCut = notes.colsCut || new Set()).add(name);
              }
            }
            c += x.repeat;
            if (c >= MAX_COLS && !x.info) break;
          }
        }
        if (filled && row.repeat > times) cut = true;
      }
      if (row.height && row.height > DEF_H + 1 && row.repeat <= 64) for (let k = 0; k < Math.min(times, 64); k++) sheet.rowH[r + k] = clamp(Math.round(row.height), DEF_H, 600);
      r += row.repeat;
      row = null;
    };

    let m;
    const closeCell = /<\/table:table-cell>/g;
    while ((m = re.exec(tableXml))) {
      const what = m[2];
      if (m[1]) {
        if (what === 'table-row' && row) flushRow();
        continue;
      }
      if (what === 'table-column') {
        const a = attrsOf(m[3]);
        const n = +a['table:number-columns-repeated'] || 1;
        const w = env.colWidth(a['table:style-name']);
        for (let i = 0; i < n && colAt + i < MAX_COLS; i++) {
          colStyles[colAt + i] = a['table:default-cell-style-name'] || null;
          colWidths[colAt + i] = w;
        }
        colAt += n;
        lastColRepeat = n;
        lastColWidth = w;
        continue;
      }
      if (what === 'table-row') {
        const a = attrsOf(m[3]);
        row = { repeat: +a['table:number-rows-repeated'] || 1, cells: [], height: env.rowHeight(a['table:style-name']) };
        if (m[4]) flushRow();
        continue;
      }
      if (!row) continue;
      const a = attrsOf(m[3]);
      const repeat = +a['table:number-columns-repeated'] || 1;
      let inner = '';
      if (!m[4] && what === 'table-cell') {
        closeCell.lastIndex = re.lastIndex;
        const end = closeCell.exec(tableXml);
        if (!end) break;
        inner = tableXml.slice(re.lastIndex, end.index);
        re.lastIndex = closeCell.lastIndex;
      }
      if (what === 'covered-table-cell') {
        row.cells.push({ repeat, info: null });
        continue;
      }
      const hasSome = inner || a['office:value-type'] || a['table:formula'] != null || a['table:style-name'];
      row.cells.push({ repeat, info: hasSome && r < MAX_ROWS ? makeCell(a, inner) : null });
      if (hasSome && r >= MAX_ROWS && (inner || a['office:value-type'])) cut = true;
    }
    if (cut) (notes.rowsCut = notes.rowsCut || new Set()).add(name);
    sheet.rows = clamp(Math.max(100, usedR + 20), 1, MAX_ROWS);
    sheet.cols = clamp(Math.max(26, usedC + 2), 1, MAX_COLS);
    for (const mg of sheet.merges) {
      sheet.rows = Math.max(sheet.rows, mg.r + mg.rs);
      sheet.cols = Math.max(sheet.cols, mg.c + mg.cs);
    }
    sheet.merges = O.cleanMerges(sheet.merges, sheet.rows, sheet.cols);
    /* De breedte van de lange rij lege kolommen aan het eind is de standaardbreedte van dit blad. */
    const base = lastColRepeat >= 50 && lastColWidth ? lastColWidth : null;
    for (let c = 0; c < Math.min(colWidths.length, sheet.cols); c++) {
      const w = colWidths[c];
      if (!w || (base != null && Math.abs(w - base) < 1.5) || (base == null && Math.abs(w - 85) < 1.5) || Math.abs(w - DEF_W) < 1.5) continue;
      sheet.colW[c] = clamp(Math.round(w), 20, 800);
    }
    return { sheet, cached };
  }

  /* ====================== Lezen: het bestand ====================== */
  const NOT_ODS = 'dit is geen geldige OpenDocument-spreadsheet (.ods)';

  async function readBook(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    let zip;
    try {
      zip = await Z.read(bytes);
    } catch (err) {
      if (/wachtwoord|te groot/.test(err.message)) throw new Error(U.lower(err.message));
      /* Geen zip: misschien een Excel-bestand met de verkeerde naam; die omzetter weet wat het is. */
      let other = null;
      try {
        await XL.readBook(bytes);
      } catch (e2) {
        other = e2.message;
      }
      throw new Error(other && !/geen geldige/.test(other) ? other : NOT_ODS);
    }
    const manifest = zip.has('META-INF/manifest.xml') ? await zip.text('META-INF/manifest.xml') : '';
    if (/encryption-data/.test(manifest)) throw new Error('deze spreadsheet is met een wachtwoord beveiligd; sla haar eerst op zonder wachtwoord');
    if (!zip.has('content.xml')) {
      if (zip.has('xl/workbook.xml')) return XL.readBook(bytes); // een Excel-werkmap met de verkeerde naam
      throw new Error(NOT_ODS);
    }
    const mime = zip.has('mimetype') ? (await zip.text('mimetype')).trim() : '';
    if (mime && !/spreadsheet/.test(mime)) {
      throw new Error(/text/.test(mime) ? 'dit is een tekstdocument en geen spreadsheet' : /presentation/.test(mime) ? 'dit is een presentatie en geen spreadsheet' : NOT_ODS);
    }
    const content = await zip.text('content.xml');
    const bodyAt = content.indexOf('<office:body');
    if (bodyAt < 0) throw new Error(NOT_ODS);
    /* De opmaak staat vóór de inhoud; alleen dat deel wordt als boom gelezen. */
    const cellStyles = new Map();
    const dataStyles = new Map();
    const colStyle = new Map();
    const rowStyle = new Map();
    const hiddenTables = new Set();
    const defaults = { size: 10, middle: false };
    const eat = (doc) => {
      for (const part of ['styles', 'automatic-styles']) {
        const node = doc.child(part);
        if (!node) continue;
        readDataStyles(node, dataStyles);
        readCellStyles(node, cellStyles);
        for (const n of node.children('style')) {
          const fam = n.attr('style:family');
          if (fam === 'table-column') {
            const w = px(n.child('table-column-properties') && n.child('table-column-properties').attr('style:column-width'));
            if (w) colStyle.set(n.attr('style:name'), w);
          } else if (fam === 'table') {
            const p = n.child('table-properties');
            if (p && p.attr('table:display') === 'false') hiddenTables.add(n.attr('style:name'));
          } else if (fam === 'table-row') {
            const p = n.child('table-row-properties');
            const h = p && px(p.attr('style:row-height'));
            if (h && p.attr('style:use-optimal-row-height') === 'false') rowStyle.set(n.attr('style:name'), h);
          }
        }
        for (const n of node.children('default-style')) {
          if (n.attr('style:family') !== 'table-cell') continue;
          const size = pt(n.child('text-properties') && n.child('text-properties').attr('fo:font-size'));
          if (size) defaults.size = size;
        }
      }
    };
    try {
      if (zip.has('styles.xml')) eat(X.parse(await zip.text('styles.xml')));
      const head = content.slice(0, bodyAt);
      eat(X.parse(head + '</' + (/<([\w:.-]+)/.exec(head.replace(/<\?[\s\S]*?\?>/g, '')) || [0, 'office:document-content'])[1] + '>'));
    } catch (err) {
      /* Zonder opmaak verder: de inhoud is belangrijker. */
    }
    const base = cellStyles.get('Default');
    if (base) {
      if (base.s.fs) defaults.size = base.s.fs;
      defaults.middle = base.s.va === 'middle';
    }
    const styleOf = styleLookup(cellStyles, dataStyles, defaults);

    /* De bladen: elk <table:table> op het hoogste niveau. */
    const tables = [];
    const reTable = /<table:table\b([^>]*?)(\/?)>/g;
    let m;
    while ((m = reTable.exec(content))) {
      if (m.index < bodyAt) continue;
      const a = attrsOf(m[1]);
      let end = m[2] ? reTable.lastIndex : content.indexOf('</table:table>', reTable.lastIndex);
      if (end < 0) end = content.length;
      tables.push({ name: X.decode(a['table:name'] || ''), xml: content.slice(reTable.lastIndex, end), hidden: hiddenTables.has(a['table:style-name']) });
      reTable.lastIndex = Math.max(end, reTable.lastIndex);
    }
    if (!tables.length) throw new Error('deze spreadsheet bevat geen werkbladen');
    const names = U.sheetNames(tables.map((t) => t.name));
    const nameMap = new Map(tables.map((t, i) => [t.name.toLowerCase(), names[i]]));

    /* Benoemde bereiken en uitdrukkingen. */
    const named = new Map();
    const reNamed = /<table:named-(range|expression)\b([^>]*?)\/?>/g;
    while ((m = reNamed.exec(content))) {
      const a = attrsOf(m[2]);
      const nm = a['table:name'];
      if (!nm) continue;
      if (m[1] === 'range') {
        const ref = refToExcel(X.decode(a['table:cell-range-address'] || ''));
        if (ref) named.set(nm.toUpperCase(), '\u0001' + ref);
      } else if (a['table:expression']) named.set(nm.toUpperCase(), X.decode(a['table:expression']));
    }
    const notes = {};
    const fctx = {
      sheet: (n) => nameMap.get(String(n).toLowerCase()) || null,
      name: (n) => {
        const v = named.get(String(n).toUpperCase());
        if (v == null) return null;
        if (v[0] === '\u0001') return v.slice(1);
        /* Een uitdrukking in de schrijfwijze van OpenDocument: eerst de verwijzingen omzetten. */
        const own = formulaInRaw(v);
        return own;
      },
    };
    /* Zet alleen de verwijzingen tussen haken om, zodat de rest door dezelfde lezer kan. */
    function formulaInRaw(src) {
      let s = String(src).replace(/^[A-Za-z]+:/, '').replace(/^=/, '');
      let bad = false;
      s = s.replace(/"(?:[^"]|"")*"|\[([^\]]*)\]/g, (all, inner) => {
        if (inner == null) return all;
        const ref = refToExcel(inner);
        if (ref == null) bad = true;
        return ref || '';
      });
      return bad ? null : s;
    }

    const book = { sheets: [], active: 0 };
    const cached = [];
    const env = {
      styleOf, fctx, notes,
      colWidth: (n) => colStyle.get(n) || null,
      rowHeight: (n) => rowStyle.get(n) || null,
    };
    tables.forEach((t, i) => {
      const res = readTable(t.xml, names[i], env);
      book.sheets.push(res.sheet);
      cached.push(res.cached);
      if (t.hidden) notes.hidden = (notes.hidden || 0) + 1;
      /* Een grafiek is een kader met een ingesloten object (en een plaatje als voorvertoning). */
      for (const frame of t.xml.indexOf('<draw:frame') >= 0 ? t.xml.match(/<draw:frame\b[\s\S]*?<\/draw:frame>/g) || [] : []) {
        if (/<draw:object\b/.test(frame)) notes.charts = (notes.charts || 0) + 1;
        else if (/<draw:image\b/.test(frame)) notes.images = (notes.images || 0) + 1;
      }
    });
    if (/<calcext:conditional-format\b/.test(content)) notes.cf = (content.match(/<calcext:conditional-format\b/g) || []).length;
    if (/<table:content-validation\b/.test(content)) notes.valid = (content.match(/<table:content-validation\b/g) || []).length;

    /* Het filterbereik. */
    const filterLists = book.sheets.map(() => []);
    const reDb = /<table:database-range\b([^>]*?)(\/?)>/g;
    while ((m = reDb.exec(content))) {
      const a = attrsOf(m[1]);
      let inner = '';
      if (!m[2]) {
        const end = content.indexOf('</table:database-range>', reDb.lastIndex);
        if (end >= 0) inner = content.slice(reDb.lastIndex, end);
      }
      if (a['table:display-filter-buttons'] !== 'true') continue;
      const ref = addressRange(X.decode(a['table:target-range-address'] || ''));
      const si = ref && ref.sheet != null ? names.indexOf(nameMap.get(ref.sheet.toLowerCase())) : -1;
      if (si < 0 || ref.g.r2 <= ref.g.r1 || book.sheets[si].filter) continue;
      const sh = book.sheets[si];
      const first = ref.g.c1;
      ref.g.r2 = Math.min(ref.g.r2, sh.rows - 1);
      ref.g.c2 = Math.min(ref.g.c2, sh.cols - 1);
      if (!(ref.g.r2 > ref.g.r1 && ref.g.c2 >= ref.g.c1)) continue;
      sh.filter = { range: O.rangeText(ref.g), hide: {} };
      /* Alleen de keuzelijst per kolom ('is gelijk aan' deze waarden) kent Pillar; andere voorwaarden vervallen. */
      if (/<table:filter-or\b/.test(inner)) {
        notes.filters = (notes.filters || 0) + 1;
        continue;
      }
      const reCond = /<table:filter-condition\b([^>]*?)(\/?)>([\s\S]*?)(?=<table:filter-condition\b|<\/table:filter-and>|<\/table:filter>|$)/g;
      let cm;
      while ((cm = reCond.exec(inner))) {
        const ca = attrsOf(cm[1]);
        if (ca['table:operator'] !== '=' || ca['table:field-number'] == null) {
          notes.filters = (notes.filters || 0) + 1;
          continue;
        }
        const shown = new Set();
        const items = cm[2] ? [] : cm[3].match(/<table:filter-set-item\b[^>]*>/g) || [];
        for (const it of items) shown.add(X.decode(attrsOf(it)['table:value'] || ''));
        if (!items.length) shown.add(X.decode(ca['table:value'] || ''));
        filterLists[si].push({ c: first + (+ca['table:field-number'] || 0), shown });
      }
    }

    /* Vastgezette rijen en kolommen en het actieve blad staan in settings.xml. */
    try {
      if (zip.has('settings.xml')) {
        const settings = X.parse(await zip.text('settings.xml'));
        const item = (node, key) => {
          const n = node.children('config-item').find((x) => x.attr('config:name') === key);
          return n ? n.text().trim() : null;
        };
        for (const entry of settings.findAll('config-item-map-entry')) {
          const nm = entry.attr('config:name');
          if (nm == null) {
            const act = item(entry, 'ActiveTable');
            if (act != null && nameMap.has(act.toLowerCase())) book.active = names.indexOf(nameMap.get(act.toLowerCase()));
            continue;
          }
          const si = nameMap.has(nm.toLowerCase()) ? names.indexOf(nameMap.get(nm.toLowerCase())) : -1;
          if (si < 0) continue;
          const sh = book.sheets[si];
          const cols = item(entry, 'HorizontalSplitMode') === '2' ? +item(entry, 'HorizontalSplitPosition') || 0 : 0;
          const rows = item(entry, 'VerticalSplitMode') === '2' ? +item(entry, 'VerticalSplitPosition') || 0 : 0;
          if (rows || cols) sh.freeze = { rows: clamp(rows, 0, Math.min(20, sh.rows - 1)), cols: clamp(cols, 0, Math.min(10, sh.cols - 1)) };
        }
      }
    } catch (err) {
      /* Geen instellingen: dan niets vastgezet. */
    }
    for (const key of ['rowsCut', 'colsCut']) if (notes[key]) notes[key] = [...notes[key]];
    U.settle(book, cached, notes);
    U.finish(book, [], filterLists);
    return { data: book, notes: XL.describeNotes(notes) };
  }

  async function read(bytes, info) {
    const res = await readBook(bytes);
    if (info) info.notes = res.notes;
    return res.data;
  }

  /* ====================== Schrijven ====================== */
  const NS = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" ' +
    'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" ' +
    'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0" ' +
    'xmlns:of="urn:oasis:names:tc:opendocument:xmlns:of:1.2" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0" ' +
    'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" ' +
    'xmlns:calcext="urn:org:documentfoundation:names:experimental:calc:xmlns:calcext:1.0" office:version="1.3"';
  const cm = (pixels) => Math.round((pixels / PX_PER_CM) * 1000) / 1000 + 'cm';

  /* De notatie van een cel als gegevensstijl van OpenDocument. key onderscheidt de varianten. */
  function dataStyleXml(name, fmt, dec, value) {
    const num = (d, grouping) => '<number:number number:decimal-places="' + d + '" number:min-decimal-places="' + d + '" number:min-integer-digits="1"' + (grouping ? ' number:grouping="true"' : '') + '/>';
    const two = dec == null ? 2 : clamp(dec | 0, 0, 15);
    switch (fmt) {
      case 'number':
        return '<number:number-style style:name="' + name + '">' + num(two, true) + '</number:number-style>';
      case 'currency':
        return '<number:currency-style style:name="' + name + '"><number:currency-symbol number:language="nl" number:country="NL">€</number:currency-symbol><number:text> </number:text>' + num(two, true) + '</number:currency-style>';
      case 'percent': {
        const d = /\.(0+)/.exec(XL.formatCode('percent', dec == null ? null : clamp(dec | 0, 0, 15), value));
        return '<number:percentage-style style:name="' + name + '">' + num(d ? d[1].length : 0, false) + '<number:text>%</number:text></number:percentage-style>';
      }
      case 'date':
        return '<number:date-style style:name="' + name + '" number:automatic-order="false"><number:day number:style="long"/><number:text>-</number:text><number:month number:style="long"/><number:text>-</number:text><number:year number:style="long"/></number:date-style>';
      case 'time':
        return '<number:time-style style:name="' + name + '"><number:hours number:style="long"/><number:text>:</number:text><number:minutes number:style="long"/>' +
          (U.hasSeconds(value) ? '<number:text>:</number:text><number:seconds number:style="long"/>' : '') + '</number:time-style>';
      case 'datetime':
        return '<number:date-style style:name="' + name + '" number:automatic-order="false"><number:day number:style="long"/><number:text>-</number:text><number:month number:style="long"/><number:text>-</number:text><number:year number:style="long"/>' +
          '<number:text> </number:text><number:hours number:style="long"/><number:text>:</number:text><number:minutes number:style="long"/>' +
          (U.hasSeconds(value) ? '<number:text>:</number:text><number:seconds number:style="long"/>' : '') + '</number:date-style>';
      case 'text':
        return '<number:text-style style:name="' + name + '"><number:text-content/></number:text-style>';
      default:
        return '<number:number-style style:name="' + name + '">' + num(two, false) + '</number:number-style>';
    }
  }
  const borderOut = (b) => {
    if (!b || typeof b !== 'object') return null;
    const st = b.st === 'double' ? 'double' : b.st === 'dashed' ? 'dashed' : b.st === 'dotted' ? 'dotted' : 'solid';
    /* Dun, middel en dik in de maten die LibreOffice daarvoor gebruikt (en zo ook naar Excel doorgeeft). */
    const w = st === 'double' ? 2.25 : [0.74, 1.76, 2.49][clamp(b.w | 0 || 1, 1, 3) - 1];
    return w + 'pt ' + st + ' ' + (isHex(b.c) ? b.c : '#000000');
  };

  function styleBook() {
    const data = new Map();
    const cells = new Map();
    const cols = new Map();
    const rows = new Map();
    const dataXml = [];
    const cellXml = [];
    function cell(s, fmt, value) {
      s = s || {};
      const variant = fmt === 'percent' && s.dec == null ? XL.formatCode('percent', null, value) : fmt === 'time' || fmt === 'datetime' ? String(U.hasSeconds(value)) : '';
      const dkey = fmt || s.dec != null ? (fmt || '') + '|' + (s.dec == null ? '' : s.dec) + '|' + variant : '';
      const key = dkey + '\u0001' + (s.b ? 1 : 0) + (s.i ? 1 : 0) + (s.u ? 1 : 0) + (s.wrap ? 1 : 0) + '|' + (s.fs || '') + '|' + (s.c || '') + '|' + (s.bg || '') + '|' + (s.al || '') + '|' + (s.va || '') + '|' + (s.bd ? JSON.stringify(s.bd) : '');
      if (cells.has(key)) return cells.get(key);
      let dname = null;
      if (dkey) {
        if (!data.has(dkey)) {
          data.set(dkey, 'N' + (data.size + 1));
          dataXml.push(dataStyleXml('N' + data.size, fmt, s.dec, value));
        }
        dname = data.get(dkey);
      }
      const plain = !(s.b || s.i || s.u || s.wrap || s.fs || s.c || s.bg || s.al || s.va || s.bd);
      if (plain && !dname) {
        cells.set(key, null);
        return null;
      }
      const name = 'ce' + (cellXml.length + 1);
      const cp = {};
      if (isHex(s.bg)) cp['fo:background-color'] = s.bg;
      if (s.va === 'top' || s.va === 'bottom') cp['style:vertical-align'] = s.va;
      if (s.wrap) cp['fo:wrap-option'] = 'wrap';
      if (s.bd && typeof s.bd === 'object') {
        for (const [k, side] of [['t', 'top'], ['r', 'right'], ['b', 'bottom'], ['l', 'left']]) {
          cp['fo:border-' + side] = borderOut(s.bd[k]) || 'none';
          /* Een dubbele lijn heeft ook de dikte van beide lijnen en de ruimte ertussen nodig. */
          if (s.bd[k] && s.bd[k].st === 'double') cp['style:border-line-width-' + side] = '0.75pt 0.75pt 0.75pt';
        }
      }
      const al = s.al === 'left' ? 'start' : s.al === 'right' ? 'end' : s.al === 'center' ? 'center' : null;
      if (al) cp['style:text-align-source'] = 'fix';
      const tp = {};
      if (s.b) tp['fo:font-weight'] = 'bold';
      if (s.i) tp['fo:font-style'] = 'italic';
      if (s.u) {
        tp['style:text-underline-style'] = 'solid';
        tp['style:text-underline-width'] = 'auto';
        tp['style:text-underline-color'] = 'font-color';
      }
      if (+s.fs > 0) tp['fo:font-size'] = clamp(+s.fs, 1, 400) + 'pt';
      if (isHex(s.c)) tp['fo:color'] = s.c;
      cellXml.push(X.tag('style:style', { 'style:name': name, 'style:family': 'table-cell', 'style:parent-style-name': 'Default', 'style:data-style-name': dname },
        Object.keys(cp).length ? X.tag('style:table-cell-properties', cp) : '',
        al ? X.tag('style:paragraph-properties', { 'fo:text-align': al }) : '',
        Object.keys(tp).length ? X.tag('style:text-properties', tp) : ''));
      cells.set(key, name);
      return name;
    }
    const col = (w) => {
      const key = Math.round(w);
      if (!cols.has(key)) cols.set(key, 'co' + (cols.size + 1));
      return cols.get(key);
    };
    const row = (h) => {
      const key = h == null ? 'auto' : Math.round(h);
      if (!rows.has(key)) rows.set(key, 'ro' + (rows.size + 1));
      return rows.get(key);
    };
    const xml = () =>
      [...cols].map(([w, name]) => '<style:style style:name="' + name + '" style:family="table-column"><style:table-column-properties fo:break-before="auto" style:column-width="' + cm(w) + '"/></style:style>').join('') +
      [...rows].map(([h, name]) => '<style:style style:name="' + name + '" style:family="table-row"><style:table-row-properties' + (h === 'auto' ? ' style:row-height="' + cm(DEF_H) + '" style:use-optimal-row-height="true"' : ' style:row-height="' + cm(h) + '" style:use-optimal-row-height="false"') + ' fo:break-before="auto"/></style:style>').join('') +
      '<style:style style:name="ta1" style:family="table" style:master-page-name="Default"><style:table-properties table:display="true" style:writing-mode="lr-tb"/></style:style>' +
      dataXml.join('') + cellXml.join('');
    return { cell, col, row, xml };
  }

  /* Tekst in een cel: elke regel een alinea, meer spaties achter elkaar blijven behouden. */
  const paragraphs = (text) =>
    String(text).split('\n').map((line) => '<text:p>' + e(line).replace(/ {2,}/g, (sp) => ' <text:s text:c="' + (sp.length - 1) + '"/>').replace(/^ /, '<text:s/>').replace(/\t/g, '<text:tab/>') + '</text:p>').join('');
  function isoDate(serial) {
    const d = F.fromSerial(serial);
    const secs = Math.round((serial - Math.floor(serial)) * 86400);
    return String(d.y).padStart(4, '0') + '-' + pad2(d.m) + '-' + pad2(d.d) + (secs ? 'T' + pad2(Math.floor(secs / 3600)) + ':' + pad2(Math.floor((secs % 3600) / 60)) + ':' + pad2(secs % 60) : '');
  }
  function isoTime(v) {
    const secs = Math.round(Math.abs(v) * 86400);
    return (v < 0 ? '-' : '') + 'PT' + pad2(Math.floor(secs / 3600)) + 'H' + pad2(Math.floor((secs % 3600) / 60)) + 'M' + pad2(secs % 60) + 'S';
  }

  function tableXml(sheet, si, calc, styles) {
    const cells = sheet.cells && typeof sheet.cells === 'object' ? sheet.cells : {};
    const rows = new Map();
    const rowOf = (r) => rows.get(r) || rows.set(r, new Map()).get(r);
    for (const a in cells) {
      const p = F.parseAddr(a);
      const cell = cells[a];
      if (!p || !cell || typeof cell !== 'object' || p.r >= 1048576 || p.c >= 16384) continue;
      rowOf(p.r).set(p.c, cell);
    }
    const merges = O.cleanMerges(sheet.merges, 1048576, 16384);
    const anchor = new Map();
    for (const mg of merges) {
      anchor.set(mg.r + ',' + mg.c, mg);
      for (let r = mg.r; r < mg.r + mg.rs; r++) {
        const line = rowOf(r);
        if (!line.has(mg.c) && r === mg.r) line.set(mg.c, {});
        for (let c = mg.c; c < mg.c + mg.cs; c++) if (r !== mg.r || c !== mg.c) line.set(c, { covered: true, was: line.get(c) });
      }
    }
    const rowH = sheet.rowH && typeof sheet.rowH === 'object' ? sheet.rowH : {};
    for (const k in rowH) if (+rowH[k] > DEF_H && +k >= 0 && +k < 1048576) rowOf(+k);
    const hidden = sheet.filter && O.parseRange(sheet.filter.range)
      ? O.filteredRows(sheet.filter, (r, c) => calc.text(si, r, c), { rows: sheet.rows || MAX_ROWS, cols: sheet.cols || MAX_COLS }) : new Set();
    for (const r of hidden) rowOf(r);
    const colW = sheet.colW && typeof sheet.colW === 'object' ? sheet.colW : {};
    let maxC = 0;
    for (const line of rows.values()) for (const c of line.keys()) if (c > maxC) maxC = c;
    for (const k in colW) if (+colW[k] > 0 && +k < 16384 && +k > maxC) maxC = +k;

    let cols = '';
    for (let c = 0; c <= maxC;) {
      const w = +colW[c] > 0 ? Math.round(+colW[c]) : DEF_W;
      let n = 1;
      while (c + n <= maxC && (+colW[c + n] > 0 ? Math.round(+colW[c + n]) : DEF_W) === w) n++;
      cols += '<table:table-column table:style-name="' + styles.col(w) + '"' + (n > 1 ? ' table:number-columns-repeated="' + n + '"' : '') + ' table:default-cell-style-name="Default"/>';
      c += n;
    }

    let body = '';
    let at = 0;
    const emptyRow = (n) => '<table:table-row table:style-name="' + styles.row(null) + '"' + (n > 1 ? ' table:number-rows-repeated="' + n + '"' : '') + '><table:table-cell' + (maxC > 0 ? ' table:number-columns-repeated="' + (maxC + 1) + '"' : '') + '/></table:table-row>';
    for (const r of [...rows.keys()].sort((x, y) => x - y)) {
      if (r > at) body += emptyRow(r - at);
      const line = rows.get(r);
      let out = '';
      let c0 = 0;
      for (const c of [...line.keys()].sort((x, y) => x - y)) {
        if (c > c0) out += '<table:table-cell' + (c - c0 > 1 ? ' table:number-columns-repeated="' + (c - c0) + '"' : '') + '/>';
        c0 = c + 1;
        let cell = line.get(c);
        const covered = !!cell.covered;
        if (covered) cell = cell.was || {};
        let s = cell.s && typeof cell.s === 'object' ? cell.s : null;
        const mg = covered ? null : anchor.get(r + ',' + c);
        if (mg) {
          /* In een .ods geldt de opmaak van de eerste cel voor het hele blok: de rand rechts en onder
             komt daarom van de cellen aan die kanten. */
          const side = (a, k) => (cells[a] && cells[a].s && cells[a].s.bd && cells[a].s.bd[k]) || null;
          let right = null;
          let bottom = null;
          for (let i = 0; i < mg.rs && !right; i++) right = side(F.addr(mg.c + mg.cs - 1, mg.r + i), 'r');
          for (let i = 0; i < mg.cs && !bottom; i++) bottom = side(F.addr(mg.c + i, mg.r + mg.rs - 1), 'b');
          if (right || bottom) s = { ...(s || {}), bd: { ...((s && s.bd) || {}), ...(right ? { r: right } : {}), ...(bottom ? { b: bottom } : {}) } };
        }
        const raw = covered || cell.v == null ? '' : String(cell.v);
        let value = raw === '' ? null : calc.value(si, r, c);
        let fmt = s ? s.fmt : undefined;
        const isFormula = raw.length > 1 && raw[0] === '=' && fmt !== 'text';
        if (!fmt && raw !== '' && !isFormula) fmt = F.parseLiteral(raw).fmt;
        if (typeof value === 'number' && !Number.isFinite(value)) value = new F.FError(F.E.NUM);
        const style = s || fmt ? styles.cell(s, fmt, value) : null;
        const attrs = { 'table:style-name': style };
        if (covered) {
          out += X.tag('table:covered-table-cell', attrs);
          continue;
        }
        if (mg) {
          attrs['table:number-columns-spanned'] = mg.cs;
          attrs['table:number-rows-spanned'] = mg.rs;
        }
        const f = isFormula ? formulaOut(raw) : null;
        if (f) attrs['table:formula'] = f;
        let inner = '';
        if (value == null) {
          /* lege cel met alleen opmaak of een formule zonder uitkomst */
        } else if (typeof value === 'number') {
          const shown = calc.text(si, r, c);
          if (fmt === 'date' || fmt === 'datetime') {
            attrs['office:value-type'] = 'date';
            attrs['office:date-value'] = value >= 1 && value <= 2958465 ? isoDate(fmt === 'date' ? Math.floor(value) : value) : null;
            if (!attrs['office:date-value']) {
              attrs['office:value-type'] = 'float';
              attrs['office:value'] = value;
            }
          } else if (fmt === 'time') {
            attrs['office:value-type'] = 'time';
            attrs['office:time-value'] = isoTime(value);
          } else if (fmt === 'percent') {
            attrs['office:value-type'] = 'percentage';
            attrs['office:value'] = value;
          } else if (fmt === 'currency') {
            attrs['office:value-type'] = 'currency';
            attrs['office:currency'] = 'EUR';
            attrs['office:value'] = value;
          } else {
            attrs['office:value-type'] = 'float';
            attrs['office:value'] = Object.is(value, -0) ? 0 : value;
          }
          inner = '<text:p>' + e(shown) + '</text:p>';
        } else if (typeof value === 'boolean') {
          attrs['office:value-type'] = 'boolean';
          attrs['office:boolean-value'] = value ? 'true' : 'false';
          inner = '<text:p>' + (value ? 'TRUE' : 'FALSE') + '</text:p>';
        } else if (value instanceof F.FError) {
          attrs['office:value-type'] = 'string';
          attrs['office:string-value'] = '';
          attrs['calcext:value-type'] = 'error';
          inner = '<text:p>' + e(U.errOut(value.code)) + '</text:p>';
        } else {
          attrs['office:value-type'] = 'string';
          inner = paragraphs(value);
        }
        out += X.tag('table:table-cell', attrs, inner);
      }
      const h = +rowH[r] > DEF_H ? Math.min(+rowH[r], 600) : null;
      body += '<table:table-row table:style-name="' + styles.row(h) + '"' + (hidden.has(r) ? ' table:visibility="filter"' : '') + '>' + (out || '<table:table-cell/>') + '</table:table-row>';
      at = r + 1;
    }
    if (!body) body = emptyRow(1);
    return '<table:table table:name="' + q(sheet.name) + '" table:style-name="ta1">' + (cols || '<table:table-column table:style-name="' + styles.col(DEF_W) + '" table:default-cell-style-name="Default"/>') + body + '</table:table>';
  }

  async function write(data, info) {
    const book = U.prepare(data);
    const calc = O.calc(book);
    const styles = styleBook();
    const tables = book.sheets.map((sheet, si) => tableXml(sheet, si, calc, styles));
    const ranges = [];
    book.sheets.forEach((sheet, si) => {
      const g = sheet.filter && O.parseRange(sheet.filter.range);
      if (!g || g.r2 <= g.r1) return;
      const sn = sheetOut(sheet.name);
      /* Per gefilterde kolom de waarden die wél te zien zijn. */
      let conds = '';
      const hide = sheet.filter.hide && typeof sheet.filter.hide === 'object' ? sheet.filter.hide : {};
      for (const key of Object.keys(hide).map(Number).sort((x, y) => x - y)) {
        if (!(key >= g.c1 && key <= g.c2) || !Array.isArray(hide[key]) || !hide[key].length) continue;
        const gone = new Set(hide[key].map(String));
        const shown = new Set();
        for (let r = g.r1 + 1; r <= Math.min(g.r2, (sheet.rows || MAX_ROWS) - 1); r++) {
          const t = calc.text(si, r, key);
          if (!gone.has(t)) shown.add(t);
        }
        const list = [...shown];
        conds += '<table:filter-condition table:field-number="' + (key - g.c1) + '" table:value="' + q(list[0] || '') + '" table:operator="=">' +
          list.map((t) => '<table:filter-set-item table:value="' + q(t) + '"/>').join('') + '</table:filter-condition>';
      }
      ranges.push('<table:database-range table:name="__Anonymous_Sheet_DB__' + si + '" table:target-range-address="' +
        q(sn + '.$' + F.colName(g.c1) + '$' + (g.r1 + 1) + ':' + sn.slice(1) + '.$' + F.colName(g.c2) + '$' + (g.r2 + 1)) + '" table:display-filter-buttons="true">' +
        (conds ? '<table:filter><table:filter-and>' + conds + '</table:filter-and></table:filter>' : '') + '</table:database-range>');
    });
    const content = X.DECL.replace(' standalone="yes"', '') + '<office:document-content ' + NS + '>' +
      '<office:automatic-styles>' + styles.xml() + '</office:automatic-styles>' +
      '<office:body><office:spreadsheet>' + tables.join('') + (ranges.length ? '<table:database-ranges>' + ranges.join('') + '</table:database-ranges>' : '') +
      '</office:spreadsheet></office:body></office:document-content>';
    const stylesXml = X.DECL.replace(' standalone="yes"', '') + '<office:document-styles ' + NS + '>' +
      '<office:styles><style:default-style style:family="table-cell"><style:paragraph-properties style:tab-stop-distance="1.25cm"/>' +
      '<style:text-properties style:font-name="Liberation Sans" fo:font-family="\'Liberation Sans\'" fo:font-size="10pt" fo:language="nl" fo:country="NL"/></style:default-style>' +
      '<style:style style:name="Default" style:family="table-cell"><style:table-cell-properties style:vertical-align="middle"/></style:style></office:styles>' +
      '<office:automatic-styles><style:page-layout style:name="pm1"><style:page-layout-properties fo:margin-top="2cm" fo:margin-bottom="2cm" fo:margin-left="2cm" fo:margin-right="2cm"/></style:page-layout></office:automatic-styles>' +
      '<office:master-styles><style:master-page style:name="Default" style:page-layout-name="pm1"/></office:master-styles></office:document-styles>';
    const item = (name, type, value) => '<config:config-item config:name="' + name + '" config:type="' + type + '">' + e(value) + '</config:config-item>';
    const views = book.sheets.map((sheet) => {
      const fz = sheet.freeze && typeof sheet.freeze === 'object' ? { rows: clamp(sheet.freeze.rows | 0, 0, 1000), cols: clamp(sheet.freeze.cols | 0, 0, 200) } : { rows: 0, cols: 0 };
      return '<config:config-item-map-entry config:name="' + q(sheet.name) + '">' +
        item('HorizontalSplitMode', 'short', fz.cols ? 2 : 0) + item('VerticalSplitMode', 'short', fz.rows ? 2 : 0) +
        item('HorizontalSplitPosition', 'int', fz.cols) + item('VerticalSplitPosition', 'int', fz.rows) +
        item('ActiveSplitRange', 'short', fz.rows && fz.cols ? 3 : fz.rows ? 2 : fz.cols ? 1 : 0) +
        item('PositionLeft', 'int', 0) + item('PositionRight', 'int', fz.cols) + item('PositionTop', 'int', 0) + item('PositionBottom', 'int', fz.rows) +
        '</config:config-item-map-entry>';
    }).join('');
    const settings = X.DECL.replace(' standalone="yes"', '') + '<office:document-settings xmlns:ooo="http://openoffice.org/2004/office" ' + NS + '><office:settings><config:config-item-set config:name="ooo:view-settings">' +
      '<config:config-item-map-indexed config:name="Views"><config:config-item-map-entry>' + item('ViewId', 'string', 'view1') +
      '<config:config-item-map-named config:name="Tables">' + views + '</config:config-item-map-named>' +
      item('ActiveTable', 'string', book.sheets[book.active].name) + '</config:config-item-map-entry></config:config-item-map-indexed></config:config-item-set></office:settings></office:document-settings>';
    const now = (info && info.date instanceof Date ? info.date : new Date()).toISOString().replace(/\.\d+Z$/, 'Z');
    const meta = X.DECL.replace(' standalone="yes"', '') + '<office:document-meta ' + NS + '><office:meta><meta:generator>Pillar Sheets</meta:generator>' +
      '<dc:title>' + e(info && info.title ? info.title : '') + '</dc:title><meta:creation-date>' + now + '</meta:creation-date><dc:date>' + now + '</dc:date></office:meta></office:document-meta>';
    const manifest = X.DECL.replace(' standalone="yes"', '') + '<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">' +
      '<manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="' + MIME + '"/>' +
      ['content.xml', 'styles.xml', 'settings.xml', 'meta.xml'].map((n) => '<manifest:file-entry manifest:full-path="' + n + '" manifest:media-type="text/xml"/>').join('') + '</manifest:manifest>';
    return Z.write([
      { name: 'mimetype', data: MIME, store: true },
      { name: 'content.xml', data: content },
      { name: 'styles.xml', data: stylesXml },
      { name: 'settings.xml', data: settings },
      { name: 'meta.xml', data: meta },
      { name: 'META-INF/manifest.xml', data: manifest },
    ]);
  }

  /* ====================== Aanmelden ====================== */
  const FORMAT = {
    id: 'ods', ext: ['ods', 'ots'], name: 'OpenDocument-spreadsheet', app: 'sheets', binary: true, group: 'office', mime: MIME,
    read, write,
  };
  const api = { read, write, readBook, format: FORMAT, formulaIn, formulaOut };
  if (NODE) module.exports = api;
  else root.PillarFmtOds = api;
  if (root.Pillar && root.Pillar.formats) root.Pillar.formats.register(FORMAT);
})(typeof window !== 'undefined' ? window : globalThis);
