/* Tests van de omzetter voor OpenDocument-tekst (.odt): echte bestanden van LibreOffice, heen en terug
   door de eigen schrijver, de geldigheid van wat geschreven wordt en de meldingen bij bestanden die niet
   te lezen zijn. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ODT = require('../js/fmt-odt.js');
const DOCX = require('../js/fmt-docx.js');
const Z = require('../js/zip.js');
const X = require('../js/xml.js');
const { fixture, PNG, png, sampleDoc } = require('./write-fixtures.js');

const enc = (s) => new TextEncoder().encode(s);
const count = (text, re) => (text.match(re) || []).length;
const MIME = 'application/vnd.oasis.opendocument.text';
const EMPTY = { left: '', center: '', right: '' };

/* Bouwt een kleine .odt uit losse XML, zoals LibreOffice die schrijft. */
const NS = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" ' +
  'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" ' +
  'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" ' +
  'xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" ' +
  'xmlns:loext="urn:org:documentfoundation:names:experimental:office:xmlns:loext:1.0"';
function mini(body, { auto = '', styles = null, mime = MIME, manifest = null, extra = [] } = {}) {
  const content = '<?xml version="1.0" encoding="UTF-8"?><office:document-content ' + NS + ' office:version="1.3"><office:automatic-styles>' + auto +
    '</office:automatic-styles><office:body><office:text>' + body + '</office:text></office:body></office:document-content>';
  const files = [{ name: 'mimetype', data: mime, store: true }, { name: 'content.xml', data: content }];
  if (styles) files.push({ name: 'styles.xml', data: '<?xml version="1.0" encoding="UTF-8"?><office:document-styles ' + NS + '>' + styles + '</office:document-styles>' });
  files.push({ name: 'META-INF/manifest.xml', data: manifest || '<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry manifest:full-path="/" manifest:media-type="' + mime + '"/></manifest:manifest>' });
  return Z.write(files.concat(extra));
}

test('LibreOffice: een .odt van LibreOffice leest als het oorspronkelijke document', async () => {
  const info = { name: 'lo.odt', title: 'lo' };
  const d = await ODT.read(fixture('lo.odt'), info);
  const h = d.html;
  assert.equal(d.v, 2);
  assert.equal(info.notes, undefined, 'niets vervallen, dus geen meldingen');
  assert.match(h, /^<p class="title">Jaarverslag 2026<\/p><p class="subtitle">Pillar BV · december 2026<\/p><div class="toc"><p class="toc-title">Inhoudsopgave<\/p>/);
  assert.ok(h.includes('<p class="toc-l1"><a href="#h-a1">Inleiding</a><span class="toc-page">2</span></p><p class="toc-l2"><a href="#h-a2">Achtergrond</a><span class="toc-page">2</span></p><p class="toc-l1"><a href="#h-a3">Cijfers</a><span class="toc-page">3</span></p>'));
  assert.ok(h.includes('</div><hr class="pb"><h1 id="h-a1">Inleiding</h1><p>Dit is een <b>vette</b>, <i>cursieve</i>, <u>onderstreepte</u> en <s>doorgehaalde</s> tekst met <span style="color:#c8325e">kleur</span>, ' +
    '<span style="background-color:#fbedc4">markering</span>, <span style="font-family:Georgia, serif">Georgia</span> en <span style="font-size:16pt">groot</span>. E=mc<sup>2</sup> en H<sub>2</sub>O. ' +
    'Zie <a href="https://www.voorbeeld.nl/">de website</a> of ga naar <a href="#h-a3">Cijfers</a>.<sup class="fn-ref" data-fn="fn1">1</sup></p><h2 id="h-a2">Achtergrond</h2>'));
  assert.match(h, /<p style="text-align:justify;line-height:(2|1\.99);margin-left:1cm;text-indent:0\.5cm">Lorem ipsum/);
  assert.ok(h.includes('<p style="text-align:center">Gecentreerd</p><p style="text-align:right">Rechts <span class="cmt resolved" data-cmt="'));
  assert.ok(h.includes('<blockquote>Een citaat dat iets zegt.</blockquote><pre>function hallo() {\n  return \'wereld\';\n}</pre>'));
  assert.ok(h.includes('<ul><li>Eerste punt</li><li>Tweede punt<ul><li>Genest a</li><li>Genest b</li></ul></li><li>Derde punt</li></ul><ol><li>Stap een</li><li>Stap twee<ol><li>Substap</li></ol></li><li>Stap drie</li></ol><hr><h1 id="h-a3">Cijfers</h1>'));
  assert.ok(h.includes('<table><tbody><tr><th style="width:40%">Kwartaal</th><th style="width:30%">Omzet</th><th style="width:30%">Winst</th></tr><tr><td>Q1</td><td style="text-align:right">€ 10.000</td><td style="text-align:right">€ 1.000</td></tr>' +
    '<tr><td rowspan="2">Q2 en Q3</td><td style="background-color:#e3f1e8">€ 12.000</td><td>€ 1.500</td></tr><tr><td colspan="2" style="text-align:center">samengevoegd</td></tr></tbody></table>'));
  assert.ok(h.includes('<p><img src="data:image/png;base64,' + PNG + '" alt="Blokje" style="width:50%"></p>'), 'de afbeelding met dezelfde bytes');
  assert.ok(h.includes('<p class="keep-next">Blijft bij de volgende.</p>'));
  assert.ok(h.endsWith('<ol class="footnotes"><li data-fn="fn1">De eerste voetnoot.</li><li data-fn="fn2">De tweede<br>met twee regels.</li></ol>'));
  assert.deepEqual(d.page, { size: 'A4', orientation: 'portrait', margins: { top: 25, right: 20, bottom: 25, left: 30 } });
  assert.deepEqual(d.header, { left: '{titel}', center: '', right: '{datum}' });
  assert.deepEqual(d.footer, { left: 'Pillar BV', center: '', right: 'Pagina {pagina} van {paginas}' });
  assert.deepEqual(d.firstPage, { different: true, header: EMPTY, footer: { left: '', center: 'Vertrouwelijk', right: '' } });
  /* Opmerkingen met hun antwoord en of ze zijn afgehandeld. */
  assert.deepEqual(d.comments.map(({ id, created, ...rest }) => rest), [
    { author: 'Sanne', text: 'Klopt dit cijfer?', resolved: false, replies: [{ author: 'Ik', text: 'Ja, nagekeken.', created: d.comments[0].replies[0].created }] },
    { author: 'Ik', text: 'Afgehandeld', resolved: true, replies: [] },
  ]);
  assert.ok(h.includes('<span class="cmt" data-cmt="' + d.comments[0].id + '">Duis aute irure dolor</span>'));
});

test('LibreOffice: de eigen stijlen van LibreOffice (Text body, Table Heading, lijsten) uit een webpagina', async () => {
  const d = await ODT.read(fixture('web.odt'), {});
  const h = d.html;
  assert.match(h, /^<h1 id="h-[a-z0-9]+">Hoofdstuk een<\/h1>/);
  /* "Text body" is krapper dan de standaardstijl: die afstanden komen mee. */
  assert.ok(h.includes('<p style="line-height:1.32;margin-bottom:7pt">Een alinea met <b>vet</b>, <i>cursief</i> en een <a href="https://example.org/">koppeling</a>.</p>'));
  assert.match(h, /<h2 id="h-[a-z0-9]+">Paragraaf<\/h2><ul><li[^>]*>Appel<\/li><li[^>]*>Peer<ul><li[^>]*>Conference<\/li><\/ul><\/li><\/ul><ol><li[^>]*>Een<\/li><li[^>]*>Twee<\/li><\/ol>/);
  assert.match(h, /<table><tbody><tr><th style="width:[\d.]+%">Naam<\/th><th style="width:[\d.]+%">Aantal<\/th><\/tr><tr><td>Bout<\/td><td>12<\/td><\/tr><tr><td colspan="2">Samen<\/td><\/tr><\/tbody><\/table>/);
  assert.ok(h.includes('<blockquote>Citaat uit het web</blockquote><pre>regel 1\n  regel 2</pre>'));
  assert.match(h, /<p style="text-align:center;[^"]*">Midden<\/p>$/);
  assert.deepEqual(d.page, { size: 'A4', orientation: 'portrait', margins: { top: 10, right: 10, bottom: 10, left: 20 } });
  assert.deepEqual(d.header, EMPTY);
});

test('LibreOffice: uit een Word-document omgezet, met eindnoot, tekstvak, geneste tabel en genummerde kop', async () => {
  const info = {};
  const d = await ODT.read(fixture('word.odt'), info);
  const h = d.html;
  assert.match(h, /<div class="toc"><p class="toc-title">Inhoud<\/p><p class="toc-l1"><a href="#h-[a-z0-9]+">Samenvatting<\/a><span class="toc-page">2<\/span><\/p><p class="toc-l2"><a href="#h-[a-z0-9]+">1\. Details<\/a><span class="toc-page">3<\/span><\/p><\/div><hr class="pb">/);
  assert.ok(h.includes('<p>De omzet steeg met 5%.<sup class="fn-ref" data-fn="fn1">1</sup> En meer.<sup class="fn-ref" data-fn="fn2">2</sup></p>'));
  assert.ok(!/daalde/.test(h), 'verwijderde tekst uit bijgehouden wijzigingen blijft weg');
  const id2 = /<h2 id="(h-[a-z0-9]+)">1\. Details<\/h2>/.exec(h)[1];
  assert.ok(h.includes('Zie <a href="https://example.com/rapport">het rapport</a> of <a href="#' + id2 + '">de details</a>. Datum: 22-12-2026. Symbool: ✓ klaar.</p>'));
  assert.ok(h.includes('<p>Regel een<br>Regel twee<span style="white-space:pre">\t</span>na tab\u2011x</p><p>Alinea naast het tekstvak.</p><p>Tekst in een tekstvak</p>'));
  assert.equal(count(h, /<img /g), 2);
  assert.ok(h.includes('alt="Zwevend blok" style="width:120px">Tekst bij zwevende afbeelding.'));
  assert.ok(h.includes('<ol type="A" start="3"><li>Alfa</li><li>Bravo<ul><li>Sub a</li></ul></li></ol><p>Tussentekst zonder nummer</p><ol type="A" start="5"><li>Charlie loopt door</li></ol>'));
  assert.ok(h.includes('<tr><th style="width:33.3%">Kop A</th><th style="width:44.4%">Kop B</th><th style="width:22.2%">Kop C</th></tr><tr><td rowspan="2">samen</td><td colspan="2" style="background-color:#ffe699">breed</td></tr>'));
  assert.match(h, /<td><p>met tabel:<\/p><table><tbody><tr><td[^>]*>n1<\/td><td[^>]*>n2<\/td><\/tr><\/tbody><\/table><\/td><td style="text-align:right">rechts<\/td>/);
  assert.ok(h.includes('<p>Slot van sectie een.</p><hr class="pb"><p>Tweede sectie, liggend.</p>'));
  assert.ok(h.endsWith('<ol class="footnotes"><li data-fn="fn1">Bron: jaarcijfers.</li><li data-fn="fn2">Een eindnoot.</li></ol>'));
  assert.equal(d.page.size, 'Letter');
  assert.deepEqual(d.page.margins, { top: 25.4, right: 19, bottom: 25.4, left: 19 });
  assert.deepEqual(d.header, { left: 'Bedrijf BV', center: '{titel}', right: '{datum}' });
  assert.deepEqual(d.footer, { left: '', center: '', right: 'Pagina {pagina} / {paginas}' });
  assert.deepEqual(d.firstPage, { different: true, header: { left: '', center: 'Alleen eerste pagina', right: '' }, footer: EMPTY });
  assert.deepEqual(info.notes, [
    'bijgehouden wijzigingen zijn doorgevoerd: ingevoegde tekst staat erin, verwijderde tekst niet',
    '1 afbeelding in een formaat dat Pillar niet kent is overgeslagen',
    'het document heeft pagina\'s met een eigen pagina-instelling; die van de eerste pagina geldt nu voor het hele document',
    '1 tekstvak staat als gewone alinea in de tekst',
    'eindnoten zijn voetnoten geworden',
  ]);
});

test('heen en terug: een document van Write komt gelijk terug uit de eigen .odt, en gelijk aan de .docx', async () => {
  const src = sampleDoc();
  const bytes = await ODT.write(src, { title: 'Jaarverslag 2026' });
  assert.ok(ODT.sniff(bytes));
  const d = await ODT.read(bytes, {});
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
  /* Nog een keer heen en terug verandert niets meer. */
  assert.deepEqual(await ODT.read(await ODT.write(d, { title: 'Jaarverslag 2026' }), {}), d);
  /* Dezelfde inhoud via Word-formaat geeft hetzelfde document (op de id's van opmerkingen na). */
  const viaWord = await DOCX.read(await DOCX.write(src, { title: 'Jaarverslag 2026' }), {});
  const same = (x) => JSON.stringify(x).replace(/[do]cm\d+/g, 'cm');
  assert.equal(same(viaWord), same(d));
  /* En van het ene formaat naar het andere. */
  const crossed = await ODT.read(await ODT.write(viaWord, { title: 'Jaarverslag 2026' }), {});
  assert.equal(same(crossed), same(d));
});

test('geschreven .odt: mimetype voorop en onverpakt, alles in het manifest, alle XML welgevormd', async () => {
  const bytes = await ODT.write(sampleDoc(), { title: 'Jaarverslag & meer' });
  /* Het eerste bestand in de zip heet "mimetype", is niet gecomprimeerd en bevat het type. */
  assert.equal(new TextDecoder().decode(bytes.subarray(30, 38)), 'mimetype');
  assert.equal(bytes[8] | (bytes[9] << 8), 0, 'opslaan zonder compressie');
  assert.equal(new TextDecoder().decode(bytes.subarray(38, 38 + MIME.length)), MIME);
  const zip = await Z.read(bytes);
  assert.deepEqual(zip.names.slice(0, 5), ['mimetype', 'META-INF/manifest.xml', 'content.xml', 'styles.xml', 'meta.xml']);
  const manifest = X.parse(await zip.text('META-INF/manifest.xml'));
  const listed = manifest.children('file-entry').map((e) => e.attr('manifest:full-path'));
  for (const name of zip.names) if (name !== 'mimetype' && name !== 'META-INF/manifest.xml') assert.ok(listed.includes(name), name + ' staat in het manifest');
  for (const path of listed) assert.ok(path === '/' || zip.has(path), path + ' bestaat');
  assert.equal(manifest.children('file-entry').find((e) => e.attr('manifest:full-path') === 'Pictures/image1.png').attr('manifest:media-type'), 'image/png');
  assert.deepEqual(await zip.bytes('Pictures/image1.png'), png(), 'de afbeelding houdt haar bytes');
  const content = await zip.text('content.xml');
  const styles = await zip.text('styles.xml');
  const meta = await zip.text('meta.xml');
  for (const xml of [content, styles, meta]) assert.doesNotThrow(() => X.parse(xml));
  assert.ok(meta.includes('<dc:title>Jaarverslag &amp; meer</dc:title>'));
  /* Elke stijl waarnaar de tekst verwijst, bestaat: in dit bestand of bij de vaste stijlen. */
  const defined = new Set([...content.matchAll(/<(?:style:style|text:list-style) style:name="([^"]+)"/g), ...styles.matchAll(/<(?:style:style|number:date-style|style:page-layout|style:master-page) style:name="([^"]+)"/g)].map((m) => m[1]));
  for (const xml of [content, styles]) {
    for (const m of xml.matchAll(/(?:text|table|draw|style):(?:style-name|parent-style-name|next-style-name|data-style-name|page-layout-name|visited-style-name|citation-style-name|citation-body-style-name)="([^"]+)"/g)) {
      assert.ok(defined.has(m[1]), 'stijl ' + m[1] + ' is gedefinieerd');
    }
  }
  /* Elke koppeling naar een kop heeft haar bladwijzer, elke opmerking haar einde. */
  for (const m of content.matchAll(/xlink:href="#([^"]+)"/g)) assert.ok(content.includes('<text:bookmark-start text:name="' + m[1] + '"/>'), 'bladwijzer ' + m[1]);
  const starts = [...content.matchAll(/<office:annotation office:name="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(starts.length, 3);
  for (const name of starts) assert.ok(content.includes('<office:annotation-end office:name="' + name + '"/>'));
});

test('geschreven .odt: koppen, lijsten, tabel, voetnoten, inhoudsopgave en pagina-indeling in OpenDocument-vorm', async () => {
  const zip = await Z.read(await ODT.write(sampleDoc(), { title: 'Jaarverslag 2026' }));
  const content = await zip.text('content.xml');
  const styles = await zip.text('styles.xml');
  assert.ok(content.includes('<text:p text:style-name="Title">Jaarverslag 2026</text:p><text:p text:style-name="Subtitle">'));
  assert.match(content, /<text:h text:style-name="P\d+" text:outline-level="1"><text:bookmark-start text:name="h_a1"\/>Inleiding<text:bookmark-end text:name="h_a1"\/><\/text:h>/);
  assert.ok(content.includes('<text:h text:style-name="Heading_20_2" text:outline-level="2">'));
  assert.ok(content.includes('fo:break-before="page"'), 'het pagina-einde staat op de alinea erna');
  /* Lijsten: echte lijsten met een lijst in het lijstpunt voor het tweede niveau. */
  assert.ok(content.includes('<text:list text:style-name="L1"><text:list-item><text:p text:style-name="List_20_Paragraph">Eerste punt</text:p></text:list-item><text:list-item><text:p text:style-name="List_20_Paragraph">Tweede punt</text:p><text:list><text:list-item>'));
  assert.ok(content.includes('<text:list-level-style-bullet text:level="1"') && content.includes('<text:list-level-style-number text:level="1" style:num-suffix="." style:num-format="1">'));
  /* Tabel: samengevoegde cellen met bedekte cellen op de plekken die ze innemen, en een kopregel. */
  assert.ok(content.includes('<table:table-header-rows><table:table-row>'));
  assert.ok(content.includes('table:number-rows-spanned="2"') && content.includes('table:number-columns-spanned="2"'));
  assert.equal(count(content, /<table:covered-table-cell\/>/g), 2);
  assert.ok(content.includes('fo:background-color="#e3f1e8"'));
  assert.ok(content.includes('<draw:frame draw:style-name="fr1" draw:name="Afbeelding 1" text:anchor-type="as-char" svg:width="226.77pt" svg:height="113.39pt"'), 'de helft van de regelbreedte');
  assert.match(content, /<text:note text:id="ftn1" text:note-class="footnote"><text:note-citation>1<\/text:note-citation><text:note-body><text:p text:style-name="Footnote">De eerste voetnoot\.<\/text:p>/);
  assert.ok(content.includes('De tweede<text:line-break/>met twee regels.'));
  assert.ok(content.includes('<text:table-of-content text:name="Inhoudsopgave1" text:protected="true">') && content.includes('<text:a xlink:type="simple" xlink:href="#h_a3" text:style-name="Index_20_Link" text:visited-style-name="Index_20_Link">Cijfers<text:tab/>3</text:a>'));
  assert.ok(content.includes('<text:span text:style-name="T') && content.includes('<text:a xlink:type="simple" xlink:href="https://www.voorbeeld.nl/" text:style-name="Internet_20_link"'));
  assert.ok(content.includes('loext:resolved="true"') && content.includes('loext:parent-name="pillar_cmt_1"'));
  /* Pagina: formaat en marges; de ruimte van kop- en voettekst hoort bij de marge van Write. */
  assert.match(styles, /fo:page-width="210mm" fo:page-height="297mm" style:num-format="1" style:print-orientation="portrait" fo:margin-top="29\.93pt" fo:margin-bottom="29\.93pt" fo:margin-left="30mm" fo:margin-right="20mm"/);
  assert.ok(styles.includes('<style:header-style><style:header-footer-properties fo:min-height="40.93pt"'));
  assert.ok(styles.includes('<style:header><text:p text:style-name="MP1"><text:title>Jaarverslag 2026</text:title><text:tab/><text:tab/><text:date '));
  assert.ok(styles.includes('<style:footer><text:p text:style-name="MP2">Pillar BV<text:tab/><text:tab/>Pagina <text:page-number text:select-page="current">1</text:page-number><text:s/>van <text:page-count>1</text:page-count></text:p></style:footer>' +
    '<style:footer-first><text:p text:style-name="MP2"><text:tab/>Vertrouwelijk</text:p></style:footer-first>'));
  for (const name of ['Standard', 'Title', 'Subtitle', 'Heading_20_1', 'Heading_20_4', 'Quotations', 'Preformatted_20_Text', 'Header', 'Footer', 'Footnote', 'Internet_20_link']) {
    assert.ok(styles.includes('<style:style style:name="' + name + '"'), 'stijl ' + name);
  }
});

test('zoals LibreOffice het schrijft: genummerde koppen, doorgenummerde lijst, spaties, opmerking zonder bereik', async () => {
  const auto = '<style:style style:name="P1" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:break-before="page" fo:text-align="end"/></style:style>' +
    '<style:style style:name="T1" style:family="text"><style:text-properties fo:font-weight="bold" fo:color="#ff0000"/></style:style>' +
    '<text:list-style style:name="L1"><text:list-level-style-number text:level="1" style:num-suffix="." style:num-format="i" text:start-value="2"/></text:list-style>';
  const styles = '<office:styles><style:style style:name="Standard" style:family="paragraph"/>' +
    '<style:style style:name="Heading_20_1" style:display-name="Heading 1" style:family="paragraph" style:parent-style-name="Standard" style:default-outline-level="1"><style:text-properties fo:font-weight="bold" fo:font-size="16pt"/></style:style>' +
    '<text:outline-style style:name="Outline"><text:outline-level-style text:level="1" style:num-format="1"/><text:outline-level-style text:level="2" style:num-format="1" text:display-levels="2"/></text:outline-style></office:styles>' +
    '<office:automatic-styles><style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="14.8cm" fo:page-height="21cm" fo:margin-top="1cm" fo:margin-bottom="2cm" fo:margin-left="1.5cm" fo:margin-right="1.5cm"/>' +
    '<style:header-style><style:header-footer-properties fo:min-height="1cm"/></style:header-style></style:page-layout>' +
    '<style:page-layout style:name="pm2"><style:page-layout-properties fo:page-width="14.8cm" fo:page-height="21cm" fo:margin-top="2cm" fo:margin-bottom="2cm" fo:margin-left="1.5cm" fo:margin-right="1.5cm"/></style:page-layout>' +
    '<style:style style:name="MP1" style:family="paragraph"><style:paragraph-properties fo:text-align="center"/></style:style></office:automatic-styles>' +
    '<office:master-styles><style:master-page style:name="First_20_Page" style:page-layout-name="pm2" style:next-style-name="Standard"><style:footer><text:p>Voorblad</text:p></style:footer></style:master-page>' +
    '<style:master-page style:name="Standard" style:page-layout-name="pm1"><style:header><text:p text:style-name="MP1">Blad <text:page-number>1</text:page-number></text:p></style:header></style:master-page></office:master-styles>';
  const body = '<text:tracked-changes/><text:h text:style-name="Heading_20_1" text:outline-level="1">Begin</text:h>' +
    '<text:h text:outline-level="2">Onderdeel</text:h><text:h text:style-name="Heading_20_1" text:outline-level="1">Vervolg</text:h>' +
    '<text:p>Een <text:span text:style-name="T1">rode</text:span><text:s text:c="3"/>ruimte<text:tab/>en\n   een   regel<text:line-break/>erna<text:soft-page-break/>.</text:p>' +
    '<text:list text:style-name="L1"><text:list-item><text:p>twee</text:p></text:list-item><text:list-item><text:p>drie</text:p><text:p>vervolg</text:p></text:list-item></text:list>' +
    '<text:p>ertussen</text:p><text:list text:style-name="L1" text:continue-numbering="true"><text:list-item><text:p>vier</text:p></text:list-item></text:list>' +
    '<text:p text:style-name="P1"><office:annotation><dc:creator>Piet</dc:creator><dc:date>2026-03-01T10:00:00Z</dc:date><text:p>Zonder bereik</text:p></office:annotation>Rechts op een nieuwe pagina</text:p>';
  const d = await ODT.read(await mini(body, { auto, styles }), {});
  /* De nummering van koppen staat niet in de tekst maar in de stijl; Pillar zet het nummer ervoor. */
  assert.match(d.html, /^<h1 id="h-[a-z0-9]+">1 Begin<\/h1><h2 id="h-[a-z0-9]+">1\.1 Onderdeel<\/h2><h1 id="h-[a-z0-9]+">2 Vervolg<\/h1>/);
  assert.ok(d.html.includes('<p>Een <span style="color:#ff0000"><b>rode</b></span> \u00a0 ruimte<span style="white-space:pre">\t</span>en een regel<br>erna.</p>'));
  assert.ok(d.html.includes('<ol type="i" start="2"><li>twee</li><li>drie<br>vervolg</li></ol><p>ertussen</p><ol type="i" start="4"><li>vier</li></ol>'));
  assert.ok(d.html.includes('<hr class="pb"><p style="text-align:right"><span class="cmt" data-cmt="ocm001">Rechts</span> op een nieuwe pagina</p>'));
  assert.deepEqual(d.comments, [{ id: 'ocm001', author: 'Piet', text: 'Zonder bereik', created: Date.UTC(2026, 2, 1, 10), resolved: false, replies: [] }]);
  /* A5; de hoogte van de koptekst telt bij de bovenmarge. */
  assert.deepEqual(d.page, { size: 'A5', orientation: 'portrait', margins: { top: 20, right: 15, bottom: 20, left: 15 } });
  assert.deepEqual(d.header, { left: '', center: 'Blad {pagina}', right: '' });
});

test('herkennen: een .odt is aan de inhoud te herkennen, ook met een andere extensie', async () => {
  assert.equal(ODT.sniff(fixture('lo.odt')), true);
  assert.equal(ODT.sniff(await mini('<text:p>x</text:p>')), true);
  assert.equal(ODT.sniff(await mini('<text:p>x</text:p>', { mime: MIME + '-template' })), true, 'een sjabloon (.ott)');
  assert.equal(ODT.sniff(fixture('py.docx')), false);
  assert.equal(ODT.sniff(await mini('', { mime: 'application/vnd.oasis.opendocument.spreadsheet' })), false);
  assert.equal(ODT.sniff(await mini('', { mime: MIME + '-master' })), false);
  assert.equal(ODT.sniff(enc('PK zomaar')), false);
  assert.equal(ODT.sniff(new Uint8Array(0)), false);
  /* Een Word-document met de extensie .odt wordt toch gelezen. */
  const d = await ODT.read(fixture('py.docx'), {});
  assert.match(d.html, /^<p class="title">Projectplan Zonnepark<\/p>/);
});

test('niet te lezen: beveiligd, een ander soort OpenDocument, geen zip en beschadigde inhoud', async () => {
  const encrypted = '<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml">' +
    '<manifest:encryption-data manifest:checksum-type="SHA256"/></manifest:file-entry></manifest:manifest>';
  const cases = [
    [await mini('', { manifest: encrypted }), /met een wachtwoord beveiligd/],
    [await mini('', { mime: 'application/vnd.oasis.opendocument.spreadsheet' }), /dit is geen tekstdocument maar een rekenblad in OpenDocument-formaat/],
    [await mini('', { mime: 'application/vnd.oasis.opendocument.presentation' }), /dit is geen tekstdocument maar een presentatie/],
    [enc('zomaar wat tekst'), /dit is geen OpenDocument-bestand \(het is geen zip\)/],
    [await Z.write([{ name: 'leesmij.txt', data: 'x' }]), /dit is geen OpenDocument-tekstbestand \(content\.xml ontbreekt\)/],
    [await Z.write([{ name: 'mimetype', data: MIME, store: true }, { name: 'content.xml', data: 'geen xml <<<' }]), /bevat geen tekstdocument/],
    [await Z.write([{ name: 'mimetype', data: MIME, store: true }, { name: 'content.xml', data: '<office:document-content ' + NS + '><office:body/></office:document-content>' }]), /bevat geen tekstdocument/],
  ];
  const ole = new Uint8Array(600);
  ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  cases.push([ole, /dit is geen OpenDocument-bestand maar een bestand in een ouder formaat met een verkeerde extensie/]);
  for (const [bytes, re] of cases) {
    await assert.rejects(ODT.read(bytes, {}), re);
    const err = await ODT.read(bytes, {}).catch((e) => e);
    assert.match(err.message, /^[a-z].*[^.]$/, 'past achter "Kan … niet openen: "');
  }
});

test('lege en kleine documenten blijven geldig, heen en terug', async () => {
  for (const html of ['', '<p><br></p>', '<hr class="pb">', '<hr>', '<table><tbody><tr><td></td></tr></tbody></table>', '<ul><li></li></ul>', '<div class="toc"><p class="toc-title">Inhoud</p><p class="toc-empty">x</p></div>']) {
    const bytes = await ODT.write({ v: 2, html }, { title: 'Leeg' });
    const d = await ODT.read(bytes, {});
    assert.equal(d.v, 2);
    assert.deepEqual(await ODT.read(await ODT.write(d, { title: 'Leeg' }), {}), d, 'stabiel voor ' + JSON.stringify(html));
  }
  const d = await ODT.read(await ODT.write({ v: 2, html: '<p>A &amp; B &lt;c&gt; € ë 日本 \u{1F600}</p><p>  twee  spaties  </p>', page: { size: 'A5', orientation: 'landscape', margins: { top: 10, right: 12, bottom: 14, left: 16 } } }, { title: 'T' }), {});
  assert.ok(d.html.startsWith('<p>A &amp; B &lt;c&gt; € ë 日本 \u{1F600}</p><p>twee spaties</p>'));
  assert.deepEqual(d.page, { size: 'A5', orientation: 'landscape', margins: { top: 10, right: 12, bottom: 14, left: 16 } });
  assert.deepEqual(d.header, EMPTY);
});
