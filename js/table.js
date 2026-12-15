/* Pillar Base — rekenwerk zonder scherm: veldtypen, invoer lezen en tonen, sorteren, filteren en CSV.
   Werkt in de browser (window.PillarTable) en in Node (module.exports) voor de tests. */
(function (root) {
  'use strict';

  const TYPES = {
    text: 'Tekst', long: 'Lange tekst', number: 'Getal', money: 'Bedrag (€)', date: 'Datum',
    bool: 'Vinkje', choice: 'Keuzelijst', link: 'Koppeling of e-mail', ref: 'Verwijzing naar tabel',
  };
  const isEmpty = (v) => v === '' || v === null || v === undefined || (typeof v === 'number' && !isFinite(v));
  const pad = (n) => String(n).padStart(2, '0');

  /* ---------- Invoer lezen ---------- */
  /* Leest Nederlandse en Engelse schrijfwijzen: 1.234,56 · 1234.56 · € 12,50 · 15% */
  function parseNumber(input) {
    if (typeof input === 'number') return isFinite(input) ? input : null;
    let s = String(input == null ? '' : input).replace(/[\s €$£]/g, '').replace(/−/g, '-');
    if (!s) return null;
    let factor = 1;
    if (s.endsWith('%')) {
      factor = 0.01;
      s = s.slice(0, -1);
    }
    if (/^\(.*\)$/.test(s)) s = '-' + s.slice(1, -1);
    const dot = s.lastIndexOf('.');
    const comma = s.lastIndexOf(',');
    if (dot >= 0 && comma >= 0) {
      /* Het laatste teken is het decimaalteken, het andere scheidt duizendtallen. */
      s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    } else if (comma >= 0) {
      s = s.indexOf(',') === comma ? s.replace(',', '.') : s.replace(/,/g, '');
    } else if (dot >= 0 && /^-?\d{1,3}(\.\d{3})+$/.test(s)) {
      s = s.replace(/\./g, '');
    }
    if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return null;
    const n = Number(s) * factor;
    return isFinite(n) ? Math.round(n * 1e10) / 1e10 : null;
  }

  const MONTHS = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  const validDate = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate() && y >= 1 && y <= 9999;
  const iso = (y, m, d) => (validDate(y, m, d) ? String(y).padStart(4, '0') + '-' + pad(m) + '-' + pad(d) : '');
  const fullYear = (y) => (y < 100 ? (y < 50 ? 2000 + y : 1900 + y) : y);
  /* Leest 2026-12-15 · 15-12-2026 · 15/12/26 · 15 dec 2026 · 15 december. Geeft JJJJ-MM-DD of ''. */
  function parseDate(input, thisYear) {
    const s = String(input == null ? '' : input).trim().toLowerCase();
    if (!s) return '';
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[t ].*)?$/.exec(s);
    if (m) return iso(+m[1], +m[2], +m[3]);
    m = /^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2}|\d{4}))?$/.exec(s);
    if (m) return iso(m[3] ? fullYear(+m[3]) : thisYear || new Date().getFullYear(), +m[2], +m[1]);
    m = /^(\d{1,2})\s+([a-zé]+)\.?(?:\s+(\d{2}|\d{4}))?$/.exec(s);
    if (m) {
      const name = m[2].replace('maart', 'mrt');
      const month = MONTHS.findIndex((x) => name.startsWith(x)) + 1;
      if (month) return iso(m[3] ? fullYear(+m[3]) : thisYear || new Date().getFullYear(), month, +m[1]);
    }
    return '';
  }
  function parseBool(input) {
    if (typeof input === 'boolean') return input;
    return /^(ja|j|waar|true|yes|y|1|x|✓|✔|aan)$/i.test(String(input == null ? '' : input).trim());
  }
  /* Zet getypte tekst om naar de waarde die bij het veldtype wordt bewaard. */
  function parse(type, input) {
    const s = String(input == null ? '' : input);
    if (type === 'number' || type === 'money') {
      const n = parseNumber(s);
      return n === null ? '' : n;
    }
    if (type === 'date') return parseDate(s);
    if (type === 'bool') return parseBool(input);
    if (type === 'long') return s.replace(/\r\n?/g, '\n').trimEnd();
    return s.replace(/[\r\n]+/g, ' ').trim();
  }

  /* ---------- Waarden tonen ---------- */
  function formatNumber(n, decimals) {
    if (isEmpty(n) || typeof n !== 'number') return '';
    const fixed = decimals == null ? String(Math.round(n * 1e6) / 1e6) : n.toFixed(decimals);
    const [whole, frac] = fixed.replace('-', '').split('.');
    return (n < 0 && Number(fixed) !== 0 ? '-' : '') + whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (frac ? ',' + frac : '');
  }
  function format(type, value) {
    if (type === 'bool') return value === true ? 'Ja' : 'Nee';
    if (isEmpty(value)) return '';
    if (type === 'number') return typeof value === 'number' ? formatNumber(value) : String(value);
    if (type === 'money') return typeof value === 'number' ? '€ ' + formatNumber(value, 2) : String(value);
    if (type === 'date') {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
      return m ? m[3] + '-' + m[2] + '-' + m[1] : String(value);
    }
    return String(value);
  }
  /* Tekst waarmee de waarde in een invoerveld wordt bewerkt (zonder €-teken en punten). */
  function editText(type, value) {
    if (isEmpty(value)) return '';
    if ((type === 'number' || type === 'money') && typeof value === 'number') return String(value).replace('.', ',');
    if (type === 'bool') return value === true ? 'ja' : '';
    return type === 'date' ? format('date', value) : String(value);
  }
  /* Zet een bewaarde waarde om als het veld een ander type krijgt. */
  function convert(value, from, to) {
    if (from === to) return value;
    if (to === 'bool') return from === 'number' || from === 'money' ? !!value : parseBool(value);
    if (from === 'bool') return to === 'number' || to === 'money' ? (value === true ? 1 : '') : to === 'date' || to === 'ref' ? '' : value === true ? 'Ja' : '';
    if (from === 'ref' || to === 'ref') return '';
    if (isEmpty(value)) return '';
    if ((from === 'number' || from === 'money') && (to === 'number' || to === 'money')) return value;
    return parse(to, from === 'number' || from === 'money' ? editText(from, value) : format(from, value));
  }

  /* ---------- Sorteren ---------- */
  const collator = typeof Intl !== 'undefined' ? new Intl.Collator('nl', { numeric: true, sensitivity: 'base' }) : null;
  const compareText = (a, b) => (collator ? collator.compare(a, b) : a < b ? -1 : a > b ? 1 : 0);
  /* Lege waarden komen altijd achteraan, ook bij aflopend sorteren. text is de getoonde tekst (voor verwijzingen). */
  function compare(type, a, b, dir, textA, textB) {
    const sign = dir === 'desc' ? -1 : 1;
    if (type === 'bool') return sign * ((a === true ? 1 : 0) - (b === true ? 1 : 0));
    const ea = isEmpty(a);
    const eb = isEmpty(b);
    if (ea || eb) return ea && eb ? 0 : ea ? 1 : -1;
    if (type === 'number' || type === 'money') return sign * (a - b);
    if (type === 'date') return sign * (a < b ? -1 : a > b ? 1 : 0);
    return sign * compareText(String(textA == null ? a : textA), String(textB == null ? b : textB));
  }

  /* ---------- Filteren ---------- */
  const OPS = {
    contains: 'bevat', notContains: 'bevat niet', is: 'is', isNot: 'is niet', gt: 'groter dan', lt: 'kleiner dan', gte: 'minstens', lte: 'hoogstens',
    before: 'vóór', after: 'na', empty: 'is leeg', notEmpty: 'is niet leeg', yes: 'is aangevinkt', no: 'is niet aangevinkt',
  };
  function opsFor(type) {
    if (type === 'number' || type === 'money') return ['is', 'isNot', 'gt', 'lt', 'gte', 'lte', 'empty', 'notEmpty'];
    if (type === 'date') return ['is', 'before', 'after', 'empty', 'notEmpty'];
    if (type === 'bool') return ['yes', 'no'];
    if (type === 'choice' || type === 'ref') return ['is', 'isNot', 'empty', 'notEmpty'];
    return ['contains', 'notContains', 'is', 'isNot', 'empty', 'notEmpty'];
  }
  const needsValue = (op) => !['empty', 'notEmpty', 'yes', 'no'].includes(op);
  /* filter = { op, value }; text is de getoonde tekst van de waarde. */
  function matches(type, value, filter, text) {
    const op = filter.op;
    if (op === 'yes') return value === true;
    if (op === 'no') return value !== true;
    if (op === 'empty') return isEmpty(value);
    if (op === 'notEmpty') return !isEmpty(value);
    if (type === 'number' || type === 'money') {
      const want = parseNumber(filter.value);
      if (want === null) return true;
      if (op === 'isNot') return value !== want;
      if (isEmpty(value)) return false;
      return op === 'is' ? value === want : op === 'gt' ? value > want : op === 'lt' ? value < want : op === 'gte' ? value >= want : value <= want;
    }
    if (type === 'date') {
      const want = parseDate(filter.value);
      if (!want) return true;
      if (isEmpty(value)) return false;
      return op === 'is' ? value === want : op === 'before' ? value < want : value > want;
    }
    if (type === 'ref') return op === 'isNot' ? value !== filter.value : value === filter.value;
    const have = String(text == null ? (isEmpty(value) ? '' : value) : text).toLowerCase();
    const want = String(filter.value == null ? '' : filter.value).trim().toLowerCase();
    if (!want && (op === 'contains' || op === 'notContains')) return true;
    if (op === 'contains') return have.includes(want);
    if (op === 'notContains') return !have.includes(want);
    return op === 'isNot' ? have !== want : have === want;
  }

  /* ---------- Samenvatten ---------- */
  function summarize(values) {
    const nums = values.filter((v) => typeof v === 'number' && isFinite(v));
    const sum = nums.reduce((a, b) => a + b, 0);
    return {
      filled: values.filter((v) => !isEmpty(v) && v !== false).length, count: nums.length, sum: Math.round(sum * 1e6) / 1e6,
      avg: nums.length ? sum / nums.length : null, min: nums.length ? Math.min(...nums) : null, max: nums.length ? Math.max(...nums) : null,
    };
  }

  /* ---------- CSV ---------- */
  /* Herkent zelf of het scheidingsteken een puntkomma, tab of komma is. Geeft een lijst met rijen. */
  function parseCSV(text, delimiter) {
    text = String(text).replace(/^﻿/, '');
    let delim = delimiter;
    if (!delim) {
      const first = text.split(/\r?\n/, 1)[0];
      const count = (d) => first.split(d).length - 1;
      delim = [';', '\t', ','].sort((a, b) => count(b) - count(a))[0];
    }
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            cell += '"';
            i++;
          } else quoted = false;
        } else cell += ch;
      } else if (ch === '"' && cell === '') quoted = true;
      else if (ch === delim) {
        row.push(cell);
        cell = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else cell += ch;
    }
    if (cell !== '' || row.length) {
      row.push(cell);
      rows.push(row);
    }
    return rows.filter((r) => r.some((c) => c.trim() !== ''));
  }
  function toCSV(rows, delimiter) {
    const delim = delimiter || ';';
    const quote = (v) => {
      const s = String(v == null ? '' : v);
      return s.includes('"') || s.includes(delim) || /[\r\n]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return rows.map((r) => r.map(quote).join(delim)).join('\r\n') + '\r\n';
  }
  /* Kiest het veldtype dat bij een kolom met teksten past. */
  function inferType(values) {
    const filled = values.map((v) => String(v == null ? '' : v).trim()).filter(Boolean);
    if (!filled.length) return 'text';
    if (filled.every((v) => /^(ja|nee|waar|onwaar|true|false)$/i.test(v))) return 'bool';
    if (filled.every((v) => parseDate(v) && /\d{4}|[a-z]/i.test(v))) return 'date';
    if (filled.every((v) => /^€/.test(v) && parseNumber(v) !== null)) return 'money';
    /* Postcodes en telefoonnummers met een voorloopnul blijven tekst. */
    if (filled.every((v) => parseNumber(v) !== null && !/^0\d/.test(v) && !/^\+/.test(v))) return 'number';
    if (filled.every((v) => /^(https?:\/\/|www\.)\S+$/i.test(v) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))) return 'link';
    if (filled.some((v) => v.includes('\n') || v.length > 120)) return 'long';
    const distinct = new Set(filled.map((v) => v.toLowerCase()));
    if (filled.length >= 6 && distinct.size <= Math.min(8, filled.length / 3) && filled.every((v) => v.length <= 30)) return 'choice';
    return 'text';
  }
  /* Maakt van een koppeling of e-mailadres een adres dat veilig te openen is, of ''. */
  function href(value) {
    const s = String(value == null ? '' : value).trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return 'mailto:' + s;
    if (/^(https?:|mailto:|tel:)/i.test(s)) return s;
    if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(s)) return 'https://' + s;
    return '';
  }
  function uniqueName(name, taken) {
    const base = String(name || '').trim() || 'Naamloos';
    const used = new Set(taken.map((t) => t.toLowerCase()));
    if (!used.has(base.toLowerCase())) return base;
    for (let n = 2; ; n++) if (!used.has((base + ' ' + n).toLowerCase())) return base + ' ' + n;
  }

  const api = {
    TYPES, OPS, isEmpty, parseNumber, parseDate, parseBool, parse, format, formatNumber, editText, convert, compare,
    opsFor, needsValue, matches, summarize, parseCSV, toCSV, inferType, href, uniqueName,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PillarTable = api;
})(typeof window !== 'undefined' ? window : globalThis);
