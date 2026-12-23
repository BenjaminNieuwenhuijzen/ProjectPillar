/* Pillar — Excel-werkmappen (.xlsx) lezen en schrijven voor Pillar Sheets.
   Een .xlsx is een zip met XML: de werkmap, per blad een onderdeel, één lijst met gedeelde teksten en één met
   opmaak. Lezen maakt er het gegevensmodel van Pillar Sheets van; schrijven maakt een werkmap die Excel,
   LibreOffice en openpyxl zonder herstelmelding openen. Pure module zonder DOM (browser en Node). */
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const Z = NODE ? require('./zip.js') : root.PillarZip;
  const X = NODE ? require('./xml.js') : root.PillarXml;
  const F = NODE ? require('./formula.js') : root.PillarFormula;
  const O = NODE ? require('./sheetops.js') : root.PillarSheetOps;
  const CH = NODE ? require('./chart.js') : root.PillarChart;

  const MAX_ROWS = 5000;
  const MAX_COLS = 200;
  const DEF_W = 100; // standaardbreedte van een kolom in Pillar Sheets (px)
  const DEF_H = 24; // standaardhoogte van een rij (px)
  const CHAR_W = 7; // breedte van één cijfer in het standaardlettertype van Excel (px)
  const EMU = 9525; // lengte-eenheid van tekeningen per pixel
  const MAX_SERIAL = 2958465; // 31-12-9999

  const lower = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const pad2 = (x) => String(x).padStart(2, '0');

  /* ====================== Formules vertalen ======================
     Excel bewaart formules altijd in de Engelse schrijfwijze: komma tussen argumenten, punt in getallen.
     Pillar Sheets schrijft ze zoals je ze in Nederland typt: puntkomma tussen argumenten, komma in getallen. */
  const ALIAS = F.aliases ? F.aliases() : {};
  const KNOWN = new Set(F.functionNames().concat(Object.keys(ALIAS)));
  const ERR_IN = {
    '#DIV/0!': '#DEEL/0!', '#NAME?': '#NAAM?', '#VALUE!': '#WAARDE!', '#REF!': '#VERW!', '#N/A': '#N/B', '#NUM!': '#GETAL!',
    '#NULL!': '#FOUT!', '#SPILL!': '#FOUT!', '#CALC!': '#FOUT!', '#GETTING_DATA': '#N/B',
  };
  const ERR_OUT = {
    '#DEEL/0!': '#DIV/0!', '#NAAM?': '#NAME?', '#WAARDE!': '#VALUE!', '#VERW!': '#REF!', '#N/B': '#N/A', '#GETAL!': '#NUM!',
    '#FOUT!': '#NULL!', '#KRING!': '#VALUE!',
  };
  const errIn = (code) => ERR_IN[String(code).toUpperCase()] || '#WAARDE!';
  const errOut = (code) => ERR_OUT[code] || '#VALUE!';
  /* Functies die Excel pas later kreeg: in het bestand staat er een voorvoegsel voor. */
  const XLFN = new Set(['CONCAT', 'TEXTJOIN', 'IFS', 'SWITCH', 'MAXIFS', 'MINIFS', 'XLOOKUP', 'IFNA', 'XOR', 'ISOWEEKNUM', 'DAYS']);
  /* Pillar rekent met één argument; Excel wil er twee. */
  const ADD_ARG = { ROUND: '0', ROUNDUP: '0', ROUNDDOWN: '0', CEILING: '1', FLOOR: '1' };

  const RE_F_NUM = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/;
  const RE_F_ROWS = /^(\$?)(\d{1,7}):(\$?)(\d{1,7})(?![\d.])/;
  const RE_F_SHEET = /^[A-Za-z_\\\u00c0-\uffff][\w.\\\u00c0-\uffff]*(:[A-Za-z_\\\u00c0-\uffff][\w.\\\u00c0-\uffff]*)?!/;
  const RE_F_COLS = /^(\$?)([A-Za-z]{1,3}):(\$?)([A-Za-z]{1,3})(?![A-Za-z0-9_.(!$])/;
  const RE_F_REF = /^(\$?)([A-Za-z]{1,3})(\$?)(\d{1,7})(?![A-Za-z0-9_.(!])/;
  const RE_F_NAME = /^[A-Za-z_\\\u00c0-\uffff][\w.\\?\u00c0-\uffff]*/;
  const RE_F_ERR = /^#(DIV\/0!|NAME\?|VALUE!|REF!|N\/A|NUM!|NULL!|SPILL!|CALC!|GETTING_DATA)/i;
  const OPS1 = '+-*/^&=<>(),:%';

  const LAST_COL = F.colName(MAX_COLS - 1);
  const colText = (abs, c) => (abs ? '$' : '') + F.colName(Math.min(c, 16383));
  const refText = (t) => colText(t.ac, t.c) + (t.ar ? '$' : '') + (t.r + 1);

  /* Zet een formule uit een Excel-bestand om naar de schrijfwijze van Pillar Sheets (zonder het =-teken).
     ctx.sheet(naam) geeft de naam van het blad in Pillar (of null als het blad er niet is),
     ctx.name(naam) geeft de formuletekst van een gedefinieerde naam (of null).
     Geeft null als Pillar de formule niet kan uitrekenen; de aanroeper bewaart dan de uitkomst. */
  function formulaIn(src, ctx, depth) {
    ctx = ctx || {};
    const toks = lexForeign(String(src), ctx, depth || 0, ',');
    return toks ? finishIn(toks) : null;
  }

  /* Tekens → stukjes. sep is het scheidingsteken van de bron (',' bij Excel, ';' bij OpenDocument). */
  function lexForeign(src, ctx, depth, sep) {
    const toks = [];
    let i = 0;
    const len = src.length;
    while (i < len) {
      const ch = src[i];
      if (ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t' || ch === '@') {
        i++;
        continue;
      }
      const rest = src.slice(i, i + 300);
      let m;
      if (ch === '"') {
        let j = i + 1;
        for (;;) {
          if (j >= len) return null;
          if (src[j] === '"') {
            if (src[j + 1] === '"') {
              j += 2;
              continue;
            }
            j++;
            break;
          }
          j++;
        }
        toks.push({ t: 'str', text: src.slice(i, j) });
        i = j;
        continue;
      }
      if (ch === "'") {
        let j = i + 1;
        let name = '';
        for (;;) {
          if (j >= len) return null;
          if (src[j] === "'") {
            if (src[j + 1] === "'") {
              name += "'";
              j += 2;
              continue;
            }
            j++;
            break;
          }
          name += src[j++];
        }
        if (src[j] !== '!' || /[[\]:]/.test(name)) return null; // andere werkmap of een reeks bladen
        const own = ctx.sheet ? ctx.sheet(name) : name;
        if (own == null) return null;
        toks.push({ t: 'sheet', text: F.sheetToken(own) });
        i = j + 1;
        continue;
      }
      if (ch === '[' || ch === '{') return null; // tabelverwijzing, andere werkmap of matrixconstante
      if (ch === '#') {
        if (!(m = RE_F_ERR.exec(rest))) return null;
        toks.push({ t: 'err', text: errIn(m[0]) });
        i += m[0].length;
        continue;
      }
      if ((m = RE_F_ROWS.exec(rest)) && (ch === '$' || (ch >= '0' && ch <= '9'))) {
        /* Hele rijen (3:7) kent Pillar niet: het wordt het blok over alle kolommen. */
        const r1 = Math.min(+m[2], +m[4]);
        const r2 = Math.min(Math.max(+m[2], +m[4]), MAX_ROWS);
        if (r1 < 1 || r1 > MAX_ROWS) return null;
        toks.push({ t: 'range', text: (m[1] ? '$A$' : 'A') + r1 + ':' + (m[3] ? '$' + LAST_COL + '$' : LAST_COL) + r2 });
        i += m[0].length;
        continue;
      }
      if ((ch >= '0' && ch <= '9') || ch === '.') {
        if (!(m = RE_F_NUM.exec(rest))) return null;
        toks.push({ t: 'num', text: m[0] });
        i += m[0].length;
        continue;
      }
      if ((m = RE_F_SHEET.exec(rest))) {
        if (m[1]) return null; // Blad1:Blad3!A1
        const own = ctx.sheet ? ctx.sheet(m[0].slice(0, -1)) : m[0].slice(0, -1);
        if (own == null) return null;
        toks.push({ t: 'sheet', text: F.sheetToken(own) });
        i += m[0].length;
        continue;
      }
      if ((m = RE_F_COLS.exec(rest))) {
        const c1 = F.colIndex(m[2]);
        const c2 = F.colIndex(m[4]);
        if (Math.min(c1, c2) >= MAX_COLS) return null;
        toks.push({ t: 'range', text: colText(m[1], Math.min(c1, MAX_COLS - 1)) + ':' + colText(m[3], Math.min(c2, MAX_COLS - 1)) });
        i += m[0].length;
        continue;
      }
      if ((m = RE_F_REF.exec(rest))) {
        if (+m[4] < 1) return null;
        toks.push({ t: 'ref', ac: !!m[1], c: F.colIndex(m[2]), ar: !!m[3], r: +m[4] - 1 });
        i += m[0].length;
        continue;
      }
      if ((m = RE_F_NAME.exec(rest))) {
        let j = i + m[0].length;
        let k = j;
        while (src[k] === ' ') k++;
        let name = m[0].toUpperCase();
        if (src[k] === '(') {
          name = name.replace(/^(_XLFN\.|_XLWS\.|_XLUDF\.|COM\.MICROSOFT\.|ORG\.OPENOFFICE\.|ORG\.LIBREOFFICE\.)+/, '');
          if (name === 'TRUE' || name === 'FALSE') {
            let q = k + 1;
            while (src[q] === ' ') q++;
            if (src[q] !== ')') return null;
            toks.push({ t: 'bool', text: name === 'TRUE' ? 'WAAR' : 'ONWAAR' });
            i = q + 1;
            continue;
          }
          if (!KNOWN.has(name)) return null;
          toks.push({ t: 'fn', text: name });
          i = j;
          continue;
        }
        if (name === 'TRUE' || name === 'FALSE') toks.push({ t: 'bool', text: name === 'TRUE' ? 'WAAR' : 'ONWAAR' });
        else {
          /* Een gedefinieerde naam: de formule erachter komt er op zijn plaats te staan. */
          const def = depth < 4 && ctx.name ? ctx.name(m[0]) : null;
          if (def == null) return null;
          const inner = lexForeign(String(def).replace(/^=/, ''), ctx, depth + 1, sep);
          if (!inner) return null;
          const plain = inner.length <= 4 && inner.every((t) => t.t === 'sheet' || t.t === 'ref' || t.t === 'range' || (t.t === 'op' && t.text === ':'));
          if (!plain) toks.push({ t: 'op', text: '(' });
          toks.push(...inner);
          if (!plain) toks.push({ t: 'op', text: ')' });
        }
        i = j;
        continue;
      }
      const two = src.substr(i, 2);
      if (two === '<=' || two === '>=' || two === '<>') {
        toks.push({ t: 'op', text: two });
        i += 2;
        continue;
      }
      if (ch === sep) {
        toks.push({ t: 'op', text: ';' });
        i++;
        continue;
      }
      if (OPS1.includes(ch) && ch !== ',') {
        toks.push({ t: 'op', text: ch });
        i++;
        continue;
      }
      return null;
    }
    return toks;
  }

  /* Stukjes → formuletekst van Pillar. Bereiken die verder lopen dan een blad van Pillar worden ingekort,
     zodat =SOM(A1:A1048576) niet een miljoen lege cellen afloopt. */
  function finishIn(toks) {
    for (let k = 0; k < toks.length; k++) {
      const a = toks[k];
      if (a.t !== 'ref') continue;
      const b = toks[k + 1] && toks[k + 1].t === 'op' && toks[k + 1].text === ':' && toks[k + 2] && toks[k + 2].t === 'ref' ? toks[k + 2] : null;
      if (b) {
        const lo = { r: Math.min(a.r, b.r), c: Math.min(a.c, b.c) };
        if (lo.r >= MAX_ROWS || lo.c >= MAX_COLS) return null;
        for (const t of [a, b]) {
          t.r = Math.min(t.r, MAX_ROWS - 1);
          t.c = Math.min(t.c, MAX_COLS - 1);
        }
        k += 2;
      }
    }
    const semi = toks.some((t) => t.t === 'op' && t.text === ';');
    let depth = 0;
    let out = '';
    for (const t of toks) {
      if (t.t === 'ref') out += refText(t);
      else if (t.t === 'num') {
        let s = t.text;
        if (s[0] === '.') s = '0' + s;
        if (s.endsWith('.')) s = s.slice(0, -1);
        /* Een komma als decimaalteken kan alleen waar Pillar hem niet voor een scheidingsteken aanziet. */
        if (!/[eE]/.test(s) && (semi || depth === 0)) s = s.replace('.', ',');
        out += s;
      } else {
        if (t.t === 'op') {
          if (t.text === '(') depth++;
          else if (t.text === ')') depth--;
        }
        out += t.text;
      }
    }
    try {
      F.parse(out);
    } catch (e) {
      return null;
    }
    return out;
  }

  const SIMPLE_SHEET = /^[A-Za-z_][A-Za-z0-9_.]*$/;
  const sheetRef = (name) => (SIMPLE_SHEET.test(name) && !/^[A-Za-z]{1,3}\d+$/.test(name) && !/^[Rr][Cc]?\d*$/.test(name) ? name : "'" + String(name).replace(/'/g, "''") + "'");
  /* De klassieke functie voor tekst plakken kent elk Excel; CONCAT alleen de nieuwere. */
  const OUT_NAME = { 'TEKST.SAMENVOEGEN': 'CONCATENATE', 'TEKST.SAMENV': 'CONCATENATE', CONCATENATE: 'CONCATENATE' };
  const englishName = (id) => OUT_NAME[id] || ALIAS[id] || id;

  /* Zet een formule van Pillar (met =) om naar de schrijfwijze in een Excel-bestand (zonder =).
     Geeft null als de formule niet te lezen is; de aanroeper schrijft dan alleen de uitkomst. */
  function formulaOut(formula) {
    let toks;
    try {
      toks = F.tokenize(String(formula).slice(1));
    } catch (e) {
      return null;
    }
    if (!toks.length) return null;
    const parts = [];
    const stack = []; // per open haakje: null of { name, args, empty }
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k];
      const next = toks[k + 1];
      const top = stack.length ? stack[stack.length - 1] : null;
      if (top && !(t.t === 'op' && t.v === ')')) top.empty = false;
      switch (t.t) {
        case 'num': {
          const s = String(t.v);
          parts.push(/e/.test(s) ? s.toUpperCase() : s);
          break;
        }
        case 'str':
          parts.push('"' + t.v.replace(/"/g, '""') + '"');
          break;
        case 'err':
          parts.push(errOut(t.v));
          break;
        case 'sheet':
          parts.push(sheetRef(t.v) + '!');
          break;
        case 'ref':
          parts.push(refText(t));
          break;
        case 'colrange':
          parts.push(colText(t.a1, t.c1) + ':' + colText(t.a2, t.c2));
          break;
        case 'id':
          if (next && next.t === 'op' && next.v === '(') {
            const name = englishName(t.v);
            parts.push((XLFN.has(name) ? '_xlfn.' : '') + name);
            stack.push({ name, args: 1, empty: true });
            parts.push('(');
            k++;
          } else if (t.v === 'WAAR' || t.v === 'TRUE') parts.push('TRUE');
          else if (t.v === 'ONWAAR' || t.v === 'FALSE') parts.push('FALSE');
          else parts.push(t.v);
          break;
        default: // op
          if (t.v === '(') {
            stack.push(null);
            parts.push('(');
          } else if (t.v === ')') {
            const call = stack.pop();
            if (call && call.args === 1 && !call.empty && ADD_ARG[call.name]) parts.push(',' + ADD_ARG[call.name]);
            parts.push(')');
          } else if (t.v === ';' || t.v === ',') {
            if (top) top.args++;
            parts.push(',');
          } else parts.push(t.v);
      }
    }
    return parts.join('');
  }

  /* ====================== Getalnotaties ====================== */
  const BUILTIN_FMT = {
    1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 5: '[$€-413] #,##0', 6: '[$€-413] #,##0', 7: '[$€-413] #,##0.00', 8: '[$€-413] #,##0.00',
    9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??', 14: 'dd-mm-yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy',
    18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'dd-mm-yyyy h:mm', 37: '#,##0', 38: '#,##0', 39: '#,##0.00',
    40: '#,##0.00', 41: '#,##0', 42: '[$€-413] #,##0', 43: '#,##0.00', 44: '[$€-413] #,##0.00', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0',
    48: '##0.0E+0', 49: '@',
  };
  for (let id = 27; id <= 36; id++) BUILTIN_FMT[id] = 'dd-mm-yyyy';
  for (let id = 50; id <= 58; id++) BUILTIN_FMT[id] = 'dd-mm-yyyy';

  /* Het eerste deel van een notatie (voor positieve getallen), zonder de delen tussen aanhalingstekens te breken. */
  function firstSection(code) {
    let out = '';
    let quoted = false;
    for (let i = 0; i < code.length; i++) {
      const ch = code[i];
      if (ch === '"') quoted = !quoted;
      else if (ch === '\\' && !quoted) {
        out += ch + (code[i + 1] || '');
        i++;
        continue;
      } else if (ch === ';' && !quoted) break;
      out += ch;
    }
    return out;
  }

  /* Bepaalt welke notatie van Pillar het dichtst bij een notatiecode van Excel ligt.
     Geeft { fmt, dec, long } terug; long is waar bij een tijdsduur zoals [u]:mm. */
  const FMT_CACHE = new Map();
  function classifyFormat(code) {
    code = String(code == null ? '' : code);
    if (FMT_CACHE.has(code)) return FMT_CACHE.get(code);
    const out = classify(code);
    FMT_CACHE.set(code, out);
    return out;
  }
  function classify(code) {
    if (!code || /^general$/i.test(code) || /^standaard$/i.test(code)) return {};
    let cur = null;
    let long = false;
    let bare = firstSection(code)
      .replace(/\[\$([^\]-]*)(-[0-9A-Fa-f]*)?\]/g, (m, sym) => {
        if (sym) cur = cur || sym.trim();
        return '';
      })
      .replace(/\[(h+|m+|s+)\]/gi, (m, unit) => {
        long = true;
        return unit;
      })
      .replace(/\[[^\]]*\]/g, '')
      .replace(/"([^"]*)"/g, (m, lit) => {
        const sym = /[€$£¥]|\bEUR\b/.exec(lit);
        if (sym) cur = cur || sym[0];
        return '';
      })
      .replace(/\\(.)/g, (m, ch) => {
        if ('€$£¥'.includes(ch)) cur = cur || ch;
        return '';
      })
      .replace(/[_*]./g, '');
    const sym = /[€$£¥]/.exec(bare);
    if (sym) {
      cur = cur || sym[0];
      bare = bare.replace(/[€$£¥]/g, '');
    }
    if (bare.trim() === '@') return { fmt: 'text' };
    const t = bare.toLowerCase().replace(/am\/pm|a\/p/g, '');
    if (/[ymdhs]/.test(t) && !/[0#?]/.test(t.replace(/\.0+/g, '')) && !/general/.test(t)) {
      const time = /[hs]/.test(t);
      const date = /[yd]/.test(t) || (/m/.test(t) && !time);
      return { fmt: date && time ? 'datetime' : time ? 'time' : 'date', long: long && !date };
    }
    if (!/[0#?]/.test(bare)) return {};
    const frac = /\.([0#?]+)/.exec(bare);
    const dec = frac ? frac[1].length : 0;
    if (/%/.test(bare)) return { fmt: 'percent', dec };
    if (/[eE][+-]/.test(bare) || /\//.test(bare)) return {};
    if (cur && (cur === '€' || /^EUR$/i.test(cur))) return { fmt: 'currency', dec };
    if (cur || /[0#?],[0#?]/.test(bare)) return { fmt: 'number', dec };
    return { dec };
  }

  /* De notatiecode voor een cel van Pillar. value is de uitgerekende waarde: procenten zonder vast aantal
     decimalen en tijden met seconden krijgen de notatie die laat zien wat Pillar laat zien. */
  function formatCode(fmt, dec, value) {
    const zeros = (n) => (n > 0 ? '.' + '0'.repeat(Math.min(n, 15)) : '');
    switch (fmt) {
      case 'number':
        return '#,##0' + zeros(dec == null ? 2 : dec);
      case 'currency': {
        const body = '#,##0' + zeros(dec == null ? 2 : dec);
        return '[$€-413] ' + body + ';[$€-413] -' + body;
      }
      case 'percent': {
        let d = dec;
        if (d == null) {
          d = 0;
          if (typeof value === 'number' && Number.isFinite(value)) {
            const p = +(value * 100).toFixed(2);
            d = Number.isInteger(p) ? 0 : Number.isInteger(+(p * 10).toFixed(6)) ? 1 : 2;
          }
        }
        return '0' + zeros(d) + '%';
      }
      case 'date':
        return 'dd-mm-yyyy';
      case 'time':
        return hasSeconds(value) ? 'hh:mm:ss' : 'hh:mm';
      case 'datetime':
        return hasSeconds(value) ? 'dd-mm-yyyy hh:mm:ss' : 'dd-mm-yyyy hh:mm';
      case 'text':
        return '@';
      default:
        return dec == null ? 'General' : '0' + zeros(dec);
    }
  }
  const hasSeconds = (v) => typeof v === 'number' && Number.isFinite(v) && Math.round((v - Math.floor(v)) * 86400) % 60 !== 0;

  /* ====================== Waarden → invoer van Pillar ====================== */
  function numText(n) {
    n = +(+n).toPrecision(15);
    const s = String(n);
    return /e/i.test(s) ? s : s.replace('.', ',');
  }
  function dateText(serial) {
    const d = F.fromSerial(serial);
    return pad2(d.d) + '-' + pad2(d.m) + '-' + String(d.y).padStart(4, '0');
  }
  function timeText(secs) {
    return pad2(Math.floor(secs / 3600)) + ':' + pad2(Math.floor((secs % 3600) / 60)) + (secs % 60 ? ':' + pad2(secs % 60) : '');
  }
  /* Tekst die Pillar voor iets anders zou aanzien (een getal, een datum, een formule) moet als tekst gemarkeerd. */
  function needsTextMark(text) {
    if (text[0] === '=' || text[0] === "'") return true;
    return typeof F.parseLiteral(text).v !== 'string';
  }

  /* Maakt de cel van Pillar voor één waarde uit een bestand.
     kind: 'n' getal, 's' tekst, 'b' waar/onwaar, 'e' fout. look = { fmt, dec, long } van de celopmaak.
     Geeft { v, fmt, dec } terug (fmt en dec alleen als ze nodig zijn). */
  function inputFor(kind, value, look) {
    look = look || {};
    if (kind === 'b') return { v: value ? 'WAAR' : 'ONWAAR' };
    if (kind === 'e') return { v: '=' + errIn(value) };
    if (kind === 's') {
      const text = String(value);
      if (needsTextMark(text)) return { v: text, fmt: 'text' };
      return { v: text, fmt: look.fmt === 'text' ? undefined : look.fmt, dec: look.dec };
    }
    const n = +value;
    if (!Number.isFinite(n)) return { v: '=' + '#GETAL!' };
    const whole = Math.floor(n);
    const secs = Math.round((n - whole) * 86400);
    switch (look.fmt) {
      case 'date':
        if (Number.isInteger(n) && n >= 1 && n <= MAX_SERIAL) return { v: dateText(n), fmt: 'date' };
        return { v: numText(n), fmt: n >= 0 && n <= MAX_SERIAL ? 'date' : undefined };
      case 'datetime':
        if (n >= 1 && n <= MAX_SERIAL) {
          return secs >= 86400 ? { v: dateText(whole + 1) + ' 00:00', fmt: 'datetime' } : { v: dateText(whole) + ' ' + timeText(secs), fmt: 'datetime' };
        }
        return { v: numText(n) };
      case 'time':
        if (n >= 0 && n < 1 && secs < 86400 && !look.long) return { v: timeText(secs), fmt: 'time' };
        return { v: numText(n), fmt: look.long || n < 0 ? undefined : 'time' };
      case 'percent':
        return { v: numText(n * 100) + '%', fmt: 'percent', dec: look.dec };
      case 'currency':
      case 'number':
        return { v: numText(n), fmt: look.fmt, dec: look.dec === 2 ? undefined : look.dec };
      default:
        return { v: numText(n), dec: look.fmt === 'text' ? undefined : look.dec };
    }
  }

  /* ====================== Kleuren ====================== */
  const INDEXED = ('000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF ' +
    '800000 008000 000080 808000 800080 008080 C0C0C0 808080 9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF ' +
    '000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF 00CCFF CCFFFF CCFFCC FFFF99 99CCFF FF99CC CC99FF FFCC99 ' +
    '3366FF 33CCCC 99CC00 FFCC00 FF9900 FF6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333').split(' ');
  /* Volgorde zoals het themanummer in een cel ernaar verwijst: licht 1, donker 1, licht 2, donker 2, zes accenten, twee koppelingen. */
  const DEFAULT_THEME = ['FFFFFF', '000000', 'E7E6E6', '44546A', '4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47', '0563C1', '954F72'];

  /* Maakt een kleur lichter (tint > 0) of donkerder (tint < 0), zoals Excel dat met themakleuren doet. */
  function tintColor(hex, tint) {
    const n = parseInt(hex, 16);
    let r = ((n >> 16) & 255) / 255;
    let g = ((n >> 8) & 255) / 255;
    let b = (n & 255) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0;
    let s = 0;
    let l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h /= 6;
    }
    l = tint < 0 ? l * (1 + tint) : l * (1 - tint) + tint;
    const hue = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    if (s === 0) r = g = b = l;
    else {
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      r = hue(p, q, h + 1 / 3);
      g = hue(p, q, h);
      b = hue(p, q, h - 1 / 3);
    }
    return [r, g, b].map((x) => clamp(Math.round(x * 255), 0, 255).toString(16).padStart(2, '0')).join('');
  }

  /* <color rgb="FF112233"/>, theme="4" tint="0.4" of indexed="10" → '#112233'; automatisch → null. */
  function colorOf(node, theme) {
    if (!node) return null;
    let hex = null;
    const rgb = node.attr('rgb');
    if (rgb && /^[0-9a-fA-F]{6,8}$/.test(rgb)) hex = rgb.slice(-6);
    else if (node.attr('theme') != null) hex = (theme || DEFAULT_THEME)[+node.attr('theme')] || null;
    else if (node.attr('indexed') != null) hex = INDEXED[+node.attr('indexed')] || null;
    if (!hex) return null;
    const tint = +node.attr('tint', 0);
    if (tint) hex = tintColor(hex, clamp(tint, -1, 1));
    return '#' + hex.toLowerCase();
  }
  const argb = (hex) => 'FF' + String(hex || '#000000').replace('#', '').toUpperCase().padEnd(6, '0').slice(0, 6);
  const isHex = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

  /* De kleuren van het thema, in de volgorde van de themanummers. */
  function readTheme(text) {
    if (!text) return DEFAULT_THEME;
    try {
      const scheme = X.parse(text).find('clrScheme');
      if (!scheme) return DEFAULT_THEME;
      const get = (name, fallback) => {
        const n = scheme.child(name);
        const c = n && n.children()[0];
        const hex = c && (c.attr('lastClr') || c.attr('val'));
        return hex && /^[0-9a-fA-F]{6}$/.test(hex) ? hex.toUpperCase() : fallback;
      };
      return ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'].map((k, i) => get(k, DEFAULT_THEME[i]));
    } catch (e) {
      return DEFAULT_THEME;
    }
  }

  /* ====================== Lezen: opmaak ====================== */
  const truthy = (n) => !!n && !/^(0|false|none)$/i.test(n.attr('val', '1'));
  const BORDER_IN = {
    thin: [1, 'solid'], hair: [1, 'dotted'], dotted: [1, 'dotted'], dashed: [1, 'dashed'], dashDot: [1, 'dashed'], dashDotDot: [1, 'dashed'],
    medium: [2, 'solid'], mediumDashed: [2, 'dashed'], mediumDashDot: [2, 'dashed'], mediumDashDotDot: [2, 'dashed'], slantDashDot: [2, 'dashed'],
    thick: [3, 'solid'], double: [3, 'double'],
  };

  function fontLook(node, theme, defSize) {
    const out = {};
    if (!node) return out;
    if (truthy(node.child('b'))) out.b = 1;
    if (truthy(node.child('i'))) out.i = 1;
    if (truthy(node.child('u'))) out.u = 1;
    const sz = node.child('sz') && +node.child('sz').attr('val');
    if (sz && defSize != null && Math.abs(sz - defSize) >= 0.5) out.fs = clamp(Math.round(sz), 6, 72);
    const c = colorOf(node.child('color'), theme);
    if (c && c !== '#000000') out.c = c;
    return out;
  }
  function fillLook(node, theme, dxf) {
    const pf = node && node.child('patternFill');
    if (!pf) return null;
    const type = pf.attr('patternType');
    if (dxf) {
      if (type && type !== 'solid') return null;
      return colorOf(pf.child('bgColor'), theme) || colorOf(pf.child('fgColor'), theme);
    }
    if (type !== 'solid') return null;
    return colorOf(pf.child('fgColor'), theme) || colorOf(pf.child('bgColor'), theme);
  }
  function borderLook(node, theme) {
    if (!node) return null;
    const out = {};
    for (const [key, names] of [['t', ['top']], ['r', ['right', 'end']], ['b', ['bottom']], ['l', ['left', 'start']]]) {
      const side = names.map((n) => node.child(n)).find((n) => n && n.attr('style') && n.attr('style') !== 'none');
      if (!side) continue;
      const [w, st] = BORDER_IN[side.attr('style')] || [1, 'solid'];
      out[key] = { w, st, c: colorOf(side.child('color'), theme) || '#000000' };
    }
    return Object.keys(out).length ? out : null;
  }

  /* Leest styles.xml. Geeft { cell(id) → { s, look, noVa }, dxf(id) → opmaak voor voorwaardelijke opmaak }. */
  function readStyles(text, theme) {
    const empty = { s: null, look: {}, noVa: true };
    if (!text) return { cell: () => empty, dxf: () => ({}) };
    const doc = X.parse(text);
    const numFmts = {};
    const nf = doc.child('numFmts');
    if (nf) for (const n of nf.children('numFmt')) numFmts[n.attr('numFmtId')] = n.attr('formatCode', '');
    const list = (name, item) => (doc.child(name) ? doc.child(name).children(item) : []);
    const fonts = list('fonts', 'font');
    const fills = list('fills', 'fill');
    const borders = list('borders', 'border');
    const xfs = list('cellXfs', 'xf');
    const dxfs = list('dxfs', 'dxf');
    const defFont = fonts[0] && fonts[0].child('sz') ? +fonts[0].child('sz').attr('val') : 11;
    const codeOf = (id) => (numFmts[id] != null ? numFmts[id] : BUILTIN_FMT[id] || '');
    /* Onderaan uitlijnen is in Excel de standaard en zegt dus meestal niets. Alleen in een werkmap waarin de
       standaardcel in het midden staat (zoals Pillar die schrijft) is 'onderaan' een keuze. Bij een hoge rij
       zet de lezer de tekst van standaardcellen wel onderaan, want daar is het verschil te zien. */
    const al0 = xfs[0] && xfs[0].child('alignment');
    const keepBottom = !!al0 && al0.attr('vertical') === 'center';
    const cache = new Map();
    function cell(id) {
      if (cache.has(id)) return cache.get(id);
      const xf = xfs[id];
      let out = empty;
      if (xf) {
        const s = fontLook(fonts[+xf.attr('fontId', 0)], theme, defFont);
        const bg = fillLook(fills[+xf.attr('fillId', 0)], theme, false);
        if (bg) s.bg = bg;
        const bd = borderLook(borders[+xf.attr('borderId', 0)], theme);
        if (bd) s.bd = bd;
        const al = xf.child('alignment');
        let noVa = true;
        if (al) {
          const h = al.attr('horizontal');
          if (h === 'left' || h === 'right') s.al = h;
          else if (h === 'center' || h === 'centerContinuous' || h === 'distributed') s.al = 'center';
          const v = al.attr('vertical');
          if (v && (v !== 'bottom' || keepBottom)) noVa = false;
          if (v === 'top') s.va = 'top';
          else if (v === 'bottom' && keepBottom) s.va = 'bottom';
          if (/^(1|true)$/.test(al.attr('wrapText', ''))) s.wrap = 1;
        }
        out = { s: Object.keys(s).length ? s : null, look: classifyFormat(codeOf(xf.attr('numFmtId', '0'))), noVa };
      }
      cache.set(id, out);
      return out;
    }
    function dxf(id) {
      const n = dxfs[id];
      const s = {};
      if (!n) return s;
      const f = fontLook(n.child('font'), theme, null);
      if (f.c) s.c = f.c;
      for (const k of ['b', 'i', 'u']) if (f[k]) s[k] = 1;
      const bg = fillLook(n.child('fill'), theme, true);
      if (bg) s.bg = bg;
      return s;
    }
    return { cell, dxf };
  }

  /* Elke cel krijgt een eigen kopie van de opmaak: in Pillar is opmaak per cel te wijzigen. */
  function cloneLook(s) {
    const out = { ...s };
    if (s.bd) {
      out.bd = {};
      for (const k in s.bd) out.bd[k] = { ...s.bd[k] };
    }
    return out;
  }

  /* ====================== Lezen: onderdelen van het zip-bestand ====================== */
  function resolvePath(dir, target) {
    if (target[0] === '/') return target.slice(1);
    const parts = (dir + target).split('/');
    const out = [];
    for (const p of parts) {
      if (p === '..') out.pop();
      else if (p !== '.' && p !== '') out.push(p);
    }
    return out.join('/');
  }
  async function relsOf(zip, part) {
    const cut = part.lastIndexOf('/') + 1;
    const dir = part.slice(0, cut);
    const text = await zip.text(dir + '_rels/' + part.slice(cut) + '.rels');
    if (!text) return [];
    try {
      return X.parse(text).children('Relationship').map((n) => ({
        id: n.attr('Id'), type: n.attr('Type', ''), external: n.attr('TargetMode') === 'External',
        target: n.attr('TargetMode') === 'External' ? n.attr('Target', '') : resolvePath(dir, n.attr('Target', '')),
      }));
    } catch (e) {
      return [];
    }
  }

  const RE_ATTR = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  function attrsOf(text) {
    const out = {};
    if (!text) return out;
    RE_ATTR.lastIndex = 0;
    let m;
    while ((m = RE_ATTR.exec(text))) {
      const k = m[1];
      const colon = k.indexOf(':');
      out[colon < 0 ? k : k.slice(colon + 1)] = m[2] != null ? m[2] : m[3];
    }
    return out;
  }
  /* Tekst uit het bestand: entiteiten en de schrijfwijze _x000D_ voor bijzondere tekens. */
  const unescapeText = (s) => {
    s = s.indexOf('&') < 0 ? s : X.decode(s);
    return s.indexOf('_x') < 0 ? s : s.replace(/_x([0-9A-Fa-f]{4})_/g, (m, h) => (h === '000D' ? '' : String.fromCharCode(parseInt(h, 16))));
  };
  const RE_T = /<(?:\w+:)?t\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?t>)/g;
  /* De platte tekst van een <si> of <is>: alle stukjes achter elkaar, zonder de uitspraakhulp (rPh). */
  function plainText(inner) {
    if (inner.indexOf('rPh') >= 0) inner = inner.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '');
    let out = '';
    let m;
    RE_T.lastIndex = 0;
    while ((m = RE_T.exec(inner))) if (m[1]) out += m[1];
    return unescapeText(out).replace(/\r\n?/g, '\n');
  }
  function readSharedStrings(text) {
    const out = [];
    if (!text) return out;
    const re = /<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g;
    let m;
    while ((m = re.exec(text))) out.push(m[1] ? plainText(m[1]) : '');
    return out;
  }

  /* Loopt de rijen en cellen van <sheetData> langs zonder er eerst een boom van te bouwen.
     onRow(r, attrs) en onCell(r, c, attrs, inhoud). Geeft { rows, cols } terug: hoe ver het bestand doorliep. */
  function scanCells(body, onRow, onCell) {
    const re = /<(?:\w+:)?(row|c)\b([^>]*?)(\/?)>/g;
    const close = /<\/(?:\w+:)?c>/g;
    let m;
    let r = -1;
    let c = -1;
    let maxRow = 0;
    let maxCol = 0;
    while ((m = re.exec(body))) {
      if (m[1] === 'row') {
        const a = attrsOf(m[2]);
        r = a.r ? +a.r - 1 : r + 1;
        c = -1;
        if (r >= MAX_ROWS) {
          maxRow = Math.max(maxRow, r + 1);
          /* De rest overslaan, maar wel tellen hoeveel rijen er waren. */
          const at = Math.max(body.lastIndexOf('<row '), body.lastIndexOf(':row '));
          if (at >= 0) maxRow = Math.max(maxRow, +attrsOf(body.slice(at, body.indexOf('>', at))).r || 0);
          break;
        }
        onRow(r, a);
        continue;
      }
      const a = attrsOf(m[2]);
      let inner = '';
      if (!m[3]) {
        close.lastIndex = re.lastIndex;
        const end = close.exec(body);
        if (!end) break;
        inner = body.slice(re.lastIndex, end.index);
        re.lastIndex = close.lastIndex;
      }
      if (r < 0) r = 0;
      if (a.r) {
        let col = 0;
        let i = 0;
        for (; i < a.r.length; i++) {
          const code = a.r.charCodeAt(i) & 0xdf;
          if (code < 65 || code > 90 || a.r.charCodeAt(i) < 65) break;
          col = col * 26 + (code - 64);
        }
        c = col - 1;
      } else c++;
      if (c + 1 > maxCol && (inner || a.s)) maxCol = c + 1;
      if (c < 0 || c >= MAX_COLS) continue;
      if (r + 1 > maxRow) maxRow = r + 1;
      onCell(r, c, a, inner);
    }
    return { rows: maxRow, cols: maxCol };
  }

  const RE_V = /<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/;
  const RE_FML = /<(?:\w+:)?f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?f>)/;
  const RE_IS = /<(?:\w+:)?is\b[^>]*>([\s\S]*?)<\/(?:\w+:)?is>/;

  /* Namen van bladen: geen tekens die in een verwijzing iets betekenen, niet te lang en geen dubbele. */
  function sheetNames(names) {
    const used = new Set();
    return names.map((raw, i) => {
      let base = String(raw || '').replace(/['!:[\]*?/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Blad' + (i + 1);
      let name = base;
      for (let n = 2; used.has(name.toLowerCase()); n++) name = base.slice(0, 27) + ' ' + n;
      used.add(name.toLowerCase());
      return name;
    });
  }

  const A1 = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/;
  /* 'B2:D9' of '$B$2' uit een bestand → bereik binnen de grenzen van Pillar, of null. */
  function rangeIn(text) {
    const parts = String(text || '').trim().split(':');
    if (parts.length > 2) return null;
    const a = A1.exec(parts[0]);
    const b = parts.length === 2 ? A1.exec(parts[1]) : a;
    if (!a || !b) {
      /* Hele kolommen (A:C) of hele rijen (2:5). */
      const cols = /^\$?([A-Za-z]{1,3}):\$?([A-Za-z]{1,3})$/.exec(String(text || '').trim());
      if (cols) {
        const c1 = F.colIndex(cols[1]);
        const c2 = F.colIndex(cols[2]);
        if (Math.min(c1, c2) >= MAX_COLS) return null;
        return { r1: 0, c1: Math.min(c1, c2), r2: MAX_ROWS - 1, c2: Math.min(Math.max(c1, c2), MAX_COLS - 1) };
      }
      const rows = /^\$?(\d{1,7}):\$?(\d{1,7})$/.exec(String(text || '').trim());
      if (rows) {
        const r1 = Math.min(+rows[1], +rows[2]) - 1;
        if (r1 < 0 || r1 >= MAX_ROWS) return null;
        return { r1, c1: 0, r2: Math.min(Math.max(+rows[1], +rows[2]) - 1, MAX_ROWS - 1), c2: MAX_COLS - 1 };
      }
      return null;
    }
    const c1 = Math.min(F.colIndex(a[1]), F.colIndex(b[1]));
    const c2 = Math.max(F.colIndex(a[1]), F.colIndex(b[1]));
    const r1 = Math.min(+a[2], +b[2]) - 1;
    const r2 = Math.max(+a[2], +b[2]) - 1;
    if (r1 < 0 || r1 >= MAX_ROWS || c1 >= MAX_COLS) return null;
    return { r1, c1, r2: Math.min(r2, MAX_ROWS - 1), c2: Math.min(c2, MAX_COLS - 1) };
  }
  /* 'Blad1!$B$2:$B$9' → { sheet: 'Blad1' | null, g }. */
  function sheetRangeIn(text) {
    let s = String(text || '').trim().replace(/^=/, '');
    if (s[0] === '(' && s.endsWith(')')) s = s.slice(1, -1);
    let sheet = null;
    const m = /^(?:'((?:[^']|'')*)'|([^'!]+))!(.*)$/.exec(s);
    if (m) {
      sheet = m[1] != null ? m[1].replace(/''/g, "'") : m[2];
      s = m[3];
    }
    const g = rangeIn(s);
    return g ? { sheet, g } : null;
  }

  /* De waarde van een <formula> in een regel: een getal, tekst of WAAR/ONWAAR → invoer voor Pillar; anders null. */
  function literalIn(text) {
    const s = unescapeText(String(text == null ? '' : text)).trim();
    if (s === '') return '';
    if (/^"(?:[^"]|"")*"$/.test(s)) return s.slice(1, -1).replace(/""/g, '"');
    if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return numText(parseFloat(s));
    if (/^true$/i.test(s)) return 'WAAR';
    if (/^false$/i.test(s)) return 'ONWAAR';
    return null;
  }

  const CF_OP_IN = {
    greaterThan: 'gt', greaterThanOrEqual: 'ge', lessThan: 'lt', lessThanOrEqual: 'le', equal: 'eq', notEqual: 'ne', between: 'between', notBetween: 'notBetween',
  };
  const CF_TYPE_IN = {
    containsText: 'contains', notContainsText: 'notContains', beginsWith: 'begins', endsWith: 'ends', containsBlanks: 'blank', notContainsBlanks: 'notBlank',
    duplicateValues: 'dup', uniqueValues: 'unique',
  };

  /* Voorwaardelijke opmaak van één blad → regels van Pillar (de bovenste wint). */
  function readConditional(doc, styles, theme, notes) {
    const found = [];
    let order = 0;
    for (const block of doc.children('conditionalFormatting')) {
      const ranges = String(block.attr('sqref', '')).split(/\s+/).map(rangeIn).filter(Boolean);
      if (!ranges.length) continue;
      for (const n of block.children('cfRule')) {
        const type = n.attr('type', '');
        const formulas = n.children('formula').map((f) => f.text());
        let rule = null;
        if (type === 'cellIs' && CF_OP_IN[n.attr('operator')]) {
          const op = CF_OP_IN[n.attr('operator')];
          const v1 = literalIn(formulas[0]);
          const v2 = op === 'between' || op === 'notBetween' ? literalIn(formulas[1]) : '';
          if (v1 != null && v2 != null) rule = { kind: 'cell', op, v1, v2 };
        } else if (CF_TYPE_IN[type]) {
          rule = { kind: 'cell', op: CF_TYPE_IN[type], v1: n.attr('text', ''), v2: '' };
          if (O.cfArgs(rule.op) === 1 && rule.v1 === '') rule = null;
        } else if (type === 'top10' && !/^(1|true)$/.test(n.attr('percent', ''))) {
          rule = { kind: 'cell', op: /^(1|true)$/.test(n.attr('bottom', '')) ? 'bottom' : 'top', v1: String(Math.max(1, +n.attr('rank', 10) || 10)), v2: '' };
        } else if (type === 'aboveAverage' && !n.attr('stdDev')) {
          rule = { kind: 'cell', op: /^(0|false)$/.test(n.attr('aboveAverage', '1')) ? 'below' : 'above', v1: '', v2: '' };
        } else if (type === 'colorScale') {
          const colors = (n.child('colorScale') ? n.child('colorScale').children('color') : []).map((c) => colorOf(c, theme)).filter(Boolean);
          if (colors.length === 2) rule = { kind: 'scale', min: colors[0], mid: null, max: colors[1] };
          else if (colors.length >= 3) rule = { kind: 'scale', min: colors[0], mid: colors[1], max: colors[2] };
        } else if (type === 'dataBar') {
          const color = n.child('dataBar') && colorOf(n.child('dataBar').child('color'), theme);
          rule = { kind: 'bar', color: color || '#2b7fd9' };
        }
        if (!rule) {
          notes.cf = (notes.cf || 0) + 1;
          continue;
        }
        if (rule.kind === 'cell') {
          rule.s = styles.dxf(+n.attr('dxfId', -1));
          if (!Object.keys(rule.s).length) rule.s = { bg: '#fbedc4', c: '#8a6406' };
        }
        const priority = +n.attr('priority', 0) || 1e6;
        for (const g of ranges) found.push({ priority, order: order++, rule: { range: O.rangeText(g), ...rule } });
      }
    }
    found.sort((a, b) => a.priority - b.priority || a.order - b.order);
    return found.map((x) => (x.rule.s ? { ...x.rule, s: { ...x.rule.s } } : x.rule));
  }

  /* Gegevensvalidatie van één blad. Lijsten die op een ander blad staan, worden later ingevuld (pending). */
  function readValidation(doc, notes, pending) {
    const out = [];
    const wrap = doc.child('dataValidations');
    if (!wrap) return out;
    for (const n of wrap.children('dataValidation')) {
      const ranges = String(n.attr('sqref', '')).split(/\s+/).map(rangeIn).filter(Boolean);
      const type = n.attr('type', '');
      const f1 = n.child('formula1') ? n.child('formula1').text().trim() : '';
      const f2 = n.child('formula2') ? n.child('formula2').text().trim() : '';
      const strict = /^(1|true)$/.test(n.attr('showErrorMessage', '')) && n.attr('errorStyle', 'stop') === 'stop' ? 1 : 0;
      /* make() geeft per bereik een eigen regel, zodat ze in Pillar los van elkaar te wijzigen zijn. */
      let make = null;
      if (type === 'list') {
        if (/^"/.test(f1)) {
          const list = f1.slice(1, f1.length > 1 && f1.endsWith('"') ? -1 : undefined).replace(/""/g, '"').split(',').map((x) => x.trim()).filter((x) => x !== '');
          if (list.length) make = () => ({ type: 'list', list: list.slice(), strict });
        } else {
          const ref = sheetRangeIn(f1);
          if (ref && ref.sheet == null) make = () => ({ type: 'list', src: O.rangeText(ref.g), strict });
          else if (ref) {
            make = () => {
              const rule = { type: 'list', list: [], strict };
              pending.push({ rule, sheet: ref.sheet, g: ref.g });
              return rule;
            };
          }
        }
      } else if (type === 'whole' || type === 'decimal') {
        const num = (x) => (x == null || x === '' ? null : F.parseNumber(x));
        const a = num(literalIn(f1));
        const b = num(literalIn(f2));
        const op = n.attr('operator', 'between');
        const step = type === 'whole' ? 1 : 0;
        let min = null;
        let max = null;
        let ok = a != null;
        if (op === 'between') {
          ok = ok && b != null;
          min = Math.min(a, b);
          max = Math.max(a, b);
        } else if (op === 'greaterThanOrEqual') min = a;
        else if (op === 'lessThanOrEqual') max = a;
        else if (op === 'greaterThan') min = a + step;
        else if (op === 'lessThan') max = a - step;
        else if (op === 'equal') min = max = a;
        else ok = false;
        if (ok) make = () => ({ type: type === 'whole' ? 'whole' : 'number', min: min == null ? '' : numText(min), max: max == null ? '' : numText(max), strict });
      }
      if (!make || !ranges.length) {
        notes.valid = (notes.valid || 0) + 1;
        continue;
      }
      for (const g of ranges) {
        const rule = make();
        rule.range = O.rangeText(g);
        out.push(rule);
      }
    }
    return out;
  }

  /* ====================== Lezen: grafieken ====================== */
  const CHART_IN = {
    barChart: 'column', bar3DChart: 'column', lineChart: 'line', line3DChart: 'line', areaChart: 'area', area3DChart: 'area',
    pieChart: 'pie', pie3DChart: 'pie', doughnutChart: 'donut', scatterChart: 'scatter',
  };
  const richText = (n) => (n ? n.findAll('p').map((p) => p.findAll('t').map((t) => t.text()).join('')).join(' ').trim() : '');
  const isOn = (n) => !!n && /^(1|true)$/.test(n.attr('val', '1'));

  /* Een grafiek in Pillar tekent één aaneengesloten blok cellen. Deze functie zoekt uit of de reeksen van een
     grafiek uit een bestand samen zo'n blok vormen. series = [{ val, cat, name }] met elk { sheet, g } of null.
     Geeft { range, headerRow, headerCol, byRows } of null. */
  function chartBlock(series, scatter, isOwn) {
    if (!series.length || series.some((s) => !s.val || !isOwn(s.val.sheet))) return null;
    for (const byRows of [false, true]) {
      /* Bij reeksen in rijen wordt alles gespiegeld bekeken, zodat één controle volstaat. */
      const flip = (x) => (x && byRows ? { sheet: x.sheet, g: { r1: x.g.c1, c1: x.g.r1, r2: x.g.c2, c2: x.g.r2 } } : x);
      const ss = series.map((s) => ({ val: flip(s.val), cat: flip(s.cat), name: flip(s.name) }));
      const first = ss[0].val.g;
      if (!ss.every((s, i) => s.val.g.c1 === s.val.g.c2 && s.val.g.c1 === first.c1 + i && s.val.g.r1 === first.r1 && s.val.g.r2 === first.r2)) continue;
      const cats = ss.filter((s) => s.cat);
      let hasCat = false;
      if (cats.length) {
        if (!cats.every((s) => isOwn(s.cat.sheet) && s.cat.g.c1 === first.c1 - 1 && s.cat.g.c2 === first.c1 - 1 && s.cat.g.r1 === first.r1 && s.cat.g.r2 === first.r2)) continue;
        hasCat = true;
      }
      if (scatter && !hasCat) continue;
      const names = ss.filter((s) => s.name);
      let hasName = false;
      if (names.length) {
        if (names.length !== ss.length || !ss.every((s) => isOwn(s.name.sheet) && s.name.g.r1 === first.r1 - 1 && s.name.g.r2 === first.r1 - 1 && s.name.g.c1 === s.val.g.c1 && s.name.g.c2 === s.val.g.c1)) continue;
        hasName = true;
      }
      const g = { r1: first.r1 - (hasName ? 1 : 0), c1: first.c1 - (hasCat ? 1 : 0), r2: first.r2, c2: first.c1 + ss.length - 1 };
      if (g.r1 < 0 || g.c1 < 0) continue;
      const kopCat = hasCat && !scatter;
      if (!byRows) return { range: O.rangeText(g), headerRow: hasName, headerCol: kopCat, byRows: false };
      return { range: O.rangeText({ r1: g.c1, c1: g.r1, r2: g.c2, c2: g.r2 }), headerRow: kopCat, headerCol: hasName, byRows: true };
    }
    return null;
  }

  function chartSpec(doc, isOwn) {
    const plot = doc.find('plotArea');
    if (!plot) return null;
    const groups = plot.children().filter((n) => CHART_IN[n.local]);
    if (groups.length !== 1) return null;
    const grp = groups[0];
    let type = CHART_IN[grp.local];
    if (type === 'column' && grp.child('barDir') && grp.child('barDir').attr('val') === 'bar') type = 'bar';
    const scatter = type === 'scatter';
    let sers = grp.children('ser');
    if (type === 'pie' || type === 'donut') sers = sers.slice(0, 1);
    const refOf = (n) => {
      const f = n && n.find('f');
      return f ? sheetRangeIn(f.text()) : null;
    };
    const series = sers.map((s) => ({ val: refOf(s.child(scatter ? 'yVal' : 'val')), cat: refOf(s.child(scatter ? 'xVal' : 'cat')), name: refOf(s.child('tx')) }));
    const block = chartBlock(series, scatter, isOwn);
    if (!block) return null;
    const chart = doc.find('chart');
    const titleNode = chart && chart.child('title');
    const axes = plot.children().filter((n) => /Ax$/.test(n.local));
    const axisTitle = (ax) => (ax && ax.child('title') ? richText(ax.child('title')) : '');
    let xAxis = axes.find((n) => n.local === 'catAx' || n.local === 'dateAx');
    let yAxis = axes.find((n) => n.local === 'valAx');
    if (scatter) {
      const vals = axes.filter((n) => n.local === 'valAx');
      xAxis = vals.find((n) => /^[bt]$/.test(n.child('axPos') ? n.child('axPos').attr('val', '') : '')) || vals[0];
      yAxis = vals.find((n) => n !== xAxis);
    }
    const legend = chart && chart.child('legend');
    const pos = legend && legend.child('legendPos') ? legend.child('legendPos').attr('val', 'r') : 'r';
    const grouping = grp.child('grouping') ? grp.child('grouping').attr('val', '') : '';
    const labels = [grp.child('dLbls'), ...sers.map((s) => s.child('dLbls'))].some((d) => d && !isOn(d.child('delete') || { attr: () => '0' }) && d.child('showVal') && isOn(d.child('showVal')));
    /* Het kleurenpalet: herkend aan de kleur van de eerste reeks (of het eerste taartpunt). */
    let palette = 'pillar';
    const firstColor = sers[0] && sers[0].find('srgbClr') ? '#' + String(sers[0].find('srgbClr').attr('val', '')).toLowerCase() : '';
    if (CH && CH.PALETTES) for (const key in CH.PALETTES) if (CH.PALETTES[key][0] === firstColor) palette = key;
    return {
      type, ...block,
      title: titleNode ? richText(titleNode) : '', xTitle: axisTitle(xAxis), yTitle: axisTitle(yAxis),
      legend: !legend ? 'none' : pos === 'b' ? 'bottom' : pos === 't' ? 'top' : 'right',
      palette, stacked: /stacked/i.test(grouping), labels,
    };
  }

  let chartSeq = 0;
  async function readCharts(zip, part, sheet, isOwn, notes) {
    const rels = await relsOf(zip, part);
    const out = [];
    for (const rel of rels.filter((r) => /\/drawing$/.test(r.type) && !r.external)) {
      const text = await zip.text(rel.target);
      if (!text) continue;
      let doc;
      try {
        doc = X.parse(text);
      } catch (e) {
        continue;
      }
      const drels = await relsOf(zip, rel.target);
      const along = (sizes, def, index, off) => {
        let px = 0;
        for (let i = 0; i < Math.min(index, 20000); i++) px += +sizes[i] || def;
        return px + off / EMU;
      };
      const point = (n) => (n ? {
        x: along(sheet.colW, DEF_W, +(n.child('col') ? n.child('col').text() : 0) || 0, +(n.child('colOff') ? n.child('colOff').text() : 0) || 0),
        y: along(sheet.rowH, DEF_H, +(n.child('row') ? n.child('row').text() : 0) || 0, +(n.child('rowOff') ? n.child('rowOff').text() : 0) || 0),
      } : null);
      for (const anchor of doc.children()) {
        if (!/Anchor$/.test(anchor.local)) continue;
        const frame = anchor.find('graphicFrame');
        const link = frame && frame.find('chart');
        if (!link) {
          if (anchor.find('pic')) notes.images = (notes.images || 0) + 1;
          continue;
        }
        const target = (drels.find((r) => r.id === link.attr('id')) || {}).target;
        const chartText = target ? await zip.text(target) : null;
        let spec = null;
        try {
          spec = chartText ? chartSpec(X.parse(chartText), isOwn) : null;
        } catch (e) {
          spec = null;
        }
        if (!spec) {
          notes.charts = (notes.charts || 0) + 1;
          continue;
        }
        let from = point(anchor.child('from'));
        const ext = anchor.child('ext');
        let w = ext ? +ext.attr('cx', 0) / EMU : 0;
        let h = ext ? +ext.attr('cy', 0) / EMU : 0;
        if (anchor.local === 'absoluteAnchor' && anchor.child('pos')) from = { x: +anchor.child('pos').attr('x', 0) / EMU, y: +anchor.child('pos').attr('y', 0) / EMU };
        const to = point(anchor.child('to'));
        if (from && to) {
          w = to.x - from.x;
          h = to.y - from.y;
        }
        if (!from) from = { x: 0, y: 0 };
        out.push({
          id: 'x' + (++chartSeq).toString(36) + Math.random().toString(36).slice(2, 8), ...spec,
          x: Math.max(0, Math.round(from.x)), y: Math.max(0, Math.round(from.y)),
          w: clamp(Math.round(w) || 480, 200, 1600), h: clamp(Math.round(h) || 300, 140, 1200),
        });
      }
    }
    return out;
  }

  /* ====================== Lezen: één blad ====================== */
  const blankSheet = (name) => ({
    name, cells: {}, colW: {}, rowH: {}, rows: 100, cols: 26,
    merges: [], freeze: { rows: 0, cols: 0 }, cf: [], valid: [], filter: null, charts: [],
  });
  const isoSerial = (text) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?)?/.exec(String(text).trim());
    if (!m) return null;
    return F.toSerial(+m[1], +m[2], +m[3]) + (m[4] ? (+m[4] * 3600 + +m[5] * 60 + +(m[6] || 0)) / 86400 : 0);
  };
  /* Zet de notatie uit het bestand op een cel met een formule. */
  function applyLook(s, look) {
    if (!look || !look.fmt || look.fmt === 'text' || look.long) {
      if (look && !look.fmt && look.dec != null) s.dec = look.dec;
      return;
    }
    s.fmt = look.fmt;
    if (look.dec != null && (look.fmt === 'percent' || ((look.fmt === 'number' || look.fmt === 'currency') && look.dec !== 2))) s.dec = look.dec;
  }

  async function readSheet(zip, part, name, env) {
    const sheet = blankSheet(name);
    const cached = new Map();
    const filters = [];
    const text = await zip.text(part);
    if (!text) return { sheet, cached, filters };
    const open = /<((?:\w+:)?)sheetData\b[^>]*?(\/?)>/.exec(text);
    let body = '';
    let head = text;
    if (open && !open[2]) {
      const endTag = '</' + open[1] + 'sheetData>';
      const end = text.lastIndexOf(endTag);
      if (end > open.index) {
        body = text.slice(open.index + open[0].length, end);
        head = text.slice(0, open.index) + text.slice(end + endTag.length);
      }
    }
    const notes = env.notes;
    const shared = new Map();
    let tall = false;
    let usedR = 0;
    let usedC = 0;
    const extent = scanCells(body, (r, a) => {
      tall = false;
      if (a.ht) {
        const px = Math.round((+a.ht * 4) / 3);
        if (px > DEF_H + 1) sheet.rowH[r] = clamp(px, DEF_H, 600);
        tall = px >= 30;
      }
    }, (r, c, a, inner) => {
      const st = env.styles.cell(a.s ? +a.s : 0);
      const t = a.t || 'n';
      let kind = null;
      let value = null;
      let formula = null;
      let rawFormula = '';
      let hadFormula = false;
      if (inner) {
        const vm = RE_V.exec(inner);
        const raw = vm ? vm[1] : null;
        if (t === 'inlineStr') {
          const im = RE_IS.exec(inner);
          value = im ? plainText(im[1]) : raw != null ? unescapeText(raw) : '';
          kind = 's';
        } else if (raw != null && raw !== '') {
          if (t === 's') {
            value = env.strings[+raw];
            kind = value == null ? null : 's';
          } else if (t === 'str') {
            value = unescapeText(raw);
            kind = 's';
          } else if (t === 'b') {
            value = raw.trim() === '1' || /^true$/i.test(raw.trim());
            kind = 'b';
          } else if (t === 'e') {
            value = unescapeText(raw).trim();
            kind = 'e';
          } else {
            value = t === 'd' ? isoSerial(raw) : parseFloat(raw);
            kind = value != null && Number.isFinite(value) ? 'n' : null;
            if (kind && env.date1904 && (st.look.fmt === 'date' || st.look.fmt === 'datetime')) value += 1462;
          }
        }
        if (kind === 's' && value === '') kind = null;
        const fm = inner.indexOf('f') >= 0 ? RE_FML.exec(inner) : null;
        if (fm) {
          const fa = attrsOf(fm[1]);
          const ftext = fm[2] ? X.decode(fm[2]).trim() : '';
          hadFormula = true;
          if (fa.t === 'shared' && fa.si != null) {
            if (ftext) {
              formula = formulaIn(ftext, env.fctx);
              rawFormula = ftext;
              shared.set(fa.si, { f: formula, r, c });
            } else {
              const base = shared.get(fa.si);
              if (base && base.f != null) {
                formula = F.shift('=' + base.f, r - base.r, c - base.c).slice(1);
                if (formula.indexOf('#VERW!') >= 0 && base.f.indexOf('#VERW!') < 0) formula = null;
              }
            }
          } else if (fa.t !== 'dataTable' && ftext) {
            formula = formulaIn(ftext, env.fctx);
            rawFormula = ftext;
          }
        }
      }
      let cell = null;
      let s = st.s ? cloneLook(st.s) : null;
      if (formula != null) {
        cell = { v: '=' + formula };
        if (st.look.fmt || st.look.dec != null) applyLook(s || (s = {}), st.look);
        if (kind) cached.set(F.addr(c, r), { kind, value, look: st.look });
      } else if (kind) {
        const inp = inputFor(kind, value, st.look);
        cell = { v: inp.v };
        if (inp.fmt || inp.dec != null) {
          s = s || {};
          if (inp.fmt) s.fmt = inp.fmt;
          if (inp.dec != null) s.dec = inp.dec;
        }
        if (hadFormula) notes.formulas = (notes.formulas || 0) + 1;
      } else if (hadFormula && rawFormula) {
        /* Niet te vertalen en geen uitkomst bewaard: toon de formule zoals ze was, zodat ze te herstellen is. */
        cell = { v: '=' + rawFormula };
        notes.broken = (notes.broken || 0) + 1;
      } else if (s) cell = {};
      if (!cell) return;
      if (s && tall && st.noVa && cell.v != null && !s.va) s.va = 'bottom';
      if (s && Object.keys(s).length) cell.s = s;
      if (cell.v == null && !cell.s) return;
      sheet.cells[F.addr(c, r)] = cell;
      if (cell.v != null) {
        if (r + 1 > usedR) usedR = r + 1;
        if (c + 1 > usedC) usedC = c + 1;
      }
    });
    if (extent.rows > MAX_ROWS) (notes.rowsCut = notes.rowsCut || []).push(name);
    if (extent.cols > MAX_COLS) (notes.colsCut = notes.colsCut || []).push(name);
    sheet.rows = clamp(Math.max(100, usedR + 20), 1, MAX_ROWS);
    sheet.cols = clamp(Math.max(26, usedC + 2), 1, MAX_COLS);

    let doc;
    try {
      doc = X.parse(head);
    } catch (e) {
      return { sheet, cached, filters };
    }
    for (const mc of doc.child('mergeCells') ? doc.child('mergeCells').children('mergeCell') : []) {
      const g = rangeIn(mc.attr('ref'));
      if (!g || (g.r1 === g.r2 && g.c1 === g.c2)) continue;
      sheet.merges.push({ r: g.r1, c: g.c1, rs: g.r2 - g.r1 + 1, cs: g.c2 - g.c1 + 1 });
      sheet.rows = Math.max(sheet.rows, g.r2 + 1);
      sheet.cols = Math.max(sheet.cols, g.c2 + 1);
    }
    sheet.merges = O.cleanMerges(sheet.merges, sheet.rows, sheet.cols);

    const fp = doc.child('sheetFormatPr');
    const defW = fp && fp.attr('defaultColWidth') ? Math.round(+fp.attr('defaultColWidth') * CHAR_W) : 0;
    if (defW >= 8 && Math.abs(defW - DEF_W) > 2) for (let c = 0; c < usedC; c++) sheet.colW[c] = clamp(defW, 20, 800);
    for (const col of doc.child('cols') ? doc.child('cols').children('col') : []) {
      const px = Math.round(+col.attr('width', 0) * CHAR_W);
      if (!(px >= 8) || /^(1|true)$/.test(col.attr('hidden', ''))) continue;
      const last = Math.min(+col.attr('max', 0), sheet.cols) - 1;
      for (let c = Math.max(0, +col.attr('min', 1) - 1); c <= last; c++) {
        if (Math.abs(px - DEF_W) <= 1) delete sheet.colW[c];
        else sheet.colW[c] = clamp(px, 20, 800);
      }
    }
    const pane = doc.path('sheetViews', 'sheetView', 'pane');
    if (pane && /frozen/i.test(pane.attr('state', ''))) {
      sheet.freeze = {
        rows: clamp(Math.round(+pane.attr('ySplit', 0)) || 0, 0, Math.min(20, sheet.rows - 1)),
        cols: clamp(Math.round(+pane.attr('xSplit', 0)) || 0, 0, Math.min(10, sheet.cols - 1)),
      };
    }
    sheet.cf = readConditional(doc, env.styles, env.theme, notes);
    sheet.valid = readValidation(doc, notes, env.pending);
    const af = doc.child('autoFilter');
    const fg = af && rangeIn(af.attr('ref'));
    if (fg && fg.r2 > fg.r1) {
      fg.r2 = Math.min(fg.r2, sheet.rows - 1);
      fg.c2 = Math.min(fg.c2, sheet.cols - 1);
      sheet.filter = { range: O.rangeText(fg), hide: {} };
      for (const fc of af.children('filterColumn')) {
        const list = fc.child('filters');
        if (!list) {
          notes.filters = (notes.filters || 0) + 1;
          continue;
        }
        const shown = new Set(list.children('filter').map((f) => String(f.attr('val', ''))));
        if (/^(1|true)$/.test(list.attr('blank', ''))) shown.add('');
        filters.push({ c: fg.c1 + (+fc.attr('colId', 0) || 0), shown });
      }
    }
    sheet.charts = await readCharts(zip, part, sheet, env.isOwn, notes);
    return { sheet, cached, filters };
  }

  /* ====================== Lezen: narekenen ======================
     Een formule die Pillar wel kan lezen maar niet kan uitrekenen (een argument dat Pillar niet kent, een
     matrixformule) zou een foutcode tonen waar in Excel een uitkomst stond. Zulke cellen krijgen de uitkomst
     uit het bestand. Cellen die alleen fout gaan omdat een andere cel fout gaat, houden hun formule.
     cached = per blad een Map van celadres → { kind, value, look }. */
  function settle(book, cached, notes) {
    const sheetIndex = (name) => book.sheets.findIndex((s) => s.name.toLowerCase() === String(name).toLowerCase());
    for (let round = 0; round < 6; round++) {
      const calc = O.calc(book);
      const bad = [];
      cached.forEach((map, si) => {
        for (const [a, cv] of map) {
          if (cv.kind === 'e') continue;
          const p = F.parseAddr(a);
          if (calc.value(si, p.r, p.c) instanceof F.FError) bad.push({ si, a, r: p.r, c: p.c });
        }
      });
      if (!bad.length) return;
      let roots = bad;
      if (round < 5 && bad.length <= 3000) {
        const bySheet = new Map();
        for (const b of bad) (bySheet.get(b.si) || bySheet.set(b.si, []).get(b.si)).push(b);
        const leans = (b) => {
          let toks;
          try {
            toks = F.tokenize(String(book.sheets[b.si].cells[b.a].v).slice(1));
          } catch (e) {
            return false;
          }
          for (let k = 0; k < toks.length; k++) {
            const t = toks[k];
            if (t.t !== 'ref' && t.t !== 'colrange') continue;
            const si = k > 0 && toks[k - 1].t === 'sheet' ? sheetIndex(toks[k - 1].v) : b.si;
            let g;
            if (t.t === 'colrange') g = { r1: 0, r2: Infinity, c1: Math.min(t.c1, t.c2), c2: Math.max(t.c1, t.c2) };
            else {
              const u = toks[k + 1] && toks[k + 1].t === 'op' && toks[k + 1].v === ':' && toks[k + 2] && toks[k + 2].t === 'ref' ? toks[k + 2] : t;
              g = { r1: Math.min(t.r, u.r), r2: Math.max(t.r, u.r), c1: Math.min(t.c, u.c), c2: Math.max(t.c, u.c) };
              if (u !== t) k += 2;
            }
            if ((bySheet.get(si) || []).some((x) => x !== b && O.inRange(g, x.r, x.c))) return true;
          }
          return false;
        };
        roots = bad.filter((b) => !leans(b));
        if (!roots.length) roots = bad;
      }
      for (const b of roots) {
        const cv = cached[b.si].get(b.a);
        const cell = book.sheets[b.si].cells[b.a];
        const inp = inputFor(cv.kind, cv.value, cv.look);
        cell.v = inp.v;
        if (cell.s) {
          delete cell.s.fmt;
          delete cell.s.dec;
        }
        if (inp.fmt || inp.dec != null) {
          cell.s = cell.s || {};
          if (inp.fmt) cell.s.fmt = inp.fmt;
          if (inp.dec != null) cell.s.dec = inp.dec;
        }
        if (cell.s && !Object.keys(cell.s).length) delete cell.s;
        cached[b.si].delete(b.a);
        notes.formulas = (notes.formulas || 0) + 1;
      }
    }
  }

  /* Wat er bij het inlezen niet is meegekomen, in gewone zinnen. */
  function describeNotes(n) {
    const out = [];
    const many = (count, one, more) => (count === 1 ? one : more.replace('%', count));
    if (n.rowsCut) out.push('meer dan ' + MAX_ROWS + ' rijen in ' + n.rowsCut.map((x) => '“' + x + '”').join(', ') + ': de rest is weggelaten');
    if (n.colsCut) out.push('meer dan ' + MAX_COLS + ' kolommen in ' + n.colsCut.map((x) => '“' + x + '”').join(', ') + ': de rest is weggelaten');
    if (n.formulas) out.push(many(n.formulas, 'één formule die Pillar niet kent is vervangen door haar uitkomst', '% formules die Pillar niet kent zijn vervangen door hun uitkomst'));
    if (n.broken) out.push(many(n.broken, 'één formule kent Pillar niet', '% formules kent Pillar niet'));
    if (n.hidden) out.push(many(n.hidden, 'één verborgen blad is zichtbaar gemaakt', '% verborgen bladen zijn zichtbaar gemaakt'));
    if (n.skipped) out.push(many(n.skipped, 'één grafiekblad is overgeslagen', '% grafiekbladen zijn overgeslagen'));
    if (n.charts) out.push(many(n.charts, 'één grafiek kon niet worden overgenomen', '% grafieken konden niet worden overgenomen'));
    if (n.images) out.push(many(n.images, 'één afbeelding is weggelaten', '% afbeeldingen zijn weggelaten'));
    if (n.cf) out.push(many(n.cf, 'één regel voor voorwaardelijke opmaak is weggelaten', '% regels voor voorwaardelijke opmaak zijn weggelaten'));
    if (n.valid) out.push(many(n.valid, 'één validatieregel is weggelaten', '% validatieregels zijn weggelaten'));
    if (n.filters) out.push(many(n.filters, 'één filtervoorwaarde is niet toegepast', '% filtervoorwaarden zijn niet toegepast'));
    return out;
  }

  /* Vult lijsten van validatieregels die op een ander blad stonden en zet de filters. */
  function finish(book, pending, filterLists) {
    if (!pending.length && !filterLists.some((l) => l.length)) return;
    const calc = O.calc(book);
    for (const p of pending) {
      const si = book.sheets.findIndex((s) => s.name === p.sheetName);
      if (si < 0) continue;
      const seen = new Set();
      for (let r = p.g.r1; r <= p.g.r2 && seen.size < 500; r++) {
        for (let c = p.g.c1; c <= p.g.c2; c++) {
          const t = calc.text(si, r, c);
          if (t !== '') seen.add(t);
        }
      }
      p.rule.list = [...seen];
    }
    filterLists.forEach((list, si) => {
      const sheet = book.sheets[si];
      const g = sheet.filter && O.parseRange(sheet.filter.range);
      if (!g) return;
      for (const f of list) {
        if (f.c < g.c1 || f.c > g.c2) continue;
        const hide = new Set();
        for (let r = g.r1 + 1; r <= g.r2; r++) {
          const t = calc.text(si, r, f.c);
          if (!f.shown.has(t)) hide.add(t);
        }
        if (hide.size) sheet.filter.hide[f.c] = [...hide];
      }
    });
  }

  /* ====================== Lezen: de werkmap ====================== */
  const isOle = (b) => b.length > 8 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
  function hasWide(bytes, word) {
    const n = word.length;
    outer: for (let i = 0; i + n * 2 <= bytes.length; i++) {
      if (bytes[i] !== word.charCodeAt(0) || bytes[i + 1] !== 0) continue;
      for (let k = 1; k < n; k++) if (bytes[i + k * 2] !== word.charCodeAt(k) || bytes[i + k * 2 + 1] !== 0) continue outer;
      return true;
    }
    return false;
  }
  const NOT_XLSX = 'dit is geen geldige Excel-werkmap (.xlsx)';

  /* Leest een .xlsx en geeft { data, notes }: data is het bestand voor Pillar Sheets, notes de lijst met wat
     niet is meegekomen. */
  async function readBook(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (isOle(bytes)) {
      if (hasWide(bytes, 'EncryptedPackage')) throw new Error('deze werkmap is met een wachtwoord beveiligd; sla haar eerst op zonder wachtwoord');
      throw new Error('dit is een oud Excel-bestand (.xls) en geen .xlsx');
    }
    let zip;
    try {
      zip = await Z.read(bytes);
    } catch (e) {
      throw new Error(/wachtwoord|te groot/.test(e.message) ? lower(e.message) : NOT_XLSX);
    }
    const rootRels = await relsOf(zip, '');
    let wbPart = (rootRels.find((r) => /\/officeDocument$/.test(r.type)) || {}).target || 'xl/workbook.xml';
    if (!zip.has(wbPart)) wbPart = 'xl/workbook.xml';
    if (!zip.has(wbPart)) {
      if (zip.has('word/document.xml')) throw new Error('dit is een Word-document en geen Excel-werkmap');
      if (zip.has('ppt/presentation.xml')) throw new Error('dit is een PowerPoint-presentatie en geen Excel-werkmap');
      if (zip.has('content.xml')) {
        /* Een OpenDocument-spreadsheet met de verkeerde naam: die leest de andere omzetter. */
        const mime = zip.has('mimetype') ? await zip.text('mimetype') : '';
        const ods = NODE ? require('./fmt-ods.js') : root.PillarFmtOds;
        if (/spreadsheet/.test(mime) && ods) return ods.readBook(bytes);
        throw new Error('dit is een OpenDocument-bestand en geen Excel-werkmap');
      }
      throw new Error(NOT_XLSX);
    }
    let wb;
    try {
      wb = X.parse(await zip.text(wbPart));
    } catch (e) {
      throw new Error('de werkmap is beschadigd en kan niet worden gelezen');
    }
    const wbRels = await relsOf(zip, wbPart);
    const relOf = (id) => wbRels.find((r) => r.id === id) || null;
    const partOf = (suffix) => (wbRels.find((r) => r.type.endsWith(suffix) && !r.external) || {}).target || null;
    const notes = {};
    const all = (wb.child('sheets') ? wb.child('sheets').children('sheet') : []).map((n) => {
      const rel = relOf(n.attr('r:id') || n.attr('id'));
      return { name: n.attr('name', ''), hidden: /hidden/i.test(n.attr('state', '')), rel };
    });
    const kept = all.filter((e) => e.rel && /\/worksheet$/.test(e.rel.type) && zip.has(e.rel.target));
    notes.skipped = all.length - kept.length;
    notes.hidden = kept.filter((e) => e.hidden).length;
    if (!kept.length) throw new Error('deze werkmap bevat geen werkbladen');
    const names = sheetNames(kept.map((e) => e.name));
    const nameMap = new Map(kept.map((e, i) => [e.name.toLowerCase(), names[i]]));

    const globals = new Map();
    const locals = new Map();
    for (const d of wb.child('definedNames') ? wb.child('definedNames').children('definedName') : []) {
      const name = d.attr('name', '');
      if (!name || /^_xlnm\./i.test(name)) continue;
      const local = d.attr('localSheetId');
      if (local == null) globals.set(name.toUpperCase(), d.text());
      else locals.set(local + ':' + name.toUpperCase(), d.text());
    }
    const theme = readTheme(partOf('/theme') ? await zip.text(partOf('/theme')) : null);
    let styles;
    try {
      styles = readStyles(partOf('/styles') ? await zip.text(partOf('/styles')) : null, theme);
    } catch (e) {
      styles = readStyles(null, theme);
    }
    const strings = readSharedStrings(partOf('/sharedStrings') ? await zip.text(partOf('/sharedStrings')) : null);
    const pr = wb.child('workbookPr');
    const date1904 = !!pr && /^(1|true)$/.test(pr.attr('date1904', ''));

    const book = { sheets: [], active: 0 };
    const cached = [];
    const filterLists = [];
    const pending = [];
    for (let i = 0; i < kept.length; i++) {
      const allIndex = all.indexOf(kept[i]);
      const mark = pending.length;
      const res = await readSheet(zip, kept[i].rel.target, names[i], {
        styles, strings, theme, date1904, notes, pending,
        isOwn: (sheet) => sheet == null || nameMap.get(String(sheet).toLowerCase()) === names[i],
        fctx: {
          sheet: (n) => nameMap.get(String(n).toLowerCase()) || null,
          name: (n) => {
            const key = String(n).toUpperCase();
            return locals.has(allIndex + ':' + key) ? locals.get(allIndex + ':' + key) : globals.has(key) ? globals.get(key) : null;
          },
        },
      });
      for (let k = mark; k < pending.length; k++) pending[k].sheetName = nameMap.get(String(pending[k].sheet).toLowerCase());
      book.sheets.push(res.sheet);
      cached.push(res.cached);
      filterLists.push(res.filters);
    }
    const view = wb.path('bookViews', 'workbookView');
    const activeAll = view ? +view.attr('activeTab', 0) || 0 : 0;
    book.active = Math.max(0, kept.indexOf(all[activeAll]));
    settle(book, cached, notes);
    finish(book, pending, filterLists);
    return { data: book, notes: describeNotes(notes) };
  }

  async function read(bytes, info) {
    const res = await readBook(bytes);
    if (info) info.notes = res.notes;
    return res.data;
  }

  /* ====================== Schrijven: opmaak ====================== */
  const NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const NS_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const NS_CHART = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
  const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const NS_XDR = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
  const CT = 'application/vnd.openxmlformats-officedocument.';
  const BUILTIN_ID = { General: 0, 0: 1, '0.00': 2, '#,##0': 3, '#,##0.00': 4, '0%': 9, '0.00%': 10, '@': 49 };
  const e = X.esc;
  const q = X.attr;

  function borderStyle(b) {
    const w = clamp(b.w | 0 || 1, 1, 3);
    if (b.st === 'double') return 'double';
    if (b.st === 'dotted') return 'dotted';
    if (b.st === 'dashed') return w > 1 ? 'mediumDashed' : 'dashed';
    return w === 1 ? 'thin' : w === 2 ? 'medium' : 'thick';
  }

  /* Verzamelt lettertypen, vullingen, randen en notaties en geeft elke combinatie één nummer. */
  function styleBook() {
    const table = () => {
      const map = new Map();
      const list = [];
      return { list, id: (xml) => (map.has(xml) ? map.get(xml) : (map.set(xml, list.length), list.push(xml) - 1)) };
    };
    const fonts = table();
    const fills = table();
    const borders = table();
    const xfs = table();
    const dxfs = table();
    const numFmts = new Map();
    const fontXml = (s) =>
      '<font>' + (s.b ? '<b/>' : '') + (s.i ? '<i/>' : '') + (s.u ? '<u/>' : '') + '<sz val="' + clamp(+s.fs || 11, 1, 409) + '"/>' +
      '<color rgb="' + argb(isHex(s.c) ? s.c : '#000000') + '"/><name val="Calibri"/><family val="2"/></font>';
    const numFmtId = (code) => {
      if (Object.prototype.hasOwnProperty.call(BUILTIN_ID, code)) return BUILTIN_ID[code];
      if (!numFmts.has(code)) numFmts.set(code, 164 + numFmts.size);
      return numFmts.get(code);
    };
    fonts.id(fontXml({}));
    fills.id('<fill><patternFill patternType="none"/></fill>');
    fills.id('<fill><patternFill patternType="gray125"/></fill>');
    borders.id('<border><left/><right/><top/><bottom/><diagonal/></border>');
    const xfXml = (num, font, fill, border, al, va, wrap) =>
      '<xf numFmtId="' + num + '" fontId="' + font + '" fillId="' + fill + '" borderId="' + border + '" xfId="0"' +
      (num ? ' applyNumberFormat="1"' : '') + (font ? ' applyFont="1"' : '') + (fill ? ' applyFill="1"' : '') + (border ? ' applyBorder="1"' : '') +
      ' applyAlignment="1"><alignment' + (al ? ' horizontal="' + al + '"' : '') + ' vertical="' + va + '"' + (wrap ? ' wrapText="1"' : '') + '/></xf>';
    xfs.id(xfXml(0, 0, 0, 0, null, 'center', false));
    const cache = new Map();
    function id(s, fmt, value) {
      s = s || {};
      const code = formatCode(fmt, s.dec == null ? null : clamp(s.dec | 0, 0, 15), value);
      const key = code + '\u0001' + (s.b ? 1 : 0) + (s.i ? 1 : 0) + (s.u ? 1 : 0) + (s.wrap ? 1 : 0) + '|' + (s.fs || '') + '|' + (s.c || '') + '|' + (s.bg || '') + '|' + (s.al || '') + '|' + (s.va || '') + '|' + (s.bd ? JSON.stringify(s.bd) : '');
      if (cache.has(key)) return cache.get(key);
      const font = fonts.id(fontXml(s));
      const fill = isHex(s.bg) ? fills.id('<fill><patternFill patternType="solid"><fgColor rgb="' + argb(s.bg) + '"/><bgColor indexed="64"/></patternFill></fill>') : 0;
      let border = 0;
      if (s.bd && typeof s.bd === 'object') {
        const side = (name, b) => (b && typeof b === 'object' ? '<' + name + ' style="' + borderStyle(b) + '"><color rgb="' + argb(isHex(b.c) ? b.c : '#000000') + '"/></' + name + '>' : '<' + name + '/>');
        border = borders.id('<border>' + side('left', s.bd.l) + side('right', s.bd.r) + side('top', s.bd.t) + side('bottom', s.bd.b) + '<diagonal/></border>');
      }
      const al = s.al === 'left' || s.al === 'center' || s.al === 'right' ? s.al : null;
      const out = xfs.id(xfXml(numFmtId(code), font, fill, border, al, s.va === 'top' ? 'top' : s.va === 'bottom' ? 'bottom' : 'center', !!s.wrap));
      cache.set(key, out);
      return out;
    }
    function dxf(s) {
      s = s || {};
      const font = s.b || s.i || s.u || isHex(s.c) ? '<font>' + (s.b ? '<b/>' : '') + (s.i ? '<i/>' : '') + (s.u ? '<u/>' : '') + (isHex(s.c) ? '<color rgb="' + argb(s.c) + '"/>' : '') + '</font>' : '';
      const fill = isHex(s.bg) ? '<fill><patternFill patternType="solid"><fgColor rgb="' + argb(s.bg) + '"/><bgColor rgb="' + argb(s.bg) + '"/></patternFill></fill>' : '';
      return dxfs.id('<dxf>' + font + fill + '</dxf>');
    }
    function xml() {
      const part = (name, t) => '<' + name + ' count="' + t.list.length + '">' + t.list.join('') + '</' + name + '>';
      return X.DECL + '<styleSheet xmlns="' + NS_MAIN + '">' +
        (numFmts.size ? '<numFmts count="' + numFmts.size + '">' + [...numFmts].map(([code, n]) => '<numFmt numFmtId="' + n + '" formatCode="' + q(code) + '"/>').join('') + '</numFmts>' : '') +
        part('fonts', fonts) + part('fills', fills) + part('borders', borders) +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        part('cellXfs', xfs) +
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
        (dxfs.list.length ? part('dxfs', dxfs) : '<dxfs count="0"/>') +
        '</styleSheet>';
    }
    return { id, dxf, xml };
  }

  /* ====================== Schrijven: grafieken ====================== */
  const PALETTE = ['#0e8f7e', '#2b7fd9', '#e8a80c', '#c8325e', '#5b4bdb', '#e0562f', '#5d7c1d', '#9c3fc4'];
  const absRange = (g) => '$' + F.colName(g.c1) + '$' + (g.r1 + 1) + (g.r1 !== g.r2 || g.c1 !== g.c2 ? ':$' + F.colName(g.c2) + '$' + (g.r2 + 1) : '');

  /* Welke cellen bij welke reeks horen, zoals PillarChart.extract ze uit het blok haalt.
     Geeft { series: [{ val, name, label }], cat } met bereiken, of null. */
  function chartLayout(spec) {
    const g = O.parseRange(spec.range);
    if (!g) return null;
    const by = !!spec.byRows;
    const flip = (x) => (by ? { r1: x.c1, c1: x.r1, r2: x.c2, c2: x.r2 } : x);
    const G = flip(g);
    const hasName = by ? !!spec.headerCol : !!spec.headerRow;
    const hasCat = spec.type === 'scatter' || (by ? !!spec.headerRow : !!spec.headerCol);
    const r0 = G.r1 + (hasName ? 1 : 0);
    const c0 = G.c1 + (hasCat ? 1 : 0);
    if (r0 > G.r2 || c0 > G.c2) return null;
    const series = [];
    for (let c = c0; c <= G.c2 && series.length < 255; c++) {
      series.push({
        val: flip({ r1: r0, c1: c, r2: G.r2, c2: c }),
        name: hasName ? flip({ r1: G.r1, c1: c, r2: G.r1, c2: c }) : null,
        label: 'Reeks ' + (c - c0 + 1),
      });
    }
    return { series, cat: hasCat ? flip({ r1: r0, c1: G.c1, r2: G.r2, c2: G.c1 }) : null };
  }

  function chartXml(spec, sheetName, si, calc) {
    const lay = chartLayout(spec);
    if (!lay) return null;
    const type = CH && CH.TYPES && !CH.TYPES[spec.type] ? 'column' : spec.type || 'column';
    const round = type === 'pie' || type === 'donut';
    const scatter = type === 'scatter';
    const colors = ((CH && CH.PALETTES && CH.PALETTES[spec.palette]) || PALETTE).map((c) => c.replace('#', '').toUpperCase());
    const colorAt = (i) => colors[i % colors.length];
    const fill = (hex) => '<a:solidFill><a:srgbClr val="' + hex + '"/></a:solidFill>';
    const ref = (g) => sheetRef(sheetName) + '!' + absRange(g);
    const cellsOf = (g) => {
      const out = [];
      for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) out.push([r, c]);
      return out;
    };
    const numRef = (g) => {
      const pts = cellsOf(g).map(([r, c], i) => {
        const v = calc.value(si, r, c);
        return typeof v === 'number' && Number.isFinite(v) ? '<c:pt idx="' + i + '"><c:v>' + v + '</c:v></c:pt>' : '';
      });
      return '<c:numRef><c:f>' + e(ref(g)) + '</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="' + pts.length + '"/>' + pts.join('') + '</c:numCache></c:numRef>';
    };
    const strRef = (g) => {
      const pts = cellsOf(g).map(([r, c], i) => '<c:pt idx="' + i + '"><c:v>' + e(calc.text(si, r, c)) + '</c:v></c:pt>');
      return '<c:strRef><c:f>' + e(ref(g)) + '</c:f><c:strCache><c:ptCount val="' + pts.length + '"/>' + pts.join('') + '</c:strCache></c:strRef>';
    };
    const allNumbers = (g) => cellsOf(g).every(([r, c]) => typeof calc.value(si, r, c) === 'number');
    const para = (text, size) =>
      '<a:p><a:pPr><a:defRPr sz="' + size + '" b="0"/></a:pPr><a:r><a:rPr lang="nl-NL" sz="' + size + '" b="0"/><a:t>' + e(text) + '</a:t></a:r></a:p>';
    const title = (text, size, rot) =>
      '<c:title><c:tx><c:rich><a:bodyPr' + (rot ? ' rot="-5400000" vert="horz"' : '') + '/><a:lstStyle/>' + para(text, size) + '</c:rich></c:tx><c:overlay val="0"/></c:title>';
    const dLbls = spec.labels ? '<c:dLbls><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>' : '';
    const list = round ? lay.series.slice(0, 1) : lay.series;
    const count = lay.series[0].val.r2 - lay.series[0].val.r1 + 1 + (lay.series[0].val.c2 - lay.series[0].val.c1);
    const sers = list.map((s, i) => {
      const hex = colorAt(i);
      const tx = s.name ? '<c:tx>' + strRef(s.name) + '</c:tx>' : '<c:tx><c:v>' + e(s.label) + '</c:v></c:tx>';
      const head = '<c:ser><c:idx val="' + i + '"/><c:order val="' + i + '"/>' + tx;
      const cat = lay.cat ? '<c:cat>' + (allNumbers(lay.cat) ? numRef(lay.cat) : strRef(lay.cat)) + '</c:cat>' : '';
      const val = '<c:val>' + numRef(s.val) + '</c:val>';
      if (scatter) {
        return head + '<c:spPr><a:ln w="19050"><a:noFill/></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="7"/><c:spPr>' + fill(hex) + '<a:ln w="9525"><a:noFill/></a:ln></c:spPr></c:marker>' +
          '<c:xVal>' + numRef(lay.cat) + '</c:xVal><c:yVal>' + numRef(s.val) + '</c:yVal><c:smooth val="0"/></c:ser>';
      }
      if (round) {
        let pts = '';
        for (let k = 0; k < count; k++) pts += '<c:dPt><c:idx val="' + k + '"/><c:bubble3D val="0"/><c:spPr>' + fill(colorAt(k)) + '<a:ln w="19050">' + fill('FFFFFF') + '</a:ln></c:spPr></c:dPt>';
        return head + pts + cat + val + '</c:ser>';
      }
      if (type === 'line') {
        return head + '<c:spPr><a:ln w="28575" cap="rnd">' + fill(hex) + '<a:round/></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="5"/><c:spPr>' + fill(hex) + '<a:ln w="9525">' + fill(hex) + '</a:ln></c:spPr></c:marker>' +
          cat + val + '<c:smooth val="0"/></c:ser>';
      }
      if (type === 'area') return head + '<c:spPr>' + fill(hex) + '</c:spPr>' + cat + val + '</c:ser>';
      return head + '<c:spPr>' + fill(hex) + '</c:spPr><c:invertIfNegative val="0"/>' + cat + val + '</c:ser>';
    }).join('');
    const ids = '<c:axId val="111111111"/><c:axId val="222222222"/>';
    const stacked = !!spec.stacked && !round && !scatter;
    let group;
    if (type === 'pie') group = '<c:pieChart><c:varyColors val="1"/>' + sers + dLbls + '<c:firstSliceAng val="0"/></c:pieChart>';
    else if (type === 'donut') group = '<c:doughnutChart><c:varyColors val="1"/>' + sers + dLbls + '<c:firstSliceAng val="0"/><c:holeSize val="55"/></c:doughnutChart>';
    else if (scatter) group = '<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>' + sers + dLbls + ids + '</c:scatterChart>';
    else if (type === 'line') group = '<c:lineChart><c:grouping val="' + (stacked ? 'stacked' : 'standard') + '"/><c:varyColors val="0"/>' + sers + dLbls + '<c:marker val="1"/>' + ids + '</c:lineChart>';
    else if (type === 'area') group = '<c:areaChart><c:grouping val="' + (stacked ? 'stacked' : 'standard') + '"/><c:varyColors val="0"/>' + sers + dLbls + ids + '</c:areaChart>';
    else group = '<c:barChart><c:barDir val="' + (type === 'bar' ? 'bar' : 'col') + '"/><c:grouping val="' + (stacked ? 'stacked' : 'clustered') + '"/><c:varyColors val="0"/>' + sers + dLbls + '<c:gapWidth val="60"/>' + (stacked ? '<c:overlap val="100"/>' : '') + ids + '</c:barChart>';

    let axes = '';
    if (!round) {
      const horizontal = type === 'bar';
      const line = '<c:spPr><a:ln w="9525">' + fill('A9A59A') + '</a:ln></c:spPr>';
      const grid = '<c:majorGridlines><c:spPr><a:ln w="9525">' + fill('E6E3DB') + '</a:ln></c:spPr></c:majorGridlines>';
      const ticks = '<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>';
      const xT = spec.xTitle ? title(spec.xTitle, 1000, horizontal) : '';
      const yT = spec.yTitle ? title(spec.yTitle, 1000, !horizontal) : '';
      const valAx = (id, cross, pos, t, crosses, between) =>
        '<c:valAx><c:axId val="' + id + '"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="' + pos + '"/>' + grid + t +
        '<c:numFmt formatCode="General" sourceLinked="0"/>' + ticks + line + '<c:crossAx val="' + cross + '"/><c:crosses val="' + crosses + '"/><c:crossBetween val="' + between + '"/></c:valAx>';
      if (scatter) axes = valAx('111111111', '222222222', 'b', xT, 'autoZero', 'midCat') + valAx('222222222', '111111111', 'l', yT, 'autoZero', 'midCat');
      else {
        axes = '<c:catAx><c:axId val="111111111"/><c:scaling><c:orientation val="' + (horizontal ? 'maxMin' : 'minMax') + '"/></c:scaling><c:delete val="0"/><c:axPos val="' + (horizontal ? 'l' : 'b') + '"/>' + xT +
          '<c:numFmt formatCode="General" sourceLinked="1"/>' + ticks + line + '<c:crossAx val="222222222"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>' +
          valAx('222222222', '111111111', horizontal ? 'b' : 'l', yT, horizontal ? 'max' : 'autoZero', type === 'area' ? 'midCat' : 'between');
      }
    }
    let legend = spec.legend || 'auto';
    if (legend === 'auto') legend = round ? 'right' : lay.series.length > 1 ? 'bottom' : 'none';
    const legendXml = legend === 'none' ? '' : '<c:legend><c:legendPos val="' + (legend === 'bottom' ? 'b' : legend === 'top' ? 't' : 'r') + '"/><c:overlay val="0"/></c:legend>';
    return X.DECL + '<c:chartSpace xmlns:c="' + NS_CHART + '" xmlns:a="' + NS_A + '" xmlns:r="' + NS_R + '"><c:roundedCorners val="0"/><c:chart>' +
      (spec.title ? title(spec.title, 1400, false) : '') + '<c:autoTitleDeleted val="' + (spec.title ? 0 : 1) + '"/>' +
      '<c:plotArea><c:layout/>' + group + axes + '</c:plotArea>' + legendXml + '<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>' +
      '<c:spPr>' + fill('FFFFFF') + '<a:ln w="9525">' + fill('DCD8CD') + '</a:ln></c:spPr></c:chartSpace>';
  }

  /* ====================== Schrijven: één blad ====================== */
  const CF_OP_OUT = { gt: 'greaterThan', ge: 'greaterThanOrEqual', lt: 'lessThan', le: 'lessThanOrEqual', eq: 'equal', ne: 'notEqual', between: 'between', notBetween: 'notBetween' };
  const fstr = (s) => '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"';
  /* De invoer van een regel (zoals in Pillar getypt) → een waarde in een Excel-formule. */
  function literalOut(raw) {
    const v = raw == null || raw === '' ? null : F.parseLiteral(String(raw)).v;
    if (v == null) return '""';
    if (typeof v === 'number') return String(v);
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
    return fstr(v);
  }
  const numOut = (x) => {
    const n = x == null || x === '' ? null : typeof x === 'number' ? x : F.parseNumber(String(x));
    return n == null || !Number.isFinite(n) ? null : n;
  };

  function conditionalXml(sheet, styles) {
    let out = '';
    let priority = 1;
    for (const rule of Array.isArray(sheet.cf) ? sheet.cf : []) {
      const g = rule && O.parseRange(rule.range);
      if (!g) continue;
      const a1 = F.addr(g.c1, g.r1);
      const p = ' priority="' + priority + '"';
      let body = null;
      if (rule.kind === 'scale') {
        const colors = [rule.min, rule.mid, rule.max].filter(isHex);
        if (colors.length < 2) continue;
        body = '<cfRule type="colorScale"' + p + '><colorScale><cfvo type="min"/>' + (colors.length === 3 ? '<cfvo type="percentile" val="50"/>' : '') + '<cfvo type="max"/>' +
          colors.map((c) => '<color rgb="' + argb(c) + '"/>').join('') + '</colorScale></cfRule>';
      } else if (rule.kind === 'bar') {
        body = '<cfRule type="dataBar"' + p + '><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="' + argb(isHex(rule.color) ? rule.color : '#5b9bd5') + '"/></dataBar></cfRule>';
      } else {
        const d = ' dxfId="' + styles.dxf(rule.s) + '"';
        const op = rule.op;
        const t = fstr(rule.v1);
        const rule1 = (type, extra, formula) => '<cfRule type="' + type + '"' + d + p + extra + '>' + (formula ? '<formula>' + e(formula) + '</formula>' : '') + '</cfRule>';
        if (CF_OP_OUT[op]) {
          const two = op === 'between' || op === 'notBetween';
          let f1 = literalOut(rule.v1);
          let f2 = two ? literalOut(rule.v2) : null;
          if (two && numOut(rule.v1) != null && numOut(rule.v2) != null && numOut(rule.v1) > numOut(rule.v2)) [f1, f2] = [f2, f1];
          body = '<cfRule type="cellIs"' + d + p + ' operator="' + CF_OP_OUT[op] + '"><formula>' + e(f1) + '</formula>' + (two ? '<formula>' + e(f2) + '</formula>' : '') + '</cfRule>';
        } else if (op === 'contains') body = rule1('containsText', ' operator="containsText" text="' + q(rule.v1) + '"', 'NOT(ISERROR(SEARCH(' + t + ',' + a1 + ')))');
        else if (op === 'notContains') body = rule1('notContainsText', ' operator="notContains" text="' + q(rule.v1) + '"', 'ISERROR(SEARCH(' + t + ',' + a1 + '))');
        else if (op === 'begins') body = rule1('beginsWith', ' operator="beginsWith" text="' + q(rule.v1) + '"', 'LEFT(' + a1 + ',LEN(' + t + '))=' + t);
        else if (op === 'ends') body = rule1('endsWith', ' operator="endsWith" text="' + q(rule.v1) + '"', 'RIGHT(' + a1 + ',LEN(' + t + '))=' + t);
        else if (op === 'blank') body = rule1('containsBlanks', '', 'LEN(TRIM(' + a1 + '))=0');
        else if (op === 'notBlank') body = rule1('notContainsBlanks', '', 'LEN(TRIM(' + a1 + '))>0');
        else if (op === 'dup') body = rule1('duplicateValues', '', null);
        else if (op === 'unique') body = rule1('uniqueValues', '', null);
        else if (op === 'top' || op === 'bottom') body = rule1('top10', (op === 'bottom' ? ' bottom="1"' : '') + ' rank="' + clamp(Math.trunc(numOut(rule.v1) || 10), 1, 1000) + '"', null);
        else if (op === 'above' || op === 'below') body = rule1('aboveAverage', op === 'below' ? ' aboveAverage="0"' : '', null);
        else continue;
      }
      out += '<conditionalFormatting sqref="' + O.rangeText(g) + '">' + body + '</conditionalFormatting>';
      priority++;
    }
    return out;
  }

  function validationXml(sheet) {
    const items = [];
    for (const rule of Array.isArray(sheet.valid) ? sheet.valid : []) {
      const g = rule && O.parseRange(rule.range);
      if (!g) continue;
      const head = ' allowBlank="1" showErrorMessage="1"' + (rule.strict ? '' : ' errorStyle="warning"') + ' sqref="' + O.rangeText(g) + '">';
      if (rule.type === 'list') {
        const src = rule.src && O.parseRange(rule.src);
        let f = null;
        if (src) f = absRange(src);
        else if (Array.isArray(rule.list) && rule.list.length) {
          const text = fstr(rule.list.map((x) => String(x).trim()).join(','));
          /* Excel staat in een getypte lijst hooguit 255 tekens toe en geen komma's binnen een keuze. */
          if (text.length <= 255 && !rule.list.some((x) => /,/.test(String(x)))) f = text;
        }
        if (f) items.push('<dataValidation type="list"' + head + '<formula1>' + e(f) + '</formula1></dataValidation>');
      } else if (rule.type === 'number' || rule.type === 'whole') {
        const min = numOut(rule.min);
        const max = numOut(rule.max);
        const type = rule.type === 'whole' ? 'whole' : 'decimal';
        if (min != null && max != null) items.push('<dataValidation type="' + type + '" operator="between"' + head + '<formula1>' + min + '</formula1><formula2>' + max + '</formula2></dataValidation>');
        else if (min != null) items.push('<dataValidation type="' + type + '" operator="greaterThanOrEqual"' + head + '<formula1>' + min + '</formula1></dataValidation>');
        else if (max != null) items.push('<dataValidation type="' + type + '" operator="lessThanOrEqual"' + head + '<formula1>' + max + '</formula1></dataValidation>');
        else items.push('<dataValidation type="' + type + '" operator="greaterThanOrEqual"' + head + '<formula1>-1E+300</formula1></dataValidation>');
      }
    }
    return items.length ? '<dataValidations count="' + items.length + '">' + items.join('') + '</dataValidations>' : '';
  }

  /* Waar een punt (px vanaf de linkerbovenhoek van A1) in het raster valt: [index, rest in px]. */
  function gridPos(px, sizes, def, limit) {
    let i = 0;
    let left = Math.max(0, +px || 0);
    for (; i < limit; i++) {
      const size = +sizes[i] > 0 ? +sizes[i] : def;
      if (left < size) break;
      left -= size;
    }
    return [i, Math.round(left)];
  }

  function sheetXml(sheet, si, env) {
    const { calc, styles, strings } = env;
    const cells = sheet.cells && typeof sheet.cells === 'object' ? sheet.cells : {};
    const rows = new Map();
    const rowOf = (r) => rows.get(r) || rows.set(r, []).get(r);
    let maxR = 0;
    let maxC = 0;
    for (const a in cells) {
      const p = F.parseAddr(a);
      const cell = cells[a];
      if (!p || !cell || typeof cell !== 'object' || p.r >= 1048576 || p.c >= 16384) continue;
      rowOf(p.r).push([p.c, a, cell]);
    }
    const rowH = sheet.rowH && typeof sheet.rowH === 'object' ? sheet.rowH : {};
    for (const k in rowH) if (+rowH[k] > DEF_H && +k >= 0 && +k < 1048576) rowOf(+k);
    const filterRange = sheet.filter && O.parseRange(sheet.filter.range);
    const hidden = filterRange ? O.filteredRows(sheet.filter, (r, c) => calc.text(si, r, c), { rows: sheet.rows || MAX_ROWS, cols: sheet.cols || MAX_COLS }) : new Set();
    for (const r of hidden) rowOf(r);

    let data = '';
    for (const r of [...rows.keys()].sort((x, y) => x - y)) {
      let line = '';
      for (const [c, a, cell] of rows.get(r).sort((x, y) => x[0] - y[0])) {
        const s = cell.s && typeof cell.s === 'object' ? cell.s : null;
        const raw = cell.v == null ? '' : String(cell.v);
        let value = raw === '' ? null : calc.value(si, r, c);
        let fmt = s ? s.fmt : undefined;
        const isFormula = raw.length > 1 && raw[0] === '=' && fmt !== 'text';
        if (!fmt && raw !== '' && !isFormula) fmt = F.parseLiteral(raw).fmt;
        if (typeof value === 'number' && !Number.isFinite(value)) value = new F.FError(F.E.NUM);
        const xf = s || fmt ? styles.id(s, fmt, value) : 0;
        const f = isFormula ? formulaOut(raw) : null;
        if (value == null && f == null) {
          if (xf) line += '<c r="' + a + '" s="' + xf + '"/>';
          continue;
        }
        let body;
        let t = '';
        if (value == null) body = '';
        else if (typeof value === 'number') body = '<v>' + (Object.is(value, -0) ? 0 : value) + '</v>';
        else if (typeof value === 'boolean') {
          t = ' t="b"';
          body = '<v>' + (value ? 1 : 0) + '</v>';
        } else if (value instanceof F.FError) {
          t = ' t="e"';
          body = '<v>' + e(errOut(value.code)) + '</v>';
        } else if (f != null) {
          t = ' t="str"';
          body = '<v>' + e(String(value)) + '</v>';
        } else {
          t = ' t="s"';
          body = '<v>' + strings.id(String(value)) + '</v>';
        }
        line += '<c r="' + a + '"' + (xf ? ' s="' + xf + '"' : '') + t + '>' + (f != null ? '<f>' + e(f) + '</f>' : '') + body + '</c>';
        if (r > maxR) maxR = r;
        if (c > maxC) maxC = c;
      }
      const h = +rowH[r] > DEF_H ? ' ht="' + Math.round(Math.min(+rowH[r], 545) * 75) / 100 + '" customHeight="1"' : '';
      const hide = hidden.has(r) ? ' hidden="1"' : '';
      if (line || h || hide) data += '<row r="' + (r + 1) + '"' + h + hide + '>' + line + '</row>';
    }

    const fz = sheet.freeze && typeof sheet.freeze === 'object' ? { rows: clamp(sheet.freeze.rows | 0, 0, 1000), cols: clamp(sheet.freeze.cols | 0, 0, 200) } : { rows: 0, cols: 0 };
    let view = '<sheetView workbookViewId="0"' + (env.active === si ? ' tabSelected="1"' : '');
    if (fz.rows || fz.cols) {
      const pane = fz.rows && fz.cols ? 'bottomRight' : fz.rows ? 'bottomLeft' : 'topRight';
      view += '><pane' + (fz.cols ? ' xSplit="' + fz.cols + '"' : '') + (fz.rows ? ' ySplit="' + fz.rows + '"' : '') + ' topLeftCell="' + F.addr(fz.cols, fz.rows) + '" activePane="' + pane + '" state="frozen"/>' +
        '<selection pane="' + pane + '"/></sheetView>';
    } else view += '/>';

    const colW = sheet.colW && typeof sheet.colW === 'object' ? sheet.colW : {};
    const widths = Object.keys(colW).map(Number).filter((c) => c >= 0 && c < 16384 && +colW[c] > 0 && Math.round(+colW[c]) !== DEF_W).sort((x, y) => x - y);
    const cols = widths.length ? '<cols>' + widths.map((c) => '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + Math.round((clamp(+colW[c], 1, 1785) / CHAR_W) * 10000) / 10000 + '" customWidth="1"/>').join('') + '</cols>' : '';

    let filter = '';
    if (filterRange && filterRange.r2 > filterRange.r1) {
      let colsXml = '';
      const hide = sheet.filter.hide && typeof sheet.filter.hide === 'object' ? sheet.filter.hide : {};
      for (const key of Object.keys(hide).map(Number).sort((x, y) => x - y)) {
        if (!(key >= filterRange.c1 && key <= filterRange.c2) || !Array.isArray(hide[key]) || !hide[key].length) continue;
        const gone = new Set(hide[key].map(String));
        const shown = new Set();
        for (let r = filterRange.r1 + 1; r <= Math.min(filterRange.r2, (sheet.rows || MAX_ROWS) - 1); r++) {
          const text = calc.text(si, r, key);
          if (!gone.has(text)) shown.add(text);
        }
        const blank = shown.delete('');
        colsXml += '<filterColumn colId="' + (key - filterRange.c1) + '"><filters' + (blank ? ' blank="1"' : '') + '>' + [...shown].map((x) => '<filter val="' + q(x) + '"/>').join('') + '</filters></filterColumn>';
      }
      filter = '<autoFilter ref="' + O.rangeText(filterRange) + '"' + (colsXml ? '>' + colsXml + '</autoFilter>' : '/>');
      env.names.push('<definedName name="_xlnm._FilterDatabase" localSheetId="' + si + '" hidden="1">' + e(sheetRef(sheet.name) + '!' + absRange(filterRange)) + '</definedName>');
    }

    const merges = O.cleanMerges(sheet.merges, 1048576, 16384);
    const mergeXml = merges.length ? '<mergeCells count="' + merges.length + '">' + merges.map((m) => '<mergeCell ref="' + O.rangeText(O.mergeRange(m)) + '"/>').join('') + '</mergeCells>' : '';

    /* Grafieken: één tekening per blad met per grafiek een eigen onderdeel. */
    let drawing = '';
    const anchors = [];
    const chartRels = [];
    for (const ch of Array.isArray(sheet.charts) ? sheet.charts : []) {
      const xml = ch && typeof ch === 'object' ? chartXml(ch, sheet.name, si, calc) : null;
      if (!xml) continue;
      const n = env.charts.push(xml);
      chartRels.push('<Relationship Id="rId' + (chartRels.length + 1) + '" Type="' + NS_R + '/chart" Target="../charts/chart' + n + '.xml"/>');
      const [col, colOff] = gridPos(ch.x, colW, DEF_W, 16383);
      const [row, rowOff] = gridPos(ch.y, rowH, DEF_H, 1048575);
      anchors.push('<xdr:oneCellAnchor><xdr:from><xdr:col>' + col + '</xdr:col><xdr:colOff>' + colOff * EMU + '</xdr:colOff><xdr:row>' + row + '</xdr:row><xdr:rowOff>' + rowOff * EMU + '</xdr:rowOff></xdr:from>' +
        '<xdr:ext cx="' + clamp(Math.round(+ch.w || 480), 50, 4000) * EMU + '" cy="' + clamp(Math.round(+ch.h || 300), 50, 4000) * EMU + '"/>' +
        '<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="' + (anchors.length + 2) + '" name="Grafiek ' + (anchors.length + 1) + '"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>' +
        '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="' + NS_CHART + '"><c:chart xmlns:c="' + NS_CHART + '" xmlns:r="' + NS_R + '" r:id="rId' + chartRels.length + '"/></a:graphicData></a:graphic>' +
        '</xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>');
    }
    let rels = null;
    if (anchors.length) {
      const n = env.drawings.push({
        xml: X.DECL + '<xdr:wsDr xmlns:xdr="' + NS_XDR + '" xmlns:a="' + NS_A + '">' + anchors.join('') + '</xdr:wsDr>',
        rels: X.DECL + '<Relationships xmlns="' + NS_REL + '">' + chartRels.join('') + '</Relationships>',
      });
      drawing = '<drawing r:id="rId1"/>';
      rels = X.DECL + '<Relationships xmlns="' + NS_REL + '"><Relationship Id="rId1" Type="' + NS_R + '/drawing" Target="../drawings/drawing' + n + '.xml"/></Relationships>';
    }

    const xml = X.DECL + '<worksheet xmlns="' + NS_MAIN + '" xmlns:r="' + NS_R + '">' +
      '<dimension ref="A1' + (maxR || maxC ? ':' + F.addr(maxC, maxR) : '') + '"/>' +
      '<sheetViews>' + view + '</sheetViews>' +
      '<sheetFormatPr defaultColWidth="' + Math.round((DEF_W / CHAR_W) * 10000) / 10000 + '" defaultRowHeight="' + DEF_H * 0.75 + '" customHeight="1"/>' +
      cols + (data ? '<sheetData>' + data + '</sheetData>' : '<sheetData/>') + filter + mergeXml + conditionalXml(sheet, styles) + validationXml(sheet) +
      '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>' + drawing + '</worksheet>';
    return { xml, rels };
  }

  /* ====================== Schrijven: de werkmap ====================== */
  /* Namen van bladen zoals Excel ze toestaat: hooguit 31 tekens, zonder [ ] : * ? / \ en zonder dubbele. */
  function excelNames(sheets) {
    const used = new Set();
    return sheets.map((s, i) => {
      const base = String((s && s.name) || '').replace(/[[\]:*?/\\]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31) || 'Blad' + (i + 1);
      let name = base;
      for (let n = 2; used.has(name.toLowerCase()); n++) name = base.slice(0, 27) + ' ' + n;
      used.add(name.toLowerCase());
      return name;
    });
  }

  /* Een bestand van Pillar Sheets, klaar om weg te schrijven: geldige bladen met namen die Excel toestaat.
     Formules die naar een hernoemd blad wijzen, wijzen mee. */
  function prepare(data) {
    let sheets = data && Array.isArray(data.sheets) ? data.sheets.filter((s) => s && typeof s === 'object') : [];
    if (!sheets.length) sheets = [blankSheet('Blad1')];
    const names = excelNames(sheets);
    const renames = sheets.map((s, i) => [String(s.name || ''), names[i]]).filter(([a, b]) => a !== b && a !== '');
    sheets = sheets.map((s, i) => {
      if (s.name === names[i] && !renames.length) return s;
      const copy = { ...s, name: names[i] };
      if (renames.length && s.cells && typeof s.cells === 'object') {
        copy.cells = {};
        for (const a in s.cells) {
          const cell = s.cells[a];
          let v = cell && cell.v;
          if (typeof v === 'string' && v[0] === '=') for (const [from, to] of renames) v = F.renameSheet(v, from, to);
          copy.cells[a] = cell && v !== cell.v ? { ...cell, v } : cell;
        }
      }
      return copy;
    });
    return { sheets, active: clamp((data && data.active) | 0, 0, sheets.length - 1) };
  }

  async function write(data, info) {
    const book = prepare(data);
    const calc = O.calc(book);
    const styles = styleBook();
    const strMap = new Map();
    const strList = [];
    let strCount = 0;
    const strings = {
      id(text) {
        strCount++;
        if (!strMap.has(text)) {
          strMap.set(text, strList.length);
          strList.push(text);
        }
        return strMap.get(text);
      },
    };
    const env = { calc, styles, strings, active: book.active, names: [], charts: [], drawings: [] };
    const files = [];
    const types = [];
    const sheetRels = [];
    book.sheets.forEach((sheet, si) => {
      const out = sheetXml(sheet, si, env);
      files.push({ name: 'xl/worksheets/sheet' + (si + 1) + '.xml', data: out.xml });
      if (out.rels) files.push({ name: 'xl/worksheets/_rels/sheet' + (si + 1) + '.xml.rels', data: out.rels });
      types.push('<Override PartName="/xl/worksheets/sheet' + (si + 1) + '.xml" ContentType="' + CT + 'spreadsheetml.worksheet+xml"/>');
      sheetRels.push('<Relationship Id="rId' + (si + 1) + '" Type="' + NS_R + '/worksheet" Target="worksheets/sheet' + (si + 1) + '.xml"/>');
    });
    env.drawings.forEach((d, i) => {
      files.push({ name: 'xl/drawings/drawing' + (i + 1) + '.xml', data: d.xml });
      files.push({ name: 'xl/drawings/_rels/drawing' + (i + 1) + '.xml.rels', data: d.rels });
      types.push('<Override PartName="/xl/drawings/drawing' + (i + 1) + '.xml" ContentType="' + CT + 'drawing+xml"/>');
    });
    env.charts.forEach((xml, i) => {
      files.push({ name: 'xl/charts/chart' + (i + 1) + '.xml', data: xml });
      types.push('<Override PartName="/xl/charts/chart' + (i + 1) + '.xml" ContentType="' + CT + 'drawingml.chart+xml"/>');
    });
    const n = book.sheets.length;
    const sst = X.DECL + '<sst xmlns="' + NS_MAIN + '" count="' + strCount + '" uniqueCount="' + strList.length + '">' +
      strList.map((t) => '<si><t' + (/^\s|\s$|\n/.test(t) ? ' xml:space="preserve"' : '') + '>' + e(t) + '</t></si>').join('') + '</sst>';
    const workbook = X.DECL + '<workbook xmlns="' + NS_MAIN + '" xmlns:r="' + NS_R + '">' +
      '<bookViews><workbookView activeTab="' + book.active + '"/></bookViews>' +
      '<sheets>' + book.sheets.map((s, i) => '<sheet name="' + q(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets>' +
      (env.names.length ? '<definedNames>' + env.names.join('') + '</definedNames>' : '') +
      '<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>';
    const now = (info && info.date instanceof Date ? info.date : new Date()).toISOString().replace(/\.\d+Z$/, 'Z');
    const title = info && info.title ? String(info.title) : '';
    const out = [
      { name: '[Content_Types].xml', data: X.DECL + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="' + CT + 'spreadsheetml.sheet.main+xml"/>' + types.join('') +
        '<Override PartName="/xl/styles.xml" ContentType="' + CT + 'spreadsheetml.styles+xml"/>' +
        '<Override PartName="/xl/sharedStrings.xml" ContentType="' + CT + 'spreadsheetml.sharedStrings+xml"/>' +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
        '<Override PartName="/docProps/app.xml" ContentType="' + CT + 'extended-properties+xml"/></Types>' },
      { name: '_rels/.rels', data: X.DECL + '<Relationships xmlns="' + NS_REL + '">' +
        '<Relationship Id="rId1" Type="' + NS_R + '/officeDocument" Target="xl/workbook.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
        '<Relationship Id="rId3" Type="' + NS_R + '/extended-properties" Target="docProps/app.xml"/></Relationships>' },
      { name: 'docProps/core.xml', data: X.DECL + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" ' +
        'xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + e(title) + '</dc:title><dc:creator>Pillar Sheets</dc:creator>' +
        '<dcterms:created xsi:type="dcterms:W3CDTF">' + now + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + now + '</dcterms:modified></cp:coreProperties>' },
      { name: 'docProps/app.xml', data: X.DECL + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Pillar Sheets</Application></Properties>' },
      { name: 'xl/workbook.xml', data: workbook },
      { name: 'xl/_rels/workbook.xml.rels', data: X.DECL + '<Relationships xmlns="' + NS_REL + '">' + sheetRels.join('') +
        '<Relationship Id="rId' + (n + 1) + '" Type="' + NS_R + '/styles" Target="styles.xml"/>' +
        '<Relationship Id="rId' + (n + 2) + '" Type="' + NS_R + '/sharedStrings" Target="sharedStrings.xml"/></Relationships>' },
      { name: 'xl/styles.xml', data: styles.xml() },
      { name: 'xl/sharedStrings.xml', data: sst },
      ...files,
    ];
    return Z.write(out);
  }

  /* ====================== Aanmelden ====================== */
  const FORMAT = {
    id: 'xlsx', ext: ['xlsx', 'xlsm', 'xltx', 'xltm'], name: 'Excel-werkmap', app: 'sheets', binary: true, group: 'office',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    read, write,
  };
  const api = {
    read, write, readBook, format: FORMAT,
    formulaIn, formulaOut, classifyFormat, formatCode, inputFor, tintColor, chartBlock, chartLayout, describeNotes,
    /* Gedeeld met de omzetter voor OpenDocument (fmt-ods.js). */
    util: {
      MAX_ROWS, MAX_COLS, DEF_W, DEF_H, lexForeign, finishIn, englishName, errIn, errOut, numText, dateText, timeText, needsTextMark,
      settle, finish, sheetNames, blankSheet, cloneLook, applyLook, rangeIn, hasSeconds, prepare, lower, clamp, isHex, KNOWN, ADD_ARG,
    },
  };
  if (NODE) module.exports = api;
  else root.PillarFmtXlsx = api;
  if (root.Pillar && root.Pillar.formats) root.Pillar.formats.register(FORMAT);
})(typeof window !== 'undefined' ? window : globalThis);
