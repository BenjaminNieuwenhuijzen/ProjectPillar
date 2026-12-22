/* Test van het aanmelden in de browser: de modules worden hier geladen zoals een pagina dat doet
   (zonder require, met globale namen) en melden zich aan bij een nagebootst formaten-register. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { fixture, buildOle } = require('./fmt-fixtures.js');

/* De volgorde waarin de bestanden geladen moeten worden. */
const FILES = ['zip.js', 'xml.js', 'fmt-text.js', 'fmt-md.js', 'fmt-image.js', 'fmt-rtf.js', 'ole.js', 'fmt-legacy.js'];

function load() {
  const list = [];
  const byExt = new Map();
  const win = { console, TextDecoder, TextEncoder, CompressionStream, DecompressionStream, Uint8Array, DataView, ArrayBuffer, Uint32Array, Map, Set, WeakMap, btoa, atob };
  win.window = win;
  win.Pillar = {
    formats: {
      register(f) {
        list.push(f);
        for (const e of f.ext || []) if (!byExt.has(e)) byExt.set(e, f);
      },
    },
  };
  const ctx = vm.createContext(win);
  for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), ctx, { filename: f });
  /* Zo kiest het register: eerst wie de inhoud herkent, anders op extensie. */
  const detect = (bytes, name) => {
    const ext = (/\.([a-z0-9]+)$/i.exec(name) || [])[1].toLowerCase();
    return (list.find((f) => f.sniff && f.sniff(bytes, ext)) || byExt.get(ext) || { id: null }).id;
  };
  return { win, list, detect };
}

test('browser: elke module zet zijn globale naam en meldt zijn formaten aan', () => {
  const { win, list } = load();
  for (const name of ['PillarZip', 'PillarXml', 'PillarFmtText', 'PillarFmtMd', 'PillarFmtImage', 'PillarFmtRtf', 'PillarOle', 'PillarFmtLegacy']) assert.equal(typeof win[name], 'object', name);
  assert.deepEqual(list.map((f) => f.id), ['txt', 'html', 'csv', 'tsv', 'json', 'xml', 'md', 'image', 'rtf', 'doc', 'xls', 'ppt', 'ole']);
  for (const f of list) {
    assert.ok(f.name && f.group && f.open && Array.isArray(f.ext) && typeof f.read === 'function', f.id);
    assert.equal(f.app, null, f.id);
    assert.equal(typeof f.binary, 'boolean', f.id);
  }
  /* Tekstformaten krijgen tekst aangeleverd, de rest bytes. */
  assert.deepEqual(list.filter((f) => f.binary).map((f) => f.id), ['image', 'rtf', 'doc', 'xls', 'ppt', 'ole']);
  /* Geen extensie wordt door twee van deze formaten geclaimd. */
  const seen = new Map();
  for (const f of list) for (const e of f.ext) assert.equal(seen.has(e) ? seen.get(e) + '+' + f.id : (seen.set(e, f.id), ''), '', e);
});

test('browser: elk bestand komt bij het juiste formaat terecht, ook met een misleidende naam', () => {
  const { detect } = load();
  const enc = (s) => new TextEncoder().encode(s);
  const cases = [
    [fixture('doc'), 'verslag.doc', 'doc'],
    [fixture('doc'), 'verslag.dot', 'doc'],
    [fixture('xls'), 'cijfers.xls', 'xls'],
    [fixture('ppt'), 'praatje.pps', 'ppt'],
    [fixture('doc'), 'verkeerde-naam.xls', 'doc'],
    [fixture('rtf'), 'brief.rtf', 'rtf'],
    [fixture('rtf'), 'brief.doc', 'rtf'], // Word bewaart RTF soms als .doc
    [enc('<html><body><p>x</p></body></html>'), 'pagina.doc', 'html'], // zo schrijft Pillar zelf zijn ".doc"
    [enc('<html><body><table><tr><td>1</td></tr></table></body></html>'), 'export.xls', 'html'],
    [fixture('wordml'), 'document.xml', 'doc'],
    [fixture('wordml'), 'document.doc', 'doc'],
    [enc('<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"/>'), 'blad.xml', 'xls'],
    [enc('<?xml version="1.0"?><gegevens><x/></gegevens>'), 'gegevens.xml', 'xml'],
    [enc('Naam\tBedrag\nA\t1'), 'lijst.xls', 'xls'],
    [enc('gewone tekst'), 'oud.doc', 'doc'],
    [buildOle([{ path: 'Quill/CONTENTS', data: new Uint8Array(100) }]), 'folder.pub', 'ole'],
    [buildOle([{ path: 'EncryptedPackage', data: new Uint8Array(5000) }]), 'geheim.xlsx', 'ole'],
    [enc('a;b\n1;2'), 'tabel.csv', 'csv'],
    [enc('a\tb'), 'tabel.tab', 'tsv'],
    [enc('# Kop'), 'LEESMIJ.MD', 'md'],
    [enc('# Kop'), 'notities.markdown', 'md'],
    [enc('[1,2]'), 'data.json', 'json'],
    [enc('x = 1'), 'instellingen.ini', 'txt'],
    [enc('print(1)'), 'script.py', 'txt'],
    [enc('<p>x</p>'), 'pagina.htm', 'html'],
    [enc('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'logo.svg', 'image'],
    [new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0, 0]), 'stip.gif', 'image'],
    [enc('onbekend'), 'iets.xyz', null],
  ];
  for (const [bytes, name, want] of cases) assert.equal(detect(bytes, name), want, name);
});

test('browser: lezen werkt ook zonder require (Word, Excel, RTF en een afbeelding)', async () => {
  const { win, list } = load();
  const get = (id) => list.find((f) => f.id === id);
  assert.match((await get('doc').read(fixture('doc'), { name: 'a.doc' })).html, /^<h1>Jaarverslag 2024<\/h1>/);
  assert.equal((await get('xls').read(fixture('xls'), { name: 'a.xls' })).tables[0].rows[1][0], 'Appel');
  assert.equal((await get('ppt').read(fixture('ppt'), { name: 'a.ppt' })).title, 'Pillar presentatie');
  assert.match((await get('rtf').read(fixture('rtf'), { name: 'a.rtf' })).html, /<h2>Onderdelen<\/h2>/);
  const rtf = await get('rtf').write({ html: '<p>H\u00e9</p>' }, { title: 't' });
  assert.match(rtf, /H\\u233\?/);
  const png = await win.PillarFmtImage.encodePng(1, 1, new Uint8Array([9, 9, 9, 255]), false);
  assert.equal((await get('image').read(png, { name: 'p.png' })).open, 'draw');
  assert.equal(await get('md').write({ html: '<h1>Kop</h1>' }, {}), '# Kop\n');
});
