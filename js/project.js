/* Pillar Project — planning met takenlijst, Gantt-diagram, bord, middelen en kalender */
(function () {
  'use strict';
  const P = Pillar;
  const S = PillarSchedule;
  const C = PillarCalendar;
  const el = P.el;
  const $ = (id) => document.getElementById(id);

  P.addIcons({
    diamond: 'M12 3.5l8.5 8.5-8.5 8.5L3.5 12z',
    unlink: 'M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1M4 4l16 16',
    board: 'M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v11h-4z',
    warn: 'M12 4l9 16H3zM12 10v4.5M12 17.5h.01',
  });

  const ROW = 32;
  const HEAD = 44;
  const PPD = { day: 30, week: 12, month: 3.6, quarter: 1.3 };
  const ZOOMS = ['day', 'week', 'month', 'quarter'];
  const ZOOM_NAMES = { day: 'Dagen', week: 'Weken', month: 'Maanden', quarter: 'Kwartalen' };
  const VIEWS = { gantt: 'Gantt', board: 'Bord', load: 'Middelen', calendar: 'Kalender' };
  const MONTHS = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  const MONTHS_LONG = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const WD = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];
  const WD_LONG = ['Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag', 'Zondag'];
  /* Kleuren van het diagram staan als vaste waarden in de tekening, zodat een export er hetzelfde uitziet. */
  const K = {
    bar: '#f2bd92', done: '#cc5a14', line: '#b04c0f', crit: '#f1a7b8', critDone: '#c8325e', critLine: '#a52549',
    sum: '#3b3a44', base: '#bcb9c6', arrow: '#8a8794', grid: '#efece5', strong: '#dcd8cd', off: '#f6f4ef',
    today: '#2470c9', text: '#55535e', ink: '#1d1c22', soft: '#fbe9dc', head: '#fdfcfa',
  };
  const FONT = '"Segoe UI", Inter, system-ui, Arial, sans-serif';

  const fmt = (s) => Number(s.slice(8)) + ' ' + MONTHS[Number(s.slice(5, 7)) - 1] + ' ' + s.slice(0, 4);
  const fmtShort = (s) => Number(s.slice(8)) + ' ' + MONTHS[Number(s.slice(5, 7)) - 1];
  const fmtLong = (s) => WD[S.weekdayOf(S.toDay(s))] + ' ' + fmt(s);
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const days = (n) => plural(n, 'dag', 'dagen');
  const holidays = (year) => C.holidaysNL(year);
  const initials = (name) => String(name).trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || '?';

  /* ---------- Sjablonen ---------- */
  const T = (k, n, l, d, after, r, p) => ({ k, n, l, d, after, r, p });
  function build(zoom, resNames, rows) {
    const resources = resNames.map(([name, role]) => ({ id: P.uid(), name, role: role || '', cap: 100 }));
    const ids = {};
    const tasks = rows.map((r) => {
      const t = { id: P.uid(), name: r.n, level: r.l || 0, dur: r.d == null ? 1 : r.d, pct: r.p || 0, pred: [], res: (r.r || []).map((i) => resources[i].id), note: '' };
      ids[r.k] = t.id;
      return t;
    });
    rows.forEach((r, i) => {
      for (const p of r.after || []) {
        const [key, type, lag] = Array.isArray(p) ? p : [p];
        tasks[i].pred.push({ id: ids[key], type: type || 'FS', lag: lag || 0 });
      }
    });
    return { start: C.today(), calendar: { days: [true, true, true, true, true, false, false], holidays: true, off: [] }, resources, tasks, baseline: null, view: 'gantt', zoom };
  }
  const templates = {
    blank: {
      title: 'Naamloos project',
      data: () => build('day', [], []),
    },
    verhuizing: {
      title: 'Verhuizing',
      data: () => build('day', [['Wij'], ['Familie en vrienden'], ['Vloerenlegger', 'Vakman'], ['Verhuizer', 'Bedrijf']], [
        T('voor', 'Voorbereiding', 0),
        T('datum', 'Verhuisdatum vastleggen', 1, 1, [], [0], 100),
        T('opzeg', 'Huur opzeggen', 1, 1, ['datum'], [0], 100),
        T('bus', 'Verhuisbus of verhuizer regelen', 1, 2, ['datum'], [0], 50),
        T('adres', 'Adreswijzigingen doorgeven', 1, 3, ['opzeg'], [0]),
        T('nieuw', 'Nieuwe woning', 0),
        T('sleutel', 'Sleuteloverdracht', 1, 0, [['datum', 'FS', 4]], [0]),
        T('schilder', 'Schilderen', 1, 4, ['sleutel'], [0, 1]),
        T('vloer', 'Vloer leggen', 1, 3, ['schilder'], [2]),
        T('nuts', 'Internet en energie aansluiten', 1, 1, ['sleutel'], [0]),
        T('pak', 'Inpakken', 0),
        T('dozen', 'Dozen en inpakmateriaal halen', 1, 1, ['datum'], [0]),
        T('zolder', 'Zolder en berging uitzoeken', 1, 3, ['dozen'], [0]),
        T('kamers', 'Kamers inpakken', 1, 5, ['zolder'], [0, 1]),
        T('dag', 'Verhuisdag', 0, 1, ['vloer', 'kamers', 'bus'], [0, 1, 3]),
        T('uit', 'Uitpakken en inrichten', 0, 5, ['dag'], [0]),
        T('schoon', 'Oude woning schoonmaken', 0, 2, ['dag'], [0, 1]),
        T('oplever', 'Oude woning opleveren', 0, 0, ['schoon'], [0]),
      ]),
    },
    lancering: {
      title: 'Productlancering',
      data: () => build('week', [['Productteam', 'Product'], ['Marketing', 'Marketing'], ['Sales', 'Verkoop'], ['Support', 'Klantenservice']], [
        T('ond', 'Onderzoek', 0),
        T('klant', 'Klantinterviews', 1, 5, [], [0], 100),
        T('conc', 'Concurrentieanalyse', 1, 3, [], [1], 100),
        T('pos', 'Positionering en prijs bepalen', 1, 3, ['klant', 'conc'], [0, 1], 60),
        T('prod', 'Product', 0),
        T('beta', 'Bètaversie afronden', 1, 10, ['klant'], [0], 40),
        T('test', 'Testen met bètagebruikers', 1, 5, ['beta'], [0, 3]),
        T('fix', 'Laatste verbeteringen', 1, 4, ['test'], [0]),
        T('klaar', 'Product gereed', 1, 0, ['fix']),
        T('mkt', 'Marketing en verkoop', 0),
        T('web', 'Productpagina en teksten', 1, 5, ['pos'], [1]),
        T('video', 'Demovideo opnemen', 1, 4, ['beta'], [1]),
        T('pers', 'Persbericht en nieuwsbrief', 1, 3, ['web'], [1]),
        T('sales', 'Verkoopteam trainen', 1, 2, ['pos', 'beta'], [2]),
        T('help', 'Helpartikelen schrijven', 1, 4, [['test', 'SS', 0]], [3]),
        T('lanc', 'Lancering', 0),
        T('go', 'Go/no-go-besluit', 1, 0, ['klaar', 'pers', 'sales', 'help', 'video']),
        T('live', 'Lanceerdag', 1, 1, [['go', 'FS', 1]], [0, 1]),
        T('eval', 'Evaluatie na twee weken', 1, 1, [['live', 'FS', 10]], [0, 1, 2]),
      ]),
    },
    verbouwing: {
      title: 'Verbouwing',
      data: () => build('week', [['Opdrachtgever'], ['Architect', 'Ontwerp'], ['Aannemer', 'Bouw'], ['Installateur', 'Installaties'], ['Stukadoor', 'Afwerking'], ['Schilder', 'Afwerking']], [
        T('fase1', 'Ontwerp en vergunning', 0),
        T('wens', 'Wensen en budget vastleggen', 1, 2, [], [0], 100),
        T('ontw', 'Ontwerp laten maken', 1, 10, ['wens'], [1], 60),
        T('off', 'Offertes aanvragen en vergelijken', 1, 8, ['ontw'], [0]),
        T('verg', 'Vergunning aanvragen', 1, 20, ['ontw'], [1]),
        T('start', 'Start bouw', 1, 0, ['off', 'verg']),
        T('fase2', 'Sloop en ruwbouw', 0),
        T('sloop', 'Slopen en afvoeren', 1, 3, ['start'], [2]),
        T('fund', 'Fundering en vloer', 1, 5, ['sloop'], [2]),
        T('muur', 'Muren en dak', 1, 10, ['fund'], [2]),
        T('koz', 'Kozijnen plaatsen', 1, 3, ['muur'], [2]),
        T('dicht', 'Wind- en waterdicht', 1, 0, ['koz']),
        T('fase3', 'Installaties', 0),
        T('elek', 'Elektra aanleggen', 1, 4, ['dicht'], [3]),
        T('water', 'Water en afvoer', 1, 3, ['dicht'], [3]),
        T('cv', 'Verwarming', 1, 3, ['water'], [3]),
        T('fase4', 'Afwerking', 0),
        T('stuc', 'Stucwerk', 1, 4, ['elek', 'cv'], [4]),
        T('keuken', 'Keuken plaatsen', 1, 3, ['stuc'], [2]),
        T('schil', 'Schilderwerk', 1, 5, [['stuc', 'FS', 5]], [5]),
        T('vloer', 'Vloeren leggen', 1, 3, ['schil', 'keuken'], [2]),
        T('punten', 'Opleverpunten nalopen', 0, 1, ['vloer'], [0, 2]),
        T('klaar', 'Oplevering', 0, 0, ['punten']),
      ]),
    },
  };

  /* ---------- Project laden ---------- */
  const doc = P.openDoc('project', templates);
  if (!doc) return;
  const env = { uid: P.uid, today: C.today() };
  let data = (doc.data = S.normalize(doc.data, env));
  let sched = null;
  let rows = []; /* de taken die nu in beeld zijn (zonder wat onder een ingeklapte taak valt) */
  let sel = { id: null, col: null }; /* gekozen taak; col is leeg als de hele rij is gekozen */
  const extra = new Set(); /* extra gekozen rijen (Ctrl of Shift met klikken) */
  let edit = null; /* de cel die wordt bewerkt: { id, key, input } */
  let geo = null; /* maten van het diagram zoals het nu getekend is */
  let calMonth = null;
  let fresh = null; /* de taak die net is toegevoegd en nog geen naam heeft */

  const list = $('list');
  const grid = $('grid');
  const chart = $('chart');
  const scale = $('scale');
  const bars = $('bars');
  const touch = P.autosave(doc, () => data);

  const COLS = [
    { key: 'name', label: 'Taak', w: 250 },
    { key: 'dur', label: 'Duur', w: 78, cls: 'r' },
    { key: 'start', label: 'Begin', w: 100 },
    { key: 'end', label: 'Einde', w: 100 },
    { key: 'pct', label: 'Gereed', w: 88, cls: 'r' },
    { key: 'pred', label: 'Voorgangers', w: 108 },
    { key: 'res', label: 'Toegewezen aan', w: 160 },
    { key: 'note', label: 'Notitie', w: 200 },
  ];
  const colIndex = (key) => COLS.findIndex((c) => c.key === key);

  const taskById = (id) => data.tasks.find((t) => t.id === id) || null;
  const indexOf = (id) => data.tasks.findIndex((t) => t.id === id);
  const resName = (id) => (data.resources.find((r) => r.id === id) || {}).name || '';
  const resNames = (t) => (t.res || []).map(resName).filter(Boolean);
  const nameOf = (t) => t.name || 'Naamloze taak';
  const plan = () => {
    sched = S.schedule(data, { holidays });
  };

  /* ---------- Ongedaan maken ---------- */
  const undoStack = [];
  const redoStack = [];
  const UI_KEYS = ['view', 'zoom', 'critical', 'showBaseline', 'split'];
  function pushUndo(snap) {
    redoStack.length = 0;
    undoStack.push(snap);
    if (undoStack.length > 60) undoStack.shift();
  }
  const mark = () => pushUndo(JSON.stringify(data));
  function restore(from, to) {
    if (edit) endEdit(false);
    if (!from.length) return P.toast(from === undoStack ? 'Er is niets om ongedaan te maken.' : 'Er is niets om opnieuw te doen.');
    to.push(JSON.stringify(data));
    const ui = data;
    data = doc.data = JSON.parse(from.pop());
    for (const k of UI_KEYS) {
      if (ui[k] === undefined) delete data[k];
      else data[k] = ui[k];
    }
    touch();
    render();
  }
  const undo = () => restore(undoStack, redoStack);
  const redo = () => restore(redoStack, undoStack);

  /* Voert een wijziging door: eerst de oude stand bewaren, daarna opnieuw plannen en tekenen. */
  function change(fn) {
    mark();
    fn();
    touch();
    render();
  }
  /* Als change, maar draait de wijziging terug als de planning er een fout bij krijgt (kringverwijzing). */
  function guarded(fn) {
    const snap = JSON.stringify(data);
    const before = sched.errors.length;
    fn();
    plan();
    if (sched.errors.length > before) {
      const e = sched.errors[sched.errors.length - 1];
      const a = taskById(e.task);
      const b = taskById(e.pred);
      data = doc.data = JSON.parse(snap);
      render();
      P.toast(e.reason === 'family'
        ? 'Dat kan niet: een taak kan niet gekoppeld zijn aan de samenvattingstaak waar ze zelf onder valt.'
        : 'Dat kan niet: “' + nameOf(a) + '” en “' + nameOf(b) + '” zouden dan op elkaar wachten.', 6000);
      return false;
    }
    pushUndo(snap);
    touch();
    render();
    return true;
  }

  /* ---------- Keuze ---------- */
  function selIds() {
    const ids = new Set(extra);
    if (sel.id) ids.add(sel.id);
    return data.tasks.filter((t) => ids.has(t.id)).map((t) => t.id);
  }
  function select(id, col, opts) {
    if (edit) endEdit(true);
    if (opts && opts.toggle && id) {
      if (sel.id && sel.id !== id) extra.add(sel.id);
      if (extra.has(id)) {
        extra.delete(id);
        id = sel.id === id ? [...extra].pop() || null : sel.id;
        if (id) extra.delete(id);
      }
    } else if (opts && opts.range && sel.id && id) {
      const a = rows.findIndex((t) => t.id === sel.id);
      const b = rows.findIndex((t) => t.id === id);
      extra.clear();
      if (a >= 0 && b >= 0) for (let i = Math.min(a, b); i <= Math.max(a, b); i++) extra.add(rows[i].id);
      extra.delete(id);
    } else extra.clear();
    sel = { id: id || null, col: id ? col || null : null };
    paintSel();
    updateToolbar();
  }

  /* ---------- Het raster ---------- */
  function visible() {
    const out = [];
    let hide = -1;
    for (const t of data.tasks) {
      if (hide >= 0 && t.level > hide) continue;
      hide = -1;
      out.push(t);
      if (t.collapsed && sched.byId[t.id].summary) hide = t.level;
    }
    return out;
  }

  function buildHead() {
    const cg = el('colgroup', null, el('col', { style: { width: '40px' } }), COLS.map((c) => el('col', { style: { width: c.w + 'px' } })));
    const head = el('thead', null, el('tr', null, el('th', { class: 'num', text: '#' }), COLS.map((c) => el('th', { class: c.cls || '', text: c.label }))));
    grid.style.width = 40 + COLS.reduce((s, c) => s + c.w, 0) + 'px';
    grid.append(cg, head, el('tbody'));
  }

  function cellContent(t, x, key) {
    switch (key) {
      case 'name': {
        const wrap = el('div', { class: 'pj-name', style: { paddingLeft: t.level * 16 + 'px' } });
        if (x.summary) {
          wrap.append(el('button', {
            type: 'button', class: 'pj-twist' + (t.collapsed ? '' : ' open'), tabindex: '-1', 'data-twist': t.id,
            title: t.collapsed ? 'Uitklappen' : 'Inklappen', 'aria-label': t.collapsed ? 'Uitklappen' : 'Inklappen', html: P.icon('chevronRight'),
          }));
        } else wrap.append(el('span', { class: 'pj-dot', text: x.dur === 0 ? '◆' : '' }));
        wrap.append(el('span', { class: 'nm' + (t.name ? '' : ' ph'), text: t.name || 'Nieuwe taak' }));
        if (t.manual) wrap.append(el('span', { class: 'pj-flag', title: 'Handmatig gepland: deze taak schuift niet mee met haar voorgangers', html: P.icon('pin') }));
        return wrap;
      }
      case 'dur': return x.dur === 0 && !x.summary ? 'mijlpaal' : x.dur + (x.dur === 1 ? ' dag' : ' dagen');
      case 'start': return fmt(x.start);
      case 'end': return fmt(x.end);
      case 'pct': return el('div', { class: 'pj-pct' }, x.pct + '%', el('i', null, el('b', { style: { width: x.pct + '%' } })));
      case 'pred': return S.formatPreds(t.pred, data.tasks);
      case 'res': return resNames(t).join(', ');
      default: return (t.note || '').split('\n')[0];
    }
  }

  function renderGrid() {
    if (!grid.tHead) buildHead();
    const body = grid.tBodies[0];
    const frag = document.createDocumentFragment();
    const bad = new Set(sched.errors.map((e) => e.task));
    for (const t of rows) {
      const x = sched.byId[t.id];
      const problem = bad.has(t.id) || x.conflict;
      const tr = el('tr', { 'data-id': t.id, class: (x.summary ? 'summary' : '') + (x.pct >= 100 ? ' done' : '') });
      tr.append(el('td', {
        class: 'num' + (problem ? ' bad' : ''), text: problem ? '!' : String(x.index + 1),
        title: problem ? (x.conflict ? 'Deze handmatig geplande taak begint vóór haar voorganger klaar is.' : 'Een koppeling van deze taak wordt genegeerd.') : 'Klik om de taak te kiezen; dubbelklik voor de gegevens',
      }));
      for (const c of COLS) {
        let cls = c.cls || '';
        if (x.summary && (c.key === 'dur' || c.key === 'start' || c.key === 'end')) cls += ' calc';
        if (c.key === 'start' && (t.manual || t.notBefore) && !x.summary) cls += ' pin';
        if (c.key === 'start' && x.conflict) cls += ' late';
        const td = el('td', { 'data-col': c.key, class: cls.trim() || null }, cellContent(t, x, c.key));
        if (c.key === 'note' && t.note) td.title = t.note;
        if (c.key === 'start' && !x.summary) td.title = t.manual ? 'Handmatig gepland' : t.notBefore ? 'Niet eerder dan ' + fmt(t.notBefore) : '';
        tr.append(td);
      }
      frag.append(tr);
    }
    frag.append(el('tr', { class: 'addrow' }, el('td', { class: 'num' }), el('td', { colspan: String(COLS.length), html: P.icon('plus') }, 'Taak toevoegen')));
    body.replaceChildren(frag);
    paintSel();
  }

  const rowOf = (id) => grid.querySelector('tr[data-id="' + id + '"]');
  const cellOf = (id, key) => {
    const tr = rowOf(id);
    return tr ? tr.querySelector('td[data-col="' + key + '"]') : null;
  };

  function paintSel() {
    grid.querySelectorAll('.sel, .rowsel').forEach((n) => n.classList.remove('sel', 'rowsel'));
    const ids = new Set(extra);
    if (sel.id && (!sel.col || extra.size)) ids.add(sel.id);
    for (const id of ids) {
      const tr = rowOf(id);
      if (tr) tr.classList.add('rowsel');
    }
    if (sel.id && sel.col && !extra.size) {
      const td = cellOf(sel.id, sel.col);
      if (td) td.classList.add('sel');
    }
    const band = document.getElementById('pj-sel');
    if (band && geo) {
      const all = new Set(extra);
      if (sel.id) all.add(sel.id);
      let s = '';
      rows.forEach((t, i) => {
        if (all.has(t.id)) s += '<rect x="0" y="' + i * ROW + '" width="' + geo.width + '" height="' + ROW + '" fill="' + K.soft + '" opacity="0.7"/>';
      });
      band.innerHTML = s;
    }
  }

  function reveal() {
    if (!sel.id || data.view !== 'gantt') return;
    const r = rows.findIndex((t) => t.id === sel.id);
    if (r < 0) return;
    const top = r * ROW;
    const room = chart.clientHeight - HEAD;
    if (top < chart.scrollTop) chart.scrollTop = top;
    else if (top + ROW > chart.scrollTop + room) chart.scrollTop = top + ROW - room;
    list.scrollTop = chart.scrollTop;
    const td = sel.col ? cellOf(sel.id, sel.col) : null;
    if (td) {
      if (td.offsetLeft - 40 < list.scrollLeft) list.scrollLeft = td.offsetLeft - 40;
      else if (td.offsetLeft + td.offsetWidth > list.scrollLeft + list.clientWidth) list.scrollLeft = td.offsetLeft + td.offsetWidth - list.clientWidth;
    }
  }

  function moveSel(dr, dc) {
    if (!rows.length) return;
    let r = rows.findIndex((t) => t.id === sel.id);
    let c = sel.col ? colIndex(sel.col) : -1;
    if (r < 0) {
      r = 0;
      c = 0;
    } else {
      r = P.clamp(r + dr, 0, rows.length - 1);
      c = dc ? P.clamp(c + dc, 0, COLS.length - 1) : c;
    }
    select(rows[r].id, c >= 0 ? COLS[c].key : null);
    reveal();
  }

  /* ---------- Cellen bewerken ---------- */
  function startEdit(id, key, seed) {
    if (edit) endEdit(true);
    const t = taskById(id);
    const x = t && sched.byId[id];
    const td = t && cellOf(id, key);
    if (!td) return;
    sel = { id, col: key };
    extra.clear();
    paintSel();
    reveal();
    if (key === 'res') return openResMenu(id, td);
    if (x.summary && (key === 'dur' || key === 'start' || key === 'end')) {
      return P.toast('Duur en datums van een samenvattingstaak volgen uit de taken eronder.');
    }
    let input;
    if (key === 'note') {
      input = el('textarea', { class: 'cell-edit', 'aria-label': 'Notitie' });
      input.value = t.note || '';
    } else if (key === 'start' || key === 'end') {
      input = el('input', { class: 'cell-edit', type: 'date', value: x[key], 'aria-label': key === 'start' ? 'Begin' : 'Einde' });
      seed = null;
    } else {
      input = el('input', { class: 'cell-edit', type: 'text', 'aria-label': COLS[colIndex(key)].label, spellcheck: key === 'name' ? 'true' : 'false' });
      input.value = key === 'dur' ? String(t.dur) : key === 'pct' ? String(x.pct) : key === 'pred' ? S.formatPreds(t.pred, data.tasks) : t.name;
    }
    td.textContent = '';
    td.classList.add('editing');
    td.append(input);
    edit = { id, key, input };
    input.focus();
    if (seed != null) {
      input.value = seed;
      input.setSelectionRange(seed.length, seed.length);
    } else if (input.select && input.type !== 'date') input.select();
    input.addEventListener('keydown', onEditKey);
    input.addEventListener('blur', () => {
      if (edit && edit.input === input) endEdit(true);
    });
  }

  function onEditKey(e) {
    if (!edit) return;
    const { id, key } = edit;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      endEdit(false);
      list.focus({ preventScroll: true });
    } else if (e.key === 'Enter' && !(key === 'note' && (e.altKey || e.shiftKey))) {
      e.preventDefault();
      const filled = edit.input.value.trim() !== '';
      endEdit(true);
      const r = rows.findIndex((t) => t.id === id);
      if (r === rows.length - 1 && key === 'name' && filled) {
        sel = { id, col: null };
        addTask({});
      } else {
        list.focus({ preventScroll: true });
        if (r >= 0 && r < rows.length - 1) {
          select(rows[r + 1].id, key);
          reveal();
        }
      }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      endEdit(true);
      list.focus({ preventScroll: true });
      select(id, key);
      moveSel(0, e.shiftKey ? -1 : 1);
    }
  }

  function endEdit(commit) {
    if (!edit) return;
    const { id, key, input } = edit;
    edit = null;
    if (fresh === id && key === 'name' && taskById(id)) {
      /* Een nieuwe taak krijgt hier haar naam; zonder naam verdwijnt ze weer, alsof ze er nooit was. */
      fresh = null;
      const name = commit ? input.value.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
      if (name) taskById(id).name = name;
      else {
        const r = rows.findIndex((t) => t.id === id);
        data.tasks.splice(indexOf(id), 1);
        S.fixLevels(data.tasks);
        undoStack.pop();
        sel = r > 0 ? { id: rows[r - 1].id, col: 'name' } : { id: null, col: null };
      }
      touch();
      return render();
    }
    fresh = null;
    if (commit && taskById(id)) applyCell(id, key, input.value);
    else render();
    return undefined;
  }

  function applyCell(id, key, value) {
    const t = taskById(id);
    const cal = sched.calendar;
    switch (key) {
      case 'name': {
        const name = value.replace(/\s+/g, ' ').trim().slice(0, 300);
        if (name === t.name) return render();
        return change(() => {
          t.name = name;
        });
      }
      case 'dur': {
        const d = S.parseDuration(value, cal.perWeek);
        if (d == null) {
          P.toast('Typ de duur in werkdagen, bijvoorbeeld 3, 2w of 0 voor een mijlpaal.');
          return render();
        }
        if (d === t.dur) return render();
        return change(() => {
          t.dur = d;
        });
      }
      case 'pct': {
        const n = parseFloat(String(value).replace(',', '.'));
        if (!(n >= 0)) {
          if (String(value).trim()) P.toast('Typ een percentage van 0 tot 100.');
          return render();
        }
        return setPct(id, P.clamp(Math.round(n), 0, 100));
      }
      case 'start': return setStart(id, value);
      case 'end': return setEnd(id, value);
      case 'pred': {
        const r = S.parsePreds(value, data.tasks, t, cal.perWeek);
        if (r.errors.length) {
          P.toast(r.errors[0], 5000);
          return render();
        }
        if (JSON.stringify(r.preds) === JSON.stringify(t.pred)) return render();
        guarded(() => {
          taskById(id).pred = r.preds;
        });
        return undefined;
      }
      default:
        if (value === (t.note || '')) return render();
        return change(() => {
          t.note = value;
        });
    }
  }

  function setPct(id, pct) {
    const i = indexOf(id);
    const targets = sched.byId[id].summary
      ? data.tasks.slice(i + 1, S.subtreeEnd(data.tasks, i)).filter((t) => !sched.byId[t.id].summary)
      : [data.tasks[i]];
    if (targets.every((t) => t.pct === pct)) return render();
    change(() => {
      for (const t of targets) t.pct = pct;
    });
  }

  /* Een nieuwe begindatum: bij een gewone taak wordt dat "niet eerder dan", bij een handmatige taak het begin zelf. */
  function setStart(id, date) {
    const t = taskById(id);
    const x = sched.byId[id];
    const cal = sched.calendar;
    if (x.summary) return render();
    if (!date) {
      if (!t.notBefore || t.manual) return render();
      return change(() => {
        delete t.notBefore;
      });
    }
    if (!S.isDate(date)) return render();
    const day = cal.next(S.toDay(date));
    const want = S.fromDay(day);
    if (want === x.start && (t.manual || t.notBefore === want)) return render();
    if (t.manual) {
      return change(() => {
        t.start = want;
      });
    }
    const first = cal.next(S.toDay(data.start));
    if (day < first) {
      P.toast('Een taak kan niet vóór het begin van het project (' + fmt(S.fromDay(first)) + ') starten. Pas het projectbegin aan bij Project → Projectinstellingen.', 7000);
      return render();
    }
    change(() => {
      if (day <= first) delete t.notBefore;
      else t.notBefore = want;
    });
    const now = sched.byId[id].start;
    if (now > want) P.toast('“' + nameOf(t) + '” volgt haar voorgangers en begint daarom op ' + fmt(now) + '. Verwijder de koppeling of plan de taak handmatig om dat te veranderen.', 7000);
    return undefined;
  }

  function setEnd(id, date) {
    const t = taskById(id);
    const x = sched.byId[id];
    if (x.summary || !S.isDate(date)) return render();
    if (x.dur === 0) return setStart(id, date);
    const cal = sched.calendar;
    const end = S.toDay(date);
    if (end < S.toDay(x.start)) {
      P.toast('Het einde kan niet vóór het begin liggen.');
      return render();
    }
    const d = Math.max(1, cal.diff(x.s, end + 1));
    if (d === t.dur) return render();
    return change(() => {
      t.dur = d;
    });
  }

  /* Keuzelijst met vinkjes om middelen aan een taak toe te wijzen. */
  function openResMenu(id, anchor) {
    const node = el('div', { class: 'menu pj-checks' });
    const fill = () => {
      const t = taskById(id);
      node.textContent = '';
      node.append(el('div', { class: 'menu-head', text: 'Toegewezen aan' }));
      if (!data.resources.length) node.append(el('div', { class: 'none', text: 'Nog geen mensen of middelen. Typ hieronder een naam.' }));
      for (const r of data.resources) {
        const box = el('input', { type: 'checkbox', checked: t.res.includes(r.id) });
        box.addEventListener('change', () => {
          change(() => {
            const cur = taskById(id);
            cur.res = box.checked ? [...cur.res, r.id] : cur.res.filter((x) => x !== r.id);
          });
        });
        node.append(el('label', null, box, r.name));
      }
      const input = el('input', { type: 'text', placeholder: 'Nieuwe naam', 'aria-label': 'Nieuw middel', maxlength: '80' });
      const add = () => {
        const name = input.value.trim();
        if (!name) return;
        change(() => {
          let r = data.resources.find((x) => x.name.toLowerCase() === name.toLowerCase());
          if (!r) {
            r = { id: P.uid(), name, role: '', cap: 100 };
            data.resources.push(r);
          }
          const cur = taskById(id);
          if (!cur.res.includes(r.id)) cur.res.push(r.id);
        });
        fill();
        node.querySelector('.new input').focus();
      };
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          add();
        }
      });
      node.append(el('div', { class: 'new' }, input, el('button', { type: 'button', class: 'btn', text: 'Toevoegen', onclick: add })));
    };
    fill();
    const r = anchor.getBoundingClientRect();
    P.showMenu(node, r.left, r.bottom + 2);
  }

  /* ---------- Taken toevoegen, verplaatsen en verwijderen ---------- */
  function expandTo(i) {
    for (let p = S.parentOf(data.tasks, i); p >= 0; p = S.parentOf(data.tasks, p)) delete data.tasks[p].collapsed;
  }

  function addTask(opts) {
    if (edit) endEdit(true);
    const i = indexOf(sel.id);
    let at = data.tasks.length;
    let level = 0;
    if (i >= 0 && opts.above) {
      at = i;
      level = data.tasks[i].level;
    } else if (i >= 0) {
      at = S.subtreeEnd(data.tasks, i);
      level = data.tasks[i].level;
    }
    const t = { id: P.uid(), name: opts.name || '', level, dur: opts.stone ? 0 : 1, pct: opts.pct || 0, pred: [], res: [], note: '' };
    mark();
    data.tasks.splice(at, 0, t);
    S.fixLevels(data.tasks);
    expandTo(at);
    touch();
    if (data.view !== 'gantt') {
      render();
      return openDetails(t.id);
    }
    sel = { id: t.id, col: 'name' };
    extra.clear();
    render();
    reveal();
    startEdit(t.id, 'name');
    fresh = opts.name ? null : t.id;
    return undefined;
  }

  /* De gekozen taken zonder taken die al onder een andere gekozen taak vallen. */
  function topSelected() {
    const ids = selIds();
    const set = new Set(ids);
    return ids.filter((id) => {
      for (let p = S.parentOf(data.tasks, indexOf(id)); p >= 0; p = S.parentOf(data.tasks, p)) if (set.has(data.tasks[p].id)) return false;
      return true;
    });
  }
  const needSel = () => {
    if (selIds().length) return true;
    P.toast('Kies eerst een taak.');
    return false;
  };

  function shift(dir) {
    if (edit) endEdit(true);
    if (!needSel()) return;
    const ids = topSelected();
    let any = false;
    guarded(() => {
      for (const id of ids) any = (dir > 0 ? S.indent : S.outdent)(data.tasks, indexOf(id)) || any;
      S.fixLevels(data.tasks);
    });
    if (!any) P.toast(dir > 0 ? 'Inspringen kan alleen onder de taak die er direct boven staat.' : 'Deze taak staat al op het hoogste niveau.');
  }

  function moveTask(dir) {
    if (edit) endEdit(true);
    if (!needSel()) return;
    const i = indexOf(sel.id);
    const copy = data.tasks.slice();
    if (S.move(copy, i, dir) < 0) return P.toast(dir < 0 ? 'Deze taak staat al bovenaan in haar groep.' : 'Deze taak staat al onderaan in haar groep.');
    change(() => {
      data.tasks = copy;
    });
    reveal();
    return undefined;
  }

  function removeTasks() {
    if (edit) endEdit(true);
    if (!needSel()) return;
    const ids = topSelected();
    const first = rows.findIndex((t) => t.id === ids[0]);
    change(() => {
      for (const id of ids) {
        const i = indexOf(id);
        if (i >= 0) S.remove(data.tasks, i);
      }
      if (data.baseline) for (const id of Object.keys(data.baseline.tasks)) if (!taskById(id)) delete data.baseline.tasks[id];
      extra.clear();
      sel = { id: null, col: null };
    });
    const next = rows[Math.min(first, rows.length - 1)];
    if (next) select(next.id, null);
  }

  function duplicate() {
    if (edit) endEdit(true);
    if (!needSel()) return;
    const i = indexOf(sel.id);
    const end = S.subtreeEnd(data.tasks, i);
    const map = new Map();
    const copy = data.tasks.slice(i, end).map((t) => {
      const c = JSON.parse(JSON.stringify(t));
      c.id = P.uid();
      map.set(t.id, c.id);
      return c;
    });
    for (const c of copy) c.pred = c.pred.map((p) => ({ ...p, id: map.get(p.id) || p.id }));
    copy[0].name = copy[0].name ? copy[0].name + ' (kopie)' : '';
    change(() => {
      data.tasks.splice(end, 0, ...copy);
    });
    select(copy[0].id, null);
    reveal();
  }

  function linkSelected() {
    if (edit) endEdit(true);
    let ids = selIds();
    if (ids.length === 1) {
      const r = rows.findIndex((t) => t.id === ids[0]);
      if (r > 0) ids = [rows[r - 1].id, ids[0]];
    }
    if (ids.length < 2) return P.toast('Kies twee of meer taken (Ctrl of Shift met klikken op het rijnummer) om ze na elkaar te plannen.', 6000);
    guarded(() => {
      for (let k = 1; k < ids.length; k++) {
        const t = taskById(ids[k]);
        if (!t.pred.some((p) => p.id === ids[k - 1])) t.pred.push({ id: ids[k - 1], type: 'FS', lag: 0 });
      }
    });
    return undefined;
  }

  function unlinkSelected() {
    if (edit) endEdit(true);
    if (!needSel()) return;
    const ids = selIds();
    const set = new Set(ids);
    const hit = (t, p) => (ids.length > 1 ? set.has(t.id) && set.has(p.id) : t.id === ids[0] || p.id === ids[0]);
    if (!data.tasks.some((t) => t.pred.some((p) => hit(t, p)))) return P.toast('Deze taken hebben geen koppelingen.');
    change(() => {
      for (const t of data.tasks) t.pred = t.pred.filter((p) => !hit(t, p));
    });
    return undefined;
  }

  function addLink(fromId, toId) {
    if (fromId === toId) return;
    const to = taskById(toId);
    if (to.pred.some((p) => p.id === fromId)) return P.toast('Deze taken zijn al gekoppeld.');
    if (guarded(() => {
      taskById(toId).pred.push({ id: fromId, type: 'FS', lag: 0 });
    })) P.toast('“' + nameOf(taskById(toId)) + '” begint nu als “' + nameOf(taskById(fromId)) + '” klaar is.');
    return undefined;
  }

  function linkMenu(fromId, toId, x, y) {
    const t = taskById(toId);
    const from = taskById(fromId);
    const p = t && t.pred.find((q) => q.id === fromId);
    if (!p || !from) return;
    const setType = (type) => guarded(() => {
      taskById(toId).pred.find((q) => q.id === fromId).type = type;
    });
    P.showMenu([
      { head: nameOf(from) + ' → ' + nameOf(t) },
      ...S.TYPES.map((type) => ({ label: S.TYPE_LABEL[type], checked: p.type === type, action: () => setType(type) })),
      '-',
      {
        label: 'Vertraging' + (p.lag ? ': ' + (p.lag > 0 ? '+' : '') + days(p.lag) : '') + '…', icon: 'clock',
        action: async () => {
          const v = await P.prompt({ title: 'Vertraging', label: 'Werkdagen tussen de twee taken (negatief = overlap)', value: String(p.lag || 0), okLabel: 'Instellen' });
          if (v == null) return;
          const n = Math.round(Number(String(v).replace(',', '.')));
          if (!Number.isFinite(n)) return P.toast('Typ een aantal werkdagen, bijvoorbeeld 2 of -1.');
          guarded(() => {
            taskById(toId).pred.find((q) => q.id === fromId).lag = n;
          });
          return undefined;
        },
      },
      {
        label: 'Koppeling verwijderen', icon: 'trash', danger: true,
        action: () => change(() => {
          const cur = taskById(toId);
          cur.pred = cur.pred.filter((q) => q.id !== fromId);
        }),
      },
    ], x, y);
  }

  /* ---------- Het diagram ---------- */
  const ym = (day) => {
    const s = S.fromDay(day);
    return [Number(s.slice(0, 4)), Number(s.slice(5, 7))];
  };
  const monthStart = (y, m) => S.toDay(C.ymd(y, m, 1));

  /* De vakken van de tijdschaal: bovenste rij (grof) en onderste rij (fijn). */
  function scaleCells(g) {
    const cal = sched.calendar;
    const top = [];
    const bottom = [];
    const { from, to, zoom } = g;
    const months = (fn) => {
      let [y, m] = ym(from);
      for (;;) {
        const a = monthStart(y, m);
        if (a >= to) break;
        const ny = m === 12 ? y + 1 : y;
        const nm = m === 12 ? 1 : m + 1;
        fn(y, m, a, monthStart(ny, nm));
        y = ny;
        m = nm;
      }
    };
    const years = () => {
      for (let y = ym(from)[0]; monthStart(y, 1) < to; y++) top.push({ a: monthStart(y, 1), b: monthStart(y + 1, 1), label: String(y) });
    };
    if (zoom === 'day') {
      for (let d = from; d < to; d++) bottom.push({ a: d, b: d + 1, label: String(Number(S.fromDay(d).slice(8))), dim: !cal.isWork(d) });
      for (let w = from - S.weekdayOf(from); w < to; w += 7) top.push({ a: w, b: w + 7, label: fmt(S.fromDay(w)) + ' · week ' + C.weekNumber(S.fromDay(w)) });
    } else if (zoom === 'week') {
      for (let w = from - S.weekdayOf(from); w < to; w += 7) bottom.push({ a: w, b: w + 7, label: 'wk ' + C.weekNumber(S.fromDay(w)) });
      months((y, m, a, b) => top.push({ a, b, label: MONTHS_LONG[m - 1] + ' ' + y }));
    } else if (zoom === 'month') {
      months((y, m, a, b) => bottom.push({ a, b, label: MONTHS[m - 1] }));
      years();
    } else {
      months((y, m, a) => {
        if ((m - 1) % 3 === 0) bottom.push({ a, b: monthStart(m >= 10 ? y + 1 : y, m >= 10 ? 1 : m + 3), label: 'K' + ((m - 1) / 3 + 1) });
        else if (!bottom.length) bottom.push({ a: monthStart(y, m - ((m - 1) % 3)), b: monthStart(m >= 10 ? y + 1 : y, m >= 10 ? 1 : m - ((m - 1) % 3) + 3), label: 'K' + (Math.floor((m - 1) / 3) + 1) });
      });
      years();
    }
    const clip = (cells) => cells.map((c) => ({ ...c, a: Math.max(c.a, from), b: Math.min(c.b, to) })).filter((c) => c.b > c.a);
    return { top: clip(top), bottom: clip(bottom) };
  }

  /* Het bereik van het diagram: het hele project met wat lucht eromheen, uitgelijnd op weken of maanden. */
  function chartRange(zoom, minWidth, tight) {
    const ppd = PPD[zoom];
    let a = Math.min(S.toDay(sched.start), S.toDay(data.start));
    let b = S.toDay(sched.end) + 1;
    if (data.showBaseline && data.baseline) {
      for (const id of Object.keys(data.baseline.tasks)) {
        a = Math.min(a, S.toDay(data.baseline.tasks[id].start));
        b = Math.max(b, S.toDay(data.baseline.tasks[id].end) + 1);
      }
    }
    const pad = tight ? { day: [1, 5], week: [3, 14], month: [7, 31], quarter: [14, 62] }[zoom] : { day: [4, 24], week: [10, 60], month: [20, 150], quarter: [40, 400] }[zoom];
    let from = a - pad[0];
    let to = b + pad[1];
    if (zoom === 'day' || zoom === 'week') from -= S.weekdayOf(from);
    else {
      const [y, m] = ym(from);
      from = monthStart(y, zoom === 'quarter' ? m - ((m - 1) % 3) : m);
    }
    if (minWidth) to = Math.max(to, from + Math.ceil(minWidth / ppd));
    return { from, to, ppd, zoom };
  }

  function drawScale(g, width) {
    const X = (d) => Math.round((d - g.from) * g.ppd * 100) / 100;
    let s = '<rect width="' + width + '" height="' + HEAD + '" fill="' + K.head + '"/>';
    let lines = '';
    for (const c of g.cells.top) {
      lines += 'M' + X(c.a) + ' 0V' + HEAD;
      if (X(c.b) - X(c.a) > 40) s += '<text x="' + (X(c.a) + 7) + '" y="14" font-size="11" font-weight="600" fill="' + K.ink + '">' + P.esc(c.label) + '</text>';
    }
    for (const c of g.cells.bottom) {
      lines += 'M' + X(c.a) + ' 20V' + HEAD;
      const w = X(c.b) - X(c.a);
      if (w >= 16) s += '<text x="' + (X(c.a) + w / 2) + '" y="36" font-size="11" text-anchor="middle" fill="' + (c.dim ? '#b3b0bb' : K.text) + '">' + P.esc(c.label) + '</text>';
    }
    s += '<path d="' + lines + 'M0 20H' + width + '" stroke="' + K.strong + '" fill="none"/>';
    const today = S.toDay(C.today());
    if (today >= g.from && today < g.to) {
      s += '<rect x="' + X(today) + '" y="20" width="' + Math.max(g.ppd, 2) + '" height="24" fill="' + K.today + '" opacity="0.16"/>';
    }
    return s;
  }

  /* Plaats van elke taak in het diagram. */
  function layout(tasks, g) {
    const X = (d) => (d - g.from) * g.ppd;
    const r = Math.round(g.rowH * 0.25);
    return tasks.map((t, i) => {
      const x = sched.byId[t.id];
      const a = S.toDay(x.start);
      const b = S.toDay(x.end);
      const y = i * g.rowH;
      if (!x.summary && x.dur === 0) {
        const cx = X(a + (x.eod ? 1 : 0));
        return { t, x, i, y, kind: 'stone', cx, x1: cx - r, x2: cx + r };
      }
      return { t, x, i, y, kind: x.summary ? 'summary' : 'task', x1: X(a), x2: Math.max(X(b + 1), X(a) + 3) };
    });
  }

  function tooltip(it) {
    const { t, x } = it;
    const lines = [nameOf(t)];
    if (it.kind === 'stone') lines.push('Mijlpaal op ' + fmtLong(x.start));
    else lines.push(fmtLong(x.start) + ' t/m ' + fmtLong(x.end) + ' · ' + plural(x.dur, 'werkdag', 'werkdagen'));
    lines.push(x.pct + '% gereed' + (x.summary ? '' : x.critical ? ' · op het kritieke pad' : x.pct >= 100 ? '' : ' · ' + days(x.slack) + ' speling'));
    const who = resNames(t);
    if (who.length) lines.push('Toegewezen aan: ' + who.join(', '));
    const base = data.baseline && data.baseline.tasks[t.id];
    if (base) {
      const d = sched.calendar.diff(sched.calendar.next(S.toDay(base.end)), sched.calendar.next(S.toDay(x.end)));
      lines.push('Basislijn: ' + fmt(base.start) + ' t/m ' + fmt(base.end) + (d ? ' (' + (d > 0 ? days(d) + ' later' : days(-d) + ' eerder') + ')' : ' (op schema)'));
    }
    return lines.join('\n');
  }

  /* Tekent de balken, pijlen en rasterlijnen. o.live voegt de grepen toe waarmee je in de app sleept. */
  function drawBody(tasks, g, o) {
    const H = g.rowH;
    const w = o.width;
    const h = o.height;
    const cal = sched.calendar;
    const X = (d) => Math.round((d - g.from) * g.ppd * 100) / 100;
    const bt = Math.round(H * 0.25);
    const bh = Math.round(H * 0.5);
    const mid = H / 2;
    const items = layout(tasks, g);
    const byId = new Map(items.map((it) => [it.t.id, it]));
    const crit = !!data.critical;
    let s = '<rect width="' + w + '" height="' + h + '" fill="#fff"/>';

    if (g.zoom === 'day' || g.zoom === 'week') {
      let run = null;
      for (let d = g.from; d <= g.to; d++) {
        const off = d < g.to && !cal.isWork(d);
        if (off && run == null) run = d;
        if (!off && run != null) {
          s += '<rect x="' + X(run) + '" width="' + (X(d) - X(run)) + '" height="' + h + '" fill="' + K.off + '"/>';
          run = null;
        }
      }
    }
    let fine = '';
    let strong = '';
    for (const c of g.cells.bottom) fine += 'M' + X(c.a) + ' 0V' + h;
    for (const c of g.cells.top) strong += 'M' + X(c.a) + ' 0V' + h;
    let hl = '';
    for (let i = 1; i <= tasks.length; i++) hl += 'M0 ' + i * H + 'H' + w;
    s += '<path d="' + fine + hl + '" stroke="' + K.grid + '" fill="none"/><path d="' + strong + '" stroke="' + K.strong + '" fill="none"/>';
    if (o.live) s += '<g id="pj-sel"></g>';
    const today = S.toDay(C.today());
    if (today >= g.from && today < g.to) s += '<path d="M' + X(today) + ' 0V' + h + '" stroke="' + K.today + '" stroke-width="1.5" stroke-dasharray="4 3" fill="none"><title>Vandaag</title></path>';

    /* Basislijn: de oorspronkelijke planning als dunne grijze balk onder de taak. */
    if (data.showBaseline && data.baseline) {
      for (const it of items) {
        const b = data.baseline.tasks[it.t.id];
        if (!b) continue;
        const x1 = X(S.toDay(b.start));
        const x2 = Math.max(X(S.toDay(b.end) + 1), x1 + 3);
        s += '<rect x="' + x1 + '" y="' + (it.y + bt + bh + 2) + '" width="' + (x2 - x1) + '" height="' + Math.max(3, Math.round(H * 0.12)) + '" rx="1.5" fill="' + K.base + '"/>';
      }
    }

    /* Pijlen van voorganger naar opvolger. */
    for (const it of items) {
      for (const p of it.t.pred) {
        const from = byId.get(p.id);
        if (!from) continue;
        const py = from.y + mid;
        const sy = it.y + mid;
        const down = it.i > from.i;
        const gap = from.y + (down ? H : 0);
        const fromEnd = p.type === 'FS' || p.type === 'FF';
        const toStart = p.type === 'FS' || p.type === 'SS';
        const px = fromEnd ? from.x2 : from.x1;
        const tx = toStart ? it.x1 : it.x2;
        let d;
        if (p.type === 'FS') d = tx - px >= 14 ? 'M' + px + ' ' + py + 'h6V' + sy + 'H' + tx : 'M' + px + ' ' + py + 'h6V' + gap + 'H' + (tx - 10) + 'V' + sy + 'H' + tx;
        else if (p.type === 'SS') d = 'M' + px + ' ' + py + 'H' + (Math.min(px, tx) - 10) + 'V' + sy + 'H' + tx;
        else if (p.type === 'FF') d = 'M' + px + ' ' + py + 'H' + (Math.max(px, tx) + 10) + 'V' + sy + 'H' + tx;
        else d = 'M' + px + ' ' + py + 'h-8V' + gap + 'H' + (tx + 10) + 'V' + sy + 'H' + tx;
        const hot = crit && from.x.critical && it.x.critical;
        const color = hot ? K.critDone : K.arrow;
        const head = toStart
          ? (tx - 5) + ',' + (sy - 3.5) + ' ' + tx + ',' + sy + ' ' + (tx - 5) + ',' + (sy + 3.5)
          : (tx + 5) + ',' + (sy - 3.5) + ' ' + tx + ',' + sy + ' ' + (tx + 5) + ',' + (sy + 3.5);
        s += '<g class="arrow" data-from="' + p.id + '" data-to="' + it.t.id + '">' + (o.live ? '<path class="hit" d="' + d + '" fill="none" stroke="#000" stroke-opacity="0" stroke-width="9"/>' : '') +
          '<path class="ln" d="' + d + '" fill="none" stroke="' + color + '" stroke-width="1.2"/><polygon points="' + head + '" fill="' + color + '"/>' +
          (o.live ? '<title>' + P.esc(nameOf(from.t) + ' → ' + nameOf(it.t) + ' (' + S.TYPE_NL[p.type] + (p.lag ? (p.lag > 0 ? '+' : '') + p.lag + 'd' : '') + '). Klik om te wijzigen.') + '</title>' : '') + '</g>';
      }
    }

    /* Balken, mijlpalen en samenvattingen. */
    for (const it of items) {
      const { t, x, y } = it;
      const hot = crit && x.critical;
      const label = [];
      let shape;
      let labelX = it.x2 + (o.live ? 16 : 8);
      if (it.kind === 'stone') {
        const r = (it.x2 - it.x1) / 2;
        const cy = y + mid;
        shape = '<path class="body" d="M' + it.cx + ' ' + (cy - r) + 'l' + r + ' ' + r + 'l' + -r + ' ' + r + 'l' + -r + ' ' + -r + 'z" fill="' + (x.pct >= 100 ? K.sum : hot ? K.critDone : K.done) + '"/>';
        label.push(fmtShort(x.start));
      } else if (it.kind === 'summary') {
        const top = y + bt + 1;
        const tip = Math.min(6, (it.x2 - it.x1) / 2);
        shape = '<path class="body" d="M' + it.x1 + ' ' + top + 'H' + it.x2 + 'v' + (bh - 2) + 'l' + -tip + ' ' + -(bh / 2 - 1) + 'H' + (it.x1 + tip) + 'l' + -tip + ' ' + (bh / 2 - 1) + 'z" fill="' + K.sum + '"/>';
        labelX = it.x2 + 8;
      } else {
        const bw = it.x2 - it.x1;
        const pw = Math.round(bw * x.pct) / 100;
        shape = '<rect class="body" x="' + it.x1 + '" y="' + (y + bt) + '" width="' + bw + '" height="' + bh + '" rx="3" fill="' + (hot ? K.crit : K.bar) + '" stroke="' + (hot ? K.critLine : K.line) + '"' + (t.manual ? ' stroke-dasharray="3 2"' : '') + '/>' +
          (pw > 0 ? '<rect class="prog" x="' + it.x1 + '" y="' + (y + bt) + '" width="' + pw + '" height="' + bh + '" rx="3" fill="' + (hot ? K.critDone : K.done) + '"/>' : '');
        if (o.live) shape += '<rect class="grip" x="' + (it.x2 - 5) + '" y="' + (y + bt) + '" width="9" height="' + bh + '"/>';
      }
      if (g.zoom !== 'quarter' || it.kind === 'stone') label.push(...resNames(t));
      s += '<g class="bar ' + it.kind + (it.kind === 'summary' ? ' fixed' : '') + '" data-id="' + t.id + '">' + shape +
        (o.live ? '<circle class="dot" cx="' + (it.x2 + 7) + '" cy="' + (y + mid) + '" r="4.5"/><title>' + P.esc(tooltip(it)) + '</title>' : '') + '</g>';
      if (label.length) s += '<text x="' + labelX + '" y="' + (y + mid + 4) + '" font-size="11" fill="' + K.text + '" stroke="#fff" stroke-width="3" stroke-linejoin="round" paint-order="stroke" pointer-events="none">' + P.esc(label.join(' · ')) + '</text>';
    }
    if (o.live) s += '<line id="pj-linkline" stroke="' + K.done + '" stroke-width="2" stroke-dasharray="5 3" pointer-events="none" visibility="hidden"/>';
    return { svg: s, items: byId };
  }

  const svgOpen = (w, h, extra) => '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" font-family=\'' + FONT + '\'' + (extra || '') + '>';

  function renderChart() {
    const zoom = data.zoom;
    const g = chartRange(zoom, chart.clientWidth);
    g.rowH = ROW;
    g.cells = scaleCells(g);
    const width = Math.round((g.to - g.from) * g.ppd);
    const height = Math.max((rows.length + 1) * ROW, chart.clientHeight - HEAD - 18);
    const body = drawBody(rows, g, { width, height, live: true });
    const old = geo;
    scale.style.width = width + 'px';
    scale.innerHTML = svgOpen(width, HEAD) + drawScale(g, width) + '</svg>';
    bars.innerHTML = svgOpen(width, height) + body.svg + '</svg>' +
      (data.tasks.length ? '' : '<div class="pj-empty"><strong>Nog geen taken</strong>Typ links de eerste taak en druk op Enter voor de volgende. Sleep daarna in dit diagram van balk naar balk om taken te koppelen.</div>');
    geo = { from: g.from, to: g.to, ppd: g.ppd, zoom, width, height, items: body.items };
    if (old && old.zoom === zoom) chart.scrollLeft += (old.from - g.from) * g.ppd;
    else scrollToDay(Math.max(S.toDay(sched.start), Math.min(S.toDay(C.today()), S.toDay(sched.end))), !old);
    paintSel();
  }

  function scrollToDay(day, start) {
    if (!geo) return;
    const x = (day - geo.from) * geo.ppd;
    chart.scrollLeft = Math.max(0, x - (start ? 3 * geo.ppd + 20 : chart.clientWidth / 3));
  }

  /* ---------- Slepen in het diagram ---------- */
  let drag = null;
  const tip = el('div', { class: 'pj-tip', role: 'status' });
  function showTip(text) {
    if (!tip.isConnected) document.body.append(tip);
    tip.textContent = text;
    tip.classList.add('show');
  }
  const hideTip = () => tip.classList.remove('show');

  bars.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !geo) return;
    const g = e.target.closest('.bar');
    if (!g) {
      if (e.target.closest('.arrow')) return;
      const r = Math.floor((e.clientY - bars.getBoundingClientRect().top) / ROW);
      if (rows[r]) select(rows[r].id, null, { toggle: e.ctrlKey || e.metaKey, range: e.shiftKey });
      return;
    }
    const id = g.dataset.id;
    select(id, null, { toggle: e.ctrlKey || e.metaKey, range: e.shiftKey });
    const it = geo.items.get(id);
    if (!it) return;
    const mode = e.target.classList.contains('dot') ? 'link' : e.target.classList.contains('grip') ? 'size' : 'move';
    if (it.kind === 'summary' && mode !== 'link') return;
    drag = { mode, id, it, g, x0: e.clientX, y0: e.clientY, moved: false, days: 0, target: null };
    bars.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  bars.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x0;
    const dy = e.clientY - drag.y0;
    if (!drag.moved && Math.abs(dx) < 4 && (drag.mode !== 'link' || Math.abs(dy) < 4)) return;
    drag.moved = true;
    const cal = sched.calendar;
    const { it } = drag;
    if (drag.mode === 'link') {
      document.body.classList.add('linking');
      const box = bars.getBoundingClientRect();
      const line = document.getElementById('pj-linkline');
      line.setAttribute('x1', it.x2);
      line.setAttribute('y1', it.y + ROW / 2);
      line.setAttribute('x2', e.clientX - box.left);
      line.setAttribute('y2', e.clientY - box.top);
      line.setAttribute('visibility', 'visible');
      const over = document.elementFromPoint(e.clientX, e.clientY);
      const target = over && over.closest ? over.closest('.pj-bars .bar') : null;
      if (drag.target && drag.target !== target) drag.target.classList.remove('target');
      drag.target = target && target.dataset.id !== drag.id ? target : null;
      if (drag.target) {
        drag.target.classList.add('target');
        showTip('Loslaten om “' + nameOf(taskById(drag.target.dataset.id)) + '” te laten beginnen na “' + nameOf(it.t) + '”');
      } else showTip('Sleep naar de taak die hierna moet komen');
      return;
    }
    document.body.classList.add('dragging-bar');
    drag.days = Math.round(dx / geo.ppd);
    if (drag.mode === 'move') {
      drag.g.setAttribute('transform', 'translate(' + drag.days * geo.ppd + ',0)');
      showTip('Begin: ' + fmtLong(S.fromDay(cal.next(S.toDay(it.x.start) + drag.days))));
    } else {
      const end = Math.max(S.toDay(it.x.start), S.toDay(it.x.end) + drag.days);
      const w = Math.max(3, (end + 1 - S.toDay(it.x.start)) * geo.ppd);
      const body = drag.g.querySelector('.body');
      body.setAttribute('width', w);
      const prog = drag.g.querySelector('.prog');
      if (prog) prog.setAttribute('width', (w * it.x.pct) / 100);
      drag.end = end;
      showTip('Einde: ' + fmtLong(S.fromDay(cal.prev(end))) + ' · ' + plural(Math.max(1, cal.diff(it.x.s, end + 1)), 'werkdag', 'werkdagen'));
    }
  });

  function endDrag(e, cancel) {
    if (!drag) return;
    const d = drag;
    drag = null;
    hideTip();
    document.body.classList.remove('linking', 'dragging-bar');
    if (bars.hasPointerCapture(e.pointerId)) bars.releasePointerCapture(e.pointerId);
    if (!d.moved) return;
    if (cancel) return render();
    if (d.mode === 'link') {
      const to = d.target ? d.target.dataset.id : null;
      render();
      if (to) addLink(d.id, to);
    } else if (d.mode === 'move') {
      if (!d.days) return render();
      setStart(d.id, S.fromDay(S.toDay(d.it.x.start) + d.days));
    } else if (d.end != null) setEnd(d.id, S.fromDay(sched.calendar.prev(d.end)));
    else render();
    return undefined;
  }
  bars.addEventListener('pointerup', (e) => endDrag(e, false));
  bars.addEventListener('pointercancel', (e) => endDrag(e, true));
  bars.addEventListener('dblclick', (e) => {
    const g = e.target.closest('.bar');
    if (g) openDetails(g.dataset.id);
  });
  bars.addEventListener('click', (e) => {
    const a = e.target.closest('.arrow');
    if (a) linkMenu(a.dataset.from, a.dataset.to, e.clientX, e.clientY);
  });

  /* ---------- Lijst en diagram samen laten scrollen ---------- */
  chart.addEventListener('scroll', () => {
    if (list.scrollTop !== chart.scrollTop) list.scrollTop = chart.scrollTop;
  });
  list.addEventListener('scroll', () => {
    if (chart.scrollTop !== list.scrollTop) chart.scrollTop = list.scrollTop;
  });
  list.addEventListener('wheel', (e) => {
    if (e.shiftKey || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    chart.scrollTop += e.deltaY;
    e.preventDefault();
  }, { passive: false });

  $('split').addEventListener('pointerdown', (e) => {
    const split = $('split');
    const x0 = e.clientX;
    const w0 = list.offsetWidth;
    split.setPointerCapture(e.pointerId);
    document.body.classList.add('splitting');
    const move = (ev) => {
      list.style.width = P.clamp(w0 + ev.clientX - x0, 160, $('view-gantt').clientWidth - 140) + 'px';
    };
    const up = () => {
      split.removeEventListener('pointermove', move);
      split.removeEventListener('pointerup', up);
      document.body.classList.remove('splitting');
      data.split = list.offsetWidth;
      touch();
      renderChart();
    };
    split.addEventListener('pointermove', move);
    split.addEventListener('pointerup', up);
  });

  /* ---------- Klikken en typen in het raster ---------- */
  grid.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.target.closest('.cell-edit')) return;
    const twist = e.target.closest('[data-twist]');
    if (twist) {
      e.preventDefault();
      if (edit) endEdit(true);
      const t = taskById(twist.dataset.twist);
      if (t.collapsed) delete t.collapsed;
      else t.collapsed = true;
      touch();
      return render();
    }
    const tr = e.target.closest('tr');
    if (!tr) return undefined;
    if (tr.classList.contains('addrow')) {
      e.preventDefault();
      sel = { id: null, col: null };
      return addTask({});
    }
    const id = tr.dataset.id;
    if (!id) return undefined;
    const td = e.target.closest('td');
    e.preventDefault();
    list.focus({ preventScroll: true });
    if (!td || td.classList.contains('num')) return select(id, null, { toggle: e.ctrlKey || e.metaKey, range: e.shiftKey });
    return select(id, td.dataset.col);
  });
  grid.addEventListener('dblclick', (e) => {
    if (e.target.closest('.cell-edit, [data-twist]')) return;
    const tr = e.target.closest('tr[data-id]');
    const td = e.target.closest('td');
    if (!tr || !td) return;
    if (td.classList.contains('num')) openDetails(tr.dataset.id);
    else startEdit(tr.dataset.id, td.dataset.col);
  });

  /* Rechtermuisknop op een taak, in de lijst of in het diagram. */
  function taskMenu(e, id) {
    e.preventDefault();
    if (!selIds().includes(id)) select(id, null);
    const many = selIds().length > 1;
    P.showMenu([
      { label: 'Taakgegevens…', icon: 'edit', disabled: many, action: () => openDetails(id) },
      '-',
      { label: 'Taak invoegen', icon: 'plus', action: () => addTask({ above: true }) },
      { label: 'Dupliceren', icon: 'copy', disabled: many, action: duplicate },
      '-',
      { label: 'Inspringen', icon: 'indent', action: () => shift(1) },
      { label: 'Uitspringen', icon: 'outdent', action: () => shift(-1) },
      { label: many ? 'Taken koppelen' : 'Koppelen aan de taak erboven', icon: 'link', action: linkSelected },
      { label: 'Ontkoppelen', icon: 'unlink', action: unlinkSelected },
      '-',
      { label: 'Afgerond', icon: 'tick', disabled: many, checked: sched.byId[id].pct >= 100, action: () => setPct(id, sched.byId[id].pct >= 100 ? 0 : 100) },
      { label: many ? 'Taken verwijderen' : 'Verwijderen', icon: 'trash', danger: true, action: removeTasks },
    ], e.clientX, e.clientY);
  }
  grid.addEventListener('contextmenu', (e) => {
    const tr = e.target.closest('tr[data-id]');
    if (tr && !e.target.closest('.cell-edit')) taskMenu(e, tr.dataset.id);
  });
  bars.addEventListener('contextmenu', (e) => {
    const g = e.target.closest('.bar');
    if (g) taskMenu(e, g.dataset.id);
  });

  list.addEventListener('keydown', (e) => {
    if (edit || e.target.closest('.cell-edit')) return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.altKey && e.shiftKey && /^Arrow/.test(e.key)) {
      e.preventDefault();
      if (e.key === 'ArrowRight') shift(1);
      else if (e.key === 'ArrowLeft') shift(-1);
      else moveTask(e.key === 'ArrowUp' ? -1 : 1);
      return;
    }
    if (mod || e.altKey) return;
    const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (moves[e.key]) {
      e.preventDefault();
      moveSel(moves[e.key][0], moves[e.key][1]);
    } else if (e.key === 'Tab') {
      if (!sel.id) return;
      e.preventDefault();
      moveSel(0, e.shiftKey ? -1 : 1);
    } else if (e.key === 'Enter' || e.key === 'F2') {
      if (!sel.id) return;
      e.preventDefault();
      startEdit(sel.id, sel.col || 'name');
    } else if (e.key === 'Insert') {
      e.preventDefault();
      addTask({ above: true });
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (!sel.id) return;
      e.preventDefault();
      if (!sel.col || extra.size) return removeTasks();
      const t = taskById(sel.id);
      if (sel.col === 'name') startEdit(sel.id, 'name', '');
      else if (sel.col === 'pct') setPct(sel.id, 0);
      else if (sel.col === 'start') setStart(sel.id, '');
      else if (sel.col === 'pred' && t.pred.length) change(() => (t.pred = []));
      else if (sel.col === 'res' && t.res.length) change(() => (t.res = []));
      else if (sel.col === 'note' && t.note) change(() => (t.note = ''));
    } else if (e.key === ' ' && sel.id && sel.col === 'res') {
      e.preventDefault();
      startEdit(sel.id, 'res');
    } else if (e.key.length === 1 && sel.id && sel.col && sel.col !== 'res') {
      e.preventDefault();
      startEdit(sel.id, sel.col, e.key);
    }
  });

  /* ---------- Taakgegevens ---------- */
  function openDetails(id) {
    if (edit) endEdit(true);
    const t = taskById(id);
    if (!t) return;
    const x = sched.byId[id];
    const cal = sched.calendar;
    select(id, sel.id === id ? sel.col : null);
    const field = (label, node) => el('div', null, el('label', { text: label }), node);
    const name = el('input', { type: 'text', value: t.name, maxlength: '300', placeholder: 'Naam van de taak' });
    const dur = el('input', { type: 'text', value: String(x.summary ? x.dur : t.dur), disabled: x.summary });
    const pct = el('input', { type: 'number', min: '0', max: '100', step: '5', value: String(x.pct) });
    const mode = el('select', { disabled: x.summary },
      el('option', { value: 'auto', text: 'Automatisch: volgt de voorgangers' }),
      el('option', { value: 'nb', text: 'Automatisch, maar niet eerder dan…' }),
      el('option', { value: 'manual', text: 'Handmatig: vaste begindatum' }));
    mode.value = t.manual ? 'manual' : t.notBefore ? 'nb' : 'auto';
    const date = el('input', { type: 'date', value: t.manual ? t.start : t.notBefore || x.start });
    const dateWrap = field('Datum', date);
    const syncMode = () => {
      dateWrap.hidden = mode.value === 'auto';
      dateWrap.firstChild.textContent = mode.value === 'manual' ? 'Begint op' : 'Niet eerder dan';
    };
    mode.addEventListener('change', syncMode);
    syncMode();
    const pred = el('input', { type: 'text', value: S.formatPreds(t.pred, data.tasks), placeholder: 'bijv. 3 of 3EB+2d; 5BB', spellcheck: 'false' });
    const note = el('textarea', { rows: '3' });
    note.value = t.note || '';
    const boxes = data.resources.map((r) => {
      const box = el('input', { type: 'checkbox', checked: t.res.includes(r.id), value: r.id });
      return el('label', null, box, r.name);
    });
    const base = data.baseline && data.baseline.tasks[id];
    const drift = base ? cal.diff(cal.next(S.toDay(base.end)), cal.next(S.toDay(x.end))) : 0;
    const fact = (label, value, warn) => el('div', { class: warn ? 'warn' : null }, el('small', { text: label }), el('b', { text: value }));
    const facts = el('div', { class: 'pj-facts' },
      fact('Begin', fmtLong(x.start)), fact('Einde', fmtLong(x.end)),
      x.summary ? fact('Duur', plural(x.dur, 'werkdag', 'werkdagen')) : fact('Speling', x.pct >= 100 ? 'afgerond' : x.critical ? 'geen (kritiek)' : days(x.slack), x.critical),
      base ? fact('T.o.v. basislijn', drift ? (drift > 0 ? days(drift) + ' later' : days(-drift) + ' eerder') : 'op schema', drift > 0) : null);
    const content = el('div', null,
      facts,
      field('Naam', name),
      el('div', { class: 'dlg-row' }, field(x.summary ? 'Duur (volgt uit de taken eronder)' : 'Duur in werkdagen (0 = mijlpaal)', dur), field('% gereed', pct)),
      x.summary ? null : el('div', { class: 'dlg-row' }, field('Planning', mode), dateWrap),
      field('Voorgangers', pred),
      el('p', { class: 'pj-help', text: 'Rijnummer van de taak die eerst klaar moet zijn. EB = einde-begin (standaard), BB = begin-begin, EE = einde-einde, BE = begin-einde; +2d of -1d is vertraging of overlap.' }),
      data.resources.length ? field('Toegewezen aan', el('div', { class: 'pj-reslist' }, boxes)) : null,
      field('Notitie', note));
    P.dialog({
      title: x.summary ? 'Samenvattingstaak' : t.dur === 0 ? 'Mijlpaal' : 'Taak',
      wide: true,
      content,
      buttons: [
        { label: 'Verwijderen', left: true, value: 'delete' },
        { label: 'Annuleren', value: null },
        { label: 'Opslaan', primary: true, value: 'save' },
      ],
    }).then((choice) => {
      if (choice === 'delete') {
        select(id, null);
        return removeTasks();
      }
      if (choice !== 'save') return undefined;
      const cur = taskById(id);
      if (!cur) return undefined;
      const d = x.summary ? cur.dur : S.parseDuration(dur.value, cal.perWeek);
      if (d == null) return P.toast('De duur is niet gewijzigd: typ een aantal werkdagen, bijvoorbeeld 3 of 2w.');
      const r = S.parsePreds(pred.value, data.tasks, cur, cal.perWeek);
      if (r.errors.length) P.toast(r.errors[0] + ' De voorgangers zijn niet gewijzigd.', 6000);
      return guarded(() => {
        const task = taskById(id);
        task.name = name.value.replace(/\s+/g, ' ').trim().slice(0, 300);
        task.dur = d;
        task.note = note.value;
        if (!r.errors.length) task.pred = r.preds;
        if (data.resources.length) task.res = boxes.map((b) => b.firstChild).filter((b) => b.checked).map((b) => b.value);
        const n = P.clamp(Math.round(Number(pct.value)) || 0, 0, 100);
        if (x.summary) {
          if (n !== x.pct) {
            const i = indexOf(id);
            for (const k of data.tasks.slice(i + 1, S.subtreeEnd(data.tasks, i))) if (!sched.byId[k.id].summary) k.pct = n;
          }
        } else {
          task.pct = n;
          delete task.manual;
          delete task.start;
          delete task.notBefore;
          if (mode.value === 'manual' && S.isDate(date.value)) {
            task.manual = true;
            task.start = S.fromDay(cal.next(S.toDay(date.value)));
          } else if (mode.value === 'nb' && S.isDate(date.value)) task.notBefore = date.value;
        }
      });
    });
  }

  /* ---------- Projectinstellingen ---------- */
  function openSettings() {
    if (edit) endEdit(true);
    const start = el('input', { type: 'date', value: data.start });
    const boxes = WD_LONG.map((name, i) => el('label', null, el('input', { type: 'checkbox', checked: data.calendar.days[i] }), name));
    const hol = el('input', { type: 'checkbox', checked: data.calendar.holidays });
    const off = el('textarea', { rows: '4', placeholder: 'Eén datum per regel, bijv. 24-12-2026\nOf een periode: 20-07-2026 t/m 07-08-2026' });
    off.value = collapseDates(data.calendar.off);
    P.dialog({
      title: 'Projectinstellingen',
      wide: true,
      content: el('div', null,
        el('label', { text: 'Begin van het project' }), start,
        el('p', { class: 'pj-help', text: 'Taken zonder voorganger beginnen op deze dag.' }),
        el('label', { text: 'Werkdagen' }), el('div', { class: 'pj-days' }, boxes),
        el('label', { class: 'dlg-check' }, hol, 'Nederlandse feestdagen zijn vrij'),
        el('label', { text: 'Extra vrije dagen' }), off),
      buttons: [{ label: 'Annuleren', value: null }, { label: 'Opslaan', primary: true, value: true }],
    }).then((ok) => {
      if (!ok) return undefined;
      const picked = boxes.map((b) => b.firstChild.checked);
      if (!picked.some(Boolean)) return P.toast('Kies ten minste één werkdag. De instellingen zijn niet gewijzigd.');
      const parsed = expandDates(off.value);
      if (parsed.bad.length) P.toast('Niet herkend als datum: ' + parsed.bad.slice(0, 3).join(', ') + '.', 6000);
      return change(() => {
        if (S.isDate(start.value)) data.start = start.value;
        data.calendar = { days: picked, holidays: hol.checked, off: parsed.dates };
      });
    });
  }
  /* Vrije dagen als tekst: aaneengesloten dagen worden één regel "van t/m tot". */
  function collapseDates(dates) {
    const out = [];
    const list2 = dates.slice().sort();
    for (let i = 0; i < list2.length; i++) {
      let j = i;
      while (j + 1 < list2.length && S.toDay(list2[j + 1]) === S.toDay(list2[j]) + 1) j++;
      out.push(j > i ? S.nlDate(list2[i]) + ' t/m ' + S.nlDate(list2[j]) : S.nlDate(list2[i]));
      i = j;
    }
    return out.join('\n');
  }
  function expandDates(text) {
    const dates = new Set();
    const bad = [];
    for (const line of String(text).split(/\n|;/).map((l) => l.trim()).filter(Boolean)) {
      const [a, b] = line.split(/\s*(?:t\/m|tot en met|–|—| - )\s*/i).map((s) => S.parseDate(s));
      if (!a || b === null) {
        bad.push(line);
        continue;
      }
      for (let n = S.toDay(a), end = Math.min(S.toDay(b || a), S.toDay(a) + 400); n <= end; n++) dates.add(S.fromDay(n));
    }
    return { dates: [...dates].sort(), bad };
  }

  /* ---------- Basislijn ---------- */
  function setBaseline() {
    change(() => {
      data.baseline = { at: Date.now(), tasks: {} };
      for (const t of data.tasks) data.baseline.tasks[t.id] = { start: sched.byId[t.id].start, end: sched.byId[t.id].end };
      data.showBaseline = true;
    });
    P.toast('Basislijn vastgelegd. De grijze balken laten voortaan zien hoe de planning er nu uitziet.', 6000);
  }
  function clearBaseline() {
    change(() => {
      data.baseline = null;
      data.showBaseline = false;
    });
  }

  /* ---------- Bord ---------- */
  const BOARD = [['todo', 'Te doen'], ['doing', 'Bezig'], ['done', 'Klaar']];
  const statusOf = (pct) => (pct >= 100 ? 'done' : pct > 0 ? 'doing' : 'todo');
  function renderBoard() {
    const view = $('view-board');
    const cols = {};
    const frag = document.createDocumentFragment();
    for (const [key, label] of BOARD) {
      const cards = el('div', { class: 'pj-cards' });
      const col = el('div', { class: 'pj-col', 'data-col': key }, el('h2', null, el('i'), label, el('span')), cards);
      col.addEventListener('dragover', (e) => {
        e.preventDefault();
        col.classList.add('over');
      });
      col.addEventListener('dragleave', (e) => {
        if (!col.contains(e.relatedTarget)) col.classList.remove('over');
      });
      col.addEventListener('drop', (e) => {
        e.preventDefault();
        col.classList.remove('over');
        const id = e.dataTransfer.getData('text/plain');
        const t = taskById(id);
        if (!t || statusOf(t.pct) === key) return;
        change(() => {
          t.pct = key === 'done' ? 100 : key === 'todo' ? 0 : 50;
        });
      });
      if (key === 'todo') col.append(el('button', { type: 'button', class: 'pj-col-add', text: '+ Taak toevoegen', onclick: () => addTask({}) }));
      cols[key] = { col, cards, n: 0 };
      frag.append(col);
    }
    for (const t of data.tasks) {
      const x = sched.byId[t.id];
      if (x.summary) continue;
      const c = cols[statusOf(x.pct)];
      c.n++;
      const parent = x.parent ? taskById(x.parent) : null;
      const who = resNames(t);
      const card = el('div', { class: 'pj-card' + (x.critical && data.critical && x.pct < 100 ? ' crit' : ''), draggable: 'true', tabindex: '0', 'data-id': t.id, title: x.critical && data.critical && x.pct < 100 ? 'Op het kritieke pad' : '' },
        parent ? el('div', { class: 'grp', text: nameOf(parent) }) : null,
        el('div', { class: 'ttl', text: (x.dur === 0 ? '◆ ' : '') + nameOf(t) }),
        el('div', { class: 'meta' },
          el('span', { class: 'when', text: x.dur === 0 ? fmtShort(x.start) : x.start === x.end ? fmtShort(x.start) : fmtShort(x.start) + ' – ' + fmtShort(x.end) }),
          who.length ? el('span', { class: 'pj-who', title: who.join(', ') }, who.slice(0, 4).map((n) => el('span', { text: initials(n) }))) : null),
        x.pct > 0 && x.pct < 100 ? el('div', { class: 'bar' }, el('b', { style: { width: x.pct + '%' } })) : null);
      card.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', t.id);
        e.dataTransfer.effectAllowed = 'move';
        card.classList.add('drag');
      });
      card.addEventListener('dragend', () => card.classList.remove('drag'));
      card.addEventListener('click', () => openDetails(t.id));
      card.addEventListener('keydown', (e) => e.key === 'Enter' && openDetails(t.id));
      c.cards.append(card);
    }
    for (const [key] of BOARD) {
      cols[key].col.querySelector('h2 span').textContent = String(cols[key].n);
      if (!cols[key].n) cols[key].cards.append(el('div', { class: 'pj-col-empty', text: key === 'todo' ? 'Geen taken die nog moeten beginnen.' : key === 'doing' ? 'Sleep een taak hierheen als eraan gewerkt wordt.' : 'Nog niets afgerond.' }));
    }
    view.replaceChildren(frag);
  }

  /* ---------- Middelen en belasting ---------- */
  function renderLoad() {
    const view = $('view-load');
    const load = S.workload(data, sched);
    const head = el('tr', null, el('th', { text: 'Naam' }), el('th', { text: 'Rol' }), el('th', { text: 'Beschikbaar', title: '100% is een volledige werkweek' }), el('th', { text: 'Taken' }), el('th', { text: 'Werk' }));
    for (const w of load.weeks) head.append(el('th', { class: 'wk' }, 'wk ' + C.weekNumber(w), el('small', { text: fmtShort(w) })));
    head.append(el('th', { class: 'act' }));
    const body = el('tbody');
    const input = (r, key, attrs) => {
      const n = el('input', { value: String(r[key] == null ? '' : r[key]), ...attrs });
      n.addEventListener('change', () => {
        const cur = data.resources.find((q) => q.id === r.id);
        let v = n.value.trim();
        if (key === 'cap') v = P.clamp(Math.round(Number(v.replace(',', '.').replace('%', ''))) || 0, 0, 1000);
        else if (key === 'name' && !v) return (n.value = cur.name);
        if (cur[key] === v) return undefined;
        return change(() => {
          cur[key] = v;
        });
      });
      n.addEventListener('keydown', (e) => e.key === 'Enter' && n.blur());
      return n;
    };
    data.resources.forEach((r, k) => {
      const row = load.rows[k];
      const count = data.tasks.filter((t) => t.res.includes(r.id) && !sched.byId[t.id].summary).length;
      const tr = el('tr', { 'data-res': r.id },
        el('td', { class: 'in' }, input(r, 'name', { type: 'text', 'aria-label': 'Naam', maxlength: '80' })),
        el('td', { class: 'in' }, input(r, 'role', { type: 'text', 'aria-label': 'Rol', maxlength: '80', placeholder: 'Rol of groep' })),
        el('td', { class: 'in cap' }, input(r, 'cap', { type: 'number', min: '0', max: '1000', step: '10', 'aria-label': 'Beschikbaar in procent', title: 'Procent van een volledige werkweek' })),
        el('td', { class: 'n', text: String(count) }),
        el('td', { class: 'n', text: days(row.total) }));
      for (const c of row.cells) {
        const level = c.over ? 'over' : !c.days ? '' : c.days / Math.max(c.cap, 1) > 0.8 ? 'l3' : c.days / Math.max(c.cap, 1) > 0.4 ? 'l2' : 'l1';
        tr.append(el('td', {
          class: 'wk ' + level, text: c.days ? String(c.days) : '',
          title: c.days ? plural(c.days, 'dag', 'dagen') + ' werk, ' + String(c.cap).replace('.', ',') + ' beschikbaar' + (c.over ? ' — overbelast' : '') + '\n' + c.tasks.join('\n') : '',
        }));
      }
      tr.append(el('td', { class: 'act' }, el('button', {
        type: 'button', title: 'Verwijderen', 'aria-label': r.name + ' verwijderen', html: P.icon('trash'),
        onclick: async () => {
          if (count && !(await P.confirm({ title: 'Middel verwijderen?', text: '“' + r.name + '” is toegewezen aan ' + plural(count, 'taak', 'taken') + '. Die taken blijven bestaan, maar zijn daarna aan niemand toegewezen.', okLabel: 'Verwijderen', danger: true }))) return;
          change(() => {
            data.resources = data.resources.filter((q) => q.id !== r.id);
            for (const t of data.tasks) t.res = t.res.filter((id) => id !== r.id);
          });
        },
      })));
      body.append(tr);
    });
    const loose = data.tasks.filter((t) => !t.res.length && !sched.byId[t.id].summary && t.dur > 0).length;
    if (loose && data.resources.length) body.append(el('tr', { class: 'loose' }, el('td', { colspan: String(6 + load.weeks.length), text: plural(loose, 'taak is', 'taken zijn') + ' nog aan niemand toegewezen.' })));
    const over = load.rows.filter((r) => r.over).length;
    view.replaceChildren(
      el('h2', { text: 'Middelen' }),
      el('p', { text: data.resources.length
        ? 'Per week het aantal dagen werk dat iemand heeft. ' + (over ? plural(over, 'middel is', 'middelen zijn') + ' in een of meer weken overbelast (rood).' : 'Niemand is overbelast.')
        : 'Voeg de mensen en middelen toe die aan het project werken. Daarna wijs je ze in de takenlijst toe en zie je hier per week hoe druk iedereen is.' }),
      data.resources.length ? el('div', { class: 'pj-res-wrap' }, el('table', { class: 'pj-res', id: 'res-table' }, el('thead', null, head), body)) : null,
      el('button', {
        type: 'button', class: 'pj-add', id: 'btn-res', html: P.icon('plus'),
        onclick: async () => {
          const name = await P.prompt({ title: 'Nieuw middel', label: 'Naam van de persoon, het team of het middel', okLabel: 'Toevoegen' });
          if (!name || !name.trim()) return;
          change(() => {
            data.resources.push({ id: P.uid(), name: name.trim().slice(0, 80), role: '', cap: 100 });
          });
        },
      }, 'Middel toevoegen'),
      data.resources.length ? el('div', { class: 'pj-legend' }, el('span', null, el('i'), 'dagen werk in die week'), el('span', null, el('i', { class: 'over' }), 'meer werk dan beschikbare dagen')) : null);
  }

  /* ---------- Kalender ---------- */
  function renderCalendar() {
    const view = $('view-calendar');
    const today = C.today();
    if (!calMonth) calMonth = (today >= sched.start && today <= sched.end ? today : sched.start).slice(0, 7);
    const y = Number(calMonth.slice(0, 4));
    const m = Number(calMonth.slice(5));
    const cal = sched.calendar;
    const go = (n) => () => {
      calMonth = C.addMonths(calMonth + '-01', n).slice(0, 7);
      renderCalendar();
    };
    const head = el('div', { class: 'pj-cal-head' },
      el('button', { type: 'button', class: 'tb-btn txt', text: 'Vandaag', onclick: () => {
        calMonth = today.slice(0, 7);
        renderCalendar();
      } }),
      el('button', { type: 'button', class: 'tb-btn', title: 'Vorige maand', 'aria-label': 'Vorige maand', html: P.icon('chevronLeft'), onclick: go(-1) }),
      el('button', { type: 'button', class: 'tb-btn', title: 'Volgende maand', 'aria-label': 'Volgende maand', html: P.icon('chevronRight'), onclick: go(1) }),
      el('h2', { text: MONTHS_LONG[m - 1] + ' ' + y }));
    const month = el('div', { class: 'pj-month' }, WD.map((d) => el('div', { class: 'wd', text: d })));
    const leaves = data.tasks.filter((t) => !sched.byId[t.id].summary);
    for (const date of C.monthGrid(y, m)) {
      const n = S.toDay(date);
      const why = cal.reason(n);
      const cell = el('div', { class: 'pj-day' + (date.slice(0, 7) === calMonth ? '' : ' out') + (why ? ' free' : '') + (date === today ? ' today' : '') },
        el('div', { class: 'dn' }, el('b', { text: String(Number(date.slice(8))) }), why && why !== 'Weekend' ? el('small', { text: why }) : null));
      const todays = leaves.filter((t) => {
        const x = sched.byId[t.id];
        return date >= x.start && date <= x.end && (x.dur === 0 || cal.isWork(n));
      });
      todays.slice(0, 4).forEach((t) => {
        const x = sched.byId[t.id];
        const first = date === x.start || C.weekday(date) === 0 || !cal.isWork(n - 1);
        cell.append(el('button', {
          type: 'button', class: 'pj-chip' + (x.dur === 0 ? ' stone' : '') + (x.critical && data.critical ? ' crit' : '') + (x.pct >= 100 ? ' done' : '') + (first || x.dur === 0 ? '' : ' mid'),
          text: (x.dur === 0 ? '◆ ' : '') + nameOf(t), title: nameOf(t) + '\n' + fmt(x.start) + (x.end !== x.start ? ' t/m ' + fmt(x.end) : ''),
          onclick: () => openDetails(t.id),
        }));
      });
      if (todays.length > 4) cell.append(el('div', { class: 'moretasks', text: '+ ' + (todays.length - 4) + ' meer' }));
      month.append(cell);
    }
    view.replaceChildren(head, month);
  }

  /* ---------- Alles tekenen ---------- */
  function renderStatus() {
    $('st-dates').textContent = sched.count ? 'Begin ' + fmt(sched.start) + ' · einde ' + fmt(sched.end) : 'Begin ' + fmt(S.fromDay(sched.calendar.next(S.toDay(data.start))));
    $('st-days').textContent = sched.count ? 'Doorlooptijd ' + plural(sched.days, 'werkdag', 'werkdagen') : '';
    $('st-pct').textContent = sched.count ? sched.pct + '% gereed' : '';
    $('st-count').textContent = plural(sched.count, 'taak', 'taken') + (data.resources.length ? ' · ' + plural(data.resources.length, 'middel', 'middelen') : '');
    const conflicts = sched.list.filter((x) => x.conflict).length;
    const n = sched.errors.length + conflicts;
    const warn = $('st-warn');
    warn.hidden = !n;
    warn.textContent = plural(n, 'aandachtspunt', 'aandachtspunten');
  }

  function showProblems() {
    const items = [];
    for (const e of sched.errors) {
      const a = taskById(e.task);
      const b = taskById(e.pred);
      items.push(e.reason === 'family'
        ? '“' + nameOf(a) + '” is gekoppeld aan “' + nameOf(b) + '”, maar de ene valt onder de andere. Die koppeling wordt genegeerd.'
        : '“' + nameOf(a) + '” wacht op “' + nameOf(b) + '”, maar die wacht (via andere taken) ook op de eerste. Die koppeling wordt genegeerd.');
    }
    for (const x of sched.list) if (x.conflict) items.push('“' + nameOf(taskById(x.id)) + '” is handmatig gepland op ' + fmt(x.start) + ', vóór haar voorganger klaar is.');
    P.dialog({ title: 'Aandachtspunten in de planning', wide: true, content: el('ul', null, items.map((t) => el('li', { text: t, style: { marginBottom: '8px' } }))) });
  }

  function updateToolbar() {
    const has = !!sel.id;
    for (const id of ['btn-outdent', 'btn-indent', 'btn-up', 'btn-down', 'btn-unlink', 'btn-info', 'btn-del']) $(id).disabled = !has;
    $('btn-link').disabled = !has;
    $('btn-undo').disabled = !undoStack.length;
    $('btn-redo').disabled = !redoStack.length;
    $('btn-critical').classList.toggle('on', !!data.critical);
    $('btn-critical').setAttribute('aria-pressed', String(!!data.critical));
    $('zoom').value = data.zoom;
    $('gantt-tools').hidden = data.view !== 'gantt';
    document.querySelectorAll('.pj-tab').forEach((b) => {
      b.classList.toggle('on', b.dataset.view === data.view);
      b.setAttribute('aria-selected', String(b.dataset.view === data.view));
    });
  }

  function render() {
    plan();
    rows = visible();
    if (sel.id && !taskById(sel.id)) sel = { id: null, col: null };
    for (const id of [...extra]) if (!taskById(id)) extra.delete(id);
    document.body.className = 'app app-project view-' + data.view;
    for (const v of Object.keys(VIEWS)) $('view-' + v).hidden = v !== data.view;
    if (data.view === 'gantt') {
      if (data.split) list.style.width = data.split + 'px';
      renderGrid();
      renderChart();
    } else if (data.view === 'board') renderBoard();
    else if (data.view === 'load') renderLoad();
    else renderCalendar();
    renderStatus();
    updateToolbar();
  }

  function setView(v) {
    if (edit) endEdit(true);
    if (data.view === v) return;
    data.view = v;
    geo = null;
    touch();
    render();
  }
  function setZoom(z) {
    if (data.zoom === z) return;
    data.zoom = z;
    touch();
    render();
  }

  /* ---------- Exporteren, importeren en afdrukken ---------- */
  /* Eén blad met links de takenlijst en rechts het diagram. o.rows = [van, tot) en o.x = [van dag, tot dag) knippen een deel uit. */
  function sheet(o) {
    const H = o.rowH;
    const names = [['#', 28, 'end'], ['Taak', o.nameW, 'start'], ['Duur', 46, 'end'], ['Begin', 58, 'start'], ['Einde', 58, 'start']];
    const left = names.reduce((s, c) => s + c[1], 0);
    const tasks = o.tasks.slice(o.rows[0], o.rows[1]);
    const g = { from: o.x[0], to: o.x[1], ppd: o.ppd, zoom: o.zoom, rowH: H };
    g.cells = scaleCells(g);
    const cw = Math.round((g.to - g.from) * g.ppd);
    const ch = tasks.length * H;
    const top = o.title ? 30 : 0;
    const w = left + cw;
    const h = top + HEAD + ch;
    let s = svgOpen(o.width || w, o.width ? Math.round((h * o.width) / w) : h).replace('viewBox="0 0 ' + (o.width || w) + ' ' + (o.width ? Math.round((h * o.width) / w) : h) + '"', 'viewBox="0 0 ' + w + ' ' + h + '"');
    s += '<rect width="' + w + '" height="' + h + '" fill="#fff"/>';
    if (o.title) s += '<text x="2" y="19" font-size="15" font-weight="700" fill="' + K.ink + '">' + P.esc(o.title) + '</text><text x="' + (w - 2) + '" y="19" font-size="11" text-anchor="end" fill="' + K.text + '">' + P.esc(o.note || '') + '</text>';
    s += '<g transform="translate(0,' + top + ')">';
    /* Koppen en rijen van de lijst */
    s += '<rect width="' + left + '" height="' + HEAD + '" fill="' + K.head + '"/>';
    let x = 0;
    let rules = '';
    for (const [label, cwid, anchor] of names) {
      s += '<text x="' + (anchor === 'end' ? x + cwid - 6 : x + 6) + '" y="28" font-size="11" font-weight="600" text-anchor="' + anchor + '" fill="' + K.text + '">' + label + '</text>';
      x += cwid;
      rules += 'M' + x + ' 0V' + (HEAD + ch);
    }
    tasks.forEach((t, i) => {
      const info = sched.byId[t.id];
      const y = HEAD + i * H + H / 2 + 4;
      const weight = info.summary ? ' font-weight="700"' : '';
      const cells = [
        String(info.index + 1), null, info.dur === 0 && !info.summary ? '◆' : info.dur + ' d',
        fmtShort(info.start), fmtShort(info.end),
      ];
      let cx = 0;
      names.forEach(([, cwid, anchor], k) => {
        if (k === 1) {
          s += '<svg x="' + cx + '" y="' + (HEAD + i * H) + '" width="' + (cwid - 4) + '" height="' + H + '"><text x="' + (6 + t.level * 10) + '" y="' + (H / 2 + 4) + '" font-size="11"' + weight + ' fill="' + K.ink + '">' + P.esc(nameOf(t)) + '</text></svg>';
        } else {
          s += '<text x="' + (anchor === 'end' ? cx + cwid - 6 : cx + 6) + '" y="' + y + '" font-size="11" text-anchor="' + anchor + '" fill="' + (k === 0 ? '#8a8794' : K.text) + '">' + P.esc(cells[k]) + '</text>';
        }
        cx += cwid;
      });
      rules += 'M0 ' + (HEAD + (i + 1) * H) + 'H' + left;
    });
    s += '<path d="' + rules + 'M0 ' + HEAD + 'H' + left + '" stroke="' + K.grid + '" fill="none"/>';
    /* Tijdschaal en diagram */
    s += '<g transform="translate(' + left + ',0)">' + drawScale(g, cw) + '</g>';
    s += '<svg x="' + left + '" y="' + HEAD + '" width="' + cw + '" height="' + ch + '" viewBox="0 ' + o.rows[0] * H + ' ' + cw + ' ' + ch + '">' +
      (o.body || drawBody(o.tasks, g, { width: cw, height: o.tasks.length * H }).svg) + '</svg>';
    s += '<path d="M' + left + ' 0V' + (HEAD + ch) + 'M0 ' + HEAD + 'H' + w + '" stroke="' + K.strong + '" fill="none"/><rect x="0.5" y="0.5" width="' + (w - 1) + '" height="' + (HEAD + ch - 1) + '" fill="none" stroke="' + K.strong + '"/>';
    return { svg: s + '</g></svg>', w, h };
  }

  function exportSheet() {
    plan();
    const tasks = visible();
    const g = chartRange(data.zoom, 0, true);
    const longest = tasks.reduce((m, t) => Math.max(m, nameOf(t).length * 6.2 + t.level * 10), 60);
    return sheet({
      tasks, rows: [0, tasks.length], x: [g.from, g.to], ppd: g.ppd, zoom: g.zoom, rowH: 26,
      nameW: Math.round(P.clamp(longest + 16, 120, 360)), title: doc.title, note: fmt(sched.start) + ' – ' + fmt(sched.end) + ' · ' + sched.pct + '% gereed',
    });
  }
  function exportSVG() {
    if (!data.tasks.length) return P.toast('Er zijn nog geen taken om te exporteren.');
    return P.download(P.safeName(doc.title) + '.svg', '<?xml version="1.0" encoding="UTF-8"?>\n' + exportSheet().svg, 'image/svg+xml');
  }
  function exportPNG() {
    if (!data.tasks.length) return P.toast('Er zijn nog geen taken om te exporteren.');
    const out = exportSheet();
    const scaleBy = Math.min(2, 8000 / out.w, 8000 / out.h);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = Math.round(out.w * scaleBy);
      c.height = Math.round(out.h * scaleBy);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((blob) => (blob ? P.download(P.safeName(doc.title) + '.png', blob, 'image/png') : P.toast('De afbeelding kon niet worden gemaakt.')), 'image/png');
    };
    img.onerror = () => P.toast('De afbeelding kon niet worden gemaakt.');
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(out.svg);
    return undefined;
  }
  function exportCSV() {
    plan();
    P.download(P.safeName(doc.title) + '.csv', '\ufeff' + S.toCSV(S.toRows(data, sched)), 'text/csv;charset=utf-8');
  }
  function exportXML() {
    plan();
    P.download(P.safeName(doc.title) + '.xml', S.toMSPDI(data, sched, doc.title), 'application/xml');
  }

  /* Voegt taken uit een CSV-bestand toe onder aan de lijst. */
  async function importCSV() {
    const file = await P.pickFile('.csv,.tsv,.txt,text/csv');
    if (!file) return;
    const got = S.fromRows(S.parseCSV(await file.text()), env);
    if (!got.tasks.length) return P.toast('In “' + file.name + '” zijn geen taken gevonden.');
    change(() => adopt(got));
    P.toast(plural(got.tasks.length, 'taak', 'taken') + ' toegevoegd uit ' + file.name);
  }
  /* Neemt ingelezen taken over; middelen met een bekende naam worden hergebruikt. */
  function adopt(got) {
    const map = new Map();
    for (const r of got.resources) {
      const have = data.resources.find((q) => q.name.toLowerCase() === r.name.toLowerCase());
      if (have) map.set(r.id, have.id);
      else data.resources.push(r);
    }
    for (const t of got.tasks) t.res = t.res.map((id) => map.get(id) || id);
    if (!data.tasks.length && got.start) data.start = got.start;
    data.tasks.push(...got.tasks);
    data = doc.data = S.normalize(data, env);
  }
  async function importXML() {
    const file = await P.pickFile('.xml,application/xml,text/xml');
    if (!file) return;
    const got = S.fromMSPDI(await file.text(), env);
    if (!got || !got.project.tasks.length) return P.toast('“' + file.name + '” is geen projectbestand in het XML-formaat van Microsoft Project.', 6000);
    const made = P.store.create('project', got.title || file.name.replace(/\.xml$/i, ''), S.normalize({ ...got.project, zoom: 'week' }, env));
    if (made) location.href = P.urlFor(made);
  }

  /* Bladen voor de printer: de takenlijst met het diagram, geknipt in stukken die op liggend A4 passen. */
  function buildPrint() {
    const host = $('print');
    host.textContent = '';
    plan();
    if (data.view !== 'gantt' || !data.tasks.length) return;
    const tasks = visible();
    const PAGE_W = 1047;
    const PAGE_H = 700;
    const H = 22;
    const nameW = 220;
    const left = 28 + nameW + 46 + 58 + 58;
    const chartW = PAGE_W - left;
    const perPage = Math.floor((PAGE_H - 30 - HEAD) / H);
    /* Kies de tijdschaal zo dat het diagram op hooguit drie bladen naast elkaar past. */
    let zoom = data.zoom;
    let g = chartRange(zoom, 0, true);
    while ((g.to - g.from) * g.ppd * 0.8 > chartW * 3 && ZOOMS.indexOf(zoom) < ZOOMS.length - 1) {
      zoom = ZOOMS[ZOOMS.indexOf(zoom) + 1];
      g = chartRange(zoom, 0, true);
    }
    const ppd = g.ppd * 0.8;
    const perX = Math.floor(chartW / ppd);
    const pagesX = Math.max(1, Math.ceil((g.to - g.from) / perX));
    const pagesY = Math.max(1, Math.ceil(tasks.length / perPage));
    let n = 0;
    for (let py = 0; py < pagesY; py++) {
      for (let px = 0; px < pagesX; px++) {
        n++;
        const from = g.from + px * perX;
        const out = sheet({
          tasks, rows: [py * perPage, Math.min(tasks.length, (py + 1) * perPage)], x: [from, from + perX], ppd, zoom, rowH: H, nameW,
          title: doc.title, note: fmt(sched.start) + ' – ' + fmt(sched.end) + ' · blad ' + n + ' van ' + pagesX * pagesY, width: PAGE_W,
        });
        host.append(el('div', { class: 'print-page', html: out.svg }));
      }
    }
  }
  window.addEventListener('beforeprint', buildPrint);

  /* ---------- Werkbalk en sneltoetsen ---------- */
  $('btn-task').addEventListener('click', () => addTask({}));
  $('btn-stone').addEventListener('click', () => addTask({ stone: true }));
  $('btn-outdent').addEventListener('click', () => shift(-1));
  $('btn-indent').addEventListener('click', () => shift(1));
  $('btn-up').addEventListener('click', () => moveTask(-1));
  $('btn-down').addEventListener('click', () => moveTask(1));
  $('btn-link').addEventListener('click', linkSelected);
  $('btn-unlink').addEventListener('click', unlinkSelected);
  $('btn-info').addEventListener('click', () => needSel() && openDetails(sel.id));
  $('btn-del').addEventListener('click', removeTasks);
  $('btn-undo').addEventListener('click', undo);
  $('btn-redo').addEventListener('click', redo);
  $('btn-today').addEventListener('click', () => scrollToDay(S.toDay(C.today())));
  $('zoom').addEventListener('change', () => setZoom($('zoom').value));
  $('btn-critical').addEventListener('click', toggleCritical);
  $('st-warn').addEventListener('click', showProblems);
  document.querySelectorAll('.pj-tab').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  for (const b of document.querySelectorAll('#toolbar .tb-btn')) b.addEventListener('mousedown', (e) => e.preventDefault());

  function toggleCritical() {
    data.critical = !data.critical;
    touch();
    render();
    if (data.critical) {
      const n = sched.list.filter((x) => !x.summary && x.critical).length;
      P.toast(n ? plural(n, 'taak bepaalt', 'taken bepalen') + ' de einddatum. Vertraging daar schuift het hele project op.' : 'Er zijn geen taken meer die de einddatum bepalen.', 5000);
    }
  }

  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const key = e.key.toLowerCase();
    const typing = e.target.closest('input, textarea, select');
    if (key === 's') {
      e.preventDefault();
      common.save(e.shiftKey);
    } else if (!typing && !edit && !document.querySelector('dialog[open]')) {
      if (key === 'z' || key === 'y') {
        e.preventDefault();
        if (key === 'y' || e.shiftKey) redo();
        else undo();
      } else if (key === 'd') {
        e.preventDefault();
        duplicate();
      }
    }
  });
  window.addEventListener('resize', P.debounce(() => data.view === 'gantt' && !edit && renderChart(), 150));

  /* ---------- Bestand ---------- */
  const common = P.fileMenuCommon(doc, () => {
    if (edit) endEdit(true);
    touch.flush();
    doc.data = data;
  });
  if (common.pdf) {
    const pdf = common.pdf.action;
    common.pdf.action = () => {
      buildPrint();
      pdf();
    };
  }
  const verb = P.exportVerb;
  P.mountAppBar({
    type: 'project', doc, onTitle: touch, file: common,
    menus: [
      {
        label: 'Bestand',
        items: () => [
          common.newDoc,
          common.openPillar,
          '-',
          common.savePillar,
          common.saveAs,
          { label: 'Takenlijst ' + verb.toLowerCase() + ' als CSV (.csv)', icon: 'download', action: exportCSV },
          { label: verb + ' voor Microsoft Project (.xml)', icon: 'download', action: exportXML },
          { label: 'Diagram ' + verb.toLowerCase() + ' als afbeelding (.png)', icon: 'image', action: exportPNG },
          { label: 'Diagram ' + verb.toLowerCase() + ' als tekening (.svg)', icon: 'image', action: exportSVG },
          common.pdf,
          '-',
          { label: 'Taken importeren uit CSV…', icon: 'upload', action: importCSV },
          { label: 'Microsoft Project-bestand (.xml) openen…', icon: 'upload', action: importXML },
          '-',
          { label: 'Afdrukken of opslaan als pdf', icon: 'print', kbd: 'Ctrl+P', action: () => window.print() },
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
          { label: 'Nieuwe taak', icon: 'plus', action: () => addTask({}) },
          { label: 'Taak invoegen boven de gekozen taak', icon: 'plus', kbd: 'Insert', disabled: !sel.id, action: () => addTask({ above: true }) },
          { label: 'Nieuwe mijlpaal', icon: 'diamond', action: () => addTask({ stone: true }) },
          { label: 'Dupliceren', icon: 'copy', kbd: 'Ctrl+D', disabled: !sel.id, action: duplicate },
          { label: 'Verwijderen', icon: 'trash', danger: true, disabled: !sel.id, action: removeTasks },
          '-',
          { label: 'Inspringen', icon: 'indent', kbd: 'Alt+Shift+→', disabled: !sel.id, action: () => shift(1) },
          { label: 'Uitspringen', icon: 'outdent', kbd: 'Alt+Shift+←', disabled: !sel.id, action: () => shift(-1) },
          { label: 'Omhoog verplaatsen', icon: 'arrowUp', kbd: 'Alt+Shift+↑', disabled: !sel.id, action: () => moveTask(-1) },
          { label: 'Omlaag verplaatsen', icon: 'arrowDown', kbd: 'Alt+Shift+↓', disabled: !sel.id, action: () => moveTask(1) },
          '-',
          { label: 'Taken koppelen', icon: 'link', disabled: !sel.id, action: linkSelected },
          { label: 'Taken ontkoppelen', icon: 'unlink', disabled: !sel.id, action: unlinkSelected },
          { label: 'Taakgegevens…', icon: 'edit', disabled: !sel.id, action: () => openDetails(sel.id) },
        ],
      },
      {
        label: 'Weergave',
        items: () => [
          ...Object.keys(VIEWS).map((v) => ({ label: VIEWS[v], checked: data.view === v, action: () => setView(v) })),
          '-',
          { head: 'Tijdschaal' },
          ...ZOOMS.map((z) => ({ label: ZOOM_NAMES[z], checked: data.zoom === z, action: () => setZoom(z) })),
          '-',
          { label: 'Kritiek pad tonen', icon: 'flag', checked: !!data.critical, action: toggleCritical },
          {
            label: 'Basislijn tonen', checked: !!data.showBaseline, disabled: !data.baseline,
            action: () => {
              data.showBaseline = !data.showBaseline;
              touch();
              render();
            },
          },
          '-',
          { label: 'Alles inklappen', action: () => fold(true) },
          { label: 'Alles uitklappen', action: () => fold(false) },
          { label: 'Naar vandaag', icon: 'calendar', disabled: data.view !== 'gantt', action: () => scrollToDay(S.toDay(C.today())) },
        ],
      },
      {
        label: 'Project',
        items: () => [
          { label: 'Projectinstellingen…', icon: 'settings', action: openSettings },
          { label: 'Middelen en belasting', icon: 'users', action: () => setView('load') },
          '-',
          { label: data.baseline ? 'Basislijn opnieuw vastleggen' : 'Basislijn vastleggen', icon: 'flag', disabled: !data.tasks.length, action: setBaseline },
          { label: 'Basislijn wissen', icon: 'clear', disabled: !data.baseline, action: clearBaseline },
          '-',
          { label: 'Aandachtspunten tonen', icon: 'warn', disabled: $('st-warn').hidden, action: showProblems },
        ],
      },
    ],
  });

  function fold(closed) {
    if (edit) endEdit(true);
    data.tasks.forEach((t, i) => {
      if (closed && S.isSummary(data.tasks, i)) t.collapsed = true;
      else delete t.collapsed;
    });
    touch();
    render();
  }

  P.hydrateIcons();
  render();
  P.showStatus(doc, 'Nieuw project');
  if (P.showFlash) P.showFlash();
  if (rows.length) select(rows[0].id, 'name');
})();
