/* Pillar Project — rekenwerk zonder scherm: werkkalender, planning, kritiek pad, belasting,
   CSV en Microsoft Project XML. Werkt in de browser (window.PillarSchedule) en in Node (module.exports).
   Datums zijn tekst in de vorm JJJJ-MM-DD; gerekend wordt met dagnummers sinds 1970.

   project = { start, calendar: { days: [ma … zo], holidays, off: [datum] }, tasks: [taak], resources: [middel], baseline }
   taak    = { id, name, level, dur (werkdagen, 0 = mijlpaal), pct, pred: [{ id, type, lag }], res: [middel-id],
               note, manual, start (alleen bij handmatig), notBefore }
   middel  = { id, name, role, cap (procent beschikbaar) }

   Een "punt" is het begin van een werkdag. Een taak die op punt s begint en d werkdagen duurt, eindigt op
   punt f = s + d werkdagen; de laatste dag waarop eraan gewerkt wordt, is de werkdag vóór f. */
(function (root) {
  'use strict';

  const DAY = 86400000;
  const pad = (n) => String(n).padStart(2, '0');
  const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && fromDay(toDay(s)) === s;
  function toDay(s) {
    const [y, m, d] = s.split('-').map(Number);
    return Math.round(Date.UTC(y, m - 1, d) / DAY);
  }
  function fromDay(n) {
    const t = new Date(n * DAY);
    return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate());
  }
  /* Maandag = 0 … zondag = 6 */
  const weekdayOf = (n) => (((n + 3) % 7) + 7) % 7;

  const TYPES = ['FS', 'SS', 'FF', 'SF'];
  /* Nederlandse afkortingen: einde-begin, begin-begin, einde-einde, begin-einde. */
  const TYPE_NL = { FS: 'EB', SS: 'BB', FF: 'EE', SF: 'BE' };
  const TYPE_FROM = { EB: 'FS', BB: 'SS', EE: 'FF', BE: 'SF', FS: 'FS', SS: 'SS', FF: 'FF', SF: 'SF' };
  const TYPE_LABEL = {
    FS: 'Einde-begin: begint als de voorganger klaar is',
    SS: 'Begin-begin: begint tegelijk met de voorganger',
    FF: 'Einde-einde: is tegelijk klaar met de voorganger',
    SF: 'Begin-einde: is klaar als de voorganger begint',
  };

  /* ---------- Werkkalender ---------- */
  const DEFAULT_DAYS = [true, true, true, true, true, false, false];

  function makeCalendar(cal, holidaysOf) {
    cal = cal || {};
    let days = Array.isArray(cal.days) && cal.days.length === 7 ? cal.days.map(Boolean) : DEFAULT_DAYS.slice();
    if (!days.some(Boolean)) days = DEFAULT_DAYS.slice();
    const off = new Set((cal.off || []).filter(isDate).map(toDay));
    const years = {};
    const names = new Map();
    function holiday(n) {
      if (!cal.holidays || !holidaysOf) return false;
      const year = new Date(n * DAY).getUTCFullYear();
      if (!years[year]) {
        years[year] = true;
        for (const h of holidaysOf(year) || []) names.set(toDay(h.date), h.title || 'Feestdag');
      }
      return names.has(n);
    }
    const isWork = (n) => days[weekdayOf(n)] && !off.has(n) && !holiday(n);
    function next(n) {
      for (let i = 0; i < 4000 && !isWork(n); i++) n++;
      return n;
    }
    function prev(n) {
      for (let i = 0; i < 4000 && !isWork(n); i++) n--;
      return n;
    }
    /* Het punt k werkdagen na (of bij een negatieve k: vóór) punt n. */
    function add(n, k) {
      n = next(n);
      for (; k > 0; k--) n = next(n + 1);
      for (; k < 0; k++) n = prev(n - 1);
      return n;
    }
    /* Aantal werkdagen van punt a tot punt b; negatief als b eerder ligt. */
    function diff(a, b) {
      if (b < a) return -diff(b, a);
      let count = 0;
      for (let n = a; n < b; n++) if (isWork(n)) count++;
      return count;
    }
    return {
      days, isWork, next, prev, add, diff,
      perWeek: days.filter(Boolean).length,
      /* Waarom er op deze dag niet gewerkt wordt, of '' als het een werkdag is. */
      reason(n) {
        if (holiday(n)) return names.get(n);
        if (off.has(n)) return 'Vrije dag';
        return days[weekdayOf(n)] ? '' : 'Weekend';
      },
    };
  }

  /* ---------- Opbouw van de takenlijst ---------- */
  /* Een taak mag hooguit één niveau dieper staan dan de taak erboven. */
  function fixLevels(tasks) {
    let prev = -1;
    for (const t of tasks) {
      t.level = Math.max(0, Math.min(prev + 1, Math.round(Number(t.level)) || 0));
      prev = t.level;
    }
    return tasks;
  }
  /* De index net na de laatste ondergeschikte taak van taak i. */
  function subtreeEnd(tasks, i) {
    let j = i + 1;
    while (j < tasks.length && tasks[j].level > tasks[i].level) j++;
    return j;
  }
  const isSummary = (tasks, i) => i + 1 < tasks.length && tasks[i + 1].level > tasks[i].level;
  function parentOf(tasks, i) {
    for (let j = i - 1; j >= 0; j--) if (tasks[j].level < tasks[i].level) return j;
    return -1;
  }

  function indent(tasks, i) {
    if (i <= 0 || tasks[i].level > tasks[i - 1].level) return false;
    const end = subtreeEnd(tasks, i);
    for (let j = i; j < end; j++) tasks[j].level++;
    return true;
  }
  function outdent(tasks, i) {
    if (!tasks[i] || tasks[i].level <= 0) return false;
    const end = subtreeEnd(tasks, i);
    for (let j = i; j < end; j++) tasks[j].level--;
    return true;
  }
  /* Verplaatst een taak met alles eronder langs de vorige (dir -1) of volgende (dir 1) taak van hetzelfde niveau.
     Geeft de nieuwe index, of -1 als er niets te verplaatsen valt. */
  function move(tasks, i, dir) {
    const end = subtreeEnd(tasks, i);
    const level = tasks[i].level;
    if (dir < 0) {
      let j = i - 1;
      while (j >= 0 && tasks[j].level > level) j--;
      if (j < 0 || tasks[j].level < level) return -1;
      const block = tasks.splice(i, end - i);
      tasks.splice(j, 0, ...block);
      return j;
    }
    if (end >= tasks.length || tasks[end].level !== level) return -1;
    const nextEnd = subtreeEnd(tasks, end);
    const block = tasks.splice(i, end - i);
    const at = nextEnd - block.length;
    tasks.splice(at, 0, ...block);
    return at;
  }
  /* Verwijdert een taak met alles eronder, en de verwijzingen ernaar. */
  function remove(tasks, i) {
    const gone = new Set(tasks.splice(i, subtreeEnd(tasks, i) - i).map((t) => t.id));
    for (const t of tasks) t.pred = (t.pred || []).filter((p) => !gone.has(p.id));
    fixLevels(tasks);
    return gone;
  }

  /* ---------- Voorgangers en duur als tekst ---------- */
  /* "3", "3EB+2d", "4BB", "5 FS - 1 w; 7" → [{ id, type, lag }]. Nummers zijn rijnummers in de lijst. */
  function parsePreds(text, tasks, self, perWeek) {
    const preds = [];
    const errors = [];
    for (const raw of String(text || '').split(/[;,]/)) {
      const part = raw.trim();
      if (!part) continue;
      const m = /^(\d+)\s*([a-z]{2})?\s*(?:([+-])\s*(\d+)\s*([a-z]*))?$/i.exec(part);
      const type = m && (m[2] ? TYPE_FROM[m[2].toUpperCase()] : 'FS');
      if (!m || !type) {
        errors.push('“' + part + '” is geen geldige voorganger. Schrijf bijvoorbeeld 3 of 3EB+2d.');
        continue;
      }
      const task = tasks[Number(m[1]) - 1];
      if (!task) {
        errors.push('Taak ' + m[1] + ' bestaat niet.');
        continue;
      }
      if (self && task.id === self.id) {
        errors.push('Een taak kan niet op zichzelf volgen.');
        continue;
      }
      let lag = m[4] ? Number(m[4]) * (/^w/i.test(m[5] || '') ? perWeek || 5 : 1) : 0;
      if (m[3] === '-') lag = -lag;
      if (preds.some((p) => p.id === task.id)) continue;
      preds.push({ id: task.id, type, lag });
    }
    return { preds, errors };
  }
  function formatPreds(preds, tasks) {
    const out = [];
    for (const p of preds || []) {
      const row = tasks.findIndex((t) => t.id === p.id);
      if (row < 0) continue;
      let s = String(row + 1);
      if (p.type !== 'FS' || p.lag) s += TYPE_NL[p.type] || 'EB';
      if (p.lag) s += (p.lag > 0 ? '+' : '-') + Math.abs(p.lag) + 'd';
      out.push(s);
    }
    return out.join('; ');
  }
  /* "3", "3d", "3 dagen", "2w", "1,5 week", "1 mnd" → werkdagen, of null als het geen duur is. */
  function parseDuration(text, perWeek) {
    const m = /^(\d+(?:[.,]\d+)?)\s*([a-z]*)\.?$/i.exec(String(text == null ? '' : text).trim());
    if (!m) return null;
    const n = Number(m[1].replace(',', '.'));
    const unit = m[2].toLowerCase();
    let days;
    if (!unit || /^d/.test(unit)) days = n;
    else if (/^w/.test(unit)) days = n * (perWeek || 5);
    else if (/^m/.test(unit)) days = n * 4 * (perWeek || 5);
    else return null;
    return Math.min(5000, Math.max(0, Math.round(days)));
  }
  const formatDuration = (d) => (d === 1 ? '1 dag' : d + ' dagen');

  /* ---------- Plannen ---------- */
  /* Rekent voor elke taak begin en einde uit (voorwaarts), en de speling en het kritieke pad (achterwaarts).
     opts.holidays is een functie jaar → [{ date, title }]. */
  function schedule(project, opts) {
    const cal = makeCalendar(project.calendar, opts && opts.holidays);
    const tasks = project.tasks || [];
    const n = tasks.length;
    const index = new Map(tasks.map((t, i) => [t.id, i]));
    const summary = tasks.map((t, i) => isSummary(tasks, i));
    const parent = tasks.map((t, i) => parentOf(tasks, i));
    const leaves = tasks.map((t, i) => {
      if (!summary[i]) return [i];
      const out = [];
      for (let j = i + 1, end = subtreeEnd(tasks, i); j < end; j++) if (!summary[j]) out.push(j);
      return out;
    });
    const related = (a, b) => {
      for (let p = parent[a]; p >= 0; p = parent[p]) if (p === b) return true;
      for (let p = parent[b]; p >= 0; p = parent[p]) if (p === a) return true;
      return false;
    };
    const errors = [];

    /* Koppelingen per taak: de eigen voorgangers en die van de samenvattingstaken erboven. */
    const own = tasks.map((t, i) => {
      const out = [];
      for (const p of t.pred || []) {
        const from = index.get(p.id);
        if (from === undefined || from === i) continue;
        if (related(i, from)) {
          errors.push({ task: t.id, pred: p.id, reason: 'family' });
          continue;
        }
        out.push({ owner: i, from, type: TYPES.includes(p.type) ? p.type : 'FS', lag: Math.round(Number(p.lag)) || 0, off: false });
      }
      return out;
    });
    const links = tasks.map((t, i) => {
      if (summary[i]) return [];
      const out = own[i].slice();
      for (let p = parent[i]; p >= 0; p = parent[p]) out.push(...own[p]);
      return out;
    });

    /* Volgorde waarin elke taak na al haar voorgangers komt. Een koppeling die een kring sluit, vervalt. */
    const order = [];
    const state = new Uint8Array(n); /* 0 = nieuw, 1 = bezig, 2 = klaar */
    function visit(i) {
      state[i] = 1;
      for (const link of links[i]) {
        if (link.off) continue;
        for (const leaf of leaves[link.from]) {
          if (state[leaf] === 1) {
            link.off = true;
            if (!errors.some((e) => e.task === tasks[link.owner].id && e.pred === tasks[link.from].id)) {
              errors.push({ task: tasks[link.owner].id, pred: tasks[link.from].id, reason: 'cycle' });
            }
            break;
          }
          if (state[leaf] === 0) visit(leaf);
        }
      }
      state[i] = 2;
      order.push(i);
    }
    for (let i = 0; i < n; i++) if (!summary[i] && state[i] === 0) visit(i);

    const es = new Array(n).fill(0);
    const ef = new Array(n).fill(0);
    const dur = tasks.map((t) => Math.max(0, Math.round(Number(t.dur)) || 0));
    const eod = new Array(n).fill(false);
    const conflict = new Array(n).fill(false);
    const projStart = cal.next(isDate(project.start) ? toDay(project.start) : 0);
    const span = (i) => {
      if (!summary[i]) return [es[i], ef[i]];
      let s = Infinity;
      let f = -Infinity;
      for (const leaf of leaves[i]) {
        s = Math.min(s, es[leaf]);
        f = Math.max(f, ef[leaf]);
      }
      return [s, f];
    };
    /* Het vroegste begin dat een koppeling toelaat. */
    function bound(link, d) {
      const [ps, pf] = span(link.from);
      switch (link.type) {
        case 'SS': return cal.add(ps, link.lag);
        case 'FF': return cal.add(cal.add(pf, link.lag), -d);
        case 'SF': return cal.add(cal.add(ps, link.lag), -d);
        default: return cal.add(pf, link.lag);
      }
    }
    for (const i of order) {
      const t = tasks[i];
      const d = dur[i];
      let base = projStart;
      if (isDate(t.notBefore)) base = Math.max(base, cal.next(toDay(t.notBefore)));
      let s = base;
      let finishDriven = false;
      for (const link of links[i]) {
        if (link.off) continue;
        const c = bound(link, d);
        const byFinish = link.type === 'FS' || link.type === 'FF';
        if (c > s) {
          s = c;
          finishDriven = byFinish;
        } else if (c === s && s > base && byFinish) finishDriven = true;
      }
      if (t.manual && isDate(t.start)) {
        const fixed = cal.next(toDay(t.start));
        conflict[i] = s > fixed && links[i].some((l) => !l.off);
        s = fixed;
        finishDriven = false;
      }
      es[i] = s;
      ef[i] = cal.add(s, d);
      eod[i] = d === 0 && finishDriven && s > base;
    }

    /* Achterwaarts: het laatste einde dat het projecteinde niet opschuift. */
    let projEnd = projStart;
    for (const i of order) projEnd = Math.max(projEnd, ef[i]);
    const lf = new Array(n).fill(projEnd);
    const ls = new Array(n).fill(projEnd);
    const followers = tasks.map(() => []);
    for (const i of order) {
      for (const link of links[i]) {
        if (!link.off) for (const leaf of leaves[link.from]) followers[leaf].push({ to: i, type: link.type, lag: link.lag });
      }
    }
    for (let k = order.length - 1; k >= 0; k--) {
      const i = order[k];
      let f = projEnd;
      for (const fl of followers[i]) {
        let c;
        if (fl.type === 'FS') c = cal.add(ls[fl.to], -fl.lag);
        else if (fl.type === 'SS') c = cal.add(cal.add(ls[fl.to], -fl.lag), dur[i]);
        else if (fl.type === 'FF') c = cal.add(lf[fl.to], -fl.lag);
        else c = cal.add(cal.add(lf[fl.to], -fl.lag), dur[i]);
        if (c < f) f = c;
      }
      lf[i] = f;
      ls[i] = cal.add(f, -dur[i]);
    }

    /* Resultaat per taak, met voor samenvattingstaken de optelling van wat eronder staat. */
    const byId = {};
    const info = new Array(n);
    const pctOf = (t) => Math.max(0, Math.min(100, Math.round(Number(t.pct)) || 0));
    for (const i of order) {
      const t = tasks[i];
      const day = dur[i] ? es[i] : eod[i] ? cal.prev(es[i] - 1) : es[i];
      const slack = cal.diff(es[i], ls[i]);
      info[i] = {
        index: i, id: t.id, summary: false, s: es[i], f: ef[i], dur: dur[i], pct: pctOf(t),
        start: fromDay(day), end: fromDay(dur[i] ? cal.add(es[i], dur[i] - 1) : day),
        slack, critical: slack <= 0 && pctOf(t) < 100, eod: eod[i], conflict: conflict[i],
      };
    }
    for (let i = n - 1; i >= 0; i--) {
      if (!summary[i]) continue;
      const t = tasks[i];
      let s = Infinity;
      let f = -Infinity;
      let start = '9999';
      let end = '0000';
      let work = 0;
      let done = 0;
      let pctSum = 0;
      let slack = Infinity;
      let critical = false;
      for (const leaf of leaves[i]) {
        const x = info[leaf];
        s = Math.min(s, x.s);
        f = Math.max(f, x.f);
        if (x.start < start) start = x.start;
        if (x.end > end) end = x.end;
        work += x.dur;
        done += x.dur * x.pct;
        pctSum += x.pct;
        slack = Math.min(slack, x.slack);
        critical = critical || x.critical;
      }
      const count = leaves[i].length;
      info[i] = {
        index: i, id: t.id, summary: true, s, f, dur: cal.diff(s, f), start, end,
        pct: Math.round(work ? done / work : count ? pctSum / count : 0),
        slack, critical, eod: false, conflict: false,
      };
    }
    let start = null;
    let end = null;
    let work = 0;
    let done = 0;
    let pctSum = 0;
    let minS = Infinity;
    for (const i of order) {
      const x = info[i];
      if (start === null || x.start < start) start = x.start;
      if (end === null || x.end > end) end = x.end;
      minS = Math.min(minS, x.s);
      work += x.dur;
      done += x.dur * x.pct;
      pctSum += x.pct;
    }
    for (let i = 0; i < n; i++) {
      info[i].parent = parent[i] >= 0 ? tasks[parent[i]].id : null;
      byId[tasks[i].id] = info[i];
    }
    return {
      byId, list: info, errors, calendar: cal,
      start: start || fromDay(projStart), end: end || fromDay(projStart),
      days: order.length ? cal.diff(minS, projEnd) : 0,
      pct: Math.round(work ? done / work : order.length ? pctSum / order.length : 0),
      count: order.length,
    };
  }

  /* ---------- Belasting van de middelen ----------
     Per middel en per week het aantal dagen werk tegenover het aantal beschikbare dagen. */
  function workload(project, sched) {
    const cal = sched.calendar;
    const tasks = project.tasks || [];
    let from = Infinity;
    let to = -Infinity;
    for (const x of sched.list) {
      if (x.summary) continue;
      from = Math.min(from, x.s);
      to = Math.max(to, x.f);
    }
    const weeks = [];
    if (from <= to) {
      for (let w = from - weekdayOf(from); w < to || !weeks.length; w += 7) weeks.push(w);
    }
    const capDays = weeks.map((w) => {
      let c = 0;
      for (let d = w; d < w + 7; d++) if (cal.isWork(d)) c++;
      return c;
    });
    const rows = (project.resources || []).map((r) => {
      const cap = Math.max(0, Number(r.cap == null ? 100 : r.cap) || 0) / 100;
      const cells = weeks.map((w, k) => ({ days: 0, cap: Math.round(capDays[k] * cap * 10) / 10, over: false, tasks: [] }));
      let total = 0;
      for (const x of sched.list) {
        const t = tasks[x.index];
        if (x.summary || !x.dur || !(t.res || []).includes(r.id)) continue;
        for (let d = x.s; d < x.f; d++) {
          if (!cal.isWork(d)) continue;
          const cell = cells[Math.floor((d - weeks[0]) / 7)];
          if (!cell) continue;
          cell.days++;
          total++;
          if (!cell.tasks.includes(t.name)) cell.tasks.push(t.name);
        }
      }
      for (const c of cells) c.over = c.days > c.cap + 1e-9;
      return { id: r.id, name: r.name, cells, total, over: cells.some((c) => c.over) };
    });
    return { weeks: weeks.map(fromDay), rows };
  }

  /* ---------- Gegevens opschonen ---------- */
  function normalize(d, env) {
    const uid = env.uid;
    const obj = (v) => v && typeof v === 'object' && !Array.isArray(v);
    if (!obj(d)) d = {};
    const out = {
      start: isDate(d.start) ? d.start : env.today,
      calendar: {
        days: Array.isArray(d.calendar && d.calendar.days) && d.calendar.days.length === 7 && d.calendar.days.some(Boolean)
          ? d.calendar.days.map(Boolean) : DEFAULT_DAYS.slice(),
        holidays: !!(d.calendar && d.calendar.holidays),
        off: [...new Set(((d.calendar && d.calendar.off) || []).filter(isDate))].sort(),
      },
      resources: [],
      tasks: [],
      baseline: null,
      view: ['gantt', 'board', 'load', 'calendar'].includes(d.view) ? d.view : 'gantt',
      zoom: ['day', 'week', 'month', 'quarter'].includes(d.zoom) ? d.zoom : 'day',
      critical: !!d.critical,
      showBaseline: !!d.showBaseline,
    };
    if (d.split > 0) out.split = Math.round(d.split);
    const seen = new Set();
    const fresh = (id) => {
      id = typeof id === 'string' && id && !seen.has(id) ? id : uid();
      seen.add(id);
      return id;
    };
    for (const r of Array.isArray(d.resources) ? d.resources : []) {
      if (!obj(r)) continue;
      out.resources.push({
        id: fresh(r.id), name: String(r.name || 'Naamloos').slice(0, 80), role: String(r.role || '').slice(0, 80),
        cap: Math.max(0, Math.min(1000, Math.round(Number(r.cap == null ? 100 : r.cap)) || 0)),
      });
    }
    const resIds = new Set(out.resources.map((r) => r.id));
    for (const t of Array.isArray(d.tasks) ? d.tasks : []) {
      if (!obj(t)) continue;
      const task = {
        id: fresh(t.id), name: String(t.name == null ? '' : t.name).slice(0, 300), level: Math.round(Number(t.level)) || 0,
        dur: Math.max(0, Math.min(5000, Math.round(Number(t.dur == null ? 1 : t.dur)) || 0)),
        pct: Math.max(0, Math.min(100, Math.round(Number(t.pct)) || 0)),
        pred: [], res: [...new Set((Array.isArray(t.res) ? t.res : []).filter((id) => resIds.has(id)))],
        note: String(t.note || ''),
      };
      for (const p of Array.isArray(t.pred) ? t.pred : []) {
        if (obj(p) && typeof p.id === 'string') task.pred.push({ id: p.id, type: TYPES.includes(p.type) ? p.type : 'FS', lag: Math.round(Number(p.lag)) || 0 });
      }
      if (t.manual && isDate(t.start)) {
        task.manual = true;
        task.start = t.start;
      }
      if (isDate(t.notBefore)) task.notBefore = t.notBefore;
      if (t.collapsed) task.collapsed = true;
      out.tasks.push(task);
    }
    fixLevels(out.tasks);
    const ids = new Set(out.tasks.map((t) => t.id));
    for (const t of out.tasks) t.pred = t.pred.filter((p) => ids.has(p.id) && p.id !== t.id);
    if (obj(d.baseline) && obj(d.baseline.tasks)) {
      const base = { at: Number(d.baseline.at) || 0, tasks: {} };
      for (const id of Object.keys(d.baseline.tasks)) {
        const b = d.baseline.tasks[id];
        if (ids.has(id) && obj(b) && isDate(b.start) && isDate(b.end)) base.tasks[id] = { start: b.start, end: b.end };
      }
      out.baseline = base;
    }
    return out;
  }

  /* ---------- Tabellen en CSV ---------- */
  const HEAD = ['Nr', 'Taak', 'Niveau', 'Duur (dagen)', 'Begin', 'Einde', '% gereed', 'Voorgangers', 'Toegewezen aan', 'Notitie'];
  const nlDate = (s) => (isDate(s) ? s.slice(8) + '-' + s.slice(5, 7) + '-' + s.slice(0, 4) : '');

  /* De takenlijst als rijen, met de koppen op de eerste rij. dates: 'iso' (jjjj-mm-dd) of anders dd-mm-jjjj. */
  function toRows(project, sched, dates) {
    const tasks = project.tasks || [];
    const names = new Map((project.resources || []).map((r) => [r.id, r.name]));
    const date = dates === 'iso' ? (s) => s : nlDate;
    const rows = [HEAD.slice()];
    tasks.forEach((t, i) => {
      const x = sched.byId[t.id];
      rows.push([
        i + 1, t.name, t.level + 1, x.dur, date(x.start), date(x.end), x.pct, formatPreds(t.pred, tasks),
        (t.res || []).map((id) => names.get(id)).filter(Boolean).join(', '), t.note || '',
      ]);
    });
    return rows;
  }

  function parseDate(v) {
    const s = String(v == null ? '' : v).trim();
    const check = (y, mo, d) => {
      const out = y + '-' + pad(Number(mo)) + '-' + pad(Number(d));
      return isDate(out) ? out : null;
    };
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
    if (m) return check(m[1], m[2], m[3]);
    m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(s);
    if (m) return check(m[3].length === 2 ? '20' + m[3] : m[3], m[2], m[1]);
    return null;
  }

  const COLS = [
    ['name', /^(taak|taaknaam|naam|name|task|task name|omschrijving|titel|title|activiteit|onderwerp)$/],
    ['level', /^(niveau|level|outline level|inspringing)$/],
    ['dur', /^(duur|duur \(dagen\)|duration|dagen|days|werkdagen)$/],
    ['start', /^(begin|begindatum|start|startdatum|start date|van|datum)$/],
    ['end', /^(einde|eind|einddatum|finish|end|end date|tot|deadline|klaar op)$/],
    ['pct', /^(%|% gereed|gereed|voortgang|progress|% complete|percent complete|klaar)$/],
    ['pred', /^(voorgangers|voorganger|predecessors|na|afhankelijk van)$/],
    ['res', /^(toegewezen aan|toegewezen|middelen|resources|resource names|wie|eigenaar|verantwoordelijke|door)$/],
    ['note', /^(notitie|notities|notes|opmerking|opmerkingen|toelichting)$/],
  ];

  /* Maakt taken van rijen uit een tabel of CSV. Herkent de koppen; zonder herkenbare koppen is de eerste
     kolom de naam. Geeft { tasks, resources, start }. */
  function fromRows(rows, env) {
    rows = (rows || []).filter((r) => Array.isArray(r) && r.some((c) => c != null && String(c).trim() !== ''));
    const uid = env.uid;
    const cal = makeCalendar(null);
    let map = {};
    if (rows.length) {
      rows[0].forEach((c, k) => {
        const head = String(c == null ? '' : c).trim().toLowerCase();
        for (const [key, re] of COLS) if (map[key] === undefined && re.test(head)) map[key] = k;
      });
    }
    let body = rows;
    if (map.name !== undefined) body = rows.slice(1);
    else map = { name: 0 };
    const tasks = [];
    const resources = [];
    const resByName = new Map();
    const pending = [];
    const text = (r, key) => (map[key] === undefined || r[map[key]] == null ? '' : String(r[map[key]]).trim());
    for (const r of body) {
      const raw = r[map.name] == null ? '' : String(r[map.name]);
      const name = raw.trim();
      if (!name) continue;
      const t = { id: uid(), name: name.slice(0, 300), level: 0, dur: 1, pct: 0, pred: [], res: [], note: text(r, 'note') };
      if (map.level !== undefined) t.level = Math.max(0, (parseInt(text(r, 'level'), 10) || 1) - 1);
      else t.level = Math.min(8, Math.floor(/^[ \t\u00a0]*/.exec(raw)[0].replace(/\t/g, '  ').length / 2));
      const start = parseDate(text(r, 'start'));
      const end = parseDate(text(r, 'end'));
      const d = parseDuration(text(r, 'dur'), 5);
      if (d != null) t.dur = d;
      else if (start && end && end >= start) t.dur = Math.max(1, cal.diff(cal.next(toDay(start)), cal.next(toDay(end) + 1)));
      else if (!start && end) t.dur = 0;
      const pctText = text(r, 'pct');
      const pct = parseFloat(pctText.replace(',', '.'));
      /* 0,4 zonder procentteken is een fractie (zoals een spreadsheet procenten bewaart). */
      if (pct >= 0) t.pct = Math.min(100, Math.round(pct < 1 && pct > 0 && !/%/.test(pctText) ? pct * 100 : pct));
      const when = start || (t.dur === 0 ? end : null);
      if (when) t.notBefore = when;
      for (const who of text(r, 'res').split(/[,;]/).map((s) => s.trim()).filter(Boolean)) {
        const key = who.toLowerCase();
        if (!resByName.has(key)) {
          const res = { id: uid(), name: who.slice(0, 80), role: '', cap: 100 };
          resByName.set(key, res);
          resources.push(res);
        }
        if (!t.res.includes(resByName.get(key).id)) t.res.push(resByName.get(key).id);
      }
      if (text(r, 'pred')) pending.push([t, text(r, 'pred')]);
      tasks.push(t);
    }
    fixLevels(tasks);
    for (const [t, value] of pending) {
      t.pred = parsePreds(value, tasks, t, 5).preds;
      /* Een taak met voorgangers volgt die voorgangers; de datum uit het bestand is dan geen harde grens. */
      if (t.pred.length) delete t.notBefore;
    }
    /* Samenvattingstaken krijgen hun datums van wat eronder staat. */
    tasks.forEach((t, i) => {
      if (isSummary(tasks, i)) delete t.notBefore;
    });
    let first = null;
    for (const t of tasks) if (t.notBefore && (!first || t.notBefore < first)) first = t.notBefore;
    return { tasks, resources, start: first };
  }

  function toCSV(rows, delimiter) {
    const sep = delimiter || ';';
    const cell = (v) => {
      let s = v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v);
      /* Een spreadsheet mag tekst die met = of + begint niet als formule uitvoeren. */
      if (typeof v !== 'number' && /^[=+@\t\r]/.test(s)) s = "'" + s;
      return s.includes(sep) || /["\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return rows.map((r) => r.map(cell).join(sep)).join('\r\n') + '\r\n';
  }
  function parseCSV(text) {
    text = String(text || '').replace(/^\ufeff/, '');
    const first = text.split(/\r?\n/, 1)[0] || '';
    const count = (ch) => first.split(ch).length - 1;
    let sep = ',';
    if (count(';') && count(';') >= count(',') && count(';') >= count('\t')) sep = ';';
    else if (count('\t') > count(',')) sep = '\t';
    const rows = [];
    let row = [];
    let cur = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"' && text[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') quoted = false;
        else cur += ch;
      } else if (ch === '"' && cur === '') quoted = true;
      else if (ch === sep) {
        row.push(cur);
        cur = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cur);
        rows.push(row);
        row = [];
        cur = '';
      } else cur += ch;
    }
    if (cur !== '' || row.length) {
      row.push(cur);
      rows.push(row);
    }
    return rows;
  }

  /* ---------- Microsoft Project XML (MSPDI) ---------- */
  const xmlEsc = (s) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const LINK_CODE = { FF: 0, FS: 1, SF: 2, SS: 3 };
  const LINK_TYPE = ['FF', 'FS', 'SF', 'SS'];

  function toMSPDI(project, sched, title) {
    const cal = sched.calendar;
    const tasks = project.tasks || [];
    const uidOf = new Map(tasks.map((t, i) => [t.id, i + 1]));
    const resUid = new Map((project.resources || []).map((r, i) => [r.id, i + 1]));
    const tag = (name, value) => '<' + name + '>' + xmlEsc(value) + '</' + name + '>';
    const hours = (d) => 'PT' + d * 8 + 'H0M0S';
    const out = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', '<Project xmlns="http://schemas.microsoft.com/project">'];
    out.push(tag('SaveVersion', 14), tag('Name', title || 'Project'), tag('Title', title || 'Project'), tag('ScheduleFromStart', 1));
    out.push(tag('StartDate', sched.start + 'T08:00:00'), tag('FinishDate', sched.end + 'T17:00:00'));
    out.push(tag('CalendarUID', 1), tag('DefaultStartTime', '08:00:00'), tag('DefaultFinishTime', '17:00:00'));
    out.push(tag('MinutesPerDay', 480), tag('MinutesPerWeek', 480 * cal.perWeek), tag('DaysPerMonth', 4 * cal.perWeek), tag('DurationFormat', 7));
    out.push('<Calendars><Calendar>', tag('UID', 1), tag('Name', 'Standaard'), tag('IsBaseCalendar', 1), '<WeekDays>');
    /* DayType 1 is zondag … 7 is zaterdag. */
    for (let type = 1; type <= 7; type++) {
      const works = cal.days[(type + 5) % 7];
      out.push('<WeekDay>' + tag('DayType', type) + tag('DayWorking', works ? 1 : 0) + (works
        ? '<WorkingTimes><WorkingTime><FromTime>08:00:00</FromTime><ToTime>12:00:00</ToTime></WorkingTime>' +
          '<WorkingTime><FromTime>13:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime></WorkingTimes>'
        : '') + '</WeekDay>');
    }
    out.push('</WeekDays>');
    /* Vrije dagen en feestdagen rond het project als uitzonderingen. */
    const free = [];
    for (let n = toDay(sched.start) - 31, end = toDay(sched.end) + 366; n <= end; n++) {
      const why = cal.reason(n);
      if (why && why !== 'Weekend') free.push([fromDay(n), why]);
    }
    for (const d of (project.calendar && project.calendar.off) || []) {
      if (isDate(d) && !free.some((f) => f[0] === d)) free.push([d, 'Vrije dag']);
    }
    if (free.length) {
      out.push('<Exceptions>');
      for (const [d, why] of free.sort()) {
        out.push('<Exception><EnteredByOccurrences>0</EnteredByOccurrences><TimePeriod>' + tag('FromDate', d + 'T00:00:00') + tag('ToDate', d + 'T23:59:00') +
          '</TimePeriod><Occurrences>1</Occurrences>' + tag('Name', why) + '<Type>1</Type><DayWorking>0</DayWorking></Exception>');
      }
      out.push('</Exceptions>');
    }
    out.push('</Calendar></Calendars>', '<Tasks>');
    const numbers = [];
    tasks.forEach((t, i) => {
      const x = sched.byId[t.id];
      numbers.length = t.level + 1;
      numbers[t.level] = (numbers[t.level] || 0) + 1;
      const stone = !x.summary && x.dur === 0;
      const time = stone ? (x.eod ? 'T17:00:00' : 'T08:00:00') : null;
      out.push('<Task>' + tag('UID', i + 1) + tag('ID', i + 1) + tag('Name', t.name) + tag('Type', 0) + tag('IsNull', 0) +
        tag('OutlineNumber', numbers.join('.')) + tag('OutlineLevel', t.level + 1) +
        tag('Start', x.start + (time || 'T08:00:00')) + tag('Finish', x.end + (time || 'T17:00:00')) +
        tag('Duration', hours(x.dur)) + tag('DurationFormat', 7) + tag('Milestone', stone ? 1 : 0) + tag('Summary', x.summary ? 1 : 0) +
        tag('Critical', x.critical ? 1 : 0) + tag('PercentComplete', x.pct) + tag('Manual', t.manual ? 1 : 0) +
        (t.manual ? tag('ManualStart', x.start + 'T08:00:00') + tag('ManualFinish', x.end + 'T17:00:00') + tag('ManualDuration', hours(x.dur)) : '') +
        (isDate(t.notBefore) && !x.summary && !t.manual ? tag('ConstraintType', 4) + tag('ConstraintDate', t.notBefore + 'T08:00:00') : tag('ConstraintType', 0)) +
        tag('CalendarUID', -1) + (t.note ? tag('Notes', t.note) : '') +
        (t.pred || []).filter((p) => uidOf.has(p.id)).map((p) => '<PredecessorLink>' + tag('PredecessorUID', uidOf.get(p.id)) +
          tag('Type', LINK_CODE[p.type]) + tag('CrossProject', 0) + tag('LinkLag', (p.lag || 0) * 4800) + tag('LagFormat', 7) + '</PredecessorLink>').join('') +
        '</Task>');
    });
    out.push('</Tasks>', '<Resources>');
    (project.resources || []).forEach((r, i) => {
      out.push('<Resource>' + tag('UID', i + 1) + tag('ID', i + 1) + tag('Name', r.name) + tag('Type', 1) + tag('IsNull', 0) +
        (r.role ? tag('Group', r.role) : '') + tag('MaxUnits', (r.cap == null ? 100 : r.cap) / 100) + tag('CalendarUID', 1) + '</Resource>');
    });
    out.push('</Resources>', '<Assignments>');
    let a = 0;
    tasks.forEach((t, i) => {
      const x = sched.byId[t.id];
      for (const id of t.res || []) {
        if (!resUid.has(id)) continue;
        out.push('<Assignment>' + tag('UID', ++a) + tag('TaskUID', i + 1) + tag('ResourceUID', resUid.get(id)) + tag('Units', 1) +
          tag('Start', x.start + 'T08:00:00') + tag('Finish', x.end + 'T17:00:00') + tag('Work', hours(x.dur)) + '</Assignment>');
      }
    });
    out.push('</Assignments>', '</Project>');
    return out.join('\n') + '\n';
  }

  /* Klein XML-leesprogramma: genoeg voor MSPDI (elementen met tekst; attributen zijn niet nodig). */
  function parseXml(text) {
    const unesc = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
      e = e.toLowerCase();
      if (e[0] === '#') {
        const code = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
      }
      return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e];
    });
    const rootNode = { name: '#root', kids: [], text: '' };
    const stack = [rootNode];
    const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>|([^<]+)/g;
    let m;
    while ((m = re.exec(text))) {
      const top = stack[stack.length - 1];
      if (m[1] != null) top.text += m[1];
      else if (m[2]) {
        if (stack.length > 1) stack.pop();
      } else if (m[3]) {
        const node = { name: m[3].replace(/^.*:/, ''), kids: [], text: '' };
        top.kids.push(node);
        if (!m[5]) stack.push(node);
      } else if (m[6]) top.text += unesc(m[6]);
    }
    return rootNode;
  }

  /* Leest een MSPDI-bestand. Geeft { title, project } of null als het geen projectbestand is. */
  function fromMSPDI(text, env) {
    const uid = env.uid;
    const doc = parseXml(String(text || ''));
    const proj = doc.kids.find((k) => k.name === 'Project');
    if (!proj) return null;
    const kid = (node, name) => (node ? node.kids.find((k) => k.name === name) : null);
    const kids = (node, name) => (node ? node.kids.filter((k) => k.name === name) : []);
    const val = (node, name) => {
      const k = kid(node, name);
      return k ? k.text.trim() : '';
    };
    const dateOf = (s) => parseDate(String(s).slice(0, 10));
    const perDay = (Number(val(proj, 'MinutesPerDay')) || 480) / 60;
    const durOf = (s) => {
      const m = /^P(?:(\d+(?:\.\d+)?)D)?T?(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(s);
      if (!m || !s) return null;
      const h = (Number(m[1]) || 0) * 24 + (Number(m[2]) || 0) + (Number(m[3]) || 0) / 60 + (Number(m[4]) || 0) / 3600;
      return Math.max(0, Math.round(h / perDay));
    };

    /* Werkkalender */
    const calendar = { days: DEFAULT_DAYS.slice(), holidays: false, off: [] };
    const cals = kids(kid(proj, 'Calendars'), 'Calendar');
    const base = cals.find((c) => val(c, 'UID') === val(proj, 'CalendarUID')) || cals.find((c) => val(c, 'IsBaseCalendar') === '1') || cals[0];
    if (base) {
      const days = DEFAULT_DAYS.slice();
      let any = false;
      for (const wd of kids(kid(base, 'WeekDays'), 'WeekDay')) {
        const type = Number(val(wd, 'DayType'));
        if (type >= 1 && type <= 7) {
          days[(type + 5) % 7] = val(wd, 'DayWorking') === '1';
          any = true;
        }
      }
      if (any && days.some(Boolean)) calendar.days = days;
      const off = new Set();
      for (const ex of kids(kid(base, 'Exceptions'), 'Exception')) {
        if (val(ex, 'DayWorking') === '1') continue;
        const period = kid(ex, 'TimePeriod');
        const a = dateOf(val(period, 'FromDate'));
        const b = dateOf(val(period, 'ToDate')) || a;
        if (!a) continue;
        for (let n = toDay(a), end = Math.min(toDay(b), toDay(a) + 366); n <= end; n++) off.add(fromDay(n));
      }
      calendar.off = [...off].sort();
    }

    /* Middelen */
    const resources = [];
    const resByUid = new Map();
    for (const r of kids(kid(proj, 'Resources'), 'Resource')) {
      const name = val(r, 'Name');
      if (!name) continue;
      const units = Number(val(r, 'MaxUnits'));
      const res = { id: uid(), name: name.slice(0, 80), role: val(r, 'Group').slice(0, 80), cap: units > 0 ? Math.round(units * 100) : 100 };
      resources.push(res);
      resByUid.set(val(r, 'UID'), res.id);
    }

    /* Taken */
    const projStart = dateOf(val(proj, 'StartDate'));
    const tasks = [];
    const byUid = new Map();
    const pending = [];
    const cal = makeCalendar(calendar);
    for (const t of kids(kid(proj, 'Tasks'), 'Task')) {
      const level = Number(val(t, 'OutlineLevel'));
      if (val(t, 'IsNull') === '1' || level < 1 || val(t, 'UID') === '0') continue;
      const start = dateOf(val(t, 'Start'));
      const finish = dateOf(val(t, 'Finish'));
      let dur = durOf(val(t, 'Duration'));
      if (dur == null) dur = start && finish ? cal.diff(cal.next(toDay(start)), cal.next(toDay(finish) + 1)) : 1;
      if (val(t, 'Milestone') === '1') dur = 0;
      const task = {
        id: uid(), name: val(t, 'Name').slice(0, 300), level: level - 1, dur,
        pct: Math.max(0, Math.min(100, Math.round(Number(val(t, 'PercentComplete'))) || 0)),
        pred: [], res: [], note: val(t, 'Notes'),
      };
      const links = kids(t, 'PredecessorLink');
      const constraint = Number(val(t, 'ConstraintType'));
      if (val(t, 'Manual') === '1' && start) {
        task.manual = true;
        task.start = start;
      } else if ([2, 4, 5, 7].includes(constraint) && dateOf(val(t, 'ConstraintDate'))) task.notBefore = dateOf(val(t, 'ConstraintDate'));
      else if (start && !links.length && (!projStart || start > projStart)) task.notBefore = start;
      for (const link of links) {
        const lagFormat = Number(val(link, 'LagFormat'));
        const lag = Number(val(link, 'LinkLag')) || 0;
        /* LinkLag staat in tienden van minuten; procentuele vertraging (19, 20) wordt niet overgenomen. */
        pending.push([task, val(link, 'PredecessorUID'), LINK_TYPE[Number(val(link, 'Type') || 1)] || 'FS',
          lagFormat === 19 || lagFormat === 20 ? 0 : Math.round(lag / 10 / 60 / perDay)]);
      }
      byUid.set(val(t, 'UID'), task);
      tasks.push(task);
    }
    fixLevels(tasks);
    for (const [task, predUid, type, lag] of pending) {
      const pred = byUid.get(predUid);
      if (pred && pred !== task && !task.pred.some((p) => p.id === pred.id)) task.pred.push({ id: pred.id, type, lag });
    }
    tasks.forEach((t, i) => {
      if (isSummary(tasks, i)) {
        delete t.notBefore;
        delete t.manual;
        delete t.start;
      }
    });
    for (const a of kids(kid(proj, 'Assignments'), 'Assignment')) {
      const task = byUid.get(val(a, 'TaskUID'));
      const res = resByUid.get(val(a, 'ResourceUID'));
      if (task && res && !task.res.includes(res)) task.res.push(res);
    }
    let start = projStart;
    if (!start) for (const t of tasks) if (t.notBefore && (!start || t.notBefore < start)) start = t.notBefore;
    return {
      title: (val(proj, 'Title') || val(proj, 'Name') || '').replace(/\.(xml|mpp)$/i, '').slice(0, 120),
      project: { start: start || env.today, calendar, resources, tasks },
    };
  }

  const api = {
    TYPES, TYPE_NL, TYPE_LABEL, isDate, toDay, fromDay, weekdayOf, nlDate, parseDate,
    makeCalendar, fixLevels, subtreeEnd, isSummary, parentOf, indent, outdent, move, remove,
    parsePreds, formatPreds, parseDuration, formatDuration,
    schedule, workload, normalize, toRows, fromRows, toCSV, parseCSV, toMSPDI, fromMSPDI, parseXml,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PillarSchedule = api;
})(typeof window !== 'undefined' ? window : globalThis);
