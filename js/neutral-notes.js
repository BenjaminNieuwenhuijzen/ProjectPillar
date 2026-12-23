/* Pillar Notes — van en naar de neutrale vorm (zie neutral.js).
   Wordt op de pagina's van alle apps geladen: alleen functies op de gegevens, niets van de Notes-pagina zelf.
   notitieblok = { sections: [{ id, name, color, pages: [{ id, title, html, created, updated }] }] } */
(function () {
  'use strict';
  const P = window.Pillar;
  const N = P && P.neutral;
  if (!N) return;

  const COLORS = ['#a8720b', '#c8325e', '#5b4bdb', '#2470c9', '#0e8f7e', '#5d7c1d', '#b0409c'];
  const EMPTY = '<p><br></p>';
  const page = (title, html) => ({ id: P.uid(), title: String(title || '').slice(0, 120), html: html || EMPTY, created: Date.now(), updated: Date.now() });
  const section = (name, n, pages) => ({ id: P.uid(), name: String(name || 'Sectie').slice(0, 60), color: COLORS[n % COLORS.length], pages });

  function frag(html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = P.sanitize(html == null ? '' : html);
    return tpl.content;
  }
  const htmlOf = (root) => {
    const div = document.createElement('div');
    div.append(root);
    return div.innerHTML;
  };

  /* Vervangt een kop door een kop van een ander niveau, met dezelfde inhoud. */
  function relevel(h, level) {
    const n = document.createElement('h' + P.clamp(level, 1, 6));
    while (h.firstChild) n.append(h.firstChild);
    if (h.getAttribute('style')) n.setAttribute('style', h.getAttribute('style'));
    h.replaceWith(n);
  }

  /* ---------- Notitieblok → neutraal ----------
     Sectie = kop 1, pagina = kop 2. Koppen binnen een pagina schuiven op tot kop 3 of lager, zodat ze bij het
     teruglezen niet voor een nieuwe pagina worden aangezien. Afvinklijsten krijgen een vakje vóór elke regel. */
  function pageHtml(p) {
    const root = frag(p.html);
    const heads = [...root.querySelectorAll('h1,h2,h3,h4,h5,h6')];
    const top = heads.reduce((m, h) => Math.min(m, Number(h.nodeName[1])), 9);
    if (top < 3) for (const h of heads) relevel(h, Number(h.nodeName[1]) + 3 - top);
    for (const li of root.querySelectorAll('ul.todo > li')) {
      li.prepend(document.createTextNode(li.hasAttribute('data-done') ? '☑ ' : '☐ '));
      li.removeAttribute('data-done');
    }
    return htmlOf(root);
  }

  function to(data) {
    const sections = (data && Array.isArray(data.sections) ? data.sections : []).filter((s) => s && typeof s === 'object');
    let html = '';
    for (const s of sections) {
      html += '<h1>' + P.esc(s.name || 'Sectie') + '</h1>';
      for (const p of Array.isArray(s.pages) ? s.pages : []) {
        if (!p || typeof p !== 'object') continue;
        html += '<h2>' + P.esc(p.title || 'Naamloze pagina') + '</h2>' + pageHtml(p);
      }
    }
    /* De tabellen haalt het register zelf uit het document (N.complete). */
    return { html: html || EMPTY };
  }

  /* ---------- Neutraal → notitieblok ---------- */
  const BOX = /^\s*(?:[☐☑☒✓✔]|\[[ xX✓]?\])\s*/;
  const DONE = /^\s*(?:[☑☒✓✔]|\[[xX✓]\])/;

  /* Lijsten waarvan elke regel met een vakje begint, worden afvinklijsten. */
  function restoreTodos(root) {
    for (const list of root.querySelectorAll('ul, ol')) {
      const items = [...list.children].filter((c) => c.nodeName === 'LI');
      const marked = items.length > 0 && items.every((li) => BOX.test(li.textContent));
      if (!marked) {
        if (list.classList.contains('todo') && list.nodeName !== 'UL') list.classList.remove('todo');
        continue;
      }
      let todo = list;
      if (list.nodeName !== 'UL') {
        todo = document.createElement('ul');
        while (list.firstChild) todo.append(list.firstChild);
        list.replaceWith(todo);
      }
      todo.className = 'todo';
      for (const li of items) {
        if (DONE.test(li.textContent)) li.setAttribute('data-done', '');
        /* Haal het vakje uit de eerste tekst van de regel. */
        const walker = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
        let t;
        while ((t = walker.nextNode())) {
          if (!t.nodeValue.trim()) continue;
          t.nodeValue = t.nodeValue.replace(BOX, '');
          break;
        }
      }
    }
  }

  /* Inhoud van één pagina: opgeschoond, afvinklijsten hersteld, koppen niet hoger dan kop 3. */
  function contentHtml(html) {
    const root = frag(html);
    restoreTodos(root);
    for (const h of root.querySelectorAll('h1,h2')) relevel(h, 3);
    const out = htmlOf(root);
    return out.replace(/<p><br><\/p>|\s+/g, '') ? out : EMPTY;
  }

  function from(n) {
    const parts = N.outline(n.html);
    const title = String(n.title || 'Notities');
    /* De twee hoogste kopniveaus die voorkomen: het hoogste wordt sectie, het volgende pagina.
       Komt er maar één niveau voor, dan zijn dat de pagina's van één sectie. */
    const levels = [...new Set(parts.filter((p) => p.level > 0).map((p) => p.level))].sort();
    const secLevel = levels.length > 1 ? levels[0] : 0;
    const pageLevel = levels.length > 1 ? levels[1] : levels[0] || 0;

    const sections = [];
    let sec = null;
    let pg = null;
    const openSection = (name) => {
      sec = section(name, sections.length, []);
      sections.push(sec);
      pg = null;
    };
    const openPage = (name) => {
      if (!sec) openSection(secLevel ? 'Algemeen' : title);
      pg = page(name, '');
      sec.pages.push(pg);
    };
    for (const part of parts) {
      const body = part.html || '';
      if (part.level === 0) {
        openPage(title);
        pg.html += body;
      } else if (secLevel && part.level === secLevel) {
        openSection(part.title);
        if (body.replace(/<p><br><\/p>|\s+/g, '')) {
          openPage(part.title);
          pg.html += body;
        }
      } else if (part.level === pageLevel) {
        openPage(part.title);
        pg.html += body;
      } else {
        /* Een diepere kop blijft een kop binnen de pagina. */
        if (!pg) openPage(sec ? sec.name : title);
        pg.html += '<h3>' + P.esc(part.title) + '</h3>' + body;
      }
    }
    if (!sections.length) openSection(title);
    for (const s of sections) {
      if (!s.pages.length) s.pages.push(page(s.name, ''));
      for (const p of s.pages) p.html = contentHtml(p.html);
    }
    return { sections, cur: { s: sections[0].id, p: sections[0].pages[0].id } };
  }

  N.register('notes', { to, from });
})();
