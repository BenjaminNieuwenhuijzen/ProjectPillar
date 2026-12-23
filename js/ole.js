/* Pillar — lezer voor OLE-containers ("Compound File Binary"): het omhulsel van de oude
   Office-bestanden (.doc, .xls, .ppt, .msg). Zo'n bestand is een klein bestandssysteem met
   mappen ("storages") en stromen ("streams"). Alleen lezen. */
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;

  const SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  const END = 0xfffffffe;
  const FREE = 0xffffffff;
  const MAX_REG = 0xfffffffa; // hoogste geldige sector- en itemnummer

  function isOle(bytes) {
    if (!bytes || bytes.length < 512) return false;
    for (let i = 0; i < 8; i++) if (bytes[i] !== SIGNATURE[i]) return false;
    return true;
  }

  /* Leest de container. Geeft { entries, names, has(pad), find(pad), stream(pad) }.
     Een pad is de naam van een stroom, met "/" tussen mappen: "WordDocument", "ObjectPool/_1/Ole". */
  function read(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (!isOle(bytes)) throw new Error('dit is geen oud Office-bestand');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u16 = (o) => view.getUint16(o, true);
    const u32 = (o) => view.getUint32(o, true);
    const bad = () => new Error('het bestand is beschadigd');

    const major = u16(26);
    const sectorShift = u16(30);
    const miniShift = u16(32);
    if ((sectorShift !== 9 && sectorShift !== 12) || miniShift > sectorShift) throw bad();
    const sectorSize = 1 << sectorShift;
    const miniSize = 1 << miniShift;
    const firstDir = u32(48);
    const miniCutoff = u32(56) || 4096;
    const firstMiniFat = u32(60);
    const firstDifat = u32(68);
    const sectorCount = Math.floor((bytes.length - sectorSize) / sectorSize) + 1;
    const sectorAt = (n) => (n + 1) * sectorSize;
    const perSector = sectorSize >> 2;

    /* De lijst met FAT-sectoren: 109 in de kop, de rest in een keten van DIFAT-sectoren. */
    const fatSectors = [];
    for (let i = 0; i < 109; i++) {
      const s = u32(76 + i * 4);
      if (s <= MAX_REG) fatSectors.push(s);
    }
    let difat = firstDifat;
    let guard = 0;
    while (difat <= MAX_REG && guard++ < sectorCount) {
      const at = sectorAt(difat);
      if (at + sectorSize > bytes.length) break;
      for (let i = 0; i < perSector - 1; i++) {
        const s = u32(at + i * 4);
        if (s <= MAX_REG) fatSectors.push(s);
      }
      difat = u32(at + sectorSize - 4);
    }
    const fat = new Uint32Array(fatSectors.length * perSector).fill(FREE);
    fatSectors.forEach((s, n) => {
      const at = sectorAt(s);
      if (at + sectorSize > bytes.length) return;
      for (let i = 0; i < perSector; i++) fat[n * perSector + i] = u32(at + i * 4);
    });

    /* Volgt een keten van sectoren en plakt ze aan elkaar. */
    function chain(start, size) {
      const sectors = [];
      let s = start;
      const max = size == null ? fat.length : Math.ceil(size / sectorSize);
      while (s <= MAX_REG && sectors.length < max) {
        if (s >= fat.length || sectors.length > fat.length) throw bad();
        sectors.push(s);
        s = fat[s];
      }
      /* Een keten die langer is dan het hele bestand, loopt in een kring. */
      if (size == null && s <= MAX_REG) throw bad();
      const out = new Uint8Array(size == null ? sectors.length * sectorSize : size);
      sectors.forEach((sec, n) => {
        const at = sectorAt(sec);
        const want = Math.min(sectorSize, out.length - n * sectorSize);
        if (want > 0) out.set(bytes.subarray(at, Math.min(at + want, bytes.length)), n * sectorSize);
      });
      return out;
    }

    /* De inhoudsopgave. */
    const dir = chain(firstDir, null);
    const dview = new DataView(dir.buffer);
    const raw = [];
    for (let o = 0; o + 128 <= dir.length; o += 128) {
      const nameLen = Math.min(64, dview.getUint16(o + 64, true));
      let name = '';
      for (let i = 0; i + 2 < nameLen; i += 2) name += String.fromCharCode(dview.getUint16(o + i, true));
      const type = dir[o + 66];
      let size = dview.getUint32(o + 120, true);
      if (major >= 4) size += dview.getUint32(o + 124, true) * 4294967296;
      raw.push({ name, type, left: dview.getUint32(o + 68, true), right: dview.getUint32(o + 72, true), child: dview.getUint32(o + 76, true), start: dview.getUint32(o + 116, true), size });
    }
    if (!raw.length || raw[0].type !== 5) throw bad();

    /* De boom aflopen: elke map heeft een (rood-zwarte) boom van broers en zussen. */
    const entries = [];
    const seen = new Set();
    function walk(id, prefix) {
      const stack = [id];
      while (stack.length) {
        const n = stack.pop();
        if (n > MAX_REG || n >= raw.length || seen.has(n)) continue;
        seen.add(n);
        const e = raw[n];
        if (e.type !== 1 && e.type !== 2) continue;
        stack.push(e.right, e.left);
        const path = prefix + e.name;
        entries.push({ path, name: e.name, type: e.type === 1 ? 'storage' : 'stream', size: e.type === 2 ? e.size : 0, start: e.start });
        if (e.type === 1) walk(e.child, path + '/');
      }
    }
    walk(raw[0].child, '');
    entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

    let miniStream = null;
    let miniFat = null;
    function mini(start, size) {
      if (!miniStream) {
        miniStream = chain(raw[0].start, raw[0].size);
        const mf = chain(firstMiniFat, null);
        miniFat = new Uint32Array(mf.length >> 2);
        const mv = new DataView(mf.buffer);
        for (let i = 0; i < miniFat.length; i++) miniFat[i] = mv.getUint32(i * 4, true);
      }
      const out = new Uint8Array(size);
      let s = start;
      let done = 0;
      let steps = 0;
      while (s <= MAX_REG && done < size) {
        if (s >= miniFat.length || steps++ > miniFat.length) throw bad();
        const at = s * miniSize;
        const want = Math.min(miniSize, size - done);
        out.set(miniStream.subarray(at, Math.min(at + want, miniStream.length)), done);
        done += want;
        s = miniFat[s];
      }
      return out;
    }

    const lower = new Map(entries.map((e) => [e.path.toLowerCase(), e]));
    const find = (path) => lower.get(String(path).toLowerCase()) || null;
    return {
      entries,
      names: entries.filter((e) => e.type === 'stream').map((e) => e.path),
      find,
      has: (path) => {
        const e = find(path);
        return !!e && e.type === 'stream';
      },
      stream(path) {
        const e = find(path);
        if (!e || e.type !== 'stream') return null;
        if (e.size > bytes.length) throw bad();
        if (!e.size) return new Uint8Array(0);
        return e.size < miniCutoff ? mini(e.start, e.size) : chain(e.start, e.size);
      },
    };
  }

  const api = { isOle, read };
  if (NODE) module.exports = api;
  else root.PillarOle = api;
})(typeof window !== 'undefined' ? window : globalThis);
