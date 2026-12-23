/* Tests van Pillar Project in de bureaublad-app: plannen in het raster, bewaren als bestand, teruglezen en exporteren.
   Uitvoeren met: node --test tests/project.e2e.js (op Linux zonder beeldscherm: xvfb-run -a node --test tests/project.e2e.js) */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');
const S = require('../js/schedule.js');

const ROOT = process.env.PILLAR_APP ? path.resolve(process.env.PILLAR_APP) : path.join(__dirname, '..');
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), 'pillar-' + name + '-'));
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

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

const answerSave = (app, file) =>
  app.evaluate(({ dialog }, f) => {
    dialog.showSaveDialog = async () => (f ? { canceled: false, filePath: f } : { canceled: true });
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
const td = (row, col) => '#grid tbody tr[data-id] >> nth=' + (row - 1) + ' >> td' + (col === 'num' ? '.num' : '[data-col="' + col + '"]');
const cell = async (win, row, col) => (await win.locator(td(row, col) + (col === 'name' ? ' >> .nm' : '')).innerText()).trim();
const line = async (win, row) => [await cell(win, row, 'name'), await cell(win, row, 'dur'), await cell(win, row, 'start'), await cell(win, row, 'end'), await cell(win, row, 'pred')].join(' | ').trim();
const rowCount = (win) => win.locator('#grid tbody tr[data-id]').count();
const menu = async (win, name, item) => {
  await win.click('.ab-menu-btn:has-text("' + name + '")');
  await win.click('.menu-item:has-text("' + item + '")');
};
/* Typt een kolom vol: klik op de eerste cel en geef elke waarde met Enter door naar de rij eronder. */
async function typeColumn(win, row, col, values) {
  await win.click(td(row, col));
  for (const v of values) {
    await win.keyboard.type(v);
    await win.keyboard.press('Enter');
  }
}

test('Project: taken plannen met koppelingen, bewaren als bestand en teruglezen', async () => {
  const dir = tmp('project');
  const file = path.join(dir, 'Planning.pillar');
  let { app, win } = await launch(tmp('data'));
  try {
    await win.click('.pillar[data-type="project"] a.btn');
    await win.waitForSelector('#grid tr.addrow');
    assert.equal(await rowCount(win), 0);

    /* Taken typen: Enter maakt telkens de volgende; een lege regel verdwijnt weer. */
    await win.click('#grid tr.addrow');
    for (const name of ['Ontwerp', 'Bouwen', 'Testen', 'Oplevering']) {
      await win.keyboard.type(name);
      await win.keyboard.press('Enter');
    }
    await win.keyboard.press('Escape');
    assert.equal(await rowCount(win), 4);

    /* Een vast projectbegin (een maandag zonder feestdagen in de buurt), zodat de datums vaststaan. */
    await menu(win, 'Project', 'Projectinstellingen');
    await win.fill('dialog input[type="date"]', '2027-03-01');
    await win.click('dialog .btn.primary');

    await typeColumn(win, 1, 'dur', ['3', '2w', '4', '0']);
    await typeColumn(win, 2, 'pred', ['1', '2EB+2d', '3']);
    assert.equal(await line(win, 1), 'Ontwerp | 3 dagen | 1 mrt 2027 | 3 mrt 2027 |');
    assert.equal(await line(win, 2), 'Bouwen | 10 dagen | 4 mrt 2027 | 17 mrt 2027 | 1');
    assert.equal(await line(win, 3), 'Testen | 4 dagen | 22 mrt 2027 | 25 mrt 2027 | 2EB+2d', 'twee werkdagen vertraging en het weekend ertussen');
    assert.equal(await line(win, 4), 'Oplevering | mijlpaal | 25 mrt 2027 | 25 mrt 2027 | 3');
    assert.match(await win.textContent('#st-dates'), /Begin 1 mrt 2027 · einde 25 mrt 2027/);
    assert.match(await win.textContent('#st-days'), /19 werkdagen/);
    assert.equal(await win.locator('#bars .bar').count(), 4);
    assert.equal(await win.locator('#bars .arrow').count(), 3);

    /* Een kringverwijzing wordt geweigerd en verandert niets. */
    await typeColumn(win, 1, 'pred', ['3']);
    await until(async () => /op elkaar wachten/.test(await win.textContent('.toast')), 'melding over de kringverwijzing');
    assert.equal(await cell(win, 1, 'pred'), '');
    assert.equal(await win.isHidden('#st-warn'), true);

    /* Iemand toewijzen via de keuzelijst in de cel. */
    await win.dblclick(td(1, 'res'));
    await win.fill('.pj-checks .new input', 'Anna');
    await win.keyboard.press('Enter');
    await win.keyboard.press('Escape');
    assert.equal(await cell(win, 1, 'res'), 'Anna');

    /* Een samenvattingstaak erboven: duur en datums volgen uit de taken eronder, de rijnummers schuiven mee. */
    await win.click(td(1, 'num'));
    await win.keyboard.press('Insert');
    await win.keyboard.type('Fase 1');
    await win.keyboard.press('Enter');
    await win.click(td(2, 'num'));
    await win.click(td(3, 'num'), { modifiers: ['Shift'] });
    await win.click('#btn-indent');
    assert.equal(await line(win, 1), 'Fase 1 | 13 dagen | 1 mrt 2027 | 17 mrt 2027 |');
    assert.equal(await line(win, 3), 'Bouwen | 10 dagen | 4 mrt 2027 | 17 mrt 2027 | 2');
    assert.equal(await cell(win, 4, 'pred'), '3EB+2d');

    /* Ongedaan maken en opnieuw. */
    await win.click('#btn-undo');
    assert.equal(await cell(win, 1, 'dur'), '1 dag');
    await win.click('#btn-redo');
    assert.equal(await cell(win, 1, 'dur'), '13 dagen');

    /* De samenvatting inklappen verbergt de taken eronder, ook in het diagram. */
    await win.click('[data-twist]');
    assert.equal(await rowCount(win), 3);
    assert.equal(await win.locator('#bars .bar').count(), 3);
    await win.click('[data-twist]');
    assert.equal(await rowCount(win), 5);

    await answerSave(app, file);
    await win.keyboard.press('Control+s');
    await until(async () => (await status(win)) === 'Opgeslagen in Planning.pillar', 'status na Opslaan');
    const saved = read(file);
    assert.equal(saved.pillar, 1);
    assert.equal(saved.type, 'project');
    assert.equal(saved.title, 'Planning');
    assert.equal(saved.data.start, '2027-03-01');
    const tasks = saved.data.tasks;
    assert.deepEqual(tasks.map((t) => [t.name, t.level, t.dur]), [['Fase 1', 0, 1], ['Ontwerp', 1, 3], ['Bouwen', 1, 10], ['Testen', 0, 4], ['Oplevering', 0, 0]]);
    assert.deepEqual(tasks[2].pred, [{ id: tasks[1].id, type: 'FS', lag: 0 }]);
    assert.deepEqual(tasks[3].pred, [{ id: tasks[2].id, type: 'FS', lag: 2 }], 'een koppeling bewaart de taak, niet het rijnummer');
    assert.deepEqual(saved.data.resources.map((r) => r.name), ['Anna']);
    assert.deepEqual(tasks[1].res, [saved.data.resources[0].id]);

    /* Verder werken komt vanzelf in het bestand. */
    await typeColumn(win, 2, 'pct', ['50']);
    await until(() => read(file).data.tasks[1].pct === 50, 'automatisch opslaan in het bestand');
    assert.match(await win.textContent('#st-pct'), /9% gereed/);
  } finally {
    await app.close().catch(() => {});
  }

  /* Het bestand openen in een schone app geeft dezelfde planning terug. */
  ({ app, win } = await launch(tmp('data'), [file]));
  try {
    await win.waitForURL(/project\.html/);
    await win.waitForSelector('#grid tbody tr[data-id]');
    assert.equal(await status(win), 'Opgeslagen in Planning.pillar');
    assert.equal(await win.inputValue('.ab-title'), 'Planning');
    assert.equal(await rowCount(win), 5);
    assert.equal(await line(win, 1), 'Fase 1 | 13 dagen | 1 mrt 2027 | 17 mrt 2027 |');
    assert.equal(await line(win, 4), 'Testen | 4 dagen | 22 mrt 2027 | 25 mrt 2027 | 3EB+2d');
    assert.equal(await cell(win, 2, 'res'), 'Anna');
    assert.equal(await cell(win, 2, 'pct'), '50%');
    assert.equal(await win.locator('#bars .arrow').count(), 3);
  } finally {
    await app.close().catch(() => {});
  }
});

test('Project: sjabloon, weergaven, export naar CSV, Microsoft Project, afbeelding en pdf, en weer importeren', async () => {
  const dir = tmp('project');
  const out = (name) => path.join(dir, name);
  const { app, win } = await launch(tmp('data'));
  try {
    await win.click('.pillar[data-type="project"] a.tpl:has-text("Verhuizing")');
    await win.waitForSelector('#grid tbody tr[data-id]');
    assert.equal(await rowCount(win), 18);
    assert.equal(await cell(win, 1, 'name'), 'Voorbereiding');
    assert.equal(await win.locator('#bars .bar.summary').count(), 3);
    assert.equal(await win.locator('#bars .bar.stone').count(), 2);

    /* Kritiek pad: de taken die de einddatum bepalen. */
    await win.click('#btn-critical');
    await until(async () => /bepalen de einddatum/.test(await win.textContent('.toast')), 'melding over het kritieke pad');
    assert.equal(await win.getAttribute('#btn-critical', 'aria-pressed'), 'true');

    /* Andere tijdschaal en de andere weergaven. */
    await win.selectOption('#zoom', 'month');
    assert.match(await win.textContent('#scale'), /202\d/);
    await win.click('.pj-tab[data-view="board"]');
    assert.equal(await win.locator('.pj-col[data-col="done"] .pj-card').count(), 2);
    assert.equal(await win.locator('.pj-col[data-col="doing"] .pj-card').count(), 1);
    assert.equal(await win.locator('.pj-card').count(), 15, 'samenvattingstaken staan niet op het bord');
    await win.click('.pj-tab[data-view="load"]');
    assert.equal(await win.locator('#res-table tbody tr[data-res]').count(), 4);
    assert.ok((await win.locator('#res-table td.wk.over').count()) > 0, 'overbelaste weken zijn gemarkeerd');
    await win.click('.pj-tab[data-view="calendar"]');
    assert.ok((await win.locator('.pj-chip').count()) > 0);
    await win.click('.pj-tab[data-view="gantt"]');

    /* De neutrale vorm, waarmee andere apps een project kunnen openen en omgekeerd. */
    const neutral = await win.evaluate(() => {
      const P = window.Pillar;
      const data = P.store.get(new URLSearchParams(location.search).get('id')).data;
      const n = P.neutral.to('project', data, 'Verhuizing');
      const back = P.neutral.from('project', n);
      const text = P.neutral.from('project', { title: 'Lijst', html: '<h1>Voorbereiden</h1><ul><li>Dozen halen</li><li>☑ Bus huren</li></ul><h1>Verhuizen</h1><p>Inladen</p>' });
      return {
        head: n.tables[0].rows[0].slice(0, 3), rows: n.tables[0].rows.length, table: /<table/.test(n.html),
        names: back.tasks.map((t) => t.name), levels: back.tasks.map((t) => t.level), preds: back.tasks.map((t) => t.pred.length), res: back.resources.length,
        text: text.tasks.map((t) => [t.name, t.level, t.pct]),
      };
    });
    assert.deepEqual(neutral.head, ['Nr', 'Taak', 'Niveau']);
    assert.equal(neutral.rows, 19);
    assert.equal(neutral.table, true);
    assert.equal(neutral.names.length, 18);
    assert.equal(neutral.names[14], 'Verhuisdag');
    assert.deepEqual(neutral.levels.slice(0, 3), [0, 1, 1]);
    assert.equal(neutral.preds[14], 3);
    assert.equal(neutral.res, 4);
    assert.deepEqual(neutral.text, [['Voorbereiden', 0, 0], ['Dozen halen', 1, 0], ['Bus huren', 1, 100], ['Verhuizen', 0, 0], ['Inladen', 1, 0]]);

    /* CSV: de takenlijst met vaste kolommen. */
    await answerSave(app, out('taken.csv'));
    await menu(win, 'Bestand', 'als CSV');
    await until(() => fs.existsSync(out('taken.csv')), 'export als CSV');
    const lines = fs.readFileSync(out('taken.csv'), 'utf8').replace(/^\ufeff/, '').split('\r\n').filter(Boolean);
    assert.equal(lines[0], 'Nr;Taak;Niveau;Duur (dagen);Begin;Einde;% gereed;Voorgangers;Toegewezen aan;Notitie');
    assert.equal(lines.length, 19);
    assert.match(lines[1], /^1;Voorbereiding;1;5;\d\d-\d\d-\d{4};\d\d-\d\d-\d{4};43;;;$/);
    assert.match(lines[15], /^15;Verhuisdag;1;1;.*;"9; 14; 4";Wij, Familie en vrienden, Verhuizer;$/);

    /* Microsoft Project XML: te lezen door dezelfde code die het inleest. */
    await answerSave(app, out('verhuizing.xml'));
    await menu(win, 'Bestand', 'voor Microsoft Project');
    await until(() => fs.existsSync(out('verhuizing.xml')), 'export voor Microsoft Project');
    const xml = fs.readFileSync(out('verhuizing.xml'), 'utf8');
    assert.match(xml, /<Project xmlns="http:\/\/schemas\.microsoft\.com\/project">/);
    let n = 0;
    const back = S.fromMSPDI(xml, { uid: () => 'id' + ++n, today: '2027-01-01' });
    assert.equal(back.title, 'Verhuizing');
    assert.equal(back.project.tasks.length, 18);
    assert.equal(back.project.resources.length, 4);
    assert.equal(back.project.tasks[6].dur, 0);
    assert.deepEqual(back.project.tasks[6].pred.map((p) => [p.type, p.lag]), [['FS', 4]]);

    /* Het diagram als tekening en als afbeelding. */
    await answerSave(app, out('diagram.svg'));
    await menu(win, 'Bestand', '(.svg)');
    await until(() => fs.existsSync(out('diagram.svg')), 'export als SVG');
    const svg = fs.readFileSync(out('diagram.svg'), 'utf8');
    assert.match(svg, /^<\?xml[^>]*>\s*<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(svg, /Sleuteloverdracht/);
    await answerSave(app, out('diagram.png'));
    await menu(win, 'Bestand', '(.png)');
    await until(() => fs.existsSync(out('diagram.png')) && fs.statSync(out('diagram.png')).size > 2000, 'export als PNG');
    assert.equal(fs.readFileSync(out('diagram.png')).subarray(1, 4).toString(), 'PNG');

    /* Pdf: liggende bladen met de lijst en het diagram. */
    await answerSave(app, out('planning.pdf'));
    await menu(win, 'Bestand', 'Exporteren als pdf');
    await until(() => fs.existsSync(out('planning.pdf')) && fs.statSync(out('planning.pdf')).size > 1000, 'pdf-export');
    assert.equal(fs.readFileSync(out('planning.pdf')).subarray(0, 5).toString(), '%PDF-');
    assert.ok((await win.locator('#print .print-page').count()) >= 1);

    /* Het XML-bestand weer openen geeft een nieuw project met dezelfde taken en koppelingen. */
    const before = win.url();
    await win.click('.ab-menu-btn:has-text("Bestand")');
    const [chooser] = await Promise.all([win.waitForEvent('filechooser'), win.click('.menu-item:has-text("Microsoft Project-bestand")')]);
    await chooser.setFiles(out('verhuizing.xml'));
    await until(() => win.url() !== before && /project\.html\?id=/.test(win.url()), 'het ingelezen project opent');
    await win.waitForSelector('#grid tbody tr[data-id]');
    assert.equal(await win.inputValue('.ab-title'), 'Verhuizing');
    assert.equal(await rowCount(win), 18);
    assert.equal(await cell(win, 7, 'dur'), 'mijlpaal');
    assert.equal(await cell(win, 7, 'pred'), '2EB+4d');
    assert.equal(await cell(win, 15, 'pred'), '9; 14; 4');
    assert.equal(await cell(win, 15, 'res'), 'Wij, Familie en vrienden, Verhuizer');
    assert.equal(await cell(win, 2, 'pct'), '100%');

    /* Taken uit CSV komen onder aan de lijst erbij; dat is in één stap ongedaan te maken. */
    fs.writeFileSync(out('extra.csv'), 'Taak;Duur;Wie\r\nBuren uitnodigen;2;Wij\r\nFeest;1;Wij, Buren\r\n');
    await win.click('.ab-menu-btn:has-text("Bestand")');
    const [chooser2] = await Promise.all([win.waitForEvent('filechooser'), win.click('.menu-item:has-text("importeren uit CSV")')]);
    await chooser2.setFiles(out('extra.csv'));
    await until(async () => (await rowCount(win)) === 20, 'taken uit CSV');
    assert.equal(await cell(win, 19, 'name'), 'Buren uitnodigen');
    assert.equal(await cell(win, 19, 'dur'), '2 dagen');
    assert.equal(await cell(win, 20, 'res'), 'Wij, Buren');
    await win.click('#btn-undo');
    assert.equal(await rowCount(win), 18);
  } finally {
    await app.close().catch(() => {});
  }
});
