/* Tests van Pillar Slides in de bureaublad-app: tabellen, grafieken en vormen, overgangen en animaties
   in de presentatie, de sprekersweergave, de diasorteerder, schikken en bijsnijden, en oude bestanden.
   Uitvoeren met: xvfb-run -a node --test tests/slides.e2e.js */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = process.env.PILLAR_APP ? path.resolve(process.env.PILLAR_APP) : path.join(__dirname, '..');
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), 'pillar-' + name + '-'));
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

/* Start de app, eventueel met een presentatie die als .pillar-bestand wordt geopend. */
async function launch(data, title) {
  const args = [];
  let file = null;
  if (data) {
    file = path.join(tmp('docs'), (title || 'Test') + '.pillar');
    fs.writeFileSync(file, JSON.stringify({ pillar: 1, type: 'slides', title: title || 'Test', data }));
    args.push(file);
  }
  const app = await electron.launch({
    executablePath: require('electron'),
    args: [ROOT, ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...args],
    env: { ...process.env, PILLAR_USER_DATA: tmp('data') },
  });
  const win = await app.firstWindow();
  const errors = [];
  win.on('pageerror', (e) => errors.push(e.message));
  await win.waitForLoadState('load');
  if (!data) await win.click('.pillar[data-type="slides"] a.btn');
  await win.waitForSelector('#stage .slide');
  return { app, win, file, errors };
}
const answerSave = (app, file) =>
  app.evaluate(({ dialog }, f) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: f });
  }, file);

async function until(check, what) {
  const end = Date.now() + 8000;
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
  assert.fail('Niet gebeurd binnen 8 seconden: ' + what + (last instanceof Error ? ' (' + last.message + ')' : ''));
}
/* De opgeslagen inhoud van de presentatie die open staat. */
const stored = (win) => win.evaluate(() => Pillar.store.get(new URLSearchParams(location.search).get('id')).data);
const slideOf = async (win, i) => (await stored(win)).slides[i];
const elOf = async (win, i, id) => (await slideOf(win, i)).els.find((e) => e.id === id);
const menu = async (win, name, item) => {
  await win.click('.ab-menu-btn:has-text("' + name + '")');
  await win.click('.menu-item:has-text("' + item + '")');
};
const row = (label) => '.sd-row:has(.sd-label:text-is("' + label + '"))';

const T = (id, html, o) => ({ id, type: 'text', x: 60, y: 40, w: 600, h: 60, fs: 24, html, ...o });
const S = (id, o) => ({ id, type: 'shape', shape: 'rect', x: 100, y: 200, w: 100, h: 80, ...o });

test('tabel, grafiek, vorm met tekst en lijn maken, opslaan als bestand en weer openen', async () => {
  const file = path.join(tmp('docs'), 'Kwartaal.pillar');
  let { app, win, errors } = await launch();
  try {
    /* Tabel van 2 × 3 uit de rasterkiezer; typen met Tab, na de laatste cel komt er een rij bij. */
    await win.click('#btn-table');
    await win.click('.tbl-pick button[data-r="1"][data-c="2"]');
    await win.dblclick('.stage .el.table td[data-r="0"][data-c="0"]');
    for (const text of ['Naam', 'Aantal', 'Prijs', 'Appels', '12', '0,40']) {
      await win.keyboard.type(text);
      await win.keyboard.press('Tab');
    }
    await win.keyboard.type('Peren');
    await win.keyboard.press('Escape');
    let table = await until(async () => {
      const t = (await slideOf(win, 0)).els.find((e) => e.type === 'table');
      return t && t.cells.length === 3 && t.cells[2][0].html === 'Peren' && t;
    }, 'tabel met drie rijen opgeslagen');
    assert.deepEqual(table.cells[0].map((c) => c.html), ['Naam', 'Aantal', 'Prijs']);
    assert.deepEqual(table.cells[1].map((c) => c.html), ['Appels', '12', '0,40']);
    assert.equal(table.head, true);

    /* Kolom verwijderen en een rij toevoegen vanuit het paneel Opmaak. */
    await win.click('.stage .el.table td[data-r="0"][data-c="2"]');
    await win.click('#btn-panel-format');
    await win.click('.sd-btn:has-text("Kolom verwijderen")');
    await win.click('.sd-btn:has-text("+ Rij eronder")');
    await win.uncheck('.sd-check:has-text("Gestreepte rijen") input');
    table = await until(async () => {
      const t = (await slideOf(win, 0)).els.find((e) => e.type === 'table');
      return t.cw.length === 2 && t.cells.length === 4 && t.band === false && t;
    }, 'kolom verwijderd, rij toegevoegd');
    assert.deepEqual(table.cells[0].map((c) => c.html), ['Naam', 'Aantal']);
    assert.equal(await win.locator('.stage .el.table tr').count(), 4);

    /* Grafiek: gegevens aanpassen in het raster. */
    await win.click('#btn-chart');
    await win.click('.menu-item:has-text("Kolommen")');
    await win.dblclick('.stage .el.chart');
    await win.fill('dialog[open] input[placeholder="Titel van de grafiek"]', 'Omzet per kwartaal');
    await win.fill('dialog[open] input[data-k="val"][data-i="0"][data-j="0"]', '50,5');
    await win.fill('dialog[open] input[data-k="name"][data-j="1"]', 'Vorig jaar');
    await win.click('dialog[open] button:has-text("+ Rij")');
    await win.fill('dialog[open] input[data-k="cat"][data-i="4"]', 'Totaal');
    await win.selectOption('dialog[open] select', 'line');
    await win.click('dialog[open] button:has-text("Toepassen")');
    const chart = await until(async () => {
      const c = (await slideOf(win, 0)).els.find((e) => e.type === 'chart');
      return c && c.title === 'Omzet per kwartaal' && c;
    }, 'grafiek opgeslagen');
    assert.equal(chart.kind, 'line');
    assert.equal(chart.series[0].values[0], 50.5);
    assert.equal(chart.series[1].name, 'Vorig jaar');
    assert.deepEqual(chart.cats, ['Q1', 'Q2', 'Q3', 'Q4', 'Totaal']);
    assert.match(await win.innerHTML('.stage .el.chart'), /Omzet per kwartaal/);
    assert.ok((await win.locator('.stage .el.chart svg polyline, .stage .el.chart svg path').count()) > 0);

    /* Tekstballon met tekst, en een lijn met pijlpunt. */
    await win.click('#btn-shape');
    await win.click('.shape-card[title="Tekstballon"]');
    await win.keyboard.type('Let op!');
    await win.keyboard.press('Escape');
    await win.click('#btn-shape');
    await win.click('.shape-card[title="Lijn met pijlpunt"]');
    await win.selectOption(row('Pijlpunten') + ' select', 'both');
    await win.selectOption(row('Stijl') + ' select', 'dash');
    const els = await until(async () => {
      const list = (await slideOf(win, 0)).els;
      const line = list.find((e) => e.shape === 'line');
      return line && line.heads === 'both' && line.dash === 'dash' && list;
    }, 'vormen opgeslagen');
    assert.equal(els.find((e) => e.shape === 'callout').html, 'Let op!');
    assert.equal(await win.locator('.stage .el.line svg polygon').count(), 2);

    await answerSave(app, file);
    await win.keyboard.press('Control+s');
    await until(() => fs.existsSync(file) && read(file).data.slides[0].els.length >= 5, 'presentatie als bestand opgeslagen');
    assert.equal(read(file).type, 'slides');
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }

  /* Het bestand opent in een nieuwe sessie met alles erop en eraan. */
  const saved = read(file);
  ({ app, win, errors } = await launch(saved.data, 'Kwartaal'));
  try {
    assert.equal(await win.locator('.stage .el.table tr').count(), 4);
    assert.match(await win.textContent('.stage .el.table'), /Appels/);
    assert.match(await win.innerHTML('.stage .el.chart'), /Totaal/);
    assert.match(await win.textContent('.stage .el.shape .el-text >> nth=0'), /Let op!/);
    assert.equal(await win.locator('#thumbs .thumb .el.table').count(), 1);
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
});

test('presenteren: animaties vooruit en terug, overgang, verborgen dia, zwart scherm en laser', async () => {
  const anim = (id, el, kind, fx, start, extra) => ({ id, el, kind, fx, start, delay: 0, dur: 0.2, ...extra });
  const { app, win, errors } = await launch({
    theme: 'krijt',
    slides: [
      {
        id: 's1', bg: null, notes: 'Begin rustig.\nNoem de cijfers.', layout: 'content',
        els: [T('t1', 'Eerste dia', { role: 'title' }), T('a', 'Punt A', { y: 140 }), T('b', 'Punt B', { y: 220 }), S('c', { y: 320 })],
        anims: [anim('n1', 'a', 'in', 'fade', 'click'), anim('n2', 'b', 'in', 'fly', 'with', { dir: 'left' }), anim('n3', 'c', 'out', 'appear', 'click')],
      },
      { id: 's2', bg: null, notes: '', hidden: true, els: [T('t2', 'Verborgen dia', { role: 'title' })] },
      { id: 's3', bg: null, notes: 'Slot.', trans: { type: 'push', dur: 0.3, dir: 'left' }, els: [T('t3', 'Laatste dia', { role: 'title' })] },
    ],
  });
  const shown = (id) => win.evaluate((i) => {
    const n = document.querySelector('#present .present-view .el[data-id="' + i + '"]');
    return n ? n.style.visibility !== 'hidden' : null;
  }, id);
  const state = async () => [await shown('a'), await shown('b'), await shown('c')].join(',');
  const count = () => win.textContent('.present-count');
  const settle = () => win.waitForTimeout(450); // langer dan de langste animatie in deze test
  try {
    assert.equal(await win.locator('#thumbs .thumb.is-hidden').count(), 1);
    await win.keyboard.press('F5');
    await win.waitForSelector('#present:not([hidden]) .present-view .slide');
    assert.equal(await count(), '1 / 2', 'de verborgen dia telt niet mee');
    assert.equal(await state(), 'false,false,true', 'ingangen beginnen verborgen');

    await win.keyboard.press('ArrowRight');
    await until(async () => (await state()) === 'true,true,true', 'eerste klik toont A en B samen');
    await settle();
    await win.keyboard.press('ArrowRight');
    await until(async () => (await state()) === 'true,true,false', 'tweede klik laat de vorm verdwijnen');
    await settle();

    /* Terug draait de stappen één voor één terug. */
    await win.keyboard.press('ArrowLeft');
    assert.equal(await state(), 'true,true,true');
    await win.keyboard.press('ArrowLeft');
    assert.equal(await state(), 'false,false,true');
    await win.keyboard.press('ArrowLeft');
    assert.equal(await count(), '1 / 2', 'vóór het begin gebeurt er niets');

    /* Een klik tijdens een lopende animatie rondt die af in plaats van de volgende te starten. */
    await win.keyboard.press('ArrowRight');
    await win.keyboard.press('ArrowRight');
    assert.equal(await state(), 'true,true,true');
    await win.keyboard.press('ArrowRight');
    await until(async () => (await state()) === 'true,true,false', 'derde druk speelt de tweede stap');
    await settle();

    /* Volgende dia komt met een overgang; daarna staat er weer één dia. */
    await win.keyboard.press('ArrowRight');
    assert.equal(await count(), '2 / 2');
    await until(async () => (await win.locator('#present .present-view .slide').count()) === 1, 'overgang afgerond');
    assert.match(await win.textContent('#present .present-view'), /Laatste dia/);

    /* Terug naar de vorige dia toont die zoals hij was na alle animaties. */
    await win.keyboard.press('ArrowLeft');
    assert.equal(await count(), '1 / 2');
    assert.equal(await state(), 'true,true,false');

    /* Zwart en wit scherm; de volgende toets haalt het scherm weer weg zonder door te bladeren. */
    await win.keyboard.press('b');
    assert.equal(await win.isVisible('.present-blank'), true);
    await win.keyboard.press('ArrowRight');
    assert.equal(await win.isVisible('.present-blank'), false);
    assert.equal(await count(), '1 / 2');
    await win.keyboard.press('w');
    assert.equal(await win.evaluate(() => document.querySelector('.present-blank').style.background), 'rgb(255, 255, 255)');
    await win.keyboard.press('w');
    assert.equal(await win.isVisible('.present-blank'), false);

    await win.keyboard.press('l');
    await win.mouse.move(300, 200);
    assert.equal(await win.isVisible('.laser-dot'), true);
    assert.equal(await win.evaluate(() => document.querySelector('.laser-dot').style.left), '300px');
    await win.keyboard.press('l');
    assert.equal(await win.isVisible('.laser-dot'), false);

    /* Tot het einde en eruit; de editor staat daarna op de laatst getoonde dia. */
    await win.keyboard.press('End');
    assert.equal(await count(), '2 / 2');
    await win.keyboard.press('ArrowRight');
    assert.match(await win.textContent('#present .present-end'), /Einde van de presentatie/);
    await win.keyboard.press('ArrowRight');
    await until(async () => !(await win.isVisible('#present')), 'presentatie gesloten');
    assert.equal(await win.getAttribute('#thumbs .thumb.on', 'aria-label'), 'Dia 3');
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
});

test('sprekersweergave: huidige en volgende dia, notities, klok en verstreken tijd', async () => {
  const { app, win, errors } = await launch({
    theme: 'marmer',
    slides: [
      {
        id: 's1', bg: null, notes: 'Welkom iedereen.', els: [T('t1', 'Opening', { role: 'title' }), T('a', 'Later zichtbaar', { y: 160 })],
        anims: [{ id: 'n1', el: 'a', kind: 'in', fx: 'appear', start: 'click', delay: 0, dur: 0.5 }],
      },
      { id: 's2', bg: null, notes: '', els: [T('t2', 'Tweede dia', { role: 'title' })] },
    ],
  });
  try {
    await menu(win, 'Presenteren', 'Met sprekersweergave');
    /* Met één scherm opent de bureaublad-app geen tweede venster; de sprekersweergave staat dan naast de dia. */
    await win.waitForSelector('#present.speaker .speaker-side');
    assert.equal(await win.textContent('.sp-where'), 'Dia 1 van 2 · stap 0 van 1');
    assert.equal(await win.textContent('.sp-notes'), 'Welkom iedereen.');
    assert.match(await win.textContent('.sp-clock'), /^\d\d:\d\d:\d\d$/);
    assert.match(await win.textContent('.sp-elapsed'), /^\d\d:\d\d$/);
    assert.match((await win.textContent('.speaker-side')).toLowerCase(), /volgende: animatie op deze dia/);
    assert.match(await win.textContent('.sp-next-frame'), /Later zichtbaar/);

    await win.click('.sp-nav button[title^="Volgende"]');
    assert.equal(await win.textContent('.sp-where'), 'Dia 1 van 2 · stap 1 van 1');
    assert.match(await win.textContent('.sp-next-frame'), /Tweede dia/, 'nu is de volgende dia aan de beurt');
    await win.keyboard.press('ArrowRight');
    assert.equal(await win.textContent('.sp-where'), 'Dia 2 van 2');
    assert.match(await win.textContent('.sp-notes'), /Geen notities/);
    assert.match(await win.textContent('.sp-next-frame'), /Einde van de presentatie/);

    /* De tijd loopt, kan gepauzeerd en op nul gezet worden. */
    await until(async () => (await win.textContent('.sp-elapsed')) !== '00:00', 'de verstreken tijd loopt');
    await win.click('.sp-timer button[title^="Tijd pauzeren"]');
    assert.equal(await win.locator('.sp-elapsed.paused').count(), 1);
    await win.click('.sp-timer button[title="Tijd op nul zetten"]');
    assert.equal(await win.textContent('.sp-elapsed'), '00:00');

    /* S zet de sprekersweergave uit en weer aan. */
    await win.keyboard.press('s');
    assert.equal(await win.locator('.speaker-side').count(), 0);
    await win.keyboard.press('s');
    assert.equal(await win.locator('.speaker-side').count(), 1);
    await win.click('.sp-nav button:has-text("Presentatie beëindigen")');
    await until(async () => !(await win.isVisible('#present')), 'presentatie gesloten');
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
});

test('sprekersweergave in een eigen venster bij een tweede scherm', async () => {
  const { app, win, errors } = await launch({
    theme: 'marmer',
    slides: [
      { id: 's1', bg: null, notes: 'Welkom iedereen.', els: [T('t1', 'Opening', { role: 'title' })] },
      { id: 's2', bg: null, notes: 'Bedankt.', els: [T('t2', 'Tweede dia', { role: 'title' })] },
    ],
  });
  try {
    /* Doe alsof er een tweede scherm is aangesloten. */
    await win.evaluate(() => Object.defineProperty(window.screen, 'isExtended', { configurable: true, get: () => true }));
    const [side] = await Promise.all([app.waitForEvent('window'), menu(win, 'Presenteren', 'Met sprekersweergave')]);
    await side.waitForLoadState('load');
    assert.match(side.url(), /slides\.html\?presenter=/);
    await until(async () => (await side.textContent('.sp-where')) === 'Dia 1 van 2', 'de sprekersweergave volgt de presentatie');
    assert.equal(await side.textContent('.sp-notes'), 'Welkom iedereen.');
    assert.match(await side.textContent('.pw-stage'), /Opening/);
    assert.equal(await win.locator('.speaker-side').count(), 0, 'in het presentatievenster staat geen zijpaneel');

    /* Bedienen kan vanuit beide vensters. */
    await side.click('.sp-nav button[title^="Volgende"]');
    await until(async () => (await side.textContent('.sp-where')) === 'Dia 2 van 2', 'volgende dia vanuit de sprekersweergave');
    assert.match(await win.textContent('#present'), /Tweede dia/);
    assert.equal(await side.textContent('.sp-notes'), 'Bedankt.');
    await win.keyboard.press('ArrowLeft');
    await until(async () => (await side.textContent('.sp-where')) === 'Dia 1 van 2', 'vorige dia vanuit de presentatie');

    /* Het venster kan nergens anders heen en sluit met de presentatie. */
    await side.evaluate(() => { location.href = 'https://voorbeeld.invalid/'; }).catch(() => {});
    await side.waitForTimeout(300);
    assert.match(side.url(), /slides\.html\?presenter=/);
    const closed = side.waitForEvent('close');
    await win.keyboard.press('Escape');
    await closed;
    await until(async () => !(await win.isVisible('#present')), 'presentatie gesloten');
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
});

test('overgang en animaties instellen in het zijpaneel', async () => {
  const { app, win, errors } = await launch({
    theme: 'marmer',
    slides: [
      { id: 's1', bg: null, notes: '', els: [T('t1', 'Een', { role: 'title' }), S('v')] },
      { id: 's2', bg: null, notes: '', els: [T('t2', 'Twee', { role: 'title' })] },
    ],
  });
  try {
    await win.click('#btn-panel-slide');
    await win.selectOption(row('Effect') + ' select', 'wipe');
    await win.selectOption(row('Richting') + ' select', 'up');
    await win.fill(row('Duur (s)') + ' input', '1.5');
    await win.keyboard.press('Tab');
    await until(async () => JSON.stringify((await slideOf(win, 0)).trans) === JSON.stringify({ type: 'wipe', dur: 1.5, dir: 'up' }), 'overgang opgeslagen');
    assert.equal((await slideOf(win, 1)).trans, undefined);
    /* Het voorbeeld speelt op het werkvlak en ruimt zichzelf op. */
    await win.click('.sd-btn:has-text("Voorbeeld")');
    await win.waitForSelector('.stage-preview');
    await until(async () => (await win.locator('.stage-preview').count()) === 0, 'voorbeeld afgelopen');
    await win.click('.sd-btn:has-text("Toepassen op alle dia")');
    await until(async () => (await slideOf(win, 1)).trans && (await slideOf(win, 1)).trans.type === 'wipe', 'overgang op alle dia’s');
    assert.equal(await win.locator('#thumbs .thumb .mark').count(), 2);

    /* Animaties: toevoegen, instellen, volgorde wijzigen, verwijderen. */
    await win.click('.sd-tab:has-text("Animaties")');
    await win.click('.stage .el[data-id="v"]');
    await win.click('.sd-btn:has-text("Animatie toevoegen")');
    await win.click('.menu-item:has-text("Invliegen")');
    await win.selectOption(row('Richting') + ' select', 'bottom');
    await win.selectOption(row('Start') + ' select', 'after');
    await win.fill(row('Vertraging (s)') + ' input', '0.3');
    await win.keyboard.press('Tab');
    await win.click('.stage .el[data-id="t1"]');
    await win.click('.sd-btn:has-text("Animatie toevoegen")');
    await win.click('.menu-item:has-text("Verdwijnen")');
    let anims = await until(async () => {
      const a = (await slideOf(win, 0)).anims;
      return a && a.length === 2 && a[0].delay === 0.3 && a;
    }, 'twee animaties opgeslagen');
    assert.deepEqual({ ...anims[0], id: 0 }, { id: 0, el: 'v', kind: 'in', fx: 'fly', start: 'after', delay: 0.3, dur: 0.5, dir: 'bottom' });
    assert.deepEqual({ ...anims[1], id: 0 }, { id: 0, el: 't1', kind: 'out', fx: 'appear', start: 'click', delay: 0, dur: 0.5 });
    assert.equal(await win.locator('.overlay .anim-tag').count(), 2, 'volgnummers op de dia');
    assert.deepEqual(await win.locator('.anim-item .anim-what b').allTextContents(), ['Rechthoek', 'Een']);

    await win.click('.anim-item.open .sd-btn:has-text("Eerder")');
    anims = await until(async () => {
      const a = (await slideOf(win, 0)).anims;
      return a[0].el === 't1' && a;
    }, 'volgorde omgedraaid');
    assert.equal(anims[1].el, 'v');
    await win.click('.sd-btn:has-text("Voorbeeld afspelen")');
    await win.waitForSelector('.stage-preview');
    await until(async () => (await win.locator('.stage-preview').count()) === 0, 'voorbeeld van de animaties afgelopen');

    /* Een element verwijderen neemt zijn animatie mee. */
    await win.click('.stage .el[data-id="v"]');
    await win.keyboard.press('Delete');
    await until(async () => (await slideOf(win, 0)).anims.length === 1, 'animatie van het verwijderde element is weg');
    assert.equal(await win.locator('.anim-item.open').count(), 1, 'de gekozen animatie blijft uitgeklapt');
    await win.click('.anim-item.open .sd-btn:has-text("Verwijderen")');
    await until(async () => (await slideOf(win, 0)).anims === undefined, 'geen animaties meer');
    await win.keyboard.press('Control+z');
    await until(async () => ((await slideOf(win, 0)).anims || []).length === 1, 'ongedaan maken zet de animatie terug');
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
});

test('diasorteerder, dia verbergen, dianummers, voettekst en indelingen', async () => {
  const { app, win, errors } = await launch({
    theme: 'marmer',
    slides: [
      { id: 'sa', bg: null, notes: '', layout: 'title', els: [T('ta', 'Alfa', { role: 'title', ph: 'Klik om een titel toe te voegen' })] },
      { id: 'sb', bg: null, notes: '', layout: 'content', els: [T('tb', 'Bravo', { role: 'title', ph: 'Klik om een titel toe te voegen' }), T('bb', '<ul><li>Punt</li></ul>', { y: 140, h: 300, bullets: true, ph: 'Klik om tekst toe te voegen' })] },
      { id: 'sc', bg: null, notes: '', els: [T('tc', 'Charlie', { role: 'title' })] },
    ],
  });
  const order = async () => (await stored(win)).slides.map((s) => s.id).join(',');
  try {
    await win.click('#btn-sorter');
    await win.waitForSelector('#sorter:not([hidden]) .sorter-item');
    assert.deepEqual(await win.locator('.sorter-item .sorter-title').allTextContents(), ['Alfa', 'Bravo', 'Charlie']);
    assert.equal(await win.isVisible('#main'), false);

    /* Slepen: de derde dia vóór de eerste. */
    await win.locator('.sorter-item >> nth=2').dragTo(win.locator('.sorter-item >> nth=0'), { targetPosition: { x: 20, y: 60 } });
    await until(async () => (await order()) === 'sc,sa,sb', 'dia versleept naar voren');
    assert.deepEqual(await win.locator('.sorter-item .sorter-title').allTextContents(), ['Charlie', 'Alfa', 'Bravo']);

    /* Verbergen via het snelmenu, verplaatsen met het toetsenbord erbij. */
    await win.click('.sorter-item >> nth=2', { button: 'right' });
    await win.click('.menu-item:has-text("Dia verbergen")');
    await until(async () => (await stored(win)).slides[2].hidden === true, 'dia verborgen');
    assert.equal(await win.locator('.sorter-item.is-hidden').count(), 1);
    await win.click('.sorter-item >> nth=2', { button: 'right' });
    await win.click('.menu-item:has-text("Dia weer tonen")');
    await until(async () => (await stored(win)).slides[2].hidden === undefined, 'dia weer zichtbaar');

    /* Dubbelklik opent de dia om te bewerken. */
    await win.dblclick('.sorter-item >> nth=1');
    await win.waitForSelector('#main:not([hidden]) #stage .slide');
    assert.equal(await win.getAttribute('#thumbs .thumb.on', 'aria-label'), 'Dia 2');
    assert.match(await win.textContent('#stage'), /Alfa/);

    /* Voettekst en dianummers op alle dia's, behalve op de titeldia. */
    await win.click('#btn-panel-slide');
    await win.fill(row('Voettekst') + ' input', 'Pillar BV');
    await win.keyboard.press('Tab');
    await win.check('.sd-check:has-text("Dianummers tonen") input');
    await until(async () => {
      const f = (await stored(win)).footer;
      return f && f.text === 'Pillar BV' && f.num === true && f.skipTitle === true;
    }, 'voettekst opgeslagen');
    assert.equal(await win.locator('#stage .slide-foot').count(), 0, 'niet op de titeldia');
    await win.click('#thumbs .thumb >> nth=2');
    assert.equal(await win.textContent('#stage .slide-foot'), 'Pillar BV3');
    assert.equal(await win.locator('#thumbs .slide-foot').count(), 2);
    await win.uncheck('.sd-check:has-text("Niet op titeldia") input');
    await until(async () => (await win.locator('#thumbs .slide-foot').count()) === 3, 'ook op de titeldia');

    /* Een andere indeling: titel en tekst verhuizen mee. */
    await win.selectOption(row('Indeling') + ' select', 'two');
    const s = await until(async () => {
      const x = (await stored(win)).slides[2];
      return x.layout === 'two' && x;
    }, 'indeling toegepast');
    assert.equal(s.els.length, 3);
    assert.equal(s.els[0].html, 'Bravo');
    assert.equal(s.els[1].html, '<ul><li>Punt</li></ul>');
    assert.equal(s.els[2].html, '');
    await win.click('#btn-new-slide');
    await win.click('.menu-item:has-text("Sectiekop")');
    await until(async () => (await stored(win)).slides.length === 4 && (await stored(win)).slides[3].layout === 'section', 'sectiedia toegevoegd');

    /* 4:3: de dia wordt 720 breed en de inhoud schuift mee. */
    await win.selectOption(row('Formaat') + ' select', '4:3');
    const d = await until(async () => {
      const x = await stored(win);
      return x.size === '4:3' && x;
    }, 'formaat opgeslagen');
    assert.ok(d.slides.every((sl) => sl.els.every((e) => e.x + e.w <= 720)), 'alles past binnen 720');
    const ratio = await win.evaluate(() => {
      const r = document.getElementById('stage').getBoundingClientRect();
      return r.width / r.height;
    });
    assert.ok(Math.abs(ratio - 4 / 3) < 0.01);
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
});

test('meerdere elementen: uitlijnen, verdelen, groeperen, draaien, doorzichtigheid, schaduw en bijsnijden', async () => {
  const { app, win, errors } = await launch({
    theme: 'marmer',
    slides: [{
      id: 's1', bg: null, notes: '',
      els: [
        S('a', { x: 100, y: 60, w: 80, h: 60 }), S('b', { x: 300, y: 120, w: 80, h: 60, shape: 'star' }), S('c', { x: 700, y: 90, w: 80, h: 60, shape: 'arrow' }),
        { id: 'img', type: 'image', src: PNG, x: 200, y: 300, w: 200, h: 100 },
        S('ln', { shape: 'line', x: 500, y: 400, w: 200, h: 0, sw: 3, heads: 'end' }),
      ],
    }],
  });
  const get = (id) => elOf(win, 0, id);
  const k = () => win.evaluate(() => document.getElementById('stage').getBoundingClientRect().width / 960);
  /* Sleept een greep van de selectie een aantal dia-eenheden. */
  const dragHandle = async (dir, dx, dy) => {
    const scale = await k();
    const box = await win.locator('.sel-box .handle[data-dir="' + dir + '"]').boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await win.mouse.move(x, y);
    await win.mouse.down();
    await win.mouse.move(x + (dx * scale) / 2, y + (dy * scale) / 2);
    await win.mouse.move(x + dx * scale, y + dy * scale);
    await win.mouse.up();
  };
  try {
    await win.click('#stage-wrap', { position: { x: 5, y: 5 } });
    await win.keyboard.press('Control+a');
    assert.equal(await win.locator('.overlay .sel-box').count(), 5);
    assert.equal(await win.locator('.overlay .handle').count(), 0, 'grepen alleen bij één element');

    /* Twee vormen links uitlijnen op elkaar. */
    await win.click('.stage .el[data-id="a"]');
    await win.click('.stage .el[data-id="b"]', { modifiers: ['Shift'] });
    assert.equal(await win.locator('.overlay .sel-box').count(), 2);
    await win.click('#btn-arrange');
    await win.click('.menu-item:has-text("Boven")');
    await until(async () => (await get('b')).y === 60, 'bovenkanten gelijk');

    /* Drie vormen horizontaal verdelen: de middelste komt precies tussen de buitenste. */
    await win.click('.stage .el[data-id="c"]', { modifiers: ['Shift'] });
    await menu(win, 'Schikken', 'Horizontaal verdelen');
    await until(async () => (await get('b')).x === 400, 'gelijk verdeeld');

    /* Groeperen: één klik pakt de hele groep, en die verplaatst als geheel. */
    await win.keyboard.press('Control+g');
    const g = await until(async () => (await get('a')).group, 'groep opgeslagen');
    assert.equal((await get('c')).group, g);
    await win.click('#stage-wrap', { position: { x: 5, y: 5 } });
    await win.click('.stage .el[data-id="b"]');
    assert.equal(await win.locator('.overlay .sel-box').count(), 3);
    await win.keyboard.press('Shift+ArrowDown');
    await until(async () => (await get('a')).y === 70 && (await get('c')).y === 100, 'groep verschoven');
    await win.keyboard.press('Control+Shift+g');
    await until(async () => (await get('a')).group === undefined, 'groep opgeheven');

    /* Eén element: draaien, doorzichtigheid en schaduw in het paneel Opmaak. */
    await win.click('#stage-wrap', { position: { x: 5, y: 5 } });
    await win.click('.stage .el[data-id="b"]');
    await win.click('#btn-panel-format');
    await win.fill(row('Draaiing (°)') + ' input', '30');
    await win.keyboard.press('Tab');
    await win.fill(row('Doorzichtigheid') + ' input', '40');
    await win.check('.sd-check:has-text("Schaduw") input');
    const b = await until(async () => {
      const e = await get('b');
      return e.rot === 30 && e.op === 0.6 && e.shadow === true && e;
    }, 'draaiing, doorzichtigheid en schaduw opgeslagen');
    assert.equal(b.shape, 'star');
    assert.equal(await win.evaluate(() => document.querySelector('.stage .el[data-id="b"]').style.rotate), '30deg');
    assert.equal(await win.locator('.stage .el[data-id="b"].shadow').count(), 1);
    /* Draaien met de greep: de greep van boven het midden naar rechts ervan slepen geeft een kwartslag.
       Het doel is berekend uit het midden van het element, zodat de venstergrootte er niet toe doet. */
    await win.click('.stage .el[data-id="a"]');
    const around = await win.locator('.stage .el[data-id="a"]').boundingBox();
    const grip = await win.locator('.sel-box .handle[data-dir="rot"]').boundingBox();
    const mid = { x: around.x + around.width / 2, y: around.y + around.height / 2 };
    await win.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await win.mouse.down();
    await win.mouse.move(mid.x + 60, mid.y - 60);
    await win.mouse.move(mid.x + 120, mid.y);
    await win.mouse.up();
    await until(async () => Math.abs(((await get('a')).rot || 0) - 90) <= 3, 'gedraaid met de greep');

    /* Bijsnijden: de rechterrand 50 naar binnen; het beeld zelf blijft even groot. */
    await win.click('.stage .el[data-id="img"]');
    await win.click('.sd-btn:has-text("Bijsnijden")');
    assert.equal(await win.locator('.stage .el.image.cropping .crop-ghost').count(), 1);
    await dragHandle('e', -50, 0);
    const img = await until(async () => {
      const e = await get('img');
      return e.crop && e;
    }, 'uitsnede opgeslagen');
    /* Slepen gaat in schermpixels; bij een verkleinde dia kan dat één dia-pixel schelen. */
    assert.ok(Math.abs(img.w - 150) <= 1, 'breedte na bijsnijden: ' + img.w);
    assert.ok(Math.abs(img.crop.r - 0.25) < 0.01 && img.crop.l === 0);
    await win.keyboard.press('Enter');
    assert.equal(await win.locator('.stage .el.image.cropping').count(), 0);
    await win.click('.sd-btn:has-text("Bijsnijden herstellen")');
    await until(async () => {
      const e = await get('img');
      return !e.crop && e.w === 200;
    }, 'uitsnede hersteld');

    /* Het eindpunt van een lijn verslepen. */
    await win.click('.stage .el[data-id="ln"] svg', { position: { x: 60, y: 0 }, force: true });
    assert.equal(await win.locator('.overlay .handle').count(), 2, 'een lijn heeft twee eindpunten');
    await dragHandle('p2', 0, 80);
    const ln = await until(async () => {
      const e = await get('ln');
      return Math.abs(e.h - 80) <= 2 && e;
    }, 'lijn loopt nu schuin');
    assert.ok(Math.abs(ln.w - 200) <= 2);
    assert.ok(Number.isInteger(ln.w) && Number.isInteger(ln.h));

    /* Kopiëren en plakken van meerdere elementen, en ongedaan maken. */
    await win.click('.stage .el[data-id="a"]');
    await win.click('.stage .el[data-id="b"]', { modifiers: ['Shift'] });
    await win.keyboard.press('Control+d');
    await until(async () => (await slideOf(win, 0)).els.length === 7, 'twee kopieën erbij');
    await win.keyboard.press('Control+z');
    await until(async () => (await slideOf(win, 0)).els.length === 5, 'kopieën weer weg');
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
});

test('een oud bestand zonder nieuwe velden opent; afdrukken, pdf en neutrale omzetting werken', async () => {
  const pdf = path.join(tmp('pdf'), 'Oud.pdf');
  const { app, win, errors } = await launch({
    theme: 'bestaat-niet',
    slides: [
      {
        id: 'o1', bg: '#223344', notes: 'Oude notitie',
        els: [
          { id: 't', type: 'text', x: 60, y: 36, w: 840, h: 84, html: 'Oude titel', fs: 38, role: 'title', va: 'middle' },
          { id: 'u', type: 'text', x: 60, y: 140, w: 840, h: 200, html: '<ul><li>Eerste</li><li>Tweede</li></ul>', fs: 23, bullets: true },
          { id: 'r', type: 'shape', shape: 'rect', x: 330, y: 400, w: 300, h: 4 },
          { id: 'st', type: 'shape', shape: 'star', x: 700, y: 300, w: 120, h: 120, fill: 'none', stroke: '#f2b84b', sw: 2 },
          { id: 'i', type: 'image', src: PNG, x: 60, y: 380, w: 100, h: 100 },
          { id: 'x', type: 'video', x: 0, y: 0, w: 10, h: 10 },
        ],
      },
      { id: 'o2', notes: '', hidden: true, els: [{ id: 't2', type: 'text', x: 60, y: 36, w: 840, h: 84, html: 'Verborgen', role: 'title' }] },
      { id: 'o3', els: [{ id: 't3', type: 'text', x: 60, y: 36, w: 840, h: 84, html: 'Slot', role: 'title' }] },
    ],
  }, 'Oud');
  try {
    assert.equal(await win.locator('#stage .slide > .el').count(), 5, 'onbekende elementen vallen weg, de rest blijft');
    assert.match(await win.textContent('#stage'), /Oude titel/);
    assert.equal(await win.inputValue('#notes'), 'Oude notitie');
    assert.equal(await win.locator('#thumbs .thumb').count(), 3);
    assert.equal(await win.evaluate(() => document.querySelector('#stage .slide').style.background), 'rgb(34, 51, 68)');

    /* Afdrukken: één pagina per dia, zonder de verborgen dia. */
    const pages = await win.evaluate(() => {
      window.dispatchEvent(new Event('beforeprint'));
      return [...document.querySelectorAll('#print-area .print-slide')].map((n) => n.textContent.trim().slice(0, 10));
    });
    assert.deepEqual(pages, ['Oude titel', 'Slot']);
    await app.evaluate(({ dialog }, f) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: f });
    }, pdf);
    await menu(win, 'Bestand', 'Exporteren als pdf');
    await until(() => fs.existsSync(pdf) && fs.statSync(pdf).size > 800, 'pdf geschreven');
    assert.equal(fs.readFileSync(pdf).subarray(0, 5).toString(), '%PDF-');

    /* Naar de neutrale tussenvorm en terug. */
    const out = await win.evaluate(() => {
      const d = Pillar.store.get(new URLSearchParams(location.search).get('id')).data;
      d.slides[2].els.push({ id: 'tb', type: 'table', x: 60, y: 140, w: 400, h: 90, head: true, cw: [0.5, 0.5], cells: [[{ html: 'Naam' }, { html: 'Aantal' }], [{ html: 'Peer' }, { html: '3' }]] });
      const neutral = Pillar.neutral.to('slides', d, 'Oud');
      const back = Pillar.neutral.from('slides', {
        title: 'Verslag',
        html: '<h1>Verslag</h1><h2>Inleiding</h2><p>Eerste alinea.</p><ul><li>Een</li><li>Twee</li><li>Drie</li></ul><h2>Cijfers</h2><table><tr><th>Maand</th><th>Omzet</th></tr><tr><td>jan</td><td>10</td></tr></table><h2>Beeld</h2><p>Kijk:</p><p><img src="' + d.slides[0].els[4].src + '" alt=""></p>',
        tables: [],
      });
      return { neutral, back };
    });
    assert.match(out.neutral.html, /<h2>Oude titel<\/h2>/);
    assert.match(out.neutral.html, /<li>Eerste<\/li>/);
    assert.match(out.neutral.html, /<img src="data:image\/png/);
    assert.match(out.neutral.html, /Notities: Oude notitie/);
    assert.match(out.neutral.html, /<h2>Slot<\/h2>[\s\S]*<table/);
    assert.equal(out.neutral.tables.length, 1);
    assert.deepEqual(out.neutral.tables[0].rows, [['Naam', 'Aantal'], ['Peer', 3]]);

    const titles = out.back.slides.map((s) => (s.els.find((e) => e.role === 'title') || {}).html);
    assert.deepEqual(titles, ['Verslag', 'Inleiding', 'Cijfers', 'Beeld']);
    assert.equal(out.back.slides[0].layout, 'title');
    assert.match(out.back.slides[1].els[1].html, /^<ul><li>Eerste alinea\.<\/li><li>Een<\/li>/);
    const tbl = out.back.slides[2].els.find((e) => e.type === 'table');
    assert.deepEqual(tbl.cells.map((r) => r.map((c) => c.html)), [['Maand', 'Omzet'], ['jan', '10']]);
    assert.equal(tbl.head, true);
    assert.equal(out.back.slides[3].els.filter((e) => e.type === 'image').length, 1);

    /* Het resultaat van de omzetting opent als gewone presentatie. */
    const ok = await win.evaluate((data) => {
      const doc = Pillar.store.create('slides', 'Uit document', data);
      return !!doc && Pillar.store.get(doc.id).data.slides.length;
    }, out.back);
    assert.equal(ok, 4);
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
});
