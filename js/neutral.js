/* Pillar — neutrale tussenvorm, zodat elk bestand in elke app kan worden geopend.
   Elke app meldt zich aan met twee functies:
     to(data)   → { html, tables }   de inhoud als opgemaakt document en als tabellen
     from(n)    → data               maakt van { title, html, tables } een document voor die app
   html is opgeschoonde HTML (koppen, alinea's, lijsten, tabellen, afbeeldingen als data-URL).
   tables is [{ name, rows: [[cel, …], …] }] met cellen als string, getal, boolean of null. */
(function () {
  'use strict';
  const P = window.Pillar;
  const apps = {};

  const esc = (s) => P.esc(s == null ? '' : s);

  function parse(html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = P.sanitize(html == null ? '' : html);
    return tpl.content;
  }

  /* Celwaarde → tekst zoals een mens die leest. */
  function cellText(v) {
    if (v == null) return '';
    if (v === true) return 'WAAR';
    if (v === false) return 'ONWAAR';
    if (typeof v === 'number') return String(v).replace('.', ',');
    return String(v);
  }

  /* Tekst uit een cel → getal waar dat duidelijk een getal is, anders de tekst zelf. */
  function cellValue(text) {
    const t = String(text == null ? '' : text).replace(/\u00a0/g, ' ').trim();
    if (t === '') return null;
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
    if (/^-?\d+,\d+$/.test(t)) return Number(t.replace(',', '.'));
    if (/^-?\d+(\.\d+)?$/.test(t) && !/^0\d/.test(t) && t.length < 16) return Number(t);
    return t;
  }

  function tablesToHtml(tables, opts) {
    const many = (tables || []).length > 1 || (opts && opts.headings);
    let out = '';
    for (const t of tables || []) {
      if (many && t.name) out += '<h2>' + esc(t.name) + '</h2>';
      const rows = t.rows || [];
      if (!rows.length) {
        out += '<p><br></p>';
        continue;
      }
      const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
      out += '<table><tbody>';
      rows.forEach((r, i) => {
        out += '<tr>';
        for (let c = 0; c < width; c++) {
          const tag = i === 0 && t.header !== false ? 'th' : 'td';
          out += '<' + tag + '>' + (esc(cellText(r[c])) || '<br>') + '</' + tag + '>';
        }
        out += '</tr>';
      });
      out += '</tbody></table>';
    }
    return out;
  }

  /* Tekst van een knooppunt, met regeleinden op de plek van blokken en <br>. */
  const BLOCK = /^(P|DIV|H[1-6]|LI|TR|BLOCKQUOTE|PRE|TABLE|UL|OL|SECTION|ARTICLE|HEADER|FOOTER|FIGURE|FIGCAPTION|DT|DD|HR)$/;
  function textOf(node) {
    let out = '';
    const walk = (n) => {
      if (n.nodeType === 3) {
        out += n.nodeValue.replace(/\s+/g, ' ');
        return;
      }
      if (n.nodeType !== 1 && n.nodeType !== 11) return;
      if (n.nodeName === 'BR') {
        out += '\n';
        return;
      }
      const block = BLOCK.test(n.nodeName);
      if (block && out && !out.endsWith('\n')) out += '\n';
      if (n.nodeName === 'LI') out += '• ';
      for (const k of n.childNodes) walk(k);
      if (n.nodeName === 'TD' || n.nodeName === 'TH') out += '\t';
      if (block && !out.endsWith('\n')) out += '\n';
    };
    walk(node);
    return out.replace(/\t\n/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  const htmlToText = (html) => textOf(parse(html));

  function textToHtml(text) {
    const lines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
    return lines.map((l) => '<p>' + (esc(l) || '<br>') + '</p>').join('') || '<p><br></p>';
  }

  function tableRows(table) {
    const rows = [];
    for (const tr of table.querySelectorAll('tr')) {
      if (tr.closest('table') !== table) continue;
      const row = [];
      for (const cell of tr.children) {
        if (cell.nodeName !== 'TD' && cell.nodeName !== 'TH') continue;
        row.push(cellValue(textOf(cell)));
        for (let i = 1; i < (Number(cell.getAttribute('colspan')) || 1); i++) row.push(null);
      }
      rows.push(row);
    }
    return rows;
  }

  /* De tabellen uit een document. Zonder tabellen: één tabel met op elke rij een regel tekst. */
  function htmlToTables(html, opts) {
    const root = parse(html);
    const out = [];
    let n = 0;
    for (const table of root.querySelectorAll('table')) {
      if (table.parentElement && table.parentElement.closest('table')) continue;
      const rows = tableRows(table);
      if (!rows.length) continue;
      n++;
      let name = '';
      let prev = table.previousElementSibling;
      if (prev && /^H[1-6]$/.test(prev.nodeName)) name = prev.textContent.trim();
      const cap = table.querySelector('caption');
      if (!name && cap) name = cap.textContent.trim();
      out.push({ name: (name || 'Tabel ' + n).slice(0, 60), rows });
    }
    if (out.length || (opts && opts.onlyTables)) return out;
    const lines = textOf(root).split('\n').filter((l) => l.trim());
    if (!lines.length) return [];
    return [{ name: 'Tekst', header: false, fallback: true, rows: lines.map((l) => l.split('\t').map(cellValue)) }];
  }

  /* Splitst een document op koppen: [{ level, title, html }]. Tekst vóór de eerste kop krijgt level 0. */
  function outline(html) {
    const root = parse(html);
    const out = [];
    let cur = { level: 0, title: '', html: '' };
    const flush = () => {
      if (cur.title || cur.html.replace(/<p><br><\/p>|\s+/g, '')) out.push(cur);
    };
    const visit = (parent) => {
      for (const n of parent.childNodes) {
        if (n.nodeType === 1 && /^H[1-6]$/.test(n.nodeName)) {
          flush();
          cur = { level: Number(n.nodeName[1]), title: n.textContent.replace(/\s+/g, ' ').trim(), html: '' };
        } else if (n.nodeType === 1 && /^(DIV|SECTION|ARTICLE|MAIN|HEADER|FOOTER)$/.test(n.nodeName) && n.querySelector('h1,h2,h3,h4,h5,h6')) {
          visit(n);
        } else if (n.nodeType === 1) {
          cur.html += n.outerHTML;
        } else if (n.nodeType === 3 && n.nodeValue.trim()) {
          cur.html += '<p>' + esc(n.nodeValue.trim()) + '</p>';
        }
      }
    };
    visit(root);
    flush();
    return out;
  }

  /* De afbeeldingen in een document: [{ src, alt }]. */
  function images(html) {
    return [...parse(html).querySelectorAll('img[src]')].map((i) => ({ src: i.getAttribute('src'), alt: i.getAttribute('alt') || '' }));
  }

  function register(type, impl) {
    apps[type] = impl;
  }

  /* Vult aan wat een app niet zelf levert, zodat elke ontvanger zowel html als tabellen krijgt. */
  function complete(n, title) {
    const out = { title: n.title || title || 'Naamloos', html: n.html, tables: n.tables };
    if (!out.tables || !out.tables.length) out.tables = out.html ? htmlToTables(out.html) : [];
    if (!out.html) out.html = tablesToHtml(out.tables);
    if (n.source) out.source = n.source;
    return out;
  }

  P.neutral = {
    register,
    has: (type) => !!apps[type],
    types: () => Object.keys(apps),
    to(type, data, title) {
      if (!apps[type]) throw new Error('Geen omzetting voor ' + type);
      return complete(apps[type].to(data) || {}, title);
    },
    from(type, neutral) {
      if (!apps[type]) throw new Error('Geen omzetting voor ' + type);
      return apps[type].from(complete(neutral, neutral.title));
    },
    complete,
    tablesToHtml, htmlToTables, htmlToText, textToHtml, outline, images, cellText, cellValue,
  };
})();
