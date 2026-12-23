/* Pillar Sheets — formule-engine: tokenizer, parser, evaluator en verwijzingen verschuiven.
   Werkt in de browser (window.PillarFormula) en in Node (module.exports) voor de tests. */
(function (root) {
  'use strict';

  class FError {
    constructor(code) {
      this.code = code;
    }
    toString() {
      return this.code;
    }
  }
  const E = {
    DIV0: '#DEEL/0!', NAME: '#NAAM?', VALUE: '#WAARDE!', REF: '#VERW!',
    NA: '#N/B', NUM: '#GETAL!', CIRC: '#KRING!', SYNTAX: '#FOUT!',
  };
  const err = (code) => new FError(code);

  /* ---------- Adressen ---------- */
  function colName(n) {
    let s = '';
    n += 1;
    while (n > 0) {
      const m = (n - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }
  function colIndex(s) {
    let n = 0;
    for (const ch of s.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
  }
  const addr = (c, r) => colName(c) + (r + 1);
  function parseAddr(a) {
    const m = /^([A-Z]+)(\d+)$/.exec(a);
    return m ? { c: colIndex(m[1]), r: +m[2] - 1 } : null;
  }

  /* ---------- Getallen en datums ---------- */
  const fix = (x) => (Number.isFinite(x) ? +x.toPrecision(15) : x);

  /* Leest een getal uit tekst; accepteert 1,5 · 1.5 · 1.234,56 */
  function parseNumber(s) {
    s = String(s).trim();
    if (s === '') return null;
    if (/^[+-]?(\d+|\d{1,3}(\.\d{3})+)(,\d+)?$/.test(s)) return parseFloat(s.replace(/\./g, '').replace(',', '.'));
    if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return parseFloat(s);
    return null;
  }

  const DAY = 86400000;
  const EPOCH = Date.UTC(1899, 11, 30);
  const toSerial = (y, m, d) => Math.round((Date.UTC(y, m - 1, d) - EPOCH) / DAY);
  function fromSerial(n) {
    const dt = new Date(EPOCH + Math.floor(n) * DAY);
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), wd: dt.getUTCDay() };
  }
  function parseDate(s) {
    let m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/.exec(s);
    let y, mo, d;
    if (m) {
      d = +m[1];
      mo = +m[2];
      y = +m[3];
      if (y < 100) y += y < 50 ? 2000 : 1900;
    } else if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) {
      y = +m[1];
      mo = +m[2];
      d = +m[3];
    } else return null;
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const serial = toSerial(y, mo, d);
    const back = fromSerial(serial);
    return back.d === d && back.m === mo ? serial : null;
  }

  /* 9:30 of 09:30:15 → deel van een dag. */
  function parseTime(s) {
    const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s);
    if (!m || +m[1] > 23 || +m[2] > 59 || +(m[3] || 0) > 59) return null;
    return fix((+m[1] * 3600 + +m[2] * 60 + +(m[3] || 0)) / 86400);
  }

  /* Bepaalt wat een getypte celinhoud (geen formule) voorstelt. */
  function parseLiteral(raw) {
    const s = String(raw).trim();
    if (s === '') return { v: null };
    if (s[0] === "'") return { v: String(raw).replace(/^\s*'/, '') };
    let n = parseNumber(s);
    if (n != null) return { v: n };
    let m = /^(.+?)\s*%$/.exec(s);
    if (m && (n = parseNumber(m[1])) != null) return { v: fix(n / 100), fmt: 'percent' };
    m = /^(-?)\s*€\s*(-?.+)$/.exec(s);
    if (m && (n = parseNumber(m[2])) != null) return { v: m[1] ? -n : n, fmt: 'currency' };
    const d = parseDate(s);
    if (d != null) return { v: d, fmt: 'date' };
    const t = parseTime(s);
    if (t != null) return { v: t, fmt: 'time' };
    m = /^(\S+)\s+(\d{1,2}:\d{2}(?::\d{2})?)$/.exec(s);
    if (m && parseDate(m[1]) != null && parseTime(m[2]) != null) return { v: fix(parseDate(m[1]) + parseTime(m[2])), fmt: 'datetime' };
    const u = s.toUpperCase();
    if (u === 'WAAR' || u === 'TRUE') return { v: true };
    if (u === 'ONWAAR' || u === 'FALSE') return { v: false };
    return { v: String(raw) };
  }

  const NF = {};
  function nf(key, opts) {
    return NF[key] || (NF[key] = new Intl.NumberFormat('nl-NL', opts));
  }
  function general(n) {
    if (!Number.isFinite(n)) return E.NUM;
    const a = Math.abs(n);
    if (a !== 0 && (a >= 1e15 || a < 1e-9)) return n.toExponential(5).replace('.', ',').toUpperCase();
    return nf('g', { maximumFractionDigits: 10, useGrouping: false }).format(n);
  }
  const pad2 = (x) => String(x).padStart(2, '0');

  /* Zet een waarde om naar weergavetekst volgens de celopmaak. */
  function format(v, fmt, dec) {
    if (v == null) return '';
    if (v instanceof FError) return v.code;
    if (typeof v === 'boolean') return v ? 'WAAR' : 'ONWAAR';
    if (typeof v === 'string') return v;
    switch (fmt) {
      case 'number': {
        const d = dec == null ? 2 : dec;
        return nf('n' + d, { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
      }
      case 'currency': {
        const d = dec == null ? 2 : dec;
        return nf('c' + d, { style: 'currency', currency: 'EUR', minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
      }
      case 'percent': {
        if (dec == null) return nf('p', { style: 'percent', maximumFractionDigits: 2 }).format(v);
        return nf('p' + dec, { style: 'percent', minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v);
      }
      case 'date': {
        if (v < 0 || v > 2958465) return general(v);
        const d = fromSerial(v);
        return pad2(d.d) + '-' + pad2(d.m) + '-' + d.y;
      }
      case 'time': {
        const secs = Math.round((v - Math.floor(v)) * 86400) % 86400;
        return pad2(Math.floor(secs / 3600)) + ':' + pad2(Math.floor((secs % 3600) / 60)) + (secs % 60 ? ':' + pad2(secs % 60) : '');
      }
      case 'datetime': {
        if (v < 0 || v > 2958465) return general(v);
        return format(Math.floor(v), 'date') + ' ' + format(v, 'time');
      }
      default:
        if (dec != null) return nf('d' + dec, { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: false }).format(v);
        return general(v);
    }
  }

  /* ---------- Tokenizer ---------- */
  const RE_REF = /^(\$?)([A-Za-z]{1,3})(\$?)(\d{1,7})(?![A-Za-z0-9_.(!])/;
  const RE_COLRANGE = /^(\$?)([A-Za-z]{1,3}):(\$?)([A-Za-z]{1,3})(?![A-Za-z0-9_.(!$])/;
  const RE_IDENT = /^[A-Za-z_][A-Za-z0-9_.]*/;
  const RE_NUM = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/;
  const RE_ERR = /^#(DEEL\/0!|NAAM\?|WAARDE!|VERW!|N\/B|GETAL!|KRING!|FOUT!)/;
  const OPS2 = ['<=', '>=', '<>'];
  const OPS1 = '+-*/^&=<>(),;:%';

  function hasSemicolon(src) {
    let inStr = false;
    for (const ch of src) {
      if (ch === '"') inStr = !inStr;
      else if (ch === ';' && !inStr) return true;
    }
    return false;
  }

  /* src is de formule zonder het '='-teken. Elk token krijgt s/e (begin/eind in src). */
  function tokenize(src) {
    const semi = hasSemicolon(src);
    const toks = [];
    let i = 0;
    let depth = 0;
    while (i < src.length) {
      const ch = src[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      const rest = src.slice(i);
      let m;
      if (ch === '"') {
        let j = i + 1;
        let s = '';
        for (;;) {
          if (j >= src.length) throw err(E.SYNTAX);
          if (src[j] === '"') {
            if (src[j + 1] === '"') {
              s += '"';
              j += 2;
              continue;
            }
            j++;
            break;
          }
          s += src[j++];
        }
        toks.push({ t: 'str', v: s, s: i, e: j });
        i = j;
        continue;
      }
      if (ch === "'") {
        const j = src.indexOf("'", i + 1);
        if (j < 0 || src[j + 1] !== '!') throw err(E.SYNTAX);
        toks.push({ t: 'sheet', v: src.slice(i + 1, j), s: i, e: j + 2 });
        i = j + 2;
        continue;
      }
      if ((m = RE_NUM.exec(rest))) {
        let text = m[0];
        let j = i + text.length;
        // Decimale komma (=A1*1,5). Binnen functiehaakjes is een komma een scheidingsteken,
        // tenzij de formule puntkomma's als scheidingsteken gebruikt.
        if (!/[.eE]/.test(text) && src[j] === ',' && /\d/.test(src[j + 1] || '') && (semi || depth === 0)) {
          const frac = /^\d+/.exec(src.slice(j + 1))[0];
          text += '.' + frac;
          j += 1 + frac.length;
        }
        toks.push({ t: 'num', v: parseFloat(text), s: i, e: j });
        i = j;
        continue;
      }
      if ((m = RE_ERR.exec(rest))) {
        toks.push({ t: 'err', v: m[0], s: i, e: i + m[0].length });
        i += m[0].length;
        continue;
      }
      if ((m = RE_COLRANGE.exec(rest))) {
        toks.push({ t: 'colrange', a1: !!m[1], c1: colIndex(m[2]), a2: !!m[3], c2: colIndex(m[4]), s: i, e: i + m[0].length });
        i += m[0].length;
        continue;
      }
      if ((m = RE_REF.exec(rest))) {
        if (+m[4] < 1) throw err(E.REF);
        toks.push({ t: 'ref', ac: !!m[1], c: colIndex(m[2]), ar: !!m[3], r: +m[4] - 1, s: i, e: i + m[0].length });
        i += m[0].length;
        continue;
      }
      if ((m = RE_IDENT.exec(rest))) {
        const j = i + m[0].length;
        if (src[j] === '!') {
          toks.push({ t: 'sheet', v: m[0], s: i, e: j + 1 });
          i = j + 1;
        } else {
          toks.push({ t: 'id', v: m[0].toUpperCase(), s: i, e: j });
          i = j;
        }
        continue;
      }
      const two = src.substr(i, 2);
      if (OPS2.includes(two)) {
        toks.push({ t: 'op', v: two, s: i, e: i + 2 });
        i += 2;
        continue;
      }
      if (OPS1.includes(ch)) {
        if (ch === '(') depth++;
        else if (ch === ')') depth--;
        toks.push({ t: 'op', v: ch, s: i, e: i + 1 });
        i++;
        continue;
      }
      throw err(E.SYNTAX);
    }
    return toks;
  }

  /* ---------- Parser ---------- */
  const CMP = new Set(['=', '<>', '<', '>', '<=', '>=']);

  function parse(src) {
    const toks = tokenize(src);
    let p = 0;
    const isOp = (v) => p < toks.length && toks[p].t === 'op' && toks[p].v === v;

    function expr() {
      let a = concat();
      while (p < toks.length && toks[p].t === 'op' && CMP.has(toks[p].v)) {
        const op = toks[p++].v;
        a = { t: 'bin', op, a, b: concat() };
      }
      return a;
    }
    function concat() {
      let a = add();
      while (isOp('&')) {
        p++;
        a = { t: 'bin', op: '&', a, b: add() };
      }
      return a;
    }
    function add() {
      let a = mul();
      while (isOp('+') || isOp('-')) {
        const op = toks[p++].v;
        a = { t: 'bin', op, a, b: mul() };
      }
      return a;
    }
    function mul() {
      let a = pow();
      while (isOp('*') || isOp('/')) {
        const op = toks[p++].v;
        a = { t: 'bin', op, a, b: pow() };
      }
      return a;
    }
    function pow() {
      let a = unary();
      while (isOp('^')) {
        p++;
        a = { t: 'bin', op: '^', a, b: unary() };
      }
      return a;
    }
    function unary() {
      if (isOp('-') || isOp('+')) {
        const op = toks[p++].v;
        return { t: 'un', op, a: unary() };
      }
      let a = primary();
      while (isOp('%')) {
        p++;
        a = { t: 'pct', a };
      }
      return a;
    }
    function refOrRange(tk, sheet) {
      if (isOp(':') && toks[p + 1] && toks[p + 1].t === 'ref') {
        p++;
        const b = toks[p++];
        return {
          t: 'range', sheet,
          c1: Math.min(tk.c, b.c), r1: Math.min(tk.r, b.r),
          c2: Math.max(tk.c, b.c), r2: Math.max(tk.r, b.r),
        };
      }
      return { t: 'ref', c: tk.c, r: tk.r, sheet };
    }
    const colRange = (tk, sheet) => ({
      t: 'range', sheet, c1: Math.min(tk.c1, tk.c2), c2: Math.max(tk.c1, tk.c2), r1: 0, r2: -1,
    });
    function primary() {
      const tk = toks[p++];
      if (!tk) throw err(E.SYNTAX);
      switch (tk.t) {
        case 'num':
        case 'str':
          return { t: tk.t, v: tk.v };
        case 'err':
          return { t: 'err', v: tk.v };
        case 'ref':
          return refOrRange(tk, null);
        case 'colrange':
          return colRange(tk, null);
        case 'sheet': {
          const nx = toks[p++];
          if (nx && nx.t === 'ref') return refOrRange(nx, tk.v);
          if (nx && nx.t === 'colrange') return colRange(nx, tk.v);
          if (nx && nx.t === 'err') return { t: 'err', v: nx.v };
          throw err(E.SYNTAX);
        }
        case 'id': {
          if (isOp('(')) {
            p++;
            const args = [];
            if (isOp(')')) p++;
            else {
              for (;;) {
                args.push(expr());
                if (isOp(',') || isOp(';')) {
                  p++;
                  continue;
                }
                if (isOp(')')) {
                  p++;
                  break;
                }
                throw err(E.SYNTAX);
              }
            }
            return { t: 'call', name: tk.v, args };
          }
          if (tk.v === 'TRUE' || tk.v === 'WAAR') return { t: 'bool', v: true };
          if (tk.v === 'FALSE' || tk.v === 'ONWAAR') return { t: 'bool', v: false };
          throw err(E.NAME);
        }
        case 'op':
          if (tk.v === '(') {
            const e = expr();
            if (!isOp(')')) throw err(E.SYNTAX);
            p++;
            return e;
          }
      }
      throw err(E.SYNTAX);
    }

    const ast = expr();
    if (p < toks.length) throw err(E.SYNTAX);
    return ast;
  }

  /* ---------- Waarden ---------- */
  const isRange = (v) => v != null && v.isRange === true;
  function scalar(v) {
    if (isRange(v)) {
      if (v.rows.length === 1 && v.rows[0].length === 1) v = v.rows[0][0];
      else throw err(E.VALUE);
    }
    if (v instanceof FError) throw v;
    return v;
  }
  function num(v) {
    v = scalar(v);
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    const n = parseNumber(v);
    if (n == null) throw err(E.VALUE);
    return n;
  }
  function str(v) {
    v = scalar(v);
    if (v == null) return '';
    if (typeof v === 'number') return general(v);
    if (typeof v === 'boolean') return v ? 'WAAR' : 'ONWAAR';
    return String(v);
  }
  function bool(v) {
    v = scalar(v);
    if (typeof v === 'boolean') return v;
    if (v == null) return false;
    if (typeof v === 'number') return v !== 0;
    const u = String(v).toUpperCase();
    if (u === 'WAAR' || u === 'TRUE') return true;
    if (u === 'ONWAAR' || u === 'FALSE') return false;
    throw err(E.VALUE);
  }
  /* Alle waarden uit argumenten en bereiken, plat. Fouten worden doorgegeven. */
  function flat(args) {
    const out = [];
    for (const a of args) {
      if (isRange(a)) {
        for (const row of a.rows) for (const v of row) {
          if (v instanceof FError) throw v;
          out.push(v);
        }
      } else {
        if (a instanceof FError) throw a;
        out.push(a);
      }
    }
    return out;
  }
  /* Getallen: in bereiken tellen alleen echte getallen mee, losse argumenten worden omgezet. */
  function nums(args) {
    const out = [];
    for (const a of args) {
      if (isRange(a)) {
        for (const row of a.rows) for (const v of row) {
          if (v instanceof FError) throw v;
          if (typeof v === 'number') out.push(v);
        }
      } else if (a != null) out.push(num(a));
    }
    return out;
  }
  function compare(a, b) {
    if (a == null) a = typeof b === 'string' ? '' : 0;
    if (b == null) b = typeof a === 'string' ? '' : 0;
    if (typeof a === 'boolean') a = a ? 1 : 0;
    if (typeof b === 'boolean') b = b ? 1 : 0;
    if (typeof a === 'number' && typeof b === 'number') return a < b ? -1 : a > b ? 1 : 0;
    if (typeof a === 'number') return -1;
    if (typeof b === 'number') return 1;
    return String(a).localeCompare(String(b), 'nl', { sensitivity: 'accent' });
  }
  function test(op, c) {
    switch (op) {
      case '=': return c === 0;
      case '<>': return c !== 0;
      case '<': return c < 0;
      case '>': return c > 0;
      case '<=': return c <= 0;
      default: return c >= 0;
    }
  }
  function binop(op, a, b) {
    if (CMP.has(op)) return test(op, compare(a, b));
    if (op === '&') return str(a) + str(b);
    const x = num(a);
    const y = num(b);
    switch (op) {
      case '+': return fix(x + y);
      case '-': return fix(x - y);
      case '*': return fix(x * y);
      case '/':
        if (y === 0) throw err(E.DIV0);
        return fix(x / y);
      default: {
        const r = Math.pow(x, y);
        if (!Number.isFinite(r)) throw err(E.NUM);
        return fix(r);
      }
    }
  }

  /* Criterium voor SOM.ALS / AANTAL.ALS: getal, tekst (met * en ?) of ">5" */
  function criterion(c) {
    c = scalar(c);
    if (typeof c === 'number' || typeof c === 'boolean') return (v) => v === c;
    const s = String(c == null ? '' : c);
    const m = /^(<=|>=|<>|=|<|>)([\s\S]*)$/.exec(s);
    const op = m ? m[1] : '=';
    const rhs = m ? m[2] : s;
    const n = parseNumber(rhs);
    if (n != null) {
      if (op === '<>') return (v) => v !== n;
      return (v) => typeof v === 'number' && test(op, v < n ? -1 : v > n ? 1 : 0);
    }
    if (op === '=' || op === '<>') {
      const re = new RegExp('^' + rhs.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
      const hit = (v) => re.test(v == null ? '' : typeof v === 'string' ? v : str(v));
      return op === '=' ? (v) => (rhs === '' ? v == null || v === '' : v != null && hit(v)) : (v) => !hit(v);
    }
    return (v) => typeof v === 'string' && test(op, compare(v, rhs));
  }
  function needRange(v) {
    if (isRange(v)) return v;
    return { isRange: true, rows: [[v]] };
  }
  function condAggregate(args) {
    const range = needRange(args[0]);
    const hit = criterion(args[1]);
    const target = args[2] !== undefined ? needRange(args[2]) : range;
    const out = [];
    range.rows.forEach((row, r) =>
      row.forEach((v, c) => {
        if (v instanceof FError || !hit(v)) return;
        const t = target.rows[r] ? target.rows[r][c] : null;
        if (t instanceof FError) throw t;
        out.push(t);
      })
    );
    return out;
  }
  const sum = (list) => fix(list.reduce((s, x) => s + x, 0));
  function roundTo(x, d, mode) {
    const f = Math.pow(10, d);
    const a = fix(Math.abs(x) * f);
    const r = mode === 'up' ? Math.ceil(a) : mode === 'down' ? Math.floor(a) : Math.round(a);
    return fix((Math.sign(x) * r) / f);
  }
  function argc(a, min, max) {
    if (a.length < min || a.length > (max == null ? min : max)) throw err(E.VALUE);
  }
  const eq = (a, b) => compare(a, b) === 0 && (typeof a === typeof b || a == null || b == null);
  const vector = (r) => (r.rows.length === 1 ? r.rows[0] : r.rows.map((row) => row[0]));

  /* ---------- Functies ---------- */
  const FUNCS = {
    SUM: (a) => sum(nums(a)),
    AVERAGE(a) {
      const n = nums(a);
      if (!n.length) throw err(E.DIV0);
      return fix(sum(n) / n.length);
    },
    MIN: (a) => { const n = nums(a); return n.length ? Math.min(...n) : 0; },
    MAX: (a) => { const n = nums(a); return n.length ? Math.max(...n) : 0; },
    COUNT: (a) => {
      let k = 0;
      for (const x of a) {
        if (isRange(x)) { for (const row of x.rows) for (const v of row) if (typeof v === 'number') k++; }
        else if (typeof x === 'number' || (typeof x === 'string' && parseNumber(x) != null)) k++;
      }
      return k;
    },
    COUNTA: (a) => {
      let k = 0;
      for (const x of a) {
        if (isRange(x)) { for (const row of x.rows) for (const v of row) if (v != null && v !== '') k++; }
        else if (x != null && x !== '') k++;
      }
      return k;
    },
    COUNTBLANK: (a) => { argc(a, 1); let k = 0; for (const row of needRange(a[0]).rows) for (const v of row) if (v == null || v === '') k++; return k; },
    PRODUCT: (a) => fix(nums(a).reduce((s, x) => s * x, 1)),
    MEDIAN(a) {
      const n = nums(a).sort((x, y) => x - y);
      if (!n.length) throw err(E.NUM);
      const h = n.length >> 1;
      return n.length % 2 ? n[h] : fix((n[h - 1] + n[h]) / 2);
    },
    STDEV(a) {
      const n = nums(a);
      if (n.length < 2) throw err(E.DIV0);
      const mean = sum(n) / n.length;
      return fix(Math.sqrt(n.reduce((s, x) => s + (x - mean) ** 2, 0) / (n.length - 1)));
    },
    ABS: (a) => { argc(a, 1); return Math.abs(num(a[0])); },
    SQRT: (a) => { argc(a, 1); const x = num(a[0]); if (x < 0) throw err(E.NUM); return fix(Math.sqrt(x)); },
    POWER: (a) => { argc(a, 2); return binop('^', a[0], a[1]); },
    MOD: (a) => { argc(a, 2); const x = num(a[0]), y = num(a[1]); if (y === 0) throw err(E.DIV0); return fix(x - y * Math.floor(x / y)); },
    INT: (a) => { argc(a, 1); return Math.floor(num(a[0])); },
    ROUND: (a) => { argc(a, 1, 2); return roundTo(num(a[0]), a.length > 1 ? Math.trunc(num(a[1])) : 0); },
    ROUNDUP: (a) => { argc(a, 1, 2); return roundTo(num(a[0]), a.length > 1 ? Math.trunc(num(a[1])) : 0, 'up'); },
    ROUNDDOWN: (a) => { argc(a, 1, 2); return roundTo(num(a[0]), a.length > 1 ? Math.trunc(num(a[1])) : 0, 'down'); },
    PI: () => Math.PI,
    RAND: () => Math.random(),
    RANDBETWEEN: (a) => { argc(a, 2); const lo = Math.ceil(num(a[0])), hi = Math.floor(num(a[1])); if (lo > hi) throw err(E.NUM); return lo + Math.floor(Math.random() * (hi - lo + 1)); },

    LEN: (a) => { argc(a, 1); return str(a[0]).length; },
    UPPER: (a) => { argc(a, 1); return str(a[0]).toUpperCase(); },
    LOWER: (a) => { argc(a, 1); return str(a[0]).toLowerCase(); },
    PROPER: (a) => { argc(a, 1); return str(a[0]).toLowerCase().replace(/(^|[^\p{L}])(\p{L})/gu, (m, p, c) => p + c.toUpperCase()); },
    TRIM: (a) => { argc(a, 1); return str(a[0]).trim().replace(/ +/g, ' '); },
    CONCAT: (a) => flat(a).map(str).join(''),
    TEXTJOIN: (a) => { if (a.length < 3) throw err(E.VALUE); const skip = bool(a[1]); return flat(a.slice(2)).filter((v) => !skip || (v != null && v !== '')).map(str).join(str(a[0])); },
    LEFT: (a) => { argc(a, 1, 2); return str(a[0]).slice(0, a.length > 1 ? Math.max(0, num(a[1])) : 1); },
    RIGHT: (a) => { argc(a, 1, 2); const s = str(a[0]); const n = a.length > 1 ? Math.max(0, num(a[1])) : 1; return n ? s.slice(-n) : ''; },
    MID: (a) => { argc(a, 3); const st = num(a[1]); if (st < 1) throw err(E.VALUE); return str(a[0]).substr(st - 1, Math.max(0, num(a[2]))); },
    FIND: (a) => { argc(a, 2, 3); const i = str(a[1]).indexOf(str(a[0]), a.length > 2 ? num(a[2]) - 1 : 0); if (i < 0) throw err(E.VALUE); return i + 1; },
    SUBSTITUTE: (a) => { argc(a, 3); const f = str(a[1]); return f === '' ? str(a[0]) : str(a[0]).split(f).join(str(a[2])); },
    VALUE: (a) => { argc(a, 1); return num(a[0]); },

    TODAY: () => { const d = new Date(); return toSerial(d.getFullYear(), d.getMonth() + 1, d.getDate()); },
    NOW: () => { const d = new Date(); return fix(toSerial(d.getFullYear(), d.getMonth() + 1, d.getDate()) + (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400); },
    DATE: (a) => { argc(a, 3); return toSerial(Math.trunc(num(a[0])), Math.trunc(num(a[1])), Math.trunc(num(a[2]))); },
    YEAR: (a) => { argc(a, 1); return fromSerial(num(a[0])).y; },
    MONTH: (a) => { argc(a, 1); return fromSerial(num(a[0])).m; },
    DAY: (a) => { argc(a, 1); return fromSerial(num(a[0])).d; },
    WEEKDAY: (a) => { argc(a, 1, 2); const wd = fromSerial(num(a[0])).wd; return a.length > 1 && num(a[1]) === 2 ? ((wd + 6) % 7) + 1 : wd + 1; },
    DAYS: (a) => { argc(a, 2); return Math.floor(num(a[0])) - Math.floor(num(a[1])); },

    AND: (a) => flat(a).filter((v) => v != null && typeof v !== 'string').every((v) => bool(v)),
    OR: (a) => flat(a).filter((v) => v != null && typeof v !== 'string').some((v) => bool(v)),
    NOT: (a) => { argc(a, 1); return !bool(a[0]); },
    ISBLANK: (a) => { argc(a, 1); return scalar(a[0]) == null; },
    ISNUMBER: (a) => { argc(a, 1); return typeof scalar(a[0]) === 'number'; },
    ISTEXT: (a) => { argc(a, 1); return typeof scalar(a[0]) === 'string'; },

    SUMIF: (a) => { argc(a, 2, 3); return sum(condAggregate(a).filter((v) => typeof v === 'number')); },
    COUNTIF: (a) => { argc(a, 2); return condAggregate(a).length; },
    AVERAGEIF(a) {
      argc(a, 2, 3);
      const n = condAggregate(a).filter((v) => typeof v === 'number');
      if (!n.length) throw err(E.DIV0);
      return fix(sum(n) / n.length);
    },
    VLOOKUP(a) {
      argc(a, 3, 4);
      const key = scalar(a[0]);
      const rows = needRange(a[1]).rows;
      const col = Math.trunc(num(a[2]));
      const approx = a.length > 3 ? bool(a[3]) : true;
      if (col < 1 || col > rows[0].length) throw err(E.REF);
      let hit = -1;
      for (let i = 0; i < rows.length; i++) {
        const v = rows[i][0];
        if (v == null || v instanceof FError) continue;
        if (approx) {
          if (typeof v === typeof key && compare(v, key) <= 0) hit = i;
        } else if (eq(v, key)) {
          hit = i;
          break;
        }
      }
      if (hit < 0) throw err(E.NA);
      return scalar(rows[hit][col - 1]);
    },
    MATCH(a) {
      argc(a, 2, 3);
      const key = scalar(a[0]);
      const list = vector(needRange(a[1]));
      const type = a.length > 2 ? num(a[2]) : 1;
      let hit = -1;
      for (let i = 0; i < list.length; i++) {
        const v = list[i];
        if (v == null || v instanceof FError) continue;
        if (type === 0) {
          if (eq(v, key)) { hit = i; break; }
        } else if (typeof v === typeof key && (type > 0 ? compare(v, key) <= 0 : compare(v, key) >= 0)) hit = i;
      }
      if (hit < 0) throw err(E.NA);
      return hit + 1;
    },
    INDEX(a) {
      argc(a, 2, 3);
      const rows = needRange(a[0]).rows;
      let r = Math.trunc(num(a[1]));
      let c = a.length > 2 ? Math.trunc(num(a[2])) : 1;
      if (a.length === 2 && rows.length === 1) { c = r; r = 1; }
      if (r < 1 || c < 1 || r > rows.length || c > rows[0].length) throw err(E.REF);
      return scalar(rows[r - 1][c - 1]);
    },
    XLOOKUP(a) {
      argc(a, 3, 4);
      const key = scalar(a[0]);
      const list = vector(needRange(a[1]));
      const out = vector(needRange(a[2]));
      const i = list.findIndex((v) => v != null && !(v instanceof FError) && eq(v, key));
      if (i < 0 || i >= out.length) {
        if (a.length > 3) return scalar(a[3]);
        throw err(E.NA);
      }
      return scalar(out[i]);
    },
  };

  /* Functies die hun argumenten zelf (lui) uitrekenen. */
  const LAZY = {
    IF(args, ev) {
      if (args.length < 2 || args.length > 3) throw err(E.VALUE);
      if (bool(ev(args[0]))) return ev(args[1]);
      return args.length > 2 ? ev(args[2]) : false;
    },
    IFERROR(args, ev) {
      if (args.length !== 2) throw err(E.VALUE);
      try {
        return scalar(ev(args[0]));
      } catch (e) {
        if (e instanceof FError) return ev(args[1]);
        throw e;
      }
    },
    ISERROR(args, ev) {
      if (args.length !== 1) throw err(E.VALUE);
      try {
        scalar(ev(args[0]));
        return false;
      } catch (e) {
        if (e instanceof FError) return true;
        throw e;
      }
    },
  };

  /* Nederlandse functienamen */
  const ALIAS = {
    SOM: 'SUM', GEMIDDELDE: 'AVERAGE', AANTAL: 'COUNT', AANTALARG: 'COUNTA', 'AANTAL.LEGE.CELLEN': 'COUNTBLANK',
    MEDIAAN: 'MEDIAN', STDEV: 'STDEV', 'STDEV.S': 'STDEV', WORTEL: 'SQRT', MACHT: 'POWER', REST: 'MOD', INTEGER: 'INT',
    AFRONDEN: 'ROUND', 'AFRONDEN.NAAR.BOVEN': 'ROUNDUP', 'AFRONDEN.NAAR.BENEDEN': 'ROUNDDOWN',
    ASELECT: 'RAND', ASELECTTUSSEN: 'RANDBETWEEN',
    LENGTE: 'LEN', HOOFDLETTERS: 'UPPER', 'KLEINE.LETTERS': 'LOWER', BEGINLETTERS: 'PROPER', 'SPATIES.WISSEN': 'TRIM',
    CONCATENATE: 'CONCAT', 'TEKST.SAMENVOEGEN': 'CONCAT', 'TEKST.SAMENV': 'CONCAT', 'TEKST.COMBINEREN': 'TEXTJOIN',
    LINKS: 'LEFT', RECHTS: 'RIGHT', DEEL: 'MID', 'VIND.ALLES': 'FIND', SUBSTITUEREN: 'SUBSTITUTE', WAARDE: 'VALUE',
    VANDAAG: 'TODAY', NU: 'NOW', DATUM: 'DATE', JAAR: 'YEAR', MAAND: 'MONTH', DAG: 'DAY', WEEKDAG: 'WEEKDAY', DAGEN: 'DAYS',
    ALS: 'IF', 'ALS.FOUT': 'IFERROR', ISFOUT: 'ISERROR', EN: 'AND', OF: 'OR', NIET: 'NOT',
    ISLEEG: 'ISBLANK', ISGETAL: 'ISNUMBER', ISTEKST: 'ISTEXT',
    'SOM.ALS': 'SUMIF', 'AANTAL.ALS': 'COUNTIF', 'GEMIDDELDE.ALS': 'AVERAGEIF',
    'VERT.ZOEKEN': 'VLOOKUP', VERGELIJKEN: 'MATCH', 'X.ZOEKEN': 'XLOOKUP',
  };

  /* ---------- Meer functies ---------- */
  const int = (v) => Math.trunc(num(v));
  const WEEKDAYS = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
  const MONTHS = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  function addMonths(serial, months, toEnd) {
    const d = fromSerial(serial);
    const total = d.y * 12 + (d.m - 1) + months;
    const y = Math.floor(total / 12);
    const m = (total % 12 + 12) % 12 + 1;
    return toSerial(y, m, toEnd ? daysInMonth(y, m) : Math.min(d.d, daysInMonth(y, m)));
  }
  const isWorkday = (serial) => { const wd = fromSerial(serial).wd; return wd !== 0 && wd !== 6; };
  const holidaySet = (arg) => new Set(arg === undefined ? [] : nums([arg]).map((x) => Math.floor(x)));
  function isoWeek(serial) {
    const s = Math.floor(serial);
    const thursday = s - ((fromSerial(s).wd + 6) % 7) + 3;
    return Math.floor((thursday - toSerial(fromSerial(thursday).y, 1, 1)) / 7) + 1;
  }
  /* De seconden van een dagdeel, afgerond zodat 0,5 precies 12:00:00 is. */
  const daySeconds = (v) => Math.round((v - Math.floor(v)) * 86400) % 86400;

  /* Criteria voor de ALS-functies met meer voorwaarden: paren van bereik en criterium vanaf start. */
  function condHits(a, start) {
    if (a.length - start < 2 || (a.length - start) % 2) throw err(E.VALUE);
    const tests = [];
    for (let i = start; i < a.length; i += 2) tests.push([needRange(a[i]), criterion(a[i + 1])]);
    const hits = [];
    tests[0][0].rows.forEach((row, r) =>
      row.forEach((_, c) => {
        const ok = tests.every(([rg, hit]) => {
          const v = rg.rows[r] ? rg.rows[r][c] : null;
          return !(v instanceof FError) && hit(v === undefined ? null : v);
        });
        if (ok) hits.push([r, c]);
      })
    );
    return hits;
  }
  function pickHits(range, hits) {
    const rg = needRange(range);
    return hits.map(([r, c]) => {
      const v = rg.rows[r] ? rg.rows[r][c] : null;
      if (v instanceof FError) throw v;
      return v;
    }).filter((v) => typeof v === 'number');
  }
  function variance(a, sample) {
    const n = nums(a);
    if (n.length < (sample ? 2 : 1)) throw err(E.DIV0);
    const mean = sum(n) / n.length;
    return n.reduce((s, x) => s + (x - mean) ** 2, 0) / (n.length - (sample ? 1 : 0));
  }
  function percentile(list, k) {
    const n = list.slice().sort((x, y) => x - y);
    if (!n.length || k < 0 || k > 1) throw err(E.NUM);
    const pos = k * (n.length - 1);
    const lo = Math.floor(pos);
    return fix(n[lo] + (pos - lo) * ((n[Math.min(lo + 1, n.length - 1)]) - n[lo]));
  }
  const checkNum = (x) => { if (!Number.isFinite(x)) throw err(E.NUM); return fix(x); };
  function fvCalc(rate, n, pmt, pv, type) {
    if (rate === 0) return -(pv + pmt * n);
    const q = Math.pow(1 + rate, n);
    return -(pv * q + (pmt * (1 + rate * type) * (q - 1)) / rate);
  }
  function pmtCalc(rate, n, pv, fv, type) {
    if (n === 0) throw err(E.NUM);
    if (rate === 0) return -(pv + fv) / n;
    const q = Math.pow(1 + rate, n);
    return -(rate * (pv * q + fv)) / ((1 + rate * type) * (q - 1));
  }
  function ipmtCalc(rate, per, n, pv, fv, type) {
    if (per < 1 || per > n) throw err(E.NUM);
    const pmt = pmtCalc(rate, n, pv, fv, type);
    if (type === 1 && per === 1) return 0;
    const interest = fvCalc(rate, per - 1, pmt, pv, type) * rate;
    return type === 1 ? interest / (1 + rate) : interest;
  }
  /* Zoekt een nulpunt met de methode van Newton, met een numerieke afgeleide. */
  function solve(fn, guess) {
    let x = guess;
    for (let i = 0; i < 80; i++) {
      const y = fn(x);
      if (Math.abs(y) < 1e-10) return x;
      const h = Math.max(1e-7, Math.abs(x) * 1e-7);
      const d = (fn(x + h) - y) / h;
      if (!Number.isFinite(d) || d === 0) break;
      const nx = x - y / d;
      if (!Number.isFinite(nx)) break;
      if (Math.abs(nx - x) < 1e-12) return nx;
      x = nx <= -1 ? (x - 1) / 2 : nx;
    }
    throw err(E.NUM);
  }

  /* TEKST(waarde; notatie): een deel van de Excel-notaties, met Nederlandse of Engelse lettercodes. */
  function formatPattern(v, pattern) {
    const pat = String(pattern);
    if (typeof v === 'string') {
      const n = parseNumber(v);
      if (n == null) return v;
      v = n;
    }
    if (typeof v === 'boolean') return v ? 'WAAR' : 'ONWAAR';
    if (v == null) v = 0;
    const bare = pat.replace(/"[^"]*"/g, '');
    if (!/[0#]/.test(bare) && /[dmjyuhs]/i.test(bare)) {
      const d = fromSerial(v);
      const secs = daySeconds(v);
      const hh = Math.floor(secs / 3600);
      const mi = Math.floor((secs % 3600) / 60);
      const ss = secs % 60;
      let afterHour = false;
      return pat.replace(/"([^"]*)"|d{1,4}|m{1,4}|j{2,4}|y{2,4}|u{1,2}|h{1,2}|s{1,2}/gi, (tok, lit) => {
        if (lit !== undefined) return lit;
        const t = tok.toLowerCase();
        const k = t[0];
        if (k === 'u' || k === 'h') { afterHour = true; return t.length > 1 ? pad2(hh) : String(hh); }
        if (k === 's') return t.length > 1 ? pad2(ss) : String(ss);
        if (k === 'd') return t.length === 4 ? WEEKDAYS[d.wd] : t.length === 3 ? WEEKDAYS[d.wd].slice(0, 2) : t.length === 2 ? pad2(d.d) : String(d.d);
        if (k === 'j' || k === 'y') return t.length > 2 ? String(d.y) : pad2(d.y % 100);
        if (afterHour && t.length <= 2) { afterHour = false; return t.length > 1 ? pad2(mi) : String(mi); }
        return t.length === 4 ? MONTHS[d.m - 1] : t.length === 3 ? MONTHS[d.m - 1].slice(0, 3) : t.length === 2 ? pad2(d.m) : String(d.m);
      });
    }
    const m = /[0#][0#.,]*/.exec(bare);
    if (!m) return bare || general(v);
    const core = m[0];
    const prefix = bare.slice(0, m.index);
    const suffix = bare.slice(m.index + core.length);
    const lastComma = core.lastIndexOf(',');
    const lastDot = core.lastIndexOf('.');
    let decAt = -1;
    if (lastComma >= 0 && lastDot >= 0) decAt = Math.max(lastComma, lastDot);
    else if (lastComma >= 0) decAt = lastComma;
    else if (lastDot >= 0 && !/^#+\.[0#]{3}$/.test(core)) decAt = lastDot;
    const frac = decAt >= 0 ? core.slice(decAt + 1) : '';
    const whole = decAt >= 0 ? core.slice(0, decAt) : core;
    const grouping = /[.,]/.test(whole);
    const minInt = Math.max(1, (whole.match(/0/g) || []).length);
    if (/%/.test(suffix + prefix)) v = v * 100;
    const text = new Intl.NumberFormat('nl-NL', {
      minimumFractionDigits: (frac.match(/0/g) || []).length, maximumFractionDigits: frac.length,
      minimumIntegerDigits: Math.min(21, minInt), useGrouping: grouping,
    }).format(fix(v));
    return prefix + text + suffix;
  }

  Object.assign(FUNCS, {
    SUMIFS: (a) => sum(pickHits(a[0], condHits(a, 1))),
    COUNTIFS: (a) => condHits(a, 0).length,
    AVERAGEIFS: (a) => { const n = pickHits(a[0], condHits(a, 1)); if (!n.length) throw err(E.DIV0); return fix(sum(n) / n.length); },
    MAXIFS: (a) => { const n = pickHits(a[0], condHits(a, 1)); return n.length ? Math.max(...n) : 0; },
    MINIFS: (a) => { const n = pickHits(a[0], condHits(a, 1)); return n.length ? Math.min(...n) : 0; },
    SUMPRODUCT(a) {
      if (!a.length) throw err(E.VALUE);
      const rs = a.map(needRange);
      let total = 0;
      rs[0].rows.forEach((row, r) => row.forEach((_, c) => {
        let p = 1;
        for (const rg of rs) {
          if (rg.rows.length !== rs[0].rows.length || rg.rows[0].length !== rs[0].rows[0].length) throw err(E.VALUE);
          const v = rg.rows[r][c];
          if (v instanceof FError) throw v;
          p *= typeof v === 'number' ? v : 0;
        }
        total += p;
      }));
      return fix(total);
    },
    SUMSQ: (a) => fix(nums(a).reduce((s, x) => s + x * x, 0)),
    MODE(a) {
      const counts = new Map();
      let best = null;
      for (const x of nums(a)) {
        const k = (counts.get(x) || 0) + 1;
        counts.set(x, k);
        if (k > 1 && (best == null || k > counts.get(best))) best = x;
      }
      if (best == null) throw err(E.NA);
      return best;
    },
    VAR: (a) => fix(variance(a, true)),
    VARP: (a) => fix(variance(a, false)),
    STDEVP: (a) => fix(Math.sqrt(variance(a, false))),
    LARGE(a) { argc(a, 2); const n = nums([a[0]]).sort((x, y) => y - x); const k = int(a[1]); if (k < 1 || k > n.length) throw err(E.NUM); return n[k - 1]; },
    SMALL(a) { argc(a, 2); const n = nums([a[0]]).sort((x, y) => x - y); const k = int(a[1]); if (k < 1 || k > n.length) throw err(E.NUM); return n[k - 1]; },
    RANK(a) {
      argc(a, 2, 3);
      const x = num(a[0]);
      const n = nums([needRange(a[1])]);
      if (!n.includes(x)) throw err(E.NA);
      const asc = a.length > 2 && num(a[2]) !== 0;
      return 1 + n.filter((v) => (asc ? v < x : v > x)).length;
    },
    PERCENTILE: (a) => { argc(a, 2); return percentile(nums([needRange(a[0])]), num(a[1])); },
    QUARTILE(a) { argc(a, 2); const q = int(a[1]); if (q < 0 || q > 4) throw err(E.NUM); return percentile(nums([needRange(a[0])]), q / 4); },
    CORREL(a) {
      argc(a, 2);
      const xs = flat([needRange(a[0])]);
      const ys = flat([needRange(a[1])]);
      if (xs.length !== ys.length) throw err(E.NA);
      const pairs = xs.map((x, i) => [x, ys[i]]).filter((p) => typeof p[0] === 'number' && typeof p[1] === 'number');
      if (pairs.length < 2) throw err(E.DIV0);
      const mx = pairs.reduce((s, p) => s + p[0], 0) / pairs.length;
      const my = pairs.reduce((s, p) => s + p[1], 0) / pairs.length;
      let sxy = 0, sxx = 0, syy = 0;
      for (const [x, y] of pairs) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
      if (sxx === 0 || syy === 0) throw err(E.DIV0);
      return fix(sxy / Math.sqrt(sxx * syy));
    },

    MROUND(a) { argc(a, 2); const x = num(a[0]), m = num(a[1]); if (m === 0) return 0; if (x * m < 0) throw err(E.NUM); return fix(Math.round(fix(x / m)) * m); },
    CEILING(a) { argc(a, 1, 2); const x = num(a[0]), m = a.length > 1 ? Math.abs(num(a[1])) : 1; return m === 0 ? 0 : fix(Math.ceil(fix(x / m)) * m); },
    FLOOR(a) { argc(a, 1, 2); const x = num(a[0]), m = a.length > 1 ? Math.abs(num(a[1])) : 1; if (m === 0) throw err(E.DIV0); return fix(Math.floor(fix(x / m)) * m); },
    TRUNC: (a) => { argc(a, 1, 2); return roundTo(num(a[0]), a.length > 1 ? int(a[1]) : 0, 'down'); },
    EVEN(a) { argc(a, 1); const x = num(a[0]); return Math.sign(x) * Math.ceil(Math.abs(x) / 2) * 2; },
    ODD(a) { argc(a, 1); const x = num(a[0]); const r = Math.ceil(Math.abs(x)); return (x < 0 ? -1 : 1) * (r % 2 ? r : r + 1); },
    SIGN: (a) => { argc(a, 1); return Math.sign(num(a[0])); },
    EXP: (a) => { argc(a, 1); return checkNum(Math.exp(num(a[0]))); },
    LN(a) { argc(a, 1); const x = num(a[0]); if (x <= 0) throw err(E.NUM); return fix(Math.log(x)); },
    LOG(a) { argc(a, 1, 2); const x = num(a[0]), b = a.length > 1 ? num(a[1]) : 10; if (x <= 0 || b <= 0 || b === 1) throw err(E.NUM); return fix(Math.log(x) / Math.log(b)); },
    LOG10(a) { argc(a, 1); const x = num(a[0]); if (x <= 0) throw err(E.NUM); return fix(Math.log10(x)); },
    SIN: (a) => { argc(a, 1); return fix(Math.sin(num(a[0]))); },
    COS: (a) => { argc(a, 1); return fix(Math.cos(num(a[0]))); },
    TAN: (a) => { argc(a, 1); return fix(Math.tan(num(a[0]))); },
    ASIN: (a) => { argc(a, 1); return checkNum(Math.asin(num(a[0]))); },
    ACOS: (a) => { argc(a, 1); return checkNum(Math.acos(num(a[0]))); },
    ATAN: (a) => { argc(a, 1); return fix(Math.atan(num(a[0]))); },
    ATAN2: (a) => { argc(a, 2); return fix(Math.atan2(num(a[1]), num(a[0]))); },
    RADIANS: (a) => { argc(a, 1); return fix((num(a[0]) * Math.PI) / 180); },
    DEGREES: (a) => { argc(a, 1); return fix((num(a[0]) * 180) / Math.PI); },
    FACT(a) { argc(a, 1); const n = int(a[0]); if (n < 0 || n > 170) throw err(E.NUM); let f = 1; for (let i = 2; i <= n; i++) f *= i; return f; },
    COMBIN(a) { argc(a, 2); const n = int(a[0]), k = int(a[1]); if (n < 0 || k < 0 || k > n) throw err(E.NUM); let c = 1; for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i; return Math.round(c); },
    GCD(a) { const g = (x, y) => (y ? g(y, x % y) : x); return nums(a).map((x) => Math.abs(Math.trunc(x))).reduce(g, 0); },
    LCM(a) { const g = (x, y) => (y ? g(y, x % y) : x); return nums(a).map((x) => Math.abs(Math.trunc(x))).reduce((x, y) => (x && y ? (x * y) / g(x, y) : 0), 1); },
    QUOTIENT(a) { argc(a, 2); const y = num(a[1]); if (y === 0) throw err(E.DIV0); return Math.trunc(num(a[0]) / y); },

    REPT(a) { argc(a, 2); const n = int(a[1]); if (n < 0 || n * str(a[0]).length > 32767) throw err(E.VALUE); return str(a[0]).repeat(n); },
    SEARCH(a) { argc(a, 2, 3); const i = str(a[1]).toLowerCase().indexOf(str(a[0]).toLowerCase(), a.length > 2 ? num(a[2]) - 1 : 0); if (i < 0) throw err(E.VALUE); return i + 1; },
    REPLACE(a) { argc(a, 4); const s = str(a[0]), st = int(a[1]), n = int(a[2]); if (st < 1 || n < 0) throw err(E.VALUE); return s.slice(0, st - 1) + str(a[3]) + s.slice(st - 1 + n); },
    EXACT: (a) => { argc(a, 2); return str(a[0]) === str(a[1]); },
    TEXT: (a) => { argc(a, 2); return formatPattern(scalar(a[0]), str(a[1])); },
    CHAR(a) { argc(a, 1); const n = int(a[0]); if (n < 1 || n > 0x10ffff) throw err(E.VALUE); return String.fromCodePoint(n); },
    CODE(a) { argc(a, 1); const s = str(a[0]); if (!s) throw err(E.VALUE); return s.codePointAt(0); },
    T: (a) => { argc(a, 1); const v = scalar(a[0]); return typeof v === 'string' ? v : ''; },
    N: (a) => { argc(a, 1); const v = scalar(a[0]); return typeof v === 'number' ? v : v === true ? 1 : 0; },
    NA: () => { throw err(E.NA); },

    XOR: (a) => flat(a).filter((v) => v != null && typeof v !== 'string').reduce((s, v) => s + (bool(v) ? 1 : 0), 0) % 2 === 1,
    ISEVEN: (a) => { argc(a, 1); return Math.trunc(num(a[0])) % 2 === 0; },
    ISODD: (a) => { argc(a, 1); return Math.abs(Math.trunc(num(a[0])) % 2) === 1; },
    ISLOGICAL: (a) => { argc(a, 1); return typeof scalar(a[0]) === 'boolean'; },
    ISNONTEXT: (a) => { argc(a, 1); return typeof scalar(a[0]) !== 'string'; },

    HLOOKUP(a) {
      argc(a, 3, 4);
      const key = scalar(a[0]);
      const rows = needRange(a[1]).rows;
      const row = int(a[2]);
      const approx = a.length > 3 ? bool(a[3]) : true;
      if (row < 1 || row > rows.length) throw err(E.REF);
      let hit = -1;
      for (let i = 0; i < rows[0].length; i++) {
        const v = rows[0][i];
        if (v == null || v instanceof FError) continue;
        if (approx) {
          if (typeof v === typeof key && compare(v, key) <= 0) hit = i;
        } else if (eq(v, key)) {
          hit = i;
          break;
        }
      }
      if (hit < 0) throw err(E.NA);
      return scalar(rows[row - 1][hit]);
    },
    ROWS: (a) => { argc(a, 1); return needRange(a[0]).rows.length; },
    COLUMNS: (a) => { argc(a, 1); return needRange(a[0]).rows[0].length; },

    WEEKNUM(a) {
      argc(a, 1, 2);
      const s = Math.floor(num(a[0]));
      const type = a.length > 1 ? int(a[1]) : 1;
      if (type === 21) return isoWeek(s);
      const jan1 = toSerial(fromSerial(s).y, 1, 1);
      const wd = fromSerial(jan1).wd;
      return Math.floor((s - jan1 + (type === 2 ? (wd + 6) % 7 : wd)) / 7) + 1;
    },
    ISOWEEKNUM: (a) => { argc(a, 1); return isoWeek(num(a[0])); },
    NETWORKDAYS(a) {
      argc(a, 2, 3);
      let s = Math.floor(num(a[0]));
      let e = Math.floor(num(a[1]));
      const sign = s > e ? -1 : 1;
      if (s > e) [s, e] = [e, s];
      if (e - s > 400000) throw err(E.NUM);
      const free = holidaySet(a[2]);
      let n = 0;
      for (let d = s; d <= e; d++) if (isWorkday(d) && !free.has(d)) n++;
      return sign * n;
    },
    WORKDAY(a) {
      argc(a, 2, 3);
      let d = Math.floor(num(a[0]));
      let left = int(a[1]);
      if (Math.abs(left) > 100000) throw err(E.NUM);
      const free = holidaySet(a[2]);
      const step = left < 0 ? -1 : 1;
      while (left !== 0) {
        d += step;
        if (isWorkday(d) && !free.has(d)) left -= step;
      }
      return d;
    },
    EDATE: (a) => { argc(a, 2); return addMonths(Math.floor(num(a[0])), int(a[1]), false); },
    EOMONTH: (a) => { argc(a, 2); return addMonths(Math.floor(num(a[0])), int(a[1]), true); },
    DATEDIF(a) {
      argc(a, 3);
      const s = Math.floor(num(a[0]));
      const e = Math.floor(num(a[1]));
      if (s > e) throw err(E.NUM);
      const d1 = fromSerial(s);
      const d2 = fromSerial(e);
      const months = (d2.y - d1.y) * 12 + d2.m - d1.m - (d2.d < d1.d ? 1 : 0);
      switch (str(a[2]).toUpperCase()) {
        case 'D': return e - s;
        case 'M': return months;
        case 'Y': case 'J': return Math.floor(months / 12);
        case 'YM': case 'JM': return months % 12;
        case 'MD': return e - addMonths(s, months, false);
        case 'YD': case 'JD': return e - addMonths(s, Math.floor(months / 12) * 12, false);
        default: throw err(E.NUM);
      }
    },
    HOUR: (a) => { argc(a, 1); return Math.floor(daySeconds(num(a[0])) / 3600); },
    MINUTE: (a) => { argc(a, 1); return Math.floor((daySeconds(num(a[0])) % 3600) / 60); },
    SECOND: (a) => { argc(a, 1); return daySeconds(num(a[0])) % 60; },
    TIME: (a) => { argc(a, 3); return fix((((int(a[0]) * 3600 + int(a[1]) * 60 + int(a[2])) % 86400) + 86400) % 86400 / 86400); },

    PMT: (a) => { argc(a, 3, 5); return checkNum(pmtCalc(num(a[0]), num(a[1]), num(a[2]), a.length > 3 ? num(a[3]) : 0, a.length > 4 && num(a[4]) ? 1 : 0)); },
    FV: (a) => { argc(a, 3, 5); return checkNum(fvCalc(num(a[0]), num(a[1]), num(a[2]), a.length > 3 ? num(a[3]) : 0, a.length > 4 && num(a[4]) ? 1 : 0)); },
    PV(a) {
      argc(a, 3, 5);
      const rate = num(a[0]), n = num(a[1]), pmt = num(a[2]), fv = a.length > 3 ? num(a[3]) : 0, type = a.length > 4 && num(a[4]) ? 1 : 0;
      if (rate === 0) return fix(-(fv + pmt * n));
      const q = Math.pow(1 + rate, n);
      return checkNum(-(fv + (pmt * (1 + rate * type) * (q - 1)) / rate) / q);
    },
    NPER(a) {
      argc(a, 3, 5);
      const rate = num(a[0]), pmt = num(a[1]), pv = num(a[2]), fv = a.length > 3 ? num(a[3]) : 0, type = a.length > 4 && num(a[4]) ? 1 : 0;
      if (rate === 0) { if (pmt === 0) throw err(E.NUM); return fix(-(pv + fv) / pmt); }
      const z = pmt * (1 + rate * type);
      const x = (z - fv * rate) / (z + pv * rate);
      if (!(x > 0)) throw err(E.NUM);
      return fix(Math.log(x) / Math.log(1 + rate));
    },
    RATE(a) {
      argc(a, 3, 6);
      const n = num(a[0]), pmt = num(a[1]), pv = num(a[2]), fv = a.length > 3 ? num(a[3]) : 0, type = a.length > 4 && num(a[4]) ? 1 : 0;
      const guess = a.length > 5 ? num(a[5]) : 0.1;
      return fix(solve((r) => (Math.abs(r) < 1e-10 ? pv + pmt * n + fv : fvCalc(r, n, pmt, pv, type) - fv), guess));
    },
    IPMT: (a) => { argc(a, 4, 6); return checkNum(ipmtCalc(num(a[0]), num(a[1]), num(a[2]), num(a[3]), a.length > 4 ? num(a[4]) : 0, a.length > 5 && num(a[5]) ? 1 : 0)); },
    PPMT(a) {
      argc(a, 4, 6);
      const fv = a.length > 4 ? num(a[4]) : 0, type = a.length > 5 && num(a[5]) ? 1 : 0;
      return checkNum(pmtCalc(num(a[0]), num(a[2]), num(a[3]), fv, type) - ipmtCalc(num(a[0]), num(a[1]), num(a[2]), num(a[3]), fv, type));
    },
    NPV(a) {
      if (a.length < 2) throw err(E.VALUE);
      const rate = num(a[0]);
      if (rate === -1) throw err(E.DIV0);
      return fix(nums(a.slice(1)).reduce((s, x, i) => s + x / Math.pow(1 + rate, i + 1), 0));
    },
    IRR(a) {
      argc(a, 1, 2);
      const flows = nums([needRange(a[0])]);
      if (!flows.some((x) => x > 0) || !flows.some((x) => x < 0)) throw err(E.NUM);
      return fix(solve((r) => flows.reduce((s, x, i) => s + x / Math.pow(1 + r, i), 0), a.length > 1 ? num(a[1]) : 0.1));
    },
    SLN(a) { argc(a, 3); const life = num(a[2]); if (life === 0) throw err(E.DIV0); return fix((num(a[0]) - num(a[1])) / life); },
  });

  Object.assign(LAZY, {
    IFS(args, ev) {
      if (!args.length || args.length % 2) throw err(E.VALUE);
      for (let i = 0; i < args.length; i += 2) if (bool(ev(args[i]))) return ev(args[i + 1]);
      throw err(E.NA);
    },
    SWITCH(args, ev) {
      if (args.length < 3) throw err(E.VALUE);
      const key = scalar(ev(args[0]));
      let i = 1;
      for (; i + 1 < args.length; i += 2) if (eq(scalar(ev(args[i])), key)) return ev(args[i + 1]);
      if (i < args.length) return ev(args[i]);
      throw err(E.NA);
    },
    IFNA(args, ev) {
      if (args.length !== 2) throw err(E.VALUE);
      try {
        return scalar(ev(args[0]));
      } catch (e) {
        if (e instanceof FError && e.code === E.NA) return ev(args[1]);
        throw e;
      }
    },
    ISNA(args, ev) {
      if (args.length !== 1) throw err(E.VALUE);
      try {
        scalar(ev(args[0]));
        return false;
      } catch (e) {
        if (e instanceof FError) return e.code === E.NA;
        throw e;
      }
    },
    CHOOSE(args, ev) {
      if (args.length < 2) throw err(E.VALUE);
      const i = Math.trunc(num(ev(args[0])));
      if (i < 1 || i >= args.length) throw err(E.VALUE);
      return ev(args[i]);
    },
    ROW(args) {
      if (args.length !== 1 || (args[0].t !== 'ref' && args[0].t !== 'range')) throw err(E.VALUE);
      return (args[0].t === 'ref' ? args[0].r : args[0].r1) + 1;
    },
    COLUMN(args) {
      if (args.length !== 1 || (args[0].t !== 'ref' && args[0].t !== 'range')) throw err(E.VALUE);
      return (args[0].t === 'ref' ? args[0].c : args[0].c1) + 1;
    },
  });

  Object.assign(ALIAS, {
    'SOMMEN.ALS': 'SUMIFS', 'AANTALLEN.ALS': 'COUNTIFS', 'GEMIDDELDEN.ALS': 'AVERAGEIFS', 'MAX.ALS.VOORWAARDEN': 'MAXIFS', 'MIN.ALS.VOORWAARDEN': 'MINIFS',
    SOMPRODUCT: 'SUMPRODUCT', KWADRATENSOM: 'SUMSQ', MODUS: 'MODE', 'MODE.SNGL': 'MODE', 'MODUS.ENKELV': 'MODE',
    'VAR.S': 'VAR', 'VAR.P': 'VARP', 'STDEV.P': 'STDEVP', 'STDEV.S': 'STDEV', GROOTSTE: 'LARGE', KLEINSTE: 'SMALL', RANG: 'RANK', 'RANK.EQ': 'RANK', 'RANG.GELIJK': 'RANK',
    PERCENTIEL: 'PERCENTILE', 'PERCENTILE.INC': 'PERCENTILE', 'PERCENTIEL.INC': 'PERCENTILE', KWARTIEL: 'QUARTILE', 'QUARTILE.INC': 'QUARTILE', 'KWARTIEL.INC': 'QUARTILE',
    CORRELATIE: 'CORREL',
    'AFRONDEN.N.VEELVOUD': 'MROUND', 'AFRONDEN.BOVEN': 'CEILING', 'AFRONDEN.BENEDEN': 'FLOOR', GEHEEL: 'TRUNC', ONEVEN: 'ODD', 'POS.NEG': 'SIGN',
    BOOGSIN: 'ASIN', BOOGCOS: 'ACOS', BOOGTAN: 'ATAN', BOOGTAN2: 'ATAN2', RADIALEN: 'RADIANS', GRADEN: 'DEGREES', FACULTEIT: 'FACT', COMBINATIES: 'COMBIN', GGD: 'GCD', KGV: 'LCM',
    HERHALING: 'REPT', 'VIND.SPEC': 'SEARCH', VERVANGEN: 'REPLACE', GELIJK: 'EXACT', TEKST: 'TEXT', TEKEN: 'CHAR', NB: 'NA',
    'EX.OF': 'XOR', 'IS.EVEN': 'ISEVEN', 'IS.ONEVEN': 'ISODD', ISLOGISCH: 'ISLOGICAL', ISGEENTEKST: 'ISNONTEXT', ISNB: 'ISNA',
    'ALS.VOORWAARDEN': 'IFS', SCHAKELEN: 'SWITCH', 'ALS.NB': 'IFNA', KIEZEN: 'CHOOSE',
    'HORIZ.ZOEKEN': 'HLOOKUP', RIJEN: 'ROWS', KOLOMMEN: 'COLUMNS', RIJ: 'ROW', KOLOM: 'COLUMN',
    WEEKNUMMER: 'WEEKNUM', 'ISO.WEEKNUMMER': 'ISOWEEKNUM', 'NETTO.WERKDAGEN': 'NETWORKDAYS', WERKDAG: 'WORKDAY', 'ZELFDE.DAG': 'EDATE', 'LAATSTE.DAG': 'EOMONTH',
    DATUMVERSCHIL: 'DATEDIF', UUR: 'HOUR', MINUUT: 'MINUTE', SECONDE: 'SECOND', TIJD: 'TIME',
    BET: 'PMT', TW: 'FV', HW: 'PV', RENTE: 'RATE', IBET: 'IPMT', PBET: 'PPMT', NHW: 'NPV', IR: 'IRR', 'LIN.AFSCHR': 'SLN',
  });

  /* ---------- Evaluator ----------
     ctx.cell(c, r, sheet)            → waarde van één cel (of FError)
     ctx.range(c1, r1, c2, r2, sheet) → 2D-array; r2 < 0 betekent "tot de laatste rij" */
  function evaluate(ast, ctx) {
    function ev(n) {
      switch (n.t) {
        case 'num':
        case 'str':
        case 'bool':
          return n.v;
        case 'err':
          throw err(n.v);
        case 'ref': {
          const v = ctx.cell(n.c, n.r, n.sheet);
          if (v instanceof FError) throw v;
          return v;
        }
        case 'range':
          return { isRange: true, rows: ctx.range(n.c1, n.r1, n.c2, n.r2, n.sheet) };
        case 'un': {
          const v = num(ev(n.a));
          return n.op === '-' ? -v : v;
        }
        case 'pct':
          return fix(num(ev(n.a)) / 100);
        case 'bin':
          return binop(n.op, scalar(ev(n.a)), scalar(ev(n.b)));
        case 'call': {
          const name = ALIAS[n.name] || n.name;
          if (LAZY[name]) return LAZY[name](n.args, ev);
          const f = Object.prototype.hasOwnProperty.call(FUNCS, name) ? FUNCS[name] : null;
          if (!f) throw err(E.NAME);
          return f(n.args.map(ev));
        }
      }
      throw err(E.SYNTAX);
    }
    return scalar(ev(ast));
  }

  /* ---------- Verwijzingen herschrijven ---------- */
  const refText = (t) => (t.ac ? '$' : '') + colName(t.c) + (t.ar ? '$' : '') + (t.r + 1);

  function rewrite(formula, fn) {
    if (typeof formula !== 'string' || formula[0] !== '=') return formula;
    const src = formula.slice(1);
    let toks;
    try {
      toks = tokenize(src);
    } catch (e) {
      return formula;
    }
    const edits = fn(toks) || [];
    edits.sort((a, b) => b.s - a.s);
    let out = src;
    for (const ed of edits) out = out.slice(0, ed.s) + ed.text + out.slice(ed.e);
    return '=' + out;
  }

  /* Verschuift relatieve verwijzingen (kopiëren, vullen). */
  function shift(formula, dr, dc) {
    if (!dr && !dc) return formula;
    return rewrite(formula, (toks) => {
      const edits = [];
      for (const t of toks) {
        if (t.t === 'ref') {
          const c = t.ac ? t.c : t.c + dc;
          const r = t.ar ? t.r : t.r + dr;
          edits.push({ s: t.s, e: t.e, text: c < 0 || r < 0 ? E.REF : refText({ ac: t.ac, ar: t.ar, c, r }) });
        } else if (t.t === 'colrange') {
          const c1 = t.a1 ? t.c1 : t.c1 + dc;
          const c2 = t.a2 ? t.c2 : t.c2 + dc;
          edits.push({
            s: t.s, e: t.e,
            text: c1 < 0 || c2 < 0 ? E.REF : (t.a1 ? '$' : '') + colName(c1) + ':' + (t.a2 ? '$' : '') + colName(c2),
          });
        }
      }
      return edits;
    });
  }

  /* Past verwijzingen aan na het invoegen (n = 1) of verwijderen (n = -1) van een rij of kolom.
     affects(sheetNaamOfNull) bepaalt of een verwijzing naar het gewijzigde blad wijst. */
  function adjust(formula, op, affects) {
    const key = op.axis === 'row' ? 'r' : 'c';
    const at = op.at;
    return rewrite(formula, (toks) => {
      const edits = [];
      const sheetOf = (k) => (k > 0 && toks[k - 1].t === 'sheet' ? toks[k - 1].v : null);
      for (let k = 0; k < toks.length; k++) {
        const t = toks[k];
        if (t.t === 'colrange') {
          if (op.axis !== 'col' || !affects(sheetOf(k))) continue;
          let c1 = t.c1, c2 = t.c2;
          if (op.n > 0) {
            if (c1 >= at) c1++;
            if (c2 >= at) c2++;
          } else {
            if (c1 === at && c2 === at) { edits.push({ s: t.s, e: t.e, text: E.REF }); continue; }
            if (c1 > at) c1--;
            if (c2 >= at) c2--;
          }
          edits.push({ s: t.s, e: t.e, text: (t.a1 ? '$' : '') + colName(c1) + ':' + (t.a2 ? '$' : '') + colName(c2) });
          continue;
        }
        if (t.t !== 'ref') continue;
        const sheet = sheetOf(k);
        const b = toks[k + 1] && toks[k + 1].t === 'op' && toks[k + 1].v === ':' && toks[k + 2] && toks[k + 2].t === 'ref' ? toks[k + 2] : null;
        if (b) k += 2;
        if (!affects(sheet)) continue;
        if (!b) {
          let v = t[key];
          if (op.n > 0) { if (v >= at) v++; }
          else if (v === at) { edits.push({ s: t.s, e: t.e, text: E.REF }); continue; }
          else if (v > at) v--;
          edits.push({ s: t.s, e: t.e, text: refText({ ...t, [key]: v }) });
        } else {
          // Bereik: begin en eind bewegen mee; een bereik dat helemaal verdwijnt wordt #VERW!
          const swap = t[key] > b[key];
          const lo = swap ? b : t;
          const hi = swap ? t : b;
          let v1 = lo[key], v2 = hi[key];
          if (op.n > 0) {
            if (v1 >= at) v1++;
            if (v2 >= at) v2++;
          } else {
            if (v1 === at && v2 === at) { edits.push({ s: t.s, e: b.e, text: E.REF }); continue; }
            if (v1 > at) v1--;
            if (v2 >= at) v2--;
          }
          edits.push({ s: lo.s, e: lo.e, text: refText({ ...lo, [key]: v1 }) });
          edits.push({ s: hi.s, e: hi.e, text: refText({ ...hi, [key]: v2 }) });
        }
      }
      return edits;
    });
  }

  const sheetToken = (name) => (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(name) && !/^[A-Za-z]{1,3}\d+$/.test(name) ? name : "'" + name + "'") + '!';

  function renameSheet(formula, oldName, newName) {
    return rewrite(formula, (toks) =>
      toks
        .filter((t) => t.t === 'sheet' && t.v.toLowerCase() === oldName.toLowerCase())
        .map((t) => ({ s: t.s, e: t.e, text: sheetToken(newName) }))
    );
  }

  const api = {
    FError, E, colName, colIndex, addr, parseAddr, parseNumber, parseLiteral, format, formatPattern,
    tokenize, parse, evaluate, shift, adjust, renameSheet, sheetToken, toSerial, fromSerial,
    functionNames: () => Object.keys(FUNCS).concat(Object.keys(LAZY)).sort(),
    /* Nederlandse (en andere) namen → de naam waaronder de functie bekend is; voor omzetters naar andere bestandstypen. */
    aliases: () => ({ ...ALIAS }),
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PillarFormula = api;
})(typeof window !== 'undefined' ? window : globalThis);
