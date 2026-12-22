/* Tests van de zip- en XML-lezers waarop de Office-formaten steunen. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const zip = require('../js/zip.js');
const xml = require('../js/xml.js');

test('zip: schrijven en teruglezen geeft dezelfde inhoud', async () => {
  const long = 'Pillar '.repeat(5000);
  const bytes = await zip.write([
    { name: 'mimetype', data: 'application/vnd.oasis.opendocument.text', store: true },
    { name: 'word/document.xml', data: long },
    { name: 'media/ïmage één.png', data: new Uint8Array([1, 2, 3, 4, 5]) },
    { name: 'leeg.txt', data: '' },
  ]);
  /* Het eerste bestand staat onverpakt vooraan, zoals OpenDocument eist. */
  assert.equal(Buffer.from(bytes.subarray(30, 38)).toString(), 'mimetype');
  assert.equal(Buffer.from(bytes.subarray(38, 38 + 39)).toString(), 'application/vnd.oasis.opendocument.text');
  assert.ok(bytes.length < long.length / 10, 'lange tekst is ingepakt');
  const z = await zip.read(bytes);
  assert.deepEqual(z.names, ['mimetype', 'word/document.xml', 'media/ïmage één.png', 'leeg.txt']);
  assert.equal(await z.text('word/document.xml'), long);
  assert.deepEqual([...(await z.bytes('media/ïmage één.png'))], [1, 2, 3, 4, 5]);
  assert.equal(await z.text('leeg.txt'), '');
  assert.equal(await z.bytes('bestaat-niet'), null);
  assert.equal(z.has('mimetype'), true);
});

test('zip: leest een bestand dat een ander programma heeft gemaakt', async () => {
  /* Bouw met de hand een zip met een gedefleerd bestand en een data-descriptor, zoals Office dat doet. */
  const data = Buffer.from('<a>hallo wereld hallo wereld hallo wereld</a>');
  const packed = zlib.deflateRawSync(data);
  const name = Buffer.from('doc.xml');
  const crc = zip.crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 6); // bit 3: groottes staan pas na de gegevens
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(name.length, 26);
  const desc = Buffer.alloc(16);
  desc.writeUInt32LE(0x08074b50, 0);
  desc.writeUInt32LE(crc, 4);
  desc.writeUInt32LE(packed.length, 8);
  desc.writeUInt32LE(data.length, 12);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(8, 8);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(packed.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28);
  const body = Buffer.concat([local, name, packed, desc]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + name.length, 12);
  end.writeUInt32LE(body.length, 16);
  const z = await zip.read(new Uint8Array(Buffer.concat([body, central, name, end])));
  assert.equal(await z.text('doc.xml'), data.toString());
});

test('zip: geen zip geeft een duidelijke fout', async () => {
  await assert.rejects(() => zip.read(new Uint8Array([1, 2, 3])), /geen zip-bestand/);
});

test('zip: base64 en data-URL heen en terug', () => {
  const bytes = new Uint8Array(70000).map((_, i) => i % 251);
  assert.deepEqual(zip.fromBase64(zip.toBase64(bytes)), bytes);
  const url = zip.dataUrl(new Uint8Array([137, 80, 78, 71]), 'word/media/image1.PNG');
  assert.equal(url, 'data:image/png;base64,iVBORw==');
  const back = zip.parseDataUrl(url);
  assert.equal(back.type, 'image/png');
  assert.equal(back.ext, 'png');
  assert.deepEqual([...back.bytes], [137, 80, 78, 71]);
  assert.equal(zip.parseDataUrl('https://voorbeeld.nl/a.png'), null);
  assert.equal(zip.parseDataUrl('data:image/jpeg;base64,/9j/').ext, 'jpg');
});

test('xml: elementen, attributen, tekst en entiteiten', () => {
  const doc = xml.parse(`<?xml version="1.0" encoding="UTF-8"?>
    <!-- opmerking -->
    <w:document xmlns:w="http://w" xmlns:r="http://r">
      <w:body>
        <w:p w:rsidR="00A1"><w:pPr><w:jc w:val="center"/></w:pPr>
          <w:r><w:t xml:space="preserve">Tom &amp; Jerry &lt;3 &#233;&#x20AC; </w:t></w:r>
          <w:hyperlink r:id="rId5" w:id='7'><w:r><w:t>link</w:t></w:r></w:hyperlink>
        </w:p>
        <w:p/>
        <w:tbl><![CDATA[a < b & c]]></w:tbl>
      </w:body>
    </w:document>`);
  assert.equal(doc.name, 'w:document');
  assert.equal(doc.local, 'document');
  const body = doc.child('body');
  assert.equal(body.children('p').length, 2);
  const p = body.child('p');
  assert.equal(p.path('pPr', 'jc').attr('val'), 'center');
  assert.equal(p.attr('rsidR'), '00A1');
  assert.equal(p.find('t').text(), 'Tom & Jerry <3 é€ ');
  const link = p.child('hyperlink');
  assert.equal(link.attr('r:id'), 'rId5');
  assert.equal(link.attr('w:id'), '7');
  assert.equal(doc.findAll('t').length, 2);
  assert.equal(body.child('tbl').text(), 'a < b & c');
  assert.equal(p.path('pPr', 'bestaatniet'), null);
  assert.equal(p.attr('ontbreekt', 'x'), 'x');
  assert.equal(xml.parse('<a n="3.5" m="x"/>').num('n'), 3.5);
  assert.equal(xml.parse('<a n="3.5" m="x"/>').num('m', 9), 9);
});

test('xml: DOCTYPE en verwerkingsinstructies worden overgeslagen', () => {
  const doc = xml.parse('<!DOCTYPE html [<!ENTITY x "y">]><?pi a?><root a="1"><b>t</b><?pi?></root>');
  assert.equal(doc.name, 'root');
  assert.equal(doc.child('b').text(), 't');
  assert.throws(() => xml.parse('geen xml'), /geen geldig XML/);
});

test('xml: schrijven ontsnapt tekst en attributen', () => {
  assert.equal(xml.esc('a<b>&"c"\u0001'), 'a&lt;b&gt;&amp;"c"');
  assert.equal(xml.tag('a', { x: 'een "twee"\n', y: null, z: true }, xml.esc('1 < 2')), '<a x="een &quot;twee&quot;&#10;" z="1">1 &lt; 2</a>');
  assert.equal(xml.tag('leeg', null), '<leeg/>');
  assert.equal(xml.tag('a', null, [xml.tag('b'), [xml.tag('c')]], null, false), '<a><b/><c/></a>');
  const round = xml.parse(xml.DECL + xml.tag('r', { t: 'ë & "x"' }, xml.esc('€ <>')));
  assert.equal(round.attr('t'), 'ë & "x"');
  assert.equal(round.text(), '€ <>');
});

test('xml: HTML zoals de browser die uitschrijft', () => {
  const f = xml.parseHtml('Los <P style="text-align:center">Een<br>twee&nbsp;<b>vet</b><img src="data:image/png;base64,AA" alt="x"></p><ul><li>a</li><li>b</ul></weg><hr><table><tbody><tr><td colspan="2">c</td></tr></tbody></table>');
  assert.equal(f.name, '#fragment');
  assert.equal(f.kids[0], 'Los ');
  const p = f.child('p');
  assert.equal(p.attr('style'), 'text-align:center');
  assert.equal(p.text(), 'Eentwee\u00a0vet');
  assert.equal(p.child('img').attr('alt'), 'x');
  assert.equal(p.child('br').kids.length, 0);
  assert.equal(f.child('ul').children('li').length, 2);
  assert.ok(f.child('hr'));
  assert.equal(f.find('td').attr('colspan'), '2');
  assert.equal(xml.parseHtml('').kids.length, 0);
});
