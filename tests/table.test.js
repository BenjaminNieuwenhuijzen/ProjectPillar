/* Tests voor het rekenwerk van Pillar Base. Uitvoeren met: npm test */
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../js/table.js');

test('getallen lezen in Nederlandse en Engelse schrijfwijze', () => {
  const cases = [
    ['12', 12], ['12,5', 12.5], ['1.234,56', 1234.56], ['1,234.56', 1234.56], ['1.234', 1234], ['1.5', 1.5], ['1.234.567', 1234567],
    ['€ 12,50', 12.5], ['-3', -3], ['(4,20)', -4.2], ['15%', 0.15], ['1 250', 1250], ['1,234,567', 1234567], ['.5', 0.5], ['1e3', 1000],
    ['', null], ['abc', null], ['12a', null], ['1.2.3', null], ['--1', null],
  ];
  for (const [input, want] of cases) assert.equal(T.parseNumber(input), want, input);
});

test('datums lezen', () => {
  const cases = [
    ['2026-12-15', '2026-12-15'], ['15-12-2026', '2026-12-15'], ['15/12/26', '2026-12-15'], ['5.1.1999', '1999-01-05'], ['1-2-75', '1975-02-01'],
    ['15 dec 2026', '2026-12-15'], ['3 maart 2025', '2025-03-03'], ['3 mrt. 2025', '2025-03-03'], ['2026-12-15T09:30:00', '2026-12-15'],
    ['31-2-2026', ''], ['15-13-2026', ''], ['morgen', ''], ['', ''], ['12', ''],
  ];
  for (const [input, want] of cases) assert.equal(T.parseDate(input), want, input);
  assert.equal(T.parseDate('15-12', 2030), '2030-12-15');
  assert.equal(T.parseDate('29 feb', 2028), '2028-02-29');
});

test('invoer omzetten per veldtype en weer tonen', () => {
  assert.equal(T.parse('number', '1.234,5'), 1234.5);
  assert.equal(T.parse('number', 'veel'), '');
  assert.equal(T.parse('money', '€ 9,95'), 9.95);
  assert.equal(T.parse('date', '1-2-2026'), '2026-02-01');
  assert.equal(T.parse('bool', 'Ja'), true);
  assert.equal(T.parse('bool', 'nee'), false);
  assert.equal(T.parse('text', '  twee\nregels '), 'twee regels');
  assert.equal(T.parse('long', 'twee\r\nregels \n'), 'twee\nregels');

  assert.equal(T.format('number', 1234567.891), '1.234.567,891');
  assert.equal(T.format('number', -0.5), '-0,5');
  assert.equal(T.format('money', 1234.5), '€ 1.234,50');
  assert.equal(T.format('money', -0.004), '€ 0,00');
  assert.equal(T.format('date', '2026-02-01'), '01-02-2026');
  assert.equal(T.format('bool', true), 'Ja');
  assert.equal(T.format('bool', ''), 'Nee');
  assert.equal(T.format('number', ''), '');
  assert.equal(T.editText('money', 1234.5), '1234,5');
  assert.equal(T.parse('money', T.editText('money', 1234.5)), 1234.5);
});

test('waarden omzetten als een veld een ander type krijgt', () => {
  assert.equal(T.convert('12,5', 'text', 'number'), 12.5);
  assert.equal(T.convert('geen getal', 'text', 'number'), '');
  assert.equal(T.convert(12.5, 'number', 'text'), '12,5');
  assert.equal(T.convert(12.5, 'number', 'money'), 12.5);
  assert.equal(T.convert('15-12-2026', 'text', 'date'), '2026-12-15');
  assert.equal(T.convert('2026-12-15', 'date', 'text'), '15-12-2026');
  assert.equal(T.convert('ja', 'text', 'bool'), true);
  assert.equal(T.convert(true, 'bool', 'text'), 'Ja');
  assert.equal(T.convert(false, 'bool', 'text'), '');
  assert.equal(T.convert(0, 'number', 'bool'), false);
  assert.equal(T.convert('rij1', 'ref', 'text'), '');
  assert.equal(T.convert('Open', 'choice', 'text'), 'Open');
});

test('sorteren: lege waarden achteraan, getallen in tekst op waarde', () => {
  const sort = (type, values, dir) => values.slice().sort((a, b) => T.compare(type, a, b, dir));
  assert.deepEqual(sort('number', [3, '', 1, 20], 'asc'), [1, 3, 20, '']);
  assert.deepEqual(sort('number', [3, '', 1, 20], 'desc'), [20, 3, 1, '']);
  assert.deepEqual(sort('text', ['peer', 'Appel', '', 'item 10', 'item 2', 'élan'], 'asc'), ['Appel', 'élan', 'item 2', 'item 10', 'peer', '']);
  assert.deepEqual(sort('date', ['2026-03-01', '', '2025-12-31'], 'desc'), ['2026-03-01', '2025-12-31', '']);
  assert.deepEqual(sort('bool', [false, true, ''], 'desc'), [true, false, '']);
  assert.ok(T.compare('ref', 'id-b', 'id-a', 'asc', 'Appel', 'Peer') < 0, 'verwijzingen sorteren op de getoonde naam');
});

test('filteren', () => {
  const m = (type, value, op, want, text) => T.matches(type, value, { op, value: want }, text);
  assert.equal(m('text', 'Pillar Base', 'contains', 'base'), true);
  assert.equal(m('text', 'Pillar Base', 'notContains', 'base'), false);
  assert.equal(m('text', 'Open', 'is', 'open'), true);
  assert.equal(m('text', '', 'isNot', 'open'), true);
  assert.equal(m('text', 'iets', 'contains', ''), true, 'een filter zonder waarde houdt niets tegen');
  assert.equal(m('text', '', 'empty'), true);
  assert.equal(m('number', 0, 'empty'), false, 'nul is niet leeg');
  assert.equal(m('number', 10, 'gte', '10'), true);
  assert.equal(m('number', 10, 'gt', '10'), false);
  assert.equal(m('number', '', 'lt', '10'), false, 'lege waarden vallen buiten een vergelijking');
  assert.equal(m('money', 1250, 'is', '1.250,00'), true);
  assert.equal(m('number', 5, 'gt', 'x'), true, 'een onleesbare waarde houdt niets tegen');
  assert.equal(m('date', '2026-12-15', 'before', '1-1-2027'), true);
  assert.equal(m('date', '2026-12-15', 'after', '15-12-2026'), false);
  assert.equal(m('date', '2026-12-15', 'is', '15 dec 2026'), true);
  assert.equal(m('bool', true, 'yes'), true);
  assert.equal(m('bool', '', 'no'), true);
  assert.equal(m('choice', 'Klaar', 'isNot', 'Open'), true);
  assert.equal(m('ref', 'r1', 'is', 'r1'), true);
  assert.equal(m('ref', '', 'isNot', 'r1'), true);
  assert.deepEqual(T.opsFor('bool'), ['yes', 'no']);
  assert.equal(T.needsValue('empty'), false);
});

test('samenvatten', () => {
  const s = T.summarize([10, '', 2.5, 'tekst', 0]);
  assert.deepEqual({ filled: s.filled, count: s.count, sum: s.sum, min: s.min, max: s.max }, { filled: 4, count: 3, sum: 12.5, min: 0, max: 10 });
  assert.equal(T.summarize([0.1, 0.2]).sum, 0.3);
  assert.equal(T.summarize([]).avg, null);
  assert.equal(T.summarize([true, false, true]).filled, 2);
});

test('CSV lezen en schrijven', () => {
  const rows = [['Naam', 'Bedrag', 'Opmerking'], ['Jansen; BV', '1.250,00', 'Zegt "hallo"'], ['De Vries', '', 'twee\nregels'], [' spatie', 'x', '']];
  const csv = T.toCSV(rows);
  assert.equal(csv.split('\r\n')[1], '"Jansen; BV";1.250,00;"Zegt ""hallo"""');
  assert.deepEqual(T.parseCSV(csv), rows);
  assert.deepEqual(T.parseCSV('﻿a,b\r\n1,"2,5"\r\n\r\n'), [['a', 'b'], ['1', '2,5']], 'komma als scheidingsteken, lege regels weg');
  assert.deepEqual(T.parseCSV('a\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(T.parseCSV('a;b\n1;2', ','), [['a;b'], ['1;2']], 'een opgegeven scheidingsteken gaat voor');
});

test('veldtype raden bij importeren', () => {
  assert.equal(T.inferType(['12', '1.250,50', '']), 'number');
  assert.equal(T.inferType(['€ 12,50', '€ 3']), 'money');
  assert.equal(T.inferType(['15-12-2026', '2026-01-01']), 'date');
  assert.equal(T.inferType(['12-3', '4-5']), 'text', 'een score is geen datum');
  assert.equal(T.inferType(['ja', 'Nee', 'ja']), 'bool');
  assert.equal(T.inferType(['0612345678', '0201234567']), 'text', 'telefoonnummers blijven tekst');
  assert.equal(T.inferType(['https://pillar.app', 'info@voorbeeld.nl']), 'link');
  assert.equal(T.inferType(['Open', 'Klaar', 'Open', 'Open', 'Klaar', 'Open', 'Klaar', 'Open', 'Open']), 'choice');
  assert.equal(T.inferType(['Jansen', 'De Vries', 'Bakker']), 'text');
  assert.equal(T.inferType(['x'.repeat(200)]), 'long');
  assert.equal(T.inferType(['', '']), 'text');
});

test('koppelingen en namen', () => {
  assert.equal(T.href('info@voorbeeld.nl'), 'mailto:info@voorbeeld.nl');
  assert.equal(T.href('voorbeeld.nl/pagina'), 'https://voorbeeld.nl/pagina');
  assert.equal(T.href('https://voorbeeld.nl'), 'https://voorbeeld.nl');
  assert.equal(T.href('javascript:alert(1)'), '');
  assert.equal(T.href('gewoon tekst'), '');
  assert.equal(T.uniqueName('Klanten', ['klanten', 'Klanten 2']), 'Klanten 3');
  assert.equal(T.uniqueName('', []), 'Naamloos');
});
