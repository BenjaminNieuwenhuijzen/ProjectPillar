/* Pillar Sheets — rekenwerk rond het blad zelf: bereiken, samengevoegde cellen, randen,
   voorwaardelijke opmaak, gegevensvalidatie, filter en zoeken. Pure module zonder DOM. */
(function (root) {
  'use strict';
  const F = typeof module !== 'undefined' && module.exports ? require('./formula.js') : root.PillarFormula;

  /* ---------- Bereiken ---------- */
  /* 'B2' of 'B2:D9' (met of zonder $) → { r1, c1, r2, c2 }, nul-gebaseerd; anders null. */
  function parseRange(text) {
    const m = /^\s*\$?([A-Za-z]{1,3})\$?(\d{1,5})(?:\s*:\s*\$?([A-Za-z]{1,3})\$?(\d{1,5}))?\s*$/.exec(String(text == null ? '' : text));
    if (!m) return null;
    const c1 = F.colIndex(m[1].toUpperCase());
    const r1 = +m[2] - 1;
    const c2 = m[3] ? F.colIndex(m[3].toUpperCase()) : c1;
    const r2 = m[3] ? +m[4] - 1 : r1;
    if (r1 < 0 || r2 < 0) return null;
    return { r1: Math.min(r1, r2), c1: Math.min(c1, c2), r2: Math.max(r1, r2), c2: Math.max(c1, c2) };
  }
  const rangeText = (g) => F.addr(g.c1, g.r1) + (g.r1 !== g.r2 || g.c1 !== g.c2 ? ':' + F.addr(g.c2, g.r2) : '');
  const inRange = (g, r, c) => r >= g.r1 && r <= g.r2 && c >= g.c1 && c <= g.c2;
  const overlaps = (a, b) => a.r1 <= b.r2 && a.r2 >= b.r1 && a.c1 <= b.c2 && a.c2 >= b.c1;

  /* Een bereik na het invoegen (n = 1) of verwijderen (n = -1) van één rij of kolom op positie at.
     Geeft null als het bereik helemaal verdwijnt. */
  function adjustRange(g, axis, at, n) {
    const out = { ...g };
    const a = axis === 'row' ? 'r1' : 'c1';
    const b = axis === 'row' ? 'r2' : 'c2';
    if (n > 0) {
      if (at <= out[a]) {
        out[a]++;
        out[b]++;
      } else if (at <= out[b]) out[b]++;
    } else {
      if (at < out[a]) {
        out[a]--;
        out[b]--;
      } else if (at <= out[b]) {
        out[b]--;
        if (out[b] < out[a]) return null;
      }
    }
    return out;
  }
  function adjustRangeText(text, axis, at, n) {
    const g = parseRange(text);
    if (!g) return text;
    const out = adjustRange(g, axis, at, n);
    return out ? rangeText(out) : null;
  }

  /* ---------- Samengevoegde cellen ----------
     merge = { r, c, rs, cs }: linkerbovencel en het aantal rijen en kolommen. */
  const mergeRange = (m) => ({ r1: m.r, c1: m.c, r2: m.r + m.rs - 1, c2: m.c + m.cs - 1 });
  function mergeAt(merges, r, c) {
    if (!merges) return null;
    for (const m of merges) if (r >= m.r && r < m.r + m.rs && c >= m.c && c < m.c + m.cs) return m;
    return null;
  }
  /* Rekt een bereik op tot elke geraakte samenvoeging er helemaal in valt. */
  function expandRange(merges, g) {
    const out = { ...g };
    if (!merges || !merges.length) return out;
    let grew = true;
    while (grew) {
      grew = false;
      for (const m of merges) {
        const mg = mergeRange(m);
        if (!overlaps(out, mg)) continue;
        if (mg.r1 < out.r1) { out.r1 = mg.r1; grew = true; }
        if (mg.c1 < out.c1) { out.c1 = mg.c1; grew = true; }
        if (mg.r2 > out.r2) { out.r2 = mg.r2; grew = true; }
        if (mg.c2 > out.c2) { out.c2 = mg.c2; grew = true; }
      }
    }
    return out;
  }
  /* Gooit ongeldige en overlappende samenvoegingen weg (bijvoorbeeld uit een beschadigd bestand). */
  function cleanMerges(merges, rows, cols) {
    const out = [];
    for (const m of Array.isArray(merges) ? merges : []) {
      if (!m) continue;
      const x = { r: m.r | 0, c: m.c | 0, rs: m.rs | 0, cs: m.cs | 0 };
      if (x.r < 0 || x.c < 0 || x.rs < 1 || x.cs < 1 || (x.rs === 1 && x.cs === 1)) continue;
      if (x.r + x.rs > rows || x.c + x.cs > cols) continue;
      if (out.some((o) => overlaps(mergeRange(o), mergeRange(x)))) continue;
      out.push(x);
    }
    return out;
  }
  function adjustMerges(merges, axis, at, n) {
    const out = [];
    for (const m of merges || []) {
      const g = adjustRange(mergeRange(m), axis, at, n);
      if (!g) continue;
      const x = { r: g.r1, c: g.c1, rs: g.r2 - g.r1 + 1, cs: g.c2 - g.c1 + 1 };
      if (x.rs > 1 || x.cs > 1) out.push(x);
    }
    return out;
  }

  /* ---------- Randen ----------
     Elke cel bewaart haar eigen zijden in s.bd = { t, r, b, l }. Een lijn tussen twee cellen kan
     dus bij allebei horen; wie een zijde zet, wist daarom de overkant bij de buur.
     Geeft een lijst { r, c, side, line } terug; line null betekent wissen. Cellen buiten het
     blad mag de aanroeper overslaan. */
  const OPPOSITE = { t: 'b', b: 't', l: 'r', r: 'l' };
  const STEP = { t: [-1, 0], b: [1, 0], l: [0, -1], r: [0, 1] };
  function borderPatch(g, preset, line) {
    const out = [];
    const set = (r, c, side, value) => {
      out.push({ r, c, side, line: value });
      out.push({ r: r + STEP[side][0], c: c + STEP[side][1], side: OPPOSITE[side], line: null });
    };
    for (let r = g.r1; r <= g.r2; r++) {
      for (let c = g.c1; c <= g.c2; c++) {
        const edge = { t: r === g.r1, b: r === g.r2, l: c === g.c1, r: c === g.c2 };
        for (const side of ['t', 'r', 'b', 'l']) {
          const outer = edge[side];
          let hit;
          switch (preset) {
            case 'all': hit = true; break;
            case 'none': hit = true; break;
            case 'outer': hit = outer; break;
            case 'inner': hit = !outer; break;
            case 'horizontal': hit = !outer && (side === 't' || side === 'b'); break;
            case 'vertical': hit = !outer && (side === 'l' || side === 'r'); break;
            case 'top': hit = side === 't' && outer; break;
            case 'bottom': hit = side === 'b' && outer; break;
            case 'left': hit = side === 'l' && outer; break;
            case 'right': hit = side === 'r' && outer; break;
            default: hit = false;
          }
          /* Binnenlijnen maar één keer zetten: bij de cel links of boven de lijn. */
          if (hit && !outer && (side === 't' || side === 'l') && preset !== 'none') continue;
          if (hit) set(r, c, side, preset === 'none' ? null : line);
        }
      }
    }
    return out;
  }
  const BORDER_STYLES = ['solid', 'dashed', 'dotted', 'double'];
  /* Maakt van een opgeslagen lijn veilige CSS, of '' als de lijn niet klopt. */
  function borderCss(b) {
    if (!b || typeof b !== 'object') return '';
    const st = BORDER_STYLES.includes(b.st) ? b.st : 'solid';
    let w = Math.max(1, Math.min(3, b.w | 0 || 1));
    if (st === 'double') w = 3;
    const c = typeof b.c === 'string' && /^#[0-9a-f]{3,8}$/i.test(b.c) ? b.c : '#000000';
    return w + 'px ' + st + ' ' + c;
  }

  /* ---------- Voorwaardelijke opmaak ---------- */
  function hexRgb(hex) {
    let h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h.split('').map((x) => x + x).join('');
    const n = parseInt(h.slice(0, 6), 16);
    return Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [255, 255, 255];
  }
  function mixColor(a, b, t) {
    const x = hexRgb(a);
    const y = hexRgb(b);
    t = Math.max(0, Math.min(1, t));
    return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
  }
  /* Kiest zwart of wit als leesbare tekstkleur op een achtergrond. */
  function contrast(hex) {
    const [r, g, b] = hexRgb(hex);
    return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#1d1c22' : '#ffffff';
  }

  const CF_OPS = {
    gt: 'Groter dan', ge: 'Groter dan of gelijk aan', lt: 'Kleiner dan', le: 'Kleiner dan of gelijk aan',
    eq: 'Gelijk aan', ne: 'Niet gelijk aan', between: 'Tussen', notBetween: 'Niet tussen',
    contains: 'Tekst bevat', notContains: 'Tekst bevat niet', begins: 'Tekst begint met', ends: 'Tekst eindigt op',
    blank: 'Cel is leeg', notBlank: 'Cel is niet leeg', dup: 'Dubbele waarden', unique: 'Unieke waarden',
    top: 'Hoogste N', bottom: 'Laagste N', above: 'Boven het gemiddelde', below: 'Onder het gemiddelde',
  };
  /* Hoeveel waarden een voorwaarde nodig heeft. */
  const CF_ARGS = { between: 2, notBetween: 2, blank: 0, notBlank: 0, dup: 0, unique: 0, above: 0, below: 0 };
  const cfArgs = (op) => (op in CF_ARGS ? CF_ARGS[op] : 1);

  const isBlank = (v) => v == null || v === '';
  const isErr = (v) => v instanceof F.FError;
  const norm = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : v);
  const textOf = (v) => (isBlank(v) || isErr(v) ? '' : typeof v === 'number' ? F.format(v) : typeof v === 'boolean' ? (v ? 'WAAR' : 'ONWAAR') : String(v));
  const operand = (raw) => (raw == null || raw === '' ? null : F.parseLiteral(String(raw)).v);

  function cmp(v, x) {
    if (typeof v === 'number' && typeof x === 'number') return v < x ? -1 : v > x ? 1 : 0;
    if (typeof v === 'string' && typeof x === 'string') return v.localeCompare(x, 'nl', { sensitivity: 'base', numeric: true });
    return null;
  }

  /* Toetst één waarde aan een celregel. stats bevat wat over het hele bereik is uitgerekend. */
  function cellRuleHit(rule, v, stats) {
    const op = rule.op;
    if (op === 'blank') return isBlank(v);
    if (op === 'notBlank') return !isBlank(v);
    if (isBlank(v) || isErr(v)) return false;
    const a = operand(rule.v1);
    const b = operand(rule.v2);
    switch (op) {
      case 'gt': return cmp(v, a) > 0;
      case 'ge': { const k = cmp(v, a); return k != null && k >= 0; }
      case 'lt': return cmp(v, a) < 0;
      case 'le': { const k = cmp(v, a); return k != null && k <= 0; }
      case 'eq': return norm(v) === norm(a);
      case 'ne': return norm(v) !== norm(a);
      case 'between':
      case 'notBetween': {
        const lo = cmp(a, b) > 0 ? b : a;
        const hi = lo === a ? b : a;
        const k1 = cmp(v, lo);
        const k2 = cmp(v, hi);
        if (k1 == null || k2 == null) return false;
        const inside = k1 >= 0 && k2 <= 0;
        return op === 'between' ? inside : !inside;
      }
      case 'contains': return rule.v1 !== '' && rule.v1 != null && textOf(v).toLowerCase().includes(String(rule.v1).toLowerCase());
      case 'notContains': return !textOf(v).toLowerCase().includes(String(rule.v1 == null ? '' : rule.v1).toLowerCase());
      case 'begins': return textOf(v).toLowerCase().startsWith(String(rule.v1 == null ? '' : rule.v1).toLowerCase());
      case 'ends': return textOf(v).toLowerCase().endsWith(String(rule.v1 == null ? '' : rule.v1).toLowerCase());
      case 'dup': return stats.counts.get(norm(v)) > 1;
      case 'unique': return stats.counts.get(norm(v)) === 1;
      case 'top': return typeof v === 'number' && stats.sorted.length > 0 && v >= stats.sorted[Math.max(0, stats.sorted.length - stats.n)];
      case 'bottom': return typeof v === 'number' && stats.sorted.length > 0 && v <= stats.sorted[Math.min(stats.sorted.length - 1, stats.n - 1)];
      case 'above': return typeof v === 'number' && v > stats.mean;
      case 'below': return typeof v === 'number' && v < stats.mean;
      default: return false;
    }
  }

  /* Rekent alle regels van een blad uit.
     value(r, c) geeft de uitgerekende celwaarde; bounds = { rows, cols }.
     Geeft een Map van celadres → { c, bg, b, i, u, bar: { pct, color } }. De bovenste regel wint. */
  function evalRules(rules, value, bounds) {
    const out = new Map();
    const list = Array.isArray(rules) ? rules : [];
    for (let k = list.length - 1; k >= 0; k--) {
      const rule = list[k];
      const g = rule && parseRange(rule.range);
      if (!g) continue;
      g.r2 = Math.min(g.r2, bounds.rows - 1);
      g.c2 = Math.min(g.c2, bounds.cols - 1);
      if (g.r1 > g.r2 || g.c1 > g.c2) continue;
      const cells = [];
      const numbers = [];
      const counts = new Map();
      for (let r = g.r1; r <= g.r2; r++) {
        for (let c = g.c1; c <= g.c2; c++) {
          const v = value(r, c);
          cells.push([r, c, v]);
          if (typeof v === 'number') numbers.push(v);
          if (!isBlank(v) && !isErr(v)) counts.set(norm(v), (counts.get(norm(v)) || 0) + 1);
        }
      }
      const put = (r, c, style) => {
        const a = F.addr(c, r);
        out.set(a, Object.assign(out.get(a) || {}, style));
      };
      if (rule.kind === 'scale') {
        if (!numbers.length) continue;
        const sorted = numbers.slice().sort((x, y) => x - y);
        const lo = sorted[0];
        const hi = sorted[sorted.length - 1];
        const h = sorted.length >> 1;
        const mid = sorted.length % 2 ? sorted[h] : (sorted[h - 1] + sorted[h]) / 2;
        for (const [r, c, v] of cells) {
          if (typeof v !== 'number') continue;
          let bg;
          if (hi === lo) bg = rule.mid || rule.max;
          else if (rule.mid && mid > lo && mid < hi) bg = v <= mid ? mixColor(rule.min, rule.mid, (v - lo) / (mid - lo)) : mixColor(rule.mid, rule.max, (v - mid) / (hi - mid));
          else bg = mixColor(rule.min, rule.max, (v - lo) / (hi - lo));
          put(r, c, { bg, c: contrast(bg) });
        }
      } else if (rule.kind === 'bar') {
        if (!numbers.length) continue;
        const lo = Math.min(0, ...numbers);
        const hi = Math.max(0, ...numbers);
        for (const [r, c, v] of cells) {
          if (typeof v !== 'number') continue;
          put(r, c, { bar: { pct: hi === lo ? 0 : Math.round(((v - lo) / (hi - lo)) * 1000) / 10, color: rule.color || '#5b9bd5' } });
        }
      } else {
        const sorted = numbers.slice().sort((x, y) => x - y);
        const stats = {
          counts, sorted,
          n: Math.max(1, Math.trunc(+operand(rule.v1)) || 10),
          mean: numbers.length ? numbers.reduce((s, x) => s + x, 0) / numbers.length : 0,
        };
        const style = {};
        for (const key of ['c', 'bg', 'b', 'i', 'u']) if (rule.s && rule.s[key]) style[key] = rule.s[key];
        for (const [r, c, v] of cells) if (cellRuleHit(rule, v, stats)) put(r, c, style);
      }
    }
    return out;
  }

  /* Korte omschrijving van een regel voor de lijst in het venster. */
  function describeRule(rule) {
    if (rule.kind === 'scale') return 'Kleurenschaal';
    if (rule.kind === 'bar') return 'Gegevensbalken';
    const n = cfArgs(rule.op);
    const name = CF_OPS[rule.op] || rule.op;
    if (rule.op === 'top' || rule.op === 'bottom') return name.replace('N', String(rule.v1 || 10));
    return name + (n >= 1 ? ' ' + rule.v1 : '') + (n === 2 ? ' en ' + rule.v2 : '');
  }

  /* ---------- Gegevensvalidatie ----------
     rule = { range, type: 'list', list: [..] | src: 'D1:D9', strict } of
            { range, type: 'number' | 'whole', min, max, strict }.
     listValues: de toegestane waarden van een lijst (uit list of uit het bronbereik). */
  function validate(rule, value, listValues) {
    if (isBlank(value)) return true;
    if (rule.type === 'list') {
      const want = textOf(value).trim().toLowerCase();
      return (listValues || []).some((x) => String(x).trim().toLowerCase() === want);
    }
    if (typeof value !== 'number') return false;
    if (rule.type === 'whole' && !Number.isInteger(value)) return false;
    const min = rule.min == null || rule.min === '' ? null : +rule.min;
    const max = rule.max == null || rule.max === '' ? null : +rule.max;
    return (min == null || value >= min) && (max == null || value <= max);
  }
  function describeValidation(rule) {
    if (rule.type === 'list') return 'Kies een waarde uit de lijst.';
    const what = rule.type === 'whole' ? 'een geheel getal' : 'een getal';
    const min = rule.min == null || rule.min === '' ? null : rule.min;
    const max = rule.max == null || rule.max === '' ? null : rule.max;
    if (min != null && max != null) return 'Vul ' + what + ' in tussen ' + min + ' en ' + max + '.';
    if (min != null) return 'Vul ' + what + ' in van ' + min + ' of hoger.';
    if (max != null) return 'Vul ' + what + ' in van ' + max + ' of lager.';
    return 'Vul ' + what + ' in.';
  }

  /* ---------- Zoeken en vervangen ---------- */
  const reEsc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /* Maakt een zoekpatroon; opts: { matchCase, whole } (whole = de hele cel moet gelijk zijn). */
  function searchPattern(needle, opts) {
    if (needle == null || needle === '') return null;
    const body = reEsc(needle);
    return new RegExp(opts && opts.whole ? '^' + body + '$' : body, opts && opts.matchCase ? 'g' : 'gi');
  }
  function replaceIn(text, needle, replacement, opts) {
    const re = searchPattern(needle, opts);
    return re ? String(text).replace(re, () => String(replacement)) : String(text);
  }

  /* ---------- Automatisch filter ----------
     filter = { range: 'A1:D20', hide: { kolomindex: [weergavetekst, …] } }; de eerste rij is de koprij.
     Geeft de verborgen rijen terug. text(r, c) is de weergavetekst van een cel. */
  function filteredRows(filter, text, bounds) {
    const hidden = new Set();
    const g = filter && parseRange(filter.range);
    if (!g || !filter.hide) return hidden;
    const cols = Object.keys(filter.hide).map(Number).filter((c) => c >= g.c1 && c <= g.c2 && Array.isArray(filter.hide[c]) && filter.hide[c].length);
    if (!cols.length) return hidden;
    const sets = cols.map((c) => new Set(filter.hide[c].map(String)));
    const last = Math.min(g.r2, bounds.rows - 1);
    for (let r = g.r1 + 1; r <= last; r++) {
      if (cols.some((c, i) => sets[i].has(String(text(r, c))))) hidden.add(r);
    }
    return hidden;
  }

  /* ---------- Rekenen zonder scherm ----------
     Rekent een heel bestand door, voor omzetters en exports die geen Sheets-pagina hebben.
     Geeft { value(si, r, c), text(si, r, c), used(si) → { rows, cols } } terug (alles vanaf 0 geteld). */
  function calc(book) {
    const sheets = (book && Array.isArray(book.sheets) ? book.sheets : []).map((s) => (s && typeof s === 'object' ? s : {}));
    const cache = new Map();
    const visiting = new Set();
    const asts = new Map();
    const usedCache = new Map();
    const cellOf = (si, c, r) => (sheets[si] && sheets[si].cells && sheets[si].cells[F.addr(c, r)]) || null;
    const filled = (cell) => !!cell && cell.v != null && cell.v !== '';
    function used(si) {
      if (usedCache.has(si)) return usedCache.get(si);
      const out = { rows: 0, cols: 0 };
      const cells = (sheets[si] && sheets[si].cells) || {};
      for (const a in cells) {
        if (!filled(cells[a])) continue;
        const p = F.parseAddr(a);
        if (!p) continue;
        out.rows = Math.max(out.rows, p.r + 1);
        out.cols = Math.max(out.cols, p.c + 1);
      }
      usedCache.set(si, out);
      return out;
    }
    function ctx(si) {
      const resolve = (name) => {
        if (!name) return si;
        const i = sheets.findIndex((s) => String(s.name || '').toLowerCase() === String(name).toLowerCase());
        if (i < 0) throw new F.FError(F.E.REF);
        return i;
      };
      return {
        cell: (c, r, sheet) => at(resolve(sheet), c, r),
        range(c1, r1, c2, r2, sheet) {
          const i = resolve(sheet);
          if (r2 < 0) r2 = used(i).rows - 1;
          const rows = [];
          for (let r = r1; r <= r2; r++) {
            const row = [];
            for (let c = c1; c <= c2; c++) row.push(at(i, c, r));
            rows.push(row);
          }
          return rows;
        },
      };
    }
    function at(si, c, r) {
      const key = si + '!' + c + ',' + r;
      if (cache.has(key)) return cache.get(key);
      const cell = cellOf(si, c, r);
      let v = null;
      if (filled(cell)) {
        const raw = String(cell.v);
        if (cell.s && cell.s.fmt === 'text') v = raw;
        else if (raw[0] === '=' && raw.length > 1) {
          if (visiting.has(key)) return new F.FError(F.E.CIRC);
          visiting.add(key);
          try {
            let ast = asts.get(raw);
            if (ast === undefined) {
              try {
                ast = F.parse(raw.slice(1));
              } catch (e) {
                ast = e instanceof F.FError ? e : new F.FError(F.E.SYNTAX);
              }
              asts.set(raw, ast);
            }
            v = ast instanceof F.FError ? ast : F.evaluate(ast, ctx(si));
          } catch (e) {
            v = e instanceof F.FError ? e : new F.FError(F.E.SYNTAX);
          }
          visiting.delete(key);
        } else v = F.parseLiteral(raw).v;
      }
      cache.set(key, v);
      return v;
    }
    return {
      value: (si, r, c) => at(si, c, r),
      text(si, r, c) {
        const cell = cellOf(si, c, r);
        const s = (cell && cell.s) || {};
        return F.format(at(si, c, r), s.fmt, s.dec);
      },
      used,
    };
  }

  /* Zet een waarde als invoer in een blad, zoals iemand die zou typen: getallen met een komma, WAAR/ONWAAR,
     en tekst die op een getal of formule lijkt blijft tekst. */
  function putValue(sheet, r, c, value) {
    if (value == null || value === '') return;
    const a = F.addr(c, r);
    const cell = { v: '' };
    if (typeof value === 'number') {
      if (!isFinite(value)) return;
      cell.v = String(value).replace('.', ',');
      if (/e/i.test(cell.v)) cell.v = value.toFixed(10).replace(/\.?0+$/, '').replace('.', ',');
    } else if (typeof value === 'boolean') cell.v = value ? 'WAAR' : 'ONWAAR';
    else {
      const text = String(value);
      const lit = F.parseLiteral(text);
      cell.v = text;
      if (text[0] === '=' || text[0] === "'" || (typeof lit.v !== 'string' && !lit.fmt)) cell.s = { fmt: 'text' };
      else if (lit.fmt) cell.s = { fmt: lit.fmt };
    }
    sheet.cells[a] = cell;
  }

  const api = {
    parseRange, rangeText, inRange, overlaps, adjustRange, adjustRangeText,
    mergeRange, mergeAt, expandRange, cleanMerges, adjustMerges,
    borderPatch, borderCss, BORDER_STYLES,
    mixColor, contrast, CF_OPS, cfArgs, evalRules, describeRule,
    validate, describeValidation, searchPattern, replaceIn, filteredRows, calc, putValue,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PillarSheetOps = api;
})(typeof window !== 'undefined' ? window : globalThis);
