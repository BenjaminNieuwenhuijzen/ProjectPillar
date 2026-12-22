/* Tests van de agendaformaten: iCalendar (.ics) en vCard (.vcf) van en naar een Pillar-agenda. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const F = require('../js/fmt-agenda.js');

const bytes = (s) => new Uint8Array(Buffer.from(s, 'utf8'));
const fmt = (id) => F.formats.find((f) => f.id === id);

const ICS = [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Team\\, planning',
  'BEGIN:VEVENT', 'SUMMARY:Overleg', 'DTSTART:20261215T093000', 'DTEND:20261215T103000', 'LOCATION:Zaal 2', 'CATEGORIES:Werk', 'RRULE:FREQ=WEEKLY;UNTIL=20270115', 'END:VEVENT',
  'BEGIN:VEVENT', 'SUMMARY:Vakantie', 'DTSTART;VALUE=DATE:20261224', 'DTEND;VALUE=DATE:20261228', 'END:VEVENT',
  'BEGIN:VTODO', 'SUMMARY:Notulen sturen', 'DUE;VALUE=DATE:20261216', 'STATUS:COMPLETED', 'END:VTODO',
  'END:VCALENDAR', '',
].join('\r\n');

test('ics: een agendabestand wordt een agenda met afspraken, taken en categorieën', () => {
  const data = F.icsToAgenda(ICS, 'bestand');
  assert.equal(data.events.length, 2);
  assert.equal(data.tasks.length, 1);
  assert.deepEqual(data.contacts, []);
  assert.equal(data.view, 'month');
  const [overleg, vakantie] = data.events;
  assert.equal(overleg.title, 'Overleg');
  assert.equal(overleg.date, '2026-12-15');
  assert.equal(overleg.start, '09:30');
  assert.equal(overleg.stop, '10:30');
  assert.equal(overleg.place, 'Zaal 2');
  assert.equal(overleg.repeat, 'week');
  assert.equal(overleg.until, '2027-01-15');
  assert.equal(overleg.category, undefined, 'de naam van de categorie is vervangen door een verwijzing');
  assert.equal(vakantie.allDay, true);
  assert.equal(vakantie.end, '2026-12-27');
  /* Werk komt uit het bestand; de afspraak zonder categorie krijgt de naam van de agenda. */
  assert.deepEqual(data.cats.map((c) => c.name), ['Werk', 'Team, planning']);
  assert.equal(overleg.cat, data.cats[0].id);
  assert.equal(vakantie.cat, data.cats[1].id);
  assert.match(data.cats[0].color, /^#[0-9a-f]{6}$/);
  assert.ok(data.events.every((e) => e.id) && new Set(data.events.map((e) => e.id)).size === 2);
  assert.deepEqual({ ...data.tasks[0], id: 0 }, { id: 0, title: 'Notulen sturen', due: '2026-12-16', done: true, prio: false, notes: '' });
});

test('ics: zonder naam in het bestand heet de categorie naar het bestand', () => {
  const data = F.icsToAgenda('BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:A\nDTSTART:20260101T100000\nEND:VEVENT\nEND:VCALENDAR', 'Rooster 2026');
  assert.deepEqual(data.cats.map((c) => c.name), ['Rooster 2026']);
  assert.equal(data.events[0].cat, data.cats[0].id);
});

test('ics: heen en terug behoudt de afspraken', async () => {
  const data = F.icsToAgenda(ICS, 'x');
  const text = await fmt('ics').write(data, { title: 'Mijn agenda' });
  assert.match(text, /^BEGIN:VCALENDAR/);
  assert.match(text, /X-WR-CALNAME:Mijn agenda/);
  const back = await fmt('ics').read(text, { title: 'y' });
  const plain = (d) => d.events.map((e) => [e.title, e.date, e.end, e.start, e.stop, e.place, e.repeat, e.until, d.cats.find((c) => c.id === e.cat).name]);
  assert.deepEqual(plain(back).map((r) => r.slice(0, 8)), plain(data).map((r) => r.slice(0, 8)));
  assert.equal(plain(back)[0][8], 'Werk');
  assert.deepEqual(back.tasks.map((t) => [t.title, t.due, t.done]), [['Notulen sturen', '2026-12-16', true]]);
});

test('ics: een bestand zonder afspraken geeft een duidelijke fout', () => {
  assert.throws(() => F.icsToAgenda('BEGIN:VCALENDAR\nEND:VCALENDAR', 'x'), /geen afspraken of taken/);
  assert.throws(() => F.icsToAgenda('zomaar tekst', 'x'), /geen afspraken of taken/);
});

const VCF = [
  'BEGIN:VCARD', 'VERSION:3.0', 'FN:Anna Zoet', 'N:Zoet;Anna;;;', 'ORG:Bakkerij Zoet', 'TITLE:Eigenaar', 'EMAIL;TYPE=INTERNET:anna@voorbeeld.example',
  'TEL;TYPE=CELL:06 12345678', 'TEL;TYPE=WORK:010 1234567', 'BDAY:1980-05-17', 'NOTE:Belt liever na vijven', 'END:VCARD',
  'BEGIN:VCARD', 'VERSION:3.0', 'FN:Bram de Boer', 'END:VCARD', '',
].join('\r\n');

test('vcf: visitekaartjes worden een agenda met contacten', () => {
  const data = F.vcfToAgenda(VCF);
  assert.equal(data.view, 'contacts');
  assert.equal(data.contacts.length, 2);
  const a = data.contacts[0];
  assert.equal(a.name, 'Anna Zoet');
  assert.equal(a.org, 'Bakkerij Zoet');
  assert.equal(a.role, 'Eigenaar');
  assert.equal(a.email, 'anna@voorbeeld.example');
  assert.equal(a.mobile, '06 12345678');
  assert.equal(a.phone, '010 1234567');
  assert.equal(a.birthday, '1980-05-17');
  assert.equal(a.notes, 'Belt liever na vijven');
  assert.ok(a.id && a.id !== data.contacts[1].id);
  assert.equal(data.cats.length, 3);
  assert.deepEqual(data.events, []);
  assert.throws(() => F.vcfToAgenda('niets'), /geen contacten/);
});

test('vcf: heen en terug behoudt de contacten, op naam gesorteerd', async () => {
  const data = F.vcfToAgenda(VCF);
  data.contacts.reverse();
  const text = await fmt('vcf').write(data, { title: 'x' });
  const back = await fmt('vcf').read(text, {});
  assert.deepEqual(back.contacts.map((c) => c.name), ['Anna Zoet', 'Bram de Boer']);
  const strip = (c) => ({ ...c, id: 0 });
  assert.deepEqual(strip(back.contacts[0]), strip(F.vcfToAgenda(VCF).contacts[0]));
});

test('de formaten herkennen hun inhoud, ook met BOM en witruimte', () => {
  assert.equal(fmt('ics').sniff(bytes(ICS), 'txt'), true);
  assert.equal(fmt('ics').sniff(bytes('\ufeff\r\n begin:vcalendar\r\n'), ''), true);
  assert.equal(fmt('ics').sniff(bytes(VCF), 'ics'), false);
  assert.equal(fmt('vcf').sniff(bytes(VCF), 'vcf'), true);
  assert.equal(fmt('vcf').sniff(bytes('PK\u0003\u0004'), 'vcf'), false);
  assert.equal(fmt('ics').sniff(new Uint8Array(0), 'ics'), false);
  for (const f of F.formats) {
    assert.equal(f.app, 'agenda');
    assert.equal(f.group, 'agenda');
    assert.equal(f.binary, false);
    assert.equal(typeof f.read, 'function');
    assert.equal(typeof f.write, 'function');
  }
  assert.deepEqual(fmt('ics').ext, ['ics', 'ical']);
  assert.deepEqual(fmt('vcf').ext, ['vcf', 'vcard']);
});
