/* Tests voor de meetkunde van Pillar Draw. Uitvoeren met: npm test */
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../js/geometry.js');

const box = (x, y, w, h, kind) => ({ id: 's' + x + y, kind: kind || 'rect', x, y, w, h });

test('omtrek van vormen', () => {
  assert.equal(G.shapePath('rect', 100, 50).d, 'M0 0H100V50H0Z');
  assert.equal(G.shapePath('diamond', 100, 50).d, 'M50 0L100 25L50 50L0 25Z');
  assert.match(G.shapePath('pill', 100, 40).d, /^M20 0H80A20 20 0 0 1 100 20/);
  assert.ok(G.shapePath('cyl', 80, 100).extra, 'een cilinder heeft een extra lijn voor de bovenkant');
  assert.ok(G.shapePath('note', 80, 100).extra);
  for (const kind of Object.keys(G.SHAPES)) {
    const p = G.shapePath(kind, 3, 2);
    assert.ok(!/NaN|Infinity|-\d/.test(p.d + (p.extra || '')), kind + ' blijft binnen een heel klein vak');
    const t = G.textBox(kind, 160, 90);
    assert.ok(t.x >= 0 && t.y >= 0 && t.x + t.w <= 160.01 && t.y + t.h <= 90.01, 'tekstvak van ' + kind + ' past in de vorm');
  }
});

test('aanhechtpunt op de rand van een vorm', () => {
  const r = box(100, 100, 200, 100);
  assert.deepEqual(G.anchor(r, 500, 150), { x: 300, y: 150 }, 'recht naar rechts');
  assert.deepEqual(G.anchor(r, 200, 0), { x: 200, y: 100 }, 'recht omhoog');
  assert.deepEqual(G.anchor(r, 400, 350), { x: 250, y: 200 }, 'schuin: de onderrand wordt eerst geraakt');
  assert.deepEqual(G.anchor(r, 200, 150), { x: 200, y: 150 }, 'doel in het midden');
  const e = box(0, 0, 200, 100, 'ellipse');
  assert.deepEqual(G.anchor(e, 300, 50), { x: 200, y: 50 });
  const p = G.anchor(e, 300, 250);
  assert.ok(Math.abs(((p.x - 100) / 100) ** 2 + ((p.y - 50) / 50) ** 2 - 1) < 0.001, 'ligt op de ellips');
  const d = box(0, 0, 200, 100, 'diamond');
  assert.deepEqual(G.anchor(d, 200, 100), { x: 150, y: 75 }, 'op de schuine zijde van de ruit');
});

test('verbindingslijnen volgen de vormen', () => {
  const a = box(0, 0, 100, 60);
  const b = box(300, 200, 100, 60);
  const byId = (id) => [a, b].find((s) => s.id === id);
  const line = { a: { id: a.id }, b: { id: b.id } };
  assert.deepEqual(G.route(line, byId), [G.anchor(a, 350, 230), G.anchor(b, 50, 30)]);
  assert.deepEqual(G.route({ ...line, route: 'elbow' }, byId), [{ x: 100, y: 30 }, { x: 200, y: 30 }, { x: 200, y: 230 }, { x: 300, y: 230 }]);
  b.x = 20;
  assert.deepEqual(G.route({ ...line, route: 'elbow' }, byId), [{ x: 50, y: 60 }, { x: 50, y: 130 }, { x: 70, y: 130 }, { x: 70, y: 200 }], 'onder elkaar: van onderkant naar bovenkant');
  assert.deepEqual(G.route({ a: { x: 10, y: 10 }, b: { x: 90, y: 10 }, route: 'elbow' }, byId), [{ x: 10, y: 10 }, { x: 50, y: 10 }, { x: 90, y: 10 }], 'dubbele punten vallen weg');
  b.x = 200;
  b.y = 160;
  assert.deepEqual(G.route({ ...line, route: 'elbow' }, byId), [{ x: 50, y: 60 }, { x: 50, y: 110 }, { x: 250, y: 110 }, { x: 250, y: 160 }], 'even veel ruimte opzij en omlaag: van boven naar beneden');
  assert.deepEqual(G.route({ ...line, route: 'hv' }, byId), [{ x: 100, y: 30 }, { x: 250, y: 30 }, { x: 250, y: 160 }], 'eerst opzij, dan omlaag');
  assert.deepEqual(G.route({ ...line, route: 'vh' }, byId), [{ x: 50, y: 60 }, { x: 50, y: 190 }, { x: 200, y: 190 }], 'eerst omlaag, dan opzij');
  assert.deepEqual(G.route({ a: { id: b.id }, b: { id: a.id }, route: 'vh' }, byId), [{ x: 250, y: 160 }, { x: 250, y: 30 }, { x: 100, y: 30 }], 'terug: omhoog en dan naar links');
  assert.deepEqual(G.route({ a: { x: 5, y: 5 }, b: { id: 'weg', x: 40, y: 50 } }, byId), [{ x: 5, y: 5 }, { x: 40, y: 50 }], 'een verdwenen vorm laat het losse punt over');
  assert.deepEqual(G.midpoint([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 300 }]), { x: 100, y: 100 });
  assert.deepEqual(G.arrowHead({ x: 0, y: 0 }, { x: 100, y: 0 }, 10), [{ x: 100, y: 0 }, { x: 90, y: 4.5 }, { x: 90, y: -4.5 }]);
});

test('raken, kaders en rooster', () => {
  assert.equal(G.distToSegment({ x: 5, y: 5 }, { x: 0, y: 0 }, { x: 10, y: 0 }), 5);
  assert.equal(G.distToSegment({ x: 20, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }), 10, 'voorbij het eind telt de afstand tot het eindpunt');
  assert.equal(G.hitLine([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], { x: 103, y: 50 }, 4), true);
  assert.equal(G.hitLine([{ x: 0, y: 0 }, { x: 100, y: 0 }], { x: 50, y: 9 }, 4), false);
  assert.deepEqual(G.normRect(50, 80, 10, 20), { x: 10, y: 20, w: 40, h: 60 });
  assert.deepEqual(G.bounds([box(10, 10, 20, 20), box(100, 50, 10, 10)]), { x: 10, y: 10, w: 100, h: 50 });
  assert.equal(G.bounds([]), null);
  assert.equal(G.intersects(box(0, 0, 10, 10), box(10, 0, 10, 10)), false, 'aan elkaar grenzen is niet overlappen');
  assert.equal(G.intersects(box(0, 0, 10, 10), box(9, 9, 10, 10)), true);
  assert.equal(G.snap(14, 10), 10);
  assert.equal(G.snap(15, 10), 20);
  assert.equal(G.snap(14.3, 0), 14.3);
});

test('uitlijnen en verdelen', () => {
  const make = () => [box(10, 10, 40, 20), box(100, 50, 20, 60), box(300, 0, 60, 30)];
  let s = make();
  G.align(s, 'left');
  assert.deepEqual(s.map((x) => x.x), [10, 10, 10]);
  s = make();
  G.align(s, 'right');
  assert.deepEqual(s.map((x) => x.x + x.w), [360, 360, 360]);
  s = make();
  G.align(s, 'center');
  assert.deepEqual(s.map((x) => x.x + x.w / 2), [185, 185, 185]);
  s = make();
  G.align(s, 'middle');
  assert.deepEqual(s.map((x) => x.y + x.h / 2), [55, 55, 55]);
  s = make();
  G.distribute(s, 'x');
  assert.deepEqual(s.map((x) => x.x), [10, 165, 300], 'gelijke tussenruimte van 115');
  s = [box(300, 0, 10, 10), box(0, 0, 10, 10), box(20, 0, 10, 10)];
  G.distribute(s, 'x');
  assert.deepEqual(s.map((x) => x.x), [300, 0, 150], 'de volgorde in de lijst doet er niet toe');
});

test('formaat wijzigen aan een greep', () => {
  const r = { x: 100, y: 100, w: 200, h: 100 };
  assert.deepEqual(G.resize(r, 'se', 50, 20), { x: 100, y: 100, w: 250, h: 120 });
  assert.deepEqual(G.resize(r, 'nw', 50, 20), { x: 150, y: 120, w: 150, h: 80 });
  assert.deepEqual(G.resize(r, 'w', 500, 0, 10), { x: 290, y: 100, w: 10, h: 100 }, 'niet kleiner dan het minimum, de rechterrand blijft staan');
  assert.deepEqual(G.resize(r, 'n', 0, -40), { x: 100, y: 60, w: 200, h: 140 });
  assert.deepEqual(G.resize(r, 'se', 100, 0, 8, true), { x: 100, y: 100, w: 300, h: 150 }, 'verhouding blijft 2:1');
  assert.deepEqual(G.resize(r, 'nw', -100, 0, 8, true), { x: 0, y: 50, w: 300, h: 150 });
});

test('tekst afbreken', () => {
  const measure = (t) => t.length * 10;
  assert.deepEqual(G.wrap('een twee drie vier', 90, measure), ['een twee', 'drie vier']);
  assert.deepEqual(G.wrap('regel een\n\nregel twee', 200, measure), ['regel een', '', 'regel twee']);
  assert.deepEqual(G.wrap('kort onwaarschijnlijklangwoord', 100, measure), ['kort', 'onwaarschi', 'jnlijklang', 'woord']);
  assert.deepEqual(G.wrap('', 100, measure), ['']);
  assert.deepEqual(G.wrap('  veel   spaties  ', 200, measure), ['veel spaties']);
});
