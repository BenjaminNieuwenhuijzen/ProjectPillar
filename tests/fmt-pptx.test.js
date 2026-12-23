/* Tests van de omzetter voor PowerPoint-presentaties (.pptx): echte bestanden van python-pptx en LibreOffice,
   heen en terug door de eigen schrijver, de geldigheid van wat geschreven wordt en de meldingen bij
   bestanden die niet te lezen zijn. De proefbestanden staan in tests/slides-fixtures.js. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const PPTX = require('../js/fmt-pptx.js');
const Z = require('../js/zip.js');
const X = require('../js/xml.js');
const { fixture, PIC_PNG, png, richDeck, sameDeck, textOf, wellFormed } = require('./slides-fixtures.js');

const enc = (s) => new TextEncoder().encode(s);
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1, what + ': ' + a + ' in plaats van ' + b);
const box = (e, x, y, w, h, what) => [['x', x], ['y', y], ['w', w], ['h', h]].forEach(([k, v]) => near(e[k], v, what + ' ' + k));
const plain = (html) => html.replace(/<[^>]+>/g, '');
/* Als assert.match, maar zonder bij een fout de hele XML af te drukken. */
const has = (text, re, what) => assert.ok(re.test(text), (what || 'verwacht') + ': ' + re);
const PASSWORD = 'het bestand is beveiligd met een wachtwoord; bewaar het eerst zonder wachtwoord';
const fails = (promise, message) => assert.rejects(promise, (e) => {
  assert.equal(e.message, message);
  return true;
});

/* Alle onderdelen van een zip met hun inhoud, om er een aangepaste van te maken. */
async function parts(bytes) {
  const zip = await Z.read(bytes);
  const out = [];
  for (const name of zip.names) out.push({ name, data: await zip.bytes(name) });
  return out;
}

/* ---------- Aanmelden ---------- */
test('het formaat meldt zich aan bij het register', () => {
  const seen = [];
  globalThis.Pillar = { formats: { register: (f) => seen.push(f) } };
  try {
    delete require.cache[require.resolve('../js/fmt-pptx.js')];
    require('../js/fmt-pptx.js');
  } finally {
    delete globalThis.Pillar;
  }
  assert.equal(seen.length, 1);
  const f = seen[0];
  assert.equal(f.id, 'pptx');
  assert.deepEqual(f.ext, ['pptx', 'ppsx', 'potx', 'pptm']);
  assert.equal(f.name, 'PowerPoint-presentatie');
  assert.equal(f.app, 'slides');
  assert.equal(f.binary, true);
  assert.equal(f.mime, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
  assert.equal(typeof f.read, 'function');
  assert.equal(typeof f.write, 'function');
});

/* ---------- Echte bestanden ---------- */
test('python-pptx: titeldia, notities en het diaformaat', async () => {
  const d = await PPTX.format.read(fixture('py.pptx'), { name: 'py.pptx' });
  assert.equal(d.slides.length, 3);
  assert.equal(d.size, undefined, 'een brede presentatie (13,33 × 7,5 inch) is 16:9');
  assert.equal(d.theme, 'krijt', 'een lichte presentatie krijgt het lichte thema');
  const s = d.slides[0];
  assert.equal(s.layout, 'title');
  assert.equal(s.notes, 'Welkom heten.');
  assert.equal(s.bg, null);
  assert.equal(s.els.length, 2);
  const [title, sub] = s.els;
  assert.equal(title.type, 'text');
  assert.equal(title.role, 'title');
  assert.equal(title.html, 'Jaarverslag');
  assert.equal(title.al, 'center');
  /* De indeling van python-pptx is 10 inch breed; op een dia van 13,33 inch staat de titel dus links van het midden. */
  box(title, 54, 167.8, 612, 115.8, 'de titel');
  assert.equal(title.fs, 44, 'de tekengrootte komt van het diamodel (44 punt op een dia van 7,5 inch)');
  assert.equal(sub.html, 'Cijfers en vooruitblik');
  assert.equal(sub.role, undefined);
  box(sub, 108, 306, 504, 138, 'de ondertitel');
});

test('python-pptx: opsomming, vorm, lijn, bijgesneden afbeelding en tabel', async () => {
  const d = await PPTX.readPptx(fixture('py.pptx'));
  const s = d.slides[1];
  assert.equal(s.layout, 'content');
  assert.deepEqual(s.els.map((e) => e.type + (e.shape ? ':' + e.shape : '')), ['text', 'text', 'shape:round', 'shape:line', 'image', 'table']);
  const [title, body, shape, line, image, table] = s.els;
  assert.equal(title.html, 'Hoogtepunten');
  assert.equal(body.html, '<ul><li>Omzet groeide<ul><li><span style="font-size:28px">Vooral in het noorden</span></li></ul></li>' +
    '<li><b>Vet</b> en <i><span style="color:#c02020">rood</span></i></li></ul>');
  assert.equal(body.bullets, true);
  assert.equal(body.fs, 32);

  assert.equal(shape.fill, '#2b7fd9');
  assert.equal(shape.stroke, '#103060');
  assert.equal(shape.sw, 3);
  assert.equal(shape.rot, 15);
  assert.equal(shape.html, 'Vorm');
  /* 8 × 1 inch groot op (8, 1) inch; in Slides hoort de lijn van 3 punten bij het vak. */
  box(shape, 576 - 1.5, 72 - 1.5, 144 + 3, 72 + 3, 'de vorm');

  box(line, 576, 180, 144, 36, 'de lijn');
  assert.equal(line.stroke, '#202020');
  assert.equal(line.heads, 'none');
  assert.equal(line.fx, undefined);

  box(image, 576, 252, 144, 72, 'de afbeelding');
  assert.deepEqual(image.crop, { l: 0.25, t: 0, r: 0, b: 0 });
  assert.equal(image.src, 'data:image/png;base64,' + PIC_PNG, 'de bytes van de afbeelding zijn ongewijzigd');

  box(table, 576, 360, 288, 72, 'de tabel');
  assert.deepEqual(table.cells.map((r) => r.map((c) => plain(c.html))), [['Regio', 'Omzet'], ['Noord', '120']]);
  assert.equal(table.cells[1][1].fill, '#ffe080');
  assert.equal(table.cells[0][0].fill, undefined, 'de kopregel krijgt de kleur van Slides');
  assert.equal(table.head, true);
  assert.equal(table.band, true);
  assert.deepEqual(table.cw, [0.5, 0.5]);
});

test('python-pptx: verborgen dia met een grafiek', async () => {
  const d = await PPTX.readPptx(fixture('py.pptx'));
  const s = d.slides[2];
  assert.equal(s.hidden, true);
  assert.equal(s.layout, 'only');
  const chart = s.els[1];
  assert.equal(chart.type, 'chart');
  assert.equal(chart.kind, 'column');
  assert.equal(chart.title, 'Omzet');
  assert.equal(chart.legend, true);
  assert.deepEqual(chart.cats, ['Q1', 'Q2', 'Q3']);
  /* Zonder eigen kleur krijgen de reeksen de accentkleuren van het thema van het bestand. */
  assert.deepEqual(chart.series, [{ name: 'Noord', values: [12, 19, 14], color: '#4f81bd' }, { name: 'Zuid', values: [8, 11, 17], color: '#c0504d' }]);
  box(chart, 72, 108, 432, 288, 'de grafiek');
});

test('LibreOffice: hetzelfde bestand, opgeslagen door Impress, geeft dezelfde presentatie', async () => {
  const py = await PPTX.readPptx(fixture('py.pptx'));
  const lo = await PPTX.readPptx(fixture('lo.pptx'));
  assert.equal(lo.slides.length, 3);
  assert.deepEqual(lo.slides.map((s) => s.layout), ['title', 'content', 'only']);
  assert.deepEqual(lo.slides.map((s) => !!s.hidden), [false, false, true]);
  assert.equal(lo.slides[0].notes, 'Welkom heten.');
  lo.slides.forEach((s, i) => {
    assert.deepEqual(s.els.map((e) => e.type + (e.shape ? ':' + e.shape : '')), py.slides[i].els.map((e) => e.type + (e.shape ? ':' + e.shape : '')), 'dia ' + (i + 1));
    s.els.forEach((e, j) => {
      const p = py.slides[i].els[j];
      box(e, p.x, p.y, p.w, p.h, 'dia ' + (i + 1) + ' onderdeel ' + (j + 1));
      if (e.type === 'text' || e.type === 'shape') assert.deepEqual(textOf(e.html), textOf(p.html), 'de tekst van onderdeel ' + (j + 1));
    });
  });
  const [, , shape, , image, table] = lo.slides[1].els;
  assert.equal(shape.rot, 15);
  assert.equal(shape.fill, '#2b7fd9');
  assert.equal(image.src, 'data:image/png;base64,' + PIC_PNG);
  near(image.crop.l * 1000, 250, 'bijsnijden links (in duizendsten)');
  /* LibreOffice schrijft de tabelstijl uit als kleuren per cel. */
  assert.equal(table.cells[0][0].fill, '#4f81bd');
  assert.equal(table.cells[1][1].fill, '#ffe080');
  assert.deepEqual(table.cells.map((r) => r.map((c) => plain(c.html))), [['Regio', 'Omzet'], ['Noord', '120']]);
  const chart = lo.slides[2].els[1];
  assert.deepEqual(chart.cats, ['Q1', 'Q2', 'Q3']);
  assert.deepEqual(chart.series.map((x) => x.values), [[12, 19, 14], [8, 11, 17]]);
  assert.equal(chart.title, 'Omzet');
});

/* ---------- Heen en terug ---------- */
for (const [theme, size] of [['marmer', '16:9'], ['nacht', '4:3'], ['zand', '16:9'], ['krijt', '4:3'], ['bos', '16:9'], ['oceaan', '16:9']]) {
  test('heen en terug: een presentatie met alles erop blijft gelijk (' + theme + ', ' + size + ')', async () => {
    const deck = richDeck(theme, size);
    const bytes = await PPTX.format.write(deck, { title: 'Proef' });
    assert.ok(bytes instanceof Uint8Array);
    const back = await PPTX.format.read(bytes, { name: 'Proef.pptx' });
    sameDeck(deck, back);
  });
}

test('heen en terug: twee keer achter elkaar verandert er niets meer', async () => {
  const deck = richDeck('marmer', '16:9');
  const once = await PPTX.readPptx(await PPTX.writePptx(deck, {}));
  const twice = await PPTX.readPptx(await PPTX.writePptx(once, {}));
  sameDeck(once, twice);
  const strip = (d) => JSON.stringify(d, (k, v) => (k === 'id' || k === 'el' || k === 'group' ? undefined : v));
  assert.equal(strip(twice), strip(once), 'de tweede ronde geeft letterlijk dezelfde gegevens');
});

test('heen en terug: tekst met bijzondere tekens en lege onderdelen', async () => {
  const deck = {
    theme: 'krijt', slides: [{
      id: 's1', bg: '#102030', notes: 'Regel 1\nRegel 2 met <haakjes> & "aanhalingstekens"', els: [
        { id: 'a', type: 'text', x: 40, y: 40, w: 500, h: 80, fs: 24, html: 'Prijs &lt; €&nbsp;5 &amp; "gratis" — één çédille 日本語' },
        { id: 'b', type: 'text', x: 40, y: 140, w: 500, h: 80, fs: 24, html: '', bullets: true },
        { id: 'c', type: 'shape', shape: 'rect', x: 40, y: 240, w: 200, h: 80 },
        { id: 'd', type: 'table', x: 40, y: 340, w: 400, h: 80, cells: [[{ html: '' }, { html: 'x &amp; y' }]], cw: [0.5, 0.5], head: false, band: false, fs: 18 },
      ],
    }],
  };
  const back = await PPTX.readPptx(await PPTX.writePptx(deck, { title: 'A & B <c>' }));
  const [a, b, c, d] = back.slides[0].els;
  assert.equal(back.slides[0].bg, '#102030');
  assert.equal(back.slides[0].notes, deck.slides[0].notes);
  assert.equal(textOf(a.html)[0].runs[0].split('|')[0], 'Prijs < € 5 & "gratis" — één çédille 日本語');
  assert.equal(b.html, '');
  assert.equal(b.bullets, true, 'een leeg vak met opsommingstekens blijft dat');
  assert.equal(c.type, 'shape');
  assert.equal(c.html || '', '');
  assert.equal(back.slides[0].els.length, 4);
  assert.deepEqual(d.cells[0].map((x) => plain(x.html)), ['', 'x &amp; y']);
});

/* ---------- Wat er geschreven wordt ---------- */
/* Controleert het pakket zoals PowerPoint dat doet: elke XML is welgevormd, elk onderdeel heeft een
   inhoudstype, elke verwijzing wijst naar een onderdeel dat er is. Geeft de zip terug. */
async function checkPackage(bytes) {
  const zip = await Z.read(bytes);
  const names = zip.names;
  assert.equal(new Set(names).size, names.length, 'geen onderdeel staat dubbel in de zip');
  assert.equal(names[0], '[Content_Types].xml', 'de inhoudstypen staan vooraan');
  const texts = new Map();
  for (const name of names) {
    if (/\.(xml|rels)$/.test(name)) {
      const text = await zip.text(name);
      wellFormed(text, name);
      texts.set(name, text);
    }
  }
  /* Inhoudstypen */
  const types = X.parse(texts.get('[Content_Types].xml'));
  const defaults = new Map(types.children('Default').map((n) => [n.attr('Extension').toLowerCase(), n.attr('ContentType')]));
  const overrides = new Map(types.children('Override').map((n) => [n.attr('PartName'), n.attr('ContentType')]));
  for (const name of names) {
    if (name === '[Content_Types].xml') continue;
    const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
    assert.ok(overrides.has('/' + name) || defaults.has(ext), name + ' heeft een inhoudstype');
  }
  for (const part of overrides.keys()) assert.ok(zip.has(part.slice(1)), 'het inhoudstype voor ' + part + ' hoort bij een onderdeel dat er is');
  /* Verwijzingen */
  const relIds = new Map();
  for (const name of names.filter((n) => /\.rels$/.test(n))) {
    const dir = name.replace(/_rels\/[^/]+$/, '');
    const owner = dir + name.slice(name.lastIndexOf('/') + 1).replace(/\.rels$/, '');
    if (owner) assert.ok(zip.has(owner), name + ' hoort bij een onderdeel dat er is (' + owner + ')');
    const ids = new Set();
    for (const rel of X.parse(texts.get(name)).children('Relationship')) {
      assert.ok(!ids.has(rel.attr('Id')), name + ': ' + rel.attr('Id') + ' staat er twee keer');
      ids.add(rel.attr('Id'));
      assert.ok(rel.attr('Type'), name + ': een verwijzing zonder soort');
      if (rel.attr('TargetMode') === 'External') continue;
      const target = rel.attr('Target');
      const path = target.startsWith('/') ? target.slice(1) : PPTX.util.resolvePath(dir, target);
      assert.ok(zip.has(path), name + ' verwijst naar ' + target + ', dat er is');
    }
    relIds.set(owner, ids);
  }
  /* Elke r:id in een onderdeel staat in de verwijzingen van dat onderdeel. */
  for (const [name, text] of texts) {
    if (/\.rels$/.test(name) || name === '[Content_Types].xml') continue;
    for (const m of text.matchAll(/\br:(?:id|embed|link|pict)="([^"]*)"/g)) {
      assert.ok((relIds.get(name) || new Set()).has(m[1]), name + ' gebruikt ' + m[1] + ', dat in zijn verwijzingen staat');
    }
  }
  /* Namen en nummers van vormen zijn per dia uniek; PowerPoint herstelt het bestand anders. */
  for (const [name, text] of texts) {
    if (!/^ppt\/(slides|slideLayouts|slideMasters|notesSlides|notesMasters)\/[^/]+\.xml$/.test(name)) continue;
    const ids = [...text.matchAll(/<p:cNvPr id="(\d+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, name + ': elk onderdeel heeft een eigen nummer');
  }
  return { zip, texts, overrides };
}

test('schrijven: het pakket is geldig, met alles erop en eraan', async () => {
  for (const size of ['16:9', '4:3']) {
    const deck = richDeck('marmer', size);
    const { zip, texts, overrides } = await checkPackage(await PPTX.writePptx(deck, { title: 'Jaarverslag & meer' }));
    const pres = X.parse(texts.get('ppt/presentation.xml'));
    const sz = pres.child('sldSz');
    assert.deepEqual([sz.attr('cx'), sz.attr('cy')], size === '4:3' ? ['9144000', '6858000'] : ['9144000', '5143500']);
    assert.equal(pres.child('sldIdLst').children('sldId').length, 8);
    assert.equal(pres.child('sldMasterIdLst').children().length, 1, 'één diamodel');
    for (let i = 1; i <= 8; i++) assert.ok(zip.has('ppt/slides/slide' + i + '.xml'), 'dia ' + i);
    has(texts.get('ppt/slides/slide8.xml'), /<p:sld [^>]*show="0"/, 'de verborgen dia');
    /* Notities bij dia 1, 4 en 8, met één notitiemodel. */
    assert.equal(zip.names.filter((n) => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(n)).length, 3);
    assert.ok(zip.has('ppt/notesMasters/notesMaster1.xml'));
    /* Vier grafieken, elk met de gegevens als werkmap erbij. */
    const charts = zip.names.filter((n) => /^ppt\/charts\/chart\d+\.xml$/.test(n));
    assert.equal(charts.length, 4);
    for (const c of charts) assert.equal(overrides.get('/' + c), 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml');
    const books = zip.names.filter((n) => /^ppt\/embeddings\/.*\.xlsx$/.test(n));
    assert.equal(books.length, 4);
    const book = await Z.read(await zip.bytes(books[0]));
    assert.ok(book.has('xl/workbook.xml') && book.has('xl/worksheets/sheet1.xml'), 'de werkmap bij de grafiek is een echte werkmap');
    /* De afbeeldingen: png, jpg en svg (met een png voor oudere programma's), elk één keer. */
    const media = zip.names.filter((n) => /^ppt\/media\//.test(n)).map((n) => n.slice(n.lastIndexOf('.') + 1)).sort();
    assert.deepEqual(media, ['jpg', 'png', 'png', 'svg'], 'dezelfde afbeelding twee keer op een dia staat er één keer in');
    has(texts.get('docProps/core.xml'), /<dc:title>Jaarverslag &amp; meer<\/dc:title>/);
    has(texts.get('ppt/theme/theme1.xml'), /<a:theme [^>]*name="Pillar Marmer"/);
  }
});

test('schrijven: vormen, lijnen, tabel en overgang staan er zoals PowerPoint ze kent', async () => {
  const { texts } = await checkPackage(await PPTX.writePptx(richDeck('marmer', '16:9'), {}));
  const shapes = texts.get('ppt/slides/slide3.xml');
  for (const prst of ['rect', 'roundRect', 'ellipse', 'triangle', 'rtTriangle', 'diamond', 'pentagon', 'hexagon', 'star5', 'heart', 'plus', 'chevron', 'rightArrow', 'leftArrow',
    'upArrow', 'downArrow', 'leftRightArrow', 'wedgeRoundRectCallout', 'wedgeEllipseCallout']) {
    assert.ok(shapes.includes('<a:prstGeom prst="' + prst + '"'), 'de vorm ' + prst);
  }
  assert.equal((shapes.match(/<p:cxnSp>/g) || []).length, 4, 'vier lijnen als verbindingslijn');
  assert.equal((shapes.match(/<a:(headEnd|tailEnd) type="triangle"/g) || []).length, 4, 'pijlpunten: einde, begin en beide');
  has(shapes, /<a:prstDash val="(sysDot|dot|sysDash|dash)"/);
  has(shapes, /<p:ph type="title"/, 'de titel is een tijdelijke aanduiding van de indeling');
  const pictures = texts.get('ppt/slides/slide4.xml');
  has(pictures, /<a:srcRect l="25000" t="10000" r="0" b="20000"\/>/, 'bijsnijden in duizendsten van procenten');
  has(pictures, /<p:grpSp>/, 'de groep');
  has(pictures, /<a:alphaModFix amt="40000"\/>/, 'een doorzichtige afbeelding');
  const table = texts.get('ppt/slides/slide5.xml');
  has(table, /<a:tblPr firstRow="1" bandRow="1"/);
  assert.equal((table.match(/<a:tr /g) || []).length, 6, 'vier plus twee rijen');
  has(texts.get('ppt/slides/slide1.xml'), /<p:transition[^>]*>\s*<p:fade/);
  has(texts.get('ppt/slides/slide2.xml'), /<p:timing>/, 'de animaties');
  assert.ok(!texts.get('ppt/slides/slide3.xml').includes('<p:timing>'), 'geen tijdlijn zonder animaties');
  /* De voettekst en het dianummer staan op elke dia behalve de titeldia. */
  assert.ok(!/type="(ftr|sldNum)"/.test(texts.get('ppt/slides/slide1.xml')));
  has(texts.get('ppt/slides/slide2.xml'), /type="ftr"[\s\S]*Pillar BV — jaarverslag/);
  has(texts.get('ppt/slides/slide2.xml'), /type="sldNum"/);
});

test('schrijven: vreemde invoer geeft toch een geldig bestand', async () => {
  for (const data of [null, {}, { slides: [] }, { theme: 'bestaat-niet', slides: [null, { els: 'nee' }] }]) {
    const bytes = await PPTX.writePptx(data, {});
    await checkPackage(bytes);
    const back = await PPTX.readPptx(bytes);
    assert.ok(back.slides.length >= 1, 'er is altijd minstens één dia');
  }
  const odd = {
    theme: 'marmer', slides: [{
      els: [
        { type: 'onbekend', x: 1, y: 1, w: 10, h: 10 }, null,
        { type: 'image', src: 'https://example.org/foto.png', x: 10, y: 20, w: 300, h: 200 },
        { type: 'image', src: 'data:text/plain;base64,QQ==', x: 10, y: 20, w: 30, h: 40 },
        { type: 'shape', shape: 'bestaat-niet', x: -50, y: 9999, w: 0, h: -5, fill: 'javascript:alert(1)', html: '<script>x</script>ok' },
        { type: 'table', x: 0, y: 0, w: 100, h: 50, cells: [] },
        { type: 'chart', x: 0, y: 0, w: 100, h: 50, kind: 'taart', series: 'nee' },
        { type: 'text', x: 5, y: 5, w: 100, h: 30, html: '<b>niet gesloten', fs: 'groot', color: 'rood' },
      ],
      anims: [{ el: 'bestaat-niet', kind: 'in', fx: 'fade' }], trans: { type: 'raar' },
    }],
  };
  const bytes = await PPTX.writePptx(odd, { title: '' });
  const { zip } = await checkPackage(bytes);
  assert.ok(!zip.names.some((n) => /media/.test(n)), 'een afbeelding van internet of een tekstbestand wordt niet ingesloten');
  const back = await PPTX.readPptx(bytes);
  assert.equal(back.slides.length, 1);
  /* De afbeelding van internet staat er als vak met het adres, zodat de plek zichtbaar blijft. */
  assert.ok(back.slides[0].els.some((e) => /example\.org\/foto\.png/.test(e.html || '')));
});

/* ---------- Bestanden die niet te lezen zijn ---------- */
test('lezen: duidelijke meldingen bij bestanden die geen presentatie zijn', async () => {
  await fails(PPTX.readPptx(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0])), PASSWORD);
  await fails(PPTX.readPptx(enc('gewoon wat tekst')), 'dit is geen PowerPoint-presentatie');
  await fails(PPTX.readPptx(new Uint8Array(0)), 'dit is geen PowerPoint-presentatie');
  await fails(PPTX.readPptx(new Uint8Array([0x50, 0x4b, 3, 4, 1, 2, 3, 4, 5])), 'het bestand is beschadigd');
  await fails(PPTX.readPptx(fixture('py.pptx').slice(0, 9000)), 'het bestand is beschadigd');
  await fails(PPTX.readPptx(await Z.write([{ name: 'word/document.xml', data: '<a/>' }])), 'dit is een Word-document, geen presentatie');
  await fails(PPTX.readPptx(await Z.write([{ name: 'xl/workbook.xml', data: '<a/>' }])), 'dit is een Excel-werkmap, geen presentatie');
  await fails(PPTX.readPptx(await Z.write([{ name: 'leesmij.txt', data: 'x' }])), 'dit bestand bevat geen presentatie');
  /* Een presentatie waar alle dia's uit zijn gehaald. */
  const empty = (await parts(fixture('py.pptx'))).map((p) => (p.name === 'ppt/presentation.xml'
    ? { name: p.name, data: new TextDecoder().decode(p.data).replace(/<p:sldIdLst>[\s\S]*<\/p:sldIdLst>/, '') } : p));
  await fails(PPTX.readPptx(await Z.write(empty)), 'deze presentatie bevat geen dia\u2019s');
  for (const m of [PASSWORD, 'dit is geen PowerPoint-presentatie', 'het bestand is beschadigd']) {
    assert.match(m, /^[a-z]/, 'de melding begint met een kleine letter');
    assert.ok(!m.endsWith('.'), 'en eindigt zonder punt');
  }
});

test('lezen: wat verviel, staat in info.notes', async () => {
  /* Het bestand van python-pptx zelf geeft niets te melden. */
  const quiet = { name: 'py.pptx' };
  await PPTX.format.read(fixture('py.pptx'), quiet);
  assert.equal(quiet.notes, undefined);
  /* Dezelfde presentatie met de afbeelding als Windows-tekening (emf), een macro en een animatie op een onderdeel dat er niet is. */
  const emf = new Uint8Array(100);
  emf.set([1, 0, 0, 0, 88, 0, 0, 0]);
  emf.set(enc(' EMF'), 40);
  const changed = (await parts(fixture('py.pptx'))).map((p) => {
    if (/^ppt\/media\/image1\.png$/.test(p.name)) return { name: p.name, data: emf };
    if (p.name === 'ppt/slides/slide2.xml') {
      const timing = '<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" nodeType="tmRoot"><p:childTnLst><p:seq><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>' +
        '<p:par><p:cTn id="3" presetID="1" presetClass="emph" nodeType="clickEffect"><p:childTnLst><p:set><p:cBhvr><p:cTn id="4" dur="1"/><p:tgtEl><p:spTgt spid="2"/></p:tgtEl></p:cBhvr></p:set></p:childTnLst></p:cTn></p:par>' +
        '</p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>';
      return { name: p.name, data: new TextDecoder().decode(p.data).replace('</p:sld>', timing + '</p:sld>') };
    }
    return p;
  });
  changed.push({ name: 'ppt/vbaProject.bin', data: new Uint8Array([1, 2, 3]) });
  const info = { name: 'py.pptm' };
  const d = await PPTX.format.read(await Z.write(changed), info);
  assert.deepEqual(info.notes, [
    'een afbeelding in een formaat dat Pillar niet kent is vervangen door een leeg vak',
    'een animatie die Pillar niet kent is weggelaten',
    'macro\u2019s zijn niet overgenomen',
  ]);
  for (const n of info.notes) assert.match(n, /^[a-z].*[^.]$/, 'kleine letter, zonder punt');
  /* Het lege vak staat op de plek van de afbeelding. */
  const place = d.slides[1].els[4];
  box(place, 576, 252, 144, 72, 'het lege vak');
  assert.notEqual(place.src, 'data:image/png;base64,' + PIC_PNG);
  assert.equal(d.slides[1].anims, undefined);
});

test('lezen: de eigen schrijver geeft niets te melden', async () => {
  const info = {};
  await PPTX.format.read(await PPTX.format.write(richDeck('marmer', '16:9'), {}), info);
  assert.equal(info.notes, undefined);
  /* En de afbeelding is na het schrijven nog dezelfde. */
  const back = await PPTX.readPptx(await PPTX.writePptx({ theme: 'marmer', slides: [{ els: [{ type: 'image', x: 0, y: 0, w: 120, h: 80, src: png }] }] }, {}));
  assert.equal(back.slides[0].els[0].src, png);
});
