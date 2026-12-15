/* Pillar Base — database met tabellen, velden en records */
(function () {
  'use strict';
  const P = Pillar;
  const T = PillarTable;
  const el = P.el;
  const $ = (id) => document.getElementById(id);

  const WIDTHS = { text: 190, long: 250, number: 110, money: 120, date: 120, bool: 100, choice: 150, link: 210, ref: 180 };
  const TYPE_ICONS = { text: 'A', long: '¶', number: '#', money: '€', date: 'calendar', bool: 'check', choice: 'chevronDown', link: 'link', ref: 'table' };
  const TINTS = ['#dce8fa', '#d5efe9', '#fbe3ea', '#fbedc4', '#e4e0fa', '#e3ecd0', '#f5dcf0', '#e8e6e0'];
  const typeIcon = (type) => (TYPE_ICONS[type].length === 1 ? '<span class="ty">' + TYPE_ICONS[type] + '</span>' : P.icon(TYPE_ICONS[type]));
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

  /* ---------- Gegevensmodel ----------
     database = { tables: [tabel], cur: tabel-id }
     tabel    = { id, name, fields: [veld], rows: [record], sort: { f, dir } | null, filters: [{ f, op, value }], hidden: [veld-id] }
     veld     = { id, name, type, options (keuzelijst), table (verwijzing), w (breedte) }
     record   = { id, [veld-id]: waarde } */
  const field = (name, type, extra) => ({ id: P.uid(), name, type: type || 'text', ...extra });
  const makeTable = (name, fields, rows) => ({
    id: P.uid(), name, fields, sort: null, filters: [], hidden: [],
    rows: (rows || []).map((values) => {
      const r = { id: P.uid() };
      values.forEach((v, i) => {
        if (!T.isEmpty(v)) r[fields[i].id] = v;
      });
      return r;
    }),
  });

  const templates = {
    blank: {
      title: 'Naamloze database',
      data: () => ({ tables: [makeTable('Tabel 1', [field('Naam'), field('Notities', 'long')])] }),
    },
    klanten: {
      title: 'Klanten en orders',
      data: () => {
        const klanten = makeTable('Klanten', [
          field('Naam'), field('Contactpersoon'), field('E-mail', 'link'), field('Telefoon'), field('Plaats'),
          field('Status', 'choice', { options: ['Prospect', 'Actief', 'Inactief'] }), field('Klant sinds', 'date'),
        ], [
          ['Bakkerij Zoet', 'Anna Zoet', 'anna@bakkerijzoet.example', '010 123 45 67', 'Rotterdam', 'Actief', '2023-03-14'],
          ['Fietsenwinkel De Ketting', 'Bram de Boer', 'bram@deketting.example', '030 765 43 21', 'Utrecht', 'Actief', '2024-09-02'],
          ['Hoveniersbedrijf Groen', 'Carla Groen', 'info@hoveniergroen.example', '06 12 34 56 78', 'Amersfoort', 'Prospect', ''],
          ['Studio Lijn', 'Daan Visser', 'daan@studiolijn.example', '020 555 01 23', 'Amsterdam', 'Actief', '2025-01-20'],
          ['Tandartspraktijk Wit', 'Eva Wit', 'praktijk@tandartswit.example', '050 222 33 44', 'Groningen', 'Inactief', '2021-06-01'],
        ]);
        const k = klanten.rows.map((r) => r.id);
        const orders = makeTable('Orders', [
          field('Omschrijving'), field('Klant', 'ref', { table: klanten.id }), field('Datum', 'date'), field('Bedrag', 'money'), field('Betaald', 'bool'),
          field('Status', 'choice', { options: ['Offerte', 'Besteld', 'Geleverd'] }),
        ], [
          ['Nieuwe website', k[0], '2026-10-06', 2450, true, 'Geleverd'],
          ['Onderhoud vierde kwartaal', k[0], '2026-11-02', 380, false, 'Besteld'],
          ['Kassasysteem koppelen', k[1], '2026-11-17', 1290.5, false, 'Besteld'],
          ['Huisstijl en logo', k[3], '2026-09-12', 1850, true, 'Geleverd'],
          ['Drukwerk visitekaartjes', k[3], '2026-12-01', 145, false, 'Offerte'],
          ['Offerte tuinontwerp-app', k[2], '2026-12-08', 3200, false, 'Offerte'],
        ]);
        return { tables: [klanten, orders] };
      },
    },
    inventaris: {
      title: 'Inventaris',
      data: () => ({
        tables: [makeTable('Artikelen', [
          field('Artikel'), field('Categorie', 'choice', { options: ['Computer', 'Meubilair', 'Gereedschap', 'Overig'] }), field('Aantal', 'number'),
          field('Waarde per stuk', 'money'), field('Aangeschaft', 'date'), field('Locatie'), field('In gebruik', 'bool'), field('Opmerking', 'long'),
        ], [
          ['Laptop 14 inch', 'Computer', 4, 1149, '2025-02-10', 'Kantoor', true, ''],
          ['Beeldscherm 27 inch', 'Computer', 6, 289, '2024-08-21', 'Kantoor', true, 'Twee stuks hebben een nieuwe kabel nodig.'],
          ['Zit-sta-bureau', 'Meubilair', 4, 520, '2023-11-03', 'Kantoor', true, ''],
          ['Bureaustoel', 'Meubilair', 5, 310, '2023-11-03', 'Kantoor', true, ''],
          ['Accuboormachine', 'Gereedschap', 1, 179, '2022-04-15', 'Magazijn', true, ''],
          ['Beamer', 'Overig', 1, 640, '2021-01-12', 'Magazijn', false, 'Lamp is aan vervanging toe.'],
        ])],
      }),
    },
  };

  /* ---------- Database laden ---------- */
  const doc = P.openDoc('base', templates);
  if (!doc) return;
  let data = doc.data;
  function normalize(d) {
    const obj = (v) => v && typeof v === 'object';
    if (!obj(d) || !Array.isArray(d.tables) || !d.tables.length) d = templates.blank.data();
    d.tables = d.tables.filter(obj);
    for (const t of d.tables) {
      t.id = String(t.id || P.uid());
      t.name = String(t.name || 'Tabel');
      t.fields = (Array.isArray(t.fields) ? t.fields : []).filter(obj).map((f) => ({
        id: String(f.id || P.uid()), name: String(f.name || 'Veld'), type: T.TYPES[f.type] ? f.type : 'text',
        ...(f.type === 'choice' ? { options: (Array.isArray(f.options) ? f.options : []).map(String) } : {}),
        ...(f.type === 'ref' ? { table: String(f.table || '') } : {}),
        ...(f.w > 0 ? { w: P.clamp(Math.round(f.w), 60, 640) } : {}),
      }));
      if (!t.fields.length) t.fields.push(field('Naam'));
      t.rows = (Array.isArray(t.rows) ? t.rows : []).filter(obj);
      for (const r of t.rows) r.id = String(r.id || P.uid());
      const known = new Set(t.fields.map((f) => f.id));
      t.sort = obj(t.sort) && known.has(t.sort.f) ? { f: t.sort.f, dir: t.sort.dir === 'desc' ? 'desc' : 'asc' } : null;
      t.filters = (Array.isArray(t.filters) ? t.filters : []).filter((x) => obj(x) && known.has(x.f) && T.OPS[x.op]).map((x) => ({ f: x.f, op: x.op, value: x.value == null ? '' : String(x.value) }));
      t.hidden = (Array.isArray(t.hidden) ? t.hidden : []).filter((id) => known.has(id));
    }
    return d;
  }
  data = doc.data = normalize(data);

  let tb = data.tables.find((t) => t.id === data.cur) || data.tables[0];
  let sel = { r: null, f: null }; /* gekozen cel; f is leeg als de hele rij is gekozen */
  let edit = null; /* de cel die wordt bewerkt: { r, f, input } */
  let query = '';
  let fresh = new Set(); /* nieuwe records blijven in beeld, ook als een filter ze zou verbergen */
  let order = []; /* de rijen zoals ze nu in beeld staan */

  const grid = $('grid');
  const scroll = $('scroll');
  const search = $('q');
  const touch = P.autosave(doc, () => data);

  /* ---------- Ongedaan maken ---------- */
  const undoStack = [];
  const redoStack = [];
  function mark() {
    const snap = JSON.stringify(data);
    redoStack.length = 0;
    /* Bij heel grote databases kost een kopie per wijziging te veel geheugen. */
    if (snap.length > 3e6) return (undoStack.length = 0);
    undoStack.push(snap);
    if (undoStack.length > 40) undoStack.shift();
  }
  function restore(from, to) {
    if (edit) endEdit(false);
    if (!from.length) return P.toast(from === undoStack ? 'Er is niets om ongedaan te maken.' : 'Er is niets om opnieuw te doen.');
    to.push(JSON.stringify(data));
    data = doc.data = JSON.parse(from.pop());
    tb = data.tables.find((t) => t.id === tb.id) || data.tables[0];
    fresh = new Set();
    touch();
    renderAll();
  }
  const undo = () => restore(undoStack, redoStack);
  const redo = () => restore(redoStack, undoStack);

  /* ---------- Waarden tonen ---------- */
  const tableById = (id) => data.tables.find((t) => t.id === id) || null;
  function label(tableId, rowId, depth) {
    const t = tableById(tableId);
    const r = t && t.rows.find((x) => x.id === rowId);
    if (!r) return '';
    return show(t.fields[0], r, (depth || 0) + 1) || '(naamloos)';
  }
  /* De tekst van een waarde zoals die in beeld staat. */
  function show(f, r, depth) {
    const v = r[f.id];
    if (f.type === 'ref') return T.isEmpty(v) || depth > 3 ? '' : label(f.table, v, depth);
    if (f.type === 'bool') return v === true ? 'Ja' : '';
    return T.format(f.type, v);
  }
  const fields = () => tb.fields.filter((f) => !tb.hidden.includes(f.id));
  const fieldById = (id) => tb.fields.find((f) => f.id === id) || null;
  const width = (f) => f.w || WIDTHS[f.type];

  function visibleRows() {
    const q = query.trim().toLowerCase();
    const shown = fields();
    const filters = tb.filters.map((x) => ({ x, f: fieldById(x.f) })).filter((p) => p.f);
    const pass = (r) => filters.every(({ x, f }) => T.matches(f.type, r[f.id], x, show(f, r))) && (!q || shown.some((f) => show(f, r).toLowerCase().includes(q)));
    const rows = tb.rows.filter((r) => !fresh.has(r.id) && pass(r));
    const sf = tb.sort && fieldById(tb.sort.f);
    if (sf) rows.sort((a, b) => T.compare(sf.type, a[sf.id], b[sf.id], tb.sort.dir, show(sf, a), show(sf, b)));
    return rows.concat(tb.rows.filter((r) => fresh.has(r.id)));
  }

  function cellContent(td, f, r) {
    const v = r[f.id];
    td.textContent = '';
    td.className = 't-' + f.type;
    if (f.type === 'bool') {
      td.append(el('button', {
        type: 'button', class: 'box' + (v === true ? ' on' : ''), tabindex: '-1', role: 'checkbox', 'aria-checked': String(v === true), 'aria-label': f.name, html: v === true ? P.icon('tick') : '',
        onclick: (e) => {
          e.stopPropagation();
          select(r.id, f.id);
          setValue(r, f, v !== true);
        },
      }));
      return;
    }
    if (T.isEmpty(v)) return;
    if (f.type === 'choice') {
      const i = (f.options || []).indexOf(v);
      td.append(el('span', { class: 'pill', text: v, style: { background: TINTS[i < 0 ? TINTS.length - 1 : i % (TINTS.length - 1)] } }));
    } else if (f.type === 'ref') {
      const text = label(f.table, v);
      if (text) td.append(el('span', { class: 'pill ref', text }));
    } else if (f.type === 'link') {
      const href = T.href(v);
      td.append(href ? el('a', { href, target: '_blank', rel: 'noopener noreferrer', tabindex: '-1', text: v, title: 'Openen: ' + v }) : String(v));
    } else if (f.type === 'long') td.append(String(v).split('\n')[0] + (String(v).includes('\n') ? ' …' : ''));
    else td.append(T.format(f.type, v));
  }

  /* ---------- Het raster ---------- */
  function renderGrid() {
    if (edit) endEdit(true);
    const shown = fields();
    order = visibleRows();
    grid.textContent = '';
    grid.style.width = 62 + shown.reduce((n, f) => n + width(f), 0) + 44 + 'px';

    const cols = el('colgroup', null, el('col', { style: { width: '62px' } }), shown.map((f) => el('col', { 'data-f': f.id, style: { width: width(f) + 'px' } })), el('col', { style: { width: '44px' } }));
    const head = el('tr', null, el('th', { class: 'num' }));
    for (const f of shown) {
      const sorted = tb.sort && tb.sort.f === f.id;
      const filtered = tb.filters.some((x) => x.f === f.id);
      const btn = el('button', { type: 'button', class: 'th-btn', title: f.name + ' · ' + T.TYPES[f.type], html: typeIcon(f.type) },
        el('span', { class: 'name', text: f.name }),
        filtered ? el('span', { class: 'mark', html: P.icon('filter'), title: 'Gefilterd' }) : null,
        sorted ? el('span', { class: 'mark', html: P.icon(tb.sort.dir === 'desc' ? 'arrowDown' : 'arrowUp'), title: 'Gesorteerd' }) : null,
        el('span', { class: 'chev', html: P.icon('chevronDown') })
      );
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const r = btn.getBoundingClientRect();
        P.showMenu(fieldMenu(f), r.left, r.bottom + 2, btn);
      });
      const grip = el('span', { class: 'grip', title: 'Sleep om de breedte te wijzigen' });
      grip.addEventListener('mousedown', (e) => resize(e, f));
      head.append(el('th', { 'data-f': f.id, scope: 'col' }, btn, grip));
    }
    head.append(el('th', { class: 'add' }, el('button', { type: 'button', title: 'Veld toevoegen', 'aria-label': 'Veld toevoegen', html: P.icon('plus'), onclick: () => editField(null) })));

    const body = el('tbody');
    order.forEach((r, i) => body.append(rowNode(r, i, shown)));
    const add = el('tr', { class: 'new', onclick: () => addRow() }, el('td', { class: 'num', html: P.icon('plus') }), el('td', { colspan: String(shown.length + 1), text: 'Nieuw record' }));
    body.append(add);

    grid.append(cols, el('thead', null, head), body, el('tfoot', { id: 'foot' }));
    renderFoot();
    paintSel();
    renderStatus();

    const none = !tb.rows.length;
    $('empty').hidden = !none;
    if (none) {
      $('empty').textContent = '';
      $('empty').append(el('strong', { text: 'Deze tabel is nog leeg' }), 'Klik op Nieuw record, plak rijen uit een spreadsheet (Ctrl+V) of importeer een CSV-bestand via het menu Bestand.');
    }
  }
  function rowNode(r, i, shown) {
    const open = el('button', {
      type: 'button', class: 'open', tabindex: '-1', title: 'Record openen als formulier', 'aria-label': 'Record ' + (i + 1) + ' openen', html: P.icon('edit'),
      onclick: (e) => {
        e.stopPropagation();
        openRecord(r);
      },
    });
    const tr = el('tr', { 'data-r': r.id }, el('td', { class: 'num' }, el('span', { class: 'n', text: String(i + 1) }), open));
    for (const f of shown) {
      const td = el('td', { 'data-f': f.id });
      cellContent(td, f, r);
      tr.append(td);
    }
    tr.append(el('td', { class: 'pad' }));
    return tr;
  }
  function renderFoot() {
    const foot = $('foot');
    if (!foot) return;
    foot.textContent = '';
    const shown = fields();
    if (!shown.some((f) => f.type === 'number' || f.type === 'money') || !order.length) return;
    const tr = el('tr', null, el('td', { class: 'num', text: 'Σ', title: 'Som van de records in beeld' }));
    for (const f of shown) {
      const numeric = f.type === 'number' || f.type === 'money';
      const s = numeric ? T.summarize(order.map((r) => r[f.id])) : null;
      tr.append(el('td', { class: numeric ? 't-number' : '', text: s && s.count ? T.format(f.type, s.sum) : '', title: s && s.count ? 'Som van ' + f.name : null }));
    }
    tr.append(el('td'));
    foot.append(tr);
  }
  function renderStatus() {
    const total = tb.rows.length;
    $('st-rows').textContent = order.length === total ? plural(total, 'record', 'records') : order.length + ' van ' + plural(total, 'record', 'records');
    const f = sel.f && fieldById(sel.f);
    let text = '';
    if (f && (f.type === 'number' || f.type === 'money') && order.length) {
      const s = T.summarize(order.map((r) => r[f.id]));
      if (s.count) text = f.name + ': som ' + T.format(f.type, s.sum) + ' · gemiddelde ' + T.format(f.type, Math.round(s.avg * 100) / 100) + ' · laagste ' + T.format(f.type, s.min) + ' · hoogste ' + T.format(f.type, s.max);
    } else if (f && order.length) {
      const filled = order.filter((r) => (f.type === 'bool' ? r[f.id] === true : !T.isEmpty(r[f.id]))).length;
      text = f.name + ': ' + filled + ' van ' + order.length + (f.type === 'bool' ? ' aangevinkt' : ' ingevuld');
    }
    $('st-sum').textContent = text;
    $('lbl-filter').textContent = tb.filters.length ? 'Filter (' + tb.filters.length + ')' : 'Filter';
    $('btn-filter').classList.toggle('on', tb.filters.length > 0);
    const sf = tb.sort && fieldById(tb.sort.f);
    $('lbl-sort').textContent = sf ? 'Gesorteerd op ' + sf.name : 'Sorteren';
    $('btn-sort').classList.toggle('on', !!sf);
    $('lbl-fields').textContent = tb.hidden.length ? 'Velden (' + tb.hidden.length + ' verborgen)' : 'Velden';
    $('btn-fields').classList.toggle('on', tb.hidden.length > 0);
  }

  const trOf = (rowId) => grid.querySelector('tr[data-r="' + rowId + '"]');
  const tdOf = (rowId, fieldId) => grid.querySelector('tr[data-r="' + rowId + '"] > td[data-f="' + fieldId + '"]');
  function paintSel() {
    for (const n of grid.querySelectorAll('.sel, .rowsel')) n.classList.remove('sel', 'rowsel');
    if (!sel.r) return;
    const tr = trOf(sel.r);
    if (!tr) return (sel = { r: null, f: null });
    if (!sel.f) tr.classList.add('rowsel');
    else {
      const td = tdOf(sel.r, sel.f);
      if (td) td.classList.add('sel');
    }
  }
  function select(rowId, fieldId, keepFocus) {
    if (edit) endEdit(true);
    sel = { r: rowId, f: fieldId || null };
    paintSel();
    renderStatus();
    const node = fieldId ? tdOf(rowId, fieldId) : trOf(rowId);
    if (node) {
      /* Houd de cel vrij van de vaste kop, de voet en de rijnummers. */
      const box = scroll.getBoundingClientRect();
      const r = node.getBoundingClientRect();
      if (r.top < box.top + 36) scroll.scrollTop -= box.top + 36 - r.top;
      else if (r.bottom > box.bottom - 34) scroll.scrollTop += r.bottom - (box.bottom - 34);
      if (fieldId && r.left < box.left + 62) scroll.scrollLeft -= box.left + 62 - r.left;
      else if (fieldId && r.right > box.right - 4) scroll.scrollLeft += r.right - (box.right - 4);
    }
    if (!keepFocus) scroll.focus({ preventScroll: true });
  }
  function moveSel(dr, dc) {
    const shown = fields();
    if (!sel.r) return order.length && select(order[0].id, shown[0].id);
    const ri = P.clamp(order.findIndex((r) => r.id === sel.r) + dr, 0, order.length - 1);
    let ci = shown.findIndex((f) => f.id === sel.f);
    ci = P.clamp((ci < 0 ? 0 : ci) + dc, 0, shown.length - 1);
    select(order[ri].id, sel.f || dc ? shown[ci].id : null);
  }

  /* ---------- Waarden wijzigen ---------- */
  function setValue(r, f, value) {
    const old = r[f.id];
    if ((T.isEmpty(old) && T.isEmpty(value)) || old === value) return;
    mark();
    if (T.isEmpty(value) || value === false) delete r[f.id];
    else r[f.id] = value;
    touch();
    refreshCells(r, f);
  }
  /* Werkt de cel bij en alles wat ervan afhangt, zonder de rijen opnieuw te sorteren. */
  function refreshCells(r, f) {
    const td = tdOf(r.id, f.id);
    if (td) {
      cellContent(td, f, r);
      if (sel.r === r.id && sel.f === f.id) td.classList.add('sel');
    }
    /* Verwijzingen in deze tabel naar dit record tonen de naam uit het eerste veld. */
    if (f === tb.fields[0]) {
      for (const g of fields().filter((x) => x.type === 'ref' && x.table === tb.id)) {
        for (const row of order) if (row[g.id] === r.id && tdOf(row.id, g.id)) cellContent(tdOf(row.id, g.id), g, row);
      }
    }
    renderFoot();
    renderStatus();
  }

  function startEdit(typed) {
    const r = tb.rows.find((x) => x.id === sel.r);
    const f = sel.f && fieldById(sel.f);
    const td = r && f && tdOf(r.id, f.id);
    if (!td || edit) return;
    if (f.type === 'bool') return setValue(r, f, r[f.id] !== true);
    let input;
    if (f.type === 'choice' || f.type === 'ref') {
      const options = f.type === 'choice'
        ? (f.options || []).concat(!T.isEmpty(r[f.id]) && !(f.options || []).includes(r[f.id]) ? [r[f.id]] : []).map((o) => [o, o])
        : ((tableById(f.table) || { rows: [] }).rows.map((x) => [x.id, label(f.table, x.id)]).sort((a, b) => a[1].localeCompare(b[1], 'nl')));
      input = el('select', null, el('option', { value: '', text: '' }), options.map(([v, text]) => el('option', { value: v, text, selected: v === r[f.id] })));
      input.addEventListener('change', () => endEdit(true));
    } else if (f.type === 'long') {
      input = el('textarea', { rows: '4' });
      input.value = typed != null ? typed : r[f.id] || '';
    } else if (f.type === 'date') {
      input = el('input', { type: 'date', value: r[f.id] || '' });
    } else {
      input = el('input', { type: 'text', inputmode: f.type === 'number' || f.type === 'money' ? 'decimal' : null });
      input.value = typed != null ? typed : T.editText(f.type, r[f.id]);
    }
    input.className = 'cell-edit';
    edit = { r, f, input };
    td.textContent = '';
    td.classList.add('editing');
    td.append(input);
    input.focus();
    if (typed == null && input.select && f.type !== 'date') input.select();
    else if (input.setSelectionRange && f.type !== 'date') input.setSelectionRange(input.value.length, input.value.length);
    if (f.type !== 'date' && input.tagName === 'SELECT' && input.showPicker) {
      try {
        input.showPicker();
      } catch (e) { /* alleen na een klik toegestaan */ }
    }
    input.addEventListener('blur', () => edit && edit.input === input && endEdit(true));
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        endEdit(false);
        scroll.focus({ preventScroll: true });
      } else if (e.key === 'Enter' && !(f.type === 'long' && e.shiftKey)) {
        e.preventDefault();
        endEdit(true);
        moveSel(1, 0);
      } else if (e.key === 'Tab') {
        e.preventDefault();
        endEdit(true);
        moveSel(0, e.shiftKey ? -1 : 1);
      }
    });
  }
  function endEdit(save) {
    if (!edit) return;
    const { r, f, input } = edit;
    edit = null;
    const td = tdOf(r.id, f.id);
    let value = r[f.id];
    if (save) {
      const raw = input.value;
      if (f.type === 'choice' || f.type === 'ref') value = raw;
      else {
        value = T.parse(f.type, raw);
        if ((f.type === 'number' || f.type === 'money') && raw.trim() && value === '') {
          P.toast('“' + raw.trim() + '” is geen getal; de oude waarde blijft staan.');
          value = r[f.id];
        }
      }
    }
    if (td) td.classList.remove('editing');
    const before = JSON.stringify(r[f.id] == null ? '' : r[f.id]);
    if (save && JSON.stringify(value == null ? '' : value) !== before) setValue(r, f, value);
    else if (td) {
      cellContent(td, f, r);
      if (sel.r === r.id && sel.f === f.id) td.classList.add('sel');
    }
  }

  function addRow(values, quiet) {
    if (edit) endEdit(true);
    mark();
    const r = { id: P.uid(), ...(values || {}) };
    tb.rows.push(r);
    fresh.add(r.id);
    touch();
    if (!quiet) {
      renderAll();
      select(r.id, fields()[0].id);
    }
    return r;
  }
  function deleteRow(r) {
    if (edit) endEdit(false);
    mark();
    const i = order.indexOf(r);
    tb.rows = tb.rows.filter((x) => x !== r);
    /* Verwijzingen naar dit record worden leeg. */
    for (const t of data.tables) for (const f of t.fields) if (f.type === 'ref' && f.table === tb.id) for (const row of t.rows) if (row[f.id] === r.id) delete row[f.id];
    touch();
    renderAll();
    const next = order[Math.min(i, order.length - 1)];
    if (next) select(next.id, null);
    P.toast('Record verwijderd. Ctrl+Z haalt het terug.');
  }
  function duplicateRow(r) {
    const copy = { ...r };
    delete copy.id;
    const made = addRow(copy, true);
    tb.rows.splice(tb.rows.indexOf(r) + 1, 0, tb.rows.pop());
    renderAll();
    select(made.id, fields()[0].id);
  }

  /* ---------- Muis en toetsenbord in het raster ---------- */
  grid.addEventListener('mousedown', (e) => {
    const td = e.target.closest('td');
    const tr = td && td.closest('tr[data-r]');
    if (!tr || e.target.closest('.cell-edit, .open, .box')) return;
    if (e.button !== 0) return;
    const again = sel.r === tr.dataset.r && sel.f && sel.f === td.dataset.f && !e.target.closest('a');
    e.preventDefault();
    if (td.dataset.f) {
      if (again && !edit) return startEdit();
      select(tr.dataset.r, td.dataset.f);
    } else if (td.classList.contains('num')) select(tr.dataset.r, null);
  });
  grid.addEventListener('dblclick', (e) => {
    const td = e.target.closest('td[data-f]');
    if (td && !edit && !e.target.closest('.box')) {
      select(td.parentElement.dataset.r, td.dataset.f);
      startEdit();
    }
  });
  grid.addEventListener('contextmenu', (e) => {
    const tr = e.target.closest('tr[data-r]');
    if (!tr || e.target.closest('.cell-edit')) return;
    e.preventDefault();
    const r = tb.rows.find((x) => x.id === tr.dataset.r);
    const td = e.target.closest('td[data-f]');
    select(r.id, td ? td.dataset.f : null);
    P.showMenu([
      { label: 'Record openen als formulier', icon: 'edit', action: () => openRecord(r) },
      { label: 'Record dupliceren', icon: 'copy', action: () => duplicateRow(r) },
      '-',
      { label: 'Record verwijderen', icon: 'trash', danger: true, action: () => deleteRow(r) },
    ], e.clientX, e.clientY);
  });
  scroll.addEventListener('keydown', (e) => {
    if (edit || document.querySelector('dialog[open]')) return;
    const mod = e.ctrlKey || e.metaKey;
    const r = tb.rows.find((x) => x.id === sel.r);
    const f = sel.f && fieldById(sel.f);
    const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (moves[e.key] && !mod) moveSel(...moves[e.key]);
    else if (e.key === 'Tab') {
      const shown = fields();
      const ci = shown.findIndex((x) => x.id === sel.f);
      /* Aan het begin of eind van de tabel gaat Tab gewoon naar de volgende knop. */
      if (!sel.r || (e.shiftKey ? ci <= 0 : ci === shown.length - 1)) return;
      moveSel(0, e.shiftKey ? -1 : 1);
    } else if ((e.key === 'Enter' || e.key === 'F2') && r && f) startEdit();
    else if (e.key === 'Enter' && r) openRecord(r);
    else if (e.key === ' ' && r && f && f.type === 'bool') setValue(r, f, r[f.id] !== true);
    else if ((e.key === 'Delete' || e.key === 'Backspace') && r && f) setValue(r, f, '');
    else if ((e.key === 'Delete' || e.key === 'Backspace') && r) deleteRow(r);
    else if (mod && e.key.toLowerCase() === 'c' && r && f) {
      if (navigator.clipboard) navigator.clipboard.writeText(f.type === 'bool' ? (r[f.id] === true ? 'ja' : 'nee') : f.type === 'long' ? r[f.id] || '' : show(f, r)).catch(() => {});
      P.toast('Gekopieerd');
    } else if (!mod && !e.altKey && e.key.length === 1 && r && f && !['bool', 'choice', 'ref', 'date'].includes(f.type)) startEdit(e.key);
    else if (!mod && !e.altKey && e.key.length === 1 && r && f && f.type !== 'bool') startEdit();
    else return;
    e.preventDefault();
  });
  /* Plakken: één waarde in de gekozen cel, of een blok rijen en kolommen uit een spreadsheet. */
  scroll.addEventListener('paste', (e) => {
    if (edit) return;
    const text = (e.clipboardData && e.clipboardData.getData('text/plain')) || '';
    if (!text) return;
    e.preventDefault();
    const block = /[\t\n]/.test(text.replace(/\r?\n$/, '')) ? T.parseCSV(text, '\t') : [[text.replace(/\r?\n$/, '')]];
    if (!block.length) return;
    const shown = fields();
    let ri = order.findIndex((r) => r.id === sel.r);
    let ci = Math.max(0, shown.findIndex((f) => f.id === sel.f));
    if (ri < 0) {
      ri = order.length;
      ci = 0;
    }
    if (block.length > 5000) return P.toast('Meer dan 5000 rijen plakken kan niet in één keer.');
    mark();
    let added = 0;
    block.forEach((cells, i) => {
      let r = order[ri + i];
      if (!r) {
        r = { id: P.uid() };
        tb.rows.push(r);
        fresh.add(r.id);
        added++;
      }
      cells.forEach((cell, j) => {
        const f = shown[ci + j];
        if (!f) return;
        let v;
        if (f.type === 'ref') {
          const t = tableById(f.table);
          const hit = t && t.rows.find((x) => label(t.id, x.id).toLowerCase() === cell.trim().toLowerCase());
          v = hit ? hit.id : '';
        } else v = T.parse(f.type, cell);
        if (T.isEmpty(v) || v === false) delete r[f.id];
        else r[f.id] = v;
      });
    });
    touch();
    renderAll();
    if (block.length > 1 || block[0].length > 1) P.toast(plural(block.length, 'rij', 'rijen') + ' geplakt' + (added ? ', waarvan ' + added + ' nieuw' : ''));
  });

  /* Kolombreedte slepen */
  function resize(e, f) {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = width(f);
    const col = grid.querySelector('col[data-f="' + f.id + '"]');
    const move = (ev) => {
      f.w = P.clamp(Math.round(startW + ev.clientX - startX), 60, 640);
      col.style.width = f.w + 'px';
      grid.style.width = 62 + fields().reduce((n, x) => n + width(x), 0) + 44 + 'px';
    };
    const up = () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      document.body.classList.remove('resizing');
      touch();
    };
    document.body.classList.add('resizing');
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  }

  /* ---------- Velden ---------- */
  function setSort(f, dir) {
    tb.sort = f ? { f: f.id, dir } : null;
    fresh = new Set();
    touch();
    renderAll();
  }
  function fieldMenu(f) {
    const i = tb.fields.indexOf(f);
    const sorted = tb.sort && tb.sort.f === f.id;
    const swap = (to) => () => {
      mark();
      tb.fields.splice(to, 0, tb.fields.splice(i, 1)[0]);
      touch();
      renderAll();
    };
    return [
      { label: 'Oplopend sorteren', icon: 'arrowUp', checked: sorted && tb.sort.dir === 'asc', action: () => setSort(f, 'asc') },
      { label: 'Aflopend sorteren', icon: 'arrowDown', checked: sorted && tb.sort.dir === 'desc', action: () => setSort(f, 'desc') },
      sorted ? { label: 'Sortering wissen', icon: 'x', action: () => setSort(null) } : null,
      { label: 'Filteren op dit veld…', icon: 'filter', action: () => editFilters(f) },
      '-',
      { label: 'Veld bewerken…', icon: 'edit', action: () => editField(f) },
      { label: 'Naar links', icon: 'chevronLeft', disabled: i === 0, action: swap(i - 1) },
      { label: 'Naar rechts', icon: 'chevronRight', disabled: i === tb.fields.length - 1, action: swap(i + 1) },
      { label: 'Verbergen', icon: 'minus', disabled: fields().length < 2, action: () => {
        tb.hidden.push(f.id);
        touch();
        renderAll();
      } },
      '-',
      { label: 'Veld verwijderen', icon: 'trash', danger: true, disabled: tb.fields.length < 2, action: () => deleteField(f) },
    ];
  }
  async function editField(f) {
    if (edit) endEdit(true);
    const isNew = !f;
    const name = el('input', { type: 'text', value: f ? f.name : '', maxlength: '60', placeholder: 'Bijvoorbeeld: Telefoon' });
    const type = el('select', null, Object.entries(T.TYPES).map(([v, text]) => el('option', { value: v, text, selected: f ? f.type === v : v === 'text' })));
    const options = el('textarea', { rows: '5', placeholder: 'Eén keuze per regel' });
    options.value = f && f.options ? f.options.join('\n') : '';
    const target = el('select', null, data.tables.map((t) => el('option', { value: t.id, text: t.name, selected: f && f.table === t.id })));
    const optRow = el('div', null, el('label', { text: 'Keuzes (één per regel)' }), options);
    const refRow = el('div', null, el('label', { text: 'Verwijst naar een record in' }), target, el('p', { class: 'db-hint', text: 'In de cel kies je een record uit die tabel; je ziet de waarde van het eerste veld.' }));
    const warn = el('p', { class: 'db-hint' });
    const sync = () => {
      optRow.hidden = type.value !== 'choice';
      refRow.hidden = type.value !== 'ref';
      warn.hidden = isNew || type.value === f.type;
      warn.textContent = 'De bestaande waarden worden omgezet naar het nieuwe type. Wat niet past, wordt leeg. Met Ctrl+Z draai je dit terug.';
    };
    type.addEventListener('change', sync);
    sync();
    const ok = await P.dialog({
      title: isNew ? 'Nieuw veld' : 'Veld bewerken',
      content: el('div', null, el('label', { text: 'Naam' }), name, el('label', { text: 'Type' }), type, optRow, refRow, warn),
      buttons: [{ label: 'Annuleren', value: null }, { label: isNew ? 'Toevoegen' : 'Opslaan', primary: true, value: true }],
    });
    if (!ok) return;
    mark();
    const made = f || field('', 'text');
    const others = tb.fields.filter((x) => x !== made).map((x) => x.name);
    made.name = T.uniqueName(name.value.trim().slice(0, 60) || 'Veld', others);
    const from = made.type;
    const to = type.value;
    const choices = [...new Set(options.value.split('\n').map((s) => s.trim()).filter(Boolean))];
    if (!isNew && (from !== to || (to === 'ref' && made.table !== target.value))) {
      for (const r of tb.rows) {
        const v = to === 'ref' && from === 'ref' ? '' : to === 'text' && from === 'ref' ? show(made, r) : T.convert(r[made.id], from, to);
        if (T.isEmpty(v) || v === false) delete r[made.id];
        else r[made.id] = v;
      }
      tb.filters = tb.filters.filter((x) => x.f !== made.id);
    }
    made.type = to;
    delete made.options;
    delete made.table;
    if (to === 'choice') {
      /* Waarden die al in de tabel staan, horen ook bij de keuzes. */
      const used = [...new Set(tb.rows.map((r) => r[made.id]).filter((v) => typeof v === 'string' && v))];
      made.options = choices.concat(used.filter((u) => !choices.includes(u)));
    }
    if (to === 'ref') made.table = target.value;
    if (isNew) tb.fields.push(made);
    touch();
    renderAll();
    if (isNew) {
      const th = grid.querySelector('th[data-f="' + made.id + '"]');
      if (th) th.scrollIntoView({ block: 'nearest', inline: 'end' });
    }
  }
  async function deleteField(f) {
    const filled = tb.rows.filter((r) => !T.isEmpty(r[f.id])).length;
    if (filled && !(await P.confirm({ title: 'Veld verwijderen?', text: 'Het veld “' + f.name + '” en de ' + plural(filled, 'ingevulde waarde', 'ingevulde waarden') + ' erin worden verwijderd.', okLabel: 'Verwijderen', danger: true }))) return;
    mark();
    tb.fields = tb.fields.filter((x) => x !== f);
    for (const r of tb.rows) delete r[f.id];
    tb.hidden = tb.hidden.filter((id) => id !== f.id);
    tb.filters = tb.filters.filter((x) => x.f !== f.id);
    if (tb.sort && tb.sort.f === f.id) tb.sort = null;
    if (sel.f === f.id) sel.f = null;
    touch();
    renderAll();
  }

  /* ---------- Filteren, sorteren, velden tonen ---------- */
  function valueControl(f, value) {
    if (f.type === 'choice') return el('select', null, [''].concat(f.options || [], value && !(f.options || []).includes(value) ? [value] : []).map((o) => el('option', { value: o, text: o || '(kies)', selected: o === value })));
    if (f.type === 'ref') {
      const rows = (tableById(f.table) || { rows: [] }).rows.map((r) => [r.id, label(f.table, r.id)]).sort((a, b) => a[1].localeCompare(b[1], 'nl'));
      return el('select', null, [['', '(kies)']].concat(rows).map(([v, text]) => el('option', { value: v, text, selected: v === value })));
    }
    if (f.type === 'date') return el('input', { type: 'date', value: T.parseDate(value) });
    return el('input', { type: 'text', value: value || '', placeholder: f.type === 'number' || f.type === 'money' ? 'Getal' : 'Tekst' });
  }
  async function editFilters(addFor) {
    if (edit) endEdit(true);
    const work = tb.filters.map((x) => ({ ...x }));
    const blank = (f) => ({ f: f.id, op: T.opsFor(f.type)[0], value: '' });
    if (addFor) work.push(blank(addFor));
    else if (!work.length) work.push(blank(fieldById(sel.f) || tb.fields[0]));
    const rowsBox = el('div', { class: 'db-filters' });
    const draw = () => {
      rowsBox.textContent = '';
      work.forEach((x, i) => {
        const f = fieldById(x.f) || tb.fields[0];
        const fsel = el('select', { 'aria-label': 'Veld' }, tb.fields.map((g) => el('option', { value: g.id, text: g.name, selected: g.id === f.id })));
        const osel = el('select', { 'aria-label': 'Voorwaarde' }, T.opsFor(f.type).map((op) => el('option', { value: op, text: T.OPS[op], selected: op === x.op })));
        const val = T.needsValue(x.op) ? valueControl(f, x.value) : el('span');
        val.setAttribute('aria-label', 'Waarde');
        fsel.addEventListener('change', () => {
          work[i] = blank(fieldById(fsel.value));
          draw();
        });
        osel.addEventListener('change', () => {
          x.op = osel.value;
          draw();
        });
        val.addEventListener('input', () => (x.value = val.value));
        val.addEventListener('change', () => (x.value = val.value));
        rowsBox.append(el('div', { class: 'db-filter' }, fsel, osel, val, el('button', {
          type: 'button', class: 'rm', title: 'Dit filter weghalen', 'aria-label': 'Filter weghalen', html: P.icon('x'),
          onclick: () => {
            work.splice(i, 1);
            draw();
          },
        })));
      });
      if (!work.length) rowsBox.append(el('p', { class: 'db-hint', text: 'Geen filters: alle records zijn zichtbaar.' }));
    };
    draw();
    const add = el('button', {
      type: 'button', class: 'db-add inline', html: P.icon('plus') + 'Filter toevoegen',
      onclick: () => {
        work.push(blank(tb.fields[0]));
        draw();
      },
    });
    const answer = await P.dialog({
      title: 'Filteren', wide: true,
      content: el('div', null, el('p', { text: 'Je ziet alleen de records die aan alle voorwaarden voldoen.' }), rowsBox, add),
      buttons: [{ label: 'Alle filters wissen', left: true, value: 'clear' }, { label: 'Annuleren', value: null }, { label: 'Toepassen', primary: true, value: 'apply' }],
    });
    if (!answer) return;
    tb.filters = answer === 'clear' ? [] : work.filter((x) => fieldById(x.f) && (!T.needsValue(x.op) || String(x.value).trim() !== ''));
    fresh = new Set();
    touch();
    renderAll();
  }
  function sortMenu() {
    return [
      { head: 'Sorteren op' },
      ...tb.fields.map((f) => {
        const on = tb.sort && tb.sort.f === f.id;
        return { label: f.name + (on ? (tb.sort.dir === 'asc' ? '  (oplopend)' : '  (aflopend)') : ''), icon: on ? (tb.sort.dir === 'asc' ? 'arrowUp' : 'arrowDown') : 'sort', checked: on, action: () => setSort(f, on && tb.sort.dir === 'asc' ? 'desc' : 'asc') };
      }),
      '-',
      { label: 'Niet sorteren', icon: 'x', disabled: !tb.sort, action: () => setSort(null) },
    ];
  }
  function fieldsMenu() {
    return [
      { head: 'Velden in beeld' },
      ...tb.fields.map((f) => {
        const hidden = tb.hidden.includes(f.id);
        return {
          label: f.name, icon: hidden ? 'square' : 'check', disabled: !hidden && fields().length < 2,
          action: () => {
            tb.hidden = hidden ? tb.hidden.filter((id) => id !== f.id) : tb.hidden.concat(f.id);
            touch();
            renderAll();
          },
        };
      }),
      '-',
      { label: 'Alle velden tonen', icon: 'grid', disabled: !tb.hidden.length, action: () => {
        tb.hidden = [];
        touch();
        renderAll();
      } },
    ];
  }

  /* ---------- Record als formulier ---------- */
  async function openRecord(r, isNew) {
    if (edit) endEdit(true);
    const inputs = tb.fields.map((f) => {
      const v = r[f.id];
      let input;
      if (f.type === 'bool') {
        input = el('input', { type: 'checkbox', checked: v === true });
        return { f, input, node: el('label', { class: 'dlg-check' }, input, f.name) };
      }
      if (f.type === 'choice' || f.type === 'ref') input = valueControl(f, v);
      else if (f.type === 'long') {
        input = el('textarea', { rows: '4' });
        input.value = v || '';
      } else if (f.type === 'date') input = el('input', { type: 'date', value: v || '' });
      else input = el('input', { type: 'text', value: T.editText(f.type, v), inputmode: f.type === 'number' || f.type === 'money' ? 'decimal' : null });
      if (input.tagName === 'SELECT' && input.options[0]) input.options[0].textContent = '';
      return { f, input, node: el('div', null, el('label', { html: typeIcon(f.type) }, f.name), input) };
    });
    const answer = await P.dialog({
      title: isNew ? 'Nieuw record in ' + tb.name : 'Record in ' + tb.name, wide: true,
      content: el('div', { class: 'db-form' }, inputs.map((x) => x.node)),
      buttons: [isNew ? null : { label: 'Verwijderen', left: true, value: 'delete' }, { label: 'Annuleren', value: null }, { label: 'Opslaan', primary: true, value: 'save' }].filter(Boolean),
    });
    if (answer === 'delete') return deleteRow(r);
    if (answer !== 'save') return;
    mark();
    let bad = '';
    for (const { f, input } of inputs) {
      let v = f.type === 'bool' ? input.checked : f.type === 'choice' || f.type === 'ref' ? input.value : T.parse(f.type, input.value);
      if ((f.type === 'number' || f.type === 'money') && input.value.trim() && v === '') {
        bad = f.name;
        v = r[f.id];
      }
      if (T.isEmpty(v) || v === false) delete r[f.id];
      else r[f.id] = v;
    }
    if (isNew) {
      tb.rows.push(r);
      fresh.add(r.id);
    }
    touch();
    renderAll();
    select(r.id, sel.f && fieldById(sel.f) && !tb.hidden.includes(sel.f) ? sel.f : null);
    if (bad) P.toast('De waarde bij “' + bad + '” is geen getal en is niet overgenomen.', 3200);
  }

  /* ---------- Tabellen ---------- */
  function renderTables() {
    const root = $('tables');
    root.textContent = '';
    for (const t of data.tables) {
      const more = el('button', { type: 'button', class: 'db-more', title: 'Meer acties', 'aria-label': 'Meer acties voor tabel ' + t.name, html: P.icon('more') });
      more.addEventListener('click', (e) => {
        e.stopPropagation();
        const r = more.getBoundingClientRect();
        const i = data.tables.indexOf(t);
        const swap = (to) => () => {
          mark();
          data.tables.splice(to, 0, data.tables.splice(i, 1)[0]);
          touch();
          renderTables();
        };
        P.showMenu([
          { label: 'Naam wijzigen', icon: 'edit', action: () => renameTable(t) },
          { label: 'Dupliceren', icon: 'copy', action: () => duplicateTable(t) },
          { label: 'Omhoog', icon: 'arrowUp', disabled: i === 0, action: swap(i - 1) },
          { label: 'Omlaag', icon: 'arrowDown', disabled: i === data.tables.length - 1, action: swap(i + 1) },
          '-',
          { label: 'Tabel verwijderen', icon: 'trash', danger: true, disabled: data.tables.length < 2, action: () => deleteTable(t) },
        ], r.left, r.bottom + 4, more);
      });
      root.append(el('div', {
        class: 'db-table' + (t === tb ? ' on' : ''), role: 'button', tabindex: '0',
        onclick: () => openTable(t), onkeydown: (e) => e.key === 'Enter' && e.target === e.currentTarget && openTable(t),
      }, el('span', { class: 'ic', html: P.icon('table') }), el('span', { class: 'name', text: t.name }), el('span', { class: 'count', text: String(t.rows.length) }), more));
    }
  }
  function openTable(t) {
    if (t === tb) return;
    if (edit) endEdit(true);
    tb = t;
    data.cur = t.id;
    sel = { r: null, f: null };
    fresh = new Set();
    query = search.value = '';
    scroll.scrollTop = scroll.scrollLeft = 0;
    renderAll();
  }
  async function addTable() {
    const name = await P.prompt({ title: 'Nieuwe tabel', label: 'Naam van de tabel', value: '', placeholder: 'Bijvoorbeeld: Leveranciers', okLabel: 'Toevoegen' });
    if (name == null) return;
    mark();
    const t = makeTable(T.uniqueName(name.trim().slice(0, 60) || 'Tabel', data.tables.map((x) => x.name)), [field('Naam'), field('Notities', 'long')]);
    data.tables.push(t);
    touch();
    openTable(t);
  }
  async function renameTable(t) {
    const name = await P.prompt({ title: 'Naam van de tabel wijzigen', label: 'Naam', value: t.name, okLabel: 'Opslaan' });
    if (name == null || !name.trim()) return;
    mark();
    t.name = T.uniqueName(name.trim().slice(0, 60), data.tables.filter((x) => x !== t).map((x) => x.name));
    touch();
    renderAll();
  }
  function duplicateTable(t) {
    mark();
    const copy = JSON.parse(JSON.stringify(t));
    copy.id = P.uid();
    copy.name = T.uniqueName(t.name + ' (kopie)', data.tables.map((x) => x.name));
    /* Records krijgen een nieuw nummer; verwijzingen binnen de tabel wijzen daarna naar de kopie. */
    const ids = new Map(copy.rows.map((r) => [r.id, P.uid()]));
    for (const r of copy.rows) r.id = ids.get(r.id);
    for (const f of copy.fields) {
      if (f.type !== 'ref' || f.table !== t.id) continue;
      f.table = copy.id;
      for (const r of copy.rows) if (r[f.id]) r[f.id] = ids.get(r[f.id]) || '';
    }
    data.tables.splice(data.tables.indexOf(t) + 1, 0, copy);
    touch();
    openTable(copy);
  }
  async function deleteTable(t) {
    const refs = data.tables.filter((x) => x !== t).flatMap((x) => x.fields.filter((f) => f.type === 'ref' && f.table === t.id).map((f) => x.name + ' › ' + f.name));
    const ok = await P.confirm({
      title: 'Tabel verwijderen?',
      text: '“' + t.name + '” met ' + plural(t.rows.length, 'record', 'records') + ' wordt verwijderd.' + (refs.length ? ' Velden die ernaar verwijzen (' + refs.join(', ') + ') worden gewone tekst.' : ''),
      okLabel: 'Verwijderen', danger: true,
    });
    if (!ok) return;
    mark();
    for (const x of data.tables) {
      if (x === t) continue;
      for (const f of x.fields) {
        if (f.type !== 'ref' || f.table !== t.id) continue;
        for (const r of x.rows) {
          const text = label(t.id, r[f.id]);
          if (text) r[f.id] = text;
          else delete r[f.id];
        }
        f.type = 'text';
        delete f.table;
      }
    }
    data.tables = data.tables.filter((x) => x !== t);
    touch();
    if (tb === t) {
      tb = null;
      openTable(data.tables[0]);
    } else renderAll();
  }

  /* ---------- CSV ---------- */
  function exportCSV() {
    if (edit) endEdit(true);
    const shown = fields();
    const rows = [shown.map((f) => f.name)].concat(order.map((r) => shown.map((f) => {
      const v = r[f.id];
      if (f.type === 'bool') return v === true ? 'ja' : 'nee';
      if (f.type === 'number' || f.type === 'money') return T.editText(f.type, v);
      if (f.type === 'long') return v || '';
      return show(f, r);
    })));
    P.download(P.safeName(tb.name) + '.csv', '﻿' + T.toCSV(rows), 'text/csv;charset=utf-8');
  }
  async function importCSV() {
    const file = await P.pickFile('.csv,.tsv,.txt,text/csv');
    if (!file) return;
    let rows = T.parseCSV(await file.text());
    if (!rows.length) return P.toast('In “' + file.name + '” staan geen gegevens.');
    const tooMany = rows.length > 20001;
    if (tooMany) rows = rows.slice(0, 20001);
    const cols = Math.max(...rows.map((r) => r.length));
    /* De eerste rij geldt als kopregel als er geen getallen of lege vakken in staan. */
    const first = rows[0];
    const hasHead = rows.length > 1 && first.length === cols && first.every((c) => c.trim() && T.parseNumber(c) === null);
    const body = hasHead ? rows.slice(1) : rows;
    const made = [];
    for (let c = 0; c < cols; c++) {
      const values = body.map((r) => r[c] || '');
      const type = T.inferType(values);
      const f = field(T.uniqueName(hasHead ? first[c].trim().slice(0, 60) : 'Veld ' + (c + 1), made.map((x) => x.name)), type);
      if (type === 'choice') f.options = [...new Set(values.map((v) => v.trim()).filter(Boolean))];
      made.push(f);
    }
    mark();
    const t = makeTable(T.uniqueName(file.name.replace(/\.[^.]+$/, '').slice(0, 60), data.tables.map((x) => x.name)), made, body.map((r) => made.map((f, c) => T.parse(f.type, r[c] || ''))));
    data.tables.push(t);
    touch();
    openTable(t);
    P.toast(plural(t.rows.length, 'record', 'records') + ' geïmporteerd in de tabel “' + t.name + '”' + (tooMany ? ' (alleen de eerste 20.000 rijen)' : ''), 3200);
  }

  /* ---------- Het geheel ---------- */
  function renderAll() {
    data.cur = tb.id;
    $('print-title').textContent = doc.title + ' — ' + tb.name;
    renderTables();
    renderGrid();
  }
  $('btn-row').addEventListener('click', () => addRow());
  $('btn-field').addEventListener('click', () => editField(null));
  $('btn-filter').addEventListener('click', () => editFilters());
  P.attachMenu($('btn-sort'), sortMenu);
  P.attachMenu($('btn-fields'), fieldsMenu);
  $('btn-table').addEventListener('click', addTable);
  search.addEventListener('input', () => {
    query = search.value;
    fresh = new Set();
    renderGrid();
  });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && search.value) {
      search.value = query = '';
      renderGrid();
    } else if (e.key === 'ArrowDown' || e.key === 'Enter') {
      e.preventDefault();
      moveSel(0, 0);
    }
  });

  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const key = e.key.toLowerCase();
    const typing = e.target.closest('input, textarea, select') && !e.target.closest('#scroll');
    if (key === 's') {
      e.preventDefault();
      common.save(e.shiftKey);
    } else if (key === 'f' && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      search.focus();
      search.select();
    } else if (!typing && !edit && !document.querySelector('dialog[open]') && (key === 'z' || key === 'y')) {
      e.preventDefault();
      if (key === 'y' || e.shiftKey) redo();
      else undo();
    }
  });

  /* ---------- Bestand ---------- */
  const common = P.fileMenuCommon(doc, () => {
    if (edit) endEdit(true);
    touch.flush();
    doc.data = data;
  });
  const verb = P.exportVerb.toLowerCase();
  P.mountAppBar({
    type: 'base', doc, onTitle: touch, file: common,
    menus: [
      {
        label: 'Bestand',
        items: () => [
          common.newDoc,
          common.openPillar,
          '-',
          common.savePillar,
          common.saveAs,
          { label: 'Deze tabel ' + verb + ' als CSV (.csv)', icon: 'download', action: exportCSV },
          common.pdf,
          '-',
          { label: 'CSV importeren als nieuwe tabel…', icon: 'upload', action: importCSV },
          '-',
          { label: 'Tabel afdrukken of opslaan als pdf', icon: 'print', kbd: 'Ctrl+P', action: () => window.print() },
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
          { label: 'Zoeken in deze tabel', icon: 'search', kbd: 'Ctrl+F', action: () => search.focus() },
        ],
      },
      {
        label: 'Invoegen',
        items: [
          { label: 'Record', icon: 'plus', action: () => addRow() },
          { label: 'Record via formulier…', icon: 'edit', action: () => openRecord({ id: P.uid() }, true) },
          { label: 'Veld…', icon: 'grid', action: () => editField(null) },
          { label: 'Tabel…', icon: 'table', action: addTable },
        ],
      },
      {
        label: 'Beeld',
        items: () => [
          { label: 'Filteren…', icon: 'filter', action: () => editFilters() },
          { label: 'Filters wissen', icon: 'x', disabled: !tb.filters.length, action: () => {
            tb.filters = [];
            touch();
            renderAll();
          } },
          { label: 'Niet sorteren', icon: 'sort', disabled: !tb.sort, action: () => setSort(null) },
          { label: 'Alle velden tonen', icon: 'grid', disabled: !tb.hidden.length, action: () => {
            tb.hidden = [];
            touch();
            renderAll();
          } },
        ],
      },
    ],
    actions: [{ label: 'Nieuw record', icon: 'plus', primary: true, title: 'Nieuw record invullen in een formulier', onClick: () => openRecord({ id: P.uid() }, true) }],
  });

  /* ---------- Start ---------- */
  P.hydrateIcons();
  renderAll();
  P.showStatus(doc, 'Nieuwe database');
})();
