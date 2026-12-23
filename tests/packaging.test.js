/* Bewaakt dat de onderdelen van het pakket bij elkaar blijven passen: de installer, de Windows-app,
   de pictogrammen en de lijst met omzetters. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const lib = require('../desktop/lib.js');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

test('de installer maakt voor elke app een snelkoppeling en ruimt die weer op', () => {
  const nsh = read('build/installer.nsh');
  for (const type of Object.keys(lib.APPS)) {
    assert.ok(nsh.includes('!insertmacro pillarShortcut "' + type + '" "' + lib.APPS[type] + '"'), 'snelkoppeling voor ' + type);
    assert.ok(nsh.includes('!insertmacro pillarUnShortcut "' + lib.APPS[type] + '"'), 'opruimen van ' + type);
  }
});

test('de installer zet Pillar bij "Openen met" voor precies de bestanden die de app kan openen', () => {
  const nsh = read('build/installer.nsh');
  const inInstaller = [...nsh.matchAll(/!insertmacro \$\{ACTION\} "([a-z0-9]+)" "(\w+)"/g)].map((m) => m[1]).sort();
  const inApp = Object.values(lib.OPENABLE).flat().sort();
  assert.deepEqual(inInstaller, inApp);
  const ids = new Set([...nsh.matchAll(/!insertmacro \$\{ACTION\} "[a-z0-9]+" "(\w+)"/g)].map((m) => m[1]));
  for (const id of ids) {
    assert.ok(nsh.includes('!insertmacro pillarProgId "' + id + '"'), 'bestandssoort Pillar.' + id + ' wordt aangemaakt');
    assert.ok(nsh.includes('DeleteRegKey SHELL_CONTEXT "Software\\Classes\\Pillar.' + id + '"'), 'bestandssoort Pillar.' + id + ' wordt opgeruimd');
  }
});

test('elke app heeft een pagina, een pictogram en een plek in de kern', () => {
  const core = read('js/core.js');
  for (const type of Object.keys(lib.APPS)) {
    assert.ok(fs.existsSync(path.join(ROOT, type + '.html')), type + '.html');
    assert.ok(fs.existsSync(path.join(ROOT, 'build', 'icons', type + '.ico')), type + '.ico');
    assert.match(core, new RegExp('\\b' + type + ": \\{ name: '" + lib.APPS[type] + "'"), type + ' in P.APPS');
  }
  for (const name of ['pillar', 'file']) assert.ok(fs.existsSync(path.join(ROOT, 'build', 'icons', name + '.ico')), name + '.ico');
});

test('elke omzetter uit de laadlijst bestaat en hoort bij de pagina\'s van de app', () => {
  const src = read('js/formats.js');
  const block = /const FILES = \[([\s\S]*?)\];/.exec(src)[1];
  const files = [...block.matchAll(/'(js\/[\w.-]+\.js)'/g)].map((m) => m[1]);
  assert.ok(files.length > 10);
  for (const f of files) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), f + ' staat in FILES maar bestaat niet');
    assert.ok(lib.resolveAsset(ROOT, 'pillar://app/' + f), f + ' wordt door de app geserveerd');
  }
});

test('het pakket bevat wat de app nodig heeft', () => {
  const pkg = JSON.parse(read('package.json'));
  for (const pattern of ['*.html', 'css/**', 'js/**', 'img/**', 'desktop/**']) assert.ok(pkg.build.files.includes(pattern), pattern);
  assert.equal(pkg.build.nsis.include, 'build/installer.nsh');
  assert.ok(pkg.build.extraResources.some((r) => r.from === 'build/icons' && r.to === 'icons'));
  assert.equal(pkg.build.fileAssociations[0].ext, 'pillar');
  assert.ok(fs.existsSync(path.join(ROOT, pkg.build.fileAssociations[0].icon)));
});
