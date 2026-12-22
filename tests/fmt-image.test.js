/* Tests van het openen van afbeeldingen. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const I = require('../js/fmt-image.js');

const ascii = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));

/* Pakt een png (8 bits, zonder filters) weer uit tot ruwe pixels, om de eigen png-schrijver te controleren. */
function decodePng(png) {
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let p = 8;
  let head = null;
  const idat = [];
  while (p < png.length) {
    const len = v.getUint32(p);
    const type = Buffer.from(png.subarray(p + 4, p + 8)).toString('latin1');
    const data = png.subarray(p + 8, p + 8 + len);
    assert.equal(v.getUint32(p + 8 + len), zlib.crc32 ? zlib.crc32(png.subarray(p + 4, p + 8 + len)) : v.getUint32(p + 8 + len), 'controlegetal van ' + type);
    if (type === 'IHDR') head = { width: v.getUint32(p + 8), height: v.getUint32(p + 12), depth: data[8], color: data[9] };
    if (type === 'IDAT') idat.push(Buffer.from(data));
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = head.color === 6 ? 4 : 3;
  const pixels = [];
  for (let y = 0; y < head.height; y++) {
    const row = y * (head.width * bpp + 1);
    assert.equal(raw[row], 0);
    for (let x = 0; x < head.width; x++) pixels.push([...raw.subarray(row + 1 + x * bpp, row + 1 + (x + 1) * bpp)]);
  }
  return Object.assign(head, { pixels });
}

/* Bouwt een bmp: rijen van onder naar boven, elke rij opgevuld tot een veelvoud van vier bytes. */
function bmp({ width, height, bpp, rows, palette = [], topDown = false, masks = null }) {
  const stride = Math.floor((bpp * width + 31) / 32) * 4;
  const dib = masks ? 56 : 40;
  const offset = 14 + dib + palette.length * 4;
  const out = new Uint8Array(offset + stride * height);
  const v = new DataView(out.buffer);
  out.set(ascii('BM'));
  v.setUint32(2, out.length, true);
  v.setUint32(10, offset, true);
  v.setUint32(14, dib, true);
  v.setInt32(18, width, true);
  v.setInt32(22, topDown ? -height : height, true);
  v.setUint16(26, 1, true);
  v.setUint16(28, bpp, true);
  v.setUint32(30, masks ? 3 : 0, true);
  if (masks) masks.forEach((m, i) => v.setUint32(54 + i * 4, m, true));
  palette.forEach(([r, g, b], i) => out.set([b, g, r, 0], 14 + dib + i * 4));
  rows.forEach((row, y) => out.set(row, offset + (topDown ? y : height - 1 - y) * stride));
  return out;
}

test('afbeelding: soort en afmetingen worden uit de inhoud gelezen', async () => {
  const png = await I.encodePng(5, 7, new Uint8Array(5 * 7 * 4).fill(255), false);
  assert.deepEqual(I.info(png), { type: 'image/png', ext: 'png', width: 5, height: 7 });
  assert.deepEqual(I.info(new Uint8Array([...ascii('GIF89a'), 0x40, 0x01, 0xf0, 0x00, 0, 0, 0])), { type: 'image/gif', ext: 'gif', width: 320, height: 240 });
  /* Jpeg: eerst een APP0-blok, dan het blok met de afmetingen (SOF0). */
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x2c, 0x01, 0x90, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xd9]);
  assert.deepEqual(I.info(jpeg), { type: 'image/jpeg', ext: 'jpg', width: 400, height: 300 });
  const webp = new Uint8Array(30);
  webp.set(ascii('RIFF'));
  webp.set(ascii('WEBPVP8X'), 8);
  webp.set([0x3f, 0x02, 0x00, 0xdf, 0x01, 0x00], 24);
  assert.deepEqual(I.info(webp), { type: 'image/webp', ext: 'webp', width: 576, height: 480 });
  assert.deepEqual(I.info(new TextEncoder().encode('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect/></svg>')), { type: 'image/svg+xml', ext: 'svg', width: 120, height: 80 });
  assert.deepEqual(I.info(new TextEncoder().encode('<svg width="24px" height="16" xmlns="http://www.w3.org/2000/svg"/>')), { type: 'image/svg+xml', ext: 'svg', width: 24, height: 16 });
  assert.equal(I.info(ascii('gewoon tekst, geen plaatje')), null);
});

test('afbeelding: een png wordt een document met dat ene plaatje, dat in Draw opent', async () => {
  const png = await I.encodePng(2, 3, new Uint8Array(2 * 3 * 4).fill(128), true);
  const out = await I.readImage(png, { name: 'C:\\foto\'s\\vakantie "2024" <1>.png' });
  assert.equal(out.open, 'draw');
  assert.equal(out.html, '<p><img src="data:image/png;base64,' + Buffer.from(png).toString('base64') + '" alt="vakantie &quot;2024&quot; &lt;1&gt;" width="2" height="3"></p>');
  await assert.rejects(I.readImage(ascii('geen plaatje'), { name: 'x.png' }), /dit is geen afbeelding die Pillar kan tonen/);
});

test('afbeelding: svg blijft svg', async () => {
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><circle r="5"/></svg>');
  const out = await I.readImage(svg, { name: 'rondje.svg' });
  assert.match(out.html, /^<p><img src="data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+" alt="rondje" width="10" height="10"><\/p>$/);
});

test('bmp: 24 bits (van onder naar boven, met opvulling) wordt goed uitgelezen en een geldige png', async () => {
  /* 3 breed, 2 hoog: boven rood-groen-blauw, onder wit-zwart-geel. Bytes in een bmp staan als blauw-groen-rood. */
  const file = bmp({ width: 3, height: 2, bpp: 24, rows: [[0, 0, 255, 0, 255, 0, 255, 0, 0], [255, 255, 255, 0, 0, 0, 0, 255, 255]] });
  assert.deepEqual(I.info(file), { type: 'image/bmp', ext: 'bmp', width: 3, height: 2 });
  const img = I.decodeBmp(file);
  assert.equal(img.alpha, false);
  assert.deepEqual([...img.rgba], [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 0, 255]);
  const png = decodePng(await I.bmpToPng(file));
  assert.deepEqual([png.width, png.height, png.depth, png.color], [3, 2, 8, 2]);
  assert.deepEqual(png.pixels, [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 255], [0, 0, 0], [255, 255, 0]]);
});

test('bmp: met kleurenpalet (8, 4 en 1 bit) en van boven naar beneden', () => {
  const palette = [[10, 20, 30], [200, 100, 50]];
  const want = [10, 20, 30, 255, 200, 100, 50, 255, 200, 100, 50, 255, 10, 20, 30, 255];
  assert.deepEqual([...I.decodeBmp(bmp({ width: 2, height: 2, bpp: 8, palette, rows: [[0, 1], [1, 0]], topDown: true })).rgba], want);
  assert.deepEqual([...I.decodeBmp(bmp({ width: 2, height: 2, bpp: 4, palette, rows: [[0x01], [0x10]], topDown: true })).rgba], want);
  assert.deepEqual([...I.decodeBmp(bmp({ width: 2, height: 2, bpp: 1, palette, rows: [[0b01000000], [0b10000000]], topDown: true })).rgba], want);
});

test('bmp: 32 bits met doorzichtigheid, en 16 bits (5-6-5)', async () => {
  const masks = [0x00ff0000, 0x0000ff00, 0x000000ff, 0xff000000];
  const file = bmp({ width: 2, height: 1, bpp: 32, masks, rows: [[30, 20, 10, 128, 0, 0, 255, 255]] });
  const img = I.decodeBmp(file);
  assert.equal(img.alpha, true);
  assert.deepEqual([...img.rgba], [10, 20, 30, 128, 255, 0, 0, 255]);
  const png = decodePng(await I.bmpToPng(file));
  assert.equal(png.color, 6);
  assert.deepEqual(png.pixels, [[10, 20, 30, 128], [255, 0, 0, 255]]);
  /* 32 bits zonder masker: is de vierde byte overal nul, dan is het beeld gewoon dekkend. */
  assert.deepEqual([...I.decodeBmp(bmp({ width: 1, height: 1, bpp: 32, rows: [[30, 20, 10, 0]] })).rgba], [10, 20, 30, 255]);
  const high = bmp({ width: 2, height: 1, bpp: 16, masks: [0xf800, 0x07e0, 0x001f, 0], rows: [[0x00, 0xf8, 0xff, 0xff]] });
  assert.deepEqual([...I.decodeBmp(high).rgba], [255, 0, 0, 255, 255, 255, 255, 255]);
});

test('bmp: openen geeft een png in het document, want Pillar bewaart geen bmp', async () => {
  const file = bmp({ width: 1, height: 1, bpp: 24, rows: [[0, 0, 255]] });
  const out = await I.readImage(file, { name: 'stip.bmp' });
  assert.match(out.html, /^<p><img src="data:image\/png;base64,([A-Za-z0-9+/=]+)" alt="stip" width="1" height="1"><\/p>$/);
  const png = decodePng(new Uint8Array(Buffer.from(/base64,([^"]+)"/.exec(out.html)[1], 'base64')));
  assert.deepEqual(png.pixels, [[255, 0, 0]]);
});

test('bmp: gecomprimeerd of beschadigd geeft een duidelijke melding', () => {
  const rle = bmp({ width: 2, height: 2, bpp: 8, palette: [[0, 0, 0]], rows: [[0, 0], [0, 0]] });
  new DataView(rle.buffer).setUint32(30, 1, true);
  assert.throws(() => I.decodeBmp(rle), /deze gecomprimeerde bmp-afbeelding kan Pillar niet lezen/);
  const cut = bmp({ width: 40, height: 40, bpp: 24, rows: [] }).subarray(0, 200);
  assert.throws(() => I.decodeBmp(cut), /deze bmp-afbeelding is beschadigd/);
  assert.throws(() => I.decodeBmp(ascii('BM te kort')), /dit is geen bmp-afbeelding/);
});

test('afbeelding: het formaat herkent alleen echte afbeeldingen met een afbeeldingsextensie', async () => {
  const f = I.formats[0];
  assert.deepEqual([f.id, f.group, f.open, f.binary, f.write], ['image', 'image', 'draw', true, undefined]);
  assert.deepEqual(f.ext, ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg']);
  const png = await I.encodePng(1, 1, new Uint8Array([1, 2, 3, 255]), false);
  assert.equal(f.sniff(png, 'png'), true);
  assert.equal(f.sniff(png, 'jpg'), true, 'een png met de naam .jpg is nog steeds een afbeelding');
  assert.equal(f.sniff(png, 'doc'), false);
  assert.equal(f.sniff(ascii('tekst'), 'png'), false);
});
