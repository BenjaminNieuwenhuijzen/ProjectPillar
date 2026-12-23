/* Pillar Agenda — van en naar de neutrale vorm (zie neutral.js).
   Wordt op de pagina's van alle apps geladen: alleen functies op de gegevens, niets van de Agenda-pagina zelf.
   agenda   = { cats, events, tasks, contacts, view }
   afspraak = { id, title, date, end, allDay, start, stop, cat, place, notes, repeat, until, skip }
   taak     = { id, title, due, done, prio, notes }
   contact  = { id, name, org, role, email, phone, mobile, address, birthday, notes } */
(function () {
  'use strict';
  const P = window.Pillar;
  const N = P && P.neutral;
  if (!N) return;
  const C = window.PillarCalendar;
  const T = window.PillarTable;

  const COLORS = ['#2470c9', '#0e8f7e', '#c8325e', '#a8720b', '#5b4bdb', '#5d7c1d', '#b0409c'];
  const REPEAT_NAMES = { day: 'Elke dag', workday: 'Elke werkdag', week: 'Elke week', '2week': 'Om de week', month: 'Elke maand', year: 'Elk jaar' };
  const cat = (name, n) => ({ id: P.uid(), name, color: COLORS[n % COLORS.length] });
  const event = (o) => ({ id: P.uid(), title: '', date: '', end: '', allDay: false, start: '09:00', stop: '10:00', cat: '', place: '', notes: '', repeat: '', until: '', skip: [], ...o });
  const task = (o) => ({ id: P.uid(), title: '', due: '', done: false, prio: false, notes: '', ...o });
  const contact = (o) => ({ id: P.uid(), name: '', org: '', role: '', email: '', phone: '', mobile: '', address: '', birthday: '', notes: '', ...o });

  const pad = (n) => String(n).padStart(2, '0');
  const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && (!C || C.isDate(s));
  const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  /* 2026-12-15 → 15-12-2026, zoals het in een Nederlands document staat. */
  const nl = (d) => (isDate(d) ? d.slice(8) + '-' + d.slice(5, 7) + '-' + d.slice(0, 4) : '');
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);

  /* ---------- Agenda → neutraal ---------- */
  function to(data) {
    data = data || {};
    const cats = new Map(list(data.cats).map((c) => [c.id, c.name]));
    const events = list(data.events).filter((e) => isDate(e.date)).sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')));
    const tasks = list(data.tasks);
    const contacts = list(data.contacts).slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'nl', { sensitivity: 'base' }));
    const tables = [];
    if (events.length || (!tasks.length && !contacts.length)) {
      tables.push({
        name: 'Afspraken',
        rows: [['Datum', 'Einddatum', 'Begin', 'Einde', 'Titel', 'Categorie', 'Plaats', 'Herhaling', 'Notities'],
          ...events.map((e) => [
            nl(e.date), nl(e.end), e.allDay ? '' : e.start || '', e.allDay ? '' : e.stop || '', e.title || '', cats.get(e.cat) || '', e.place || '',
            REPEAT_NAMES[e.repeat] ? REPEAT_NAMES[e.repeat] + (isDate(e.until) ? ' tot ' + nl(e.until) : '') : '', e.notes || '',
          ])],
      });
    }
    if (tasks.length) {
      tables.push({
        name: 'Taken',
        rows: [['Taak', 'Deadline', 'Klaar', 'Belangrijk', 'Notities'],
          ...tasks.map((t) => [t.title || '', nl(t.due), t.done ? 'Ja' : 'Nee', t.prio ? 'Ja' : 'Nee', t.notes || ''])],
      });
    }
    if (contacts.length) {
      tables.push({
        name: 'Contacten',
        rows: [['Naam', 'Organisatie', 'Functie', 'E-mail', 'Telefoon', 'Mobiel', 'Adres', 'Verjaardag', 'Notities'],
          ...contacts.map((c) => [c.name || '', c.org || '', c.role || '', c.email || '', c.phone || '', c.mobile || '', c.address || '', nl(c.birthday), c.notes || ''])],
      });
    }
    return { html: N.tablesToHtml(tables, { headings: true }), tables };
  }

  /* ---------- Waarden lezen ---------- */
  const text = (v) => (v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : v === true ? 'ja' : v === false ? 'nee' : String(v)).trim();

  /* Een datum uit een cel: tekst in gangbare schrijfwijzen, of het volgnummer waarmee spreadsheets datums bewaren. */
  function dateOf(v) {
    if (typeof v === 'number') {
      if (v < 20000 || v > 80000) return '';
      const d = new Date(Math.round((Math.floor(v) - 25569) * 86400000));
      const s = d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
      return isDate(s) ? s : '';
    }
    const s = text(v).replace(/^(ma|di|wo|do|vr|za|zo)[a-z]*\.?,?\s+/i, '');
    if (!s) return '';
    const d = T ? T.parseDate(s) : (/^(\d{4})-(\d{2})-(\d{2})/.exec(s) || [''])[0];
    return isDate(d) ? d : '';
  }
  /* Een tijd uit een cel: 9:00 · 09.00 · 9u30 · 14 uur · een dagdeel (0,375). */
  function timeOf(v) {
    if (typeof v === 'number') {
      if (v < 0 || v >= 1) return '';
      const min = Math.round(v * 1440);
      return pad(Math.floor(min / 60) % 24) + ':' + pad(min % 60);
    }
    const s = text(v).toLowerCase();
    let m = /(?:^|[^\d])(\d{1,2})[:.u](\d{2})(?!\d)/.exec(' ' + s);
    if (!m) m = /(?:^|[^\d])(\d{1,2})\s*(?:uur|u)\b/.exec(' ' + s);
    if (!m) return '';
    const t = pad(Number(m[1])) + ':' + (m[2] || '00');
    return isTime(t) ? t : '';
  }
  const yes = (v) => v === true || /^(ja|j|waar|true|yes|y|1|x|✓|✔|☑|klaar|gereed|afgerond|done|voltooid)$/i.test(text(v));
  const plus = (t, min) => {
    const total = Math.min(1439, Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) + min);
    return pad(Math.floor(total / 60)) + ':' + pad(total % 60);
  };

  /* "Elke week tot 31-12-2026" → { repeat: 'week', until: '2026-12-31' } */
  function repeatOf(v, date) {
    const s = text(v).toLowerCase();
    if (!s) return {};
    const m = /^(.*?)(?:\s+tot\s+(.+))?$/.exec(s);
    const repeat = Object.keys(REPEAT_NAMES).find((k) => REPEAT_NAMES[k].toLowerCase() === m[1].trim());
    if (!repeat) return {};
    const until = m[2] ? dateOf(m[2]) : '';
    return { repeat, until: until && until >= date ? until : '' };
  }

  /* ---------- Kolommen herkennen ---------- */
  const key = (v) => text(v).toLowerCase().replace(/[^a-z0-9]+/g, '');
  const WORDS = {
    date: ['datum', 'date', 'dag', 'begindatum', 'startdatum', 'startdate', 'wanneer', 'op'],
    end: ['einddatum', 'enddate', 'totenmet', 'tm', 'laatstedag'],
    start: ['begin', 'begintijd', 'starttijd', 'start', 'tijd', 'time', 'van', 'aanvang', 'starttime'],
    stop: ['einde', 'eind', 'eindtijd', 'tot', 'end', 'endtime'],
    title: ['titel', 'onderwerp', 'afspraak', 'omschrijving', 'title', 'subject', 'summary', 'wat', 'activiteit', 'gebeurtenis', 'event'],
    place: ['plaats', 'locatie', 'location', 'waar', 'ruimte', 'zaal'],
    cat: ['categorie', 'category', 'soort', 'type', 'agenda', 'kalender'],
    notes: ['notities', 'notitie', 'opmerking', 'opmerkingen', 'beschrijving', 'toelichting', 'description', 'notes', 'note', 'details'],
    repeat: ['herhaling', 'herhalen', 'repeat'],
    name: ['naam', 'name', 'volledigenaam', 'contact', 'contactpersoon', 'wie', 'fullname'],
    first: ['voornaam', 'firstname'],
    last: ['achternaam', 'lastname', 'familienaam'],
    email: ['email', 'emailadres', 'mail', 'mailadres'],
    phone: ['telefoon', 'telefoonnummer', 'tel', 'phone', 'vast'],
    mobile: ['mobiel', 'mobile', 'gsm', '06', 'mobielnummer'],
    org: ['organisatie', 'bedrijf', 'company', 'org', 'werkgever', 'organization', 'bedrijfsnaam'],
    role: ['functie', 'rol', 'role', 'jobtitle', 'functietitel'],
    address: ['adres', 'address', 'straat', 'woonplaats'],
    birthday: ['verjaardag', 'geboortedatum', 'birthday', 'geboren', 'jarig'],
    task: ['taak', 'task', 'actie', 'actiepunt', 'todo', 'tedoen'],
    done: ['klaar', 'gereed', 'done', 'afgerond', 'voltooid', 'status', 'afgevinkt'],
    due: ['deadline', 'vervaldatum', 'due', 'duedate', 'uiterlijk', 'voor'],
    prio: ['belangrijk', 'prio', 'prioriteit', 'priority', 'urgent'],
  };
  /* Welke kolom hoort bij welk begrip? Geeft { begrip: kolomnummer }. */
  function columns(header) {
    const out = {};
    header.forEach((h, i) => {
      const k = key(h);
      if (!k) return;
      for (const name in WORDS) if (out[name] === undefined && WORDS[name].includes(k)) out[name] = i;
    });
    return out;
  }
  const looksLikeHeader = (row) => row.length > 0 && row.every((c) => c == null || typeof c === 'string') && row.some((c) => c) && !row.some((c) => dateOf(c));

  /* ---------- Neutraal → agenda ---------- */
  function from(n) {
    const out = { cats: [], events: [], tasks: [], contacts: [] };
    const catId = (name) => {
      const label = text(name).slice(0, 40);
      if (!label) return '';
      let c = out.cats.find((x) => x.name.toLowerCase() === label.toLowerCase());
      if (!c && out.cats.length < 30) out.cats.push((c = cat(label, out.cats.length)));
      return c ? c.id : '';
    };
    const addEvent = (o) => {
      const allDay = !isTime(o.start);
      out.events.push(event({
        title: text(o.title).slice(0, 200) || '(geen titel)', date: o.date, end: isDate(o.end) && o.end > o.date ? o.end : '', allDay,
        start: allDay ? '' : o.start, stop: allDay ? '' : isTime(o.stop) && o.stop > o.start ? o.stop : plus(o.start, 60),
        cat: catId(o.cat), place: text(o.place), notes: text(o.notes), ...repeatOf(o.repeat, o.date),
      }));
    };

    /* Een regel losse tekst: met een datum erin een afspraak, anders een taak. */
    const DATE_IN_LINE = /\b(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}\s+(?:jan|feb|mrt|maa|apr|mei|jun|jul|aug|sep|okt|nov|dec)[a-z]*\.?(?:\s+\d{4})?)\b/i;
    const TIME_IN_LINE = /\b(\d{1,2}[:.]\d{2})(?:\s*(?:uur|u))?(?:\s*[-–]\s*(\d{1,2}[:.]\d{2})(?:\s*(?:uur|u))?)?/;
    function addLine(line) {
      let s = String(line).replace(/^[•\-*–]\s*/, '').trim();
      if (!s) return;
      const box = /^(?:[☐☑☒✓✔]|\[[ xX✓]?\])\s*/.exec(s);
      const done = !!box && /[☑☒✓✔xX]/.test(box[0]);
      if (box) s = s.slice(box[0].length);
      const dm = DATE_IN_LINE.exec(s);
      const date = dm ? dateOf(dm[1]) : '';
      if (!date || box) {
        if (s) out.tasks.push(task({ title: s.slice(0, 200), done, due: date && box ? date : '' }));
        return;
      }
      /* Haal de datum en de tijd uit de regel, met het voorzetsel ervoor ("op 3 maart", "om 14.30 uur"). */
      const cut = (str, at, len, words) => (str.slice(0, at).replace(words, ' ') + ' ' + str.slice(at + len)).trim();
      let rest = cut(s, dm.index, dm[0].length, /(?:^|\s)(?:op|d\.d\.|per|van)\s*$/i);
      const tm = TIME_IN_LINE.exec(rest);
      const start = tm ? timeOf(tm[1]) : '';
      const stop = tm && tm[2] ? timeOf(tm[2]) : '';
      if (tm && start) rest = cut(rest, tm.index, tm[0].length, /(?:^|\s)(?:om|vanaf|van)\s*$/i);
      rest = rest.replace(/^(?:(?:ma|di|wo|do|vr|za|zo)[a-z]*\b)?[\s,:;\-–|]+/i, '').replace(/[\s,:;\-–|]+$/, '').replace(/\s{2,}/g, ' ');
      addEvent({ title: rest, date, start, stop, cat: n.title || '' });
    }

    function addTable(t) {
      let rows = (t.rows || []).filter((r) => Array.isArray(r) && r.some((c) => c != null && text(c) !== ''));
      if (!rows.length) return;
      const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
      const hasHead = t.header !== false && rows.length > 1 && looksLikeHeader(rows[0]);
      const head = hasHead ? rows[0] : null;
      const col = head ? columns(head) : {};
      if (head) rows = rows.slice(1);
      const cell = (r, name) => (col[name] === undefined ? '' : r[col[name]]);
      const joined = (r, skip) => r.filter((c, i) => !skip.includes(i) && c != null && text(c)).map(text).join(' · ');
      /* Kolommen die de agenda niet kent, komen als "Kop: waarde" in de notities: zo gaat er niets verloren. */
      const notesOf = (r, kinds, also) => {
        const used = new Set([...kinds.map((k) => col[k]), ...(also || [])].filter((x) => x !== undefined));
        const lines = [text(cell(r, 'notes'))];
        if (head) {
          r.forEach((c, i) => {
            const v = typeof c === 'boolean' ? (c ? 'Ja' : 'Nee') : text(c);
            if (!used.has(i) && v && text(head[i])) lines.push(text(head[i]) + ': ' + v);
          });
        }
        return lines.filter(Boolean).join('\n');
      };
      /* Afspraken uit een tabel zonder kolom Categorie krijgen de naam van de tabel (of van het bestand) als categorie. */
      const generic = /^(tabel|blad|sheet|table|tekst|afspraken)\s*\d*$/i.test(String(t.name || '').trim());
      const tableCat = generic || !t.name ? n.title || '' : t.name;

      const hasName = col.name !== undefined || col.first !== undefined || col.last !== undefined;
      const isContacts = col.task === undefined && hasName && col.date === undefined && ['email', 'phone', 'mobile', 'birthday', 'address', 'org'].some((k) => col[k] !== undefined);

      /* Taken: een kolom Taak, of een titel met een kolom Klaar of Deadline. */
      if (col.task !== undefined || (!isContacts && col.done !== undefined && (col.title !== undefined || col.name !== undefined) && col.date === undefined)) {
        const tc = col.task !== undefined ? 'task' : col.title !== undefined ? 'title' : 'name';
        for (const r of rows) {
          const title = text(cell(r, tc));
          if (!title) continue;
          out.tasks.push(task({
            title: title.slice(0, 200), due: dateOf(cell(r, 'due')) || dateOf(cell(r, 'date')), done: yes(cell(r, 'done')), prio: yes(cell(r, 'prio')),
            notes: notesOf(r, [tc, 'due', 'date', 'done', 'prio', 'notes']),
          }));
        }
        return;
      }
      /* Contacten: een naam met een e-mailadres, telefoonnummer, verjaardag of adres. */
      if (isContacts) {
        for (const r of rows) {
          const name = text(cell(r, 'name')) || [text(cell(r, 'first')), text(cell(r, 'last'))].filter(Boolean).join(' ') || text(cell(r, 'org')) || text(cell(r, 'email'));
          if (!name) continue;
          out.contacts.push(contact({
            name: name.slice(0, 120), org: text(cell(r, 'org')), role: text(cell(r, 'role')), email: text(cell(r, 'email')), phone: text(cell(r, 'phone')),
            mobile: text(cell(r, 'mobile')), address: text(cell(r, col.address !== undefined ? 'address' : 'place')), birthday: dateOf(cell(r, 'birthday')),
            notes: notesOf(r, ['name', 'first', 'last', 'org', 'role', 'email', 'phone', 'mobile', 'address', 'birthday', 'notes', col.address !== undefined ? 'address' : 'place']),
          }));
        }
        return;
      }
      /* Afspraken: een kolom met datums. Zonder herkende kop: de eerste kolom waarin vooral datums staan. */
      let dc = col.date;
      if (dc === undefined) {
        for (let c = 0; c < width && dc === undefined; c++) {
          const filled = rows.map((r) => r[c]).filter((v) => v != null && text(v) !== '');
          if (filled.length && filled.filter((v) => dateOf(v)).length >= Math.max(1, filled.length * 0.6)) dc = c;
        }
      }
      if (dc !== undefined) {
        let tc = col.title !== undefined ? col.title : col.name;
        if (tc === undefined) {
          for (let c = 0; c < width && tc === undefined; c++) {
            if (c !== dc && !Object.values(col).includes(c) && rows.some((r) => typeof r[c] === 'string' && r[c].trim() && !dateOf(r[c]) && !/^\d{1,2}[:.]\d{2}$/.test(r[c].trim()))) tc = c;
          }
        }
        for (const r of rows) {
          const date = dateOf(r[dc]);
          if (!date) {
            if (width === 1) addLine(text(r[0]));
            continue;
          }
          const used = [dc, tc, ...Object.values(col)].filter((x) => x !== undefined);
          addEvent({
            title: tc !== undefined ? text(r[tc]) : '', date, end: dateOf(cell(r, 'end')), start: timeOf(cell(r, 'start')), stop: timeOf(cell(r, 'stop')),
            cat: col.cat !== undefined ? cell(r, 'cat') : tableCat, place: cell(r, 'place'), repeat: cell(r, 'repeat'),
            notes: hasHead ? notesOf(r, ['date', 'end', 'start', 'stop', 'title', 'place', 'cat', 'notes', 'repeat'], [dc, tc]) : joined(r, used),
          });
        }
        return;
      }
      /* Niets herkend: elke rij is een regel tekst. */
      for (const r of rows) addLine(joined(r, []));
    }

    for (const t of n.tables || []) {
      /* De tabel "Tekst" is door het register uit losse regels gemaakt; die regels komen hieronder al langs. */
      if (!(t.header === false && t.name === 'Tekst')) addTable(t);
    }

    /* Tekst buiten de tabellen en koppen: regels met een datum worden afspraken, de rest taken. */
    const tpl = document.createElement('template');
    tpl.innerHTML = P.sanitize(n.html || '');
    tpl.content.querySelectorAll('table, h1, h2, h3, h4, h5, h6').forEach((x) => x.remove());
    const holder = document.createElement('div');
    holder.append(tpl.content);
    for (const line of N.htmlToText(holder.innerHTML).split('\n').slice(0, 5000)) addLine(line);

    if (!out.cats.length) out.cats = [cat('Werk', 0), cat('Privé', 1), cat('Familie', 2)];
    out.view = out.events.length ? 'month' : out.contacts.length ? 'contacts' : out.tasks.length ? 'tasks' : 'month';
    return out;
  }

  N.register('agenda', { to, from });
})();
