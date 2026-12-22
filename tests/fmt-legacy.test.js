/* Tests van de lezers voor de oude Office-formaten: .doc, .xls en .ppt, plus Office 2003 XML.
   De echte bestanden komen uit LibreOffice (zie fmt-fixtures.js); randgevallen bouwen we hier zelf. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const L = require('../js/fmt-legacy.js');
const OLE = require('../js/ole.js');
const { fixture, buildOle, concat } = require('./fmt-fixtures.js');

const fmt = (id) => L.formats.find((f) => f.id === id);
const enc = (s) => new TextEncoder().encode(s);
const latin = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const PASSWORD = /beveiligd met een wachtwoord/;

/* Kleine bouwstenen voor binaire records (alles little-endian). */
const u8 = (...v) => Uint8Array.from(v);
const u16 = (...v) => {
  const out = new Uint8Array(v.length * 2);
  v.forEach((x, i) => new DataView(out.buffer).setUint16(i * 2, x, true));
  return out;
};
const u32 = (...v) => {
  const out = new Uint8Array(v.length * 4);
  v.forEach((x, i) => new DataView(out.buffer).setUint32(i * 4, x >>> 0, true));
  return out;
};
const f64 = (x) => {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setFloat64(0, x, true);
  return out;
};
const wide = (s) => u16(...Array.from(s, (c) => c.charCodeAt(0)));

/* ====================== Word ====================== */
const DOC_HTML =
  '<h1>Jaarverslag 2024</h1><p>Gewone tekst met <b>vet</b>, <i>cursief</i>, <u>onderstreept</u>, <s>doorgehaald</s> en <span style="color:#c8325e">rood</span>. ' +
  'Euroteken \u20ac en \u00eb\u00ef\u00e9, \u201caanhalingstekens\u201d en \u65e5\u672c\u8a9e. x<sup>2</sup></p><p>Regel een<br>regel twee\tna tab.</p>' +
  '<p>Zie <a href="https://pillar.app/help?a=1&amp;b=2">de helppagina</a> voor meer.</p><h2>Onderdelen</h2><ul><li>Eerste punt</li><li>Tweede punt</li></ul>' +
  '<ol><li>Stap een</li><li>Stap twee</li></ol><p style="text-align:center">Gecentreerd</p>' +
  '<table><tbody><tr><td>Naam</td><td>Aantal</td><td>Prijs</td></tr><tr><td>Appel<br>tweede alinea</td><td>3</td><td>\u20ac 1,50</td></tr><tr><td>Peer</td><td><br></td><td>\u20ac 0,80</td></tr></tbody></table>' +
  '<p>Voor de pagina-overgang.</p><p style="text-align:right">Na de pagina-overgang, rechts.</p>';

test('doc: een echt Word 97-document met koppen, opmaak, koppeling, lijsten en tabel', async () => {
  const bytes = fixture('doc');
  assert.equal(fmt('doc').sniff(bytes, 'doc'), true);
  assert.equal(fmt('doc').sniff(bytes, 'bin'), true, 'herkend aan de inhoud, niet aan de naam');
  assert.equal(fmt('xls').sniff(bytes, 'doc'), false);
  assert.equal(fmt('ppt').sniff(bytes, 'doc'), false);
  assert.equal(fmt('ole').sniff(bytes, 'doc'), false);
  const out = await fmt('doc').read(bytes, { name: 'test.doc' });
  assert.equal(out.html, DOC_HTML);
});

test('doc: een document met wachtwoord geeft een duidelijke melding', async () => {
  const ole = OLE.read(fixture('doc'));
  const wd = ole.stream('WordDocument').slice();
  wd[0x0b] |= 0x01; // de vlag "versleuteld"
  const file = buildOle([{ path: 'WordDocument', data: wd }, { path: '1Table', data: ole.stream('1Table') }]);
  await assert.rejects(fmt('doc').read(file, { name: 'geheim.doc' }), PASSWORD);
});

test('doc: dezelfde stromen in een zelfgebouwde container geven hetzelfde document', async () => {
  const ole = OLE.read(fixture('doc'));
  const file = buildOle([{ path: 'WordDocument', data: ole.stream('WordDocument') }, { path: '1Table', data: ole.stream('1Table') }]);
  assert.equal((await L.readDocFile(file, {})).html, DOC_HTML);
});

test('doc: Word 6/95 (zelfgebouwd): aaneengesloten tekst met alinea\u2019s en een tabel', async () => {
  const text = latin('Titel\rTekst met \x80 en caf\xe9\rA\x07B\x07\x07C\x07D\x07\x07Na de tabel\r');
  const wd = new Uint8Array(0x300 + text.length);
  const v = new DataView(wd.buffer);
  v.setUint16(0, 0xa5dc, true);
  v.setUint16(2, 104, true);
  v.setUint32(0x18, 0x300, true);
  v.setUint32(0x1c, 0x300 + text.length, true);
  v.setUint32(0x34, text.length, true);
  wd.set(text, 0x300);
  const out = await L.readDocFile(buildOle([{ path: 'WordDocument', data: wd }]), {});
  assert.equal(out.html, '<p>Titel</p><p>Tekst met \u20ac en caf\u00e9</p><table><tbody><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></tbody></table><p>Na de tabel</p>');
  /* Nog ouder (Word 2) kan Pillar niet lezen. */
  v.setUint16(0, 0xa59b, true);
  await assert.rejects(L.readDocFile(buildOle([{ path: 'WordDocument', data: wd }]), {}), /te oud voor Pillar/);
});

test('doc: Word 2003 XML uit LibreOffice', async () => {
  const bytes = fixture('wordml');
  assert.equal(fmt('doc').sniff(bytes, 'xml'), true);
  assert.equal(fmt('doc').sniff(bytes, 'doc'), true);
  assert.equal(fmt('doc').sniff(bytes, 'txt'), false);
  const out = await fmt('doc').read(bytes, { name: 'test.xml' });
  /* LibreOffice laat in dit formaat zelf de tab weg; de rest is gelijk aan het .doc-bestand. */
  assert.equal(out.html, DOC_HTML.replace('regel twee\tna tab.', 'regel tweena tab.'));
});

test('doc: Word 2003 XML zoals Word het zelf schrijft', async () => {
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><?mso-application progid="Word.Document"?>' +
    '<w:wordDocument xmlns:w="http://schemas.microsoft.com/office/word/2003/wordml" xmlns:o="urn:schemas-microsoft-com:office:office">' +
    '<o:DocumentProperties><o:Title>Notulen</o:Title></o:DocumentProperties>' +
    '<w:lists><w:listDef w:listDefId="0"><w:lvl w:ilvl="0"><w:nfc w:val="23"/></w:lvl></w:listDef><w:listDef w:listDefId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/></w:lvl></w:listDef>' +
    '<w:list w:ilfo="1"><w:ilst w:val="0"/></w:list><w:list w:ilfo="2"><w:ilst w:val="1"/></w:list></w:lists>' +
    '<w:styles><w:style w:type="paragraph" w:styleId="Kop1"><w:name w:val="heading 1"/><w:rPr><w:b/></w:rPr></w:style></w:styles>' +
    '<w:body><w:p><w:pPr><w:pStyle w:val="Kop1"/></w:pPr><w:r><w:t>Notulen</w:t></w:r></w:p>' +
    '<w:p><w:pPr><w:jc w:val="both"/></w:pPr><w:r><w:t>Gewoon </w:t></w:r><w:r><w:rPr><w:b/><w:i w:val="off"/></w:rPr><w:t>vet</w:t></w:r><w:r><w:tab/><w:t>tab</w:t><w:br/><w:t>regel</w:t></w:r></w:p>' +
    '<w:p><w:pPr><w:listPr><w:ilvl w:val="0"/><w:ilfo w:val="1"/></w:listPr></w:pPr><w:r><w:t>punt</w:t></w:r></w:p>' +
    '<w:p><w:pPr><w:listPr><w:ilvl w:val="0"/><w:ilfo w:val="2"/></w:listPr></w:pPr><w:r><w:t>stap</w:t></w:r></w:p>' +
    '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>a</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>b</w:t></w:r></w:p><w:p><w:r><w:t>c</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
    '<w:sectPr/></w:body></w:wordDocument>';
  const out = await L.readDocFile(enc(xml), { name: 'notulen.doc' });
  assert.deepEqual(out, {
    html: '<h1>Notulen</h1><p style="text-align:justify">Gewoon <b>vet</b>\ttab<br>regel</p><ul><li>punt</li></ul><ol><li>stap</li></ol><table><tbody><tr><td>a</td><td>b<br>c</td></tr></tbody></table>',
    title: 'Notulen',
  });
});

test('doc: een bestand dat alleen zo heet', async () => {
  assert.equal((await L.readDocFile(enc('Gewone tekst\n\nTweede alinea'), { name: 'oud.doc' })).html, '<p>Gewone tekst</p><p>Tweede alinea</p>');
  await assert.rejects(L.readDocFile(u8(0x50, 0x4b, 3, 4, 0, 0, 0, 0), { name: 'x.doc' }), /geef het de extensie \.docx/);
  await assert.rejects(L.readDocFile(u8(1, 0, 2, 0, 3, 0, 4, 0), { name: 'x.doc' }), /dit is geen Word-document dat Pillar kan lezen/);
  await assert.rejects(L.readDocFile(buildOle([{ path: 'Workbook', data: new Uint8Array(10) }]), {}), /dit is geen Word-document/);
});

/* ====================== Excel ====================== */
const rec = (id, ...parts) => {
  const data = concat(parts);
  return concat([u16(id, data.length), data]);
};
const cell = (r, c, xf) => u16(r, c, xf);
const BOF8 = (type) => rec(0x0809, u16(0x0600, type, 0x0dbb, 0x07cc), u32(0, 6));
const EOF = rec(0x000a);

/* Bouwt een BIFF8-werkmap: opties voor het algemene deel, en per blad de celrecords. */
function workbook8({ sst = [], sheets, date1904 = false, filepass = false, formats = [], xfs = [0] }) {
  const globals = (positions) => concat([
    BOF8(0x0005),
    ...(filepass ? [rec(0x002f, u16(1, 1, 1))] : []),
    rec(0x0042, u16(1200)),
    rec(0x0022, u16(date1904 ? 1 : 0)),
    ...formats.map(([id, code]) => rec(0x041e, u16(id, code.length), u8(0), latin(code))),
    ...xfs.map((f) => rec(0x00e0, u16(0, f), new Uint8Array(16))),
    ...sheets.map((s, i) => rec(0x0085, u32(positions[i]), u8(0, s.type || 0, s.name.length, 1), wide(s.name))),
    ...sst,
    EOF,
  ]);
  const bodies = sheets.map((s) => concat([BOF8(s.type === 2 ? 0x0020 : 0x0010), ...s.cells, EOF]));
  let at = globals(sheets.map(() => 0)).length;
  const positions = bodies.map((b) => {
    const pos = at;
    at += b.length;
    return pos;
  });
  return concat([globals(positions), ...bodies]);
}
const labelSst = (r, c, i) => rec(0x00fd, cell(r, c, 0), u32(i));
const number = (r, c, v, xf = 0) => rec(0x0203, cell(r, c, xf), f64(v));
const formula = (r, c, result, xf = 0) => rec(0x0006, cell(r, c, xf), result, u16(0), u32(0), u16(0));

test('xls: een echte Excel 97-werkmap met tekst, getallen, datums, formules en twee bladen', async () => {
  const bytes = fixture('xls');
  assert.equal(fmt('xls').sniff(bytes, 'xls'), true);
  assert.equal(fmt('doc').sniff(bytes, 'xls'), false);
  assert.equal(fmt('ole').sniff(bytes, 'xls'), false);
  const out = await fmt('xls').read(bytes, { name: 'test.xls' });
  assert.deepEqual(out.tables.map((t) => t.name), ['Verkoop', 'Tweede blad']);
  assert.deepEqual(out.tables[0].rows, [
    ['Product', 'Aantal', 'Prijs', 'Datum', 'Totaal', 'Betaald', 'Tijd'],
    ['Appel', 3, 1.5, '15-03-2024', 4.5, true, '14:30'],
    ['Peer \u20ac', 12, 0.8, '31-12-2024 08:05', 9.6, false, null],
    ['Lange tekst ' + 'x'.repeat(300), -7, 1234567.891, null, 'tekstAppel', null, null],
    [null, 10000000000, 0.25, null, '#DEEL/0!', null, null],
  ]);
  const second = out.tables[1].rows;
  assert.equal(second.length, 69);
  assert.deepEqual(second[1], [null, 'alleen dit', null, null]);
  assert.deepEqual(second[3], [null, null, null, 42]);
  assert.deepEqual(second[4], [null, null, null, null]);
  for (let i = 1; i < 60; i++) assert.equal(second[9 + i][0], 'rij ' + i + ' \u00eb');
});

test('xls: gedeelde teksten die over een vervolgrecord doorlopen', async () => {
  const long = 'Lange tekst die over de grens loopt';
  const uni = '\u00dcn\u00efc\u00f6d\u00e9 \u20ac teken';
  const sst = [
    rec(0x00fc, u32(7, 7),
      u16(5), u8(0), latin('Appel'),
      u16(long.length), u8(0), latin(long.slice(0, 10))),
    /* Vervolg van een tekst met één byte per teken; daarna een tekst van twee bytes per teken die ook wordt gesplitst. */
    rec(0x003c, u8(0), latin(long.slice(10)),
      u16(uni.length), u8(1), wide(uni.slice(0, 4))),
    rec(0x003c, u8(1), wide(uni.slice(4)),
      /* Een tekst die halverwege van breedte wisselt: "abc" smal, de rest breed. */
      u16(7), u8(0), latin('abc')),
    rec(0x003c, u8(1), wide('\u20acdef'),
      /* Een tekst met opmaakstukken erachter (die tellen niet mee), en een met extra gegevens. */
      u16(3), u8(8), u16(1), latin('Vet'), u16(0, 5),
      u16(2), u8(4), u32(3), latin('Ex'), u8(9, 9, 9),
      u16(2), u8(0), latin('Na')),
  ];
  const file = buildOle([{ path: 'Workbook', data: workbook8({ sst, sheets: [{ name: 'Blad \u20ac', cells: [0, 1, 2, 3, 4, 5, 6].map((i) => labelSst(0, i, i)) }] }) }]);
  const out = await L.readXlsFile(file, {});
  assert.deepEqual(out.tables, [{ name: 'Blad \u20ac', rows: [['Appel', long, uni, 'abc\u20acdef', 'Vet', 'Ex', 'Na']] }]);
});

test('xls: alle soorten cellen (RK, MULRK, waarheid, fout, formule-uitkomst) en datumnotaties', async () => {
  const err = (code) => concat([u8(2, 0, code, 0, 0, 0), u16(0xffff)]);
  const cells = [
    number(0, 0, 1.5),
    rec(0x027e, cell(0, 1, 0), u32((42 << 2) | 2)), // geheel getal
    rec(0x027e, cell(0, 2, 0), u32((12345 << 2) | 3)), // geheel getal gedeeld door 100
    rec(0x027e, cell(0, 3, 0), u32(0x3ff80000)), // de bovenste helft van 1,5 als kommagetal
    rec(0x027e, cell(0, 4, 0), u32(((-7 << 2) | 2) >>> 0)),
    rec(0x00bd, u16(1, 0), u16(0), u32((1 << 2) | 2), u16(0), u32((2 << 2) | 2), u16(0), u32((3 << 2) | 2), u16(2)),
    rec(0x0205, cell(2, 0, 0), u8(1, 0)),
    rec(0x0205, cell(2, 1, 0), u8(0, 0)),
    rec(0x0205, cell(2, 2, 0), u8(0x07, 1)),
    formula(3, 0, f64(9.600000000000001)),
    formula(3, 1, concat([u8(0, 0, 0, 0, 0, 0), u16(0xffff)])), // tekst: staat in het record erna
    rec(0x0207, u16(8), u8(0), latin('uitkomst')),
    formula(3, 2, err(0x2a)),
    formula(3, 3, concat([u8(1, 0, 1, 0, 0, 0), u16(0xffff)])),
    formula(3, 4, concat([u8(3, 0, 0, 0, 0, 0), u16(0xffff)])), // lege tekst: geen cel
    formula(3, 5, err(0x1d)),
    number(4, 0, 45366, 1), // eigen notatie dd/mm/yyyy
    number(4, 1, 45366.5, 2), // ingebouwde datumnotatie
    number(4, 2, 45366.5, 3), // ingebouwd: datum en tijd
    number(4, 3, 0.75, 4), // ingebouwd: tijd
    number(4, 4, 45366, 5), // bedrag met [$EUR]: geen datum
    number(4, 5, 1.25, 6), // duur: [h]:mm
    rec(0x0204, cell(5, 0, 0), u16(5), u8(1), wide('los \u20ac')),
    /* Een grafiek die in het blad is ingesloten: de getallen daarin horen niet bij het blad. */
    BOF8(0x0020), number(9, 9, 666), EOF,
  ];
  const data = workbook8({
    formats: [[164, 'dd/mm/yyyy'], [165, '#,##0.00 [$EUR]'], [166, '[h]:mm']], xfs: [0, 164, 14, 22, 20, 165, 166],
    sheets: [{ name: 'Grafiek', type: 2, cells: [number(0, 0, 1)] }, { name: 'Cellen', cells }],
  });
  const out = await L.readXlsFile(buildOle([{ path: 'Workbook', data }]), {});
  assert.deepEqual(out.tables, [{
    name: 'Cellen',
    rows: [
      [1.5, 42, 123.45, 1.5, -7, null],
      [1, 2, 3, null, null, null],
      [true, false, '#DEEL/0!', null, null, null],
      [9.6, 'uitkomst', '#N/B', true, null, '#NAAM?'],
      ['15-03-2024', '15-03-2024', '15-03-2024 12:00', '18:00', 45366, '30:00'],
      ['los \u20ac', null, null, null, null, null],
    ],
  }]);
});

test('xls: het 1904-datumstelsel en de schrikkeldag die Excel in 1900 verzint', async () => {
  const data = workbook8({ date1904: true, xfs: [0, 14], sheets: [{ name: 'Mac', cells: [number(0, 0, 0, 1), number(0, 1, 43904, 1)] }] });
  assert.deepEqual((await L.readXlsFile(buildOle([{ path: 'Workbook', data }]), {})).tables[0].rows, [['01-01-1904', '15-03-2024']]);
  assert.equal(L.serialText(1, 'date', false), '01-01-1900');
  assert.equal(L.serialText(59, 'date', false), '28-02-1900');
  assert.equal(L.serialText(61, 'date', false), '01-03-1900');
  assert.equal(L.serialText(45000, 'datetime', false), '15-03-2023');
  assert.equal(L.serialText(0.5, 'time', false), '12:00');
  assert.equal(L.serialText(0.500011574, 'time', false), '12:00:01');
  assert.equal(L.serialText(-1, 'date', false), -1);
  assert.deepEqual([L.dateKind(14), L.dateKind(20), L.dateKind(22), L.dateKind(2), L.dateKind(164, 'd-m-yy h:mm'), L.dateKind(164, 'mmm-yy'), L.dateKind(164, '0.00E+00'), L.dateKind(164, 'General'), L.dateKind(164, '"dag" 0')],
    ['date', 'time', 'datetime', '', 'datetime', 'date', '', '', '']);
});

test('xls: Excel 5/95 (zelfgebouwd): tekst in de codepagina van Windows', async () => {
  const bof = (type) => rec(0x0809, u16(0x0500, type, 0x0dbb, 0x07cc));
  const sheet = concat([bof(0x0010), rec(0x0204, cell(0, 0, 0), u16(6), latin('Caf\xe9 \x80')), number(0, 1, 2.5), number(1, 0, 34700, 1), EOF]);
  const globals = (pos) => concat([
    bof(0x0005), rec(0x0042, u16(1252)), rec(0x041e, u16(164), u8(6), latin('d-m-yy')),
    rec(0x00e0, u16(0, 0), new Uint8Array(12)), rec(0x00e0, u16(0, 164), new Uint8Array(12)),
    rec(0x0085, u32(pos), u8(0, 0, 6), latin('Bl\xe4tt1')), EOF,
  ]);
  const data = concat([globals(globals(0).length), sheet]);
  const file = buildOle([{ path: 'Book', data }]);
  assert.equal(fmt('xls').sniff(file, 'xls'), true);
  assert.deepEqual((await L.readXlsFile(file, {})).tables, [{ name: 'Bl\u00e4tt1', rows: [['Caf\u00e9 \u20ac', 2.5], ['01-01-1995', null]] }]);
  /* Dezelfde stroom zonder omhulsel, zoals sommige programma's die bewaren. */
  assert.deepEqual((await L.readXlsFile(data, {})).tables[0].rows, [['Caf\u00e9 \u20ac', 2.5], ['01-01-1995', null]]);
});

test('xls: een werkmap met wachtwoord of zonder bladen geeft een duidelijke melding', async () => {
  const locked = workbook8({ filepass: true, sheets: [{ name: 'A', cells: [] }] });
  await assert.rejects(L.readXlsFile(buildOle([{ path: 'Workbook', data: locked }]), {}), PASSWORD);
  const charts = workbook8({ sheets: [{ name: 'Grafiek', type: 2, cells: [] }] });
  await assert.rejects(L.readXlsFile(buildOle([{ path: 'Workbook', data: charts }]), {}), /de werkmap bevat geen werkbladen/);
  await assert.rejects(L.readXlsFile(buildOle([{ path: 'Workbook', data: new Uint8Array(20) }]), {}), /dit is geen Excel-werkmap die Pillar kan lezen/);
  await assert.rejects(L.readXlsFile(u8(0x50, 0x4b, 3, 4, 0, 0, 0, 0), {}), /geef het de extensie \.xlsx/);
});

test('xls: Excel 2003 XML (SpreadsheetML)', async () => {
  const xml = '<?xml version="1.0"?>\n<?mso-application progid="Excel.Sheet"?>\n' +
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
    '<Worksheet ss:Name="Verkoop &amp; zo"><Table>' +
    '<Row><Cell><Data ss:Type="String">Naam</Data></Cell><Cell><Data ss:Type="String">Bedrag</Data></Cell><Cell><Data ss:Type="String">Datum</Data></Cell></Row>' +
    '<Row><Cell><Data ss:Type="String">Appel</Data></Cell><Cell><Data ss:Type="Number">1.5</Data></Cell><Cell><Data ss:Type="DateTime">2024-03-15T00:00:00.000</Data></Cell></Row>' +
    '<Row ss:Index="4"><Cell ss:Index="2"><Data ss:Type="Boolean">1</Data></Cell><Cell ss:MergeAcross="1"><Data ss:Type="DateTime">2024-03-15T08:05:00.000</Data></Cell>' +
    '<Cell><Data ss:Type="DateTime">1899-12-31T14:30:00.000</Data></Cell><Cell><Data ss:Type="Error">#DIV/0!</Data></Cell></Row>' +
    '</Table></Worksheet><Worksheet ss:Name="Leeg"><Table/></Worksheet></Workbook>';
  const bytes = enc(xml);
  assert.equal(fmt('xls').sniff(bytes, 'xml'), true);
  assert.equal(fmt('xls').sniff(bytes, 'xls'), true);
  assert.equal(fmt('doc').sniff(bytes, 'xml'), false);
  const out = await fmt('xls').read(bytes, { name: 'verkoop.xml' });
  assert.deepEqual(out.tables, [
    {
      name: 'Verkoop & zo',
      rows: [
        ['Naam', 'Bedrag', 'Datum', null, null, null],
        ['Appel', 1.5, '15-03-2024', null, null, null],
        [null, null, null, null, null, null],
        [null, true, '15-03-2024 08:05', null, '14:30', '#DIV/0!'],
      ],
    },
    { name: 'Leeg', rows: [] },
  ]);
});

test('xls: een tabel met tabs of puntkomma\u2019s die alleen .xls heet', async () => {
  const out = await L.readXlsFile(enc('Naam\tBedrag\nAppel\t1,5\n'), { name: 'C:\\export\\lijst.xls' });
  assert.deepEqual(out.tables, [{ name: 'lijst', rows: [['Naam', 'Bedrag'], ['Appel', 1.5]] }]);
});

/* ====================== PowerPoint ====================== */
const PPT_HTML = '<h2>Pillar presentatie</h2><p>Ondertitel \u00eb \u20ac</p><h2>Tweede dia</h2><ul><li>Punt een<ul><li>Punt een a</li></ul></li><li>Punt twee \u65e5\u672c</li></ul><p>Los tekstvak</p>' +
  '<h2>Dia 3</h2><p>Dia zonder titel</p>';

test('ppt: een echte PowerPoint 97-presentatie: titels, niveaus, tekstvak; notities blijven weg', async () => {
  const bytes = fixture('ppt');
  assert.equal(fmt('ppt').sniff(bytes, 'ppt'), true);
  assert.equal(fmt('ppt').sniff(bytes, 'pps'), true);
  assert.equal(fmt('doc').sniff(bytes, 'ppt'), false);
  assert.equal(fmt('ole').sniff(bytes, 'ppt'), false);
  const out = await fmt('ppt').read(bytes, { name: 'test.ppt' });
  assert.deepEqual(out, { html: PPT_HTML, title: 'Pillar presentatie' });
  assert.ok(!out.html.includes('Geheime notitie'));
});

/* Een record van PowerPoint: versie en exemplaar, soort, lengte en dan de inhoud. */
const prec = (type, parts, { inst = 0, box = false } = {}) => {
  const data = concat(parts);
  return concat([u16((box ? 15 : 0) | (inst << 4), type), u32(data.length), data]);
};
const textbox = (...parts) => prec(1036, [prec(0xf002, [prec(0xf003, [prec(0xf004, [concat([u16(0, 0xf00d), u32(concat(parts).length), ...parts])], { box: true })], { box: true })], { box: true })], { box: true });

/* Bouwt een presentatie zoals PowerPoint 97 die schrijft: de tekst van de dia's staat in het
   overzicht in het document, en de vormen op de dia verwijzen ernaar. */
function oldPpt({ token = 0xe391c05f, withUser = true } = {}) {
  const outline = prec(4080, [
    prec(1011, [u32(2, 0, 2, 0, 256)]),
    prec(3999, [u32(0)]), prec(4008, [latin('Titel uit \xfcberzicht')]),
    prec(3999, [u32(1)]), prec(4000, [wide('Punt A\u000bvervolg\rPunt B \u20ac\r')]),
    prec(1011, [u32(3, 0, 0, 0, 257)]),
    prec(3999, [u32(6)]), prec(4008, [latin('Slot')]),
  ], { box: true });
  const notes = prec(4080, [prec(1011, [u32(4, 0, 0, 0, 258)]), prec(3999, [u32(2)]), prec(4008, [latin('Notitie van de spreker')])], { inst: 2, box: true });
  const doc = prec(1000, [prec(1001, [new Uint8Array(40)]), notes, outline], { box: true });
  const slide1 = prec(1006, [
    prec(1007, [new Uint8Array(24)]),
    textbox(prec(3998, [u32(0)])),
    textbox(prec(3998, [u32(1)])),
    textbox(prec(3999, [u32(4)]), prec(4008, [latin('Eigen vak')])),
  ], { box: true });
  const slide2 = prec(1006, [textbox(prec(3998, [u32(0)]))], { box: true });
  const at = { doc: 0, slide1: doc.length, slide2: doc.length + slide1.length };
  const dirAt = at.slide2 + slide2.length;
  const dir = prec(6002, [u32((3 << 20) | 1, at.doc, at.slide1, at.slide2)]);
  const editAt = dirAt + dir.length;
  const edit = prec(4085, [u32(257), u16(0), u8(0, 3), u32(0, dirAt, 1, 4), u16(1, 0)]);
  const files = [{ path: 'PowerPoint Document', data: concat([doc, slide1, slide2, dir, edit]) }];
  if (withUser) files.push({ path: 'Current User', data: concat([u16(0, 4086), u32(20 + 4), u32(0x14, token, editAt), u16(4, 1012), u8(3, 0, 0, 0), latin('Test')]) });
  return buildOle(files);
}

test('ppt: tekst in het overzicht van het document, met verwijzingen vanaf de dia (zelfgebouwd)', async () => {
  const out = await L.readPptFile(oldPpt(), {});
  assert.deepEqual(out, {
    html: '<h2>Titel uit \u00fcberzicht</h2><ul><li>Punt A<br>vervolg</li><li>Punt B \u20ac</li></ul><p>Eigen vak</p><h2>Slot</h2>',
    title: 'Titel uit \u00fcberzicht',
  });
});

test('ppt: zonder de stroom "Current User" worden de dia\u2019s op volgorde in het bestand gelezen', async () => {
  const out = await L.readPptFile(oldPpt({ withUser: false }), {});
  assert.equal(out.html, '<h2>Titel uit \u00fcberzicht</h2><ul><li>Punt A<br>vervolg</li><li>Punt B \u20ac</li></ul><p>Eigen vak</p><h2>Slot</h2>');
});

test('ppt: een presentatie met wachtwoord, of iets wat geen presentatie is', async () => {
  await assert.rejects(L.readPptFile(oldPpt({ token: 0xf3d1c4df }), {}), PASSWORD);
  await assert.rejects(L.readPptFile(enc('geen presentatie'), {}), /dit is geen PowerPoint-presentatie/);
  await assert.rejects(L.readPptFile(u8(0x50, 0x4b, 3, 4, 0, 0, 0, 0), {}), /geef het de extensie \.pptx/);
  await assert.rejects(L.readPptFile(buildOle([{ path: 'PowerPoint Document', data: prec(1000, [new Uint8Array(8)], { box: true }) }]), {}), /de presentatie bevat geen dia/);
});

/* ====================== Vangnet ====================== */
test('ander oud Office-bestand: herkend en met een duidelijke melding geweigerd', async () => {
  const pub = buildOle([{ path: 'Quill/QuillSub/CONTENTS', data: new Uint8Array(5000) }, { path: 'Contents', data: new Uint8Array(20) }]);
  assert.equal(fmt('ole').sniff(pub, 'pub'), true);
  for (const id of ['doc', 'xls', 'ppt']) assert.equal(fmt(id).sniff(pub, 'pub'), false);
  await assert.rejects(fmt('ole').read(pub, { name: 'folder.pub' }), /dit oude Office-formaat kan Pillar niet lezen/);
  /* Een nieuw Office-document met wachtwoord zit ook in zo'n omhulsel. */
  const locked = buildOle([{ path: 'EncryptionInfo', data: new Uint8Array(200) }, { path: 'EncryptedPackage', data: new Uint8Array(6000) }]);
  assert.equal(fmt('ole').sniff(locked, 'docx'), true);
  await assert.rejects(fmt('ole').read(locked, { name: 'geheim.docx' }), PASSWORD);
  /* Een Outlook-bericht en een Project-bestand laten we aan Mail en Project. */
  const msg = buildOle([{ path: '__properties_version1.0', data: new Uint8Array(32) }]);
  assert.equal(fmt('ole').sniff(msg, 'bin'), false);
  assert.equal(fmt('ole').sniff(pub, 'msg'), false);
  assert.equal(fmt('ole').sniff(pub, 'mpp'), false);
  assert.equal(fmt('ole').sniff(enc('gewone tekst'), 'doc'), false);
  /* Een beschadigd omhulsel. */
  const broken = pub.slice(0, 700);
  assert.equal(fmt('ole').sniff(broken, 'doc'), true);
  await assert.rejects(fmt('ole').read(broken, {}), /het bestand is beschadigd/);
  await assert.rejects(fmt('doc').read(broken, {}), /het bestand is beschadigd/);
});

test('beschadigde bestanden: de lezers lopen niet vast en geven altijd een nette melding', async () => {
  /* Een vaste reeks "willekeurige" beschadigingen, zodat de test elke keer hetzelfde doet. */
  let seed = 20240315;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const jobs = { doc: L.readDocFile, xls: L.readXlsFile, ppt: L.readPptFile, wordml: L.readDocFile };
  for (const [name, read] of Object.entries(jobs)) {
    const base = fixture(name);
    for (let n = 0; n < (name === 'ppt' ? 40 : 150); n++) {
      const b = base.slice();
      const region = rnd() < 0.5 ? b.length : Math.min(b.length, 4096);
      for (let i = 1 + Math.floor(rnd() * 30); i > 0; i--) b[Math.floor(rnd() * region)] = rnd() < 0.3 ? 0xff : Math.floor(rnd() * 256);
      const input = rnd() < 0.15 ? b.subarray(0, Math.floor(rnd() * b.length)) : b;
      try {
        const out = await read(input, { name: 'x.' + name });
        assert.ok(typeof out.html === 'string' || Array.isArray(out.tables), name);
      } catch (e) {
        assert.ok(e instanceof Error, name);
        assert.match(e.message, /^[a-z\u201c]/, name + ': melding in gewone taal, met kleine letter');
        assert.doesNotMatch(e.message, /DataView|undefined|null|not a function|Cannot read|Invalid|out of|stack/i, name);
      }
    }
  }
});

test('formaten: namen, extensies en apps', () => {
  assert.deepEqual(L.formats.map((f) => [f.id, f.ext, f.group, f.open]), [
    ['doc', ['doc', 'dot'], 'write', 'write'], ['xls', ['xls', 'xlt'], 'sheets', 'sheets'], ['ppt', ['ppt', 'pps', 'pot'], 'slides', 'slides'], ['ole', [], 'other', 'write'],
  ]);
  for (const f of L.formats) assert.ok(f.binary === true && f.name && typeof f.read === 'function' && !f.write, f.id);
});
