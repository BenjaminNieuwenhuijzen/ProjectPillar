/* Pillar — bestandsformaten: elk bestand in elke app.
   Elk formaat meldt zich aan met P.formats.register({...}). Dit bestand wordt pas geladen als het nodig is
   (bij Openen, Importeren, Exporteren of "Openen in andere app") en haalt dan zelf de omzetters erbij.

   Een formaat:
     id      korte naam, bijv. 'docx'
     ext     extensies zonder punt, de eerste is de extensie bij exporteren
     name    naam voor de gebruiker, bijv. 'Word-document'
     app     de app waarvan read() en write() het datamodel gebruiken ('write', 'sheets', …),
             of null als het formaat met de neutrale vorm werkt ({ title, html, tables }, zie neutral.js)
     open    bij app: null — in welke app zo'n bestand vanaf de startpagina opent
     binary  true: read() krijgt een Uint8Array; anders een tekst
     mime    voor de download in de browser
     read(invoer, { name })  → data (bij app) of { html, tables, title } (bij app: null)
     write(data, { title })  → Uint8Array of tekst; data is doc.data (bij app) of de neutrale vorm
     sniff(bytes, ext)       → true als de inhoud bij dit formaat hoort (optioneel)
     read mag info.title (titel uit het bestand) en info.notes (lijst zinnen over wat verviel) zetten
     handle({ name, bytes, path })  in plaats van read: het formaat opent het bestand zelf (optioneel) */
(function () {
  'use strict';
  const P = window.Pillar;
  const el = P.el;
  const list = [];
  const byId = new Map();
  const byExt = new Map();

  /* Alles wat de omzetters nodig hebben, in laadvolgorde. Wat al op de pagina staat, wordt overgeslagen. */
  const FILES = [
    'js/zip.js', 'js/xml.js',
    /* Rekenmodules waar de omzetters op steunen. */
    'js/formula.js', 'js/calendar.js', 'js/table.js', 'js/geometry.js', 'js/schedule.js', 'js/survey.js',
    'js/chart.js', 'js/sheetops.js', 'js/pages.js', 'js/deck.js',
    /* Per app: van en naar de neutrale vorm. */
    'js/neutral-write.js', 'js/neutral-sheets.js', 'js/neutral-slides.js', 'js/neutral-notes.js', 'js/neutral-agenda.js',
    'js/neutral-base.js', 'js/neutral-draw.js', 'js/neutral-project.js', 'js/neutral-forms.js',
    /* Bestandsformaten. */
    'js/fmt-docx.js', 'js/fmt-odt.js', 'js/fmt-xlsx.js', 'js/fmt-ods.js', 'js/fmt-pptx.js', 'js/fmt-odp.js',
    'js/fmt-text.js', 'js/fmt-md.js', 'js/fmt-image.js', 'js/fmt-rtf.js', 'js/fmt-agenda.js', 'js/fmt-project.js', 'js/fmt-forms.js', 'js/fmt-mail.js',
    /* Als laatste: het vangnet voor oude Office-bestanden, dat elk overig OLE-bestand opeist. */
    'js/ole.js', 'js/fmt-legacy.js',
  ];

  function register(fmt) {
    if (!fmt || !fmt.id || byId.has(fmt.id)) return;
    list.push(fmt);
    byId.set(fmt.id, fmt);
    for (const e of fmt.ext || []) if (!byExt.has(e)) byExt.set(e, fmt);
  }

  const extOf = (name) => {
    const m = /\.([a-z0-9]+)$/i.exec(String(name || ''));
    return m ? m[1].toLowerCase() : '';
  };
  const baseName = (name) => String(name || '').replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]+$/i, '').slice(0, 120) || 'Naamloos';

  /* Tekstbestanden: UTF-8 of UTF-16 met BOM, anders UTF-8 als dat klopt, en als laatste Windows-1252
     (waarin oudere programma's CSV en tekst bewaren). */
  function decodeText(bytes) {
    const b = bytes;
    if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2));
    if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2));
    if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return new TextDecoder('utf-8').decode(b.subarray(3));
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(b);
    } catch (e) {
      return new TextDecoder('windows-1252').decode(b);
    }
  }

  const startsWith = (b, sig) => sig.every((v, i) => b[i] === v);

  /* Kiest het formaat: eerst op inhoud (een .doc kan ook RTF of HTML zijn), dan op extensie. */
  function detect(name, bytes) {
    const ext = extOf(name);
    for (const f of list) {
      try {
        if (f.sniff && f.sniff(bytes, ext)) return f;
      } catch (e) { /* een omzetter die de inhoud niet kan beoordelen, doet niet mee */ }
    }
    return byExt.get(ext) || null;
  }

  /* Leest een bestand in. Geeft { fmt, title, type, data } of { fmt, title, neutral, open }. */
  async function read(name, bytes) {
    const ext = extOf(name);
    if (ext === 'pdf' || startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) {
      throw new Error('een pdf is een afgedrukt document en kan niet worden bewerkt. Pillar kan wel naar pdf exporteren');
    }
    const fmt = detect(name, bytes);
    if (!fmt || !fmt.read) throw new Error(ext ? 'bestanden van het type .' + ext + ' kan Pillar niet lezen' : 'dit bestandstype kan Pillar niet lezen');
    const title = baseName(name);
    /* Een omzetter mag info.title aanpassen als het bestand zelf een betere titel bevat. */
    const info = { name, title };
    const res = await fmt.read(fmt.binary ? bytes : decodeText(bytes), info);
    if (!res) throw new Error('het bestand is leeg of beschadigd');
    /* info.notes: zinnen over wat bij het inlezen is vervallen of aangepast; de gebruiker krijgt ze te zien. */
    const notes = Array.isArray(info.notes) ? info.notes.filter((n) => typeof n === 'string' && n).slice(0, 4) : [];
    if (fmt.app) return { fmt, notes, title: String(info.title || title).slice(0, 120), type: fmt.app, data: res };
    return { fmt, notes, title: res.title || title, neutral: P.neutral.complete(res, title), open: res.open || fmt.open || 'write' };
  }

  /* Brengt wat read() gaf naar het datamodel van één app. */
  function dataFor(result, type) {
    if (result.type === type) return result.data;
    const n = result.neutral || P.neutral.to(result.type, result.data, result.title);
    n.title = result.title;
    return P.neutral.from(type, n);
  }

  async function bytesOf(file) {
    if (file.bytes) return file.bytes instanceof Uint8Array ? file.bytes : new Uint8Array(file.bytes);
    return new Uint8Array(await file.arrayBuffer());
  }

  /* Maakt van een bestand (File uit de browser of { name, bytes } van schijf) een nieuw document.
     Zonder type komt het in de app die bij het formaat hoort. Geeft het document, of null na een melding. */
  async function importFile(file, type) {
    try {
      const bytes = await bytesOf(file);
      /* Sommige bestanden horen bij een app zonder documenten (een e-mailbericht bij Mail) of bij een
         bestaand document (een antwoord bij een formulier): het formaat handelt die zelf af. */
      const fmt = detect(file.name, bytes);
      if (fmt && fmt.handle && !type) {
        await fmt.handle({ name: String(file.name).replace(/^.*[\\/]/, ''), bytes, path: file.path || null });
        return { handled: true };
      }
      const result = await read(file.name, bytes);
      const target = type || result.type || result.open;
      if (!P.APPS[target] || P.APPS[target].single) throw new Error('dit bestand hoort niet bij een app met documenten');
      const data = dataFor(result, target);
      /* Na het importeren wisselt de pagina; de melding verschijnt in het nieuwe document. */
      if (result.notes.length) {
        const text = result.notes.map((n) => n.charAt(0).toUpperCase() + n.slice(1).replace(/\.$/, '')).join('. ');
        P.flash('Geïmporteerd uit “' + String(file.name).replace(/^.*[\\/]/, '') + '”. ' + text + '.');
      }
      return P.store.create(target, result.title, data);
    } catch (e) {
      P.toast('Kan “' + String(file.name).replace(/^.*[\\/]/, '') + '” niet openen: ' + ((e && e.message) || 'onbekende fout') + '.', 8000);
      return null;
    }
  }

  /* Zet een document om naar een andere app en geeft het nieuwe document. */
  function convert(doc, type) {
    const n = P.neutral.to(doc.type, doc.data, doc.title);
    n.title = doc.title;
    return P.store.create(type, doc.title, P.neutral.from(type, n));
  }

  /* Schrijft een document in een ander formaat. Geeft { name, content } (Blob). */
  async function exportDoc(doc, id) {
    const fmt = byId.get(id);
    if (!fmt || !fmt.write) throw new Error('naar dit formaat kan Pillar niet schrijven');
    let data;
    if (fmt.app === doc.type) data = doc.data;
    else {
      const n = P.neutral.to(doc.type, doc.data, doc.title);
      n.title = doc.title;
      data = fmt.app ? P.neutral.from(fmt.app, n) : n;
    }
    const out = await fmt.write(data, { title: doc.title });
    const content = out instanceof Blob ? out : new Blob([out], { type: fmt.mime || (typeof out === 'string' ? 'text/plain;charset=utf-8' : 'application/octet-stream') });
    return { name: P.safeName(doc.title) + '.' + fmt.ext[0], content };
  }

  /* ---------- Wat de gebruiker ziet ---------- */
  const readable = () => list.filter((f) => f.read);
  const accept = () => ['.pillar', ...new Set(readable().flatMap((f) => f.ext.map((e) => '.' + e)))].join(',');

  const GROUPS = [
    ['write', 'Documenten'], ['sheets', 'Spreadsheets'], ['slides', 'Presentaties'], ['text', 'Tekst en web'],
    ['data', 'Gegevens'], ['agenda', 'Agenda en contacten'], ['project', 'Planning'], ['image', 'Afbeeldingen'], ['other', 'Overig'],
  ];
  const groupOf = (f) => f.group || f.app || 'other';

  /* Venster met alle formaten waarnaar dit document kan worden geëxporteerd. */
  async function exportDialog(doc, flush) {
    const writable = list.filter((f) => f.write && (!f.only || f.only.includes(doc.type)));
    const body = el('div', { class: 'fmt-list' });
    let chosen = null;
    let dlgBtn = null;
    for (const [key, label] of GROUPS) {
      const fs = writable.filter((f) => groupOf(f) === key);
      if (!fs.length) continue;
      body.append(el('div', { class: 'fmt-head', text: label }));
      const row = el('div', { class: 'fmt-row' });
      for (const f of fs) {
        row.append(el('button', {
          type: 'button', class: 'fmt-item', 'data-id': f.id,
          onclick: (e) => {
            chosen = f.id;
            body.querySelectorAll('.fmt-item').forEach((b) => b.classList.toggle('on', b === e.currentTarget));
            if (dlgBtn) dlgBtn.disabled = false;
          },
        }, el('strong', { text: '.' + f.ext[0] }), el('span', { text: f.name })));
      }
      body.append(row);
    }
    const p = P.dialog({
      title: 'Exporteren als…',
      wide: true,
      content: el('div', null,
        el('p', { text: 'Kies het bestandstype. Pillar zet “' + doc.title + '” om; opmaak die het gekozen type niet kent, valt weg. Het Pillar-bestand zelf verandert niet.' }),
        body),
      buttons: [{ label: 'Annuleren', value: null }, { label: 'Exporteren', primary: true, value: () => chosen }],
    });
    dlgBtn = document.querySelector('dialog[open] .dlg-foot .btn.primary');
    if (dlgBtn) dlgBtn.disabled = true;
    const id = await p;
    if (!id) return;
    if (flush) flush();
    try {
      const out = await exportDoc(doc, id);
      P.download(out.name, out.content);
    } catch (e) {
      P.toast('Exporteren mislukt: ' + ((e && e.message) || 'onbekende fout') + '.', 7000);
    }
  }

  /* Venster om dit document in een andere app verder te bewerken (als nieuw document). */
  async function openInDialog(doc, flush) {
    const body = el('div', { class: 'fmt-row apps' });
    let chosen = null;
    for (const type of Object.keys(P.APPS)) {
      const app = P.APPS[type];
      if (app.single || type === doc.type || !P.neutral.has(type)) continue;
      body.append(el('button', {
        type: 'button', class: 'fmt-item app', style: '--app:' + app.color,
        onclick: (e) => {
          chosen = type;
          body.querySelectorAll('.fmt-item').forEach((b) => b.classList.toggle('on', b === e.currentTarget));
          const ok = document.querySelector('dialog[open] .dlg-foot .btn.primary');
          if (ok) ok.disabled = false;
        },
      }, el('span', { class: 'fmt-app-ico', html: P.icon(app.icon) }), el('strong', { text: 'Pillar ' + app.name }), el('span', { text: app.kind })));
    }
    const p = P.dialog({
      title: 'Openen in andere app',
      wide: true,
      content: el('div', null,
        el('p', { text: 'Pillar maakt van “' + doc.title + '” een nieuw bestand voor de gekozen app. Dit bestand blijft zoals het is.' }),
        body),
      buttons: [{ label: 'Annuleren', value: null }, { label: 'Openen', primary: true, value: () => chosen }],
    });
    const ok = document.querySelector('dialog[open] .dlg-foot .btn.primary');
    if (ok) ok.disabled = true;
    const type = await p;
    if (!type) return;
    if (flush) flush();
    try {
      const made = convert(doc, type);
      if (made) location.href = P.urlFor(made);
    } catch (e) {
      P.toast('Omzetten mislukt: ' + ((e && e.message) || 'onbekende fout') + '.', 7000);
    }
  }

  let loading = null;
  P.formats = {
    register, list: () => list.slice(), get: (id) => byId.get(id) || null, byExt: (ext) => byExt.get(ext) || null,
    FILES, extOf, baseName, decodeText, detect, read, dataFor, importFile, convert, exportDoc, accept, exportDialog, openInDialog,
    /* Laadt de omzetters; daarna zijn alle formaten aangemeld. */
    ready() {
      /* Ontbreekt er een omzetter, dan werken de andere gewoon door. */
      if (!loading) {
        loading = FILES.reduce((p, src) => p.then(() => P.loadScript(src).catch((e) => console.warn(e.message))), Promise.resolve());
      }
      return loading;
    },
  };
})();
