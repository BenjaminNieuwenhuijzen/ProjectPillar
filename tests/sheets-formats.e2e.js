/* Tests van Excel- en OpenDocument-spreadsheets in de echte bureaublad-app: een .xlsx en een .ods openen
   vanaf de opdrachtregel, en vanuit Sheets exporteren naar beide formaten.
   Uitvoeren met: node --test tests/sheets-formats.e2e.js (op Linux zonder beeldscherm met xvfb-run -a ervoor) */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');
const XL = require('../js/fmt-xlsx.js');
const ODS = require('../js/fmt-ods.js');
const { fixture, sampleBook } = require('./sheet-fixtures.js');

const EXE = process.env.PILLAR_EXE ? path.resolve(process.env.PILLAR_EXE) : null;
const ROOT = process.env.PILLAR_APP ? path.resolve(process.env.PILLAR_APP) : path.join(__dirname, '..');
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), 'pillar-' + name + '-'));

async function launch(userData, args) {
  const app = await electron.launch({
    executablePath: EXE || require('electron'),
    args: [...(EXE ? [] : [ROOT]), ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...(args || [])],
    env: { ...process.env, PILLAR_USER_DATA: userData },
  });
  const win = await app.firstWindow();
  await win.waitForLoadState('load');
  return { app, win };
}
function watch(win) {
  const errors = [];
  win.on('pageerror', (e) => errors.push('fout: ' + e.message));
  win.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text() + ' (' + (m.location().url || '') + ')');
  });
  return errors;
}
async function until(check, what, ms) {
  const end = Date.now() + (ms || 15000);
  let last;
  while (Date.now() < end) {
    try {
      last = await check();
      if (last) return last;
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail('Niet gebeurd binnen de tijd: ' + what + (last instanceof Error ? ' (' + last.message + ')' : ''));
}
const answerSave = (app, file) =>
  app.evaluate(({ dialog }, f) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: f });
  }, file);
const pageOf = (win) => new URL(win.url()).pathname;
const docOf = (win) => win.evaluate(() => Pillar.store.get(new URLSearchParams(location.search).get('id')));
async function landed(win, type) {
  await until(() => pageOf(win) === '/' + type + '.html' && /[?&]id=/.test(win.url()), 'het venster toont ' + type + ' (nu: ' + win.url() + ')');
  await win.waitForLoadState('load');
  return until(() => docOf(win), 'het document van ' + type + ' is bewaard');
}
/* De tekst van een cel zoals ze op het scherm staat (met een gewone spatie waar Sheets een harde zet). */
const onScreen = (win, addr) => win.evaluate((a) => {
  const m = /^([A-Z]+)(\d+)$/.exec(a);
  let c = 0;
  for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64;
  return document.querySelector('#grid tbody').rows[+m[2] - 1].cells[c].textContent.replace(/\u00a0/g, ' ');
}, addr);
const tabs = (win) => win.evaluate(() => window.PillarSheetsApp.book().sheets.map((s) => s.name));

/* Wat er van het voorbeeldbestand (in beide formaten) op het scherm moet staan. */
const SALES = {
  A1: 'Region', B2: '1.200,50', F2: '5.150,50', G2: '30,0%', B6: '€ 3.930,50', F6: '€ 17.150,75', G6: '100%',
  B8: '15-03-2024', C8: '15-03-2024 14:30', D8: '09:05:30', B9: '00123', D9: '#DEEL/0!', E9: '#N/B',
  B13: '2260', C13: 'both', D13: '171507,5', B14: '15', C14: '2', D14: '2024-03-15', A17: 'Merged block',
};

for (const [ext, name, charts] of [['xlsx', 'openpyxlXlsx', 1], ['ods', 'libreOds', 0]]) {
  test('een .' + ext + ' van de opdrachtregel opent in Sheets met de berekende waarden op het scherm', async () => {
    const dir = tmp('open-' + ext);
    const file = path.join(dir, 'Verkoop 2024.' + ext);
    const bytes = fixture(name);
    fs.writeFileSync(file, bytes);
    const { app, win } = await launch(tmp('data'), [file]);
    const errors = watch(win);
    try {
      const doc = await landed(win, 'sheets');
      assert.equal(doc.title, 'Verkoop 2024');
      assert.equal(doc.file, undefined, 'het vreemde bestand wordt niet aan het document gekoppeld');
      await win.waitForSelector('#grid tbody tr');
      assert.deepEqual(await tabs(win), ['Sales 2024', 'Lookup data', 'Hidden', 'Weird name']);
      for (const addr in SALES) assert.equal(await onScreen(win, addr), SALES[addr], addr);
      /* Opmaak en inrichting zijn te zien: de koprij is gekleurd en vet, het blok is samengevoegd. */
      const look = await win.evaluate(() => {
        const rows = document.querySelector('#grid tbody').rows;
        const a1 = getComputedStyle(rows[0].cells[1]);
        return { bg: a1.backgroundColor, color: a1.color, weight: a1.fontWeight, span: [rows[16].cells[1].colSpan, rows[16].cells[1].rowSpan] };
      });
      assert.deepEqual(look, { bg: 'rgb(68, 114, 196)', color: 'rgb(255, 255, 255)', weight: '700', span: [3, 2] });
      const sheet = await win.evaluate(() => JSON.parse(JSON.stringify(window.PillarSheetsApp.sheet())));
      assert.deepEqual(sheet.freeze, { rows: 1, cols: 1 });
      assert.equal(sheet.charts.length, charts);
      assert.equal(await win.locator('.chart').count(), charts);
      /* Een formule die naar een ander blad verwijst rekent mee als de bron verandert. */
      await win.fill('#namebox', 'B2');
      await win.press('#namebox', 'Enter');
      await win.keyboard.type('2200,5');
      await win.keyboard.press('Enter');
      await until(async () => (await onScreen(win, 'F2')) === '6.150,50', 'de som rekent opnieuw');
      assert.equal(await onScreen(win, 'B6'), '€ 4.930,50');
      assert.ok(Buffer.from(bytes).equals(fs.readFileSync(file)), 'het oorspronkelijke bestand is onaangetast');
      assert.deepEqual(errors, []);
    } finally {
      await app.close();
    }
  });
}

test('Sheets exporteert naar .xlsx en .ods, en die bestanden zijn weer in te lezen', async () => {
  const dir = tmp('export');
  const src = path.join(dir, 'Begroting.pillar');
  fs.writeFileSync(src, JSON.stringify({ pillar: 1, type: 'sheets', title: 'Begroting', data: sampleBook() }));
  const { app, win } = await launch(tmp('data'), [src]);
  const errors = watch(win);
  try {
    await landed(win, 'sheets');
    await win.waitForSelector('#grid tbody tr');
    assert.equal(await onScreen(win, 'E8'), '€ 10.460,50');
    /* Een wijziging vlak voor het exporteren gaat mee. */
    await win.fill('#namebox', 'B5');
    await win.press('#namebox', 'Enter');
    await win.keyboard.type('4200');
    await win.keyboard.press('Enter');
    await until(async () => (await onScreen(win, 'E8')) === '€ 11.460,50', 'het totaal rekent opnieuw');

    for (const [ext, label, mod] of [['xlsx', 'Exporteren als Excel (.xlsx)', XL], ['ods', 'Exporteren als OpenDocument (.ods)', ODS]]) {
      const out = path.join(dir, 'Begroting.' + ext);
      await answerSave(app, out);
      await win.click('.ab-menu-btn >> text=Bestand');
      await win.click('.menu-item >> text=' + label);
      await until(() => fs.existsSync(out) && fs.statSync(out).size > 1000, 'de export naar .' + ext);
      const { data, notes } = await mod.readBook(new Uint8Array(fs.readFileSync(out)));
      assert.deepEqual(notes, [], ext);
      assert.deepEqual(data.sheets.map((s) => s.name), ['Begroting', 'Lijsten'], ext);
      const cells = data.sheets[0].cells;
      assert.equal(cells.A1.v, 'Huishoudbegroting', ext);
      assert.deepEqual(cells.B5, { v: '4200', s: { fmt: 'currency' } }, ext);
      assert.equal(cells.E8.v, '=SUM(E5:E7)', ext);
      assert.equal(cells.F12.v, '=Lijsten!B2*2', ext);
      assert.deepEqual(data.sheets[0].freeze, { rows: 4, cols: 1 }, ext);
      assert.deepEqual(data.sheets[0].merges, [{ r: 14, c: 0, rs: 2, cs: 3 }], ext);
      assert.deepEqual(data.sheets[1].filter, { range: 'A1:C5', hide: { 2: ['Zwolle'] } }, ext);
      assert.equal(data.sheets[0].charts.length, ext === 'xlsx' ? 2 : 0, ext);
    }

    /* En het geëxporteerde bestand opent weer in Sheets, met dezelfde uitkomsten op het scherm. */
    for (const ext of ['xlsx', 'ods']) {
      await app.evaluate(({ dialog }, f) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
      }, path.join(dir, 'Begroting.' + ext));
      const before = win.url();
      await win.click('.ab-menu-btn >> text=Bestand');
      await win.click('.menu-item >> text=Importeren uit ander bestand…');
      await until(async () => win.url() !== before && (await docOf(win)).title === 'Begroting' && (await onScreen(win, 'E8')) === '€ 11.460,50', 'de geïmporteerde .' + ext + ' staat op het scherm');
      assert.deepEqual(await tabs(win), ['Begroting', 'Lijsten'], ext);
      assert.equal(await onScreen(win, 'F8'), 'veel', ext);
      assert.equal(await onScreen(win, 'B10'), '1,2%', ext);
      assert.equal(await onScreen(win, 'C11'), '14-04-2024', ext);
      assert.equal(await onScreen(win, 'E12'), 'Salaris & Toeslagen', ext);
      assert.equal(await onScreen(win, 'F12'), '24', ext);
    }
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
});
