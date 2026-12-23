/* Tests van de omzetter voor OpenDocument-presentaties (.odp): een echt bestand van LibreOffice Impress,
   heen en terug door de eigen schrijver, de geldigheid van wat geschreven wordt en de meldingen bij
   bestanden die niet te lezen zijn. De proefbestanden staan in tests/slides-fixtures.js. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ODP = require('../js/fmt-odp.js');
const PPTX = require('../js/fmt-pptx.js');
const Z = require('../js/zip.js');
const X = require('../js/xml.js');
const D = require('../js/deck.js');
const { fixture, PIC_PNG, png, richDeck, sameDeck, textOf, wellFormed } = require('./slides-fixtures.js');

const MIME = 'application/vnd.oasis.opendocument.presentation';
const enc = (s) => new TextEncoder().encode(s);
const dec = (b) => new TextDecoder().decode(b);
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1, what + ': ' + a + ' in plaats van ' + b);
const box = (e, x, y, w, h, what) => [['x', x], ['y', y], ['w', w], ['h', h]].forEach(([k, v]) => near(e[k], v, what + ' ' + k));
const plain = (html) => html.replace(/<[^>]+>/g, '');
const has = (text, re, what) => assert.ok(re.test(text), (what || 'verwacht') + ': ' + re);
const PASSWORD = 'het bestand is beveiligd met een wachtwoord; bewaar het eerst zonder wachtwoord';
const fails = (promise, message) => assert.rejects(promise, (e) => {
  assert.equal(e.message, message);
  return true;
});
async function parts(bytes) {
  const zip = await Z.read(bytes);
  const out = [];
  for (const name of zip.names) out.push({ name, data: await zip.bytes(name), store: name === 'mimetype' });
  return out;
}
/* Wat een .odp niet bewaart: de precieze duur van een overgang (alleen langzaam, gewoon en snel), de overgang
   'omklappen' en animaties. */
const odpDeck = (theme, size) => {
  const deck = richDeck(theme, size);
  for (const s of deck.slides) {
    delete s.anims;
    if (s.trans) s.trans = D.fixTransition({ ...s.trans, type: s.trans.type === 'flip' ? 'fade' : s.trans.type, dur: s.trans.dur >= 0.9 ? 1 : s.trans.dur >= 0.6 ? 0.75 : 0.5 });
  }
  return deck;
};

/* ---------- Aanmelden ---------- */
test('het formaat meldt zich aan bij het register', () => {
  const seen = [];
  globalThis.Pillar = { formats: { register: (f) => seen.push(f) } };
  try {
    delete require.cache[require.resolve('../js/fmt-odp.js')];
    require('../js/fmt-odp.js');
  } finally {
    delete globalThis.Pillar;
  }
  assert.equal(seen.length, 1, 'alleen .odp; .pptx was al geladen');
  const f = seen[0];
  assert.equal(f.id, 'odp');
  assert.deepEqual(f.ext, ['odp', 'otp']);
  assert.equal(f.name, 'OpenDocument-presentatie');
  assert.equal(f.app, 'slides');
  assert.equal(f.binary, true);
  assert.equal(f.mime, MIME);
  assert.equal(typeof f.read, 'function');
  assert.equal(typeof f.write, 'function');
});

/* ---------- Een echt bestand van LibreOffice ---------- */
test('LibreOffice: titeldia, notities en het diaformaat', async () => {
  const d = await ODP.format.read(fixture('lo.odp'), { name: 'lo.odp' });
  assert.equal(d.slides.length, 3);
  assert.equal(d.size, undefined, '33,87 × 19,05 cm is 16:9');
  assert.equal(d.theme, 'krijt');
  const s = d.slides[0];
  assert.equal(s.layout, 'title');
  assert.equal(s.notes, 'Welkom heten.');
  assert.equal(s.bg, null);
  assert.equal(s.els.length, 2);
  const [title, sub] = s.els;
  assert.equal(title.role, 'title');
  assert.equal(title.html, 'Jaarverslag');
  assert.equal(title.al, 'center');
  assert.equal(title.fs, 44, '44 punt op een dia van 19,05 cm hoog is 44 px op 540');
  box(title, 54, 167.8, 612, 115.7, 'de titel');
  assert.equal(sub.html, 'Cijfers en vooruitblik');
  assert.equal(sub.role, undefined);
  box(sub, 108, 306, 504, 138, 'de ondertitel');
});

test('LibreOffice: opsomming, vorm, lijn, bijgesneden afbeelding en tabel', async () => {
  const d = await ODP.readOdp(fixture('lo.odp'));
  const s = d.slides[1];
  assert.equal(s.layout, 'content');
  assert.deepEqual(s.els.map((e) => e.type + (e.shape ? ':' + e.shape : '')), ['text', 'text', 'shape:round', 'shape:line', 'image', 'table']);
  const [title, body, shape, line, image, table] = s.els;
  assert.equal(title.html, 'Hoogtepunten');
  assert.equal(body.html, '<ul><li>Omzet groeide<ul><li><span style="font-size:28px">Vooral in het noorden</span></li></ul></li>' +
    '<li><b>Vet</b> en <i><span style="color:#c02020">rood</span></i></li></ul>');
  assert.equal(body.bullets, true);
  assert.equal(body.fs, 32);

  /* Een gedraaide vorm staat in een .odp als draaiing om de oorsprong plus een verschuiving. */
  assert.equal(shape.rot, 15);
  box(shape, 576 - 1.5, 72 - 1.5, 144 + 3, 72 + 3, 'de vorm');
  assert.equal(shape.fill, '#2b7fd9');
  assert.equal(shape.stroke, '#103060');
  assert.equal(shape.sw, 3);
  assert.equal(shape.html, 'Vorm');

  box(line, 576, 180, 144, 36, 'de lijn');
  assert.equal(line.stroke, '#202020');
  assert.equal(line.heads, 'none');

  box(image, 576, 252, 144, 72, 'de afbeelding');
  assert.equal(image.src, 'data:image/png;base64,' + PIC_PNG, 'de bytes van de afbeelding zijn ongewijzigd');
  /* Bijsnijden staat er als lengte: een kwart van de 40 punten brede afbeelding. */
  near(image.crop.l * 1000, 250, 'bijsnijden links (in duizendsten)');
  assert.deepEqual([image.crop.t, image.crop.r, image.crop.b], [0, 0, 0]);

  box(table, 576, 360, 288, 72, 'de tabel');
  assert.deepEqual(table.cells.map((r) => r.map((c) => plain(c.html))), [['Regio', 'Omzet'], ['Noord', '120']]);
  assert.equal(table.cells[0][0].fill, '#4f81bd', 'LibreOffice schrijft de tabelstijl uit als kleuren per cel');
  assert.equal(table.cells[1][1].fill, '#ffe080');
  assert.deepEqual(table.cw, [0.5, 0.5]);
});

test('LibreOffice: verborgen dia met een grafiek uit een ingesloten grafiekobject', async () => {
  const d = await ODP.readOdp(fixture('lo.odp'));
  const s = d.slides[2];
  assert.equal(s.hidden, true);
  assert.equal(s.layout, 'only');
  const chart = s.els[1];
  assert.equal(chart.type, 'chart');
  assert.equal(chart.kind, 'column');
  assert.equal(chart.title, 'Omzet');
  assert.equal(chart.legend, true);
  assert.deepEqual(chart.cats, ['Q1', 'Q2', 'Q3']);
  assert.deepEqual(chart.series, [{ name: 'Noord', values: [12, 19, 14], color: '#4f81bd' }, { name: 'Zuid', values: [8, 11, 17], color: '#c0504d' }]);
  box(chart, 72, 108, 432, 288, 'de grafiek');
});

test('LibreOffice en python-pptx: hetzelfde bestand als .odp en als .pptx geeft dezelfde presentatie', async () => {
  const a = await ODP.readOdp(fixture('lo.odp'));
  const b = await PPTX.readPptx(fixture('py.pptx'));
  assert.equal(a.slides.length, b.slides.length);
  a.slides.forEach((s, i) => {
    const t = b.slides[i];
    assert.equal(s.layout, t.layout);
    assert.equal(s.notes, t.notes);
    assert.equal(!!s.hidden, !!t.hidden);
    assert.equal(s.els.length, t.els.length);
    s.els.forEach((e, j) => {
      const f = t.els[j];
      assert.equal(e.type, f.type);
      box(e, f.x, f.y, f.w, f.h, 'dia ' + (i + 1) + ' onderdeel ' + (j + 1));
      if (e.type === 'text' || e.type === 'shape') assert.deepEqual(textOf(e.html), textOf(f.html));
      if (e.type === 'text') assert.equal(e.fs, f.fs);
    });
  });
});

/* ---------- Heen en terug ---------- */
for (const [theme, size] of [['marmer', '16:9'], ['nacht', '4:3'], ['zand', '16:9'], ['krijt', '4:3'], ['bos', '16:9'], ['oceaan', '16:9']]) {
  test('heen en terug: een presentatie met alles erop blijft gelijk (' + theme + ', ' + size + ')', async () => {
    const deck = odpDeck(theme, size);
    const bytes = await ODP.format.write(deck, { title: 'Proef' });
    assert.ok(bytes instanceof Uint8Array);
    sameDeck(deck, await ODP.format.read(bytes, { name: 'Proef.odp' }));
  });
}

test('heen en terug: animaties gaan niet mee, een overgang houdt soort en richting', async () => {
  const deck = richDeck('marmer', '16:9');
  const back = await ODP.readOdp(await ODP.writeOdp(deck, {}));
  assert.ok(back.slides.every((s) => !s.anims), 'geen animaties');
  assert.deepEqual(back.slides.map((s) => (s.trans ? s.trans.type + (s.trans.dir ? ' ' + s.trans.dir : '') : '')), ['fade', 'push left', 'wipe down', 'zoom', 'fade', '', '', ''], 'omklappen wordt vervagen');
  assert.deepEqual(back.slides.map((s) => (s.trans ? s.trans.dur : 0)), [0.75, 0.75, 1, 0.75, 1, 0, 0, 0], 'langzaam, gewoon of snel');
  for (const dir of ['left', 'right', 'up', 'down']) {
    for (const type of ['push', 'wipe']) {
      const one = await ODP.readOdp(await ODP.writeOdp({ theme: 'marmer', slides: [{ els: [], trans: { type, dur: 0.5, dir } }] }, {}));
      assert.deepEqual(one.slides[0].trans, { type, dur: 0.5, dir }, type + ' ' + dir);
    }
  }
});

test('heen en terug: twee keer achter elkaar verandert er niets meer', async () => {
  const once = await ODP.readOdp(await ODP.writeOdp(richDeck('zand', '16:9'), {}));
  const twice = await ODP.readOdp(await ODP.writeOdp(once, {}));
  sameDeck(once, twice);
});

test('heen en terug: tekst met bijzondere tekens, spaties en lege onderdelen', async () => {
  const deck = {
    theme: 'krijt', slides: [{
      id: 's1', bg: '#102030', notes: 'Regel 1\nRegel 2 met <haakjes> & "aanhalingstekens"', els: [
        { id: 'a', type: 'text', x: 40, y: 40, w: 500, h: 80, fs: 24, html: 'Prijs &lt; €&nbsp;5 &amp; "gratis" — één çédille 日本語' },
        { id: 'b', type: 'text', x: 40, y: 140, w: 500, h: 80, fs: 24, html: '', bullets: true },
        { id: 'c', type: 'shape', shape: 'rect', x: 40, y: 240, w: 200, h: 80 },
        { id: 'd', type: 'table', x: 40, y: 340, w: 400, h: 80, cells: [[{ html: '' }, { html: 'x &amp; y' }]], cw: [0.5, 0.5], head: false, band: false, fs: 18 },
        { id: 'e', type: 'text', x: 40, y: 440, w: 500, h: 60, fs: 20, html: 'een&nbsp; &nbsp; brede&nbsp; spatie<br>en een nieuwe regel' },
      ],
    }],
  };
  const back = await ODP.readOdp(await ODP.writeOdp(deck, { title: 'A & B <c>' }));
  assert.equal(back.slides[0].els.length, 5);
  const [a, b, c, d, e] = back.slides[0].els;
  assert.equal(back.slides[0].bg, '#102030');
  assert.equal(back.slides[0].notes, deck.slides[0].notes);
  assert.equal(textOf(a.html)[0].runs[0].split('|')[0], 'Prijs < € 5 & "gratis" — één çédille 日本語');
  assert.equal(b.html, '');
  assert.equal(b.bullets, true, 'een leeg vak met opsommingstekens blijft dat');
  assert.equal(c.type, 'shape');
  assert.deepEqual(d.cells[0].map((x) => plain(x.html)), ['', 'x &amp; y']);
  assert.deepEqual(textOf(e.html)[0].runs.map((r) => r.split('|')[0]), ['een    brede  spatie', 'BR', 'en een nieuwe regel'], 'meer spaties achter elkaar blijven staan');
});

test('heen en terug: via .odp naar .pptx en terug blijft de presentatie gelijk', async () => {
  const deck = odpDeck('marmer', '16:9');
  const viaOdp = await ODP.readOdp(await ODP.writeOdp(deck, {}));
  const viaBoth = await PPTX.readPptx(await PPTX.writePptx(viaOdp, {}));
  sameDeck(deck, viaBoth);
});

/* ---------- Wat er geschreven wordt ---------- */
/* Controleert het pakket: mimetype vooraan en onverpakt, het manifest klopt met de inhoud, elke XML is
   welgevormd, elke stijl en elk bestand waarnaar verwezen wordt bestaat. */
async function checkPackage(bytes) {
  /* Het eerste bestand in de zip is 'mimetype', zonder compressie en zonder extra velden: zo herkent een
     programma het soort document zonder de zip te openen. */
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(view.getUint32(0, true), 0x04034b50, 'begint met een zip-onderdeel');
  assert.equal(view.getUint16(8, true), 0, 'het eerste onderdeel is niet gecomprimeerd');
  assert.equal(view.getUint16(26, true), 8, 'de naam is 8 tekens');
  assert.equal(view.getUint16(28, true), 0, 'geen extra velden voor de inhoud');
  assert.equal(dec(bytes.subarray(30, 38)), 'mimetype');
  assert.equal(dec(bytes.subarray(38, 38 + MIME.length)), MIME);

  const zip = await Z.read(bytes);
  assert.equal(new Set(zip.names).size, zip.names.length, 'geen onderdeel staat dubbel in de zip');
  assert.equal(zip.names[0], 'mimetype');
  const texts = new Map();
  for (const name of zip.names) {
    if (/\.xml$/.test(name)) {
      texts.set(name, await zip.text(name));
      wellFormed(texts.get(name), name);
    }
  }
  for (const need of ['content.xml', 'styles.xml', 'meta.xml', 'META-INF/manifest.xml']) assert.ok(zip.has(need), need + ' is er');
  /* Het manifest noemt elk bestand, en niets dat er niet is. */
  const manifest = X.parse(texts.get('META-INF/manifest.xml')).children('file-entry');
  const listed = new Map(manifest.map((n) => [n.attr('manifest:full-path'), n.attr('manifest:media-type')]));
  assert.equal(listed.get('/'), MIME);
  for (const name of zip.names) {
    if (name !== 'mimetype' && name !== 'META-INF/manifest.xml') assert.ok(listed.has(name), name + ' staat in het manifest');
  }
  for (const path of listed.keys()) {
    if (path === '/') continue;
    if (path.endsWith('/')) assert.ok(zip.has(path + 'content.xml'), 'het ingesloten object ' + path + ' heeft inhoud');
    else assert.ok(zip.has(path), path + ' uit het manifest is er');
  }
  /* Verwijzingen naar bestanden */
  const content = texts.get('content.xml');
  for (const m of content.matchAll(/xlink:href="([^"]*)"/g)) {
    const href = m[1].replace(/^\.\//, '');
    assert.ok(zip.has(href) || zip.has(href + '/content.xml'), 'de verwijzing naar ' + m[1] + ' wijst naar een bestand dat er is');
  }
  /* Elke stijl die gebruikt wordt, is beschreven: in content.xml zelf of in styles.xml. */
  const styles = texts.get('styles.xml');
  const defined = new Set();
  for (const text of [content, styles]) for (const m of text.matchAll(/<(?:style:style|text:list-style|style:page-layout|style:presentation-page-layout|style:master-page) style:name="([^"]*)"/g)) defined.add(m[1]);
  const drawn = new Set([...styles.matchAll(/<draw:(?:marker|stroke-dash) draw:name="([^"]*)"/g)].map((m) => m[1]));
  for (const text of [content, styles]) {
    for (const m of text.matchAll(/\b(?:draw|text|table|presentation):(?:style-name|text-style-name|master-page-name|presentation-page-layout-name)="([^"]*)"/g)) {
      assert.ok(defined.has(m[1]), 'de stijl ' + m[1] + ' is beschreven');
    }
    for (const m of text.matchAll(/\bstyle:(?:parent-style-name|page-layout-name)="([^"]*)"/g)) assert.ok(defined.has(m[1]), 'de stijl ' + m[1] + ' waarvan geërfd wordt is beschreven');
    for (const m of text.matchAll(/\bdraw:(?:marker-start|marker-end|stroke-dash)="([^"]*)"/g)) assert.ok(drawn.has(m[1]), 'de pijlpunt of streep ' + m[1] + ' is beschreven');
    for (const m of text.matchAll(/\bstyle:font-name="([^"]*)"/g)) assert.ok(text.includes('<style:font-face style:name="' + m[1] + '"'), 'het lettertype ' + m[1] + ' is beschreven');
  }
  /* De namen van onderdelen op een dia zijn uniek. */
  for (const page of content.split('<draw:page ').slice(1)) {
    const names = [...page.matchAll(/<draw:(?:frame|custom-shape|line|g) draw:name="([^"]*)"/g)].map((m) => m[1]);
    assert.equal(new Set(names).size, names.length, 'elk onderdeel op een dia heeft een eigen naam');
  }
  return { zip, texts };
}

test('schrijven: het pakket is geldig, met alles erop en eraan', async () => {
  for (const size of ['16:9', '4:3']) {
    const { zip, texts } = await checkPackage(await ODP.writeOdp(richDeck('marmer', size), { title: 'Jaarverslag & meer' }));
    const content = texts.get('content.xml');
    const styles = texts.get('styles.xml');
    has(styles, size === '4:3' ? /fo:page-width="28cm" fo:page-height="21cm"/ : /fo:page-width="28cm" fo:page-height="15\.75cm"/, 'het diaformaat');
    has(styles, /<style:master-page style:name="Pillar_20_Marmer" style:display-name="Pillar Marmer"/, 'het diamodel draagt de naam van het thema');
    assert.equal((content.match(/<draw:page /g) || []).length, 8);
    assert.equal((content.match(/<presentation:notes /g) || []).length, 3, 'notities bij dia 1, 4 en 8');
    has(content, /presentation:visibility="hidden"/, 'de verborgen dia');
    has(content, /<presentation:footer-decl presentation:name="ftr1">Pillar BV — jaarverslag<\/presentation:footer-decl>/);
    has(texts.get('meta.xml'), /<dc:title>Jaarverslag &amp; meer<\/dc:title>/);
    /* Grafieken zijn echte grafiekobjecten met de gegevens in een tabel. */
    const charts = zip.names.filter((n) => /^Object \d+\/content\.xml$/.test(n));
    assert.equal(charts.length, 4);
    const first = texts.get('Object 1/content.xml');
    has(first, /<chart:chart [^>]*chart:class="chart:bar"/);
    has(first, /<table:table table:name="local-table">/);
    has(first, /office:value-type="float" office:value="23"/);
    has(texts.get('Object 2/content.xml'), /chart:class="chart:circle"/);
    has(texts.get('Object 3/content.xml'), /chart:class="chart:line"/);
    has(texts.get('Object 4/content.xml'), /chart:vertical="true"/, 'een staafgrafiek ligt');
    /* De afbeeldingen: png, jpg en svg, elk één keer. */
    assert.deepEqual(zip.names.filter((n) => /^Pictures\//.test(n)).map((n) => n.slice(n.lastIndexOf('.') + 1)).sort(), ['jpg', 'png', 'svg']);
    assert.equal(dec(await zip.bytes('mimetype')), MIME);
  }
});

test('schrijven: vormen, lijnen, tekst en tabel staan er zoals LibreOffice ze kent', async () => {
  const { texts } = await checkPackage(await ODP.writeOdp(richDeck('marmer', '16:9'), {}));
  const content = texts.get('content.xml');
  const pages = content.split('<draw:page ').slice(1);
  /* Elke vorm heeft een eigen pad, zodat hij er in LibreOffice net zo uitziet als in Slides. */
  assert.equal((pages[2].match(/<draw:custom-shape /g) || []).length, 19);
  assert.equal((pages[2].match(/draw:type="non-primitive"/g) || []).length, 19);
  for (const m of pages[2].matchAll(/draw:enhanced-path="([^"]*)"/g)) has(m[1], /^M -?\d+ -?\d+ [MLCZ \d-]+ N$/, 'een pad van alleen lijnen en krommen');
  assert.equal((pages[2].match(/<draw:line /g) || []).length, 4);
  /* Pijlpunten staan in de stijl van de lijn, en gelijke stijlen staan er één keer: einde, beide (2) en begin. */
  assert.equal((content.match(/draw:marker-(start|end)="Pillar_Pijl"/g) || []).length, 4);
  has(content, /draw:stroke-dash="Pillar_Stip"/);
  has(content, /draw:stroke-dash="Pillar_Streep"/);
  has(pages[2], /draw:transform="rotate \(-0\.261799\) translate \(/, 'een draaiing van 15 graden met de klok mee');
  /* Tekst: de eerste titel is de titel van de dia, lijsten zijn echte lijsten. */
  has(pages[1], /<draw:frame draw:name="Titel 1"[^>]*presentation:class="title"/);
  has(pages[1], /<text:list text:style-name="L\d+"><text:list-item><text:p [^>]*><text:span [^>]*>Omzet groeide met 12%<\/text:span><\/text:p><\/text:list-item><text:list-item><text:list><text:list-item>/, 'een lijst in een lijst');
  has(content, /<text:list-level-style-number text:level="1" style:num-suffix="\." style:num-format="1">/, 'een genummerde lijst');
  has(content, /fo:clip="rect\([\d.]+cm, 0cm, [\d.]+cm, [\d.]+cm\)"/, 'bijsnijden als lengte per kant');
  has(content, /draw:image-opacity="40%"/);
  has(pages[3], /<draw:g draw:name="Groep \d+">/);
  has(pages[4], /<table:table [^>]*table:use-first-row-styles="true" table:use-banding-rows-styles="true"/);
  assert.equal((pages[4].match(/<table:table-row /g) || []).length, 6);
  has(content, /smil:type="pushWipe" smil:subtype="fromRight"/, 'schuiven naar links komt van rechts');
  assert.ok(!/anim:par/.test(content), 'geen animaties');
});

test('schrijven: vreemde invoer geeft toch een geldig bestand', async () => {
  for (const data of [null, {}, { slides: [] }, { theme: 'bestaat-niet', slides: [null, { els: 'nee' }] }]) {
    const bytes = await ODP.writeOdp(data, {});
    await checkPackage(bytes);
    assert.ok((await ODP.readOdp(bytes)).slides.length >= 1, 'er is altijd minstens één dia');
  }
  const odd = {
    theme: 'marmer', slides: [{
      els: [
        { type: 'onbekend', x: 1, y: 1, w: 10, h: 10 }, null,
        { type: 'image', src: 'https://example.org/foto.png', x: 10, y: 20, w: 300, h: 200 },
        { type: 'image', src: 'data:text/plain;base64,QQ==', x: 10, y: 20, w: 30, h: 40 },
        { type: 'shape', shape: 'bestaat-niet', x: -50, y: 9999, w: 0, h: -5, fill: 'javascript:alert(1)', html: '<script>x</script>ok' },
        { type: 'table', x: 0, y: 0, w: 100, h: 50, cells: [] },
        { type: 'chart', x: 0, y: 0, w: 100, h: 50, kind: 'taart', series: 'nee' },
        { type: 'text', x: 5, y: 5, w: 100, h: 30, html: '<b>niet gesloten', fs: 'groot', color: 'rood' },
      ],
      anims: [{ el: 'bestaat-niet', kind: 'in', fx: 'fade' }], trans: { type: 'raar' },
    }],
  };
  const bytes = await ODP.writeOdp(odd, { title: '' });
  const { zip } = await checkPackage(bytes);
  assert.ok(!zip.names.some((n) => /^Pictures\//.test(n)), 'een afbeelding van internet of een tekstbestand wordt niet ingesloten');
  const back = await ODP.readOdp(bytes);
  assert.ok(back.slides[0].els.some((e) => /example\.org\/foto\.png/.test(e.html || '')), 'de afbeelding van internet staat er als vak met het adres');
});

/* ---------- Bestanden die niet te lezen zijn ---------- */
test('lezen: duidelijke meldingen bij bestanden die geen presentatie zijn', async () => {
  const office = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"';
  const doc = (body) => '<office:document-content ' + office + '><office:body>' + body + '</office:body></office:document-content>';
  await fails(ODP.readOdp(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0])), PASSWORD);
  await fails(ODP.readOdp(enc('gewoon wat tekst')), 'dit is geen OpenDocument-presentatie');
  await fails(ODP.readOdp(new Uint8Array(0)), 'dit is geen OpenDocument-presentatie');
  await fails(ODP.readOdp(new Uint8Array([0x50, 0x4b, 3, 4, 1, 2, 3, 4, 5])), 'het bestand is beschadigd');
  await fails(ODP.readOdp(fixture('lo.odp').slice(0, 9000)), 'het bestand is beschadigd');
  await fails(ODP.readOdp(await Z.write([{ name: 'content.xml', data: doc('<office:text/>') }])), 'dit is een tekstdocument, geen presentatie');
  await fails(ODP.readOdp(await Z.write([{ name: 'content.xml', data: doc('<office:spreadsheet/>') }])), 'dit is een rekenblad, geen presentatie');
  await fails(ODP.readOdp(await Z.write([{ name: 'content.xml', data: doc('<office:presentation/>') }])), 'deze presentatie bevat geen dia\u2019s');
  await fails(ODP.readOdp(await Z.write([{ name: 'leesmij.txt', data: 'x' }])), 'dit bestand bevat geen presentatie');
  await fails(ODP.readOdp(await Z.write([{ name: 'content.xml', data: 'geen <xml' }])), 'dit bestand bevat geen presentatie');
  /* Een PowerPoint-bestand met de extensie .odp. */
  await fails(ODP.readOdp(fixture('py.pptx')), 'dit is een PowerPoint-presentatie met de verkeerde extensie; geef het bestand de extensie .pptx');
  /* Een presentatie met een wachtwoord: het manifest noemt de versleuteling. */
  const locked = await Z.write([
    { name: 'mimetype', data: MIME, store: true },
    { name: 'META-INF/manifest.xml', data: '<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml">' +
      '<manifest:encryption-data manifest:checksum-type="SHA1/1K" manifest:checksum="x"/></manifest:file-entry></manifest:manifest>' },
    { name: 'content.xml', data: new Uint8Array([1, 2, 3, 4]) },
  ]);
  await fails(ODP.readOdp(locked), PASSWORD);
});

test('lezen: wat verviel, staat in info.notes', async () => {
  /* Het bestand van LibreOffice zelf en de eigen schrijver geven niets te melden. */
  const quiet = { name: 'lo.odp' };
  await ODP.format.read(fixture('lo.odp'), quiet);
  assert.equal(quiet.notes, undefined);
  const own = {};
  const written = await ODP.format.write(richDeck('marmer', '16:9'), {});
  await ODP.format.read(written, own);
  assert.equal(own.notes, undefined);
  /* Met een animatie op een onderdeel, een ingesloten object zonder plaatje en een afbeelding in een onbekend formaat. */
  const anim = '<anim:par xmlns:anim="urn:oasis:names:tc:opendocument:xmlns:animation:1.0" presentation:node-type="timing-root"><anim:seq presentation:node-type="main-sequence">' +
    '<anim:par><anim:set smil:targetElement="id1" smil:attributeName="visibility" smil:to="visible"/></anim:par></anim:seq></anim:par>';
  const object = '<draw:frame svg:x="1cm" svg:y="1cm" svg:width="4cm" svg:height="3cm"><draw:object-ole xlink:href="./Object 9"/></draw:frame>';
  const changed = (await parts(written)).map((p) => {
    if (p.name === 'Pictures/afbeelding2.jpg') return { ...p, data: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) };
    if (p.name === 'content.xml') return { ...p, data: dec(p.data).replace(/<\/draw:page>/, anim + object + '</draw:page>') };
    return p;
  });
  const info = { name: 'proef.odp' };
  const d = await ODP.format.read(await Z.write(changed), info);
  assert.deepEqual(info.notes, [
    'een afbeelding in een formaat dat Pillar niet kent is vervangen door een leeg vak',
    'een ingesloten object is niet overgenomen',
    'animaties zijn niet overgenomen',
  ]);
  for (const n of info.notes) assert.match(n, /^[a-z].*[^.]$/, 'kleine letter, zonder punt');
  assert.equal(d.slides.length, 8, 'de rest van de presentatie is er gewoon');
});

test('lezen: een vrije vorm en een vorm uit LibreOffice zelf', async () => {
  const frame = (inner) => '<draw:custom-shape draw:style-name="gr1" draw:layer="layout" svg:width="4cm" svg:height="3cm" svg:x="2cm" svg:y="1cm">' + inner + '</draw:custom-shape>';
  const written = await ODP.writeOdp({ theme: 'marmer', slides: [{ els: [{ type: 'shape', shape: 'rect', x: 10, y: 10, w: 50, h: 50, fill: '#336699' }] }] }, {});
  const extra =
    /* een vijfhoek met een eigen pad: geen vorm van Slides, dus een tekening */
    frame('<draw:enhanced-geometry svg:viewBox="0 0 400 300" draw:type="non-primitive" draw:enhanced-path="M 0 0 L 400 0 350 300 200 150 0 300 Z N"/>') +
    /* vormen die LibreOffice bij naam kent */
    frame('<text:p>Hallo</text:p><draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="ellipse" draw:enhanced-path="U 10800 10800 10800 10800 0 360 Z N"/>') +
    frame('<draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="right-arrow" draw:mirror-horizontal="true" draw:enhanced-path="M 0 ?f0 L ?f1 ?f0 Z N"/>') +
    frame('<draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="ooxml-star5" draw:enhanced-path="M 0 ?f0 Z N"/>');
  const changed = (await parts(written)).map((p) => (p.name === 'content.xml' ? { ...p, data: dec(p.data).replace('</draw:page>', extra + '</draw:page>') } : p));
  const els = (await ODP.readOdp(await Z.write(changed))).slides[0].els;
  assert.deepEqual(els.map((e) => e.type + (e.shape ? ':' + e.shape : '')), ['shape:rect', 'image', 'shape:ellipse', 'shape:arrowLeft', 'shape:star']);
  assert.match(els[1].src, /^data:image\/svg\+xml;base64,/);
  has(dec(Z.parseDataUrl(els[1].src).bytes), /<path d="M0 0L400 0L350 300L200 150L0 300Z" fill="#336699"/, 'het pad en de kleur van de vrije vorm');
  /* 4 × 3 cm op (2, 1) cm van een dia van 28 cm breed. */
  const k = 960 / 28;
  for (const e of els.slice(1)) box(e, 2 * k, k, 4 * k, 3 * k, 'de vorm');
  assert.equal(els[2].html, 'Hallo');
  assert.equal(els[0].fill, '#336699');
  assert.equal(els[0].src, undefined);
  /* En de afbeelding van een presentatie blijft na schrijven en lezen dezelfde. */
  const back = await ODP.readOdp(await ODP.writeOdp({ theme: 'marmer', slides: [{ els: [{ type: 'image', x: 0, y: 0, w: 120, h: 80, src: png }] }] }, {}));
  assert.equal(back.slides[0].els[0].src, png);
});
