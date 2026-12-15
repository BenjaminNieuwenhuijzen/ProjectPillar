/* Tests van de bureaublad-app: start de echte app en controleert wat er op schijf komt te staan.
   Uitvoeren met: npm run test:desktop (op Linux zonder beeldscherm: xvfb-run -a npm run test:desktop) */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

/* PILLAR_APP wijst naar een ingepakte app (app.asar) om die in plaats van de broncode te testen. */
const ROOT = process.env.PILLAR_APP ? path.resolve(process.env.PILLAR_APP) : path.join(__dirname, '..');
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), 'pillar-' + name + '-'));
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const pillarFile = (type, title, data) => JSON.stringify({ pillar: 1, type, title, data });

async function launch(userData, args) {
  const app = await electron.launch({
    executablePath: require('electron'),
    args: [ROOT, ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...(args || [])],
    env: { ...process.env, PILLAR_USER_DATA: userData },
  });
  const win = await app.firstWindow();
  await win.waitForLoadState('load');
  return { app, win };
}

/* De Openen- en Opslaan-vensters van het systeem zijn niet te bedienen; laat ze een vast pad teruggeven. */
const answerSave = (app, file) =>
  app.evaluate(({ dialog }, f) => {
    dialog.showSaveDialog = async () => (f ? { canceled: false, filePath: f } : { canceled: true });
  }, file);
const answerOpen = (app, file) =>
  app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, file);
const windowCount = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);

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

async function newWriteDoc(win, text) {
  await win.click('.pillar[data-type="write"] a.btn');
  await win.waitForSelector('#editor');
  await win.click('#editor');
  await win.keyboard.type(text);
}

test('een document opslaan als bestand en daarna automatisch bijwerken', async () => {
  const dir = tmp('docs');
  const file = path.join(dir, 'Mijn brief.pillar');
  const { app, win } = await launch(tmp('data'));
  try {
    assert.equal(await win.textContent('.badge'), 'Desktop-app · V1');
    await newWriteDoc(win, 'Eerste versie');
    await until(async () => (await status(win)) === 'Nog niet als bestand opgeslagen', 'status van een document zonder bestand');

    /* Annuleren in het venster laat alles zoals het was. */
    await answerSave(app, null);
    await win.keyboard.press('Control+s');
    await win.waitForTimeout(300);
    assert.equal(fs.existsSync(file), false);

    await answerSave(app, file);
    await win.keyboard.press('Control+s');
    await until(async () => (await status(win)) === 'Opgeslagen in Mijn brief.pillar', 'status na Opslaan');
    const saved = read(file);
    assert.equal(saved.pillar, 1);
    assert.equal(saved.type, 'write');
    assert.equal(saved.title, 'Mijn brief', 'het document krijgt de gekozen bestandsnaam');
    assert.match(saved.data.html, /Eerste versie/);
    assert.equal(await win.inputValue('.ab-title'), 'Mijn brief');
    assert.equal(await win.getAttribute('.ab-status', 'title'), file);

    /* Verder typen komt vanzelf in het bestand. */
    await win.keyboard.type(' en meer');
    await until(() => /en meer/.test(read(file).data.html), 'automatisch opslaan in het bestand');

    /* Opslaan als… maakt een tweede bestand en koppelt het document daaraan. */
    const copy = path.join(dir, 'Kopie.pillar');
    await answerSave(app, copy);
    await win.keyboard.press('Control+Shift+s');
    await until(async () => (await status(win)) === 'Opgeslagen in Kopie.pillar', 'status na Opslaan als');
    assert.match(read(copy).data.html, /en meer/);

    /* Het venster sluiten vlak na het typen mag niets kosten. */
    await win.keyboard.type(' tot slot');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await until(() => /tot slot/.test(read(copy).data.html), 'schrijven bij het sluiten van het venster');
    assert.doesNotMatch(read(file).data.html, /tot slot/, 'het eerste bestand blijft zoals het was');
  } finally {
    await app.close().catch(() => {});
  }
});

test('een bestand uit de Verkenner openen en wijzigingen van buiten Pillar overnemen', async () => {
  const dir = tmp('docs');
  const data = tmp('data');
  const file = path.join(dir, 'Notitie.pillar');
  fs.writeFileSync(file, pillarFile('write', 'Notitie', { html: '<p>Van schijf</p>' }));

  let { app, win } = await launch(data, [file]);
  let id;
  try {
    await win.waitForURL(/write\.html/);
    assert.match(await win.textContent('#editor'), /Van schijf/);
    assert.equal(await status(win), 'Opgeslagen in Notitie.pillar');
    id = new URL(win.url()).searchParams.get('id');

    /* Hetzelfde bestand nog een keer openen terwijl het open staat: geen tweede venster. */
    await app.evaluate(({ app: a }, f) => a.emit('second-instance', {}, ['pillar', f], '/'), file);
    await win.waitForTimeout(300);
    assert.equal(await windowCount(app), 1);

    /* De app nog een keer starten zonder bestand geeft een tweede venster; dat mag het document niet ook openen. */
    const second = app.waitForEvent('window');
    await app.evaluate(({ app: a }) => a.emit('second-instance', {}, ['pillar'], '/'));
    const other = await second;
    await other.waitForSelector('.doc-row');
    assert.match(await other.textContent('.doc-kind'), /Notitie\.pillar/);
    await other.click('.doc-row');
    await other.waitForTimeout(500);
    assert.match(other.url(), /index\.html/, 'het tweede venster blijft op de startpagina');
  } finally {
    await app.close().catch(() => {});
  }

  /* Het bestand verandert buiten Pillar; bij het openen uit de lijst telt de versie van schijf. */
  fs.writeFileSync(file, pillarFile('write', 'Notitie', { html: '<p>Buiten Pillar aangepast</p>' }));
  fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
  ({ app, win } = await launch(data));
  try {
    await win.click('.doc-row');
    await win.waitForSelector('#editor');
    assert.equal(new URL(win.url()).searchParams.get('id'), id, 'het is hetzelfde document');
    assert.match(await win.textContent('#editor'), /Buiten Pillar aangepast/);

    /* Het bestand is weg: Pillar houdt zijn eigen kopie en zet het bestand terug bij de volgende wijziging. */
    fs.rmSync(file);
    await win.reload();
    await win.waitForSelector('#editor');
    assert.match(await win.textContent('#editor'), /Buiten Pillar aangepast/);
    await win.click('#editor');
    await win.keyboard.type('Terug ');
    await until(() => fs.existsSync(file) && /Terug/.test(read(file).data.html), 'bestand opnieuw aangemaakt');
  } finally {
    await app.close().catch(() => {});
  }
});

test('eigen wijzigingen blijven bewaard als het bestand intussen ook is veranderd', async () => {
  const dir = tmp('docs');
  const data = tmp('data');
  const file = path.join(dir, 'Plan.pillar');
  fs.writeFileSync(file, pillarFile('write', 'Plan', { html: '<p>Origineel</p>' }));
  let { app, win } = await launch(data, [file]);
  await win.waitForURL(/write\.html/);
  await app.close();

  /* Naam wijzigen op de startpagina verandert alleen Pillars eigen kopie; intussen verandert ook het bestand. */
  ({ app, win } = await launch(data));
  try {
    await win.click('.doc-more');
    await win.click('.menu-item:has-text("Naam wijzigen")');
    await win.fill('dialog input', 'Plan B');
    await win.click('dialog .btn.primary');
    await until(async () => (await win.textContent('.doc-name')) === 'Plan B', 'nieuwe naam in de lijst');
    fs.writeFileSync(file, pillarFile('write', 'Plan', { html: '<p>Van een collega</p>' }));
    fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));

    await win.click('.doc-row');
    await win.waitForSelector('#editor');
    assert.match(await win.textContent('#editor'), /Van een collega/);
    await win.goto('pillar://app/index.html');
    await win.waitForSelector('.doc-row');
    const names = await win.locator('.doc-name').allTextContents();
    assert.deepEqual(names.sort(), ['Plan', 'Plan B (niet-opgeslagen versie)']);
  } finally {
    await app.close().catch(() => {});
  }
});

test('een bestand dat tijdens het werken buiten Pillar verandert, wordt niet stilletjes overschreven', async () => {
  const dir = tmp('docs');
  const file = path.join(dir, 'Samen.pillar');
  fs.writeFileSync(file, pillarFile('write', 'Samen', { html: '<p>Begin</p>' }));
  const { app, win } = await launch(tmp('data'), [file]);
  const outside = (html) => {
    fs.writeFileSync(file, pillarFile('write', 'Samen', { html }));
    fs.utimesSync(file, new Date(), new Date(Date.now() + 5000 + Math.random() * 1000));
  };
  try {
    await win.waitForURL(/write\.html/);
    await win.click('#editor');

    /* Alleen een andere tijdstempel (zoals op netwerkschijven) is geen wijziging. */
    fs.utimesSync(file, new Date(), new Date(Date.now() + 3000));
    await win.keyboard.type(' ik');
    await until(() => / ik/.test(read(file).data.html), 'gewoon opslaan bij alleen een andere tijdstempel');
    assert.equal(await win.locator('dialog[open]').count(), 0);

    /* Een collega wijzigt het bestand: Pillar vraagt wat er moet gebeuren en laat het bestand met rust. */
    outside('<p>Van een collega</p>');
    await win.keyboard.type(' typ');
    await win.waitForSelector('dialog[open]');
    assert.match(read(file).data.html, /Van een collega/);
    await win.click('dialog button:has-text("Mijn versie opslaan")');
    await until(() => / ik typ/.test(read(file).data.html), 'eigen versie opgeslagen na de keuze');
    await until(async () => (await status(win)) === 'Opgeslagen in Samen.pillar', 'status na de keuze');

    /* Daarna werkt automatisch opslaan weer gewoon. */
    await win.keyboard.type(' door');
    await until(() => / door/.test(read(file).data.html), 'automatisch opslaan na het oplossen');

    /* Nog een wijziging van buiten; nu de versie van schijf laden. De eigen versie blijft apart bewaard. */
    outside('<p>Tweede ronde</p>');
    await win.keyboard.type(' nog iets');
    await win.waitForSelector('dialog[open]');
    await win.click('dialog button:has-text("Versie van schijf laden")');
    await until(async () => /Tweede ronde/.test(await win.textContent('#editor')), 'versie van schijf geladen');
    assert.match(read(file).data.html, /Tweede ronde/);
    await win.goto('pillar://app/index.html');
    await win.waitForSelector('.doc-row');
    assert.deepEqual((await win.locator('.doc-name').allTextContents()).sort(), ['Samen', 'Samen (niet-opgeslagen versie)']);
  } finally {
    await app.close().catch(() => {});
  }
});

test('openen via het venster, exporteren en pdf', async () => {
  const dir = tmp('docs');
  const file = path.join(dir, 'Begroting.pillar');
  fs.writeFileSync(file, pillarFile('sheets', 'Begroting', {
    sheets: [{ id: 'blad1', name: 'Blad1', rows: 100, cols: 26, cells: { A1: { v: 'Huur' }, B1: { v: '750' }, B2: { v: '=B1*12' } }, colW: {}, rowH: {} }],
    active: 0,
  }));
  const { app, win } = await launch(tmp('data'));
  try {
    await answerOpen(app, file);
    await win.click('#btn-open');
    await win.waitForURL(/sheets\.html/);
    assert.equal(await status(win), 'Opgeslagen in Begroting.pillar');
    const id = new URL(win.url()).searchParams.get('id');

    const csv = path.join(dir, 'uit.csv');
    await answerSave(app, csv);
    await win.click('.ab-menu-btn:has-text("Bestand")');
    await win.click('.menu-item:has-text("exporteren als CSV")');
    await until(() => fs.existsSync(csv), 'CSV-export');
    assert.match(fs.readFileSync(csv, 'utf8'), /Huur;750/);
    assert.match(fs.readFileSync(csv, 'utf8'), /9000/);

    const pdf = path.join(dir, 'uit.pdf');
    await answerSave(app, pdf);
    await win.click('.ab-menu-btn:has-text("Bestand")');
    await win.click('.menu-item:has-text("Exporteren als pdf")');
    await until(() => fs.existsSync(pdf) && fs.statSync(pdf).size > 1000, 'pdf-export');
    assert.equal(fs.readFileSync(pdf).subarray(0, 5).toString(), '%PDF-');

    /* Hetzelfde bestand opnieuw openen geeft hetzelfde document, geen dubbele in de lijst. */
    await win.goto('pillar://app/index.html');
    await win.click('#btn-open');
    await win.waitForURL(/sheets\.html/);
    assert.equal(new URL(win.url()).searchParams.get('id'), id);
    await win.goto('pillar://app/index.html');
    await win.waitForSelector('.doc-row');
    assert.equal(await win.locator('.doc-row').count(), 1);

    /* Uit de lijst verwijderen laat het bestand op schijf staan. */
    await win.click('.doc-more');
    await win.click('.menu-item:has-text("Verwijderen")');
    await win.click('dialog .btn.danger');
    await until(async () => (await win.locator('.doc-row').count()) === 0, 'document uit de lijst');
    assert.equal(fs.existsSync(file), true);
  } finally {
    await app.close().catch(() => {});
  }
});

test('de pagina kan alleen bij bestanden die de gebruiker zelf heeft aangewezen', async () => {
  const dir = tmp('docs');
  const secret = path.join(dir, 'geheim.pillar');
  fs.writeFileSync(secret, pillarFile('write', 'Geheim', { html: '<p>geheim</p>' }));
  const { app, win } = await launch(tmp('data'));
  try {
    const res = await win.evaluate(async (file) => {
      const d = window.pillarDesktop;
      const id = 'abcdef123456';
      let badKey = false;
      try {
        d.kv.setItem('../../evil', 'x');
      } catch (e) {
        badKey = true;
      }
      return {
        adopt: d.adopt(file, id),
        read: d.read(id),
        write: await d.write(id, 'overschreven'),
        badKey,
        node: typeof require + typeof process,
      };
    }, secret);
    assert.equal(res.adopt, false);
    assert.deepEqual(res.read, { ok: false, reason: 'unlinked' });
    assert.equal(res.write.ok, false);
    assert.equal(res.badKey, true);
    assert.equal(res.node, 'undefinedundefined');
    assert.match(fs.readFileSync(secret, 'utf8'), /geheim/);
  } finally {
    await app.close().catch(() => {});
  }
});

test('Notes: een notitieblok bewaart secties, pagina’s en afvinklijsten in het bestand', async () => {
  const dir = tmp('notes');
  const file = path.join(dir, 'Werk.pillar');
  const userData = tmp('data');
  let { app, win } = await launch(userData);
  try {
    await win.click('.pillar[data-type="notes"] a.btn');
    await win.waitForSelector('#page-title');
    await win.fill('#page-title', 'Boodschappen');
    await win.click('#editor');
    await win.keyboard.press('Control+1');
    await win.keyboard.type('Melk');
    await win.keyboard.press('Enter');
    await win.keyboard.type('Brood');
    /* Het vakje staat links van de tekst; een klik daarop vinkt het item af. */
    const box = await win.locator('#editor ul.todo > li').first().boundingBox();
    await win.mouse.click(box.x - 14, box.y + box.height / 2);

    await answerSave(app, file);
    await win.keyboard.press('Control+s');
    await until(async () => (await status(win)) === 'Opgeslagen in Werk.pillar', 'status na Opslaan');
    const saved = read(file);
    assert.equal(saved.type, 'notes');
    assert.equal(saved.data.sections.length, 1);
    assert.equal(saved.data.sections[0].pages[0].title, 'Boodschappen');
    assert.match(saved.data.sections[0].pages[0].html, /<ul class="todo"><li data-done="">Melk<\/li><li>Brood<\/li><\/ul>/);

    /* Een tweede pagina komt vanzelf in het bestand. */
    await win.click('#btn-page');
    await win.keyboard.type('Ideeën');
    await until(() => read(file).data.sections[0].pages.length === 2 && read(file).data.sections[0].pages[1].title === 'Ideeën', 'nieuwe pagina in het bestand');
  } finally {
    await app.close();
  }

  /* Het bestand openen in een schone app geeft hetzelfde notitieblok terug. */
  ({ app, win } = await launch(tmp('data'), [file]));
  try {
    await win.waitForSelector('#pages .nb-item');
    assert.deepEqual(await win.locator('#pages .name').allTextContents(), ['Boodschappen', 'Ideeën']);
    await win.click('#pages .nb-item >> nth=0');
    assert.equal(await win.locator('#editor li[data-done]').count(), 1);
    assert.equal(await win.inputValue('.ab-title'), 'Werk');
  } finally {
    await app.close();
  }
});

test('Agenda: afspraken, taken en contacten komen in het bestand en in de export', async () => {
  const dir = tmp('agenda');
  const file = path.join(dir, 'Planning.pillar');
  const ics = path.join(dir, 'Planning.ics');
  const { app, win } = await launch(tmp('data'));
  try {
    await win.click('.pillar[data-type="agenda"] a.btn');
    await win.waitForSelector('.mo-cell');

    /* Een afspraak die elke week terugkomt. */
    await win.keyboard.press('n');
    await win.fill('dialog input[type=text] >> nth=0', 'Teamoverleg');
    await win.fill('dialog input[type=date] >> nth=0', '2026-12-15');
    await win.dispatchEvent('dialog input[type=date] >> nth=0', 'change');
    await win.fill('dialog input[type=time] >> nth=0', '10:00');
    await win.dispatchEvent('dialog input[type=time] >> nth=0', 'change');
    await win.selectOption('dialog select >> nth=1', 'week');
    await win.click('dialog .btn.primary');
    await win.waitForSelector('.mo-cell[data-date="2026-12-22"] .chip:has-text("Teamoverleg")');

    await win.click('.ag-tab[data-view=tasks]');
    await win.fill('#task-new', 'Notulen rondsturen');
    await win.keyboard.press('Enter');
    await win.click('.tk-row .tk-check');

    await win.click('.ag-tab[data-view=contacts]');
    await win.click('#btn-contact');
    await win.fill('dialog input >> nth=0', 'Sanne de Vries');
    await win.fill('dialog input[type=email]', 'sanne@voorbeeld.nl');
    await win.click('dialog .btn.primary');
    await win.waitForSelector('.ct-card:has-text("sanne@voorbeeld.nl")');

    await answerSave(app, file);
    await win.keyboard.press('Control+s');
    await until(async () => (await status(win)) === 'Opgeslagen in Planning.pillar', 'status na Opslaan');
    const saved = read(file);
    assert.equal(saved.type, 'agenda');
    assert.deepEqual(
      saved.data.events.map((e) => [e.title, e.date, e.start, e.stop, e.repeat]),
      [['Teamoverleg', '2026-12-15', '10:00', '11:00', 'week']]
    );
    assert.deepEqual(saved.data.tasks.map((t) => [t.title, t.done]), [['Notulen rondsturen', true]]);
    assert.deepEqual(saved.data.contacts.map((c) => [c.name, c.email]), [['Sanne de Vries', 'sanne@voorbeeld.nl']]);

    await answerSave(app, ics);
    await win.click('.ab-menu-btn:has-text("Bestand")');
    await win.click('.menu-item:has-text("exporteren als iCalendar")');
    await until(() => fs.existsSync(ics), 'export als iCalendar');
    const text = fs.readFileSync(ics, 'utf8');
    assert.match(text, /DTSTART:20261215T100000\r\nDTEND:20261215T110000\r\nSUMMARY:Teamoverleg\r\nCATEGORIES:Werk\r\nRRULE:FREQ=WEEKLY/);
    assert.match(text, /SUMMARY:Notulen rondsturen\r\nSTATUS:COMPLETED/);
  } finally {
    await app.close();
  }
});

test('Base: records, verwijzingen en export komen goed op schijf', async () => {
  const dir = tmp('base');
  const file = path.join(dir, 'Klanten.pillar');
  const csv = path.join(dir, 'Orders.csv');
  const { app, win } = await launch(tmp('data'));
  try {
    await win.click('.pillar[data-type="base"] a.tpl:has-text("Klanten en orders")');
    await win.waitForSelector('#grid tbody tr[data-r]');
    await win.click('.db-table:has-text("Orders")');

    /* Een bedrag typen in Nederlandse schrijfwijze. */
    await win.click('#grid tbody tr[data-r] >> nth=0 >> td[data-f] >> nth=3');
    await win.keyboard.type('1.234,5');
    await win.keyboard.press('Enter');
    assert.equal(await win.locator('#grid tbody tr[data-r] >> nth=0 >> td[data-f] >> nth=3').innerText(), '€ 1.234,50');

    /* Een nieuw record met een verwijzing naar een klant. */
    await win.click('#btn-row');
    await win.keyboard.type('Extra order');
    await win.keyboard.press('Tab');
    await win.keyboard.press('Enter');
    await win.selectOption('.cell-edit', { label: 'Studio Lijn' });

    await answerSave(app, file);
    await win.keyboard.press('Control+s');
    await until(async () => (await status(win)) === 'Opgeslagen in Klanten.pillar', 'status na Opslaan');
    const saved = read(file);
    assert.equal(saved.type, 'base');
    const [klanten, orders] = saved.data.tables;
    const f = Object.fromEntries(orders.fields.map((x) => [x.name, x]));
    assert.equal(orders.rows[0][f.Bedrag.id], 1234.5, 'bedragen worden als getal bewaard');
    const extra = orders.rows[orders.rows.length - 1];
    assert.equal(extra[f.Omschrijving.id], 'Extra order');
    assert.equal(f.Klant.table, klanten.id);
    assert.equal(klanten.rows.find((r) => r.id === extra[f.Klant.id])[klanten.fields[0].id], 'Studio Lijn', 'de verwijzing bewaart het record, niet de naam');

    await answerSave(app, csv);
    await win.click('.ab-menu-btn:has-text("Bestand")');
    await win.click('.menu-item:has-text("exporteren als CSV")');
    await until(() => fs.existsSync(csv), 'export als CSV');
    const lines = fs.readFileSync(csv, 'utf8').replace(/^﻿/, '').split('\r\n');
    assert.equal(lines[0], 'Omschrijving;Klant;Datum;Bedrag;Betaald;Status');
    assert.equal(lines[1], 'Nieuwe website;Bakkerij Zoet;06-10-2026;1234,5;ja;Geleverd');
    assert.equal(lines[7], 'Extra order;Studio Lijn;;;nee;');
  } finally {
    await app.close();
  }
});

test('Draw: vormen, verbindingen en export komen goed op schijf', async () => {
  const dir = tmp('draw');
  const file = path.join(dir, 'Schema.pillar');
  const svgFile = path.join(dir, 'Schema.svg');
  const png = path.join(dir, 'Schema.png');
  const pdf = path.join(dir, 'Schema.pdf');
  const { app, win } = await launch(tmp('data'));
  try {
    await win.click('.pillar[data-type="draw"] a.tpl:has-text("Stroomschema")');
    await win.waitForSelector('#items > g');
    assert.equal(await win.locator('#items > g').count(), 16);

    /* Een vorm uit het palet; typen zet er meteen tekst in. */
    await win.click('.dw-shape[title="Rechthoek"]');
    await win.keyboard.type('Archiveren');
    await win.keyboard.press('Control+Enter');
    assert.equal(await win.locator('#items > g').count(), 17);

    await answerSave(app, file);
    await win.keyboard.press('Control+s');
    await until(async () => (await status(win)) === 'Opgeslagen in Schema.pillar', 'status na Opslaan');
    const saved = read(file);
    assert.equal(saved.type, 'draw');
    const items = saved.data.pages[0].items;
    assert.equal(items.length, 17);
    assert.equal(items[16].text, 'Archiveren');
    assert.equal(items[16].kind, 'rect');
    const ids = new Set(items.filter((it) => it.kind !== 'line').map((it) => it.id));
    const lines = items.filter((it) => it.kind === 'line');
    assert.equal(lines.length, 7);
    assert.ok(lines.every((ln) => ids.has(ln.a.id) && ids.has(ln.b.id)), 'lijnen bewaren aan welke vormen ze vastzitten');

    await answerSave(app, svgFile);
    await win.click('.ab-menu-btn:has-text("Bestand")');
    await win.click('.menu-item:has-text(".svg")');
    await until(() => fs.existsSync(svgFile), 'export als svg');
    const svg = fs.readFileSync(svgFile, 'utf8');
    assert.match(svg, /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 1123 794"/);
    assert.match(svg, />Archiveren<\/text>/);
    assert.doesNotMatch(svg, /data-id|class="hit"/, 'geen sporen van de editor in de export');

    await answerSave(app, png);
    await win.click('.ab-menu-btn:has-text("Bestand")');
    await win.click('.menu-item:has-text(".png")');
    await until(() => fs.existsSync(png) && fs.statSync(png).size > 1000, 'export als png');
    assert.equal(fs.readFileSync(png).subarray(1, 4).toString(), 'PNG');

    await answerSave(app, pdf);
    await win.click('.ab-menu-btn:has-text("Bestand")');
    await win.click('.menu-item:has-text("Exporteren als pdf")');
    await until(() => fs.existsSync(pdf) && fs.statSync(pdf).size > 1000, 'pdf-export');
    assert.equal(fs.readFileSync(pdf).subarray(0, 5).toString(), '%PDF-');
  } finally {
    await app.close();
  }
});
