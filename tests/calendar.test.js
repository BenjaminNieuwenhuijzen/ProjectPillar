/* Tests voor het rekenwerk van Pillar Agenda. Uitvoeren met: npm test */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/calendar.js');

test('datums: weekdag, weeknummer en maandoverzicht', () => {
  assert.equal(C.weekday('2026-12-14'), 0, 'maandag');
  assert.equal(C.weekday('2026-12-20'), 6, 'zondag');
  assert.equal(C.startOfWeek('2026-12-17'), '2026-12-14');
  assert.equal(C.weekNumber('2026-12-15'), 51);
  assert.equal(C.weekNumber('2021-01-03'), 53, 'begin januari hoort soms bij het oude jaar');
  assert.equal(C.weekNumber('2024-12-30'), 1, 'eind december hoort soms bij het nieuwe jaar');
  assert.equal(C.weekNumber('2026-01-01'), 1);
  const grid = C.monthGrid(2026, 12);
  assert.equal(grid.length, 42);
  assert.equal(grid[0], '2026-11-30');
  assert.equal(grid[41], '2027-01-10');
  assert.equal(C.addDays('2026-03-28', 2), '2026-03-30', 'over het begin van de zomertijd heen');
  assert.equal(C.addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(C.addMonths('2026-12-15', 1), '2027-01-15');
  assert.equal(C.addMonths('2026-01-15', -1), '2025-12-15');
  assert.equal(C.isDate('2026-02-30'), false);
  assert.equal(C.isDate('2028-02-29'), true);
  assert.equal(C.timeOf(C.minutes('09:30') + 45), '10:15');
});

test('herhalingen binnen een periode', () => {
  const ev = (o) => ({ date: '2026-12-01', ...o });
  assert.deepEqual(C.occurrences(ev({}), '2026-12-01', '2026-12-31'), ['2026-12-01']);
  assert.deepEqual(C.occurrences(ev({}), '2026-12-02', '2026-12-31'), []);
  assert.deepEqual(C.occurrences(ev({ end: '2026-12-03' }), '2026-12-03', '2026-12-31'), ['2026-12-01'], 'meerdaags: laatste dag valt nog in de periode');
  assert.deepEqual(C.occurrences(ev({ repeat: 'week' }), '2026-12-14', '2026-12-31'), ['2026-12-15', '2026-12-22', '2026-12-29']);
  assert.deepEqual(C.occurrences(ev({ repeat: '2week' }), '2026-12-01', '2026-12-31'), ['2026-12-01', '2026-12-15', '2026-12-29']);
  assert.deepEqual(C.occurrences(ev({ repeat: 'week', until: '2026-12-15' }), '2026-12-01', '2026-12-31'), ['2026-12-01', '2026-12-08', '2026-12-15']);
  assert.deepEqual(C.occurrences(ev({ repeat: 'week', skip: ['2026-12-08'] }), '2026-12-01', '2026-12-16'), ['2026-12-01', '2026-12-15']);
  assert.deepEqual(C.occurrences(ev({ repeat: 'day' }), '2026-11-28', '2026-12-03'), ['2026-12-01', '2026-12-02', '2026-12-03'], 'niet vóór de eerste keer');
  assert.deepEqual(C.occurrences(ev({ date: '2026-12-11', repeat: 'workday' }), '2026-12-11', '2026-12-15'), ['2026-12-11', '2026-12-14', '2026-12-15']);
  assert.deepEqual(C.occurrences(ev({ date: '2026-01-31', repeat: 'month' }), '2026-01-01', '2026-05-31'), ['2026-01-31', '2026-03-31', '2026-05-31'], 'maanden zonder 31e worden overgeslagen');
  assert.deepEqual(C.occurrences(ev({ date: '2024-02-29', repeat: 'year' }), '2024-01-01', '2029-12-31'), ['2024-02-29', '2028-02-29']);
  assert.deepEqual(C.occurrences(ev({ date: '1990-12-15', repeat: 'year' }), '2026-12-01', '2026-12-31'), ['2026-12-15'], 'verjaardag van lang geleden');
  assert.deepEqual(C.occurrences(ev({ date: '2020-01-06', repeat: 'week' }), '2026-12-14', '2026-12-20'), ['2026-12-14']);
});

test('Nederlandse feestdagen', () => {
  assert.equal(C.easter(2026), '2026-04-05');
  assert.equal(C.easter(2027), '2027-03-28');
  assert.equal(C.easter(2038), '2038-04-25');
  const h = Object.fromEntries(C.holidaysNL(2026).map((x) => [x.title, x.date]));
  assert.equal(h['Goede Vrijdag'], '2026-04-03');
  assert.equal(h['Tweede paasdag'], '2026-04-06');
  assert.equal(h.Koningsdag, '2026-04-27');
  assert.equal(h.Hemelvaartsdag, '2026-05-14');
  assert.equal(h['Tweede pinksterdag'], '2026-05-25');
  assert.equal(Object.fromEntries(C.holidaysNL(2025).map((x) => [x.title, x.date])).Koningsdag, '2025-04-26', '27 april 2025 is een zondag');
});

test('iCalendar: schrijven en weer inlezen', () => {
  const events = [
    { id: 'a', title: 'Overleg; team, "A"', date: '2026-12-15', end: '', allDay: false, start: '09:30', stop: '10:15', place: 'Kamer 2', notes: 'Regel 1\nRegel 2', repeat: 'week', until: '2027-03-01', skip: ['2026-12-22'] },
    { id: 'b', title: 'Vakantie', date: '2026-12-24', end: '2027-01-02', allDay: true, start: '', stop: '', place: '', notes: '', repeat: '', until: '', skip: [] },
    { id: 'c', title: 'Verjaardag', date: '2026-05-05', end: '', allDay: true, repeat: 'year', skip: [] },
  ];
  const tasks = [{ id: 't', title: 'Offerte sturen', due: '2026-12-18', done: true, notes: '' }, { id: 'u', title: 'Bellen', due: '', done: false, notes: 'na 14 uur' }];
  const ics = C.toICS(events, tasks, { name: 'Test', stamp: '20261215T120000Z', category: (e) => (e.id === 'a' ? 'Werk' : '') });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART:20261215T093000\r\nDTEND:20261215T101500/);
  assert.ok(ics.includes('SUMMARY:Overleg\\; team\\, "A"\r\n'), 'leestekens met een betekenis krijgen een backslash');
  assert.match(ics, /RRULE:FREQ=WEEKLY;UNTIL=20270301T235959/);
  assert.match(ics, /EXDATE:20261222T093000/);
  assert.match(ics, /DTSTART;VALUE=DATE:20261224\r\nDTEND;VALUE=DATE:20270103/, 'einddatum van hele dagen is de dag erna');
  assert.ok(ics.split('\r\n').every((l) => l.length <= 75));

  const back = C.parseICS(ics);
  assert.equal(back.events.length, 3);
  const [a, b, c] = back.events;
  assert.deepEqual(
    { title: a.title, date: a.date, start: a.start, stop: a.stop, allDay: a.allDay, place: a.place, notes: a.notes, repeat: a.repeat, until: a.until, skip: a.skip, category: a.category },
    { title: 'Overleg; team, "A"', date: '2026-12-15', start: '09:30', stop: '10:15', allDay: false, place: 'Kamer 2', notes: 'Regel 1\nRegel 2', repeat: 'week', until: '2027-03-01', skip: ['2026-12-22'], category: 'Werk' }
  );
  assert.deepEqual({ date: b.date, end: b.end, allDay: b.allDay }, { date: '2026-12-24', end: '2027-01-02', allDay: true });
  assert.deepEqual({ repeat: c.repeat, end: c.end }, { repeat: 'year', end: '' });
  assert.deepEqual(back.tasks, [{ title: 'Offerte sturen', due: '2026-12-18', done: true, notes: '' }, { title: 'Bellen', due: '', done: false, notes: 'na 14 uur' }]);
});

test('iCalendar: bestanden uit andere agenda’s', () => {
  const text = [
    'BEGIN:VCALENDAR', 'VERSION:2.0',
    'BEGIN:VTIMEZONE', 'TZID:Europe/Amsterdam', 'BEGIN:STANDARD', 'DTSTART:16011028T030000', 'RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10', 'END:STANDARD', 'END:VTIMEZONE',
    'BEGIN:VEVENT', 'DTSTART;TZID=Europe/Amsterdam:20261216T140000', 'DTEND;TZID=Europe/Amsterdam:20261216T153000',
    'SUMMARY:Een hele lange titel die over meerdere regels is afgebroken en daarna gewoon',
    '  verder gaat', 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=WE',
    'BEGIN:VALARM', 'TRIGGER:-PT15M', 'DESCRIPTION:Herinnering', 'ACTION:DISPLAY', 'END:VALARM',
    'END:VEVENT',
    'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20261225', 'SUMMARY:Kerst', 'END:VEVENT',
    'BEGIN:VEVENT', 'DTSTART:20261231T230000', 'DTEND:20270101T010000', 'SUMMARY:Oud en nieuw', 'END:VEVENT',
    'BEGIN:VEVENT', 'SUMMARY:Zonder datum', 'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const { events } = C.parseICS(text);
  assert.equal(events.length, 3, 'de tijdzoneregels en de afspraak zonder datum tellen niet mee');
  assert.equal(events[0].title, 'Een hele lange titel die over meerdere regels is afgebroken en daarna gewoon verder gaat');
  assert.deepEqual({ date: events[0].date, start: events[0].start, stop: events[0].stop, repeat: events[0].repeat, notes: events[0].notes }, { date: '2026-12-16', start: '14:00', stop: '15:30', repeat: '2week', notes: '' });
  assert.deepEqual({ allDay: events[1].allDay, end: events[1].end }, { allDay: true, end: '' });
  assert.deepEqual({ date: events[2].date, end: events[2].end, stop: events[2].stop }, { date: '2026-12-31', end: '2027-01-01', stop: '01:00' });
  const z = C.parseICS('BEGIN:VEVENT\nDTSTART:20261215T120000Z\nSUMMARY:x\nEND:VEVENT').events[0];
  const local = new Date(Date.UTC(2026, 11, 15, 12, 0));
  assert.equal(z.start, String(local.getHours()).padStart(2, '0') + ':' + String(local.getMinutes()).padStart(2, '0'), 'UTC-tijden worden lokale tijd');
});

test('vCard: schrijven en weer inlezen', () => {
  const contacts = [
    { name: 'Sanne de Vries', org: 'Voorbeeld BV', role: 'Projectleider', email: 'sanne@voorbeeld.nl', phone: '010 123 45 67', mobile: '06 12 34 56 78', address: 'Dorpsstraat 1, 1234 AB Ons Dorp', birthday: '1988-03-14', notes: 'Belt liever\n’s ochtends; niet op vrijdag' },
    { name: 'Cher', org: '', role: '', email: '', phone: '', mobile: '', address: '', birthday: '', notes: '' },
  ];
  const vcf = C.toVCF(contacts);
  assert.match(vcf, /N:de Vries;Sanne;;;/);
  assert.match(vcf, /N:Cher;;;;/);
  assert.deepEqual(C.parseVCF(vcf), contacts);
});

test('vCard: bestanden uit andere adresboeken', () => {
  const text = [
    'BEGIN:VCARD', 'VERSION:2.1', 'N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Jans=C3=', '=A9n;Ren=C3=A9;;;', 'TEL;CELL:0611111111', 'TEL;WORK;VOICE:0201111111',
    'EMAIL;PREF;INTERNET:rene@voorbeeld.nl', 'EMAIL:tweede@voorbeeld.nl', 'ADR;HOME:;;Kade 5;Rotterdam;;3011 AA;Nederland', 'BDAY:19750820', 'END:VCARD',
    'BEGIN:VCARD', 'VERSION:4.0', 'FN:Bakkerij Zoet', 'item1.TEL;TYPE="voice,work":tel:+31101234567', 'ORG:Zoet;Winkel', 'END:VCARD',
    'BEGIN:VCARD', 'VERSION:3.0', 'END:VCARD',
  ].join('\r\n');
  const [a, b, ...rest] = C.parseVCF(text);
  assert.equal(rest.length, 0, 'een kaart zonder naam telt niet mee');
  assert.deepEqual(a, { name: 'René Jansén', org: '', role: '', email: 'rene@voorbeeld.nl', phone: '0201111111', mobile: '0611111111', address: 'Kade 5, 3011 AA Rotterdam, Nederland', birthday: '1975-08-20', notes: '' });
  assert.deepEqual({ name: b.name, phone: b.phone, org: b.org }, { name: 'Bakkerij Zoet', phone: '+31101234567', org: 'Zoet, Winkel' });
});
