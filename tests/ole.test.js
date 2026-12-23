/* Tests van de lezer voor OLE-containers (het omhulsel van .doc, .xls en .ppt). */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const OLE = require('../js/ole.js');
const { fixture, buildOle } = require('./fmt-fixtures.js');

const fill = (n, seed) => Uint8Array.from({ length: n }, (x, i) => (i * 31 + seed) % 251);
const same = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;

test('ole: herkennen aan de eerste acht bytes', () => {
  assert.equal(OLE.isOle(fixture('doc')), true);
  assert.equal(OLE.isOle(new Uint8Array(600)), false);
  assert.equal(OLE.isOle(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])), false, 'te kort voor een kop');
  assert.equal(OLE.isOle(null), false);
  assert.throws(() => OLE.read(new TextEncoder().encode('geen container'.repeat(50))), /dit is geen oud Office-bestand/);
});

test('ole: grote en kleine stromen, mappen en een lege stroom komen ongeschonden terug', () => {
  const big = fill(10000, 1);
  const edge = fill(4096, 2); // precies op de grens: geen ministroom meer
  const small = fill(100, 3);
  const tiny = fill(65, 4); // net meer dan één minisector
  const file = buildOle([
    { path: 'Groot', data: big }, { path: 'Klein', data: small }, { path: 'Grens', data: edge }, { path: 'Leeg', data: new Uint8Array(0) },
    { path: 'Map/Diep/Stroom', data: tiny }, { path: 'Map/Tweede', data: small },
  ]);
  const ole = OLE.read(file);
  assert.deepEqual(ole.entries.map((e) => [e.path, e.type, e.size]), [
    ['Grens', 'stream', 4096], ['Groot', 'stream', 10000], ['Klein', 'stream', 100], ['Leeg', 'stream', 0],
    ['Map', 'storage', 0], ['Map/Diep', 'storage', 0], ['Map/Diep/Stroom', 'stream', 65], ['Map/Tweede', 'stream', 100],
  ]);
  assert.deepEqual(ole.names, ['Grens', 'Groot', 'Klein', 'Leeg', 'Map/Diep/Stroom', 'Map/Tweede']);
  assert.ok(same(ole.stream('Groot'), big));
  assert.ok(same(ole.stream('Grens'), edge));
  assert.ok(same(ole.stream('Klein'), small));
  assert.ok(same(ole.stream('Map/Diep/Stroom'), tiny));
  assert.ok(same(ole.stream('Map/Tweede'), small));
  assert.equal(ole.stream('Leeg').length, 0);
  /* Namen zijn niet hoofdlettergevoelig; een map is geen stroom. */
  assert.ok(same(ole.stream('map/DIEP/stroom'), tiny));
  assert.equal(ole.has('groot'), true);
  assert.equal(ole.has('Map'), false);
  assert.equal(ole.stream('Map'), null);
  assert.equal(ole.stream('Bestaat niet'), null);
  assert.equal(ole.find('Map').type, 'storage');
});

test('ole: een echt Word-, Excel- en PowerPoint-bestand uit LibreOffice', () => {
  const doc = OLE.read(fixture('doc'));
  assert.ok(doc.has('WordDocument') && doc.has('1Table'));
  assert.ok(doc.has('\u0005SummaryInformation'));
  const wd = doc.stream('WordDocument');
  assert.equal(wd[0] | (wd[1] << 8), 0xa5ec, 'het kenmerk van een Word-document');
  assert.equal(wd.length, doc.find('WordDocument').size);
  const xls = OLE.read(fixture('xls'));
  assert.deepEqual([...xls.stream('Workbook').subarray(0, 4)], [0x09, 0x08, 0x10, 0x00], 'begint met een BOF-record');
  const ppt = OLE.read(fixture('ppt'));
  assert.ok(ppt.has('PowerPoint Document') && ppt.has('Current User'));
  /* "Current User" is klein en staat dus in de ministroom; de naam van het programma staat erin. */
  assert.equal(ppt.find('Current User').size < 4096, true);
  assert.equal(new DataView(ppt.stream('Current User').buffer).getUint32(12, true), 0xe391c05f);
});

test('ole: een bestand met meer dan 109 FAT-sectoren (DIFAT)', () => {
  const huge = new Uint8Array(7400000);
  for (let i = 0; i < huge.length; i += 997) huge[i] = (i / 997) % 256;
  const tail = fill(5000, 9);
  const file = buildOle([{ path: 'Reusachtig', data: huge }, { path: 'Erachter', data: tail }, { path: 'Mini', data: fill(10, 5) }]);
  assert.ok(new DataView(file.buffer).getUint32(72, true) >= 1, 'de proef heeft echt DIFAT-sectoren');
  const ole = OLE.read(file);
  assert.ok(same(ole.stream('Reusachtig'), huge));
  assert.ok(same(ole.stream('Erachter'), tail));
  assert.ok(same(ole.stream('Mini'), fill(10, 5)));
});

test('ole: beschadigde bestanden geven een melding in plaats van een eindeloze lus', () => {
  const file = buildOle([{ path: 'Groot', data: fill(9000, 1) }, { path: 'Klein', data: fill(50, 2) }]);
  const v = new DataView(file.buffer);
  /* De keten van de inhoudsopgave naar zichzelf laten wijzen. */
  const loop = file.slice();
  const lv = new DataView(loop.buffer);
  const dirStart = v.getUint32(48, true);
  const fatAt = (v.getUint32(76, true) + 1) * 512;
  lv.setUint32(fatAt + dirStart * 4, dirStart, true);
  assert.throws(() => OLE.read(loop), /het bestand is beschadigd/);
  /* Een onmogelijke sectorgrootte. */
  const odd = file.slice();
  new DataView(odd.buffer).setUint16(30, 3, true);
  assert.throws(() => OLE.read(odd), /het bestand is beschadigd/);
  /* Afgekapt: de inhoudsopgave is weg. */
  assert.throws(() => OLE.read(file.slice(0, 1024)), /het bestand is beschadigd/);
  /* Een stroom die groter zegt te zijn dan het bestand. */
  const lie = file.slice();
  const dirAt = (dirStart + 1) * 512;
  new DataView(lie.buffer).setUint32(dirAt + 128 + 120, 0x7fffffff, true);
  const ole = OLE.read(lie);
  assert.throws(() => ole.stream(ole.names[0]), /het bestand is beschadigd/);
});
