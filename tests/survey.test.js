/* Tests van het rekenwerk van Pillar Forms. Uitvoeren met: node --test tests/survey.test.js */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const S = require('../js/survey.js');

const item = (type, title, extra) => Object.assign(S.newItem(type, title), extra);
/* Een formulier met van elk vraagtype één, plus een sectie en een toelichting. */
function sample() {
  const komt = item('yesno', 'Kom je?', { required: true });
  const cijfer = item('scale', 'Cijfer', { min: 1, max: 10 });
  return S.normalize({
    id: 'formulier1',
    heading: 'Proef',
    items: [
      item('text', 'Naam', { required: true, minLen: 2, maxLen: 20 }),
      komt,
      item('number', 'Aantal personen', { min: 1, max: 6, whole: true, when: { q: komt.id, op: 'is', value: 'Ja' } }),
      item('single', 'Dieet', { options: ['Geen', 'Vegetarisch'], other: true }),
      item('multi', 'Onderdelen', { options: ['Lunch', 'Borrel', 'Diner'], minSel: 1, maxSel: 2 }),
      item('dropdown', 'Vervoer', { options: ['Auto', 'Trein', 'Fiets'] }),
      cijfer,
      item('section', 'Alleen voor ontevreden bezoekers', { when: { q: cijfer.id, op: 'lt', value: 6 } }),
      item('long', 'Wat kan beter?', { required: true }),
      item('note', 'Bedankt', { help: 'Tekst' }),
      item('section', 'Slot'),
      item('stars', 'Sterren', { max: 5 }),
      item('date', 'Datum', { minDate: '2026-01-01', maxDate: '2026-12-31' }),
      item('time', 'Tijd'),
      item('email', 'E-mail'),
      item('rank', 'Volgorde', { options: ['A', 'B', 'C'] }),
      item('grid', 'Raster', { rows: ['Prijs', 'Service'], cols: ['Slecht', 'Goed'], required: true }),
    ],
  });
}
const byTitle = (f, title) => f.items.find((it) => it.title === title);
const answers = (f, map) => Object.fromEntries(Object.entries(map).map(([title, v]) => [byTitle(f, title).id, v]));

test('normalize maakt van rommel een geldig, leeg formulier', () => {
  for (const raw of [null, 'tekst', 42, [], { items: 'nee', settings: 7, responses: [null, 3] }]) {
    const f = S.normalize(raw);
    assert.match(f.id, /^[a-z0-9]{6,40}$/);
    assert.deepEqual(f.items, []);
    assert.deepEqual(f.responses, []);
    assert.equal(f.settings.accent, '#128a5c');
    assert.equal(f.settings.showScore, true);
  }
});

test('normalize houdt vast wat klopt en haalt weg wat niet klopt', () => {
  const f = S.normalize({
    id: 'abc12345',
    heading: 'Titel',
    items: [
      { id: 'q1aaaa', type: 'single', title: 'Kleur', options: ['Rood', 'Rood', ' ', 'Blauw'], correct: 'Blauw', points: 3, when: { q: 'q2aaaa', op: 'is', value: 'x' } },
      { id: 'q1aaaa', type: 'onbekend', title: 'Dubbel id' },
      { id: 'q2aaaa', type: 'scale', min: -4, max: 99 },
      { id: 'q3aaaa', type: 'note', image: 'javascript:alert(1)' },
      { id: 'q4aaaa', type: 'multi', options: ['A', 'B'], correct: ['B', 'Z'], when: { q: 'q1aaaa', op: 'is', value: 'Rood' } },
    ],
    settings: { accent: 'rood', quiz: 1, showScore: false, email: '  ik@voorbeeld.nl ' },
    responses: [
      { id: 'r1aaaaaa', at: '2026-03-01T10:00:00.000Z', answers: { q1aaaa: 'Rood', q2aaaa: '7', weg: 'x' } },
      { id: 'r1aaaaaa', at: 5, answers: { q1aaaa: 'Blauw' } },
      { id: 'r2', answers: 'geen object' },
    ],
  });
  assert.deepEqual(f.items[0].options, ['Rood', 'Blauw']);
  assert.equal(f.items[0].when, undefined, 'een voorwaarde naar een latere vraag vervalt');
  assert.equal(f.items[1].type, 'text');
  assert.notEqual(f.items[1].id, 'q1aaaa', 'een dubbel id wordt vervangen');
  assert.deepEqual([f.items[2].min, f.items[2].max], [0, 10]);
  assert.equal(f.items[3].image, undefined);
  assert.deepEqual(f.items[4].correct, ['B']);
  assert.deepEqual(f.items[4].when, { q: 'q1aaaa', op: 'is', value: 'Rood' });
  assert.deepEqual(f.settings, { thanks: 'Je antwoord is ingezonden.', accent: '#128a5c', progress: false, paged: false, quiz: true, showScore: false, email: 'ik@voorbeeld.nl' });
  assert.equal(f.responses.length, 1, 'dubbele en kapotte inzendingen vallen weg');
  assert.deepEqual(f.responses[0].answers, { q1aaaa: 'Rood', q2aaaa: 7 });
  assert.equal(f.responses[0].at, Date.parse('2026-03-01T10:00:00.000Z'));
});

test('vertakking: voorwaarden, secties en ketens', () => {
  const f = sample();
  const vis = (map) => {
    const v = S.visibility(f, answers(f, map));
    return (title) => v[byTitle(f, title).id];
  };
  let v = vis({});
  assert.equal(v('Aantal personen'), false);
  assert.equal(v('Wat kan beter?'), false, 'de hele sectie is verborgen zolang het cijfer ontbreekt');
  assert.equal(v('Bedankt'), false);
  assert.equal(v('Sterren'), true, 'de volgende sectiekop maakt alles weer zichtbaar');
  v = vis({ 'Kom je?': 'Ja', Cijfer: 4 });
  assert.equal(v('Aantal personen'), true);
  assert.equal(v('Wat kan beter?'), true);
  v = vis({ 'Kom je?': 'Nee', Cijfer: 6 });
  assert.equal(v('Aantal personen'), false);
  assert.equal(v('Wat kan beter?'), false);

  /* Een voorwaarde kijkt niet naar het antwoord op een vraag die zelf verborgen is. */
  const a = item('yesno', 'A');
  const b = item('text', 'B', { when: { q: a.id, op: 'is', value: 'Ja' } });
  const c = item('text', 'C', { when: { q: b.id, op: 'answered' } });
  const chain = S.normalize({ items: [a, b, c] });
  assert.equal(S.visibility(chain, { [a.id]: 'Nee', [b.id]: 'oud antwoord' })[c.id], false);
  assert.equal(S.visibility(chain, { [a.id]: 'Ja', [b.id]: 'x' })[c.id], true);
});

test('testWhen kent alle vergelijkingen', () => {
  const t = (type, op, value, v) => S.testWhen({ op, value }, { type }, v);
  assert.equal(t('single', 'is', 'ja', 'Ja'), true);
  assert.equal(t('single', 'not', 'Ja', 'Nee'), true);
  assert.equal(t('single', 'not', 'Ja', undefined), true, 'niet ingevuld is ook "is niet"');
  assert.equal(t('single', 'is', 'Ja', undefined), false);
  assert.equal(t('multi', 'is', 'Borrel', ['Lunch', 'Borrel']), true);
  assert.equal(t('multi', 'not', 'Diner', ['Lunch', 'Borrel']), true);
  assert.equal(t('grid', 'is', 'Goed', { Prijs: 'Slecht', Service: 'Goed' }), true);
  assert.equal(t('text', 'has', 'KAAS', 'Ik lust kaas'), true);
  assert.equal(t('number', 'gt', '5', 6), true);
  assert.equal(t('number', 'lt', 5, 6), false);
  assert.equal(t('number', 'is', '6,0', 6), true);
  assert.equal(t('date', 'gt', '2026-06-01', '2026-06-02'), true);
  assert.equal(t('text', 'answered', '', 'x'), true);
  assert.equal(t('text', 'empty', '', ''), true);
  assert.equal(t('multi', 'empty', '', []), true);
});

test('validatie per vraagtype', () => {
  const f = sample();
  const check = (title, v) => S.validate(byTitle(f, title), v);
  assert.equal(check('Naam', ''), 'Vul dit veld in.');
  assert.equal(check('Naam', '   '), 'Vul dit veld in.');
  assert.equal(check('Naam', 'A'), 'Gebruik minstens 2 tekens.');
  assert.equal(check('Naam', 'A'.repeat(21)), 'Gebruik hoogstens 20 tekens.');
  assert.equal(check('Naam', 'Anna'), '');
  assert.equal(check('Kom je?', undefined), 'Kies een antwoord.');
  assert.equal(check('Kom je?', 'Misschien'), 'Kies een van de antwoorden.');
  assert.equal(check('Aantal personen', 'veel'), 'Vul een getal in.');
  assert.equal(check('Aantal personen', '2,5'), 'Vul een heel getal in.');
  assert.equal(check('Aantal personen', 0), 'Vul 1 of meer in.');
  assert.equal(check('Aantal personen', '7'), 'Vul 6 of minder in.');
  assert.equal(check('Aantal personen', '3'), '');
  assert.equal(check('Aantal personen', ''), '', 'niet verplicht en leeg is goed');
  assert.equal(check('Dieet', 'Halal'), '', 'met "Anders…" mag een eigen antwoord');
  assert.equal(check('Vervoer', 'Boot'), 'Kies een van de antwoorden.');
  assert.equal(check('Onderdelen', ['Lunch', 'Borrel', 'Diner']), 'Kies er hoogstens 2.');
  assert.equal(check('Onderdelen', ['Ontbijt']), 'Kies uit de antwoorden.');
  assert.equal(check('Onderdelen', ['Lunch']), '');
  assert.equal(check('Cijfer', 11), 'Kies een waarde van 1 tot en met 10.');
  assert.equal(check('Sterren', 6), 'Kies 1 tot en met 5 sterren.');
  assert.equal(check('Datum', '2025-12-31'), 'Kies een datum op of na 01-01-2026.');
  assert.equal(check('Datum', '2027-01-01'), 'Kies een datum op of voor 31-12-2026.');
  assert.equal(check('Datum', '2026-06-15'), '');
  assert.equal(check('E-mail', 'anna@'), 'Vul een geldig e-mailadres in, zoals naam@voorbeeld.nl.');
  assert.equal(check('E-mail', 'anna@voorbeeld.nl'), '');
  assert.equal(check('Raster', { Prijs: 'Goed' }), 'Kies in elke rij een antwoord.');
  assert.equal(check('Raster', { Prijs: 'Goed', Service: 'Slecht' }), '');
  assert.equal(check('Bedankt', undefined), '', 'een toelichting wordt nooit afgekeurd');

  const zip = item('text', 'Postcode', { pattern: '[1-9][0-9]{3} ?[A-Za-z]{2}', patternHint: 'Vul een postcode in.' });
  assert.equal(S.validate(zip, '1234 AB'), '');
  assert.equal(S.validate(zip, '0123AB'), 'Vul een postcode in.');
  assert.equal(S.validate(item('text', 'x', { pattern: '([' }), 'wat dan ook'), '', 'een kapot patroon keurt niets af');
  const rank = item('rank', 'r', { options: ['A', 'B', 'C'], required: true });
  assert.equal(S.validate(rank, ['B', 'A']), 'Zet alle antwoorden in een volgorde.');
  assert.equal(S.validate(rank, ['B', 'A', 'C']), '');
});

test('validateAll en clean kijken alleen naar zichtbare vragen', () => {
  const f = sample();
  const given = answers(f, { Naam: 'Anna', 'Kom je?': 'Nee', 'Aantal personen': 99, Cijfer: '8', 'Wat kan beter?': 'Niets', Raster: { Prijs: 'Goed', Service: 'Goed', Onzin: 'x' } });
  const { errors } = S.validateAll(f, given);
  assert.deepEqual(errors, {}, 'verborgen vragen worden niet gecontroleerd, ook niet als ze verplicht zijn');
  const kept = S.clean(f, given);
  assert.deepEqual(Object.keys(kept).map((id) => f.items.find((it) => it.id === id).title), ['Naam', 'Kom je?', 'Cijfer', 'Raster']);
  assert.equal(kept[byTitle(f, 'Cijfer').id], 8, 'een cijfer wordt als getal bewaard');
  assert.deepEqual(kept[byTitle(f, 'Raster').id], { Prijs: 'Goed', Service: 'Goed' });

  const missing = S.validateAll(f, answers(f, { 'Kom je?': 'Ja', Cijfer: 3 })).errors;
  assert.deepEqual(Object.keys(missing).map((id) => f.items.find((it) => it.id === id).title), ['Naam', 'Wat kan beter?', 'Raster']);
});

test('quiz: juiste antwoorden, punten en verborgen vragen', () => {
  const a = item('single', 'Hoofdstad', { options: ['Den Haag', 'Amsterdam'], correct: 'Amsterdam' });
  const b = item('multi', 'Eilanden', { options: ['Texel', 'Urk', 'Vlieland'], correct: ['Texel', 'Vlieland'], points: 2 });
  const c = item('number', 'Provincies', { correct: 12, points: 3 });
  const d = item('text', 'Rivier', { correct: 'Rijn | de Rijn' });
  const e = item('rank', 'Noord naar zuid', { options: ['Groningen', 'Zwolle', 'Maastricht'], correct: true });
  const g = item('text', 'Bonus', { correct: 'ja', points: 5, when: { q: a.id, op: 'is', value: 'Den Haag' } });
  const open = item('long', 'Toelichting');
  const f = S.normalize({ items: [a, b, c, d, e, g, open], settings: { quiz: true } });
  assert.equal(S.isGradable(open), false);
  assert.equal(S.isCorrect(f.items[1], ['Vlieland', 'Texel']), true, 'de volgorde van aanvinken maakt niet uit');
  assert.equal(S.isCorrect(f.items[1], ['Texel']), false);
  assert.equal(S.isCorrect(f.items[3], ' DE RIJN '), true);
  assert.equal(S.isCorrect(f.items[4], ['Groningen', 'Maastricht', 'Zwolle']), false);
  assert.equal(S.correctText(f.items[3]), 'Rijn of de Rijn');
  assert.equal(S.correctText(f.items[4]), '1. Groningen; 2. Zwolle; 3. Maastricht');

  const all = S.score(f, { [a.id]: 'Amsterdam', [b.id]: ['Texel', 'Vlieland'], [c.id]: '12', [d.id]: 'rijn', [e.id]: ['Groningen', 'Zwolle', 'Maastricht'], [g.id]: 'ja' });
  assert.deepEqual([all.points, all.max], [8, 8], 'de verborgen bonusvraag telt niet mee, ook niet in het maximum');
  const some = S.score(f, { [a.id]: 'Den Haag', [c.id]: 11, [g.id]: 'JA' });
  assert.deepEqual([some.points, some.max], [5, 13]);
  assert.equal(some.items[g.id].ok, true);
  assert.equal(some.items[a.id].ok, false);
});

test('tellen: keuzes, anders, schaal, getallen, rangorde en raster', () => {
  const f = sample();
  const id = (title) => byTitle(f, title).id;
  const responses = [
    { Dieet: 'Geen', Onderdelen: ['Lunch', 'Borrel'], Cijfer: 8, 'Aantal personen': 2, Volgorde: ['B', 'A', 'C'], Raster: { Prijs: 'Goed', Service: 'Goed' }, Naam: 'Anna' },
    { Dieet: 'Halal', Onderdelen: ['Lunch'], Cijfer: 6, 'Aantal personen': 4, Volgorde: ['B', 'C', 'A'], Raster: { Prijs: 'Slecht', Service: 'Goed' }, Naam: 'Bram' },
    { Dieet: 'Geen', Cijfer: 7, 'Aantal personen': 3, Volgorde: ['A', 'B', 'C'], Naam: 'Carla' },
    { Cijfer: 8 },
  ].map((a, i) => ({ id: 'r' + i, at: i, answers: answers(f, a) }));

  const dieet = S.tally(byTitle(f, 'Dieet'), responses);
  assert.equal(dieet.n, 3);
  assert.equal(dieet.total, 4);
  assert.deepEqual(dieet.options.map((o) => [o.label, o.count]), [['Geen', 2], ['Vegetarisch', 0], ['Anders', 1]]);
  assert.deepEqual(dieet.others, ['Halal']);
  assert.equal(Math.round(dieet.options[0].pct * 100), 67);

  const multi = S.tally(byTitle(f, 'Onderdelen'), responses);
  assert.deepEqual(multi.options.map((o) => o.count), [2, 1, 0]);
  assert.equal(multi.options[0].pct, 1, 'bij meerdere keuzes is het aandeel per inzending');

  const cijfer = S.tally(byTitle(f, 'Cijfer'), responses);
  assert.deepEqual([cijfer.mean, cijfer.median, cijfer.min, cijfer.max], [7.25, 7.5, 6, 8]);
  assert.equal(cijfer.dist.length, 10);
  assert.equal(cijfer.dist[7].count, 2);

  const aantal = S.tally(byTitle(f, 'Aantal personen'), responses);
  assert.deepEqual([aantal.sum, aantal.mean, aantal.median], [9, 3, 3]);
  assert.deepEqual(aantal.dist, [{ label: '2', count: 1 }, { label: '3', count: 1 }, { label: '4', count: 1 }]);

  const rank = S.tally(byTitle(f, 'Volgorde'), responses);
  assert.deepEqual(rank.ranks.map((r) => r.label), ['B', 'A', 'C']);
  assert.equal(rank.ranks[0].first, 2);
  assert.equal(rank.ranks[1].avg, 2);

  const grid = S.tally(byTitle(f, 'Raster'), responses);
  assert.deepEqual(grid.rows, [{ label: 'Prijs', counts: [1, 1], n: 2 }, { label: 'Service', counts: [0, 2], n: 2 }]);

  assert.deepEqual(S.tally(byTitle(f, 'Naam'), responses).texts, ['Anna', 'Bram', 'Carla']);
  assert.equal(id('Naam').length > 5, true);

  /* Filteren op één antwoord. */
  const f1 = S.filterResponses(f, responses, { q: id('Dieet'), value: 'geen' });
  assert.deepEqual(f1.map((r) => r.id), ['r0', 'r2']);
  assert.deepEqual(S.filterResponses(f, responses, { q: id('Onderdelen'), value: 'Borrel' }).map((r) => r.id), ['r0']);
  assert.deepEqual(S.filterResponses(f, responses, { q: id('Raster'), value: 'Slecht' }).map((r) => r.id), ['r1']);
  assert.deepEqual(S.filterResponses(f, responses, { q: id('Dieet'), value: '' }).map((r) => r.id), ['r3']);
  assert.deepEqual(S.filterResponses(f, responses, { q: id('Cijfer'), value: '8' }).map((r) => r.id), ['r0', 'r3']);
  assert.deepEqual(S.filterValues(byTitle(f, 'Dieet'), responses), ['Geen', 'Halal']);
  assert.equal(S.filterResponses(f, responses, null), responses);
});

test('gemiddelde, mediaan en histogram', () => {
  assert.equal(S.mean([]), null);
  assert.equal(S.median([]), null);
  assert.equal(S.median([5, 1, 3]), 3);
  assert.equal(S.median([4, 1, 3, 2]), 2.5);
  const h = S.histogram([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 100]);
  assert.equal(h.length, 8);
  assert.equal(h.reduce((a, b) => a + b.count, 0), 12, 'elk getal valt in precies één klasse');
  assert.equal(h[7].count, 1);
  assert.deepEqual(S.histogram([]), []);
});

test('quizStats telt scores en het aandeel goed per vraag', () => {
  const a = item('yesno', 'A', { correct: 'Ja' });
  const b = item('number', 'B', { correct: 3, points: 2 });
  const f = S.normalize({ items: [a, b], settings: { quiz: true } });
  const rs = [{ [a.id]: 'Ja', [b.id]: 3 }, { [a.id]: 'Nee', [b.id]: 3 }, { [a.id]: 'Ja' }].map((answers, i) => ({ id: 'r' + i, at: i, answers }));
  const q = S.quizStats(f, rs);
  assert.deepEqual([q.max, q.best, q.worst, q.median], [3, 3, 1, 2]);
  assert.deepEqual(q.points, [3, 2, 1]);
  assert.deepEqual(q.perItem[a.id], { n: 3, ok: 2 });
  assert.deepEqual(q.perItem[b.id], { n: 3, ok: 2 });
});

test('tabel en CSV', () => {
  const f = sample();
  f.settings.quiz = true;
  byTitle(f, 'Vervoer').correct = 'Trein';
  const at = new Date(2026, 2, 5, 9, 7).getTime();
  const rows = S.toRows(f, [{
    id: 'r1', at,
    answers: answers(f, { Naam: '=SOM(A1)', 'Kom je?': 'Ja', 'Aantal personen': 2.5, Onderdelen: ['Lunch', 'Borrel'], Vervoer: 'Trein', Datum: '2026-04-01', Volgorde: ['C', 'A', 'B'], Raster: { Service: 'Goed' }, 'Wat kan beter?': 'Regel 1\nRegel "2"; klaar' }),
  }]);
  const head = rows[0];
  assert.deepEqual(head.slice(0, 3), ['Ingezonden', 'Naam', 'Kom je?']);
  assert.ok(head.includes('Raster [Prijs]') && head.includes('Raster [Service]'), 'een raster krijgt een kolom per rij');
  assert.ok(!head.includes('Bedankt') && !head.includes('Slot'), 'secties en toelichtingen zijn geen kolommen');
  assert.deepEqual(head.slice(-2), ['Score', 'Maximaal']);
  const cell = (title) => rows[1][head.indexOf(title)];
  assert.equal(cell('Ingezonden'), '05-03-2026 09:07');
  assert.equal(cell('Aantal personen'), 2.5);
  assert.equal(cell('Onderdelen'), 'Lunch; Borrel');
  assert.equal(cell('Datum'), '01-04-2026');
  assert.equal(cell('Volgorde'), '1. C; 2. A; 3. B');
  assert.equal(cell('Raster [Prijs]'), '');
  assert.equal(cell('Raster [Service]'), 'Goed');
  assert.deepEqual(rows[1].slice(-2), [1, 1]);

  const csv = S.toCSV(rows).split('\r\n');
  assert.equal(csv.length, 2, 'één regel per inzending; een regeleinde in een antwoord staat tussen aanhalingstekens');
  assert.ok(csv[1].includes(";'=SOM(A1);"), 'een antwoord dat op een formule lijkt, wordt onschadelijk gemaakt');
  assert.ok(csv[1].includes(';2,5;'), 'getallen krijgen een komma');
  assert.ok(csv[1].includes('"Regel 1\nRegel ""2""; klaar"'));
  assert.equal(S.toCSV([['a', 'b,c']], ','), 'a,"b,c"');
});

test('antwoordbestand: inpakken, teruglezen en uit een e-mail halen', () => {
  const f = sample();
  const response = { id: 'antwoord01', at: Date.UTC(2026, 4, 1, 12, 0), answers: answers(f, { Naam: 'Zoë — “test” 😀', Onderdelen: ['Lunch'], Cijfer: 9 }) };
  const packed = S.pack(f, response);
  assert.deepEqual(packed, { pillarAntwoord: 1, form: 'formulier1', formTitle: 'Proef', id: 'antwoord01', at: '2026-05-01T12:00:00.000Z', answers: response.answers });
  assert.deepEqual(S.parseResponse(JSON.stringify(packed)).answers, response.answers);
  assert.equal(S.parseResponse('{"iets":"anders"}'), null);
  assert.equal(S.parseResponse('geen json'), null);
  assert.equal(S.b64d(S.b64e('Zoë — “test” 😀')), 'Zoë — “test” 😀');

  const body = S.mailBody(f, response);
  assert.ok(body.startsWith('Antwoord op “Proef”'));
  assert.ok(body.includes('Naam: Zoë — “test” 😀'));
  assert.ok(body.includes('Cijfer: 9'));
  /* Zoals een e-mailprogramma het doorstuurt: geciteerd, met extra witregels en Windows-regeleinden. */
  const quoted = 'Hoi,\r\n\r\nzie hieronder.\r\n\r\n' + body.split('\n').map((l) => '> ' + l).join('\r\n') + '\r\n\r\nGroet';
  const found = S.extractResponses(quoted + '\n\n' + body);
  assert.equal(found.length, 2);
  assert.deepEqual(found[0].answers, response.answers);
  assert.equal(found[0].id, 'antwoord01');
  assert.deepEqual(S.extractResponses(JSON.stringify(packed)).map((p) => p.id), ['antwoord01'], 'de inhoud van een antwoordbestand plakken werkt ook');
  assert.deepEqual(S.extractResponses('Gewoon een mailtje zonder antwoord.'), []);
  assert.deepEqual(S.extractResponses('-----PILLAR-ANTWOORD-----\n!!!kapot!!!\n-----EINDE PILLAR-ANTWOORD-----'), []);
});

test('importeren: ontdubbelen, vreemde formulieren en opschonen', () => {
  const f = sample();
  const mk = (id, extra) => Object.assign({ pillarAntwoord: 1, form: f.id, formTitle: 'Proef', id, at: '2026-05-0' + id.slice(-1) + 'T10:00:00.000Z', answers: answers(f, { Naam: id, Cijfer: '7' }) }, extra);
  const first = S.merge(f, [mk('antwoord02'), mk('antwoord01'), mk('antwoord02'), null, mk('antwoord03', { form: 'anderformulier', formTitle: 'Iets anders' }), mk('!!')]);
  assert.deepEqual(first, { added: 2, duplicate: 1, foreign: 1, invalid: 2, foreignTitles: ['Iets anders'] });
  assert.deepEqual(f.responses.map((r) => r.id), ['antwoord01', 'antwoord02'], 'gesorteerd op tijd van inzenden');
  assert.equal(f.responses[0].source, 'bestand');
  assert.equal(f.responses[0].answers[byTitle(f, 'Cijfer').id], 7, 'antwoorden krijgen de vorm van het vraagtype');
  const again = S.merge(f, [mk('antwoord01'), mk('antwoord04', { answers: { onbekend: 'x' } })], 'mail');
  assert.deepEqual([again.added, again.duplicate], [1, 1]);
  assert.deepEqual(f.responses[2].answers, {}, 'antwoorden op onbekende vragen vallen weg');
  assert.equal(S.mergeSummary(first), '2 antwoorden toegevoegd · 1 stond er al · 1 hoort bij een ander formulier (Iets anders) · 2 waren geen geldig antwoord');
  assert.equal(S.mergeSummary({ added: 0, duplicate: 2, foreign: 0, invalid: 0, foreignTitles: [] }), 'Geen nieuwe antwoorden · 2 stonden er al');
});

test('het losse invulbestand is zelfstandig en verklapt de sleutel alleen als dat mag', () => {
  const f = S.normalize({
    id: 'quizform1', heading: 'Quiz </script><b>x', intro: 'Regel\u2028twee',
    items: [item('single', 'Hoofdstad', { options: ['Den Haag', 'Amsterdam'], correct: 'Amsterdam', points: 2, feedback: 'Uitleg' })],
    settings: { quiz: true, showScore: false, email: 'ik@voorbeeld.nl' },
    responses: [{ id: 'geheim0001', at: 1, answers: {} }],
  });
  const hidden = S.standaloneHtml(f);
  assert.ok(hidden.startsWith('<!doctype html>'));
  assert.ok(hidden.includes('<title>Quiz &lt;/script&gt;&lt;b&gt;x</title>'));
  assert.equal(hidden.split('</script>').length, 2, 'er staat precies één afsluitende scripttag in');
  assert.ok(!hidden.includes('geheim0001'), 'ingezonden antwoorden gaan niet mee');
  assert.ok(!hidden.includes('"correct"') && !hidden.includes('Uitleg'), 'zonder score na afloop zit de sleutel er niet in');
  assert.ok(!hidden.includes('\u2028'));
  f.settings.showScore = true;
  assert.ok(S.standaloneHtml(f).includes('"correct":"Amsterdam"'));

  /* Het script moet zonder de rest van Pillar kunnen draaien: geen syntaxfouten, en de kern werkt los. */
  const script = /<script>([\s\S]*)<\/script>/.exec(hidden)[1];
  assert.doesNotThrow(() => new vm.Script(script));
  const coreSource = /var C = (\(function core\(\) \{[\s\S]*?\n {2}\}\)\(\));\nvar mount/.exec(script);
  assert.ok(coreSource, 'de kern staat als losse functie in het bestand');
  const C = vm.runInNewContext(coreSource[1], { TextEncoder, TextDecoder, btoa, atob });
  assert.equal(C.validate({ type: 'email', required: true }, 'x'), 'Vul een geldig e-mailadres in, zoals naam@voorbeeld.nl.');
  assert.equal(C.b64d(C.b64e('één')), 'één');
});

test('publicForm laat de antwoorden weg en raakt het origineel niet', () => {
  const f = sample();
  f.responses.push({ id: 'r1aaaaaa', at: 1, answers: {} });
  const pub = S.publicForm(f, true);
  assert.equal(pub.responses, undefined);
  assert.equal(pub.id, f.id);
  pub.items[0].title = 'Veranderd';
  assert.equal(f.items[0].title, 'Naam');
});
