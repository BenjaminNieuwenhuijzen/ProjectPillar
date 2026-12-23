/* Pillar Write — omzetting van en naar de neutrale tussenvorm (js/neutral.js), zodat een document
   in een andere Pillar-app kan worden geopend en andersom. Raakt de pagina van Write zelf niet aan
   en werkt dus ook op de pagina's van andere apps. Vooraf geladen: core.js, neutral.js, pages.js. */
(function () {
  'use strict';
  const P = window.Pillar;
  const Pages = window.PillarPages;
  if (!P || !P.neutral || !Pages) return;

  /* De inhoud zonder wat alleen in Write betekenis heeft: inhoudsopgave, pagina-einden en opmerkingen. */
  function plainHtml(data) {
    const html = data && typeof data.html === 'string' ? data.html : '';
    const tpl = document.createElement('template');
    tpl.innerHTML = P.sanitize(data && data.v >= 2 ? html : Pages.migrateHtml(html));
    const root = tpl.content;
    root.querySelectorAll('.toc, hr.pb').forEach((n) => n.remove());
    root.querySelectorAll('span.cmt').forEach((n) => n.replaceWith(...n.childNodes));
    /* Titel en ondertitel zijn in Write alinea's met een klasse; elders is de titel de hoogste kop. */
    const title = root.querySelector('p.title');
    if (title && !root.querySelector('h1')) {
      const h = document.createElement('h1');
      h.append(...title.childNodes);
      title.replaceWith(h);
    }
    root.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    root.querySelectorAll('[class]').forEach((n) => {
      if (!/^(title|subtitle|footnotes|fn-ref)$/.test(n.className)) n.removeAttribute('class');
    });
    return tpl.innerHTML;
  }

  P.neutral.register('write', {
    to(data) {
      const html = plainHtml(data);
      const tables = P.neutral.htmlToTables(html, { onlyTables: true });
      return tables.length ? { html, tables } : { html };
    },
    from(n) {
      const html = P.sanitize(n && n.html ? n.html : P.neutral.tablesToHtml((n && n.tables) || []));
      return { v: 2, html: html || '<p><br></p>' };
    },
  });
})();
