/* Tests voor de rekenlogica van Pillar Slides. Uitvoeren met: node --test tests/deck.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/deck.js');

const near = (a, b, eps) => assert.ok(Math.abs(a - b) < (eps || 0.001), a + ' ≈ ' + b);

test('diaformaat: altijd 540 hoog, 960 of 720 breed', () => {
  assert.equal(D.H, 540);
  assert.equal(D.widthOf(), 960);
  assert.equal(D.widthOf('16:9'), 960);
  assert.equal(D.widthOf('4:3'), 720);
  assert.equal(D.widthOf('onzin'), 960);
});

test('kleuren: alleen echte kleurcodes, en leesbare tekst op een vulling', () => {
  assert.equal(D.isColor('#abc'), true);
  assert.equal(D.isColor('#a1b2c3'), true);
  assert.equal(D.isColor('red'), false);
  assert.equal(D.isColor('url(javascript:1)'), false);
  assert.equal(D.isColor(null), false);
  assert.equal(D.contrast('#000000'), '#ffffff');
  assert.equal(D.contrast('#15172b'), '#ffffff');
  assert.equal(D.contrast('#ffffff'), '#1d1c22');
  assert.equal(D.contrast('#f2b84b'), '#1d1c22');
});

test('vormen: elke vorm levert een gesloten pad binnen het vak', () => {
  assert.equal(D.shapePath('rect', 10, 20, 0), 'M0 0L10 0L10 20L0 20Z');
  for (const [key, label] of D.SHAPES) {
    assert.ok(label, key + ' heeft een naam');
    const d = D.shapePath(key, 200, 100, 1);
    assert.match(d, /^M/, key);
    assert.match(d, /Z$/, key);
    assert.doesNotMatch(d, /NaN|undefined|Infinity/, key);
    const nums = d.match(/-?\d+(\.\d+)?/g).map(Number);
    assert.ok(Math.min(...nums) >= -0.01 && Math.max(...nums) <= 200.01, key + ' blijft binnen het vak');
    const ins = D.textInset(key);
    assert.equal(ins.length, 4);
    assert.ok(ins[0] + ins[2] < 0.9 && ins[1] + ins[3] < 0.9, key + ' houdt ruimte voor tekst');
  }
  assert.ok(D.SHAPE_KEYS.includes('line'));
  assert.ok(D.SHAPE_KEYS.includes('callout'));
  assert.match(D.shapePath('bestaat-niet', 10, 10, 0), /^M/, 'onbekende vorm valt terug op een rechthoek');
});

test('lijnen: eindpunten, pijlpunten en streepjes', () => {
  assert.deepEqual(D.linePoints({ w: 100, h: 50 }), { x1: 0, y1: 0, x2: 100, y2: 50 });
  assert.deepEqual(D.linePoints({ w: 100, h: 50, fy: true }), { x1: 0, y1: 50, x2: 100, y2: 0 });
  assert.deepEqual(D.linePoints({ w: 100, h: 50, fx: true }), { x1: 100, y1: 0, x2: 0, y2: 50 });
  assert.deepEqual(D.lineFromPoints({ x: 100, y: 10 }, { x: 20, y: 60 }), { x: 20, y: 10, w: 80, h: 50, fx: true, fy: false });
  /* Heen en terug geeft dezelfde punten. */
  const box = D.lineFromPoints({ x: 30, y: 90 }, { x: 80, y: 20 });
  const p = D.linePoints(box);
  assert.deepEqual([box.x + p.x1, box.y + p.y1, box.x + p.x2, box.y + p.y2], [30, 90, 80, 20]);

  assert.equal(D.lineParts({ w: 100, h: 0 }, 4).heads.length, 0);
  assert.equal(D.lineParts({ w: 100, h: 0, heads: 'end' }, 4).heads.length, 1);
  const both = D.lineParts({ w: 100, h: 0, heads: 'both' }, 4);
  assert.equal(both.heads.length, 2);
  assert.deepEqual(both.heads[0][0], [100, 0], 'de punt zit op het eindpunt');
  assert.ok(both.x1 > 0 && both.x2 < 100, 'de lijn stopt in de pijlpunt');

  near(D.snapAngle({ x: 0, y: 0 }, { x: 100, y: 8 }).y, 0);
  const diag = D.snapAngle({ x: 0, y: 0 }, { x: 50, y: 60 });
  near(diag.x, diag.y);
  assert.equal(D.dashArray(null, 2), '');
  assert.equal(D.dashArray('dash', 2), '6 4');
  assert.equal(D.dashArray('dot', 2), '0.1 4');
});

test('formaat wijzigen: hoeken, minimum, verhouding en draaiing', () => {
  const st = { x: 100, y: 100, w: 200, h: 100, rot: 0 };
  let r = D.resizeBox(st, 'se', 50, 10);
  assert.deepEqual([r.x, r.y, r.w, r.h], [100, 100, 250, 110]);
  r = D.resizeBox(st, 'nw', 50, 10);
  assert.deepEqual([r.x, r.y, r.w, r.h], [150, 110, 150, 90]);
  r = D.resizeBox(st, 'se', 50, 10, { keepRatio: true });
  assert.deepEqual([r.w, r.h], [250, 125]);
  r = D.resizeBox(st, 'w', 500, 0, { minW: 12 });
  assert.deepEqual([r.x, r.w], [288, 12], 'de rechterrand blijft staan');
  /* Kwartslag gedraaid: naar beneden slepen aan de "oost"-greep maakt het vak breder, het midden schuift mee. */
  r = D.resizeBox({ ...st, rot: 90 }, 'e', 0, 50);
  assert.deepEqual([r.x, r.y, r.w, r.h], [75, 125, 250, 100]);
  /* Binnen grenzen blijven (bijsnijden). */
  r = D.resizeBox(st, 'e', 500, 0, { bounds: { x: 50, y: 100, w: 300, h: 100 } });
  assert.equal(r.x + r.w, 350);
  r = D.resizeBox(st, 'w', -500, 0, { bounds: { x: 50, y: 100, w: 300, h: 100 } });
  assert.equal(r.x, 50);

  assert.equal(D.angleTo(0, 0, 0, -10, 0), 0, 'recht omhoog is nul graden');
  assert.equal(D.angleTo(0, 0, 10, 0, 0), 90);
  assert.equal(D.angleTo(0, 0, 0, 10, 0), 180);
  assert.equal(D.angleTo(0, 0, 7, 6, 15), 135, 'met Shift in stappen');
});

test('bijsnijden: het volledige beeld terugvinden en een uitsnede berekenen', () => {
  const img = { x: 100, y: 100, w: 200, h: 100, crop: { l: 0.25, t: 0, r: 0.25, b: 0.5 } };
  assert.deepEqual(D.cropOf({}), { l: 0, t: 0, r: 0, b: 0 });
  assert.equal(D.isCropped({}), false);
  assert.equal(D.isCropped(img), true);
  assert.deepEqual(D.fullRect(img), { x: 0, y: 100, w: 400, h: 200 });
  assert.deepEqual(D.cropFrom({ x: 0, y: 0, w: 400, h: 200 }, { x: 100, y: 0, w: 200, h: 100 }), img.crop);
  assert.deepEqual(D.fullRect({ x: 5, y: 6, w: 70, h: 80 }), { x: 5, y: 6, w: 70, h: 80 });
  /* Onzinwaarden in een bestand maken het beeld niet onzichtbaar. */
  const odd = D.cropOf({ crop: { l: 5, t: -1, r: 'x', b: 0.2 } });
  assert.ok(odd.l + odd.r < 1 && odd.t >= 0 && odd.b === 0.2);
});

test('uitlijnen en verdelen', () => {
  const a = { x: 10, y: 10, w: 20, h: 20 };
  const b = { x: 50, y: 40, w: 40, h: 10 };
  assert.deepEqual(D.align([a, b], 'left', 960, 540), [{ x: 10, y: 10 }, { x: 10, y: 40 }]);
  assert.deepEqual(D.align([a, b], 'right', 960, 540), [{ x: 70, y: 10 }, { x: 50, y: 40 }]);
  assert.deepEqual(D.align([a, b], 'bottom', 960, 540), [{ x: 10, y: 30 }, { x: 50, y: 40 }]);
  assert.deepEqual(D.align([a, b], 'middle', 960, 540), [{ x: 10, y: 20 }, { x: 50, y: 25 }]);
  /* Eén element lijnt uit op de dia. */
  assert.deepEqual(D.align([a], 'center', 960, 540), [{ x: 470, y: 10 }]);
  assert.deepEqual(D.align([a], 'bottom', 960, 540), [{ x: 10, y: 520 }]);

  const boxes = [{ x: 0, y: 0, w: 10, h: 10 }, { x: 100, y: 0, w: 10, h: 10 }, { x: 20, y: 0, w: 10, h: 10 }];
  assert.deepEqual(D.distribute(boxes, 'h').map((p) => p.x), [0, 100, 50], 'de middelste komt midden tussen de buitenste');
  const tall = [{ x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 300, w: 10, h: 30 }, { x: 0, y: 40, w: 10, h: 20 }, { x: 0, y: 90, w: 10, h: 10 }];
  const ys = D.distribute(tall, 'v').map((p) => p.y);
  assert.deepEqual([ys[0], ys[1]], [0, 300]);
  near(ys[2] - 10, ys[3] - (ys[2] + 20), 1.01); // gelijke tussenruimte (op afronding na)
});

test('tabellen: maken, rijen en kolommen toevoegen en verwijderen, herstellen', () => {
  const t = D.makeTable(2, 3, [['a', 'b']]);
  assert.equal(t.cells.length, 2);
  assert.deepEqual(t.cells[0].map((c) => c.html), ['a', 'b', '']);
  assert.equal(t.head, true);
  near(t.cw.reduce((s, w) => s + w, 0), 1);

  D.tableInsertRow(t, 1);
  assert.equal(t.cells.length, 3);
  assert.deepEqual(t.cells[1].map((c) => c.html), ['', '', '']);
  D.tableInsertCol(t, 0);
  assert.equal(t.cw.length, 4);
  assert.ok(t.cells.every((r) => r.length === 4));
  assert.equal(t.cells[0][1].html, 'a');
  near(t.cw.reduce((s, w) => s + w, 0), 1);

  D.tableDeleteCol(t, 0);
  D.tableDeleteRow(t, 1);
  assert.deepEqual(t.cells[0].map((c) => c.html), ['a', 'b', '']);
  assert.equal(t.cells.length, 2);
  near(t.cw.reduce((s, w) => s + w, 0), 1);
  /* De laatste rij en kolom blijven altijd staan. */
  D.tableDeleteRow(t, 0);
  D.tableDeleteRow(t, 0);
  assert.equal(t.cells.length, 1);
  D.tableDeleteCol(t, 0);
  D.tableDeleteCol(t, 0);
  D.tableDeleteCol(t, 0);
  assert.equal(t.cw.length, 1);

  /* Een kapotte tabel uit een bestand wordt weer bruikbaar. */
  const broken = D.fixTable({ cells: [[{ html: 'x' }, null], ['los'], []], cw: [3, 'x'] });
  assert.ok(broken.cells.every((r) => r.length === 2 && r.every((c) => typeof c.html === 'string')));
  near(broken.cw.reduce((s, w) => s + w, 0), 1);
  assert.deepEqual(D.fixTable({ cells: 'x' }).cells, [[{ html: '' }]]);
});

test('grafieken: standaardgegevens, herstellen en een nette as', () => {
  for (const [kind] of D.CHART_KINDS) {
    const c = D.makeChart(kind);
    assert.equal(c.kind, kind);
    assert.ok(c.cats.length && c.series.length);
    assert.ok(c.series.every((s) => s.values.length === c.cats.length));
  }
  const fixed = D.fixChart({ kind: 'zz', cats: ['a', 'b'], series: [{ values: ['3', 'x'] }, 'kapot'] });
  assert.equal(fixed.kind, 'column');
  assert.ok(fixed.series.length >= 1);
  assert.deepEqual(fixed.series[0].values, [3, 0]);
  assert.ok(fixed.series.every((s) => s.values.length === 2 && typeof s.name === 'string'));

  assert.deepEqual(D.niceScale(0, 23, 5), { min: 0, max: 25, step: 5 });
  assert.deepEqual(D.niceScale(-7, 42, 5), { min: -10, max: 50, step: 10 });
  const flat = D.niceScale(0, 0, 5);
  assert.ok(flat.max > flat.min && flat.step > 0, 'ook zonder gegevens een geldige as');
  assert.equal(D.fmt(1234.5), '1.234,5');
  assert.equal(D.fmt(0.25), '0,25');
});

test('grafieken: tekenen als svg, met ontsnapte tekst', () => {
  for (const [kind] of D.CHART_KINDS) {
    const c = D.makeChart(kind);
    c.title = 'Omzet <script>';
    c.cats[0] = '"Q1" & meer';
    const svg = D.chartSvg(c, 480, 300, { fg: '#222222', palette: ['#5b4bdb', '#0e8f7e'], font: 'Arial' });
    assert.match(svg, /^<svg[^>]* viewBox="0 0 480 300"/, kind);
    assert.match(svg, /<\/svg>$/, kind);
    assert.doesNotMatch(svg, /<script|NaN|undefined|Infinity/, kind);
    assert.match(svg, /Omzet &lt;script&gt;/, kind);
    assert.match(svg, /#5b4bdb/, kind + ' gebruikt het palet');
  }
  /* Negatieve waarden, één punt en lege reeksen breken het tekenen niet. */
  for (const kind of ['column', 'bar', 'line', 'pie']) {
    const odd = D.fixChart({ kind, cats: ['a'], series: [{ name: 's', values: [-5] }, { name: 't', values: [0] }] });
    assert.doesNotMatch(D.chartSvg(odd, 300, 200, {}), /NaN|undefined|Infinity/, kind);
  }
  const own = D.makeChart('column');
  own.series[0].color = '#123456';
  assert.match(D.chartSvg(own, 300, 200, {}), /#123456/, 'een eigen reekskleur gaat voor');
  own.legend = false;
  assert.ok(D.chartSvg(own, 300, 200, {}).length < D.chartSvg({ ...own, legend: true }, 300, 200, {}).length);
});

test('overgangen: herstellen van wat in een bestand staat', () => {
  assert.equal(D.fixTransition(null), null);
  assert.equal(D.fixTransition({ type: 'none' }), null);
  assert.equal(D.fixTransition({ type: 'bestaat-niet' }), null);
  assert.deepEqual(D.fixTransition({ type: 'fade' }), { type: 'fade', dur: 0.6 });
  assert.deepEqual(D.fixTransition({ type: 'push', dur: 99, dir: 'zz' }), { type: 'push', dur: 5, dir: 'left' });
  assert.deepEqual(D.fixTransition({ type: 'wipe', dur: 0.01, dir: 'up' }), { type: 'wipe', dur: 0.1, dir: 'up' });
  assert.deepEqual(D.fixTransition({ type: 'zoom', dur: 1.2, dir: 'up' }), { type: 'zoom', dur: 1.2 }, 'richting alleen bij schuiven en vegen');
  for (const [key, label] of D.TRANSITIONS) assert.ok(key && label);
  assert.deepEqual(D.TRANSITIONS.map((t) => t[0]), ['none', 'fade', 'push', 'wipe', 'zoom', 'flip']);
});

test('animaties: herstellen, en animaties van verdwenen elementen laten vallen', () => {
  let n = 0;
  const out = D.fixAnims(
    [{ el: 'a', fx: 'fly', kind: 'out', start: 'after', delay: -3, dur: 50 }, { el: 'weg' }, { el: 'a', fx: 'bogus' }, null],
    new Set(['a']), () => 'id' + ++n);
  assert.deepEqual(out, [
    { id: 'id1', el: 'a', kind: 'out', fx: 'fly', start: 'after', delay: 0, dur: 10, dir: 'left' },
    { id: 'id2', el: 'a', kind: 'in', fx: 'fade', start: 'click', delay: 0, dur: 0.5 },
  ]);
  assert.deepEqual(D.fixAnims(undefined, new Set(), () => 'x'), []);
  assert.equal(D.fixAnims([{ id: 'zelf', el: 'a' }], new Set(['a']), () => 'x')[0].id, 'zelf');
});

test('animaties: stappen per klik, met "met vorige" en "na vorige"', () => {
  const A = (id, el, kind, start, delay, dur, fx) => ({ id, el, kind, fx: fx || 'fade', start, delay: delay || 0, dur: dur == null ? 0.5 : dur });
  const anims = [
    A(1, 'a', 'in', 'click'),
    A(2, 'b', 'in', 'with', 0.2),
    A(3, 'c', 'out', 'after', 0, 1),
    A(4, 'a', 'out', 'click', 0, 0.5, 'appear'),
  ];
  const plan = D.buildSteps(anims);
  assert.equal(plan.auto.length, 0);
  assert.deepEqual(plan.steps.map((s) => s.map((i) => [i.a.id, i.at, i.dur])), [[[1, 0, 500], [2, 200, 500], [3, 700, 1000]], [[4, 0, 0]]]);
  assert.equal(D.stepLength(plan.steps[0]), 1700);
  assert.equal(D.stepLength([]), 0);

  /* Wat is er te zien? Elementen met een ingang beginnen verborgen; een uitgang verbergt ze weer. */
  const hidden = (k) => [...D.hiddenAfter(anims, k)].sort().join('');
  assert.equal(hidden(-1), 'ab');
  assert.equal(hidden(0), 'ab');
  assert.equal(hidden(1), 'c');
  assert.equal(hidden(2), 'ac');
  assert.equal(hidden(99), 'ac');

  /* Animaties vóór de eerste klik spelen vanzelf bij het openen van de dia. */
  const auto = D.buildSteps([A(1, 'a', 'in', 'with'), A(2, 'b', 'in', 'after', 0.1), A(3, 'c', 'in', 'click')]);
  assert.deepEqual(auto.auto.map((i) => [i.a.id, i.at]), [[1, 0], [2, 600]]);
  assert.equal(auto.steps.length, 1);
  const h2 = (k) => [...D.hiddenAfter([A(1, 'a', 'in', 'with'), A(3, 'c', 'in', 'click')], k)].join('');
  assert.equal(h2(-1), 'ac');
  assert.equal(h2(0), 'c');
  assert.equal(h2(1), '');
  assert.deepEqual(D.buildSteps([]), { auto: [], steps: [] });
});

test('animaties: sleutelbeelden per effect', () => {
  assert.equal(D.effectFrom({ fx: 'appear' }, {}, 960), null);
  assert.deepEqual(D.effectFrom({ fx: 'fade' }, {}, 960), { from: { opacity: 0 }, to: { opacity: 1 } });
  assert.deepEqual(D.effectFrom({ fx: 'zoom' }, {}, 960).from, { opacity: 0, scale: '0.3' });
  const e = { x: 100, y: 50, w: 200, h: 100 };
  /* Invliegen begint net buiten de dia. */
  assert.deepEqual(D.effectFrom({ fx: 'fly', dir: 'left' }, e, 960).from, { translate: '-340px 0px' });
  assert.deepEqual(D.effectFrom({ fx: 'fly', dir: 'right' }, e, 960).from, { translate: '900px 0px' });
  assert.deepEqual(D.effectFrom({ fx: 'fly', dir: 'top' }, e, 960).from, { translate: '0px -190px' });
  assert.deepEqual(D.effectFrom({ fx: 'fly', dir: 'bottom' }, e, 960).from, { translate: '0px 530px' });
  assert.deepEqual(D.effectFrom({ fx: 'fly', dir: 'right' }, e, 720).from, { translate: '660px 0px' }, 'ook op een 4:3-dia');
  for (const fx of D.EFFECTS) assert.equal(fx.length, 3, 'naam voor ingang en uitgang');
});
