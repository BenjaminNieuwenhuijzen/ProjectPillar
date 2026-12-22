/* Tests van de omzetter voor OpenDocument-spreadsheets (.ods): een echt bestand van LibreOffice, heen en
   terug door de eigen schrijver, formulevertaling, herhaalde rijen en kolommen, de geldigheid van wat
   geschreven wordt en de meldingen bij bestanden die niet te lezen zijn. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ODS = require('../js/fmt-ods.js');
const XL = require('../js/fmt-xlsx.js');
const Z = require('../js/zip.js');
const X = require('../js/xml.js');
const F = require('../js/formula.js');
const O = require('../js/sheetops.js');
const { fixture, sampleBook } = require('./sheet-fixtures.js');

const enc = (s) => new TextEncoder().encode(s);
const MIME = 'application/vnd.oasis.opendocument.spreadsheet';
function shower(book) {
  const calc = O.calc(book);
  return (sheet, addr) => {
    const si = typeof sheet === 'number' ? sheet : book.sheets.findIndex((s) => s.name === sheet);
    const p = F.parseAddr(addr);
    return calc.text(si, p.r, p.c).replace(/\u00a0/g, ' ');
  };
}
const sheetOf = (book, name) => book.sheets.find((s) => s.name === name);

/* Bouwt een kleine .ods uit losse XML, zoals LibreOffice die schrijft. */
const NS = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" ' +
  'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" ' +
  'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" ' +
  'xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0" ' +
  'xmlns:calcext="urn:org:documentfoundation:names:experimental:calc:xmlns:calcext:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/"';
function mini(tables, { styles = '', after = '', settings = null, mime = MIME, manifest = null } = {}) {
  const content = '<?xml version="1.0" encoding="UTF-8"?><office:document-content ' + NS + ' office:version="1.3"><office:automatic-styles>' + styles +
    '</office:automatic-styles><office:body><office:spreadsheet>' + tables + after + '</office:spreadsheet></office:body></office:document-content>';
  const files = [{ name: 'mimetype', data: mime, store: true }, { name: 'content.xml', data: content }];
  if (settings) files.push({ name: 'settings.xml', data: settings });
  files.push({ name: 'META-INF/manifest.xml', data: manifest || '<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry manifest:full-path="/" manifest:media-type="' + mime + '"/></manifest:manifest>' });
  return Z.write(files);
}
const table = (name, rows, extra = '') => '<table:table table:name="' + X.attr(name) + '"' + extra + '>' + rows + '</table:table>';
const num = (v) => '<table:table-cell office:value-type="float" office:value="' + v + '"><text:p>' + v + '</text:p></table:table-cell>';
const str = (v) => '<table:table-cell office:value-type="string"><text:p>' + X.esc(v) + '</text:p></table:table-cell>';
const row = (cells, attrs = '') => '<table:table-row' + attrs + '>' + cells + '</table:table-row>';

/* ---------------- Een echt bestand ---------------- */

test('ods lezen: een spreadsheet van LibreOffice komt over met waarden, formules en opmaak', async () => {
  const { data, notes } = await ODS.readBook(fixture('libreOds'));
  assert.deepEqual(data.sheets.map((s) => s.name), ['Sales 2024', 'Lookup data', 'Hidden', 'Weird name']);
  const show = shower(data);
  const sales = sheetOf(data, 'Sales 2024');

  /* Getallen, formules en notaties. */
  assert.equal(sales.cells.B2.v, '1200,5');
  assert.equal(show('Sales 2024', 'B2'), '1.200,50');
  assert.equal(sales.cells.F2.v, '=SUM(B2:E2)');
  assert.equal(show('Sales 2024', 'F2'), '5.150,50');
  assert.equal(sales.cells.G2.v, '=F2/$F$6');
  assert.equal(show('Sales 2024', 'G2'), '30,0%');
  /* Een euroteken als losse tekst in de notatie wordt valuta. */
  assert.equal(show('Sales 2024', 'B6'), '€ 3.930,50');
  assert.equal(show('Sales 2024', 'F6'), '€ 17.150,75');
  assert.equal(show('Sales 2024', 'G6'), '100%');

  /* Getypeerde waarden: datum, datum met tijd, tijd, tekst die op een getal lijkt, fouten. */
  assert.deepEqual(sales.cells.B8, { v: '15-03-2024', s: { fmt: 'date' } });
  assert.deepEqual(sales.cells.C8, { v: '15-03-2024 14:30', s: { fmt: 'datetime' } });
  assert.deepEqual(sales.cells.D8, { v: '09:05:30', s: { fmt: 'time' } });
  assert.deepEqual(sales.cells.B9, { v: '00123', s: { fmt: 'text' } });
  assert.equal(show('Sales 2024', 'C9'), 'WAAR');
  assert.equal(show('Sales 2024', 'D9'), '#DEEL/0!');
  assert.equal(show('Sales 2024', 'E9'), '#N/B');
  assert.equal(sales.cells.F9.v, '0,000001234');
  assert.equal(sales.cells.F11.v, '-42');
  assert.equal(show('Sales 2024', 'F12'), '12345,7');
  assert.equal(show('Sales 2024', 'F14'), '12:00');
  /* Een tijdsduur ([u]:mm) kent Pillar niet als notatie: het getal blijft staan. */
  assert.equal(sales.cells.F13.v, '1,75');

  /* Opmaak. */
  assert.deepEqual({ ...sales.cells.A1.s, bd: undefined }, { b: 1, fs: 12, c: '#ffffff', bg: '#4472c4', al: 'center', bd: undefined });
  assert.deepEqual(sales.cells.A2.s.bd.t, { w: 1, st: 'solid', c: '#999999' });
  assert.deepEqual(sales.cells.B6.s.bd, { t: { w: 3, st: 'double', c: '#000000' }, b: { w: 2, st: 'solid', c: '#000000' } });
  assert.deepEqual(sales.cells.B10.s, { i: 1, u: 1, c: '#4f81bd', bg: '#e6b9b8' });
  assert.deepEqual(sales.cells.A11, { v: 'Wrapped\ntext here', s: { wrap: 1, va: 'top' } });
  assert.equal(sales.cells.A12.v, 'plain bold tail');
  assert.equal(sales.cells.A8.s, undefined);

  /* Formules: verwijzingen zonder haken, andere bladen, hele kolommen. */
  assert.equal(sales.cells.B13.v, '=VLOOKUP("East";A2:F5;6;ONWAAR)');
  assert.equal(show('Sales 2024', 'B13'), '2260');
  assert.equal(sales.cells.C13.v, '=IF(AND(B2>1000;C2>1000);"both";"no")');
  assert.equal(sales.cells.D13.v, "='Lookup data'!$B$2*F6");
  assert.equal(show('Sales 2024', 'D13'), '171507,5');
  assert.equal(sales.cells.B14.v, "='Lookup data'!B2+Hidden!A1");
  assert.equal(show('Sales 2024', 'B14'), '15');
  assert.equal(sales.cells.C14.v, "=COUNTIF('Lookup data'!C:C;\"yes\")");
  assert.equal(show('Sales 2024', 'C14'), '2');
  assert.equal(show('Sales 2024', 'D14'), '2024-03-15');
  assert.equal(show('Weird name', 'A1'), '3930,5');
  /* SOMPRODUCT over een vergelijking rekent Pillar niet uit: de bewaarde uitkomst blijft staan. */
  assert.equal(sales.cells.E13.v, '2830');

  /* Bladinrichting: vastgezet, samengevoegd, breedtes, hoogtes, filter. */
  assert.deepEqual(sales.freeze, { rows: 1, cols: 1 });
  assert.deepEqual(sales.merges, [{ r: 16, c: 0, rs: 2, cs: 3 }]);
  assert.deepEqual(sales.colW, { 0: 133, 5: 104 });
  assert.deepEqual(sales.rowH, { 0: 37 });
  assert.deepEqual(sheetOf(data, 'Lookup data').filter, { range: 'A1:C4', hide: { 2: ['no'] } });
  /* Een miljoen lege rijen en zestienduizend lege kolommen worden niet uitgeklapt. */
  for (const s of data.sheets) assert.deepEqual([s.rows, s.cols], [100, 26], s.name);
  assert.ok(Object.keys(sales.cells).length < 120);

  assert.deepEqual(notes, [
    '3 formules die Pillar niet kent zijn vervangen door hun uitkomst',
    'één verborgen blad is zichtbaar gemaakt',
    '5 regels voor voorwaardelijke opmaak zijn weggelaten',
    '4 validatieregels zijn weggelaten',
  ]);
});

/* ---------------- Heen en terug ---------------- */

test('ods heen en terug: een bestand van Pillar komt gelijk terug, zonder wat het formaat hier niet draagt', async () => {
  const src = sampleBook();
  const bytes = await ODS.write(src, { title: 'Proef' });
  const { data, notes } = await ODS.readBook(bytes);
  assert.deepEqual(notes, []);
  assert.deepEqual(data.sheets.map((s) => s.name), ['Begroting', 'Lijsten']);
  const a = shower(src);
  const b = shower(data);
  src.sheets.forEach((sheet, si) => {
    const back = data.sheets[si];
    for (const addr of new Set([...Object.keys(sheet.cells), ...Object.keys(back.cells)])) {
      assert.equal(b(si, addr), a(si, addr), sheet.name + '!' + addr);
      /* In een .ods draagt de eerste cel van een samengevoegd blok de rand van het hele blok. */
      if (sheet.name === 'Begroting' && (addr === 'A15' || addr === 'C16')) continue;
      const want = { ...((sheet.cells[addr] || {}).s || {}) };
      const got = { ...((back.cells[addr] || {}).s || {}) };
      if (want.fmt === 'percent' && want.dec == null) delete got.dec;
      assert.deepEqual(got, want, sheet.name + '!' + addr + ' opmaak');
    }
    assert.deepEqual(back.colW, sheet.colW);
    assert.deepEqual(back.rowH, sheet.rowH);
    assert.deepEqual(back.merges, sheet.merges);
    assert.deepEqual(back.freeze, sheet.freeze);
    assert.deepEqual(back.filter, sheet.filter);
    /* Voorwaardelijke opmaak, validatie en grafieken gaan niet mee in een .ods. */
    assert.deepEqual([back.cf, back.valid, back.charts], [[], [], []]);
  });
  assert.deepEqual(data.sheets[0].cells.A15.s.bd, {
    t: { w: 1, st: 'solid', c: '#8a6406' }, r: { w: 3, st: 'double', c: '#c8325e' }, b: { w: 1, st: 'dashed', c: '#8a6406' }, l: { w: 1, st: 'solid', c: '#8a6406' },
  });
  assert.equal(data.sheets[0].cells.E5.v, '=SUM(B5:D5)');
  assert.equal(data.sheets[0].cells.D13.v, '=ROUND(B13;0)');
  assert.equal(data.sheets[0].cells.F12.v, '=Lijsten!B2*2');
  assert.equal(data.sheets[1].cells.C8.v, '=INDEX(A2:A5;MATCH(B8;B2:B5;0))');
  /* Een tweede keer schrijven en lezen verandert niets meer. */
  assert.deepEqual((await ODS.readBook(await ODS.write(data, {}))).data, data);
});

test('ods en xlsx: hetzelfde bestand geeft via beide formaten dezelfde cellen', async () => {
  const src = sampleBook();
  const viaOds = (await ODS.readBook(await ODS.write(src, {}))).data;
  const viaXlsx = (await XL.readBook(await XL.write(src, {}))).data;
  const a = shower(viaOds);
  const b = shower(viaXlsx);
  viaXlsx.sheets.forEach((sheet, si) => {
    for (const addr in sheet.cells) {
      if (sheet.cells[addr].v == null) continue;
      assert.equal(viaOds.sheets[si].cells[addr].v, sheet.cells[addr].v, sheet.name + '!' + addr);
      assert.equal(a(si, addr), b(si, addr), sheet.name + '!' + addr);
    }
  });
});

test('ods schrijven: een leeg of beschadigd model geeft toch een leesbaar bestand', async () => {
  for (const model of [null, {}, { sheets: [] }, { sheets: [{ name: "Jan's blad", cells: { A1: { v: 'x' }, B2: null } }, { name: 'jan s blad' }, null] }]) {
    const { data } = await ODS.readBook(await ODS.write(model, {}));
    assert.ok(data.sheets.length >= 1);
    assert.equal(new Set(data.sheets.map((s) => s.name.toLowerCase())).size, data.sheets.length);
  }
});

/* ---------------- Formules ---------------- */

test('ods formules lezen: van de schrijfwijze van OpenDocument naar die van Pillar', () => {
  const ctx = {
    sheet: (n) => ({ 'my sheet': 'My Sheet', data: 'Data' })[n.toLowerCase()] || null,
    name: (n) => (n === 'TaxRate' ? 'Data!$B$2' : null),
  };
  const cases = [
    ['of:=SUM([.A1:.B2];[.C3])*1.5', 'SUM(A1:B2;C3)*1,5'],
    ['of:=IF([.A1]>0.5;"a;b";TRUE())', 'IF(A1>0,5;"a;b";WAAR)'],
    ["of:=[$'My Sheet'.A1]+[$Data.$B$2]", "'My Sheet'!A1+Data!$B$2"],
    ['of:=[Data.A1:.B2]', 'Data!A1:B2'],
    ['of:=[$Data.A1:$Data.B2]', 'Data!A1:B2'],
    ['of:=INDEX([$Data.A1:.C3];2;3)', 'INDEX(Data!A1:C3;2;3)'],
    ['of:=COM.MICROSOFT.IFS([.A1]>1;"a";TRUE();"b")', 'IFS(A1>1;"a";WAAR;"b")'],
    ['of:=[.A1]%', 'A1%'],
    ['of:=SUM([.D:.D])', 'SUM(D:D)'],
    ['of:=SUM([.A1:.A1048576])', 'SUM(A1:A5000)'],
    ['of:=TaxRate*2', 'Data!$B$2*2'],
    /* Haken binnen tekst zijn geen verwijzing. */
    ['of:="[.A1]"&[.B1]', '"[.A1]"&B1'],
    /* Zonder voorvoegsel, en met dat van oudere bestanden. */
    ['=SUM([.A1])', 'SUM(A1)'],
    ['oooc:=SUM([.A1:.A2])', 'SUM(A1:A2)'],
    /* Wat Pillar niet kan: vereniging en doorsnede van bereiken, matrixconstanten, onbekende functies en bladen. */
    ['of:=SUM([.A1:.B2]~[.C1])', null],
    ['of:=SUM([.A1:.B2]![.B1:.C5])', null],
    ['of:=SUM({1;2})', null],
    ['of:=FOO([.A1])', null],
    ['of:=[$Other.A1]', null],
    ['of:=[#REF!.A1]', null],
  ];
  for (const [src, want] of cases) assert.equal(ODS.formulaIn(src, ctx), want, src);
  for (const [, want] of cases) if (want) assert.doesNotThrow(() => F.parse(want), want);
});

test('ods formules schrijven: van Pillar naar de schrijfwijze van OpenDocument', () => {
  const cases = [
    ['=SOM(A1:B2;C3)*1,5', 'of:=SUM([.A1:.B2];[.C3])*1.5'],
    ['=SUM(A1,B1)', 'of:=SUM([.A1];[.B1])'],
    ['=ALS(A1>1;"x;y";ONWAAR)', 'of:=IF([.A1]>1;"x;y";FALSE())'],
    ['=WAAR', 'of:=TRUE()'],
    ['=$A$1+B$2+$C3', 'of:=[.$A$1]+[.B$2]+[.$C3]'],
    ["='Mijn blad'!A1+#N/B", "of:=[$'Mijn blad'.A1]+#N/A"],
    ['=Blad2!A1:B2', 'of:=[$Blad2.A1:.B2]'],
    ['=SOM(A:A)', 'of:=SUM([.A$1:.A$1048576])'],
    ['=VERT.ZOEKEN(A1;Blad2!A:C;3;ONWAAR)', 'of:=VLOOKUP([.A1];[$Blad2.A$1:.C$1048576];3;FALSE())'],
    ['=A1&" ""q"""', 'of:=[.A1]&" ""q"""'],
    ['=10%*A1', 'of:=10%*[.A1]'],
    ['=TEKST(A1;"0,00")', 'of:=TEXT([.A1];"0,00")'],
    ['=AFRONDEN(B1)', 'of:=ROUND([.B1];0)'],
    ['=AFRONDEN(B1;2)', 'of:=ROUND([.B1];2)'],
    /* Nieuwere functies krijgen het voorvoegsel waaronder LibreOffice ze bewaart. */
    ['=ALS.VOORWAARDEN(A1>1;"a";WAAR;"b")', 'of:=COM.MICROSOFT.IFS([.A1]>1;"a";TRUE();"b")'],
    ['=X.ZOEKEN("x";A1:A3;B1:B3)', 'of:=COM.MICROSOFT.XLOOKUP("x";[.A1:.A3];[.B1:.B3])'],
    ['=TEKST.SAMENVOEGEN("a";"b")', 'of:=CONCATENATE("a";"b")'],
  ];
  for (const [src, want] of cases) assert.equal(ODS.formulaOut(src), want, src);
  /* Heen en terug levert een formule op die hetzelfde uitrekent. */
  const cells = { A1: { v: '4' }, B1: { v: '2,5' }, A2: { v: '6' }, A3: { v: '8' } };
  const value = (v) => O.calc({ sheets: [{ name: 'Blad1', cells: { ...cells, D1: { v } } }] }).text(0, 0, 3);
  for (const f of ['=SOM(A1:A3)*1,5', '=ALS(A1>B1;"groot";"klein")', '=AFRONDEN(A1/3;2)', '=GEMIDDELDE(A1:A3)&" stuks"', '=SOM(A:A)', '=AFRONDEN(B1)', '=ALS.VOORWAARDEN(A1>5;"a";WAAR;"b")']) {
    const back = '=' + ODS.formulaIn(ODS.formulaOut(f), {});
    assert.equal(value(back), value(f), f + ' → ' + back);
  }
});

/* ---------------- Wat LibreOffice zelf schrijft ---------------- */

test('ods lezen: herhaalde rijen en kolommen, bedekte cellen en getypeerde waarden', async () => {
  const styles = '<number:number-style style:name="N1"><number:number number:decimal-places="2" number:min-decimal-places="2" number:grouping="true"/></number:number-style>' +
    '<style:style style:name="ce1" style:family="table-cell" style:data-style-name="N1"><style:text-properties fo:font-weight="bold"/></style:style>' +
    '<style:style style:name="co1" style:family="table-column"><style:table-column-properties style:column-width="5cm"/></style:style>' +
    '<style:style style:name="co2" style:family="table-column"><style:table-column-properties style:column-width="2.258cm"/></style:style>' +
    '<style:style style:name="ro1" style:family="table-row"><style:table-row-properties style:row-height="1.5cm" style:use-optimal-row-height="false"/></style:style>';
  const rows =
    '<table:table-column table:style-name="co1"/><table:table-column table:style-name="co2" table:number-columns-repeated="16383"/>' +
    /* rij 1: drie keer dezelfde gevulde cel, dan lege cellen tot het einde van het blad */
    row('<table:table-cell office:value-type="float" office:value="7" table:number-columns-repeated="3"><text:p>7</text:p></table:table-cell><table:table-cell table:number-columns-repeated="16381"/>') +
    /* rij 2 en 3: een herhaalde gevulde rij */
    row(str('a') + '<table:table-cell/>' + num(2), ' table:number-rows-repeated="2"') +
    /* rij 4 tot 6: lege rijen */
    row('<table:table-cell table:number-columns-repeated="16384"/>', ' table:number-rows-repeated="3"') +
    /* rij 7: samengevoegd over twee kolommen en twee rijen, met een bedekte cel ernaast */
    row('<table:table-cell office:value-type="string" table:number-columns-spanned="2" table:number-rows-spanned="2"><text:p>blok</text:p></table:table-cell><table:covered-table-cell/>' + num(9), ' table:style-name="ro1"') +
    row('<table:covered-table-cell table:number-columns-repeated="2"/>' + str('onder')) +
    /* rij 9: de soorten waarden */
    row('<table:table-cell office:value-type="percentage" office:value="0.125"><text:p>12,5%</text:p></table:table-cell>' +
      '<table:table-cell office:value-type="currency" office:currency="EUR" office:value="12.5"><text:p>€ 12,50</text:p></table:table-cell>' +
      '<table:table-cell office:value-type="date" office:date-value="2024-03-15"><text:p>15-3-24</text:p></table:table-cell>' +
      '<table:table-cell office:value-type="date" office:date-value="2024-03-15T14:30:00"><text:p>x</text:p></table:table-cell>' +
      '<table:table-cell office:value-type="time" office:time-value="PT09H30M00S"><text:p>09:30</text:p></table:table-cell>' +
      '<table:table-cell office:value-type="boolean" office:boolean-value="true"><text:p>WAAR</text:p></table:table-cell>' +
      '<table:table-cell table:style-name="ce1" office:value-type="float" office:value="1234.5"><text:p>1.234,50</text:p></table:table-cell>' +
      '<table:table-cell table:formula="of:=1/0" office:value-type="string" office:string-value="" calcext:value-type="error"><text:p>#DIV/0!</text:p></table:table-cell>') +
    /* rij 10: tekst met meer spaties, een tab, een regeleinde, twee alinea's en een opmerking */
    row('<table:table-cell office:value-type="string"><office:annotation><dc:date>2024-01-01</dc:date><text:p>een opmerking</text:p></office:annotation>' +
      '<text:p>a<text:s text:c="3"/>b<text:tab/>c<text:line-break/>d <text:span>e</text:span> &amp; f</text:p><text:p>tweede</text:p></table:table-cell>') +
    /* daarna een miljoen lege rijen */
    row('<table:table-cell table:number-columns-repeated="16384"/>', ' table:number-rows-repeated="1048566"');
  const { data, notes } = await ODS.readBook(await mini(table('Blad', rows), { styles }));
  const sheet = data.sheets[0];
  const c = sheet.cells;
  const show = shower(data);
  assert.deepEqual([c.A1.v, c.B1.v, c.C1.v, c.D1], ['7', '7', '7', undefined]);
  assert.deepEqual([c.A2.v, c.B2, c.C2.v, c.A3.v, c.C3.v, c.A4], ['a', undefined, '2', 'a', '2', undefined]);
  assert.deepEqual(sheet.merges, [{ r: 6, c: 0, rs: 2, cs: 2 }]);
  assert.deepEqual([c.A7.v, c.B7, c.C7.v, c.A8, c.C8.v], ['blok', undefined, '9', undefined, 'onder']);
  assert.deepEqual(sheet.rowH, { 6: 57 });
  assert.deepEqual(c.A9, { v: '12,5%', s: { fmt: 'percent' } });
  assert.equal(show(0, 'A9'), '12,5%');
  assert.equal(show(0, 'B9'), '€ 12,50');
  assert.deepEqual(c.C9, { v: '15-03-2024', s: { fmt: 'date' } });
  assert.deepEqual(c.D9, { v: '15-03-2024 14:30', s: { fmt: 'datetime' } });
  assert.deepEqual(c.E9, { v: '09:30', s: { fmt: 'time' } });
  assert.equal(show(0, 'F9'), 'WAAR');
  assert.deepEqual(c.G9, { v: '1234,5', s: { b: 1, fmt: 'number' } });
  assert.equal(show(0, 'G9'), '1.234,50');
  assert.equal(c.H9.v, '=1/0');
  assert.equal(show(0, 'H9'), '#DEEL/0!');
  assert.equal(c.A10.v, 'a   b\tc\nd e & f\ntweede');
  /* De breedte van de eerste kolom is afwijkend, de rest heeft de standaardbreedte van het bestand. */
  assert.deepEqual(sheet.colW, { 0: 189 });
  assert.deepEqual([sheet.rows, sheet.cols], [100, 26]);
  assert.deepEqual(notes, []);
});

test('ods lezen: te veel rijen en kolommen worden afgekapt en gemeld', async () => {
  const lang = table('Lang', row(num(1), ' table:number-rows-repeated="6000"'));
  const breed = table('Breed', row('<table:table-cell table:number-columns-repeated="199"/>' + num(200) + num(201)));
  const { data, notes } = await ODS.readBook(await mini(lang + breed));
  assert.equal(data.sheets[0].rows, 5000);
  assert.equal(data.sheets[0].cells.A5000.v, '1');
  assert.equal(data.sheets[0].cells.A5001, undefined);
  assert.equal(data.sheets[1].cells.GR1.v, '200');
  assert.equal(data.sheets[1].cells.GS1, undefined);
  assert.deepEqual(notes, ['meer dan 5000 rijen in “Lang”: de rest is weggelaten', 'meer dan 200 kolommen in “Breed”: de rest is weggelaten']);
});

test('ods lezen: benoemde bereiken, verborgen bladen, filter, vastzetten en wat niet meekomt', async () => {
  const styles = '<style:style style:name="ta2" style:family="table"><style:table-properties table:display="false"/></style:style>';
  const data1 = row(str('Naam') + str('Stad')) + row(str('Anna') + str('Utrecht')) + row(str('Bram') + str('Zwolle'), ' table:visibility="filter"') + row(str('Coen') + str('Assen')) +
    row('<table:table-cell table:formula="of:=Tarief*2" office:value-type="float" office:value="42"><text:p>42</text:p></table:table-cell>' +
      '<table:table-cell table:formula="of:=ONBEKEND([.A1])" office:value-type="float" office:value="7"><text:p>7</text:p></table:table-cell>' +
      '<table:table-cell table:formula="of:=ONBEKEND([.A1])"/>');
  const shapes = '<table:shapes><draw:frame><draw:object xlink:href="./Object 1"/><draw:image xlink:href="./ObjectReplacements/Object 1"/></draw:frame>' +
    '<draw:frame><draw:image xlink:href="Pictures/a.png"/></draw:frame></table:shapes>';
  const after = '<table:named-expressions><table:named-range table:name="Tarief" table:base-cell-address="$Geheim.$A$1" table:cell-range-address="$Geheim.$A$1"/></table:named-expressions>' +
    '<table:database-ranges><table:database-range table:name="x" table:target-range-address="Gegevens.A1:Gegevens.B4" table:display-filter-buttons="true">' +
    '<table:filter><table:filter-and><table:filter-condition table:field-number="1" table:value="Utrecht" table:operator="="><table:filter-set-item table:value="Utrecht"/><table:filter-set-item table:value="Assen"/></table:filter-condition>' +
    '<table:filter-condition table:field-number="0" table:value="B" table:operator="begins"/></table:filter-and></table:filter></table:database-range></table:database-ranges>' +
    '<calcext:conditional-formats><calcext:conditional-format calcext:target-range-address="Gegevens.A1:Gegevens.A4"/></calcext:conditional-formats>' +
    '<table:content-validations><table:content-validation table:name="v1"/></table:content-validations>';
  const item = (name, type, value) => '<config:config-item config:name="' + name + '" config:type="' + type + '">' + value + '</config:config-item>';
  const settings = '<?xml version="1.0"?><office:document-settings xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0" xmlns:ooo="http://openoffice.org/2004/office">' +
    '<office:settings><config:config-item-set config:name="ooo:view-settings"><config:config-item-map-indexed config:name="Views"><config:config-item-map-entry>' +
    '<config:config-item-map-named config:name="Tables"><config:config-item-map-entry config:name="Gegevens">' +
    item('HorizontalSplitMode', 'short', 2) + item('VerticalSplitMode', 'short', 2) + item('HorizontalSplitPosition', 'int', 1) + item('VerticalSplitPosition', 'int', 1) +
    '</config:config-item-map-entry><config:config-item-map-entry config:name="Geheim">' +
    /* een gesplitst (niet vastgezet) venster telt niet */
    item('HorizontalSplitMode', 'short', 1) + item('VerticalSplitMode', 'short', 0) + item('HorizontalSplitPosition', 'int', 3000) + item('VerticalSplitPosition', 'int', 0) +
    '</config:config-item-map-entry></config:config-item-map-named>' + item('ActiveTable', 'string', 'Geheim') +
    '</config:config-item-map-entry></config:config-item-map-indexed></config:config-item-set></office:settings></office:document-settings>';
  const { data, notes } = await ODS.readBook(await mini(table('Gegevens', data1 + shapes) + table('Geheim', row(num(21)), ' table:style-name="ta2"'), { styles, after, settings }));
  assert.deepEqual(data.sheets.map((s) => s.name), ['Gegevens', 'Geheim']);
  assert.equal(data.active, 1);
  const c = data.sheets[0].cells;
  assert.equal(c.A5.v, '=Geheim!$A$1*2');
  assert.equal(shower(data)(0, 'A5'), '42');
  /* Een onbekende functie: met bewaarde uitkomst wordt het die uitkomst, zonder blijft de formule staan. */
  assert.equal(c.B5.v, '7');
  assert.equal(c.C5.v, '=ONBEKEND([.A1])');
  assert.deepEqual(data.sheets[0].filter, { range: 'A1:B4', hide: { 1: ['Zwolle'] } });
  assert.deepEqual(data.sheets[0].freeze, { rows: 1, cols: 1 });
  assert.deepEqual(data.sheets[1].freeze, { rows: 0, cols: 0 });
  assert.deepEqual(notes, [
    'één formule die Pillar niet kent is vervangen door haar uitkomst',
    'één formule kent Pillar niet',
    'één verborgen blad is zichtbaar gemaakt',
    'één grafiek kon niet worden overgenomen',
    'één afbeelding is weggelaten',
    'één regel voor voorwaardelijke opmaak is weggelaten',
    'één validatieregel is weggelaten',
    'één filtervoorwaarde is niet toegepast',
  ]);
});

/* ---------------- Geldigheid van wat geschreven wordt ---------------- */

test('ods schrijven: het pakket is opgebouwd zoals OpenDocument voorschrijft', async () => {
  const bytes = await ODS.write(sampleBook(), { title: 'Proef & <test>' });
  /* Het eerste bestand in de zip is 'mimetype', onverpakt, zodat de soort op een vaste plek in het bestand staat. */
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 38 + MIME.length));
  assert.equal(head.slice(0, 2), 'PK');
  assert.equal(bytes[8] | (bytes[9] << 8), 0, 'mimetype is verpakt');
  assert.equal(head.slice(30, 38), 'mimetype');
  assert.equal(head.slice(38), MIME);

  const zip = await Z.read(bytes);
  assert.deepEqual(zip.names, ['mimetype', 'content.xml', 'styles.xml', 'settings.xml', 'meta.xml', 'META-INF/manifest.xml']);
  const docs = {};
  for (const name of zip.names) if (/\.xml$/.test(name)) docs[name] = X.parse(await zip.text(name)); // gooit bij slecht gevormde XML
  /* Het manifest noemt elk bestand, en niets wat er niet is. */
  const listed = docs['META-INF/manifest.xml'].children('file-entry').map((n) => n.attr('manifest:full-path'));
  assert.deepEqual(listed.sort(), ['/', 'content.xml', 'meta.xml', 'settings.xml', 'styles.xml']);
  assert.equal(docs['META-INF/manifest.xml'].children('file-entry').find((n) => n.attr('manifest:full-path') === '/').attr('manifest:media-type'), MIME);
  assert.equal(docs['meta.xml'].find('title').text(), 'Proef & <test>');

  /* Elke stijl waar een cel, kolom of rij naar verwijst bestaat. */
  const content = docs['content.xml'];
  const known = new Set(['Default']);
  for (const n of content.child('automatic-styles').children()) known.add(n.attr('style:name'));
  const tables = content.find('spreadsheet').children('table');
  assert.deepEqual(tables.map((t) => t.attr('table:name')), ['Begroting', 'Lijsten']);
  let cells = 0;
  for (const t of tables) {
    for (const n of [...t.findAll('table-cell'), ...t.findAll('covered-table-cell'), ...t.findAll('table-column'), ...t.findAll('table-row'), t]) {
      const style = n.attr('table:style-name');
      if (style != null) assert.ok(known.has(style), 'onbekende stijl ' + style);
      if (n.local === 'table-cell') cells++;
    }
    for (const n of content.child('automatic-styles').children('style')) {
      const d = n.attr('style:data-style-name');
      if (d != null) assert.ok(known.has(d), 'onbekende notatie ' + d);
    }
    /* Elke rij beslaat evenveel kolommen als er kolommen zijn opgegeven. */
    const width = (nodes) => nodes.reduce((sum, n) => sum + (+n.attr('table:number-columns-repeated') || 1), 0);
    const cols = width(t.children('table-column'));
    for (const r of t.children('table-row')) {
      const w = width(r.children().filter((n) => n.local === 'table-cell' || n.local === 'covered-table-cell'));
      assert.ok(w <= cols, 'rij breder dan het blad: ' + w + ' > ' + cols);
    }
  }
  assert.ok(cells > 60);
  /* Het filter staat als bereik met knoppen en met de zichtbare waarden. */
  const db = content.find('database-range');
  assert.equal(db.attr('table:target-range-address'), '$Lijsten.$A$1:Lijsten.$C$5');
  assert.deepEqual(db.findAll('filter-set-item').map((n) => n.attr('table:value')), ['Utrecht', 'Assen']);
});

test('ods schrijven: waarden krijgen hun soort, formules hun uitkomst', async () => {
  const bytes = await ODS.write({ sheets: [{ name: 'Blad', cells: {
    A1: { v: '1234,5' }, A2: { v: '15-03-2024' }, A3: { v: '12,5%' }, A4: { v: 'WAAR' }, A5: { v: '00123', s: { fmt: 'text' } },
    A6: { v: '=SOM(A1;10)*1,5' }, A7: { v: '=1/0' }, A8: { v: '=A5&"!"' }, A9: { v: 'tekst <met> &  tekens\nen een regel' }, A10: { v: '09:30' },
    A11: { v: '12,5', s: { fmt: 'currency' } }, A12: { v: '15-03-2024 14:45' },
  } }] }, {});
  const content = X.parse(await (await Z.read(bytes)).text('content.xml'));
  const rows = content.find('table').children('table-row');
  const cell = (n) => rows[n - 1].children('table-cell')[0];
  const at = (n, name) => cell(n).attr(name, null);
  assert.deepEqual([at(1, 'office:value-type'), at(1, 'office:value')], ['float', '1234.5']);
  assert.deepEqual([at(2, 'office:value-type'), at(2, 'office:date-value')], ['date', '2024-03-15']);
  assert.deepEqual([at(3, 'office:value-type'), at(3, 'office:value')], ['percentage', '0.125']);
  assert.deepEqual([at(4, 'office:value-type'), at(4, 'office:boolean-value')], ['boolean', 'true']);
  assert.deepEqual([at(5, 'office:value-type'), cell(5).text()], ['string', '00123']);
  assert.deepEqual([at(6, 'table:formula'), at(6, 'office:value-type'), at(6, 'office:value')], ['of:=SUM([.A1];10)*1.5', 'float', '1866.75']);
  assert.deepEqual([at(7, 'table:formula'), at(7, 'calcext:value-type'), cell(7).text()], ['of:=1/0', 'error', '#DIV/0!']);
  assert.deepEqual([at(8, 'table:formula'), at(8, 'office:value-type'), cell(8).text()], ['of:=[.A5]&"!"', 'string', '00123!']);
  assert.equal(cell(9).children('p').length, 2);
  assert.deepEqual([at(10, 'office:value-type'), at(10, 'office:time-value')], ['time', 'PT09H30M00S']);
  assert.deepEqual([at(11, 'office:value-type'), at(11, 'office:currency'), at(11, 'office:value')], ['currency', 'EUR', '12.5']);
  assert.deepEqual([at(12, 'office:value-type'), at(12, 'office:date-value')], ['date', '2024-03-15T14:45:00']);
  /* En alles komt weer terug zoals het was. */
  const { data } = await ODS.readBook(bytes);
  assert.equal(data.sheets[0].cells.A9.v, 'tekst <met> &  tekens\nen een regel');
  assert.equal(data.sheets[0].cells.A12.v, '15-03-2024 14:45');
  assert.equal(shower(data)(0, 'A11'), '€ 12,50');
});

/* ---------------- Fouten ---------------- */

test('ods lezen: duidelijke meldingen bij bestanden die geen spreadsheet zijn', async () => {
  const fails = async (bytes, re) => assert.rejects(() => ODS.readBook(bytes), (e) => re.test(e.message) || assert.fail(e.message));
  await fails(enc('dit is gewoon tekst'), /geen geldige OpenDocument-spreadsheet/);
  await fails(new Uint8Array(0), /geen geldige OpenDocument-spreadsheet/);
  await fails(await Z.write([{ name: 'iets.txt', data: 'x' }]), /geen geldige OpenDocument-spreadsheet/);
  /* Met een wachtwoord: het manifest noemt de versleuteling. */
  const locked = '<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml">' +
    '<manifest:encryption-data manifest:checksum-type="x" manifest:checksum="y"/></manifest:file-entry></manifest:manifest>';
  await fails(await mini(table('Blad', row(num(1))), { manifest: locked }), /wachtwoord beveiligd/);
  /* Andere OpenDocument-bestanden. */
  await fails(await mini('', { mime: 'application/vnd.oasis.opendocument.text' }), /tekstdocument/);
  await fails(await mini('', { mime: 'application/vnd.oasis.opendocument.presentation' }), /presentatie/);
  await fails(await mini(''), /geen werkbladen/);
  /* Een oud Excel-bestand of een Excel-werkmap met wachtwoord onder de naam .ods. */
  const ole = new Uint8Array(1024);
  ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  await fails(ole, /oud Excel-bestand/);
});

test('ods lezen: een Excel-werkmap met de verkeerde naam wordt toch gelezen', async () => {
  const { data } = await ODS.readBook(fixture('openpyxlXlsx'));
  assert.deepEqual(data.sheets.map((s) => s.name), ['Sales 2024', 'Lookup data', 'Hidden', 'Weird name']);
  assert.equal(data.sheets[0].charts.length, 1);
});

/* ---------------- Aanmelding ---------------- */

test('ods: het formaat meldt zich aan met lezen en schrijven voor Sheets', async () => {
  const f = ODS.format;
  assert.equal(f.id, 'ods');
  assert.equal(f.app, 'sheets');
  assert.equal(f.binary, true);
  assert.deepEqual(f.ext, ['ods', 'ots']);
  assert.equal(f.mime, MIME);
  const info = { name: 'x.ods' };
  const data = await f.read(fixture('libreOds'), info);
  assert.equal(data.sheets.length, 4);
  assert.ok(Array.isArray(info.notes) && info.notes.length === 4);
  const out = await f.write(data, { title: 'x' });
  assert.ok(out instanceof Uint8Array && out[0] === 0x50 && out[1] === 0x4b);
});
