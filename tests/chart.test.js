/* Tests voor de grafiekmodule van Pillar Sheets. Uitvoeren met: node --test tests/chart.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/chart.js');

const DATA = [['Regio', 'Q1', 'Q2'], ['Noord', 10, 20], ['Zuid', 30, null]];
const count = (svg, tag) => (svg.match(new RegExp('<' + tag + '[ >]', 'g')) || []).length;

test('assen krijgen ronde stappen', () => {
  assert.deepEqual(C.niceScale(0, 23400, 5), { min: 0, max: 30000, step: 10000, ticks: [0, 10000, 20000, 30000] });
  assert.deepEqual(C.niceScale(-12, 37, 6).ticks, [-20, -10, 0, 10, 20, 30, 40]);
  assert.deepEqual(C.niceScale(0.2, 0.9, 5).ticks, [0.2, 0.4, 0.6, 0.8, 1]);
});

test('assen bij één waarde, omgekeerde grenzen en onzin', () => {
  const one = C.niceScale(5, 5, 5);
  assert.ok(one.min <= 5 && one.max >= 5 && one.ticks.length >= 2);
  assert.deepEqual(C.niceScale(40, -10, 6).ticks, C.niceScale(-10, 40, 6).ticks);
  const none = C.niceScale(NaN, Infinity, 5);
  assert.ok(Number.isFinite(none.min) && Number.isFinite(none.max) && none.step > 0);
  for (const t of C.niceScale(0, 0.3, 5).ticks) assert.equal(t, Math.round(t * 1e6) / 1e6);
});

test('koppen worden herkend', () => {
  assert.deepEqual(C.guessHeaders(DATA), { headerRow: true, headerCol: true });
  assert.deepEqual(C.guessHeaders([[1, 2], [3, 4]]), { headerRow: false, headerCol: false });
  assert.deepEqual(C.guessHeaders([['a', 1], ['b', 2]]), { headerRow: false, headerCol: true });
  assert.deepEqual(C.guessHeaders([]), { headerRow: false, headerCol: false });
});

test('reeksen uit kolommen en uit rijen', () => {
  assert.deepEqual(C.extract({ type: 'column', headerRow: true, headerCol: true }, DATA), {
    categories: ['Noord', 'Zuid'],
    series: [{ name: 'Q1', values: [10, 30] }, { name: 'Q2', values: [20, null] }],
  });
  assert.deepEqual(C.extract({ type: 'column', headerRow: true, headerCol: true, byRows: true }, DATA), {
    categories: ['Q1', 'Q2'],
    series: [{ name: 'Noord', values: [10, 20] }, { name: 'Zuid', values: [30, null] }],
  });
});

test('zonder koppen krijgen reeksen en categorieën een naam', () => {
  const d = C.extract({ type: 'line' }, [[1, 2], [3, 4]]);
  assert.deepEqual(d.categories, ['1', '2']);
  assert.deepEqual(d.series.map((s) => s.name), ['Reeks 1', 'Reeks 2']);
  assert.deepEqual(d.series[1].values, [2, 4]);
});

test('tekst en fouten tellen niet als getal', () => {
  const d = C.extract({ type: 'column', headerCol: true }, [['a', 'veel'], ['b', 7], ['c', true]]);
  assert.deepEqual(d.series[0].values, [null, 7, null]);
});

test('weergavetekst wordt gebruikt voor categorieën', () => {
  const d = C.extract({ type: 'column', headerCol: true }, [[46000, 5], [46001, 6]], [['09-12-2025', '5'], ['10-12-2025', '6']]);
  assert.deepEqual(d.categories, ['09-12-2025', '10-12-2025']);
});

test('spreiding gebruikt de eerste kolom als x', () => {
  const d = C.extract({ type: 'scatter', headerRow: true }, [['x', 'y'], [1, 2], [3, 4]]);
  assert.deepEqual(d.xs, [1, 3]);
  assert.deepEqual(d.series, [{ name: 'y', values: [2, 4] }]);
});

test('cirkelpunten verdelen de hele cirkel', () => {
  const s = C.pieSlices([1, 1, 2, -5]);
  assert.deepEqual(s.map((x) => x.share), [0.25, 0.25, 0.5, 0]);
  assert.equal(s[0].start, -Math.PI / 2);
  assert.ok(Math.abs(s[2].end - s[0].start - 2 * Math.PI) < 1e-9);
  assert.deepEqual(C.pieSlices([0, 0]).map((x) => x.share), [0, 0]);
});

test('elke soort grafiek levert geldige SVG', () => {
  const d = C.extract({ type: 'column', headerRow: true, headerCol: true }, DATA);
  for (const type of Object.keys(C.TYPES)) {
    const data = type === 'scatter' ? C.extract({ type, headerRow: true }, [['x', 'y'], [1, 2], [3, 4], [5, 3]]) : d;
    const svg = C.render({ type, title: 'Omzet' }, data, { width: 400, height: 260 });
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 400 260"/, type);
    assert.match(svg, /<\/svg>$/, type);
    assert.ok(svg.includes('>Omzet</text>'), type + ' toont de titel');
    assert.ok(!/NaN|undefined|Infinity/.test(svg), type + ' bevat geen kapotte getallen');
    assert.equal(count(svg, 'script'), 0);
  }
});

test('kolommen: één balk per waarde, lege waarden overgeslagen', () => {
  const d = C.extract({ type: 'column', headerRow: true, headerCol: true }, DATA);
  const svg = C.render({ type: 'column', legend: 'none' }, d, { width: 400, height: 260 });
  assert.equal(count(svg, 'rect'), 1 + 3); // achtergrond + drie waarden
  const stacked = C.render({ type: 'bar', stacked: true, legend: 'none' }, d, { width: 400, height: 260 });
  assert.equal(count(stacked, 'rect'), 1 + 3);
});

test('legenda, astitels en waardelabels', () => {
  const d = C.extract({ type: 'column', headerRow: true, headerCol: true }, DATA);
  const svg = C.render({ type: 'column', xTitle: 'Regio', yTitle: 'Euro', labels: true, legend: 'bottom' }, d, { width: 480, height: 300, format: (v) => '€ ' + v });
  for (const text of ['>Regio</text>', '>Euro</text>', '>Q1</text>', '>Q2</text>', '>Noord</text>', '>€ 30</text>']) assert.ok(svg.includes(text), text);
  const bare = C.render({ type: 'column', legend: 'none' }, d, { width: 480, height: 300 });
  assert.ok(!bare.includes('>Q1</text>'));
});

test('tekst wordt veilig in de SVG gezet', () => {
  const d = { categories: ['<b>a</b>'], series: [{ name: 'A&B "x"', values: [1] }] };
  const svg = C.render({ type: 'column', title: '<script>alert(1)</script>', legend: 'bottom' }, d, {});
  assert.ok(!svg.includes('<script>') && !svg.includes('<b>'));
  assert.ok(svg.includes('&lt;script&gt;') && svg.includes('A&amp;B'));
});

test('eigen kleuren en paletten', () => {
  const d = { categories: ['a'], series: [{ name: 's1', values: [1] }, { name: 's2', values: [2] }] };
  const zee = C.render({ type: 'column', palette: 'zee' }, d, {});
  assert.ok(zee.includes(C.PALETTES.zee[0]) && zee.includes(C.PALETTES.zee[1]));
  const own = C.render({ type: 'column', colors: ['#123456'] }, d, {});
  assert.ok(own.includes('#123456'));
  assert.deepEqual(Object.keys(C.PALETTE_NAMES), Object.keys(C.PALETTES));
  const unknown = C.render({ type: 'column', palette: 'bestaat-niet' }, d, {});
  assert.ok(unknown.includes(C.PALETTES.pillar[0]));
});

test('zonder getallen komt er een nette melding', () => {
  const svg = C.render({ type: 'pie' }, { categories: [], series: [] }, {});
  assert.ok(svg.includes('Geen getallen in het gekozen bereik'));
  const text = C.render({ type: 'line' }, C.extract({ type: 'line' }, [['a', 'b']]), {});
  assert.ok(text.includes('Geen getallen in het gekozen bereik'));
});

test('negatieve waarden en één punt breken niets', () => {
  const d = { categories: ['a', 'b'], series: [{ name: 's', values: [-5, 12] }] };
  for (const type of ['column', 'bar', 'line', 'area']) {
    const svg = C.render({ type }, d, { width: 300, height: 200 });
    assert.ok(!/NaN/.test(svg), type);
    assert.ok(svg.includes('>-5</text>') || svg.includes('>-10</text>'), type + ' heeft een as onder nul');
  }
  const single = C.render({ type: 'line' }, { categories: ['a'], series: [{ name: 's', values: [3] }] }, {});
  assert.ok(!/NaN/.test(single));
});
