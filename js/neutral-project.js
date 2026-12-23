/* Pillar Project — van en naar de neutrale vorm (zie neutral.js).
   Wordt op de pagina's van alle apps geladen: alleen functies op de gegevens, niets van de Project-pagina zelf.
   Nodig, in deze volgorde: core.js, schedule.js, neutral.js; calendar.js mag erbij (dan tellen de Nederlandse
   feestdagen mee in de planning). Het model van een project staat beschreven bij normalize() in schedule.js. */
(function () {
  'use strict';
  const P = window.Pillar;
  const N = P && P.neutral;
  const S = window.PillarSchedule;
  if (!N || !S) return;

  const MAX_TASKS = 3000;
  const today = () => {
    const d = new Date();
    return S.fromDay(Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5));
  };
  const env = () => ({ uid: P.uid, today: today() });
  const holidays = (year) => (window.PillarCalendar ? window.PillarCalendar.holidaysNL(year) : []);
  const plan = (project) => S.schedule(project, { holidays });
  const days = (n) => n + (n === 1 ? ' werkdag' : ' werkdagen');

  /* ---------- Project → neutraal ----------
     De takenlijst als tabel (dezelfde kolommen als de CSV-export, zodat teruglezen niets verliest) en als
     document met een korte samenvatting erboven. Middelen gaan mee als tweede tabel. */
  function to(data) {
    const project = S.normalize(data, env());
    const sched = plan(project);
    const rows = S.toRows(project, sched);
    const tables = [{ name: 'Taken', rows }];
    if (project.resources.length) {
      tables.push({
        name: 'Middelen',
        rows: [['Naam', 'Rol', 'Beschikbaar (%)']].concat(project.resources.map((r) => [r.name, r.role || '', r.cap])),
      });
    }
    let html = '';
    if (project.tasks.length) {
      html += '<p>' + P.esc('Planning van ' + S.nlDate(sched.start) + ' t/m ' + S.nlDate(sched.end) + ' · doorlooptijd ' + days(sched.days) + ' · ' + sched.pct + '% gereed') + '</p>';
      html += '<h2>Taken</h2><table><tbody><tr>' + rows[0].map((c) => '<th>' + P.esc(c) + '</th>').join('') + '</tr>';
      project.tasks.forEach((t, i) => {
        const x = sched.byId[t.id];
        html += '<tr>' + rows[i + 1].map((c, k) => {
          const text = P.esc(N.cellText(c)) || '<br>';
          if (k === 1) return '<td>' + (x.summary ? '<strong>' + text + '</strong>' : text) + '</td>';
          return '<td' + (typeof c === 'number' ? ' style="text-align:right;"' : '') + '>' + text + '</td>';
        }).join('') + '</tr>';
      });
      html += '</tbody></table>';
      if (tables.length > 1) html += '<h2>Middelen</h2>' + N.tablesToHtml([{ rows: tables[1].rows }]);
    } else html = '<p><br></p>';
    return { html, tables };
  }

  /* ---------- Neutraal → project ---------- */
  const NAME = /^(taak|taaknaam|naam|name|task|task name|omschrijving|titel|title|activiteit|onderwerp)$/;
  const KNOWN = /^(niveau|level|duur|duur \(dagen\)|duration|dagen|days|werkdagen|begin|begindatum|start|startdatum|start date|van|datum|einde|eind|einddatum|finish|end|end date|tot|deadline|% gereed|gereed|voortgang|progress|voorgangers|predecessors|toegewezen aan|toegewezen|middelen|resources|wie|eigenaar|notitie|notities|notes|opmerking|opmerkingen)$/;
  const cell = (v) => String(v == null ? '' : v).trim().toLowerCase();

  /* Hoe goed lijkt een tabel op een takenlijst? 0 = geen kolom met namen gevonden. */
  function score(table) {
    const head = (table.rows || [])[0];
    if (!head || table.header === false || !head.some((c) => NAME.test(cell(c)))) return 0;
    return 1 + head.filter((c) => KNOWN.test(cell(c))).length;
  }
  const isResources = (table) => {
    const head = ((table.rows || [])[0] || []).map(cell);
    return head.some((c) => c === 'naam' || c === 'name') && head.some((c) => c === 'rol' || /^beschikbaar/.test(c));
  };

  /* Een spreadsheet bewaart datums soms als getal of als tekst met een tijd erachter; maak er gewone cellen van. */
  const tidy = (rows) => rows.map((r) => r.map((c) => (typeof c === 'number' ? N.cellText(c) : c)));

  /* Taken uit de koppen en regels van een document: een kop wordt een samenvattingstaak, elke korte regel of
     elk lijstpunt eronder een taak. Lange alinea's worden de notitie van de taak erboven. */
  const BOX = /^\s*(?:[☐☑☒✓✔]|\[[ xX✓]?\])\s*/;
  const DONE = /^\s*(?:[☑☒✓✔]|\[[xX✓]\])/;
  function fromOutline(html) {
    const parts = N.outline(html);
    const levels = [...new Set(parts.filter((p) => p.title).map((p) => p.level))].sort((a, b) => a - b);
    const tasks = [];
    const add = (name, level, pct) => {
      const t = { id: P.uid(), name: name.slice(0, 300), level, dur: 1, pct: pct || 0, pred: [], res: [], note: '' };
      tasks.push(t);
      return t;
    };
    for (const part of parts) {
      if (tasks.length >= MAX_TASKS) break;
      let level = 0;
      let last = null;
      if (part.title) {
        level = levels.indexOf(part.level) + 1;
        last = add(part.title, level - 1);
      }
      for (let line of N.htmlToText(part.html).split('\n')) {
        if (tasks.length >= MAX_TASKS) break;
        const bullet = /^•\s*/.test(line);
        line = line.replace(/^•\s*/, '');
        const done = DONE.test(line);
        line = line.replace(BOX, '').split('\t')[0].replace(/\s+/g, ' ').trim();
        if (!line) continue;
        if (!bullet && line.length > 90 && last) last.note = (last.note ? last.note + '\n' : '') + line;
        else last = add(line, level, done ? 100 : 0);
      }
    }
    return { tasks, resources: [], start: null };
  }

  function from(n) {
    const e = env();
    const tables = (n.tables || []).filter((t) => t && Array.isArray(t.rows) && t.rows.length);
    let best = null;
    for (const t of tables) if (score(t) > (best ? score(best) : 0) && !(isResources(t) && score(t) < 2)) best = t;
    let got;
    if (best) got = S.fromRows(tidy(best.rows), e);
    else {
      got = fromOutline(n.html || '');
      /* Geen koppen of regels, maar wel een echte tabel: de eerste kolom zijn de namen. */
      const real = tables.find((t) => t.header !== false);
      if (real && (!got.tasks.length || !N.outline(n.html || '').some((p) => p.title))) got = S.fromRows(tidy(real.rows), e);
    }
    if (got.tasks.length > MAX_TASKS) got.tasks.length = MAX_TASKS;

    /* Rol en beschikbaarheid uit een tabel met middelen (zoals to() die meegeeft). */
    const resTable = tables.find((t) => t !== best && isResources(t));
    if (resTable) {
      const head = resTable.rows[0].map(cell);
      const col = (test) => head.findIndex(test);
      const iName = col((c) => c === 'naam' || c === 'name');
      const iRole = col((c) => c === 'rol');
      const iCap = col((c) => /^beschikbaar/.test(c));
      for (const r of resTable.rows.slice(1)) {
        const name = String(r[iName] == null ? '' : r[iName]).trim();
        if (!name) continue;
        let res = got.resources.find((x) => x.name.toLowerCase() === name.toLowerCase());
        if (!res) {
          res = { id: P.uid(), name: name.slice(0, 80), role: '', cap: 100 };
          got.resources.push(res);
        }
        if (iRole >= 0 && r[iRole] != null) res.role = String(r[iRole]).trim().slice(0, 80);
        const cap = iCap >= 0 ? parseFloat(String(r[iCap]).replace(',', '.')) : NaN;
        if (cap >= 0) res.cap = Math.round(cap);
      }
    }

    const project = S.normalize({
      start: got.start || e.today,
      calendar: { days: [true, true, true, true, true, false, false], holidays: true, off: [] },
      resources: got.resources,
      tasks: got.tasks,
    }, e);
    /* Een lang project opent op weken, zodat het meteen in beeld past. */
    const span = project.tasks.length ? plan(project).days : 0;
    project.zoom = span > 250 ? 'month' : span > 45 ? 'week' : 'day';
    return project;
  }

  N.register('project', { to, from });
})();
