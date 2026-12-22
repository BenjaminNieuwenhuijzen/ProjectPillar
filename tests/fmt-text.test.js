/* Tests van de omzetters voor tekstformaten: txt, html, csv/tsv, json en xml. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const T = require('../js/fmt-text.js');

const enc = (s) => new TextEncoder().encode(s);
const fmt = (id) => T.formats.find((f) => f.id === id);

test('formaten: elk formaat heeft een naam, extensies, groep en een lezer', () => {
  assert.deepEqual(T.formats.map((f) => f.id), ['txt', 'html', 'csv', 'tsv', 'json', 'xml']);
  for (const f of T.formats) {
    assert.ok(f.name && f.ext.length && f.group && typeof f.read === 'function', f.id);
    assert.ok(f.ext.every((e) => /^[a-z0-9]+$/.test(e)), f.id);
  }
  /* Broncode en instellingen openen als platte tekst, maar alleen .txt wordt ook geschreven. */
  for (const e of ['txt', 'text', 'log', 'ini', 'cfg', 'conf', 'yaml', 'yml', 'toml', 'env', 'bat', 'cmd', 'ps1', 'sh', 'py', 'js', 'ts', 'css', 'sql', 'c', 'h', 'cpp', 'java', 'cs', 'go', 'rs', 'php', 'rb']) {
    assert.ok(fmt('txt').ext.includes(e), e);
  }
  assert.equal(fmt('txt').open, 'write');
  assert.equal(fmt('csv').open, 'sheets');
  assert.deepEqual(fmt('tsv').ext, ['tsv', 'tab']);
  assert.equal(fmt('xml').write, undefined);
});

test('txt lezen: lege regel scheidt alinea\u2019s, regels blijven regels, inspringing blijft staan', () => {
  const out = T.readTxt('Eerste regel\r\nzelfde alinea\r\n\r\n  ingesprongen & <b>\n\n\nDerde\n', { name: 'a.txt' });
  assert.equal(out.html, '<p>Eerste regel<br>zelfde alinea</p><p>\u00a0\u00a0ingesprongen &amp; &lt;b&gt;</p><p>Derde</p>');
  assert.equal(T.readTxt('', { name: 'leeg.txt' }).html.includes('<p>'), true);
});

test('txt lezen: broncode en instellingen komen in één codeblok', () => {
  assert.equal(T.readTxt('a = 1\n  b = <2>\n', { name: 'x.ini' }).html, '<pre>a = 1\n  b = &lt;2&gt;</pre>');
  assert.match(T.readTxt('def f():\n    return 1', { name: 'C:\\map\\script.PY' }).html, /^<pre>def f\(\):\n {4}return 1<\/pre>$/);
});

test('txt schrijven: koppen, lijsten, afvinklijsten, tabellen en code worden leesbare tekst', () => {
  const html = '<h1>Kop</h1><p>Een <b>vet</b> woord<br>en regel</p><ul><li>a</li><li>b<ul><li>c</li></ul></li></ul><ol start="3"><li>x</li></ol>' +
    '<ul class="todo"><li data-done="">af</li><li>open</li></ul><table><tr><td>1</td><td>2</td></tr></table><hr><pre>code\n  in</pre>';
  assert.equal(T.htmlToText(html), 'Kop\n\nEen vet woord\nen regel\n\n\u2022 a\n\u2022 b\n  \u2022 c\n\n3. x\n\n[x] af\n[ ] open\n\n1\t2\n\n----------\n\ncode\n  in');
  assert.equal(T.writeTxt({ html: '<p>&amp; &lt;tag&gt; caf\u00e9</p>' }), '& <tag> caf\u00e9\n');
});

test('txt: heen en terug houdt alinea\u2019s en regels', () => {
  const text = 'Beste lezer,\n\nDit is regel een\nen regel twee.\n\nGroet';
  const html = T.readTxt(text, { name: 'brief.txt' }).html;
  assert.equal(T.writeTxt({ html }).trimEnd(), text);
});

test('html lezen: alleen de inhoud van de body, zonder script, stijl, commentaar en Word-elementen', () => {
  const out = T.readHtml('<!doctype html><html><head><title>Mijn &amp; titel</title><style>p{}</style></head><body class="x"><!-- c --><p>Hallo<o:p></o:p></p><script>alert(1)</script></body></html>');
  assert.deepEqual(out, { html: '<p>Hallo</p>', title: 'Mijn & titel' });
  assert.equal(T.readHtml('<p>los fragment</p>').html, '<p>los fragment</p>');
  assert.equal(T.readHtml('').html, '<p><br></p>');
});

test('html schrijven: een volledige pagina die weer terug te lezen is', () => {
  const page = T.writeHtml({ html: '<h1>Kop</h1><p>H\u00e9 &amp; zo</p>' }, { title: 'A & B' });
  assert.match(page, /^<!doctype html>\n<html lang="nl">/);
  assert.match(page, /<meta charset="utf-8">/);
  assert.match(page, /<title>A &amp; B<\/title>/);
  assert.match(page, /<\/body>\n<\/html>\n?$/);
  assert.deepEqual(T.readHtml(page), { html: '<h1>Kop</h1><p>H\u00e9 &amp; zo</p>', title: 'A & B' });
});

test('html: een .doc of .xls met HTML erin wordt als webpagina herkend en opent in de juiste app', async () => {
  const bytes = enc('<html xmlns:o="urn:schemas-microsoft-com:office:office"><body><table><tr><td>1</td></tr></table></body></html>');
  assert.equal(fmt('html').sniff(bytes, 'xls'), true);
  assert.equal(fmt('html').sniff(bytes, 'doc'), true);
  assert.equal(fmt('html').sniff(bytes, 'txt'), false);
  assert.equal(fmt('html').sniff(enc('gewone tekst'), 'doc'), false);
  assert.equal((await fmt('html').read('<table><tr><td>1</td></tr></table>', { name: 'export.xls' })).open, 'sheets');
  assert.equal((await fmt('html').read('<p>x</p>', { name: 'brief.doc' })).open, undefined);
});

test('csv: het scheidingsteken wordt herkend', () => {
  assert.equal(T.detectDelimiter('a;b;c\n1;2;3'), ';');
  assert.equal(T.detectDelimiter('a,b\n1,2'), ',');
  assert.equal(T.detectDelimiter('a\tb\n1\t2'), '\t');
  assert.equal(T.detectDelimiter('a|b\n1|2'), '|');
  /* Een puntkomma binnen aanhalingstekens telt niet mee. */
  assert.equal(T.detectDelimiter('"a;b",c\n1,2'), ',');
});

test('csv lezen: aanhalingstekens, regels in een cel en Nederlandse getallen', () => {
  const rows = T.readDelimited('Naam;Bedrag;Datum;Code\n"Jansen; ""Piet""";1.234,56;15-03-2024;0012\nregel\n"meer\nregels";-3,5;WAAR;12345678901234567890\n');
  assert.deepEqual(rows, [
    ['Naam', 'Bedrag', 'Datum', 'Code'],
    ['Jansen; "Piet"', 1234.56, '15-03-2024', '0012'],
    ['regel'],
    ['meer\nregels', -3.5, true, '12345678901234567890'],
  ]);
});

test('csv lezen: met komma als scheidingsteken is de punt het decimaalteken', () => {
  assert.deepEqual(T.readDelimited('a,b\n1.5,"2,5"\n1,234\n'), [['a', 'b'], [1.5, '2,5'], [1, 234]]);
});

test('csv lezen: de regel "sep=" van Excel bepaalt het scheidingsteken; de BOM valt weg', () => {
  assert.deepEqual(T.readDelimited('sep=|\nx|y\n1|2'), [['x', 'y'], [1, 2]]);
  assert.deepEqual(T.readDelimited('\ufeffa;b\r\n1;2\r\n'), [['a', 'b'], [1, 2]]);
});

test('csv lezen: de tabel krijgt de naam van het bestand', () => {
  assert.deepEqual(T.readCsv('a;b\n1;2', { name: 'C:\\map\\verkoop 2024.csv' }), { tables: [{ name: 'verkoop 2024', rows: [['a', 'b'], [1, 2]] }] });
  assert.deepEqual(T.readTsv('a\tb\n1,5\t2', { name: 'x.tsv' }).tables[0].rows, [['a', 'b'], [1.5, 2]]);
});

test('csv schrijven: puntkomma, BOM, decimale komma en aanhalingstekens waar nodig', () => {
  const out = T.writeCsv({ tables: [{ name: 'T', rows: [['a;b', 'c"d', 1.5], [true, null, 'regel\n2'], [-3, '0012', false]] }] });
  assert.equal(out, '\ufeff"a;b";"c""d";1,5\r\nWAAR;;"regel\n2"\r\n-3;0012;ONWAAR\r\n');
});

test('csv schrijven: meerdere tabellen komen onder elkaar, elk met zijn naam erboven', () => {
  const out = T.writeTsv({ tables: [{ name: 'Een', rows: [['a', 1]] }, { name: 'Twee', rows: [['b', 2.5]] }] });
  assert.equal(out, 'Een\r\na\t1\r\n\r\nTwee\r\nb\t2,5\r\n');
});

test('csv schrijven: zonder tabellen komen ze uit de tekst van het document', () => {
  const html = '<p>Intro</p><table><tr><th>x</th><td>1,5</td></tr><tr><td>a <b>b</b></td><td><table><tr><td>in</td></tr></table></td></tr></table>';
  assert.equal(T.writeCsv({ html }), '\ufeffx;1,5\r\na b;in\r\n');
  assert.equal(T.writeTsv({ html: '<h1>Kop</h1><p>een</p><p>twee</p>' }), 'Kop\r\neen\r\ntwee\r\n');
  assert.equal(T.writeCsv({}), '\ufeff\r\n');
});

test('csv: heen en terug geeft dezelfde tabel', () => {
  const rows = [['Naam', 'Aantal', 'Prijs', 'Ok', 'Opmerking'], ['Appel; rood', 3, 1.25, true, 'zei "ja"'], ['Peer', -12, 1234567.5, false, 'twee\nregels'], ['', null, 0, null, ' spatie ']];
  const csv = T.writeCsv({ tables: [{ name: 'T', rows }] });
  const back = T.readCsv(csv, { name: 'T.csv' }).tables[0].rows;
  /* Een lege tekst en een lege cel zijn in CSV hetzelfde: beide komen terug als lege cel. */
  assert.deepEqual(back, [rows[0], rows[1], rows[2], [null, null, 0, null, ' spatie ']]);
  assert.deepEqual(T.readTsv(T.writeTsv({ tables: [{ name: 'T', rows: rows.slice(0, 3) }] }), { name: 'T.tsv' }).tables[0].rows, rows.slice(0, 3));
});

test('json lezen: een lijst van objecten wordt een tabel met de sleutels als kop', () => {
  assert.deepEqual(T.readJson('[{"naam":"A","n":1},{"naam":"B","extra":true}]', { name: 'd.json' }), {
    tables: [{ name: 'd', rows: [['naam', 'n', 'extra'], ['A', 1, null], ['B', null, true]] }], open: 'sheets',
  });
});

test('json lezen: een object met lijsten wordt meerdere tabellen; al het andere wordt tekst', () => {
  const out = T.readJson('{"a":[[1,2],[3,4]],"b":[{"x":1}]}', { name: 'd.json' });
  assert.deepEqual(out.tables, [{ name: 'a', header: false, rows: [[1, 2], [3, 4]] }, { name: 'b', rows: [['x'], [1]] }]);
  assert.deepEqual(T.readJson('{"los":1}', { name: 'd.json' }), { html: '<pre>{\n  "los": 1\n}</pre>', open: 'write' });
  assert.deepEqual(T.readJson('{kapot', { name: 'd.json' }), { html: '<pre>{kapot</pre>', open: 'write' });
});

test('json schrijven: tabellen als lijst van objecten, en heen en terug', () => {
  const tables = [{ name: 'T', rows: [['naam', 'n'], ['A', 1], ['B', null]] }];
  const text = T.writeJson({ tables });
  assert.deepEqual(JSON.parse(text), [{ naam: 'A', n: 1 }, { naam: 'B', n: null }]);
  assert.deepEqual(T.readJson(text, { name: 'T.json' }).tables, tables);
  const two = JSON.parse(T.writeJson({ tables: [{ name: 'Een', rows: [['a'], [1]] }, { name: 'Twee', rows: [['b'], [2]] }] }));
  assert.deepEqual(two, { Een: [{ a: 1 }], Twee: [{ b: 2 }] });
});

test('xml: algemene XML wordt tekst in een codeblok; de Office- en Project-varianten horen bij andere formaten', () => {
  assert.deepEqual(T.readXml('<a><b>1</b></a>'), { html: '<pre>&lt;a&gt;&lt;b&gt;1&lt;/b&gt;&lt;/a&gt;</pre>' });
  const kinds = {
    html: '<html><body>',
    spreadsheetml: '<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet">',
    wordml: '<?xml version="1.0"?><w:wordDocument xmlns:w="http://schemas.microsoft.com/office/word/2003/wordml">',
    msproject: '<?xml version="1.0"?><Project xmlns="http://schemas.microsoft.com/project">',
    xml: '<?xml version="1.0"?><iets/>',
  };
  for (const [kind, text] of Object.entries(kinds)) assert.equal(T.markupKind(enc(text)), kind);
  assert.equal(T.markupKind(enc('gewoon tekst')), null);
  assert.equal(fmt('xml').sniff(enc(kinds.xml), 'xml'), true);
  for (const k of ['spreadsheetml', 'wordml', 'msproject']) assert.equal(fmt('xml').sniff(enc(kinds[k]), 'xml'), false, k);
  assert.equal(fmt('xml').sniff(enc(kinds.xml), 'txt'), false);
});

test('formaten: lezen en schrijven via de aangemelde functies', async () => {
  assert.equal((await fmt('txt').read('Hallo', { name: 'a.txt' })).html, '<p>Hallo</p>');
  assert.equal(await fmt('txt').write({ html: '<p>Hallo</p>' }, { title: 'a' }), 'Hallo\n');
  assert.deepEqual((await fmt('csv').read('a;b', { name: 'x.csv' })).tables[0].rows, [['a', 'b']]);
  assert.equal(await fmt('tsv').write({ tables: [{ name: 'x', rows: [[1, 2]] }] }, {}), '1\t2\r\n');
  assert.equal((await fmt('json').read('[[1]]', { name: 'x.json' })).open, 'sheets');
});
