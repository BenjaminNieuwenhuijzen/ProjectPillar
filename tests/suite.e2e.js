/* Tests van het pakket als geheel: elke app start, bestanden van andere programma's gaan open en de
   omzettingen tussen apps en bestandstypen werken.
   Uitvoeren met: npm run test:desktop (op Linux zonder beeldscherm: xvfb-run -a …).
   Met PILLAR_EXE=pad\naar\Pillar.exe test dit bestand de geïnstalleerde app in plaats van de broncode;
   zo controleert de workflow in GitHub Actions wat de installer heeft neergezet. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');
const lib = require('../desktop/lib.js');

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

/* Verzamelt fouten uit de pagina; een test hoort er geen te zien. */
function watch(win) {
  const errors = [];
  win.on('pageerror', (e) => errors.push('fout: ' + e.message + (process.env.PILLAR_STACK ? '\n' + e.stack : '')));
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

/* Wacht tot het venster op de pagina van deze app staat met een document dat bewaard is. */
async function landed(win, type) {
  await until(() => pageOf(win) === '/' + type + '.html' && /[?&]id=/.test(win.url()), 'het venster toont ' + type + ' (nu: ' + win.url() + ')');
  await win.waitForLoadState('load');
  return until(() => docOf(win), 'het document van ' + type + ' is bewaard');
}

test('elke app van het pakket start zonder fouten', async () => {
  const { app, win } = await launch(tmp('apps'));
  const errors = watch(win);
  try {
    for (const type of Object.keys(lib.APPS)) {
      await win.goto('pillar://app/' + type + '.html');
      await win.waitForLoadState('load');
      await win.waitForSelector('#appbar .ab-app, .appbar .ab-app');
      assert.equal((await win.textContent('.ab-app')).trim(), lib.APPS[type], 'de appbalk van ' + type);
      assert.match(await win.title(), /Pillar/);
      await win.waitForTimeout(300);
      assert.deepEqual(errors, [], 'fouten in ' + type);
    }
    await win.goto('pillar://app/index.html');
    await win.waitForSelector('.pillar[data-type="mail"]');
    assert.equal(await win.locator('.pillar').count(), Object.keys(lib.APPS).length);
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
});

test('een snelkoppeling per app: --app=… start direct in die app', async () => {
  for (const type of ['sheets', 'project', 'mail']) {
    const { app, win } = await launch(tmp('appstart'), ['--app=' + type]);
    try {
      assert.equal(pageOf(win), '/' + type + '.html');
      assert.equal((await win.textContent('.ab-app')).trim(), lib.APPS[type]);
    } finally {
      await app.close();
    }
  }
});

test('bestanden van andere programma\'s openen vanaf de opdrachtregel in de juiste app', async () => {
  const dir = tmp('vreemd');
  const cases = [
    ['Notitie.txt', 'Eerste regel\nTweede regel met een € en ë', 'write', (d) => assert.match(JSON.stringify(d.data), /Tweede regel met een € en ë/)],
    ['Verslag.md', '# Kwartaalverslag\n\nDe omzet **steeg** met 12%.\n\n- punt een\n- punt twee\n', 'write', (d) => {
      assert.match(d.data.html, /<h1[^>]*>Kwartaalverslag<\/h1>/);
      assert.match(d.data.html, /<(strong|b)>steeg<\/(strong|b)>/);
    }],
    ['Cijfers.csv', 'Naam;Bedrag\nAnna;1.234,50\nBram;20\n', 'sheets', (d) => assert.match(JSON.stringify(d.data), /Anna/)],
  ];
  for (const [name, content, type, check] of cases) {
    const file = path.join(dir, name);
    fs.writeFileSync(file, content, 'utf8');
    const { app, win } = await launch(tmp('open'), [file]);
    const errors = watch(win);
    try {
      const doc = await landed(win, type);
      assert.equal(doc.title, name.replace(/\.\w+$/, ''));
      assert.equal(doc.file, undefined, 'het vreemde bestand wordt niet aan het document gekoppeld');
      check(doc);
      assert.equal(fs.readFileSync(file, 'utf8'), content, 'het oorspronkelijke bestand is onaangetast');
      assert.deepEqual(errors, []);
    } finally {
      await app.close();
    }
  }
});

test('agenda-, planning-, e-mail- en antwoordbestanden komen bij de juiste app uit', async () => {
  const dir = tmp('bijzonder');
  const S = require('../js/schedule.js');

  /* Een agenda uit een ander programma. */
  const ics = path.join(dir, 'Vergaderingen.ics');
  fs.writeFileSync(ics, ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:1@voorbeeld', 'DTSTART:20270312T090000', 'DTEND:20270312T100000', 'SUMMARY:Kwartaaloverleg', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n'));
  let run = await launch(tmp('ics'), [ics]);
  try {
    const errors = watch(run.win);
    const doc = await landed(run.win, 'agenda');
    assert.match(JSON.stringify(doc.data), /Kwartaaloverleg/);
    assert.deepEqual(errors, []);
  } finally {
    await run.app.close();
  }

  /* Een planning als Microsoft Project XML; een gewoon XML-bestand blijft tekst. */
  const plan = S.normalize({ start: '2027-03-01', tasks: [{ id: 'aaaa1111', name: 'Ontwerp', dur: 3 }, { id: 'bbbb2222', name: 'Bouw', dur: 5, pred: [{ id: 'aaaa1111', type: 'FS', lag: 0 }] }] }, { uid: () => 'id' + Math.random().toString(36).slice(2, 10), today: '2027-03-01' });
  const xml = path.join(dir, 'Verbouwing.xml');
  fs.writeFileSync(xml, S.toMSPDI(plan, S.schedule(plan, {}), 'Verbouwing keuken'), 'utf8');
  run = await launch(tmp('mspdi'), [xml]);
  try {
    const errors = watch(run.win);
    const doc = await landed(run.win, 'project');
    assert.deepEqual(doc.data.tasks.map((t) => t.name), ['Ontwerp', 'Bouw']);
    assert.equal(doc.data.tasks[1].pred.length, 1);
    assert.equal(doc.title, 'Verbouwing keuken');
    await run.win.waitForSelector('text=Ontwerp');
    assert.deepEqual(errors, []);
  } finally {
    await run.app.close();
  }
  const plain = path.join(dir, 'Instellingen.xml');
  fs.writeFileSync(plain, '<?xml version="1.0"?>\n<instellingen><taal>nl</taal></instellingen>\n', 'utf8');
  run = await launch(tmp('xml'), [plain]);
  try {
    const doc = await landed(run.win, 'write');
    assert.match(JSON.stringify(doc.data), /taal/);
  } finally {
    await run.app.close();
  }

  /* Een e-mailbericht gaat open in Mail, ook zonder account. */
  const eml = path.join(dir, 'Bericht.eml');
  fs.writeFileSync(eml, ['From: Anna de Vries <anna@voorbeeld.nl>', 'To: Bram <bram@voorbeeld.nl>', 'Subject: Offerte dakgoot', 'Date: Fri, 12 Mar 2027 09:00:00 +0100', 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', '', 'Beste Bram, hierbij de offerte voor de dakgoot.', ''].join('\r\n'));
  run = await launch(tmp('eml'), [eml]);
  try {
    await until(() => pageOf(run.win) === '/mail.html', 'het venster toont Mail (nu: ' + run.win.url() + ')');
    await run.win.waitForSelector('text=Offerte dakgoot', { timeout: 15000 });
    await until(async () => /hierbij de offerte voor de dakgoot/.test(await run.win.evaluate(() => {
      const texts = [document.body.innerText];
      for (const el of document.querySelectorAll('*')) if (el.shadowRoot) texts.push(el.shadowRoot.textContent);
      return texts.join('\n');
    })), 'de tekst van het bericht staat in beeld');
  } finally {
    await run.app.close();
  }

  /* Een antwoord op een formulier komt bij dat formulier terecht; twee keer openen telt één keer. */
  run = await launch(tmp('antwoord'));
  try {
    const { app, win } = run;
    const errors = watch(win);
    await win.goto('pillar://app/forms.html?template=aanmelding');
    const form = await landed(win, 'forms');
    const first = form.data.items.find((it) => it.type === 'text' || it.type === 'long');
    assert.ok(first, 'het sjabloon heeft een tekstvraag');
    const answer = path.join(dir, 'Antwoord.pillarantwoord');
    fs.writeFileSync(answer, JSON.stringify({ pillarAntwoord: 1, form: form.data.id, formTitle: form.title, id: 'antw' + Date.now().toString(36), at: new Date().toISOString(), answers: { [first.id]: 'Carla Jansen' } }), 'utf8');
    for (const expect of [/toegevoegd/, /stond al/]) {
      await win.goto('pillar://app/index.html');
      await win.waitForSelector('.pillar[data-type="forms"]');
      await answerOpen(app, answer);
      await win.evaluate(() => { Pillar.files.open(); });
      const back = await landed(win, 'forms');
      assert.equal(back.id, form.id);
      assert.equal(back.data.responses.length, 1);
      assert.equal(back.data.responses[0].answers[first.id], 'Carla Jansen');
      await win.waitForSelector('.toast.show');
      assert.match(await win.textContent('.toast'), expect);
      await win.waitForSelector('#view-results:not([hidden])');
    }
    assert.match(await win.textContent('#view-results'), /Carla Jansen/);

    /* Een antwoord zonder formulier geeft een melding die zegt wat er ontbreekt. */
    const orphan = path.join(dir, 'Los.pillarantwoord');
    fs.writeFileSync(orphan, JSON.stringify({ pillarAntwoord: 1, form: 'bestaatniet99', formTitle: 'Zomerfeest', id: 'antwoord0001', at: new Date().toISOString(), answers: {} }), 'utf8');
    await win.goto('pillar://app/index.html');
    await win.waitForSelector('.pillar[data-type="forms"]');
    await answerOpen(app, orphan);
    await win.evaluate(() => { Pillar.files.open(); });
    await until(async () => /Zomerfeest/.test(await win.textContent('.toast')), 'de melding noemt het formulier dat ontbreekt');
    assert.deepEqual(errors, []);
  } finally {
    await run.app.close();
  }
});

test('een onleesbaar bestand geeft een melding en de startpagina blijft bruikbaar', async () => {
  const file = path.join(tmp('kapot'), 'Kapot.docx');
  fs.writeFileSync(file, 'dit is geen zip-bestand');
  const { app, win } = await launch(tmp('kapot-data'), [file]);
  try {
    await win.waitForSelector('.toast.show', { timeout: 15000 });
    assert.match(await win.textContent('.toast'), /Kan “Kapot\.docx” niet openen/);
    assert.equal(pageOf(win), '/index.html');
    await win.waitForSelector('.pillar[data-type="write"] a.btn');
  } finally {
    await app.close();
  }
});

test('Importeren, Exporteren als en Openen in andere app staan in het Bestand-menu en werken', async () => {
  const dir = tmp('omzetten');
  const { app, win } = await launch(tmp('omzetten-data'));
  const errors = watch(win);
  try {
    /* Importeren: een CSV-bestand wordt in Base een tabel. */
    const csv = path.join(dir, 'Leden.csv');
    fs.writeFileSync(csv, 'Naam;Plaats;Leeftijd\nAnna;Utrecht;34\nBram;Zwolle;41\n', 'utf8');
    await win.goto('pillar://app/base.html');
    await win.waitForSelector('#grid');
    await answerOpen(app, csv);
    await win.click('.ab-menu-btn >> text=Bestand');
    await win.click('.menu-item >> text=Importeren uit ander bestand…');
    const base = await landed(win, 'base');
    assert.equal(base.title, 'Leden');
    assert.match(JSON.stringify(base.data), /Zwolle/);
    await win.waitForSelector('#grid');
    assert.match(await win.textContent('#grid'), /Utrecht/);

    /* Exporteren als: dezelfde tabel als Markdown, tekst en JSON. */
    for (const [ext, expect] of [['md', /\|\s*Anna\s*\|\s*Utrecht\s*\|/], ['txt', /Bram\s+Zwolle/], ['json', /"Plaats":\s*"Utrecht"/]]) {
      const out = path.join(dir, 'Leden.' + ext);
      await answerSave(app, out);
      await win.click('.ab-menu-btn >> text=Bestand');
      await win.click('.menu-item >> text=Exporteren als ander bestandstype…');
      await win.click('dialog[open] .fmt-item[data-id="' + ext + '"]');
      await win.click('dialog[open] .btn.primary');
      await until(() => fs.existsSync(out), 'de export naar .' + ext);
      assert.match(fs.readFileSync(out, 'utf8'), expect, '.' + ext);
    }

    /* Openen in andere app: de tabel wordt een spreadsheet, en die weer een document. */
    await win.click('.ab-menu-btn >> text=Bestand');
    await win.click('.menu-item >> text=Openen in andere app…');
    await win.click('dialog[open] .fmt-item.app >> text=Pillar Sheets');
    await win.click('dialog[open] .btn.primary');
    const sheet = await landed(win, 'sheets');
    assert.equal(sheet.title, 'Leden');
    assert.match(JSON.stringify(sheet.data), /Zwolle/);
    await win.click('.ab-menu-btn >> text=Bestand');
    await win.click('.menu-item >> text=Openen in andere app…');
    await win.click('dialog[open] .fmt-item.app >> text=Pillar Write');
    await win.click('dialog[open] .btn.primary');
    const text = await landed(win, 'write');
    assert.match(text.data.html, /<table[\s\S]*Utrecht[\s\S]*<\/table>/);
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
});

test('elke app kan naar elke andere app worden omgezet', async () => {
  const { app, win } = await launch(tmp('kruis'));
  const errors = watch(win);
  try {
    const result = await win.evaluate(async () => {
      const F = await Pillar.withFormats();
      const types = Object.keys(Pillar.APPS).filter((t) => !Pillar.APPS[t].single);
      const missing = types.filter((t) => !Pillar.neutral.has(t));
      const failures = [];
      const source = {
        title: 'Proef',
        html: '<h1>Proef</h1><p>Een alinea met <b>vet</b>.</p><h2>Lijst</h2><ul><li>een</li><li>twee</li></ul><table><tbody><tr><th>Naam</th><th>Aantal</th></tr><tr><td>Appel</td><td>3</td></tr></tbody></table>',
      };
      const made = {};
      for (const t of types) {
        if (missing.includes(t)) continue;
        try {
          made[t] = Pillar.neutral.from(t, { ...source });
          if (!made[t] || typeof made[t] !== 'object') failures.push('document → ' + t + ': geen data');
        } catch (e) {
          failures.push('document → ' + t + ': ' + e.message);
        }
      }
      for (const a of Object.keys(made)) {
        for (const b of Object.keys(made)) {
          try {
            const n = Pillar.neutral.to(a, made[a], 'Proef');
            if (typeof n.html !== 'string' || !Array.isArray(n.tables)) failures.push(a + ': onvolledige neutrale vorm');
            const d = Pillar.neutral.from(b, n);
            if (!d || typeof d !== 'object') failures.push(a + ' → ' + b + ': geen data');
            JSON.stringify(d);
          } catch (e) {
            failures.push(a + ' → ' + b + ': ' + e.message);
          }
        }
      }
      /* Elk omgezet document moet ook echt bewaard kunnen worden. */
      const ids = {};
      for (const t of Object.keys(made)) ids[t] = Pillar.store.create(t, 'Proef ' + t, made[t]).id;
      return { missing, failures, ids, formats: F.list().map((f) => f.id) };
    });
    assert.deepEqual(result.missing, [], 'apps zonder neutrale omzetter');
    assert.deepEqual(result.failures, []);
    /* En openen in de app zelf, zonder fouten. */
    for (const type of Object.keys(result.ids)) {
      await win.goto('pillar://app/' + type + '.html?id=' + result.ids[type]);
      await win.waitForLoadState('load');
      await win.waitForSelector('.ab-title');
      assert.equal(await win.inputValue('.ab-title'), 'Proef ' + type);
      await win.waitForTimeout(300);
      assert.deepEqual(errors, [], 'fouten bij het openen van een omgezet document in ' + type);
    }
  } finally {
    await app.close();
  }
});
