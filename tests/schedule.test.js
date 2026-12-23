/* Tests van het rekenwerk van Pillar Project. Uitvoeren met: node --test tests/schedule.test.js */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/schedule.js');
const C = require('../js/calendar.js');

let n = 0;
const env = { uid: () => 'id' + (++n).toString(36).padStart(6, '0'), today: '2026-01-05' };
/* 5 januari 2026 is een maandag. */
const task = (id, dur, extra) => ({ id, name: id, level: 0, dur, pct: 0, pred: [], res: [], note: '', ...extra });
const fs = (id, lag) => ({ id, type: 'FS', lag: lag || 0 });
const project = (tasks, extra) => ({ start: '2026-01-05', calendar: { days: [true, true, true, true, true, false, false], holidays: false, off: [] }, resources: [], tasks, ...extra });
const dates = (p, opts) => {
  const s = S.schedule(p, opts);
  return Object.fromEntries(p.tasks.map((t) => [t.id, s.byId[t.id].start + '/' + s.byId[t.id].end]));
};

test('werkkalender: weekenden, vrije dagen en feestdagen tellen niet mee', () => {
  const cal = S.makeCalendar({ days: [true, true, true, true, true, false, false], holidays: true, off: ['2026-01-07'] }, C.holidaysNL);
  const d = S.toDay;
  assert.equal(S.fromDay(cal.next(d('2026-01-03'))), '2026-01-05', 'zaterdag schuift naar maandag');
  assert.equal(S.fromDay(cal.add(d('2026-01-05'), 2)), '2026-01-08', 'woensdag de 7e is vrij');
  assert.equal(S.fromDay(cal.add(d('2026-01-09'), 1)), '2026-01-12');
  assert.equal(S.fromDay(cal.add(d('2026-01-12'), -1)), '2026-01-09');
  assert.equal(cal.diff(d('2026-01-05'), d('2026-01-12')), 4);
  assert.equal(cal.diff(d('2026-01-12'), d('2026-01-05')), -4);
  assert.equal(cal.isWork(d('2026-04-06')), false, 'tweede paasdag');
  assert.equal(cal.reason(d('2026-04-06')), 'Tweede paasdag');
  assert.equal(cal.reason(d('2026-01-07')), 'Vrije dag');
  assert.equal(cal.reason(d('2026-01-10')), 'Weekend');
  assert.equal(cal.reason(d('2026-01-08')), '');
  assert.equal(S.makeCalendar({ days: [false, false, false, false, false, false, false] }).perWeek, 5, 'een week zonder werkdagen valt terug op ma–vr');
});

test('einde-begin: taken volgen elkaar op werkdagen', () => {
  const p = project([task('a', 3), task('b', 2, { pred: [fs('a')] }), task('c', 1, { pred: [fs('b')] })]);
  assert.deepEqual(dates(p), { a: '2026-01-05/2026-01-07', b: '2026-01-08/2026-01-09', c: '2026-01-12/2026-01-12' });
  const s = S.schedule(p);
  assert.equal(s.start, '2026-01-05');
  assert.equal(s.end, '2026-01-12');
  assert.equal(s.days, 6);
});

test('vertraging en de vier soorten koppelingen', () => {
  const a = task('a', 3);
  assert.equal(dates(project([a, task('b', 2, { pred: [fs('a', 2)] })])).b, '2026-01-12/2026-01-13', 'EB+2d');
  assert.equal(dates(project([a, task('b', 2, { pred: [fs('a', -1)] })])).b, '2026-01-07/2026-01-08', 'EB-1d overlapt een dag');
  assert.equal(dates(project([a, task('b', 2, { pred: [{ id: 'a', type: 'SS', lag: 1 }] })])).b, '2026-01-06/2026-01-07', 'BB+1d');
  assert.equal(dates(project([a, task('b', 2, { pred: [{ id: 'a', type: 'FF', lag: 0 }] })])).b, '2026-01-06/2026-01-07', 'EE: tegelijk klaar');
  assert.equal(dates(project([a, task('b', 5, { pred: [{ id: 'a', type: 'FF', lag: 0 }] })])).b, '2026-01-05/2026-01-09', 'EE schuift niet vóór het projectbegin');
  const sf = project([task('a', 3, { notBefore: '2026-01-14' }), task('b', 2, { pred: [{ id: 'a', type: 'SF', lag: 0 }] })]);
  assert.equal(dates(sf).b, '2026-01-12/2026-01-13', 'BE: klaar als de voorganger begint');
});

test('mijlpalen staan op de dag waarop het werk klaar is', () => {
  const p = project([task('start', 0), task('a', 3, { pred: [fs('start')] }), task('klaar', 0, { pred: [fs('a')] }), task('b', 1, { pred: [fs('klaar')] })]);
  const d = dates(p);
  assert.equal(d.start, '2026-01-05/2026-01-05');
  assert.equal(d.a, '2026-01-05/2026-01-07', 'een taak na een mijlpaal aan het begin start dezelfde dag');
  assert.equal(d.klaar, '2026-01-07/2026-01-07', 'de mijlpaal valt op de laatste werkdag van de voorganger');
  assert.equal(d.b, '2026-01-08/2026-01-08');
  const vr = project([task('a', 5), task('m', 0, { pred: [fs('a')] })]);
  assert.equal(dates(vr).m, '2026-01-09/2026-01-09', 'niet op de maandag erna');
});

test('samenvattingstaken tellen op en geven hun koppelingen door', () => {
  const p = project([
    task('fase1', 1), task('a', 2, { level: 1 }), task('b', 3, { level: 1, pred: [fs('a')], pct: 100 }),
    task('fase2', 1, { pred: [fs('fase1')] }), task('c', 2, { level: 1 }), task('d', 1, { level: 1, pred: [fs('c', 1)] }),
    task('los', 1, { pred: [{ id: 'fase2', type: 'SS', lag: 0 }] }),
  ]);
  const s = S.schedule(p);
  const x = s.byId;
  assert.equal(x.fase1.summary, true);
  assert.equal(x.fase1.start + '/' + x.fase1.end, '2026-01-05/2026-01-09');
  assert.equal(x.fase1.dur, 5);
  assert.equal(x.fase1.pct, 60, 'voortgang gewogen naar duur');
  assert.equal(x.c.start, '2026-01-12', 'de taken onder fase 2 wachten op fase 1');
  assert.equal(x.d.start + '/' + x.d.end, '2026-01-15/2026-01-15');
  assert.equal(x.fase2.start + '/' + x.fase2.end, '2026-01-12/2026-01-15');
  assert.equal(x.los.start, '2026-01-12', 'begin-begin met een samenvattingstaak');
  assert.equal(x.a.parent, 'fase1');
  assert.equal(x.los.parent, null);
  assert.equal(s.count, 5, 'alleen gewone taken tellen als taak');
});

test('kringverwijzingen en koppelingen binnen de eigen groep worden afgevangen', () => {
  const p = project([task('a', 2, { pred: [fs('c')] }), task('b', 2, { pred: [fs('a')] }), task('c', 2, { pred: [fs('b')] })]);
  const s = S.schedule(p);
  assert.equal(s.errors.length, 1);
  assert.equal(s.errors[0].reason, 'cycle');
  assert.equal(s.end, '2026-01-12', 'de rest van de keten wordt gewoon gepland');

  const fam = project([task('groep', 1, { pred: [fs('kind')] }), task('kind', 2, { level: 1, pred: [fs('groep')] })]);
  const f = S.schedule(fam);
  assert.deepEqual(f.errors.map((e) => e.reason), ['family', 'family']);
  assert.equal(f.byId.kind.start, '2026-01-05');

  /* Een kring via een samenvattingstaak. */
  const via = project([task('g', 1), task('a', 2, { level: 1, pred: [fs('b')] }), task('b', 2, { pred: [fs('g')] })]);
  const v = S.schedule(via);
  assert.equal(v.errors.length, 1);
  assert.equal(v.errors[0].reason, 'cycle');
});

test('kritiek pad en speling', () => {
  const p = project([
    task('a', 3), task('b', 5, { pred: [fs('a')] }), task('kort', 1, { pred: [fs('a')] }),
    task('eind', 0, { pred: [fs('b'), fs('kort')] }),
  ]);
  const x = S.schedule(p).byId;
  assert.equal(x.a.critical, true);
  assert.equal(x.b.critical, true);
  assert.equal(x.kort.critical, false);
  assert.equal(x.kort.slack, 4);
  assert.equal(x.eind.critical, true);
  p.tasks[0].pct = 100;
  assert.equal(S.schedule(p).byId.a.critical, false, 'een afgeronde taak is niet meer kritiek');
});

test('niet eerder dan, handmatig plannen en het projectbegin', () => {
  const p = project([
    task('a', 2, { notBefore: '2026-01-10' }), task('b', 1, { pred: [fs('a')] }),
    task('vast', 2, { manual: true, start: '2026-01-06', pred: [fs('b')] }),
  ]);
  const s = S.schedule(p);
  assert.equal(s.byId.a.start, '2026-01-12', 'zaterdag de 10e wordt maandag de 12e');
  assert.equal(s.byId.b.start, '2026-01-14');
  assert.equal(s.byId.vast.start + '/' + s.byId.vast.end, '2026-01-06/2026-01-07', 'handmatig blijft staan');
  assert.equal(s.byId.vast.conflict, true, 'maar wordt gemarkeerd als de voorganger later klaar is');
  assert.equal(dates(project([task('a', 1)], { start: '2026-01-03' })).a, '2026-01-05/2026-01-05', 'een begin in het weekend schuift door');
  const hol = project([task('a', 2)], { start: '2026-04-03', calendar: { days: [true, true, true, true, true, false, false], holidays: true, off: [] } });
  assert.equal(dates(hol, { holidays: C.holidaysNL }).a, '2026-04-07/2026-04-08', 'Goede Vrijdag en tweede paasdag worden overgeslagen');
});

test('inspringen, uitspringen, verplaatsen en verwijderen', () => {
  const list = () => [task('a', 1), task('b', 1), task('c', 1, { pred: [fs('b')] }), task('d', 1)];
  const shape = (t) => t.map((x) => x.id + x.level).join(' ');
  let t = list();
  assert.equal(S.indent(t, 0), false, 'de eerste taak kan niet inspringen');
  assert.equal(S.indent(t, 1), true);
  assert.equal(S.indent(t, 1), false, 'niet dieper dan één niveau onder de taak erboven');
  S.indent(t, 2);
  assert.equal(shape(t), 'a0 b1 c1 d0');
  assert.equal(S.isSummary(t, 0), true);
  assert.equal(S.parentOf(t, 2), 0);
  assert.equal(S.subtreeEnd(t, 0), 3);
  assert.equal(S.move(t, 0, 1), 1, 'de groep schuift als geheel langs d');
  assert.equal(shape(t), 'd0 a0 b1 c1');
  assert.equal(S.move(t, 1, 1), -1);
  assert.equal(S.move(t, 3, -1), 2);
  assert.equal(shape(t), 'd0 a0 c1 b1');
  assert.equal(S.move(t, 2, -1), -1, 'niet uit de eigen groep');
  S.outdent(t, 2);
  assert.equal(shape(t), 'd0 a0 c0 b1', 'wat eronder stond, valt nu onder de uitgesprongen taak');
  t = list();
  S.indent(t, 1);
  S.indent(t, 2);
  const gone = S.remove(t, 1);
  assert.deepEqual([...gone], ['b']);
  assert.equal(shape(t), 'a0 c1 d0');
  assert.deepEqual(t[1].pred, [], 'verwijzingen naar de verwijderde taak verdwijnen');
  assert.equal(shape(S.fixLevels([task('x', 1, { level: 3 }), task('y', 1, { level: 5 })])), 'x0 y1');
});

test('voorgangers en duur als tekst', () => {
  const tasks = [task('a', 1), task('b', 1), task('c', 1)];
  assert.deepEqual(S.parsePreds('1', tasks).preds, [{ id: 'a', type: 'FS', lag: 0 }]);
  assert.deepEqual(S.parsePreds('1EB+2d; 2bb', tasks).preds, [{ id: 'a', type: 'FS', lag: 2 }, { id: 'b', type: 'SS', lag: 0 }]);
  assert.deepEqual(S.parsePreds('2 FF - 1 w, 1SF', tasks, null, 5).preds, [{ id: 'b', type: 'FF', lag: -5 }, { id: 'a', type: 'SF', lag: 0 }]);
  assert.deepEqual(S.parsePreds('1;1', tasks).preds.length, 1, 'geen dubbele');
  assert.equal(S.parsePreds('9', tasks).errors[0], 'Taak 9 bestaat niet.');
  assert.equal(S.parsePreds('3', tasks, tasks[2]).errors[0], 'Een taak kan niet op zichzelf volgen.');
  assert.equal(S.parsePreds('2XY', tasks).errors.length, 1);
  assert.equal(S.parsePreds('morgen', tasks).errors.length, 1);
  assert.equal(S.formatPreds([{ id: 'a', type: 'FS', lag: 0 }, { id: 'c', type: 'SS', lag: -2 }, { id: 'b', type: 'FS', lag: 3 }, { id: 'weg', type: 'FS', lag: 0 }], tasks), '1; 3BB-2d; 2EB+3d');
  assert.deepEqual(S.parsePreds(S.formatPreds([{ id: 'b', type: 'FF', lag: 4 }], tasks), tasks).preds, [{ id: 'b', type: 'FF', lag: 4 }]);

  assert.equal(S.parseDuration('3'), 3);
  assert.equal(S.parseDuration('3d'), 3);
  assert.equal(S.parseDuration('4 dagen'), 4);
  assert.equal(S.parseDuration('2w'), 10);
  assert.equal(S.parseDuration('1,5 week', 4), 6);
  assert.equal(S.parseDuration('1 mnd'), 20);
  assert.equal(S.parseDuration('0'), 0);
  assert.equal(S.parseDuration('lang'), null);
  assert.equal(S.parseDuration(''), null);
  assert.equal(S.formatDuration(1), '1 dag');
  assert.equal(S.formatDuration(3), '3 dagen');
});

test('belasting per middel en per week', () => {
  const p = project([
    task('a', 4, { res: ['r1'] }), task('b', 3, { res: ['r1', 'r2'] }), task('c', 4, { res: ['r2'], pred: [fs('b')] }),
  ], { resources: [{ id: 'r1', name: 'Anna', cap: 100 }, { id: 'r2', name: 'Bram', cap: 50 }] });
  const load = S.workload(p, S.schedule(p));
  assert.deepEqual(load.weeks, ['2026-01-05', '2026-01-12']);
  const [anna, bram] = load.rows;
  assert.equal(anna.cells[0].days, 7);
  assert.equal(anna.cells[0].cap, 5);
  assert.equal(anna.cells[0].over, true, 'twee taken tegelijk is meer dan vijf dagen in een week');
  assert.deepEqual(anna.cells[0].tasks, ['a', 'b']);
  assert.equal(anna.cells[1].days, 0);
  assert.equal(anna.total, 7);
  assert.equal(bram.cells[0].days, 5);
  assert.equal(bram.cells[0].cap, 2.5);
  assert.equal(bram.over, true);
  assert.equal(bram.cells[1].days, 2);
  assert.deepEqual(S.workload(project([]), S.schedule(project([]))).rows, []);
});

test('CSV: takenlijst schrijven en weer inlezen', () => {
  const p = project([
    task('Voorbereiding', 1), task('Offerte; met puntkomma', 3, { level: 1, res: ['r1'], pct: 40, note: 'Twee\nregels' }),
    task('Akkoord', 0, { level: 1, pred: [fs('Offerte; met puntkomma', 1)] }), task('=1+1', 2, { notBefore: '2026-02-02', res: ['r1', 'r2'] }),
  ], { resources: [{ id: 'r1', name: 'Anna', cap: 100 }, { id: 'r2', name: 'Bram', cap: 100 }] });
  const s = S.schedule(p);
  const csv = S.toCSV(S.toRows(p, s));
  const lines = csv.split('\r\n');
  assert.equal(lines[0], 'Nr;Taak;Niveau;Duur (dagen);Begin;Einde;% gereed;Voorgangers;Toegewezen aan;Notitie');
  assert.equal(lines[1], '1;Voorbereiding;1;4;05-01-2026;08-01-2026;40;;;');
  assert.ok(csv.includes('"Offerte; met puntkomma"'));
  assert.ok(csv.includes('"Twee\nregels"'));
  assert.ok(csv.includes("'=1+1"), 'een naam die op een formule lijkt, wordt onschadelijk gemaakt');
  assert.equal(S.toRows(p, s, 'iso')[1][4], '2026-01-05');

  const back = S.fromRows(S.parseCSV('\ufeff' + csv), env);
  assert.equal(back.tasks.length, 4);
  assert.deepEqual(back.tasks.map((t) => t.level), [0, 1, 1, 0]);
  assert.equal(back.tasks[1].name, 'Offerte; met puntkomma');
  assert.equal(back.tasks[1].dur, 3);
  assert.equal(back.tasks[1].pct, 40);
  assert.equal(back.tasks[1].note, 'Twee\nregels');
  assert.equal(back.tasks[2].dur, 0);
  assert.deepEqual(back.tasks[2].pred, [{ id: back.tasks[1].id, type: 'FS', lag: 1 }]);
  assert.equal(back.tasks[2].notBefore, undefined, 'een taak met voorgangers krijgt geen vaste datum');
  assert.equal(back.tasks[3].notBefore, '2026-02-02');
  assert.deepEqual(back.resources.map((r) => r.name), ['Anna', 'Bram']);
  assert.deepEqual(back.tasks[3].res, back.resources.map((r) => r.id));
  const again = S.schedule(project(back.tasks, { resources: back.resources }));
  assert.equal(again.end, s.end, 'de planning komt op dezelfde einddatum uit');
});

test('rijen uit een andere bron: koppen herkennen, of anders de eerste kolom', () => {
  const eng = S.fromRows([['Task Name', 'Start', 'Finish', 'Resource Names', '% Complete'], ['Design', '2026-01-05', '2026-01-09', 'Kim; Lee', '0,5'], ['Build', '12/01/2026', '', '', '25%']], env);
  assert.equal(eng.tasks[0].dur, 5, 'duur uit begin en einde');
  assert.equal(eng.tasks[0].pct, 50);
  assert.equal(eng.tasks[0].res.length, 2);
  assert.equal(eng.tasks[1].notBefore, '2026-01-12');
  assert.equal(eng.tasks[1].pct, 25);
  assert.equal(eng.start, '2026-01-05');
  const plain = S.fromRows([['Inkopen doen'], ['  Brood'], ['  Melk'], [''], ['Koken']], env);
  assert.deepEqual(plain.tasks.map((t) => t.name + t.level), ['Inkopen doen0', 'Brood1', 'Melk1', 'Koken0']);
  assert.deepEqual(S.parseCSV('a,b\n"x,1",2\n'), [['a', 'b'], ['x,1', '2']]);
  assert.deepEqual(S.parseCSV('a\tb\r\n1\t2'), [['a', 'b'], ['1', '2']]);
  assert.equal(S.parseDate('5-1-26'), '2026-01-05');
  assert.equal(S.parseDate('31-02-2026'), null);
  assert.equal(S.parseDate('2026-01-05T08:00:00'), '2026-01-05');
});

test('Microsoft Project XML: schrijven en weer inlezen', () => {
  const p = project([
    task('Fase <1> & co', 1), task('Ontwerp', 3, { level: 1, res: ['r1'], pct: 50, note: 'Let op: "haakjes" & tekens' }),
    task('Bouw', 5, { level: 1, pred: [{ id: 'Ontwerp', type: 'SS', lag: 2 }], res: ['r1', 'r2'] }),
    task('Oplevering', 0, { pred: [fs('Fase <1> & co')] }), task('Nazorg', 2, { notBefore: '2026-02-02' }),
    task('Vast', 1, { manual: true, start: '2026-01-20' }),
  ], {
    resources: [{ id: 'r1', name: 'Anna', role: 'Ontwerp', cap: 100 }, { id: 'r2', name: 'Bram', role: '', cap: 50 }],
    calendar: { days: [true, true, true, true, false, false, false], holidays: false, off: ['2026-01-08'] },
  });
  const s = S.schedule(p);
  const xml = S.toMSPDI(p, s, 'Proef & project');
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Project xmlns="http://schemas.microsoft.com/project">'));
  assert.ok(xml.includes('<Name>Fase &lt;1&gt; &amp; co</Name>'));
  assert.ok(xml.includes('<PredecessorUID>2</PredecessorUID><Type>3</Type><CrossProject>0</CrossProject><LinkLag>9600</LinkLag>'), 'BB+2d: type 3 en 2 × 480 minuten × 10');
  assert.ok(xml.includes('<Duration>PT24H0M0S</Duration>'));
  assert.ok(xml.includes('<Milestone>1</Milestone>'));
  assert.ok(xml.includes('<FromDate>2026-01-08T00:00:00</FromDate>'));

  const back = S.fromMSPDI(xml, env);
  assert.equal(back.title, 'Proef & project');
  const q = back.project;
  assert.deepEqual(q.calendar.days, [true, true, true, true, false, false, false]);
  assert.deepEqual(q.calendar.off, ['2026-01-08']);
  assert.deepEqual(q.tasks.map((t) => t.name), p.tasks.map((t) => t.name));
  assert.deepEqual(q.tasks.map((t) => t.level), [0, 1, 1, 0, 0, 0]);
  assert.deepEqual(q.tasks.map((t) => t.dur).slice(1), [3, 5, 0, 2, 1]);
  assert.equal(q.tasks[1].pct, 50);
  assert.equal(q.tasks[1].note, 'Let op: "haakjes" & tekens');
  assert.deepEqual(q.tasks[2].pred, [{ id: q.tasks[1].id, type: 'SS', lag: 2 }]);
  assert.deepEqual(q.tasks[3].pred, [{ id: q.tasks[0].id, type: 'FS', lag: 0 }]);
  assert.equal(q.tasks[4].notBefore, '2026-02-02');
  assert.equal(q.tasks[5].manual, true);
  assert.equal(q.tasks[5].start, '2026-01-20');
  assert.deepEqual(q.resources.map((r) => [r.name, r.role, r.cap]), [['Anna', 'Ontwerp', 100], ['Bram', '', 50]]);
  assert.deepEqual(q.tasks[2].res, q.resources.map((r) => r.id));
  const s2 = S.schedule(q);
  assert.deepEqual(q.tasks.map((t) => s2.byId[t.id].start + '/' + s2.byId[t.id].end), p.tasks.map((t) => s.byId[t.id].start + '/' + s.byId[t.id].end), 'zelfde planning na de rondreis');
});

test('Microsoft Project XML uit Project zelf: projectsamenvatting, uren en ander bestand', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Project xmlns="http://schemas.microsoft.com/project">
  <Name>Plan.xml</Name><StartDate>2026-03-02T08:00:00</StartDate><MinutesPerDay>480</MinutesPerDay>
  <Tasks>
    <Task><UID>0</UID><ID>0</ID><Name>Plan</Name><OutlineLevel>0</OutlineLevel><Summary>1</Summary></Task>
    <Task><UID>7</UID><ID>1</ID><Name>Analyse</Name><OutlineLevel>1</OutlineLevel><Start>2026-03-02T08:00:00</Start><Finish>2026-03-03T17:00:00</Finish><Duration>PT16H0M0S</Duration><PercentComplete>100</PercentComplete></Task>
    <Task><UID>9</UID><ID>2</ID><Name><![CDATA[Bouw & test]]></Name><OutlineLevel>1</OutlineLevel><Start>2026-03-05T08:00:00</Start><Finish>2026-03-05T17:00:00</Finish><Duration>PT8H0M0S</Duration>
      <PredecessorLink><PredecessorUID>7</PredecessorUID><Type>1</Type><LinkLag>4800</LinkLag><LagFormat>7</LagFormat></PredecessorLink></Task>
    <Task><UID>10</UID><ID>3</ID><IsNull>1</IsNull></Task>
  </Tasks>
  <Resources><Resource><UID>0</UID><ID>0</ID></Resource><Resource><UID>3</UID><ID>1</ID><Name>Team</Name><MaxUnits>2</MaxUnits></Resource></Resources>
  <Assignments><Assignment><UID>1</UID><TaskUID>9</TaskUID><ResourceUID>3</ResourceUID></Assignment><Assignment><UID>2</UID><TaskUID>7</TaskUID><ResourceUID>-65535</ResourceUID></Assignment></Assignments>
</Project>`;
  const { title, project: q } = S.fromMSPDI(xml, env);
  assert.equal(title, 'Plan');
  assert.equal(q.start, '2026-03-02');
  assert.deepEqual(q.tasks.map((t) => [t.name, t.dur, t.level]), [['Analyse', 2, 0], ['Bouw & test', 1, 0]]);
  assert.deepEqual(q.tasks[1].pred, [{ id: q.tasks[0].id, type: 'FS', lag: 1 }]);
  assert.equal(q.resources.length, 1);
  assert.equal(q.resources[0].cap, 200);
  assert.deepEqual(q.tasks[1].res, [q.resources[0].id]);
  assert.equal(S.schedule(q).byId[q.tasks[1].id].start, '2026-03-05');
  assert.equal(S.fromMSPDI('<html><body>geen project</body></html>', env), null);
  assert.equal(S.fromMSPDI('geen xml', env), null);
});

test('gegevens opschonen: onvolledige of beschadigde bestanden worden bruikbaar', () => {
  const d = S.normalize({
    start: 'morgen', calendar: { days: [0, 0, 0, 0, 0, 0, 0], off: ['2026-01-08', 'x', '2026-01-08'] },
    resources: [{ id: 'r1', name: 'Anna' }, null, { id: 'r1', name: 'Dubbel' }],
    tasks: [
      { id: 't1', name: 'Een', level: 4, dur: -3, pct: 250, pred: [{ id: 't1' }, { id: 'weg' }], res: ['r1', 'onbekend'] },
      'rommel', { id: 't1', level: 3, pred: [{ id: 't1', type: 'XX', lag: '2' }], manual: true },
    ],
    baseline: { at: 5, tasks: { t1: { start: '2026-01-05', end: '2026-01-06' }, weg: { start: '2026-01-05', end: '2026-01-06' } } },
    view: 'raar', zoom: 'week',
  }, env);
  assert.equal(d.start, '2026-01-05');
  assert.deepEqual(d.calendar.days, [true, true, true, true, true, false, false]);
  assert.deepEqual(d.calendar.off, ['2026-01-08']);
  assert.equal(d.resources.length, 2);
  assert.notEqual(d.resources[0].id, d.resources[1].id);
  assert.equal(d.tasks.length, 2);
  assert.deepEqual(d.tasks.map((t) => t.level), [0, 1]);
  assert.equal(d.tasks[0].dur, 0);
  assert.equal(d.tasks[0].pct, 100);
  assert.deepEqual(d.tasks[0].pred, []);
  assert.deepEqual(d.tasks[0].res, ['r1']);
  assert.deepEqual(d.tasks[1].pred, [{ id: 't1', type: 'FS', lag: 2 }]);
  assert.equal(d.tasks[1].manual, undefined, 'handmatig zonder begindatum bestaat niet');
  assert.deepEqual(Object.keys(d.baseline.tasks), ['t1']);
  assert.equal(d.view, 'gantt');
  assert.equal(d.zoom, 'week');
  const empty = S.normalize(null, env);
  assert.deepEqual(empty.tasks, []);
  assert.equal(S.schedule(empty).count, 0);
});
