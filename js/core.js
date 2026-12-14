/* Pillar — gedeelde kern: opslag, appbalk, menu's, dialogen en hulpfuncties */
(function () {
  'use strict';
  const P = (window.Pillar = {});
  const INDEX_KEY = 'pillar:index';
  const DOC_PREFIX = 'pillar:doc:';

  P.APPS = {
    write: { name: 'Write', kind: 'Document', page: 'write.html', color: '#5b4bdb' },
    sheets: { name: 'Sheets', kind: 'Spreadsheet', page: 'sheets.html', color: '#0e8f7e' },
    slides: { name: 'Slides', kind: 'Presentatie', page: 'slides.html', color: '#c8325e' },
  };

  /* ---------- Kleine hulpjes ---------- */
  P.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  P.el = function (tag, attrs, ...kids) {
    const n = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') n.className = v;
        else if (k === 'html') n.innerHTML = v;
        else if (k === 'text') n.textContent = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
        else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const kid of kids.flat()) if (kid != null) n.append(kid);
    return n;
  };

  P.esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  P.debounce = function (fn, ms) {
    let t;
    return function (...a) {
      clearTimeout(t);
      t = setTimeout(() => fn.apply(this, a), ms);
    };
  };

  P.clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  P.timeAgo = function (ts) {
    const d = Date.now() - ts;
    const min = Math.floor(d / 60000);
    if (min < 1) return 'zojuist';
    if (min < 60) return min + ' min geleden';
    const h = Math.floor(min / 60);
    if (h < 24) return h + ' uur geleden';
    const days = Math.floor(h / 24);
    if (days === 1) return 'gisteren';
    if (days < 7) return days + ' dagen geleden';
    return new Date(ts).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  P.safeName = (s) => (String(s || 'pillar').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'pillar');

  /* ---------- Pictogrammen ---------- */
  const ICONS = {
    undo: 'M8 5 3 10l5 5M3 10h11a5.5 5.5 0 0 1 0 11h-3',
    redo: 'm16 5 5 5-5 5M21 10H10a5.5 5.5 0 0 0 0 11h3',
    alignLeft: 'M4 6h16M4 10h10M4 14h16M4 18h10',
    alignCenter: 'M4 6h16M7 10h10M4 14h16M7 18h10',
    alignRight: 'M4 6h16M10 10h10M4 14h16M10 18h10',
    alignJustify: 'M4 6h16M4 10h16M4 14h16M4 18h16',
    listUl: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
    listOl: 'M10 6h10M10 12h10M10 18h10M4 4.8 5.5 4v4.5M4 15.2c.2-1.4 2.6-1.3 2.5.2C6.4 16.6 4 17.3 4 19h2.6',
    indent: 'M4 6h16M11 10h9M11 14h9M4 18h16M4 9.5l3 2.5-3 2.5',
    outdent: 'M4 6h16M11 10h9M11 14h9M4 18h16M7 9.5 4 12l3 2.5',
    link: 'M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1',
    image: 'M4 5h16v14H4zM4 16l4.5-4.5 3.5 3.5 3-3 5 5M9 9.5h.01',
    table: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14',
    hr: 'M4 12h16M8 7h8M8 17h8',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v6M14 11v6',
    copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
    download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
    upload: 'M12 16V5M7 9l5-5 5 5M5 20h14',
    print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z',
    play: 'M8 5l11 7-11 7z',
    text: 'M5 7V5h14v2M12 5v14M9 19h6',
    square: 'M5 5h14v14H5z',
    circle: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',
    triangle: 'M12 5l8.5 14h-17z',
    shapes: 'M4 13h8v8H4zM17 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM9 3l4.5 7h-9z',
    arrowUp: 'M12 19V5M6 11l6-6 6 6',
    arrowDown: 'M12 5v14M6 13l6 6 6-6',
    chevronDown: 'm6 9 6 6 6-6',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5',
    more: 'M5 12h.01M12 12h.01M19 12h.01',
    file: 'M6 3h8l4 4v14H6zM14 3v4h4',
    folder: 'M4 6h6l2 2h8v11H4z',
    x: 'M6 6l12 12M18 6 6 18',
    clear: 'M5 5h12M11 5 8 19M14 14l6 6M20 14l-6 6',
    edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
    front: 'M9 9h11v11H9zM5 15H4V4h11v1M12 14.5h5M14.5 12v5',
    back: 'M9 9h11v11H9zM5 15H4V4h11v1M12 14.5h5',
    sort: 'M7 5v14M4 16l3 3 3-3M14 7h6M14 12h4M14 17h2',
    fx: 'M10 5c-2 0-3 1-3 3v11M4 11h6M13 11l6 8M19 11l-6 8',
    grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    notes: 'M5 4h14v16H5zM8 9h8M8 13h8M8 17h5',
  };
  ICONS.palette = 'M12 4a8 8 0 1 0 0 16c1.5 0 2-1 1.5-2-.6-1.3.4-2.5 1.8-2.5H17a3 3 0 0 0 3-3c0-4.7-3.6-8.5-8-8.5zM8 12h.01M10 8h.01M14.5 8h.01';
  ICONS.help = 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 16.5h.01';

  P.icon = (name) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name] || ''}"/></svg>`;

  P.hydrateIcons = function (root) {
    (root || document).querySelectorAll('i[data-icon]').forEach((i) => {
      i.outerHTML = P.icon(i.dataset.icon);
    });
  };

  /* Het Pillar-beeldmerk: een zuil met kapiteel, schacht en voet. */
  P.logo = () =>
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="3.5" y="3" width="17" height="3.2" rx="1"/><rect x="6" y="7.6" width="2.6" height="8.8" rx=".6"/><rect x="10.7" y="7.6" width="2.6" height="8.8" rx=".6"/><rect x="15.4" y="7.6" width="2.6" height="8.8" rx=".6"/><rect x="3.5" y="17.8" width="17" height="3.2" rx="1"/></svg>';

  /* ---------- Opslag (localStorage) ---------- */
  P.store = {
    index() {
      try {
        return JSON.parse(localStorage.getItem(INDEX_KEY)) || [];
      } catch (e) {
        return [];
      }
    },
    get(id) {
      try {
        const raw = localStorage.getItem(DOC_PREFIX + id);
        return raw ? JSON.parse(raw) : null;
      } catch (e) {
        return null;
      }
    },
    save(doc) {
      doc.updated = Date.now();
      try {
        localStorage.setItem(DOC_PREFIX + doc.id, JSON.stringify(doc));
        const ix = this.index().filter((d) => d.id !== doc.id);
        ix.unshift({ id: doc.id, type: doc.type, title: doc.title, created: doc.created, updated: doc.updated });
        localStorage.setItem(INDEX_KEY, JSON.stringify(ix));
        return true;
      } catch (e) {
        P.toast('Opslaan mislukt: de browseropslag is vol. Download je bestand om het te bewaren.');
        return false;
      }
    },
    create(type, title, data) {
      const doc = { id: P.uid(), type, title, created: Date.now(), updated: Date.now(), data };
      return this.save(doc) ? doc : null;
    },
    remove(id) {
      localStorage.removeItem(DOC_PREFIX + id);
      localStorage.setItem(INDEX_KEY, JSON.stringify(this.index().filter((d) => d.id !== id)));
    },
    duplicate(id) {
      const d = this.get(id);
      return d ? this.create(d.type, d.title + ' (kopie)', d.data) : null;
    },
  };

  /* Opent het document uit ?id=…, of maakt een nieuw document (eventueel uit ?template=…). */
  P.openDoc = function (type, templates) {
    const q = new URLSearchParams(location.search);
    const id = q.get('id');
    if (id) {
      const found = P.store.get(id);
      if (found && found.type === type) return found;
    }
    const key = q.get('template');
    const tpl = (key && templates[key]) || templates.blank;
    const doc = { id: P.uid(), type, title: tpl.title, created: Date.now(), updated: Date.now(), data: tpl.data() };
    history.replaceState(null, '', location.pathname + '?id=' + doc.id);
    if (tpl !== templates.blank) P.store.save(doc);
    return doc;
  };

  P.urlFor = (doc) => P.APPS[doc.type].page + '?id=' + doc.id;

  /* Automatisch opslaan: roep touch() aan na elke wijziging. */
  P.autosave = function (doc, collect) {
    let timer = null;
    let dirty = false;
    const flush = () => {
      if (!dirty) return;
      clearTimeout(timer);
      dirty = false;
      doc.data = collect();
      P.setStatus(P.store.save(doc) ? 'Opgeslagen op dit apparaat' : 'Niet opgeslagen');
    };
    const touch = () => {
      dirty = true;
      P.setStatus('Opslaan…');
      clearTimeout(timer);
      timer = setTimeout(flush, 500);
    };
    touch.flush = flush;
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => document.hidden && flush());
    return touch;
  };

  P.setStatus = function (text) {
    const n = document.querySelector('.ab-status');
    if (n) n.textContent = text;
  };

  /* ---------- Bestanden ---------- */
  P.download = function (filename, content, mime) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const a = P.el('a', { href: URL.createObjectURL(blob), download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  P.pickFile = function (accept) {
    return new Promise((resolve) => {
      const input = P.el('input', { type: 'file', accept: accept || '', style: { display: 'none' } });
      input.addEventListener('change', () => {
        resolve(input.files[0] || null);
        input.remove();
      });
      input.addEventListener('cancel', () => {
        resolve(null);
        input.remove();
      });
      document.body.append(input);
      input.click();
    });
  };

  /* Leest een afbeelding in en verkleint die zodat ze in de browseropslag past. */
  P.readImage = function (file, maxDim) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Kan afbeelding niet lezen'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Dit bestand is geen geldige afbeelding'));
        img.onload = () => {
          const scale = Math.min(1, (maxDim || 1400) / Math.max(img.width, img.height));
          if (file.type === 'image/svg+xml' || (scale === 1 && reader.result.length < 400000)) {
            resolve({ src: reader.result, w: img.width, h: img.height });
            return;
          }
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          const keepAlpha = file.type === 'image/png' || file.type === 'image/gif' || file.type === 'image/webp';
          let src = keepAlpha ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.86);
          if (keepAlpha && src.length > 900000) src = c.toDataURL('image/webp', 0.86);
          resolve({ src, w: c.width, h: c.height });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  };

  P.exportPillarFile = function (doc) {
    const payload = { pillar: 1, type: doc.type, title: doc.title, data: doc.data };
    P.download(P.safeName(doc.title) + '.pillar', JSON.stringify(payload), 'application/json');
  };

  /* Leest een .pillar-bestand en maakt er een nieuw document van. */
  P.importPillarFile = async function (file) {
    let payload;
    try {
      payload = JSON.parse(await file.text());
    } catch (e) {
      payload = null;
    }
    if (!payload || !P.APPS[payload.type] || payload.data == null || typeof payload.data !== 'object') {
      P.toast('Dit is geen geldig Pillar-bestand.');
      return null;
    }
    const title = String(payload.title || file.name.replace(/\.pillar$/i, '')).slice(0, 200);
    return P.store.create(payload.type, title, payload.data);
  };

  /* ---------- HTML opschonen ---------- */
  const BAD_TAGS =
    'script,style,iframe,frame,frameset,object,embed,link,meta,base,form,input,button,textarea,select,option,noscript,svg,math,video,audio,source,template,title,head';
  const STYLE_KEEP = [
    'font-weight', 'font-style', 'text-decoration', 'text-decoration-line', 'color', 'background-color',
    'text-align', 'font-size', 'font-family', 'line-height', 'width', 'vertical-align',
  ];
  P.sanitize = function (html, opts) {
    const strip = opts && opts.strip;
    const tpl = document.createElement('template');
    tpl.innerHTML = String(html == null ? '' : html);
    tpl.content.querySelectorAll(BAD_TAGS).forEach((n) => n.remove());
    const walker = document.createTreeWalker(tpl.content, NodeFilter.SHOW_COMMENT);
    const comments = [];
    while (walker.nextNode()) comments.push(walker.currentNode);
    comments.forEach((c) => c.remove());
    tpl.content.querySelectorAll('*').forEach((n) => {
      for (const a of [...n.attributes]) {
        const name = a.name.toLowerCase();
        const val = a.value.replace(/[\s\u0000-\u001f]+/g, '').toLowerCase();
        if (name.startsWith('on') || name === 'srcdoc' || name === 'formaction' || name === 'contenteditable') {
          n.removeAttribute(a.name);
        } else if ((name === 'href' || name === 'src' || name === 'xlink:href' || name === 'action') &&
          /^(javascript|vbscript|data:(?!image\/(png|jpe?g|gif|webp|svg\+xml)[;,]))/.test(val)) {
          n.removeAttribute(a.name);
        } else if (strip && (name === 'class' || name === 'id' || name === 'lang' || name === 'dir' || name.startsWith('data-'))) {
          n.removeAttribute(a.name);
        }
      }
      if (strip && n.hasAttribute('style')) {
        const keep = [];
        for (const prop of STYLE_KEEP) {
          const v = n.style.getPropertyValue(prop);
          if (v && !/url\(|expression/i.test(v)) keep.push(prop + ':' + v);
        }
        if (keep.length) n.setAttribute('style', keep.join(';'));
        else n.removeAttribute('style');
      }
      if (n.tagName === 'A') {
        n.setAttribute('target', '_blank');
        n.setAttribute('rel', 'noopener noreferrer');
      }
    });
    return tpl.innerHTML;
  };

  /* ---------- Toast ---------- */
  let toastTimer;
  P.toast = function (msg) {
    let n = document.querySelector('.toast');
    if (!n) {
      n = P.el('div', { class: 'toast', role: 'status' });
      document.body.append(n);
    }
    n.textContent = msg;
    requestAnimationFrame(() => n.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => n.classList.remove('show'), 3200);
  };

  /* ---------- Menu's ---------- */
  let openMenu = null;
  function closeMenu() {
    if (!openMenu) return;
    openMenu.node.remove();
    if (openMenu.anchor) openMenu.anchor.classList.remove('open');
    openMenu = null;
  }
  P.closeMenu = closeMenu;

  function place(node, x, y, anchorRect) {
    document.body.append(node);
    const r = node.getBoundingClientRect();
    let left = x;
    let top = y;
    if (left + r.width > innerWidth - 8) left = Math.max(8, (anchorRect ? anchorRect.right : x) - r.width);
    if (top + r.height > innerHeight - 8) top = Math.max(8, (anchorRect ? anchorRect.top : y) - r.height);
    node.style.left = left + 'px';
    node.style.top = top + 'px';
  }

  function buildMenu(items) {
    const node = P.el('div', { class: 'menu', role: 'menu' });
    for (const it of items) {
      if (!it) continue;
      if (it === '-') node.append(P.el('div', { class: 'menu-sep' }));
      else if (it.head) node.append(P.el('div', { class: 'menu-head', text: it.head }));
      else {
        const b = P.el('button', {
          type: 'button', role: 'menuitem',
          class: 'menu-item' + (it.danger ? ' danger' : '') + (it.checked ? ' checked' : ''),
          disabled: it.disabled,
        });
        if (it.icon) b.insertAdjacentHTML('beforeend', P.icon(it.icon));
        b.append(P.el('span', { text: it.label }));
        if (it.kbd) b.append(P.el('span', { class: 'kbd', text: it.kbd }));
        b.addEventListener('click', () => {
          closeMenu();
          it.action && it.action();
        });
        node.append(b);
      }
    }
    node.addEventListener('mousedown', (e) => e.preventDefault());
    return node;
  }

  P.showMenu = function (items, x, y, anchor) {
    closeMenu();
    const node = items instanceof Node ? items : buildMenu(items);
    const rect = anchor ? anchor.getBoundingClientRect() : null;
    place(node, x, y, rect);
    if (anchor) anchor.classList.add('open');
    openMenu = { node, anchor };
    return node;
  };

  P.attachMenu = function (btn, items) {
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (openMenu && openMenu.anchor === btn) return closeMenu();
      const r = btn.getBoundingClientRect();
      P.showMenu(typeof items === 'function' ? items() : items, r.left, r.bottom + 4, btn);
    });
  };

  document.addEventListener('mousedown', (e) => {
    if (openMenu && !openMenu.node.contains(e.target) && !(openMenu.anchor && openMenu.anchor.contains(e.target))) closeMenu();
  });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && closeMenu());
  window.addEventListener('blur', closeMenu);

  /* ---------- Kleurkiezer ---------- */
  P.SWATCHES = [
    '#000000', '#434343', '#666666', '#999999', '#cccccc', '#efefef', '#ffffff',
    '#c8325e', '#e0562f', '#e8a80c', '#0e8f7e', '#2b7fd9', '#5b4bdb', '#9c3fc4',
    '#f6d5df', '#f9ddd3', '#fbedc4', '#cdebe6', '#d3e5f8', '#dedaf8', '#ebd7f4',
    '#7e1d3a', '#8e3319', '#8a6406', '#085a4f', '#174d88', '#362c8c', '#5f2579',
  ];

  /* Maakt van een knop (.tb-color met .bar) een kleurkiezer. */
  P.colorButton = function (btn, opts) {
    const bar = btn.querySelector('.bar');
    const api = {
      set(color) {
        if (!bar) return;
        const none = !color || color === 'none' || color === 'transparent';
        bar.classList.toggle('none', none);
        bar.style.background = none ? '' : color;
      },
    };
    if (opts.value !== undefined) api.set(opts.value);
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (openMenu && openMenu.anchor === btn) return closeMenu();
      const pick = (c) => {
        closeMenu();
        api.set(c);
        opts.onPick(c);
      };
      const node = P.el('div', { class: 'menu', style: { minWidth: '0' } });
      const grid = P.el('div', { class: 'swatches' });
      for (const c of P.SWATCHES) {
        grid.append(P.el('button', { type: 'button', class: 'swatch', title: c, style: { background: c }, onclick: () => pick(c) }));
      }
      const custom = P.el('input', { type: 'color', title: 'Eigen kleur', value: '#5b4bdb' });
      custom.addEventListener('change', () => pick(custom.value));
      const row = P.el('div', { class: 'swatch-row' }, custom, P.el('span', { text: 'Eigen kleur', style: { fontSize: '12px', color: 'var(--ink-2)' } }));
      if (opts.allowNone) {
        row.append(P.el('span', { class: 'spacer', style: { flex: '1' } }));
        row.append(P.el('button', { type: 'button', text: opts.noneLabel || 'Geen', onclick: () => pick(opts.noneValue || 'none') }));
      }
      node.append(grid, row);
      node.addEventListener('mousedown', (ev) => ev.target !== custom && ev.preventDefault());
      const r = btn.getBoundingClientRect();
      P.showMenu(node, r.left, r.bottom + 4, btn);
    });
    return api;
  };

  /* ---------- Dialogen ---------- */
  P.dialog = function (opts) {
    return new Promise((resolve) => {
      const dlg = P.el('dialog', { class: 'dlg' + (opts.wide ? ' wide' : '') });
      const form = P.el('form', { method: 'dialog' });
      const body = P.el('div', { class: 'dlg-body' });
      if (typeof opts.content === 'string') body.innerHTML = opts.content;
      else if (opts.content) body.append(opts.content);
      const foot = P.el('div', { class: 'dlg-foot' });
      for (const b of opts.buttons || [{ label: 'Sluiten', value: null }]) {
        foot.append(P.el('button', {
          class: 'btn' + (b.primary ? ' primary' : '') + (b.danger ? ' danger' : ''),
          type: b.primary || b.danger ? 'submit' : 'button',
          text: b.label,
          onclick: (e) => {
            e.preventDefault();
            dlg.returnValue = 'ok';
            const value = typeof b.value === 'function' ? b.value(body) : b.value;
            dlg.close();
            resolve(value);
          },
        }));
      }
      form.append(P.el('h2', { text: opts.title }), body, foot);
      dlg.append(form);
      dlg.addEventListener('close', () => {
        dlg.remove();
        if (dlg.returnValue !== 'ok') resolve(null);
      });
      document.body.append(dlg);
      dlg.showModal();
      const first = body.querySelector('input, select, textarea');
      if (first) {
        first.focus();
        if (first.select) first.select();
      }
    });
  };

  P.prompt = function (opts) {
    const input = P.el('input', { type: 'text', value: opts.value || '', placeholder: opts.placeholder || '' });
    const wrap = P.el('div', null, opts.text ? P.el('p', { text: opts.text }) : null, P.el('label', { text: opts.label || '' }), input);
    return P.dialog({
      title: opts.title,
      content: wrap,
      buttons: [
        { label: 'Annuleren', value: null },
        { label: opts.okLabel || 'OK', primary: true, value: () => input.value },
      ],
    });
  };

  P.confirm = function (opts) {
    return P.dialog({
      title: opts.title,
      content: P.el('p', { text: opts.text }),
      buttons: [
        { label: 'Annuleren', value: false },
        { label: opts.okLabel || 'OK', primary: !opts.danger, danger: opts.danger, value: true },
      ],
    }).then(Boolean);
  };

  /* ---------- Appbalk ---------- */
  P.mountAppBar = function (opts) {
    const app = P.APPS[opts.type];
    const bar = document.getElementById('appbar');
    document.documentElement.style.setProperty('--app', app.color);
    const title = P.el('input', {
      class: 'ab-title', type: 'text', value: opts.doc.title, 'aria-label': 'Bestandsnaam', spellcheck: 'false', maxlength: '120',
    });
    const setTitle = () => {
      document.title = opts.doc.title + ' – Pillar ' + app.name;
    };
    setTitle();
    title.addEventListener('change', () => {
      opts.doc.title = title.value.trim() || 'Naamloos';
      title.value = opts.doc.title;
      setTitle();
      opts.onTitle && opts.onTitle();
    });
    title.addEventListener('keydown', (e) => e.key === 'Enter' && title.blur());
    const menus = P.el('nav', { class: 'ab-menus' });
    for (const m of opts.menus || []) {
      const b = P.el('button', { type: 'button', class: 'ab-menu-btn', text: m.label });
      P.attachMenu(b, m.items);
      menus.append(b);
    }
    const actions = P.el('div', { class: 'ab-actions' });
    for (const a of opts.actions || []) {
      const b = P.el('button', { type: 'button', class: 'btn' + (a.primary ? ' primary' : ''), title: a.title || '' });
      if (a.icon) b.insertAdjacentHTML('beforeend', P.icon(a.icon));
      b.append(a.label);
      b.addEventListener('click', a.onClick);
      actions.append(b);
    }
    bar.append(
      P.el('a', { class: 'ab-home', href: 'index.html', title: 'Terug naar Pillar-start', html: P.logo() }),
      P.el('span', { class: 'ab-app', text: app.name }),
      title,
      menus,
      P.el('span', { class: 'ab-status', text: '' }),
      P.el('span', { class: 'spacer' }),
      actions
    );
    return { titleInput: title };
  };

  /* Standaard Bestand-menu-onderdelen die elke app deelt. */
  P.fileMenuCommon = function (doc, flush) {
    return {
      newDoc: { label: 'Nieuw', icon: 'file', action: () => (location.href = P.APPS[doc.type].page) },
      openPillar: {
        label: 'Pillar-bestand openen…', icon: 'folder',
        action: async () => {
          const f = await P.pickFile('.pillar,application/json');
          if (!f) return;
          const d = await P.importPillarFile(f);
          if (d) location.href = P.urlFor(d);
        },
      },
      savePillar: {
        label: 'Downloaden als Pillar-bestand (.pillar)', icon: 'download',
        action: () => {
          flush();
          P.exportPillarFile(doc);
        },
      },
      toHub: { label: 'Alle bestanden', icon: 'grid', action: () => (location.href = 'index.html') },
    };
  };
})();
