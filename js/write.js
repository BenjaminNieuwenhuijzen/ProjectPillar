/* Pillar Write — tekstverwerker */
(function () {
  'use strict';
  const P = Pillar;
  const el = P.el;
  const $ = (id) => document.getElementById(id);

  const today = () => new Date().toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });

  /* ---------- Sjablonen ---------- */
  const templates = {
    blank: { title: 'Naamloos document', data: () => ({ html: '<p><br></p>' }) },
    brief: {
      title: 'Brief',
      data: () => ({
        html:
          '<p>[Je naam]<br>[Straat en huisnummer]<br>[Postcode en plaats]</p><p><br></p>' +
          '<p>[Naam geadresseerde]<br>[Organisatie]<br>[Straat en huisnummer]<br>[Postcode en plaats]</p><p><br></p>' +
          '<p>[Plaats], ' + today() + '</p>' +
          '<p><b>Betreft: [onderwerp van de brief]</b></p><p><br></p>' +
          '<p>Geachte heer, mevrouw [achternaam],</p>' +
          '<p>Begin hier met de aanleiding van je brief. Leg in één of twee zinnen uit waarom je schrijft.</p>' +
          '<p>Werk in de volgende alinea je boodschap verder uit. Houd elke alinea bij één onderwerp, dan blijft de brief goed leesbaar.</p>' +
          '<p>Sluit af met wat je van de lezer verwacht en hoe die je kan bereiken.</p><p><br></p>' +
          '<p>Met vriendelijke groet,</p><p><br></p><p>[Je naam]</p>',
      }),
    },
    notulen: {
      title: 'Notulen',
      data: () => ({
        html:
          '<h1>Notulen</h1>' +
          '<table><tbody>' +
          '<tr><th style="width:28%">Overleg</th><td>[Naam van het overleg]</td></tr>' +
          '<tr><th>Datum</th><td>' + today() + '</td></tr>' +
          '<tr><th>Aanwezig</th><td>[Namen]</td></tr>' +
          '<tr><th>Afwezig</th><td>[Namen]</td></tr>' +
          '<tr><th>Notulist</th><td>[Naam]</td></tr>' +
          '</tbody></table>' +
          '<h2>Agenda</h2><ol><li>Opening en mededelingen</li><li>Notulen vorig overleg</li><li>[Agendapunt]</li><li>Rondvraag en sluiting</li></ol>' +
          '<h2>Besproken</h2><h3>1. Opening en mededelingen</h3><p>[Korte samenvatting van wat is besproken.]</p>' +
          '<h3>2. Notulen vorig overleg</h3><p>[Opmerkingen en vaststelling.]</p>' +
          '<h2>Besluiten</h2><ul><li>[Besluit]</li><li>[Besluit]</li></ul>' +
          '<h2>Actiepunten</h2>' +
          '<table><tbody><tr><th>Actie</th><th style="width:24%">Eigenaar</th><th style="width:24%">Deadline</th></tr>' +
          '<tr><td>[Wat moet er gebeuren]</td><td>[Naam]</td><td>[Datum]</td></tr>' +
          '<tr><td><br></td><td><br></td><td><br></td></tr></tbody></table><p><br></p>',
      }),
    },
    verslag: {
      title: 'Verslag',
      data: () => ({
        html:
          '<h1>[Titel van het verslag]</h1>' +
          '<p><span style="color:#666666">[Auteur] · ' + today() + '</span></p><hr>' +
          '<h2>Samenvatting</h2><p>Vat hier in een paar zinnen de belangrijkste conclusies samen, zodat een lezer met weinig tijd toch de kern meekrijgt.</p>' +
          '<h2>Inleiding</h2><p>Beschrijf de aanleiding, de vraag die je beantwoordt en voor wie het verslag bedoeld is.</p>' +
          '<h2>Bevindingen</h2><h3>Eerste bevinding</h3><p>Onderbouw elke bevinding met feiten, cijfers of voorbeelden.</p>' +
          '<h3>Tweede bevinding</h3><p>Gebruik tabellen of opsommingen waar dat het overzicht helpt:</p>' +
          '<ul><li>Eerste punt</li><li>Tweede punt</li><li>Derde punt</li></ul>' +
          '<h2>Conclusie en advies</h2><p>Sluit af met je conclusie en wat je de lezer aanraadt te doen.</p>',
      }),
    },
  };

  /* ---------- Document laden ---------- */
  const doc = P.openDoc('write', templates);
  if (!doc) return;
  const editor = $('editor');
  const workspace = $('workspace');
  const toolbar = $('toolbar');
  editor.innerHTML = P.sanitize((doc.data && doc.data.html) || '<p><br></p>');

  function cleanHtml() {
    const clone = editor.cloneNode(true);
    clone.querySelectorAll('img.sel').forEach((i) => i.classList.remove('sel'));
    clone.querySelectorAll('[class=""]').forEach((n) => n.removeAttribute('class'));
    return clone.innerHTML;
  }
  const touch = P.autosave(doc, () => ({ html: cleanHtml() }));
  const flush = () => touch.flush();

  try {
    document.execCommand('defaultParagraphSeparator', false, 'p');
    document.execCommand('styleWithCSS', false, true);
  } catch (e) { /* oudere browsers */ }

  /* ---------- Selectie onthouden ---------- */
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
  function exec(cmd, val) {
    restore();
    document.execCommand(cmd, false, val == null ? null : val);
    changed();
    refresh();
  }

  /* ---------- Wijzigingen ---------- */
  const updateCounts = P.debounce(() => {
    const text = editor.innerText.replace(/ /g, ' ').trim();
    const words = text ? text.split(/\s+/).length : 0;
    $('st-words').textContent = words + (words === 1 ? ' woord' : ' woorden');
    $('st-chars').textContent = text.replace(/\n/g, '').length + ' tekens';
  }, 200);
  function changed() {
    if (!editor.firstChild) editor.innerHTML = '<p><br></p>';
    touch();
    updateCounts();
  }

  /* ---------- Werkbalk ---------- */
  const STATE_CMDS = ['bold', 'italic', 'underline', 'strikeThrough', 'justifyLeft', 'justifyCenter', 'justifyRight', 'justifyFull', 'insertUnorderedList', 'insertOrderedList'];
  const selBlock = $('sel-block');
  const selFont = $('sel-font');
  const selSize = $('sel-size');
  const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 26, 28, 36, 48, 72];
  for (const s of SIZES) selSize.append(el('option', { value: s, text: s }));

  function refresh() {
    const node = anchorEl();
    for (const cmd of STATE_CMDS) {
      const b = toolbar.querySelector('[data-cmd="' + cmd + '"]');
      let on = false;
      try {
        on = document.queryCommandState(cmd);
      } catch (e) { /* niet ondersteund */ }
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    if (!node) return;
    const block = node.closest('h1,h2,h3,h4,blockquote,pre,p,li');
    const tag = block && inEditor(block) ? block.tagName.toLowerCase() : 'p';
    selBlock.value = node.closest('blockquote') ? 'blockquote' : selBlock.querySelector('option[value="' + tag + '"]') ? tag : 'p';
    const cs = getComputedStyle(node);
    const first = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim().toLowerCase();
    const match = [...selFont.options].find((o) => o.value.split(',')[0].replace(/["']/g, '').trim().toLowerCase() === first);
    selFont.value = match ? match.value : '';
    const pt = Math.round(parseFloat(cs.fontSize) * 0.75 * 2) / 2;
    selSize.value = SIZES.includes(pt) ? String(pt) : '';
    $('tablebar').hidden = !node.closest('td,th');
  }

  document.addEventListener('selectionchange', () => {
    const s = getSelection();
    if (s.rangeCount && inEditor(s.anchorNode)) {
      saved = s.getRangeAt(0).cloneRange();
      refresh();
    }
  });

  // Knoppen mogen de selectie in het document niet afpakken.
  for (const bar of [toolbar, $('tablebar')]) {
    bar.addEventListener('mousedown', (e) => {
      if (!e.target.closest('select, input')) e.preventDefault();
    });
  }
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
  selFont.addEventListener('change', () => selFont.value && exec('fontName', selFont.value));

  /* Tekengrootte: execCommand kent alleen maten 1-7, dus markeren we met maat 7 en zetten die om naar pt. */
  let pendingSize = null;
  function fixFontTags(pt) {
    const fonts = [...editor.querySelectorAll('font[size="7"]')];
    if (!fonts.length) return false;
    const s = getSelection();
    const caret = s.rangeCount ? { n: s.anchorNode, o: s.anchorOffset, fn: s.focusNode, fo: s.focusOffset } : null;
    const spans = fonts.map((f) => {
      const span = document.createElement('span');
      span.style.fontSize = pt + 'pt';
      if (f.getAttribute('color')) span.style.color = f.getAttribute('color');
      if (f.getAttribute('face')) span.style.fontFamily = f.getAttribute('face');
      while (f.firstChild) span.append(f.firstChild);
      span.querySelectorAll('[style]').forEach((n) => (n.style.fontSize = ''));
      f.replaceWith(span);
      return span;
    });
    if (caret && caret.n && caret.n.isConnected && caret.n.nodeType === 3) {
      try {
        s.setBaseAndExtent(caret.n, caret.o, caret.fn, caret.fo);
      } catch (e) { /* selectie niet te herstellen */ }
    } else {
      const r = document.createRange();
      r.setStartBefore(spans[0]);
      r.setEndAfter(spans[spans.length - 1]);
      s.removeAllRanges();
      s.addRange(r);
    }
    return true;
  }
  selSize.addEventListener('change', () => {
    const pt = +selSize.value;
    if (!pt) return;
    restore();
    document.execCommand('styleWithCSS', false, false);
    document.execCommand('fontSize', false, '7');
    document.execCommand('styleWithCSS', false, true);
    pendingSize = fixFontTags(pt) ? null : pt;
    changed();
  });

  P.colorButton($('btn-color'), { value: '#000000', onPick: (c) => exec('foreColor', c) });
  P.colorButton($('btn-hilite'), {
    value: '#fbedc4', allowNone: true, noneLabel: 'Geen markering',
    onPick: (c) => exec('hiliteColor', c === 'none' ? 'transparent' : c),
  });

  $('sel-spacing').addEventListener('change', (e) => {
    const v = e.target.value;
    e.target.value = '';
    if (!v) return;
    restore();
    const s = getSelection();
    if (!s.rangeCount) return;
    const r = s.getRangeAt(0);
    for (const b of editor.children) if (r.intersectsNode(b)) b.style.lineHeight = v;
    changed();
  });

  /* ---------- Koppelingen ---------- */
  function normalizeUrl(url) {
    url = url.trim();
    if (!url || url === 'https://') return '';
    if (/^(https?:|mailto:|tel:)/i.test(url)) return url;
    if (/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(url)) return 'mailto:' + url;
    if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return null;
    return 'https://' + url;
  }
  async function insertLink() {
    restore();
    const s = getSelection();
    const range = s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
    const node = anchorEl();
    const existing = node ? node.closest('a') : null;
    const url = await P.prompt({
      title: 'Koppeling', label: 'Webadres of e-mailadres', okLabel: existing ? 'Bijwerken' : 'Invoegen',
      value: existing ? existing.getAttribute('href') : 'https://',
      text: existing ? 'Maak het veld leeg om de koppeling te verwijderen.' : '',
    });
    if (url == null) return;
    editor.focus({ preventScroll: true });
    if (range) {
      s.removeAllRanges();
      s.addRange(range);
    }
    const href = normalizeUrl(url);
    if (href === null) return P.toast('Dit soort koppeling wordt niet ondersteund.');
    if (existing) {
      if (href) existing.setAttribute('href', href);
      else existing.replaceWith(...existing.childNodes);
    } else if (href) {
      if (range && !range.collapsed) document.execCommand('createLink', false, href);
      else document.execCommand('insertHTML', false, '<a href="' + P.esc(href) + '">' + P.esc(url.trim()) + '</a>');
    }
    editor.querySelectorAll('a').forEach((a) => {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    });
    changed();
  }
  $('btn-link').addEventListener('click', insertLink);
  editor.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (a && (e.ctrlKey || e.metaKey) && /^(https?:|mailto:|tel:)/i.test(a.getAttribute('href') || '')) {
      window.open(a.href, '_blank', 'noopener');
    }
  });

  /* ---------- Afbeeldingen ---------- */
  async function insertImageFile(file) {
    try {
      const img = await P.readImage(file, 1400);
      restore();
      document.execCommand('insertHTML', false, '<img src="' + img.src + '" alt="">');
      changed();
    } catch (e) {
      P.toast(e.message);
    }
  }
  $('btn-image').addEventListener('click', async () => {
    const f = await P.pickFile('image/*');
    if (f) insertImageFile(f);
  });

  const imgbar = $('imgbar');
  let selImg = null;
  function selectImage(img) {
    if (selImg) selImg.classList.remove('sel');
    selImg = img;
    imgbar.hidden = !img;
    if (!img) return;
    img.classList.add('sel');
    const r = img.getBoundingClientRect();
    const w = workspace.getBoundingClientRect();
    imgbar.style.top = Math.max(4, r.top - w.top + workspace.scrollTop - 38) + 'px';
    imgbar.style.left = Math.max(4, r.left - w.left + workspace.scrollLeft) + 'px';
  }
  editor.addEventListener('mousedown', (e) => selectImage(e.target.tagName === 'IMG' ? e.target : null));
  imgbar.addEventListener('mousedown', (e) => e.preventDefault());
  imgbar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !selImg) return;
    if (b.dataset.del) {
      selImg.remove();
      selectImage(null);
    } else {
      selImg.style.width = b.dataset.w;
      selImg.removeAttribute('width');
      selImg.removeAttribute('height');
      selectImage(selImg);
    }
    changed();
  });

  /* ---------- Tabellen ---------- */
  $('btn-table').addEventListener('click', async () => {
    restore();
    const s = getSelection();
    const range = s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
    const rows = el('input', { type: 'number', min: '1', max: '50', value: '3' });
    const cols = el('input', { type: 'number', min: '1', max: '12', value: '3' });
    const head = el('input', { type: 'checkbox', checked: true });
    const content = el('div', null,
      el('div', { class: 'dlg-row' }, el('div', null, el('label', { text: 'Rijen' }), rows), el('div', null, el('label', { text: 'Kolommen' }), cols)),
      el('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', fontWeight: '400', fontSize: '14px', marginTop: '14px' } }, head, 'Eerste rij als koptekst')
    );
    const ok = await P.dialog({
      title: 'Tabel invoegen', content,
      buttons: [{ label: 'Annuleren', value: null }, { label: 'Invoegen', primary: true, value: true }],
    });
    if (!ok) return;
    const nr = P.clamp(parseInt(rows.value, 10) || 3, 1, 50);
    const nc = P.clamp(parseInt(cols.value, 10) || 3, 1, 12);
    let html = '<table><tbody>';
    for (let r = 0; r < nr; r++) {
      const tag = r === 0 && head.checked ? 'th' : 'td';
      html += '<tr>' + ('<' + tag + '><br></' + tag + '>').repeat(nc) + '</tr>';
    }
    html += '</tbody></table><p><br></p>';
    editor.focus({ preventScroll: true });
    if (range) {
      s.removeAllRanges();
      s.addRange(range);
    }
    document.execCommand('insertHTML', false, html);
    changed();
  });

  function caretInto(cell) {
    const r = document.createRange();
    r.selectNodeContents(cell);
    r.collapse(true);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
  }
  const TABLE_OPS = {
    rowAbove: (cell, row) => row.before(emptyRow(row)),
    rowBelow: (cell, row) => row.after(emptyRow(row)),
    colLeft: (cell, row, table) => addCol(table, cell.cellIndex, false),
    colRight: (cell, row, table) => addCol(table, cell.cellIndex, true),
    delRow(cell, row, table) {
      if (table.rows.length <= 1) return table.remove();
      const next = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      caretInto(next.cells[Math.min(cell.cellIndex, next.cells.length - 1)]);
    },
    delCol(cell, row, table) {
      if (row.cells.length <= 1) return table.remove();
      const i = cell.cellIndex;
      for (const r of table.rows) if (r.cells[i]) r.cells[i].remove();
      caretInto(row.cells[Math.min(i, row.cells.length - 1)]);
    },
    delTable: (cell, row, table) => table.remove(),
  };
  function emptyRow(row) {
    const tr = document.createElement('tr');
    for (let i = 0; i < row.cells.length; i++) tr.append(el('td', { html: '<br>' }));
    return tr;
  }
  function addCol(table, index, after) {
    for (const r of table.rows) {
      const ref = r.cells[Math.min(index, r.cells.length - 1)];
      const cell = el(ref.tagName.toLowerCase(), { html: '<br>' });
      if (after) ref.after(cell);
      else ref.before(cell);
    }
  }
  $('tablebar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-table]');
    const node = anchorEl();
    const cell = node && node.closest('td,th');
    if (!b || !cell) return;
    TABLE_OPS[b.dataset.table](cell, cell.parentElement, cell.closest('table'));
    changed();
    refresh();
  });

  /* ---------- Zoeken en vervangen ---------- */
  const findbar = $('findbar');
  function textIndex() {
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let text = '';
    while (walker.nextNode()) {
      nodes.push({ node: walker.currentNode, start: text.length });
      text += walker.currentNode.data;
    }
    return { nodes, text };
  }
  function locate(ix, pos) {
    for (let i = ix.nodes.length - 1; i >= 0; i--) {
      if (pos >= ix.nodes[i].start) return { node: ix.nodes[i].node, offset: pos - ix.nodes[i].start };
    }
    return null;
  }
  function findNext() {
    const needle = $('find-text').value.toLowerCase();
    if (!needle) return;
    const ix = textIndex();
    const hay = ix.text.toLowerCase();
    let from = 0;
    if (saved && inEditor(saved.endContainer) && saved.endContainer.nodeType === 3) {
      const entry = ix.nodes.find((n) => n.node === saved.endContainer);
      if (entry) from = entry.start + saved.endOffset;
    }
    let at = hay.indexOf(needle, from);
    if (at < 0) at = hay.indexOf(needle);
    if (at < 0) return P.toast('Geen resultaten voor “' + $('find-text').value + '”');
    const a = locate(ix, at);
    const b = locate(ix, at + needle.length);
    const r = document.createRange();
    r.setStart(a.node, a.offset);
    r.setEnd(b.node, b.offset);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
    saved = r.cloneRange();
    a.node.parentElement.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  function replaceAll() {
    const needle = $('find-text').value;
    if (!needle) return;
    const re = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    const repl = $('find-replace').value;
    let count = 0;
    for (const { node } of textIndex().nodes) {
      const next = node.data.replace(re, () => {
        count++;
        return repl;
      });
      if (next !== node.data) node.data = next;
    }
    P.toast(count ? count + (count === 1 ? ' keer vervangen' : ' keer vervangen') : 'Niets gevonden om te vervangen');
    if (count) changed();
  }
  function openFind() {
    findbar.hidden = false;
    $('find-text').focus();
    $('find-text').select();
  }
  $('find-next').addEventListener('click', findNext);
  $('find-all').addEventListener('click', replaceAll);
  $('find-close').addEventListener('click', () => (findbar.hidden = true));
  findbar.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') findbar.hidden = true;
    if (e.key === 'Enter' && e.target.id === 'find-text') {
      e.preventDefault();
      $('find-next').focus();
      findNext();
    }
  });

  /* ---------- Toetsenbord, plakken en invoer ---------- */
  editor.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      insertLink();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const node = anchorEl();
      const cell = node && node.closest('td,th');
      if (cell) {
        const cells = [...cell.closest('table').querySelectorAll('td,th')];
        const next = cells[cells.indexOf(cell) + (e.shiftKey ? -1 : 1)];
        if (next) caretInto(next);
      } else if (node && node.closest('li')) exec(e.shiftKey ? 'outdent' : 'indent');
      else if (!e.shiftKey) exec('insertText', '    ');
    }
  });
  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      common.save(e.shiftKey);
    } else if (mod && e.key.toLowerCase() === 'h') {
      e.preventDefault();
      openFind();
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
  editor.addEventListener('input', () => {
    if (pendingSize) {
      fixFontTags(pendingSize);
      pendingSize = null;
    }
    changed();
  });

  /* ---------- Bestand ---------- */
  const EXPORT_CSS =
    'body{font-family:Arial,Helvetica,sans-serif;font-size:11pt;line-height:1.5;color:#111;max-width:16cm;margin:2.5cm auto;padding:0 1cm}' +
    'p{margin:0 0 8pt}h1{font-size:26pt;margin:0 0 10pt}h2{font-size:18pt;margin:16pt 0 6pt}h3{font-size:14pt;margin:14pt 0 4pt}h4{font-size:12pt;margin:12pt 0 4pt;color:#444}' +
    'blockquote{margin:8pt 0;padding-left:14pt;border-left:3px solid #c9c5ba;color:#444;font-style:italic}' +
    'pre{padding:10pt 12pt;background:#f4f2ed;font:10pt "Courier New",monospace;white-space:pre-wrap}' +
    'table{border-collapse:collapse;width:100%;margin:0 0 8pt}td,th{border:1px solid #9a968c;padding:4pt 6pt;vertical-align:top}th{background:#f4f2ed;text-align:left}' +
    'img{max-width:100%}hr{border:0;border-top:1px solid #b9b5aa;margin:14pt 0}a{color:#2b5fc7}';

  function fullHtml(forWord) {
    const head = '<meta charset="utf-8"><title>' + P.esc(doc.title) + '</title><style>' + EXPORT_CSS + '</style>';
    const open = forWord
      ? '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40" lang="nl">'
      : '<!doctype html><html lang="nl">';
    return open + '<head>' + head + '</head><body>' + cleanHtml() + '</body></html>';
  }

  async function openFile() {
    const f = await P.pickFile('.html,.htm,.txt,.md,text/html,text/plain');
    if (!f) return;
    const text = await f.text();
    let html;
    if (/\.html?$/i.test(f.name)) {
      const parsed = new DOMParser().parseFromString(text, 'text/html');
      html = P.sanitize(parsed.body.innerHTML, { strip: true });
    } else {
      html = text.replace(/\r/g, '').split(/\n{2,}/).map((p) => '<p>' + P.esc(p).replace(/\n/g, '<br>') + '</p>').join('');
    }
    const d = P.store.create('write', f.name.replace(/\.[^.]+$/, '').slice(0, 120), { html: html || '<p><br></p>' });
    if (d) location.href = P.urlFor(d);
  }

  const common = P.fileMenuCommon(doc, () => {
    flush();
    doc.data = { html: cleanHtml() };
  });
  const name = () => P.safeName(doc.title);

  P.mountAppBar({
    type: 'write', doc, onTitle: touch, file: common,
    menus: [
      {
        label: 'Bestand',
        items: () => [
          common.newDoc,
          common.openPillar,
          { label: 'Tekst- of HTML-bestand importeren…', icon: 'upload', action: openFile },
          '-',
          common.savePillar,
          common.saveAs,
          { label: P.exportVerb + ' als webpagina (.html)', icon: 'download', action: () => P.download(name() + '.html', fullHtml(false), 'text/html;charset=utf-8') },
          { label: P.exportVerb + ' voor Word (.doc)', icon: 'download', action: () => P.download(name() + '.doc', '﻿' + fullHtml(true), 'application/msword') },
          { label: P.exportVerb + ' als platte tekst (.txt)', icon: 'download', action: () => P.download(name() + '.txt', editor.innerText, 'text/plain;charset=utf-8') },
          common.pdf,
          '-',
          { label: 'Afdrukken of opslaan als pdf', icon: 'print', kbd: 'Ctrl+P', action: () => window.print() },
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
          { label: 'Zoeken en vervangen', icon: 'search', kbd: 'Ctrl+H', action: openFind },
          { label: 'Alles selecteren', kbd: 'Ctrl+A', action: () => exec('selectAll') },
        ],
      },
    ],
    actions: [{ label: 'Afdrukken', icon: 'print', title: 'Afdrukken of opslaan als pdf', onClick: () => window.print() }],
  });

  $('sel-zoom').addEventListener('change', (e) => {
    $('zoomer').style.zoom = e.target.value;
    selectImage(null);
  });

  P.hydrateIcons();
  updateCounts();
  P.showStatus(doc, 'Nieuw document');
  editor.focus({ preventScroll: true });
  refresh();
})();
