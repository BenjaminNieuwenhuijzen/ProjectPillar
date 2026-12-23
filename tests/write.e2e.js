/* Tests van Pillar Write in de bureaublad-app: pagina's, kop- en voetteksten, pagina-einden,
   inhoudsopgave, voetnoten, stijlen en opmerkingen, en of de pdf op dezelfde plekken breekt als het scherm.
   Uitvoeren met: xvfb-run -a node --test tests/write.e2e.js */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = process.env.PILLAR_APP ? path.resolve(process.env.PILLAR_APP) : path.join(__dirname, '..');
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), 'pillar-' + name + '-'));
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const pillarFile = (title, data) => JSON.stringify({ pillar: 1, type: 'write', title, data });
/* pdftotext (poppler) leest de tekst per pdf-pagina terug; zonder dat programma tellen we alleen de pagina's. */
const HAS_PDFTOTEXT = cp.spawnSync('pdftotext', ['-v']).status === 0;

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

/* Opent een .pillar-bestand met deze inhoud in Write. */
async function openWrite(title, data) {
  const dir = tmp('docs');
  const file = path.join(dir, title + '.pillar');
  fs.writeFileSync(file, pillarFile(title, data));
  const { app, win } = await launch(tmp('data'), [file]);
  await win.waitForURL(/write\.html/);
  await win.waitForFunction(() => window.PillarWrite && document.querySelector('.ab-status'));
  return { app, win, dir, file };
}
const layout = (win) => win.evaluate(() => PillarWrite.layout());
const menu = async (win, name, item) => {
  await win.click('.ab-menu-btn:has-text("' + name + '")');
  await win.click('.menu-item:has-text("' + item + '")');
};
const save = async (win, file) => {
  await win.keyboard.press('Control+s');
  await win.waitForTimeout(250);
  await until(async () => /^Opgeslagen in /.test(await win.textContent('.ab-status')), 'opslaan in het bestand');
  return read(file);
};
/* Zet de cursor in een element, aan het begin of het eind. */
const caret = (win, selector, atEnd) =>
  win.evaluate(([sel, end]) => {
    const node = document.querySelector(sel);
    const r = document.createRange();
    r.selectNodeContents(node);
    r.collapse(!end);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
    document.getElementById('editor').focus();
  }, [selector, !!atEnd]);
/* Selecteert tekens van..tot in het eerste tekstknooppunt van een element. */
const selectText = (win, selector, from, to) =>
  win.evaluate(([sel, a, b]) => {
    const node = document.querySelector(sel);
    const text = document.createTreeWalker(node, NodeFilter.SHOW_TEXT).nextNode();
    const r = document.createRange();
    r.setStart(text, a);
    r.setEnd(text, b);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
    document.getElementById('editor').focus();
  }, [selector, from, to]);

/* De tekst per pagina zoals die op het scherm staat (zonder witruimte, zodat afbrekingen niet meetellen). */
const screenPages = (win) =>
  win.evaluate(() => {
    const editor = document.getElementById('editor');
    const L = PillarWrite.layout();
    const top = editor.getBoundingClientRect().top;
    const pages = [];
    for (let i = 0; i < L.pages; i++) pages.push('');
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const re = /[^\s-]+-?|-+/g;
      let m;
      while ((m = re.exec(node.data))) {
        range.setStart(node, m.index);
        range.setEnd(node, m.index + m[0].length);
        const rect = range.getClientRects()[0];
        if (!rect) continue;
        pages[Math.floor((rect.top + rect.height / 2 - top) / (L.pageHeight + L.gap))] += m[0];
      }
    }
    return pages;
  });

async function exportPdf(app, win, file) {
  await answerSave(app, file);
  await menu(win, 'Bestand', 'Exporteren als pdf');
  await until(() => fs.existsSync(file) && fs.statSync(file).size > 1000, 'pdf-export');
  const raw = fs.readFileSync(file);
  assert.equal(raw.subarray(0, 5).toString(), '%PDF-');
  const text = raw.toString('latin1');
  const pages = (text.match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length;
  const box = /\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(text);
  return { pages, width: box ? Number(box[3]) : 0, height: box ? Number(box[4]) : 0 };
}
const pdfPage = (file, n) =>
  cp.execFileSync('pdftotext', ['-f', String(n), '-l', String(n), '-layout', file, '-']).toString();

const LOREM = 'Dit is een gewone alinea met tekst die lang genoeg is om over meerdere regels te lopen, zodat te zien is hoe de pagina-indeling omgaat met alinea’s die precies op de grens van twee pagina’s vallen. ';
function longBody() {
  let html = '<p class="title">Jaarverslag 2026</p><p class="subtitle">Pillar · testdocument</p>';
  for (let s = 1; s <= 6; s++) {
    html += '<h1>Hoofdstuk ' + s + '</h1>';
    for (let p = 0; p < 4; p++) html += '<p>' + LOREM.repeat(1 + ((s * 2 + p) % 5)) + '</p>';
    if (s === 2) html += '<ul>' + Array.from({ length: 8 }, (_, i) => '<li>Punt ' + (i + 1) + ': ' + LOREM + '</li>').join('') + '</ul>';
    if (s === 3) html += '<table><tbody>' + Array.from({ length: 22 }, (_, i) => '<tr><td>Rij ' + (i + 1) + '</td><td>waarde</td><td>' + i * 7 + '</td></tr>').join('') + '</tbody></table>';
    if (s === 4) html += '<h2>Paragraaf</h2><blockquote>' + LOREM.repeat(3) + '</blockquote><pre>' + 'regel code\n'.repeat(12) + '</pre>';
    if (s === 5) html += '<hr class="pb"><h2>Na het pagina-einde</h2><p>' + LOREM + '</p>';
  }
  return html;
}

test('pagina’s: bladen met kop- en voettekst op het scherm, en de pdf breekt op dezelfde plekken', async () => {
  const { app, win, dir } = await openWrite('Jaarverslag', {
    v: 2, html: longBody(),
    header: { left: '{titel}', center: '', right: '{datum}' },
    footer: { left: '', center: 'Pagina {pagina} van {paginas}', right: '' },
  });
  try {
    const L = await layout(win);
    assert.ok(L.pages >= 6, 'het document beslaat meerdere pagina’s (' + L.pages + ')');
    assert.equal(L.flow, false);
    assert.ok(Math.abs(L.pageHeight - 1122.52) < 0.01, 'een blad is A4 hoog');
    assert.equal(await win.textContent('#st-page'), 'Pagina 1 van ' + L.pages);

    /* Elk blad heeft een kop- en voettekst met de velden ingevuld. */
    assert.equal(await win.locator('.pm-top').count(), L.pages);
    assert.equal(await win.textContent('.pm-top >> nth=0 >> .l'), 'Jaarverslag');
    assert.match(await win.textContent('.pm-top >> nth=0 >> .r'), /^\d{1,2} \w+ \d{4}$/);
    assert.equal(await win.textContent('.pm-bottom >> nth=2 >> .c'), 'Pagina 3 van ' + L.pages);

    /* Geen tekst in de marges of tussen twee bladen. */
    const stray = await win.evaluate(() => {
      const editor = document.getElementById('editor');
      const Lx = PillarWrite.layout();
      const top = editor.getBoundingClientRect().top;
      const mt = parseFloat(getComputedStyle(editor).paddingTop);
      const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      let bad = 0;
      while (walker.nextNode()) {
        range.selectNodeContents(walker.currentNode);
        for (const r of range.getClientRects()) {
          if (!r.height || !r.width) continue;
          const y0 = (r.top - top) % (Lx.pageHeight + Lx.gap);
          const y1 = y0 + r.height;
          if (y0 < mt - 1 || y1 > mt + Lx.contentHeight + 1) bad++;
        }
      }
      return bad;
    });
    assert.equal(stray, 0, 'alle tekst staat binnen het tekstvlak van een blad');

    /* De cursor verderop zetten werkt de paginateller bij. */
    await caret(win, '#editor > h1:nth-of-type(6)');
    await until(async () => /^Pagina [2-9]\d* van/.test(await win.textContent('#st-page')), 'paginanummer bij de cursor');
    const shown = Number(/Pagina (\d+)/.exec(await win.textContent('#st-page'))[1]);
    assert.equal(shown, await win.evaluate(() => PillarWrite.pageOf(document.querySelector('#editor > h1:nth-of-type(6)'))));

    /* Een kop staat nooit als laatste op een pagina, het pagina-einde begint een nieuwe pagina. */
    const after = await win.evaluate(() => {
      const h = [...document.querySelectorAll('#editor h1, #editor h2')];
      return {
        orphanHeads: h.filter((x) => x.nextElementSibling && PillarWrite.pageOf(x) !== PillarWrite.pageOf(x.nextElementSibling)).length,
        beforeBreak: PillarWrite.pageOf(document.querySelector('hr.pb')),
        afterBreak: PillarWrite.pageOf(document.querySelector('hr.pb').nextElementSibling),
      };
    });
    assert.equal(after.orphanHeads, 0);
    assert.equal(after.afterBreak, after.beforeBreak + 1);

    /* De pdf: evenveel pagina's, en op elke pagina dezelfde tekst als op het scherm. */
    const screen = await screenPages(win);
    const pdf = path.join(dir, 'uit.pdf');
    const info = await exportPdf(app, win, pdf);
    assert.equal(info.pages, L.pages, 'de pdf heeft evenveel pagina’s als het scherm');
    assert.ok(Math.abs(info.width - 595) < 1.5 && Math.abs(info.height - 842) < 1.5, 'de pdf is A4');
    if (HAS_PDFTOTEXT) {
      for (let i = 0; i < L.pages; i++) {
        const text = pdfPage(pdf, i + 1);
        const flat = text.replace(/\s+/g, '');
        assert.ok(flat.includes(screen[i]), 'pagina ' + (i + 1) + ' van de pdf bevat dezelfde tekst als het scherm');
        const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
        assert.match(lines[0], /^Jaarverslag\s+\d{1,2} \w+ \d{4}$/, 'koptekst op pagina ' + (i + 1));
        assert.equal(lines[lines.length - 1], 'Pagina ' + (i + 1) + ' van ' + L.pages, 'voettekst op pagina ' + (i + 1));
        assert.ok(flat.length - screen[i].length < 80, 'pagina ' + (i + 1) + ' van de pdf bevat niets extra’s');
      }
    }
  } finally {
    await app.close().catch(() => {});
  }
});

test('pagina-instelling: formaat, afdrukstand en marges gelden voor scherm, bestand en pdf', async () => {
  const { app, win, dir, file } = await openWrite('Folder', { v: 2, html: longBody() });
  try {
    const before = await layout(win);
    await menu(win, 'Bestand', 'Pagina-instelling');
    await win.selectOption('dialog select >> nth=0', 'A5');
    await win.selectOption('dialog select >> nth=1', 'landscape');
    await win.fill('dialog input[data-margin="top"]', '1,5');
    await win.fill('dialog input[data-margin="bottom"]', '1,8');
    await win.fill('dialog input[data-margin="left"]', '2');
    await win.fill('dialog input[data-margin="right"]', '2');
    await win.click('dialog button:has-text("Toepassen")');

    const L = await layout(win);
    assert.ok(Math.abs(L.pageHeight - 148 * 96 / 25.4) < 0.01, 'een blad is nu 148 mm hoog');
    assert.ok(L.pages > before.pages, 'op kleiner papier zijn het meer pagina’s');
    const box = await win.evaluate(() => {
      const r = document.getElementById('editor').getBoundingClientRect();
      const cs = getComputedStyle(document.getElementById('editor'));
      return { w: r.width, left: parseFloat(cs.paddingLeft), top: parseFloat(cs.paddingTop) };
    });
    assert.ok(Math.abs(box.w - 210 * 96 / 25.4) < 0.5);
    assert.ok(Math.abs(box.left - 20 * 96 / 25.4) < 0.5);
    assert.ok(Math.abs(box.top - 15 * 96 / 25.4) < 0.5);

    const saved = await save(win, file);
    assert.deepEqual(saved.data.page, { size: 'A5', orientation: 'landscape', margins: { top: 15, right: 20, bottom: 18, left: 20 } });
    assert.equal(saved.data.v, 2);

    const screen = await screenPages(win);
    const pdf = path.join(dir, 'a5.pdf');
    const info = await exportPdf(app, win, pdf);
    assert.equal(info.pages, L.pages);
    assert.ok(Math.abs(info.width - 595) < 1.5 && Math.abs(info.height - 420) < 1.5, 'de pdf is A5 liggend (' + info.width + ' × ' + info.height + ')');
    if (HAS_PDFTOTEXT) {
      for (let i = 0; i < L.pages; i++) {
        assert.equal(pdfPage(pdf, i + 1).replace(/\s+/g, ''), screen[i], 'pagina ' + (i + 1) + ' is gelijk aan het scherm');
      }
    }

    /* De doorlopende weergave heeft geen bladen; terugschakelen geeft dezelfde indeling. */
    await menu(win, 'Beeld', 'Doorlopende weergave');
    assert.equal((await layout(win)).flow, true);
    assert.equal(await win.textContent('#st-page'), 'Doorlopende weergave');
    assert.equal(await win.locator('.pagemarks').isVisible(), false);
    await menu(win, 'Beeld', 'Paginaweergave');
    assert.equal((await layout(win)).pages, L.pages);
  } finally {
    await app.close().catch(() => {});
  }
});

test('kop- en voettekst: instellen via het venster, met een andere eerste pagina', async () => {
  const { app, win, dir, file } = await openWrite('Rapport', { v: 2, html: longBody() });
  try {
    assert.equal((await win.textContent('.pm-bottom >> nth=0')).trim(), '');
    await menu(win, 'Invoegen', 'Kop- en voettekst');
    await win.fill('dialog input[aria-label="Koptekst links"]', '{titel}');
    await win.click('dialog input[aria-label="Voettekst midden"]');
    await win.keyboard.type('Blad ');
    await win.click('dialog button:has-text("Paginanummer")');
    await win.keyboard.type(' / ');
    await win.click('dialog button:has-text("Aantal pagina’s")');
    assert.equal(await win.inputValue('dialog input[aria-label="Voettekst midden"]'), 'Blad {pagina} / {paginas}');
    await win.check('dialog .dlg-check input');
    await win.fill('dialog input[aria-label="Voettekst eerste pagina rechts"]', 'Vertrouwelijk');
    await win.click('dialog button:has-text("Toepassen")');

    const L = await layout(win);
    assert.equal((await win.textContent('.pm-top >> nth=0')).trim(), '', 'geen koptekst op de eerste pagina');
    assert.equal(await win.textContent('.pm-bottom >> nth=0 >> .r'), 'Vertrouwelijk');
    assert.equal(await win.textContent('.pm-top >> nth=1 >> .l'), 'Rapport');
    assert.equal(await win.textContent('.pm-bottom >> nth=1 >> .c'), 'Blad 2 / ' + L.pages);

    const saved = await save(win, file);
    assert.deepEqual(saved.data.header, { left: '{titel}', center: '', right: '' });
    assert.deepEqual(saved.data.footer, { left: '', center: 'Blad {pagina} / {paginas}', right: '' });
    assert.deepEqual(saved.data.firstPage, {
      different: true, header: { left: '', center: '', right: '' }, footer: { left: '', center: '', right: 'Vertrouwelijk' },
    });

    /* Een nieuwe titel komt meteen in de koptekst. */
    await win.fill('.ab-title', 'Eindrapport');
    await win.keyboard.press('Enter');
    await until(async () => (await win.textContent('.pm-top >> nth=1 >> .l')) === 'Eindrapport', 'nieuwe titel in de koptekst');

    if (HAS_PDFTOTEXT) {
      const pdf = path.join(dir, 'rapport.pdf');
      const info = await exportPdf(app, win, pdf);
      assert.equal(info.pages, L.pages);
      const first = pdfPage(pdf, 1).split('\n').map((l) => l.trim()).filter(Boolean);
      assert.equal(first[0], 'Jaarverslag 2026', 'de eerste pagina begint zonder koptekst');
      assert.equal(first[first.length - 1], 'Vertrouwelijk');
      const second = pdfPage(pdf, 2).split('\n').map((l) => l.trim()).filter(Boolean);
      assert.equal(second[0], 'Eindrapport');
      assert.equal(second[second.length - 1], 'Blad 2 / ' + L.pages);
    }

    /* Dubbelklikken in de marge opent hetzelfde venster. */
    const r = await win.evaluate(() => {
      const b = document.getElementById('editor').getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + 30 };
    });
    await win.mouse.dblclick(r.x, r.y);
    await win.waitForSelector('dialog[open] input[aria-label="Koptekst links"]');
    await win.click('dialog button:has-text("Annuleren")');
  } finally {
    await app.close().catch(() => {});
  }
});

test('pagina-einde met Ctrl+Enter, en typen tot een pagina vol is', async () => {
  const { app, win, file } = await openWrite('Brief', { v: 2, html: '<p>Eerste alinea</p><p>Tweede alinea</p>' });
  try {
    assert.equal((await layout(win)).pages, 1);
    await caret(win, '#editor > p:nth-child(2)');
    await win.keyboard.press('Control+Enter');
    await until(async () => (await layout(win)).pages === 2, 'tweede pagina na het pagina-einde');
    assert.equal(await win.evaluate(() => [...document.getElementById('editor').children].map((n) => n.tagName + (n.className ? '.' + n.className : '')).join(' ')), 'P HR.pb P');
    assert.equal(await win.evaluate(() => PillarWrite.pageOf(document.querySelector('#editor > p:last-child'))), 2);
    assert.equal(await win.textContent('#st-page'), 'Pagina 2 van 2');

    /* Midden in een alinea splitst het pagina-einde de alinea. */
    await selectText(win, '#editor > p:first-child', 6, 6);
    await win.keyboard.press('Control+Enter');
    await until(async () => (await layout(win)).pages === 3, 'derde pagina');
    assert.deepEqual(await win.evaluate(() => [...document.querySelectorAll('#editor > p')].map((p) => p.textContent.trim())), ['Eerste', 'alinea', 'Tweede alinea']);

    const saved = await save(win, file);
    assert.equal((saved.data.html.match(/<hr class="pb">/g) || []).length, 2);
    assert.doesNotMatch(saved.data.html, /contenteditable|margin-top/);

    /* Backspace haalt het pagina-einde weer weg. */
    await caret(win, '#editor > p:last-child');
    await win.keyboard.press('Backspace');
    await until(async () => (await layout(win)).pages === 2, 'pagina-einde verwijderd');

    /* Regels typen tot de pagina vol is: de tekst loopt vanzelf door op een nieuw blad. */
    await caret(win, '#editor > p:last-child', true);
    let typed = 0;
    while ((await layout(win)).pages < 3 && typed < 40) {
      await win.keyboard.press('Enter');
      await win.keyboard.type('regel ' + typed++);
    }
    assert.ok(typed > 20 && typed < 40, 'na ' + typed + ' regels is de pagina vol');
    assert.equal(await win.textContent('#st-page'), 'Pagina 3 van 3');
    const caretY = await win.evaluate(() => {
      const L = PillarWrite.layout();
      const top = document.getElementById('editor').getBoundingClientRect().top;
      const r = getSelection().getRangeAt(0).getClientRects()[0] || document.querySelector('#editor > p:last-child').getBoundingClientRect();
      return (r.top - top) % (L.pageHeight + L.gap);
    });
    assert.ok(caretY > 90 && caretY < 130, 'de cursor staat bovenaan het tekstvlak van het nieuwe blad (' + caretY + ')');
  } finally {
    await app.close().catch(() => {});
  }
});

test('inhoudsopgave: koppen met paginanummers, koppelingen en bijwerken', async () => {
  let html = '<p><br></p>';
  for (let s = 1; s <= 4; s++) html += '<h1>Hoofdstuk ' + s + '</h1><p>' + LOREM.repeat(4) + '</p><h2>Paragraaf ' + s + '.1</h2><p>' + LOREM.repeat(5) + '</p><h3>Detail ' + s + '</h3><h4>Te diep ' + s + '</h4><p>' + LOREM + '</p>';
  const { app, win, file } = await openWrite('Handboek', { v: 2, html });
  try {
    await caret(win, '#editor > p:first-child');
    await menu(win, 'Invoegen', 'Inhoudsopgave');
    await win.waitForSelector('.toc p.toc-l1');
    const rows = await win.evaluate(() => [...document.querySelectorAll('.toc p')].map((p) => [p.className, p.querySelector('a') ? p.querySelector('a').textContent : p.textContent, p.querySelector('.toc-page') ? p.querySelector('.toc-page').textContent : '']));
    assert.deepEqual(rows[0], ['toc-title', 'Inhoudsopgave', '']);
    assert.deepEqual(rows.slice(1, 4).map((r) => r.slice(0, 2)), [['toc-l1', 'Hoofdstuk 1'], ['toc-l2', 'Paragraaf 1.1'], ['toc-l3', 'Detail 1']]);
    assert.equal(rows.length, 1 + 4 * 3, 'Kop 4 staat niet in de inhoudsopgave');
    /* De paginanummers kloppen met waar de koppen staan. */
    const check = () => win.evaluate(() => [...document.querySelectorAll('.toc a')].every((a) => {
      const target = document.getElementById(a.getAttribute('href').slice(1));
      return target && String(PillarWrite.pageOf(target)) === a.parentElement.querySelector('.toc-page').textContent;
    }));
    assert.equal(await check(), true);
    assert.notEqual(rows[rows.length - 1][2], '1', 'de laatste kop staat niet op pagina 1');

    /* Klikken op een regel springt naar de kop. */
    await win.click('.toc p >> nth=10 >> a');
    await until(() => win.evaluate(() => {
      const s = getSelection();
      const node = s.anchorNode && (s.anchorNode.nodeType === 3 ? s.anchorNode.parentElement : s.anchorNode);
      return !!node && !!node.closest('h1') && node.closest('h1').textContent === 'Hoofdstuk 4';
    }), 'cursor in de aangeklikte kop');
    await until(async () => /^Pagina [2-9]/.test(await win.textContent('#st-page')), 'paginateller bij de aangeklikte kop');

    /* Een kop wijzigen en een pagina-einde toevoegen; daarna met één klik bijwerken. */
    await caret(win, '#editor > h1:nth-of-type(2)', true);
    await win.keyboard.type(' (herzien)');
    await caret(win, '#editor > h1:nth-of-type(2)');
    await win.keyboard.press('Control+Enter');
    await win.click('.toc');
    assert.equal(await win.locator('#tocbar').isVisible(), true);
    await win.click('#toc-update');
    assert.equal(await win.textContent('.toc p.toc-l1 >> nth=1 >> a'), 'Hoofdstuk 2 (herzien)');
    assert.equal(await check(), true);

    const saved = await save(win, file);
    assert.match(saved.data.html, /<div class="toc"><p class="toc-title">Inhoudsopgave<\/p><p class="toc-l1"><a href="#h-[a-z0-9]+">Hoofdstuk 1<\/a><span class="toc-page">\d+<\/span><\/p>/);
    assert.match(saved.data.html, /<h1 id="h-[a-z0-9]+">Hoofdstuk 1<\/h1>/);
    assert.doesNotMatch(saved.data.html, /contenteditable|class="toc active"|target=/);

    /* Opnieuw openen: de opgave is er nog en is niet rechtstreeks te bewerken. */
    await win.reload();
    await win.waitForFunction(() => window.PillarWrite);
    assert.equal(await win.getAttribute('.toc', 'contenteditable'), 'false');
    assert.equal(await win.getAttribute('.toc a >> nth=0', 'target'), null);
    await win.click('.toc');
    await win.click('#toc-remove');
    assert.equal(await win.locator('.toc').count(), 0);
  } finally {
    await app.close().catch(() => {});
  }
});

test('voetnoten: automatisch genummerd in de volgorde van de tekst', async () => {
  const { app, win, file } = await openWrite('Scriptie', { v: 2, html: '<h1>Inleiding</h1><p>Eerste bewering.</p><p>Tweede bewering.</p>' });
  try {
    await caret(win, '#editor > p:nth-of-type(2)', true);
    await win.click('#btn-footnote');
    await win.keyboard.type('Bron van de tweede bewering.');
    assert.equal(await win.textContent('#editor > p:nth-of-type(2) sup.fn-ref'), '1');

    /* Een noot eerder in de tekst wordt nummer 1; de bestaande schuift op. */
    await caret(win, '#editor > p:nth-of-type(1)', true);
    await win.keyboard.press('Control+Alt+f');
    await win.keyboard.type('Bron van de eerste bewering.');
    await win.keyboard.press('Enter');
    await win.keyboard.type('Met een tweede regel.');
    assert.deepEqual(await win.evaluate(() => [...document.querySelectorAll('#editor sup.fn-ref')].map((s) => s.textContent)), ['1', '2']);
    assert.deepEqual(await win.evaluate(() => [...document.querySelectorAll('ol.footnotes li')].map((li) => li.innerText.trim())),
      ['Bron van de eerste bewering.\nMet een tweede regel.', 'Bron van de tweede bewering.']);

    const saved = await save(win, file);
    assert.match(saved.data.html, /<p>Eerste bewering\.<sup class="fn-ref" data-fn="([a-z0-9]+)">1<\/sup><\/p><p>Tweede bewering\.<sup class="fn-ref" data-fn="([a-z0-9]+)">2<\/sup><\/p><ol class="footnotes"><li data-fn="\1">.*<\/li><li data-fn="\2">Bron van de tweede bewering\.<\/li><\/ol>$/);

    /* Klikken op het nummer springt naar de noot. */
    await win.click('#editor > p:nth-of-type(2) sup.fn-ref');
    assert.equal(await win.evaluate(() => {
      const n = getSelection().anchorNode;
      return (n.nodeType === 3 ? n.parentElement : n).closest('li').dataset.fn === document.querySelectorAll('#editor sup.fn-ref')[1].dataset.fn;
    }), true);

    /* Typen na een verwijzing komt gewoon in de alinea terecht. */
    await caret(win, '#editor > p:nth-of-type(1)', true);
    await win.keyboard.type(' Meer tekst.');
    assert.equal(await win.evaluate(() => document.querySelector('#editor > p').textContent.replace(/\u00a0/g, ' ')), 'Eerste bewering.1 Meer tekst.');

    /* De verwijzing weghalen haalt ook de noot weg en nummert opnieuw. */
    await win.evaluate(() => {
      document.querySelector('#editor sup.fn-ref').remove();
      document.getElementById('editor').dispatchEvent(new InputEvent('input', { bubbles: true }));
    });
    await until(() => win.evaluate(() => document.querySelectorAll('ol.footnotes li').length === 1), 'noot zonder verwijzing verdwijnt');
    assert.equal(await win.textContent('#editor sup.fn-ref'), '1');
    assert.equal(await win.textContent('ol.footnotes li'), 'Bron van de tweede bewering.');
  } finally {
    await app.close().catch(() => {});
  }
});

test('stijlen, alinea-opmaak en opmaak kopiëren', async () => {
  const { app, win, file } = await openWrite('Stijlen', { v: 2, html: '<p>Mijn titel</p><p>Onder de titel</p><p>Een uitspraak</p><p>let x = 1;</p><p>Gewone tekst hier</p><p>Doel van de opmaak</p>' });
  try {
    const style = async (n, value) => {
      await caret(win, '#editor > :nth-child(' + n + ')');
      await win.selectOption('#sel-block', value);
    };
    await style(1, 'title');
    await style(2, 'subtitle');
    await style(3, 'blockquote');
    await style(4, 'pre');
    await style(5, 'h4');
    assert.equal(await win.evaluate(() => [...document.getElementById('editor').children].map((n) => n.tagName + (n.className ? '.' + n.className : '')).join(' ')),
      'P.title P.subtitle BLOCKQUOTE PRE H4 P');
    assert.equal(await win.evaluate(() => getComputedStyle(document.querySelector('p.title')).fontSize), (26 * 96 / 72).toFixed(4).replace(/0+$/, '') + 'px');
    /* De keuzelijst volgt de cursor. */
    await caret(win, '#editor > p.subtitle');
    assert.equal(await win.inputValue('#sel-block'), 'subtitle');
    await caret(win, '#editor > blockquote');
    assert.equal(await win.inputValue('#sel-block'), 'blockquote');
    /* Enter na een titel gaat verder met gewone tekst. */
    await caret(win, '#editor > p.title', true);
    await win.keyboard.press('Enter');
    await win.keyboard.type('gewoon');
    assert.equal(await win.evaluate(() => document.querySelector('#editor > :nth-child(2)').className), '');
    /* Terug naar normale tekst haalt de stijl weg. */
    await style(3, 'p');
    assert.equal(await win.evaluate(() => document.querySelector('#editor > :nth-child(3)').outerHTML), '<p>Onder de titel</p>');

    /* Alinea: inspringen eerste regel, ruimte voor en na, bij volgende houden. */
    await caret(win, '#editor > p:last-child');
    await menu(win, 'Opmaak', 'Alinea');
    await win.selectOption('dialog select', '1.5');
    const fields = win.locator('dialog input[type="text"]');
    await fields.nth(0).fill('12');
    await fields.nth(1).fill('6');
    await fields.nth(2).fill('1');
    await fields.nth(3).fill('0,75');
    await win.check('dialog .dlg-check input');
    await win.click('dialog button:has-text("Toepassen")');
    const last = await win.evaluate(() => {
      const p = document.querySelector('#editor > p:last-child');
      const cs = getComputedStyle(p);
      return { cls: p.className, style: p.getAttribute('style'), indent: cs.textIndent, top: cs.marginTop, left: cs.marginLeft };
    });
    assert.equal(last.cls, 'keep-next');
    assert.equal(last.style, 'line-height: 1.5; margin-top: 12pt; margin-bottom: 6pt; margin-left: 1cm; text-indent: 0.75cm;');
    assert.equal(last.top, '16px');
    assert.ok(Math.abs(parseFloat(last.indent) - 28.35) < 0.01);
    /* Het venster toont de waarden weer en leegmaken zet ze terug. */
    await menu(win, 'Opmaak', 'Alinea');
    assert.equal(await fields.nth(3).inputValue(), '0,75');
    assert.equal(await win.isChecked('dialog .dlg-check input'), true);
    await fields.nth(0).fill('');
    await fields.nth(2).fill('');
    await win.uncheck('dialog .dlg-check input');
    await win.click('dialog button:has-text("Toepassen")');
    assert.equal(await win.getAttribute('#editor > p:last-child', 'style'), 'line-height: 1.5; margin-bottom: 6pt; text-indent: 0.75cm;');
    assert.equal(await win.getAttribute('#editor > p:last-child', 'class'), null);

    /* Opmaak kopiëren: vet, rood en 16 pt van het ene woord naar het andere. */
    await win.evaluate(() => {
      const h = document.querySelector('#editor > h4');
      h.outerHTML = '<p><span style="font-weight: bold; color: rgb(200, 0, 0); font-size: 16pt;">Bron</span> en de rest</p>';
    });
    await selectText(win, '#editor > :nth-child(6) span', 1, 3);
    await win.click('#btn-painter');
    assert.equal(await win.getAttribute('#btn-painter', 'aria-pressed'), 'true');
    const word = await win.evaluate(() => {
      const text = document.querySelector('#editor > p:last-child').firstChild;
      const r = document.createRange();
      r.setStart(text, 0);
      r.setEnd(text, 4);
      const b = r.getBoundingClientRect();
      return { x0: b.left + 1, x1: b.right, y: b.top + b.height / 2 };
    });
    await win.mouse.move(word.x0, word.y);
    await win.mouse.down();
    await win.mouse.move(word.x1, word.y, { steps: 4 });
    await win.mouse.up();
    await until(async () => (await win.getAttribute('#btn-painter', 'aria-pressed')) === 'false', 'opmaak geplakt');
    const painted = await win.evaluate(() => {
      const text = document.createTreeWalker(document.querySelector('#editor > p:last-child'), NodeFilter.SHOW_TEXT).nextNode();
      const cs = getComputedStyle(text.parentElement);
      return { text: text.data, weight: cs.fontWeight, color: cs.color, size: cs.fontSize };
    });
    assert.deepEqual(painted, { text: 'Doel', weight: '700', color: 'rgb(200, 0, 0)', size: (16 * 96 / 72).toFixed(4).replace(/0+$/, '') + 'px' });
    /* Esc breekt het kopiëren af. */
    await win.click('#btn-painter');
    await win.keyboard.press('Escape');
    assert.equal(await win.getAttribute('#btn-painter', 'aria-pressed'), 'false');

    const saved = await save(win, file);
    assert.match(saved.data.html, /^<p class="title">Mijn titel<\/p><p>gewoon<\/p><p>Onder de titel<\/p><blockquote>/);
    assert.match(saved.data.html, /<pre>let x = 1;<\/pre>/);
  } finally {
    await app.close().catch(() => {});
  }
});

test('opmerkingen: toevoegen, beantwoorden, oplossen en verwijderen', async () => {
  const { app, win, file } = await openWrite('Concept', { v: 2, html: '<p>Deze zin kan beter worden geschreven.</p><p>Deze zin is prima.</p>' });
  try {
    assert.equal(await win.locator('#cmt-panel').isVisible(), false);
    await selectText(win, '#editor > p', 5, 8);
    await win.click('#btn-comment');
    await win.fill('dialog textarea', 'Welke zin bedoel je?');
    await win.click('dialog button:has-text("Toevoegen")');
    await win.waitForSelector('.cmt-card');
    assert.equal(await win.textContent('#editor span.cmt'), 'zin');
    assert.equal(await win.textContent('.cmt-card .cmt-quote'), '“zin”');
    assert.equal(await win.textContent('.cmt-card .cmt-text'), 'Welke zin bedoel je?');

    await win.fill('#cmt-author', 'Sanne');
    await win.click('.cmt-card button:has-text("Beantwoorden")');
    await win.fill('.cmt-card textarea', 'De eerste.');
    await win.click('.cmt-card button:has-text("Plaatsen")');
    assert.equal(await win.textContent('.cmt-reply .cmt-text'), 'De eerste.');
    assert.equal(await win.textContent('.cmt-reply .cmt-meta strong'), 'Sanne');

    let saved = await save(win, file);
    assert.equal(saved.data.comments.length, 1);
    const c = saved.data.comments[0];
    assert.match(saved.data.html, new RegExp('^<p>Deze <span class="cmt" data-cmt="' + c.id + '">zin</span> kan beter'));
    assert.equal(c.text, 'Welke zin bedoel je?');
    assert.equal(c.author, 'Ik');
    assert.equal(c.resolved, false);
    assert.equal(typeof c.created, 'number');
    assert.deepEqual(c.replies.map((r) => [r.author, r.text]), [['Sanne', 'De eerste.']]);

    /* Opnieuw openen: het paneel staat open omdat er een open opmerking is. */
    await win.reload();
    await win.waitForSelector('.cmt-card');
    assert.equal(await win.locator('#cmt-panel').isVisible(), true);

    await win.click('.cmt-card button:has-text("Oplossen")');
    assert.equal(await win.getAttribute('#editor span.cmt', 'class'), 'cmt resolved');
    assert.match(await win.textContent('.cmt-card .cmt-meta'), /opgelost/);
    saved = await save(win, file);
    assert.equal(saved.data.comments[0].resolved, true);
    assert.match(saved.data.html, /<span class="cmt resolved" data-cmt=/);

    await win.click('.cmt-card button:has-text("Heropenen")');
    assert.equal(await win.getAttribute('#editor span.cmt', 'class'), 'cmt');

    /* De opmerking staat niet in de export. */
    const out = path.join(path.dirname(file), 'uit.html');
    await answerSave(app, out);
    await menu(win, 'Bestand', 'als webpagina');
    await until(() => fs.existsSync(out), 'html-export');
    const html = fs.readFileSync(out, 'utf8');
    assert.match(html, /<p>Deze zin kan beter worden geschreven\.<\/p>/);
    assert.doesNotMatch(html, /Welke zin bedoel je|data-cmt/);

    await win.click('.cmt-card button:has-text("Verwijderen")');
    assert.equal(await win.locator('#editor span.cmt').count(), 0);
    assert.match(await win.textContent('#cmt-list'), /Nog geen opmerkingen/);
    saved = await save(win, file);
    assert.deepEqual(saved.data.comments, []);
    assert.equal(saved.data.html, '<p>Deze zin kan beter worden geschreven.</p><p>Deze zin is prima.</p>');
  } finally {
    await app.close().catch(() => {});
  }
});

test('een bestand uit V1 opent met dezelfde opmaak en wordt als V2 bewaard', async () => {
  const { app, win, file } = await openWrite('Oud verslag', {
    html: '<h1 style="text-align: center;">Verslag</h1><h2>Samenvatting</h2><p>Tekst</p><h3>Detail</h3><p>Meer tekst</p>',
  });
  try {
    assert.equal(await win.evaluate(() => [...document.getElementById('editor').children].map((n) => n.tagName + (n.className ? '.' + n.className : '')).join(' ')),
      'P.title H1 P H2 P');
    /* Zelfde uiterlijk als in V1: titel 26 pt, de eerste kop 18 pt. */
    const sizes = await win.evaluate(() => ['p.title', 'h1', 'h2'].map((s) => Math.round(parseFloat(getComputedStyle(document.querySelector('#editor > ' + s)).fontSize) * 0.75)));
    assert.deepEqual(sizes, [26, 18, 14]);
    assert.equal(await win.evaluate(() => getComputedStyle(document.querySelector('p.title')).textAlign), 'center');
    await caret(win, '#editor > h1');
    assert.equal(await win.inputValue('#sel-block'), 'h1');
    assert.equal((await layout(win)).pages, 1);
    assert.equal(await win.locator('#cmt-panel').isVisible(), false);

    await caret(win, '#editor > p:last-child', true);
    await win.keyboard.type(' erbij');
    const saved = await save(win, file);
    assert.equal(saved.data.v, 2);
    assert.equal(saved.data.html, '<p class="title" style="text-align: center;">Verslag</p><h1>Samenvatting</h1><p>Tekst</p><h2>Detail</h2><p>Meer tekst erbij</p>');
    assert.deepEqual(saved.data.page, { size: 'A4', orientation: 'portrait', margins: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 } });
    assert.deepEqual(saved.data.comments, []);
    assert.equal(saved.data.firstPage.different, false);

    /* Eenmaal V2 wordt er niet nog eens omgezet. */
    await win.reload();
    await win.waitForFunction(() => window.PillarWrite);
    assert.equal(await win.locator('#editor > h1').count(), 1);
    assert.equal(await win.textContent('#editor > h1'), 'Samenvatting');
  } finally {
    await app.close().catch(() => {});
  }
});

test('neutrale tussenvorm: een Write-document van en naar andere apps', async () => {
  const { app, win } = await openWrite('Uitwisseling', { v: 2, html: '<p>x</p>' });
  try {
    const out = await win.evaluate(() => {
      const N = Pillar.neutral;
      const v2 = N.to('write', {
        v: 2,
        html: '<p class="title">Plan</p><div class="toc"><p class="toc-title">Inhoudsopgave</p></div><h2 id="h-abc">Kop</h2>' +
          '<p>Tekst <span class="cmt" data-cmt="abcd1234">met opmerking</span><sup class="fn-ref" data-fn="n1">1</sup></p><hr class="pb">' +
          '<table><tbody><tr><th>Naam</th><th>Aantal</th></tr><tr><td>Appels</td><td>3</td></tr></tbody></table>' +
          '<ol class="footnotes"><li data-fn="n1">Noot</li></ol>',
        comments: [{ id: 'abcd1234', text: 'geheim' }],
      }, 'Plan');
      const v1 = N.to('write', { html: '<h1>Oude titel</h1><h2>Oude kop</h2>' }, 'Oud');
      const back = N.from('write', { title: 'Lijst', html: '<h1>Lijst</h1><p onclick="x()">Regel</p><script>1</script>' });
      const fromTables = N.from('write', { title: 'Tabel', tables: [{ name: 'Blad1', rows: [['A', 'B'], ['1', '2']] }] });
      return { has: N.has('write'), v2, v1, back, fromTables };
    });
    assert.equal(out.has, true);
    assert.equal(out.v2.html,
      '<h1>Plan</h1><h2>Kop</h2><p>Tekst met opmerking<sup class="fn-ref" data-fn="n1">1</sup></p>' +
      '<table><tbody><tr><th>Naam</th><th>Aantal</th></tr><tr><td>Appels</td><td>3</td></tr></tbody></table>' +
      '<ol class="footnotes"><li data-fn="n1">Noot</li></ol>');
    assert.equal(out.v2.tables.length, 1);
    assert.deepEqual(out.v2.tables[0].rows.map((r) => r.map((c) => String(c && typeof c === 'object' ? c.v : c))), [['Naam', 'Aantal'], ['Appels', '3']]);
    /* Een document uit V1 wordt eerst omgezet: de oude titel blijft titel, de oude Kop 1 wordt <h1>. */
    assert.equal(out.v1.html, '<p class="title">Oude titel</p><h1>Oude kop</h1>');
    assert.deepEqual(out.back, { v: 2, html: '<h1>Lijst</h1><p>Regel</p>' });
    assert.equal(out.fromTables.v, 2);
    assert.match(out.fromTables.html, /<table/);
    assert.match(out.fromTables.html, />A<[\s\S]*>2</);
  } finally {
    await app.close().catch(() => {});
  }
});
