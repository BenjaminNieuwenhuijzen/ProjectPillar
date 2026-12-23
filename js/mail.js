/* Pillar Mail — e-mail lezen, schrijven en ordenen.
   De pagina tekent het scherm; het echte werk (IMAP, SMTP, wachtwoorden, cache) gebeurt in het
   hoofdproces van de bureaublad-app (desktop/mail.js), bereikbaar via Pillar.desktop.mail. */
(function () {
  'use strict';
  const P = Pillar;
  const el = P.el;
  const U = PillarMailUtil;
  const D = P.desktop;
  const $ = (id) => document.getElementById(id);
  const PAGE = 50;

  document.documentElement.style.setProperty('--app', P.APPS.mail.color);
  P.addIcons({
    replyAll: 'M12 7l-5 5 5 5M7 7l-5 5 5 5M7 12h8a6 6 0 0 1 6 6',
    forward: 'M14 6l6 6-6 6M20 12h-9a7 7 0 0 0-7 7',
    archive: 'M4 5h16v4H4zM6 9v10h12V9M10 13h4',
    envelopeOpen: 'M4 10l8-6 8 6v9H4zM4 10l8 5 8-5',
    minimize: 'M6 18h12',
    expand: 'M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5',
    bold: 'M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z',
    italic: 'M10 5h7M7 19h7M14 5l-4 14',
    underline: 'M7 5v6a5 5 0 0 0 10 0V5M6 20h12',
    move: 'M4 6h6l2 2h8v11H4zM10 13.5h5M13 11l2.5 2.5L13 16',
  });

  /* ---------- Appbalk ---------- */
  const search = el('input', { type: 'search', placeholder: 'Zoeken in deze map', 'aria-label': 'Zoeken in deze map', spellcheck: 'false' });
  const status = el('span', { class: 'ab-status', text: '' });
  const btnRefresh = el('button', { type: 'button', class: 'btn icon', title: 'Vernieuwen (F5)', 'aria-label': 'Vernieuwen', html: P.icon('refresh') });
  const btnAccounts = el('button', { type: 'button', class: 'btn', title: 'Accounts beheren', html: P.icon('settings') }, 'Accounts');
  $('appbar').append(
    el('a', { class: 'ab-home', href: 'index.html', title: 'Terug naar Pillar-start', html: P.logo() }),
    el('span', { class: 'ab-app', text: 'Mail' }),
    el('label', { class: 'ml-search', html: P.icon('search') }, search),
    status,
    el('span', { class: 'spacer' }),
    D && D.mail ? el('div', { class: 'ab-actions' }, btnRefresh, btnAccounts) : ''
  );
  document.title = 'Mail – Pillar';

  function card(icon, title, texts, actions) {
    return el('div', { class: 'ml-card' },
      el('div', { class: 'ml-card-icon', html: P.icon(icon) }),
      el('h1', { text: title }),
      texts.map((t) => el('p', { text: t })),
      el('div', { class: 'ml-card-acts' }, actions));
  }

  /* In de browser kan Mail geen verbinding maken met een mailserver. */
  if (!D || !D.mail) {
    search.closest('label').hidden = true;
    $('statusbar').hidden = true;
    const w = $('welcome');
    w.hidden = false;
    w.append(card('mail', 'Pillar Mail werkt in de Windows-app', [
      'Een browser mag geen rechtstreekse verbinding maken met een mailserver. Daarom lees en schrijf je e-mail met Pillar voor Windows: die praat via IMAP en SMTP met je eigen account.',
      'Installeer Pillar voor Windows en open daar Mail. Je andere Pillar-apps werken ook gewoon hier in de browser.',
    ], [
      el('a', { class: 'btn primary', href: 'https://github.com/BenjaminNieuwenhuijzen/ProjectPillar/releases/latest', target: '_blank', rel: 'noopener', text: 'Pillar voor Windows downloaden' }),
      el('a', { class: 'btn', href: 'index.html', text: 'Terug naar Pillar-start' }),
    ]));
    return;
  }

  async function api(method, params) {
    const res = await D.mail.call(method, params || {});
    if (res && res.ok) return res.result;
    const err = new Error((res && res.error) || 'onbekende fout');
    err.code = res && res.code;
    throw err;
  }
  const oops = (what, e) => P.toast(what + ': ' + e.message, 7000);

  /* ---------- Toestand ---------- */
  const state = {
    accounts: [],
    canStore: true,
    folders: {}, // account-id → mappen
    conn: {}, // account-id → 'online' | 'offline' | 'error'
    cur: null, // { accountId, path }
    items: [],
    total: 0,
    query: '',
    filter: 'all',
    sel: null, // sleutel van het geopende gesprek
    active: null, // het bericht waarop Beantwoorden enz. werken
    offline: false,
    loading: false,
    loose: null, // een los .eml-bestand dat wordt getoond
  };
  let prefs = { threads: true };
  try {
    prefs = { ...prefs, ...JSON.parse(localStorage.getItem('pillar-mail-prefs') || '{}') };
  } catch (e) { /* standaardinstellingen */ }
  const savePrefs = () => localStorage.setItem('pillar-mail-prefs', JSON.stringify(prefs));

  const account = (id) => state.accounts.find((a) => a.id === id) || null;
  const curAccount = () => (state.cur ? account(state.cur.accountId) : null);
  const foldersOf = (accId) => state.folders[accId] || [];
  const folder = (accId, path) => foldersOf(accId).find((f) => f.path === path) || null;
  const curFolder = () => (state.cur ? folder(state.cur.accountId, state.cur.path) : null);
  const roleOf = (accId, path) => {
    const f = folder(accId, path);
    return f ? f.role : '';
  };
  const ownAddresses = () => state.accounts.map((a) => a.email);

  /* ---------- Zijbalk ---------- */
  const side = $('side');

  function renderSide() {
    side.textContent = '';
    side.append(el('button', { type: 'button', class: 'btn primary ml-new', id: 'btn-new', title: 'Nieuw bericht (Ctrl+N)', html: P.icon('edit'), onclick: () => compose.open() }, 'Nieuw bericht'));
    for (const acc of state.accounts) {
      const more = el('button', { type: 'button', title: 'Acties voor dit account', 'aria-label': 'Acties voor ' + acc.email, html: P.icon('more') });
      P.attachMenu(more, () => [
        { label: 'Nieuwe map…', icon: 'folder', action: () => newFolder(acc.id, '') },
        { label: 'Account instellen…', icon: 'settings', action: () => editAccount(acc) },
        { label: 'E-mailbestand openen (.eml)…', icon: 'file', action: openEml },
      ]);
      const st = state.conn[acc.id] || 'online';
      side.append(el('div', { class: 'ml-acc' },
        el('span', { class: 'ml-acc-state ' + st, title: st === 'online' ? 'Verbonden' : st === 'offline' ? 'Geen verbinding' : 'Fout bij verbinden' }),
        el('span', { class: 'ml-acc-name', text: acc.email, title: acc.email }),
        more));
      for (const f of foldersOf(acc.id)) {
        const on = !state.loose && state.cur && state.cur.accountId === acc.id && state.cur.path === f.path;
        const count = f.role === 'drafts' ? f.total : f.unseen;
        const b = el('button', {
          type: 'button', class: 'ml-folder' + (on ? ' on' : ''), title: f.path, 'data-path': f.path, 'data-acc': acc.id,
          style: { paddingLeft: 8 + f.depth * 14 + 'px' },
          html: P.icon(f.icon),
          onclick: () => openFolder(acc.id, f.path),
          oncontextmenu: (e) => {
            e.preventDefault();
            P.showMenu(folderMenu(acc.id, f), e.clientX, e.clientY);
          },
        }, el('span', { class: 'ml-folder-name', text: f.label }), count && f.role !== 'sent' && f.role !== 'trash' ? el('span', { class: 'ml-badge', text: String(count) }) : null);
        /* Berichten naar een map slepen. */
        b.addEventListener('dragover', (e) => {
          if (!dragging || dragging.accountId !== acc.id || dragging.path === f.path) return;
          e.preventDefault();
          b.classList.add('drop');
        });
        b.addEventListener('dragleave', () => b.classList.remove('drop'));
        b.addEventListener('drop', (e) => {
          e.preventDefault();
          b.classList.remove('drop');
          if (dragging && dragging.accountId === acc.id) moveMessages(dragging.items, f.path);
        });
        side.append(b);
      }
    }
    updateTitle();
  }

  function folderMenu(accId, f) {
    const junk = f.role === 'trash' || f.role === 'junk';
    return [
      { label: 'Openen', icon: 'folder', action: () => openFolder(accId, f.path) },
      { label: 'Nieuwe map hierin…', icon: 'plus', action: () => newFolder(accId, f.path) },
      !f.role ? { label: 'Naam wijzigen…', icon: 'edit', action: () => renameFolder(accId, f) } : null,
      junk ? { label: f.label + ' leegmaken…', icon: 'trash', danger: true, action: () => emptyFolder(accId, f) } : null,
      !f.role ? '-' : null,
      !f.role ? { label: 'Map verwijderen…', icon: 'trash', danger: true, action: () => removeFolder(accId, f) } : null,
    ];
  }

  async function newFolder(accId, parent) {
    const name = await P.prompt({ title: 'Nieuwe map', label: 'Naam van de map', okLabel: 'Maken' });
    if (!name || !name.trim()) return;
    try {
      const res = await api('folders.create', { accountId: accId, name: name.trim(), parent: parent && String(parent).toUpperCase() !== 'INBOX' ? parent : '' });
      state.folders[accId] = res.folders;
      renderSide();
    } catch (e) {
      oops('Map maken mislukt', e);
    }
  }

  async function renameFolder(accId, f) {
    const name = await P.prompt({ title: 'Naam wijzigen', label: 'Naam van de map', value: f.name, okLabel: 'Opslaan' });
    if (!name || !name.trim() || name.trim() === f.name) return;
    try {
      const res = await api('folders.rename', { accountId: accId, path: f.path, name: name.trim() });
      state.folders[accId] = res.folders;
      if (state.cur && state.cur.accountId === accId && state.cur.path === f.path) state.cur.path = res.path;
      renderSide();
      renderListHead();
    } catch (e) {
      oops('Naam wijzigen mislukt', e);
    }
  }

  async function removeFolder(accId, f) {
    const ok = await P.confirm({ title: 'Map verwijderen?', text: 'De map “' + f.label + '” en alle berichten erin worden van de server verwijderd.', okLabel: 'Verwijderen', danger: true });
    if (!ok) return;
    try {
      const res = await api('folders.remove', { accountId: accId, path: f.path });
      state.folders[accId] = res.folders;
      if (state.cur && state.cur.accountId === accId && state.cur.path === f.path) openFolder(accId, 'INBOX');
      else renderSide();
    } catch (e) {
      oops('Map verwijderen mislukt', e);
    }
  }

  async function emptyFolder(accId, f) {
    const ok = await P.confirm({ title: f.label + ' leegmaken?', text: 'Alle berichten in “' + f.label + '” worden definitief verwijderd.', okLabel: 'Leegmaken', danger: true });
    if (!ok) return;
    try {
      const res = await api('folders.empty', { accountId: accId, path: f.path });
      state.folders[accId] = res.folders;
      if (state.cur && state.cur.accountId === accId && state.cur.path === f.path) openFolder(accId, f.path);
      else renderSide();
      P.toast(f.label + ' is leeggemaakt');
    } catch (e) {
      oops('Leegmaken mislukt', e);
    }
  }

  let folderTimer = null;
  /* Haalt de mappen (met tellers) opnieuw op, kort na de laatste wijziging. */
  function refreshFoldersSoon(accId) {
    clearTimeout(folderTimer);
    folderTimer = setTimeout(() => loadFolders(accId, false), 1500);
  }

  async function loadFolders(accId, cached) {
    try {
      const res = await api('folders.list', { accountId: accId, cached });
      state.folders[accId] = res.folders;
      if (!cached) state.conn[accId] = res.offline ? 'offline' : 'online';
      renderSide();
      return res;
    } catch (e) {
      state.conn[accId] = e.code === 'offline' ? 'offline' : 'error';
      renderSide();
      throw e;
    }
  }

  function updateTitle() {
    let unread = 0;
    for (const acc of state.accounts) {
      const inbox = foldersOf(acc.id).find((f) => f.role === 'inbox');
      if (inbox) unread += inbox.unseen || 0;
    }
    document.title = (unread ? '(' + unread + ') ' : '') + 'Mail – Pillar';
    $('st-count').textContent = unread === 1 ? '1 ongelezen bericht in Postvak IN' : unread ? unread + ' ongelezen berichten in Postvak IN' : 'Geen ongelezen berichten';
    const bad = state.accounts.filter((a) => state.conn[a.id] && state.conn[a.id] !== 'online');
    $('st-conn').textContent = !state.accounts.length ? '' : bad.length ? 'Geen verbinding met ' + bad.map((a) => a.email).join(', ') + ' — je ziet wat Pillar eerder heeft opgehaald' : 'Verbonden';
  }

  /* ---------- Berichtenlijst ---------- */
  const rows = $('rows');
  let dragging = null;
  let loadSeq = 0;

  function threads() {
    const items = state.filter === 'unread' ? state.items.filter((m) => !m.seen) : state.items;
    if (prefs.threads && !state.query) return U.groupThreads(items);
    return items.slice().sort((a, b) => (b.date || 0) - (a.date || 0) || b.uid - a.uid).map((m) => ({
      key: 'u:' + m.uid, items: [m], latest: m, count: 1, unread: m.seen ? 0 : 1, flagged: m.flagged, attach: m.attach,
    }));
  }

  function renderListHead() {
    const f = curFolder();
    $('list-title').textContent = state.loose ? 'Bestand' : f ? f.label : '';
    const n = state.total;
    $('list-count').textContent = state.loose || !f ? '' : state.query ? (n === 1 ? '1 gevonden' : n + ' gevonden') : n === 1 ? '1 bericht' : n + ' berichten';
    search.placeholder = f ? 'Zoeken in ' + f.label : 'Zoeken';
    const banner = $('list-banner');
    banner.textContent = '';
    banner.className = 'ml-banner';
    if (state.query) {
      banner.hidden = false;
      banner.classList.add('search');
      banner.append('Zoekresultaten voor “' + state.query + '”', el('button', { type: 'button', text: 'Wissen', onclick: () => runSearch('') }));
    } else if (state.offline) {
      banner.hidden = false;
      banner.textContent = 'Geen verbinding: je ziet de berichten die Pillar eerder heeft opgehaald.';
    } else banner.hidden = true;
  }

  function personLine(m) {
    const role = state.cur ? roleOf(state.cur.accountId, state.cur.path) : '';
    if (role === 'sent' || role === 'drafts') {
      const to = (m.to || []).map(U.displayName).filter(Boolean);
      return { who: (m.to || [])[0], text: to.length ? 'Aan: ' + to.join(', ') : '(geen ontvanger)' };
    }
    return { who: (m.from || [])[0], text: U.displayName((m.from || [])[0]) || '(onbekende afzender)' };
  }

  function renderList() {
    renderListHead();
    const list = threads();
    /* Is het geopende gesprek van sleutel veranderd (er kwam een ouder bericht bij), zoek het dan terug. */
    if (state.sel && !list.some((t) => t.key === state.sel)) {
      const same = list.find((t) => t.items.some((m) => m.uid === state.selUid));
      if (same) state.sel = same.key;
    }
    rows.textContent = '';
    if (!list.length) {
      rows.append(el('div', { class: 'ml-empty', html: P.icon(state.query ? 'search' : 'inbox') },
        el('strong', { text: state.loading ? 'Berichten laden…' : state.query ? 'Niets gevonden' : state.filter === 'unread' ? 'Geen ongelezen berichten' : 'Deze map is leeg' }),
        state.loading ? '' : state.query ? 'Probeer een ander zoekwoord, of zoek met van:naam of onderwerp:tekst.' : ''));
      return;
    }
    for (const t of list) {
      const m = t.latest;
      const p = personLine(m);
      const names = t.count > 1 && !/^Aan:/.test(p.text)
        ? [...new Set(t.items.slice().reverse().map((x) => U.displayName((x.from || [])[0]).split(' ')[0]).filter(Boolean))].join(', ')
        : p.text;
      const tools = el('div', { class: 'ml-row-tools' },
        toolButton('archive', 'Archiveren', () => archiveMessages(t.items)),
        toolButton('trash', 'Verwijderen', () => removeMessages(t.items)),
        toolButton(t.unread ? 'envelopeOpen' : 'mail', t.unread ? 'Markeren als gelezen' : 'Markeren als ongelezen', () => setFlag(t.items, 'seen', !!t.unread)),
        toolButton('flag', t.flagged ? 'Vlag weghalen' : 'Vlag zetten', () => setFlag(t.items, 'flagged', !t.flagged)));
      const row = el('div', {
        class: 'ml-row' + (t.unread ? ' unread' : '') + (t.key === state.sel ? ' on' : ''), role: 'option', 'data-key': t.key, draggable: 'true',
        'aria-selected': String(t.key === state.sel),
      },
        el('span', { class: 'ml-avatar', style: { background: U.colorFor((p.who && p.who.address) || p.text) }, text: U.initials(p.who) }),
        el('span', { class: 'ml-row-from' }, t.unread ? el('span', { class: 'ml-dot', title: 'Ongelezen' }) : null, el('span', { class: 'n', text: names }), t.count > 1 ? el('span', { class: 'ml-count', text: String(t.count), title: t.count + ' berichten in dit gesprek' }) : null),
        el('span', { class: 'ml-row-date', text: U.listDate(m.date) }),
        el('span', { class: 'ml-row-subject' }, el('span', { class: 's', text: m.subject || '(geen onderwerp)' }),
          t.attach ? el('span', { title: 'Met bijlage', html: P.icon('attach') }) : null,
          t.flagged ? el('span', { title: 'Met vlag', html: P.icon('flag').replace('class="ico"', 'class="ico flag"') }) : null),
        el('span', { class: 'ml-row-preview', text: m.preview || '' }),
        tools);
      row.addEventListener('click', (e) => {
        if (e.target.closest('.ml-row-tools')) return;
        openThread(t);
      });
      row.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        P.showMenu(threadMenu(t), e.clientX, e.clientY);
      });
      row.addEventListener('dragstart', (e) => {
        dragging = { accountId: state.cur.accountId, path: state.cur.path, items: t.items };
        e.dataTransfer.setData('text/plain', m.subject || '');
        e.dataTransfer.effectAllowed = 'move';
      });
      row.addEventListener('dragend', () => (dragging = null));
      rows.append(row);
    }
    if (!state.query ? state.items.length < state.total : state.items.length < state.total) {
      rows.append(el('button', { type: 'button', class: 'btn ml-more', id: 'btn-more', text: 'Meer berichten laden', onclick: loadMore }));
    }
  }

  function toolButton(icon, title, fn) {
    return el('button', { type: 'button', title, 'aria-label': title, html: P.icon(icon), onclick: (e) => {
      e.stopPropagation();
      fn();
    } });
  }

  function threadMenu(t) {
    const m = t.latest;
    return [
      { label: 'Openen', icon: 'mail', action: () => openThread(t) },
      { label: 'Beantwoorden', icon: 'reply', kbd: 'Ctrl+R', action: () => replyTo(m, 'reply') },
      { label: 'Allen beantwoorden', icon: 'replyAll', kbd: 'Ctrl+Shift+R', action: () => replyTo(m, 'all') },
      { label: 'Doorsturen', icon: 'forward', action: () => replyTo(m, 'forward') },
      '-',
      { label: t.unread ? 'Markeren als gelezen' : 'Markeren als ongelezen', icon: t.unread ? 'envelopeOpen' : 'mail', action: () => setFlag(t.items, 'seen', !!t.unread) },
      { label: t.flagged ? 'Vlag weghalen' : 'Vlag zetten', icon: 'flag', action: () => setFlag(t.items, 'flagged', !t.flagged) },
      { label: 'Archiveren', icon: 'archive', action: () => archiveMessages(t.items) },
      { label: 'Verplaatsen naar…', icon: 'move', action: () => pickTarget(t.items) },
      '-',
      { label: 'Verwijderen', icon: 'trash', danger: true, kbd: 'Del', action: () => removeMessages(t.items) },
    ];
  }

  async function openFolder(accId, path, keep) {
    state.loose = null;
    state.cur = { accountId: accId, path };
    if (!keep) {
      state.query = '';
      search.value = '';
      state.sel = null;
      state.active = null;
      showPlaceholder();
    }
    state.items = [];
    state.total = 0;
    state.offline = false;
    state.loading = true;
    renderSide();
    const seq = ++loadSeq;
    /* Eerst wat Pillar al had, dan de stand van de server. */
    try {
      const cached = await api('messages.cached', { accountId: accId, path, limit: PAGE });
      if (seq !== loadSeq) return;
      if (cached.items.length) {
        state.items = cached.items;
        state.total = cached.total;
      }
    } catch (e) { /* geen cache */ }
    renderList();
    await loadPage(seq, 0);
  }

  async function loadPage(seq, offset) {
    const { accountId, path } = state.cur;
    try {
      const res = await api('messages.list', { accountId, path, offset, limit: PAGE, query: state.query });
      if (seq !== loadSeq) return;
      if (offset) {
        const have = new Set(state.items.map((m) => m.uid));
        state.items = state.items.concat(res.items.filter((m) => !have.has(m.uid)));
      } else state.items = res.items;
      state.total = res.total;
      state.offline = !!res.offline;
      state.conn[accountId] = res.offline ? 'offline' : 'online';
      if (!state.query && !offset && !res.offline) {
        const f = curFolder();
        if (f && f.total !== res.total) {
          f.total = res.total;
          refreshFoldersSoon(accountId);
        }
      }
    } catch (e) {
      if (seq !== loadSeq) return;
      state.conn[accountId] = e.code === 'offline' ? 'offline' : 'error';
      if (e.code === 'password') P.toast(e.message, 8000);
      else oops('Berichten ophalen mislukt', e);
    }
    state.loading = false;
    renderSide();
    renderList();
  }

  function loadMore() {
    const b = $('btn-more');
    if (b) {
      b.disabled = true;
      b.textContent = 'Laden…';
    }
    loadPage(loadSeq, state.items.length);
  }

  /* Haalt de lijst opnieuw op zonder de selectie kwijt te raken. */
  function reloadList() {
    if (!state.cur || state.loose) return;
    return loadPage(++loadSeq, 0);
  }

  function runSearch(q) {
    state.query = q.trim();
    search.value = state.query;
    if (!state.cur) return;
    state.items = [];
    state.total = 0;
    state.loading = true;
    state.sel = null;
    showPlaceholder();
    renderList();
    loadPage(++loadSeq, 0);
  }
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runSearch(search.value);
    else if (e.key === 'Escape' && state.query) runSearch('');
  });
  search.addEventListener('search', () => {
    if (!search.value && state.query) runSearch('');
  });

  for (const [id, key] of [['f-all', 'all'], ['f-unread', 'unread']]) {
    $(id).addEventListener('click', () => {
      state.filter = key;
      $('f-all').classList.toggle('on', key === 'all');
      $('f-unread').classList.toggle('on', key === 'unread');
      $('f-all').setAttribute('aria-pressed', String(key === 'all'));
      $('f-unread').setAttribute('aria-pressed', String(key === 'unread'));
      renderList();
    });
  }

  /* ---------- HTML van een bericht veilig tonen ---------- */
  const DROP = 'script,iframe,frame,frameset,object,embed,applet,link,meta,base,noscript,template,svg,math,video,audio,source,track,title,input,button,textarea,select,option,dialog,portal,canvas';
  const READER_CSS =
    ':host{display:block;color:#1d1c22;font:14.5px/1.5 "Inter",system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;overflow-wrap:anywhere}' +
    'img{max-width:100%;height:auto}table{max-width:100%}a{color:#2f5fa8}pre{white-space:pre-wrap}' +
    'blockquote{margin:0 0 0 .8ex;border-left:2px solid #c8c5bb;padding-left:1.2ex;color:#55535e}' +
    'img[data-remote]{display:inline-block;min-width:18px;min-height:18px;background:#ebe8e0;border-radius:3px}' +
    '.plain{white-space:pre-wrap;font:inherit;margin:0}';

  const fixPosition = (css) => String(css).replace(/position\s*:\s*(fixed|sticky)/gi, 'position:static');

  /* Maakt de HTML van een bericht onschadelijk: geen scripts, geen formulieren, geen stijlen die iets
     van buiten laden, en afbeeldingen van internet alleen als de gebruiker dat wil. */
  function cleanMail(html, allowRemote, quoting) {
    /* DOMParser maakt een los document waarin niets wordt uitgevoerd of geladen. Een eventuele <style>
       in de <head> hoort bij de opmaak van het bericht en verhuist mee naar de inhoud. */
    let source = String(html || '');
    /* Chromium meldt elke on…-eigenschap al bij het inlezen als geblokkeerd; haal ze er daarom vooraf
       uit. De echte schoonmaak gebeurt hieronder op de ontlede boom. */
    for (let i = 0; i < 20; i++) {
      const next = source.replace(/(<[a-z][^<>]*?)[\s/]+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s<>]*)/gi, '$1');
      if (next === source) break;
      source = next;
    }
    const parsed = new DOMParser().parseFromString('<!doctype html><html><body>' + source + '</body></html>', 'text/html');
    const root = parsed.body;
    parsed.head.querySelectorAll('style').forEach((s) => root.prepend(s));
    root.querySelectorAll(DROP).forEach((n) => n.remove());
    /* Aangehaald in het schrijfvenster staat de tekst in de pagina zelf. Daar mogen stijlbladen,
       klassen en id's van het bericht de app niet raken. */
    if (quoting) {
      root.querySelectorAll('style').forEach((n) => n.remove());
      root.querySelectorAll('[class], [id]').forEach((n) => {
        n.removeAttribute('class');
        n.removeAttribute('id');
      });
    }
    const walker = parsed.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
    const comments = [];
    while (walker.nextNode()) comments.push(walker.currentNode);
    comments.forEach((c) => c.remove());
    let blocked = 0;
    root.querySelectorAll('style').forEach((s) => {
      const before = s.textContent;
      s.textContent = fixPosition(U.cleanCss(before, allowRemote));
      if (!allowRemote && /url\(\s*['"]?https?:/i.test(before)) blocked++;
    });
    root.querySelectorAll('form').forEach((f) => {
      const div = parsed.createElement('div');
      div.append(...f.childNodes);
      f.replaceWith(div);
    });
    root.querySelectorAll('*').forEach((n) => {
      for (const a of [...n.attributes]) {
        const name = a.name.toLowerCase();
        const val = a.value.replace(/[\s\u0000-\u001f]+/g, '');
        if (name.startsWith('on') || ['srcdoc', 'formaction', 'action', 'ping', 'contenteditable', 'srcset', 'autofocus', 'tabindex', 'usemap', 'is'].includes(name)) {
          n.removeAttribute(a.name);
        } else if (name === 'style') {
          if (!allowRemote && /url\(\s*['"]?https?:/i.test(a.value)) blocked++;
          n.setAttribute('style', fixPosition(U.cleanCss(a.value, allowRemote)));
        } else if (name === 'href' || name === 'xlink:href') {
          if (!/^(https?:|mailto:|tel:|#)/i.test(val)) n.removeAttribute(a.name);
        } else if (name === 'background' || name === 'poster' || name === 'lowsrc' || name === 'dynsrc') {
          if (!allowRemote || !/^https?:/i.test(val)) {
            if (/^https?:/i.test(val)) blocked++;
            n.removeAttribute(a.name);
          }
        } else if (name === 'src') {
          if (n.tagName !== 'IMG') n.removeAttribute(a.name);
          else if (/^data:image\/(png|jpe?g|gif|webp)[;,]/i.test(val)) { /* in het bericht zelf */ } else if (/^https?:/i.test(val)) {
            if (!allowRemote) {
              blocked++;
              n.setAttribute('data-remote', a.value);
              n.removeAttribute('src');
            }
          } else n.removeAttribute(a.name);
        }
      }
      if (n.tagName === 'A' && n.hasAttribute('href')) {
        n.setAttribute('target', '_blank');
        n.setAttribute('rel', 'noopener noreferrer');
        if (!n.getAttribute('href').startsWith('#')) n.setAttribute('title', n.getAttribute('href'));
      }
    });
    return { html: root.innerHTML, blocked };
  }

  /* Zet de inhoud van een bericht in een afgeschermd stukje pagina (shadow root). */
  function renderBody(host, msg, allowRemote) {
    const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
    shadow.textContent = '';
    const style = document.createElement('style');
    style.textContent = READER_CSS;
    shadow.append(style);
    let blocked = 0;
    if (msg.html) {
      const res = cleanMail(msg.html, allowRemote);
      blocked = res.blocked;
      const wrap = document.createElement('div');
      wrap.innerHTML = res.html;
      shadow.append(wrap);
    } else {
      const wrap = document.createElement('div');
      wrap.innerHTML = U.textToHtml(msg.text || '');
      shadow.append(wrap);
    }
    shadow.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a) return;
      e.preventDefault();
      const href = a.getAttribute('href');
      if (/^mailto:/i.test(href)) compose.open(fromMailto(href));
      else if (/^(https?:|tel:)/i.test(href)) window.open(href, '_blank', 'noopener');
    });
    return blocked;
  }

  function fromMailto(href) {
    const m = /^mailto:([^?]*)(?:\?(.*))?$/i.exec(href) || [];
    const q = new URLSearchParams(m[2] || '');
    let to = '';
    try {
      to = decodeURIComponent(m[1] || '');
    } catch (e) {
      to = m[1] || '';
    }
    return { to: [to, q.get('to')].filter(Boolean).join(', '), cc: q.get('cc') || '', bcc: q.get('bcc') || '', subject: q.get('subject') || '', html: U.textToHtml(q.get('body') || '') };
  }

  /* ---------- Leesvenster ---------- */
  const reader = $('reader');

  function showPlaceholder() {
    reader.textContent = '';
    reader.append(el('div', { class: 'ml-placeholder', html: P.icon('mail') }, el('strong', { text: 'Kies een bericht om het te lezen' }), el('span', { text: 'Ctrl+N begint een nieuw bericht.' })));
  }

  const msgRef = (m) => ({ accountId: state.cur.accountId, path: state.cur.path, uid: m.uid });

  function attachmentChips(view, ref) {
    if (!view.attachments.length) return null;
    const wrap = el('div', { class: 'ml-atts' });
    for (const a of view.attachments) {
      const params = { ...ref, index: a.index };
      const save = async (e) => {
        if (e) e.stopPropagation();
        try {
          const res = await api('attachments.save', params);
          if (res) P.toast('Opgeslagen als ' + res.name);
        } catch (err) {
          oops('Bijlage opslaan mislukt', err);
        }
      };
      const open = async () => {
        try {
          await api('attachments.open', params);
        } catch (err) {
          P.toast(err.message, 8000);
        }
      };
      wrap.append(el('div', { class: 'ml-att' + (a.risky ? ' risky' : ''), title: a.risky ? a.name + ' — kan een programma zijn; alleen opslaan als je de afzender vertrouwt' : a.name + ' openen', onclick: open, role: 'button', tabindex: '0' },
        el('span', { html: P.icon(a.risky ? 'help' : 'attach') }),
        el('span', { class: 'ml-att-name', text: a.name }),
        el('span', { class: 'ml-att-size', text: U.formatSize(a.size) }),
        el('button', { type: 'button', title: 'Opslaan als…', 'aria-label': a.name + ' opslaan', html: P.icon('download'), onclick: save })));
    }
    if (view.attachments.length > 1) {
      wrap.append(el('button', { type: 'button', class: 'ml-atts-all', text: 'Alle bijlagen opslaan…', onclick: async () => {
        try {
          const res = await api('attachments.saveAll', { ...ref, indexes: view.attachments.map((a) => a.index) });
          if (res) P.toast(res.count + ' bijlagen opgeslagen in ' + res.dir, 5000);
        } catch (err) {
          oops('Bijlagen opslaan mislukt', err);
        }
      } }));
    }
    return wrap;
  }

  /* Eén bericht in het leesvenster: dichtgeklapt alleen de kopregel, opengeklapt de hele inhoud. */
  function messageCard(m, expanded) {
    const from = (m.from || [])[0];
    const body = el('div', { class: 'ml-msg-body' });
    const to = el('div', { class: 'ml-msg-to', text: m.preview || '' });
    const acts = el('div', { class: 'ml-msg-acts' });
    const node = el('article', { class: 'ml-msg', 'data-uid': m.uid },
      el('header', { class: 'ml-msg-head' },
        el('span', { class: 'ml-avatar', style: { background: U.colorFor((from && from.address) || '') }, text: U.initials(from) }),
        el('div', { class: 'ml-msg-who' },
          el('div', { class: 'ml-msg-from' }, U.displayName(from) || '(onbekende afzender)', from && from.name ? el('small', { text: from.address }) : null),
          to),
        el('span', { class: 'ml-msg-date', text: m.date ? U.longDate(m.date) : '' }),
        acts),
      body);
    let loaded = false;
    let view = null;
    let showImages = false;

    const paint = () => {
      body.textContent = '';
      const lines = [];
      if (view.to.length) lines.push('Aan: ' + U.formatAddresses(view.to));
      if (view.cc.length) lines.push('Cc: ' + U.formatAddresses(view.cc));
      if (view.bcc.length) lines.push('Bcc: ' + U.formatAddresses(view.bcc));
      to.textContent = lines.join('  ·  ');
      const host = el('div', { class: 'ml-html' });
      const blocked = renderBody(host, view, showImages);
      if (blocked && !showImages) {
        body.append(el('div', { class: 'ml-blocked', html: P.icon('image') }, el('span', { text: 'Afbeeldingen van internet zijn niet geladen, zodat de afzender niet ziet dat je dit bericht opent.' }),
          el('button', { type: 'button', text: 'Afbeeldingen tonen', onclick: () => {
            showImages = true;
            paint();
          } })));
      }
      body.append(host);
      const chips = attachmentChips(view, m.eml ? { eml: m.eml } : msgRef(m));
      if (chips) body.append(chips);
    };

    const load = async () => {
      if (loaded) return;
      loaded = true;
      body.append(el('div', { class: 'ml-loading', text: 'Bericht laden…' }));
      try {
        view = m.view || (await api('messages.get', msgRef(m)));
        node.view = view;
        paint();
        if (!m.eml && !m.seen) markSeenLocally(m);
      } catch (e) {
        loaded = false;
        body.textContent = '';
        body.append(el('div', { class: 'ml-error', text: 'Dit bericht kan niet worden geladen: ' + e.message }));
      }
    };

    const open = () => {
      node.classList.add('open');
      state.active = m;
      load();
    };
    node.querySelector('.ml-msg-head').addEventListener('click', (e) => {
      if (e.target.closest('.ml-msg-acts')) return;
      if (node.classList.contains('open')) {
        /* Dichtklappen kan alleen als er meer berichten in het gesprek staan. */
        if (reader.querySelectorAll('.ml-msg').length > 1 && !getSelection().toString()) node.classList.remove('open');
      } else open();
    });
    const act = (icon, title, fn) => acts.append(el('button', { type: 'button', title, 'aria-label': title, html: P.icon(icon), onclick: fn }));
    act('reply', 'Beantwoorden', () => replyTo(m, 'reply'));
    act('replyAll', 'Allen beantwoorden', () => replyTo(m, 'all'));
    act('forward', 'Doorsturen', () => replyTo(m, 'forward'));
    node.getView = async () => {
      await load();
      return view;
    };
    if (expanded) open();
    return node;
  }

  function markSeenLocally(m) {
    m.seen = true;
    const f = curFolder();
    if (f && f.unseen > 0) f.unseen--;
    renderSide();
    const key = state.sel;
    const row = key && rows.querySelector('.ml-row.on');
    if (row) {
      const t = threads().find((x) => x.key === key);
      if (t && !t.unread) {
        row.classList.remove('unread');
        const dot = row.querySelector('.ml-dot');
        if (dot) dot.remove();
      }
    }
  }

  function openThread(t) {
    /* Een concept gaat open om verder te schrijven. */
    if (state.cur && roleOf(state.cur.accountId, state.cur.path) === 'drafts') return openDraft(t.latest);
    state.sel = t.key;
    state.selUid = t.latest.uid;
    rows.querySelectorAll('.ml-row').forEach((r) => {
      const on = r.dataset.key === t.key;
      r.classList.toggle('on', on);
      r.setAttribute('aria-selected', String(on));
    });
    const list = t.items.slice().reverse(); // oudste boven
    const latest = t.latest;
    /* Open het nieuwste bericht, en daarnaast alles wat nog ongelezen is. */
    const cards = list.map((m) => messageCard(m, m === latest || !m.seen));
    state.active = latest;
    reader.textContent = '';
    reader.append(el('div', { class: 'ml-thread' },
      el('div', { class: 'ml-thread-head' }, el('h2', { text: latest.subject || '(geen onderwerp)' })),
      threadTools(t),
      cards));
    reader.scrollTop = 0;
    const last = cards[cards.length - 1];
    if (cards.length > 2) setTimeout(() => last.scrollIntoView({ block: 'start' }), 0);
  }

  function threadTools(t) {
    const btn = (icon, label, title, fn, minor) => el('button', { type: 'button', class: 'btn' + (minor ? ' minor' : ''), title, 'aria-label': label, html: P.icon(icon), onclick: fn }, el('span', { text: label }));
    const more = el('button', { type: 'button', class: 'btn minor', title: 'Meer acties', 'aria-label': 'Meer acties', html: P.icon('more') }, el('span', { text: 'Meer' }));
    P.attachMenu(more, () => {
      const m = state.active || t.latest;
      const unread = t.items.some((x) => !x.seen);
      return [
        { label: unread ? 'Markeren als gelezen' : 'Markeren als ongelezen', icon: unread ? 'envelopeOpen' : 'mail', action: () => setFlag(t.items, 'seen', unread) },
        { label: t.items.some((x) => x.flagged) ? 'Vlag weghalen' : 'Vlag zetten', icon: 'flag', action: () => setFlag(t.items, 'flagged', !t.items.some((x) => x.flagged)) },
        '-',
        { label: 'Afspraak maken in Agenda…', icon: 'calendar', action: () => toAgenda(m) },
        { label: 'Afzender toevoegen aan contacten…', icon: 'user', action: () => toContacts(m) },
        '-',
        { label: 'Opslaan als e-mailbestand (.eml)…', icon: 'download', action: () => saveEml(m) },
        { label: 'Exporteren als pdf…', icon: 'download', action: () => exportPdf(m) },
        { label: 'Afdrukken…', icon: 'print', kbd: 'Ctrl+P', action: () => window.print() },
      ];
    });
    return el('div', { class: 'ml-tools' },
      btn('reply', 'Beantwoorden', 'Beantwoorden (Ctrl+R)', () => replyTo(state.active || t.latest, 'reply')),
      btn('replyAll', 'Allen', 'Allen beantwoorden (Ctrl+Shift+R)', () => replyTo(state.active || t.latest, 'all')),
      btn('forward', 'Doorsturen', 'Doorsturen (Ctrl+Shift+F)', () => replyTo(state.active || t.latest, 'forward')),
      el('span', { class: 'tb-sep' }),
      btn('archive', 'Archiveren', 'Archiveren', () => archiveMessages(t.items), true),
      btn('move', 'Verplaatsen', 'Verplaatsen naar een andere map', () => pickTarget(t.items), true),
      btn('trash', 'Verwijderen', 'Verwijderen (Delete)', () => removeMessages(t.items), true),
      el('span', { class: 'spacer' }),
      more);
  }

  /* Het bericht zoals het leesvenster het heeft geladen (of laadt het alsnog). */
  async function viewOf(m) {
    if (m.view) return m.view;
    const node = reader.querySelector('.ml-msg[data-uid="' + m.uid + '"]');
    if (node && node.getView) return node.getView();
    return api('messages.get', { ...msgRef(m), markSeen: false });
  }

  async function saveEml(m) {
    try {
      const res = await api('messages.saveEml', { ...msgRef(m), name: m.subject });
      if (res) P.toast('Opgeslagen als ' + res.name);
    } catch (e) {
      oops('Opslaan mislukt', e);
    }
  }

  async function exportPdf(m) {
    const res = await D.exportPdf(P.safeName(m.subject || 'bericht') + '.pdf');
    if (res) P.toast(res.error ? 'Exporteren mislukt: ' + res.error + '.' : 'Opgeslagen als ' + res.name);
  }

  /* ---------- Acties op berichten ---------- */
  const currentThread = () => threads().find((t) => t.key === state.sel) || null;

  /* Haalt berichten uit de lijst en kiest het volgende gesprek. */
  function dropFromList(items) {
    const gone = new Set(items.map((m) => m.uid));
    const list = threads();
    const ix = list.findIndex((t) => t.key === state.sel);
    const wasSelected = ix >= 0 && list[ix].items.some((m) => gone.has(m.uid));
    const f = curFolder();
    if (f) {
      f.unseen = Math.max(0, f.unseen - items.filter((m) => !m.seen).length);
      f.total = Math.max(0, f.total - items.length);
    }
    state.items = state.items.filter((m) => !gone.has(m.uid));
    state.total = Math.max(0, state.total - items.length);
    if (wasSelected) {
      const rest = threads();
      const next = rest[Math.min(ix, rest.length - 1)];
      state.sel = null;
      renderSide();
      renderList();
      if (next && roleOf(state.cur.accountId, state.cur.path) !== 'drafts') openThread(next);
      else showPlaceholder();
    } else {
      renderSide();
      renderList();
    }
  }

  async function removeMessages(items) {
    if (!items.length || !state.cur) return;
    const { accountId, path } = state.cur;
    const inTrash = roleOf(accountId, path) === 'trash';
    if (inTrash) {
      const ok = await P.confirm({ title: 'Definitief verwijderen?', text: items.length === 1 ? 'Dit bericht wordt definitief verwijderd.' : items.length + ' berichten worden definitief verwijderd.', okLabel: 'Verwijderen', danger: true });
      if (!ok) return;
    }
    dropFromList(items);
    try {
      await api('messages.remove', { accountId, path, uids: items.map((m) => m.uid) });
      P.toast(inTrash ? 'Definitief verwijderd' : 'Naar de Prullenbak verplaatst');
      refreshFoldersSoon(accountId);
    } catch (e) {
      oops('Verwijderen mislukt', e);
      reloadList();
    }
  }

  async function archiveMessages(items) {
    if (!items.length || !state.cur) return;
    const { accountId, path } = state.cur;
    if (roleOf(accountId, path) === 'archive') return P.toast('Dit bericht staat al in het archief.');
    dropFromList(items);
    try {
      await api('messages.archive', { accountId, path, uids: items.map((m) => m.uid) });
      P.toast('Gearchiveerd');
      refreshFoldersSoon(accountId);
    } catch (e) {
      oops('Archiveren mislukt', e);
      reloadList();
    }
  }

  async function moveMessages(items, target) {
    if (!items.length || !state.cur || target === state.cur.path) return;
    const { accountId, path } = state.cur;
    const f = folder(accountId, target);
    dropFromList(items);
    try {
      await api('messages.move', { accountId, path, uids: items.map((m) => m.uid), target });
      P.toast('Verplaatst naar ' + (f ? f.label : target));
      refreshFoldersSoon(accountId);
    } catch (e) {
      oops('Verplaatsen mislukt', e);
      reloadList();
    }
  }

  async function pickTarget(items) {
    if (!state.cur) return;
    const options = foldersOf(state.cur.accountId).filter((f) => f.path !== state.cur.path && f.role !== 'drafts' && f.role !== 'flagged');
    const select = el('select', null, options.map((f) => el('option', { value: f.path, text: '\u00a0\u00a0'.repeat(f.depth) + f.label })));
    const target = await P.dialog({
      title: 'Verplaatsen naar',
      content: el('div', null, el('label', { text: 'Map' }), select),
      buttons: [{ label: 'Annuleren', value: null }, { label: 'Verplaatsen', primary: true, value: () => select.value }],
    });
    if (target) moveMessages(items, target);
  }

  async function setFlag(items, flag, value) {
    if (!items.length || !state.cur) return;
    const { accountId, path } = state.cur;
    const change = items.filter((m) => (flag === 'seen' ? m.seen !== value : m.flagged !== value));
    if (!change.length) return;
    const f = curFolder();
    for (const m of change) {
      if (flag === 'seen') {
        m.seen = value;
        if (f) f.unseen = Math.max(0, f.unseen + (value ? -1 : 1));
      } else m.flagged = value;
    }
    renderSide();
    renderList();
    try {
      await api('messages.flag', { accountId, path, uids: change.map((m) => m.uid), flag, value });
    } catch (e) {
      oops('Markeren mislukt', e);
      reloadList();
    }
  }

  /* ---------- Koppeling met Pillar Agenda ---------- */
  const agendas = () => P.store.index().filter((d) => d.type === 'agenda');

  let contactCache = null;
  /* Adressen voor automatisch aanvullen: de contacten uit Pillar Agenda en eerder gebruikte adressen. */
  async function loadContacts() {
    if (contactCache && Date.now() - contactCache.at < 60000) return contactCache.list;
    const list = [];
    for (const d of agendas()) {
      const doc = P.store.get(d.id);
      for (const c of (doc && doc.data && doc.data.contacts) || []) {
        if (c && c.email) list.push({ name: c.name || '', address: String(c.email).trim(), source: 'Agenda' });
      }
    }
    try {
      for (const r of await api('recents.list')) list.push({ name: r.name || '', address: r.address, source: 'Eerder gebruikt' });
    } catch (e) { /* zonder eerdere adressen werkt het ook */ }
    /* En de mensen van wie in de geopende map post staat. */
    const own = new Set(ownAddresses().map((x) => x.toLowerCase()));
    for (const m of state.items) for (const p of [].concat(m.from || [], m.to || [], m.cc || [])) if (p.address && !own.has(p.address.toLowerCase())) list.push({ name: p.name || '', address: p.address, source: 'Deze map' });
    contactCache = { at: Date.now(), list: U.dedupeAddresses(list) };
    return contactCache.list;
  }

  async function pickAgenda() {
    const list = agendas();
    if (!list.length) {
      const doc = P.store.create('agenda', 'Agenda', { cats: [], events: [], tasks: [], contacts: [] });
      return doc;
    }
    if (list.length === 1) return P.store.get(list[0].id);
    const select = el('select', null, list.map((d) => el('option', { value: d.id, text: d.title })));
    const id = await P.dialog({
      title: 'Welke agenda?',
      content: el('div', null, el('label', { text: 'Agenda' }), select),
      buttons: [{ label: 'Annuleren', value: null }, { label: 'Kiezen', primary: true, value: () => select.value }],
    });
    return id ? P.store.get(id) : null;
  }

  const isoDate = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

  async function toAgenda(m) {
    const view = await viewOf(m).catch(() => null);
    const tomorrow = new Date(Date.now() + 86400000);
    const title = el('input', { type: 'text', value: U.baseSubject(m.subject) || 'Afspraak' });
    const date = el('input', { type: 'date', value: isoDate(tomorrow) });
    const start = el('input', { type: 'time', value: '09:00' });
    const stop = el('input', { type: 'time', value: '10:00' });
    const ok = await P.dialog({
      title: 'Afspraak maken in Agenda',
      content: el('div', null,
        el('p', { text: 'De afzender en het begin van het bericht komen in de notities van de afspraak.' }),
        el('label', { text: 'Titel' }), title,
        el('div', { class: 'dlg-row' }, el('div', null, el('label', { text: 'Datum' }), date), el('div', null, el('label', { text: 'Van' }), start), el('div', null, el('label', { text: 'Tot' }), stop))),
      buttons: [{ label: 'Annuleren', value: null }, { label: 'Afspraak maken', primary: true, value: true }],
    });
    if (!ok || !date.value) return;
    const doc = await pickAgenda();
    if (!doc) return;
    const text = view ? (view.text || U.htmlToText(view.html)) : m.preview || '';
    const data = doc.data || (doc.data = {});
    data.events = Array.isArray(data.events) ? data.events : [];
    data.events.push({
      id: P.uid(), title: title.value.trim() || 'Afspraak', date: date.value, end: '', allDay: false, start: start.value || '09:00', stop: stop.value || '10:00',
      cat: '', place: '', notes: ('E-mail van ' + U.formatAddress((m.from || [])[0]) + '\n\n' + text).slice(0, 2000), repeat: '', until: '', skip: [],
    });
    if (P.store.save(doc)) P.toast('Afspraak gezet in “' + doc.title + '”');
  }

  async function toContacts(m) {
    const from = (m.from || [])[0];
    if (!from) return;
    const doc = await pickAgenda();
    if (!doc) return;
    const data = doc.data || (doc.data = {});
    data.contacts = Array.isArray(data.contacts) ? data.contacts : [];
    if (data.contacts.some((c) => String(c.email || '').toLowerCase() === from.address.toLowerCase())) return P.toast(from.address + ' staat al in “' + doc.title + '”');
    data.contacts.push({ id: P.uid(), name: U.displayName(from), org: '', role: '', email: from.address, phone: '', mobile: '', address: '', birthday: '', notes: '' });
    if (P.store.save(doc)) {
      contactCache = null;
      P.toast(U.displayName(from) + ' toegevoegd aan de contacten van “' + doc.title + '”');
    }
  }

  /* ---------- Schrijven ---------- */
  const MAX_ATTACH = 25 * 1024 * 1024;
  const AUTOSAVE_MS = 20000;

  const compose = (function () {
    let node = null;
    let draft = null; // wat er naast de velden bij het bericht hoort
    let dirty = false;
    let busy = false;
    let f = {}; // de velden

    const signatureHtml = (acc) => (acc && acc.signature && acc.signature.trim() ? '<div data-signature="1">' + U.textToHtml('-- \n' + acc.signature.trim()) + '</div>' : '');
    let rev = 0; // telt de wijzigingen, zodat een bewaaractie weet of er intussen is doorgetypt
    let pending = null; // een bewaaractie die nog loopt
    let autoTimer = null;

    function exec(cmd, val) {
      f.editor.focus();
      document.execCommand(cmd, false, val);
      dirty = true;
    }

    /* Automatisch aanvullen onder een adresveld: het stukje na de laatste komma. */
    function suggest(input, row) {
      let box = null;
      let hits = [];
      let at = 0;
      const close = () => {
        if (box) box.remove();
        box = null;
        hits = [];
      };
      const token = () => {
        const v = input.value.slice(0, input.selectionStart);
        const cut = Math.max(v.lastIndexOf(','), v.lastIndexOf(';')) + 1;
        return { start: cut, text: v.slice(cut).trim() };
      };
      const choose = (c) => {
        const t = token();
        const before = input.value.slice(0, t.start).trimEnd();
        const after = input.value.slice(input.selectionStart).replace(/^[\s,;]+/, '');
        input.value = (before ? before + ' ' : '') + U.formatAddress(c) + ', ' + after;
        const pos = input.value.length - after.length;
        input.setSelectionRange(pos, pos);
        dirty = true;
        close();
      };
      const paint = () => {
        box.textContent = '';
        hits.forEach((c, i) => box.append(el('button', { type: 'button', class: i === at ? 'on' : '', onmousedown: (e) => {
          e.preventDefault();
          choose(c);
        } }, el('span', { text: c.name || c.address }), c.name ? el('small', { text: c.address }) : null)));
      };
      input.addEventListener('input', async () => {
        const t = token().text.toLowerCase();
        if (t.length < 1) return close();
        const all = await loadContacts();
        const already = new Set(U.parseAddresses(input.value).map((a) => a.address.toLowerCase()));
        hits = all.filter((c) => !already.has(c.address.toLowerCase()) && (c.address.toLowerCase().includes(t) || c.name.toLowerCase().includes(t))).slice(0, 6);
        if (!hits.length) return close();
        at = 0;
        if (!box) {
          box = el('div', { class: 'ml-suggest' });
          row.append(box);
        }
        paint();
      });
      input.addEventListener('keydown', (e) => {
        if (!box) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          at = (at + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length;
          paint();
        } else if (e.key === 'Enter' || e.key === 'Tab') {
          e.preventDefault();
          choose(hits[at]);
        } else if (e.key === 'Escape') {
          e.stopPropagation();
          close();
        }
      });
      input.addEventListener('blur', () => setTimeout(close, 120));
    }

    function renderAttachments() {
      f.atts.textContent = '';
      draft.attachments.forEach((a, i) => {
        f.atts.append(el('div', { class: 'ml-att', title: a.name },
          el('span', { html: P.icon('attach') }),
          el('span', { class: 'ml-att-name', text: a.name }),
          el('span', { class: 'ml-att-size', text: U.formatSize(a.size) }),
          el('button', { type: 'button', title: 'Bijlage weghalen', 'aria-label': a.name + ' weghalen', html: P.icon('x'), onclick: () => {
            draft.attachments.splice(i, 1);
            dirty = true;
            renderAttachments();
          } })));
      });
    }

    async function addFiles(files) {
      for (const file of files) {
        draft.attachments.push({ name: file.name, size: file.size, type: file.type, data: new Uint8Array(await file.arrayBuffer()) });
      }
      dirty = true;
      renderAttachments();
    }

    async function insertImage(file) {
      try {
        const img = await P.readImage(file, 1200);
        exec('insertHTML', '<img src="' + img.src + '" alt="">');
      } catch (e) {
        P.toast(e.message);
      }
    }

    function build() {
      const tool = (icon, title, fn) => el('button', { type: 'button', class: 'tb-btn', title, 'aria-label': title, html: P.icon(icon), onmousedown: (e) => e.preventDefault(), onclick: fn });
      f.from = el('select', { 'aria-label': 'Van' }, state.accounts.map((a) => el('option', { value: a.id, text: U.formatAddress({ name: a.name, address: a.email }) })));
      f.to = el('input', { type: 'text', id: 'c-to', 'aria-label': 'Aan', spellcheck: 'false', autocomplete: 'off' });
      f.cc = el('input', { type: 'text', id: 'c-cc', 'aria-label': 'Cc', spellcheck: 'false', autocomplete: 'off' });
      f.bcc = el('input', { type: 'text', id: 'c-bcc', 'aria-label': 'Bcc', spellcheck: 'false', autocomplete: 'off' });
      f.subject = el('input', { type: 'text', id: 'c-subject', 'aria-label': 'Onderwerp', maxlength: '400' });
      f.editor = el('div', { class: 'ml-c-editor', id: 'c-editor', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Bericht', spellcheck: 'true' });
      f.atts = el('div', { class: 'ml-c-atts' });
      f.title = el('strong', { text: 'Nieuw bericht' });
      f.note = el('span', { class: 'ml-c-note' });
      f.send = el('button', { type: 'button', class: 'btn primary', id: 'c-send', title: 'Verzenden (Ctrl+Enter)', html: P.icon('send'), onclick: send }, 'Verzenden');
      const rowFrom = el('div', { class: 'ml-c-row' }, el('label', { text: 'Van' }), f.from);
      const rowTo = el('div', { class: 'ml-c-row' }, el('label', { for: 'c-to', text: 'Aan' }), f.to,
        el('button', { type: 'button', class: 'ml-c-toggle', text: 'Cc/Bcc', title: 'Cc en Bcc tonen', onclick: () => showCc(true) }));
      f.rowCc = el('div', { class: 'ml-c-row', hidden: true }, el('label', { for: 'c-cc', text: 'Cc' }), f.cc);
      f.rowBcc = el('div', { class: 'ml-c-row', hidden: true }, el('label', { for: 'c-bcc', text: 'Bcc' }), f.bcc);
      rowFrom.hidden = state.accounts.length < 2;
      suggest(f.to, rowTo);
      suggest(f.cc, f.rowCc);
      suggest(f.bcc, f.rowBcc);
      node = el('section', { class: 'ml-compose', 'aria-label': 'Bericht schrijven' },
        el('header', { class: 'ml-c-head' }, f.title,
          el('button', { type: 'button', title: 'Verkleinen', 'aria-label': 'Verkleinen', html: P.icon('minimize'), onclick: (e) => {
            e.stopPropagation();
            node.classList.toggle('min');
          } }),
          el('button', { type: 'button', title: 'Groter of kleiner', 'aria-label': 'Groter of kleiner', html: P.icon('expand'), onclick: (e) => {
            e.stopPropagation();
            node.classList.remove('min');
            node.classList.toggle('big');
          } }),
          el('button', { type: 'button', title: 'Sluiten', 'aria-label': 'Sluiten', html: P.icon('x'), onclick: (e) => {
            e.stopPropagation();
            close();
          } })),
        el('div', { class: 'ml-c-fields' }, rowFrom, rowTo, f.rowCc, f.rowBcc, el('div', { class: 'ml-c-row' }, el('label', { for: 'c-subject', text: 'Onderwerp' }), f.subject)),
        el('div', { class: 'ml-c-tools' },
          tool('bold', 'Vet (Ctrl+B)', () => exec('bold')),
          tool('italic', 'Cursief (Ctrl+I)', () => exec('italic')),
          tool('underline', 'Onderstrepen (Ctrl+U)', () => exec('underline')),
          el('span', { class: 'tb-sep' }),
          tool('listUl', 'Lijst met opsommingstekens', () => exec('insertUnorderedList')),
          tool('listOl', 'Genummerde lijst', () => exec('insertOrderedList')),
          el('span', { class: 'tb-sep' }),
          tool('link', 'Koppeling invoegen', addLink),
          tool('image', 'Afbeelding invoegen', async () => {
            const file = await P.pickFile('image/*');
            if (file) insertImage(file);
          }),
          tool('clear', 'Opmaak wissen', () => exec('removeFormat')),
          el('span', { class: 'tb-sep' }),
          tool('attach', 'Bijlage toevoegen', pickFiles)),
        f.editor, f.atts,
        el('footer', { class: 'ml-c-foot' }, f.send,
          el('button', { type: 'button', class: 'btn', id: 'c-draft', title: 'In Concepten bewaren (Ctrl+S)', onclick: () => saveDraft(false) }, 'Concept bewaren'),
          f.note, el('span', { class: 'spacer' }),
          el('button', { type: 'button', class: 'btn', id: 'c-discard', title: 'Bericht weggooien', html: P.icon('trash'), onclick: discard }, 'Weggooien')));
      node.querySelector('.ml-c-head').addEventListener('click', () => node.classList.remove('min'));
      node.addEventListener('input', () => {
        dirty = true;
        rev++;
        /* Bewaar een begonnen bericht vanzelf in Concepten als er even niet wordt getypt. */
        clearTimeout(autoTimer);
        autoTimer = setTimeout(() => {
          if (node && dirty && !busy && hasContent()) saveDraft(true);
        }, AUTOSAVE_MS);
      });
      node.addEventListener('keydown', (e) => {
        const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
        if (ctrl && e.key === 'Enter') {
          e.preventDefault();
          send();
        } else if (ctrl && e.key.toLowerCase() === 's') {
          e.preventDefault();
          saveDraft(false);
        } else if (e.key === 'Escape' && !document.querySelector('dialog[open]')) node.classList.add('min');
      });
      f.from.addEventListener('change', () => {
        /* Een bewaard concept staat bij het vorige account; het wordt daar opgeruimd zodra het bij
           het nieuwe account is bewaard of het bericht is verzonden. */
        if (draft.saved) {
          draft.stale = draft.stale || { accountId: draft.account, ...draft.saved };
          draft.saved = null;
        }
        draft.account = f.from.value;
        dirty = true;
        /* Een ander account: wissel de handtekening. */
        const old = f.editor.querySelector('[data-signature]');
        const acc = account(f.from.value);
        if (old) old.remove();
        if (acc && acc.signature) {
          const quote = f.editor.querySelector('blockquote');
          const holder = document.createElement('div');
          holder.innerHTML = signatureHtml(acc);
          let before = quote ? quote.previousElementSibling || quote : null;
          if (before && before.previousElementSibling && !before.previousElementSibling.textContent.trim()) before = before.previousElementSibling;
          if (before) before.before(...holder.childNodes);
          else f.editor.append(...holder.childNodes);
        }
      });
      f.editor.addEventListener('paste', (e) => {
        const files = [...(e.clipboardData.files || [])];
        const image = files.find((x) => x.type.startsWith('image/'));
        if (image) {
          e.preventDefault();
          return insertImage(image);
        }
        const html = e.clipboardData.getData('text/html');
        if (html) {
          e.preventDefault();
          exec('insertHTML', P.sanitize(html, { strip: true }));
        }
      });
      node.addEventListener('dragover', (e) => {
        if (![...e.dataTransfer.types].includes('Files')) return;
        e.preventDefault();
        node.classList.add('dragover');
      });
      node.addEventListener('dragleave', (e) => {
        if (!node.contains(e.relatedTarget)) node.classList.remove('dragover');
      });
      node.addEventListener('drop', (e) => {
        node.classList.remove('dragover');
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        addFiles([...e.dataTransfer.files]);
      });
      document.body.append(node);
    }

    function showCc(focus) {
      f.rowCc.hidden = false;
      f.rowBcc.hidden = false;
      if (focus) f.cc.focus();
    }

    async function addLink() {
      const sel = getSelection();
      const range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
      const url = await P.prompt({ title: 'Koppeling invoegen', label: 'Adres', placeholder: 'https://', okLabel: 'Invoegen' });
      if (!url || !url.trim()) return;
      let href = url.trim();
      if (!/^(https?:|mailto:|tel:)/i.test(href)) href = (U.validAddress(href) ? 'mailto:' : 'https://') + href;
      f.editor.focus();
      if (range) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
      if (sel.toString()) exec('createLink', href);
      else exec('insertHTML', '<a href="' + P.esc(href) + '">' + P.esc(url.trim()) + '</a>');
    }

    async function pickFiles() {
      try {
        const files = await api('compose.pickFiles');
        for (const a of files) draft.attachments.push(a);
        if (files.length) dirty = true;
        renderAttachments();
      } catch (e) {
        oops('Bijlage toevoegen mislukt', e);
      }
    }

    /* Zet de velden om naar wat het hoofdproces verstuurt. Geeft null (met melding) als er iets niet klopt. */
    function collect(strict) {
      const parse = (input, label) => {
        const list = U.parseAddresses(input.value);
        const bad = list.filter((a) => !U.validAddress(a.address));
        if (bad.length && strict) {
          P.toast('Dit adres bij ' + label + ' klopt niet: ' + bad[0].address, 6000);
          input.focus();
          return null;
        }
        return list.filter((a) => U.validAddress(a.address));
      };
      const to = parse(f.to, 'Aan');
      const cc = to && parse(f.cc, 'Cc');
      const bcc = cc && parse(f.bcc, 'Bcc');
      if (!bcc) return null;
      /* Zet in een los document (waarin niets wordt geladen) de niet-geladen afbeeldingen terug. */
      const out = new DOMParser().parseFromString('<!doctype html><html><body>' + f.editor.innerHTML + '</body></html>', 'text/html');
      out.body.querySelectorAll('img[data-remote]').forEach((img) => {
        img.setAttribute('src', img.getAttribute('data-remote'));
        img.removeAttribute('data-remote');
      });
      out.body.querySelectorAll('[data-signature]').forEach((n) => n.removeAttribute('data-signature'));
      const body = out.body.innerHTML;
      const html = '<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.5">' + body + '</div>';
      return {
        accountId: f.from.value, to, cc, bcc, subject: f.subject.value.trim(), html, text: U.htmlToText(body),
        attachments: draft.attachments.map((a) => (a.token ? { token: a.token } : a.ref ? { ref: a.ref } : { name: a.name, type: a.type, data: a.data })),
        inReplyTo: draft.inReplyTo, references: draft.references, draft: draft.saved,
        /* De beantwoord-markering hoort bij het account waarin het oorspronkelijke bericht staat. */
        reply: draft.reply && f.from.value === draft.origin ? draft.reply : null,
      };
    }

    function setBusy(on, text) {
      busy = on;
      f.send.disabled = on;
      f.note.textContent = text || '';
    }

    async function send() {
      clearTimeout(autoTimer);
      if (pending) await pending;
      if (busy || !node) return;
      const msg = collect(true);
      if (!msg) return;
      if (!msg.to.length && !msg.cc.length && !msg.bcc.length) {
        P.toast('Vul bij Aan minstens één e-mailadres in.');
        return f.to.focus();
      }
      if (!msg.subject && !(await P.confirm({ title: 'Verzenden zonder onderwerp?', text: 'Dit bericht heeft nog geen onderwerp.', okLabel: 'Toch verzenden' }))) return f.subject.focus();
      const size = draft.attachments.reduce((n, a) => n + (a.size || 0), 0);
      if (size > MAX_ATTACH && !(await P.confirm({ title: 'Grote bijlagen', text: 'De bijlagen zijn samen ' + U.formatSize(size) + '. Veel mailservers weigeren berichten boven de 25 MB.', okLabel: 'Toch verzenden' }))) return;
      setBusy(true, 'Verzenden…');
      try {
        const res = await api('compose.send', msg);
        const sentFrom = msg.accountId;
        dropStale();
        hide();
        P.toast(res.warning || 'Bericht verzonden', res.warning ? 8000 : 0);
        contactCache = null;
        refreshFoldersSoon(sentFrom);
        if (state.cur && state.cur.accountId === sentFrom && ['sent', 'drafts'].includes(roleOf(sentFrom, state.cur.path))) reloadList();
        else if (msg.reply && state.cur) {
          const m = state.items.find((x) => x.uid === msg.reply.uid);
          if (m && msg.reply.kind !== 'forward') m.answered = true;
        }
      } catch (e) {
        setBusy(false, '');
        P.toast('Verzenden mislukt: ' + e.message, 9000);
      }
    }

    function saveDraft(silent) {
      if (pending) return pending;
      pending = saveDraftNow(silent).finally(() => (pending = null));
      return pending;
    }

    async function saveDraftNow(silent) {
      if (busy) return false;
      clearTimeout(autoTimer);
      const msg = collect(false);
      if (!msg) return false;
      const at = rev;
      const mine = draft;
      setBusy(true, 'Concept bewaren…');
      try {
        const res = await api('compose.saveDraft', msg);
        if (draft !== mine) return true; // het venster is intussen gesloten
        draft.saved = res.uid ? { path: res.path, uid: res.uid } : null;
        dropStale();
        dirty = rev !== at;
        setBusy(false, 'Bewaard in Concepten');
        if (!silent) P.toast('Concept bewaard');
        refreshFoldersSoon(msg.accountId);
        if (state.cur && state.cur.accountId === msg.accountId && roleOf(msg.accountId, state.cur.path) === 'drafts') reloadList();
        return true;
      } catch (e) {
        if (draft !== mine) return false;
        setBusy(false, '');
        if (!silent) P.toast('Concept bewaren mislukt: ' + e.message, 8000);
        return false;
      }
    }

    /* Ruimt het concept op dat nog bij een eerder gekozen account stond. */
    function dropStale() {
      const old = draft && draft.stale;
      if (!old) return;
      draft.stale = null;
      api('messages.remove', { accountId: old.accountId, path: old.path, uids: [old.uid], permanent: true }).then(() => refreshFoldersSoon(old.accountId), () => {});
    }

    function hide() {
      clearTimeout(autoTimer);
      if (node) node.remove();
      node = null;
      draft = null;
      dirty = false;
      busy = false;
    }

    const hasContent = () => !!node && dirty && !!(f.to.value.trim() || f.subject.value.trim() || f.editor.textContent.trim() || draft.attachments.length);

    /* Sluiten: vraag wat er met een begonnen bericht moet gebeuren. Geeft false als de gebruiker annuleert. */
    async function close() {
      if (!node) return true;
      if (!hasContent()) {
        hide();
        return true;
      }
      node.classList.remove('min');
      const choice = await P.dialog({
        title: 'Bericht bewaren?',
        content: el('p', { text: 'Je bent een bericht aan het schrijven. Wil je het bewaren in Concepten om er later mee verder te gaan?' }),
        buttons: [{ label: 'Annuleren', value: null }, { label: 'Weggooien', value: 'drop' }, { label: 'Concept bewaren', primary: true, value: 'save' }],
      });
      if (choice === 'save') {
        if (pending) await pending;
        if (dirty && !(await saveDraft(false))) return false;
        hide();
        P.toast('Concept bewaard');
        return true;
      }
      if (choice === 'drop') {
        hide();
        return true;
      }
      return false;
    }

    async function discard() {
      /* Het bewaarde concept staat bij het gekozen account, of nog bij een eerder gekozen account. */
      const saved = draft && (draft.saved ? { accountId: f.from.value, ...draft.saved } : draft.stale);
      const accId = saved ? saved.accountId : f.from.value;
      if (hasContent() || saved) {
        const ok = await P.confirm({ title: 'Bericht weggooien?', text: saved ? 'Het bericht en het bewaarde concept worden verwijderd.' : 'Wat je hebt geschreven gaat verloren.', okLabel: 'Weggooien', danger: true });
        if (!ok) return;
      }
      hide();
      if (saved) {
        try {
          await api('messages.remove', { accountId: accId, path: saved.path, uids: [saved.uid], permanent: true });
          refreshFoldersSoon(accId);
          if (state.cur && state.cur.accountId === accId && state.cur.path === saved.path) reloadList();
        } catch (e) { /* het concept blijft dan in Concepten staan */ }
      }
    }

    /* Opent het schrijfvenster. init: { accountId, to, cc, bcc, subject, html, attachments, inReplyTo, references, reply, saved, title, raw } */
    async function open(init) {
      if (!state.accounts.length) return P.toast('Voeg eerst een account toe.');
      if (node && !(await close())) return;
      contactCache = null; // in Agenda kan intussen een contact zijn toegevoegd
      const o = init || {};
      draft = { attachments: (o.attachments || []).slice(), inReplyTo: o.inReplyTo || '', references: o.references || [], reply: o.reply || null, saved: o.saved || null };
      build();
      const accId = o.accountId || (state.cur && state.cur.accountId) || state.accounts[0].id;
      f.from.value = account(accId) ? accId : state.accounts[0].id;
      draft.origin = draft.account = f.from.value;
      f.to.value = o.to || '';
      f.cc.value = o.cc || '';
      f.bcc.value = o.bcc || '';
      if (o.cc || o.bcc) showCc(false);
      f.subject.value = o.subject || '';
      f.title.textContent = o.title || 'Nieuw bericht';
      const sig = o.raw ? '' : signatureHtml(account(f.from.value));
      /* Bij een antwoord komt de handtekening boven het aangehaalde bericht. */
      f.editor.innerHTML = o.raw ? o.html || '<p><br></p>' : (o.html || '<p><br></p>') + (sig ? '<p><br></p>' + sig : '') + (o.quote || '');
      renderAttachments();
      dirty = false;
      if (!f.to.value.trim()) f.to.focus();
      else if (!f.subject.value.trim()) f.subject.focus();
      else {
        f.editor.focus();
        const r = document.createRange();
        r.setStart(f.editor, 0);
        r.collapse(true);
        getSelection().removeAllRanges();
        getSelection().addRange(r);
      }
    }

    return { open, close, isOpen: () => !!node, hasContent, send };
  })();

  /* Beantwoorden (reply), allen beantwoorden (all) of doorsturen (forward). */
  async function replyTo(m, kind) {
    if (!m) return;
    if (!state.accounts.length) return P.toast('Voeg eerst een account toe om te kunnen antwoorden.');
    let view;
    try {
      view = await viewOf(m);
    } catch (e) {
      return oops('Het bericht kan niet worden geladen', e);
    }
    /* Afbeeldingen van internet blijven ook in het schrijfvenster ongeladen; bij het verzenden komen ze terug. */
    const clean = { ...view, html: view.html ? cleanMail(view.html, false, true).html : '' };
    const accId = (!m.eml && state.cur && state.cur.accountId) || state.accounts[0].id;
    const ref = m.eml ? null : { path: state.cur.path, uid: m.uid, kind: kind === 'forward' ? 'forward' : 'reply' };
    const headers = U.replyHeaders(view);
    if (kind === 'forward') {
      return compose.open({
        accountId: accId, subject: U.forwardSubject(view.subject), quote: U.quoteForward(clean), title: 'Doorsturen', reply: ref,
        attachments: m.eml ? [] : view.attachments.map((a) => ({ name: a.name, size: a.size, ref: { accountId: accId, path: state.cur.path, uid: m.uid, index: a.index } })),
        inReplyTo: '', references: headers.references,
      });
    }
    const who = U.replyRecipients(view, ownAddresses(), kind === 'all');
    compose.open({
      accountId: accId, to: U.formatAddresses(who.to), cc: U.formatAddresses(who.cc), subject: U.replySubject(view.subject), quote: U.quoteReply(clean),
      title: kind === 'all' ? 'Allen beantwoorden' : 'Beantwoorden', reply: ref, inReplyTo: headers.inReplyTo, references: headers.references,
    });
  }

  async function openDraft(m) {
    try {
      const view = await api('messages.get', { ...msgRef(m), markSeen: false });
      compose.open({
        accountId: state.cur.accountId, to: U.formatAddresses(view.to), cc: U.formatAddresses(view.cc), bcc: U.formatAddresses(view.bcc), subject: view.subject,
        html: view.html ? cleanMail(view.html, false, true).html : U.textToHtml(view.text), raw: true, title: 'Concept',
        inReplyTo: view.inReplyTo ? '<' + view.inReplyTo + '>' : '', references: view.references.map((r) => '<' + r + '>'),
        saved: { path: state.cur.path, uid: m.uid },
        attachments: view.attachments.map((a) => ({ name: a.name, size: a.size, ref: { accountId: state.cur.accountId, path: state.cur.path, uid: m.uid, index: a.index } })),
      });
    } catch (e) {
      oops('Het concept kan niet worden geopend', e);
    }
  }

  /* ---------- Losse .eml-bestanden ---------- */
  function showEml(view) {
    state.loose = view;
    state.sel = null;
    renderSide();
    const m = { uid: 0, eml: view.eml, view, subject: view.subject, from: view.from, to: view.to, cc: view.cc, date: view.date, seen: true, preview: '' };
    state.active = m;
    reader.textContent = '';
    reader.append(el('div', { class: 'ml-thread' },
      el('div', { class: 'ml-file-note', text: 'Dit bericht komt uit het bestand ' + (view.name || 'dat je hebt geopend') + ' en staat niet in een van je mappen.' }),
      el('div', { class: 'ml-thread-head' }, el('h2', { text: view.subject || '(geen onderwerp)' })),
      el('div', { class: 'ml-tools' },
        el('button', { type: 'button', class: 'btn', html: P.icon('reply'), onclick: () => replyTo(m, 'reply') }, 'Beantwoorden'),
        el('button', { type: 'button', class: 'btn', html: P.icon('replyAll'), onclick: () => replyTo(m, 'all') }, 'Allen'),
        el('button', { type: 'button', class: 'btn', html: P.icon('forward'), onclick: () => replyTo(m, 'forward') }, 'Doorsturen'),
        el('span', { class: 'spacer' }),
        el('button', { type: 'button', class: 'btn', html: P.icon('print'), onclick: () => window.print() }, 'Afdrukken')),
      messageCard(m, true)));
    if (!state.accounts.length) {
      $('welcome').hidden = true;
      $('mail').hidden = false;
      rows.textContent = '';
      renderListHead();
    }
  }

  async function openEml() {
    try {
      const view = await api('eml.pick');
      if (view) showEml(view);
    } catch (e) {
      oops('Het bestand kan niet worden geopend', e);
    }
  }

  /* ---------- Accounts ---------- */
  function openDialog(title, body, foot, wide) {
    const dlg = el('dialog', { class: 'dlg' + (wide ? ' wide' : '') });
    const form = el('form', { method: 'dialog', onsubmit: (e) => e.preventDefault() }, el('h2', { text: title }), el('div', { class: 'dlg-body' }, body), el('div', { class: 'dlg-foot' }, foot));
    dlg.append(form);
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    return dlg;
  }

  const SECURITY = [['ssl', 'SSL/TLS'], ['starttls', 'STARTTLS'], ['none', 'Geen (onveilig)']];

  function editAccount(acc) {
    return new Promise((resolve) => {
      const isNew = !acc;
      const a = acc || { name: '', email: '', user: '', imap: { host: '', port: 993, security: 'ssl' }, smtp: { host: '', port: 587, security: 'starttls' }, signature: '', saveSent: true, looseTls: false };
      const input = (type, value, attrs) => el('input', { type, value: value == null ? '' : String(value), ...attrs });
      const sel = (value) => el('select', null, SECURITY.map(([v, label]) => el('option', { value: v, text: label, selected: v === value })));
      const name = input('text', a.name, { id: 'acc-name', placeholder: 'Zoals ontvangers je naam zien', autocomplete: 'off' });
      const email = input('email', a.email, { id: 'acc-email', placeholder: 'naam@voorbeeld.nl', autocomplete: 'off', spellcheck: 'false' });
      const password = input('password', '', { id: 'acc-password', placeholder: isNew ? '' : 'Laat leeg om het bewaarde wachtwoord te houden', autocomplete: 'new-password' });
      const user = input('text', a.user && a.user !== a.email ? a.user : '', { id: 'acc-user', placeholder: 'Meestal je e-mailadres', autocomplete: 'off', spellcheck: 'false' });
      const imapHost = input('text', a.imap.host, { id: 'acc-imap-host', spellcheck: 'false' });
      const imapPort = input('number', a.imap.port, { id: 'acc-imap-port', min: '1', max: '65535' });
      const imapSec = sel(a.imap.security);
      imapSec.id = 'acc-imap-sec';
      const smtpHost = input('text', a.smtp.host, { id: 'acc-smtp-host', spellcheck: 'false' });
      const smtpPort = input('number', a.smtp.port, { id: 'acc-smtp-port', min: '1', max: '65535' });
      const smtpSec = sel(a.smtp.security);
      smtpSec.id = 'acc-smtp-sec';
      const saveSent = el('input', { type: 'checkbox', checked: a.saveSent !== false });
      const looseTls = el('input', { type: 'checkbox', checked: !!a.looseTls });
      const signature = el('textarea', { id: 'acc-signature', rows: '3', placeholder: 'Bijvoorbeeld: Met vriendelijke groet,' });
      signature.value = a.signature || '';
      const note = el('div', { class: 'ml-note', hidden: true });
      const result = el('div', { id: 'acc-result' });
      const details = el('details', { open: !isNew ? null : null },
        el('summary', { text: 'Serverinstellingen' }),
        el('div', { class: 'dlg-row narrow' }, el('div', null, el('label', { for: 'acc-imap-host', text: 'IMAP-server (inkomend)' }), imapHost), el('div', null, el('label', { for: 'acc-imap-port', text: 'Poort' }), imapPort), el('div', null, el('label', { for: 'acc-imap-sec', text: 'Beveiliging' }), imapSec)),
        el('div', { class: 'dlg-row narrow' }, el('div', null, el('label', { for: 'acc-smtp-host', text: 'SMTP-server (uitgaand)' }), smtpHost), el('div', null, el('label', { for: 'acc-smtp-port', text: 'Poort' }), smtpPort), el('div', null, el('label', { for: 'acc-smtp-sec', text: 'Beveiliging' }), smtpSec)),
        el('label', { for: 'acc-user', text: 'Gebruikersnaam' }), user,
        el('label', { class: 'dlg-check' }, saveSent, 'Verzonden berichten in de map Verzonden zetten'),
        el('label', { class: 'dlg-check' }, looseTls, 'Certificaat van de server niet controleren (alleen voor een server op je eigen netwerk)'));
      let touched = !isNew;
      let provider = null;
      [imapHost, imapPort, imapSec, smtpHost, smtpPort, smtpSec].forEach((n) => n.addEventListener('input', () => (touched = true)));

      const applyProvider = () => {
        provider = U.guessProvider(email.value);
        note.hidden = !provider || !provider.note;
        note.className = 'ml-note' + (provider && provider.unsupported ? ' bad' : provider && (provider.appPassword || !provider.known) ? ' warn' : '');
        note.textContent = provider && provider.note ? provider.note : '';
        if (!provider || touched) return;
        imapHost.value = provider.imap.host;
        imapPort.value = provider.imap.port;
        imapSec.value = provider.imap.security;
        smtpHost.value = provider.smtp.host;
        smtpPort.value = provider.smtp.port;
        smtpSec.value = provider.smtp.security;
        saveSent.checked = provider.saveSent !== false;
        if (!provider.known) details.open = true;
      };
      email.addEventListener('input', applyProvider);
      applyProvider();

      const read = () => ({
        id: a.id, name: name.value.trim(), email: email.value.trim(), user: user.value.trim(),
        imap: { host: imapHost.value.trim(), port: Number(imapPort.value), security: imapSec.value },
        smtp: { host: smtpHost.value.trim(), port: Number(smtpPort.value), security: smtpSec.value },
        signature: signature.value, saveSent: saveSent.checked, looseTls: looseTls.checked,
      });
      const show = (cls, lines) => {
        result.textContent = '';
        for (const line of [].concat(lines)) result.append(el('div', { class: 'ml-note ' + cls, text: line }));
        result.scrollIntoView({ block: 'nearest' });
      };

      let tested = false;
      const runTest = async () => {
        show('', 'Verbinding testen…');
        const res = await api('accounts.test', { account: read(), password: password.value });
        const lines = [];
        if (!res.imap.ok) lines.push('Inkomend (IMAP): ' + res.imap.error);
        if (!res.smtp.ok) lines.push('Uitgaand (SMTP): ' + res.smtp.error);
        if (lines.length) {
          show('bad', lines);
          details.open = true;
          return false;
        }
        show('good', 'De verbinding werkt: aanmelden bij de IMAP- en de SMTP-server is gelukt.');
        return true;
      };
      const busy = (on) => [btnTest, btnSave].forEach((b) => (b.disabled = on));

      const btnTest = el('button', { type: 'button', class: 'btn', id: 'acc-test', text: 'Verbinding testen', onclick: async () => {
        busy(true);
        try {
          await runTest();
        } catch (e) {
          show('bad', e.message);
        }
        busy(false);
      } });
      const btnSave = el('button', { type: 'submit', class: 'btn primary', id: 'acc-save', text: 'Opslaan', onclick: async (e) => {
        e.preventDefault();
        busy(true);
        try {
          /* Eerst proberen of het werkt; lukt dat niet, dan mag de gebruiker het toch opslaan. */
          if (!tested) {
            tested = true;
            if (!(await runTest())) {
              btnSave.textContent = 'Toch opslaan';
              busy(false);
              return;
            }
          }
          const saved = await api('accounts.save', { account: read(), password: password.value });
          dlg.close();
          resolve(saved);
        } catch (err) {
          show('bad', err.message);
          tested = false;
          btnSave.textContent = 'Opslaan';
        }
        busy(false);
      } });
      [email, password, imapHost, imapPort, imapSec, smtpHost, smtpPort, smtpSec, user, looseTls].forEach((n) => n.addEventListener('input', () => {
        tested = false;
        btnSave.textContent = 'Opslaan';
      }));
      const btnRemove = isNew ? null : el('button', { type: 'button', class: 'btn left', text: 'Account verwijderen', onclick: async () => {
        const ok = await P.confirm({ title: 'Account verwijderen?', text: a.email + ' verdwijnt uit Pillar Mail, samen met wat Pillar op deze pc heeft bewaard. Je berichten blijven op de server staan.', okLabel: 'Verwijderen', danger: true });
        if (!ok) return;
        try {
          await api('accounts.remove', { id: a.id });
          dlg.close();
          resolve({ removed: a.id });
        } catch (err) {
          show('bad', err.message);
        }
      } });
      const dlg = openDialog(isNew ? 'Account toevoegen' : 'Account instellen', [
        state.canStore ? null : el('div', { class: 'ml-note warn', text: 'Deze pc heeft geen beveiligde opslag voor wachtwoorden. Pillar onthoudt het wachtwoord daarom alleen tot je de app sluit.' }),
        el('label', { for: 'acc-name', text: 'Je naam' }), name,
        el('label', { for: 'acc-email', text: 'E-mailadres' }), email,
        el('label', { for: 'acc-password', text: 'Wachtwoord' }), password,
        note, details,
        el('label', { for: 'acc-signature', text: 'Handtekening' }), signature,
        result,
      ], [btnRemove, btnTest, el('button', { type: 'button', class: 'btn', text: 'Annuleren', onclick: () => dlg.close() }), btnSave], true);
      dlg.addEventListener('close', () => resolve(null));
      (isNew ? name : password).focus();
    }).then(async (res) => {
      if (res) await reloadAccounts(res.removed ? null : res.id);
      return res;
    });
  }

  function manageAccounts() {
    const list = el('div', { class: 'ml-acc-list' });
    const paint = () => {
      list.textContent = '';
      if (!state.accounts.length) list.append(el('p', { text: 'Er is nog geen account ingesteld.' }));
      for (const a of state.accounts) {
        list.append(el('div', { class: 'ml-acc-item' },
          el('span', { class: 'ml-avatar', style: { background: U.colorFor(a.email) }, text: U.initials({ name: a.name, address: a.email }) }),
          el('div', { class: 't' }, el('strong', { text: a.name || a.email }), el('small', { text: a.email + ' · ' + a.imap.host })),
          el('button', { type: 'button', class: 'btn', text: 'Instellen', onclick: async () => {
            dlg.close();
            await editAccount(a);
          } })));
      }
    };
    paint();
    const threadsBox = el('input', { type: 'checkbox', checked: prefs.threads });
    threadsBox.addEventListener('change', () => {
      prefs.threads = threadsBox.checked;
      savePrefs();
      renderList();
    });
    const dlg = openDialog('Accounts', [
      list,
      el('label', { class: 'dlg-check' }, threadsBox, 'Berichten met hetzelfde onderwerp groeperen tot gesprekken'),
    ], [
      el('button', { type: 'button', class: 'btn left', html: P.icon('plus'), onclick: async () => {
        dlg.close();
        await editAccount(null);
      } }, 'Account toevoegen'),
      el('button', { type: 'button', class: 'btn primary', text: 'Sluiten', onclick: () => dlg.close() }),
    ], true);
  }

  async function reloadAccounts(selectId) {
    const res = await api('accounts.list');
    state.accounts = res.accounts;
    state.canStore = res.canStore;
    for (const id of Object.keys(state.folders)) if (!account(id)) delete state.folders[id];
    showMain();
    if (!state.accounts.length) return;
    await Promise.all(state.accounts.map((a) => loadFolders(a.id, true).catch(() => {})));
    renderSide();
    const pick = account(selectId) || curAccount() || state.accounts[0];
    if (!state.cur || state.cur.accountId !== pick.id || selectId) openFolder(pick.id, 'INBOX');
    state.accounts.forEach((a) => loadFolders(a.id, false).catch((e) => {
      if (e.code === 'auth' || e.code === 'password') P.toast(a.email + ': ' + e.message, 9000);
    }));
    api('sync.check').catch(() => {});
  }

  function showMain() {
    const has = state.accounts.length > 0 || !!state.loose;
    $('mail').hidden = !has;
    const w = $('welcome');
    w.hidden = has;
    search.closest('label').hidden = !state.accounts.length;
    if (has) return;
    w.textContent = '';
    w.append(card('mail', 'Welkom bij Pillar Mail', [
      'Lees en schrijf je e-mail met je eigen account. Pillar praat rechtstreeks met de server van je aanbieder via IMAP en SMTP; er zit niets tussen.',
      'Je hebt je e-mailadres en wachtwoord nodig. Bij Gmail, iCloud en Yahoo is dat een app-wachtwoord dat je bij je aanbieder aanmaakt.',
    ], [
      el('button', { type: 'button', class: 'btn primary', id: 'btn-add-account', html: P.icon('plus'), onclick: () => editAccount(null) }, 'Account toevoegen'),
      el('button', { type: 'button', class: 'btn', html: P.icon('file'), onclick: openEml }, 'E-mailbestand openen (.eml)'),
    ]));
  }

  /* ---------- Meldingen uit het hoofdproces ---------- */
  D.mail.onEvent((ev) => {
    if (!ev || !account(ev.accountId)) return;
    if (ev.type === 'counts') {
      const f = folder(ev.accountId, ev.path) || foldersOf(ev.accountId).find((x) => x.role === 'inbox');
      if (f) {
        f.unseen = ev.unseen;
        f.total = ev.total;
        renderSide();
      }
    } else if (ev.type === 'new-mail') {
      if (state.cur && state.cur.accountId === ev.accountId && String(state.cur.path).toUpperCase() === 'INBOX' && !state.query) reloadList();
    } else if (ev.type === 'status') {
      state.conn[ev.accountId] = ev.state;
      renderSide();
    } else if (ev.type === 'open-message') {
      openFolder(ev.accountId, ev.path).then(() => {
        const t = threads().find((x) => x.items.some((m) => m.uid === ev.uid));
        if (t) openThread(t);
      });
    }
  });

  /* ---------- Knoppen en sneltoetsen ---------- */
  async function refresh() {
    if (!state.accounts.length) return;
    status.textContent = 'Vernieuwen…';
    await Promise.all(state.accounts.map((a) => loadFolders(a.id, false).catch(() => {})));
    await reloadList();
    api('sync.check').catch(() => {});
    status.textContent = '';
  }
  btnRefresh.addEventListener('click', refresh);
  btnAccounts.addEventListener('click', manageAccounts);

  function moveSelection(step) {
    const list = threads();
    if (!list.length) return;
    const ix = list.findIndex((t) => t.key === state.sel);
    const next = list[P.clamp(ix + step, 0, list.length - 1)];
    if (!next || next.key === state.sel) return;
    if (roleOf(state.cur.accountId, state.cur.path) === 'drafts') {
      state.sel = next.key;
      renderList();
    } else openThread(next);
    const row = rows.querySelector('.ml-row.on');
    if (row) row.scrollIntoView({ block: 'nearest' });
  }

  document.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) return;
    const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
    const key = e.key.toLowerCase();
    const typing = /^(input|textarea|select)$/i.test(e.target.tagName) || e.target.isContentEditable;
    if (ctrl && !e.shiftKey && key === 'n') {
      e.preventDefault();
      return compose.open();
    }
    if (e.key === 'F5') {
      e.preventDefault();
      return refresh();
    }
    if (typing) return;
    const t = currentThread();
    const m = state.active || (t && t.latest);
    if (ctrl && key === 'r') {
      e.preventDefault();
      replyTo(m, e.shiftKey ? 'all' : 'reply');
    } else if (ctrl && e.shiftKey && key === 'f') {
      e.preventDefault();
      replyTo(m, 'forward');
    } else if (ctrl && !e.shiftKey && (key === 'f' || key === 'e')) {
      e.preventDefault();
      search.focus();
      search.select();
    } else if (ctrl && !e.shiftKey && key === 'p') {
      e.preventDefault();
      if (m) window.print();
    } else if (ctrl && !e.shiftKey && key === 'o') {
      e.preventDefault();
      openEml();
    } else if (ctrl && !e.shiftKey && key === 'u') {
      e.preventDefault();
      if (t) setFlag(t.items, 'seen', t.unread > 0);
    } else if (e.key === 'Delete' && t && !ctrl) {
      e.preventDefault();
      removeMessages(t.items);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (reader.contains(e.target)) return;
      e.preventDefault();
      moveSelection(e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter' && t && roleOf(state.cur.accountId, state.cur.path) === 'drafts') {
      openDraft(t.latest);
    }
  });

  /* ---------- Start ---------- */
  (async function start() {
    const q = new URLSearchParams(location.search);
    try {
      const res = await api('accounts.list');
      state.accounts = res.accounts;
      state.canStore = res.canStore;
    } catch (e) {
      oops('Pillar Mail kan niet starten', e);
    }
    showMain();
    showPlaceholder();
    api('sync.start').catch(() => {});
    if (state.accounts.length) {
      await Promise.all(state.accounts.map((a) => loadFolders(a.id, true).catch(() => {})));
      renderSide();
      await openFolder(state.accounts[0].id, 'INBOX');
      state.accounts.forEach((a) => loadFolders(a.id, false).catch((e) => {
        if (e.code === 'auth' || e.code === 'password') P.toast(a.email + ': ' + e.message, 9000);
      }));
      api('sync.check').catch(() => {});
    }
    /* mail.html?eml=<pad> toont een bestand uit de Verkenner; ?to=…&subject=… begint een bericht (mailto). */
    if (q.get('eml')) {
      try {
        showEml(await api('eml.read', { path: q.get('eml') }));
      } catch (e) {
        oops('Het bestand kan niet worden geopend', e);
      }
      history.replaceState(null, '', location.pathname);
    } else if (q.get('mailto') || q.get('to') || q.get('compose')) {
      const init = q.get('mailto') ? fromMailto(q.get('mailto')) : { to: q.get('to') || '', cc: q.get('cc') || '', subject: q.get('subject') || '', html: U.textToHtml(q.get('body') || '') };
      history.replaceState(null, '', location.pathname);
      if (state.accounts.length) compose.open(init);
    }
  })();
})();
