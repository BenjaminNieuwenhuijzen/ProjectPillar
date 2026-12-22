/* Pillar — zip-bestanden lezen en schrijven.
   Office-bestanden (.docx, .xlsx, .pptx) en OpenDocument (.odt, .ods, .odp) zijn zip-bestanden met XML erin.
   Het in- en uitpakken zelf doet de browser (CompressionStream); dit bestand regelt de zip-indeling eromheen. */
(function (root) {
  'use strict';

  const enc = new TextEncoder();
  const dec = new TextDecoder('utf-8');

  /* ---------- CRC-32 ---------- */
  const CRC = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    CRC[n] = c >>> 0;
  }
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  /* ---------- In- en uitpakken ---------- */
  async function pipe(bytes, stream) {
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
  const deflate = (bytes) => pipe(bytes, new CompressionStream('deflate-raw'));
  const inflate = (bytes) => pipe(bytes, new DecompressionStream('deflate-raw'));

  const toBytes = (data) => (typeof data === 'string' ? enc.encode(data) : data instanceof Uint8Array ? data : new Uint8Array(data));

  /* ---------- Lezen ---------- */
  /* Geeft { names, has(naam), bytes(naam), text(naam) }. Namen zijn paden met een schuine streep. */
  async function read(input) {
    const buf = toBytes(input);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    /* Het overzicht van de inhoud staat achteraan; zoek het eindrecord van achter naar voren. */
    let eocd = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new Error('Dit is geen zip-bestand');
    const count = view.getUint16(eocd + 10, true);
    let at = view.getUint32(eocd + 16, true);
    if (count === 0xffff || at === 0xffffffff) throw new Error('Dit zip-bestand is te groot (zip64 wordt niet ondersteund)');
    const entries = new Map();
    for (let i = 0; i < count; i++) {
      if (at + 46 > buf.length || view.getUint32(at, true) !== 0x02014b50) throw new Error('Het zip-bestand is beschadigd');
      const flags = view.getUint16(at + 8, true);
      const method = view.getUint16(at + 10, true);
      const csize = view.getUint32(at + 20, true);
      const usize = view.getUint32(at + 24, true);
      const nameLen = view.getUint16(at + 28, true);
      const extraLen = view.getUint16(at + 30, true);
      const commentLen = view.getUint16(at + 32, true);
      const offset = view.getUint32(at + 42, true);
      const nameBytes = buf.subarray(at + 46, at + 46 + nameLen);
      const name = (flags & 0x800 ? dec.decode(nameBytes) : latin1(nameBytes)).replace(/\\/g, '/').replace(/^\/+/, '');
      if (!name.endsWith('/')) entries.set(name, { flags, method, csize, usize, offset });
      at += 46 + nameLen + extraLen + commentLen;
    }
    const cache = new Map();
    async function bytes(name) {
      if (cache.has(name)) return cache.get(name);
      const e = entries.get(name);
      if (!e) return null;
      if (e.flags & 1) throw new Error('Dit bestand is met een wachtwoord beveiligd');
      if (view.getUint32(e.offset, true) !== 0x04034b50) throw new Error('Het zip-bestand is beschadigd');
      const start = e.offset + 30 + view.getUint16(e.offset + 26, true) + view.getUint16(e.offset + 28, true);
      const raw = buf.subarray(start, start + e.csize);
      let out;
      if (e.method === 0) out = raw.slice();
      else if (e.method === 8) out = await inflate(raw);
      else throw new Error('Onbekende compressie in het zip-bestand');
      cache.set(name, out);
      return out;
    }
    return {
      names: [...entries.keys()],
      has: (name) => entries.has(name),
      size: (name) => (entries.has(name) ? entries.get(name).usize : 0),
      bytes,
      async text(name) {
        const b = await bytes(name);
        return b ? decodeText(b) : null;
      },
    };
  }

  function latin1(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return s;
  }

  /* XML in een Office-bestand is UTF-8, soms UTF-16 met een BOM. */
  function decodeText(b) {
    if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2));
    if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2));
    if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return dec.decode(b.subarray(3));
    return dec.decode(b);
  }

  /* ---------- Schrijven ---------- */
  /* files: [{ name, data (string of Uint8Array), store }]. Met store: true blijft het bestand onverpakt
     (nodig voor het eerste bestand "mimetype" in OpenDocument, en zinvol voor afbeeldingen). */
  async function write(files) {
    const local = [];
    const central = [];
    let offset = 0;
    const DATE = ((2025 - 1980) << 9) | (1 << 5) | 1; // vaste datum: zelfde invoer geeft zelfde bestand
    for (const f of files) {
      const name = enc.encode(String(f.name));
      const data = toBytes(f.data);
      let body = data;
      let method = 0;
      if (!f.store && data.length > 0) {
        const packed = await deflate(data);
        if (packed.length < data.length) {
          body = packed;
          method = 8;
        }
      }
      const crc = crc32(data);
      const head = new Uint8Array(30 + name.length);
      const hv = new DataView(head.buffer);
      hv.setUint32(0, 0x04034b50, true);
      hv.setUint16(4, 20, true);
      hv.setUint16(6, 0x800, true);
      hv.setUint16(8, method, true);
      hv.setUint16(10, 0, true);
      hv.setUint16(12, DATE, true);
      hv.setUint32(14, crc, true);
      hv.setUint32(18, body.length, true);
      hv.setUint32(22, data.length, true);
      hv.setUint16(26, name.length, true);
      hv.setUint16(28, 0, true);
      head.set(name, 30);
      const cen = new Uint8Array(46 + name.length);
      const cv = new DataView(cen.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x800, true);
      cv.setUint16(10, method, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, DATE, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, body.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, name.length, true);
      cv.setUint32(42, offset, true);
      cen.set(name, 46);
      local.push(head, body);
      central.push(cen);
      offset += head.length + body.length;
    }
    const centralSize = central.reduce((n, c) => n + c.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    const out = new Uint8Array(offset + centralSize + 22);
    let at = 0;
    for (const part of [...local, ...central, end]) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  }

  /* ---------- Base64 en data-URL's (afbeeldingen in en uit Office-bestanden) ---------- */
  function toBase64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function fromBase64(b64) {
    const s = atob(String(b64).replace(/\s+/g, ''));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  const IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp' };
  function dataUrl(bytes, nameOrType) {
    const ext = String(nameOrType || '').split('.').pop().toLowerCase();
    const type = IMAGE_TYPES[ext] || (String(nameOrType).includes('/') ? nameOrType : 'application/octet-stream');
    return 'data:' + type + ';base64,' + toBase64(bytes);
  }
  /* data-URL → { type, ext, bytes }, of null als het geen data-URL is. */
  function parseDataUrl(url) {
    const m = /^data:([^;,]+)?((?:;[^;,]+)*?)(;base64)?,(.*)$/s.exec(String(url || ''));
    if (!m) return null;
    const type = (m[1] || 'text/plain').toLowerCase();
    const bytes = m[3] ? fromBase64(m[4]) : enc.encode(decodeURIComponent(m[4]));
    const ext = Object.keys(IMAGE_TYPES).find((k) => IMAGE_TYPES[k] === type && k !== 'jpeg') || 'bin';
    return { type, ext, bytes };
  }

  const api = { read, write, crc32, deflate, inflate, decodeText, toBase64, fromBase64, dataUrl, parseDataUrl, IMAGE_TYPES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PillarZip = api;
})(typeof window !== 'undefined' ? window : globalThis);
