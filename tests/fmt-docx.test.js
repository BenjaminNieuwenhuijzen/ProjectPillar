/* Tests van de omzetter voor Word-documenten (.docx): echte bestanden van python-docx en LibreOffice, een
   document zoals Word het schrijft, heen en terug door de eigen schrijver, de geldigheid van wat geschreven
   wordt en de meldingen bij bestanden die niet te lezen zijn. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const DOCX = require('../js/fmt-docx.js');
const Z = require('../js/zip.js');
const X = require('../js/xml.js');
const { fixture, PNG, png, sampleDoc } = require('./write-fixtures.js');

const enc = (s) => new TextEncoder().encode(s);
const count = (text, re) => (text.match(re) || []).length;
const strip = (html) => html.replace(/<[^>]+>/g, '');
const PASSWORD = /met een wachtwoord beveiligd/;
const EMPTY = { left: '', center: '', right: '' };

test('python-docx: koppen, tekstopmaak, lijsten en uitlijning komen over', async () => {
  const d = await DOCX.read(fixture('py.docx'), { name: 'pydocx.docx' });
  assert.equal(d.v, 2);
  const h = d.html;
  assert.match(h, /^<p class="title">Projectplan Zonnepark<\/p><p class="subtitle">Een ondertitel voor het plan<\/p><h1 id="h-[a-z0-9]+">1\. Inleiding<\/h1>/);
  assert.match(h, /<h2 id="h-[a-z0-9]+">Doelen<\/h2>/);
  assert.match(h, /<h3 id="h-[a-z0-9]+">Fase 1<\/h3>/);
  assert.ok(h.includes('<b>vet</b>, <i>cursief</i>, <u>onderstreept</u>, <span style="color:#c00000">rood</span>, <span style="font-size:18pt">groot</span>, ' +
    '<span style="background-color:#ffff00">gemarkeerd</span>, <span style="font-family:\'Courier New\', Courier, monospace">Courier</span> en x<sup>2</sup>.'), 'de tekstopmaak');
  assert.ok(h.includes('Zie <a href="https://example.org/zon">de projectsite</a> voor meer.'), 'de koppeling, zonder de kleur van de koppelingsstijl');
  /* "List Bullet 2" wordt een niveau dieper in dezelfde lijst. */
  assert.ok(h.includes('<ul><li>Opwekken van 5 MW</li><li>Draagvlak in de buurt</li><li>Oplevering in 2027<ul><li>Subpunt onder het laatste</li></ul></li></ul>'));
  assert.ok(h.includes('<ol><li>Vergunning aanvragen</li><li>Aanbesteden</li><li>Bouwen</li></ol>'));
  assert.ok(h.includes('<p style="text-align:center">Gecentreerde alinea</p>'));
  assert.match(h, /<p style="text-align:justify;line-height:2\.3;margin-left:1cm;text-indent:0\.5cm">Uitgevulde alinea/);
  assert.ok(h.includes('<blockquote>Een citaat van iemand.</blockquote>'));
});

test('python-docx: tabellen, afbeelding, pagina-einden, opmerking, pagina en kop- en voettekst', async () => {
  const d = await DOCX.read(fixture('py.docx'), {});
  const h = d.html;
  assert.equal(count(h, /<table>/g), 2);
  assert.ok(h.includes('<tr><th>Post</th><th>Bedrag</th><th>Opmerking</th></tr>'), 'de eerste rij van een opgemaakte tabel is de kop');
  assert.ok(h.includes('<tr><td>Totaal</td><td colspan="2">€ 2.400.000</td></tr>'), 'horizontaal samengevoegd');
  assert.ok(h.includes('<tr><td rowspan="2">Verticaal samengevoegd</td><td>b1</td></tr><tr><td>b2</td></tr><tr><td>a3</td><td>b3</td></tr>'), 'verticaal samengevoegd');
  /* De afbeelding: dezelfde bytes, met de breedte uit het document (6 cm = 227 px). */
  assert.ok(h.includes('<img src="data:image/png;base64,' + PNG + '" alt="" style="width:227px">'));
  /* Een pagina-einde in de tekst en een nieuwe sectie geven elk een nieuwe pagina, zonder lege alinea erna. */
  assert.equal(count(h, /<hr class="pb">/g), 2);
  assert.match(h, /<p>Voor het pagina-einde\.<\/p><hr class="pb"><h1 id="h-[a-z0-9]+">Planning<\/h1>/);
  assert.match(h, /<hr class="pb"><h1 id="h-[a-z0-9]+">Bijlage<\/h1><p>Liggende bijlage\.<\/p>$/);
  assert.equal(d.comments.length, 1);
  assert.equal(d.comments[0].author, 'Sanne Jansen');
  assert.equal(d.comments[0].text, 'Is dit zo?');
  assert.ok(h.includes('<span class="cmt" data-cmt="' + d.comments[0].id + '">Een alinea met een opmerking erbij.</span>'));
  /* De instelling van de eerste sectie geldt voor het hele document. */
  assert.deepEqual(d.page, { size: 'A4', orientation: 'portrait', margins: { top: 25, right: 20, bottom: 20, left: 30 } });
  assert.deepEqual(d.header, { left: 'Gemeente Voorbeeld', center: '', right: 'Concept' });
  assert.deepEqual(d.footer, { left: '', center: 'Pagina {pagina} van {paginas}', right: '' });
  assert.equal(d.firstPage.different, false);
});

test('zoals Word het schrijft: wijzigingen, velden, inhoudsopgave, noten, tekstvak en afbeeldingen', async () => {
  const d = await DOCX.read(fixture('word.docx'), {});
  const h = d.html;
  /* De inhoudsopgave wordt het blok van Write, met de paginanummers die in het bestand stonden. */
  assert.match(h, /<div class="toc"><p class="toc-title">Inhoud<\/p><p class="toc-l1"><a href="#(h-[a-z0-9]+)">Samenvatting<\/a><span class="toc-page">2<\/span><\/p>/);
  assert.match(h, /<p class="toc-l2"><a href="#h-[a-z0-9]+">1\. Details<\/a><span class="toc-page">3<\/span><\/p><\/div><hr class="pb"><h1/);
  /* Ingevoegde tekst blijft, verwijderde tekst valt weg; voetnoot en eindnoot worden voetnoten van Write. */
  assert.match(h, /<p>De omzet steeg met 5%\.<sup class="fn-ref" data-fn="[a-z0-9]+">1<\/sup> En meer\.<sup class="fn-ref" data-fn="[a-z0-9]+">2<\/sup><\/p>/);
  assert.ok(!/daalde/.test(h));
  assert.match(h, /<ol class="footnotes"><li data-fn="[a-z0-9]+">Bron: jaarcijfers\.<\/li><li data-fn="[a-z0-9]+">Een eindnoot\.<\/li><\/ol>$/);
  /* Een koppeling als veld, een koppeling naar een bladwijzer op een kop, een datumveld en een symbool. */
  const id2 = /<h2 id="(h-[a-z0-9]+)">1\. Details<\/h2>/.exec(h)[1];
  assert.ok(h.includes('<p>Zie <a href="https://example.com/rapport">het rapport</a> of <a href="#' + id2 + '">de details</a>. Datum: 22-12-2026. Symbool: ✓ klaar.</p>'));
  assert.ok(h.includes('<p>Regel een<br>Regel twee<span style="white-space:pre">\t</span>na tab\u2011x</p>'));
  /* Het tekstvak komt als alinea na de alinea waar het aan hangt; de fallback telt niet dubbel. */
  assert.ok(h.includes('<p>Alinea naast het tekstvak.</p><p>Tekst in een tekstvak</p>'));
  assert.equal(count(h, /Tekst in een tekstvak/g), 1);
  /* Zwevende afbeelding en oude VML-afbeelding komen over; een emf-afbeelding niet. */
  assert.equal(count(h, /<img /g), 2);
  assert.ok(h.includes('alt="Zwevend blok" style="width:120px">Tekst bij zwevende afbeelding.'));
  assert.ok(h.includes('alt="Oud" style="width:80px">'));
});

test('zoals Word het schrijft: lijsten met eigen begin, geneste tabel, secties en eerste pagina', async () => {
  const info = { name: 'word.docx', title: 'word' };
  const d = await DOCX.read(fixture('word.docx'), info);
  /* Wat verviel of anders werd, meldt de lezer in gewone zinnen; de app toont ze na het importeren. */
  assert.deepEqual(info.notes, [
    'bijgehouden wijzigingen zijn doorgevoerd: ingevoegde tekst staat erin, verwijderde tekst niet',
    '1 afbeelding in een formaat dat Pillar niet kent is overgeslagen',
    'het document heeft secties met een eigen pagina-instelling; die van de eerste sectie geldt nu voor het hele document',
    '1 tekstvak staat als gewone alinea in de tekst',
    'eindnoten zijn voetnoten geworden',
  ]);
  assert.equal(info.title, 'word', 'de naam van het bestand blijft de titel');
  const plain = { name: 'lo.docx' };
  await DOCX.read(fixture('lo.docx'), plain);
  assert.equal(plain.notes, undefined, 'geen meldingen als er niets verviel');
  const h = d.html;
  assert.ok(h.includes('<ol type="A" start="3"><li>Alfa</li><li>Bravo<ul><li>Sub a</li></ul></li></ol><p>Tussentekst zonder nummer</p><ol type="A" start="5"><li>Charlie loopt door</li></ol>'));
  assert.ok(h.includes('<tr><th style="width:33.3%">Kop A</th><th style="width:44.4%">Kop B</th><th style="width:22.2%">Kop C</th></tr>'));
  assert.ok(h.includes('<tr><td rowspan="2">samen</td><td colspan="2" style="background-color:#ffe699">breed</td></tr>'));
  assert.ok(h.includes('<td><p>met tabel:</p><table><tbody><tr><td>n1</td><td>n2</td></tr></tbody></table></td><td style="text-align:right">rechts</td>'));
  assert.ok(h.includes('<p>Slot van sectie een.</p><hr class="pb"><p>Tweede sectie, liggend.</p>'));
  assert.deepEqual(d.page, { size: 'Letter', orientation: 'portrait', margins: { top: 25.4, right: 19.1, bottom: 25.4, left: 19.1 } });
  /* Positie-tabs verdelen de koptekst over links, midden en rechts; velden worden de codes van Write. */
  assert.deepEqual(d.header, { left: 'Bedrijf BV', center: '{titel}', right: '{datum}' });
  assert.deepEqual(d.footer, { left: '', center: '', right: 'Pagina {pagina} / {paginas}' });
  assert.deepEqual(d.firstPage, { different: true, header: { left: '', center: 'Alleen eerste pagina', right: '' }, footer: EMPTY });
});

test('LibreOffice: een door LibreOffice geschreven .docx leest als het oorspronkelijke document', async () => {
  const d = await DOCX.read(fixture('lo.docx'), {});
  const h = d.html;
  assert.match(h, /^<p class="title">Jaarverslag 2026<\/p><p class="subtitle">Pillar BV · december 2026<\/p><div class="toc">/);
  /* De bladwijzers die Pillar bij koppen schreef, geven de koppen hun oude id terug. */
  assert.ok(h.includes('<p class="toc-l1"><a href="#h-a1">Inleiding</a><span class="toc-page">2</span></p><p class="toc-l2"><a href="#h-a2">Achtergrond</a><span class="toc-page">2</span></p>'));
  assert.ok(h.includes('<h1 id="h-a1">Inleiding</h1>') && h.includes('<h2 id="h-a2">Achtergrond</h2>') && h.includes('<h1 id="h-a3">Cijfers</h1>'));
  assert.ok(h.includes('<u>onderstreepte</u> en <s>doorgehaalde</s> tekst met <span style="color:#c8325e">kleur</span>, <span style="background-color:#fbedc4">markering</span>'));
  assert.ok(h.includes('E=mc<sup>2</sup> en H<sub>2</sub>O. Zie <a href="https://www.voorbeeld.nl/">de website</a> of ga naar <a href="#h-a3">Cijfers</a>.<sup class="fn-ref"'));
  assert.match(h, /<p style="text-align:justify;line-height:(2|1\.99);margin-left:1cm;text-indent:0\.5cm">Lorem ipsum/);
  assert.ok(h.includes('<blockquote>Een citaat dat iets zegt.</blockquote><pre>function hallo() {\n  return \'wereld\';\n}</pre>'));
  assert.ok(h.includes('<ul><li>Eerste punt</li><li>Tweede punt<ul><li>Genest a</li><li>Genest b</li></ul></li><li>Derde punt</li></ul><ol><li>Stap een</li><li>Stap twee<ol><li>Substap</li></ol></li><li>Stap drie</li></ol><hr><h1'));
  assert.ok(h.includes('<tr><th style="width:40%">Kwartaal</th><th style="width:30%">Omzet</th><th style="width:30%">Winst</th></tr><tr><td>Q1</td><td style="text-align:right">€ 10.000</td>'));
  assert.ok(h.includes('<tr><td rowspan="2">Q2 en Q3</td><td style="background-color:#e3f1e8">€ 12.000</td><td>€ 1.500</td></tr><tr><td colspan="2" style="text-align:center">samengevoegd</td></tr>'));
  assert.ok(h.includes('<img src="data:image/png;base64,' + PNG + '" alt="Blokje" style="width:50%">'));
  assert.ok(h.includes('<p class="keep-next">Blijft bij de volgende.</p>'));
  assert.match(h, /<ol class="footnotes"><li data-fn="[a-z0-9]+">De eerste voetnoot\.<\/li><li data-fn="[a-z0-9]+">De tweede<br>met twee regels\.<\/li><\/ol>$/);
  assert.deepEqual(d.page, { size: 'A4', orientation: 'portrait', margins: { top: 25, right: 20, bottom: 25, left: 30 } });
  assert.deepEqual(d.header, { left: '{titel}', center: '', right: '{datum}' });
  assert.deepEqual(d.footer, { left: 'Pillar BV', center: '', right: 'Pagina {pagina} van {paginas}' });
  assert.deepEqual(d.firstPage, { different: true, header: EMPTY, footer: { left: '', center: 'Vertrouwelijk', right: '' } });
  /* LibreOffice bewaart in een .docx niet waarop een antwoord antwoordt: het antwoord komt als eigen opmerking. */
  assert.deepEqual(d.comments.map((c) => [c.author, c.text, c.resolved]).sort(), [['Ik', 'Afgehandeld', true], ['Ik', 'Ja, nagekeken.', false], ['Sanne', 'Klopt dit cijfer?', false]]);
});

test('heen en terug: een document van Write komt gelijk terug uit de eigen .docx', async () => {
  const src = sampleDoc();
  const bytes = await DOCX.write(src, { title: 'Jaarverslag 2026' });
  assert.ok(bytes instanceof Uint8Array && bytes[0] === 0x50 && bytes[1] === 0x4b);
  const d = await DOCX.read(bytes, {});
  /* Alles behalve de id's van opmerkingen en voetnoten en de breedtes die Write zelf invult is gelijk. */
  const ids = (h) => h.replace(/data-(cmt|fn)="[a-z0-9]+"/g, 'data-$1=""');
  const expected = src.html.replace(/<th>(Omzet|Winst)/g, '<th style="width:30%">$1')
    .replace('</p></div>', '</p><p class="toc-l3"><a href="#h-d1">Een kop 3</a><span class="toc-page"></span></p></div>') // de opgave volgt de koppen
    .replace('<h3>', '<h3 id="h-d1">').replace('<h4>', '<h4 id="h-d2">');
  assert.equal(ids(d.html), ids(expected));
  assert.deepEqual(d.page, src.page);
  assert.deepEqual(d.header, src.header);
  assert.deepEqual(d.footer, src.footer);
  assert.deepEqual(d.firstPage, src.firstPage);
  assert.deepEqual(d.comments.map(({ id, ...rest }) => rest), src.comments.map(({ id, ...rest }) => rest), 'opmerkingen met antwoorden en afgehandeld');
  for (const c of d.comments) assert.ok(d.html.includes('data-cmt="' + c.id + '"'));
  /* Nog een keer heen en terug verandert niets meer. */
  const again = await DOCX.read(await DOCX.write(d, { title: 'Jaarverslag 2026' }), {});
  assert.deepEqual(again, d);
});

test('heen en terug: afbeeldingen houden hun bytes, in png, jpeg en gif, en hun maat', async () => {
  const jpeg = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAACAAMBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64'));
  const gif = Uint8Array.from(Buffer.from('R0lGODlhBAACAIAAAP8AAAAA/ywAAAAABAACAAACA4RvBQA7', 'base64'));
  const url = (type, b) => 'data:' + type + ';base64,' + Buffer.from(b).toString('base64');
  const html = '<p><img src="' + url('image/png', png()) + '" alt="Een" style="width:75%"><img src="' + url('image/jpeg', jpeg) + '" alt="Twee" style="width:90px"><img src="' + url('image/gif', gif) + '" alt="Drie"></p>';
  const bytes = await DOCX.write({ v: 2, html }, { title: 'Beeld' });
  const zip = await Z.read(bytes);
  const media = zip.names.filter((n) => n.startsWith('word/media/')).sort();
  assert.deepEqual(media, ['word/media/image1.png', 'word/media/image2.jpeg', 'word/media/image3.gif']);
  assert.deepEqual(await zip.bytes('word/media/image1.png'), png());
  assert.deepEqual(await zip.bytes('word/media/image2.jpeg'), jpeg);
  assert.deepEqual(await zip.bytes('word/media/image3.gif'), gif);
  /* De maat in het document: 75% van de regel (A4 met standaardmarges: 601 px), 90 px breed, en de eigen maat van 4 × 2 px. */
  const doc = await zip.text('word/document.xml');
  const sizes = [...doc.matchAll(/<wp:extent cx="(\d+)" cy="(\d+)"\/>/g)].map((m) => [Math.round(m[1] / 9525), Math.round(m[2] / 9525)]);
  assert.deepEqual(sizes, [[451, 226], [90, 60], [4, 2]]);
  const d = await DOCX.read(bytes, {});
  assert.ok(d.html.includes('<img src="' + url('image/png', png()) + '" alt="Een" style="width:75%">'));
  assert.ok(d.html.includes('<img src="' + url('image/jpeg', jpeg) + '" alt="Twee" style="width:90px">'));
  assert.ok(d.html.includes('<img src="' + url('image/gif', gif) + '" alt="Drie" style="width:4px">'));
});

/* Controleert het pakket: elke verwijzing wijst naar een bestaand onderdeel, elk onderdeel heeft een type,
   en alle XML is welgevormd. Zo opent Word het zonder herstelmelding. */
async function checkPackage(bytes) {
  const zip = await Z.read(bytes);
  const types = X.parse(await zip.text('[Content_Types].xml'));
  const defaults = new Map(types.children('Default').map((n) => [n.attr('Extension').toLowerCase(), n.attr('ContentType')]));
  const overrides = new Map(types.children('Override').map((n) => [n.attr('PartName'), n.attr('ContentType')]));
  for (const name of zip.names) {
    if (name === '[Content_Types].xml') continue;
    const ext = name.split('.').pop().toLowerCase();
    assert.ok(overrides.has('/' + name) || defaults.has(ext), 'een inhoudstype voor ' + name);
  }
  const parsed = {};
  for (const name of zip.names) if (/\.(xml|rels)$/.test(name)) parsed[name] = X.parse(await zip.text(name));
  for (const part of overrides.keys()) assert.ok(zip.has(part.slice(1)), 'het onderdeel ' + part + ' bestaat');
  const targets = [];
  for (const name of Object.keys(parsed).filter((n) => n.endsWith('.rels'))) {
    const base = name.replace(/_rels\/[^/]+$/, '');
    const ids = new Set();
    for (const r of parsed[name].children('Relationship')) {
      assert.ok(!ids.has(r.attr('Id')), 'unieke id ' + r.attr('Id'));
      ids.add(r.attr('Id'));
      if (r.attr('TargetMode') === 'External') continue;
      const target = base + r.attr('Target');
      assert.ok(zip.has(target), name + ' verwijst naar ' + target);
      targets.push(target);
    }
  }
  /* Elke r:id en r:embed in het document staat in de verwijzingen. */
  const rels = new Set(parsed['word/_rels/document.xml.rels'].children('Relationship').map((r) => r.attr('Id')));
  const doc = await zip.text('word/document.xml');
  for (const m of doc.matchAll(/r:(?:id|embed)="([^"]+)"/g)) assert.ok(rels.has(m[1]), 'verwijzing ' + m[1]);
  for (const name of zip.names) if (!/^(\[Content_Types\]\.xml|_rels\/\.rels|word\/_rels\/document\.xml\.rels)$/.test(name)) assert.ok(targets.includes(name), name + ' is ergens aan gekoppeld');
  return { zip, parsed, doc };
}

test('geschreven .docx: een geldig pakket met echte stijlen, lijsten, velden, voetnoten en opmerkingen', async () => {
  const { zip, parsed, doc } = await checkPackage(await DOCX.write(sampleDoc(), { title: 'Jaarverslag 2026' }));
  for (const part of ['word/document.xml', 'word/styles.xml', 'word/settings.xml', 'word/numbering.xml', 'word/footnotes.xml', 'word/comments.xml', 'word/commentsExtended.xml',
    'word/header1.xml', 'word/footer1.xml', 'word/footer2.xml', 'word/media/image1.png', 'docProps/core.xml', 'docProps/app.xml']) assert.ok(zip.has(part), part);
  /* Ingebouwde stijlen onder de naam die Word kent. */
  const names = parsed['word/styles.xml'].children('style').map((s) => s.child('name').attr('val'));
  for (const n of ['Normal', 'Title', 'Subtitle', 'heading 1', 'heading 2', 'heading 3', 'heading 4', 'Quote', 'HTML Preformatted', 'List Paragraph', 'Hyperlink',
    'footnote text', 'footnote reference', 'header', 'footer', 'TOC Heading', 'toc 1', 'Table Grid']) assert.ok(names.includes(n), 'stijl ' + n);
  assert.equal(count(doc, /<w:pStyle w:val="Heading1"\/>/g), 2);
  assert.ok(doc.includes('<w:pStyle w:val="Title"/>') && doc.includes('<w:pStyle w:val="Quote"/>') && doc.includes('<w:pStyle w:val="HTMLPreformatted"/>'));
  /* Twee lijsten, elk met een eigen nummering en een tweede niveau. */
  assert.equal(parsed['word/numbering.xml'].children('num').length, 2);
  assert.equal(count(doc, /<w:numPr><w:ilvl w:val="1"\/>/g), 3);
  /* Tabel met samengevoegde cellen en celkleur. */
  assert.ok(doc.includes('<w:gridSpan w:val="2"/>') && doc.includes('<w:vMerge w:val="restart"/>') && doc.includes('<w:vMerge/>') && doc.includes('w:fill="E3F1E8"'));
  /* Pagina-einde, sectie met formaat en marges, en een andere eerste pagina. */
  assert.ok(doc.includes('<w:pageBreakBefore/>'));
  assert.match(doc, /<w:sectPr><w:headerReference w:type="default" r:id="rId\d+"\/><w:footerReference w:type="default" r:id="rId\d+"\/><w:footerReference w:type="first" r:id="rId\d+"\/><w:pgSz w:w="11906" w:h="16838"\/><w:pgMar w:top="1417" w:right="1134" w:bottom="1417" w:left="1701" [^>]*\/><w:titlePg\/><\/w:sectPr><\/w:body>/);
  /* Echte velden in de kop- en voettekst, de inhoudsopgave als veld met verwijzingen naar de koppen. */
  assert.ok((await zip.text('word/header1.xml')).includes('<w:fldSimple w:instr=" TITLE ">') && (await zip.text('word/header1.xml')).includes('w:instr=" DATE \\@ &quot;d MMMM yyyy&quot; "'));
  const footer = await zip.text('word/footer1.xml');
  assert.ok(footer.includes('<w:fldSimple w:instr=" PAGE ">') && footer.includes('<w:fldSimple w:instr=" NUMPAGES ">') && footer.includes('<w:tab w:val="right"'));
  assert.ok(doc.includes(' TOC \\o "1-3" \\h \\z \\u ') && doc.includes('<w:hyperlink w:anchor="h_a1" w:history="1">') && doc.includes(' PAGEREF h_a3 \\h '));
  assert.ok(doc.includes('<w:bookmarkStart w:id="1" w:name="h_a1"/>'));
  /* Voetnoten: de twee scheidingslijnen die Word eist, en de twee noten. */
  const notes = parsed['word/footnotes.xml'].children('footnote');
  assert.deepEqual(notes.map((n) => n.attr('id')), ['-1', '0', '1', '2']);
  assert.equal(count(doc, /<w:footnoteReference w:id="\d"\/>/g), 2);
  /* Opmerkingen: drie (waarvan één antwoord), elk met een bereik in de tekst. */
  assert.equal(parsed['word/comments.xml'].children('comment').length, 3);
  assert.equal(count(doc, /<w:commentRangeStart /g), 3);
  assert.equal(count(doc, /<w:commentRangeEnd /g), 3);
  assert.equal(count(doc, /<w:commentReference /g), 3);
  const ex = parsed['word/commentsExtended.xml'].children('commentEx');
  assert.equal(ex.filter((e) => e.attr('paraIdParent')).length, 1);
  assert.equal(ex.filter((e) => e.attr('done') === '1').length, 1);
  assert.ok((await zip.text('docProps/core.xml')).includes('<dc:title>Jaarverslag 2026</dc:title>'));
});

test('geschreven .docx: de volgorde binnen alinea- en tekenopmaak is die van het schema', async () => {
  const html = '<p class="keep-next" style="text-align:center;line-height:2;margin-top:6pt;margin-left:1cm;text-indent:-0.5cm"><span style="font-family:Georgia;color:#112233;font-size:14pt;background-color:#ffeeaa"><b><i><u><s>x</s></u></i></b></span></p>';
  const zip = await Z.read(await DOCX.write({ v: 2, html }, { title: 'Volgorde' }));
  const doc = await zip.text('word/document.xml');
  const pPr = /<w:pPr>(.*?)<\/w:pPr>/.exec(doc)[1];
  assert.deepEqual([...pPr.matchAll(/<w:(\w+)/g)].map((m) => m[1]), ['keepNext', 'spacing', 'ind', 'jc']);
  assert.ok(pPr.includes('w:left="567" w:hanging="284"'));
  const rPr = /<w:rPr>(.*?)<\/w:rPr>/.exec(doc)[1];
  assert.deepEqual([...rPr.matchAll(/<w:(\w+)/g)].map((m) => m[1]), ['rFonts', 'b', 'bCs', 'i', 'iCs', 'strike', 'color', 'sz', 'szCs', 'u', 'shd']);
  /* Een leeg document en een document met alleen een pagina-einde blijven geldig. */
  for (const h of ['', '<hr class="pb">', '<table><tbody><tr><td></td></tr></tbody></table>', '<div class="toc"><p class="toc-title">Inhoud</p><p class="toc-empty">x</p></div>']) {
    const out = await DOCX.read(await DOCX.write({ v: 2, html: h }, { title: 'Leeg' }), {});
    assert.equal(out.v, 2);
  }
});

test('bijzondere tekens en lege onderdelen overleven de reis', async () => {
  const html = '<p>A &amp; B &lt;c&gt; "aanhaling" € ë 日本 \u{1F600} en\u00a0vast</p><p><br></p><p>  na  spaties  </p><table><tbody><tr><td><br></td><td>x</td></tr></tbody></table><p>Slot</p>';
  const d = await DOCX.read(await DOCX.write({ v: 2, html }, { title: 'T & <t>' }), {});
  assert.ok(d.html.startsWith('<p>A &amp; B &lt;c&gt; "aanhaling" € ë 日本 \u{1F600} en\u00a0vast</p><p><br></p><p>na spaties</p>'));
  assert.ok(d.html.includes('<tr><td><br></td><td>x</td></tr>'));
  assert.ok(strip(d.html).endsWith('xSlot'));
});

test('niet te lezen: een beveiligd bestand, een oud formaat, een ander zip-bestand en beschadigde inhoud', async () => {
  /* Een beveiligd Office-bestand is een OLE-container met een stroom "EncryptedPackage". */
  const ole = new Uint8Array(1024);
  ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  await assert.rejects(DOCX.read(ole, {}), /dit is geen Word-document \(\.docx\) maar een bestand in een ouder formaat/);
  [...'EncryptedPackage'].forEach((c, i) => {
    ole[600 + i * 2] = c.charCodeAt(0);
  });
  await assert.rejects(DOCX.read(ole, {}), PASSWORD);
  await assert.rejects(DOCX.read(enc('zomaar wat tekst'), {}), /dit is geen Word-document \(\.docx\) of het bestand is beschadigd/);
  const other = await Z.write([{ name: 'leesmij.txt', data: 'hallo' }]);
  await assert.rejects(DOCX.read(other, {}), /dit is geen Word-document \(\.docx\)$/);
  const odt = await Z.write([{ name: 'mimetype', data: 'application/vnd.oasis.opendocument.text', store: true }, { name: 'content.xml', data: '<x/>' }]);
  await assert.rejects(DOCX.read(odt, {}), /geef het de extensie \.odt/);
  const rels = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
  const broken = await Z.write([{ name: '_rels/.rels', data: rels }, { name: 'word/document.xml', data: 'geen xml <<<' }]);
  await assert.rejects(DOCX.read(broken, {}), /het document is beschadigd/);
  /* De meldingen passen achter "Kan … niet openen: ": kleine letter, geen punt aan het eind. */
  for (const bad of [ole, enc('x'), other, odt, broken]) {
    const err = await DOCX.read(bad, {}).catch((e) => e);
    assert.match(err.message, /^[a-z].*[^.]$/);
  }
});

test('het kleinste document: alleen een document.xml zonder stijlen of verwijzingen', async () => {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const doc = '<?xml version="1.0"?><w:document ' + W + '><w:body><w:p><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:r><w:t>Kop zonder stijl</w:t></w:r></w:p>' +
    '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Vet </w:t></w:r><w:r><w:t>en gewoon</w:t></w:r></w:p></w:body></w:document>';
  const bytes = await Z.write([{ name: 'word/document.xml', data: doc }]);
  const d = await DOCX.read(bytes, {});
  assert.match(d.html, /^<h1 id="h-[a-z0-9]+">Kop zonder stijl<\/h1><p><b>Vet <\/b>en gewoon<\/p>$/);
  assert.deepEqual(d.page.size, 'A4');
});
