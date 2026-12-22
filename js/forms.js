/* Pillar Forms — formulieren en enquêtes: bouwen, invullen en de antwoorden bekijken */
(function () {
  'use strict';
  const P = Pillar;
  const S = PillarSurvey;
  const el = P.el;
  const $ = (id) => document.getElementById(id);
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

  P.addIcons({
    grip: 'M9 7h.01M15 7h.01M9 12h.01M15 12h.01M9 17h.01M15 17h.01',
    radio: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z',
    scale: 'M3 12h18M6 9v6M12 9v6M18 9v6',
    hash: 'M9 4 7 20M17 4l-2 16M4 9h16M3.5 15h16',
    shortText: 'M4 9h16M4 15h9',
    branch: 'M6 4v9a4 4 0 0 0 4 4h8M6 4 3.5 6.5M6 4l2.5 2.5M15 14l3 3-3 3',
  });
  const TYPE_ICON = {
    text: 'shortText', long: 'alignLeft', single: 'radio', multi: 'check', dropdown: 'chevronDown', scale: 'scale', stars: 'star', yesno: 'tick',
    number: 'hash', date: 'calendar', time: 'clock', email: 'mail', rank: 'sort', grid: 'grid', section: 'hr', note: 'text',
  };
  const QUESTION_TYPES = ['text', 'long', 'single', 'multi', 'dropdown', 'scale', 'stars', 'yesno', 'number', 'date', 'time', 'email', 'rank', 'grid'];
  const PALETTE = ['#128a5c', '#2470c9', '#cc5a14', '#5b4bdb', '#c8325e', '#a8720b', '#46618f', '#5d7c1d', '#b0409c', '#8a8794'];

  /* ---------- Gegevensmodel ----------
     formulier = { id, heading, intro, items: [onderdeel], settings, responses: [inzending] }
     onderdeel = { id, type, title, help, required, … per type …, when: { q, op, value }, correct, points, feedback }
     inzending = { id, at, source, answers: { onderdeel-id: antwoord } }
     Zie js/survey.js voor de vraagtypen en de vorm van een antwoord. */
  const q = (type, title, extra) => Object.assign(S.newItem(type, title), extra);
  const form = (heading, intro, items, settings) => ({ id: P.uid(), heading, intro, items, settings: settings || {}, responses: [] });

  const templates = {
    blank: {
      title: 'Naamloos formulier',
      data: () => form('', '', [q('text', '')]),
    },
    aanmelding: {
      title: 'Aanmelding',
      data: () => {
        const komt = q('yesno', 'Kom je naar de bijeenkomst?', { required: true });
        const eten = q('yesno', 'Eet je mee?', { when: { q: komt.id, op: 'is', value: 'Ja' } });
        return form('Aanmelding teamdag', 'Laat weten of je erbij bent. Invullen duurt een minuut.', [
          q('text', 'Naam', { required: true }),
          q('email', 'E-mailadres', { required: true, help: 'Hierop sturen we de bevestiging.' }),
          komt,
          q('number', 'Met hoeveel personen kom je?', { min: 1, max: 6, whole: true, when: { q: komt.id, op: 'is', value: 'Ja' } }),
          q('multi', 'Bij welke onderdelen ben je?', { options: ['Ochtendprogramma', 'Lunch', 'Middagprogramma', 'Borrel'], when: { q: komt.id, op: 'is', value: 'Ja' } }),
          eten,
          q('single', 'Heb je dieetwensen?', { options: ['Geen', 'Vegetarisch', 'Veganistisch', 'Glutenvrij'], other: true, when: { q: eten.id, op: 'is', value: 'Ja' } }),
          q('long', 'Wil je nog iets kwijt?'),
        ], { thanks: 'Bedankt voor je aanmelding. Tot dan!', progress: true });
      },
    },
    tevredenheid: {
      title: 'Tevredenheid',
      data: () => {
        const cijfer = q('scale', 'Hoe tevreden ben je over onze dienstverlening?', { required: true, min: 1, max: 10, minLabel: 'Zeer ontevreden', maxLabel: 'Zeer tevreden' });
        return form('Klanttevredenheid', 'Met je antwoorden maken we onze dienstverlening beter. De vragen zijn anoniem.', [
          cijfer,
          q('long', 'Wat kunnen we beter doen?', { when: { q: cijfer.id, op: 'lt', value: 6 } }),
          q('section', 'Per onderdeel', { help: 'Geef per onderdeel aan hoe je het hebt ervaren.' }),
          q('grid', 'Hoe beoordeel je deze onderdelen?', { rows: ['Bereikbaarheid', 'Snelheid', 'Vriendelijkheid', 'Kwaliteit'], cols: ['Slecht', 'Matig', 'Goed', 'Uitstekend'] }),
          q('stars', 'Hoeveel sterren geef je onze website?', { max: 5 }),
          q('rank', 'Wat vind je het belangrijkst?', { options: ['Lage prijs', 'Snelle levering', 'Persoonlijk contact', 'Duurzaamheid'] }),
          q('section', 'Tot slot'),
          q('yesno', 'Zou je ons aanbevelen bij anderen?', { required: true }),
          q('dropdown', 'Hoe ben je bij ons terechtgekomen?', { options: ['Via een bekende', 'Zoekmachine', 'Sociale media', 'Advertentie', 'Anders'] }),
        ], { thanks: 'Bedankt voor je tijd en je antwoorden!', accent: '#2470c9', progress: true });
      },
    },
    quiz: {
      title: 'Quiz',
      data: () => form('Quiz: ken je Nederland?', 'Vijf vragen over Nederland. Na het inzenden zie je meteen je score.', [
        q('text', 'Hoe heet je?', { required: true }),
        q('single', 'Wat is de hoofdstad van Nederland?', { required: true, options: ['Den Haag', 'Amsterdam', 'Rotterdam', 'Utrecht'], correct: 'Amsterdam', points: 1, feedback: 'De regering zit in Den Haag, maar Amsterdam is de hoofdstad.' }),
        q('number', 'Hoeveel provincies heeft Nederland?', { required: true, whole: true, correct: 12, points: 1, feedback: 'Flevoland kwam er in 1986 als twaalfde bij.' }),
        q('multi', 'Welke van deze zijn Waddeneilanden?', { options: ['Texel', 'Marken', 'Vlieland', 'Schiermonnikoog', 'Urk'], correct: ['Texel', 'Vlieland', 'Schiermonnikoog'], points: 2 }),
        q('yesno', 'Ligt het laagste punt van Nederland onder zeeniveau?', { correct: 'Ja', points: 1, feedback: 'Bij Nieuwerkerk aan den IJssel ligt het land ruim zes meter onder NAP.' }),
        q('rank', 'Zet deze steden van noord naar zuid', { options: ['Groningen', 'Zwolle', 'Arnhem', 'Maastricht'], correct: true, points: 2 }),
      ], { thanks: 'Bedankt voor het meedoen!', accent: '#5b4bdb', quiz: true, showScore: true, paged: true, progress: true }),
    },
  };

  /* ---------- Formulier laden ---------- */
  const doc = P.openDoc('forms', templates);
  if (!doc) return;
  let data = (doc.data = S.normalize(doc.data));

  let view = 'build';
  let sub = 'summary';
  let sel = data.items.length === 1 && !data.items[0].title ? data.items[0].id : null;
  let filter = null;
  let singleAt = 0;
  let focusAfter = null;
  const openPanels = new Set(); /* uitgeklapte delen van een vraag: 'id:help', 'id:val', 'id:when' */
  const showAllTexts = new Set();

  const touch = P.autosave(doc, () => data);
  const style = document.createElement('style');
  style.textContent = S.FILL_CSS;
  document.head.append(style);

  const questions = () => data.items.filter(S.isQuestion);
  const itemById = (id) => data.items.find((it) => it.id === id) || null;
  const titleOf = (it) => it.title || (it.type === 'section' ? 'Sectie zonder titel' : it.type === 'note' ? 'Toelichting' : 'Vraag zonder titel');

  /* ---------- Ongedaan maken ----------
     Alleen het formulier zelf (vragen en instellingen); ingezonden antwoorden blijven altijd staan. */
  const snap = () => JSON.stringify({ heading: data.heading, intro: data.intro, items: data.items, settings: data.settings });
  let current = snap();
  let undoStack = [];
  let redoStack = [];
  let lastKey = null;
  let lastAt = 0;

  /* Aanroepen ná elke wijziging. Dezelfde key kort na elkaar (typen in één veld) telt als één stap. */
  function changed(key) {
    const now = snap();
    if (now === current) return;
    if (!(key && key === lastKey && Date.now() - lastAt < 1500)) {
      undoStack.push(current);
      if (undoStack.length > 100) undoStack.shift();
    }
    redoStack = [];
    current = now;
    lastKey = key || null;
    lastAt = Date.now();
    touch();
    updateChrome();
  }
  function restore(json) {
    Object.assign(data, JSON.parse(json));
    current = json;
    lastKey = null;
    if (sel && !itemById(sel)) sel = null;
    touch();
    renderBuild();
    updateChrome();
  }
  function undo() {
    if (!undoStack.length) return;
    redoStack.push(current);
    restore(undoStack.pop());
  }
  function redo() {
    if (!redoStack.length) return;
    undoStack.push(current);
    restore(redoStack.pop());
  }

  function updateChrome() {
    $('btn-undo').disabled = !undoStack.length;
    $('btn-redo').disabled = !redoStack.length;
    const nq = questions().length;
    const ns = data.items.filter((it) => it.type === 'section').length;
    $('st-questions').textContent = plural(nq, 'vraag', 'vragen') + (ns ? ' · ' + plural(ns, 'sectie', 'secties') : '');
    $('st-responses').textContent = plural(data.responses.length, 'antwoord', 'antwoorden');
    $('st-mode').textContent = [data.settings.quiz ? 'Quizmodus' : '', data.settings.paged ? 'Eén vraag per scherm' : ''].filter(Boolean).join(' · ');
    $('tab-count').textContent = String(data.responses.length);
    $('tab-count').hidden = !data.responses.length;
    document.body.style.setProperty('--accent', data.settings.accent);
  }

  /* ---------- Bouwen ---------- */
  const build = $('build');
  let dragId = null;

  function grow(t) {
    t.style.height = 'auto';
    t.style.height = t.scrollHeight + 2 + 'px';
  }
  const area = (attrs) => {
    const t = el('textarea', Object.assign({ rows: '1' }, attrs));
    t.addEventListener('input', () => grow(t));
    requestAnimationFrame(() => grow(t));
    return t;
  };

  function select(id, focus) {
    if (sel === id) return;
    sel = id;
    if (focus !== false) focusAfter = '.fm-card.on .fm-q-title';
    renderBuild();
  }

  function renderBuild() {
    const scroll = $('view-build').scrollTop;
    build.textContent = '';
    build.append(headCard());
    data.items.forEach((it, i) => build.append(itemCard(it, i)));
    const add = el('button', { type: 'button', class: 'fm-add', id: 'btn-add-end', html: P.icon('plus') }, 'Vraag toevoegen');
    add.addEventListener('click', (e) => {
      e.stopPropagation();
      const r = add.getBoundingClientRect();
      P.showMenu(typeMenu(data.items.length), r.left, r.bottom + 4, add);
    });
    build.append(add);
    $('view-build').scrollTop = scroll;
    if (focusAfter) {
      const n = build.querySelector(focusAfter);
      focusAfter = null;
      if (n) {
        n.focus({ preventScroll: true });
        if (n.select && n.tagName === 'INPUT') n.select();
        n.closest('.fm-card').scrollIntoView({ block: 'nearest' });
      }
    }
  }

  function headCard() {
    const heading = el('input', {
      class: 'fm-heading', type: 'text', id: 'f-heading', value: data.heading, placeholder: 'Formulier zonder titel', maxlength: '300',
      'aria-label': 'Titel van het formulier', spellcheck: 'true',
    });
    heading.addEventListener('input', () => {
      const old = data.heading;
      data.heading = heading.value;
      /* Zolang het bestand nog geen eigen naam heeft, volgt de bestandsnaam de titel. */
      if (data.heading.trim() && (doc.title === 'Naamloos formulier' || doc.title === old.trim())) {
        doc.title = data.heading.trim().slice(0, 120);
        if (P.refreshTitle) P.refreshTitle();
      }
      changed('heading');
    });
    const intro = area({ class: 'fm-intro', id: 'f-intro', placeholder: 'Beschrijving (optioneel)', 'aria-label': 'Beschrijving', spellcheck: 'true' });
    intro.value = data.intro;
    intro.addEventListener('input', () => {
      data.intro = intro.value;
      changed('intro');
    });
    return el('header', { class: 'fm-card fm-headcard' }, heading, intro);
  }

  /* Menu met alle soorten onderdelen; at is de plek waar het nieuwe onderdeel komt. */
  function typeMenu(at) {
    const item = (type) => ({ label: S.TYPES[type], icon: TYPE_ICON[type], action: () => addItem(type, at) });
    return [{ head: 'Vraag' }, ...QUESTION_TYPES.map(item), '-', { head: 'Indeling' }, item('section'), item('note')];
  }
  const insertAt = () => {
    const i = data.items.findIndex((it) => it.id === sel);
    return i < 0 ? data.items.length : i + 1;
  };
  function addItem(type, at) {
    const it = S.newItem(type);
    data.items.splice(at == null ? insertAt() : at, 0, it);
    sel = it.id;
    focusAfter = '.fm-card.on .fm-q-title';
    changed();
    renderBuild();
  }

  function afterMove() {
    const before = data.items.filter((it) => it.when).length;
    S.fixConditions(data);
    if (data.items.filter((it) => it.when).length < before) {
      P.toast('Een voorwaarde is vervallen: die kan alleen naar een eerdere vraag kijken.', 5000);
    }
  }
  function moveItem(id, to) {
    const from = data.items.findIndex((it) => it.id === id);
    if (from < 0) return;
    const [it] = data.items.splice(from, 1);
    data.items.splice(P.clamp(to > from ? to - 1 : to, 0, data.items.length), 0, it);
    afterMove();
    changed();
    renderBuild();
  }
  function shiftItem(id, delta) {
    const i = data.items.findIndex((it) => it.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= data.items.length) return;
    [data.items[i], data.items[j]] = [data.items[j], data.items[i]];
    afterMove();
    changed();
    focusAfter = null;
    renderBuild();
    const card = build.querySelector('.fm-card.on');
    if (card) card.scrollIntoView({ block: 'nearest' });
  }
  function duplicateItem(id) {
    const i = data.items.findIndex((it) => it.id === id);
    if (i < 0) return;
    const copy = JSON.parse(JSON.stringify(data.items[i]));
    copy.id = P.uid();
    data.items.splice(i + 1, 0, copy);
    sel = copy.id;
    focusAfter = '.fm-card.on .fm-q-title';
    changed();
    renderBuild();
  }
  function removeItem(id) {
    const i = data.items.findIndex((it) => it.id === id);
    if (i < 0) return;
    const it = data.items[i];
    const answered = S.isQuestion(it) ? data.responses.filter((r) => !S.isEmpty(r.answers[it.id])).length : 0;
    data.items.splice(i, 1);
    afterMove();
    sel = (data.items[i] || data.items[i - 1] || {}).id || null;
    focusAfter = null;
    changed();
    renderBuild();
    if (answered) P.toast('Vraag verwijderd. De ' + plural(answered, 'antwoord', 'antwoorden') + ' erop komen terug als je dit ongedaan maakt.', 6000);
  }

  /* Maakt van een onderdeel een ander type en houdt vast wat bij beide past. */
  function convert(it, type) {
    const fresh = S.newItem(type, it.title);
    const keep = { id: it.id, help: it.help };
    if (S.isQuestion(fresh)) keep.required = !!it.required;
    if (S.hasOptions(fresh) && S.hasOptions(it)) keep.options = it.options.slice();
    if (it.when) keep.when = it.when;
    for (const k of Object.keys(it)) delete it[k];
    Object.assign(it, fresh, keep);
  }

  function whenText(it) {
    if (!it.when) return '';
    const src = itemById(it.when.q);
    if (!src) return '';
    const needs = it.when.op !== 'answered' && it.when.op !== 'empty';
    return 'Alleen als “' + titleOf(src) + '” ' + S.OPS[it.when.op] + (needs ? ' “' + (src.type === 'date' ? S.nlDate(it.when.value) : it.when.value) + '”' : '');
  }

  function itemCard(it, index) {
    const on = sel === it.id;
    const card = el('article', { class: 'fm-card fm-item t-' + it.type + (on ? ' on' : ''), 'data-id': it.id, tabindex: on ? null : '0' });
    const grip = el('div', { class: 'fm-grip', title: 'Sleep om te verplaatsen', html: P.icon('grip') });
    grip.addEventListener('mousedown', () => (card.draggable = true));
    card.addEventListener('dragstart', (e) => {
      dragId = it.id;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', titleOf(it));
      requestAnimationFrame(() => card.classList.add('dragging'));
    });
    card.addEventListener('dragend', () => {
      card.draggable = false;
      dragId = null;
      clearDrop();
      card.classList.remove('dragging');
    });
    card.append(grip);
    if (on) {
      editor(it, card, index);
    } else {
      preview(it, card);
      card.addEventListener('click', () => select(it.id));
      card.addEventListener('keydown', (e) => e.key === 'Enter' && e.target === card && select(it.id));
    }
    return card;
  }

  function clearDrop() {
    build.querySelectorAll('.drop-before, .drop-after').forEach((n) => n.classList.remove('drop-before', 'drop-after'));
  }
  function dropTarget(e) {
    const cards = [...build.querySelectorAll('.fm-item')];
    for (const c of cards) {
      const r = c.getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) return { card: c, before: true };
    }
    return cards.length ? { card: cards[cards.length - 1], before: false } : null;
  }
  build.addEventListener('dragover', (e) => {
    if (!dragId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    clearDrop();
    const t = dropTarget(e);
    if (t) t.card.classList.add(t.before ? 'drop-before' : 'drop-after');
  });
  build.addEventListener('drop', (e) => {
    if (!dragId) return;
    e.preventDefault();
    const t = dropTarget(e);
    const id = dragId;
    dragId = null;
    clearDrop();
    if (!t) return;
    const at = data.items.findIndex((it) => it.id === t.card.dataset.id) + (t.before ? 0 : 1);
    sel = id;
    moveItem(id, at);
  });

  /* ---- Een onderdeel dat niet is gekozen: zo ziet de invuller het ongeveer ---- */
  function preview(it, card) {
    if (it.type === 'section') {
      card.append(el('div', { class: 'fm-sec-bar' }, el('strong', { text: titleOf(it) }), it.help ? el('p', { text: it.help }) : null));
    } else if (it.type === 'note') {
      card.append(el('div', null, el('div', { class: 'fm-p-title', text: titleOf(it) }), it.help ? el('p', { class: 'fm-p-help', text: it.help }) : null,
        it.image ? el('img', { class: 'fm-note-img', src: it.image, alt: '' }) : null));
    } else {
      const title = el('div', { class: 'fm-p-title' + (it.title ? '' : ' empty'), text: titleOf(it) });
      if (it.required) title.append(el('span', { class: 'fm-req', text: ' *' }));
      card.append(el('div', null, title, it.help ? el('p', { class: 'fm-p-help', text: it.help }) : null, mock(it)));
    }
    const tags = el('div', { class: 'fm-tags' });
    tags.append(el('span', { class: 'fm-tag', html: P.icon(TYPE_ICON[it.type]) }, S.TYPES[it.type]));
    if (it.when) tags.append(el('span', { class: 'fm-tag cond', html: P.icon('branch') }, whenText(it)));
    if (data.settings.quiz && S.isGradable(it)) tags.append(el('span', { class: 'fm-tag quiz', html: P.icon('tick') }, plural(it.points || 1, 'punt', 'punten') + ' · ' + S.correctText(it)));
    card.append(tags);
  }

  function mock(it) {
    const box = el('div', { class: 'fm-mock' });
    const line = (text, cls) => el('div', { class: 'fm-mock-line ' + (cls || ''), text });
    const opts = (mark) => S.optionsOf(it).map((o) => el('div', { class: 'fm-mock-opt' }, el('span', { class: 'mark ' + mark }), o));
    switch (it.type) {
      case 'text': box.append(line('Korte tekst')); break;
      case 'email': box.append(line('naam@voorbeeld.nl')); break;
      case 'long': box.append(line('Lange tekst', 'tall')); break;
      case 'number': box.append(line('Getal', 'short')); break;
      case 'date': box.append(line('dd-mm-jjjj', 'short')); break;
      case 'time': box.append(line('uu:mm', 'short')); break;
      case 'single': case 'yesno':
        box.append(...opts('round'));
        if (it.other) box.append(el('div', { class: 'fm-mock-opt' }, el('span', { class: 'mark round' }), 'Anders…'));
        break;
      case 'multi':
        box.append(...opts('square'));
        if (it.other) box.append(el('div', { class: 'fm-mock-opt' }, el('span', { class: 'mark square' }), 'Anders…'));
        break;
      case 'dropdown': box.append(line('Kies… (' + plural(it.options.length, 'optie', 'opties') + ')', 'select')); break;
      case 'rank': it.options.forEach((o, i) => box.append(el('div', { class: 'fm-mock-opt' }, el('span', { class: 'mark num', text: String(i + 1) }), o))); break;
      case 'scale': {
        const row = el('div', { class: 'fm-mock-scale' }, it.minLabel ? el('small', { text: it.minLabel }) : null);
        for (let n = it.min; n <= it.max; n++) row.append(el('span', { text: String(n) }));
        if (it.maxLabel) row.append(el('small', { text: it.maxLabel }));
        box.append(row);
        break;
      }
      case 'stars': box.append(el('div', { class: 'fm-mock-stars', text: '★'.repeat(it.max) })); break;
      case 'grid': {
        const t = el('table', { class: 'fm-mock-grid' }, el('tr', null, el('th'), it.cols.map((c) => el('th', { text: c }))));
        for (const r of it.rows) t.append(el('tr', null, el('th', { text: r }), it.cols.map(() => el('td', null, el('span', { class: 'mark round' })))));
        box.append(t);
        break;
      }
    }
    return box;
  }

  /* ---- Het gekozen onderdeel: alles is te bewerken ---- */
  function editor(it, card, index) {
    const isQ = S.isQuestion(it);
    const key = (k) => it.id + ':' + k;
    const rerender = (focus) => {
      focusAfter = focus || null;
      renderBuild();
    };

    const title = el('input', {
      class: 'fm-q-title', type: 'text', value: it.title, maxlength: '500', spellcheck: 'true',
      placeholder: it.type === 'section' ? 'Titel van de sectie' : it.type === 'note' ? 'Titel (optioneel)' : 'Vraag', 'aria-label': 'Titel',
    });
    title.addEventListener('input', () => {
      it.title = title.value;
      changed(key('title'));
    });
    const type = el('select', { class: 'fm-type', 'aria-label': 'Soort' });
    const group = (label, list) => el('optgroup', { label }, list.map((t) => el('option', { value: t, text: S.TYPES[t], selected: t === it.type })));
    type.append(group('Vraag', QUESTION_TYPES), group('Indeling', ['section', 'note']));
    type.addEventListener('change', () => {
      convert(it, type.value);
      afterMove();
      changed();
      rerender('.fm-card.on .fm-q-title');
    });
    card.append(el('div', { class: 'fm-row top' }, title, type));

    /* Hulptekst (bij een sectie of toelichting: de tekst zelf) */
    if (!isQ || it.help || openPanels.has(key('help'))) {
      const help = area({ class: 'fm-help', placeholder: isQ ? 'Hulptekst onder de vraag' : 'Tekst (optioneel)', 'aria-label': isQ ? 'Hulptekst' : 'Tekst', spellcheck: 'true' });
      help.value = it.help;
      help.addEventListener('input', () => {
        it.help = help.value;
        changed(key('help'));
      });
      card.append(help);
    }

    const quiz = data.settings.quiz;
    if (S.hasOptions(it)) card.append(optionList(it, 'options', 'Optie', quiz && it.type !== 'rank'));
    if (it.type === 'single' || it.type === 'multi') {
      card.append(check('“Anders…” toevoegen, met een eigen antwoord', it.other, (v) => {
        it.other = v;
        changed();
      }));
    }
    if (it.type === 'scale') {
      const sel1 = numSelect([0, 1], it.min, (v) => {
        it.min = v;
        changed();
      });
      const sel2 = numSelect([2, 3, 4, 5, 6, 7, 8, 9, 10], it.max, (v) => {
        it.max = v;
        changed();
      });
      card.append(el('div', { class: 'fm-row' }, lab('Van', sel1), lab('tot en met', sel2),
        lab('Label links', text(it.minLabel, 'bijv. Oneens', (v) => {
          it.minLabel = v;
          changed(key('minLabel'));
        })),
        lab('Label rechts', text(it.maxLabel, 'bijv. Eens', (v) => {
          it.maxLabel = v;
          changed(key('maxLabel'));
        }))));
    }
    if (it.type === 'stars') {
      card.append(el('div', { class: 'fm-row' }, lab('Aantal sterren', numSelect([3, 4, 5, 6, 7, 8, 9, 10], it.max, (v) => {
        it.max = v;
        changed();
      }))));
    }
    if (it.type === 'grid') {
      card.append(el('div', { class: 'fm-two' },
        el('div', null, el('div', { class: 'fm-sub', text: 'Rijen' }), optionList(it, 'rows', 'Rij', false)),
        el('div', null, el('div', { class: 'fm-sub', text: 'Kolommen' }), optionList(it, 'cols', 'Kolom', false))));
    }
    if (it.type === 'note') {
      const row = el('div', { class: 'fm-row' });
      if (it.image) {
        row.append(el('img', { class: 'fm-note-img', src: it.image, alt: '' }), el('button', { type: 'button', class: 'btn', text: 'Afbeelding verwijderen', onclick: () => {
          delete it.image;
          changed();
          rerender();
        } }));
      } else {
        row.append(el('button', { type: 'button', class: 'btn', html: P.icon('image'), onclick: async () => {
          const f = await P.pickFile('image/png,image/jpeg,image/gif,image/webp');
          if (!f) return;
          try {
            let img = await P.readImage(f, 1200);
            if (!/^data:image\/(png|jpe?g|gif|webp);base64,/.test(img.src)) throw new Error('Kies een png-, jpg-, gif- of webp-afbeelding');
            it.image = img.src;
            changed();
            rerender();
          } catch (err) {
            P.toast(err.message + '.');
          }
        } }, 'Afbeelding kiezen…'));
      }
      card.append(row);
    }

    if (quiz && isQ) card.append(quizPanel(it, key, rerender));
    if (isQ && hasValidation(it) && (openPanels.has(key('val')) || usesValidation(it))) card.append(validationPanel(it, key));
    if (it.when || openPanels.has(key('when'))) card.append(whenPanel(it, index, rerender));

    /* Onderste regel */
    const foot = el('div', { class: 'fm-foot' });
    if (isQ) {
      foot.append(check('Verplicht', it.required, (v) => {
        it.required = v;
        changed();
      }, 'fm-required'));
      foot.append(chip('Hulptekst', !!it.help || openPanels.has(key('help')), () => {
        if (it.help) {
          it.help = '';
          openPanels.delete(key('help'));
          changed();
        } else toggle(key('help'));
        rerender('.fm-card.on .fm-help');
      }));
      if (hasValidation(it)) {
        foot.append(chip('Validatie', openPanels.has(key('val')) || usesValidation(it), () => {
          if (usesValidation(it)) {
            clearValidation(it);
            openPanels.delete(key('val'));
            changed();
          } else toggle(key('val'));
          rerender();
        }));
      }
    }
    if (questions().some((x) => data.items.indexOf(x) < index)) {
      foot.append(chip('Voorwaarde', !!it.when || openPanels.has(key('when')), () => {
        if (it.when) {
          delete it.when;
          openPanels.delete(key('when'));
          changed();
        } else toggle(key('when'));
        rerender();
      }));
    }
    foot.append(el('span', { class: 'spacer' }));
    const tool = (icon, label, fn, disabled) => el('button', { type: 'button', class: 'fm-tool', title: label, 'aria-label': label, disabled, html: P.icon(icon), onclick: (e) => {
      e.stopPropagation();
      fn();
    } });
    foot.append(
      tool('arrowUp', 'Omhoog (Alt+↑)', () => shiftItem(it.id, -1), index === 0),
      tool('arrowDown', 'Omlaag (Alt+↓)', () => shiftItem(it.id, 1), index === data.items.length - 1),
      tool('copy', 'Dupliceren', () => duplicateItem(it.id)),
      tool('trash', 'Verwijderen', () => removeItem(it.id)));
    card.append(foot);
  }

  const toggle = (k) => (openPanels.has(k) ? openPanels.delete(k) : openPanels.add(k));

  /* Kleine bouwstenen voor de kaarten */
  function lab(label, control) {
    return el('label', { class: 'fm-lab' }, el('span', { text: label }), control);
  }
  function text(value, placeholder, onInput, type) {
    const input = el('input', { type: type || 'text', value: value == null ? '' : String(value), placeholder: placeholder || '' });
    input.addEventListener('input', () => onInput(input.value));
    return input;
  }
  function numSelect(list, value, onPick) {
    const s = el('select', null, list.map((n) => el('option', { value: String(n), text: String(n), selected: n === value })));
    s.addEventListener('change', () => onPick(Number(s.value)));
    return s;
  }
  function check(label, value, onToggle, cls) {
    const box = el('input', { type: 'checkbox', checked: !!value });
    box.addEventListener('change', () => onToggle(box.checked));
    return el('label', { class: 'fm-check ' + (cls || '') }, box, el('span', { text: label }));
  }
  function chip(label, on, onClick) {
    return el('button', { type: 'button', class: 'fm-chip' + (on ? ' on' : ''), 'aria-pressed': String(!!on), text: label, onclick: (e) => {
      e.stopPropagation();
      onClick();
    } });
  }

  /* Lijst met opties (of rijen en kolommen van een raster) die je kunt typen, toevoegen en weghalen. */
  function optionList(it, prop, noun, markCorrect) {
    const wrap = el('div', { class: 'fm-opts', 'data-prop': prop });
    const list = it[prop];
    const mark = prop === 'rows' || it.type === 'rank' || it.type === 'dropdown' ? 'num' : it.type === 'multi' ? 'square' : 'round';
    /* select: de tekst van een nieuwe optie staat geselecteerd, zodat typen de standaardnaam vervangt. */
    const rebuild = (focusIndex, select) => {
      const fresh = optionList(it, prop, noun, markCorrect);
      wrap.replaceWith(fresh);
      if (focusIndex != null) {
        const input = fresh.querySelectorAll('.fm-opt input[type="text"]')[focusIndex];
        if (input) {
          input.focus();
          if (select) input.select();
        }
      }
    };
    const rename = (i, value) => {
      const old = list[i];
      list[i] = value;
      if (prop !== 'options') return;
      if (Array.isArray(it.correct)) it.correct = it.correct.map((c) => (c === old ? value : c));
      else if (it.correct === old) it.correct = value;
      for (const other of data.items) if (other.when && other.when.q === it.id && other.when.value === old) other.when.value = value;
    };
    const isRight = (o) => (Array.isArray(it.correct) ? it.correct.includes(o) : it.correct === o);
    list.forEach((o, i) => {
      const input = el('input', { type: 'text', value: o, placeholder: noun + ' ' + (i + 1), 'aria-label': noun + ' ' + (i + 1), maxlength: '500' });
      input.addEventListener('input', () => {
        rename(i, input.value);
        changed(it.id + ':' + prop + i);
      });
      /* Lege en dubbele opties zouden bij het tellen door elkaar lopen. */
      input.addEventListener('change', () => {
        let v = input.value.trim() || noun + ' ' + (i + 1);
        let n = 2;
        const base = v;
        while (list.some((x, j) => j !== i && x === v)) v = base + ' (' + n++ + ')';
        if (v !== list[i]) {
          rename(i, v);
          input.value = v;
          changed();
        }
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          input.dispatchEvent(new Event('change'));
          list.splice(i + 1, 0, uniqueName(list, noun));
          changed();
          rebuild(i + 1, true);
        } else if (e.key === 'Backspace' && !input.value && list.length > 1) {
          e.preventDefault();
          removeOption(i);
        }
      });
      input.addEventListener('paste', (e) => {
        const lines = (e.clipboardData.getData('text') || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        if (lines.length < 2) return;
        e.preventDefault();
        const fresh = lines.filter((s, j) => lines.indexOf(s) === j && !list.some((x, k) => k !== i && x === s));
        if (!fresh.length) return;
        rename(i, fresh[0]);
        list.splice(i + 1, 0, ...fresh.slice(1));
        changed();
        rebuild(i + fresh.length - 1);
      });
      const removeOption = (at) => {
        const gone = list[at];
        list.splice(at, 1);
        if (Array.isArray(it.correct)) {
          it.correct = it.correct.filter((c) => c !== gone);
          if (!it.correct.length) delete it.correct;
        } else if (prop === 'options' && it.correct === gone) delete it.correct;
        changed();
        rebuild(Math.max(0, at - 1));
      };
      const row = el('div', { class: 'fm-opt' }, el('span', { class: 'mark ' + mark, text: mark === 'num' ? String(i + 1) : '' }), input);
      if (markCorrect) {
        row.append(el('button', {
          type: 'button', class: 'fm-right' + (isRight(o) ? ' on' : ''), title: isRight(o) ? 'Dit is een juist antwoord' : 'Markeren als juist antwoord',
          'aria-label': 'Juist antwoord', 'aria-pressed': String(isRight(o)), html: P.icon('tick'), onclick: () => {
            const cur = list[i];
            if (it.type === 'multi') {
              const c = Array.isArray(it.correct) ? it.correct.slice() : [];
              const at = c.indexOf(cur);
              if (at >= 0) c.splice(at, 1);
              else c.push(cur);
              if (c.length) it.correct = c;
              else delete it.correct;
            } else if (it.correct === cur) delete it.correct;
            else it.correct = cur;
            changed();
            rebuild();
          },
        }));
      }
      row.append(el('button', { type: 'button', class: 'fm-x', title: noun + ' verwijderen', 'aria-label': noun + ' ' + (i + 1) + ' verwijderen', disabled: list.length < 2, html: P.icon('x'), onclick: () => removeOption(i) }));
      wrap.append(row);
    });
    wrap.append(el('button', { type: 'button', class: 'fm-opt-add', html: P.icon('plus'), onclick: () => {
      list.push(uniqueName(list, noun));
      changed();
      rebuild(list.length - 1, true);
    } }, noun + ' toevoegen'));
    return wrap;
  }
  function uniqueName(list, noun) {
    let n = list.length + 1;
    while (list.includes(noun + ' ' + n)) n++;
    return noun + ' ' + n;
  }

  /* ---- Validatie ---- */
  const hasValidation = (it) => ['text', 'long', 'number', 'multi', 'date'].includes(it.type);
  const VALIDATION_KEYS = ['minLen', 'maxLen', 'pattern', 'patternHint', 'min', 'max', 'whole', 'minSel', 'maxSel', 'minDate', 'maxDate'];
  const usesValidation = (it) => it.type !== 'scale' && it.type !== 'stars' && VALIDATION_KEYS.some((k) => it[k] != null && it[k] !== '' && it[k] !== false);
  const clearValidation = (it) => VALIDATION_KEYS.forEach((k) => delete it[k]);

  function validationPanel(it, key) {
    const panel = el('div', { class: 'fm-panel' }, el('div', { class: 'fm-sub', text: 'Validatie' }));
    const row = el('div', { class: 'fm-row' });
    const count = (prop, label, max) => lab(label, text(it[prop], '', (v) => {
      const n = Math.round(Number(v));
      if (v !== '' && n > 0) it[prop] = Math.min(n, max);
      else delete it[prop];
      changed(key(prop));
    }, 'number'));
    const amount = (prop, label) => lab(label, text(it[prop] == null ? '' : S.nlNum(it[prop]), '', (v) => {
      const n = S.num(v);
      if (n == null) delete it[prop];
      else it[prop] = n;
      changed(key(prop));
    }));
    if (it.type === 'text' || it.type === 'long') {
      row.append(count('minLen', 'Minimaal aantal tekens', 20000), count('maxLen', 'Maximaal aantal tekens', 20000));
      panel.append(row, el('div', { class: 'fm-row' },
        lab('Patroon (reguliere expressie)', text(it.pattern, 'bijv. [1-9][0-9]{3} ?[A-Za-z]{2}', (v) => {
          if (v) it.pattern = v;
          else delete it.pattern;
          changed(key('pattern'));
        })),
        lab('Melding als het niet klopt', text(it.patternHint, 'bijv. Vul een postcode in, zoals 1234 AB', (v) => {
          if (v) it.patternHint = v;
          else delete it.patternHint;
          changed(key('patternHint'));
        }))));
    } else if (it.type === 'number') {
      row.append(amount('min', 'Minimum'), amount('max', 'Maximum'), check('Alleen hele getallen', it.whole, (v) => {
        if (v) it.whole = true;
        else delete it.whole;
        changed();
      }));
      panel.append(row);
    } else if (it.type === 'multi') {
      row.append(count('minSel', 'Minimaal aantal keuzes', 200), count('maxSel', 'Maximaal aantal keuzes', 200));
      panel.append(row);
    } else if (it.type === 'date') {
      const date = (prop, label) => lab(label, text(it[prop], '', (v) => {
        if (v) it[prop] = v;
        else delete it[prop];
        changed(key(prop));
      }, 'date'));
      row.append(date('minDate', 'Vroegste datum'), date('maxDate', 'Laatste datum'));
      panel.append(row);
    }
    return panel;
  }

  /* ---- Voorwaarde: alleen tonen als een eerdere vraag een bepaald antwoord heeft ---- */
  function opsFor(src) {
    if (['number', 'scale', 'stars', 'date', 'time'].includes(src.type)) return ['is', 'not', 'gt', 'lt', 'answered', 'empty'];
    if (['text', 'long', 'email'].includes(src.type)) return ['is', 'not', 'has', 'answered', 'empty'];
    return ['is', 'not', 'answered', 'empty'];
  }
  function whenPanel(it, index, rerender) {
    const earlier = data.items.slice(0, index).filter(S.isQuestion);
    const panel = el('div', { class: 'fm-panel' }, el('div', { class: 'fm-sub', text: it.type === 'section' ? 'Voorwaarde voor deze hele sectie' : 'Voorwaarde' }));
    if (!it.when) it.when = defaultWhen(earlier[earlier.length - 1]);
    const src = itemById(it.when.q) || earlier[0];
    const qSel = el('select', { 'aria-label': 'Vraag' }, earlier.map((x) => el('option', { value: x.id, text: titleOf(x).slice(0, 70), selected: x.id === src.id })));
    qSel.addEventListener('change', () => {
      it.when = defaultWhen(itemById(qSel.value));
      changed();
      rerender();
    });
    const ops = opsFor(src);
    if (!ops.includes(it.when.op)) it.when.op = 'is';
    const opSel = el('select', { 'aria-label': 'Vergelijking' }, ops.map((o) => el('option', { value: o, text: S.OPS[o], selected: o === it.when.op })));
    opSel.addEventListener('change', () => {
      it.when.op = opSel.value;
      changed();
      rerender();
    });
    const row = el('div', { class: 'fm-row cond' }, el('span', { class: 'fm-cond-lead', text: 'Alleen tonen als' }), qSel, opSel);
    if (it.when.op !== 'answered' && it.when.op !== 'empty') {
      const choices = src.type === 'grid' ? src.cols : S.optionsOf(src);
      if (choices.length && it.when.op !== 'has') {
        if (!choices.includes(it.when.value)) it.when.value = choices[0];
        const vSel = el('select', { 'aria-label': 'Waarde' }, choices.map((c) => el('option', { value: c, text: c, selected: c === it.when.value })));
        vSel.addEventListener('change', () => {
          it.when.value = vSel.value;
          changed();
        });
        row.append(vSel);
      } else {
        const kind = src.type === 'date' ? 'date' : src.type === 'time' ? 'time' : 'text';
        row.append(text(it.when.value, 'waarde', (v) => {
          const n = ['number', 'scale', 'stars'].includes(src.type) ? S.num(v) : null;
          it.when.value = n == null ? v : n;
          changed(it.id + ':whenValue');
        }, kind));
      }
    }
    panel.append(row);
    changed();
    return panel;
  }
  function defaultWhen(src) {
    const choices = src.type === 'grid' ? src.cols : S.optionsOf(src);
    return { q: src.id, op: choices.length ? 'is' : 'answered', value: choices[0] || '' };
  }

  /* ---- Quiz: het juiste antwoord, de punten en de uitleg ---- */
  function quizPanel(it, key, rerender) {
    const panel = el('div', { class: 'fm-panel quiz' }, el('div', { class: 'fm-sub', text: 'Quiz' }));
    if (it.type === 'grid' || it.type === 'long') {
      panel.append(el('p', { class: 'fm-note', text: 'Dit vraagtype wordt niet nagekeken en telt niet mee voor de score.' }));
      return panel;
    }
    const row = el('div', { class: 'fm-row' });
    const setCorrect = (v, k) => {
      if (v === '' || v == null) delete it.correct;
      else it.correct = v;
      changed(k);
    };
    if (it.type === 'single' || it.type === 'dropdown' || it.type === 'multi') {
      row.append(el('p', { class: 'fm-note', text: S.isGradable(it) ? 'Juist: ' + S.correctText(it) : 'Klik op het vinkje achter ' + (it.type === 'multi' ? 'elk juist antwoord.' : 'het juiste antwoord.') }));
    } else if (it.type === 'rank') {
      row.append(check('De volgorde hierboven is de juiste', it.correct === true, (v) => {
        if (v) it.correct = true;
        else delete it.correct;
        changed();
      }));
    } else if (it.type === 'yesno') {
      const s = el('select', null, [['', 'Niet nakijken'], [S.YES, 'Ja'], [S.NO, 'Nee']].map(([v, l]) => el('option', { value: v, text: l, selected: (it.correct || '') === v })));
      s.addEventListener('change', () => setCorrect(s.value));
      row.append(lab('Juiste antwoord', s));
    } else if (it.type === 'number' || it.type === 'scale' || it.type === 'stars') {
      row.append(lab('Juiste antwoord', text(it.correct == null ? '' : S.nlNum(it.correct), 'getal', (v) => setCorrect(S.num(v), key('correct')))));
    } else {
      const kind = it.type === 'date' ? 'date' : it.type === 'time' ? 'time' : 'text';
      row.append(lab(kind === 'text' ? 'Juiste antwoord (meerdere goed? scheid ze met |)' : 'Juiste antwoord', text(it.correct, '', (v) => setCorrect(v, key('correct')), kind)));
    }
    row.append(lab('Punten', text(it.points || 1, '', (v) => {
      const n = Math.round(Number(v));
      if (n > 1) it.points = Math.min(n, 1000);
      else delete it.points;
      changed(key('points'));
    }, 'number')));
    row.lastChild.classList.add('narrow');
    panel.append(row, lab('Uitleg na het inzenden (optioneel)', text(it.feedback, 'Wordt bij de score getoond', (v) => {
      if (v) it.feedback = v;
      else delete it.feedback;
      changed(key('feedback'));
    })));
    return panel;
  }

  /* ---------- Instellingen ---------- */
  async function openSettings() {
    const s = data.settings;
    const thanks = el('textarea', { rows: '2' });
    thanks.value = s.thanks;
    const email = el('input', { type: 'email', value: s.email, placeholder: 'jij@voorbeeld.nl' });
    let accent = s.accent;
    const colors = el('div', { class: 'fm-accents', role: 'radiogroup', 'aria-label': 'Accentkleur' });
    const paint = () => colors.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.c === accent)));
    for (const c of S.ACCENTS) {
      colors.append(el('button', { type: 'button', role: 'radio', class: 'fm-accent', 'data-c': c, title: c, style: { background: c }, onclick: () => {
        accent = c;
        paint();
      } }));
    }
    const custom = el('input', { type: 'color', value: accent, title: 'Eigen kleur', 'aria-label': 'Eigen kleur' });
    custom.addEventListener('input', () => {
      accent = custom.value;
      paint();
    });
    colors.append(custom);
    paint();
    const box = (label, value, hint) => {
      const input = el('input', { type: 'checkbox', checked: !!value });
      return { input, node: el('label', { class: 'dlg-check' }, input, el('span', null, label, hint ? el('small', { class: 'fm-hint', text: hint }) : null)) };
    };
    const progress = box('Voortgangsbalk tonen', s.progress);
    const paged = box('Eén vraag per scherm', s.paged, 'Anders staan alle vragen onder elkaar.');
    const quiz = box('Quizmodus', s.quiz, 'Geef per vraag het juiste antwoord en de punten op.');
    const showScore = box('Score en juiste antwoorden tonen na het inzenden', s.showScore, 'Staat dit uit, dan zit de sleutel ook niet in het invulbestand.');
    const sync = () => (showScore.node.hidden = !quiz.input.checked);
    quiz.input.addEventListener('change', sync);
    sync();
    const ok = await P.dialog({
      title: 'Instellingen van het formulier',
      wide: true,
      content: el('div', null,
        el('label', { text: 'Bedanktekst na het inzenden' }), thanks,
        el('label', { text: 'Accentkleur' }), colors,
        progress.node, paged.node, quiz.node, showScore.node,
        el('label', { text: 'E-mailadres voor antwoorden (optioneel)' }), email,
        el('p', { class: 'fm-hint', text: 'Met een adres krijgt het invulbestand de knop “Antwoord e-mailen”.' })),
      buttons: [{ label: 'Annuleren', value: false }, { label: 'Opslaan', primary: true, value: true }],
    });
    if (!ok) return;
    Object.assign(s, {
      thanks: thanks.value.trim() || 'Je antwoord is ingezonden.', accent, progress: progress.input.checked, paged: paged.input.checked,
      quiz: quiz.input.checked, showScore: showScore.input.checked, email: email.value.trim(),
    });
    changed();
    renderView();
  }

  /* ---------- Invullen ---------- */
  let fillApi = null;
  let fillSnap = null;
  function addResponse(response, source) {
    data.responses.push(Object.assign({ source }, response));
    touch();
    updateChrome();
  }
  function emptyHint(root) {
    root.textContent = '';
    root.append(el('div', { class: 'fm-empty' }, el('strong', { text: 'Er valt nog niets in te vullen' }), 'Voeg eerst een vraag toe bij Vragen.'));
  }
  function renderFill(force) {
    const root = $('fill');
    if (!questions().length) {
      fillSnap = null;
      return emptyHint(root);
    }
    if (!force && fillApi && fillSnap === current) return;
    if (fillApi) fillApi.destroy();
    fillSnap = current;
    root.textContent = '';
    root.className = '';
    fillApi = S.mountFill(root, data, {
      onSubmit: (r) => addResponse(r, 'app'),
      actions: [
        { label: 'Nog een antwoord invullen', primary: true, action: (api) => api.reset() },
        { label: 'Antwoorden bekijken', action: () => setView('results') },
      ],
    });
  }

  /* Kioskmodus: schermvullend, en na elke inzending staat vanzelf een leeg formulier klaar. */
  let kioskApi = null;
  function openKiosk() {
    if (!questions().length) return P.toast('Voeg eerst een vraag toe.');
    const box = $('kiosk');
    box.hidden = false;
    $('kiosk-fill').textContent = '';
    $('kiosk-fill').className = '';
    kioskApi = S.mountFill($('kiosk-fill'), data, { onSubmit: (r) => addResponse(r, 'kiosk'), autoReset: 6 });
    if (box.requestFullscreen) box.requestFullscreen().catch(() => {});
  }
  function closeKiosk() {
    const box = $('kiosk');
    if (box.hidden) return;
    if (kioskApi) kioskApi.destroy();
    kioskApi = null;
    box.hidden = true;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    renderView();
  }
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && !$('kiosk').hidden && kioskWasFull) closeKiosk();
    kioskWasFull = !!document.fullscreenElement;
  });
  let kioskWasFull = false;

  /* ---------- Antwoorden ---------- */
  const results = $('results');
  const shown = () => S.filterResponses(data, data.responses, filter);
  const svgEl = (w, h, inner, cls) => '<svg class="' + (cls || 'fm-chart') + '" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-hidden="true">' + inner + '</svg>';
  const pctText = (p) => Math.round(p * 100) + '%';
  const short = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

  /* Liggende staven met het label boven elke staaf. rows: [{ label, count, part (0..1), note }] */
  function barsChart(rows, color) {
    const W = 820;
    const step = 42;
    let inner = '';
    rows.forEach((r, i) => {
      const y = i * step;
      const w = Math.max(r.part > 0 ? 3 : 0, Math.round(r.part * (W - 4)));
      inner += '<text x="0" y="' + (y + 13) + '" class="lbl">' + P.esc(short(r.label, 80)) + '</text>' +
        '<text x="' + W + '" y="' + (y + 13) + '" class="val" text-anchor="end">' + P.esc(r.note) + '</text>' +
        '<rect x="0" y="' + (y + 20) + '" width="' + W + '" height="12" rx="6" class="track"/>' +
        '<rect x="0" y="' + (y + 20) + '" width="' + w + '" height="12" rx="6" fill="' + (r.color || color) + '"/>';
    });
    return svgEl(W, rows.length * step, inner);
  }

  /* Staande staven voor een verdeling. dist: [{ label, count }] */
  function columnsChart(dist, color) {
    const W = 820;
    const H = 200;
    const max = Math.max(1, ...dist.map((d) => d.count));
    const slot = W / dist.length;
    const bw = Math.min(64, slot * 0.66);
    let inner = '<line x1="0" y1="' + (H - 26) + '" x2="' + W + '" y2="' + (H - 26) + '" class="axis"/>';
    dist.forEach((d, i) => {
      const h = Math.round((d.count / max) * (H - 60));
      const x = i * slot + (slot - bw) / 2;
      const y = H - 26 - h;
      inner += '<rect x="' + x.toFixed(1) + '" y="' + y + '" width="' + bw.toFixed(1) + '" height="' + h + '" rx="4" fill="' + color + '"/>' +
        '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (y - 6) + '" class="val" text-anchor="middle">' + d.count + '</text>' +
        '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (H - 8) + '" class="lbl" text-anchor="middle">' + P.esc(short(d.label, Math.max(4, Math.floor(slot / 7)))) + '</text>';
    });
    return svgEl(W, H, inner);
  }

  /* Ringdiagram met legenda. options: [{ label, count, pct }] */
  function donutChart(options) {
    const total = options.reduce((a, o) => a + o.count, 0);
    const R = 70;
    const r = 42;
    let a0 = -Math.PI / 2;
    let inner = '';
    const pt = (a, rad) => (80 + Math.cos(a) * rad).toFixed(2) + ' ' + (80 + Math.sin(a) * rad).toFixed(2);
    options.forEach((o, i) => {
      if (!o.count) return;
      const color = PALETTE[i % PALETTE.length];
      if (o.count === total) {
        inner += '<circle cx="80" cy="80" r="' + (R + r) / 2 + '" fill="none" stroke="' + color + '" stroke-width="' + (R - r) + '"/>';
        return;
      }
      const a1 = a0 + (o.count / total) * Math.PI * 2;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      inner += '<path d="M' + pt(a0, R) + ' A' + R + ' ' + R + ' 0 ' + large + ' 1 ' + pt(a1, R) + ' L' + pt(a1, r) + ' A' + r + ' ' + r + ' 0 ' + large + ' 0 ' + pt(a0, r) + 'Z" fill="' + color + '"/>';
      a0 = a1;
    });
    if (!total) inner = '<circle cx="80" cy="80" r="56" fill="none" class="track-stroke" stroke-width="28"/>';
    inner += '<text x="80" y="78" class="big" text-anchor="middle">' + total + '</text><text x="80" y="96" class="lbl" text-anchor="middle">' + (total === 1 ? 'antwoord' : 'antwoorden') + '</text>';
    const legend = el('ul', { class: 'fm-legend' }, options.map((o, i) =>
      el('li', null, el('span', { class: 'dot', style: { background: PALETTE[i % PALETTE.length] } }), el('span', { class: 'name', text: o.label }),
        el('span', { class: 'num', text: o.count + ' · ' + pctText(o.pct) }))));
    return el('div', { class: 'fm-donut' }, el('div', { html: svgEl(160, 160, inner, 'fm-chart donut') }), legend);
  }

  const statLine = (t) => el('div', { class: 'fm-stats' },
    [['Gemiddelde', t.mean], ['Mediaan', t.median], ['Laagste', t.min], ['Hoogste', t.max]].map(([label, v]) =>
      el('div', null, el('strong', { text: v == null ? '–' : S.nlNum(v) }), el('span', { text: label }))));

  function summaryCard(it, list, n) {
    const t = S.tally(it, list);
    const accent = data.settings.accent;
    const card = el('article', { class: 'fm-card fm-sum', 'data-id': it.id },
      el('div', { class: 'fm-sum-head' }, el('h3', { text: n + '. ' + titleOf(it) }),
        el('span', { class: 'fm-sum-n', text: t.n + ' van ' + plural(t.total, 'antwoord', 'antwoorden') })));
    if (!t.n) {
      card.append(el('p', { class: 'fm-note', text: 'Nog niemand heeft deze vraag beantwoord.' }));
      return card;
    }
    const chart = (html) => card.append(el('div', { html }));
    switch (it.type) {
      case 'single': case 'dropdown': case 'yesno': card.append(donutChart(t.options)); break;
      case 'multi': chart(barsChart(t.options.map((o) => ({ label: o.label, part: o.pct, note: o.count + ' · ' + pctText(o.pct) })), accent)); break;
      case 'scale': case 'stars': card.append(statLine(t)); chart(columnsChart(t.dist, accent)); break;
      case 'number': card.append(statLine(t)); chart(columnsChart(t.dist, accent)); break;
      case 'rank':
        chart(barsChart(t.ranks.map((r) => ({
          label: r.label, part: r.avg == null ? 0 : (it.options.length + 1 - r.avg) / it.options.length,
          note: r.avg == null ? '–' : 'gemiddeld plaats ' + S.nlNum(Math.round(r.avg * 10) / 10) + ' · ' + r.first + '× eerste',
        })), accent));
        break;
      case 'grid': {
        const table = el('table', { class: 'fm-heat' }, el('tr', null, el('th'), t.cols.map((c) => el('th', { text: c }))));
        for (const r of t.rows) {
          table.append(el('tr', null, el('th', { text: r.label }), r.counts.map((c) => {
            const part = r.n ? c / r.n : 0;
            return el('td', { style: { background: 'color-mix(in srgb, ' + accent + ' ' + Math.round(part * 70) + '%, white)', color: part > 0.6 ? '#fff' : '' } },
              el('strong', { text: String(c) }), el('small', { text: r.n ? ' ' + pctText(part) : '' }));
          })));
        }
        card.append(el('div', { class: 'fm-scroll-x' }, table));
        break;
      }
      default: {
        /* Nieuwste antwoorden bovenaan. */
        const all = showAllTexts.has(it.id);
        const texts = (all ? t.texts : t.texts.slice(-6)).slice().reverse();
        card.append(el('ul', { class: 'fm-texts' }, texts.map((x) => el('li', { text: x }))));
        if (t.texts.length > 6) {
          card.append(el('button', { type: 'button', class: 'fm-link', text: all ? 'Minder tonen' : 'Alle ' + t.texts.length + ' antwoorden tonen', onclick: () => {
            toggleSet(showAllTexts, it.id);
            renderResults();
          } }));
        }
      }
    }
    if (t.others && t.others.length) {
      card.append(el('div', { class: 'fm-sub', text: 'Ingevuld bij “Anders”' }), el('ul', { class: 'fm-texts' }, t.others.slice(-8).map((x) => el('li', { text: x }))));
    }
    if (data.settings.quiz && S.isGradable(it)) {
      const qs = S.quizStats(data, list).perItem[it.id];
      if (qs && qs.n) card.append(el('p', { class: 'fm-quizline' }, el('strong', { text: pctText(qs.ok / qs.n) + ' goed' }), ' · juiste antwoord: ' + S.correctText(it)));
    }
    return card;
  }
  const toggleSet = (set, v) => (set.has(v) ? set.delete(v) : set.add(v));

  function quizCard(list) {
    const qs = S.quizStats(data, list);
    if (!qs.max) return null;
    const dist = [];
    for (let p = 0; p <= qs.max; p++) dist.push({ label: String(p), count: qs.points.filter((x) => x === p).length });
    return el('article', { class: 'fm-card fm-sum quiz' },
      el('div', { class: 'fm-sum-head' }, el('h3', { text: 'Scores' }), el('span', { class: 'fm-sum-n', text: 'maximaal ' + plural(qs.max, 'punt', 'punten') })),
      statLine({ mean: qs.mean, median: qs.median, min: qs.worst, max: qs.best }),
      dist.length <= 25 ? el('div', { html: columnsChart(dist, data.settings.accent) }) : null);
  }

  function summaryNodes(list) {
    const out = [];
    if (data.settings.quiz) {
      const qc = quizCard(list);
      if (qc) out.push(qc);
    }
    let n = 0;
    for (const it of data.items) {
      if (it.type === 'section') out.push(el('h2', { class: 'fm-sum-section', text: titleOf(it) }));
      else if (S.isQuestion(it)) out.push(summaryCard(it, list, ++n));
    }
    return out;
  }

  function removeResponse(r) {
    const at = data.responses.indexOf(r);
    if (at < 0) return;
    data.responses.splice(at, 1);
    touch();
    updateChrome();
    renderResults();
    P.toast('Antwoord verwijderd');
  }
  async function askRemove(r) {
    const ok = await P.confirm({ title: 'Antwoord verwijderen?', text: 'Het antwoord van ' + S.stamp(r.at) + ' wordt definitief verwijderd.', okLabel: 'Verwijderen', danger: true });
    if (ok) removeResponse(r);
  }
  const SOURCES = { app: 'ingevuld in Pillar', kiosk: 'ingevuld in kioskmodus', bestand: 'uit een antwoordbestand', mail: 'geplakt uit een e-mail', import: 'geïmporteerd' };

  function singleView(list) {
    singleAt = P.clamp(singleAt, 0, list.length - 1);
    const r = list[singleAt];
    const step = (d) => {
      singleAt += d;
      renderResults();
    };
    const sc = data.settings.quiz ? S.score(data, r.answers) : null;
    const pager = el('div', { class: 'fm-pager' },
      el('button', { type: 'button', class: 'tb-btn', title: 'Vorig antwoord', 'aria-label': 'Vorig antwoord', disabled: singleAt === 0, html: P.icon('chevronLeft'), onclick: () => step(-1) }),
      el('span', { id: 'single-pos', text: 'Antwoord ' + (singleAt + 1) + ' van ' + list.length }),
      el('button', { type: 'button', class: 'tb-btn', title: 'Volgend antwoord', 'aria-label': 'Volgend antwoord', disabled: singleAt >= list.length - 1, html: P.icon('chevronRight'), onclick: () => step(1) }),
      el('span', { class: 'spacer' }),
      el('span', { class: 'fm-when', text: S.stamp(r.at) + (SOURCES[r.source] ? ' · ' + SOURCES[r.source] : '') }),
      el('button', { type: 'button', class: 'btn', html: P.icon('trash'), onclick: () => askRemove(r) }, 'Verwijderen'));
    const card = el('article', { class: 'fm-card fm-single' });
    if (sc && sc.max) card.append(el('p', { class: 'fm-single-score', text: 'Score: ' + sc.points + ' van ' + plural(sc.max, 'punt', 'punten') }));
    const dl = el('dl');
    for (const it of data.items) {
      if (it.type === 'section') dl.append(el('dt', { class: 'sec', text: titleOf(it) }));
      if (!S.isQuestion(it)) continue;
      const v = r.answers[it.id];
      const mark = sc && sc.items[it.id] ? (sc.items[it.id].ok ? ' ok' : ' bad') : '';
      dl.append(el('dt', { text: titleOf(it) }),
        el('dd', { class: (S.isEmpty(v) ? 'none' : '') + mark, text: S.isEmpty(v) ? 'Niet beantwoord' : S.formatAnswer(it, v) },
          mark === ' bad' ? el('small', { text: 'Juist: ' + S.correctText(it) }) : null));
    }
    card.append(dl);
    return [pager, card];
  }

  function tableView(list) {
    const rows = S.toRows(data, list);
    const table = el('table', { class: 'fm-table' });
    table.append(el('thead', null, el('tr', null, rows[0].map((h) => el('th', { text: h, title: h })), el('th', { class: 'act' }))));
    const body = el('tbody');
    list.forEach((r, i) => {
      body.append(el('tr', null, rows[i + 1].map((v) => el('td', { class: typeof v === 'number' ? 'num' : '', text: typeof v === 'number' ? S.nlNum(v) : v, title: typeof v === 'number' ? '' : v })),
        el('td', { class: 'act' }, el('button', { type: 'button', class: 'fm-x', title: 'Antwoord verwijderen', 'aria-label': 'Antwoord verwijderen', html: P.icon('trash'), onclick: () => askRemove(r) }))));
    });
    table.append(body);
    return [el('div', { class: 'fm-card fm-tablewrap' }, table)];
  }

  function renderResults() {
    results.textContent = '';
    const all = data.responses;
    const list = shown();
    const fItem = filter && itemById(filter.q);
    if (filter && !fItem) filter = null;
    $('lbl-filter').textContent = filter ? 'Filter: ' + short(filter.value === '' ? 'niet beantwoord' : String(filter.value), 22) : 'Filter';
    $('btn-filter').classList.toggle('on', !!filter);
    document.querySelectorAll('.fm-seg button').forEach((b) => b.classList.toggle('on', b.dataset.sub === sub));

    const head = el('div', { class: 'fm-res-head' },
      el('div', { class: 'fm-res-count' }, el('strong', { id: 'res-count', text: String(list.length) }),
        el('span', { text: (list.length === 1 ? 'antwoord' : 'antwoorden') + (filter ? ' van de ' + all.length + ' (gefilterd)' : '') })));
    if (all.length) head.append(el('span', { class: 'fm-when', text: 'Laatste antwoord: ' + S.stamp(all[all.length - 1].at) }));
    if (filter) {
      head.append(el('button', { type: 'button', class: 'fm-chip on', html: P.icon('x'), onclick: () => {
        filter = null;
        renderResults();
      } }, '“' + short(titleOf(fItem), 40) + '” ' + (filter.value === '' ? 'is niet beantwoord' : 'is “' + short(String(filter.value), 30) + '”')));
    }
    results.append(head);

    if (!all.length) {
      results.append(el('div', { class: 'fm-card fm-empty-res' },
        el('strong', { text: 'Nog geen antwoorden' }),
        el('p', { text: 'Pillar werkt zonder server. Antwoorden komen binnen op een van deze manieren:' }),
        el('ol', null,
          el('li', null, el('b', { text: 'Invulbestand delen. ' }), 'Exporteer het formulier als één HTML-bestand en stuur dat rond. Wie het invult, stuurt een antwoordbestand terug, dat je hier importeert.'),
          el('li', null, el('b', { text: 'Op dit apparaat. ' }), 'Vul het formulier zelf in bij Invullen, of zet het in kioskmodus neer voor bezoekers.')),
        el('div', { class: 'fm-row' },
          el('button', { type: 'button', class: 'btn primary', html: P.icon('send'), onclick: share }, 'Formulier delen…'),
          el('button', { type: 'button', class: 'btn', html: P.icon('upload'), onclick: importFiles }, 'Antwoorden importeren…'),
          el('button', { type: 'button', class: 'btn', html: P.icon('form'), onclick: () => setView('fill') }, 'Zelf invullen'))));
      return;
    }
    if (!list.length) {
      results.append(el('div', { class: 'fm-empty' }, el('strong', { text: 'Geen antwoorden met dit filter' }), 'Wis het filter om alle antwoorden te zien.'));
      return;
    }
    const nodes = sub === 'single' ? singleView(list) : sub === 'table' ? tableView(list) : summaryNodes(list);
    results.classList.toggle('full', sub === 'table');
    results.append(...nodes);
  }

  async function openFilter() {
    const qs = questions();
    if (!qs.length) return;
    const qSel = el('select', null, qs.map((it) => el('option', { value: it.id, text: short(titleOf(it), 70), selected: filter && filter.q === it.id })));
    const vSel = el('select');
    const fill = () => {
      const it = itemById(qSel.value);
      vSel.textContent = '';
      for (const v of S.filterValues(it, data.responses)) vSel.append(el('option', { value: v, text: short(v, 70), selected: filter && filter.q === it.id && filter.value === v }));
      vSel.append(el('option', { value: '', text: '(niet beantwoord)', selected: filter && filter.q === it.id && filter.value === '' }));
    };
    qSel.addEventListener('change', fill);
    fill();
    const res = await P.dialog({
      title: 'Antwoorden filteren',
      content: el('div', null, el('p', { text: 'Toon alleen de inzendingen met een bepaald antwoord op één vraag. Het filter geldt voor de samenvatting, de losse antwoorden en de tabel.' }),
        el('label', { text: 'Vraag' }), qSel, el('label', { text: 'Antwoord' }), vSel),
      buttons: [{ label: 'Filter wissen', left: true, value: 'clear' }, { label: 'Annuleren', value: null }, { label: 'Filteren', primary: true, value: 'ok' }],
    });
    if (!res) return;
    filter = res === 'clear' ? null : { q: qSel.value, value: vSel.value };
    singleAt = 0;
    renderResults();
  }

  /* ---------- Antwoorden importeren ---------- */
  function pickFiles(accept) {
    return new Promise((resolve) => {
      const input = el('input', { type: 'file', accept, multiple: true, style: { display: 'none' } });
      input.addEventListener('change', () => {
        resolve([...input.files]);
        input.remove();
      });
      input.addEventListener('cancel', () => {
        resolve([]);
        input.remove();
      });
      document.body.append(input);
      input.click();
    });
  }
  function takeIn(parsed, source) {
    const res = S.merge(data, parsed, source);
    if (res.added) {
      touch();
      updateChrome();
    }
    if (view === 'results') renderResults();
    P.toast(S.mergeSummary(res), 6000);
    return res;
  }
  async function readFiles(files) {
    const parsed = [];
    for (const f of files) {
      let found = [];
      try {
        if (f.size < 5e6) found = S.extractResponses(await f.text());
      } catch (e) { /* onleesbaar bestand telt als ongeldig */ }
      if (found.length) parsed.push(...found);
      else parsed.push(null);
    }
    return takeIn(parsed, 'bestand');
  }
  async function importFiles() {
    const files = await pickFiles('.pillarantwoord,.json,.txt,.eml');
    if (files.length) readFiles(files);
  }
  async function pasteResponses() {
    const box = el('textarea', { rows: '9', placeholder: 'Plak hier de e-mail (of meerdere e-mails onder elkaar) met het antwoord…', 'aria-label': 'Geplakte tekst' });
    const ok = await P.dialog({
      title: 'Antwoorden plakken uit e-mail',
      wide: true,
      content: el('div', null, el('p', { text: 'Wie het invulbestand gebruikt, kan het antwoord ook e-mailen of kopiëren. Plak het hele bericht hieronder; Pillar zoekt zelf het antwoord erin op.' }), box),
      buttons: [{ label: 'Annuleren', value: false }, { label: 'Toevoegen', primary: true, value: true }],
    });
    if (!ok) return;
    const found = S.extractResponses(box.value);
    if (!found.length) return P.toast('In deze tekst staat geen antwoord dat Pillar kan lezen.', 5000);
    takeIn(found, 'mail');
  }
  /* Antwoordbestanden mogen ook op het venster worden gesleept. */
  const hasFiles = (e) => !dragId && e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  window.addEventListener('dragover', (e) => hasFiles(e) && e.preventDefault());
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer.files.length) readFiles([...e.dataTransfer.files]);
  });

  async function clearResponses() {
    if (!data.responses.length) return;
    const ok = await P.confirm({
      title: 'Alle antwoorden verwijderen?', okLabel: 'Alles verwijderen', danger: true,
      text: 'Alle ' + data.responses.length + ' antwoorden worden definitief verwijderd. Het formulier zelf blijft staan. Exporteer ze eerst als CSV als je ze wilt bewaren.',
    });
    if (!ok) return;
    data.responses = [];
    filter = null;
    touch();
    updateChrome();
    renderView();
  }

  /* ---------- Exporteren en delen ---------- */
  const fileBase = () => P.safeName(doc.title);
  function exportHtml() {
    if (!questions().length) return P.toast('Voeg eerst een vraag toe.');
    P.download(fileBase() + ' (invulbestand).html', S.standaloneHtml(data), 'text/html;charset=utf-8');
  }
  function exportCsv() {
    const list = shown();
    if (!list.length) return P.toast('Er zijn geen antwoorden om te exporteren.');
    P.download(fileBase() + ' antwoorden.csv', '\uFEFF' + S.toCSV(S.toRows(data, list)), 'text/csv;charset=utf-8');
  }
  async function share() {
    const email = el('input', { type: 'email', value: data.settings.email, placeholder: 'jij@voorbeeld.nl' });
    const go = await P.dialog({
      title: 'Formulier delen',
      wide: true,
      content: el('div', { class: 'fm-share' },
        el('p', { text: 'Pillar heeft geen server en geen account. Je deelt het formulier daarom als één bestand:' }),
        el('ol', null,
          el('li', null, el('b', { text: 'Bewaar het invulbestand ' }), '(.html) en stuur het rond per e-mail of chat, of zet het op een usb-stick of gedeelde map.'),
          el('li', null, el('b', { text: 'De invuller opent het ' }), 'in een willekeurige browser, vult het in en bewaart een antwoordbestand (.pillarantwoord) of e-mailt het antwoord.'),
          el('li', null, el('b', { text: 'Jij importeert ' }), 'de antwoordbestanden bij Antwoorden, of plakt de e-mail erin.')),
        el('label', { text: 'E-mailadres waar antwoorden heen mogen (optioneel)' }), email,
        data.settings.quiz && data.settings.showScore ? el('p', { class: 'fm-hint', text: 'Let op: omdat invullers hun score meteen zien, staan de juiste antwoorden in het invulbestand.' }) : null),
      buttons: [{ label: 'Annuleren', value: false }, { label: 'Invulbestand ' + (P.desktop ? 'opslaan…' : 'downloaden'), primary: true, value: true }],
    });
    if (!go) return;
    if (email.value.trim() !== data.settings.email) {
      data.settings.email = email.value.trim();
      changed();
    }
    exportHtml();
  }

  /* ---------- Afdrukken ----------
     Het afdrukgebied wordt gevuld vlak voor het afdrukken: een leeg formulier om op papier in te vullen,
     of de samenvatting van de antwoorden. */
  let printMode = null;
  function paperForm() {
    const out = [el('h1', { text: data.heading || doc.title }), data.intro ? el('p', { class: 'pp-intro', text: data.intro }) : null];
    let n = 0;
    const box = (cls, label) => el('div', { class: 'pp-opt' }, el('span', { class: 'pp-box ' + cls }), label);
    for (const it of data.items) {
      if (it.type === 'section') {
        out.push(el('h2', { text: titleOf(it) }), it.help ? el('p', { text: it.help }) : null, it.when ? el('p', { class: 'pp-cond', text: whenText(it) }) : null);
        continue;
      }
      if (it.type === 'note') {
        out.push(el('div', { class: 'pp-q' }, it.title ? el('h3', { text: it.title }) : null, it.help ? el('p', { text: it.help }) : null, it.image ? el('img', { src: it.image, alt: '' }) : null));
        continue;
      }
      const block = el('div', { class: 'pp-q' }, el('h3', { text: ++n + '. ' + titleOf(it) + (it.required ? ' *' : '') }),
        it.help ? el('p', { class: 'pp-help', text: it.help }) : null, it.when ? el('p', { class: 'pp-cond', text: whenText(it) + '.' }) : null);
      switch (it.type) {
        case 'long': block.append(el('div', { class: 'pp-line' }), el('div', { class: 'pp-line' }), el('div', { class: 'pp-line' }), el('div', { class: 'pp-line' })); break;
        case 'single': case 'yesno': case 'dropdown':
          block.append(...S.optionsOf(it).map((o) => box('round', o)));
          if (it.other) block.append(box('round', 'Anders: ____________________'));
          break;
        case 'multi':
          block.append(...it.options.map((o) => box('', o)));
          if (it.other) block.append(box('', 'Anders: ____________________'));
          break;
        case 'rank': {
          /* In een quiz is de volgorde van de opties het juiste antwoord: zet ze op papier op alfabet. */
          const opts = data.settings.quiz && it.correct === true ? it.options.slice().sort((x, y) => x.localeCompare(y, 'nl')) : it.options;
          block.append(el('p', { class: 'pp-help', text: 'Zet een cijfer in elk vakje: 1 komt eerst.' }), ...opts.map((o) => box('', o)));
          break;
        }
        case 'scale': {
          const row = el('div', { class: 'pp-scale' }, it.minLabel ? el('span', { text: it.minLabel }) : null);
          for (let v = it.min; v <= it.max; v++) row.append(el('span', { class: 'pp-step' }, el('span', { class: 'pp-box round' }), String(v)));
          if (it.maxLabel) row.append(el('span', { text: it.maxLabel }));
          block.append(row);
          break;
        }
        case 'stars': block.append(el('div', { class: 'pp-stars', text: '☆'.repeat(it.max) })); break;
        case 'grid': {
          const t = el('table', { class: 'pp-grid' }, el('tr', null, el('th'), it.cols.map((c) => el('th', { text: c }))));
          for (const r of it.rows) t.append(el('tr', null, el('th', { text: r }), it.cols.map(() => el('td', null, el('span', { class: 'pp-box round' })))));
          block.append(t);
          break;
        }
        default: block.append(el('div', { class: 'pp-line' + (['number', 'date', 'time'].includes(it.type) ? ' short' : '') }));
      }
      out.push(block);
    }
    return out;
  }
  function preparePrint(mode) {
    const area = $('print-area');
    const m = mode || printMode || (view === 'results' && data.responses.length ? 'summary' : 'paper');
    area.textContent = '';
    area.className = 'fm-print ' + m;
    if (m === 'summary') {
      const list = shown();
      area.append(el('h1', { text: (data.heading || doc.title) + ' — antwoorden' }),
        el('p', { class: 'pp-intro', text: plural(list.length, 'antwoord', 'antwoorden') + (filter ? ' (gefilterd)' : '') + ' · afgedrukt op ' + S.stamp(Date.now()) }),
        ...summaryNodes(list));
    } else {
      area.append(...paperForm().filter(Boolean));
    }
  }
  window.addEventListener('beforeprint', () => preparePrint());
  window.addEventListener('afterprint', () => (printMode = null));
  function print(mode) {
    printMode = mode;
    preparePrint(mode);
    window.print();
  }

  /* ---------- Weergaven ---------- */
  function setView(v) {
    view = v;
    renderView();
  }
  function renderView() {
    for (const v of ['build', 'fill', 'results']) {
      $('view-' + v).hidden = v !== view;
      $('tools-' + v).hidden = v !== view;
    }
    document.querySelectorAll('.fm-tab').forEach((b) => {
      b.classList.toggle('on', b.dataset.view === view);
      b.setAttribute('aria-selected', String(b.dataset.view === view));
    });
    if (view === 'build') renderBuild();
    else if (view === 'fill') renderFill();
    else renderResults();
    updateChrome();
  }

  document.querySelectorAll('.fm-tab').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  document.querySelectorAll('.fm-seg button').forEach((b) => b.addEventListener('click', () => {
    sub = b.dataset.sub;
    renderResults();
  }));
  $('btn-undo').addEventListener('click', undo);
  $('btn-redo').addEventListener('click', redo);
  P.attachMenu($('btn-add'), () => typeMenu());
  $('btn-section').addEventListener('click', () => addItem('section'));
  $('btn-note').addEventListener('click', () => addItem('note'));
  $('btn-settings').addEventListener('click', openSettings);
  $('btn-restart').addEventListener('click', () => renderFill(true));
  $('btn-kiosk').addEventListener('click', openKiosk);
  $('btn-kiosk-close').addEventListener('click', closeKiosk);
  $('btn-filter').addEventListener('click', openFilter);
  $('btn-import').addEventListener('click', importFiles);
  $('btn-paste').addEventListener('click', pasteResponses);
  $('btn-csv').addEventListener('click', exportCsv);
  /* Klikken naast de kaarten maakt de keuze ongedaan. */
  $('view-build').addEventListener('mousedown', (e) => {
    if (e.target === $('view-build') || e.target === build) {
      if (sel) {
        sel = null;
        renderBuild();
      }
    }
  });

  document.addEventListener('keydown', (e) => {
    const dialogOpen = !!document.querySelector('dialog[open]');
    if (e.key === 'Escape' && !$('kiosk').hidden) return closeKiosk();
    if (e.altKey && !e.ctrlKey && !e.metaKey && view === 'build' && sel && !dialogOpen && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      return shiftItem(sel, e.key === 'ArrowUp' ? -1 : 1);
    }
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 's') {
      e.preventDefault();
      common.save(e.shiftKey);
    } else if ((k === 'z' || k === 'y') && view === 'build' && !dialogOpen && !e.target.closest('input, textarea, select')) {
      e.preventDefault();
      if (k === 'y' || e.shiftKey) redo();
      else undo();
    }
  });

  /* ---------- Bestand ---------- */
  const common = P.fileMenuCommon(doc, () => {
    touch.flush();
    doc.data = data;
  });
  const verb = P.exportVerb.toLowerCase();
  const pdfItem = (label, mode) => common.pdf && {
    label, icon: 'download',
    action: () => {
      preparePrint(mode);
      common.pdf.action();
    },
  };

  P.mountAppBar({
    type: 'forms', doc, onTitle: touch, file: common,
    menus: [
      {
        label: 'Bestand',
        items: () => [
          common.newDoc,
          common.openPillar,
          '-',
          common.savePillar,
          common.saveAs,
          { label: 'Invulbestand ' + verb + ' (.html)', icon: 'send', action: exportHtml },
          { label: 'Antwoorden ' + verb + ' als CSV (.csv)', icon: 'download', disabled: !data.responses.length, action: exportCsv },
          pdfItem('Leeg formulier exporteren als pdf…', 'paper'),
          data.responses.length ? pdfItem('Samenvatting exporteren als pdf…', 'summary') : null,
          '-',
          { label: 'Leeg formulier afdrukken', icon: 'print', kbd: 'Ctrl+P', action: () => print('paper') },
          { label: 'Samenvatting van de antwoorden afdrukken', icon: 'print', disabled: !data.responses.length, action: () => print('summary') },
          common.reveal,
          '-',
          common.toHub,
        ],
      },
      {
        label: 'Bewerken',
        items: () => [
          { label: 'Ongedaan maken', icon: 'undo', kbd: 'Ctrl+Z', disabled: !undoStack.length, action: undo },
          { label: 'Opnieuw', icon: 'redo', kbd: 'Ctrl+Y', disabled: !redoStack.length, action: redo },
          '-',
          { label: 'Onderdeel dupliceren', icon: 'copy', disabled: !sel, action: () => duplicateItem(sel) },
          { label: 'Onderdeel omhoog', icon: 'arrowUp', kbd: 'Alt+↑', disabled: !sel, action: () => shiftItem(sel, -1) },
          { label: 'Onderdeel omlaag', icon: 'arrowDown', kbd: 'Alt+↓', disabled: !sel, action: () => shiftItem(sel, 1) },
          { label: 'Onderdeel verwijderen', icon: 'trash', danger: true, disabled: !sel, action: () => removeItem(sel) },
        ],
      },
      {
        label: 'Invoegen',
        items: () => {
          if (view !== 'build') setView('build');
          return typeMenu();
        },
      },
      {
        label: 'Formulier',
        items: () => [
          { label: 'Instellingen…', icon: 'settings', action: openSettings },
          { label: data.settings.quiz ? 'Quizmodus uitzetten' : 'Quizmodus aanzetten', icon: 'tick', action: () => {
            data.settings.quiz = !data.settings.quiz;
            changed();
            renderView();
          } },
          '-',
          { label: 'Invullen', icon: 'form', action: () => setView('fill') },
          { label: 'Kioskmodus', icon: 'play', action: openKiosk },
          { label: 'Delen…', icon: 'send', action: share },
        ],
      },
      {
        label: 'Antwoorden',
        items: () => [
          { label: 'Antwoorden bekijken', icon: 'chart', action: () => setView('results') },
          '-',
          { label: 'Antwoordbestanden importeren…', icon: 'upload', action: importFiles },
          { label: 'Plakken uit e-mail…', icon: 'mail', action: pasteResponses },
          { label: 'Filteren…', icon: 'filter', disabled: !data.responses.length, action: () => {
            setView('results');
            openFilter();
          } },
          '-',
          { label: 'Alle antwoorden verwijderen…', icon: 'trash', danger: true, disabled: !data.responses.length, action: clearResponses },
        ],
      },
    ],
    actions: [{ label: 'Delen', icon: 'send', primary: true, title: 'Het formulier als invulbestand naar anderen sturen', onClick: share }],
  });

  /* ---------- Start ---------- */
  P.hydrateIcons();
  /* Geopend via een antwoordbestand: toon meteen de antwoorden, met de melding wat er is toegevoegd. */
  if (new URLSearchParams(location.search).get('tab') === 'antwoorden') {
    history.replaceState(null, '', location.pathname + '?id=' + doc.id);
    setView('results');
  } else renderView();
  P.showFlash();
  P.showStatus(doc, 'Nieuw formulier');
})();
