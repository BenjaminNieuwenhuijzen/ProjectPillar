/* Tests van Pillar Forms in de bureaublad-app: een formulier bouwen, invullen, de antwoorden bekijken,
   opslaan en teruglezen, en delen als los invulbestand waarvan het antwoord weer wordt geïmporteerd.
   Uitvoeren met: xvfb-run -a node --test tests/forms.e2e.js */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');
const S = require('../js/survey.js');

const ROOT = process.env.PILLAR_APP ? path.resolve(process.env.PILLAR_APP) : path.join(__dirname, '..');
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), 'pillar-' + name + '-'));
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

async function launch(userData) {
  const app = await electron.launch({
    executablePath: require('electron'),
    args: [ROOT, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
    env: { ...process.env, PILLAR_USER_DATA: userData },
  });
  const win = await app.firstWindow();
  await win.waitForLoadState('load');
  return { app, win };
}
const answerSave = (app, file) =>
  app.evaluate(({ dialog }, f) => {
    dialog.showSaveDialog = async () => (f ? { canceled: false, filePath: f } : { canceled: true });
  }, file);
const answerOpen = (app, file) =>
  app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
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
const status = (win) => win.textContent('.ab-status');
const menu = async (win, name, item) => {
  await win.click('.ab-menu-btn:has-text("' + name + '")');
  await win.click('.menu-item:has-text("' + item + '")');
};
/* Sleept bestanden op het venster, zoals vanuit de Verkenner. */
const dropFiles = (win, files) =>
  win.evaluate((list) => {
    const dt = new DataTransfer();
    for (const f of list) dt.items.add(new File([f.text], f.name));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, files);

test('een formulier bouwen, invullen, de antwoorden bekijken en als bestand bewaren', async () => {
  const dir = tmp('forms');
  const file = path.join(dir, 'Bestelling.pillar');
  const { app, win } = await launch(tmp('data'));
  try {
    await win.click('.pillar[data-type="forms"] a.btn');
    await win.waitForSelector('#f-heading');

    /* Bouwen: titel, een verplichte naam, een keuzevraag en een getal dat alleen bij "Ja" verschijnt. */
    await win.fill('#f-heading', 'Bestelling lunch');
    await win.fill('#f-intro', 'Geef je bestelling door.');
    await win.fill('.fm-card.on .fm-q-title', 'Naam');
    await win.check('.fm-card.on .fm-required input');

    await win.click('#btn-add');
    await win.click('.menu-item:has-text("Ja of nee")');
    await win.fill('.fm-card.on .fm-q-title', 'Eet je mee?');

    await win.click('#btn-add');
    await win.click('.menu-item:has-text("Eén keuze")');
    await win.fill('.fm-card.on .fm-q-title', 'Broodje');
    await win.fill('.fm-card.on .fm-opt input[type="text"] >> nth=0', 'Kaas');
    await win.fill('.fm-card.on .fm-opt input[type="text"] >> nth=1', 'Hummus');
    /* Enter maakt een nieuwe optie; de standaardnaam staat geselecteerd, dus typen vervangt die. */
    await win.press('.fm-card.on .fm-opt input[type="text"] >> nth=1', 'Enter');
    await win.keyboard.type('Zalm');
    await win.keyboard.press('Tab');
    assert.deepEqual(await win.$$eval('.fm-card.on .fm-opt input[type="text"]', (list) => list.map((i) => i.value)), ['Kaas', 'Hummus', 'Zalm']);
    /* Voorwaarde: de vraag erboven staat al klaar, met "is" en "Ja". */
    await win.click('.fm-card.on .fm-chip:has-text("Voorwaarde")');
    await win.waitForSelector('.fm-card.on .fm-row.cond');
    assert.deepEqual(await win.$$eval('.fm-card.on .fm-row.cond select', (list) => list.map((s) => s.selectedOptions[0].textContent)), ['Eet je mee?', 'is', 'Ja']);

    await win.click('#btn-add');
    await win.click('.menu-item:has-text("Schaal")');
    await win.fill('.fm-card.on .fm-q-title', 'Hoeveel trek heb je?');
    await until(async () => (await win.textContent('#st-questions')) === '4 vragen', 'vier vragen in de statusbalk');

    /* Dupliceren en ongedaan maken. */
    await win.click('.fm-card.on .fm-tool[title="Dupliceren"]');
    assert.equal(await win.locator('.fm-item').count(), 5);
    await win.click('#btn-undo');
    assert.equal(await win.locator('.fm-item').count(), 4);
    await win.click('#btn-redo');
    assert.equal(await win.locator('.fm-item').count(), 5);
    await win.click('.fm-item >> nth=4');
    await win.click('.fm-card.on .fm-tool[title="Verwijderen"]');
    assert.equal(await win.locator('.fm-item').count(), 4);
    /* Omhoog met Alt+pijl: de schaalvraag komt boven het broodje te staan en weer terug. */
    assert.equal(await win.inputValue('.fm-card.on .fm-q-title'), 'Hoeveel trek heb je?', 'na verwijderen is de buurvraag gekozen');
    await win.keyboard.press('Alt+ArrowUp');
    assert.deepEqual(await win.$$eval('.fm-item', (list) => list.map((c) => (c.querySelector('.fm-q-title') || {}).value || c.querySelector('.fm-p-title').textContent.replace(' *', ''))),
      ['Naam', 'Eet je mee?', 'Hoeveel trek heb je?', 'Broodje']);
    await win.keyboard.press('Alt+ArrowDown');

    /* Invullen: leeg verzenden wordt tegengehouden; de broodjesvraag verschijnt pas na "Ja". */
    await win.click('.fm-tab[data-view="fill"]');
    await win.waitForSelector('#fill .pf-head h1:has-text("Bestelling lunch")');
    assert.equal(await win.locator('#fill .pf-q:visible').count(), 3);
    await win.click('#fill .pf-send');
    assert.equal(await win.textContent('#fill .pf-q:has-text("Naam") .pf-error'), 'Vul dit veld in.');
    assert.equal(await win.textContent('#st-responses'), '0 antwoorden');
    await win.fill('#fill .pf-q:has-text("Naam") input', 'Anna');
    await win.click('#fill .pf-q:has-text("Eet je mee?") .pf-opt:has-text("Ja")');
    await win.waitForSelector('#fill .pf-q:has-text("Broodje")');
    await win.click('#fill .pf-q:has-text("Broodje") .pf-opt:has-text("Hummus")');
    await win.click('#fill .pf-scale-step:has-text("4")');
    await win.click('#fill .pf-send');
    await win.waitForSelector('#fill .pf-done');
    assert.equal(await win.textContent('#st-responses'), '1 antwoord');

    /* Nog een antwoord, nu zonder mee te eten. */
    await win.click('#fill .pf-btn:has-text("Nog een antwoord invullen")');
    await win.fill('#fill .pf-q:has-text("Naam") input', 'Bram');
    await win.click('#fill .pf-q:has-text("Eet je mee?") .pf-opt:has-text("Nee")');
    assert.equal(await win.locator('#fill .pf-q:visible:has-text("Broodje")').count(), 0);
    await win.click('#fill .pf-scale-step:has-text("2")');
    await win.click('#fill .pf-send');
    await win.waitForSelector('#fill .pf-done');
    await win.click('#fill .pf-btn:has-text("Antwoorden bekijken")');

    /* Antwoorden: samenvatting, per antwoord, tabel en filter. */
    await win.waitForSelector('#results .fm-sum');
    assert.equal(await win.textContent('#res-count'), '2');
    assert.equal(await win.textContent('#tab-count'), '2');
    assert.match(await win.textContent('.fm-sum:has-text("Eet je mee?") .fm-legend'), /Ja1 · 50%Nee1 · 50%/);
    assert.match(await win.textContent('.fm-sum:has-text("Hoeveel trek") .fm-stats'), /3Gemiddelde3Mediaan2Laagste4Hoogste/);
    assert.equal(await win.textContent('.fm-sum:has-text("Broodje") .fm-sum-n'), '1 van 2 antwoorden');
    assert.ok((await win.locator('.fm-sum svg.fm-chart').count()) >= 3, 'elke telbare vraag heeft een grafiek');

    await win.click('.fm-seg button[data-sub="table"]');
    assert.deepEqual(await win.$$eval('.fm-table thead th', (list) => list.map((th) => th.textContent).filter(Boolean)), ['Ingezonden', 'Naam', 'Eet je mee?', 'Broodje', 'Hoeveel trek heb je?']);
    assert.deepEqual(await win.$$eval('.fm-table tbody tr', (rows) => rows.map((r) => [...r.cells].slice(1, 5).map((c) => c.textContent))), [['Anna', 'Ja', 'Hummus', '4'], ['Bram', 'Nee', '', '2']]);

    await win.click('#btn-filter');
    await win.selectOption('dialog[open] select >> nth=0', { label: 'Eet je mee?' });
    await win.selectOption('dialog[open] select >> nth=1', 'Nee');
    await win.click('dialog[open] button:has-text("Filteren")');
    await until(async () => (await win.textContent('#res-count')) === '1', 'gefilterde antwoorden');
    assert.equal(await win.locator('.fm-table tbody tr').count(), 1);
    await win.click('.fm-seg button[data-sub="single"]');
    assert.equal(await win.textContent('#single-pos'), 'Antwoord 1 van 1');
    assert.match(await win.textContent('.fm-single'), /NaamBram/);
    await win.click('.fm-res-head .fm-chip');
    assert.equal(await win.textContent('#single-pos'), 'Antwoord 1 van 2');

    /* Opslaan als bestand: het formulier en de antwoorden staan erin. */
    await answerSave(app, file);
    await win.keyboard.press('Control+s');
    await until(async () => (await status(win)) === 'Opgeslagen in Bestelling.pillar', 'opslaan als bestand');
    const saved = read(file);
    assert.equal(saved.pillar, 1);
    assert.equal(saved.type, 'forms');
    assert.equal(saved.data.heading, 'Bestelling lunch');
    assert.deepEqual(saved.data.items.map((it) => [it.type, it.title, !!it.required]), [['text', 'Naam', true], ['yesno', 'Eet je mee?', false], ['single', 'Broodje', false], ['scale', 'Hoeveel trek heb je?', false]]);
    assert.deepEqual(saved.data.items[2].options, ['Kaas', 'Hummus', 'Zalm']);
    assert.deepEqual(saved.data.items[2].when, { q: saved.data.items[1].id, op: 'is', value: 'Ja' });
    assert.equal(saved.data.responses.length, 2);
    assert.deepEqual(saved.data.responses[0].answers, { [saved.data.items[0].id]: 'Anna', [saved.data.items[1].id]: 'Ja', [saved.data.items[2].id]: 'Hummus', [saved.data.items[3].id]: 4 });
    assert.equal(saved.data.responses[1].source, 'app');

    /* Een antwoord verwijderen werkt het bestand bij. */
    await win.click('.fm-pager .btn:has-text("Verwijderen")');
    await win.click('dialog[open] button:has-text("Verwijderen")');
    await until(() => read(file).data.responses.length === 1, 'bestand bijgewerkt na verwijderen');
    assert.equal(await win.textContent('#st-responses'), '1 antwoord');

    /* CSV-export. */
    const csv = path.join(dir, 'antwoorden.csv');
    await answerSave(app, csv);
    await menu(win, 'Bestand', 'als CSV');
    await until(() => fs.existsSync(csv), 'CSV-export');
    const lines = fs.readFileSync(csv, 'utf8').replace(/^\uFEFF/, '').split('\r\n');
    assert.equal(lines[0], 'Ingezonden;Naam;Eet je mee?;Broodje;Hoeveel trek heb je?');
    assert.match(lines[1], /^\d\d-\d\d-\d{4} \d\d:\d\d;Bram;Nee;;2$/);

    /* Pdf van het lege formulier, om op papier in te vullen. */
    const pdf = path.join(dir, 'leeg.pdf');
    await answerSave(app, pdf);
    await menu(win, 'Bestand', 'Leeg formulier exporteren als pdf');
    await until(() => fs.existsSync(pdf) && fs.statSync(pdf).size > 1000, 'pdf-export');
    assert.equal(fs.readFileSync(pdf).subarray(0, 5).toString(), '%PDF-');

    /* Het bestand opnieuw openen vanaf de startpagina geeft hetzelfde formulier terug. */
    await win.goto('pillar://app/index.html');
    await win.evaluate(() => localStorage.clear());
    await win.reload();
    await answerOpen(app, file);
    await win.click('#btn-open');
    await win.waitForURL(/forms\.html/);
    await win.waitForSelector('#f-heading');
    assert.equal(await win.inputValue('#f-heading'), 'Bestelling lunch');
    assert.equal(await win.locator('.fm-item').count(), 4);
    assert.equal(await win.textContent('#st-responses'), '1 antwoord');
    assert.match(await win.textContent('.fm-item:has-text("Broodje") .fm-tag.cond'), /Alleen als “Eet je mee\?” is “Ja”/);
  } finally {
    await app.close();
  }
});

test('een quiz delen als los invulbestand en de antwoorden importeren', async () => {
  const dir = tmp('forms');
  const html = path.join(dir, 'quiz.html');
  const { app, win } = await launch(tmp('data'));
  try {
    await win.click('.pillar[data-type="forms"] a.tpl:has-text("Quiz")');
    await win.waitForSelector('#f-heading');
    assert.equal(await win.textContent('#st-mode'), 'Quizmodus · Eén vraag per scherm');
    assert.match(await win.textContent('.fm-item:has-text("hoofdstad") .fm-tag.quiz'), /1 punt · Amsterdam/);

    /* Invulbestand exporteren: één bestand zonder verwijzingen naar buiten. */
    await answerSave(app, html);
    await win.click('.ab-actions button:has-text("Delen")');
    await win.fill('dialog[open] input[type="email"]', 'quiz@voorbeeld.nl');
    await win.click('dialog[open] button:has-text("Invulbestand")');
    await until(() => fs.existsSync(html), 'export van het invulbestand');
    const source = fs.readFileSync(html, 'utf8');
    assert.match(source, /^<!doctype html>/);
    assert.ok(!/<(script|link|img)[^>]+(src|href)=/.test(source), 'het bestand laadt niets van buiten');
    assert.ok(source.includes('quiz@voorbeeld.nl'));
    const formId = /"id":"([a-z0-9]+)","heading":"Quiz: ken je Nederland\?"/.exec(source)[1];

    /* Het invulbestand openen in een gewoon venster, buiten Pillar om, en de quiz maken. */
    const [page] = await Promise.all([
      app.waitForEvent('window'),
      app.evaluate(({ BrowserWindow }, f) => {
        new BrowserWindow({ width: 900, height: 800 }).loadFile(f);
      }, html),
    ]);
    await page.waitForSelector('.pf-head h1:has-text("Quiz: ken je Nederland?")');
    assert.equal(await page.evaluate(() => typeof window.Pillar), 'undefined', 'het invulbestand staat los van Pillar');
    /* Het antwoordbestand zou in de map Downloads komen; vang het hier op. */
    await page.evaluate(() => {
      window.saved = [];
      const make = URL.createObjectURL;
      URL.createObjectURL = (blob) => {
        window.lastBlob = blob;
        return make.call(URL, blob);
      };
      HTMLAnchorElement.prototype.click = function () {
        window.lastBlob.text().then((text) => window.saved.push({ name: this.download, text }));
      };
    });
    const next = () => page.click('.pf-next-btn');
    assert.match(await page.textContent('.pf-bar-text'), /Vraag 1 van 6/);
    await next();
    assert.equal(await page.textContent('.pf-q:visible .pf-error'), 'Vul dit veld in.');
    await page.fill('.pf-q:visible input', 'Carla');
    await next();
    await page.click('.pf-q:visible .pf-opt:has-text("Amsterdam")');
    await next();
    await page.fill('.pf-q:visible input', '11');
    await next();
    for (const island of ['Texel', 'Vlieland', 'Schiermonnikoog']) await page.click('.pf-q:visible .pf-opt:has-text("' + island + '")');
    await next();
    await page.click('.pf-q:visible .pf-opt:has-text("Ja")');
    await next();
    for (const city of ['Groningen', 'Zwolle', 'Arnhem', 'Maastricht']) await page.click('.pf-q:visible .pf-rank-item[data-opt="' + city + '"]');
    await page.click('.pf-send');
    await page.waitForSelector('.pf-done');
    assert.equal(await page.textContent('.pf-score'), 'Je score: 6 van 7 punten');
    assert.equal(await page.locator('.pf-review-item.bad').count(), 1);
    assert.match(await page.textContent('.pf-review-item.bad'), /Flevoland/);
    await page.click('.pf-btn:has-text("Antwoord opslaan als bestand")');
    const answerFile = await until(() => page.evaluate(() => window.saved[0]), 'het antwoordbestand');
    assert.match(answerFile.name, /^Antwoord .*\.pillarantwoord$/);
    const packed = JSON.parse(answerFile.text);
    assert.equal(packed.pillarAntwoord, 1);
    assert.equal(packed.form, formId);
    const mailto = decodeURIComponent(await page.getAttribute('a.pf-btn:has-text("Antwoord e-mailen")', 'href'));
    assert.match(mailto, /^mailto:quiz@voorbeeld\.nl\?subject=/);
    assert.match(mailto, /Hoe heet je\?: Carla/);
    assert.match(mailto, /-----PILLAR-ANTWOORD-----/);
    await page.close();

    /* Importeren: het antwoord, nog een keer hetzelfde, een antwoord op een ander formulier en een willekeurig bestand. */
    await win.click('.fm-tab[data-view="results"]');
    await win.waitForSelector('.fm-empty-res');
    const foreign = JSON.stringify({ ...packed, form: 'eenanderformulier', formTitle: 'Iets anders', id: 'vreemd0001' });
    await dropFiles(win, [
      { name: 'a.pillarantwoord', text: answerFile.text },
      { name: 'b.pillarantwoord', text: answerFile.text },
      { name: 'c.pillarantwoord', text: foreign },
      { name: 'notities.txt', text: 'geen antwoord' },
    ]);
    await win.waitForSelector('.toast:has-text("1 antwoord toegevoegd")');
    assert.equal(await win.textContent('.toast'), '1 antwoord toegevoegd · 1 stond er al · 1 hoort bij een ander formulier (Iets anders) · 1 was geen geldig antwoord');
    assert.equal(await win.textContent('#res-count'), '1');
    assert.match(await win.textContent('.fm-sum.quiz .fm-stats'), /6Gemiddelde/);
    assert.match(await win.textContent('.fm-sum:has-text("provincies") .fm-quizline'), /0% goed · juiste antwoord: 12/);

    /* Plakken uit een e-mail: een tweede antwoord, geciteerd zoals een mailprogramma dat doet. */
    const answers = { ...packed.answers };
    answers[Object.keys(answers).find((k) => answers[k] === 'Carla')] = 'Daan';
    const second = S.mailBody({ id: formId, heading: 'Quiz', items: [] }, { id: 'tweedeantwoord1', at: Date.now(), answers });
    await win.click('#btn-paste');
    await win.fill('dialog[open] textarea', 'Hoi,\n\nhierbij mijn antwoord.\n\n' + second.split('\n').map((l) => '> ' + l).join('\r\n') + '\n\nGroet, Daan');
    await win.click('dialog[open] button:has-text("Toevoegen")');
    await until(async () => (await win.textContent('#res-count')) === '2', 'het geplakte antwoord');
    await win.click('.fm-seg button[data-sub="table"]');
    assert.deepEqual(await win.$$eval('.fm-table tbody tr', (rows) => rows.map((r) => r.cells[1].textContent + ' ' + r.cells[r.cells.length - 3].textContent + '/' + r.cells[r.cells.length - 2].textContent)), ['Carla 6/7', 'Daan 6/7']);
  } finally {
    await app.close();
  }
});

test('kioskmodus zet na het inzenden vanzelf een leeg formulier klaar', async () => {
  const { app, win } = await launch(tmp('data'));
  try {
    await win.click('.pillar[data-type="forms"] a.tpl:has-text("Aanmelding")');
    await win.waitForSelector('#f-heading');
    await win.click('.fm-tab[data-view="fill"]');
    await win.click('#btn-kiosk');
    await win.waitForSelector('#kiosk:not([hidden]) .pf-head');
    await win.fill('#kiosk .pf-q:has-text("Naam") input', 'Eva');
    await win.fill('#kiosk .pf-q:has-text("E-mailadres") input', 'eva@voorbeeld.nl');
    await win.click('#kiosk .pf-q:has-text("Kom je naar de bijeenkomst?") .pf-opt:has-text("Nee")');
    await win.click('#kiosk .pf-send');
    await win.waitForSelector('#kiosk .pf-done');
    assert.match(await win.textContent('#kiosk .pf-done'), /staat er een leeg formulier klaar/);
    /* Zonder iets te doen komt het lege formulier terug. */
    await win.waitForSelector('#kiosk .pf-q:has-text("Naam") input', { timeout: 10000 });
    assert.equal(await win.inputValue('#kiosk .pf-q:has-text("Naam") input'), '');
    await win.keyboard.press('Escape');
    await win.waitForSelector('#kiosk', { state: 'hidden' });
    assert.equal(await win.textContent('#st-responses'), '1 antwoord');
    await win.click('.fm-tab[data-view="results"]');
    await win.click('.fm-seg button[data-sub="single"]');
    assert.match(await win.textContent('.fm-pager .fm-when'), /ingevuld in kioskmodus/);
  } finally {
    await app.close();
  }
});

test('omzetten van en naar andere apps: formulier als document, tabel als formulier met antwoorden', async () => {
  const { app, win } = await launch(tmp('data'));
  try {
    await win.click('.pillar[data-type="forms"] a.tpl:has-text("Tevredenheid")');
    await win.waitForSelector('#f-heading');
    const out = await win.evaluate(() => {
      const N = window.Pillar.neutral;
      const S = window.PillarSurvey;
      const shape = (f) => f.items.map((it) => [it.type, it.title, !!it.required, it.options || it.cols || null, it.type === 'scale' ? [it.min, it.max, it.minLabel] : null]);
      const form = window.Pillar.store.get(new URL(location.href).searchParams.get('id')).data;
      form.responses = [{ id: 'antwoord01', at: new Date(2026, 0, 5, 14, 30).getTime(), answers: { [form.items[0].id]: 8, [form.items[7].id]: 'Ja' } }];
      const n = N.to('forms', form, 'Tevredenheid');
      const back = N.from('forms', { title: 'Terug', html: n.html, tables: [] });
      const sheet = N.from('forms', {
        title: 'Ledenlijst',
        html: '',
        tables: [{ name: 'Blad1', rows: [
          ['Ingezonden', 'Naam', 'Leeftijd', 'Kleur', 'Lid', 'Geboren'],
          ['05-01-2026 14:30', 'Anna', 31, 'Rood', 'ja', '1995-03-02'],
          ['06-01-2026 09:00', 'Bram', 45, 'Blauw', 'nee', '1981-07-12'],
          ['', 'Carla', 28, 'Rood', 'ja', '1998-01-30'],
          ['', 'Daan', 52, 'Blauw', 'ja', '1974-11-05'],
          ['', '', '', '', '', ''],
        ] }],
      });
      const text = N.from('forms', { title: 'Lijstje', html: '<p>Wat is je naam?</p><p>Welke dag past het best?</p><ul><li>Maandag</li><li>Dinsdag</li><li>Anders…</li></ul>' });
      return {
        has: N.has('forms'),
        html: n.html,
        tables: n.tables.map((t) => [t.name, t.rows.length, t.rows[0][0], t.rows[1][0]]),
        same: JSON.stringify(shape(back)) === JSON.stringify(shape(form)),
        backHead: [back.heading, back.intro],
        sheet: { heading: sheet.heading, items: sheet.items.map((it) => [it.type, it.title, it.options || null]), responses: sheet.responses.map((r) => [S.stamp(r.at), ...sheet.items.map((it) => r.answers[it.id])]) },
        text: text.items.map((it) => [it.type, it.title, it.options || null, !!it.other]),
        empty: N.from('forms', {}).items.length,
      };
    });
    assert.equal(out.has, true);
    assert.match(out.html, /^<h1>Klanttevredenheid<\/h1><p>Met je antwoorden/);
    assert.match(out.html, /<h3>Wat vind je het belangrijkst\?<\/h3><p>\[Rangschikken\]<\/p><ol><li>Lage prijs<\/li>/);
    assert.deepEqual(out.tables, [['Antwoorden', 2, 'Ingezonden', '05-01-2026 14:30'], ['Vragen', 8, 'Vraag', 'Hoe tevreden ben je over onze dienstverlening?']]);
    assert.equal(out.same, true, 'het document van een formulier levert hetzelfde formulier weer op');
    assert.deepEqual(out.backHead, ['Klanttevredenheid', 'Met je antwoorden maken we onze dienstverlening beter. De vragen zijn anoniem.']);
    assert.equal(out.sheet.heading, 'Ledenlijst');
    assert.deepEqual(out.sheet.items, [['text', 'Naam', null], ['number', 'Leeftijd', null], ['single', 'Kleur', ['Rood', 'Blauw']], ['yesno', 'Lid', null], ['date', 'Geboren', null]]);
    assert.equal(out.sheet.responses.length, 4, 'elke gevulde rij is een antwoord');
    assert.deepEqual(out.sheet.responses[0], ['05-01-2026 14:30', 'Anna', 31, 'Rood', 'Ja', '1995-03-02']);
    assert.deepEqual(out.sheet.responses[1].slice(1), ['Bram', 45, 'Blauw', 'Nee', '1981-07-12']);
    assert.deepEqual(out.text, [['text', 'Wat is je naam?', null, false], ['single', 'Welke dag past het best?', ['Maandag', 'Dinsdag'], true]]);
    assert.equal(out.empty, 1, 'uit niets komt een leeg formulier met één vraag');
  } finally {
    await app.close();
  }
});
