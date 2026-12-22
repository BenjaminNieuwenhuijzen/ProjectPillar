/* Pillar Write — tekstverwerker */
(function () {
  'use strict';
  const P = Pillar;
  const el = P.el;
  const Pages = window.PillarPages;
  const $ = (id) => document.getElementById(id);

  P.addIcons({
    pagebreak: 'M6 3v5h12V3M6 21v-5h12v5M3 12h2.500M8.5 12h2.500M13.5 12h2.500M19 12h2',
    comment: 'M4 5h16v11h-9l-4.5 4v-4H4z',
    painter: 'M5 4h12v5H5zM17 6.500h2.500V12H12v3M10.5 15h3v5.500h-3z',
    toc: 'M4 6h2M9 6h11M4 12h2M9 12h11M4 18h2M9 18h11',
    header: 'M6 3h12v18H6zM9 7h6',
    pagesetup: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  });

  const today = () => new Date().toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });

  /* ---------- Sjablonen ---------- */
  const templates = {
    blank: { title: 'Naamloos document', data: () => ({ v: 2, html: '<p><br></p>' }) },
    brief: {
      title: 'Brief',
      data: () => ({
        v: 2,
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
        v: 2,
        footer: { left: '{titel}', center: '', right: 'Pagina {pagina} van {paginas}' },
        html:
          '<p class="title">Notulen</p>' +
          '<table><tbody>' +
          '<tr><th style="width:28%">Overleg</th><td>[Naam van het overleg]</td></tr>' +
          '<tr><th>Datum</th><td>' + today() + '</td></tr>' +
          '<tr><th>Aanwezig</th><td>[Namen]</td></tr>' +
          '<tr><th>Afwezig</th><td>[Namen]</td></tr>' +
          '<tr><th>Notulist</th><td>[Naam]</td></tr>' +
          '</tbody></table>' +
          '<h1>Agenda</h1><ol><li>Opening en mededelingen</li><li>Notulen vorig overleg</li><li>[Agendapunt]</li><li>Rondvraag en sluiting</li></ol>' +
          '<h1>Besproken</h1><h2>1. Opening en mededelingen</h2><p>[Korte samenvatting van wat is besproken.]</p>' +
          '<h2>2. Notulen vorig overleg</h2><p>[Opmerkingen en vaststelling.]</p>' +
          '<h1>Besluiten</h1><ul><li>[Besluit]</li><li>[Besluit]</li></ul>' +
          '<h1>Actiepunten</h1>' +
          '<table><tbody><tr><th>Actie</th><th style="width:24%">Eigenaar</th><th style="width:24%">Deadline</th></tr>' +
          '<tr><td>[Wat moet er gebeuren]</td><td>[Naam]</td><td>[Datum]</td></tr>' +
          '<tr><td><br></td><td><br></td><td><br></td></tr></tbody></table><p><br></p>',
      }),
    },
    verslag: {
      title: 'Verslag',
      data: () => ({
        v: 2,
        footer: { left: '', center: 'Pagina {pagina} van {paginas}', right: '' },
        html:
          '<p class="title">[Titel van het verslag]</p>' +
          '<p class="subtitle">[Auteur] · ' + today() + '</p><hr>' +
          '<h1>Samenvatting</h1><p>Vat hier in een paar zinnen de belangrijkste conclusies samen, zodat een lezer met weinig tijd toch de kern meekrijgt.</p>' +
          '<h1>Inleiding</h1><p>Beschrijf de aanleiding, de vraag die je beantwoordt en voor wie het verslag bedoeld is.</p>' +
          '<h1>Bevindingen</h1><h2>Eerste bevinding</h2><p>Onderbouw elke bevinding met feiten, cijfers of voorbeelden.</p>' +
          '<h2>Tweede bevinding</h2><p>Gebruik tabellen of opsommingen waar dat het overzicht helpt:</p>' +
          '<ul><li>Eerste punt</li><li>Tweede punt</li><li>Derde punt</li></ul>' +
          '<h1>Conclusie en advies</h1><p>Sluit af met je conclusie en wat je de lezer aanraadt te doen.</p>',
      }),
    },
  };

  /* ---------- Document laden ---------- */
  const doc = P.openDoc('write', templates);
  if (!doc) return;
  const editor = $('editor');
  const workspace = $('workspace');
  const toolbar = $('toolbar');
  const paper = $('paper');
  const zoomer = $('zoomer');
  const marks = $('pagemarks');

  const data = doc.data && typeof doc.data === 'object' ? doc.data : {};
  let page = Pages.normalizePage(data.page);
  let hf = Pages.normalizeHf(data);
  let comments = normalizeComments(data.comments);

  /* Onderdelen die Pillar zelf opbouwt, zijn niet rechtstreeks te bewerken. */
  function decorate(root) {
    root.querySelectorAll('.toc, sup.fn-ref').forEach((n) => n.setAttribute('contenteditable', 'false'));
    root.querySelectorAll('a[href^="#"]').forEach((a) => {
      a.removeAttribute('target');
      a.removeAttribute('rel');
    });
  }
  /* Documenten uit V1 kenden <h1> als titel; zie js/pages.js. */
  editor.innerHTML = P.sanitize(data.v >= 2 ? data.html : Pages.migrateHtml(data.html)) || '<p><br></p>';
  decorate(editor);

  function cleanClone() {
    const clone = editor.cloneNode(true);
    clone.querySelectorAll('[contenteditable]').forEach((n) => n.removeAttribute('contenteditable'));
    clone.querySelectorAll('.sel, .active').forEach((n) => n.classList.remove('sel', 'active'));
    clone.querySelectorAll('[class=""]').forEach((n) => n.removeAttribute('class'));
    return clone;
  }
  const cleanHtml = () => cleanClone().innerHTML;
  const collect = () => ({
    v: 2, html: cleanHtml(), page, header: hf.header, footer: hf.footer, firstPage: hf.firstPage, comments,
  });
  const touch = P.autosave(doc, collect);
  const flush = () => touch.flush();

  try {
    document.execCommand('defaultParagraphSeparator', false, 'p');
    document.execCommand('styleWithCSS', false, true);
  } catch (e) { /* oudere browsers */ }

  const prefs = {
    get(key) {
      try {
        return localStorage.getItem('pillar-write-' + key);
      } catch (e) {
        return null;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem('pillar-write-' + key, value);
      } catch (e) { /* voorkeur is niet onmisbaar */ }
    },
  };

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
  function caretInto(node, atEnd) {
    const r = document.createRange();
    r.selectNodeContents(node);
    r.collapse(!atEnd);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
  }

  const BLOCK_SEL = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,pre';
  /* De alinea's (zonder alinea's daarbinnen) die de selectie raakt. */
  function selectedBlocks() {
    restore();
    const s = getSelection();
    const out = [];
    if (s.rangeCount) {
      const r = s.getRangeAt(0);
      for (const b of editor.querySelectorAll(BLOCK_SEL)) {
        if (!r.intersectsNode(b) || b.closest('.toc') || b.querySelector(BLOCK_SEL)) continue;
        out.push(b);
      }
    }
    if (!out.length) {
      const node = anchorEl();
      const b = node && node.closest(BLOCK_SEL);
      if (b && inEditor(b) && !b.closest('.toc')) out.push(b);
    }
    return out;
  }

  /* ---------- Wijzigingen ---------- */
  const updateCounts = P.debounce(() => {
    const text = editor.innerText.replace(/\u00a0/g, ' ').trim();
    const words = text ? text.split(/\s+/).length : 0;
    $('st-words').textContent = words + (words === 1 ? ' woord' : ' woorden');
    $('st-chars').textContent = text.replace(/\n/g, '').length + ' tekens';
  }, 200);
  const tidySoon = P.debounce(() => {
    if (syncFootnotes()) {
      touch();
      paginateSoon();
    }
    refreshTocNumbers();
    if (!$('cmt-panel').hidden) renderComments();
  }, 500);
  function changed() {
    if (!editor.firstChild) editor.innerHTML = '<p><br></p>';
    touch();
    updateCounts();
    paginateSoon();
    tidySoon();
  }

  /* ---------- Pagina's ----------
     Het document blijft één doorlopend bewerkbaar vlak. Waar een pagina vol is, schuift een
     stylesheet de rest omlaag tot het tekstvlak van de volgende pagina: hele blokken met een
     bovenmarge, regels binnen een alinea met een zwevend vormgebied waar de tekst omheen loopt.
     Er verandert dus niets aan de inhoud zelf; ongedaan maken en opslaan merken er niets van.
     Bij het afdrukken doet de browser het pagineren zelf, met dezelfde regels (zie css/write.css). */
  const GAP = 24; // ruimte tussen twee bladen op het scherm
  const setupStyle = el('style', { media: 'screen' });
  const cutStyle = el('style', { media: 'screen' });
  const printStyle = el('style', { media: 'print' });
  document.head.append(setupStyle, cutStyle, printStyle);

  let zoom = 1;
  let flow = prefs.get('view') ? prefs.get('view') === 'flow' : innerWidth < 720;
  const layout = { pages: 1, d: Pages.dims(page), sig: '' };
  let cost = 0; // hoe lang pagineren de vorige keer duurde (ms)
  const px = (v) => Math.round(v * 1000) / 1000 + 'px';
  const pxv = (s) => parseFloat(s) || 0;
  const hfCtx = () => ({ title: doc.title, date: today() });

  function applySetup() {
    const d = (layout.d = Pages.dims(page));
    setupStyle.textContent =
      '#editor { width: ' + px(d.w) + '; padding: ' + [d.mt, d.mr, d.mb, d.ml].map(px).join(' ') + '; min-height: ' + px(d.h) + '; }';
    printStyle.textContent = Pages.printCss(page, hf, hfCtx());
    document.body.classList.toggle('flow', flow);
    layout.sig = '';
  }

  const BLOCK = /^(P|DIV|H[1-6]|UL|OL|LI|TABLE|BLOCKQUOTE|PRE|HR|SECTION|ARTICLE|FIGURE|FIGCAPTION|DL|DT|DD|HEADER|FOOTER|NAV|ASIDE|MAIN|ADDRESS|CENTER)$/;
  const HEAD = /^H[1-6]$/;

  /* Meet de inhoud zonder pagina-einden en levert de blokken voor Pages.paginate. */
  function measure(Y) {
    const blocks = [];
    const firstIn = new Map();
    let pending = null; // buitenste element dat begint bij het eerstvolgende blok
    let force = false; // er stond net een pagina-einde
    const rectsOf = (range) => {
      const out = [];
      for (const r of range.getClientRects()) if (r.height > 0) out.push({ top: Y(r.top), bottom: Y(r.bottom) });
      return out;
    };
    const push = (b) => {
      const s = pending;
      pending = null;
      b.startEl = s;
      b.startTop = !s ? b.top : s === b.el && !b.run ? b.top : Y(s.getBoundingClientRect().top);
      if (force) {
        b.forced = true;
        b.mt = s ? pxv(getComputedStyle(s).marginTop) : 0;
        force = false;
      }
      blocks.push(b);
    };
    const container = (elm, atomKids) => {
      if (!firstIn.has(elm)) firstIn.set(elm, blocks.length);
      let run = null;
      const flushRun = () => {
        if (!run) return;
        const range = document.createRange();
        range.setStartBefore(run[0]);
        range.setEndAfter(run[1]);
        run = null;
        const rects = rectsOf(range);
        if (!rects.length) return;
        let top = Infinity;
        let bottom = -Infinity;
        for (const r of rects) {
          top = Math.min(top, r.top);
          bottom = Math.max(bottom, r.bottom);
        }
        push({ kind: 'leaf', el: elm, run: true, top, bottom, lines: () => Pages.groupLines(rects, top, bottom) });
      };
      for (let n = elm.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 1 && BLOCK.test(n.tagName)) {
          flushRun();
          visit(n, atomKids);
        } else if (n.nodeType === 1 || (n.nodeType === 3 && n.nodeValue.trim())) {
          run = run ? [run[0], n] : [n, n];
        }
      }
      flushRun();
    };
    const visit = (elm, atom) => {
      if (!pending) pending = elm;
      const tag = elm.tagName;
      if (tag === 'TABLE' && elm.rows.length) {
        for (const tr of elm.rows) {
          if (!pending) pending = tr;
          const r = tr.getBoundingClientRect();
          push({ kind: 'atom', el: tr, top: Y(r.top), bottom: Y(r.bottom) });
        }
        return;
      }
      const r = elm.getBoundingClientRect();
      const top = Y(r.top);
      const bottom = Y(r.bottom);
      if (tag === 'HR') {
        push({ kind: 'atom', el: elm, top, bottom });
        if (elm.classList.contains('pb')) force = true;
        return;
      }
      if (atom || tag === 'TABLE') return push({ kind: 'atom', el: elm, top, bottom });
      for (let c = elm.firstElementChild; c; c = c.nextElementSibling) {
        if (BLOCK.test(c.tagName)) return container(elm, elm.classList.contains('toc'));
      }
      const head = HEAD.test(tag);
      push({
        kind: 'leaf', el: elm, top, bottom,
        keepNext: head || elm.classList.contains('keep-next'),
        keepTogether: head,
        lines() {
          const cs = getComputedStyle(elm);
          const range = document.createRange();
          range.selectNodeContents(elm);
          return Pages.groupLines(rectsOf(range), top + pxv(cs.borderTopWidth) + pxv(cs.paddingTop), bottom - pxv(cs.borderBottomWidth) - pxv(cs.paddingBottom));
        },
      });
    };
    container(editor, false);
    return { blocks, firstIn };
  }

  /* Het pad van een element als CSS-selector, zodat de regels het document zelf niet aanraken. */
  function selectorOf(node) {
    const parts = [];
    for (let n = node; n && n !== editor; n = n.parentElement) {
      parts.unshift(':nth-child(' + (Array.prototype.indexOf.call(n.parentElement.children, n) + 1) + ')');
    }
    return parts.length ? '#editor > ' + parts.join(' > ') : '#editor';
  }

  function repaginate() {
    pagQueued = false;
    clearTimeout(pagTimer);
    const t0 = performance.now();
    const d = layout.d;
    if (flow) {
      cutStyle.textContent = '';
      layout.pages = 0;
      syncSize();
      updatePageStatus();
      return;
    }
    cutStyle.textContent = ''; // meten gebeurt zonder pagina-einden
    const z = zoom;
    const er = editor.getBoundingClientRect();
    const Y = (v) => (v - er.top) / z - d.mt;
    const { blocks, firstIn } = measure(Y);
    const res = Pages.paginate(blocks, { ch: d.ch, gap: d.mb + GAP + d.mt });
    const linesOf = (b) => b._lines || (b._lines = b.lines());

    const css = [];
    const floats = new Map();
    const rules = [];
    for (const cut of res.cuts) {
      const b = blocks[cut.block];
      const s = b.startEl;
      if (cut.line === 0 && s) {
        if (s.tagName === 'TR') {
          /* Een tabelrij kan geen marge krijgen: de cellen krijgen extra ruimte bovenin. */
          const pad = s.cells[0] ? pxv(getComputedStyle(s.cells[0]).paddingTop) : 0;
          css.push(selectorOf(s) + ' > * { padding-top: ' + px(pad + cut.shift) + ' !important; }');
          const tr = s.closest('table').getBoundingClientRect();
          const rest = cut.shift - (d.mb + GAP + d.mt); // wat er op de oude pagina onder de vorige rij overblijft
          rules.push({ y: b.startTop + cut.before + cut.shift + d.mt, x: (tr.left - er.left) / z, w: tr.width / z, from: b.startTop + cut.before + d.mt + 1, rest: rest - 1 });
        } else {
          const prev = s.previousElementSibling;
          const prevBottom = prev ? Y(prev.getBoundingClientRect().bottom) : cut.block > 0 ? blocks[cut.block - 1].bottom : b.startTop;
          css.push(selectorOf(s) + ' { margin-top: ' + px(Math.max(0, b.startTop - prevBottom) + cut.shift) + ' !important; }');
        }
        continue;
      }
      const lines = linesOf(b);
      let fl = floats.get(b.el);
      if (!fl) {
        let top = lines[0].top;
        if (b.run) {
          const cs = getComputedStyle(b.el);
          top = Y(b.el.getBoundingClientRect().top) + pxv(cs.borderTopWidth) + pxv(cs.paddingTop);
        }
        const firstIdx = b.run ? firstIn.get(b.el) : cut.block;
        fl = { top: top + (res.shiftAt[firstIdx] || 0), bands: [] };
        floats.set(b.el, fl);
      }
      const lt = lines[cut.line].top + cut.before - fl.top;
      fl.bands.push([lt + 1, lt + cut.shift]);
    }
    for (const [elm, fl] of floats) {
      css.push(selectorOf(elm) + '::before { content: ""; float: left; width: 100%; height: ' + px(fl.bands[fl.bands.length - 1][1]) +
        '; shape-outside: ' + Pages.polygon(fl.bands) + '; }');
    }
    css.push('#editor { min-height: ' + px(res.pages * d.h + (res.pages - 1) * GAP) + '; }');
    cutStyle.textContent = css.join('\n');
    layout.pages = res.pages;
    layout.cuts = res.cuts.map((c) => ({ tag: blocks[c.block].el.tagName, line: c.line, shift: c.shift, forced: !!c.forced, top: blocks[c.block].top, bottom: blocks[c.block].bottom, before: c.before }));
    renderMarks(rules);
    syncSize();
    updatePageStatus();
    cost = performance.now() - t0;
  }

  /* Kleine documenten worden meteen opnieuw ingedeeld (nog vóór het scherm ververst), grote even later. */
  let pagQueued = false;
  let pagTimer = null;
  function paginateSoon() {
    if (cost < 12) {
      if (pagQueued) return;
      pagQueued = true;
      Promise.resolve().then(() => pagQueued && repaginate());
    } else {
      clearTimeout(pagTimer);
      pagTimer = setTimeout(repaginate, Math.min(500, cost * 3));
    }
  }

  /* Tekent per blad de marges (met kop- en voettekst) en de ruimte tot het volgende blad. */
  function renderMarks(rules) {
    const d = layout.d;
    const ctx = hfCtx();
    const sig = JSON.stringify([layout.pages, d.w, d.h, d.mt, d.mb, d.ml, d.mr, hf, ctx, rules]);
    if (sig === layout.sig) return;
    layout.sig = sig;
    marks.textContent = '';
    const band = (cls, top, height, parts, p) => {
      const c = { page: p + 1, pages: layout.pages, date: ctx.date, title: ctx.title };
      return el('div', { class: cls, style: { top: px(top), height: px(height), paddingLeft: px(d.ml), paddingRight: px(d.mr) } },
        el('span', { class: 'l', text: Pages.expand(parts.left, c) }),
        el('span', { class: 'c', text: Pages.expand(parts.center, c) }),
        el('span', { class: 'r', text: Pages.expand(parts.right, c) }));
    };
    for (let p = 0; p < layout.pages; p++) {
      const y0 = p * (d.h + GAP);
      const first = p === 0 && hf.firstPage.different;
      marks.append(
        band('pm-top', y0, d.mt, first ? hf.firstPage.header : hf.header, p),
        band('pm-bottom', y0 + d.h - d.mb, d.mb, first ? hf.firstPage.footer : hf.footer, p));
    }
    /* De strook tussen twee bladen ligt bovenop en is een fractie hoger, zodat er bij in- of
       uitzoomen geen naad ontstaat waar de tekst eronder doorheen schemert. */
    for (let p = 0; p < layout.pages - 1; p++) {
      marks.append(el('div', { class: 'pm-gap', style: { top: px(p * (d.h + GAP) + d.h - 0.5), height: px(GAP + 1) } }));
    }
    /* Een tabel die op een nieuwe pagina verdergaat, krijgt daar weer een bovenrand. */
    for (const r of rules) {
      if (r.rest > 0) marks.append(el('div', { class: 'pm-fill', style: { top: px(r.from), left: px(r.x - 1), width: px(r.w + 2), height: px(r.rest) } }));
      marks.append(el('div', { class: 'pm-rule', style: { top: px(r.y), left: px(r.x), width: px(r.w) } }));
    }
  }

  function syncSize() {
    paper.style.transform = zoom === 1 ? '' : 'scale(' + zoom + ')';
    zoomer.style.width = px(editor.offsetWidth * zoom);
    zoomer.style.height = px(editor.offsetHeight * zoom);
  }

  /* Op welke pagina (vanaf 0) een punt op het scherm ligt. */
  function pageAt(clientY) {
    const d = layout.d;
    const y = (clientY - editor.getBoundingClientRect().top) / zoom;
    return P.clamp(Math.floor(y / (d.h + GAP)), 0, Math.max(0, layout.pages - 1));
  }
  const pageOfNode = (node) => (flow ? 0 : pageAt(node.getBoundingClientRect().top + 1) + 1);

  let caretPage = 0;
  function updatePageStatus() {
    const out = $('st-page');
    if (flow || !layout.pages) {
      out.textContent = 'Doorlopende weergave';
      return;
    }
    const s = getSelection();
    if (s.rangeCount && inEditor(s.anchorNode)) {
      const range = s.getRangeAt(0);
      let r = range.getClientRects()[0];
      if (!r || (!r.width && !r.height && !r.top)) {
        let n = s.anchorNode;
        if (n.nodeType === 3) n = n.parentElement;
        else if (n.childNodes[s.anchorOffset] && n.childNodes[s.anchorOffset].nodeType === 1) n = n.childNodes[s.anchorOffset];
        r = n === editor ? null : n.getBoundingClientRect();
      }
      if (r) caretPage = pageAt(r.top + 1);
    }
    caretPage = P.clamp(caretPage, 0, layout.pages - 1);
    out.textContent = 'Pagina ' + (caretPage + 1) + ' van ' + layout.pages;
  }

  function setView(toFlow) {
    flow = toFlow;
    prefs.set('view', flow ? 'flow' : 'pages');
    applySetup();
    repaginate();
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
    const found = node.closest('h1,h2,h3,h4,blockquote,pre,p,li');
    /* Tekst direct in een tabelcel staat in geen enkel blok: behandel die als gewone alinea. */
    const block = found && inEditor(found) ? found : null;
    const tag = block ? block.tagName.toLowerCase() : 'p';
    if (node.closest('blockquote')) selBlock.value = 'blockquote';
    else if (block && tag === 'p' && block.classList.contains('title')) selBlock.value = 'title';
    else if (block && tag === 'p' && block.classList.contains('subtitle')) selBlock.value = 'subtitle';
    else selBlock.value = selBlock.querySelector('option[value="' + tag + '"]') ? tag : 'p';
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
      updatePageStatus();
    }
  });

  // Knoppen mogen de selectie in het document niet afpakken.
  for (const bar of [toolbar, $('tablebar'), $('tocbar')]) {
    bar.addEventListener('mousedown', (e) => {
      if (!e.target.closest('select, input')) e.preventDefault();
    });
  }
  toolbar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cmd]');
    if (b) exec(b.dataset.cmd);
  });

  /* Alineastijl: Titel en Ondertitel zijn alinea's met een klasse, de rest is een eigen element. */
  selBlock.addEventListener('change', () => {
    const v = selBlock.value;
    const node = anchorEl();
    restore();
    if (node && node.closest('blockquote') && v !== 'blockquote') document.execCommand('outdent');
    const named = v === 'title' || v === 'subtitle';
    document.execCommand('formatBlock', false, named ? 'p' : v);
    for (const b of selectedBlocks()) {
      b.classList.remove('title', 'subtitle');
      if (named && b.tagName === 'P') b.classList.add(v);
      if (!b.getAttribute('class')) b.removeAttribute('class');
    }
    changed();
    refresh();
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
  function applySize(pt) {
    document.execCommand('styleWithCSS', false, false);
    document.execCommand('fontSize', false, '7');
    document.execCommand('styleWithCSS', false, true);
    return fixFontTags(pt);
  }
  selSize.addEventListener('change', () => {
    const pt = +selSize.value;
    if (!pt) return;
    restore();
    pendingSize = applySize(pt) ? null : pt;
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
    for (const b of selectedBlocks()) b.style.lineHeight = v;
    changed();
  });

  /* ---------- Alinea ---------- */
  const CM = 96 / 2.54;
  const fmt = (n) => String(Math.round(n * 100) / 100).replace('.', ',');
  const parseNum = (s) => {
    const n = parseFloat(String(s).replace(',', '.'));
    return isFinite(n) ? n : null;
  };
  async function openParagraph() {
    const blocks = selectedBlocks();
    if (!blocks.length) return P.toast('Zet de cursor in een alinea.');
    const b = blocks[0];
    const range = saved ? saved.cloneRange() : null;
    const ptOf = (v) => (v && /pt$/.test(v) ? fmt(parseFloat(v)) : v && /px$/.test(v) ? fmt(parseFloat(v) * 0.75) : '');
    const cmOf = (v) => (v && /cm$/.test(v) ? fmt(parseFloat(v)) : v && /px$/.test(v) ? fmt(parseFloat(v) / CM) : '');
    const spacing = el('select', null,
      el('option', { value: '', text: 'Standaard' }),
      ...[['1', '1,0'], ['1.15', '1,15'], ['1.5', '1,5'], ['2', '2,0']].map(([v, t]) => el('option', { value: v, text: t, selected: b.style.lineHeight === v })));
    const before = el('input', { type: 'text', inputmode: 'decimal', value: ptOf(b.style.marginTop), placeholder: 'standaard' });
    const after = el('input', { type: 'text', inputmode: 'decimal', value: ptOf(b.style.marginBottom), placeholder: 'standaard' });
    const left = el('input', { type: 'text', inputmode: 'decimal', value: cmOf(b.style.marginLeft), placeholder: '0' });
    const firstLine = el('input', { type: 'text', inputmode: 'decimal', value: cmOf(b.style.textIndent), placeholder: '0' });
    const keep = el('input', { type: 'checkbox', checked: b.classList.contains('keep-next') });
    const content = el('div', null,
      el('div', { class: 'dlg-row' },
        el('div', null, el('label', { text: 'Regelafstand' }), spacing),
        el('div', null, el('label', { text: 'Ruimte vóór (pt)' }), before),
        el('div', null, el('label', { text: 'Ruimte na (pt)' }), after)),
      el('div', { class: 'dlg-row' },
        el('div', null, el('label', { text: 'Inspringen links (cm)' }), left),
        el('div', null, el('label', { text: 'Eerste regel inspringen (cm)' }), firstLine)),
      el('label', { class: 'dlg-check' }, keep, 'Bij de volgende alinea houden (niet scheiden door een pagina-einde)'),
      el('p', { class: 'hint', text: 'Laat een veld leeg voor de standaardwaarde van de stijl. Koppen blijven altijd bij de alinea die volgt.' }));
    const ok = await P.dialog({
      title: blocks.length > 1 ? 'Alinea’s opmaken' : 'Alinea opmaken', wide: true, content,
      buttons: [{ label: 'Annuleren', value: null }, { label: 'Toepassen', primary: true, value: true }],
    });
    if (!ok) return;
    const set = (node, prop, input, unit, max) => {
      const n = parseNum(input.value);
      if (n == null || (prop !== 'margin-top' && prop !== 'margin-bottom' && n === 0)) node.style.removeProperty(prop);
      else node.style.setProperty(prop, P.clamp(n, 0, max) + unit);
    };
    for (const node of blocks) {
      if (spacing.value) node.style.lineHeight = spacing.value;
      else node.style.removeProperty('line-height');
      set(node, 'margin-top', before, 'pt', 200);
      set(node, 'margin-bottom', after, 'pt', 200);
      set(node, 'margin-left', left, 'cm', 12);
      set(node, 'text-indent', firstLine, 'cm', 8);
      node.classList.toggle('keep-next', keep.checked);
      if (!node.getAttribute('class')) node.removeAttribute('class');
      if (!node.getAttribute('style')) node.removeAttribute('style');
    }
    editor.focus({ preventScroll: true });
    if (range) {
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(range);
    }
    changed();
  }

  /* ---------- Opmaak kopiëren en plakken ---------- */
  let painter = null;
  const cmdState = (c) => {
    try {
      return document.queryCommandState(c);
    } catch (e) {
      return false;
    }
  };
  function backOf(node) {
    for (let n = node; n && n !== editor; n = n.parentElement) {
      if (/^(P|LI|TD|TH|H[1-6]|DIV|BLOCKQUOTE|PRE)$/.test(n.tagName)) break;
      const c = getComputedStyle(n).backgroundColor;
      if (c && c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)') return c;
    }
    return '';
  }
  function textFormat() {
    const node = anchorEl();
    if (!node) return null;
    const cs = getComputedStyle(node);
    const block = node.closest(BLOCK_SEL);
    return {
      bold: cmdState('bold'), italic: cmdState('italic'), underline: cmdState('underline'), strike: cmdState('strikeThrough'),
      color: cs.color, back: backOf(node), font: cs.fontFamily, size: Math.round(parseFloat(cs.fontSize) * 0.75 * 2) / 2,
      align: block ? getComputedStyle(block).textAlign : '',
    };
  }
  function setPainter(f) {
    painter = f;
    const b = $('btn-painter');
    b.classList.toggle('on', !!f);
    b.setAttribute('aria-pressed', String(!!f));
    document.body.classList.toggle('painting', !!f);
  }
  $('btn-painter').addEventListener('click', () => {
    if (painter) return setPainter(null);
    restore();
    const f = textFormat();
    if (!f) return;
    setPainter(f);
    P.toast('Opmaak gekopieerd. Selecteer nu de tekst die dezelfde opmaak moet krijgen.');
  });
  function applyPainter() {
    const f = painter;
    setPainter(null);
    const s = getSelection();
    if (!f || !s.rangeCount || !inEditor(s.anchorNode)) return;
    if (s.isCollapsed) {
      /* Alleen geklikt: neem het woord onder de cursor. */
      s.modify('move', 'backward', 'word');
      s.modify('extend', 'forward', 'word');
      if (s.isCollapsed) return;
    }
    document.execCommand('removeFormat');
    for (const [cmd, want] of [['bold', f.bold], ['italic', f.italic], ['underline', f.underline], ['strikeThrough', f.strike]]) {
      if (cmdState(cmd) !== want) document.execCommand(cmd);
    }
    const now = textFormat() || {};
    if (now.color !== f.color) document.execCommand('foreColor', false, f.color);
    if (f.back) document.execCommand('hiliteColor', false, f.back);
    if (now.font !== f.font) document.execCommand('fontName', false, f.font);
    if (now.size !== f.size) applySize(f.size);
    const align = { left: 'justifyLeft', start: 'justifyLeft', center: 'justifyCenter', right: 'justifyRight', end: 'justifyRight', justify: 'justifyFull' };
    if (f.align && now.align !== f.align && align[f.align]) document.execCommand(align[f.align]);
    changed();
    refresh();
  }
  editor.addEventListener('mouseup', () => painter && setTimeout(applyPainter, 0));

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
      if ((a.getAttribute('href') || '').startsWith('#')) return;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    });
    changed();
  }
  $('btn-link').addEventListener('click', insertLink);

  function jumpTo(target) {
    if (!target) return;
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  editor.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    const href = a ? a.getAttribute('href') || '' : '';
    if (a && href.startsWith('#')) {
      /* Koppeling binnen het document (inhoudsopgave): spring naar de kop. */
      if (a.closest('.toc') || e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const target = editor.querySelector('[id="' + href.slice(1).replace(/"/g, '') + '"]');
        if (target) {
          jumpTo(target);
          caretInto(target);
        }
      }
      return;
    }
    if (a && (e.ctrlKey || e.metaKey) && /^(https?:|mailto:|tel:)/i.test(href)) {
      window.open(a.href, '_blank', 'noopener');
      return;
    }
    const ref = e.target.closest('sup.fn-ref');
    if (ref) {
      const note = editor.querySelector('ol.footnotes li[data-fn="' + ref.dataset.fn + '"]');
      if (note) {
        jumpTo(note);
        caretInto(note, true);
      }
      return;
    }
    const mark = e.target.closest('span.cmt');
    if (mark && !mark.classList.contains('resolved')) showComments(mark.dataset.cmt);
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
  async function pickImage() {
    const f = await P.pickFile('image/*');
    if (f) insertImageFile(f);
  }
  $('btn-image').addEventListener('click', pickImage);
  /* Een afbeelding die klaar is met laden verandert de hoogte van het document. */
  editor.addEventListener('load', paginateSoon, true);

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
  editor.addEventListener('mousedown', (e) => {
    selectImage(e.target.tagName === 'IMG' ? e.target : null);
    selectToc(e.target.closest ? e.target.closest('.toc') : null);
  });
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
  async function insertTable() {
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
  }
  $('btn-table').addEventListener('click', insertTable);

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

  /* ---------- Pagina-einde ---------- */
  function insertPageBreak() {
    restore();
    const node = anchorEl();
    if (!node || node.closest('table, .toc, .footnotes, ul, ol, blockquote')) {
      return P.toast('Een pagina-einde kan alleen tussen gewone alinea’s staan.');
    }
    /* Via de browser ingevoegd, zodat de alinea bij de cursor wordt gesplitst en Ongedaan maken werkt. */
    const old = new Set(editor.querySelectorAll('hr.pb'));
    document.execCommand('insertHTML', false, '<hr class="pb">');
    const hr = [...editor.querySelectorAll('hr.pb')].find((h) => !old.has(h));
    if (!hr) return;
    if (hr.parentElement !== editor) topBlock(hr).after(hr);
    if (!hr.nextElementSibling) hr.after(el('p', { html: '<br>' }));
    const next = hr.nextElementSibling;
    caretInto(next);
    changed();
    jumpTo(next);
  }
  /* Het blok direct onder het document waarin een knooppunt staat. */
  function topBlock(node) {
    let n = node;
    while (n && n.parentElement !== editor) n = n.parentElement;
    return n && n !== editor ? n : null;
  }
  $('btn-pagebreak').addEventListener('click', insertPageBreak);

  /* ---------- Inhoudsopgave ---------- */
  const headings = () => [...editor.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter((h) => !h.closest('.toc') && h.textContent.trim());
  function tocHtml() {
    const seen = new Set();
    const heads = headings().map((h) => {
      if (!/^h-[a-z0-9]+$/.test(h.id) || seen.has(h.id)) h.id = 'h-' + P.uid();
      seen.add(h.id);
      const copy = h.cloneNode(true);
      copy.querySelectorAll('sup.fn-ref').forEach((n) => n.remove());
      return { id: h.id, level: Number(h.tagName[1]), text: copy.textContent.trim(), page: pageOfNode(h) };
    });
    const items = Pages.tocLevels(heads);
    let html = '<p class="toc-title">Inhoudsopgave</p>';
    if (!items.length) html += '<p class="toc-empty">Geef tekst de stijl Kop 1, Kop 2 of Kop 3; daarna verschijnen de koppen hier.</p>';
    for (const it of items) {
      html += '<p class="toc-l' + it.level + '"><a href="#' + it.id + '">' + P.esc(it.text) + '</a><span class="toc-page">' + (flow ? '' : it.page) + '</span></p>';
    }
    return html;
  }
  /* Bouwt elke inhoudsopgave opnieuw op. Twee rondes: de opgave zelf kan de tekst een pagina opschuiven. */
  function updateToc() {
    const tocs = [...editor.querySelectorAll('.toc')];
    if (!tocs.length) return false;
    for (let round = 0; round < 2; round++) {
      const html = tocHtml();
      for (const t of tocs) t.innerHTML = html;
      repaginate();
    }
    touch();
    return true;
  }
  /* Houdt alleen de paginanummers bij, zonder de opgave opnieuw op te bouwen. */
  function refreshTocNumbers() {
    if (flow) return;
    let dirty = false;
    for (const a of editor.querySelectorAll('.toc a[href^="#h-"]')) {
      const target = editor.querySelector('[id="' + a.getAttribute('href').slice(1) + '"]');
      const out = a.parentElement.querySelector('.toc-page');
      if (!target || !out) continue;
      const n = String(pageOfNode(target));
      if (out.textContent !== n) {
        out.textContent = n;
        dirty = true;
      }
    }
    if (dirty) touch();
  }
  function insertToc() {
    restore();
    const node = anchorEl();
    const top = node ? topBlock(node) : editor.firstElementChild;
    const toc = el('div', { class: 'toc', contenteditable: 'false' });
    if (!top) editor.prepend(toc);
    else if (top.textContent.trim() === '' && !top.querySelector('img')) top.before(toc);
    else top.after(toc);
    if (!toc.nextElementSibling) toc.after(el('p', { html: '<br>' }));
    updateToc();
    changed();
    selectToc(toc);
    jumpTo(toc);
  }
  let activeToc = null;
  function selectToc(toc) {
    if (activeToc) activeToc.classList.remove('active');
    activeToc = toc && inEditor(toc) ? toc : null;
    if (activeToc) activeToc.classList.add('active');
    $('tocbar').hidden = !activeToc;
  }
  $('toc-update').addEventListener('click', () => {
    if (updateToc()) P.toast('Inhoudsopgave bijgewerkt');
  });
  $('toc-remove').addEventListener('click', () => {
    if (!activeToc) return;
    activeToc.remove();
    selectToc(null);
    changed();
  });

  /* ---------- Voetnoten ----------
     Een voetnoot is een verwijzing in de tekst (<sup class="fn-ref" data-fn="…">) en een regel in de
     lijst <ol class="footnotes"> aan het eind van het document. De nummers volgen de volgorde in de tekst. */
  function syncFootnotes() {
    const list = editor.querySelector('ol.footnotes');
    const refs = [...editor.querySelectorAll('sup.fn-ref[data-fn]')].filter((r) => !r.closest('.footnotes'));
    if (!list && !refs.length) return false;
    let dirty = false;
    const notes = new Map();
    if (list) {
      for (const li of [...list.children]) {
        const id = li.dataset ? li.dataset.fn : '';
        if (li.tagName === 'LI' && id && !notes.has(id)) {
          notes.set(id, li);
          continue;
        }
        /* Een regel zonder verwijzing (ontstaan door Enter of plakken) hoort bij de noot erboven. */
        const prev = li.previousElementSibling;
        if (prev && li.textContent.trim()) prev.append(document.createElement('br'), ...li.childNodes);
        li.remove();
        dirty = true;
      }
    }
    const used = new Set();
    let n = 0;
    for (const ref of refs) {
      const id = ref.dataset.fn;
      const li = notes.get(id);
      if (!li || used.has(id)) {
        ref.remove(); // de noot is verwijderd, of de verwijzing is een kopie
        dirty = true;
        continue;
      }
      used.add(id);
      if (list.children[n] !== li) {
        list.insertBefore(li, list.children[n] || null);
        dirty = true;
      }
      n++;
      if (ref.textContent !== String(n)) {
        ref.textContent = String(n);
        dirty = true;
      }
      if (ref.getAttribute('contenteditable') !== 'false') ref.setAttribute('contenteditable', 'false');
    }
    for (const [id, li] of notes) {
      if (!used.has(id)) {
        li.remove(); // de verwijzing is uit de tekst gehaald
        dirty = true;
      }
    }
    if (list && !list.children.length) {
      list.remove();
      dirty = true;
    }
    return dirty;
  }
  function insertFootnote() {
    restore();
    const node = anchorEl();
    if (!node || node.closest('.footnotes, .toc')) return P.toast('Zet de cursor in de tekst op de plek waar de voetnoot bij hoort.');
    const id = P.uid();
    /* Rechtstreeks in de alinea gezet: via insertHTML belandt een niet-bewerkbaar element aan het
       eind van een alinea erbuiten. */
    const ref = el('sup', { class: 'fn-ref', 'data-fn': id, contenteditable: 'false', text: '0' });
    const range = getSelection().getRangeAt(0).cloneRange();
    range.collapse(false);
    const inside = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    const host = inside.closest('sup.fn-ref, a');
    if (host && host !== ref && host.closest('sup.fn-ref')) range.setStartAfter(host.closest('sup.fn-ref'));
    range.insertNode(ref);
    let list = editor.querySelector('ol.footnotes');
    if (!list) {
      list = el('ol', { class: 'footnotes' });
      editor.append(list);
    }
    const li = el('li', { 'data-fn': id }, el('br'));
    list.append(li);
    syncFootnotes();
    changed();
    repaginate();
    caretInto(li);
    jumpTo(li);
  }
  $('btn-footnote').addEventListener('click', insertFootnote);

  /* ---------- Opmerkingen ---------- */
  function normalizeComments(list) {
    const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
    const out = [];
    for (const c of Array.isArray(list) ? list : []) {
      if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !/^[a-z0-9]{4,40}$/i.test(c.id)) continue;
      out.push({
        id: c.id, author: str(c.author, 40), text: str(c.text, 4000), created: Number(c.created) || Date.now(), resolved: !!c.resolved,
        replies: (Array.isArray(c.replies) ? c.replies : []).filter((r) => r && typeof r === 'object').map((r) => ({
          author: str(r.author, 40), text: str(r.text, 4000), created: Number(r.created) || Date.now(),
        })),
      });
    }
    return out;
  }
  const author = () => ($('cmt-author').value.trim() || 'Ik').slice(0, 40);
  $('cmt-author').value = prefs.get('author') || '';
  $('cmt-author').addEventListener('change', () => prefs.set('author', $('cmt-author').value.trim()));
  const marksOf = (id) => [...editor.querySelectorAll('span.cmt[data-cmt="' + id + '"]')];
  const when = (ts) => new Date(ts).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }) + ' ' +
    new Date(ts).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  let activeComment = null;

  function showComments(id) {
    $('cmt-panel').hidden = false;
    activeComment = id || null;
    renderComments();
    const card = id && $('cmt-list').querySelector('[data-id="' + id + '"]');
    if (card) card.scrollIntoView({ block: 'nearest' });
  }
  function renderComments() {
    const list = $('cmt-list');
    list.textContent = '';
    editor.querySelectorAll('span.cmt.active').forEach((m) => m.classList.remove('active'));
    /* In de volgorde van de tekst; opmerkingen waarvan de tekst is verwijderd komen onderaan. */
    const order = [...new Set([...editor.querySelectorAll('span.cmt[data-cmt]')].map((m) => m.dataset.cmt))];
    const sorted = comments.slice().sort((a, b) => {
      const ia = order.indexOf(a.id);
      const ib = order.indexOf(b.id);
      return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib) || a.created - b.created;
    });
    if (!sorted.length) {
      list.append(el('div', { class: 'cmt-empty', text: 'Nog geen opmerkingen. Selecteer tekst en kies Invoegen → Opmerking.' }));
      return;
    }
    for (const c of sorted) {
      const spans = marksOf(c.id);
      spans.forEach((m) => m.classList.toggle('resolved', c.resolved));
      const quote = spans.map((m) => m.textContent).join(' ').trim();
      const card = el('div', { class: 'cmt-card' + (c.resolved ? ' resolved' : '') + (c.id === activeComment ? ' active' : ''), 'data-id': c.id },
        el('div', { class: 'cmt-meta' }, el('strong', { text: c.author || 'Ik' }), el('span', { text: when(c.created) + (c.resolved ? ' · opgelost' : '') })),
        el('div', { class: 'cmt-quote', text: quote ? '“' + quote + '”' : 'De tekst bij deze opmerking is verwijderd.' }),
        el('div', { class: 'cmt-text', text: c.text }));
      for (const r of c.replies) {
        card.append(el('div', { class: 'cmt-reply' },
          el('div', { class: 'cmt-meta' }, el('strong', { text: r.author || 'Ik' }), el('span', { text: when(r.created) })),
          el('div', { class: 'cmt-text', text: r.text })));
      }
      const actions = el('div', { class: 'cmt-actions' },
        el('button', {
          type: 'button', text: 'Beantwoorden',
          onclick: () => {
            if (card.querySelector('textarea')) return;
            const box = el('textarea', { placeholder: 'Je antwoord', 'aria-label': 'Antwoord' });
            const send = el('button', {
              type: 'button', text: 'Plaatsen',
              onclick: () => {
                if (!box.value.trim()) return;
                c.replies.push({ author: author(), text: box.value.trim().slice(0, 4000), created: Date.now() });
                touch();
                renderComments();
              },
            });
            card.append(box, el('div', { class: 'cmt-actions' }, send));
            box.focus();
          },
        }),
        el('button', {
          type: 'button', text: c.resolved ? 'Heropenen' : 'Oplossen',
          onclick: () => {
            c.resolved = !c.resolved;
            touch();
            renderComments();
          },
        }),
        el('button', {
          type: 'button', class: 'danger', text: 'Verwijderen',
          onclick: () => {
            comments = comments.filter((x) => x !== c);
            spans.forEach((m) => m.replaceWith(...m.childNodes));
            if (activeComment === c.id) activeComment = null;
            changed();
            renderComments();
          },
        }));
      card.append(actions);
      card.addEventListener('click', (e) => {
        if (e.target.closest('button, textarea')) return;
        activeComment = c.id;
        list.querySelectorAll('.cmt-card.active').forEach((n) => n.classList.remove('active'));
        card.classList.add('active');
        editor.querySelectorAll('span.cmt.active').forEach((m) => m.classList.remove('active'));
        spans.forEach((m) => m.classList.add('active'));
        jumpTo(spans[0]);
      });
      if (c.id === activeComment) spans.forEach((m) => m.classList.add('active'));
      list.append(card);
    }
  }
  async function addComment() {
    restore();
    const s = getSelection();
    if (!s.rangeCount || s.isCollapsed || !inEditor(s.anchorNode)) return P.toast('Selecteer eerst de tekst waar je opmerking over gaat.');
    const range = s.getRangeAt(0).cloneRange();
    const startEl = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
    const block = startEl.closest(BLOCK_SEL + ',td,th') || topBlock(startEl);
    if (!block || !inEditor(block) || block.closest('.toc')) return P.toast('Hier kan geen opmerking bij staan.');
    /* Een opmerking hoort bij tekst binnen één alinea. */
    if (!block.contains(range.endContainer)) range.setEnd(block, block.childNodes.length);
    const box = el('textarea', { rows: '4', placeholder: 'Wat wil je opmerken?', 'aria-label': 'Opmerking' });
    const text = await P.dialog({
      title: 'Opmerking toevoegen',
      content: el('div', null, el('p', { text: '“' + range.toString().trim().slice(0, 120) + '”' }), box),
      buttons: [{ label: 'Annuleren', value: null }, { label: 'Toevoegen', primary: true, value: () => box.value.trim() }],
    });
    if (!text) return;
    const id = P.uid();
    const span = el('span', { class: 'cmt', 'data-cmt': id });
    try {
      span.append(range.extractContents());
      range.insertNode(span);
    } catch (e) {
      return P.toast('De opmerking kon hier niet worden geplaatst.');
    }
    comments.push({ id, author: author(), text: text.slice(0, 4000), created: Date.now(), resolved: false, replies: [] });
    changed();
    showComments(id);
  }
  $('btn-comment').addEventListener('click', addComment);
  $('cmt-close').addEventListener('click', () => {
    $('cmt-panel').hidden = true;
    editor.querySelectorAll('span.cmt.active').forEach((m) => m.classList.remove('active'));
  });

  /* ---------- Pagina-instelling en kop- en voettekst ---------- */
  async function openPageSetup() {
    const size = el('select', null, ...Object.keys(Pages.SIZES).map((k) => el('option', { value: k, text: Pages.SIZES[k].label, selected: k === page.size })));
    const orient = el('select', null,
      el('option', { value: 'portrait', text: 'Staand', selected: page.orientation === 'portrait' }),
      el('option', { value: 'landscape', text: 'Liggend', selected: page.orientation === 'landscape' }));
    const field = (key) => el('input', { type: 'text', inputmode: 'decimal', value: fmt(page.margins[key] / 10), 'data-margin': key });
    const m = { top: field('top'), bottom: field('bottom'), left: field('left'), right: field('right') };
    const preset = (label, v) => el('button', {
      type: 'button', text: label,
      onclick: () => {
        for (const k of Object.keys(m)) m[k].value = fmt(v);
      },
    });
    const content = el('div', null,
      el('div', { class: 'dlg-row' },
        el('div', null, el('label', { text: 'Papierformaat' }), size),
        el('div', null, el('label', { text: 'Afdrukstand' }), orient)),
      el('div', { class: 'dlg-row' },
        el('div', null, el('label', { text: 'Marge boven (cm)' }), m.top),
        el('div', null, el('label', { text: 'Marge onder (cm)' }), m.bottom),
        el('div', null, el('label', { text: 'Marge links (cm)' }), m.left),
        el('div', null, el('label', { text: 'Marge rechts (cm)' }), m.right)),
      el('div', { class: 'hf-tokens' }, 'Marges:', preset('Normaal (2,54)', 2.54), preset('Smal (1,27)', 1.27), preset('Breed (3,5)', 3.5)));
    const ok = await P.dialog({
      title: 'Pagina-instelling', wide: true, content,
      buttons: [{ label: 'Annuleren', value: null }, { label: 'Toepassen', primary: true, value: true }],
    });
    if (!ok) return;
    const margins = {};
    for (const k of Object.keys(m)) {
      const n = parseNum(m[k].value);
      margins[k] = n == null ? page.margins[k] : n * 10;
    }
    page = Pages.normalizePage({ size: size.value, orientation: orient.value, margins });
    applySetup();
    repaginate();
    touch();
    tidySoon();
  }

  async function openHeaderFooter(focusOn) {
    let last = null;
    const input = (value, label) => {
      const i = el('input', { type: 'text', value, maxlength: '200', 'aria-label': label });
      i.addEventListener('focus', () => (last = i));
      return i;
    };
    const group = (title, parts) => {
      const f = { left: input(parts.left, title + ' links'), center: input(parts.center, title + ' midden'), right: input(parts.right, title + ' rechts') };
      const node = el('div', { class: 'hf-group' }, el('h3', { text: title }),
        el('div', { class: 'dlg-row' },
          el('div', null, el('label', { text: 'Links' }), f.left),
          el('div', null, el('label', { text: 'Midden' }), f.center),
          el('div', null, el('label', { text: 'Rechts' }), f.right)));
      return { node, f, value: () => ({ left: f.left.value, center: f.center.value, right: f.right.value }) };
    };
    const head = group('Koptekst', hf.header);
    const foot = group('Voettekst', hf.footer);
    const head1 = group('Koptekst eerste pagina', hf.firstPage.header);
    const foot1 = group('Voettekst eerste pagina', hf.firstPage.footer);
    const different = el('input', { type: 'checkbox', checked: hf.firstPage.different });
    const firstBox = el('div', { hidden: !hf.firstPage.different }, head1.node, foot1.node,
      el('p', { class: 'hint', text: 'Laat deze velden leeg voor een eerste pagina zonder kop- en voettekst, bijvoorbeeld bij een titelblad.' }));
    different.addEventListener('change', () => (firstBox.hidden = !different.checked));
    const token = (label, code) => el('button', {
      type: 'button', text: label,
      onclick: () => {
        const i = last || foot.f.center;
        const at = i.selectionStart == null ? i.value.length : i.selectionStart;
        i.value = i.value.slice(0, at) + code + i.value.slice(i.selectionEnd == null ? at : i.selectionEnd);
        i.focus();
        i.setSelectionRange(at + code.length, at + code.length);
      },
    });
    const content = el('div', null, head.node, foot.node,
      el('div', { class: 'hf-tokens' }, 'Invoegen:',
        token('Paginanummer', '{pagina}'), token('Aantal pagina’s', '{paginas}'), token('Datum', '{datum}'), token('Titel van het document', '{titel}')),
      el('p', { class: 'hint', text: 'Bijvoorbeeld: Pagina {pagina} van {paginas}. De tekst staat in de marge van elke pagina, ook in de afdruk en de pdf.' }),
      el('label', { class: 'dlg-check' }, different, 'Andere kop- en voettekst op de eerste pagina'),
      firstBox);
    const dlg = P.dialog({
      title: 'Kop- en voettekst', wide: true, content,
      buttons: [{ label: 'Annuleren', value: null }, { label: 'Toepassen', primary: true, value: true }],
    });
    const start = focusOn === 'footer' ? foot.f.center : head.f.left;
    start.focus();
    if (!(await dlg)) return;
    hf = Pages.normalizeHf({
      header: head.value(), footer: foot.value(),
      firstPage: { different: different.checked, header: head1.value(), footer: foot1.value() },
    });
    applySetup();
    repaginate();
    touch();
  }
  /* Dubbelklikken in de marge boven of onder opent de kop- en voettekst. */
  paper.addEventListener('dblclick', (e) => {
    if (flow) return;
    const d = layout.d;
    const y = ((e.clientY - editor.getBoundingClientRect().top) / zoom) % (d.h + GAP);
    if (y < d.mt - 2) openHeaderFooter('header');
    else if (y > d.h - d.mb + 2 && y < d.h) openHeaderFooter('footer');
    else return;
    e.preventDefault();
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
      if (node.parentElement.closest('.toc, sup.fn-ref')) continue;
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
  /* Staat de cursor helemaal aan het begin van dit element? */
  function atStart(node) {
    const s = getSelection();
    if (!s.rangeCount || !s.isCollapsed) return false;
    const r = document.createRange();
    r.selectNodeContents(node);
    r.setEnd(s.anchorNode, s.anchorOffset);
    return r.toString() === '' && !r.cloneContents().querySelector('img, sup');
  }
  editor.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const node = anchorEl();
    if (mod && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      insertLink();
    } else if (mod && e.key === 'Enter') {
      e.preventDefault();
      insertPageBreak();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const cell = node && node.closest('td,th');
      if (cell) {
        const cells = [...cell.closest('table').querySelectorAll('td,th')];
        const next = cells[cells.indexOf(cell) + (e.shiftKey ? -1 : 1)];
        if (next) caretInto(next);
      } else if (node && node.closest('li') && !node.closest('.footnotes')) exec(e.shiftKey ? 'outdent' : 'indent');
      else if (!e.shiftKey) exec('insertText', '    ');
    } else if (node && node.closest('ol.footnotes li')) {
      /* Een voetnoot blijft één regel in de lijst: Enter geeft een nieuwe regel binnen de noot. */
      if (e.key === 'Enter') {
        e.preventDefault();
        exec('insertLineBreak');
      } else if (e.key === 'Backspace' && atStart(node.closest('ol.footnotes li'))) {
        e.preventDefault();
      }
    }
  });
  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (e.key === 'Escape' && painter) setPainter(null);
    if (!mod || document.querySelector('dialog[open]')) return;
    if (key === 's') {
      e.preventDefault();
      common.save(e.shiftKey);
    } else if (key === 'h' && !e.altKey) {
      e.preventDefault();
      openFind();
    } else if (e.altKey && key === 'f') {
      e.preventDefault();
      insertFootnote();
    } else if (e.altKey && key === 'm') {
      e.preventDefault();
      addComment();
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
    if (pendingSize) {
      fixFontTags(pendingSize);
      pendingSize = null;
    }
    if (e.inputType === 'insertParagraph') {
      /* Na een titel of ondertitel gaat de tekst gewoon verder, zonder die stijl of een kopie van het anker. */
      const node = anchorEl();
      const block = node && node.closest('p,h1,h2,h3,h4,h5,h6');
      if (block && inEditor(block) && !block.textContent.trim()) {
        block.classList.remove('title', 'subtitle', 'keep-next');
        if (!block.getAttribute('class')) block.removeAttribute('class');
        block.removeAttribute('id');
      }
    }
    changed();
  });

  /* ---------- Bestand ---------- */
  function exportCss(forWord) {
    const d = layout.d;
    const mm = (v) => Math.round(v * 100) / 100 + 'mm';
    const m = page.margins;
    const body = forWord
      ? 'body{font-family:Arial,Helvetica,sans-serif;font-size:11pt;line-height:1.5;color:#111}'
      : 'body{font-family:Arial,Helvetica,sans-serif;font-size:11pt;line-height:1.5;color:#111;max-width:' + mm((d.w - d.ml - d.mr) / Pages.MM) +
        ';margin:' + mm(m.top) + ' auto;padding:0 1cm}@media print{body{max-width:none;margin:0;padding:0}}';
    return '@page{size:' + mm(d.wmm) + ' ' + mm(d.hmm) + ';margin:' + [m.top, m.right, m.bottom, m.left].map(mm).join(' ') + '}' +
      (forWord ? '@page WordSection1{size:' + mm(d.wmm) + ' ' + mm(d.hmm) + ';margin:' + [m.top, m.right, m.bottom, m.left].map(mm).join(' ') +
        (page.orientation === 'landscape' ? ';mso-page-orientation:landscape' : '') + '}div.WordSection1{page:WordSection1}' : '') +
      body +
      'p{margin:0 0 8pt}p.title{font-size:26pt;line-height:1.2;font-weight:bold;margin:0 0 10pt}p.subtitle{font-size:14pt;color:#666;margin:0 0 12pt}' +
      'h1{font-size:18pt;margin:16pt 0 6pt}h2{font-size:14pt;margin:14pt 0 4pt}h3{font-size:12pt;margin:12pt 0 4pt;color:#444}' +
      'h4,h5,h6{font-size:11pt;margin:10pt 0 4pt;color:#444;font-style:italic}' +
      'blockquote{margin:8pt 0;padding-left:14pt;border-left:3px solid #c9c5ba;color:#444;font-style:italic}' +
      'pre{padding:10pt 12pt;background:#f4f2ed;font:10pt "Courier New",monospace;white-space:pre-wrap}' +
      'table{border-collapse:collapse;width:100%;margin:0 0 8pt}td,th{border:1px solid #9a968c;padding:4pt 6pt;vertical-align:top}th{background:#f4f2ed;text-align:left}' +
      'img{max-width:100%}hr{border:0;border-top:1px solid #b9b5aa;margin:14pt 0}a{color:#2b5fc7}' +
      'hr.pb{border:0;margin:0;height:0;break-after:page;page-break-after:always}' +
      '.toc p{margin:0 0 3pt}.toc p.toc-title{font-size:14pt;font-weight:bold;margin:0 0 6pt}.toc .toc-l2{padding-left:16pt}.toc .toc-l3{padding-left:32pt}' +
      '.toc a{color:inherit;text-decoration:none}.toc .toc-page{float:right}' +
      'sup.fn-ref{color:#2b5fc7}ol.footnotes{margin-top:18pt;padding-top:6pt;border-top:1px solid #b9b5aa;font-size:9pt}' +
      'h1,h2,h3,h4,h5,h6,.keep-next{break-after:avoid;page-break-after:avoid}';
  }

  /* De inhoud voor een exportbestand: zonder opmerkingen, met een pagina-einde dat het doel begrijpt. */
  function exportBody(forWord) {
    const clone = cleanClone();
    clone.querySelectorAll('span.cmt').forEach((m) => m.replaceWith(...m.childNodes));
    if (forWord) {
      clone.querySelectorAll('hr.pb').forEach((hr) => {
        const br = document.createElement('br');
        br.setAttribute('clear', 'all');
        br.setAttribute('style', 'page-break-before:always');
        hr.replaceWith(br);
      });
    }
    return clone.innerHTML;
  }
  function fullHtml(forWord) {
    refreshTocNumbers();
    const head = '<meta charset="utf-8"><title>' + P.esc(doc.title) + '</title><style>' + exportCss(forWord) + '</style>';
    const open = forWord
      ? '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40" lang="nl">'
      : '<!doctype html><html lang="nl">';
    const body = exportBody(forWord);
    return open + '<head>' + head + '</head><body>' + (forWord ? '<div class="WordSection1">' + body + '</div>' : body) + '</body></html>';
  }
  function plainText() {
    const clone = cleanClone();
    clone.querySelectorAll('hr.pb').forEach((hr) => hr.replaceWith(document.createTextNode('\f')));
    const holder = el('div', { style: { position: 'fixed', left: '-10000px', top: '0', width: '700px', whiteSpace: 'normal' } });
    holder.append(...clone.childNodes);
    document.body.append(holder);
    const text = holder.innerText;
    holder.remove();
    return text;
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
    const d = P.store.create('write', f.name.replace(/\.[^.]+$/, '').slice(0, 120), { v: 2, html: html || '<p><br></p>' });
    if (d) location.href = P.urlFor(d);
  }

  const common = P.fileMenuCommon(doc, () => {
    flush();
    doc.data = collect();
  });
  const name = () => P.safeName(doc.title);
  /* Echte Word- en OpenDocument-bestanden komen van de omzetters (js/fmt-docx.js en js/fmt-odt.js). */
  function exportTo(id) {
    refreshTocNumbers();
    flush();
    doc.data = collect();
    P.withFormats().then((F) => F.exportDoc(doc, id)).then(
      (res) => P.download(res.name, res.content),
      (e) => P.toast('Exporteren mislukt: ' + ((e && e.message) || 'onbekende fout') + '.', 7000)
    );
  }
  const print = () => window.print();
  window.addEventListener('beforeprint', () => {
    refreshTocNumbers();
    printStyle.textContent = Pages.printCss(page, hf, hfCtx());
  });

  P.mountAppBar({
    type: 'write', doc, file: common,
    onTitle() {
      touch();
      applySetup();
      repaginate();
    },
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
          { label: P.exportVerb + ' als Word (.docx)', icon: 'download', action: () => exportTo('docx') },
          { label: P.exportVerb + ' als OpenDocument (.odt)', icon: 'download', action: () => exportTo('odt') },
          { label: P.exportVerb + ' als platte tekst (.txt)', icon: 'download', action: () => P.download(name() + '.txt', plainText(), 'text/plain;charset=utf-8') },
          common.pdf && Object.assign({}, common.pdf, {
            action() {
              refreshTocNumbers();
              common.pdf.action();
            },
          }),
          '-',
          { label: 'Pagina-instelling…', icon: 'pagesetup', action: openPageSetup },
          { label: 'Afdrukken of opslaan als pdf', icon: 'print', kbd: 'Ctrl+P', action: print },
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
      {
        label: 'Beeld',
        items: () => [
          { label: 'Paginaweergave', icon: 'file', checked: !flow, action: () => setView(false) },
          { label: 'Doorlopende weergave', icon: 'alignJustify', checked: flow, action: () => setView(true) },
          '-',
          {
            label: 'Opmerkingen', icon: 'comment', checked: !$('cmt-panel').hidden,
            action: () => ($('cmt-panel').hidden ? showComments(null) : $('cmt-close').click()),
          },
        ],
      },
      {
        label: 'Invoegen',
        items: [
          { label: 'Pagina-einde', icon: 'pagebreak', kbd: 'Ctrl+Enter', action: insertPageBreak },
          { label: 'Inhoudsopgave', icon: 'toc', action: insertToc },
          { label: 'Voetnoot', icon: 'text', kbd: 'Ctrl+Alt+F', action: insertFootnote },
          { label: 'Opmerking', icon: 'comment', kbd: 'Ctrl+Alt+M', action: addComment },
          { label: 'Kop- en voettekst…', icon: 'header', action: () => openHeaderFooter('header') },
          '-',
          { label: 'Koppeling…', icon: 'link', kbd: 'Ctrl+K', action: insertLink },
          { label: 'Afbeelding…', icon: 'image', action: pickImage },
          { label: 'Tabel…', icon: 'table', action: insertTable },
          { label: 'Horizontale lijn', icon: 'hr', action: () => exec('insertHorizontalRule') },
        ],
      },
      {
        label: 'Opmaak',
        items: [
          { label: 'Alinea…', icon: 'alignLeft', action: openParagraph },
          { label: 'Pagina-instelling…', icon: 'pagesetup', action: openPageSetup },
          { label: 'Kop- en voettekst…', icon: 'header', action: () => openHeaderFooter('header') },
          '-',
          { label: 'Inhoudsopgave bijwerken', icon: 'refresh', action: () => P.toast(updateToc() ? 'Inhoudsopgave bijgewerkt' : 'Dit document heeft nog geen inhoudsopgave. Kies Invoegen → Inhoudsopgave.') },
          { label: 'Opmaak kopiëren', icon: 'painter', action: () => $('btn-painter').click() },
          { label: 'Opmaak wissen', icon: 'clear', action: () => exec('removeFormat') },
        ],
      },
    ],
    actions: [{ label: 'Afdrukken', icon: 'print', title: 'Afdrukken of opslaan als pdf', onClick: print }],
  });

  $('sel-zoom').addEventListener('change', (e) => {
    zoom = Number(e.target.value) || 1;
    syncSize();
    selectImage(null);
  });

  /* ---------- Start ---------- */
  P.hydrateIcons();
  applySetup();
  syncFootnotes();
  repaginate();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(repaginate);
  if (window.ResizeObserver) new ResizeObserver(syncSize).observe(editor);
  updateCounts();
  P.showStatus(doc, 'Nieuw document');
  if (comments.some((c) => !c.resolved)) showComments(null);
  else renderComments();
  editor.focus({ preventScroll: true });
  refresh();

  /* Voor de tests en voor wie wil nagaan hoe het document over pagina's is verdeeld. */
  window.PillarWrite = {
    layout: () => ({ pages: layout.pages, pageHeight: layout.d.h, contentHeight: layout.d.ch, gap: GAP, flow, cuts: layout.cuts || [] }),
    pageOf: (node) => pageOfNode(node),
    repaginate,
  };
})();
