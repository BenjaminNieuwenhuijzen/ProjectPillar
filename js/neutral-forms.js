/* Pillar Forms — omzetting van en naar de neutrale tussenvorm (zie js/neutral.js).
   Dit bestand wordt ook op de pagina's van andere apps geladen en gebruikt daarom alleen Pillar (core),
   Pillar.neutral en het rekenwerk uit js/survey.js; niets van de Forms-pagina zelf.
   Laadvolgorde: js/core.js, js/neutral.js, js/survey.js, js/neutral-forms.js. */
(function () {
  'use strict';
  const P = window.Pillar;
  const S = window.PillarSurvey;
  if (!P || !P.neutral || !S) return;
  const N = P.neutral;
  const esc = (s) => P.esc(s == null ? '' : s);
  const para = (text) => (text ? '<p>' + esc(text).replace(/\n/g, '<br>') + '</p>' : '');
  const TYPE_BY_LABEL = {};
  for (const t of Object.keys(S.TYPES)) TYPE_BY_LABEL[S.TYPES[t].toLowerCase()] = t;

  /* ---------- Formulier → document en tabellen ---------- */
  function to(data) {
    const f = S.normalize(data);
    let html = '<h1>' + esc(f.heading || 'Formulier') + '</h1>' + para(f.intro);
    for (const it of f.items) {
      if (it.type === 'section') {
        html += '<h2>' + esc(it.title || 'Sectie') + '</h2>' + para(it.help);
        continue;
      }
      if (it.type === 'note') {
        html += '<blockquote>' + (it.title ? '<p><strong>' + esc(it.title) + '</strong></p>' : '') + para(it.help) +
          (it.image ? '<p><img src="' + esc(it.image) + '" alt=""></p>' : '') + '</blockquote>';
        continue;
      }
      html += '<h3>' + esc(it.title || 'Vraag zonder titel') + '</h3>';
      html += '<p>[' + esc(S.TYPES[it.type]) + (it.required ? ', verplicht' : '') + ']</p>';
      if (it.help) html += '<p><em>' + esc(it.help).replace(/\n/g, '<br>') + '</em></p>';
      const options = it.type === 'yesno' ? [] : S.optionsOf(it);
      if (options.length) {
        const tag = it.type === 'rank' ? 'ol' : 'ul';
        html += '<' + tag + '>' + options.map((o) => '<li>' + esc(o) + '</li>').join('') + (it.other ? '<li>Anders…</li>' : '') + '</' + tag + '>';
      } else if (it.type === 'scale') {
        html += para('Van ' + it.min + (it.minLabel ? ' (' + it.minLabel + ')' : '') + ' tot en met ' + it.max + (it.maxLabel ? ' (' + it.maxLabel + ')' : ''));
      } else if (it.type === 'grid') {
        html += N.tablesToHtml([{ name: '', rows: [[''].concat(it.cols)].concat(it.rows.map((r) => [r].concat(it.cols.map(() => '')))) }]);
      }
    }
    const questions = [['Vraag', 'Soort', 'Verplicht', 'Opties']];
    for (const it of f.items) {
      if (!S.isQuestion(it)) continue;
      questions.push([it.title, S.TYPES[it.type], it.required ? 'ja' : 'nee', (it.type === 'grid' ? it.rows : S.optionsOf(it)).join('; ')]);
    }
    return { html, tables: [{ name: 'Antwoorden', rows: S.toRows(f, f.responses) }, { name: 'Vragen', rows: questions }] };
  }

  const SCALE = /^Van (\d+)(?: \((.*?)\))? tot en met (\d+)(?: \((.*)\))?$/;

  /* ---------- Document → formulier ----------
     Koppen worden secties (h2) of vragen (h3 en lager), elke losse regel wordt een vraag, en een opsomming
     levert de keuzes van de vraag erboven. De regels [Soort, verplicht] en cursieve hulptekst die to() schrijft,
     worden teruggelezen. */
  function fromDocument(n) {
    const tpl = document.createElement('template');
    tpl.innerHTML = P.sanitize(n.html || '');
    const items = [];
    let heading = '';
    let intro = '';
    let cur = null;
    const text = (node) => node.textContent.replace(/\s+/g, ' ').trim();
    const question = (title) => {
      cur = S.newItem('text', title.slice(0, 500));
      items.push(cur);
    };
    const setType = (type) => {
      const fresh = S.newItem(type, cur.title);
      const keep = { id: cur.id, help: cur.help, required: cur.required };
      for (const k of Object.keys(cur)) delete cur[k];
      Object.assign(cur, fresh, keep);
    };
    const lines = (node) => {
      const clone = node.cloneNode(true);
      clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
      return clone.textContent.split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
    };
    const visit = (parent) => {
      for (const node of parent.children) {
        if (items.length >= 400) return;
        const tag = node.nodeName;
        if (/^H[1-6]$/.test(tag)) {
          const t = text(node);
          if (!t) continue;
          if (tag === 'H1' && !heading && !items.length) heading = t;
          else if (tag === 'H1' || tag === 'H2') {
            cur = null;
            items.push(S.newItem('section', t.slice(0, 500)));
          } else question(t);
        } else if (tag === 'UL' || tag === 'OL') {
          const opts = [...node.children].filter((li) => li.nodeName === 'LI').map(text).filter(Boolean);
          if (!opts.length) continue;
          if (!cur || cur.type === 'section') question('Maak een keuze');
          if (!S.hasOptions(cur)) setType(tag === 'OL' ? 'rank' : 'single');
          /* "Anders…" is bij een keuzevraag geen optie maar het vrije antwoord. */
          const free = (o) => /^anders(…|\.\.\.)$/i.test(o) && (cur.type === 'single' || cur.type === 'multi');
          const list = opts.filter((o) => !free(o));
          cur.options = list.filter((o, i) => list.indexOf(o) === i).map((o) => o.slice(0, 500));
          if (!cur.options.length) cur.options = ['Optie 1'];
          if (opts.some(free)) cur.other = true;
        } else if (tag === 'TABLE') {
          /* Een tabel direct onder een rastervraag geeft de rijen en kolommen. */
          const t = N.htmlToTables(node.outerHTML, { onlyTables: true })[0];
          if (cur && cur.type === 'grid' && t && t.rows.length > 1) {
            cur.cols = t.rows[0].slice(1).map((c) => String(c == null ? '' : c)).filter(Boolean);
            cur.rows = t.rows.slice(1).map((r) => String(r[0] == null ? '' : r[0])).filter(Boolean);
          }
        } else if (tag === 'BLOCKQUOTE') {
          const img = node.querySelector('img[src^="data:image/"]');
          const strong = node.querySelector('strong');
          const title = strong ? text(strong) : '';
          const body = lines(node).filter((l) => l !== title).join('\n');
          const note = S.newItem('note', title);
          note.help = body;
          if (img) note.image = img.getAttribute('src');
          items.push(note);
          cur = null;
        } else if (/^(DIV|SECTION|ARTICLE|MAIN|HEADER|FOOTER)$/.test(tag) && node.children.length) {
          visit(node);
        } else {
          const t = text(node);
          if (!t) continue;
          const kind = /^\[(.+?)(, verplicht)?\]$/.exec(t);
          if (kind && cur && cur.type !== 'section' && TYPE_BY_LABEL[kind[1].toLowerCase()]) {
            const type = TYPE_BY_LABEL[kind[1].toLowerCase()];
            if (type !== cur.type && S.isQuestion({ type })) setType(type);
            cur.required = !!kind[2];
          } else if (cur && node.children.length === 1 && node.firstElementChild.nodeName === 'EM' && text(node.firstElementChild) === t) {
            cur.help = lines(node).join('\n');
          } else if (cur && cur.type === 'scale' && SCALE.test(t)) {
            const m = SCALE.exec(t);
            Object.assign(cur, { min: +m[1], minLabel: m[2] || '', max: +m[3], maxLabel: m[4] || '' });
          } else if (heading && !items.length) {
            /* Tekst tussen de titel en de eerste vraag is de inleiding. */
            intro += (intro ? '\n' : '') + lines(node).join('\n');
          } else if (cur && cur.type === 'section' && !cur.help) {
            cur.help = lines(node).join('\n');
          } else {
            for (const l of lines(node)) question(l);
          }
        }
        if (items.length && items[items.length - 1].type === 'section') cur = items[items.length - 1];
      }
    };
    visit(tpl.content);
    /* Alleen een titel met regels eronder: die regels zijn dan de vragen, geen inleiding. */
    if (!items.length && intro) {
      for (const l of intro.split('\n')) items.push(S.newItem('text', l.slice(0, 500)));
      intro = '';
    }
    return { heading: heading || n.title || '', intro, items };
  }

  /* ---------- Tabel → formulier met antwoorden ----------
     De kolomkoppen worden vragen; het vraagtype volgt uit de waarden in de kolom. Elke rij is een inzending. */
  const NL_DATE = /^(\d{1,2})-(\d{1,2})-(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/;
  function isoDate(v) {
    const s = String(v).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const m = NL_DATE.exec(s);
    return m && !m[4] ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : null;
  }
  function inferQuestion(title, values) {
    const filled = values.filter((v) => v != null && String(v).trim() !== '');
    const texts = filled.map((v) => String(v).trim());
    const distinct = texts.filter((v, i) => texts.indexOf(v) === i);
    const it = S.newItem('text', title);
    const as = (type, extra) => Object.assign(S.newItem(type, title), { id: it.id }, extra);
    if (!filled.length) return it;
    if (filled.every((v) => typeof v === 'number' || S.num(v) != null)) return as('number');
    if (texts.every((v) => isoDate(v))) return as('date');
    if (texts.every((v) => /^\d{1,2}:\d{2}$/.test(v))) return as('time');
    if (texts.every((v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v))) return as('email');
    if (distinct.every((v) => /^(ja|nee)$/i.test(v))) return as('yesno');
    const parts = [];
    for (const v of texts) for (const p of v.split(/;\s*/)) if (p && !parts.includes(p)) parts.push(p);
    if (texts.some((v) => v.includes(';')) && parts.length <= 15 && parts.length < texts.length * 2) return as('multi', { options: parts });
    if (distinct.length <= 10 && distinct.length <= Math.max(2, Math.floor(texts.length / 2)) && distinct.every((v) => v.length <= 80)) return as('single', { options: distinct });
    if (texts.some((v) => v.length > 80 || v.includes('\n'))) return as('long');
    return it;
  }
  function answerFor(it, v) {
    if (v == null || String(v).trim() === '') return undefined;
    const s = String(v).trim();
    switch (it.type) {
      case 'number': return S.num(v);
      case 'date': return isoDate(s);
      case 'time': return s.padStart(5, '0');
      case 'yesno': return /^ja$/i.test(s) ? S.YES : S.NO;
      case 'multi': return s.split(/;\s*/).filter(Boolean);
      default: return typeof v === 'number' ? S.nlNum(v) : s;
    }
  }
  function fromTable(n, table) {
    const head = table.rows[0].map((c) => String(c == null ? '' : c).trim());
    const rows = table.rows.slice(1).filter((r) => r.some((c) => c != null && String(c).trim() !== ''));
    const items = [];
    const cols = [];
    let stampCol = -1;
    head.forEach((title, c) => {
      if (/^ingezonden$/i.test(title)) stampCol = c;
      else if (/^(score|maximaal)$/i.test(title)) return;
      else if (title || rows.some((r) => r[c] != null && r[c] !== '')) {
        const it = inferQuestion(title || 'Kolom ' + (c + 1), rows.map((r) => r[c]));
        items.push(it);
        cols.push({ it, c });
      }
    });
    const base = Date.now() - rows.length * 1000;
    const responses = rows.map((r, i) => {
      const answers = {};
      for (const { it, c } of cols) {
        const v = answerFor(it, r[c]);
        if (v != null) answers[it.id] = v;
      }
      const m = stampCol >= 0 ? NL_DATE.exec(String(r[stampCol] || '').trim()) : null;
      const at = m ? new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)).getTime() : base + i * 1000;
      return { id: S.uid() + i.toString(36), at, source: 'import', answers };
    });
    return { heading: n.title || table.name || '', intro: '', items, responses };
  }

  function from(n) {
    n = n || {};
    const tpl = document.createElement('template');
    tpl.innerHTML = P.sanitize(n.html || '');
    /* Wat blijft er over als de tabellen en hun kopjes eruit zijn? Niets: dan is het een tabel, geen document. */
    tpl.content.querySelectorAll('table').forEach((t) => {
      const prev = t.previousElementSibling;
      if (prev && /^H[1-6]$/.test(prev.nodeName)) prev.remove();
      t.remove();
    });
    const rest = tpl.content.textContent.replace(/\s+/g, '');
    const table = (n.tables || []).find((t) => t && t.header !== false && Array.isArray(t.rows) && t.rows.length && t.rows[0].some((c) => c != null && c !== ''));
    let form = !rest && table ? fromTable(n, table) : fromDocument(n);
    if (!form.items.length) form.items = [S.newItem('text', '')];
    return S.normalize(form);
  }

  N.register('forms', { to, from });
})();
