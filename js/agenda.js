/* Pillar Agenda — afspraken, taken en contacten */
(function () {
  'use strict';
  const P = Pillar;
  const C = PillarCalendar;
  const el = P.el;
  const $ = (id) => document.getElementById(id);

  const COLORS = ['#2470c9', '#0e8f7e', '#c8325e', '#a8720b', '#5b4bdb', '#5d7c1d', '#b0409c'];
  const COLOR_NAMES = ['Blauw', 'Groenblauw', 'Rood', 'Oker', 'Paars', 'Olijf', 'Roze'];
  const NEUTRAL = '#6b6975';
  const DAYS = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];
  const DAYS_LONG = ['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'];
  const MONTHS = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const MONTHS_SHORT = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  const REPEATS = [['', 'Niet herhalen'], ['day', 'Elke dag'], ['workday', 'Elke werkdag (ma–vr)'], ['week', 'Elke week'], ['2week', 'Om de week'], ['month', 'Elke maand'], ['year', 'Elk jaar']];
  const VIEWS = { month: 'Maand', week: 'Week', tasks: 'Taken', contacts: 'Contacten' };
  const HOUR = 48; /* hoogte van een uur in de weekweergave, in pixels */

  const dm = (s) => { const [, m, d] = s.split('-').map(Number); return d + ' ' + MONTHS_SHORT[m - 1]; };
  const fmtDay = (s) => DAYS[C.weekday(s)] + ' ' + dm(s);
  const fmtLong = (s) => { const [y, m, d] = s.split('-').map(Number); return DAYS_LONG[C.weekday(s)] + ' ' + d + ' ' + MONTHS[m - 1] + ' ' + y; };
  const fmtDate = (s) => { const [y, m, d] = s.split('-').map(Number); return d + ' ' + MONTHS[m - 1] + ' ' + y; };

  /* ---------- Gegevensmodel ----------
     agenda   = { cats, events, tasks, contacts, view }
     afspraak = { id, title, date, end, allDay, start, stop, cat, place, notes, repeat, until, skip }
     taak     = { id, title, due, done, prio, notes }
     contact  = { id, name, org, role, email, phone, mobile, address, birthday, notes } */
  const cat = (name, n) => ({ id: P.uid(), name, color: COLORS[n % COLORS.length] });
  const event = (o) => ({ id: P.uid(), title: '', date: C.today(), end: '', allDay: false, start: '09:00', stop: '10:00', cat: '', place: '', notes: '', repeat: '', until: '', skip: [], ...o });
  const task = (o) => ({ id: P.uid(), title: '', due: '', done: false, prio: false, notes: '', ...o });
  const contact = (o) => ({ id: P.uid(), name: '', org: '', role: '', email: '', phone: '', mobile: '', address: '', birthday: '', notes: '', ...o });

  const templates = {
    blank: {
      title: 'Naamloze agenda',
      data: () => ({ cats: [cat('Werk', 0), cat('Privé', 1), cat('Familie', 2)], events: [], tasks: [], contacts: [] }),
    },
    feestdagen: {
      title: 'Agenda met feestdagen',
      data: () => {
        const cats = [cat('Werk', 0), cat('Privé', 1), cat('Feestdagen', 3)];
        const year = Number(C.today().slice(0, 4));
        const events = [];
        for (let y = year; y <= year + 2; y++) {
          for (const h of C.holidaysNL(y)) events.push(event({ title: h.title, date: h.date, allDay: true, start: '', stop: '', cat: cats[2].id }));
        }
        return { cats, events, tasks: [], contacts: [] };
      },
    },
    werkweek: {
      title: 'Werkweek',
      data: () => {
        const cats = [cat('Werk', 0), cat('Privé', 1)];
        const monday = C.startOfWeek(C.today());
        return {
          cats,
          events: [
            event({ title: 'Weekstart', date: monday, start: '09:00', stop: '09:30', cat: cats[0].id, repeat: 'week', notes: 'Wat staat er deze week op de planning?' }),
            event({ title: 'Lunchwandeling', date: monday, start: '12:30', stop: '13:00', cat: cats[1].id, repeat: 'workday' }),
            event({ title: 'Weekafsluiting', date: C.addDays(monday, 4), start: '16:00', stop: '16:30', cat: cats[0].id, repeat: 'week' }),
          ],
          tasks: [
            task({ title: 'Uren invullen', due: C.addDays(monday, 4), prio: true }),
            task({ title: 'Planning voor volgende week maken', due: C.addDays(monday, 4) }),
            task({ title: 'Mailbox opruimen' }),
          ],
          contacts: [],
        };
      },
    },
  };

  /* ---------- Agenda laden ---------- */
  const doc = P.openDoc('agenda', templates);
  if (!doc) return;
  let data = doc.data;
  if (!data || typeof data !== 'object') data = doc.data = templates.blank.data();
  const str = (v) => (typeof v === 'string' ? v : '');
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  data.cats = list(data.cats).map((c) => ({ id: str(c.id) || P.uid(), name: str(c.name) || 'Categorie', color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : COLORS[0], hidden: !!c.hidden }));
  data.events = list(data.events).filter((e) => C.isDate(e.date)).map((e) => {
    const allDay = !!e.allDay || !C.isTime(e.start);
    return event({
      id: str(e.id) || P.uid(), title: str(e.title), date: e.date, end: C.isDate(e.end) && e.end > e.date ? e.end : '', allDay,
      start: allDay ? '' : e.start, stop: allDay ? '' : C.isTime(e.stop) ? e.stop : C.timeOf(C.minutes(e.start) + 60),
      cat: str(e.cat), place: str(e.place), notes: str(e.notes),
      repeat: REPEATS.some((r) => r[0] === e.repeat) ? e.repeat : '', until: C.isDate(e.until) ? e.until : '', skip: Array.isArray(e.skip) ? e.skip.filter(C.isDate) : [],
    });
  });
  data.tasks = list(data.tasks).map((t) => task({ id: str(t.id) || P.uid(), title: str(t.title), due: C.isDate(t.due) ? t.due : '', done: !!t.done, prio: !!t.prio, notes: str(t.notes) }));
  data.contacts = list(data.contacts).map((c) => contact({
    id: str(c.id) || P.uid(), name: str(c.name), org: str(c.org), role: str(c.role), email: str(c.email), phone: str(c.phone), mobile: str(c.mobile),
    address: str(c.address), birthday: C.isDate(c.birthday) ? c.birthday : '', notes: str(c.notes),
  }));

  let view = VIEWS[data.view] ? data.view : 'month';
  let cur = C.today(); /* de gekozen dag */
  let taskFilter = 'open';
  let contactId = data.contacts.length ? data.contacts.slice().sort(byName)[0].id : null;
  let contactQuery = '';
  let weekScroll = 7 * HOUR - 8;

  const touch = P.autosave(doc, () => data);
  function changed() {
    touch();
    render();
  }

  const catOf = (ev) => data.cats.find((c) => c.id === ev.cat) || null;
  const colorOf = (ev) => (catOf(ev) ? catOf(ev).color : NEUTRAL);
  function byName(a, b) {
    return a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
  }

  /* ---------- Wat staat er op welke dag ----------
     Geeft per dag een lijst met regels: afspraken (ook herhaalde en meerdaagse), verjaardagen en taken. */
  function itemsBetween(from, to) {
    const days = new Map();
    const put = (date, item) => {
      if (date < from || date > to) return;
      if (!days.has(date)) days.set(date, []);
      days.get(date).push(item);
    };
    for (const ev of data.events) {
      const c = catOf(ev);
      if (c && c.hidden) continue;
      const span = ev.end ? C.toDay(ev.end) - C.toDay(ev.date) : 0;
      for (const first of C.occurrences(ev, from, to)) {
        for (let i = 0; i <= span; i++) {
          const timed = !ev.allDay && span === 0;
          put(C.addDays(first, i), {
            kind: 'event', ev, first, allDay: !timed, time: ev.allDay ? '' : i === 0 ? ev.start : '', sort: timed ? C.minutes(ev.start) : -1,
            title: ev.title || '(geen titel)', color: colorOf(ev),
          });
        }
      }
    }
    for (const c of data.contacts) {
      if (!c.birthday) continue;
      for (const d of C.occurrences({ date: c.birthday, repeat: 'year' }, from, to)) {
        const age = Number(d.slice(0, 4)) - Number(c.birthday.slice(0, 4));
        put(d, { kind: 'birthday', contact: c, allDay: true, time: '', sort: -2, title: 'Verjaardag ' + c.name + (age > 0 ? ' (' + age + ')' : ''), color: NEUTRAL });
      }
    }
    for (const t of data.tasks) {
      if (t.due) put(t.due, { kind: 'task', task: t, allDay: true, time: '', sort: 2000, title: t.title || '(geen titel)', color: NEUTRAL });
    }
    for (const items of days.values()) items.sort((a, b) => a.sort - b.sort || a.title.localeCompare(b.title, 'nl'));
    return days;
  }

  function openItem(item) {
    if (item.kind === 'event') editEvent(item.ev, item.first);
    else if (item.kind === 'task') editTask(item.task);
    else {
      contactId = item.contact.id;
      setView('contacts');
    }
  }

  /* Een regel in het maandoverzicht of in de strook 'hele dag'. */
  function chip(item, date) {
    const movable = (item.kind === 'event' && !item.ev.repeat) || item.kind === 'task';
    const b = el('button', {
      type: 'button', class: 'chip' + (item.allDay && item.kind === 'event' ? ' solid' : '') + (item.kind === 'task' ? ' task' + (item.task.done ? ' done' : '') : '') + (item.kind === 'birthday' ? ' bday' : ''),
      title: item.title + (item.time ? ' · ' + item.time : ''), draggable: movable ? 'true' : null,
      onclick: (e) => {
        e.stopPropagation();
        openItem(item);
      },
    });
    b.style.setProperty('--c', item.color);
    if (item.kind === 'task') b.insertAdjacentHTML('beforeend', P.icon(item.task.done ? 'check' : 'square'));
    else if (item.kind === 'birthday') b.insertAdjacentHTML('beforeend', P.icon('star'));
    else if (!item.allDay) b.append(el('span', { class: 'dot' }));
    if (item.time) b.append(el('span', { class: 't', text: item.time }));
    b.append(el('span', { class: 'n', text: item.title }));
    if (item.kind === 'event' && item.ev.repeat) b.insertAdjacentHTML('beforeend', P.icon('repeat'));
    if (movable) {
      b.addEventListener('dragstart', (e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', JSON.stringify({ kind: item.kind, id: item.kind === 'task' ? item.task.id : item.ev.id, from: date }));
      });
    }
    return b;
  }
  /* Een dagvak waar je afspraken en taken naartoe kunt slepen. */
  function dropTarget(node, date) {
    node.addEventListener('dragover', (e) => {
      e.preventDefault();
      node.classList.add('drop');
    });
    node.addEventListener('dragleave', () => node.classList.remove('drop'));
    node.addEventListener('drop', (e) => {
      e.preventDefault();
      node.classList.remove('drop');
      let d;
      try {
        d = JSON.parse(e.dataTransfer.getData('text/plain'));
      } catch (err) {
        return;
      }
      if (!d || !C.isDate(d.from) || d.from === date) return;
      const shift = C.toDay(date) - C.toDay(d.from);
      if (d.kind === 'task') {
        const t = data.tasks.find((x) => x.id === d.id);
        if (!t) return;
        t.due = date;
      } else {
        const ev = data.events.find((x) => x.id === d.id);
        if (!ev || ev.repeat) return;
        ev.date = C.addDays(ev.date, shift);
        if (ev.end) ev.end = C.addDays(ev.end, shift);
      }
      changed();
    });
  }

  /* ---------- Maand ---------- */
  function renderMonth() {
    const root = $('view-month');
    const [y, m] = cur.split('-').map(Number);
    const grid = C.monthGrid(y, m);
    const days = itemsBetween(grid[0], grid[41]);
    const now = C.today();
    root.textContent = '';
    root.append(el('div', { class: 'mo-head' }, el('span', { class: 'wk', text: 'wk' }), DAYS.map((d) => el('span', { text: d }))));
    const body = el('div', { class: 'mo-body' });
    root.append(body);
    /* Zoveel regels passen er in een dagvak; de rest gaat achter "+ meer". */
    const rowHeight = Math.max(60, (root.clientHeight - 30) / 6);
    const fit = Math.max(1, Math.floor((rowHeight - 30) / 21));
    for (let w = 0; w < 6; w++) {
      const row = el('div', { class: 'mo-row' }, el('span', { class: 'wk', text: String(C.weekNumber(grid[w * 7])) }));
      for (let i = 0; i < 7; i++) {
        const date = grid[w * 7 + i];
        const items = days.get(date) || [];
        const cell = el('div', {
          class: 'mo-cell' + (date.slice(5, 7) !== cur.slice(5, 7) ? ' other' : '') + (date === now ? ' today' : '') + (date === cur ? ' sel' : '') + (i > 4 ? ' weekend' : ''),
          'data-date': date, onclick: () => newEvent({ date }),
        });
        const d = Number(date.slice(8));
        cell.append(el('button', {
          type: 'button', class: 'mo-num', title: 'Week van ' + fmtDate(date) + ' bekijken', 'aria-label': fmtLong(date),
          text: d === 1 ? d + ' ' + MONTHS_SHORT[Number(date.slice(5, 7)) - 1] : String(d),
          onclick: (e) => {
            e.stopPropagation();
            cur = date;
            setView('week');
          },
        }));
        const shown = items.length > fit ? items.slice(0, fit - 1) : items;
        for (const it of shown) cell.append(chip(it, date));
        if (items.length > shown.length) {
          const more = el('button', { type: 'button', class: 'mo-more', text: '+ ' + (items.length - shown.length) + ' meer' });
          more.addEventListener('click', (e) => {
            e.stopPropagation();
            const r = more.getBoundingClientRect();
            P.showMenu([{ head: fmtLong(date) }, ...items.map((it) => ({ label: (it.time ? it.time + '  ' : '') + it.title, icon: it.kind === 'task' ? 'check' : it.kind === 'birthday' ? 'star' : 'calendar', action: () => openItem(it) }))], r.left, r.bottom + 4, more);
          });
          cell.append(more);
        }
        dropTarget(cell, date);
        row.append(cell);
      }
      body.append(row);
    }
  }

  /* ---------- Week ---------- */
  /* Verdeelt overlappende afspraken over kolommen naast elkaar. */
  function layoutDay(items) {
    const out = [];
    let cluster = [];
    let cols = [];
    let clusterEnd = -1;
    const flush = () => {
      for (const it of cluster) out.push({ ...it, cols: cols.length });
      cluster = [];
      cols = [];
    };
    for (const it of items.slice().sort((a, b) => a.from - b.from || b.to - a.to)) {
      if (cluster.length && it.from >= clusterEnd) flush();
      let col = cols.findIndex((end) => end <= it.from);
      if (col < 0) col = cols.push(0) - 1;
      cols[col] = it.to;
      clusterEnd = Math.max(clusterEnd, it.to);
      cluster.push({ ...it, col });
    }
    flush();
    return out;
  }

  function renderWeek() {
    const root = $('view-week');
    const monday = C.startOfWeek(cur);
    const dates = Array.from({ length: 7 }, (_, i) => C.addDays(monday, i));
    const days = itemsBetween(dates[0], dates[6]);
    const now = C.today();
    root.textContent = '';

    const head = el('div', { class: 'wk-head' }, el('span', { class: 'gut', text: 'wk ' + C.weekNumber(monday) }));
    const allday = el('div', { class: 'wk-allday' }, el('span', { class: 'gut', text: 'hele dag' }));
    const gridEl = el('div', { class: 'wk-grid' });
    const gutter = el('div', { class: 'gut' });
    for (let h = 1; h < 24; h++) gutter.append(el('span', { text: String(h).padStart(2, '0') + ':00', style: { top: h * HOUR + 'px' } }));
    gridEl.append(gutter);

    dates.forEach((date, i) => {
      const cls = (date === now ? ' today' : '') + (date === cur ? ' sel' : '') + (i > 4 ? ' weekend' : '');
      head.append(el('button', {
        type: 'button', class: 'wk-day' + cls, title: fmtLong(date),
        onclick: () => {
          cur = date;
          render();
        },
      }, el('span', { text: DAYS[i] }), el('b', { text: String(Number(date.slice(8))) })));

      const items = days.get(date) || [];
      const strip = el('div', { class: 'wk-adcell' + cls, 'data-date': date, onclick: () => newEvent({ date, allDay: true }) });
      for (const it of items.filter((x) => x.allDay)) strip.append(chip(it, date));
      dropTarget(strip, date);
      allday.append(strip);

      const col = el('div', { class: 'wk-col' + cls, 'data-date': date });
      col.addEventListener('click', (e) => {
        if (e.target !== col) return;
        const min = Math.floor(((e.clientY - col.getBoundingClientRect().top) / HOUR) * 2) * 30;
        newEvent({ date, start: C.timeOf(min), stop: C.timeOf(min + 60) });
      });
      const timed = items.filter((x) => !x.allDay).map((it) => {
        const from = C.minutes(it.ev.start);
        return { it, from, to: Math.max(from + 20, C.minutes(it.ev.stop) > from ? C.minutes(it.ev.stop) : from + 60) };
      });
      for (const b of layoutDay(timed)) {
        const ev = b.it.ev;
        const box = el('button', {
          type: 'button', class: 'wk-ev', title: b.it.title + ' · ' + ev.start + '–' + ev.stop + (ev.place ? ' · ' + ev.place : ''),
          style: { top: (b.from / 60) * HOUR + 'px', height: Math.max(20, ((b.to - b.from) / 60) * HOUR - 2) + 'px', left: (b.col / b.cols) * 100 + '%', width: 'calc(' + 100 / b.cols + '% - 3px)' },
          onclick: (e) => {
            e.stopPropagation();
            editEvent(ev, b.it.first);
          },
        }, el('span', { class: 'n', text: b.it.title }), el('span', { class: 't', text: ev.start + '–' + ev.stop + (ev.place ? ' · ' + ev.place : '') }));
        box.style.setProperty('--c', b.it.color);
        if (b.to - b.from < 45) box.classList.add('short');
        col.append(box);
      }
      if (date === now) {
        const t = new Date();
        col.append(el('div', { class: 'wk-now', style: { top: ((t.getHours() * 60 + t.getMinutes()) / 60) * HOUR + 'px' } }));
      }
      gridEl.append(col);
    });

    const scroll = el('div', { class: 'wk-scroll' }, gridEl);
    scroll.addEventListener('scroll', () => (weekScroll = scroll.scrollTop));
    root.append(head, allday, scroll);
    gridEl.style.height = 24 * HOUR + 'px';
    scroll.scrollTop = weekScroll;
    /* De koppen moeten even breed zijn als het rooster, ook als daar een schuifbalk naast staat. */
    root.style.setProperty('--sb', scroll.offsetWidth - scroll.clientWidth + 'px');
  }

  /* ---------- Afspraken bewerken ---------- */
  const field = (label, input, extra) => el('div', extra || null, el('label', { text: label }), input);
  const select = (options, value) => {
    const s = el('select');
    for (const [v, text] of options) s.append(el('option', { value: v, text, selected: v === value }));
    return s;
  };
  const check = (label, on) => {
    const box = el('input', { type: 'checkbox', checked: !!on });
    return { box, node: el('label', { class: 'dlg-check' }, box, label) };
  };

  function newEvent(o) {
    const date = (o && o.date) || cur;
    let start = '09:00';
    /* Het eerstvolgende hele uur, maar niet later dan 22:00: zo past er altijd een vol uur voor middernacht. */
    if (date === C.today()) start = C.timeOf(Math.min(22, new Date().getHours() + 1) * 60);
    const ev = event({ date, start, stop: C.timeOf(C.minutes(start) + 60), cat: (data.cats.find((c) => !c.hidden) || {}).id || '', ...o });
    if (ev.allDay) ev.start = ev.stop = '';
    editEvent(ev, ev.date, true);
  }

  async function editEvent(ev, occurrence, isNew) {
    const title = el('input', { type: 'text', value: ev.title, placeholder: 'Bijvoorbeeld: Overleg met Sanne', maxlength: '200' });
    const date = el('input', { type: 'date', value: ev.date, required: true });
    const end = el('input', { type: 'date', value: ev.end || ev.date });
    const allDay = check('Hele dag', ev.allDay);
    const start = el('input', { type: 'time', value: ev.start || '09:00', step: '300' });
    const stop = el('input', { type: 'time', value: ev.stop || '10:00', step: '300' });
    const category = select([['', 'Geen categorie'], ...data.cats.map((c) => [c.id, c.name])], catOf(ev) ? ev.cat : '');
    const repeat = select(REPEATS, ev.repeat);
    const until = el('input', { type: 'date', value: ev.until });
    const place = el('input', { type: 'text', value: ev.place, maxlength: '200' });
    const notes = el('textarea', { rows: '3' });
    notes.value = ev.notes;
    const times = el('div', { class: 'dlg-row' }, field('Van', start), field('Tot', stop));
    const untilRow = field('Herhalen tot en met (leeg = zonder einde)', until);
    const sync = () => {
      times.hidden = allDay.box.checked;
      untilRow.hidden = !repeat.value;
      if (end.value && date.value && end.value < date.value) end.value = date.value;
    };
    /* Wie de begindatum of -tijd verzet, wil meestal dat het einde meeschuift. */
    let lastDate = date.value;
    date.addEventListener('change', () => {
      if (C.isDate(date.value) && C.isDate(lastDate) && C.isDate(end.value)) end.value = C.addDays(end.value, C.toDay(date.value) - C.toDay(lastDate));
      if (C.isDate(date.value)) lastDate = date.value;
      sync();
    });
    let lastStart = start.value;
    start.addEventListener('change', () => {
      if (C.isTime(start.value) && C.isTime(stop.value)) stop.value = C.timeOf(C.minutes(stop.value) + C.minutes(start.value) - C.minutes(lastStart));
      if (C.isTime(start.value)) lastStart = start.value;
    });
    for (const n of [allDay.box, repeat, end]) n.addEventListener('change', sync);
    sync();

    const content = el('div', { class: 'ag-form' },
      field('Titel', title),
      el('div', { class: 'dlg-row' }, field('Begint op', date), field('Eindigt op', end)),
      allDay.node,
      times,
      el('div', { class: 'dlg-row' }, field('Categorie', category), field('Herhalen', repeat)),
      untilRow,
      field('Plaats', place),
      field('Notities', notes),
      !isNew && ev.repeat ? el('p', { class: 'ag-hint', text: 'Dit is een herhaalde afspraak. Wijzigingen gelden voor de hele reeks.' }) : null
    );
    const answer = await P.dialog({
      title: isNew ? 'Nieuwe afspraak' : 'Afspraak bewerken', wide: true, content,
      buttons: [
        isNew ? null : { label: 'Verwijderen', left: true, value: 'delete' },
        { label: 'Annuleren', value: null },
        { label: 'Opslaan', primary: true, value: 'save' },
      ].filter(Boolean),
    });
    if (answer === 'delete') return deleteEvent(ev, occurrence);
    if (answer !== 'save') return;

    ev.title = title.value.trim();
    if (C.isDate(date.value)) ev.date = date.value;
    ev.end = C.isDate(end.value) && end.value > ev.date ? end.value : '';
    ev.allDay = allDay.box.checked;
    if (ev.allDay) ev.start = ev.stop = '';
    else {
      ev.start = C.isTime(start.value) ? start.value : '09:00';
      ev.stop = C.isTime(stop.value) ? stop.value : C.timeOf(C.minutes(ev.start) + 60);
      if (!ev.end && C.minutes(ev.stop) <= C.minutes(ev.start)) ev.stop = C.timeOf(C.minutes(ev.start) + 60);
    }
    ev.cat = category.value;
    ev.repeat = repeat.value;
    ev.until = ev.repeat && C.isDate(until.value) && until.value >= ev.date ? until.value : '';
    if (!ev.repeat) ev.skip = [];
    ev.place = place.value.trim();
    ev.notes = notes.value.trim();
    if (isNew) data.events.push(ev);
    cur = isNew || !ev.repeat ? ev.date : cur;
    changed();
  }

  async function deleteEvent(ev, occurrence) {
    let how = 'all';
    if (ev.repeat) {
      how = await P.dialog({
        title: 'Herhaalde afspraak verwijderen',
        content: el('p', { text: '“' + (ev.title || '(geen titel)') + '” komt vaker voor. Wat wil je verwijderen?' }),
        wide: true,
        buttons: [{ label: 'Annuleren', value: null }, { label: 'Alleen ' + fmtDay(occurrence), value: 'one' }, { label: 'Hele reeks', danger: true, value: 'all' }],
      });
      if (!how) return;
    }
    if (how === 'one') ev.skip.push(occurrence);
    else data.events = data.events.filter((x) => x !== ev);
    changed();
    P.toast(how === 'one' ? 'Afspraak op ' + fmtDay(occurrence) + ' verwijderd' : 'Afspraak verwijderd');
  }

  /* ---------- Taken ---------- */
  function dueLabel(t) {
    const now = C.today();
    if (t.due === now) return 'vandaag';
    if (t.due === C.addDays(now, 1)) return 'morgen';
    if (t.due === C.addDays(now, -1)) return 'gisteren';
    return fmtDay(t.due) + (t.due.slice(0, 4) !== now.slice(0, 4) ? ' ' + t.due.slice(0, 4) : '');
  }
  function renderTasks() {
    const root = $('view-tasks');
    const keepFocus = document.activeElement && document.activeElement.id === 'task-new';
    const draft = $('task-new') ? $('task-new').value : '';
    const draftDue = $('task-due') ? $('task-due').value : '';
    root.textContent = '';
    const open = data.tasks.filter((t) => !t.done);
    const done = data.tasks.filter((t) => t.done);
    const now = C.today();

    const input = el('input', { type: 'text', id: 'task-new', placeholder: 'Nieuwe taak, bijvoorbeeld: Offerte nalopen', 'aria-label': 'Nieuwe taak', maxlength: '200', value: draft });
    const due = el('input', { type: 'date', id: 'task-due', 'aria-label': 'Datum', title: 'Datum (mag leeg blijven)', value: draftDue });
    const form = el('form', { class: 'tk-add' }, input, due, el('button', { class: 'btn primary', type: 'submit', html: P.icon('plus') + '<span>Toevoegen</span>' }));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = input.value.trim();
      if (!title) return input.focus();
      data.tasks.push(task({ title, due: C.isDate(due.value) ? due.value : '' }));
      input.value = '';
      due.value = '';
      if (taskFilter === 'done') taskFilter = 'open';
      changed();
      $('task-new').focus();
    });

    const filter = el('div', { class: 'ag-tabs small', role: 'tablist', 'aria-label': 'Welke taken' });
    for (const [key, label] of [['open', 'Open (' + open.length + ')'], ['done', 'Klaar (' + done.length + ')'], ['all', 'Alles']]) {
      filter.append(el('button', {
        type: 'button', class: 'ag-tab' + (taskFilter === key ? ' on' : ''), role: 'tab', 'aria-selected': String(taskFilter === key), text: label,
        onclick: () => {
          taskFilter = key;
          renderTasks();
        },
      }));
    }

    const rows = el('div', { class: 'tk-list' });
    const order = (a, b) => a.done - b.done || b.prio - a.prio || (a.due || '9999').localeCompare(b.due || '9999') || a.title.localeCompare(b.title, 'nl');
    const shown = (taskFilter === 'open' ? open : taskFilter === 'done' ? done : data.tasks).slice().sort(order);
    for (const t of shown) {
      rows.append(el('div', { class: 'tk-row' + (t.done ? ' done' : ''), 'data-id': t.id },
        el('button', {
          type: 'button', class: 'tk-check', role: 'checkbox', 'aria-checked': String(t.done), title: t.done ? 'Weer openzetten' : 'Afvinken', 'aria-label': (t.done ? 'Weer openzetten: ' : 'Afvinken: ') + t.title, html: t.done ? P.icon('tick') : '',
          onclick: () => {
            t.done = !t.done;
            changed();
          },
        }),
        el('button', { type: 'button', class: 'tk-title', title: 'Taak bewerken', onclick: () => editTask(t) },
          el('span', { class: 'n', text: t.title || '(geen titel)' }),
          t.notes ? el('span', { class: 's', text: t.notes.split('\n')[0] }) : null
        ),
        t.due ? el('span', { class: 'tk-due' + (!t.done && t.due < now ? ' late' : '') + (t.due === now ? ' now' : ''), text: (!t.done && t.due < now ? 'te laat · ' : '') + dueLabel(t) }) : null,
        el('button', {
          type: 'button', class: 'tk-star' + (t.prio ? ' on' : ''), title: t.prio ? 'Niet meer belangrijk' : 'Markeren als belangrijk', 'aria-label': 'Belangrijk', 'aria-pressed': String(t.prio), html: P.icon('star'),
          onclick: () => {
            t.prio = !t.prio;
            changed();
          },
        })
      ));
    }
    if (!shown.length) {
      rows.append(el('div', { class: 'ag-empty' },
        el('strong', { text: taskFilter === 'done' ? 'Nog niets afgevinkt' : data.tasks.length ? 'Alles is klaar' : 'Nog geen taken' }),
        taskFilter === 'done' ? 'Taken die je afvinkt, komen hier te staan.' : 'Typ hierboven wat je moet doen en druk op Enter.'
      ));
    }
    const clear = done.length && taskFilter !== 'open'
      ? el('button', { type: 'button', class: 'tk-clear', text: 'Afgevinkte taken verwijderen (' + done.length + ')', onclick: clearDone })
      : null;
    root.append(el('div', { class: 'tk' }, form, filter, rows, clear));
    if (keepFocus) input.focus();
  }
  async function clearDone() {
    const n = data.tasks.filter((t) => t.done).length;
    if (!(await P.confirm({ title: 'Afgevinkte taken verwijderen?', text: (n === 1 ? 'Eén afgevinkte taak wordt' : n + ' afgevinkte taken worden') + ' uit deze agenda verwijderd.', okLabel: 'Verwijderen', danger: true }))) return;
    data.tasks = data.tasks.filter((t) => !t.done);
    changed();
  }
  async function editTask(t, isNew) {
    const title = el('input', { type: 'text', value: t.title, maxlength: '200' });
    const due = el('input', { type: 'date', value: t.due });
    const prio = check('Belangrijk', t.prio);
    const done = check('Klaar', t.done);
    const notes = el('textarea', { rows: '3' });
    notes.value = t.notes;
    const answer = await P.dialog({
      title: isNew ? 'Nieuwe taak' : 'Taak bewerken',
      content: el('div', { class: 'ag-form' }, field('Taak', title), field('Datum (mag leeg blijven)', due), prio.node, isNew ? null : done.node, field('Notities', notes)),
      buttons: [isNew ? null : { label: 'Verwijderen', left: true, value: 'delete' }, { label: 'Annuleren', value: null }, { label: 'Opslaan', primary: true, value: 'save' }].filter(Boolean),
    });
    if (answer === 'delete') data.tasks = data.tasks.filter((x) => x !== t);
    else if (answer === 'save') {
      t.title = title.value.trim();
      t.due = C.isDate(due.value) ? due.value : '';
      t.prio = prio.box.checked;
      t.done = done.box.checked;
      t.notes = notes.value.trim();
      if (isNew) data.tasks.push(t);
    } else return;
    changed();
  }

  /* ---------- Contacten ---------- */
  const initials = (name) => name.trim().split(/\s+/).filter((w) => /^[\p{L}\p{N}]/u.test(w)).map((w) => w[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join('').toUpperCase() || '?';
  const tint = (name) => COLORS[[...name].reduce((n, ch) => (n + ch.codePointAt(0)) % COLORS.length, 0)];
  function renderContacts() {
    const root = $('view-contacts');
    const hadFocus = document.activeElement && document.activeElement.id === 'contact-q';
    root.textContent = '';
    const q = contactQuery.trim().toLowerCase();
    const all = data.contacts.slice().sort(byName);
    const shown = q ? all.filter((c) => [c.name, c.org, c.role, c.email, c.phone, c.mobile, c.address].some((v) => v.toLowerCase().includes(q))) : all;
    let current = data.contacts.find((c) => c.id === contactId) || null;
    if (!current && all.length) {
      current = all[0];
      contactId = current.id;
    }

    const search = el('input', { type: 'search', id: 'contact-q', placeholder: 'Zoeken in contacten', 'aria-label': 'Zoeken in contacten', value: contactQuery });
    search.addEventListener('input', () => {
      contactQuery = search.value;
      renderContacts();
    });
    const items = el('div', { class: 'ct-items' });
    let letter = '';
    for (const c of shown) {
      const l = (c.name.trim()[0] || '#').toLocaleUpperCase('nl');
      if (l !== letter) items.append(el('div', { class: 'ct-letter', text: (letter = l) }));
      const av = el('span', { class: 'ct-av', text: initials(c.name) });
      av.style.setProperty('--c', tint(c.name));
      items.append(el('button', {
        type: 'button', class: 'ct-item' + (current && c.id === current.id ? ' on' : ''), 'data-id': c.id,
        onclick: () => {
          contactId = c.id;
          renderContacts();
        },
      }, av, el('span', { class: 'text' }, el('span', { class: 'n', text: c.name }), c.org || c.email ? el('span', { class: 's', text: c.org || c.email }) : null)));
    }
    if (!shown.length) items.append(el('div', { class: 'ct-none', text: q ? 'Niemand gevonden voor “' + contactQuery.trim() + '”.' : 'Nog geen contacten.' }));

    const side = el('div', { class: 'ct-list' },
      el('label', { class: 'ct-search', html: P.icon('search') }, search),
      items,
      el('button', { type: 'button', class: 'ag-add', id: 'btn-contact', html: P.icon('plus') + 'Nieuw contact', onclick: () => editContact(contact(), true) })
    );

    let card;
    if (current) {
      const c = current;
      const av = el('span', { class: 'ct-av big', text: initials(c.name) });
      av.style.setProperty('--c', tint(c.name));
      const row = (icon, label, value, href) => value
        ? el('div', { class: 'ct-row' }, el('span', { class: 'ic', html: P.icon(icon) }), el('div', null, el('span', { class: 'l', text: label }), href ? el('a', { href, text: value }) : el('span', { class: 'v', text: value })))
        : null;
      let birthday = '';
      if (c.birthday) {
        const now = C.today();
        const age = Number(now.slice(0, 4)) - Number(c.birthday.slice(0, 4)) - (now.slice(5) < c.birthday.slice(5) ? 1 : 0);
        birthday = fmtDate(c.birthday) + (age >= 0 && age < 130 ? ' · ' + age + ' jaar' : '');
      }
      const tel = (v) => 'tel:' + v.replace(/[^\d+]/g, '');
      card = el('div', { class: 'ct-card' },
        el('div', { class: 'ct-top' }, av, el('div', null, el('h2', { text: c.name }), c.role || c.org ? el('p', { text: [c.role, c.org].filter(Boolean).join(' · ') }) : null)),
        row('mail', 'E-mail', c.email, 'mailto:' + c.email),
        row('phone', 'Telefoon', c.phone, tel(c.phone)),
        row('phone', 'Mobiel', c.mobile, tel(c.mobile)),
        row('pin', 'Adres', c.address),
        row('calendar', 'Verjaardag', birthday),
        row('notes', 'Notities', c.notes),
        !(c.email || c.phone || c.mobile || c.address || c.birthday || c.notes) ? el('p', { class: 'ag-hint', text: 'Nog geen gegevens. Kies Bewerken om ze toe te voegen.' }) : null,
        el('div', { class: 'ct-actions' },
          el('button', { type: 'button', class: 'btn', html: P.icon('edit') + '<span>Bewerken</span>', onclick: () => editContact(c) }),
          el('button', { type: 'button', class: 'btn', html: P.icon('trash') + '<span>Verwijderen</span>', onclick: () => deleteContact(c) })
        )
      );
    } else {
      card = el('div', { class: 'ag-empty' }, el('strong', { text: 'Nog geen contacten' }), 'Kies Nieuw contact, of importeer een vCard-bestand (.vcf) via het menu Bestand.');
    }
    root.append(el('div', { class: 'ct' }, side, el('div', { class: 'ct-detail' }, card)));
    if (hadFocus) {
      const s = $('contact-q');
      s.focus();
      s.setSelectionRange(s.value.length, s.value.length);
    }
  }
  async function editContact(c, isNew) {
    const f = {
      name: el('input', { type: 'text', value: c.name, maxlength: '120', placeholder: 'Voornaam Achternaam' }),
      org: el('input', { type: 'text', value: c.org, maxlength: '120' }),
      role: el('input', { type: 'text', value: c.role, maxlength: '120' }),
      email: el('input', { type: 'email', value: c.email, maxlength: '200' }),
      phone: el('input', { type: 'tel', value: c.phone, maxlength: '40' }),
      mobile: el('input', { type: 'tel', value: c.mobile, maxlength: '40' }),
      birthday: el('input', { type: 'date', value: c.birthday, max: C.today() }),
      address: el('input', { type: 'text', value: c.address, maxlength: '300', placeholder: 'Straat 1, 1234 AB Plaats' }),
      notes: el('textarea', { rows: '3' }),
    };
    f.notes.value = c.notes;
    const answer = await P.dialog({
      title: isNew ? 'Nieuw contact' : 'Contact bewerken', wide: true,
      content: el('div', { class: 'ag-form' },
        field('Naam', f.name),
        el('div', { class: 'dlg-row' }, field('Organisatie', f.org), field('Functie', f.role)),
        el('div', { class: 'dlg-row' }, field('E-mail', f.email), field('Telefoon', f.phone)),
        el('div', { class: 'dlg-row' }, field('Mobiel', f.mobile), field('Verjaardag', f.birthday)),
        field('Adres', f.address),
        field('Notities', f.notes)
      ),
      buttons: [{ label: 'Annuleren', value: null }, { label: 'Opslaan', primary: true, value: 'save' }],
    });
    if (answer !== 'save') return;
    const name = f.name.value.trim() || f.org.value.trim() || f.email.value.trim();
    if (!name) return P.toast('Een contact heeft minstens een naam nodig.');
    Object.assign(c, {
      name, org: f.org.value.trim(), role: f.role.value.trim(), email: f.email.value.trim(), phone: f.phone.value.trim(), mobile: f.mobile.value.trim(),
      birthday: C.isDate(f.birthday.value) ? f.birthday.value : '', address: f.address.value.trim(), notes: f.notes.value.trim(),
    });
    if (isNew) data.contacts.push(c);
    contactId = c.id;
    contactQuery = '';
    view = 'contacts';
    changed();
  }
  async function deleteContact(c) {
    if (!(await P.confirm({ title: 'Contact verwijderen?', text: '“' + c.name + '” wordt uit deze agenda verwijderd.', okLabel: 'Verwijderen', danger: true }))) return;
    data.contacts = data.contacts.filter((x) => x !== c);
    contactId = null;
    changed();
  }

  /* ---------- Zijbalk ---------- */
  function renderMini() {
    const root = $('mini');
    const [y, m] = cur.split('-').map(Number);
    const grid = C.monthGrid(y, m);
    const days = itemsBetween(grid[0], grid[41]);
    const now = C.today();
    root.textContent = '';
    const step = (n) => () => {
      cur = C.addMonths(cur, n);
      render();
    };
    root.append(el('div', { class: 'mini-head' },
      el('span', { text: MONTHS[m - 1] + ' ' + y }),
      el('button', { type: 'button', title: 'Vorige maand', 'aria-label': 'Vorige maand', html: P.icon('chevronLeft'), onclick: step(-1) }),
      el('button', { type: 'button', title: 'Volgende maand', 'aria-label': 'Volgende maand', html: P.icon('chevronRight'), onclick: step(1) })
    ));
    const g = el('div', { class: 'mini-grid' }, DAYS.map((d) => el('span', { class: 'h', text: d[0] })));
    for (const date of grid) {
      g.append(el('button', {
        type: 'button', 'aria-label': fmtLong(date),
        class: (date.slice(5, 7) !== cur.slice(5, 7) ? 'other ' : '') + (date === now ? 'today ' : '') + (date === cur ? 'sel ' : '') + (days.has(date) ? 'has' : ''),
        text: String(Number(date.slice(8))),
        onclick: () => {
          cur = date;
          if (view === 'month' || view === 'week') render();
          else setView('month');
        },
      }));
    }
    root.append(g);
  }

  function renderCats() {
    const root = $('cats');
    root.textContent = '';
    for (const c of data.cats) {
      const more = el('button', { type: 'button', class: 'ag-more', title: 'Meer acties', 'aria-label': 'Meer acties voor categorie ' + c.name, html: P.icon('more') });
      more.addEventListener('click', (e) => {
        e.stopPropagation();
        const r = more.getBoundingClientRect();
        const node = P.showMenu([
          { label: 'Naam wijzigen', icon: 'edit', action: () => renameCat(c) },
          { head: 'Kleur' },
          '-',
          { label: 'Categorie verwijderen', icon: 'trash', danger: true, action: () => deleteCat(c) },
        ], r.left, r.bottom + 4, more);
        const sw = el('div', { class: 'swatches' });
        COLORS.forEach((color, n) => sw.append(el('button', {
          type: 'button', class: 'swatch' + (color === c.color ? ' on' : ''), title: COLOR_NAMES[n], 'aria-label': COLOR_NAMES[n], style: { background: color },
          onclick: () => {
            P.closeMenu();
            c.color = color;
            changed();
          },
        })));
        node.querySelector('.menu-head').after(sw);
      });
      const box = el('span', { class: 'box', html: c.hidden ? '' : P.icon('tick') });
      box.style.setProperty('--c', c.color);
      root.append(el('div', { class: 'ag-cat' + (c.hidden ? ' off' : '') },
        el('button', {
          type: 'button', class: 'toggle', role: 'checkbox', 'aria-checked': String(!c.hidden), title: c.hidden ? 'Afspraken van deze categorie tonen' : 'Afspraken van deze categorie verbergen',
          onclick: () => {
            c.hidden = !c.hidden;
            changed();
          },
        }, box, el('span', { class: 'name', text: c.name })),
        more
      ));
    }
    if (!data.cats.length) root.append(el('div', { class: 'ag-none', text: 'Geen categorieën.' }));
  }
  async function addCat() {
    const name = await P.prompt({ title: 'Nieuwe categorie', label: 'Naam', value: '', placeholder: 'Bijvoorbeeld: Sport', okLabel: 'Toevoegen' });
    if (name == null || !name.trim()) return;
    data.cats.push(cat(name.trim().slice(0, 40), data.cats.length));
    changed();
  }
  async function renameCat(c) {
    const name = await P.prompt({ title: 'Naam van de categorie wijzigen', label: 'Naam', value: c.name, okLabel: 'Opslaan' });
    if (name == null || !name.trim()) return;
    c.name = name.trim().slice(0, 40);
    changed();
  }
  async function deleteCat(c) {
    const n = data.events.filter((e) => e.cat === c.id).length;
    const ok = await P.confirm({
      title: 'Categorie verwijderen?',
      text: '“' + c.name + '” verdwijnt uit de lijst.' + (n ? ' De ' + (n === 1 ? 'afspraak' : n + ' afspraken') + ' in deze categorie blijven staan, zonder categorie.' : ''),
      okLabel: 'Verwijderen', danger: true,
    });
    if (!ok) return;
    data.cats = data.cats.filter((x) => x !== c);
    for (const e of data.events) if (e.cat === c.id) e.cat = '';
    changed();
  }

  function renderSoon() {
    const root = $('soon');
    root.textContent = '';
    const now = C.today();
    const days = itemsBetween(now, C.addDays(now, 60));
    const rows = [];
    const seen = new Set();
    for (const date of [...days.keys()].sort()) {
      for (const it of days.get(date)) {
        if (it.kind === 'task' && it.task.done) continue;
        /* Een meerdaagse of herhaalde afspraak telt één keer. */
        const key = it.kind === 'event' ? it.ev.id : null;
        if (key && seen.has(key)) continue;
        if (key) seen.add(key);
        rows.push({ date, it });
      }
    }
    for (const { date, it } of rows.slice(0, 6)) {
      const b = el('button', {
        type: 'button', class: 'soon',
        onclick: () => {
          if (it.kind === 'event') {
            cur = date;
            if (view !== 'month' && view !== 'week') view = 'month';
            render();
          }
          openItem(it);
        },
      }, el('span', { class: 'd', text: date === now ? 'vandaag' : date === C.addDays(now, 1) ? 'morgen' : fmtDay(date) }), el('span', { class: 'n', text: (it.time ? it.time + ' ' : '') + it.title }));
      b.style.setProperty('--c', it.color);
      root.append(b);
    }
    if (!rows.length) root.append(el('div', { class: 'ag-none', text: 'Niets gepland in de komende twee maanden.' }));
  }

  /* ---------- Het geheel ---------- */
  function period() {
    if (view === 'tasks') return 'Taken';
    if (view === 'contacts') return 'Contacten';
    const [y, m] = cur.split('-').map(Number);
    if (view === 'month') return MONTHS[m - 1] + ' ' + y;
    const a = C.startOfWeek(cur);
    const b = C.addDays(a, 6);
    const [ay, am, ad] = a.split('-').map(Number);
    const [by, bm, bd] = b.split('-').map(Number);
    return 'Week ' + C.weekNumber(a) + ' · ' + ad + (am !== bm ? ' ' + MONTHS[am - 1] : '') + (ay !== by ? ' ' + ay : '') + ' – ' + bd + ' ' + MONTHS[bm - 1] + ' ' + by;
  }
  function render() {
    data.view = view;
    for (const b of document.querySelectorAll('#toolbar > .ag-tabs .ag-tab')) {
      b.classList.toggle('on', b.dataset.view === view);
      b.setAttribute('aria-selected', String(b.dataset.view === view));
    }
    for (const v of Object.keys(VIEWS)) $('view-' + v).hidden = v !== view;
    $('nav').hidden = view === 'tasks' || view === 'contacts';
    $('period').textContent = period();
    renderMini();
    renderCats();
    renderSoon();
    if (view === 'month') renderMonth();
    else if (view === 'week') renderWeek();
    else if (view === 'tasks') renderTasks();
    else renderContacts();
    const open = data.tasks.filter((t) => !t.done).length;
    const n = (count, one, many) => count + ' ' + (count === 1 ? one : many);
    $('st-count').textContent = [n(data.events.length, 'afspraak', 'afspraken'), n(open, 'open taak', 'open taken'), n(data.contacts.length, 'contact', 'contacten')].join(' · ');
  }
  function setView(v) {
    view = v;
    render();
  }
  function move(n) {
    cur = view === 'week' ? C.addDays(cur, 7 * n) : C.addMonths(cur, n);
    render();
  }
  function goToday() {
    cur = C.today();
    weekScroll = Math.max(0, (new Date().getHours() - 2) * HOUR);
    render();
  }

  $('btn-today').addEventListener('click', goToday);
  $('btn-prev').addEventListener('click', () => move(-1));
  $('btn-next').addEventListener('click', () => move(1));
  $('btn-cat').addEventListener('click', addCat);
  for (const b of document.querySelectorAll('#toolbar > .ag-tabs .ag-tab')) b.addEventListener('click', () => setView(b.dataset.view));
  window.addEventListener('resize', P.debounce(() => view === 'month' && renderMonth(), 150));
  /* Houd 'vandaag' en de tijdlijn bij als de agenda lang openstaat. */
  setInterval(() => !document.querySelector('dialog[open]') && (view === 'month' || view === 'week') && render(), 5 * 60000);

  function newHere() {
    if (view === 'tasks') editTask(task(), true);
    else if (view === 'contacts') editContact(contact(), true);
    else newEvent();
  }
  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      common.save(e.shiftKey);
      return;
    }
    if (mod || e.altKey || document.querySelector('dialog[open]') || e.target.closest('input, textarea, select, [contenteditable]')) return;
    const key = e.key.toLowerCase();
    const calendar = view === 'month' || view === 'week';
    if (key === 'n') newHere();
    else if (key === 't') goToday();
    else if (key === 'm') setView('month');
    else if (key === 'w') setView('week');
    else if (key === 'arrowleft' && calendar) move(-1);
    else if (key === 'arrowright' && calendar) move(1);
    else return;
    e.preventDefault();
  });

  /* ---------- Importeren en exporteren ---------- */
  function exportICS() {
    if (!data.events.length && !data.tasks.length) return P.toast('Er staan nog geen afspraken of taken in deze agenda.');
    const text = C.toICS(data.events, data.tasks, { name: doc.title, category: (ev) => (catOf(ev) ? catOf(ev).name : '') });
    P.download(P.safeName(doc.title) + '.ics', text, 'text/calendar;charset=utf-8');
  }
  async function importICS() {
    const f = await P.pickFile('.ics,text/calendar');
    if (!f) return;
    let found;
    try {
      found = C.parseICS(await f.text());
    } catch (e) {
      found = { events: [], tasks: [] };
    }
    if (!found.events.length && !found.tasks.length) return P.toast('In “' + f.name + '” staan geen afspraken of taken die Pillar kan lezen.');
    const have = new Set(data.events.map((e) => [e.title, e.date, e.start].join('|')));
    let events = 0;
    for (const e of found.events.slice(0, 5000)) {
      if (have.has([e.title, e.date, e.start].join('|'))) continue;
      let c = null;
      if (e.category) {
        c = data.cats.find((x) => x.name.toLowerCase() === e.category.toLowerCase());
        if (!c && data.cats.length < 30) data.cats.push((c = cat(e.category.slice(0, 40), data.cats.length)));
      }
      delete e.category;
      data.events.push(event({ ...e, cat: c ? c.id : '' }));
      events++;
    }
    const haveTasks = new Set(data.tasks.map((t) => t.title + '|' + t.due));
    let tasks = 0;
    for (const t of found.tasks.slice(0, 5000)) {
      if (haveTasks.has(t.title + '|' + t.due)) continue;
      data.tasks.push(task(t));
      tasks++;
    }
    changed();
    const n = (count, one, many) => count + ' ' + (count === 1 ? one : many);
    P.toast(events || tasks ? [events ? n(events, 'afspraak', 'afspraken') : '', tasks ? n(tasks, 'taak', 'taken') : ''].filter(Boolean).join(' en ') + ' geïmporteerd' : 'Alles uit dit bestand stond al in de agenda.', 3200);
  }
  function exportVCF() {
    if (!data.contacts.length) return P.toast('Er staan nog geen contacten in deze agenda.');
    P.download(P.safeName(doc.title) + '.vcf', C.toVCF(data.contacts.slice().sort(byName)), 'text/vcard;charset=utf-8');
  }
  async function importVCF() {
    const f = await P.pickFile('.vcf,text/vcard');
    if (!f) return;
    let found = [];
    try {
      found = C.parseVCF(await f.text());
    } catch (e) { /* onleesbaar bestand */ }
    if (!found.length) return P.toast('In “' + f.name + '” staan geen contacten die Pillar kan lezen.');
    const have = new Set(data.contacts.map((c) => (c.name + '|' + c.email).toLowerCase()));
    let added = 0;
    for (const c of found.slice(0, 5000)) {
      if (have.has((c.name + '|' + c.email).toLowerCase())) continue;
      const made = contact(c);
      data.contacts.push(made);
      contactId = made.id;
      added++;
    }
    view = 'contacts';
    changed();
    P.toast(added ? (added === 1 ? 'Eén contact' : added + ' contacten') + ' geïmporteerd' : 'Alle contacten uit dit bestand stonden al in de agenda.', 3200);
  }

  /* ---------- Bestand ---------- */
  const common = P.fileMenuCommon(doc, () => {
    touch.flush();
    doc.data = data;
  });
  const verb = P.exportVerb.toLowerCase();
  P.mountAppBar({
    type: 'agenda', doc, onTitle: touch, file: common,
    menus: [
      {
        label: 'Bestand',
        items: () => [
          common.newDoc,
          common.openPillar,
          '-',
          common.savePillar,
          common.saveAs,
          { label: 'Afspraken en taken ' + verb + ' als iCalendar (.ics)', icon: 'download', action: exportICS },
          { label: 'Contacten ' + verb + ' als vCard (.vcf)', icon: 'download', action: exportVCF },
          common.pdf,
          '-',
          { label: 'Afspraken importeren uit iCalendar (.ics)…', icon: 'upload', action: importICS },
          { label: 'Contacten importeren uit vCard (.vcf)…', icon: 'upload', action: importVCF },
          '-',
          { label: 'Afdrukken of opslaan als pdf', icon: 'print', kbd: 'Ctrl+P', action: () => window.print() },
          common.reveal,
          '-',
          common.toHub,
        ],
      },
      {
        label: 'Nieuw',
        items: [
          { label: 'Afspraak', icon: 'calendar', kbd: 'N', action: () => newEvent() },
          { label: 'Taak', icon: 'check', action: () => editTask(task(), true) },
          { label: 'Contact', icon: 'user', action: () => editContact(contact(), true) },
          '-',
          { label: 'Categorie', icon: 'palette', action: addCat },
        ],
      },
      {
        label: 'Beeld',
        items: () => [
          { label: 'Maand', icon: 'grid', kbd: 'M', checked: view === 'month', action: () => setView('month') },
          { label: 'Week', icon: 'calendar', kbd: 'W', checked: view === 'week', action: () => setView('week') },
          { label: 'Taken', icon: 'check', checked: view === 'tasks', action: () => setView('tasks') },
          { label: 'Contacten', icon: 'user', checked: view === 'contacts', action: () => setView('contacts') },
          '-',
          { label: 'Naar vandaag', kbd: 'T', action: goToday },
        ],
      },
    ],
    actions: [{ label: 'Nieuwe afspraak', icon: 'plus', primary: true, title: 'Nieuwe afspraak op de gekozen dag (N)', onClick: () => newEvent() }],
  });

  /* ---------- Start ---------- */
  P.hydrateIcons();
  render();
  P.showStatus(doc, 'Nieuwe agenda');
})();
