/* Pillar — afbeeldingen openen: png, jpeg, gif, webp, bmp en svg.
   Een afbeelding wordt een document met één plaatje erin (als data-URL), dat standaard in Draw opent.
   Bmp wordt omgezet naar png, omdat Pillar alleen png, jpeg, gif, webp en svg in documenten bewaart. */
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const Z = NODE ? require('./zip.js') : root.PillarZip;

  const u16 = (b, i) => b[i] | (b[i + 1] << 8);
  const u32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
  const i32 = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24);
  const be16 = (b, i) => (b[i] << 8) | b[i + 1];
  const be32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  const ascii = (b, i, n) => String.fromCharCode.apply(null, b.subarray(i, i + n));

  function svgSize(text) {
    const tag = /<svg\b[^>]*>/i.exec(text);
    if (!tag) return null;
    const num = (name) => {
      const m = new RegExp('\\s' + name + '\\s*=\\s*["\']\\s*([\\d.]+)(px)?\\s*["\']', 'i').exec(tag[0]);
      return m ? Math.round(Number(m[1])) : 0;
    };
    let width = num('width');
    let height = num('height');
    const vb = /\sviewBox\s*=\s*["']\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)[\s,]+([\d.e]+)/i.exec(tag[0]);
    if (vb && (!width || !height)) {
      width = width || Math.round(Number(vb[1]));
      height = height || Math.round(Number(vb[2]));
    }
    return { width: width || 0, height: height || 0 };
  }

  /* Herkent het soort afbeelding aan de inhoud: { type, ext, width, height }, of null. */
  function info(bytes) {
    const b = bytes;
    if (b.length >= 24 && b[0] === 0x89 && ascii(b, 1, 3) === 'PNG') return { type: 'image/png', ext: 'png', width: be32(b, 16), height: be32(b, 20) };
    if (b.length >= 10 && ascii(b, 0, 3) === 'GIF') return { type: 'image/gif', ext: 'gif', width: u16(b, 6), height: u16(b, 8) };
    if (b.length >= 26 && ascii(b, 0, 2) === 'BM') {
      const core = u32(b, 14) === 12;
      return { type: 'image/bmp', ext: 'bmp', width: core ? u16(b, 18) : Math.abs(i32(b, 18)), height: core ? u16(b, 20) : Math.abs(i32(b, 22)) };
    }
    if (b.length >= 30 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') {
      const kind = ascii(b, 12, 4);
      let width = 0;
      let height = 0;
      if (kind === 'VP8 ') {
        width = u16(b, 26) & 0x3fff;
        height = u16(b, 28) & 0x3fff;
      } else if (kind === 'VP8L') {
        const v = u32(b, 21);
        width = (v & 0x3fff) + 1;
        height = ((v >>> 14) & 0x3fff) + 1;
      } else if (kind === 'VP8X') {
        width = (b[24] | (b[25] << 8) | (b[26] << 16)) + 1;
        height = (b[27] | (b[28] << 8) | (b[29] << 16)) + 1;
      }
      return { type: 'image/webp', ext: 'webp', width, height };
    }
    if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
      /* Jpeg: zoek het blok met de afmetingen (SOF0…SOF15, behalve de tabellen C4, C8 en CC). */
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) {
          i++;
          continue;
        }
        const m = b[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { type: 'image/jpeg', ext: 'jpg', width: be16(b, i + 7), height: be16(b, i + 5) };
        if (m === 0xff || (m >= 0xd0 && m <= 0xd9) || m === 0x01) i += 2;
        else i += 2 + be16(b, i + 2);
      }
      return { type: 'image/jpeg', ext: 'jpg', width: 0, height: 0 };
    }
    const head = new TextDecoder('utf-8').decode(b.subarray(0, Math.min(b.length, 4096)));
    if (/<svg[\s>]/i.test(head)) return Object.assign({ type: 'image/svg+xml', ext: 'svg' }, svgSize(head));
    return null;
  }

  /* ---------- Bmp → png ---------- */
  async function zlib(bytes) {
    const stream = new CompressionStream('deflate');
    const writer = stream.writable.getWriter();
    writer.write(bytes).catch(() => {});
    writer.close().catch(() => {});
    const reader = stream.readable.getReader();
    const parts = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      size += value.length;
    }
    const out = new Uint8Array(size);
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }

  function chunk(type, data) {
    const out = new Uint8Array(12 + data.length);
    const v = new DataView(out.buffer);
    v.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    v.setUint32(8 + data.length, Z.crc32(out.subarray(4, 8 + data.length)));
    return out;
  }

  /* Maakt een png van ruwe pixels (RGBA, van boven naar beneden). Zonder doorzichtigheid wordt het RGB. */
  async function encodePng(width, height, rgba, alpha) {
    const bpp = alpha ? 4 : 3;
    const raw = new Uint8Array((width * bpp + 1) * height);
    let at = 0;
    for (let y = 0; y < height; y++) {
      raw[at++] = 0;
      for (let x = 0; x < width; x++) {
        const p = (y * width + x) * 4;
        raw[at++] = rgba[p];
        raw[at++] = rgba[p + 1];
        raw[at++] = rgba[p + 2];
        if (alpha) raw[at++] = rgba[p + 3];
      }
    }
    const head = new Uint8Array(13);
    const hv = new DataView(head.buffer);
    hv.setUint32(0, width);
    hv.setUint32(4, height);
    head[8] = 8;
    head[9] = alpha ? 6 : 2;
    const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', await zlib(raw)), chunk('IEND', new Uint8Array(0))];
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }

  function maskInfo(mask) {
    if (!mask) return null;
    let shift = 0;
    while (!((mask >>> shift) & 1)) shift++;
    let bits = 0;
    while ((mask >>> (shift + bits)) & 1) bits++;
    return { mask, shift, max: Math.pow(2, bits) - 1 };
  }

  /* Leest een onverpakte bmp (1, 4, 8, 16, 24 of 32 bits) en geeft { width, height, rgba, alpha }. */
  function decodeBmp(b) {
    if (b.length < 26 || ascii(b, 0, 2) !== 'BM') throw new Error('dit is geen bmp-afbeelding');
    const offset = u32(b, 10);
    const dib = u32(b, 14);
    const core = dib === 12;
    const width = core ? u16(b, 18) : i32(b, 18);
    const rawHeight = core ? u16(b, 20) : i32(b, 22);
    const height = Math.abs(rawHeight);
    const bpp = core ? u16(b, 24) : u16(b, 28);
    const comp = core ? 0 : u32(b, 30);
    if (width <= 0 || !height || width * height > 40e6) throw new Error('deze bmp-afbeelding is te groot of beschadigd');
    if ((comp !== 0 && comp !== 3) || ![1, 4, 8, 16, 24, 32].includes(bpp)) throw new Error('deze gecomprimeerde bmp-afbeelding kan Pillar niet lezen');
    let masks = null;
    if (bpp === 16 || bpp === 32) {
      if (comp === 3 && b.length >= 14 + 40 + 12) {
        masks = [u32(b, 54), u32(b, 58), u32(b, 62), dib >= 56 ? u32(b, 66) : 0].map(maskInfo);
      } else if (bpp === 16) masks = [0x7c00, 0x03e0, 0x001f, 0].map(maskInfo);
    }
    const palette = [];
    if (bpp <= 8) {
      const size = core ? 3 : 4;
      const count = Math.min(1 << bpp, Math.floor((offset - 14 - dib) / size));
      for (let i = 0; i < count; i++) {
        const p = 14 + dib + i * size;
        palette.push([b[p + 2], b[p + 1], b[p]]);
      }
    }
    const stride = Math.floor((bpp * width + 31) / 32) * 4;
    if (offset + stride * height > b.length + stride) throw new Error('deze bmp-afbeelding is beschadigd');
    const rgba = new Uint8Array(width * height * 4);
    let alpha = false;
    for (let y = 0; y < height; y++) {
      const src = offset + (rawHeight > 0 ? height - 1 - y : y) * stride;
      for (let x = 0; x < width; x++) {
        const o = (y * width + x) * 4;
        let r = 0;
        let g = 0;
        let bl = 0;
        let a = 255;
        if (bpp <= 8) {
          let idx;
          if (bpp === 8) idx = b[src + x];
          else if (bpp === 4) idx = (b[src + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15;
          else idx = (b[src + (x >> 3)] >> (7 - (x & 7))) & 1;
          const c = palette[idx] || [0, 0, 0];
          r = c[0];
          g = c[1];
          bl = c[2];
        } else if (bpp === 24) {
          bl = b[src + x * 3];
          g = b[src + x * 3 + 1];
          r = b[src + x * 3 + 2];
        } else if (masks) {
          const v = bpp === 16 ? u16(b, src + x * 2) : u32(b, src + x * 4);
          const ch = (m) => (m ? Math.round((((v & m.mask) >>> m.shift) * 255) / m.max) : 0);
          r = ch(masks[0]);
          g = ch(masks[1]);
          bl = ch(masks[2]);
          if (masks[3]) {
            a = ch(masks[3]);
            if (a < 255) alpha = true;
          }
        } else {
          bl = b[src + x * 4];
          g = b[src + x * 4 + 1];
          r = b[src + x * 4 + 2];
          a = b[src + x * 4 + 3];
        }
        rgba[o] = r;
        rgba[o + 1] = g;
        rgba[o + 2] = bl;
        rgba[o + 3] = a;
      }
    }
    /* 32 bits zonder masker: is de vierde byte overal 0, dan is die ongebruikt en is het beeld dekkend. */
    if (bpp === 32 && !masks) {
      let any = false;
      for (let i = 3; i < rgba.length && !any; i += 4) if (rgba[i]) any = true;
      if (!any) for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
      else for (let i = 3; i < rgba.length && !alpha; i += 4) if (rgba[i] < 255) alpha = true;
    }
    return { width, height, rgba, alpha };
  }

  async function bmpToPng(bytes) {
    const img = decodeBmp(bytes);
    return encodePng(img.width, img.height, img.rgba, img.alpha);
  }

  const EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'];

  /* Afbeelding → document met dat ene plaatje. */
  async function readImage(input, meta) {
    let bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    let kind = info(bytes);
    if (!kind) throw new Error('dit is geen afbeelding die Pillar kan tonen');
    if (kind.ext === 'bmp') {
      bytes = await bmpToPng(bytes);
      kind = info(bytes);
    }
    const name = String((meta && (meta.title || meta.name)) || '').replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]+$/i, '');
    const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const size = kind.width && kind.height ? ' width="' + kind.width + '" height="' + kind.height + '"' : '';
    return {
      html: '<p><img src="data:' + kind.type + ';base64,' + Z.toBase64(bytes) + '" alt="' + escAttr(name) + '"' + size + '></p>',
      open: 'draw',
    };
  }

  const FORMATS = [{
    id: 'image', name: 'Afbeelding', group: 'image', open: 'draw', binary: true,
    ext: EXT,
    sniff: (bytes, ext) => EXT.includes(ext) && !!info(bytes),
    read: readImage,
  }];

  const api = { info, readImage, decodeBmp, encodePng, bmpToPng, formats: FORMATS };
  if (NODE) module.exports = api;
  else root.PillarFmtImage = api;
  if (root.Pillar && root.Pillar.formats) FORMATS.forEach((f) => root.Pillar.formats.register(Object.assign({ app: null }, f)));
})(typeof window !== 'undefined' ? window : globalThis);
