/* Tests van Word- en OpenDocument-bestanden in de bureaublad-app: een .docx of .odt die vanaf de
   opdrachtregel wordt geopend komt in Write met koppen, tabel en afbeelding op het scherm, en exporteren
   schrijft bestanden die weer te lezen zijn.
   Uitvoeren met: xvfb-run -a node --test tests/write-formats.e2e.js */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');
const DOCX = require('../js/fmt-docx.js');
const ODT = require('../js/fmt-odt.js');
const Z = require('../js/zip.js');
const { fixture, PNG, sampleDoc } = require('./write-fixtures.js');

const ROOT = process.env.PILLAR_APP ? path.resolve(process.env.PILLAR_APP) : path.join(__dirname, '..');
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), 'pillar-' + name + '-'));
const bytesOf = (file) => new Uint8Array(fs.readFileSync(file));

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
/* Verzamelt fouten uit de pagina; een test hoort er geen te zien. */
function watch(win) {
  const errors = [];
  win.on('pageerror', (e) => errors.push('fout: ' + e.message));
  win.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text() + ' (' + (m.location().url || '') + ')');
  });
  return errors;
}
const answerSave = (app, file) =>
  app.evaluate(({ dialog }, f) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: f });
  }, file);

async function until(check, what) {
  const end = Date.now() + 15000;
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

/* Wacht tot het venster Write toont met het geïmporteerde document. */
async function inWrite(win) {
  await until(() => /\/write\.html\?.*id=/.test(win.url()), 'het venster toont Write (nu: ' + win.url() + ')');
  await win.waitForLoadState('load');
  await win.waitForFunction(() => window.PillarWrite && document.querySelector('.ab-status') && document.querySelector('.page'));
  return until(() => win.evaluate(() => Pillar.store.get(new URLSearchParams(location.search).get('id'))), 'het document is bewaard');
}
const menu = async (win, name, item) => {
  await win.click('.ab-menu-btn:has-text("' + name + '")');
  await win.click('.menu-item:has-text("' + item + '")');
};
/* De tekst van alle elementen die bij deze selector horen, zoals ze op het scherm staan. */
const texts = (win, selector) => win.evaluate((sel) => [...document.querySelectorAll(sel)].filter((n) => n.getClientRects().length).map((n) => n.textContent.trim()), selector);
const written = (file) => until(() => fs.existsSync(file) && fs.statSync(file).size > 0, 'het bestand ' + path.basename(file) + ' is geschreven');

test('een Word-document vanaf de opdrachtregel opent in Write met koppen, lijsten, tabel en afbeelding', async () => {
  const dir = tmp('docx');
  const file = path.join(dir, 'Projectplan.docx');
  fs.writeFileSync(file, fixture('py.docx'));
  const { app, win } = await launch(tmp('data'), [file]);
  const errors = watch(win);
  try {
    const doc = await inWrite(win);
    assert.equal(doc.type, 'write');
    assert.equal(doc.title, 'Projectplan', 'de naam van het bestand wordt de titel');
    assert.equal(doc.file, undefined, 'het Word-bestand wordt niet aan het document gekoppeld');
    assert.equal((await win.textContent('.ab-app')).trim(), 'Write');
    /* Op het scherm: de titel, de koppen, de lijsten, de tabellen en de afbeelding. */
    assert.deepEqual(await texts(win, '.page p.title'), ['Projectplan Zonnepark']);
    assert.deepEqual(await texts(win, '.page h1'), ['1. Inleiding', 'Planning', 'Bijlage']);
    assert.deepEqual(await texts(win, '.page h2'), ['Doelen', 'Begroting']);
    assert.deepEqual(await texts(win, '.page ol > li'), ['Vergunning aanvragen', 'Aanbesteden', 'Bouwen']);
    assert.deepEqual(await texts(win, '.page table tr:first-child th'), ['Post', 'Bedrag', 'Opmerking']);
    assert.equal(await win.locator('.page table').count(), 2);
    assert.equal(await win.locator('.page td[colspan="2"]').textContent(), '€ 2.400.000');
    assert.equal(await win.locator('.page td[rowspan="2"]').textContent(), 'Verticaal samengevoegd');
    const img = await win.evaluate(() => {
      const n = document.querySelector('.page img');
      return { loaded: n.complete && n.naturalWidth, width: Math.round(n.getBoundingClientRect().width / (PillarWrite.layout().zoom || 1)) };
    });
    assert.equal(img.loaded, 120, 'de afbeelding is geladen');
    /* Vet, kleur en de koppeling uit het Word-bestand. */
    assert.equal(await win.locator('.page b', { hasText: 'vet' }).count(), 1);
    assert.equal(await win.locator('.page a[href="https://example.org/zon"]').textContent(), 'de projectsite');
    /* Pagina-einden uit het bestand geven pagina's; de kop- en voettekst staan op elke pagina. */
    const lay = await win.evaluate(() => PillarWrite.layout());
    assert.ok(lay.pages >= 3, 'ten minste drie pagina\'s, het waren er ' + lay.pages);
    assert.equal(await win.locator('.pm-top').count(), lay.pages);
    assert.equal(await win.textContent('.pm-top >> nth=0 >> .l'), 'Gemeente Voorbeeld');
    assert.equal(await win.textContent('.pm-top >> nth=0 >> .r'), 'Concept');
    assert.equal(await win.textContent('.pm-bottom >> nth=1 >> .c'), 'Pagina 2 van ' + lay.pages);
    assert.equal(doc.data.comments.length, 1);
    assert.deepEqual(fixture('py.docx'), bytesOf(file), 'het oorspronkelijke bestand is onaangetast');
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
});

test('een OpenDocument-tekst opent in Write; wat verviel staat in een melding', async () => {
  const dir = tmp('odt');
  const file = path.join(dir, 'Kwartaalrapport.odt');
  fs.writeFileSync(file, fixture('word.odt'));
  const { app, win } = await launch(tmp('data'), [file]);
  const errors = watch(win);
  try {
    const doc = await inWrite(win);
    assert.equal(doc.title, 'Kwartaalrapport');
    assert.deepEqual(await texts(win, '.page h1'), ['Samenvatting']);
    assert.deepEqual(await texts(win, '.page h2'), ['1. Details']);
    assert.deepEqual(await texts(win, '.page .toc a'), ['Samenvatting', '1. Details']);
    assert.deepEqual(await texts(win, '.page table tr:first-child th'), ['Kop A', 'Kop B', 'Kop C']);
    assert.deepEqual(await texts(win, '.page ol.footnotes li'), ['Bron: jaarcijfers.', 'Een eindnoot.']);
    assert.equal(doc.data.page.size, 'Letter');
    /* De melding na het importeren noemt wat anders is dan in het bestand. */
    const toast = await until(() => win.evaluate(() => {
      const n = document.querySelector('.toast');
      return n && n.textContent;
    }), 'de melding over het importeren');
    assert.match(toast, /Geïmporteerd uit “Kwartaalrapport\.odt”\. Bijgehouden wijzigingen zijn doorgevoerd/);
    assert.match(toast, /1 afbeelding in een formaat dat Pillar niet kent is overgeslagen/);
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
});

test('exporteren als Word en als OpenDocument schrijft bestanden die weer te lezen zijn', async () => {
  const dir = tmp('export');
  const src = sampleDoc();
  const file = path.join(dir, 'Jaarverslag 2026.pillar');
  fs.writeFileSync(file, JSON.stringify({ pillar: 1, type: 'write', title: 'Jaarverslag 2026', data: src }));
  const { app, win } = await launch(tmp('data'), [file]);
  const errors = watch(win);
  try {
    await win.waitForURL(/write\.html/);
    await win.waitForFunction(() => window.PillarWrite && document.querySelector('.ab-status') && document.querySelector('.page'));
    assert.equal((await win.evaluate(() => PillarWrite.layout())).pages, 3);

    const docx = path.join(dir, 'uit.docx');
    await answerSave(app, docx);
    await menu(win, 'Bestand', 'als Word (.docx)');
    await written(docx);
    const odt = path.join(dir, 'uit.odt');
    await answerSave(app, odt);
    await menu(win, 'Bestand', 'als OpenDocument (.odt)');
    await written(odt);

    /* De paginanummers die de inhoudsopgave op het scherm heeft, gaan mee in het bestand. */
    const tocPages = await texts(win, '.page .toc .toc-page');
    assert.equal(tocPages.length, 3);
    assert.equal(tocPages[0], '2', 'de eerste kop staat na het pagina-einde');
    assert.ok(tocPages.every((n) => /^[23]$/.test(n)), 'paginanummers: ' + tocPages);

    /* Het Word-bestand: een echt pakket met de onderdelen die Word verwacht. */
    const zip = await Z.read(bytesOf(docx));
    for (const part of ['[Content_Types].xml', 'word/document.xml', 'word/styles.xml', 'word/numbering.xml', 'word/footnotes.xml', 'word/comments.xml', 'word/header1.xml', 'word/media/image1.png']) assert.ok(zip.has(part), part);
    assert.ok((await zip.text('docProps/core.xml')).includes('<dc:title>Jaarverslag 2026</dc:title>'));
    assert.equal(ODT.sniff(bytesOf(odt)), true);

    /* Beide bestanden lezen terug als hetzelfde document. */
    const fromWord = await DOCX.read(bytesOf(docx), {});
    const fromOdt = await ODT.read(bytesOf(odt), {});
    for (const d of [fromWord, fromOdt]) {
      assert.match(d.html, /^<p class="title">Jaarverslag 2026<\/p><p class="subtitle">Pillar BV · december 2026<\/p><div class="toc">/);
      assert.ok(d.html.includes('<h1 id="h-a1">Inleiding</h1>') && d.html.includes('<h2 id="h-a2">Achtergrond</h2>') && d.html.includes('<h1 id="h-a3">Cijfers</h1>'));
      assert.ok(d.html.includes('<ul><li>Eerste punt</li><li>Tweede punt<ul><li>Genest a</li><li>Genest b</li></ul></li><li>Derde punt</li></ul>'));
      assert.ok(d.html.includes('<tr><td rowspan="2">Q2 en Q3</td><td style="background-color:#e3f1e8">€ 12.000</td><td>€ 1.500</td></tr>'));
      assert.ok(d.html.includes('<img src="data:image/png;base64,' + PNG + '" alt="Blokje" style="width:50%">'));
      assert.match(d.html, /<li data-fn="[a-z0-9]+">De eerste voetnoot\.<\/li>/);
      /* Bij het inlezen volgt de opgave de koppen: de kop van niveau 3 komt erbij, nog zonder nummer. */
      assert.deepEqual([...d.html.matchAll(/<span class="toc-page">(\d*)<\/span>/g)].map((m) => m[1]), [...tocPages, '']);
      assert.deepEqual(d.page, src.page);
      assert.deepEqual(d.header, src.header);
      assert.deepEqual(d.footer, src.footer);
      assert.deepEqual(d.firstPage, src.firstPage);
      assert.deepEqual(d.comments.map((c) => [c.author, c.text, c.resolved, c.replies.length]), [['Sanne', 'Klopt dit cijfer?', false, 1], ['Ik', 'Afgehandeld', true, 0]]);
    }
    const same = (x) => JSON.stringify(x).replace(/[do]cm\d+/g, 'cm');
    assert.equal(same(fromWord), same(fromOdt));

    /* Het geëxporteerde Word-bestand opent ook weer in de app zelf. */
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }

  const again = await launch(tmp('data'), [path.join(dir, 'uit.docx')]);
  try {
    const doc = await inWrite(again.win);
    assert.equal(doc.title, 'uit');
    assert.deepEqual(await texts(again.win, '.page h1'), ['Inleiding', 'Cijfers']);
    assert.deepEqual(await texts(again.win, '.page table tr:first-child th'), ['Kwartaal', 'Omzet', 'Winst']);
    assert.equal((await again.win.evaluate(() => PillarWrite.layout())).pages, 3);
  } finally {
    await again.app.close();
  }
});

test('een kapot Word-bestand geeft een duidelijke melding en geen leeg document', async () => {
  const dir = tmp('kapot');
  const cases = [
    ['Afgekapt.docx', fixture('py.docx').subarray(0, 2000), /^Kan “Afgekapt\.docx” niet openen: dit is geen Word-document \(\.docx\) of het bestand is beschadigd\.$/],
    ['Anders.docx', await Z.write([{ name: 'leesmij.txt', data: 'geen Word' }]), /^Kan “Anders\.docx” niet openen: dit is geen Word-document \(\.docx\)\.$/],
    ['Rekenblad.odt', await Z.write([{ name: 'mimetype', data: 'application/vnd.oasis.opendocument.graphics', store: true }, { name: 'content.xml', data: '<x/>' }]), /^Kan “Rekenblad\.odt” niet openen: dit is geen tekstdocument maar een tekening in OpenDocument-formaat.*\.$/],
  ];
  for (const [name, bytes, re] of cases) {
    const file = path.join(dir, name);
    fs.writeFileSync(file, bytes);
    const { app, win } = await launch(tmp('data'), [file]);
    try {
      const toast = await until(() => win.evaluate(() => {
        const n = document.querySelector('.toast');
        return n && n.textContent;
      }), 'de melding dat ' + name + ' niet te openen is');
      assert.match(toast, re);
      assert.ok(!/write\.html/.test(win.url()), 'er is geen document aangemaakt');
    } finally {
      await app.close();
    }
  }
});
