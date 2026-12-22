/* Tests voor de hulpfuncties van de bureaublad-app (desktop/lib.js). */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const lib = require('../desktop/lib');

test('alleen de pagina\'s van Pillar worden geserveerd', () => {
  const root = path.resolve('/app');
  const file = (url) => {
    const asset = lib.resolveAsset(root, url);
    return asset && path.relative(root, asset.file).split(path.sep).join('/');
  };
  assert.equal(file('pillar://app/'), 'index.html');
  assert.equal(file('pillar://app/write.html?id=abc'), 'write.html');
  assert.equal(file('pillar://app/js/core.js'), 'js/core.js');
  assert.equal(file('pillar://app/img/favicon.svg'), 'img/favicon.svg');
  assert.equal(lib.resolveAsset(root, 'pillar://app/css/pillar.css').type, 'text/css; charset=utf-8');

  assert.equal(file('pillar://app/package.json'), null);
  assert.equal(file('pillar://app/desktop/main.js'), null);
  assert.equal(file('pillar://app/js/../desktop/main.js'), null);
  assert.equal(file('pillar://app/js/%2e%2e%2fdesktop%2fmain.js'), null);
  assert.equal(file('pillar://app/js/sub/core.js'), null);
  assert.equal(file('pillar://elders/index.html'), null);
  assert.equal(file('https://app/index.html'), null);
  assert.equal(file('geen adres'), null);
});

test('adressen buiten de app worden herkend', () => {
  assert.equal(lib.isAppUrl('pillar://app/sheets.html?id=1'), true);
  assert.equal(lib.isAppUrl('https://example.com/'), false);
  assert.equal(lib.isAppUrl('file:///C:/Windows/win.ini'), false);
  assert.equal(lib.isAppUrl('pillar://app.example.com/'), false);
});

test('de interne bibliotheek accepteert alleen sleutels van Pillar', () => {
  const dir = path.resolve('/lib');
  assert.equal(lib.kvFile(dir, 'pillar:index'), path.join(dir, 'index.json'));
  assert.equal(lib.kvFile(dir, 'pillar:doc:mxojehuslpz1st'), path.join(dir, 'doc-mxojehuslpz1st.json'));
  assert.equal(lib.kvFile(dir, 'pillar:sync:mxojehuslpz1st'), path.join(dir, 'sync-mxojehuslpz1st.json'));
  assert.equal(lib.kvFile(dir, 'pillar:doc:../../kwaad'), null);
  assert.equal(lib.kvFile(dir, 'pillar:doc:ABC123'), null);
  assert.equal(lib.kvFile(dir, 'iets:anders'), null);
  assert.equal(lib.kvFile(dir, null), null);
  assert.equal(lib.validId('mxojehuslpz1st'), true);
  assert.equal(lib.validId('../x'), false);
  assert.equal(lib.validId(42), false);
});

test('bestandsnamen worden veilig en krijgen de juiste extensie', () => {
  assert.equal(lib.cleanName('Brief aan: gemeente/2026.pillar', 'pillar'), 'Brief aan gemeente 2026.pillar');
  assert.equal(lib.cleanName('Verslag', 'pdf'), 'Verslag.pdf');
  assert.equal(lib.cleanName('', 'pillar'), 'pillar.pillar');
  assert.equal(lib.cleanName('a\u0000b<c>|d', 'txt'), 'a b c d.txt');
  assert.equal(lib.withExt('C:\\Docs\\Brief', 'pillar'), 'C:\\Docs\\Brief.pillar');
  assert.equal(lib.withExt('/docs/Brief.PILLAR', 'pillar'), '/docs/Brief.PILLAR');
  assert.equal(lib.withExt('/docs/Brief.v2', 'pillar'), '/docs/Brief.v2.pillar');
  assert.deepEqual(lib.filterFor('csv'), { name: 'CSV-bestand', extensions: ['csv'] });
  assert.deepEqual(lib.filterFor('xyz'), { name: 'XYZ-bestand', extensions: ['xyz'] });
});

test('bestanden worden uit de opdrachtregel gehaald', () => {
  const cwd = path.resolve('/werk');
  const exists = (f) => !f.includes('weg');
  const argv = ['Pillar.exe', '--no-sandbox', 'Brief.pillar', 'notities.txt', path.resolve('/elders/Plan.PILLAR'), 'weg.pillar', 'Brief.pillar', '.', 'map', 'app.asar', 'main.js', '--app=write', ''];
  assert.deepEqual(lib.fileArgs(argv, cwd, exists), [path.join(cwd, 'Brief.pillar'), path.join(cwd, 'notities.txt'), path.resolve('/elders/Plan.PILLAR')]);
  assert.deepEqual(lib.fileArgs(['Pillar.exe', 'Verslag.docx', 'Cijfers.xlsx'], cwd, exists), [path.join(cwd, 'Verslag.docx'), path.join(cwd, 'Cijfers.xlsx')]);
  assert.deepEqual(lib.fileArgs(['Pillar.exe'], cwd, exists), []);
  assert.deepEqual(lib.fileArgs(undefined, cwd, exists), []);
});

test('de app uit de snelkoppeling wordt herkend', () => {
  assert.equal(lib.appArg(['Pillar.exe', '--app=write']), 'write');
  assert.equal(lib.appArg(['Pillar.exe', '--no-sandbox', '--app=mail', 'x.pillar']), 'mail');
  assert.equal(lib.appArg(['Pillar.exe', '--app=onbekend']), null);
  assert.equal(lib.appArg(['Pillar.exe', '--app=constructor']), null);
  assert.equal(lib.appArg(['--app=write']), null, 'het eerste argument is het programma zelf');
  assert.equal(lib.appArg(undefined), null);
  assert.equal(lib.appOfPage('/write.html'), 'write');
  assert.equal(lib.appOfPage('/index.html'), null);
  assert.equal(lib.appOfPage('/js/write.js'), null);
});

test('het Openen-venster biedt alle ondersteunde bestanden aan', () => {
  const filters = lib.openFilters();
  assert.equal(filters[0].name, 'Alle ondersteunde bestanden');
  for (const ext of ['pillar', 'docx', 'xlsx', 'pptx', 'odt', 'csv', 'txt', 'md', 'rtf', 'doc', 'xls', 'ppt']) assert.ok(filters[0].extensions.includes(ext), ext);
  assert.deepEqual(filters[filters.length - 1], { name: 'Alle bestanden', extensions: ['*'] });
  assert.equal(lib.filterFor('docx').name, 'Word-document');
});

test('schijffouten krijgen een uitleg in gewone taal', () => {
  assert.match(lib.explain({ code: 'EBUSY' }), /in gebruik/);
  assert.match(lib.explain({ code: 'ENOSPC' }), /vol/);
  assert.equal(lib.explain(new Error('iets anders')), 'iets anders');
  assert.equal(lib.explain(null), 'onbekende fout');
});

test('alleen de sprekersweergave van Slides mag een eigen venster openen', () => {
  assert.equal(lib.isPresenterUrl('pillar://app/slides.html?presenter=abc123xyz'), true);
  assert.equal(lib.isPresenterUrl('pillar://app/slides.html?presenter=../x'), false);
  assert.equal(lib.isPresenterUrl('pillar://app/slides.html'), false);
  assert.equal(lib.isPresenterUrl('pillar://app/write.html?presenter=abc123xyz'), false);
  assert.equal(lib.isPresenterUrl('https://voorbeeld.nl/slides.html?presenter=abc123xyz'), false);
});
