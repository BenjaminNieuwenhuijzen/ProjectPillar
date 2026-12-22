/* Tests van Pillar Sheets in de echte bureaublad-app: grafieken, samengevoegde cellen, randen,
   voorwaardelijke opmaak, blokkeren, filter, validatie, zoeken en de neutrale vorm.
   Uitvoeren met: node --test tests/sheets.e2e.js (op Linux zonder beeldscherm met xvfb-run -a ervoor) */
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
const pillarFile = (title, data) => JSON.stringify({ pillar: 1, type: 'sheets', title, data });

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

/* Opent Sheets met een bestand van schijf en geeft hulpjes terug om het blad te bedienen. */
async function openSheet(data, title) {
  const dir = tmp('sheets');
  const file = path.join(dir, (title || 'Blad') + '.pillar');
  fs.writeFileSync(file, pillarFile(title || 'Blad', data));
  const { app, win } = await launch(tmp('data'), [file]);
  await win.waitForURL(/sheets\.html/);
  await win.waitForSelector('#grid tbody tr');
  const errors = [];
  win.on('pageerror', (e) => errors.push(e.message));
  const h = {
    app, win, dir, file, errors,
    goto: async (addr) => {
      await win.fill('#namebox', addr);
      await win.press('#namebox', 'Enter');
    },
    type: async (addr, text) => {
      await h.goto(addr);
      await win.keyboard.type(text);
      await win.keyboard.press('Enter');
    },
    menu: async (name, item) => {
      await win.click('.ab-menu-btn:has-text("' + name + '")');
      await win.click('.menu-item:has-text("' + item + '")');
    },
    sheet: () => win.evaluate(() => JSON.parse(JSON.stringify(window.PillarSheetsApp.sheet()))),
    /* De cel op het scherm: tekst, stijl en afmetingen. */
    cell: (addr) => win.evaluate((a) => {
      const m = /^([A-Z]+)(\d+)$/.exec(a);
      let c = 0;
      for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64;
      const td = document.querySelector('#grid tbody').rows[+m[2] - 1].cells[c];
      const cs = getComputedStyle(td);
      const b = td.getBoundingClientRect();
      return {
        text: td.textContent, hidden: td.hidden, colSpan: td.colSpan, rowSpan: td.rowSpan, cls: td.className,
        bg: cs.backgroundColor, color: cs.color, weight: cs.fontWeight, align: cs.textAlign, position: cs.position,
        borderBottom: cs.borderBottomWidth + ' ' + cs.borderBottomStyle + ' ' + cs.borderBottomColor,
        borderRight: cs.borderRightWidth + ' ' + cs.borderRightStyle + ' ' + cs.borderRightColor,
        bgImage: cs.backgroundImage, bgSize: cs.backgroundSize,
        x: b.left, y: b.top, w: b.width, h: b.height,
      };
    }, addr),
    namebox: () => win.inputValue('#namebox'),
    copy: () => win.evaluate(() => {
      const dt = new DataTransfer();
      document.dispatchEvent(new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true }));
      return dt.getData('text/plain');
    }),
    paste: (text) => win.evaluate((t) => {
      const dt = new DataTransfer();
      dt.setData('text/plain', t);
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, text),
    saved: () => read(file).data.sheets[0],
    close: async () => {
      await app.close().catch(() => {});
      assert.deepEqual(errors, [], 'geen scriptfouten op de pagina');
    },
  };
  await win.click('#wrap', { position: { x: 600, y: 300 } });
  return h;
}

const cells = (rows) => {
  const out = {};
  rows.forEach((row, r) => row.forEach((v, c) => {
    if (v !== '' && v != null) out[String.fromCharCode(65 + c) + (r + 1)] = { v: String(v) };
  }));
  return out;
};
const SALES = [['Regio', 'Q1', 'Q2', 'Q3'], ['Noord', 100, 200, 300], ['Oost', 150, 120, 90], ['Zuid', 400, 380, 500]];
const sheet = (extra) => ({ name: 'Blad1', rows: 100, cols: 26, cells: cells(SALES), colW: {}, ...extra });

test('een bestand met alle nieuwe onderdelen openen: alles staat op het scherm en blijft bewaard', async () => {
  const line = { w: 2, st: 'solid', c: '#ff0000' };
  const data = sheet({
    rowH: { 5: 60 },
    merges: [{ r: 6, c: 0, rs: 2, cs: 3 }],
    freeze: { rows: 1, cols: 1 },
    cf: [
      { range: 'B2:B4', kind: 'cell', op: 'gt', v1: '120', s: { bg: '#cdebe6', b: 1 } },
      { range: 'C2:C4', kind: 'scale', min: '#ffffff', mid: null, max: '#0e8f7e' },
      { range: 'D2:D4', kind: 'bar', color: '#2b7fd9' },
    ],
    valid: [{ range: 'F2:F9', type: 'list', list: ['Ja', 'Nee'], strict: 1 }],
    filter: { range: 'A1:D4', hide: { 0: ['Oost'] } },
    charts: [{ id: 'g1', type: 'column', range: 'A1:D4', x: 420, y: 200, w: 420, h: 260, title: 'Omzet', legend: 'bottom', palette: 'pillar', headerRow: true, headerCol: true }],
  });
  /* Randen van een samengevoegd blok staan bij de cellen aan de rand van het blok. */
  data.cells.A7 = { v: 'Samen', s: { al: 'center' } };
  data.cells.C7 = { s: { bd: { r: line } } };
  data.cells.A8 = { s: { bd: { b: line } } };
  data.cells.E2 = { v: 'Lange tekst die terugloopt over meer regels', s: { wrap: 1, va: 'top' } };
  const h = await openSheet({ sheets: [data], active: 0 }, 'Compleet');
  try {
    /* Samengevoegd: één cel over drie kolommen en twee rijen, de rest verborgen. */
    const a7 = await h.cell('A7');
    assert.deepEqual([a7.colSpan, a7.rowSpan, a7.text, a7.align], [3, 2, 'Samen', 'center']);
    assert.equal((await h.cell('B7')).hidden, true);
    assert.equal((await h.cell('C8')).hidden, true);
    assert.equal(a7.borderBottom, '2px solid rgb(255, 0, 0)');
    assert.equal(a7.borderRight, '2px solid rgb(255, 0, 0)');

    /* Voorwaardelijke opmaak. */
    assert.equal((await h.cell('B3')).bg, 'rgb(205, 235, 230)');
    assert.equal((await h.cell('B3')).weight, '700');
    assert.notEqual((await h.cell('B2')).bg, 'rgb(205, 235, 230)');
    assert.equal((await h.cell('C4')).bg, 'rgb(14, 143, 126)');
    assert.equal((await h.cell('C3')).bg, 'rgb(255, 255, 255)');
    assert.match((await h.cell('D4')).bgImage, /linear-gradient/);
    assert.match((await h.cell('D4')).bgSize, /^100%/);
    assert.match((await h.cell('D2')).bgSize, /^60%/);

    /* Filter: Oost is weggefilterd; blokkeren: rij 1 en kolom A staan vast. */
    assert.equal(await h.win.evaluate(() => document.querySelector('#grid tbody').rows[2].hidden), true);
    assert.equal(await h.win.locator('.flt-btn').count(), 4);
    assert.equal(await h.win.locator('.flt-btn.on').count(), 1);
    assert.equal((await h.cell('B1')).position, 'sticky');
    assert.equal((await h.cell('A5')).position, 'sticky');
    assert.notEqual((await h.cell('B5')).position, 'sticky');

    /* Terugloop en rijhoogte. */
    assert.ok((await h.cell('E2')).h > 40, 'de rij groeit mee met de tekst');
    assert.ok((await h.cell('A6')).h >= 60, 'de ingestelde rijhoogte geldt');

    /* Grafiek: getekend als SVG met de reeksen uit het bereik. */
    const svg = await h.win.innerHTML('.chart[data-id="g1"] .chart-body');
    assert.match(svg, /^<svg/);
    for (const text of ['>Omzet</text>', '>Q1</text>', '>Noord</text>', '>Zuid</text>']) assert.ok(svg.includes(text), text);

    /* Een waarde wijzigen tekent de grafiek opnieuw en bewaart alles in het bestand. */
    await h.type('B2', '9000');
    await until(async () => (await h.win.innerHTML('.chart[data-id="g1"] .chart-body')).includes('>10.000</text>'), 'grafiek volgt de cellen');
    await until(() => h.saved().cells.B2.v === '9000', 'automatisch opslaan');
    const s = h.saved();
    assert.deepEqual(s.merges, [{ r: 6, c: 0, rs: 2, cs: 3 }]);
    assert.deepEqual(s.freeze, { rows: 1, cols: 1 });
    assert.equal(s.cf.length, 3);
    assert.deepEqual(s.valid[0].list, ['Ja', 'Nee']);
    assert.deepEqual(s.filter, { range: 'A1:D4', hide: { 0: ['Oost'] } });
    assert.equal(s.charts[0].title, 'Omzet');
    assert.deepEqual(s.rowH, { 5: 60 });
    assert.deepEqual(s.cells.A8.s.bd.b, line);
    assert.deepEqual(s.cells.E2.s, { wrap: 1, va: 'top' });
  } finally {
    await h.close();
  }
});

test('een oud bestand zonder de nieuwe velden opent gewoon en krijgt ze erbij', async () => {
  const h = await openSheet({ sheets: [{ name: 'Oud', rows: 50, cols: 10, cells: { A1: { v: 'Huur' }, B1: { v: '750' }, B2: { v: '=B1*12' } } }], active: 0 }, 'Oud');
  try {
    assert.equal((await h.cell('B2')).text, '9000');
    const s = await h.sheet();
    assert.deepEqual([s.merges, s.cf, s.valid, s.charts, s.filter, s.freeze, s.rowH, s.colW], [[], [], [], [], null, { rows: 0, cols: 0 }, {}, {}]);
    await h.type('A3', 'Nieuw');
    await until(() => h.saved().cells.A3 && h.saved().merges, 'opslaan met de nieuwe velden');
  } finally {
    await h.close();
  }
});

test('samengevoegde cellen: samenvoegen, selecteren, kopiëren, invoegen en splitsen', async () => {
  const h = await openSheet({ sheets: [sheet()], active: 0 }, 'Samenvoegen');
  try {
    /* Samenvoegen en centreren bewaart alleen de eerste waarde. */
    await h.goto('A6');
    await h.win.keyboard.type('Titel');
    await h.win.keyboard.press('Tab');
    await h.win.keyboard.type('weg');
    await h.win.keyboard.press('Enter');
    await h.goto('A6:C6');
    await h.win.click('#btn-merge');
    let s = await h.sheet();
    assert.deepEqual(s.merges, [{ r: 5, c: 0, rs: 1, cs: 3 }]);
    assert.deepEqual(s.cells.A6, { v: 'Titel', s: { al: 'center' } });
    assert.equal(s.cells.B6, undefined);
    assert.equal((await h.cell('A6')).colSpan, 3);
    assert.ok(Math.abs((await h.cell('A6')).w - 300) < 2);
    assert.equal(await h.namebox(), 'A6');

    /* Klikken op een bedekte cel of er met de pijltjes doorheen lopen behandelt het blok als één cel. */
    await h.goto('B6');
    assert.equal(await h.namebox(), 'A6');
    await h.win.keyboard.press('ArrowRight');
    assert.equal(await h.namebox(), 'D6');
    await h.win.keyboard.press('ArrowLeft');
    assert.equal(await h.namebox(), 'A6');
    await h.goto('B5');
    await h.win.keyboard.press('ArrowDown');
    assert.equal(await h.namebox(), 'A6');
    await h.win.keyboard.press('ArrowDown');
    assert.equal(await h.namebox(), 'A7');

    /* Een selectie die het blok raakt, rekt op tot het hele blok. */
    await h.goto('B5:B6');
    assert.equal(await h.namebox(), 'A5:C6');

    /* Typen in het blok komt in de linkerbovencel. */
    await h.type('C6', 'Kop');
    assert.equal((await h.sheet()).cells.A6.v, 'Kop');

    /* Kopiëren en plakken neemt de samenvoeging mee. */
    await h.goto('A6');
    const text = await h.copy();
    assert.equal(text, 'Kop\t\t');
    await h.goto('E10');
    await h.paste(text);
    s = await h.sheet();
    assert.deepEqual(s.merges, [{ r: 5, c: 0, rs: 1, cs: 3 }, { r: 9, c: 4, rs: 1, cs: 3 }]);
    assert.equal(s.cells.E10.v, 'Kop');
    assert.equal((await h.cell('E10')).colSpan, 3);

    /* Rijen en kolommen invoegen en verwijderen schuift en rekt de blokken. */
    await h.goto('A1');
    await h.menu('Invoegen', 'Rij erboven');
    assert.deepEqual((await h.sheet()).merges.map((m) => m.r), [6, 10]);
    await h.goto('B3');
    await h.menu('Invoegen', 'Kolom links');
    assert.deepEqual((await h.sheet()).merges, [{ r: 6, c: 0, rs: 1, cs: 4 }, { r: 10, c: 5, rs: 1, cs: 3 }]);
    await h.goto('B3');
    await h.menu('Invoegen', 'Kolom verwijderen');
    assert.deepEqual((await h.sheet()).merges[0], { r: 6, c: 0, rs: 1, cs: 3 });
    await h.win.keyboard.press('Control+z');
    await h.win.keyboard.press('Control+z');
    await h.win.keyboard.press('Control+z');
    assert.deepEqual((await h.sheet()).merges.map((m) => [m.r, m.c]), [[5, 0], [9, 4]]);

    /* Sorteren over een samenvoeging wordt geweigerd; splitsen heft hem op. */
    await h.goto('A2:C6');
    await h.win.click('#btn-sort-asc');
    assert.match(await h.win.textContent('.toast'), /samengevoegde cellen/);
    await h.goto('A6');
    await h.menu('Opmaak', 'Samenvoeging opheffen');
    s = await h.sheet();
    assert.deepEqual(s.merges, [{ r: 9, c: 4, rs: 1, cs: 3 }]);
    assert.equal((await h.cell('A6')).colSpan, 1);
    assert.equal((await h.cell('B6')).hidden, false);

    /* Een blok plakken over een samenvoeging heft die op. */
    await h.goto('E9');
    await h.paste('1\t2\n3\t4');
    s = await h.sheet();
    assert.deepEqual(s.merges, []);
    assert.deepEqual([s.cells.E10.v, s.cells.F10.v], ['3', '4']);
  } finally {
    await h.close();
  }
});

test('celranden: alle, buitenrand, dikte en stijl, geen', async () => {
  const h = await openSheet({ sheets: [sheet()], active: 0 }, 'Randen');
  try {
    await h.goto('B2:C3');
    await h.win.click('#btn-borders');
    assert.equal(await h.win.locator('.bd-btn').count(), 10);
    await h.win.click('[data-border="all"]');
    let s = await h.sheet();
    const thin = { w: 1, st: 'solid', c: '#000000' };
    assert.deepEqual(s.cells.B2.s.bd, { t: thin, l: thin, r: thin, b: thin });
    assert.deepEqual(s.cells.C3.s.bd, { r: thin, b: thin });
    assert.equal((await h.cell('B2')).borderBottom, '1px solid rgb(0, 0, 0)');
    assert.equal((await h.cell('C3')).borderRight, '1px solid rgb(0, 0, 0)');
    /* De bovenrand van B2 staat op het scherm als onderrand van B1, de linkerrand als rechterrand van A2. */
    assert.equal((await h.cell('B1')).borderBottom, '1px solid rgb(0, 0, 0)');
    assert.equal((await h.cell('A2')).borderRight, '1px solid rgb(0, 0, 0)');
    assert.notEqual((await h.cell('D1')).borderBottom, '1px solid rgb(0, 0, 0)');

    /* Dikke rode stippellijn als onderrand. */
    await h.goto('B5:D5');
    await h.win.click('#btn-borders');
    await h.win.selectOption('.bd-row select', { label: 'Dik' });
    await h.win.click('.bd-colors .swatch[title="#c8325e"]');
    await h.win.click('[data-border="bottom"]');
    assert.deepEqual((await h.sheet()).cells.C5.s.bd, { b: { w: 3, st: 'solid', c: '#c8325e' } });
    assert.equal((await h.cell('C5')).borderBottom, '3px solid rgb(200, 50, 94)');
    assert.ok(Math.abs((await h.cell('C5')).h - (await h.cell('C6')).h) < 0.5, 'een dikke rand maakt de rij niet hoger');

    /* Buitenrand met een dubbele lijn. */
    await h.goto('F2:G4');
    await h.win.click('#btn-borders');
    await h.win.selectOption('.bd-row select', { label: 'Dubbel' });
    await h.win.click('[data-border="outer"]');
    s = await h.sheet();
    assert.deepEqual(Object.keys(s.cells.F2.s.bd).sort(), ['l', 't']);
    assert.deepEqual(Object.keys(s.cells.G4.s.bd).sort(), ['b', 'r']);
    assert.equal(s.cells.F3.s.bd.l.st, 'double');
    assert.equal(s.cells.G3.s.bd.t, undefined);

    /* Geen randen haalt ze weg, ook de lijnen die bij een buurcel waren opgeslagen. */
    await h.goto('B2:C3');
    await h.win.click('#btn-borders');
    await h.win.click('[data-border="none"]');
    s = await h.sheet();
    assert.equal(s.cells.B2.s, undefined);
    assert.equal(s.cells.C3.s, undefined);
    assert.notEqual((await h.cell('B1')).borderBottom, '1px solid rgb(0, 0, 0)');
    await h.win.keyboard.press('Control+z');
    assert.equal((await h.cell('B2')).borderBottom, '1px solid rgb(0, 0, 0)');
  } finally {
    await h.close();
  }
});

test('grafieken: invoegen, bewerken, verplaatsen, formaat, exporteren en verwijderen', async () => {
  const h = await openSheet({ sheets: [sheet()], active: 0 }, 'Grafiek');
  const { win } = h;
  try {
    await h.goto('A1:D4');
    await win.click('#btn-chart');
    /* Koppen worden herkend en het voorbeeld tekent meteen. */
    assert.equal(await win.inputValue('#ch-range'), 'A1:D4');
    assert.equal(await win.isChecked('#ch-header-row'), true);
    assert.equal(await win.isChecked('#ch-header-col'), true);
    assert.match(await win.innerHTML('.chart-preview'), />Noord<\/text>/);
    assert.deepEqual(await win.locator('#ch-type option').allTextContents(), ['Kolommen', 'Staven', 'Lijnen', 'Vlakken', 'Cirkel', 'Ring', 'Spreiding']);
    await win.fill('#ch-title', 'Omzet per regio');
    await win.fill('#ch-xtitle', 'Regio');
    await win.fill('#ch-ytitle', 'Euro');
    assert.match(await win.innerHTML('.chart-preview'), />Omzet per regio<\/text>/);
    await win.click('.dlg-foot .btn.primary');
    await win.waitForSelector('.chart.on');
    let s = await h.sheet();
    assert.equal(s.charts.length, 1);
    const id = s.charts[0].id;
    assert.deepEqual(
      { ...s.charts[0], id: 0, x: 0, y: 0 },
      { id: 0, type: 'column', range: 'A1:D4', title: 'Omzet per regio', xTitle: 'Regio', yTitle: 'Euro', legend: 'auto', palette: 'pillar', headerRow: true, headerCol: true, byRows: false, stacked: false, labels: false, x: 0, y: 0, w: 480, h: 300 }
    );
    let svg = await win.innerHTML('.chart .chart-body');
    for (const text of ['>Omzet per regio</text>', '>Regio</text>', '>Euro</text>', '>Q3</text>', '>Oost</text>']) assert.ok(svg.includes(text), text);
    assert.equal((svg.match(/<rect /g) || []).length, 1 + 9 + 3, 'achtergrond, negen kolommen en drie blokjes in de legenda');

    /* Bewerken: andere soort, ander bereik, reeksen in rijen. */
    await win.dblclick('.chart .chart-body', { force: true, position: { x: 30, y: 30 } });
    await win.selectOption('#ch-type', 'line');
    await win.fill('#ch-range', 'A1:C4');
    await win.check('#ch-by-rows');
    await win.selectOption('#ch-legend', 'right');
    await win.selectOption('#ch-palette', 'zee');
    await win.click('.dlg-foot .btn.primary');
    s = await h.sheet();
    assert.deepEqual([s.charts[0].type, s.charts[0].range, s.charts[0].byRows, s.charts[0].legend, s.charts[0].palette, s.charts[0].id], ['line', 'A1:C4', true, 'right', 'zee', id]);
    svg = await win.innerHTML('.chart .chart-body');
    assert.ok(svg.includes('>Zuid</text>') && svg.includes('>Q2</text>') && !svg.includes('>Q3</text>'));
    assert.ok((svg.match(/<path /g) || []).length >= 3, 'drie lijnen');

    /* Een ongeldig bereik wordt geweigerd en verandert niets. */
    await win.click('.chart [data-act="edit"]', { force: true });
    await win.fill('#ch-range', 'geen bereik');
    await win.click('.dlg-foot .btn.primary');
    assert.match(await win.textContent('.toast'), /niet geldig/);
    assert.equal((await h.sheet()).charts[0].range, 'A1:C4');

    /* Verplaatsen door te slepen, formaat wijzigen aan de hoek. */
    const before = (await h.sheet()).charts[0];
    const box = await win.locator('.chart').boundingBox();
    await win.mouse.move(box.x + 60, box.y + 60);
    await win.mouse.down();
    await win.mouse.move(box.x + 100, box.y + 130, { steps: 4 });
    await win.mouse.up();
    let now = (await h.sheet()).charts[0];
    assert.deepEqual([now.x - before.x, now.y - before.y, now.w, now.h], [40, 70, 480, 300]);
    const corner = await win.locator('.chart-handle.se').boundingBox();
    await win.mouse.move(corner.x + 5, corner.y + 5);
    await win.mouse.down();
    await win.mouse.move(corner.x + 5 - 80, corner.y + 5 + 40, { steps: 4 });
    await win.mouse.up();
    now = (await h.sheet()).charts[0];
    assert.deepEqual([now.w, now.h], [400, 340]);
    assert.match(await win.innerHTML('.chart .chart-body'), /viewBox="0 0 400 340"/);

    /* Rijen invoegen boven de gegevens schuift het bereik van de grafiek mee. */
    await h.goto('A1');
    await h.menu('Invoegen', 'Rij erboven');
    assert.equal((await h.sheet()).charts[0].range, 'A2:C5');
    await win.keyboard.press('Control+z');
    assert.equal((await h.sheet()).charts[0].range, 'A1:C4');

    /* Exporteren als SVG en als PNG. */
    const out = path.join(h.dir, 'grafiek.svg');
    await answerSave(h.app, out);
    await win.click('.chart [data-act="more"]', { force: true });
    await win.click('.menu-item:has-text("als SVG")');
    await until(() => fs.existsSync(out), 'SVG-export');
    assert.match(fs.readFileSync(out, 'utf8'), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^]*Omzet per regio[^]*<\/svg>$/);
    const png = path.join(h.dir, 'grafiek.png');
    await answerSave(h.app, png);
    await win.click('.chart [data-act="more"]', { force: true });
    await win.click('.menu-item:has-text("als PNG")');
    await until(() => fs.existsSync(png) && fs.statSync(png).size > 2000, 'PNG-export');
    const bytes = fs.readFileSync(png);
    assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [800, 680], 'dubbele resolutie');

    /* In de afdruk en in de pdf staat de grafiek onder de tabel. */
    const print = await win.evaluate(() => window.PillarSheetsApp.printHtml());
    assert.match(print, /<table>[^]*<\/table><div class="print-chart"[^>]*><svg/);
    const pdf = path.join(h.dir, 'blad.pdf');
    await answerSave(h.app, pdf);
    await h.menu('Bestand', 'Exporteren als pdf');
    await until(() => fs.existsSync(pdf) && fs.statSync(pdf).size > 3000, 'pdf-export');

    /* Dupliceren, verwijderen met Delete en terughalen met ongedaan maken. */
    await win.click('.chart [data-act="more"]', { force: true });
    await win.click('.menu-item:has-text("Dupliceren")');
    assert.equal((await h.sheet()).charts.length, 2);
    await win.keyboard.press('Delete');
    assert.equal((await h.sheet()).charts.length, 1);
    assert.equal(await win.locator('.chart').count(), 1);
    await win.keyboard.press('Control+z');
    assert.equal(await win.locator('.chart').count(), 2);
    await until(() => h.saved().charts.length === 2, 'grafieken in het bestand');
  } finally {
    await h.close();
  }
});

test('voorwaardelijke opmaak: regels maken, volgorde, verwijderen', async () => {
  const h = await openSheet({ sheets: [sheet()], active: 0 }, 'Opmaak');
  const { win } = h;
  try {
    await h.goto('B2:D4');
    await h.menu('Opmaak', 'Voorwaardelijke opmaak');
    assert.equal(await win.inputValue('#cf-range'), 'B2:D4');
    assert.match(await win.textContent('.cf-list'), /nog geen regels/);
    assert.equal(await win.locator('#cf-kind option').count(), 22);

    /* Groter dan 250 → groen. */
    await win.selectOption('#cf-kind', 'gt');
    await win.fill('#cf-v1', '250');
    await win.selectOption('#cf-look', { label: 'Groen' });
    await win.click('#cf-add');
    assert.equal((await h.cell('D2')).bg, 'rgb(205, 235, 230)');
    assert.equal((await h.cell('B2')).bg, 'rgba(0, 0, 0, 0)');

    /* Tussen heeft twee waarden nodig. */
    await win.selectOption('#cf-kind', 'between');
    assert.equal(await win.isVisible('#cf-v2'), true);
    await win.fill('#cf-v1', '100');
    await win.fill('#cf-v2', '');
    await win.click('#cf-add');
    assert.match(await win.textContent('.toast'), /waarde van de voorwaarde/);
    await win.fill('#cf-v2', '500');
    await win.selectOption('#cf-look', { label: 'Geel' });
    await win.click('#cf-add');
    /* De nieuwste regel staat bovenaan en wint. */
    assert.equal((await h.cell('D2')).bg, 'rgb(251, 237, 196)');
    assert.deepEqual(await win.locator('.cf-what').allTextContents(), ['Tussen 100 en 500', 'Groter dan 250']);
    /* De tweede regel hoger zetten draait de uitkomst om. */
    await win.locator('.cf-rule').nth(1).locator('button[aria-label="Regel hoger zetten"]').click();
    assert.equal((await h.cell('D2')).bg, 'rgb(205, 235, 230)');
    assert.equal((await h.cell('B2')).bg, 'rgb(251, 237, 196)');

    /* Dubbele waarden, kleurenschaal en gegevensbalken. */
    await win.fill('#cf-range', 'A1:A9');
    await win.selectOption('#cf-kind', 'dup');
    assert.equal(await win.isVisible('#cf-v1'), false);
    await win.selectOption('#cf-look', { label: 'Vette rode tekst' });
    await win.click('#cf-add');
    await win.fill('#cf-range', 'C2:C4');
    await win.selectOption('#cf-kind', 'scale');
    await win.selectOption('#cf-look', { label: 'Wit – groen' });
    await win.click('#cf-add');
    await win.fill('#cf-range', 'D2:D4');
    await win.selectOption('#cf-kind', 'bar');
    await win.click('#cf-add');
    assert.equal(await win.locator('.cf-rule').count(), 5);
    await win.click('.dlg-foot .btn.primary');

    assert.equal((await h.cell('C4')).bg, 'rgb(14, 143, 126)');
    assert.match((await h.cell('D4')).bgSize, /^100%/);
    assert.equal((await h.cell('A2')).weight, '400');
    await h.type('A6', 'noord');
    assert.equal((await h.cell('A2')).weight, '700', 'Noord en noord zijn dubbel');
    assert.equal((await h.cell('A6')).color, 'rgb(200, 50, 94)');

    const s = await h.sheet();
    assert.deepEqual(s.cf.map((r) => [r.range, r.kind, r.op || '']), [
      ['D2:D4', 'bar', ''], ['C2:C4', 'scale', ''], ['A1:A9', 'cell', 'dup'], ['B2:D4', 'cell', 'gt'], ['B2:D4', 'cell', 'between'],
    ]);
    assert.deepEqual(s.cf[3], { range: 'B2:D4', kind: 'cell', op: 'gt', s: { bg: '#cdebe6', c: '#085a4f' }, v1: '250' });

    /* Een regel verwijderen; alles in één keer ongedaan maken. */
    await h.menu('Opmaak', 'Voorwaardelijke opmaak');
    await win.locator('.cf-rule').first().locator('button[aria-label="Regel verwijderen"]').click();
    await win.click('.dlg-foot .btn.primary');
    assert.equal((await h.cell('D4')).bgImage, 'none');
    await win.keyboard.press('Control+z');
    assert.match((await h.cell('D4')).bgImage, /linear-gradient/);

    /* De afdruk neemt de kleuren mee. */
    const print = await win.evaluate(() => window.PillarSheetsApp.printHtml());
    assert.match(print, /background: rgb\(14, 143, 126\)/);
  } finally {
    await h.close();
  }
});

test('titels blokkeren, tekstterugloop, rijhoogte en kolombreedte', async () => {
  const rows = [['Naam', 'Stad', 'Uren', 'Opmerking']];
  for (let i = 1; i <= 60; i++) rows.push(['Persoon ' + i, i % 2 ? 'Zwolle' : 'Assen', i, '']);
  const h = await openSheet({ sheets: [{ name: 'Blad1', rows: 100, cols: 26, cells: cells(rows) }], active: 0 }, 'Blokkeren');
  const { win } = h;
  const scroll = (top, left) => win.evaluate(([t, l]) => {
    const w = document.getElementById('wrap');
    w.scrollTop = t;
    w.scrollLeft = l;
  }, [top, left]);
  try {
    /* Blokkeren tot aan B2: rij 1 en kolom A blijven staan bij het schuiven. */
    await h.goto('B2');
    await h.menu('Beeld', 'Blokkeren tot aan cel B2');
    assert.deepEqual((await h.sheet()).freeze, { rows: 1, cols: 1 });
    const a1 = await h.cell('A1');
    const b1 = await h.cell('B1');
    const a30 = await h.cell('A30');
    await scroll(400, 250);
    await win.waitForTimeout(100);
    assert.deepEqual([(await h.cell('A1')).x, (await h.cell('A1')).y], [a1.x, a1.y], 'de hoekcel blijft staan');
    assert.equal((await h.cell('B1')).y, b1.y, 'de koprij blijft boven');
    assert.equal((await h.cell('B1')).x, b1.x - 250, 'maar schuift wel opzij');
    assert.equal((await h.cell('A30')).x, a30.x, 'kolom A blijft links');
    assert.equal((await h.cell('A30')).y, a30.y - 400);
    /* De selectie volgt de vastgezette cel. */
    await h.goto('A1');
    const selBox = await win.locator('#sel-active').boundingBox();
    const cellBox = await h.cell('A1');
    assert.ok(Math.abs(selBox.x - cellBox.x) < 3 && Math.abs(selBox.y - cellBox.y) < 3, 'selectiekader ligt op de vaste cel');
    /* Naar een cel springen houdt haar buiten het vaste deel. */
    await h.goto('C40');
    const c40 = await h.cell('C40');
    const head = await h.cell('C1');
    assert.ok(c40.y >= head.y + head.h - 1, 'de cel staat onder de vaste rij');
    assert.ok(c40.x >= (await h.cell('A40')).x + 100 - 1, 'en rechts van de vaste kolom');

    /* Alleen de bovenste rij, dan opheffen. */
    await h.menu('Beeld', 'Bovenste rij blokkeren');
    assert.deepEqual((await h.sheet()).freeze, { rows: 1, cols: 0 });
    assert.notEqual((await h.cell('A30')).position, 'sticky');
    await h.menu('Beeld', 'Blokkering opheffen');
    assert.deepEqual((await h.sheet()).freeze, { rows: 0, cols: 0 });
    assert.notEqual((await h.cell('B1')).position, 'sticky');
    await scroll(0, 0);

    /* Tekstterugloop laat de rij meegroeien; uitzetten maakt haar weer laag. */
    await h.type('D2', 'Een lange opmerking die niet op één regel in de kolom past');
    const low = (await h.cell('D2')).h;
    await h.goto('D2');
    await win.click('#btn-wrap');
    assert.equal((await h.sheet()).cells.D2.s.wrap, 1);
    assert.ok((await h.cell('D2')).h > low * 2, 'de rij is hoger geworden');
    assert.equal(await win.getAttribute('#btn-wrap', 'class'), 'tb-btn on');
    await win.click('#btn-wrap');
    assert.equal((await h.cell('D2')).h, low);

    /* Kolombreedte passend maken. */
    await h.goto('D2');
    await h.menu('Opmaak', 'Kolombreedte passend maken');
    assert.ok((await h.sheet()).colW[3] > 250, 'kolom D past om de lange tekst');

    /* Rijhoogte slepen en weer automatisch maken. */
    const handle = await win.locator('.row-resize[data-r="2"]').boundingBox();
    await win.mouse.move(handle.x + 10, handle.y + 4);
    await win.mouse.down();
    await win.mouse.move(handle.x + 10, handle.y + 4 + 36, { steps: 3 });
    await win.mouse.up();
    assert.equal((await h.sheet()).rowH[2], low + 36);
    assert.equal((await h.cell('A3')).h, low + 36);
    await h.goto('A3');
    await h.menu('Opmaak', 'Rijhoogte automatisch');
    assert.deepEqual((await h.sheet()).rowH, {});
    assert.equal((await h.cell('A3')).h, low);

    /* Verticaal uitlijnen. */
    await win.click('#btn-valign');
    await win.click('.menu-item:has-text("Boven")');
    assert.equal((await h.sheet()).cells.A3.s.va, 'top');
  } finally {
    await h.close();
  }
});

test('filter, sorteren vanuit het filter en gegevensvalidatie', async () => {
  const rows = [['Naam', 'Stad', 'Uren'], ['An', 'Zwolle', 12], ['Bo', 'Assen', 30], ['Cy', 'Zwolle', 8], ['Di', 'Meppel', 21]];
  const h = await openSheet({ sheets: [{ name: 'Blad1', rows: 100, cols: 26, cells: cells(rows) }], active: 0 }, 'Filter');
  const { win } = h;
  const hiddenRows = () => win.evaluate(() => [...document.querySelector('#grid tbody').rows].map((tr, i) => (tr.hidden ? i + 1 : 0)).filter(Boolean));
  try {
    /* Filter aanzetten vanuit één cel pakt de hele tabel. */
    await h.goto('B3');
    await win.click('#btn-filter');
    assert.deepEqual((await h.sheet()).filter, { range: 'A1:C5', hide: {} });
    assert.equal(await win.locator('.flt-btn').count(), 3);

    await win.click('.flt-btn[data-c="1"]');
    assert.deepEqual(await win.locator('.flt-list .flt-opt span').allTextContents(), ['Assen', 'Meppel', 'Zwolle']);
    await win.click('.flt-opt:has-text("Zwolle") input');
    await win.click('#flt-apply');
    assert.deepEqual(await hiddenRows(), [2, 4]);
    assert.deepEqual((await h.sheet()).filter.hide, { 1: ['Zwolle'] });
    assert.equal(await win.locator('.flt-btn.on').count(), 1);

    /* Pijltjes slaan verborgen rijen over; kopiëren neemt ze niet mee. */
    await h.goto('A1');
    await win.keyboard.press('ArrowDown');
    assert.equal(await h.namebox(), 'A3');
    await win.keyboard.press('ArrowDown');
    assert.equal(await h.namebox(), 'A5');
    await h.goto('A1:C5');
    assert.equal(await h.copy(), 'Naam\tStad\tUren\nBo\tAssen\t30\nDi\tMeppel\t21');

    /* Tweede kolom erbij filteren, daarna alles weer tonen. */
    await win.click('.flt-btn[data-c="0"]');
    await win.click('.flt-opt:has-text("Bo") input');
    await win.click('#flt-apply');
    assert.deepEqual(await hiddenRows(), [2, 3, 4]);
    await win.click('.flt-btn[data-c="0"]');
    assert.equal(await win.isChecked('.flt-all input'), false);
    await win.click('.flt-all input');
    await win.click('#flt-apply');
    await win.click('.flt-btn[data-c="1"]');
    await win.click('.flt-all input');
    await win.click('#flt-apply');
    assert.deepEqual(await hiddenRows(), []);
    assert.deepEqual((await h.sheet()).filter.hide, {});

    /* Sorteren vanuit het filter laat de koprij staan. */
    await win.click('.flt-btn[data-c="2"]');
    await win.click('.flt-menu .menu-item:has-text("Z naar A")');
    let s = await h.sheet();
    assert.deepEqual(['A1', 'A2', 'A3', 'A4', 'A5'].map((a) => s.cells[a].v), ['Naam', 'Bo', 'Di', 'An', 'Cy']);

    /* Filter uit. */
    await win.click('#btn-filter');
    assert.equal((await h.sheet()).filter, null);
    assert.equal(await win.locator('.flt-btn').count(), 0);

    /* Keuzelijst: alleen waarden uit de lijst, kiezen met het knopje. */
    await h.goto('D2:D5');
    await h.menu('Gegevens', 'Gegevensvalidatie');
    assert.equal(await win.inputValue('#dv-range'), 'D2:D5');
    await win.fill('#dv-values', 'Open\nBezig\nKlaar');
    await win.click('.dlg-foot .btn.primary');
    assert.deepEqual((await h.sheet()).valid, [{ range: 'D2:D5', type: 'list', strict: 1, list: ['Open', 'Bezig', 'Klaar'] }]);
    await h.type('D2', 'Misschien');
    assert.match(await win.textContent('.toast'), /mag hier niet/);
    assert.equal((await h.sheet()).cells.D2, undefined);
    await h.type('D2', 'bezig');
    assert.equal((await h.sheet()).cells.D2.v, 'bezig');
    await h.goto('D3');
    assert.equal(await win.isVisible('#dv-btn'), true);
    await win.click('#dv-btn');
    assert.deepEqual(await win.locator('.menu .menu-item').allTextContents(), ['Open', 'Bezig', 'Klaar']);
    await win.click('.menu-item:has-text("Klaar")');
    assert.equal((await h.sheet()).cells.D3.v, 'Klaar');
    await h.goto('C3');
    assert.equal(await win.isVisible('#dv-btn'), false);

    /* Lijst uit een bereik, en een getal met grenzen dat alleen waarschuwt. */
    await h.goto('E2:E5');
    await h.menu('Gegevens', 'Gegevensvalidatie');
    await win.fill('#dv-src', 'B2:B5');
    await win.click('.dlg-foot .btn.primary');
    await h.goto('E2');
    await win.click('#dv-btn');
    assert.deepEqual((await win.locator('.menu .menu-item').allTextContents()).sort(), ['Assen', 'Meppel', 'Zwolle']);
    await win.keyboard.press('Escape');
    await h.goto('C2:C5');
    await h.menu('Gegevens', 'Gegevensvalidatie');
    await win.selectOption('#dv-type', 'whole');
    await win.fill('#dv-min', '0');
    await win.fill('#dv-max', '40');
    await win.uncheck('#dv-strict');
    await win.click('.dlg-foot .btn.primary');
    s = await h.sheet();
    assert.deepEqual(s.valid[0], { range: 'C2:C5', type: 'whole', strict: 0, min: 0, max: 40 });
    await h.type('C2', '99');
    assert.equal((await h.sheet()).cells.C2.v, '99', 'zonder weigeren blijft de waarde staan');
    assert.match((await h.cell('C2')).cls, /invalid/);
    assert.doesNotMatch((await h.cell('C3')).cls, /invalid/);

    /* Validatie verwijderen. */
    await h.goto('C2');
    await h.menu('Gegevens', 'Gegevensvalidatie');
    await win.click('.dlg-foot .btn.left');
    assert.deepEqual((await h.sheet()).valid.map((v) => v.range), ['E2:E5', 'D2:D5']);
    assert.doesNotMatch((await h.cell('C2')).cls, /invalid/);
  } finally {
    await h.close();
  }
});

test('zoeken en vervangen', async () => {
  const rows = [['Huur', 750, '=B1*12'], ['Verhuur', 'huur', ''], ['Gas', 120, '=B3*12'], ['HUUR totaal', '', '=B1+B3']];
  const h = await openSheet({ sheets: [{ name: 'Blad1', rows: 100, cols: 26, cells: cells(rows) }], active: 0 }, 'Zoeken');
  const { win } = h;
  try {
    await h.goto('A1');
    await win.keyboard.press('Control+f');
    assert.equal(await win.isVisible('#findbar'), true);
    await win.keyboard.type('huur');
    await win.keyboard.press('Enter');
    assert.equal(await win.textContent('#find-count'), '2 van 4');
    assert.equal(await h.namebox(), 'A2');
    await win.keyboard.press('Enter');
    assert.equal(await h.namebox(), 'B2');
    await win.keyboard.press('Enter');
    assert.equal(await h.namebox(), 'A4');
    await win.keyboard.press('Enter');
    assert.equal(await h.namebox(), 'A1', 'na de laatste begint het weer bovenaan');
    await win.keyboard.press('Shift+Enter');
    assert.equal(await h.namebox(), 'A4');

    /* Hele cel en hoofdlettergevoelig. */
    await win.check('#find-whole');
    await win.click('#find-next');
    assert.equal(await win.textContent('#find-count'), '1 van 2');
    await win.check('#find-case');
    await win.click('#find-next');
    assert.equal(await win.textContent('#find-count'), '1 van 1');
    assert.equal(await h.namebox(), 'B2');
    await win.uncheck('#find-whole');
    await win.uncheck('#find-case');

    /* Zoeken vindt ook uitkomsten van formules. */
    await win.fill('#find-text', '9000');
    await win.click('#find-next');
    assert.equal(await h.namebox(), 'C1');
    await win.fill('#find-text', 'bestaat niet');
    await win.click('#find-next');
    assert.equal(await win.textContent('#find-count'), 'Niet gevonden');

    /* Eén vervangen, dan alles. */
    await win.keyboard.press('Control+h');
    await win.fill('#find-text', 'huur');
    await win.fill('#find-repl', 'koop');
    await h.goto('A1');
    await win.click('#find-one');
    let s = await h.sheet();
    assert.equal(s.cells.A1.v, 'koop');
    assert.equal(s.cells.A2.v, 'Verhuur');
    assert.equal(await h.namebox(), 'A2');
    await win.click('#find-all');
    assert.equal(await win.textContent('#find-count'), '3 cellen aangepast');
    s = await h.sheet();
    assert.deepEqual([s.cells.A2.v, s.cells.B2.v, s.cells.A4.v], ['Verkoop', 'koop', 'koop totaal']);

    /* Vervangen werkt ook in formules; ongedaan maken zet alles terug. */
    await win.fill('#find-text', 'B1');
    await win.fill('#find-repl', 'B3');
    await win.click('#find-all');
    s = await h.sheet();
    assert.deepEqual([s.cells.C1.v, s.cells.C4.v], ['=B3*12', '=B3+B3']);
    assert.equal((await h.cell('C1')).text, '1440');
    await win.click('#find-close');
    assert.equal(await win.isVisible('#findbar'), false);
    await win.keyboard.press('Control+z');
    assert.equal((await h.sheet()).cells.C1.v, '=B1*12');
    await win.keyboard.press('Control+z');
    assert.equal((await h.sheet()).cells.A4.v, 'HUUR totaal');
  } finally {
    await h.close();
  }
});

test('tijden, nieuwe functies en de afdruk met samenvoegingen en randen', async () => {
  const h = await openSheet({ sheets: [sheet()], active: 0 }, 'Afdruk');
  const { win } = h;
  try {
    await h.type('F1', '9:30');
    await h.type('F2', '17:00');
    await h.type('F3', '=F2-F1');
    await h.type('F4', '05-03-2027 14:30');
    await h.type('F5', '=SOMMEN.ALS(B2:B4;A2:A4;"<>Oost";B2:B4;">100")');
    await h.type('F6', '=ALS.VOORWAARDEN(B2>500;"veel";WAAR;"weinig")');
    await h.type('F7', '=TEKST(B4;"0,00")&" euro"');
    const s = await h.sheet();
    assert.equal(s.cells.F1.s.fmt, 'time');
    assert.equal(s.cells.F4.s.fmt, 'datetime');
    assert.equal(s.cells.F3.s.fmt, 'time', 'een verschil van tijden is een tijd');
    assert.equal((await h.cell('F1')).text, '09:30');
    assert.equal((await h.cell('F3')).text, '07:30');
    assert.equal((await h.cell('F4')).text, '05-03-2027 14:30');
    assert.equal((await h.cell('F5')).text, '400');
    assert.equal((await h.cell('F6')).text, 'weinig');
    assert.equal((await h.cell('F7')).text, '400,00 euro');
    await h.goto('F1');
    assert.equal(await win.inputValue('#sel-format'), 'time');
    assert.match(await win.locator('#sel-format').innerText(), /Datum en tijd/);

    /* De functielijst noemt de nieuwe functies. */
    await win.click('#btn-functions');
    const docs = await win.textContent('.fn-table');
    for (const name of ['SOMMEN.ALS', 'ALS.VOORWAARDEN', 'BET, IBET, PBET', 'NETTO.WERKDAGEN', 'HORIZ.ZOEKEN', 'TEKST']) assert.ok(docs.includes(name), name);
    await win.click('.dlg-foot .btn.primary');

    /* Afdruk: samenvoeging als colspan, randen aan beide kanten van de lijn, weggefilterde rijen niet. */
    await h.goto('A6');
    await win.keyboard.type('Totaaloverzicht');
    await win.keyboard.press('Enter');
    await h.goto('A6:D6');
    await h.menu('Opmaak', 'Samenvoegen en centreren');
    await h.goto('B2:B3');
    await win.click('#btn-borders');
    await win.click('[data-border="outer"]');
    await h.goto('A1');
    await win.click('#btn-filter');
    await win.click('.flt-btn[data-c="0"]');
    await win.click('.flt-opt:has-text("Zuid") input');
    await win.click('#flt-apply');
    const print = await win.evaluate(() => {
      const html = window.PillarSheetsApp.printHtml();
      const rows = [...document.querySelectorAll('#print-area tr')];
      const cell = (r, c) => rows[r].cells[c];
      return {
        html,
        rows: rows.map((tr) => tr.cells[0].textContent),
        merged: [...document.querySelectorAll('#print-area td')].find((td) => td.textContent === 'Totaaloverzicht').colSpan,
        b2: cell(1, 1).style.cssText,
        b1: cell(0, 1).style.borderBottom,
        a2: cell(1, 0).style.borderRight,
        c2: cell(1, 2).style.borderLeft,
      };
    });
    assert.deepEqual(print.rows, ['Regio', 'Noord', 'Oost', '', 'Totaaloverzicht', '']);
    assert.ok(print.merged >= 4);
    assert.match(print.b2, /border-top: 1px solid rgb\(0, 0, 0\)/);
    assert.match(print.b2, /border-left: 1px solid rgb\(0, 0, 0\)/);
    assert.equal(print.b1, '1px solid rgb(0, 0, 0)');
    assert.equal(print.a2, '1px solid rgb(0, 0, 0)');
    assert.equal(print.c2, '1px solid rgb(0, 0, 0)');
    assert.ok(!print.html.includes('Zuid'));

    /* CSV-export werkt nog zoals voorheen. */
    const csv = path.join(h.dir, 'uit.csv');
    await answerSave(h.app, csv);
    await h.menu('Bestand', 'exporteren als CSV');
    await until(() => fs.existsSync(csv), 'CSV-export');
    assert.match(fs.readFileSync(csv, 'utf8'), /Regio;Q1;Q2;Q3;;09:30/);
  } finally {
    await h.close();
  }
});

test('neutrale vorm: een spreadsheet als document en tabellen, en terug', async () => {
  const data = sheet({ merges: [{ r: 5, c: 0, rs: 1, cs: 2 }], charts: [{ id: 'g', type: 'pie', range: 'A1:B4', x: 0, y: 0, w: 400, h: 300, headerRow: true, headerCol: true, title: 'Taart' }] });
  data.cells.A6 = { v: 'Samen', s: { b: 1, bg: '#fbedc4' } };
  data.cells.E2 = { v: '05-03-2027', s: { fmt: 'date' } };
  data.cells.E3 = { v: '=B2/B4', s: { fmt: 'percent' } };
  data.cells.E4 = { v: '=1/0' };
  const second = { name: 'Tarief', rows: 20, cols: 5, cells: { A1: { v: '=Blad1!B2*2' }, B1: { v: 'WAAR' }, A2: { v: '007', s: { fmt: 'text' } } } };
  const h = await openSheet({ sheets: [data, second], active: 0 }, 'Neutraal');
  const { win } = h;
  try {
    const n = await win.evaluate(() => window.Pillar.neutral.to('sheets', { sheets: window.PillarSheetsApp.book().sheets }, 'Titel'));
    assert.deepEqual(n.tables.map((t) => [t.name, t.rows.length]), [['Blad1', 6], ['Tarief', 2]]);
    assert.deepEqual(n.tables[0].rows[0], ['Regio', 'Q1', 'Q2', 'Q3', null]);
    assert.deepEqual(n.tables[0].rows[1], ['Noord', 100, 200, 300, '05-03-2027']);
    assert.deepEqual(n.tables[0].rows[2], ['Oost', 150, 120, 90, 0.25]);
    assert.equal(n.tables[0].rows[3][4], '#DEEL/0!');
    assert.equal(n.tables[0].header, true);
    assert.deepEqual(n.tables[1].rows, [[200, true], ['007', null]]);
    assert.match(n.html, /<h2>Blad1<\/h2><table>/);
    assert.match(n.html, /<td colspan="2" style="font-weight:700;background-color:#fbedc4;">Samen<\/td>/);
    assert.match(n.html, /<td style="text-align:right;">25%<\/td>/);
    assert.match(n.html, /<img src="data:image\/svg\+xml[^"]*" alt="Taart"/);
    assert.match(n.html, /<h2>Tarief<\/h2>/);

    /* Terug naar een spreadsheet: waarden, tekst die tekst blijft en een geldig model. */
    const back = await win.evaluate(() => window.Pillar.neutral.from('sheets', {
      title: 'Uit Write',
      tables: [
        { name: 'Prijs/lijst: 2027', rows: [['Artikel', 'Prijs', 'Op voorraad'], ['Een behoorlijk lange omschrijving', 12.5, true], ['0123', '=SOM(A1)', null], ['12-03-2027', '€ 4,50', '25%']] },
        { name: 'Prijs/lijst: 2027', header: false, rows: [[1, 2]] },
      ],
    }));
    assert.equal(back.active, 0);
    assert.deepEqual(back.sheets.map((s) => s.name), ['Prijs lijst 2027', 'Prijs lijst 2027 2']);
    const s = back.sheets[0];
    assert.deepEqual(s.cells.A1, { v: 'Artikel', s: { b: 1 } });
    assert.deepEqual(s.cells.B2, { v: '12,5' });
    assert.deepEqual(s.cells.C2, { v: 'WAAR' });
    assert.deepEqual(s.cells.A3, { v: '0123', s: { fmt: 'text' } });
    assert.deepEqual(s.cells.B3, { v: '=SOM(A1)', s: { fmt: 'text' } });
    assert.deepEqual(s.cells.A4, { v: '12-03-2027', s: { fmt: 'date' } });
    assert.deepEqual(s.cells.B4, { v: '€ 4,50', s: { fmt: 'currency' } });
    assert.deepEqual(s.cells.C4, { v: '25%', s: { fmt: 'percent' } });
    assert.ok(s.colW[0] > 100, 'brede kolom voor lange tekst');
    assert.deepEqual([s.rows, s.cols, s.merges, s.cf, s.valid, s.charts, s.filter, s.freeze], [100, 26, [], [], [], [], null, { rows: 0, cols: 0 }]);
    assert.equal(back.sheets[1].cells.A1.s, undefined, 'zonder koprij geen vette eerste rij');

    /* Alleen een document: de tabellen komen uit de HTML; leeg geeft een leeg blad. */
    const fromHtml = await win.evaluate(() => window.Pillar.neutral.from('sheets', { title: 'Doc', html: '<h2>Lijst</h2><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2,5</td></tr></table>' }));
    assert.equal(fromHtml.sheets[0].name, 'Lijst');
    assert.deepEqual([fromHtml.sheets[0].cells.A2.v, fromHtml.sheets[0].cells.B2.v], ['1', '2,5']);
    const empty = await win.evaluate(() => window.Pillar.neutral.from('sheets', { title: 'Leeg', html: '' }));
    assert.deepEqual([empty.sheets.length, empty.sheets[0].name, Object.keys(empty.sheets[0].cells).length], [1, 'Blad1', 0]);
  } finally {
    await h.close();
  }
});
