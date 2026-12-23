/* Maakt de pictogrammen voor Windows: één .ico per app (voor de snelkoppelingen in het startmenu en de
   knop op de taakbalk) en één voor .pillar-bestanden in de Verkenner.
   De tekeningen komen uit js/core.js, zodat ze gelijk zijn aan de pictogrammen in de app zelf.
   Uitvoeren na een wijziging van een pictogram of kleur: node build/make-icons.js */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'icons');
const SIZES = [16, 20, 24, 32, 40, 48, 64, 256];

/* Bouwt een .ico: kleine maten als onverpakte 32-bits bitmap (werkt overal), 256 als PNG. */
function ico(images) {
  const entries = images.map(({ size, rgba, png }) => {
    if (size >= 256) return { size, data: png };
    const head = Buffer.alloc(40);
    head.writeUInt32LE(40, 0);
    head.writeInt32LE(size, 4);
    head.writeInt32LE(size * 2, 8); // beeld plus masker
    head.writeUInt16LE(1, 12);
    head.writeUInt16LE(32, 14);
    head.writeUInt32LE(size * size * 4, 20);
    const pixels = Buffer.alloc(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const from = ((size - 1 - y) * size + x) * 4; // bitmaps staan ondersteboven
        const to = (y * size + x) * 4;
        pixels[to] = rgba[from + 2];
        pixels[to + 1] = rgba[from + 1];
        pixels[to + 2] = rgba[from];
        pixels[to + 3] = rgba[from + 3];
      }
    }
    const mask = Buffer.alloc(Math.ceil(size / 32) * 4 * size);
    return { size, data: Buffer.concat([head, pixels, mask]) };
  });
  const dir = Buffer.alloc(6 + 16 * entries.length);
  dir.writeUInt16LE(1, 2);
  dir.writeUInt16LE(entries.length, 4);
  let offset = dir.length;
  entries.forEach((e, i) => {
    const at = 6 + i * 16;
    dir[at] = e.size >= 256 ? 0 : e.size;
    dir[at + 1] = e.size >= 256 ? 0 : e.size;
    dir.writeUInt16LE(1, at + 4);
    dir.writeUInt16LE(32, at + 6);
    dir.writeUInt32LE(e.data.length, at + 8);
    dir.writeUInt32LE(offset, at + 12);
    offset += e.data.length;
  });
  return Buffer.concat([dir, ...entries.map((e) => e.data)]);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  /* PILLAR_CHROME wijst naar een eigen Chrome of Chromium als Playwright er geen heeft gedownload. */
  const browser = await chromium.launch(process.env.PILLAR_CHROME ? { executablePath: process.env.PILLAR_CHROME } : {});
  const page = await browser.newPage();
  await page.setContent('<!doctype html><meta charset="utf-8"><body></body>');
  await page.addScriptTag({ path: path.join(ROOT, 'js', 'core.js') });

  /* De tekeningen als SVG-tekst. */
  const drawings = await page.evaluate(() => {
    const P = window.Pillar;
    const pathOf = (name) => /d="([^"]*)"/.exec(P.icon(name))[1];
    const mark = /<svg[^>]*>(.*)<\/svg>/.exec(P.logo())[1];
    const tile = (color, inner) =>
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><rect x="8" y="8" width="240" height="240" rx="56" fill="' + color + '"/>' + inner + '</svg>';
    const out = {
      pillar: tile('#1f1f24', '<g transform="translate(40 40) scale(7.333)" fill="#fbfaf7">' + mark + '</g>'),
      /* Een vel papier met het beeldmerk: voor .pillar-bestanden in de Verkenner. */
      file:
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">' +
        '<path d="M56 16h100l52 52v160a12 12 0 0 1-12 12H56a12 12 0 0 1-12-12V28a12 12 0 0 1 12-12z" fill="#fbfaf7" stroke="#1f1f24" stroke-width="10" stroke-linejoin="round"/>' +
        '<path d="M156 16v40a12 12 0 0 0 12 12h40" fill="#e7e4dc" stroke="#1f1f24" stroke-width="10" stroke-linejoin="round"/>' +
        '<g transform="translate(68 100) scale(5)" fill="#1f1f24">' + mark + '</g></svg>',
    };
    for (const type of Object.keys(P.APPS)) {
      const app = P.APPS[type];
      out[type] = tile(app.color,
        '<g transform="translate(52 52) scale(6.333)" fill="none" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="' + pathOf(app.icon) + '"/></g>');
    }
    return out;
  });

  for (const [name, svg] of Object.entries(drawings)) {
    const images = [];
    for (const size of SIZES) {
      const res = await page.evaluate(async ({ svg, size }) => {
        const img = new Image();
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        await img.decode();
        const c = document.createElement('canvas');
        c.width = c.height = size;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0, size, size);
        return { rgba: Array.from(g.getImageData(0, 0, size, size).data), png: c.toDataURL('image/png').split(',')[1] };
      }, { svg, size });
      images.push({ size, rgba: Buffer.from(res.rgba), png: Buffer.from(res.png, 'base64') });
    }
    fs.writeFileSync(path.join(OUT, name + '.ico'), ico(images));
    if (process.env.PILLAR_ICON_PREVIEW) fs.writeFileSync(path.join(process.env.PILLAR_ICON_PREVIEW, name + '.png'), images[images.length - 1].png);
  }
  await browser.close();
  console.log('Pictogrammen geschreven naar ' + OUT + ': ' + Object.keys(drawings).join(', '));
})();
