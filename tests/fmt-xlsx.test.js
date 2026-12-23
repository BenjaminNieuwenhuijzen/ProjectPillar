/* Tests van de omzetter voor Excel-werkmappen (.xlsx): echte bestanden van openpyxl en LibreOffice,
   heen en terug door de eigen schrijver, formulevertaling, de geldigheid van wat geschreven wordt en
   de meldingen bij bestanden die niet te lezen zijn. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const XL = require('../js/fmt-xlsx.js');
const Z = require('../js/zip.js');
const X = require('../js/xml.js');
const F = require('../js/formula.js');
const O = require('../js/sheetops.js');
const { fixture, sampleBook } = require('./sheet-fixtures.js');

const enc = (s) => new TextEncoder().encode(s);
/* De weergavetekst van een cel, zoals Sheets haar toont (met een gewone spatie waar Sheets een harde zet). */
function shower(book) {
  const calc = O.calc(book);
  return (sheet, addr) => {
    const si = typeof sheet === 'number' ? sheet : book.sheets.findIndex((s) => s.name === sheet);
    const p = F.parseAddr(addr);
    return calc.text(si, p.r, p.c).replace(/\u00a0/g, ' ');
  };
}
const sheetOf = (book, name) => book.sheets.find((s) => s.name === name);

/* Bouwt een kleine werkmap uit losse XML, zoals Excel die schrijft. */
const CT = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
  '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>';
const ROOT_RELS = '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
function mini({ sheets, workbookExtra = '', wbPr = '', styles = null, shared = null, theme = null }) {
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  let rels = '';
  let list = '';
  const files = [{ name: '[Content_Types].xml', data: CT }, { name: '_rels/.rels', data: ROOT_RELS }];
  sheets.forEach((s, i) => {
    rels += '<Relationship Id="rId' + (i + 1) + '" Type="' + R + 'worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>';
    list += '<sheet name="' + X.attr(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"' + (s.state ? ' state="' + s.state + '"' : '') + '/>';
    files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: '<?xml version="1.0"?><worksheet ' + NS + '>' + (s.before || '') + '<sheetData>' + s.data + '</sheetData>' + (s.after || '') + '</worksheet>' });
  });
  if (styles) rels += '<Relationship Id="rIdS" Type="' + R + 'styles" Target="styles.xml"/>';
  if (shared) rels += '<Relationship Id="rIdT" Type="' + R + 'sharedStrings" Target="sharedStrings.xml"/>';
  if (theme) rels += '<Relationship Id="rIdH" Type="' + R + 'theme" Target="theme/theme1.xml"/>';
  files.push({ name: 'xl/workbook.xml', data: '<?xml version="1.0"?><workbook ' + NS + '>' + wbPr + '<sheets>' + list + '</sheets>' + workbookExtra + '</workbook>' });
  files.push({ name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels + '</Relationships>' });
  if (styles) files.push({ name: 'xl/styles.xml', data: '<?xml version="1.0"?><styleSheet ' + NS + '>' + styles + '</styleSheet>' });
  if (shared) files.push({ name: 'xl/sharedStrings.xml', data: '<?xml version="1.0"?><sst ' + NS + '>' + shared + '</sst>' });
  if (theme) files.push({ name: 'xl/theme/theme1.xml', data: theme });
  return Z.write(files);
}

/* ---------------- Echte bestanden ---------------- */

test('xlsx lezen: een werkmap van openpyxl komt over met waarden, formules en opmaak', async () => {
  const { data, notes } = await XL.readBook(fixture('openpyxlXlsx'));
  assert.deepEqual(data.sheets.map((s) => s.name), ['Sales 2024', 'Lookup data', 'Hidden', 'Weird name']);
  const show = shower(data);
  const sales = sheetOf(data, 'Sales 2024');

  /* Getallen, formules en notaties: de uitkomst rekent Pillar zelf uit, want openpyxl bewaart er geen. */
  assert.equal(sales.cells.B2.v, '1200,5');
  assert.equal(show('Sales 2024', 'B2'), '1.200,50');
  assert.equal(sales.cells.F2.v, '=SUM(B2:E2)');
  assert.equal(show('Sales 2024', 'F2'), '5.150,50');
  assert.equal(sales.cells.G2.v, '=F2/$F$6');
  assert.equal(show('Sales 2024', 'G2'), '30,0%');
  assert.equal(show('Sales 2024', 'B6'), '€ 3.930,50');
  assert.equal(show('Sales 2024', 'F6'), '€ 17.150,75');
  assert.equal(show('Sales 2024', 'G6'), '100%');

  /* Datum, tijd, tekst die op een getal lijkt, waar/onwaar en fouten. */
  assert.deepEqual(sales.cells.B8, { v: '15-03-2024', s: { fmt: 'date' } });
  assert.equal(show('Sales 2024', 'C8'), '15-03-2024 14:30');
  assert.equal(show('Sales 2024', 'D8'), '09:05:30');
  assert.deepEqual(sales.cells.B9, { v: '00123', s: { fmt: 'text' } });
  assert.equal(show('Sales 2024', 'C9'), 'WAAR');
  assert.equal(show('Sales 2024', 'D9'), '#DEEL/0!');
  assert.equal(show('Sales 2024', 'E9'), '#N/B');
  assert.equal(sales.cells.F9.v, '0,000001234');
  assert.equal(show('Sales 2024', 'F12'), '12345,7');
  /* Een tijdsduur en een bedrag in dollars kent Pillar niet als notatie: het getal blijft staan. */
  assert.equal(sales.cells.F13.v, '1,75');
  assert.deepEqual(sales.cells.F15, { v: '1234,5', s: { fmt: 'number' } });

  /* Opmaak: koprij, themakleur met tint, randen, terugloop en opgemaakte tekst als gewone tekst. */
  assert.deepEqual({ ...sales.cells.A1.s, bd: undefined }, { b: 1, fs: 12, c: '#ffffff', bg: '#4472c4', al: 'center', bd: undefined });
  assert.deepEqual(sales.cells.A2.s.bd.t, { w: 1, st: 'solid', c: '#999999' });
  assert.deepEqual(sales.cells.B6.s.bd, { t: { w: 3, st: 'double', c: '#000000' }, b: { w: 2, st: 'solid', c: '#000000' } });
  assert.deepEqual(sales.cells.B10.s, { i: 1, u: 1, c: '#4f81bd', bg: '#e6b9b8' });
  assert.deepEqual(sales.cells.A11, { v: 'Wrapped\ntext here', s: { va: 'top', wrap: 1 } });
  assert.equal(sales.cells.A12.v, 'plain bold tail');
  /* Onderaan uitlijnen is in Excel de standaard en wordt dus niet als keuze overgenomen. */
  assert.equal(sales.cells.A8.s, undefined);

  /* Formules: argumenten met puntkomma, ONWAAR, een benoemd bereik ingevuld, verwijzing naar een ander blad. */
  assert.equal(sales.cells.B13.v, '=VLOOKUP("East";A2:F5;6;ONWAAR)');
  assert.equal(show('Sales 2024', 'B13'), '2260');
  assert.equal(sales.cells.D13.v, "='Lookup data'!$B$2*F6");
  assert.equal(show('Sales 2024', 'D13'), '171507,5');
  assert.equal(sales.cells.B14.v, "='Lookup data'!B2+Hidden!A1");
  assert.equal(show('Sales 2024', 'B14'), '15');
  assert.equal(show('Sales 2024', 'C14'), '2');
  assert.equal(show('Sales 2024', 'D14'), '2024-03-15');
  assert.equal(sheetOf(data, 'Weird name').cells.A1.v, "=SUM('Sales 2024'!B2:B5)");
  assert.equal(show('Weird name', 'A1'), '3930,5');
  /* Wat Pillar niet kent blijft als formule staan (er is geen bewaarde uitkomst) en wordt gemeld. */
  assert.equal(sales.cells.E14.v, '=LET(x,2,x*3)');
  assert.equal(show('Sales 2024', 'E14'), '#NAAM?');

  /* Bladinrichting. */
  assert.deepEqual(sales.freeze, { rows: 1, cols: 1 });
  assert.deepEqual(sales.merges, [{ r: 16, c: 0, rs: 2, cs: 3 }]);
  assert.deepEqual(sales.colW, { 0: 126, 5: 98 });
  assert.deepEqual(sales.rowH, { 0: 37 });

  /* Voorwaardelijke opmaak en validatie. */
  assert.deepEqual(sales.cf, [
    { range: 'B2:E5', kind: 'cell', op: 'gt', v1: '1400', v2: '', s: { c: '#006100', bg: '#c6efce' } },
    { range: 'B2:E5', kind: 'cell', op: 'lt', v1: '500', v2: '', s: { c: '#9c0006', b: 1, bg: '#ffc7ce' } },
    { range: 'F2:F5', kind: 'scale', min: '#f8696b', mid: '#ffeb84', max: '#63be7b' },
    { range: 'G2:G5', kind: 'bar', color: '#638ec6' },
    { range: 'A2:A5', kind: 'cell', op: 'contains', v1: 'est', v2: '', s: { c: '#ff0000' } },
    { range: 'B2:B5', kind: 'cell', op: 'top', v1: '2', v2: '', s: { i: 1 } },
  ]);
  assert.deepEqual(sales.valid, [
    { type: 'list', list: ['yes', 'no', 'maybe'], strict: 1, range: 'B20:B25' },
    { type: 'list', list: ['alpha', 'beta', 'gamma'], strict: 1, range: 'C20' },
    { type: 'number', min: '0', max: '1,5', strict: 0, range: 'D20' },
    { type: 'whole', min: '6', max: '', strict: 0, range: 'E20' },
  ]);

  /* Filter: de verborgen waarde wordt afgeleid uit wat het bestand laat zien. */
  assert.deepEqual(sheetOf(data, 'Lookup data').filter, { range: 'A1:C4', hide: { 2: ['no'] } });

  /* Grafieken: een kolomgrafiek over een aaneengesloten blok en een spreidingsdiagram. */
  assert.equal(sales.charts.length, 1);
  const col = sales.charts[0];
  assert.deepEqual([col.type, col.range, col.headerRow, col.headerCol, col.byRows, col.title, col.xTitle, col.yTitle],
    ['column', 'A1:E5', true, true, false, 'Sales by quarter', 'Region', 'EUR']);
  const sc = sheetOf(data, 'Lookup data').charts[0];
  assert.deepEqual([sc.type, sc.range, sc.headerRow, sc.headerCol, sc.title], ['scatter', 'D1:E4', true, false, 'Scatter']);

  assert.deepEqual(notes, [
    '2 formules kent Pillar niet',
    'één verborgen blad is zichtbaar gemaakt',
    'één grafiekblad is overgeslagen',
    'één grafiek kon niet worden overgenomen',
    'één regel voor voorwaardelijke opmaak is weggelaten',
  ]);
});

test('xlsx lezen: een werkmap van LibreOffice, met bewaarde uitkomsten', async () => {
  const { data, notes } = await XL.readBook(fixture('libreXlsx'));
  const show = shower(data);
  const sales = sheetOf(data, 'Sales 2024');
  assert.equal(sales.cells.F2.v, '=SUM(B2:E2)');
  assert.equal(show('Sales 2024', 'F6'), '€ 17.150,75');
  assert.equal(show('Sales 2024', 'B8'), '15-03-2024');
  assert.equal(show('Sales 2024', 'D8'), '09:05:30');
  assert.deepEqual(sales.cells.B9, { v: '00123', s: { fmt: 'text' } });
  assert.equal(show('Sales 2024', 'B13'), '2260');
  /* SOMPRODUCT over een vergelijking kan Pillar niet uitrekenen; LibreOffice bewaarde de uitkomst wel. */
  assert.equal(sales.cells.E13.v, '2830');
  /* LibreOffice zet geen uitlijning onderaan bij gewone cellen: die mag niet opduiken. */
  for (const a in sales.cells) assert.notEqual(sales.cells[a].s && sales.cells[a].s.va, 'bottom', a);
  assert.deepEqual(sales.freeze, { rows: 1, cols: 1 });
  assert.deepEqual(sales.merges, [{ r: 16, c: 0, rs: 2, cs: 3 }]);
  assert.equal(sales.cf.length, 6);
  assert.equal(sales.valid.length, 4);
  assert.deepEqual(sheetOf(data, 'Lookup data').filter, { range: 'A1:C4', hide: { 2: ['no'] } });
  const col = sales.charts.find((c) => c.type === 'column');
  assert.deepEqual([col.range, col.title, col.xTitle, col.yTitle], ['A1:E5', 'Sales by quarter', 'Region', 'EUR']);
  assert.ok(notes.includes('3 formules die Pillar niet kent zijn vervangen door hun uitkomst'), notes.join(' | '));
  assert.ok(notes.includes('één verborgen blad is zichtbaar gemaakt'));
});

/* ---------------- Heen en terug ---------------- */

test('xlsx heen en terug: een bestand van Pillar komt gelijk terug', async () => {
  const src = sampleBook();
  const bytes = await XL.write(src, { title: 'Proef' });
  const { data, notes } = await XL.readBook(bytes);
  assert.deepEqual(notes, []);
  assert.deepEqual(data.sheets.map((s) => s.name), ['Begroting', 'Lijsten']);
  const a = shower(src);
  const b = shower(data);
  src.sheets.forEach((sheet, si) => {
    const back = data.sheets[si];
    for (const addr of new Set([...Object.keys(sheet.cells), ...Object.keys(back.cells)])) {
      assert.equal(b(si, addr), a(si, addr), sheet.name + '!' + addr);
      const want = { ...((sheet.cells[addr] || {}).s || {}) };
      const got = { ...((back.cells[addr] || {}).s || {}) };
      /* Procenten zonder opgegeven decimalen krijgen het aantal dat de waarde nodig heeft. */
      if (want.fmt === 'percent' && want.dec == null) delete got.dec;
      assert.deepEqual(got, want, sheet.name + '!' + addr + ' opmaak');
    }
    assert.deepEqual(back.colW, sheet.colW);
    assert.deepEqual(back.rowH, sheet.rowH);
    assert.deepEqual(back.merges, sheet.merges);
    assert.deepEqual(back.freeze, sheet.freeze);
    assert.deepEqual(back.filter, sheet.filter);
    assert.deepEqual(back.cf, sheet.cf);
    assert.deepEqual(back.valid, sheet.valid);
    assert.equal(back.charts.length, sheet.charts.length);
    sheet.charts.forEach((c, i) => {
      const g = back.charts[i];
      for (const key of ['type', 'range', 'title', 'xTitle', 'yTitle', 'palette', 'headerRow', 'headerCol', 'byRows', 'stacked', 'labels', 'x', 'y', 'w', 'h']) {
        assert.deepEqual(g[key], c[key], sheet.name + ' grafiek ' + i + ' ' + key);
      }
    });
  });
  /* Formules staan na het inlezen onder de naam die Pillar zelf gebruikt. */
  assert.equal(data.sheets[0].cells.E5.v, '=SUM(B5:D5)');
  assert.equal(data.sheets[0].cells.F8.v, '=IF(E8>10000;"veel";"weinig")');
  assert.equal(data.sheets[0].cells.D13.v, '=ROUND(B13;0)');
  assert.equal(data.sheets[0].cells.E13.v, '=XLOOKUP("Toeslagen";A5:A7;B5:B7)');
  assert.equal(data.sheets[1].cells.B7.v, '=SUMIF(C2:C5;"Utrecht";B2:B5)');
  /* Een tweede keer schrijven en lezen verandert niets meer. */
  const again = (await XL.readBook(await XL.write(data, {}))).data;
  for (const s of [data, again]) for (const sh of s.sheets) for (const c of sh.charts) delete c.id;
  assert.deepEqual(again, data);
});

test('xlsx schrijven: een leeg of beschadigd model geeft toch een leesbare werkmap', async () => {
  for (const model of [null, {}, { sheets: [] }, { sheets: [{ name: 'A/B:C*?[x]', cells: { A1: { v: 'x' }, ZZZ1: { v: 'buiten' }, B2: null } }, { name: 'a b c x' }, null] }]) {
    const { data } = await XL.readBook(await XL.write(model, {}));
    assert.ok(data.sheets.length >= 1);
    for (const s of data.sheets) assert.ok(s.name.length > 0 && !/[\\/:*?[\]]/.test(s.name), s.name);
    assert.equal(new Set(data.sheets.map((s) => s.name.toLowerCase())).size, data.sheets.length);
  }
});

/* ---------------- Formules ---------------- */

test('xlsx formules lezen: van de schrijfwijze van Excel naar die van Pillar', () => {
  const ctx = {
    sheet: (n) => ({ 'my sheet': 'My Sheet', data: 'Data' })[n.toLowerCase()] || null,
    name: (n) => (n === 'TaxRate' ? 'Data!$B$2' : null),
  };
  const cases = [
    ['SUM(A1:B2,C3)*1.5', 'SUM(A1:B2;C3)*1,5'],
    ['IF(A1>0.5,"a,b",TRUE)', 'IF(A1>0,5;"a,b";WAAR)'],
    ['IF(A1>.5,1.25,-2.5E-3)', 'IF(A1>0,5;1,25;-2.5E-3)'],
    ['MAX(A1 , B1)', 'MAX(A1;B1)'],
    ['_xlfn.XLOOKUP("x",A1:A3,B1:B3)', 'XLOOKUP("x";A1:A3;B1:B3)'],
    ['_xlfn.IFS(A1>1,"a",TRUE,"b")', 'IFS(A1>1;"a";WAAR;"b")'],
    ['_xlfn.CONCAT(A1:A3)', 'CONCAT(A1:A3)'],
    ["'My Sheet'!A1+Data!$B$2", "'My Sheet'!A1+Data!$B$2"],
    ['A1&" ""q"" "&B1', 'A1&" ""q"" "&B1'],
    ['ROUND(A1,2)+10%', 'ROUND(A1;2)+10%'],
    ['#REF!+1', '#VERW!+1'],
    ['IFERROR(1/0,#N/A)', 'IFERROR(1/0;#N/B)'],
    ['TRUE()', 'WAAR'],
    ['A1=FALSE', 'A1=ONWAAR'],
    ['SUMIF(A:A,">1,5",B:B)', 'SUMIF(A:A;">1,5";B:B)'],
    ['COUNTIF(A1:A3,"<>"&B1)', 'COUNTIF(A1:A3;"<>"&B1)'],
    ['(A1+B1)*-C1^2', '(A1+B1)*-C1^2'],
    /* Hele rijen en bereiken tot het einde van het blad worden binnen de grenzen van Pillar gebracht. */
    ['SUM(1:3)', 'SUM(A1:GR3)'],
    ['SUM(A1:A1048576)', 'SUM(A1:A5000)'],
    /* Een benoemd bereik wordt ingevuld. */
    ['TaxRate*2', 'Data!$B$2*2'],
    /* Wat Pillar niet kan: een andere werkmap, matrixconstanten, 3D-verwijzingen, onbekende functies,
       bladen en namen, en bereiken die helemaal buiten Pillar vallen. */
    ['[1]Sheet1!A1', null],
    ['SUM({1,2,3})', null],
    ['SUM(Sheet1:Sheet3!A1)', null],
    ['FOO(A1)', null],
    ['LET(x,1,x)', null],
    ['Other!A1', null],
    ['Unknown*2', null],
    ['SUM(A6000:A7000)', null],
    ['SUM(XFD1:XFD3)', null],
  ];
  for (const [src, want] of cases) assert.equal(XL.formulaIn(src, ctx), want, src);
  /* Alles wat wordt overgenomen kan Pillar ook echt ontleden. */
  for (const [, want] of cases) if (want) assert.doesNotThrow(() => F.parse(want), want);
});

test('xlsx formules schrijven: van Pillar naar de schrijfwijze van Excel', () => {
  const cases = [
    ['=SOM(A1:B2;C3)*1,5', 'SUM(A1:B2,C3)*1.5'],
    ['=SUM(A1,B1)', 'SUM(A1,B1)'],
    ['=ALS(A1>1;"x;y";ONWAAR)', 'IF(A1>1,"x;y",FALSE)'],
    ['=WAAR', 'TRUE'],
    ['=A1&" ""q"""', 'A1&" ""q"""'],
    ['=10%*A1', '10%*A1'],
    ['=SOM(A:A)', 'SUM(A:A)'],
    ["='Mijn blad'!A1+#N/B", "'Mijn blad'!A1+#N/A"],
    ['=VERT.ZOEKEN(A1;Blad2!A:C;3;ONWAAR)', 'VLOOKUP(A1,Blad2!A:C,3,FALSE)'],
    ['=ALS.FOUT(1/0;#DEEL/0!)', 'IFERROR(1/0,#DIV/0!)'],
    /* Tekst in een notatie blijft zoals ze is: alleen de formule zelf wordt vertaald. */
    ['=TEKST(A1;"0,00")', 'TEXT(A1,"0,00")'],
    /* Pillar mag afronden zonder aantal decimalen, Excel niet. */
    ['=AFRONDEN(B1)', 'ROUND(B1,0)'],
    ['=AFRONDEN(B1;2)', 'ROUND(B1,2)'],
    ['=AFRONDEN.NAAR.BOVEN(A1)', 'ROUNDUP(A1,0)'],
    /* Nieuwere functies krijgen het voorvoegsel waaraan Excel ze herkent. */
    ['=X.ZOEKEN("x";A1:A3;B1:B3)', '_xlfn.XLOOKUP("x",A1:A3,B1:B3)'],
    ['=ALS.VOORWAARDEN(A1>1;"a";WAAR;"b")', '_xlfn.IFS(A1>1,"a",TRUE,"b")'],
    ['=TEKST.SAMENVOEGEN("a";"b")', 'CONCATENATE("a","b")'],
  ];
  for (const [src, want] of cases) assert.equal(XL.formulaOut(src), want, src);
  /* Heen en terug levert een formule op die hetzelfde uitrekent. */
  const book = { sheets: [{ name: 'Blad1', cells: { A1: { v: '4' }, B1: { v: '2,5' }, A2: { v: '6' }, A3: { v: '8' } } }] };
  for (const f of ['=SOM(A1:A3)*1,5', '=ALS(A1>B1;"groot";"klein")', '=AFRONDEN(A1/3;2)', '=GEMIDDELDE(A1:A3)&" stuks"', '=MAX(A1:A3)-MIN(A1:A3)', '=AFRONDEN(B1)']) {
    const back = '=' + XL.formulaIn(XL.formulaOut(f), {});
    const value = (v) => O.calc({ sheets: [{ ...book.sheets[0], cells: { ...book.sheets[0].cells, D1: { v } } }] }).text(0, 0, 3);
    assert.equal(value(back), value(f), f + ' → ' + back);
  }
});

test('xlsx notaties: herkennen en schrijven', () => {
  const kind = (code) => XL.classifyFormat(code).fmt;
  assert.equal(kind('General'), undefined);
  assert.equal(kind('#,##0.00'), 'number');
  assert.equal(kind('0.0%'), 'percent');
  assert.equal(XL.classifyFormat('0.0%').dec, 1);
  assert.equal(kind('[$€-413] #,##0.00'), 'currency');
  assert.equal(kind('"€" #,##0.00'), 'currency');
  assert.equal(kind('_-€ * #,##0.00_-;_-€ * -#,##0.00_-'), 'currency');
  assert.equal(kind('[$$-409]#,##0.00'), 'number');
  assert.equal(kind('dd-mm-yyyy'), 'date');
  assert.equal(kind('m/d/yy'), 'date');
  assert.equal(kind('hh:mm:ss'), 'time');
  assert.equal(kind('h:mm AM/PM'), 'time');
  assert.equal(kind('dd-mm-yyyy hh:mm'), 'datetime');
  assert.equal(kind('@'), 'text');
  assert.ok(XL.classifyFormat('[h]:mm').long);
  /* Een kleur of voorwaarde tussen haken maakt van een getal geen datum. */
  assert.equal(kind('[Red]0.00'), undefined);
  assert.equal(XL.classifyFormat('[Red]0.00').dec, 2);
  assert.equal(XL.formatCode('date'), 'dd-mm-yyyy');
  assert.equal(XL.formatCode('text'), '@');
  assert.equal(XL.formatCode('number', 3), '#,##0.000');
  assert.equal(XL.formatCode(undefined, 2), '0.00');
  assert.match(XL.formatCode('currency', 2), /€/);
  /* Wat geschreven wordt, wordt bij het lezen weer als hetzelfde herkend. */
  for (const fmt of ['number', 'currency', 'percent', 'date', 'time', 'datetime', 'text']) assert.equal(kind(XL.formatCode(fmt, 2, 0.5)), fmt, fmt);
});

/* ---------------- Wat Excel zelf schrijft ---------------- */

test('xlsx lezen: gedeelde formules, tekst in de cel, opgemaakte tekst en bewaarde uitkomsten', async () => {
  const bytes = await mini({
    shared: '<si><t>kop</t></si><si><r><t xml:space="preserve">rijk </t></r><r><rPr><b/></rPr><t>vet</t></r></si><si><t>a &amp; b</t><rPh><t>fonetisch</t></rPh></si>',
    styles: '<numFmts count="1"><numFmt numFmtId="164" formatCode="0.0%"/></numFmts><fonts><font><sz val="11"/></font></fonts><fills><fill/><fill/></fills><borders><border/></borders>' +
      '<cellXfs><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/><xf numFmtId="14" applyNumberFormat="1"/><xf numFmtId="164" applyNumberFormat="1"/></cellXfs>',
    sheets: [{
      name: 'Blad',
      data: '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>in de cel</t></is></c><c r="C1" t="s"><v>1</v></c><c r="D1" t="s"><v>2</v></c></row>' +
        '<row r="2"><c r="A2"><v>1</v></c><c r="B2"><f t="shared" ref="B2:B4" si="0">A2*2+$A$2</f><v>3</v></c></row>' +
        '<row r="3"><c r="A3"><v>2</v></c><c r="B3"><f t="shared" si="0"/><v>5</v></c></row>' +
        '<row r="4"><c r="A4"><v>3.5</v></c><c r="B4"><f t="shared" si="0"/><v>8</v></c></row>' +
        '<row r="5"><c r="A5" s="1"><v>45366</v></c><c r="B5" t="b"><v>1</v></c><c r="C5" t="e"><v>#N/A</v></c><c r="D5" t="str"><f>FOO(A2)</f><v>bewaard</v></c><c r="E5" s="2"><v>0.125</v></c></row>' +
        '<row r="6"><c r="A6" t="str"><f>A2&amp;"x"</f><v>1x</v></c><c r="B6"><f>[1]Ander!A1</f><v>42</v></c><c r="C6"><f>SUM(A2:A4)</f></c><c r="D6" t="str"><v>=geen formule</v></c></row>',
    }],
  });
  const { data, notes } = await XL.readBook(bytes);
  const c = data.sheets[0].cells;
  const show = shower(data);
  assert.equal(c.A1.v, 'kop');
  assert.equal(c.B1.v, 'in de cel');
  assert.equal(c.C1.v, 'rijk vet');
  assert.equal(c.D1.v, 'a & b');
  /* De gedeelde formule schuift mee, de vaste verwijzing niet. */
  assert.deepEqual([c.B2.v, c.B3.v, c.B4.v], ['=A2*2+$A$2', '=A3*2+$A$2', '=A4*2+$A$2']);
  assert.deepEqual([show(0, 'B2'), show(0, 'B3'), show(0, 'B4')], ['3', '5', '8']);
  assert.deepEqual(c.A5, { v: '15-03-2024', s: { fmt: 'date' } });
  assert.equal(show(0, 'B5'), 'WAAR');
  assert.equal(show(0, 'C5'), '#N/B');
  assert.equal(show(0, 'E5'), '12,5%');
  /* Een onbekende functie en een verwijzing naar een andere werkmap: de bewaarde uitkomst blijft. */
  assert.equal(c.D5.v, 'bewaard');
  assert.equal(c.B6.v, '42');
  assert.equal(c.A6.v, '=A2&"x"');
  assert.equal(show(0, 'A6'), '1x');
  assert.equal(show(0, 'C6'), '6,5');
  /* Tekst die met = begint blijft tekst. */
  assert.equal(show(0, 'D6'), '=geen formule');
  assert.equal(c.D6.s.fmt, 'text');
  assert.deepEqual(notes, ['2 formules die Pillar niet kent zijn vervangen door hun uitkomst']);
});

test('xlsx lezen: datums vanaf 1904, themakleuren met tint en kleuren uit het vaste palet', async () => {
  const theme = '<?xml version="1.0"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:themeElements><a:clrScheme name="x">' +
    '<a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2>' +
    '<a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4>' +
    '<a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme></a:themeElements></a:theme>';
  const bytes = await mini({
    theme,
    wbPr: '<workbookPr date1904="1"/>',
    styles: '<fonts><font><sz val="11"/><color theme="1"/></font><font><b/><sz val="14"/><color theme="4"/></font><font><sz val="11"/><color indexed="10"/></font></fonts>' +
      '<fills><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor theme="4" tint="0.7999816888943144"/><bgColor indexed="64"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/></patternFill></fill></fills><borders><border/></borders>' +
      '<cellXfs><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/>' +
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="0"/><xf numFmtId="0" fontId="2" fillId="3" borderId="0"/></cellXfs>',
    sheets: [{ name: 'Blad', data: '<row r="1"><c r="A1" s="1"><v>43904</v></c><c r="B1" s="2" t="inlineStr"><is><t>thema</t></is></c><c r="C1" s="3" t="inlineStr"><is><t>vast</t></is></c></row>' }],
  });
  const { data } = await XL.readBook(bytes);
  const c = data.sheets[0].cells;
  /* 43904 dagen na 1 januari 1904 is 15 maart 2024. */
  assert.equal(c.A1.v, '15-03-2024');
  assert.deepEqual(c.B1.s, { b: 1, fs: 14, c: '#4472c4', bg: '#dae3f3' });
  assert.deepEqual(c.C1.s, { c: '#ff0000', bg: '#ffff00' });
});

test('xlsx lezen: te veel rijen en kolommen worden afgekapt en gemeld', async () => {
  let rows = '';
  for (let r = 1; r <= 5003; r++) rows += '<row r="' + r + '"><c r="A' + r + '"><v>' + r + '</v></c></row>';
  const wide = '<row r="1"><c r="A1"><v>1</v></c><c r="GR1"><v>200</v></c><c r="GS1"><v>201</v></c><c r="XFD1"><v>9</v></c></row>';
  const { data, notes } = await XL.readBook(await mini({ sheets: [{ name: 'Lang', data: rows }, { name: 'Breed', data: wide }] }));
  assert.equal(data.sheets[0].rows, 5000);
  assert.equal(data.sheets[0].cells.A5000.v, '5000');
  assert.equal(data.sheets[0].cells.A5001, undefined);
  assert.equal(data.sheets[1].cols, 200);
  assert.equal(data.sheets[1].cells.GR1.v, '200');
  assert.equal(data.sheets[1].cells.GS1, undefined);
  assert.deepEqual(notes, ['meer dan 5000 rijen in “Lang”: de rest is weggelaten', 'meer dan 200 kolommen in “Breed”: de rest is weggelaten']);
});

test('xlsx lezen: cellen zonder adres, verborgen bladen en lege bladen', async () => {
  const { data, notes } = await XL.readBook(await mini({
    sheets: [
      { name: 'Zonder', data: '<row><c><v>1</v></c><c t="str"><v>x</v></c></row><row><c><v>2</v></c></row>' },
      { name: 'Weg', state: 'hidden', data: '<row r="1"><c r="A1"><v>5</v></c></row>' },
      { name: 'Leeg', data: '' },
    ],
  }));
  assert.deepEqual(data.sheets.map((s) => s.name), ['Zonder', 'Weg', 'Leeg']);
  assert.deepEqual([data.sheets[0].cells.A1.v, data.sheets[0].cells.B1.v, data.sheets[0].cells.A2.v], ['1', 'x', '2']);
  assert.deepEqual(data.sheets[2].cells, {});
  assert.ok(data.sheets[2].rows >= 1 && data.sheets[2].cols >= 1);
  assert.deepEqual(notes, ['één verborgen blad is zichtbaar gemaakt']);
});

/* ---------------- Geldigheid van wat geschreven wordt ---------------- */

/* De volgorde die het schema van een werkblad voorschrijft; Excel weigert een bestand dat ervan afwijkt. */
const SHEET_ORDER = ['sheetPr', 'dimension', 'sheetViews', 'sheetFormatPr', 'cols', 'sheetData', 'sheetCalcPr', 'sheetProtection', 'protectedRanges', 'scenarios',
  'autoFilter', 'sortState', 'dataConsolidate', 'customSheetViews', 'mergeCells', 'phoneticPr', 'conditionalFormatting', 'dataValidations', 'hyperlinks', 'printOptions',
  'pageMargins', 'pageSetup', 'headerFooter', 'rowBreaks', 'colBreaks', 'customProperties', 'cellWatches', 'ignoredErrors', 'smartTags', 'drawing', 'legacyDrawing',
  'legacyDrawingHF', 'picture', 'oleObjects', 'controls', 'webPublishItems', 'tableParts', 'extLst'];

test('xlsx schrijven: goed gevormd, alle verwijzingen kloppen en de volgorde is die van het schema', async () => {
  const bytes = await XL.write(sampleBook(), { title: 'Proef & <test>' });
  const zip = await Z.read(bytes);
  const names = new Set(zip.names);
  const docs = {};
  for (const name of zip.names) docs[name] = X.parse(await zip.text(name)); // gooit bij slecht gevormde XML

  /* Elk onderdeel heeft een inhoudstype. */
  const types = docs['[Content_Types].xml'];
  const defaults = new Set(types.children('Default').map((n) => n.attr('Extension')));
  const overrides = new Map(types.children('Override').map((n) => [n.attr('PartName'), n.attr('ContentType')]));
  for (const name of zip.names) {
    if (name === '[Content_Types].xml') continue;
    assert.ok(overrides.has('/' + name) || defaults.has(name.split('.').pop()), 'geen inhoudstype voor ' + name);
  }
  for (const part of overrides.keys()) assert.ok(names.has(part.slice(1)), 'inhoudstype voor een onderdeel dat er niet is: ' + part);
  assert.equal(overrides.get('/xl/workbook.xml'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml');

  /* Elke relatie wijst naar een onderdeel dat bestaat, en elke r:id heeft een relatie. */
  const resolve = (base, target) => {
    if (target[0] === '/') return target.slice(1);
    const parts = base.split('/').slice(0, -1);
    for (const p of target.split('/')) {
      if (p === '..') parts.pop();
      else if (p !== '.') parts.push(p);
    }
    return parts.join('/');
  };
  let relCount = 0;
  for (const name of zip.names) {
    if (!/\.rels$/.test(name)) continue;
    const owner = name.replace(/_rels\/([^/]*)\.rels$/, '$1');
    const ids = new Set();
    for (const rel of docs[name].children('Relationship')) {
      relCount++;
      assert.ok(!ids.has(rel.attr('Id')), 'dubbele relatie in ' + name);
      ids.add(rel.attr('Id'));
      if (rel.attr('TargetMode') !== 'External') assert.ok(names.has(resolve(owner, rel.attr('Target'))), name + ' wijst naar ' + rel.attr('Target'));
    }
    if (owner && names.has(owner)) {
      const text = await zip.text(owner);
      for (const m of text.matchAll(/\br:(?:id|embed)="([^"]+)"/g)) assert.ok(ids.has(m[1]), owner + ' gebruikt ' + m[1] + ' zonder relatie');
    }
  }
  assert.ok(relCount >= 10);

  /* De werkbladen: volgorde van de elementen, oplopende rijen en cellen, bestaande opmaaknummers. */
  const xfCount = docs['xl/styles.xml'].child('cellXfs').children('xf').length;
  const dxfCount = docs['xl/styles.xml'].child('dxfs') ? docs['xl/styles.xml'].child('dxfs').children('dxf').length : 0;
  const stringCount = docs['xl/sharedStrings.xml'].children('si').length;
  let sheets = 0;
  for (const name of zip.names) {
    if (!/^xl\/worksheets\/sheet\d+\.xml$/.test(name)) continue;
    sheets++;
    const ws = docs[name];
    const order = ws.children().map((n) => SHEET_ORDER.indexOf(n.local));
    assert.ok(order.every((i) => i >= 0), name + ': onbekend element ' + ws.children().map((n) => n.local).join(','));
    assert.deepEqual(order, [...order].sort((a, b) => a - b), name + ': ' + ws.children().map((n) => n.local).join(','));
    let lastRow = 0;
    for (const row of ws.child('sheetData').children('row')) {
      const r = +row.attr('r');
      assert.ok(r > lastRow, name + ' rij ' + r);
      lastRow = r;
      let lastCol = -1;
      for (const c of row.children('c')) {
        const p = F.parseAddr(c.attr('r'));
        assert.ok(p && p.r === r - 1 && p.c > lastCol, name + ' cel ' + c.attr('r'));
        lastCol = p.c;
        if (c.attr('s') != null) assert.ok(+c.attr('s') < xfCount, 'opmaak ' + c.attr('s'));
        if (c.attr('t') === 's') assert.ok(+c.child('v').text() < stringCount, 'tekst ' + c.child('v').text());
      }
    }
    for (const rule of ws.findAll('cfRule')) if (rule.attr('dxfId') != null) assert.ok(+rule.attr('dxfId') < dxfCount);
  }
  assert.equal(sheets, 2);
  assert.equal(zip.names.filter((n) => /^xl\/charts\/chart\d+\.xml$/.test(n)).length, 4);
  /* De titel staat goed ontsnapt in de eigenschappen. */
  assert.equal(docs['docProps/core.xml'].find('title').text(), 'Proef & <test>');
});

test('xlsx schrijven: getallen als getal, tekst als tekst, formules in de schrijfwijze van Excel', async () => {
  const bytes = await XL.write({ sheets: [{ name: 'Blad', cells: {
    A1: { v: '1234,5' }, A2: { v: '15-03-2024' }, A3: { v: '12,5%' }, A4: { v: 'WAAR' }, A5: { v: '00123', s: { fmt: 'text' } },
    A6: { v: '=SOM(A1;10)*1,5' }, A7: { v: '=1/0' }, A8: { v: '=A5&"!"' }, A9: { v: 'tekst <met> & tekens' }, A10: { v: '=ONBEKEND(1)' },
  } }] }, {});
  const zip = await Z.read(bytes);
  const ws = X.parse(await zip.text('xl/worksheets/sheet1.xml'));
  const cell = (a) => ws.findAll('c').find((c) => c.attr('r') === a);
  const v = (a) => cell(a).child('v') && cell(a).child('v').text();
  assert.deepEqual([cell('A1').attr('t', null), v('A1')], [null, '1234.5']);
  assert.equal(v('A2'), '45366');
  assert.equal(v('A3'), '0.125');
  assert.deepEqual([cell('A4').attr('t'), v('A4')], ['b', '1']);
  assert.equal(cell('A5').attr('t'), 's');
  assert.equal(cell('A6').child('f').text(), 'SUM(A1,10)*1.5');
  assert.equal(v('A6'), '1866.75');
  assert.deepEqual([cell('A7').attr('t'), v('A7')], ['e', '#DIV/0!']);
  assert.deepEqual([cell('A8').attr('t'), v('A8'), cell('A8').child('f').text()], ['str', '00123!', 'A5&"!"']);
  assert.equal(cell('A10').child('f').text(), 'ONBEKEND(1)');
  const strings = X.parse(await zip.text('xl/sharedStrings.xml')).children('si').map((n) => n.text());
  assert.ok(strings.includes('tekst <met> & tekens'));
  assert.ok(strings.includes('00123'));
  /* De werkmap vraagt Excel alles opnieuw uit te rekenen. */
  assert.match(await zip.text('xl/workbook.xml'), /fullCalcOnLoad="1"/);
});

/* ---------------- Fouten ---------------- */

test('xlsx lezen: duidelijke meldingen bij bestanden die geen werkmap zijn', async () => {
  const fails = async (bytes, re) => assert.rejects(() => XL.readBook(bytes), (e) => re.test(e.message) || assert.fail(e.message));
  await fails(enc('dit is gewoon tekst'), /geen geldige Excel-werkmap/);
  await fails(new Uint8Array(0), /geen geldige Excel-werkmap/);
  /* Het oude .xls-formaat en een werkmap met een wachtwoord beginnen allebei als OLE-bestand. */
  const ole = new Uint8Array(1024);
  ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  await fails(ole, /oud Excel-bestand \(\.xls\)/);
  const locked = ole.slice();
  [...'EncryptedPackage'].forEach((ch, i) => { locked[512 + i * 2] = ch.charCodeAt(0); });
  await fails(locked, /wachtwoord beveiligd/);
  /* Andere Office-bestanden. */
  await fails(await Z.write([{ name: '[Content_Types].xml', data: CT }, { name: 'word/document.xml', data: '<w/>' }]), /Word-document/);
  await fails(await Z.write([{ name: '[Content_Types].xml', data: CT }, { name: 'ppt/presentation.xml', data: '<p/>' }]), /PowerPoint-presentatie/);
  await fails(await Z.write([{ name: 'mimetype', data: 'application/vnd.oasis.opendocument.text', store: true }, { name: 'content.xml', data: '<a/>' }]), /OpenDocument-bestand/);
  await fails(await Z.write([{ name: 'iets.txt', data: 'x' }]), /geen geldige Excel-werkmap/);
  /* Een werkmap waarvan de kern kapot is: er is geen blad in te vinden. */
  await fails(await Z.write([{ name: '[Content_Types].xml', data: CT }, { name: '_rels/.rels', data: ROOT_RELS }, { name: 'xl/workbook.xml', data: '<workbook><sheets>' }]), /beschadigd|geen werkbladen/);
  await fails(await mini({ sheets: [] }), /geen werkbladen/);
});

test('xlsx lezen: een OpenDocument-spreadsheet met de verkeerde naam wordt toch gelezen', async () => {
  const { data } = await XL.readBook(fixture('libreOds'));
  assert.deepEqual(data.sheets.map((s) => s.name), ['Sales 2024', 'Lookup data', 'Hidden', 'Weird name']);
});

/* ---------------- Aanmelding ---------------- */

test('xlsx: het formaat meldt zich aan met lezen en schrijven voor Sheets', async () => {
  const f = XL.format;
  assert.equal(f.id, 'xlsx');
  assert.equal(f.app, 'sheets');
  assert.equal(f.binary, true);
  assert.ok(f.ext.includes('xlsx') && f.ext.includes('xlsm'));
  assert.equal(f.mime, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const info = { name: 'x.xlsx' };
  const data = await f.read(fixture('openpyxlXlsx'), info);
  assert.equal(data.sheets.length, 4);
  assert.equal(data.active, 0);
  /* Wat niet meekwam staat als lijst van zinnen klaar voor wie het bestand opent. */
  assert.ok(Array.isArray(info.notes) && info.notes.length === 5);
  const out = await f.write(data, { title: 'x' });
  assert.ok(out instanceof Uint8Array && out[0] === 0x50 && out[1] === 0x4b);
});
