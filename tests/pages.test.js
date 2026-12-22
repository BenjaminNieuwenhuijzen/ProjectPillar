/* Tests voor het paginarekenwerk van Pillar Write (js/pages.js).
   Uitvoeren met: node --test tests/pages.test.js */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Pages = require('../js/pages.js');

const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.01, (what || 'waarde') + ': ' + a + ' is niet ' + b);

/* Een alinea van `count` regels van `lh` pixels hoog, beginnend op `top`. */
function para(top, count, lh, extra) {
  const lines = [];
  for (let i = 0; i < count; i++) lines.push({ top: top + i * lh, bottom: top + (i + 1) * lh });
  return Object.assign({ kind: 'leaf', top, bottom: top + count * lh, lines }, extra);
}
/* Alinea's onder elkaar, zonder ruimte ertussen. */
function stack(specs, lh) {
  let y = 0;
  return specs.map((s) => {
    const spec = typeof s === 'number' ? { n: s } : s;
    const b = spec.atom
      ? Object.assign({ kind: 'atom', top: y, bottom: y + spec.atom }, spec.extra)
      : para(y, spec.n, lh, spec.extra);
    y = b.bottom;
    return b;
  });
}
const OPTS = { ch: 100, gap: 50 }; // tekstvlak van 100 hoog, 50 tussen twee tekstvlakken

test('pagina-instelling: standaard A4 staand met marges van 2,54 cm', () => {
  assert.deepEqual(Pages.normalizePage(), { size: 'A4', orientation: 'portrait', margins: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 } });
  assert.deepEqual(Pages.normalizePage({ size: 'Folio', orientation: 'schuin', margins: 'breed' }), Pages.normalizePage());
  const d = Pages.dims();
  near(d.w, 793.70, 'breedte');
  near(d.h, 1122.52, 'hoogte');
  near(d.ch, 930.52, 'hoogte van het tekstvlak');
  near(d.cw, 601.70, 'breedte van het tekstvlak');
});

test('pagina-instelling: liggend wisselt breedte en hoogte, andere formaten kloppen', () => {
  const d = Pages.dims({ size: 'A5', orientation: 'landscape', margins: { top: 10, right: 20, bottom: 15, left: 20 } });
  assert.equal(d.wmm, 210);
  assert.equal(d.hmm, 148);
  near(d.ch, (148 - 25) * Pages.MM);
  near(d.cw, (210 - 40) * Pages.MM);
  assert.equal(Pages.dims({ size: 'Letter' }).wmm, 215.9);
  assert.equal(Pages.dims({ size: 'A3' }).hmm, 420);
});

test('pagina-instelling: onmogelijke marges worden teruggebracht tot er tekst op past', () => {
  const p = Pages.normalizePage({ size: 'A5', margins: { top: 100, bottom: 100, left: 90, right: 90 } });
  assert.ok(148 - p.margins.left - p.margins.right >= 40 - 0.01);
  assert.ok(210 - p.margins.top - p.margins.bottom >= 40 - 0.01);
  const q = Pages.normalizePage({ margins: { top: -5, left: 500, right: NaN, bottom: '3' } });
  assert.equal(q.margins.top, 0);
  assert.equal(q.margins.right, 25.4);
  assert.equal(q.margins.bottom, 25.4);
  assert.ok(q.margins.left <= 100);
});

test('regels: stukjes tekst op dezelfde hoogte vormen samen één regel', () => {
  const lines = Pages.groupLines([
    { top: 2, bottom: 18 }, { top: 0, bottom: 20 }, // gewone tekst en een groter woord op regel 1
    { top: 22, bottom: 38 }, { top: 42, bottom: 58 },
  ], 0, 60);
  assert.equal(lines.length, 3);
  assert.deepEqual(lines[0], { top: 0, bottom: 21 });
  assert.deepEqual(lines[1], { top: 21, bottom: 40 });
  assert.deepEqual(lines[2], { top: 40, bottom: 60 });
});

test('regels: een leeg blok telt als één regel', () => {
  assert.deepEqual(Pages.groupLines([], 10, 30), [{ top: 10, bottom: 30 }]);
  assert.deepEqual(Pages.groupLines([{ top: 5, bottom: 5 }], 10, 30), [{ top: 10, bottom: 30 }]);
});

test('pagineren: alles wat past blijft op één pagina', () => {
  const res = Pages.paginate(stack([2, 2], 20), OPTS);
  assert.equal(res.pages, 1);
  assert.deepEqual(res.cuts, []);
  assert.deepEqual(res.pageOf, [0, 0]);
});

test('pagineren: een leeg document is één pagina', () => {
  assert.equal(Pages.paginate([], OPTS).pages, 1);
});

test('pagineren: een blok dat niet meer past, begint bovenaan de volgende pagina', () => {
  /* 4 regels + een ondeelbaar blok van 40: het tweede blok zou op 80–120 komen. */
  const res = Pages.paginate(stack([4, { atom: 40 }], 20), OPTS);
  assert.equal(res.pages, 2);
  assert.deepEqual(res.cuts, [{ block: 1, line: 0, shift: 70, before: 0, forced: false }]);
  assert.deepEqual(res.pageOf, [0, 1]);
  assert.deepEqual(res.shiftAt, [0, 70]); // 80 + 70 = 150 = begin van het tweede tekstvlak
});

test('pagineren: een alinea breekt tussen regels en de rest schuift naar de volgende pagina', () => {
  /* 3 regels, dan een alinea van 6: daarvan passen er 2 (tot 100). */
  const res = Pages.paginate(stack([3, 6], 20), OPTS);
  assert.equal(res.pages, 2);
  assert.deepEqual(res.cuts, [{ block: 1, line: 2, shift: 50, before: 0, forced: false }]);
  assert.equal(res.pageOf[1], 0);
  assert.equal(res.endPage[1], 1);
});

test('pagineren: geen losse regel onderaan (wees): de alinea verhuist dan in haar geheel', () => {
  /* 4 regels, dan een alinea van 5 waarvan er maar 1 past. */
  const res = Pages.paginate(stack([4, 5], 20), OPTS);
  assert.deepEqual(res.cuts.map((c) => [c.block, c.line]), [[1, 0]]);
  assert.deepEqual(res.pageOf, [0, 1]);
});

test('pagineren: geen losse regel bovenaan (weduwe): er gaat een regel extra mee', () => {
  /* 1 regel, dan een alinea van 5 waarvan er 4 passen: er gaan er 3 + 2. */
  const res = Pages.paginate(stack([1, 5], 20), OPTS);
  assert.deepEqual(res.cuts.map((c) => [c.block, c.line]), [[1, 3]]);
});

test('pagineren: bij drie regels gaat de regel onderaan voor, net als bij het afdrukken', () => {
  /* 3 regels, dan een alinea van 3 waarvan er 2 passen: de browser breekt dan 2 + 1. */
  const res = Pages.paginate(stack([3, 3], 20), OPTS);
  assert.deepEqual(res.cuts.map((c) => [c.block, c.line]), [[1, 2]]);
  /* Past er maar 1, dan gaat de hele alinea mee. */
  const res2 = Pages.paginate(stack([4, 3], 20), OPTS);
  assert.deepEqual(res2.cuts.map((c) => [c.block, c.line]), [[1, 0]]);
});

test('pagineren: een lange alinea loopt over meer dan twee pagina’s', () => {
  const res = Pages.paginate(stack([12], 20), OPTS);
  assert.equal(res.pages, 3);
  assert.deepEqual(res.cuts.map((c) => [c.line, c.shift, c.before]), [[5, 50, 0], [10, 50, 50]]);
  assert.equal(res.pageOf[0], 0);
  assert.equal(res.endPage[0], 2);
});

test('pagineren: een kop blijft bij de alinea die volgt', () => {
  /* 3 regels, een kop van 1 regel die nog past, en een alinea van 3 waarvan er maar 1 zou passen. */
  const blocks = stack([3, { n: 1, extra: { keepNext: true, keepTogether: true } }, 3], 20);
  const res = Pages.paginate(blocks, OPTS);
  assert.deepEqual(res.cuts.map((c) => [c.block, c.line]), [[1, 0]]);
  assert.deepEqual(res.pageOf, [0, 1, 1]);
});

test('pagineren: een kop breekt niet tussen regels', () => {
  const blocks = stack([4, { n: 3, extra: { keepNext: true, keepTogether: true } }, 2], 20);
  const res = Pages.paginate(blocks, OPTS);
  assert.deepEqual(res.cuts.map((c) => [c.block, c.line]), [[1, 0]]);
});

test('pagineren: een hele pagina vol koppen blijft gewoon staan (geen eindeloos doorschuiven)', () => {
  const head = { n: 1, extra: { keepNext: true, keepTogether: true } };
  const res = Pages.paginate(stack([head, head, head, head, head, 3], 20), OPTS);
  assert.equal(res.pages, 2);
  assert.deepEqual(res.pageOf, [0, 0, 0, 0, 0, 1]);
});

test('pagineren: een gedwongen pagina-einde begint een nieuwe pagina en bewaart de bovenmarge', () => {
  const blocks = stack([2, { n: 2, extra: { forced: true, mt: 12 } }], 20);
  const res = Pages.paginate(blocks, OPTS);
  assert.equal(res.pages, 2);
  assert.deepEqual(res.cuts, [{ block: 1, line: 0, shift: 122, before: 0, forced: true }]);
});

test('pagineren: een pagina-einde helemaal bovenaan geeft geen lege pagina', () => {
  const blocks = stack([{ n: 2, extra: { forced: true } }, 2], 20);
  assert.equal(Pages.paginate(blocks, OPTS).pages, 1);
});

test('pagineren: twee pagina-einden na elkaar geven geen lege pagina ertussen maar wel twee nieuwe pagina’s met inhoud', () => {
  const blocks = stack([1, { n: 1, extra: { forced: true } }, { n: 1, extra: { forced: true } }], 20);
  const res = Pages.paginate(blocks, OPTS);
  assert.equal(res.pages, 3);
  assert.deepEqual(res.pageOf, [0, 1, 2]);
});

test('pagineren: een blok dat hoger is dan een pagina blijft staan en de rest gaat verder', () => {
  const res = Pages.paginate(stack([{ atom: 130 }, 2], 20), OPTS);
  assert.deepEqual(res.pageOf, [0, 1]);
  assert.ok(res.pages >= 2);
});

test('pagineren: het buitenste element verhuist mee met zijn eerste blok', () => {
  /* Een lijst begint 6 boven haar eerste regel (marge/rand); de verschuiving rekent vanaf de lijst. */
  const blocks = stack([4, 2], 20);
  blocks[1] = para(86, 2, 20, { startTop: 80 });
  const res = Pages.paginate(blocks, OPTS);
  assert.deepEqual(res.cuts, [{ block: 1, line: 0, shift: 70, before: 0, forced: false }]);
});

test('pagineren: regels worden pas opgevraagd als een blok over de rand loopt', () => {
  let asked = 0;
  const blocks = stack([2, 2, 4], 20);
  for (const b of blocks) {
    const lines = b.lines;
    b.lines = () => {
      asked++;
      return lines;
    };
  }
  Pages.paginate(blocks, OPTS);
  assert.equal(asked, 1);
});

test('pagineren: honderden alinea’s komen netjes achter elkaar op pagina’s', () => {
  const res = Pages.paginate(stack(new Array(300).fill(3), 20), { ch: 930, gap: 216 });
  /* 15 alinea's van 60 per pagina (900 van de 930). */
  assert.equal(res.pages, 20);
  assert.equal(res.cuts.length, 19);
  assert.equal(res.pageOf[299], 19);
  for (const c of res.cuts) assert.ok(c.shift > 216 && c.shift < 216 + 60);
});

test('polygoon: banden worden rechthoeken over de volle breedte', () => {
  assert.equal(Pages.polygon([[10, 60.456], [200, 250]]),
    'polygon(0 10px, 100% 10px, 100% 60.46px, 0 60.46px, 0 200px, 100% 200px, 100% 250px, 0 250px)');
});

test('kop- en voettekst: ontbrekende of vreemde velden worden lege tekst', () => {
  const hf = Pages.normalizeHf({ header: { left: 'Links', center: 5 }, footer: 'x', firstPage: { different: 1, footer: { right: 'R' } } });
  assert.deepEqual(hf.header, { left: 'Links', center: '', right: '' });
  assert.deepEqual(hf.footer, { left: '', center: '', right: '' });
  assert.equal(hf.firstPage.different, true);
  assert.equal(hf.firstPage.footer.right, 'R');
  assert.deepEqual(Pages.normalizeHf(null).firstPage, { different: false, header: { left: '', center: '', right: '' }, footer: { left: '', center: '', right: '' } });
  assert.equal(Pages.emptyHf(hf.footer), true);
  assert.equal(Pages.emptyHf(hf.header), false);
});

test('kop- en voettekst: velden invullen voor het scherm', () => {
  const ctx = { page: 3, pages: 12, date: '5 maart 2027', title: 'Jaarverslag' };
  assert.equal(Pages.expand('Pagina {pagina} van {paginas}', ctx), 'Pagina 3 van 12');
  assert.equal(Pages.expand('{titel} · {datum}', ctx), 'Jaarverslag · 5 maart 2027');
  assert.equal(Pages.expand('{PAGINA}/{Paginas} {onbekend}', ctx), '3/12 {onbekend}');
  assert.equal(Pages.expand('', ctx), '');
});

test('kop- en voettekst: dezelfde tekst als CSS voor de afdruk', () => {
  const ctx = { date: '5 maart 2027', title: 'Zei "hallo" \\ dag' };
  assert.equal(Pages.cssContent('Pagina {pagina} van {paginas}', ctx), '"Pagina " counter(page) " van " counter(pages)');
  assert.equal(Pages.cssContent('{titel}', ctx), '"Zei \\"hallo\\" \\\\ dag"');
  assert.equal(Pages.cssContent('', ctx), 'none');
  assert.equal(Pages.cssContent('{datum}', ctx), '"5 maart 2027"');
});

test('afdrukregels: formaat, marges en margevakken', () => {
  const css = Pages.printCss(
    { size: 'A5', orientation: 'landscape', margins: { top: 10, right: 20, bottom: 15, left: 20 } },
    { header: { left: '{titel}' }, footer: { center: 'Pagina {pagina}' } },
    { title: 'Brief', date: 'vandaag' });
  assert.match(css, /@page \{\n {2}size: 210mm 148mm;\n {2}margin: 10mm 20mm 15mm 20mm;/);
  assert.match(css, /@top-left \{ content: "Brief";/);
  assert.match(css, /@top-center \{ content: none;/);
  assert.match(css, /@bottom-center \{ content: "Pagina " counter\(page\);/);
  assert.doesNotMatch(css, /:first/);
});

test('afdrukregels: een andere eerste pagina krijgt eigen margevakken', () => {
  const css = Pages.printCss({}, {
    footer: { center: '{pagina}' },
    firstPage: { different: true, header: {}, footer: { right: 'Titelblad' } },
  }, {});
  const first = css.slice(css.indexOf('@page :first'));
  assert.match(first, /@bottom-center \{ content: none;/);
  assert.match(first, /@bottom-right \{ content: "Titelblad";/);
});

test('inhoudsopgave: niveaus tellen vanaf de hoogste kop en gaan drie diep', () => {
  const out = Pages.tocLevels([
    { id: 'a', level: 2, text: '  Inleiding \n ', page: 1 },
    { id: 'b', level: 3, text: 'Aanleiding', page: 1 },
    { id: 'c', level: 5, text: 'Te diep', page: 2 },
    { id: 'd', level: 4, text: 'Detail', page: 2 },
    { id: 'e', level: 2, text: '   ', page: 3 },
  ]);
  assert.deepEqual(out.map((h) => [h.id, h.level, h.text, h.page]), [['a', 1, 'Inleiding', 1], ['b', 2, 'Aanleiding', 1], ['d', 3, 'Detail', 2]]);
  assert.deepEqual(Pages.tocLevels([]), []);
});

test('documenten uit V1: de oude titel wordt een alinea met stijl Titel, koppen schuiven een niveau op', () => {
  assert.equal(
    Pages.migrateHtml('<h1 style="text-align:center">Titel</h1><h2>Kop</h2><p>tekst</p><H3>Sub</H3><h4>Subsub</h4><h5>x</h5><hr>'),
    '<p class="title" style="text-align:center">Titel</p><h1>Kop</h1><p>tekst</p><h2>Sub</h2><h3>Subsub</h3><h5>x</h5><hr>');
  assert.equal(Pages.migrateHtml(null), '');
  assert.equal(Pages.migrateHtml('<p>geen koppen</p>'), '<p>geen koppen</p>');
});
