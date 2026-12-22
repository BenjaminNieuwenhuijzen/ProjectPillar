/* Tests van de RTF-omzetter: lezen (ook van WordPad en LibreOffice) en schrijven. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/fmt-rtf.js');
const { fixture } = require('./fmt-fixtures.js');

/* RTF is een bytestroom: elk teken hieronder is één byte. */
const bytes = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const read = (s) => R.readRtf(bytes(s));
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAYAAAC56t6BAAAAEklEQVR4nGP4z8DwHwyBNBgAAEnnB/kSiFEfAAAAAElFTkSuQmCC';

test('rtf: het formaat wordt aan de inhoud herkend, ongeacht de extensie', () => {
  const f = R.formats[0];
  assert.deepEqual([f.id, f.ext, f.open, f.binary], ['rtf', ['rtf'], 'write', true]);
  assert.equal(f.sniff(bytes('{\\rtf1\\ansi tekst}'), 'doc'), true);
  assert.equal(f.sniff(bytes('{"json": 1}'), 'rtf'), false);
  assert.throws(() => read('Geen rtf'), /dit is geen rtf-bestand/);
});

test('rtf lezen: een bestand zoals WordPad het schrijft', () => {
  const src = '{\\rtf1\\ansi\\ansicpg1252\\deff0\\nouicompat\\deflang1043{\\fonttbl{\\f0\\fnil\\fcharset0 Calibri;}{\\f1\\fnil\\fcharset2 Symbol;}{\\f2\\fnil\\fcharset204 Calibri;}{\\f3\\fmodern Courier New;}}\r\n' +
    '{\\colortbl ;\\red255\\green0\\blue0;\\red0\\green0\\blue255;}\r\n{\\*\\generator Riched20 10.0.19041}\\viewkind4\\uc1 \r\n' +
    "\\pard\\sa200\\sl276\\slmult1\\qc\\b\\f0\\fs44\\lang19 Caf\\'e9 \\u8364?5\\b0\\fs22\\par\r\n" +
    "\\pard\\sa200\\sl276\\slmult1 Gewoon \\b vet\\b0  \\i cursief\\i0  \\ul streep\\ulnone  \\cf1 rood\\cf0  {\\f2\\'cf\\'f0\\'e8\\'e2\\'e5\\'f2} accolade \\{x\\} en \\\\ \\tab tab\\line regel\\~hard\\par\r\n" +
    "\\pard{\\pntext\\f1\\'B7\\tab}{\\*\\pn\\pnlvlblt\\pnf1\\pnindent0{\\pntxtb\\'B7}}\\fi-360\\li720\\sa200\\sl276\\slmult1 een\\par\r\n{\\pntext\\f1\\'B7\\tab}twee\\par\r\n" +
    '\\pard{\\pntext\\f0 1.\\tab}{\\*\\pn\\pnlvlbody\\pnf0\\pnindent0\\pnstart1\\pndec{\\pntxta.}}\r\n\\fi-360\\li720\\sa200\\sl276\\slmult1 eerst\\par\r\n{\\pntext\\f0 2.\\tab}dan\\par\r\n' +
    '\\pard\\sa200 {\\f3 code();}\\par\r\n\\pard\\sa200 na\\par\r\n}\r\n\u0000';
  assert.equal(read(src).html,
    '<p style="text-align:center"><span style="font-size:22pt"><b>Caf\u00e9 \u20ac5</b></span></p>' +
    '<p>Gewoon <b>vet</b> <i>cursief</i> <u>streep</u> <span style="color:#ff0000">rood</span> \u041f\u0440\u0438\u0432\u0435\u0442 accolade {x} en \\ \ttab<br>regel\u00a0hard</p>' +
    '<ul><li>een</li><li>twee</li></ul><ol><li>eerst</li><li>dan</li></ol><pre>code();</pre><p>na</p>');
});

test('rtf lezen: codepagina\u2019s, Unicode met vervangtekens, en groepen die geen tekst zijn', () => {
  const out = read("{\\rtf1\\ansi\\ansicpg1250{\\info{\\title Mijn titel}{\\author Iemand}}{\\header Koptekst}{\\footer Voet}\\pard \\'9e\\'e8 \\uc2\\u26085\\'93\\'fa! " +
    '\\uc0\\u9731 zonder{\\footnote voetnoot}{\\v verborgen} \\emdash  \\rquote  \\bullet\\par}');
  assert.deepEqual(out, { html: '<p>\u017e\u010d \u65e5! \u2603zonder \u2014 \u2019 \u2022</p>', title: 'Mijn titel' });
  /* Negatieve \u-waarden zijn tekens boven 32767. */
  assert.equal(read('{\\rtf1 \\u-10179?\\u-8704? ok\\par}').html, '<p>\ud83d\ude00 ok</p>');
});

test('rtf lezen: tabellen met kopregel, uitlijning en meerdere alinea\u2019s in een cel', () => {
  const out = read('{\\rtf1\\ansi\\trowd\\trhdr\\cellx1000\\cellx2000\\pard\\intbl A\\cell B\\cell\\row\\trowd\\cellx1000\\cellx2000\\pard\\intbl\\qr 1\\cell\\pard\\intbl regel\\par twee\\cell\\row\\pard Na\\par}');
  assert.equal(out.html, '<table><tbody><tr><th>A</th><th>B</th></tr><tr><td style="text-align:right">1</td><td>regel<br>twee</td></tr></tbody></table><p>Na</p>');
});

test('rtf lezen: koppen via profiel of overzichtsniveau, koppelingen en afbeeldingen', () => {
  const out = read('{\\rtf1\\ansi{\\stylesheet{\\s1\\b\\fs32 heading 1;}{\\s7 Mijn stijl;}}\\pard\\s1\\b\\fs32 Kop\\par\\pard\\plain\\s7 tekst ' +
    '{\\field{\\*\\fldinst{HYPERLINK "https://x.nl/a b"}}{\\fldrslt{\\ul\\cf1 klik}}}\\par\\pard\\outlinelevel1 Kop2\\par\\pard ' +
    '{\\pict\\pngblip\\picw2\\pich3\\picwgoal30\\pichgoal45 89504e470d0a1a0a\n0000000d49484452000000020000000308060000}' +
    '{\\*\\shppict{\\pict\\jpegblip\\bin4 ' + String.fromCharCode(255, 216, 255, 217) + '}}{\\nonshppict{\\pict\\wmetafile8 0100}}\\par}');
  assert.equal(out.html, '<h1>Kop</h1><p>tekst <a href="https://x.nl/a b">klik</a></p><h2>Kop2</h2>' +
    '<p><img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAYAAA==" width="2" height="3" alt=""><img src="data:image/jpeg;base64,/9j/2Q==" alt=""></p>');
});

test('rtf lezen: een echt bestand uit LibreOffice (Word-document bewaard als RTF)', () => {
  const out = R.readRtf(fixture('rtf'));
  assert.equal(out.html,
    '<h1>Jaarverslag 2024</h1><p>Gewone tekst met <b>vet</b>, <i>cursief</i>, <u>onderstreept</u>, <s>doorgehaald</s> en <span style="color:#c8325e">rood</span>. ' +
    'Euroteken \u20ac en \u00eb\u00ef\u00e9, \u201caanhalingstekens\u201d en \u65e5\u672c\u8a9e. x<sup>2</sup></p><p>Regel een<br>regel twee\tna tab.</p>' +
    '<p>Zie <a href="https://pillar.app/help?a=1&amp;b=2">de helppagina</a> voor meer.</p><h2>Onderdelen</h2>' +
    '<ul><li><span style="font-size:12pt">Eerste punt</span></li><li><span style="font-size:12pt">Tweede punt</span></li></ul>' +
    '<ol><li><span style="font-size:12pt">Stap een</span></li><li><span style="font-size:12pt">Stap twee</span></li></ol><p style="text-align:center">Gecentreerd</p>' +
    '<table><tbody><tr><td>Naam</td><td>Aantal</td><td>Prijs</td></tr><tr><td>Appel<br>tweede alinea</td><td>3</td><td>\u20ac 1,50</td></tr><tr><td>Peer</td><td><br></td><td>\u20ac 0,80</td></tr></tbody></table>' +
    '<p>Voor de pagina-overgang.</p><p style="text-align:right">Na de pagina-overgang, rechts.</p>');
});

test('rtf schrijven: alleen ASCII, met kop, lettertypen, kleuren en titel', () => {
  const rtf = R.writeRtf({ html: '<p>Caf\u00e9 \u20ac \u65e5 {x} \\ <span style="color:#c8325e">rood</span></p>' }, { title: 'Proef & zo' });
  assert.match(rtf, /^\{\\rtf1\\ansi\\ansicpg1252/);
  assert.ok(/^[\x09\x0a\x20-\x7e]*$/.test(rtf), 'alleen ASCII');
  assert.match(rtf, /\{\\fonttbl\{\\f0\\fswiss\\fcharset0 Arial;\}/);
  assert.match(rtf, /\\red200\\green50\\blue94;/);
  assert.match(rtf, /\{\\info\{\\title Proef & zo\}\}/);
  assert.match(rtf, /Caf\\u233\? \\u8364\? \\u26085\? \\\{x\\\} \\\\ /);
  assert.equal(R.rtfText('a\tb\nc\u00a0d', true), 'a\\tab b\\line c\\~d');
  assert.match(R.writeRtf({ html: '' }), /\\pard\\par\n\}\n$/);
});

test('rtf: heen en terug houdt opmaak, lijsten, tabel, koppeling en afbeelding', () => {
  const html = '<h1 style="text-align:center">Titel \u20ac</h1><p>Gewone <b>vette</b> en <i>cursieve</i> tekst met <u>streep</u>, <s>weg</s>, x<sup>2</sup> en H<sub>2</sub>O. ' +
    '<span style="color:#c8325e">Rood</span> en <span style="background-color:#ffff00">geel</span>, <span style="font-size:18pt">groot</span>. <a href="https://pillar.app/?a=1&amp;b=2">Link</a></p>' +
    '<p style="text-align:right">Rechts<br>tweede regel</p><ul><li>een</li><li>twee<ul><li>diep</li></ul></li></ul><ol><li>eerst</li><li>dan</li></ol>' +
    '<pre>code {x}\n  regel \\ 2</pre><hr><table><tbody><tr><th>Naam</th><th>Aantal</th></tr><tr><td>Appel</td><td style="text-align:right">3</td></tr></tbody></table>' +
    '<p><img src="data:image/png;base64,' + PNG + '" width="2" height="3" alt=""></p><p>Na de tabel: \u2610 \u2611 \u65e5\u672c\u8a9e \ud83d\ude00</p>';
  const rtf = R.writeRtf({ html }, { title: 'Proef' });
  const back = R.readRtf(bytes(rtf));
  assert.equal(back.title, 'Proef');
  assert.equal(back.html, html);
  /* Nog een keer heen en terug verandert niets meer. */
  assert.equal(R.readRtf(bytes(R.writeRtf(back, {}))).html, html);
});

test('rtf schrijven: afvinklijst, citaat en geneste blokken komen leesbaar terug', () => {
  const rtf = R.writeRtf({ html: '<ul class="todo"><li data-done="">af</li><li>open</li></ul><blockquote><p>wijs woord</p></blockquote><div><p>in een blok</p></div>los' });
  assert.equal(R.readRtf(bytes(rtf)).html, '<ul><li>\u2611 af</li><li>\u2610 open</li></ul><p><i>wijs woord</i></p><p>in een blok</p><p>los</p>');
});

test('rtf: lezen en schrijven via het aangemelde formaat', async () => {
  const f = R.formats[0];
  const text = await f.write({ html: '<p>Hallo <b>wereld</b></p>' }, { title: 'x' });
  assert.equal(typeof text, 'string');
  assert.deepEqual(await f.read(bytes(text), { name: 'x.rtf' }), { html: '<p>Hallo <b>wereld</b></p>', title: 'x' });
});
