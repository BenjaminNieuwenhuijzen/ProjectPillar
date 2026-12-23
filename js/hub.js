/* Pillar — startpagina: apps, sjablonen en recente bestanden */
(function () {
  'use strict';
  const P = Pillar;
  const el = P.el;
  const D = P.desktop;

  /* De bureaublad-app is gestart met een bestand uit de Verkenner: sla de startpagina over. */
  if (P.files.openPending()) {
    document.body.style.visibility = 'hidden';
    return;
  }
  if (D) {
    /* In de Windows-app zelf heeft de koppeling naar de installer geen zin. */
    const win = document.getElementById('btn-windows');
    if (win) win.remove();
    document.title = 'Pillar';
    document.querySelector('.badge').textContent = 'Windows-app · V2';
    document.querySelector('.hero p').textContent =
      'Schrijf, reken, presenteer, plan, mail en teken op je eigen pc, zonder account. Open je bestanden van Word, Excel en PowerPoint, of kies Opslaan om een Pillar-bestand op je schijf te zetten; daarna bewaart Pillar elke wijziging vanzelf in dat bestand.';
    document.querySelector('.hub-foot span').textContent =
      'Pillar V2. Bestanden die je nog niet hebt opgeslagen, bewaart Pillar zelf op deze pc tot je ze verwijdert.';
  }

  /* De eerste drie zijn de grote zuilen; de rest staat compact op de tweede rij. */
  const APPS = [
    {
      type: 'write', kind: 'Documenten',
      desc: 'Brieven en verslagen met pagina’s, kop- en voetteksten, een inhoudsopgave en opmerkingen. Opent en bewaart Word-bestanden.',
      newLabel: 'Nieuw document',
      templates: [['brief', 'Brief'], ['notulen', 'Notulen'], ['verslag', 'Verslag']],
    },
    {
      type: 'sheets', kind: 'Spreadsheets',
      desc: 'Rekenbladen met formules, grafieken, filters en voorwaardelijke opmaak. Opent en bewaart Excel-bestanden.',
      newLabel: 'Nieuwe spreadsheet',
      templates: [['begroting', 'Begroting'], ['urenstaat', 'Urenstaat'], ['factuur', 'Factuur']],
    },
    {
      type: 'slides', kind: 'Presentaties',
      desc: 'Dia’s met thema’s, tabellen, grafieken, overgangen en een sprekersweergave. Opent en bewaart PowerPoint-bestanden.',
      newLabel: 'Nieuwe presentatie',
      templates: [['pitch', 'Pitch'], ['update', 'Projectupdate']],
    },
    {
      type: 'notes', kind: 'Notitieblokken', small: true,
      desc: 'Notities in secties en pagina’s, met afvinklijsten en zoeken.',
      newLabel: 'Nieuw notitieblok',
      templates: [['vergaderingen', 'Vergaderingen'], ['project', 'Project']],
    },
    {
      type: 'agenda', kind: 'Agenda, taken en contacten', small: true,
      desc: 'Afspraken per maand of week, herhalingen, een takenlijst en een adresboek.',
      newLabel: 'Nieuwe agenda',
      templates: [['feestdagen', 'Met feestdagen'], ['werkweek', 'Werkweek']],
    },
    {
      type: 'base', kind: 'Databases', small: true,
      desc: 'Tabellen met getypeerde velden, filters, sorteren en verwijzingen tussen tabellen.',
      newLabel: 'Nieuwe database',
      templates: [['klanten', 'Klanten en orders'], ['inventaris', 'Inventaris']],
    },
    {
      type: 'draw', kind: 'Diagrammen en posters', small: true,
      desc: 'Stroomschema’s en posters met vormen, verbindingslijnen, tekst en afbeeldingen.',
      newLabel: 'Nieuwe tekening',
      templates: [['stroomschema', 'Stroomschema'], ['organogram', 'Organogram'], ['poster', 'Poster']],
    },
    {
      type: 'project', kind: 'Planning', small: true,
      desc: 'Projecten met taken, afhankelijkheden, mijlpalen en een Gantt-diagram.',
      newLabel: 'Nieuw project',
      templates: [['verhuizing', 'Verhuizing'], ['lancering', 'Productlancering'], ['verbouwing', 'Verbouwing']],
    },
    {
      type: 'forms', kind: 'Formulieren en enquêtes', small: true,
      desc: 'Formulieren maken, laten invullen en de antwoorden in één overzicht bekijken.',
      newLabel: 'Nieuw formulier',
      templates: [['aanmelding', 'Aanmelding'], ['tevredenheid', 'Tevredenheid'], ['quiz', 'Quiz']],
    },
    {
      type: 'mail', kind: 'E-mail', small: true,
      desc: 'Je e-mail lezen, schrijven en ordenen, met je eigen account via IMAP en SMTP.',
      newLabel: 'Mail openen',
      templates: [],
    },
  ];
  const COUNT = ['Eén zuil', 'Twee zuilen', 'Drie zuilen', 'Vier zuilen', 'Vijf zuilen', 'Zes zuilen', 'Zeven zuilen', 'Acht zuilen', 'Negen zuilen', 'Tien zuilen', 'Elf zuilen', 'Twaalf zuilen'];
  document.getElementById('hero-count').textContent = (COUNT[APPS.length - 1] || APPS.length + ' zuilen') + '.';

  document.getElementById('brand-mark').innerHTML = P.logo();
  P.hydrateIcons();

  /* ---------- De drie zuilen ---------- */
  const pillars = document.getElementById('pillars');
  const more = document.getElementById('pillars-more');
  for (const a of APPS) {
    const app = P.APPS[a.type];
    (a.small ? more : pillars).append(
      el('article', { class: 'pillar', 'data-type': a.type, style: '--app:' + app.color },
        el('div', { class: 'pillar-cap' }),
        el('div', { class: 'pillar-shaft' },
          el('div', { class: 'pillar-icon', html: P.icon(app.icon) }),
          el('h2', null, el('small', { text: a.kind }), 'Pillar ' + app.name),
          el('p', { text: a.desc }),
          el('a', { class: 'btn primary', href: app.page, html: P.icon(app.single ? app.icon : 'plus') }, a.newLabel),
          a.templates.length ? el('div', { class: 'tpl-head', text: 'Of begin met een sjabloon' }) : null,
          a.templates.length
            ? el('div', { class: 'tpl-list' },
              a.templates.map(([key, label]) => el('a', { class: 'tpl', href: app.page + '?template=' + key, text: label })))
            : null
        ),
        el('div', { class: 'pillar-base' })
      )
    );
  }

  /* ---------- Recente bestanden ---------- */
  const list = document.getElementById('doc-list');
  const filters = document.getElementById('filters');
  const search = document.getElementById('q');
  let filter = 'all';

  for (const [key, label] of [['all', 'Alles'], ...APPS.filter((a) => !P.APPS[a.type].single).map((a) => [a.type, P.APPS[a.type].name])]) {
    filters.append(
      el('button', {
        type: 'button', class: 'chip' + (key === 'all' ? ' on' : ''), text: label, 'data-key': key, 'aria-pressed': String(key === 'all'),
        onclick: () => {
          filter = key;
          filters.querySelectorAll('.chip').forEach((c) => {
            c.classList.toggle('on', c.dataset.key === key);
            c.setAttribute('aria-pressed', String(c.dataset.key === key));
          });
          render();
        },
      })
    );
  }
  search.addEventListener('input', render);

  function render() {
    const q = search.value.trim().toLowerCase();
    const all = P.store.index();
    const docs = all
      .filter((d) => P.APPS[d.type] && (filter === 'all' || d.type === filter) && (!q || d.title.toLowerCase().includes(q)))
      .sort((a, b) => b.updated - a.updated);
    list.textContent = '';
    if (!docs.length) {
      list.append(
        el('div', { class: 'empty' },
          el('strong', { text: all.length ? 'Geen bestanden gevonden' : 'Nog geen bestanden' }),
          all.length ? 'Pas je zoekopdracht of filter aan.' : 'Kies hierboven een app of sjabloon om te beginnen.'
        )
      );
      return;
    }
    for (const d of docs) {
      const app = P.APPS[d.type];
      const more = el('button', { type: 'button', class: 'doc-more', title: 'Meer acties', 'aria-label': 'Meer acties voor ' + d.title, html: P.icon('more') });
      more.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const r = more.getBoundingClientRect();
        P.showMenu(actions(d), r.left, r.bottom + 4, more);
      });
      list.append(
        el('a', { class: 'doc-row', href: P.urlFor(d) },
          el('span', { class: 'doc-badge', style: { background: app.color }, html: P.icon(app.icon) }),
          el('span', { class: 'doc-main' },
            el('div', { class: 'doc-name', text: d.title }),
            el('div', { class: 'doc-kind', title: d.file || null, text: app.kind + ' · Pillar ' + app.name + where(d) })
          ),
          el('span', { class: 'doc-time', text: 'Bewerkt ' + P.timeAgo(d.updated) }),
          more
        )
      );
    }
  }

  /* In de bureaublad-app: waar het bestand op schijf staat. */
  function where(d) {
    if (!D) return '';
    return ' · ' + (d.file || 'nog niet als bestand opgeslagen');
  }

  function actions(d) {
    return [
      { label: 'Openen', icon: 'file', action: () => (location.href = P.urlFor(d)) },
      {
        label: 'Naam wijzigen', icon: 'edit',
        action: async () => {
          const name = await P.prompt({ title: 'Naam wijzigen', label: 'Bestandsnaam', value: d.title, okLabel: 'Opslaan' });
          if (name == null || !name.trim()) return;
          const doc = P.store.get(d.id);
          if (!doc) return;
          doc.title = name.trim().slice(0, 120);
          P.store.save(doc);
          render();
        },
      },
      {
        label: 'Kopie maken', icon: 'copy',
        action: () => {
          P.store.duplicate(d.id);
          render();
        },
      },
      D
        ? {
          label: d.file ? 'Opslaan als…' : 'Opslaan als bestand…', icon: 'save',
          action: async () => {
            const doc = P.store.get(d.id);
            if (doc && (await P.files.saveAs(doc))) render();
          },
        }
        : {
          label: 'Downloaden (.pillar)', icon: 'download',
          action: () => {
            const doc = P.store.get(d.id);
            if (doc) P.exportPillarFile(doc);
          },
        },
      D && d.file ? { label: 'Bestand in map tonen', icon: 'folder', action: () => D.reveal(d.id) } : null,
      '-',
      {
        label: 'Verwijderen', icon: 'trash', danger: true,
        action: async () => {
          const ok = await P.confirm({
            title: 'Bestand verwijderen?',
            text: !D
              ? '“' + d.title + '” wordt definitief uit deze browser verwijderd.'
              : d.file
                ? '“' + d.title + '” verdwijnt uit de lijst van Pillar. Het bestand op je schijf blijft staan.'
                : '“' + d.title + '” is nog niet als bestand opgeslagen en wordt definitief verwijderd.',
            okLabel: 'Verwijderen', danger: true,
          });
          if (!ok) return;
          P.store.remove(d.id);
          render();
          P.toast('Bestand verwijderd');
        },
      },
    ];
  }

  document.getElementById('btn-open').addEventListener('click', () => P.files.open());

  /* Een bestand op de startpagina loslaten opent het, wat voor bestand het ook is. */
  let dragDepth = 0;
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    dragDepth++;
    document.body.classList.add('dropping');
  });
  window.addEventListener('dragleave', (e) => {
    if (!hasFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) document.body.classList.remove('dropping');
  });
  window.addEventListener('dragover', (e) => hasFiles(e) && e.preventDefault());
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    document.body.classList.remove('dropping');
    const file = e.dataTransfer.files[0];
    if (file) P.files.openPicked(file);
  });
  P.showFlash();
  if (D) {
    D.onLibraryChanged(render);
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'o' && !document.querySelector('dialog[open]')) {
        e.preventDefault();
        P.files.open();
      }
    });
  }

  window.addEventListener('pageshow', render);
  window.addEventListener('storage', render);
  render();
})();
