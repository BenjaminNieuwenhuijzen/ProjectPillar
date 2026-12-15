/* Pillar Agenda — rekenwerk zonder scherm: datums, herhalingen, feestdagen, iCalendar en vCard.
   Werkt in de browser (window.PillarCalendar) en in Node (module.exports) voor de tests.
   Datums zijn tekst in de vorm JJJJ-MM-DD, tijden in de vorm UU:MM; zo speelt de tijdzone geen rol. */
(function (root) {
  'use strict';

  const DAY = 86400000;
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (y, m, d) => y + '-' + pad(m) + '-' + pad(d);
  const parts = (s) => s.split('-').map(Number);
  const isDate = (s) => {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y, m, d] = parts(s);
    return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
  };
  const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

  /* Dagnummer sinds 1970; rekenen met dagnummers omzeilt zomer- en wintertijd. */
  function toDay(s) {
    const [y, m, d] = parts(s);
    return Math.round(Date.UTC(y, m - 1, d) / DAY);
  }
  function fromDay(n) {
    const t = new Date(n * DAY);
    return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  const addDays = (s, n) => fromDay(toDay(s) + n);
  const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  /* Maandag = 0 … zondag = 6 */
  const weekday = (s) => (new Date(toDay(s) * DAY).getUTCDay() + 6) % 7;
  const startOfWeek = (s) => addDays(s, -weekday(s));
  function addMonths(s, n) {
    const [y, m, d] = parts(s);
    const t = y * 12 + (m - 1) + n;
    const ny = Math.floor(t / 12);
    const nm = (t % 12) + 1;
    return ymd(ny, nm, Math.min(d, daysInMonth(ny, nm)));
  }
  /* Weeknummer volgens ISO 8601: week 1 is de week met de eerste donderdag. */
  function weekNumber(s) {
    const thursday = toDay(s) - weekday(s) + 3;
    const year = new Date(thursday * DAY).getUTCFullYear();
    const jan4 = toDay(ymd(year, 1, 4));
    const firstThursday = jan4 - weekday(ymd(year, 1, 4)) + 3;
    return 1 + Math.round((thursday - firstThursday) / 7);
  }
  /* De 42 dagen (zes weken vanaf maandag) van een maandoverzicht. */
  function monthGrid(y, m) {
    const first = startOfWeek(ymd(y, m, 1));
    return Array.from({ length: 42 }, (_, i) => addDays(first, i));
  }
  function today() {
    const t = new Date();
    return ymd(t.getFullYear(), t.getMonth() + 1, t.getDate());
  }
  const minutes = (t) => (isTime(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : 0);
  const timeOf = (min) => pad(Math.floor(Math.min(1439, Math.max(0, min)) / 60)) + ':' + pad(Math.min(1439, Math.max(0, min)) % 60);

  /* ---------- Herhalingen ----------
     Geeft de begindatums waarop een afspraak (deels) binnen [from, to] valt.
     repeat: '' | 'day' | 'workday' | 'week' | '2week' | 'month' | 'year' */
  function occurrences(ev, from, to) {
    const start = toDay(ev.date);
    const span = ev.end && isDate(ev.end) ? Math.max(0, toDay(ev.end) - start) : 0;
    const lo = toDay(from) - span;
    let hi = toDay(to);
    const out = [];
    if (!ev.repeat) {
      if (start >= lo && start <= hi) out.push(ev.date);
      return out;
    }
    if (ev.until && isDate(ev.until)) hi = Math.min(hi, toDay(ev.until));
    const skip = new Set(ev.skip || []);
    const add = (n) => {
      if (n < start || n < lo || n > hi) return;
      const s = fromDay(n);
      if (!skip.has(s)) out.push(s);
    };
    const step = { day: 1, workday: 1, week: 7, '2week': 14 }[ev.repeat];
    if (step) {
      let n = start;
      if (lo > start) n = start + Math.ceil((lo - start) / step) * step;
      for (; n <= hi; n += step) {
        if (ev.repeat === 'workday' && weekday(fromDay(n)) > 4) continue;
        add(n);
      }
    } else if (ev.repeat === 'month' || ev.repeat === 'year') {
      const [y, m, d] = parts(ev.date);
      const every = ev.repeat === 'year' ? 12 : 1;
      const base = y * 12 + (m - 1);
      const loDate = parts(fromDay(Math.max(lo, start)));
      let k = Math.max(0, Math.floor((loDate[0] * 12 + (loDate[1] - 1) - base) / every) - 1);
      for (let guard = 0; guard < 5000; guard++, k++) {
        const t = base + k * every;
        const ty = Math.floor(t / 12);
        const tm = (t % 12) + 1;
        if (toDay(ymd(ty, tm, 1)) > hi) break;
        if (d <= daysInMonth(ty, tm)) add(toDay(ymd(ty, tm, d)));
      }
    }
    return out;
  }

  /* ---------- Feestdagen ---------- */
  /* Eerste paasdag volgens de rekenregel van Meeus, Jones en Butcher. */
  function easter(year) {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return ymd(year, month, day);
  }
  function holidaysNL(year) {
    const pasen = easter(year);
    /* Koningsdag is op 27 april, en op de 26e als de 27e een zondag is. */
    const koningsdag = weekday(ymd(year, 4, 27)) === 6 ? ymd(year, 4, 26) : ymd(year, 4, 27);
    return [
      { date: ymd(year, 1, 1), title: 'Nieuwjaarsdag' },
      { date: addDays(pasen, -2), title: 'Goede Vrijdag' },
      { date: pasen, title: 'Eerste paasdag' },
      { date: addDays(pasen, 1), title: 'Tweede paasdag' },
      { date: koningsdag, title: 'Koningsdag' },
      { date: ymd(year, 5, 5), title: 'Bevrijdingsdag' },
      { date: addDays(pasen, 39), title: 'Hemelvaartsdag' },
      { date: addDays(pasen, 49), title: 'Eerste pinksterdag' },
      { date: addDays(pasen, 50), title: 'Tweede pinksterdag' },
      { date: ymd(year, 12, 25), title: 'Eerste kerstdag' },
      { date: ymd(year, 12, 26), title: 'Tweede kerstdag' },
    ];
  }

  /* ---------- Tekstregels van iCalendar en vCard ---------- */
  /* Lange regels zijn afgebroken met een regeleinde plus spatie; plak ze weer aan elkaar. */
  function unfold(text) {
    return String(text).replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n').filter((l) => l.trim());
  }
  /* 'NAAM;PARAM=x:waarde' → { name, params, value } */
  function parseLine(line) {
    let i = 0;
    let quoted = false;
    for (; i < line.length; i++) {
      if (line[i] === '"') quoted = !quoted;
      else if (line[i] === ':' && !quoted) break;
    }
    const head = line.slice(0, i).split(';');
    const params = {};
    for (const p of head.slice(1)) {
      const eq = p.indexOf('=');
      if (eq < 0) params.TYPE = (params.TYPE ? params.TYPE + ',' : '') + p.toUpperCase();
      else {
        const key = p.slice(0, eq).toUpperCase();
        const val = p.slice(eq + 1).replace(/^"|"$/g, '');
        params[key] = params[key] ? params[key] + ',' + val : val;
      }
    }
    return { name: head[0].replace(/^.*\./, '').toUpperCase(), params, value: line.slice(i + 1) };
  }
  const unescapeText = (s) => String(s).replace(/\\([nN,;\\])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));
  const escapeText = (s) => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  /* Splitst op een scheidingsteken dat niet door een backslash wordt voorafgegaan. */
  function splitEscaped(s, sep) {
    const out = [''];
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '\\' && i + 1 < s.length) out[out.length - 1] += s[i] + s[++i];
      else if (s[i] === sep) out.push('');
      else out[out.length - 1] += s[i];
    }
    return out;
  }
  function fold(line) {
    const out = [];
    let rest = line;
    while (rest.length > 74) {
      out.push(rest.slice(0, 74));
      rest = ' ' + rest.slice(74);
    }
    out.push(rest);
    return out.join('\r\n');
  }
  function decodeQuotedPrintable(s) {
    const bytes = [];
    const src = s.replace(/=\n/g, '');
    for (let i = 0; i < src.length; i++) {
      if (src[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(src.slice(i + 1, i + 3))) {
        bytes.push(parseInt(src.slice(i + 1, i + 3), 16));
        i += 2;
      } else bytes.push(...new TextEncoder().encode(src[i]));
    }
    return new TextDecoder().decode(new Uint8Array(bytes));
  }

  /* ---------- iCalendar (.ics) ---------- */
  const compact = (date) => date.replace(/-/g, '');
  /* '20261215', '20261215T093000' of '20261215T083000Z' → { date, time } in lokale tijd */
  function parseStamp(value) {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/.exec(String(value).trim());
    if (!m) return null;
    if (m[4] === undefined) return { date: ymd(+m[1], +m[2], +m[3]), time: '' };
    if (m[7]) {
      const t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
      return { date: ymd(t.getFullYear(), t.getMonth() + 1, t.getDate()), time: pad(t.getHours()) + ':' + pad(t.getMinutes()) };
    }
    return { date: ymd(+m[1], +m[2], +m[3]), time: m[4] + ':' + m[5] };
  }
  function parseRule(value) {
    const rule = {};
    for (const part of value.split(';')) {
      const [k, v] = part.split('=');
      if (k && v) rule[k.toUpperCase()] = v.toUpperCase();
    }
    const interval = Number(rule.INTERVAL || 1);
    const workdays = rule.BYDAY && rule.BYDAY.split(',').sort().join(',') === 'FR,MO,TH,TU,WE';
    let repeat = '';
    if (rule.FREQ === 'DAILY' && interval === 1) repeat = workdays ? 'workday' : 'day';
    else if (rule.FREQ === 'WEEKLY' && workdays && interval === 1) repeat = 'workday';
    else if (rule.FREQ === 'WEEKLY' && interval === 1) repeat = 'week';
    else if (rule.FREQ === 'WEEKLY' && interval === 2) repeat = '2week';
    else if (rule.FREQ === 'MONTHLY' && interval === 1) repeat = 'month';
    else if (rule.FREQ === 'YEARLY' && interval === 1) repeat = 'year';
    const until = rule.UNTIL ? parseStamp(rule.UNTIL) : null;
    return { repeat, until: repeat && until ? until.date : '' };
  }
  /* Leest afspraken (VEVENT) en taken (VTODO). Geeft { events, tasks }. */
  function parseICS(text) {
    const events = [];
    const tasks = [];
    let cur = null;
    let kind = '';
    let depth = 0;
    for (const raw of unfold(text)) {
      const line = parseLine(raw);
      if (line.name === 'BEGIN') {
        const what = line.value.trim().toUpperCase();
        if (cur) depth++;
        else if (what === 'VEVENT' || what === 'VTODO') {
          kind = what;
          cur = { skip: [] };
        }
        continue;
      }
      if (line.name === 'END') {
        if (cur && depth) depth--;
        else if (cur && line.value.trim().toUpperCase() === kind) {
          if (kind === 'VEVENT' && cur.start) events.push(finishEvent(cur));
          if (kind === 'VTODO' && cur.title) tasks.push({ title: cur.title, due: cur.due || '', done: !!cur.done, notes: cur.notes || '' });
          cur = null;
        }
        continue;
      }
      if (!cur || depth) continue;
      const v = line.value;
      if (line.name === 'SUMMARY') cur.title = unescapeText(v).trim();
      else if (line.name === 'LOCATION') cur.place = unescapeText(v).trim();
      else if (line.name === 'DESCRIPTION') cur.notes = unescapeText(v).trim();
      else if (line.name === 'DTSTART') cur.start = parseStamp(v);
      else if (line.name === 'DTEND') cur.stop = parseStamp(v);
      else if (line.name === 'DUE') cur.due = (parseStamp(v) || {}).date || '';
      else if (line.name === 'RRULE') cur.rule = parseRule(v);
      else if (line.name === 'EXDATE') for (const x of v.split(',')) { const s = parseStamp(x); if (s) cur.skip.push(s.date); }
      else if (line.name === 'STATUS' && v.trim().toUpperCase() === 'COMPLETED') cur.done = true;
      else if (line.name === 'COMPLETED') cur.done = true;
      else if (line.name === 'CATEGORIES') cur.category = unescapeText(v.split(',')[0]).trim();
    }
    return { events, tasks };
  }
  function finishEvent(c) {
    const allDay = !c.start.time;
    const ev = {
      title: c.title || '(geen titel)', date: c.start.date, end: '', allDay,
      start: allDay ? '' : c.start.time, stop: '', place: c.place || '', notes: c.notes || '',
      repeat: c.rule ? c.rule.repeat : '', until: c.rule ? c.rule.until : '', skip: c.rule && c.rule.repeat ? c.skip : [],
      category: c.category || '',
    };
    if (allDay) {
      /* Bij hele dagen is de einddatum in het bestand de dag erna. */
      if (c.stop && toDay(c.stop.date) - 1 > toDay(ev.date)) ev.end = addDays(c.stop.date, -1);
    } else {
      ev.stop = c.stop && c.stop.time ? c.stop.time : timeOf(minutes(ev.start) + 60);
      if (c.stop && toDay(c.stop.date) > toDay(ev.date)) ev.end = c.stop.date;
      else if (minutes(ev.stop) <= minutes(ev.start)) ev.stop = timeOf(minutes(ev.start) + 60);
    }
    return ev;
  }
  const RULES = { day: 'FREQ=DAILY', workday: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', week: 'FREQ=WEEKLY', '2week': 'FREQ=WEEKLY;INTERVAL=2', month: 'FREQ=MONTHLY', year: 'FREQ=YEARLY' };
  /* opts: { name, stamp ('JJJJMMDDTUUMMSSZ'), category(ev) → naam } */
  function toICS(events, tasks, opts) {
    opts = opts || {};
    const stamp = opts.stamp || new Date().toISOString().replace(/[-:]|\.\d+/g, '');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pillar//Pillar Agenda//NL', 'CALSCALE:GREGORIAN'];
    if (opts.name) lines.push('X-WR-CALNAME:' + escapeText(opts.name));
    for (const ev of events || []) {
      const end = ev.end && isDate(ev.end) && toDay(ev.end) > toDay(ev.date) ? ev.end : ev.date;
      lines.push('BEGIN:VEVENT', 'UID:' + (ev.id || Math.random().toString(36).slice(2)) + '@pillar', 'DTSTAMP:' + stamp);
      if (ev.allDay || !isTime(ev.start)) {
        lines.push('DTSTART;VALUE=DATE:' + compact(ev.date), 'DTEND;VALUE=DATE:' + compact(addDays(end, 1)));
      } else {
        const stop = isTime(ev.stop) ? ev.stop : timeOf(minutes(ev.start) + 60);
        lines.push('DTSTART:' + compact(ev.date) + 'T' + ev.start.replace(':', '') + '00', 'DTEND:' + compact(end) + 'T' + stop.replace(':', '') + '00');
      }
      lines.push('SUMMARY:' + escapeText(ev.title));
      if (ev.place) lines.push('LOCATION:' + escapeText(ev.place));
      if (ev.notes) lines.push('DESCRIPTION:' + escapeText(ev.notes));
      const cat = opts.category ? opts.category(ev) : '';
      if (cat) lines.push('CATEGORIES:' + escapeText(cat));
      if (RULES[ev.repeat]) {
        lines.push('RRULE:' + RULES[ev.repeat] + (ev.until && isDate(ev.until) ? ';UNTIL=' + compact(ev.until) + (ev.allDay ? '' : 'T235959') : ''));
        const skip = (ev.skip || []).filter(isDate);
        if (skip.length) {
          lines.push(ev.allDay ? 'EXDATE;VALUE=DATE:' + skip.map(compact).join(',') : 'EXDATE:' + skip.map((s) => compact(s) + 'T' + ev.start.replace(':', '') + '00').join(','));
        }
      }
      lines.push('END:VEVENT');
    }
    for (const t of tasks || []) {
      lines.push('BEGIN:VTODO', 'UID:' + (t.id || Math.random().toString(36).slice(2)) + '@pillar', 'DTSTAMP:' + stamp, 'SUMMARY:' + escapeText(t.title));
      if (t.due && isDate(t.due)) lines.push('DUE;VALUE=DATE:' + compact(t.due));
      if (t.notes) lines.push('DESCRIPTION:' + escapeText(t.notes));
      lines.push('STATUS:' + (t.done ? 'COMPLETED' : 'NEEDS-ACTION'), 'END:VTODO');
    }
    lines.push('END:VCALENDAR');
    return lines.map(fold).join('\r\n') + '\r\n';
  }

  /* ---------- vCard (.vcf) ---------- */
  /* Oude vCards breken regels in quoted-printable af met een =-teken aan het eind. */
  function joinSoftBreaks(text) {
    const out = [];
    let open = false;
    for (const line of String(text).replace(/\r\n?/g, '\n').split('\n')) {
      if (open) out[out.length - 1] += line;
      else out.push(line);
      const whole = out[out.length - 1];
      open = /^[^:]*ENCODING=QUOTED-PRINTABLE/i.test(whole) && whole.endsWith('=');
      if (open) out[out.length - 1] = whole.slice(0, -1);
    }
    return out.join('\n');
  }
  function parseVCF(text) {
    const out = [];
    let cur = null;
    for (const raw of unfold(joinSoftBreaks(text))) {
      const line = parseLine(raw);
      if (line.name === 'BEGIN' && line.value.trim().toUpperCase() === 'VCARD') {
        cur = { name: '', org: '', role: '', email: '', phone: '', mobile: '', address: '', birthday: '', notes: '' };
        continue;
      }
      if (!cur) continue;
      if (line.name === 'END') {
        if (!cur.name) cur.name = cur.org || cur.email;
        if (cur.name) out.push(cur);
        cur = null;
        continue;
      }
      let v = line.value;
      if (/QUOTED-PRINTABLE/i.test(line.params.ENCODING || '')) v = decodeQuotedPrintable(v);
      const type = (line.params.TYPE || '').toUpperCase();
      const text1 = () => unescapeText(v).trim();
      if (line.name === 'FN') cur.name = text1();
      else if (line.name === 'N' && !cur.name) {
        const n = splitEscaped(v, ';').map(unescapeText);
        cur.name = [n[1], n[2], n[0]].filter((x) => x && x.trim()).join(' ').trim();
      } else if (line.name === 'ORG' && !cur.org) cur.org = splitEscaped(v, ';').map(unescapeText).filter(Boolean).join(', ');
      else if (line.name === 'TITLE' && !cur.role) cur.role = text1();
      else if (line.name === 'EMAIL' && !cur.email) cur.email = text1();
      else if (line.name === 'TEL') {
        const tel = text1().replace(/^tel:/i, '');
        if (/CELL|MOBILE/.test(type) && !cur.mobile) cur.mobile = tel;
        else if (!cur.phone) cur.phone = tel;
        else if (!cur.mobile) cur.mobile = tel;
      } else if (line.name === 'ADR' && !cur.address) {
        const a = splitEscaped(v, ';').map((x) => unescapeText(x).trim());
        /* postbus; toevoeging; straat; plaats; regio; postcode; land */
        cur.address = [a[2], [a[5], a[3]].filter(Boolean).join(' '), a[6]].filter(Boolean).join(', ');
      } else if (line.name === 'BDAY' && !cur.birthday) {
        const m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(v.trim());
        if (m && isDate(m[1] + '-' + m[2] + '-' + m[3])) cur.birthday = m[1] + '-' + m[2] + '-' + m[3];
      } else if (line.name === 'NOTE' && !cur.notes) cur.notes = text1();
    }
    return out;
  }
  function toVCF(contacts) {
    const lines = [];
    for (const c of contacts || []) {
      const words = String(c.name || '').trim().split(/\s+/);
      const first = words.length > 1 ? words[0] : '';
      const last = words.length > 1 ? words.slice(1).join(' ') : words[0] || '';
      lines.push('BEGIN:VCARD', 'VERSION:3.0', 'FN:' + escapeText(c.name), 'N:' + escapeText(last) + ';' + escapeText(first) + ';;;');
      if (c.org) lines.push('ORG:' + escapeText(c.org));
      if (c.role) lines.push('TITLE:' + escapeText(c.role));
      if (c.email) lines.push('EMAIL;TYPE=INTERNET:' + escapeText(c.email));
      if (c.phone) lines.push('TEL;TYPE=VOICE:' + escapeText(c.phone));
      if (c.mobile) lines.push('TEL;TYPE=CELL:' + escapeText(c.mobile));
      if (c.address) lines.push('ADR:;;' + escapeText(c.address) + ';;;;');
      if (c.birthday && isDate(c.birthday)) lines.push('BDAY:' + c.birthday);
      if (c.notes) lines.push('NOTE:' + escapeText(c.notes));
      lines.push('END:VCARD');
    }
    return lines.map(fold).join('\r\n') + (lines.length ? '\r\n' : '');
  }

  const api = {
    ymd, isDate, isTime, toDay, fromDay, addDays, addMonths, daysInMonth, weekday, startOfWeek, weekNumber, monthGrid, today,
    minutes, timeOf, occurrences, easter, holidaysNL, parseICS, toICS, parseVCF, toVCF,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PillarCalendar = api;
})(typeof window !== 'undefined' ? window : globalThis);
