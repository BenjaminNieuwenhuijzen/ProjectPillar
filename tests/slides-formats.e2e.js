/* Tests van PowerPoint- en OpenDocument-presentaties in de echte bureaublad-app: een .pptx en een .odp openen
   vanaf de opdrachtregel, vanuit Slides exporteren naar beide formaten en het geëxporteerde weer importeren.
   Uitvoeren met: node --test tests/slides-formats.e2e.js (op Linux zonder beeldscherm met xvfb-run -a ervoor) */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');
const PPTX = require('../js/fmt-pptx.js');
const ODP = require('../js/fmt-odp.js');
const { fixture, PIC_PNG, richDeck, sameDeck } = require('./slides-fixtures.js');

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
const answerOpen = (app, file) =>
  app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, file);
const pageOf = (win) => new URL(win.url()).pathname;
const docOf = (win) => win.evaluate(() => Pillar.store.get(new URLSearchParams(location.search).get('id')));
async function landed(win, type) {
  await until(() => pageOf(win) === '/' + type + '.html' && /[?&]id=/.test(win.url()), 'het venster toont ' + type + ' (nu: ' + win.url() + ')');
  await win.waitForLoadState('load');
  await win.waitForSelector('#stage .slide');
  return until(() => docOf(win), 'het document van ' + type + ' is bewaard');
}
/* De plek van een onderdeel op de dia die open staat, in de eenheden van de dia (960 of 720 breed). */
const placeOf = (win, id) => win.evaluate((elId) => {
  const slide = document.querySelector('#stage .slide').getBoundingClientRect();
  const node = document.querySelector('#stage [data-id="' + elId + '"]');
  if (!node) return null;
  const r = node.getBoundingClientRect();
  const k = 540 / slide.height;
  return [(r.left - slide.left) * k, (r.top - slide.top) * k, r.width * k, r.height * k].map((v) => Math.round(v));
}, id);

for (const [ext, name] of [['pptx', 'py.pptx'], ['odp', 'lo.odp']]) {
  test('een .' + ext + ' van de opdrachtregel opent als presentatie in Slides', async () => {
    const dir = tmp('open-' + ext);
    const file = path.join(dir, 'Jaarverslag 2026.' + ext);
    const bytes = fixture(name);
    fs.writeFileSync(file, bytes);
    const { app, win } = await launch(tmp('data'), [file]);
    const errors = watch(win);
    try {
      const doc = await landed(win, 'slides');
      assert.equal(doc.type, 'slides');
      assert.equal(doc.title, 'Jaarverslag 2026');
      assert.equal(doc.file, undefined, 'het vreemde bestand wordt niet aan het document gekoppeld');
      assert.equal(doc.data.slides.length, 3);
      /* Drie dia's in de strook, de derde als verborgen gemerkt; de titeldia staat op het werkvlak. */
      await until(async () => (await win.locator('#thumbs .thumb').count()) === 3, 'drie dia\u2019s in de strook');
      assert.equal(await win.locator('#thumbs .thumb.is-hidden').count(), 1);
      await until(async () => /Jaarverslag/.test(await win.locator('#stage .slide').innerText()), 'de titel staat op de dia');
      assert.match(await win.locator('#stage .slide').innerText(), /Cijfers en vooruitblik/);
      assert.equal(await win.inputValue('#notes'), 'Welkom heten.');

      /* De tweede dia: opsomming, vorm, lijn, afbeelding en tabel, op hun plek. */
      await win.locator('#thumbs .thumb').nth(1).click();
      await until(async () => /Hoogtepunten/.test(await win.locator('#stage .slide').innerText()), 'dia 2 staat op het werkvlak');
      const text = await win.locator('#stage .slide').innerText();
      for (const part of ['Omzet groeide', 'Vooral in het noorden', 'Vet en rood', 'Vorm', 'Regio', 'Noord', '120']) assert.ok(text.includes(part), part + ' staat op de dia');
      assert.equal(await win.locator('#stage .slide li').count(), 3, 'drie punten in de opsomming');
      assert.equal(await win.locator('#stage .slide li li').count(), 1, 'waarvan één een niveau dieper');
      assert.equal(await win.locator('#stage .slide table.el-table td').count(), 4);
      const els = doc.data.slides[1].els;
      const image = els.find((e) => e.type === 'image');
      assert.equal(image.src, 'data:image/png;base64,' + PIC_PNG);
      assert.deepEqual(await placeOf(win, image.id), [576, 252, 144, 72], 'de afbeelding staat op 8 × 3,5 inch en is 2 × 1 inch groot');
      assert.deepEqual(await placeOf(win, els.find((e) => e.type === 'table').id), [576, 360, 288, 72]);
      /* De afbeelding is echt geladen (40 × 20 punten). */
      const loaded = await win.evaluate((id) => {
        const img = document.querySelector('#stage [data-id="' + id + '"] img');
        return img ? [img.naturalWidth, img.naturalHeight] : null;
      }, image.id);
      assert.deepEqual(loaded, [40, 20]);

      /* De derde dia: de grafiek is getekend. */
      await win.locator('#thumbs .thumb').nth(2).click();
      await until(async () => (await win.locator('#stage .slide svg').count()) > 0 && /Omzet/.test(await win.locator('#stage .slide').innerText()), 'de grafiek staat op dia 3');
      const chart = await win.locator('#stage .slide').innerText();
      for (const part of ['Q1', 'Q3', 'Noord', 'Zuid']) assert.ok(chart.includes(part), part + ' staat in de grafiek');

      assert.ok(Buffer.from(bytes).equals(fs.readFileSync(file)), 'het oorspronkelijke bestand is onaangetast');
      assert.deepEqual(errors, []);
    } finally {
      await app.close();
    }
  });
}

test('Slides exporteert naar .pptx en .odp, en die bestanden zijn weer in te lezen', async () => {
  const dir = tmp('export');
  const src = path.join(dir, 'Kwartaalcijfers.pillar');
  const deck = richDeck('marmer', '16:9');
  fs.writeFileSync(src, JSON.stringify({ pillar: 1, type: 'slides', title: 'Kwartaalcijfers', data: deck }));
  const { app, win } = await launch(tmp('data'), [src]);
  const errors = watch(win);
  try {
    await landed(win, 'slides');
    await until(async () => (await win.locator('#thumbs .thumb').count()) === 8, 'acht dia\u2019s in de strook');
    /* Een wijziging vlak voor het exporteren gaat mee. */
    await win.fill('#notes', 'Welkom heten en de agenda noemen.');

    /* PowerPoint: een eigen regel in het menu Bestand. */
    const pptx = path.join(dir, 'Kwartaalcijfers.pptx');
    await answerSave(app, pptx);
    await win.click('.ab-menu-btn >> text=Bestand');
    await win.click('.menu-item >> text=Exporteren als PowerPoint (.pptx)');
    await until(() => fs.existsSync(pptx) && fs.statSync(pptx).size > 5000, 'de export naar .pptx');

    /* OpenDocument: via het venster met alle bestandstypen. */
    const odp = path.join(dir, 'Kwartaalcijfers.odp');
    await answerSave(app, odp);
    await win.click('.ab-menu-btn >> text=Bestand');
    await win.click('.menu-item >> text=Exporteren als ander bestandstype…');
    await win.click('dialog[open] .fmt-item[data-id="odp"]');
    await win.click('dialog[open] .dlg-foot .btn.primary');
    await until(() => fs.existsSync(odp) && fs.statSync(odp).size > 5000, 'de export naar .odp');

    /* Wat Slides zelf van de presentatie bewaart (met de afbeeldingen zoals de app ze heeft). */
    const stored = (await docOf(win)).data;
    assert.equal(stored.slides[0].notes, 'Welkom heten en de agenda noemen.');

    const fromPptx = await PPTX.readPptx(new Uint8Array(fs.readFileSync(pptx)));
    assert.equal(fromPptx.slides[0].notes, 'Welkom heten en de agenda noemen.');
    sameDeck(stored, fromPptx);
    /* In de app krijgt een svg-tekening een png-kopie voor programma's die geen svg kennen. */
    const zip = await require('../js/zip.js').read(new Uint8Array(fs.readFileSync(pptx)));
    const media = zip.names.filter((n) => /^ppt\/media\//.test(n));
    assert.equal(media.filter((n) => /\.svg$/.test(n)).length, 1);
    const copy = await zip.bytes(media.filter((n) => /\.png$/.test(n)).pop());
    assert.ok(copy.length > 400, 'de png-kopie van de svg is een echte afbeelding (' + copy.length + ' bytes)');

    const fromOdp = await ODP.readOdp(new Uint8Array(fs.readFileSync(odp)));
    assert.equal(fromOdp.slides.length, 8);
    assert.equal(fromOdp.theme, 'marmer');
    assert.equal(fromOdp.slides[0].notes, 'Welkom heten en de agenda noemen.');
    assert.deepEqual(fromOdp.slides.map((s) => s.els.length), stored.slides.map((s) => s.els.length));
    assert.deepEqual(fromOdp.slides[2].els.map((e) => e.shape), stored.slides[2].els.map((e) => e.shape), 'alle vormen en lijnen');
    assert.deepEqual(fromOdp.slides[5].els.filter((e) => e.type === 'chart').map((e) => [e.kind, e.cats, e.series]), stored.slides[5].els.filter((e) => e.type === 'chart').map((e) => [e.kind, e.cats, e.series]));

    /* En de geëxporteerde bestanden openen weer in Slides, met dezelfde dia's op het scherm. */
    for (const file of [pptx, odp]) {
      await answerOpen(app, file);
      const before = win.url();
      await win.click('.ab-menu-btn >> text=Bestand');
      await win.click('.menu-item >> text=Importeren uit ander bestand…');
      await until(() => win.url() !== before && pageOf(win) === '/slides.html', 'een nieuw document na het importeren van ' + path.basename(file));
      const doc = await landed(win, 'slides');
      assert.equal(doc.title, 'Kwartaalcijfers');
      assert.equal(doc.data.slides.length, 8);
      await until(async () => (await win.locator('#thumbs .thumb').count()) === 8, 'acht dia\u2019s in de strook');
      await until(async () => /Jaarverslag 2026/.test(await win.locator('#stage .slide').innerText()), 'de titeldia staat op het werkvlak');
      await win.locator('#thumbs .thumb').nth(2).click();
      await until(async () => /Vormen/.test(await win.locator('#stage .slide').innerText()), 'de dia met vormen');
      assert.equal(await win.locator('#stage .slide .el').count(), 24, 'de titel, negentien vormen en vier lijnen (' + path.basename(file) + ')');
      await win.locator('#thumbs .thumb').nth(4).click();
      await until(async () => /Regio/.test(await win.locator('#stage .slide').innerText()), 'de dia met de tabellen');
      assert.equal(await win.locator('#stage .slide table.el-table').count(), 2);
    }
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
});
