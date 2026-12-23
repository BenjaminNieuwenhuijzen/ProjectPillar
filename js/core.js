/* Pillar — gedeelde kern: opslag, appbalk, menu's, dialogen en hulpfuncties */
(function () {
  'use strict';
  const P = (window.Pillar = {});
  const INDEX_KEY = 'pillar:index';
  const DOC_PREFIX = 'pillar:doc:';
  const SYNC_PREFIX = 'pillar:sync:';

  /* In de bureaublad-app geeft desktop/preload.js toegang tot bestanden op schijf. In de browser is D null. */
  const D = (P.desktop = window.pillarDesktop || null);
  P.exportVerb = D ? 'Exporteren' : 'Downloaden';

  P.APPS = {
    write: { name: 'Write', kind: 'Document', page: 'write.html', color: '#5b4bdb', icon: 'text' },
    sheets: { name: 'Sheets', kind: 'Spreadsheet', page: 'sheets.html', color: '#0e8f7e', icon: 'table' },
    slides: { name: 'Slides', kind: 'Presentatie', page: 'slides.html', color: '#c8325e', icon: 'play' },
    notes: { name: 'Notes', kind: 'Notitieblok', page: 'notes.html', color: '#a8720b', icon: 'notes' },
    agenda: { name: 'Agenda', kind: 'Agenda', page: 'agenda.html', color: '#2470c9', icon: 'calendar' },
    base: { name: 'Base', kind: 'Database', page: 'base.html', color: '#5d7c1d', icon: 'database' },
    draw: { name: 'Draw', kind: 'Tekening', page: 'draw.html', color: '#b0409c', icon: 'shapes' },
    project: { name: 'Project', kind: 'Planning', page: 'project.html', color: '#cc5a14', icon: 'gantt' },
    forms: { name: 'Forms', kind: 'Formulier', page: 'forms.html', color: '#128a5c', icon: 'form' },
    /* Mail heeft geen documenten: single betekent één app zonder eigen bestanden. */
    mail: { name: 'Mail', kind: 'E-mail', page: 'mail.html', color: '#46618f', icon: 'mail', single: true },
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

  const fileName = (path) => String(path).split(/[\\/]/).pop();

  /* Laadt een script van Pillar zelf, één keer. Wat al op de pagina staat, telt als geladen. */
  const scripts = new Map();
  P.loadScript = function (src) {
    if (scripts.has(src)) return scripts.get(src);
    const have = [...document.scripts].some((n) => (n.getAttribute('src') || '').split('?')[0] === src);
    const p = have
      ? Promise.resolve()
      : new Promise((resolve, reject) => {
        const n = P.el('script', { src });
        n.addEventListener('load', () => resolve());
        n.addEventListener('error', () => reject(new Error('Kan ' + src + ' niet laden')));
        document.head.append(n);
      });
    scripts.set(src, p);
    return p;
  };

  /* De omzetters voor andere bestandstypen worden pas geladen als iemand ze nodig heeft. */
  let formats = null;
  P.withFormats = function () {
    if (!formats) {
      formats = P.loadScript('js/neutral.js')
        .then(() => P.loadScript('js/formats.js'))
        .then(() => P.formats.ready())
        .then(() => P.formats);
      formats.catch(() => {
        formats = null;
      });
    }
    return formats;
  };

  /* Een melding die de volgende pagina laat zien (voor als er meteen wordt doorgestuurd). */
  P.flash = function (msg) {
    try {
      sessionStorage.setItem('pillar:flash', msg);
    } catch (e) { /* dan maar geen melding */ }
  };
  P.showFlash = function () {
    try {
      const msg = sessionStorage.getItem('pillar:flash');
      sessionStorage.removeItem('pillar:flash');
      if (msg) P.toast(msg, 8000);
    } catch (e) { /* geen opslag beschikbaar */ }
  };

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
    save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
    upload: 'M12 16V5M7 9l5-5 5 5M5 20h14',
    print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z',
    play: 'M8 5l11 7-11 7z',
    text: 'M5 7V5h14v2M12 5v14M9 19h6',
    square: 'M5 5h14v14H5z',
    circle: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',
    triangle: 'M12 5l8.5 14h-17z',
    shapes: 'M4 13h8v8H4zM17 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM9 3l4.5 7h-9z',
    cursor: 'M6 4l11.5 8.6-5.2.9 2.9 5.7-2.3 1.2-2.9-5.7L6 18.4z',
    line: 'M5 19L19 5',
    arrow: 'M5 19L19 5M10 5h9v9',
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
  ICONS.filter = 'M4 5h16l-6 7.5V19l-4-2v-4.5z';
  ICONS.tick = 'M5 12.5l4.5 4.5L19 7.5';
  ICONS.chevronLeft = 'M14 6l-6 6 6 6';
  ICONS.chevronRight = 'M10 6l6 6-6 6';
  ICONS.user = 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20c.8-3.4 3.8-5.5 7.5-5.5s6.7 2.1 7.5 5.5';
  ICONS.repeat = 'M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4';
  ICONS.pin = 'M12 21s6-5.6 6-10.5a6 6 0 1 0-12 0C6 15.4 12 21 12 21zM12 12.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z';
  ICONS.star = 'M12 4l2.5 5.2 5.5.8-4 4 1 5.6-5-2.7-5 2.7 1-5.6-4-4 5.5-.8z';
  ICONS.mail = 'M4 6h16v12H4zM4 7l8 6 8-6';
  ICONS.phone = 'M6 4h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2C10.5 20 4 13.500 4 6a2 2 0 0 1 2-2z';
  ICONS.check = 'M5 5h14v14H5zM8.5 12l2.5 2.5 4.5-5';
  ICONS.calendar = 'M5 6h14v14H5zM5 10h14M9 4v4M15 4v4';
  ICONS.database = 'M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3';
  ICONS.help = 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 16.5h.01';

  ICONS.gantt = 'M4 4v16h16M8 7.5h7M10.5 11.5h8M8 15.5h5';
  ICONS.form = 'M6 3h12v18H6zM9 8h.01M12 8h3M9 12h.01M12 12h3M9 16h.01M12 16h3';
  ICONS.send = 'M4 12l16-7-6 15-3-6zM11 14l9-9';
  ICONS.reply = 'M10 6l-6 6 6 6M4 12h9a7 7 0 0 1 7 7';
  ICONS.inbox = 'M4 13l2.5-8h11L20 13v6H4zM4 13h5l1 2.5h4l1-2.5h5';
  ICONS.attach = 'M19 11.5l-7.5 7.5a4.5 4.5 0 0 1-6.4-6.4l8-8a3 3 0 0 1 4.3 4.3l-8 8a1.5 1.5 0 0 1-2.2-2.1L14 8';
  ICONS.chart = 'M4 4v16h16M8 16v-5M12 16V8M16 16v-3';
  ICONS.settings = 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1';
  ICONS.refresh = 'M20 5v5h-5M4 19v-5h5M19.5 10A8 8 0 0 0 5.3 7.5M4.5 14a8 8 0 0 0 14.2 2.5';
  ICONS.eye = 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z';
  ICONS.flag = 'M5 21V4M5 5h12l-2.5 4 2.5 4H5';
  ICONS.clock = 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4.5l3 2';
  ICONS.users = 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.600-3.2 3.2-5 6.5-5s5.9 1.8 6.5 5M16 4.7a3.5 3.5 0 0 1 0 6.6M18 15.3c1.9.700 3.1 2.3 3.5 4.7';

  /* Een app kan eigen pictogrammen toevoegen: P.addIcons({ naam: 'svg-pad' }). */
  P.addIcons = (map) => Object.assign(ICONS, map);

  P.icon = (name) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name] || ''}"/></svg>`;

  P.hydrateIcons = function (root) {
    (root || document).querySelectorAll('i[data-icon]').forEach((i) => {
      i.outerHTML = P.icon(i.dataset.icon);
    });
  };

  /* Het Pillar-beeldmerk: een zuil met kapiteel, schacht en voet. */
  P.logo = () =>
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="3.5" y="3" width="17" height="3.2" rx="1"/><rect x="6" y="7.6" width="2.6" height="8.8" rx=".6"/><rect x="10.7" y="7.6" width="2.6" height="8.8" rx=".6"/><rect x="15.4" y="7.6" width="2.6" height="8.8" rx=".6"/><rect x="3.5" y="17.8" width="17" height="3.2" rx="1"/></svg>';

  /* ---------- Opslag ----------
     In de browser is dat localStorage. De bureaublad-app bewaart hetzelfde in een eigen map op schijf,
     zodat er geen limiet van de browser geldt; daarnaast kan een document aan een .pillar-bestand
     gekoppeld zijn (doc.file). */
  const kv = () => (D ? D.kv : localStorage);

  P.store = {
    index() {
      try {
        return JSON.parse(kv().getItem(INDEX_KEY)) || [];
      } catch (e) {
        return [];
      }
    },
    get(id) {
      try {
        const raw = kv().getItem(DOC_PREFIX + id);
        return raw ? JSON.parse(raw) : null;
      } catch (e) {
        return null;
      }
    },
    save(doc) {
      doc.updated = Date.now();
      try {
        kv().setItem(DOC_PREFIX + doc.id, JSON.stringify(doc));
        const ix = this.index().filter((d) => d.id !== doc.id);
        ix.unshift({ id: doc.id, type: doc.type, title: doc.title, created: doc.created, updated: doc.updated, file: doc.file });
        kv().setItem(INDEX_KEY, JSON.stringify(ix));
        return true;
      } catch (e) {
        P.toast(D
          ? 'Opslaan mislukt: Pillar kan niet naar de schijf schrijven.'
          : 'Opslaan mislukt: de browseropslag is vol. Download je bestand om het te bewaren.');
        return false;
      }
    },
    create(type, title, data) {
      const doc = { id: P.uid(), type, title, created: Date.now(), updated: Date.now(), data };
      return this.save(doc) ? doc : null;
    },
    remove(id) {
      kv().removeItem(DOC_PREFIX + id);
      kv().setItem(INDEX_KEY, JSON.stringify(this.index().filter((d) => d.id !== id)));
      if (D) {
        kv().removeItem(SYNC_PREFIX + id);
        D.unlink(id);
      }
    },
    duplicate(id) {
      const d = this.get(id);
      return d ? this.create(d.type, d.title + ' (kopie)', d.data) : null;
    },
  };

  /* Opent het document uit ?id=…, of maakt een nieuw document (eventueel uit ?template=…).
     Geeft null als het document al in een ander venster van de bureaublad-app open staat. */
  P.openDoc = function (type, templates) {
    const q = new URLSearchParams(location.search);
    const id = q.get('id');
    let doc = null;
    if (id) {
      const found = P.store.get(id);
      if (found && found.type === type) doc = found;
    }
    if (!doc) {
      const key = q.get('template');
      const tpl = (key && templates[key]) || templates.blank;
      doc = { id: P.uid(), type, title: tpl.title, created: Date.now(), updated: Date.now(), data: tpl.data() };
      history.replaceState(null, '', location.pathname + '?id=' + doc.id);
      if (tpl !== templates.blank) P.store.save(doc);
    }
    if (D) {
      if (!D.claim(doc.id)) {
        location.replace('index.html');
        return null;
      }
      if (doc.file) reconcile(doc);
    }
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
      afterSave(doc, P.store.save(doc));
    };
    const touch = () => {
      dirty = true;
      P.setStatus('Opslaan…');
      clearTimeout(timer);
      timer = setTimeout(flush, 500);
    };
    touch.flush = flush;
    window.addEventListener('pagehide', () => {
      flush();
      finalWrite(doc);
    });
    document.addEventListener('visibilitychange', () => document.hidden && flush());
    if (D && doc.file && needsWrite) afterSave(doc, true);
    return touch;
  };

  P.setStatus = function (text, tip) {
    const n = document.querySelector('.ab-status');
    if (!n) return;
    n.textContent = text;
    n.title = tip || '';
  };

  /* Zet de statusregel voor een document dat net is geopend; fresh is de tekst voor een nieuw document. */
  P.showStatus = function (doc, fresh) {
    if (D && doc.file) P.setStatus('Opgeslagen in ' + fileName(doc.file), doc.file);
    else if (!P.store.get(doc.id)) P.setStatus(fresh);
    else P.setStatus(D ? 'Nog niet als bestand opgeslagen' : 'Opgeslagen op dit apparaat');
  };

  /* ---------- Bestanden ---------- */
  P.download = function (filename, content, mime) {
    if (D) return exportToDisk(filename, content);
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

  /* De inhoud van een .pillar-bestand. */
  const payloadText = (doc) => JSON.stringify({ pillar: 1, type: doc.type, title: doc.title, data: doc.data });

  function parsePayload(text) {
    let payload;
    try {
      payload = JSON.parse(text);
    } catch (e) {
      return null;
    }
    return payload && P.APPS[payload.type] && !P.APPS[payload.type].single && payload.data != null && typeof payload.data === 'object' ? payload : null;
  }

  const payloadTitle = (payload, name) => String(payload.title || name.replace(/\.pillar$/i, '')).slice(0, 200);

  P.exportPillarFile = function (doc) {
    P.download(P.safeName(doc.title) + '.pillar', payloadText(doc), 'application/json');
  };

  /* Leest een .pillar-bestand en maakt er een nieuw document van. */
  P.importPillarFile = async function (file) {
    const payload = parsePayload(await file.text());
    if (!payload) {
      P.toast('Dit is geen geldig Pillar-bestand.');
      return null;
    }
    return P.store.create(payload.type, payloadTitle(payload, file.name), payload.data);
  };

  /* ---------- Bestanden op schijf (bureaublad-app) ----------
     Een document dat aan een .pillar-bestand gekoppeld is, wordt bij elke wijziging ook naar dat
     bestand geschreven. De sync-notitie onthoudt hoe het bestand er na de laatste keer schrijven
     uitzag, zodat Pillar merkt of het daarna buiten Pillar is veranderd. */
  let needsWrite = false; // Pillars eigen kopie is nieuwer dan het bestand
  let unsynced = false; // er is opgeslagen zonder dat het bestand al is bijgewerkt
  let writing = false;
  let queued = false;
  let writeFailed = false;
  let conflicted = false; // het bestand is buiten Pillar veranderd terwijl het hier open staat
  const CONFLICT = 'Niet opgeslagen: bestand is buiten Pillar gewijzigd';

  function getSync(id) {
    try {
      return JSON.parse(kv().getItem(SYNC_PREFIX + id));
    } catch (e) {
      return null;
    }
  }
  function setSync(id, mtime, updated) {
    try {
      kv().setItem(SYNC_PREFIX + id, JSON.stringify({ mtime, updated }));
    } catch (e) { /* zonder notitie leest Pillar het bestand de volgende keer opnieuw in */ }
  }

  function dropLink(doc) {
    D.unlink(doc.id);
    delete doc.file;
    P.store.save(doc);
  }

  /* Vergelijkt een gekoppeld document met het bestand op schijf, vlak voordat het wordt getoond. */
  function reconcile(doc) {
    const name = fileName(doc.file);
    const res = D.read(doc.id);
    if (!res || !res.ok) {
      if (!res || res.reason === 'unlinked') {
        delete doc.file;
        P.store.save(doc);
      } else if (res.reason === 'missing') {
        P.toast('“' + name + '” staat niet meer op de oude plek. Bij je volgende wijziging slaat Pillar het daar opnieuw op.', 7000);
      } else {
        P.toast('Kan “' + name + '” niet lezen: ' + res.message + '. Je ziet de versie die Pillar zelf bewaarde.', 7000);
      }
      return;
    }
    const sync = getSync(doc.id);
    if (sync && sync.mtime === res.mtime) {
      needsWrite = doc.updated > sync.updated;
      return;
    }
    /* Het bestand is buiten Pillar veranderd (of nog nooit vergeleken). */
    const payload = parsePayload(res.text);
    if (!payload || payload.type !== doc.type) {
      dropLink(doc);
      P.toast('“' + name + '” is buiten Pillar vervangen. Je ziet de versie die Pillar zelf bewaarde; kies Opslaan om die als bestand op te slaan.', 8000);
      return;
    }
    const title = payloadTitle(payload, name);
    if (title !== doc.title || JSON.stringify(payload.data) !== JSON.stringify(doc.data)) {
      if (!sync || doc.updated > sync.updated) {
        P.store.create(doc.type, doc.title + ' (niet-opgeslagen versie)', doc.data);
        P.toast('“' + name + '” is buiten Pillar gewijzigd. Je eigen laatste versie staat apart bij je recente bestanden.', 8000);
      }
      doc.title = title;
      doc.data = payload.data;
      P.store.save(doc);
    }
    setSync(doc.id, res.mtime, doc.updated);
  }

  function written(doc, res, stamp) {
    if (res && res.ok) {
      setSync(doc.id, res.mtime, stamp);
      if (doc.updated === stamp) unsynced = false;
      writeFailed = false;
      needsWrite = false;
      conflicted = false;
      P.setStatus('Opgeslagen in ' + fileName(doc.file), doc.file);
      return true;
    }
    if (res && res.reason === 'changed') {
      P.setStatus(CONFLICT, doc.file);
      if (!conflicted) {
        conflicted = true;
        resolveConflict(doc);
      }
      return false;
    }
    if (res && res.reason === 'unlinked') {
      delete doc.file;
      P.store.save(doc);
      P.setStatus('Nog niet als bestand opgeslagen');
      return false;
    }
    P.setStatus('Niet opgeslagen in bestand', doc.file);
    if (!writeFailed) {
      P.toast('Opslaan in “' + fileName(doc.file) + '” mislukt: ' + ((res && res.message) || 'onbekende fout') + '. Pillar bewaart je werk zelf en probeert het bij de volgende wijziging opnieuw.', 8000);
    }
    writeFailed = true;
    return false;
  }

  /* Het bestand is op schijf veranderd terwijl het hier open stond. Pillar overschrijft het niet
     vanzelf; de gebruiker kiest. Wie het venster wegklikt, krijgt de vraag opnieuw bij Opslaan. */
  async function resolveConflict(doc) {
    const name = fileName(doc.file);
    const sel = getSelection();
    const caret = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    const active = document.activeElement;
    const choice = await P.dialog({
      title: 'Bestand is buiten Pillar gewijzigd',
      wide: true,
      content: P.el('p', {
        text: '“' + name + '” is op schijf veranderd terwijl je eraan werkte, bijvoorbeeld door een collega of door synchronisatie. ' +
          'Jouw wijzigingen staan nog niet in het bestand. Laad je de versie van schijf, dan bewaart Pillar jouw versie apart bij je recente bestanden.',
      }),
      buttons: [
        { label: 'Versie van schijf laden', value: 'disk' },
        { label: 'Opslaan als kopie…', value: 'copy' },
        { label: 'Mijn versie opslaan', primary: true, value: 'mine' },
      ],
    });
    if (choice === 'disk') return location.reload();
    /* Het venster verscheen midden in het typen: zet de cursor terug waar die stond. */
    if (active && active.isConnected) {
      active.focus({ preventScroll: true });
      if (caret) {
        sel.removeAllRanges();
        sel.addRange(caret);
      }
    }
    if (choice === 'mine') return P.files.writeNow(doc, 'Opgeslagen in ' + name, true);
    if (choice === 'copy') return P.files.saveAs(doc);
  }

  /* Schrijft het document naar het gekoppelde bestand; nooit twee schrijfacties tegelijk. */
  function writeThrough(doc) {
    if (writing) {
      queued = true;
      return;
    }
    writing = true;
    const stamp = doc.updated;
    D.write(doc.id, payloadText(doc))
      .then((res) => written(doc, res, stamp), () => written(doc, null, stamp))
      .then(() => {
        const again = queued && doc.file && !conflicted;
        writing = false;
        queued = false;
        if (again) writeThrough(doc);
      });
  }

  /* Na elke keer automatisch opslaan. */
  function afterSave(doc, ok) {
    if (!D) return P.setStatus(ok ? 'Opgeslagen op dit apparaat' : 'Niet opgeslagen');
    if (!doc.file) return P.setStatus(ok ? 'Nog niet als bestand opgeslagen' : 'Niet opgeslagen');
    unsynced = true;
    if (conflicted) return P.setStatus(CONFLICT, doc.file);
    P.setStatus('Opslaan…', doc.file);
    writeThrough(doc);
  }

  /* Bij het sluiten van de pagina is er geen tijd om op een antwoord te wachten: schrijf direct. */
  function finalWrite(doc) {
    if (!D || !doc.file || !(unsynced || writing || queued)) return;
    const res = D.writeSync(doc.id, payloadText(doc));
    if (res && res.ok) {
      setSync(doc.id, res.mtime, doc.updated);
      unsynced = false;
    }
  }

  async function exportToDisk(filename, content) {
    const data = content instanceof Blob ? new Uint8Array(await content.arrayBuffer()) : String(content);
    report(await D.exportFile(filename, data));
  }
  function report(res) {
    if (!res) return;
    P.toast(res.error ? 'Opslaan mislukt: ' + res.error + '.' : 'Opgeslagen als ' + res.name, res.error ? 7000 : 0);
  }

  P.files = {
    /* Openen…: in de browser via een bestandskiezer, in de bureaublad-app rechtstreeks van schijf.
       Een Pillar-bestand gaat open zoals het is; elk ander bestand (Word, Excel, tekst, …) wordt een
       nieuw Pillar-document. Met into komt de inhoud in die app terecht, wat voor bestand het ook is. */
    async open(into) {
      if (D) {
        const f = await D.open(into ? 'Importeren' : '');
        if (f) P.files.openFromDisk(f, into);
        return;
      }
      const f = await P.pickFile('');
      if (f) P.files.openPicked(f, into);
    },

    /* Een bestand uit de bestandskiezer van de browser, of een bestand dat op de pagina is losgelaten. */
    async openPicked(file, into) {
      if (/\.pillar$/i.test(file.name) && !into) {
        const d = await P.importPillarFile(file);
        if (d) location.href = P.urlFor(d);
        return;
      }
      P.files.convertAndOpen(file, into);
    },

    /* Zet een bestand om naar een nieuw document en opent dat. file is een File of { name, bytes }. */
    async convertAndOpen(file, into, onFail) {
      P.toast('“' + fileName(file.name) + '” wordt geopend…', 20000);
      let doc = null;
      try {
        const F = await P.withFormats();
        const payload = /\.pillar$/i.test(file.name) ? parsePayload(file.text != null ? file.text : await file.text()) : null;
        if (payload) doc = P.store.create(into, payloadTitle(payload, fileName(file.name)), F.dataFor({ type: payload.type, data: payload.data, title: payload.title }, into));
        else doc = await F.importFile(file, into);
      } catch (e) {
        P.toast('Kan “' + fileName(file.name) + '” niet openen: ' + ((e && e.message) || 'onbekende fout') + '.', 8000);
      }
      if (doc && doc.handled) return;
      if (doc) location.href = P.urlFor(doc);
      else if (onFail) onFail();
    },

    /* Opent een bestand dat het hoofdproces heeft ingelezen. Geeft true als de pagina wisselt. */
    openFromDisk(f, into, onFail) {
      if (!f.ok) {
        P.toast('Kan “' + f.name + '” niet openen: ' + f.message + '.', 7000);
        return false;
      }
      if (f.foreign) {
        P.files.convertAndOpen({ name: f.name, bytes: f.bytes, path: f.path }, into, onFail);
        return true;
      }
      const payload = parsePayload(f.text);
      if (!payload) {
        P.toast('“' + f.name + '” is geen geldig Pillar-bestand.', 6000);
        return false;
      }
      if (into && payload.type !== into) {
        P.files.convertAndOpen({ name: f.name, text: f.text }, into, onFail);
        return true;
      }
      /* Staat dit bestand al in de lijst, dan gaat hetzelfde document open; openDoc haalt de versie van schijf erbij. */
      let doc = f.docId ? P.store.get(f.docId) : null;
      if (doc && doc.type !== payload.type) {
        delete doc.file;
        P.store.save(doc);
        doc = null;
      }
      if (!doc) {
        doc = P.store.create(payload.type, payloadTitle(payload, f.name), payload.data);
        if (!doc) return false;
        if (D.adopt(f.path, doc.id)) {
          doc.file = f.path;
          P.store.save(doc);
          setSync(doc.id, f.mtime, doc.updated);
        }
      }
      location.href = P.urlFor(doc);
      return true;
    },

    /* Het bestand waarmee de app is gestart (dubbelklik in de Verkenner), als dat er is. */
    openPending() {
      const f = D && D.takePending();
      if (!f) return false;
      /* Mislukt het omzetten, dan komt de startpagina alsnog in beeld, met de melding erbij. */
      const failed = () => {
        const n = document.querySelector('.toast');
        if (n && n.textContent) P.flash(n.textContent);
        location.replace('index.html');
      };
      return P.files.openFromDisk(f, null, failed);
    },

    /* Opslaan als…: de gebruiker kiest een plek; daarna hoort het document bij dat bestand. */
    async saveAs(doc) {
      const picked = await D.pickSave(doc.id, P.safeName(doc.title) + '.pillar');
      if (!picked) return false;
      const base = picked.name.replace(/\.pillar$/i, '').slice(0, 120);
      if (base && base !== P.safeName(doc.title)) {
        doc.title = base;
        if (P.refreshTitle) P.refreshTitle();
      }
      doc.file = picked.path;
      P.store.save(doc);
      return P.files.writeNow(doc, 'Opgeslagen als ' + picked.name);
    },

    async writeNow(doc, message, force) {
      const stamp = doc.updated;
      const res = await D.write(doc.id, payloadText(doc), force).catch(() => null);
      const ok = written(doc, res, stamp);
      if (ok) P.toast(message);
      return ok;
    },

    /* Opslaan (Ctrl+S). Roep eerst de flush van de app aan, zodat doc.data actueel is. */
    save(doc, as) {
      if (!D) return P.toast('Opgeslagen op dit apparaat');
      if (as || !doc.file) return P.files.saveAs(doc);
      if (conflicted) return resolveConflict(doc);
      return P.files.writeNow(doc, 'Opgeslagen in ' + fileName(doc.file));
    },

    async exportPdf(doc) {
      report(await D.exportPdf(P.safeName(doc.title) + '.pdf'));
    },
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
  P.toast = function (msg, ms) {
    let n = document.querySelector('.toast');
    if (!n) {
      n = P.el('div', { class: 'toast', role: 'status' });
      document.body.append(n);
    }
    n.textContent = msg;
    requestAnimationFrame(() => n.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => n.classList.remove('show'), ms || 3200);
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
          class: 'btn' + (b.primary ? ' primary' : '') + (b.danger ? ' danger' : '') + (b.left ? ' left' : ''),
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
    P.refreshTitle = () => {
      title.value = opts.doc.title;
      setTitle();
    };
    title.addEventListener('change', () => {
      opts.doc.title = title.value.trim() || 'Naamloos';
      title.value = opts.doc.title;
      setTitle();
      opts.onTitle && opts.onTitle();
    });
    title.addEventListener('keydown', (e) => e.key === 'Enter' && title.blur());
    const menus = P.el('nav', { class: 'ab-menus' });
    (opts.menus || []).forEach((m, i) => {
      const b = P.el('button', { type: 'button', class: 'ab-menu-btn', text: m.label });
      P.attachMenu(b, i === 0 && opts.file ? () => withExtras(typeof m.items === 'function' ? m.items() : m.items) : m.items);
      menus.append(b);
    });
    const actions = P.el('div', { class: 'ab-actions' });
    const buttons = (opts.actions || []).slice();
    if (D && opts.file) buttons.unshift({ label: 'Opslaan', icon: 'save', title: 'Opslaan als bestand op je pc (Ctrl+S)', onClick: () => opts.file.save(false) });
    for (const a of buttons) {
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
    /* Een melding die de vorige pagina heeft klaargezet, bijvoorbeeld na het importeren van een bestand. */
    setTimeout(P.showFlash, 0);
    return { titleInput: title };
  };

  /* Standaard Bestand-menu-onderdelen die elke app deelt. flush brengt doc.data op de laatste stand.
     De onderdelen die alleen in de bureaublad-app bestaan zijn in de browser leeg; het menu slaat die over. */
  P.fileMenuCommon = function (doc, flush) {
    const newDoc = () => (location.href = P.APPS[doc.type].page);
    const save = (as) => {
      flush();
      return P.files.save(doc, as);
    };
    if (D) {
      document.addEventListener('keydown', (e) => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || document.querySelector('dialog[open]')) return;
        const k = e.key.toLowerCase();
        if (k !== 'o' && k !== 'n' && k !== 'p') return;
        e.preventDefault();
        if (k === 'o') P.files.open();
        else if (k === 'n') newDoc();
        else window.print();
      });
    }
    const withDoc = (fn) => () => {
      flush();
      P.withFormats().then((F) => F[fn](doc, flush), () => P.toast('De omzetters konden niet worden geladen.'));
    };
    common = {
      save,
      newDoc: { label: 'Nieuw', icon: 'file', kbd: D && 'Ctrl+N', action: newDoc },
      openPillar: { label: 'Openen…', icon: 'folder', kbd: D && 'Ctrl+O', action: () => P.files.open() },
      /* Deze drie zet mountAppBar zelf in het Bestand-menu van elke app. */
      importAny: { label: 'Importeren uit ander bestand…', icon: 'upload', action: () => P.files.open(doc.type) },
      exportAs: { label: 'Exporteren als ander bestandstype…', icon: 'download', action: withDoc('exportDialog') },
      openIn: { label: 'Openen in andere app…', icon: 'grid', action: withDoc('openInDialog') },
      savePillar: D
        ? { label: 'Opslaan', icon: 'save', kbd: 'Ctrl+S', action: () => save(false) }
        : {
          label: 'Downloaden als Pillar-bestand (.pillar)', icon: 'download',
          action: () => {
            flush();
            P.exportPillarFile(doc);
          },
        },
      saveAs: D && { label: 'Opslaan als…', icon: 'save', kbd: 'Ctrl+Shift+S', action: () => save(true) },
      pdf: D && {
        label: 'Exporteren als pdf…', icon: 'download',
        action: () => {
          flush();
          P.files.exportPdf(doc);
        },
      },
      get reveal() {
        return D && doc.file ? { label: 'Bestand in map tonen', icon: 'folder', action: () => D.reveal(doc.id) } : null;
      },
      toHub: { label: 'Alle bestanden', icon: 'grid', action: () => (location.href = 'index.html') },
    };
    return common;
  };

  /* Voegt Importeren, Exporteren als en Openen in andere app toe aan het Bestand-menu van een app. */
  let common = null;
  function withExtras(items) {
    const out = items.filter((it) => it != null && it !== false);
    if (!common || out.includes(common.importAny)) return out;
    const after = (refs, item) => {
      const at = Math.max(...refs.map((r) => out.indexOf(r)));
      if (at >= 0) out.splice(at + 1, 0, item);
      return at >= 0;
    };
    after([common.openPillar, common.newDoc], common.importAny);
    after([common.pdf, common.saveAs, common.savePillar].filter(Boolean), common.exportAs);
    const hub = out.indexOf(common.toHub);
    if (hub >= 0) out.splice(hub > 0 && out[hub - 1] === '-' ? hub - 1 : hub, 0, '-', common.openIn);
    else out.push('-', common.openIn);
    return out;
  }
})();
