/* Tests voor het rekenwerk rond het blad van Pillar Sheets. Uitvoeren met: node --test tests/sheetops.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../js/formula.js');
const O = require('../js/sheetops.js');

const R = (text) => O.parseRange(text);
/* Waardefunctie op basis van een rooster van rijen. */
const grid = (rows) => (r, c) => (rows[r] && rows[r][c] !== undefined ? rows[r][c] : null);
const BOUNDS = { rows: 100, cols: 26 };

test('bereiken lezen en schrijven', () => {
  assert.deepEqual(R('B2'), { r1: 1, c1: 1, r2: 1, c2: 1 });
  assert.deepEqual(R(' $b$2 : d9 '), { r1: 1, c1: 1, r2: 8, c2: 3 });
  assert.deepEqual(R('D9:B2'), { r1: 1, c1: 1, r2: 8, c2: 3 });
  assert.equal(R('B0'), null);
  assert.equal(R('hallo'), null);
  assert.equal(R(''), null);
  assert.equal(O.rangeText({ r1: 1, c1: 1, r2: 3, c2: 2 }), 'B2:C4');
  assert.equal(O.rangeText(R('C3')), 'C3');
  assert.ok(O.inRange(R('B2:C4'), 3, 2) && !O.inRange(R('B2:C4'), 4, 2));
  assert.ok(O.overlaps(R('A1:B2'), R('B2:C3')) && !O.overlaps(R('A1:B2'), R('C1:D2')));
});

test('bereiken schuiven mee bij invoegen en verwijderen', () => {
  assert.equal(O.adjustRangeText('B2:B5', 'row', 0, 1), 'B3:B6');
  assert.equal(O.adjustRangeText('B2:B5', 'row', 2, 1), 'B2:B6');
  assert.equal(O.adjustRangeText('B2:B5', 'row', 5, 1), 'B2:B5');
  assert.equal(O.adjustRangeText('B2:B5', 'row', 0, -1), 'B1:B4');
  assert.equal(O.adjustRangeText('B2:B5', 'row', 1, -1), 'B2:B4');
  assert.equal(O.adjustRangeText('B2:B5', 'row', 9, -1), 'B2:B5');
  assert.equal(O.adjustRangeText('B2', 'row', 1, -1), null);
  assert.equal(O.adjustRangeText('B2:C5', 'col', 1, -1), 'B2:B5');
  assert.equal(O.adjustRangeText('B2:C5', 'col', 0, 1), 'C2:D5');
  assert.equal(O.adjustRangeText('onzin', 'row', 0, 1), 'onzin'); // onleesbaar blijft zoals het was
});

test('samengevoegde cellen vinden en selectie oprekken', () => {
  const merges = [{ r: 0, c: 0, rs: 1, cs: 3 }, { r: 2, c: 1, rs: 2, cs: 2 }];
  assert.equal(O.mergeAt(merges, 0, 2), merges[0]);
  assert.equal(O.mergeAt(merges, 3, 2), merges[1]);
  assert.equal(O.mergeAt(merges, 1, 1), null);
  assert.equal(O.mergeAt(null, 0, 0), null);
  assert.deepEqual(O.mergeRange(merges[1]), { r1: 2, c1: 1, r2: 3, c2: 2 });
  assert.deepEqual(O.expandRange(merges, R('C1')), R('A1:C1'));
  assert.deepEqual(O.expandRange(merges, R('A2:B3')), R('A2:C4'));
  assert.deepEqual(O.expandRange(merges, R('E5')), R('E5'));
  // kettingreactie: het oprekken raakt een volgende samenvoeging
  const chain = [{ r: 0, c: 0, rs: 2, cs: 1 }, { r: 1, c: 0, rs: 1, cs: 1 }, { r: 1, c: 1, rs: 3, cs: 1 }];
  assert.deepEqual(O.expandRange([chain[0], chain[2]], R('A1:B2')), R('A1:B4'));
});

test('ongeldige samenvoegingen worden weggegooid', () => {
  const clean = O.cleanMerges([
    { r: 0, c: 0, rs: 2, cs: 2 }, { r: 1, c: 1, rs: 2, cs: 2 }, { r: 5, c: 5, rs: 1, cs: 1 },
    { r: -1, c: 0, rs: 2, cs: 2 }, { r: 98, c: 0, rs: 5, cs: 1 }, null, { r: 4, c: 0, rs: 1, cs: 2 },
  ], 100, 26);
  assert.deepEqual(clean, [{ r: 0, c: 0, rs: 2, cs: 2 }, { r: 4, c: 0, rs: 1, cs: 2 }]);
  assert.deepEqual(O.cleanMerges(undefined, 10, 10), []);
  assert.deepEqual(O.cleanMerges('kapot', 10, 10), []);
});

test('samenvoegingen schuiven, groeien en krimpen', () => {
  const m = [{ r: 2, c: 1, rs: 2, cs: 3 }];
  assert.deepEqual(O.adjustMerges(m, 'row', 0, 1), [{ r: 3, c: 1, rs: 2, cs: 3 }]);
  assert.deepEqual(O.adjustMerges(m, 'row', 3, 1), [{ r: 2, c: 1, rs: 3, cs: 3 }]);
  assert.deepEqual(O.adjustMerges(m, 'col', 2, -1), [{ r: 2, c: 1, rs: 2, cs: 2 }]);
  assert.deepEqual(O.adjustMerges([{ r: 0, c: 0, rs: 1, cs: 2 }], 'col', 1, -1), []); // blijft één cel over
  assert.deepEqual(O.adjustMerges([{ r: 0, c: 0, rs: 2, cs: 1 }], 'row', 0, -1), []);
  assert.deepEqual(O.adjustMerges(null, 'row', 0, 1), []);
});

test('randen: buitenrand zet zijden en wist de overkant bij de buren', () => {
  const line = { w: 1, st: 'solid', c: '#000000' };
  const patch = O.borderPatch(R('B2:C3'), 'outer', line);
  const set = patch.filter((p) => p.line).map((p) => F.addr(p.c, p.r) + p.side).sort();
  assert.deepEqual(set, ['B2l', 'B2t', 'B3b', 'B3l', 'C2r', 'C2t', 'C3b', 'C3r']);
  const cleared = patch.filter((p) => !p.line).map((p) => F.addr(p.c, p.r) + p.side).sort();
  assert.deepEqual(cleared, ['A2r', 'A3r', 'B1b', 'B4t', 'C1b', 'C4t', 'D2l', 'D3l']);
});

test('randen: binnenlijnen, alles en geen', () => {
  const line = { w: 2, st: 'dashed', c: '#ff0000' };
  const key = (p) => F.addr(p.c, p.r) + p.side;
  const inner = O.borderPatch(R('A1:B2'), 'inner', line).filter((p) => p.line).map(key).sort();
  assert.deepEqual(inner, ['A1b', 'A1r', 'A2r', 'B1b']);
  assert.deepEqual(O.borderPatch(R('A1:B2'), 'horizontal', line).filter((p) => p.line).map(key).sort(), ['A1b', 'B1b']);
  assert.deepEqual(O.borderPatch(R('A1:B2'), 'vertical', line).filter((p) => p.line).map(key).sort(), ['A1r', 'A2r']);
  const all = O.borderPatch(R('A1:B2'), 'all', line).filter((p) => p.line).map(key);
  assert.equal(new Set(all).size, 12); // 4 cellen: buitenrand 8 zijden + 4 binnenlijnen
  const none = O.borderPatch(R('A1:B2'), 'none', line);
  assert.ok(none.length > 0 && none.every((p) => p.line === null));
  for (const side of ['A1t', 'A1l', 'B2r', 'B2b', 'A1r', 'A1b']) assert.ok(none.some((p) => key(p) === side), side);
  assert.deepEqual(O.borderPatch(R('B2:C2'), 'bottom', line).filter((p) => p.line).map(key).sort(), ['B2b', 'C2b']);
  assert.equal(O.borderPatch(R('A1'), 'inner', line).length, 0);
});

test('randen als css, met opschoning van onzin', () => {
  assert.equal(O.borderCss({ w: 2, st: 'dashed', c: '#ff0000' }), '2px dashed #ff0000');
  assert.equal(O.borderCss({ w: 3, st: 'double', c: '#123' }), '3px double #123');
  assert.equal(O.borderCss({ w: 9, st: 'x', c: 'red;position:fixed' }), '3px solid #000000');
  assert.equal(O.borderCss(null), '');
  assert.deepEqual(O.BORDER_STYLES, ['solid', 'dashed', 'dotted', 'double']);
});

test('kleuren mengen en leesbare tekstkleur', () => {
  assert.equal(O.mixColor('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(O.mixColor('#ff0000', '#0000ff', 0), '#ff0000');
  assert.equal(O.mixColor('#ff0000', '#0000ff', 2), '#0000ff');
  assert.notEqual(O.contrast('#000000'), O.contrast('#ffffff'));
  assert.equal(O.contrast('#000000'), '#ffffff');
});

test('voorwaardelijke opmaak: vergelijken met een waarde', () => {
  const value = grid([[5], [15], [25], ['tekst'], [null]]);
  const hit = (op, v1, v2) => [...O.evalRules([{ range: 'A1:A5', kind: 'cell', op, v1, v2, s: { bg: '#ff0000' } }], value, BOUNDS).keys()].sort();
  assert.deepEqual(hit('gt', '10'), ['A2', 'A3']);
  assert.deepEqual(hit('ge', '15'), ['A2', 'A3']);
  assert.deepEqual(hit('lt', '15'), ['A1']);
  assert.deepEqual(hit('le', '15'), ['A1', 'A2']);
  assert.deepEqual(hit('eq', '15'), ['A2']);
  assert.deepEqual(hit('ne', '15'), ['A1', 'A3', 'A4']);
  assert.deepEqual(hit('between', '10', '30'), ['A2', 'A3']);
  assert.deepEqual(hit('between', '30', '10'), ['A2', 'A3']);
  assert.deepEqual(hit('notBetween', '10', '30'), ['A1']);
  assert.deepEqual(hit('blank'), ['A5']);
  assert.deepEqual(hit('notBlank'), ['A1', 'A2', 'A3', 'A4']);
  assert.deepEqual(hit('gt', '2,5'), ['A1', 'A2', 'A3']); // Nederlandse komma in de voorwaarde
});

test('voorwaardelijke opmaak: tekst, dubbelen, top en gemiddelde', () => {
  const value = grid([['Huur'], ['huur'], ['Verhuur'], ['Gas'], [3], [9], [9], [1]]);
  const hit = (op, v1) => [...O.evalRules([{ range: 'A1:A8', kind: 'cell', op, v1, s: { b: 1 } }], value, BOUNDS).keys()].sort();
  assert.deepEqual(hit('contains', 'huur'), ['A1', 'A2', 'A3']);
  assert.deepEqual(hit('begins', 'hu'), ['A1', 'A2']);
  assert.deepEqual(hit('ends', 'as'), ['A4']);
  assert.deepEqual(hit('notContains', 'huur'), ['A4', 'A5', 'A6', 'A7', 'A8']);
  assert.deepEqual(hit('dup'), ['A1', 'A2', 'A6', 'A7']);
  assert.deepEqual(hit('unique'), ['A3', 'A4', 'A5', 'A8']);
  assert.deepEqual(hit('top', '1'), ['A6', 'A7']);
  assert.deepEqual(hit('bottom', '2'), ['A5', 'A8']);
  assert.deepEqual(hit('above'), ['A6', 'A7']); // gemiddelde 5,5
  assert.deepEqual(hit('below'), ['A5', 'A8']);
  assert.deepEqual(hit('contains', ''), []);
});

test('voorwaardelijke opmaak: de bovenste regel wint, de rest vult aan', () => {
  const value = grid([[50]]);
  const out = O.evalRules([
    { range: 'A1', kind: 'cell', op: 'gt', v1: '10', s: { bg: '#111111' } },
    { range: 'A1', kind: 'cell', op: 'gt', v1: '20', s: { bg: '#222222', b: 1 } },
  ], value, BOUNDS);
  assert.deepEqual(out.get('A1'), { bg: '#111111', b: 1 });
});

test('voorwaardelijke opmaak: kleurenschaal en gegevensbalken', () => {
  const value = grid([[0], [50], [100], ['x']]);
  const scale = O.evalRules([{ range: 'A1:A4', kind: 'scale', min: '#000000', mid: null, max: '#ffffff' }], value, BOUNDS);
  assert.equal(scale.get('A1').bg, '#000000');
  assert.equal(scale.get('A2').bg, '#808080');
  assert.equal(scale.get('A3').bg, '#ffffff');
  assert.ok(!scale.has('A4'));
  assert.notEqual(scale.get('A1').c, scale.get('A3').c); // tekst blijft leesbaar
  const three = O.evalRules([{ range: 'A1:A3', kind: 'scale', min: '#ff0000', mid: '#ffff00', max: '#00ff00' }], value, BOUNDS);
  assert.equal(three.get('A2').bg, '#ffff00');
  const bars = O.evalRules([{ range: 'A1:A4', kind: 'bar', color: '#0e8f7e' }], value, BOUNDS);
  assert.deepEqual(bars.get('A2'), { bar: { pct: 50, color: '#0e8f7e' } });
  assert.equal(bars.get('A3').bar.pct, 100);
  assert.equal(bars.get('A1').bar.pct, 0);
  const same = O.evalRules([{ range: 'A1:A2', kind: 'scale', min: '#000000', max: '#ffffff' }], grid([[7], [7]]), BOUNDS);
  assert.equal(same.get('A1').bg, '#ffffff');
});

test('voorwaardelijke opmaak: kapotte regels en randen van het blad', () => {
  const value = grid([[1], [2]]);
  assert.equal(O.evalRules(null, value, BOUNDS).size, 0);
  assert.equal(O.evalRules([null, { range: 'nee' }, { range: 'A1', kind: 'cell', op: 'bestaat-niet', s: {} }], value, BOUNDS).size, 0);
  const out = O.evalRules([{ range: 'A1:A999', kind: 'cell', op: 'notBlank', s: { b: 1 } }], value, { rows: 2, cols: 1 });
  assert.deepEqual([...out.keys()], ['A1', 'A2']);
  assert.equal(O.evalRules([{ range: 'Z50:Z60', kind: 'bar' }], value, { rows: 2, cols: 1 }).size, 0);
});

test('regels omschrijven', () => {
  assert.equal(O.describeRule({ kind: 'cell', op: 'between', v1: 1, v2: 5 }), 'Tussen 1 en 5');
  assert.equal(O.describeRule({ kind: 'cell', op: 'top', v1: 3 }), 'Hoogste 3');
  assert.equal(O.describeRule({ kind: 'cell', op: 'dup' }), 'Dubbele waarden');
  assert.equal(O.describeRule({ kind: 'scale' }), 'Kleurenschaal');
  assert.equal(O.describeRule({ kind: 'bar' }), 'Gegevensbalken');
  assert.deepEqual([O.cfArgs('gt'), O.cfArgs('between'), O.cfArgs('blank')], [1, 2, 0]);
  for (const op of Object.keys(O.CF_OPS)) assert.equal(typeof O.CF_OPS[op], 'string');
});

test('gegevensvalidatie', () => {
  const list = { type: 'list' };
  assert.ok(O.validate(list, 'open', ['Open', 'Klaar']));
  assert.ok(O.validate(list, ' Klaar ', ['Open', 'Klaar']));
  assert.ok(!O.validate(list, 'Bezig', ['Open', 'Klaar']));
  assert.ok(O.validate(list, 3, ['3', '4']));
  assert.ok(O.validate(list, null, []));
  assert.ok(O.validate({ type: 'number', min: 1, max: 10 }, 2.5));
  assert.ok(!O.validate({ type: 'number', min: 1, max: 10 }, 11));
  assert.ok(!O.validate({ type: 'number' }, 'tekst'));
  assert.ok(O.validate({ type: 'number' }, -1e9));
  assert.ok(!O.validate({ type: 'whole', min: 0 }, 2.5));
  assert.ok(O.validate({ type: 'whole', min: 0 }, 2));
  assert.ok(!O.validate({ type: 'whole', min: 0 }, -1));
  assert.equal(O.describeValidation(list), 'Kies een waarde uit de lijst.');
  assert.equal(O.describeValidation({ type: 'whole', min: 1, max: 5 }), 'Vul een geheel getal in tussen 1 en 5.');
  assert.equal(O.describeValidation({ type: 'number', max: 5 }), 'Vul een getal in van 5 of lager.');
});

test('zoeken en vervangen', () => {
  assert.equal(O.searchPattern('', {}), null);
  assert.ok(O.searchPattern('a.b', {}).test('xA.Bx'));
  assert.ok(!O.searchPattern('a.b', {}).test('axb'));
  assert.ok(!O.searchPattern('Huur', { matchCase: true }).test('huur'));
  assert.ok(!O.searchPattern('huur', { whole: true }).test('verhuur'));
  assert.equal(O.replaceIn('Huur en verhuur', 'huur', 'koop', {}), 'koop en verkoop');
  assert.equal(O.replaceIn('Huur en verhuur', 'huur', 'koop', { matchCase: true }), 'Huur en verkoop');
  assert.equal(O.replaceIn('=SOM(A1:A3)', 'A1', 'B1', {}), '=SOM(B1:A3)');
  assert.equal(O.replaceIn('prijs', 'prijs', '$& $1', {}), '$& $1'); // geen speciale tekens in de vervanging
  assert.equal(O.replaceIn('abc', '', 'x', {}), 'abc');
  assert.equal(O.replaceIn(12, '1', '3', {}), '32');
});

test('filter verbergt rijen onder de koprij', () => {
  const rows = [['Naam', 'Stad'], ['An', 'Zwolle'], ['Bo', 'Assen'], ['Cy', 'Zwolle'], ['Di', '']];
  const text = (r, c) => (rows[r] ? rows[r][c] : '');
  assert.deepEqual([...O.filteredRows({ range: 'A1:B5', hide: { 1: ['Zwolle'] } }, text, BOUNDS)], [1, 3]);
  assert.deepEqual([...O.filteredRows({ range: 'A1:B5', hide: { 1: ['Zwolle'], 0: ['Bo'] } }, text, BOUNDS)], [1, 2, 3]);
  assert.deepEqual([...O.filteredRows({ range: 'A1:B5', hide: { 1: [''] } }, text, BOUNDS)], [4]);
  assert.equal(O.filteredRows({ range: 'A1:B5', hide: {} }, text, BOUNDS).size, 0);
  assert.equal(O.filteredRows({ range: 'A1:B5', hide: { 7: ['x'] } }, text, BOUNDS).size, 0); // kolom buiten het bereik
  assert.equal(O.filteredRows(null, text, BOUNDS).size, 0);
  assert.deepEqual([...O.filteredRows({ range: 'A1:B99', hide: { 1: ['Zwolle'] } }, text, { rows: 3, cols: 2 })], [1]);
});

test('een bestand doorrekenen zonder scherm', () => {
  const book = {
    sheets: [
      { name: 'Begroting', cells: { A1: { v: '2' }, A2: { v: '=A1*3' }, A3: { v: '=Tarief!A1+1' }, B1: { v: '0,25', s: { fmt: 'percent' } }, C5: { v: '007', s: { fmt: 'text' } }, D1: { v: '=D1' }, D2: { v: '=1/0' }, D3: { v: '=SOM(' } } },
      { name: 'Tarief', cells: { A1: { v: '10' } } },
    ],
  };
  const k = O.calc(book);
  assert.equal(k.value(0, 1, 0), 6);
  assert.equal(k.value(0, 2, 0), 11);
  assert.equal(k.text(0, 0, 1), '25%');
  assert.equal(k.value(0, 4, 2), '007');
  assert.equal(k.value(0, 9, 9), null);
  assert.ok(k.value(0, 0, 3) instanceof F.FError);
  assert.equal(k.text(0, 1, 3), '#DEEL/0!');
  assert.ok(k.value(0, 2, 3) instanceof F.FError);
  assert.deepEqual(k.used(0), { rows: 5, cols: 4 });
  assert.deepEqual(k.used(1), { rows: 1, cols: 1 });
  assert.deepEqual(O.calc(null).used(0), { rows: 0, cols: 0 });
});

test('waarden als invoer in een blad zetten', () => {
  const s = { cells: {} };
  O.putValue(s, 0, 0, 12.5);
  O.putValue(s, 0, 1, '0123');
  O.putValue(s, 0, 2, '=SOM(A1)');
  O.putValue(s, 0, 3, true);
  O.putValue(s, 0, 4, '12-03-2027');
  O.putValue(s, 0, 5, 'hallo');
  O.putValue(s, 0, 6, 1e-7);
  O.putValue(s, 0, 7, null);
  O.putValue(s, 0, 8, '');
  O.putValue(s, 0, 9, NaN);
  assert.deepEqual(s.cells, {
    A1: { v: '12,5' }, B1: { v: '0123', s: { fmt: 'text' } }, C1: { v: '=SOM(A1)', s: { fmt: 'text' } }, D1: { v: 'WAAR' },
    E1: { v: '12-03-2027', s: { fmt: 'date' } }, F1: { v: 'hallo' }, G1: { v: '0,0000001' },
  });
  const k = O.calc({ sheets: [s] });
  assert.equal(k.value(0, 0, 0), 12.5);
  assert.equal(k.value(0, 0, 1), '0123');
  assert.equal(k.value(0, 0, 2), '=SOM(A1)'); // blijft tekst, wordt niet uitgerekend
  assert.equal(k.value(0, 0, 3), true);
  assert.equal(k.text(0, 0, 4), '12-03-2027');
});
