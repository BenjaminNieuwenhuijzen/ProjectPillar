/* Pillar — antwoordbestanden van Pillar Forms (.pillarantwoord).
   Wie zo'n bestand opent (dubbelklik in de Verkenner, Openen… of loslaten op de startpagina) krijgt het
   formulier te zien waar het antwoord bij hoort, met het antwoord erbij gezet. */
(function () {
  'use strict';
  const P = window.Pillar;
  const S = window.PillarSurvey;
  if (!P || !P.formats || !S) return;

  const dec = new TextDecoder('utf-8');

  function handle(file) {
    const text = dec.decode(file.bytes);
    let info = null;
    try {
      info = JSON.parse(text);
    } catch (e) { /* een antwoord uit een e-mail is geen JSON; extractResponses haalt het eruit */ }
    const found = S.extractResponses(text);
    if (!found || !found.length) throw new Error('dit is geen geldig antwoordbestand van Pillar Forms');
    const formId = (info && info.form) || found[0].form;
    const entry = P.store.index().filter((d) => d.type === 'forms').map((d) => P.store.get(d.id)).find((d) => d && d.data && d.data.id === formId);
    if (!entry) {
      const title = (info && info.formTitle) || found[0].formTitle;
      throw new Error('het formulier' + (title ? ' “' + title + '”' : '') + ' waar dit antwoord bij hoort, staat niet op dit apparaat. Open eerst het formulier in Pillar Forms');
    }
    entry.data = S.normalize(entry.data);
    const res = S.merge(entry.data, found, 'bestand');
    P.store.save(entry);
    const added = res && typeof res.added === 'number' ? res.added : null;
    P.flash(added === 0 ? 'Dit antwoord stond al bij “' + entry.title + '”.' : 'Antwoord toegevoegd aan “' + entry.title + '”.');
    location.href = P.urlFor(entry) + '&tab=antwoorden';
  }

  P.formats.register({
    id: 'pillarantwoord', ext: ['pillarantwoord'], name: 'Antwoord op een formulier', app: null, group: 'other', binary: true,
    sniff: (bytes, ext) => ext === 'pillarantwoord',
    handle,
  });
})();
