/* Pillar Notes — notitieblok met secties en pagina's */
(function () {
  'use strict';
  const P = Pillar;
  const el = P.el;
  const $ = (id) => document.getElementById(id);

  /* ---------- Gegevensmodel ----------
     notitieblok = { sections: [sectie], cur: { s: sectie-id, p: pagina-id } }
     sectie      = { id, name, color, pages: [pagina] }
     pagina      = { id, title, html, created, updated } */
  const COLORS = ['#a8720b', '#c8325e', '#5b4bdb', '#2470c9', '#0e8f7e', '#5d7c1d', '#b0409c'];
  const COLOR_NAMES = ['Oker', 'Rood', 'Paars', 'Blauw', 'Groenblauw', 'Olijf', 'Roze'];
  const page = (title, html) => ({ id: P.uid(), title, html: html || '<p><br></p>', created: Date.now(), updated: Date.now() });
  const section = (name, color, pages) => ({ id: P.uid(), name, color, pages });
  const today = () => new Date().toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
  const todo = (...items) => '<ul class="todo">' + items.map((t) => '<li>' + t + '</li>').join('') + '</ul>';

  const templates = {
    blank: {
      title: 'Naamloos notitieblok',
      data: () => ({ sections: [section('Algemeen', COLORS[0], [page('')])] }),
    },
    vergaderingen: {
      title: 'Vergaderingen',
      data: () => ({
        sections: [
          section('Overleggen', COLORS[3], [
            page('Teamoverleg ' + today(),
              '<p><strong>Aanwezig:</strong> [namen]</p><h3>Agenda</h3><ol><li>Opening en mededelingen</li><li>Lopende zaken</li><li>Rondvraag</li></ol>' +
              '<h3>Notities</h3><p>Schrijf hier per agendapunt op wat er is besproken.</p>' +
              '<h3>Besluiten</h3><ul><li>[besluit]</li></ul><h3>Actiepunten</h3>' + todo('[actie] — [wie] — [wanneer]', '[actie] — [wie] — [wanneer]')),
            page('Sjabloon voor een overleg',
              '<p>Kies in het menu van deze pagina voor Dupliceren om een nieuw overleg te beginnen.</p><p><strong>Aanwezig:</strong> </p><h3>Agenda</h3><ol><li><br></li></ol><h3>Notities</h3><p><br></p><h3>Actiepunten</h3>' + todo('')),
          ]),
          section('Actielijst', COLORS[1], [
            page('Openstaande acties', '<p>Verzamel hier de actiepunten uit alle overleggen en vink af wat klaar is.</p>' + todo('Notulen rondsturen', 'Volgende overleg plannen')),
          ]),
        ],
      }),
    },
    project: {
      title: 'Projectnotities',
      data: () => ({
        sections: [
          section('Overzicht', COLORS[2], [
            page('Doel en afspraken', '<h3>Doel</h3><p>Beschrijf in een paar zinnen wat het project moet opleveren.</p><h3>Betrokkenen</h3><ul><li>[naam] — [rol]</li></ul><h3>Afspraken</h3><ul><li>[afspraak]</li></ul>'),
            page('Planning', '<table><tbody><tr><th>Fase</th><th>Wat</th><th>Gereed</th></tr><tr><td>Start</td><td><br></td><td><br></td></tr><tr><td>Uitvoering</td><td><br></td><td><br></td></tr><tr><td>Afronding</td><td><br></td><td><br></td></tr></tbody></table>'),
          ]),
          section('Logboek', COLORS[4], [page(today(), '<p>Wat is er vandaag gedaan, besloten of opgevallen?</p>')]),
          section('Ideeën', COLORS[6], [page('Losse ideeën', todo('Eerste idee'))]),
        ],
      }),
    },
  };

  /* ---------- Notitieblok laden ---------- */
  const doc = P.openDoc('notes', templates);
  if (!doc) return;
  let data = doc.data;
  if (!data || !Array.isArray(data.sections) || !data.sections.length) data = doc.data = templates.blank.data();
  for (const s of data.sections) {
    s.id = s.id || P.uid();
    s.name = String(s.name || 'Sectie');
    s.color = /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : COLORS[0];
    s.pages = Array.isArray(s.pages) ? s.pages.filter((p) => p && typeof p === 'object') : [];
    for (const p of s.pages) {
      p.id = p.id || P.uid();
      p.title = String(p.title || '');
      p.html = P.sanitize(p.html || '<p><br></p>');
      p.created = +p.created || Date.now();
      p.updated = +p.updated || p.created;
    }
  }
  data.cur = data.cur && typeof data.cur === 'object' ? data.cur : {};

  const editor = $('editor');
  const titleInput = $('page-title');
  const toolbar = $('toolbar');
  const search = $('q');

  const curSection = () => data.sections.find((s) => s.id === data.cur.s) || data.sections[0];
  const curPage = () => {
    const s = curSection();
    return s.pages.find((p) => p.id === data.cur.p) || null;
  };

  function cleanHtml() {
    const clone = editor.cloneNode(true);
    clone.querySelectorAll('[class=""]').forEach((n) => n.removeAttribute('class'));
    return clone.innerHTML;
  }
  /* Zet wat er in beeld staat terug in het notitieblok. */
  function commit() {
    const p = curPage();
    if (!p) return;
    p.html = cleanHtml();
    p.title = titleInput.value.trim();
  }
  const touch = P.autosave(doc, () => {
    commit();
    return data;
  });

  /* Platte tekst van een pagina, voor het zoeken en de voorbeeldregel. */
  const textCache = new WeakMap();
  function pageText(p) {
    const hit = textCache.get(p);
    if (hit && hit.html === p.html) return hit.text;
    const tpl = document.createElement('template');
    tpl.innerHTML = p.html.replace(/<(\/p|\/li|\/h\d|br|\/td|\/th)[^>]*>/gi, '$& ');
    const text = tpl.content.textContent.replace(/\s+/g, ' ').trim();
    textCache.set(p, { html: p.html, text });
    return text;
  }
  const pageName = (p) => p.title || 'Naamloze pagina';
  const shortDate = (ts) => new Date(ts).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' });

  /* ---------- Secties ---------- */
  function renderSections() {
    const list = $('sections');
    list.textContent = '';
    const cur = curSection();
    data.sections.forEach((s, i) => {
      const more = el('button', { type: 'button', class: 'nb-more', title: 'Meer acties', 'aria-label': 'Meer acties voor sectie ' + s.name, html: P.icon('more') });
      more.addEventListener('click', (e) => {
        e.stopPropagation();
        showSectionMenu(s, i, more);
      });
      list.append(
        el('div', { class: 'nb-item' + (s === cur ? ' on' : ''), role: 'button', tabindex: '0', onclick: () => openSection(s.id), onkeydown: (e) => e.key === 'Enter' && openSection(s.id) },
          el('span', { class: 'dot', style: { background: s.color } }),
          el('span', { class: 'name', text: s.name }),
          el('span', { class: 'count', text: String(s.pages.length) }),
          more
        )
      );
    });
    document.querySelector('.nb').style.setProperty('--sec', cur.color);
    updateCount();
  }

  function sectionMenu(s, i) {
    return [
      { label: 'Naam wijzigen', icon: 'edit', action: () => renameSection(s) },
      { head: 'Kleur' },
      '-',
      { label: 'Omhoog', icon: 'arrowUp', disabled: i === 0, action: () => moveSection(i, i - 1) },
      { label: 'Omlaag', icon: 'arrowDown', disabled: i === data.sections.length - 1, action: () => moveSection(i, i + 1) },
      '-',
      { label: 'Sectie verwijderen', icon: 'trash', danger: true, disabled: data.sections.length < 2, action: () => deleteSection(s) },
    ];
  }
  /* Kleurvakjes in het sectiemenu, onder het kopje Kleur. */
  function showSectionMenu(s, i, anchor) {
    const r = anchor.getBoundingClientRect();
    const node = P.showMenu(sectionMenu(s, i), r.left, r.bottom + 4, anchor);
    const grid = el('div', { class: 'swatches' });
    COLORS.forEach((c, n) => {
      grid.append(el('button', {
        type: 'button', class: 'swatch' + (c === s.color ? ' on' : ''), title: COLOR_NAMES[n], 'aria-label': COLOR_NAMES[n], style: { background: c },
        onclick: () => {
          P.closeMenu();
          s.color = c;
          renderSections();
          touch();
        },
      }));
    });
    node.querySelector('.menu-head').after(grid);
  }

  async function addSection() {
    const name = await P.prompt({ title: 'Nieuwe sectie', label: 'Naam van de sectie', value: 'Nieuwe sectie', okLabel: 'Toevoegen' });
    if (name == null || !name.trim()) return;
    commit();
    const s = section(name.trim().slice(0, 60), COLORS[data.sections.length % COLORS.length], [page('')]);
    data.sections.push(s);
    data.cur = { s: s.id, p: s.pages[0].id };
    renderAll();
    touch();
    titleInput.focus();
  }
  async function renameSection(s) {
    const name = await P.prompt({ title: 'Naam van de sectie wijzigen', label: 'Naam', value: s.name, okLabel: 'Opslaan' });
    if (name == null || !name.trim()) return;
    s.name = name.trim().slice(0, 60);
    renderSections();
    touch();
  }
  function moveSection(from, to) {
    data.sections.splice(to, 0, data.sections.splice(from, 1)[0]);
    renderSections();
    touch();
  }
  async function deleteSection(s) {
    const n = s.pages.length;
    const ok = await P.confirm({
      title: 'Sectie verwijderen?',
      text: '“' + s.name + '” en de ' + (n === 1 ? 'pagina' : n + ' pagina’s') + ' erin worden verwijderd.',
      okLabel: 'Verwijderen', danger: true,
    });
    if (!ok) return;
    commit();
    data.sections = data.sections.filter((x) => x !== s);
    if (data.cur.s === s.id) data.cur = {};
    renderAll();
    touch();
  }
  function openSection(id) {
    if (id === curSection().id && !search.value) return;
    commit();
    search.value = '';
    const s = data.sections.find((x) => x.id === id);
    data.cur = { s: id, p: s.pages[0] ? s.pages[0].id : null };
    renderAll();
  }

  /* ---------- Pagina's ---------- */
  function snippet(text, q) {
    if (!q) return el('span', { class: 'snip', text: text.slice(0, 80) || 'Lege pagina' });
    const at = text.toLowerCase().indexOf(q);
    if (at < 0) return el('span', { class: 'snip', text: text.slice(0, 80) });
    const from = Math.max(0, at - 24);
    return el('span', { class: 'snip' },
      (from ? '…' : '') + text.slice(from, at),
      el('mark', { text: text.slice(at, at + q.length) }),
      text.slice(at + q.length, at + q.length + 50)
    );
  }

  function renderPages() {
    const list = $('pages');
    list.textContent = '';
    const q = search.value.trim().toLowerCase();
    const cur = curPage();
    const rows = [];
    if (q) {
      for (const s of data.sections) {
        for (const p of s.pages) {
          if (pageName(p).toLowerCase().includes(q) || pageText(p).toLowerCase().includes(q)) rows.push({ s, p });
        }
      }
    } else {
      for (const p of curSection().pages) rows.push({ s: curSection(), p });
    }
    if (!rows.length) {
      list.append(el('div', { class: 'nb-none', text: q ? 'Niets gevonden voor “' + search.value.trim() + '”.' : 'Nog geen pagina’s in deze sectie.' }));
      return;
    }
    for (const { s, p } of rows) {
      const more = el('button', { type: 'button', class: 'nb-more', title: 'Meer acties', 'aria-label': 'Meer acties voor pagina ' + pageName(p), html: P.icon('more') });
      more.addEventListener('click', (e) => {
        e.stopPropagation();
        const r = more.getBoundingClientRect();
        P.showMenu(pageMenu(s, p), r.left, r.bottom + 4, more);
      });
      const open = () => openPage(s.id, p.id);
      list.append(
        el('div', { class: 'nb-item' + (p === cur ? ' on' : ''), role: 'button', tabindex: '0', 'data-id': p.id, onclick: open, onkeydown: (e) => e.key === 'Enter' && open() },
          el('span', { class: 'text' },
            el('span', { class: 'name', text: pageName(p) }),
            q ? el('span', { class: 'snip', text: s.name }) : null,
            snippet(pageText(p), q)
          ),
          more
        )
      );
    }
  }

  function pageMenu(s, p) {
    const i = s.pages.indexOf(p);
    const others = data.sections.filter((x) => x !== s);
    return [
      { label: 'Dupliceren', icon: 'copy', action: () => duplicatePage(s, p) },
      { label: 'Omhoog', icon: 'arrowUp', disabled: i === 0, action: () => movePage(s, i, i - 1) },
      { label: 'Omlaag', icon: 'arrowDown', disabled: i === s.pages.length - 1, action: () => movePage(s, i, i + 1) },
      others.length ? '-' : null,
      others.length ? { head: 'Verplaatsen naar' } : null,
      ...others.map((t) => ({ label: t.name, icon: 'folder', action: () => movePageTo(s, p, t) })),
      '-',
      { label: 'Pagina verwijderen', icon: 'trash', danger: true, action: () => deletePage(s, p) },
    ];
  }

  function addPage() {
    commit();
    search.value = '';
    const s = curSection();
    const p = page('');
    s.pages.push(p);
    data.cur = { s: s.id, p: p.id };
    renderAll();
    touch();
    titleInput.focus();
  }
  function duplicatePage(s, p) {
    commit();
    const copy = page(pageName(p) + ' (kopie)', p.html);
    s.pages.splice(s.pages.indexOf(p) + 1, 0, copy);
    data.cur = { s: s.id, p: copy.id };
    renderAll();
    touch();
  }
  function movePage(s, from, to) {
    commit();
    s.pages.splice(to, 0, s.pages.splice(from, 1)[0]);
    renderPages();
    touch();
  }
  function movePageTo(s, p, target) {
    commit();
    s.pages = s.pages.filter((x) => x !== p);
    target.pages.push(p);
    data.cur = { s: target.id, p: p.id };
    search.value = '';
    renderAll();
    touch();
    P.toast('Pagina verplaatst naar “' + target.name + '”');
  }
  async function deletePage(s, p) {
    const ok = await P.confirm({ title: 'Pagina verwijderen?', text: '“' + pageName(p) + '” wordt uit dit notitieblok verwijderd.', okLabel: 'Verwijderen', danger: true });
    if (!ok) return;
    commit();
    const i = s.pages.indexOf(p);
    s.pages.splice(i, 1);
    if (data.cur.p === p.id) {
      const next = s.pages[Math.min(i, s.pages.length - 1)];
      data.cur = { s: s.id, p: next ? next.id : null };
    }
    renderAll();
    touch();
  }
  function openPage(sid, pid) {
    if (sid === data.cur.s && pid === data.cur.p) return;
    commit();
    data.cur = { s: sid, p: pid };
    renderAll();
  }

  /* ---------- De pagina in beeld ---------- */
  function loadPage() {
    const s = curSection();
    data.cur.s = s.id;
    let p = curPage();
    if (!p && s.pages.length) {
      p = s.pages[0];
      data.cur.p = p.id;
    }
    $('page').hidden = !p;
    $('empty').hidden = !!p;
    saved = null;
    if (!p) return countWords();
    titleInput.value = p.title;
    editor.innerHTML = p.html;
    showMeta(p);
    countWords();
  }
  function showMeta(p) {
    $('page-meta').textContent = 'Gemaakt op ' + shortDate(p.created) + (p.updated - p.created > 60000 ? ' · laatst gewijzigd ' + P.timeAgo(p.updated) : '');
  }
  function renderAll() {
    renderSections();
    loadPage();
    renderPages();
  }
  function updateCount() {
    const pages = data.sections.reduce((n, s) => n + s.pages.length, 0);
    $('st-count').textContent = data.sections.length + (data.sections.length === 1 ? ' sectie' : ' secties') + ' · ' + pages + (pages === 1 ? ' pagina' : ' pagina’s');
  }
  function countWords() {
    const text = editor.innerText.replace(/ /g, ' ').trim();
    const words = text ? text.split(/\s+/).length : 0;
    $('st-words').textContent = curPage() ? words + (words === 1 ? ' woord' : ' woorden') : '';
  }
  const updateWords = P.debounce(countWords, 200);

  /* Lijst met pagina's bijwerken zonder de focus uit de tekst te halen. */
  const refreshList = P.debounce(() => {
    commit();
    renderPages();
  }, 400);
  function changed() {
    const p = curPage();
    if (!p) return;
    if (!editor.firstChild) editor.innerHTML = '<p><br></p>';
    p.updated = Date.now();
    touch();
    updateWords();
    refreshList();
  }

  /* ---------- Selectie en opmaak ---------- */
  try {
    document.execCommand('defaultParagraphSeparator', false, 'p');
    document.execCommand('styleWithCSS', false, true);
  } catch (e) { /* oudere browsers */ }

  let saved = null;
  const inEditor = (node) => !!node && editor.contains(node);
  function restore() {
    const s = getSelection();
    if (s.rangeCount && inEditor(s.anchorNode)) return;
    editor.focus({ preventScroll: true });
    if (saved) {
      s.removeAllRanges();
      s.addRange(saved);
    }
  }
  function anchorEl() {
    const s = getSelection();
    let n = s.rangeCount && inEditor(s.anchorNode) ? s.anchorNode : saved ? saved.startContainer : null;
    if (n && n.nodeType === 3) n = n.parentElement;
    return n && inEditor(n) ? n : null;
  }
  /* Chromium zet een nieuwe lijst soms binnen de alinea; haal die alinea er dan omheen weg. */
  function tidy() {
    editor.querySelectorAll('p > ul, p > ol').forEach((list) => {
      const p = list.parentElement;
      if (p.parentElement && [...p.childNodes].every((n) => n.nodeType === 1 ? /^(UL|OL)$/.test(n.tagName) : !n.textContent.trim())) p.replaceWith(...p.children);
    });
  }
  function exec(cmd, val) {
    if (!curPage()) return;
    restore();
    document.execCommand(cmd, false, val == null ? null : val);
    tidy();
    changed();
    refresh();
  }

  const STATE_CMDS = ['bold', 'italic', 'underline', 'strikeThrough', 'insertUnorderedList', 'insertOrderedList'];
  const selBlock = $('sel-block');
  function refresh() {
    const node = anchorEl();
    const inTodo = !!(node && node.closest('ul.todo'));
    for (const cmd of STATE_CMDS) {
      const b = toolbar.querySelector('[data-cmd="' + cmd + '"]');
      let on = false;
      try {
        on = document.queryCommandState(cmd);
      } catch (e) { /* niet ondersteund */ }
      if (cmd === 'insertUnorderedList' && inTodo) on = false;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    $('btn-todo').classList.toggle('on', inTodo);
    $('btn-todo').setAttribute('aria-pressed', String(inTodo));
    if (!node) return;
    const block = node.closest('h2,h3,h4,blockquote,pre,p,li');
    const tag = block && inEditor(block) ? block.tagName.toLowerCase() : 'p';
    selBlock.value = node.closest('blockquote') ? 'blockquote' : selBlock.querySelector('option[value="' + tag + '"]') ? tag : 'p';
  }
  document.addEventListener('selectionchange', () => {
    const s = getSelection();
    if (s.rangeCount && inEditor(s.anchorNode)) {
      saved = s.getRangeAt(0).cloneRange();
      refresh();
    }
  });
  toolbar.addEventListener('mousedown', (e) => {
    if (!e.target.closest('select, input')) e.preventDefault();
  });
  toolbar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cmd]');
    if (b) exec(b.dataset.cmd);
  });
  selBlock.addEventListener('change', () => {
    const node = anchorEl();
    restore();
    if (node && node.closest('blockquote') && selBlock.value !== 'blockquote') document.execCommand('outdent');
    exec('formatBlock', selBlock.value);
  });
  P.colorButton($('btn-color'), { value: '#000000', onPick: (c) => exec('foreColor', c) });
  P.colorButton($('btn-hilite'), { value: '#fbedc4', allowNone: true, noneValue: 'transparent', onPick: (c) => exec('hiliteColor', c) });

  /* Afvinklijst: een gewone lijst met de klasse todo; data-done markeert wat klaar is. */
  function toggleTodo() {
    if (!curPage()) return;
    restore();
    let list = anchorEl() && anchorEl().closest('ul,ol');
    if (list && list.matches('ul.todo')) {
      list.classList.remove('todo');
      list.querySelectorAll(':scope > li').forEach((li) => li.removeAttribute('data-done'));
    } else {
      if (!list || list.tagName === 'OL') document.execCommand('insertUnorderedList');
      list = anchorEl() && anchorEl().closest('ul');
      if (list) list.classList.add('todo');
    }
    tidy();
    changed();
    refresh();
  }
  $('btn-todo').addEventListener('click', toggleTodo);
  editor.addEventListener('click', (e) => {
    /* Het vakje staat links van het lijstitem, dus de klik komt op de lijst zelf terecht. */
    const list = e.target.closest('ul.todo');
    if (!list || e.target.closest('li') && e.target.closest('li').parentElement === list && e.clientX >= e.target.closest('li').getBoundingClientRect().left) return;
    const li = [...list.children].find((x) => {
      const r = x.getBoundingClientRect();
      return e.clientY >= r.top && e.clientY <= r.bottom && e.clientX < r.left;
    });
    if (!li) return;
    e.preventDefault();
    li.toggleAttribute('data-done');
    changed();
  });

  /* ---------- Invoegen ---------- */
  async function insertLink() {
    if (!curPage()) return;
    const node = anchorEl();
    const a = node && node.closest('a');
    const range = saved && saved.cloneRange();
    const url = await P.prompt({ title: 'Koppeling', label: 'Adres (URL)', value: a ? a.getAttribute('href') : 'https://', placeholder: 'https://voorbeeld.nl', okLabel: a ? 'Bijwerken' : 'Invoegen' });
    if (url == null) return;
    saved = range || saved;
    restore();
    const href = url.trim();
    if (!href || href === 'https://') return exec('unlink');
    const safe = /^(https?:|mailto:|tel:)/i.test(href) ? href : 'https://' + href.replace(/^\/+/, '');
    if (a) a.setAttribute('href', safe);
    else if (getSelection().isCollapsed) document.execCommand('insertHTML', false, '<a href="' + P.esc(safe) + '">' + P.esc(safe) + '</a>');
    else document.execCommand('createLink', false, safe);
    editor.querySelectorAll('a').forEach((x) => {
      x.target = '_blank';
      x.rel = 'noopener noreferrer';
    });
    changed();
  }
  async function insertImageFile(file) {
    try {
      const img = await P.readImage(file, 1200);
      restore();
      document.execCommand('insertHTML', false, '<img src="' + img.src + '" alt="">');
      changed();
    } catch (e) {
      P.toast(e.message);
    }
  }
  async function insertImage() {
    if (!curPage()) return;
    const f = await P.pickFile('image/*');
    if (f) insertImageFile(f);
  }
  function insertTable() {
    const row = '<tr>' + '<td><br></td>'.repeat(3) + '</tr>';
    exec('insertHTML', '<table><tbody><tr>' + '<th><br></th>'.repeat(3) + '</tr>' + row + row + '</tbody></table><p><br></p>');
  }
  const insertDate = () => exec('insertText', new Date().toLocaleString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }));
  $('btn-link').addEventListener('click', insertLink);
  $('btn-image').addEventListener('click', insertImage);
  $('btn-table').addEventListener('click', insertTable);

  /* ---------- Toetsenbord, plakken en invoer ---------- */
  function caretInto(cell) {
    const r = document.createRange();
    r.selectNodeContents(cell);
    r.collapse(false);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
  }
  editor.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      insertLink();
    } else if (mod && e.key === '1') {
      e.preventDefault();
      toggleTodo();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const node = anchorEl();
      const cell = node && node.closest('td,th');
      if (cell) {
        const table = cell.closest('table');
        const cells = [...table.querySelectorAll('td,th')];
        let next = cells[cells.indexOf(cell) + (e.shiftKey ? -1 : 1)];
        if (!next && !e.shiftKey) {
          /* Tab in de laatste cel maakt een nieuwe rij. */
          const tr = cell.parentElement.cloneNode(true);
          [...tr.children].forEach((c) => (c.innerHTML = '<br>'));
          cell.parentElement.after(tr);
          next = tr.firstElementChild;
          changed();
        }
        if (next) caretInto(next);
      } else if (node && node.closest('li')) exec(e.shiftKey ? 'outdent' : 'indent');
      else if (!e.shiftKey) exec('insertText', '    ');
    }
  });
  editor.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (a && (e.ctrlKey || e.metaKey) && /^(https?:|mailto:|tel:)/i.test(a.getAttribute('href') || '')) {
      e.preventDefault();
      window.open(a.href, '_blank', 'noopener');
    }
  });
  editor.addEventListener('paste', (e) => {
    const cd = e.clipboardData;
    if (!cd) return;
    const file = [...cd.files].find((f) => f.type.startsWith('image/'));
    if (file) {
      e.preventDefault();
      insertImageFile(file);
      return;
    }
    const html = cd.getData('text/html');
    if (html) {
      e.preventDefault();
      document.execCommand('insertHTML', false, P.sanitize(html, { strip: true }));
      changed();
    }
  });
  editor.addEventListener('drop', (e) => {
    const file = e.dataTransfer && [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'));
    if (file) {
      e.preventDefault();
      insertImageFile(file);
    }
  });
  editor.addEventListener('input', (e) => {
    /* Een nieuw item in een afvinklijst begint niet afgevinkt. */
    if (e.inputType === 'insertParagraph') {
      const node = anchorEl();
      const li = node && node.closest('ul.todo > li');
      if (li) li.removeAttribute('data-done');
    }
    changed();
  });
  titleInput.addEventListener('input', () => {
    const p = curPage();
    if (!p) return;
    p.updated = Date.now();
    touch();
    refreshList();
  });
  titleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      editor.focus();
    }
  });
  search.addEventListener('input', () => {
    commit();
    renderPages();
  });
  $('btn-section').addEventListener('click', addSection);
  $('btn-page').addEventListener('click', addPage);

  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      common.save(e.shiftKey);
    } else if (mod && e.key.toLowerCase() === 'f' && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      search.focus();
      search.select();
    } else if (mod && e.altKey && e.key.toLowerCase() === 'n') {
      e.preventDefault();
      addPage();
    }
  });

  /* ---------- Bestand ---------- */
  const EXPORT_CSS =
    'body{font-family:Arial,Helvetica,sans-serif;font-size:11pt;line-height:1.55;color:#111;max-width:17cm;margin:2cm auto;padding:0 1cm}' +
    'h1{font-size:22pt;margin:0 0 4pt}h2{font-size:16pt;margin:16pt 0 6pt}h3{font-size:13pt;margin:14pt 0 4pt}h4{font-size:11pt;margin:12pt 0 4pt;color:#555}' +
    'p{margin:0 0 8pt}.meta{color:#777;font-size:9pt;margin-bottom:14pt}blockquote{margin:8pt 0;padding-left:12pt;border-left:3px solid #ccc;color:#444;font-style:italic}' +
    'pre{padding:8pt 10pt;background:#f4f2ed;font:10pt "Courier New",monospace;white-space:pre-wrap}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4pt 6pt;vertical-align:top}' +
    'th{background:#f4f2ed;text-align:left}img{max-width:100%}hr{border:0;border-top:1px solid #bbb;margin:14pt 0}section{margin-bottom:28pt}' +
    'ul.todo{list-style:none;padding-left:0}ul.todo>li::before{content:"\\2610  "}ul.todo>li[data-done]::before{content:"\\2611  "}ul.todo>li[data-done]{color:#777;text-decoration:line-through}';

  function pagesHtml(pages) {
    return pages.map((p) => '<section><h1>' + P.esc(pageName(p)) + '</h1><div class="meta">' + P.esc(shortDate(p.updated)) + '</div>' + p.html + '</section>').join('');
  }
  function exportHtml(pages, name) {
    commit();
    const html = '<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>' + P.esc(name) + '</title><style>' + EXPORT_CSS + '</style></head><body>' + pagesHtml(pages) + '</body></html>';
    P.download(P.safeName(name) + '.html', html, 'text/html;charset=utf-8');
  }
  function exportText() {
    const p = curPage();
    if (!p) return;
    commit();
    P.download(P.safeName(pageName(p)) + '.txt', pageName(p) + '\r\n\r\n' + editor.innerText.replace(/\r?\n/g, '\r\n'), 'text/plain;charset=utf-8');
  }

  const common = P.fileMenuCommon(doc, () => {
    touch.flush();
    commit();
    doc.data = data;
  });
  const needPage = (fn) => () => (curPage() ? fn() : P.toast('Maak eerst een pagina.'));
  P.mountAppBar({
    type: 'notes', doc, onTitle: touch, file: common,
    menus: [
      {
        label: 'Bestand',
        items: () => [
          common.newDoc,
          common.openPillar,
          '-',
          common.savePillar,
          common.saveAs,
          { label: 'Deze pagina ' + P.exportVerb.toLowerCase() + ' als webpagina (.html)', icon: 'download', action: needPage(() => exportHtml([curPage()], pageName(curPage()))) },
          { label: 'Deze pagina ' + P.exportVerb.toLowerCase() + ' als platte tekst (.txt)', icon: 'download', action: needPage(exportText) },
          { label: 'Hele notitieblok ' + P.exportVerb.toLowerCase() + ' als webpagina (.html)', icon: 'download', action: () => exportHtml(data.sections.flatMap((s) => s.pages), doc.title) },
          common.pdf,
          '-',
          { label: 'Pagina afdrukken of opslaan als pdf', icon: 'print', kbd: 'Ctrl+P', action: () => window.print() },
          common.reveal,
          '-',
          common.toHub,
        ],
      },
      {
        label: 'Bewerken',
        items: [
          { label: 'Ongedaan maken', icon: 'undo', kbd: 'Ctrl+Z', action: () => exec('undo') },
          { label: 'Opnieuw', icon: 'redo', kbd: 'Ctrl+Y', action: () => exec('redo') },
          '-',
          { label: 'Zoeken in notitieblok', icon: 'search', kbd: 'Ctrl+F', action: () => search.focus() },
          { label: 'Alles selecteren', kbd: 'Ctrl+A', action: () => exec('selectAll') },
        ],
      },
      {
        label: 'Invoegen',
        items: [
          { label: 'Nieuwe pagina', icon: 'file', kbd: 'Ctrl+Alt+N', action: addPage },
          { label: 'Nieuwe sectie', icon: 'folder', action: addSection },
          '-',
          { label: 'Afvinklijst', icon: 'check', kbd: 'Ctrl+1', action: toggleTodo },
          { label: 'Tabel', icon: 'table', action: needPage(insertTable) },
          { label: 'Afbeelding…', icon: 'image', action: insertImage },
          { label: 'Koppeling…', icon: 'link', kbd: 'Ctrl+K', action: insertLink },
          { label: 'Datum en tijd', icon: 'calendar', action: needPage(insertDate) },
        ],
      },
    ],
    actions: [{ label: 'Nieuwe pagina', icon: 'plus', primary: true, title: 'Nieuwe pagina in deze sectie (Ctrl+Alt+N)', onClick: addPage }],
  });

  /* ---------- Start ---------- */
  P.hydrateIcons();
  renderAll();
  P.showStatus(doc, 'Nieuw notitieblok');
  if (curPage() && !curPage().title) titleInput.focus();
})();
