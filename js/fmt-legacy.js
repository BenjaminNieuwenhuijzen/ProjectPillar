/* Pillar — de oude Office-formaten lezen: Word (.doc), Excel (.xls) en PowerPoint (.ppt) van 97 t/m 2003,
   waar eenvoudig ook Word 6/95 en Excel 5/95, plus de XML-varianten van Office 2003.
   Alleen lezen; bewaren gaat in de nieuwe formaten. Werkt met de neutrale vorm, zonder DOM. */
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const OLE = NODE ? require('./ole.js') : root.PillarOle;
  const X = NODE ? require('./xml.js') : root.PillarXml;
  const T = NODE ? require('./fmt-text.js') : root.PillarFmtText;
  const { esc, attr } = T.util;

  const PASSWORD = 'het bestand is beveiligd met een wachtwoord; bewaar het eerst zonder wachtwoord';
  const UNKNOWN = 'dit oude Office-formaat kan Pillar niet lezen';

  const CP_LABEL = {
    437: 'ibm866', 866: 'ibm866', 874: 'windows-874', 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 1250: 'windows-1250',
    1251: 'windows-1251', 1252: 'windows-1252', 1253: 'windows-1253', 1254: 'windows-1254', 1255: 'windows-1255', 1256: 'windows-1256',
    1257: 'windows-1257', 1258: 'windows-1258', 10000: 'macintosh', 32768: 'macintosh', 65001: 'utf-8',
  };
  function decode(bytes, cp) {
    try {
      return new TextDecoder(CP_LABEL[cp] || 'windows-1252').decode(bytes);
    } catch (e) {
      return new TextDecoder('windows-1252').decode(bytes);
    }
  }
  function utf16(bytes) {
    return new TextDecoder('utf-16le').decode(bytes.length & 1 ? bytes.subarray(0, bytes.length - 1) : bytes);
  }
  function latin1(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return s;
  }
  const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);

  /* De container wordt per bestand één keer gelezen, ook als meerdere formaten ernaar kijken. */
  const cache = new WeakMap();
  function oleOf(bytes) {
    if (!bytes || !OLE.isOle(bytes)) return null;
    if (!cache.has(bytes)) {
      let ole = null;
      try {
        ole = OLE.read(bytes);
      } catch (e) {
        ole = null;
      }
      cache.set(bytes, ole);
    }
    return cache.get(bytes);
  }
  function needOle(bytes) {
    if (!OLE.isOle(bytes)) return null;
    const ole = oleOf(bytes);
    if (!ole) throw new Error('het bestand is beschadigd');
    return ole;
  }

  /* ====================== Blokken → HTML (gedeeld door .doc en WordML) ====================== */
  /* Blokken: { t:'p', html, align, heading, list:{ordered, level} } of { t:'table', rows:[[celhtml]] } of { t:'hr' }. */
  function renderBlocks(blocks) {
    let html = '';
    for (let n = 0; n < blocks.length; n++) {
      const b = blocks[n];
      if (b.t === 'hr') html += '<hr>';
      else if (b.t === 'table') {
        html += '<table><tbody>' + b.rows.map((r) => '<tr>' + r.map((c) => '<td>' + (c || '<br>') + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
      } else if (b.list) {
        const open = [];
        while (n < blocks.length && blocks[n].t === 'p' && blocks[n].list) {
          const it = blocks[n];
          const tag = it.list.ordered ? 'ol' : 'ul';
          const lvl = Math.min(it.list.level, open.length);
          while (open.length > lvl + 1) html += '</li></' + open.pop() + '>';
          if (open.length === lvl + 1) {
            if (open[lvl] !== tag) {
              html += '</li></' + open.pop() + '><' + tag + '>';
              open.push(tag);
            } else html += '</li>';
          }
          while (open.length < lvl + 1) {
            html += '<' + tag + '>';
            open.push(tag);
          }
          html += '<li>' + (it.html || '<br>');
          n++;
        }
        while (open.length) html += '</li></' + open.pop() + '>';
        n--;
      } else {
        const style = b.align ? ' style="text-align:' + b.align + '"' : '';
        if (b.heading && b.html) html += '<h' + b.heading + style + '>' + b.html + '</h' + b.heading + '>';
        else html += '<p' + style + '>' + (b.html || '<br>') + '</p>';
      }
    }
    return html;
  }
  const textHtml = (s) => esc(s).replace(/ {2}/g, ' \u00a0').replace(/\n/g, '<br>');
  function wrapRun(text, f, plain) {
    let h = textHtml(text);
    if (!f) return h;
    if (f.sup) h = '<sup>' + h + '</sup>';
    if (f.sub) h = '<sub>' + h + '</sub>';
    if (f.s) h = '<s>' + h + '</s>';
    if (f.u && !f.href) h = '<u>' + h + '</u>';
    if (f.i) h = '<i>' + h + '</i>';
    if (f.b && !plain) h = '<b>' + h + '</b>';
    const css = [];
    if (f.color && f.color !== '#000000' && !f.href && !plain) css.push('color:' + f.color);
    if (f.bg && f.bg !== '#ffffff') css.push('background-color:' + f.bg);
    if (css.length) h = '<span style="' + css.join(';') + '">' + h + '</span>';
    if (f.href) h = '<a href="' + attr(f.href) + '">' + h + '</a>';
    return h;
  }
  function trimBlocks(blocks) {
    while (blocks.length && blocks[blocks.length - 1].t === 'p' && !blocks[blocks.length - 1].html) blocks.pop();
    return blocks;
  }

  /* ====================== Word (.doc) ====================== */
  const ICO = [null, '#000000', '#0000ff', '#00ffff', '#00ff00', '#ff00ff', '#ff0000', '#ffff00', '#ffffff', '#000080', '#008080', '#008000', '#800080', '#800000', '#808000', '#808080', '#c0c0c0'];
  const ALIGN = ['', 'center', 'right', 'justify'];

  /* Loopt door een reeks opmaakcodes ("sprm's") van Word 97 en later. */
  function eachSprm(b, start, end, fn) {
    let p = start;
    while (p + 2 <= end) {
      const op = b[p] | (b[p + 1] << 8);
      p += 2;
      let len;
      switch (op >> 13) {
        case 0: case 1: len = 1; break;
        case 2: case 4: case 5: len = 2; break;
        case 3: len = 4; break;
        case 7: len = 3; break;
        default:
          if (op === 0xd608 || op === 0xd606) len = (b[p] | (b[p + 1] << 8)) + 1;
          else if (op === 0xc615 && b[p] === 255) {
            const del = b[p + 1];
            const add = b[p + 2 + del * 4] || 0;
            len = 3 + del * 4 + add * 3;
          } else len = b[p] + 1;
      }
      if (p + len > end) break;
      fn(op, p);
      p += len;
    }
  }
  function papSprms(b, start, end, into) {
    eachSprm(b, start, end, (op, p) => {
      switch (op) {
        case 0x2416: into.inTable = !!b[p]; break;
        case 0x2417: into.ttp = !!b[p]; break;
        case 0x244b: into.innerCell = !!b[p]; break;
        case 0x244c: into.innerTtp = !!b[p]; break;
        case 0x6649: into.itap = b[p] | (b[p + 1] << 8); break;
        case 0x260a: into.ilvl = b[p]; break;
        case 0x460b: into.ilfo = b[p] | (b[p + 1] << 8); break;
        case 0x2403: case 0x2461: into.jc = b[p]; break;
        case 0x2640: into.outline = b[p]; break;
        default: break;
      }
    });
    return into;
  }
  function chpSprms(b, start, end, into) {
    eachSprm(b, start, end, (op, p) => {
      switch (op) {
        case 0x0835: into.b = b[p]; break;
        case 0x0836: into.i = b[p]; break;
        case 0x0837: into.s = b[p]; break;
        case 0x083c: into.hidden = b[p]; break;
        case 0x2a3e: into.u = b[p] ? 1 : 0; break;
        case 0x2a48: into.iss = b[p]; break;
        case 0x2a42: into.color = ICO[b[p]] || null; break;
        case 0x6870: into.color = b[p + 3] === 0xff ? null : '#' + [b[p], b[p + 1], b[p + 2]].map((v) => v.toString(16).padStart(2, '0')).join(''); break;
        case 0x2a0c: into.bg = b[p] ? ICO[b[p]] || null : null; break;
        case 0x4a30: into.istd = b[p] | (b[p + 1] << 8); break;
        default: break;
      }
    });
    return into;
  }

  function readDoc(ole) {
    const wd = ole.stream('WordDocument');
    if (!wd || wd.length < 0x60) throw new Error('het Word-document is beschadigd');
    const dv = view(wd);
    const u16 = (o) => (o + 2 <= wd.length ? dv.getUint16(o, true) : 0);
    const u32 = (o) => (o + 4 <= wd.length ? dv.getUint32(o, true) : 0);
    const wIdent = u16(0);
    const flags = u16(0x0a);
    if (flags & 0x0100) throw new Error(PASSWORD);
    if (wIdent !== 0xa5ec && wIdent !== 0xa5dc) throw new Error('dit Word-document is te oud voor Pillar; bewaar het in Word als .docx of .rtf');
    const modern = wIdent === 0xa5ec;

    /* ---- de tekst: stukken ("pieces") uit de stukkentabel ---- */
    const table = modern ? ole.stream(flags & 0x0200 ? '1Table' : '0Table') || ole.stream('1Table') || ole.stream('0Table') : wd;
    const tv = table ? view(table) : null;
    const t16 = (o) => (table && o + 2 <= table.length ? tv.getUint16(o, true) : 0);
    const t32 = (o) => (table && o + 4 <= table.length ? tv.getUint32(o, true) : 0);
    const ccpBase = modern ? 0x4c : 0x34;
    const ccp = { text: u32(ccpBase), ftn: u32(ccpBase + 4), hdd: u32(ccpBase + 8), mcr: u32(ccpBase + 12), atn: u32(ccpBase + 16), edn: u32(ccpBase + 20), txbx: u32(ccpBase + 24) };
    const fcClx = u32(modern ? 0x1a2 : 0x160);
    const lcbClx = u32(modern ? 0x1a6 : 0x164);
    const pieces = [];
    if (table && lcbClx && (modern || flags & 0x0004) && fcClx + lcbClx <= table.length) {
      let p = fcClx;
      const end = fcClx + lcbClx;
      while (p < end) {
        const kind = table[p];
        if (kind === 1) p += 3 + t16(p + 1);
        else if (kind === 2) {
          const lcb = t32(p + 1);
          const base = p + 5;
          const n = Math.max(0, Math.min(Math.floor((lcb - 4) / 12), Math.floor((end - base - 4) / 12)));
          for (let i = 0; i < n; i++) {
            const cp0 = t32(base + i * 4);
            const cp1 = t32(base + (i + 1) * 4);
            const fc = t32(base + (n + 1) * 4 + i * 8 + 2);
            const comp = modern ? !!(fc & 0x40000000) : true;
            const off = modern ? (comp ? (fc & 0x3fffffff) >>> 1 : fc & 0x3fffffff) : fc;
            /* Elk teken kost minstens één byte: een stuk dat verder reikt dan het bestand, klopt niet. */
            if (cp1 > cp0 && cp1 <= wd.length && cp0 >= (pieces.length ? pieces[pieces.length - 1].cp1 : 0)) pieces.push({ cp0, cp1, fc: off, unit: comp ? 1 : 2 });
          }
          break;
        } else break;
      }
    }
    if (!pieces.length) {
      /* Geen stukkentabel: de tekst staat aaneengesloten in het bestand. */
      const fcMin = u32(0x18);
      const fcMac = Math.min(u32(0x1c), wd.length);
      if (fcMac <= fcMin) throw new Error('het Word-document bevat geen leesbare tekst');
      pieces.push({ cp0: 0, cp1: fcMac - fcMin, fc: fcMin, unit: 1 });
    }
    let text = '';
    for (const pc of pieces) {
      if (pc.cp0 > text.length) text += ' '.repeat(pc.cp0 - text.length);
      const want = pc.cp1 - pc.cp0;
      const slice = wd.subarray(Math.min(pc.fc, wd.length), Math.min(pc.fc + want * pc.unit, wd.length));
      let s = pc.unit === 1 ? decode(slice, 1252) : utf16(slice);
      if (s.length < want) s += ' '.repeat(want - s.length);
      text += s.slice(0, want);
    }
    const total = text.length;
    let pi = 0;
    function fcOf(cp) {
      if (!(cp >= pieces[pi].cp0 && cp < pieces[pi].cp1)) {
        let lo = 0;
        let hi = pieces.length - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (pieces[mid].cp1 <= cp) lo = mid + 1;
          else hi = mid;
        }
        pi = lo;
      }
      const pc = pieces[pi];
      return pc.fc + (cp - pc.cp0) * pc.unit;
    }

    /* ---- opmaak: alleen in Word 97 en later ---- */
    let papFc = [];
    let papAt = [];
    const chpRuns = []; // { fc0, fc1, at, cb }
    const styles = [];
    let lists = null;
    if (modern && table) {
      try {
        /* Alinea-eigenschappen: bladzijden van 512 bytes met per alinea een verwijzing. */
        const fcP = u32(0x102);
        const pages = Math.ceil(wd.length / 512);
        const nP = Math.min(Math.floor((u32(0x106) - 4) / 8), pages);
        for (let i = 0; i < nP; i++) {
          const off = (t32(fcP + (nP + 1) * 4 + i * 4) & 0x3fffff) * 512;
          if (off + 512 > wd.length) continue;
          const count = wd[off + 511];
          for (let k = 0; k < count; k++) {
            const bx = wd[off + (count + 1) * 4 + k * 13] * 2;
            papFc.push(u32(off + (k + 1) * 4));
            papAt.push(bx ? off + bx : 0);
          }
        }
        /* Tekenopmaak. */
        const fcC = u32(0xfa);
        const nC = Math.min(Math.floor((u32(0xfe) - 4) / 8), pages);
        for (let i = 0; i < nC; i++) {
          const off = (t32(fcC + (nC + 1) * 4 + i * 4) & 0x3fffff) * 512;
          if (off + 512 > wd.length) continue;
          const count = wd[off + 511];
          for (let k = 0; k < count; k++) {
            const bo = wd[off + (count + 1) * 4 + k] * 2;
            chpRuns.push({ fc0: u32(off + k * 4), fc1: u32(off + (k + 1) * 4), at: bo ? off + bo + 1 : 0, cb: bo ? wd[off + bo] : 0 });
          }
        }
      } catch (e) {
        papFc = [];
        papAt = [];
        chpRuns.length = 0;
      }
      try {
        /* Opmaakprofielen: welk profiel een kop is, en wat het aan lijst, uitlijning, vet en cursief meegeeft. */
        const fcS = u32(0xa2);
        const lcbS = u32(0xa6);
        if (lcbS > 4 && fcS + lcbS <= table.length) {
          const cbStshi = t16(fcS);
          const cstd = t16(fcS + 2);
          const baseLen = t16(fcS + 4);
          let p = fcS + 2 + cbStshi;
          for (let i = 0; i < cstd && p + 2 <= fcS + lcbS; i++) {
            const cb = t16(p);
            const s0 = p + 2;
            p = s0 + cb;
            if (!cb) continue;
            const st = { sti: t16(s0) & 0x0fff, stk: t16(s0 + 2) & 0x0f, base: t16(s0 + 2) >> 4, pap: {}, chp: {} };
            const cupx = t16(s0 + 4) & 0x0f;
            let q = s0 + baseLen;
            q += 2 + (t16(q) + 1) * 2; // de naam
            for (let k = 0; k < cupx && q + 2 <= s0 + cb; k++) {
              q += (q - s0) & 1;
              const len = t16(q);
              const isPap = st.stk === 1 && k === 0;
              if (isPap) papSprms(table, q + 4, q + 2 + len, st.pap);
              else if ((st.stk === 1 && k === 1) || (st.stk === 2 && k === 0)) chpSprms(table, q + 2, q + 2 + len, st.chp);
              q += 2 + len;
            }
            styles[i] = st;
          }
        }
      } catch (e) {
        styles.length = 0;
      }
      try {
        /* Lijsten: is een niveau een opsomming (teken) of een nummering? */
        const fcL = u32(0x2e2);
        const lcbL = u32(0x2e6);
        const fcO = u32(0x2ea);
        const lcbO = u32(0x2ee);
        if (u16(0x98) >= 75 && lcbL > 2 && lcbO > 4 && fcL + lcbL <= table.length && fcO + lcbO <= table.length) {
          const cLst = t16(fcL);
          const lsts = [];
          for (let i = 0; i < cLst; i++) lsts.push({ lsid: t32(fcL + 2 + i * 28), simple: !!(table[fcL + 2 + i * 28 + 26] & 1), nfc: [] });
          let p = fcL + 2 + cLst * 28;
          for (const l of lsts) {
            for (let k = 0; k < (l.simple ? 1 : 9) && p + 28 <= table.length; k++) {
              l.nfc.push(table[p + 4]);
              p += 28 + table[p + 25] + table[p + 24];
              p += 2 + t16(p) * 2;
            }
          }
          const lfos = [];
          const nLfo = t32(fcO);
          for (let i = 0; i < nLfo && fcO + 4 + (i + 1) * 16 <= table.length; i++) lfos.push(t32(fcO + 4 + i * 16));
          lists = { lsts, lfos };
        }
      } catch (e) {
        lists = null;
      }
    }
    const hasPap = papFc.length > 0;

    const styleChain = (istd, key) => {
      const out = {};
      const chain = [];
      for (let i = istd, n = 0; styles[i] && n < 12; i = styles[i].base, n++) chain.unshift(styles[i]);
      chain.forEach((s) => Object.assign(out, s[key]));
      return out;
    };
    const papCache = new Map();
    function paraProps(cp) {
      if (!hasPap) return null;
      const fc = fcOf(cp);
      let lo = 0;
      let hi = papFc.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (papFc[mid] <= fc) lo = mid + 1;
        else hi = mid;
      }
      const at = papAt[lo];
      if (papCache.has(at)) return papCache.get(at);
      let own = {};
      let istd = 0;
      if (at) {
        let cb = wd[at];
        let start = at + 1;
        let len;
        if (cb === 0) {
          cb = wd[at + 1];
          start = at + 2;
          len = cb * 2;
        } else len = cb * 2 - 1;
        istd = u16(start);
        own = papSprms(wd, start + 2, Math.min(start + len, wd.length), {});
      }
      const props = Object.assign(styleChain(istd, 'pap'), own, { istd });
      const st = styles[istd];
      const sti = st ? st.sti : istd;
      props.heading = sti >= 1 && sti <= 9 ? Math.min(sti, 6) : sti === 62 ? 1 : props.outline != null && props.outline < 9 && !props.ilfo ? Math.min(props.outline + 1, 6) : 0;
      props.chp = styleChain(istd, 'chp');
      papCache.set(at, props);
      return props;
    }
    function listOf(props) {
      if (!props || props.heading || !(props.ilfo >= 1 && props.ilfo <= 2046)) return null;
      const level = Math.min(props.ilvl || 0, 8);
      let ordered = false;
      if (lists) {
        const lsid = lists.lfos[props.ilfo - 1];
        const lst = lists.lsts.find((l) => l.lsid === lsid);
        if (lst && lst.nfc.length) {
          const nfc = lst.nfc[Math.min(level, lst.nfc.length - 1)];
          ordered = nfc !== 23 && nfc !== 255;
        }
      }
      return { ordered, level };
    }

    /* Tekenopmaak per tekstbereik, in volgorde van de tekst. */
    const segs = []; // { cp0, cp1, run }
    if (chpRuns.length) {
      for (const pc of pieces) {
        const fc0 = pc.fc;
        const fc1 = pc.fc + (pc.cp1 - pc.cp0) * pc.unit;
        let lo = 0;
        let hi = chpRuns.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (chpRuns[mid].fc1 <= fc0) lo = mid + 1;
          else hi = mid;
        }
        for (let i = lo; i < chpRuns.length && chpRuns[i].fc0 < fc1; i++) {
          const r = chpRuns[i];
          const a = pc.cp0 + Math.floor((Math.max(fc0, r.fc0) - fc0) / pc.unit);
          const b = pc.cp0 + Math.ceil((Math.min(fc1, r.fc1) - fc0) / pc.unit);
          if (b > a) segs.push({ cp0: a, cp1: b, run: r });
        }
      }
    }
    let si = 0;
    function segAt(cp) {
      if (!segs.length) return null;
      if (!(si < segs.length && cp >= segs[si].cp0 && cp < segs[si].cp1)) {
        let lo = 0;
        let hi = segs.length - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (segs[mid].cp1 <= cp) lo = mid + 1;
          else hi = mid;
        }
        si = lo;
      }
      const s = segs[si];
      return cp >= s.cp0 && cp < s.cp1 ? s : null;
    }
    const toggle = (v, base) => (v === 0x80 ? !!base : v === 0x81 ? !base : !!v);
    function runFmt(run, pchp) {
      if (!run.props) run.props = run.at ? chpSprms(wd, run.at, Math.min(run.at + run.cb, wd.length), {}) : {};
      const own = run.props;
      const base = own.istd != null && styles[own.istd] ? Object.assign({}, pchp, styleChain(own.istd, 'chp')) : pchp || {};
      const pick = (k) => (own[k] != null ? toggle(own[k], base[k] && base[k] !== 0x80 && base[k] !== 0x81) : !!(base[k] && base[k] !== 0x80 && base[k] !== 0x81));
      const iss = own.iss != null ? own.iss : base.iss;
      return {
        b: pick('b'), i: pick('i'), s: pick('s'), hidden: pick('hidden'), u: own.u != null ? !!own.u : !!base.u,
        sup: iss === 1, sub: iss === 2,
        color: own.color !== undefined ? own.color : base.color || null,
        bg: own.bg !== undefined ? own.bg : base.bg || null,
      };
    }

    const fields = [];
    const linkOf = (code) => {
      const m = /^\s*HYPERLINK\s+"([^"]+)"/i.exec(code);
      return m && /^(https?:|mailto:|ftp:|www\.)/i.test(m[1]) ? m[1] : '';
    };
    /* De tekst van één alinea als HTML. */
    function inline(from, to, props, plain) {
      let out = '';
      let buf = '';
      let key = null;
      let fmt = null;
      let seg = null;
      let segFmt = null;
      const flush = () => {
        if (buf) out += wrapRun(buf, fmt, plain);
        buf = '';
      };
      for (let i = from; i < to; i++) {
        const c = text.charCodeAt(i);
        if (c === 19) {
          fields.push({ code: '', result: false, href: '' });
          continue;
        }
        const top = fields[fields.length - 1];
        if (c === 20) {
          if (top) {
            top.result = true;
            top.href = linkOf(top.code);
          }
          continue;
        }
        if (c === 21) {
          fields.pop();
          continue;
        }
        if (top && !top.result) {
          top.code += text[i];
          continue;
        }
        if (fields.length && fields.some((f) => !f.result)) continue;
        if (!seg || i >= seg.cp1 || i < seg.cp0) {
          seg = segAt(i);
          segFmt = seg ? runFmt(seg.run, props && props.chp) : null;
        }
        if (segFmt && segFmt.hidden) continue;
        let ch;
        if (c === 9) ch = '\t';
        else if (c === 11) ch = '\n';
        else if (c === 30) ch = '\u2011';
        else if (c < 32) continue;
        else ch = text[i];
        let href = '';
        for (let k = fields.length - 1; k >= 0 && !href; k--) href = fields[k].href;
        const f = segFmt || {};
        const k2 = (f.b ? 'b' : '') + (f.i ? 'i' : '') + (f.u ? 'u' : '') + (f.s ? 's' : '') + (f.sup ? '^' : '') + (f.sub ? '_' : '') + '|' + (f.color || '') + '|' + (f.bg || '') + '|' + href;
        if (k2 !== key) {
          flush();
          key = k2;
          fmt = Object.assign({}, f, { href });
        }
        buf += ch;
      }
      flush();
      return out.replace(/^(<br>)+|(<br>)+$/g, '');
    }

    /* Een tekstbereik omzetten in blokken: alinea's, lijsten en tabellen. */
    function blocksOf(from, to) {
      const blocks = [];
      let rows = null;
      let row = [];
      let cell = [];
      let lastMark = 0;
      const closeTable = () => {
        if (cell.length || row.length) {
          row.push(cell.join('<br>'));
          cell = [];
          rows = rows || [];
          rows.push(row);
          row = [];
        }
        if (rows && rows.length) {
          const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
          rows.forEach((r) => {
            while (r.length < width) r.push('');
          });
          blocks.push({ t: 'table', rows });
        }
        rows = null;
      };
      let p = from;
      while (p < to) {
        let e = p;
        let mark = 13;
        for (; e < to; e++) {
          const c = text.charCodeAt(e);
          if (c === 13 || c === 7 || c === 12) {
            mark = c;
            break;
          }
        }
        const props = paraProps(Math.min(e, to - 1, total - 1));
        const inTable = props ? !!props.inTable || mark === 7 : mark === 7;
        const heading = props && !inTable ? props.heading : 0;
        const html = inline(p, e, props, !!heading);
        if (inTable) {
          rows = rows || [];
          if (mark === 7) {
            const rowEnd = props ? !!props.ttp : !html && lastMark === 7 && row.length > 0;
            if (rowEnd) {
              rows.push(row);
              row = [];
            } else {
              if (html || !cell.length) cell.push(html);
              row.push(cell.filter((x, n) => x || n === 0).join('<br>'));
              cell = [];
            }
          } else if (!(props && props.innerTtp) && (html || mark === 13)) {
            if (html) cell.push(html);
          }
        } else {
          closeTable();
          if (mark === 12 && !html) {
            /* een kale pagina- of sectie-overgang: geen lege alinea van maken */
          } else blocks.push({ t: 'p', html, align: props ? ALIGN[props.jc] || '' : '', heading, list: listOf(props) });
        }
        lastMark = mark;
        p = e + 1;
      }
      closeTable();
      return trimBlocks(blocks);
    }

    const mainEnd = Math.min(ccp.text || total, total);
    const blocks = blocksOf(0, mainEnd);
    /* Voetnoten, eindnoten en tekstvakken staan achter de hoofdtekst; kop- en voetteksten en opmerkingen slaan we over. */
    const extra = [];
    let at = mainEnd;
    const part = (len, keep) => {
      const end = Math.min(at + len, total);
      if (keep && end > at) extra.push(...blocksOf(at, end).filter((b) => b.t !== 'p' || b.html));
      at = end;
    };
    if (ccp.text && ccp.text < total) {
      part(ccp.ftn, true);
      part(ccp.hdd, false);
      part(ccp.mcr, false);
      part(ccp.atn, false);
      part(ccp.edn, true);
      part(ccp.txbx, true);
    }
    if (extra.length) blocks.push({ t: 'hr' }, ...extra);
    return { html: renderBlocks(blocks) || '<p><br></p>' };
  }

  /* ---- Word 2003 als XML (WordprocessingML) ---- */
  function parseXml(text) {
    try {
      return X.parse(text);
    } catch (e) {
      throw new Error('het XML-bestand is beschadigd');
    }
  }
  function readWordXml(text) {
    const doc = parseXml(text);
    const body = doc.find('body') || doc;
    const blocks = [];
    const flag = (pr, name) => {
      const n = pr && pr.child(name);
      return n ? !/^(off|0|false|none)$/.test(n.attr('val') || '') : null;
    };
    const colorOf = (pr) => {
      const c = pr && pr.child('color') ? pr.child('color').attr('val') || '' : '';
      return /^[0-9a-f]{6}$/i.test(c) ? '#' + c.toLowerCase() : null;
    };
    /* Opmaakprofielen: kop of niet, en wat ze aan vet, cursief, kleur en uitlijning meegeven. */
    const styles = {};
    for (const st of doc.findAll('style')) {
      const id = st.attr('styleId');
      if (!id) continue;
      const rp = st.child('rPr');
      const pp = st.child('pPr');
      const name = ((st.child('name') && st.child('name').attr('val')) || id).replace(/_20_/g, ' ');
      const hm = /^(?:heading|kop)\s*(\d)$/i.exec(name);
      styles[id] = {
        based: st.child('basedOn') ? st.child('basedOn').attr('val') : '', heading: hm ? Math.min(Number(hm[1]) || 1, 6) : /^(title|titel)$/i.test(name) ? 1 : 0,
        b: flag(rp, 'b'), i: flag(rp, 'i'), u: flag(rp, 'u'), s: flag(rp, 'strike'), jc: pp && pp.child('jc') ? pp.child('jc').attr('val') : null,
        color: colorOf(rp), va: rp && rp.child('vertAlign') ? rp.child('vertAlign').attr('val') : null,
      };
    }
    const styleProp = (id, key) => {
      for (let n = 0; id && styles[id] && n < 12; id = styles[id].based, n++) if (styles[id][key] != null && styles[id][key] !== 0) return styles[id][key];
      return null;
    };
    /* Lijsten: opsomming of nummering per niveau. */
    const listDefs = {};
    for (const d of doc.findAll('listDef')) listDefs[d.attr('listDefId')] = d.children('lvl').map((l) => (l.child('nfc') ? Number(l.child('nfc').attr('val')) : 0));
    const listIds = {};
    for (const l of doc.findAll('list')) if (l.attr('ilfo') && l.child('ilst')) listIds[l.attr('ilfo')] = l.child('ilst').attr('val');
    const val = (node, name) => (node && node.child(name) ? node.child(name).attr('val') || '' : '');

    const paraHtml = (p, plain) => {
      let out = '';
      /* Eén stuk tekst met dezelfde opmaak. LibreOffice zet in een koppeling een stuk in een stuk. */
      const run = (k, href, outer) => {
        const pr = k.child('rPr');
        const rs = val(pr, 'rStyle') || outer;
        const on = (name, key) => {
          const own = flag(pr, name);
          return own != null ? own : !!styleProp(rs, key);
        };
        const va = val(pr, 'vertAlign') || styleProp(rs, 'va') || '';
        const f = { b: on('b', 'b'), i: on('i', 'i'), u: on('u', 'u'), s: on('strike', 's'), sup: va === 'superscript', sub: va === 'subscript', color: colorOf(pr) || styleProp(rs, 'color'), href };
        let s = '';
        const flush = () => {
          if (s) out += wrapRun(s, f, plain);
          s = '';
        };
        for (const c of k.children()) {
          if (c.local === 't') s += c.text();
          else if (c.local === 'tab') s += '\t';
          else if (c.local === 'br') s += '\n';
          else if (c.local === 'noBreakHyphen') s += '\u2011';
          else if (c.local === 'r') {
            flush();
            run(c, href, rs);
          }
        }
        flush();
      };
      const visit = (node, href) => {
        for (const k of node.children()) {
          if (k.local === 'r') run(k, href, '');
          else if (k.local === 'hlink') visit(k, k.attr('dest') || '');
          else if (k.local !== 'pPr' && k.local !== 'rPr') visit(k, href);
        }
      };
      visit(p, '');
      return out;
    };
    const block = (p) => {
      const pr = p.child('pPr');
      const style = val(pr, 'pStyle');
      const heading = styleProp(style, 'heading') || (/^(?:heading|kop)[\s_]*(?:20_)?(\d)$/i.test(style) ? Math.min(Number(RegExp.$1) || 1, 6) : 0);
      const jc = val(pr, 'jc') || styleProp(style, 'jc') || '';
      const lp = pr && pr.child('listPr');
      let list = null;
      if (lp && !heading) {
        const level = Number(val(lp, 'ilvl')) || 0;
        const def = listDefs[listIds[val(lp, 'ilfo')]];
        const nfc = def && def.length ? def[Math.min(level, def.length - 1)] : 23;
        list = { ordered: nfc !== 23 && nfc !== 255, level };
      }
      return { t: 'p', html: paraHtml(p, !!heading), heading, align: jc === 'center' || jc === 'right' ? jc : jc === 'both' ? 'justify' : '', list };
    };
    const visit = (node) => {
      for (const k of node.children()) {
        if (k.local === 'p') blocks.push(block(k));
        else if (k.local === 'tbl') {
          blocks.push({ t: 'table', rows: k.children('tr').map((tr) => tr.children('tc').map((tc) => tc.findAll('p').map((p) => paraHtml(p, false)).filter(Boolean).join('<br>'))) });
        } else if (k.local !== 'sectPr') visit(k);
      }
    };
    visit(body);
    const out = { html: renderBlocks(trimBlocks(blocks)) || '<p><br></p>' };
    const title = doc.find('Title');
    if (title && title.text().trim()) out.title = title.text().trim().slice(0, 120);
    return out;
  }

  /* ====================== Excel (.xls) ====================== */
  const XL_ERR = { 0x00: '#LEEG!', 0x07: '#DEEL/0!', 0x0f: '#WAARDE!', 0x17: '#VERW!', 0x1d: '#NAAM?', 0x24: '#GETAL!', 0x2a: '#N/B' };
  const pad2 = (n) => String(n).padStart(2, '0');

  /* Is een getalnotatie een datum en/of een tijd? Geeft '', 'date', 'time' of 'datetime'. */
  function dateKind(id, code) {
    if (code == null) {
      if ((id >= 14 && id <= 17) || (id >= 27 && id <= 31) || id === 36 || (id >= 50 && id <= 58)) return 'date';
      if ((id >= 18 && id <= 21) || (id >= 32 && id <= 35) || (id >= 45 && id <= 47)) return 'time';
      return id === 22 ? 'datetime' : '';
    }
    const clean = String(code).replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, (m) => (/^\[(h+|m+|s+)\]$/i.test(m) ? 'h' : '')).replace(/\\./g, '').replace(/_.|\*./g, '');
    if (/general|standaard/i.test(clean) || !/[dmyhsj]/i.test(clean)) return '';
    const time = /[hs]/i.test(clean);
    const date = /[dyj]/i.test(clean) || (/m/i.test(clean) && !time);
    return date && time ? 'datetime' : date ? 'date' : time ? 'time' : '';
  }
  /* Volgnummer van Excel → tekst die Sheets weer als datum of tijd herkent. */
  function serialText(v, kind, date1904) {
    if (!(v >= 0 && v < 2958466)) return v;
    let secs = Math.round(v * 86400);
    const days = Math.floor(secs / 86400);
    secs -= days * 86400;
    const time = pad2(Math.floor(secs / 3600)) + ':' + pad2(Math.floor((secs % 3600) / 60)) + (secs % 60 ? ':' + pad2(secs % 60) : '');
    /* Een duur van meer dan een dag ("[u]:mm") houdt zijn uren. */
    if (kind === 'time' && days > 0) return String(days * 24 + Math.floor(secs / 3600)) + time.slice(2);
    if (kind === 'time' || (days === 0 && !date1904)) return kind === 'date' ? v : time;
    /* 1900-stelsel: dag 1 is 1 januari 1900, en dag 60 is het niet-bestaande 29 februari 1900. */
    const ms = date1904 ? Date.UTC(1904, 0, 1) + days * 86400000 : Date.UTC(1899, 11, days < 60 ? 31 : 30) + days * 86400000;
    const d = new Date(ms);
    const date = pad2(d.getUTCDate()) + '-' + pad2(d.getUTCMonth() + 1) + '-' + d.getUTCFullYear();
    return kind === 'datetime' && secs ? date + ' ' + time : date;
  }
  /* Een uitkomst als 9,600000000000001 is ruis van de binaire opslag; Excel toont 15 cijfers. */
  const tidy = (v) => (Number.isInteger(v) || !Number.isFinite(v) ? v : Number(v.toPrecision(15)));
  function rkValue(rk) {
    let v;
    if (rk & 2) v = rk >> 2;
    else {
      const b = new DataView(new ArrayBuffer(8));
      b.setUint32(4, rk & 0xfffffffc, true);
      v = b.getFloat64(0, true);
    }
    return rk & 1 ? v / 100 : v;
  }
  /* Maakt van losse cellen een tabel. Normaal een rechthoek; bij een enorm, bijna leeg blad (een cel
     in de verste hoek) krijgt elke rij alleen de breedte die ze zelf nodig heeft. */
  function gridOf(cells, maxR, maxC) {
    if (maxR < 0) return [];
    const full = (maxR + 1) * (maxC + 1) <= 2000000;
    const rows = [];
    for (let r = 0; r <= maxR; r++) rows.push(full ? new Array(maxC + 1).fill(null) : []);
    cells.forEach((v, key) => {
      const row = rows[Math.floor(key / 16384)];
      const c = key % 16384;
      while (row.length < c) row.push(null);
      row[c] = v;
    });
    return rows;
  }

  /* Leest de werkmapstroom (BIFF5 of BIFF8). */
  function readWorkbook(wb) {
    const dv = view(wb);
    const size = wb.length;
    const u16 = (o) => (o + 2 <= size ? dv.getUint16(o, true) : 0);
    const u32 = (o) => (o + 4 <= size ? dv.getUint32(o, true) : 0);
    const i32 = (o) => (o + 4 <= size ? dv.getInt32(o, true) : 0);
    const f64 = (o) => (o + 8 <= size ? dv.getFloat64(o, true) : 0);
    if (size < 8 || (u16(0) !== 0x0809 && u16(0) !== 0x0409 && u16(0) !== 0x0209)) throw new Error('dit is geen Excel-werkmap die Pillar kan lezen');
    let biff = u16(0) === 0x0809 ? (u16(4) >= 0x0600 ? 8 : 5) : 4;
    let cp = 1252;
    let date1904 = false;
    const formats = {};
    const xfs = [];
    const sheets = [];
    let sst = [];
    let sstChunks = null;

    /* Een tekst zoals BIFF8 die bewaart: lengte, vlaggen en dan één of twee bytes per teken. */
    function ustr(o, lenBytes) {
      const cch = lenBytes === 1 ? wb[o] : u16(o);
      let p = o + lenBytes;
      const fl = wb[p++];
      let runs = 0;
      let ext = 0;
      if (fl & 8) {
        runs = u16(p);
        p += 2;
      }
      if (fl & 4) {
        ext = u32(p);
        p += 4;
      }
      const bytes = wb.subarray(p, Math.min(p + cch * (fl & 1 ? 2 : 1), size));
      return { s: fl & 1 ? utf16(bytes) : latin1(bytes), end: p + bytes.length + runs * 4 + ext };
    }
    const bstr = (o, lenBytes) => {
      const cch = lenBytes === 1 ? wb[o] : u16(o);
      return decode(wb.subarray(o + lenBytes, Math.min(o + lenBytes + cch, size)), cp);
    };
    const str = (o, lenBytes) => (biff === 8 ? ustr(o, lenBytes).s : bstr(o, lenBytes));

    /* De gedeelde teksten: één lange lijst die over vervolgrecords ("CONTINUE") doorloopt. Loopt een
       tekst over de grens, dan begint het vervolg opnieuw met een byte die zegt hoe breed de tekens zijn. */
    function readSst(chunks) {
      const out = [];
      let ci = 0;
      let p = chunks[0][0] + 8;
      const unique = u32(chunks[0][0] + 4);
      const end = () => chunks[ci][1];
      const step = () => {
        while (ci < chunks.length - 1 && p >= end()) {
          ci++;
          p = chunks[ci][0];
        }
        return p < end();
      };
      const skip = (n) => {
        while (n > 0 && step()) {
          const take = Math.min(n, end() - p);
          p += take;
          n -= take;
        }
      };
      while (out.length < unique && step()) {
        if (end() - p < 3) break;
        let cch = u16(p);
        let fl = wb[p + 2];
        p += 3;
        let runs = 0;
        let ext = 0;
        if (fl & 8) {
          runs = u16(p);
          p += 2;
        }
        if (fl & 4) {
          ext = u32(p);
          p += 4;
        }
        let s = '';
        while (cch > 0) {
          if (p >= end()) {
            if (ci >= chunks.length - 1) break;
            ci++;
            p = chunks[ci][0];
            fl = (fl & ~1) | (wb[p] & 1);
            p++;
          }
          const wide = fl & 1;
          const take = Math.min(cch, Math.floor((end() - p) / (wide ? 2 : 1)));
          if (take <= 0) {
            if (ci >= chunks.length - 1) break;
            p = end();
            continue;
          }
          const bytes = wb.subarray(p, p + take * (wide ? 2 : 1));
          s += wide ? utf16(bytes) : latin1(bytes);
          p += bytes.length;
          cch -= take;
        }
        skip(runs * 4 + ext);
        out.push(s);
      }
      return out;
    }

    /* Eerst het algemene deel van de werkmap. */
    let p = 0;
    let depth = 0;
    let single = false;
    let last = 0;
    while (p + 4 <= size) {
      const id = u16(p);
      const len = u16(p + 2);
      const d = p + 4;
      if (id === 0x0809 || id === 0x0409 || id === 0x0209) {
        depth++;
        if (depth === 1 && u16(d + 2) !== 0x0005) {
          single = true; // geen werkmap maar één los blad
          break;
        }
      } else if (id === 0x000a) {
        depth--;
        if (depth <= 0) break;
      } else if (id === 0x002f) throw new Error(PASSWORD);
      else if (id === 0x0042) cp = u16(d);
      else if (id === 0x0022) date1904 = u16(d) === 1;
      else if (id === 0x041e || id === 0x001e) formats[id === 0x041e ? u16(d) : Object.keys(formats).length] = id === 0x041e ? str(d + 2, biff === 8 ? 2 : 1) : bstr(d, 1);
      else if (id === 0x00e0 || id === 0x0243 || id === 0x0443) xfs.push(id === 0x00e0 ? u16(d + 2) : wb[d + 1]);
      else if (id === 0x0085) sheets.push({ pos: u32(d), type: wb[d + 5] & 0x0f, name: str(d + 6, 1) });
      else if (id === 0x00fc) sstChunks = [[d, d + len]];
      else if (id === 0x003c && last === 0x00fc && sstChunks) sstChunks.push([d, d + len]);
      if (id !== 0x003c) last = id;
      p = d + len;
    }
    if (cp === 1200) biff = 8;
    if (sstChunks) {
      try {
        sst = readSst(sstChunks);
      } catch (e) {
        sst = [];
      }
    }
    const kinds = xfs.map((f) => dateKind(f, formats[f]));

    function readSheet(pos) {
      const cells = new Map();
      let maxR = -1;
      let maxC = -1;
      let pending = -1;
      const put = (r, c, v) => {
        if (v === '' || v == null || c >= 256) return;
        cells.set(r * 16384 + c, v);
        if (r > maxR) maxR = r;
        if (c > maxC) maxC = c;
      };
      const num = (v, xf) => (kinds[xf] ? serialText(v, kinds[xf], date1904) : tidy(v));
      let q = pos;
      let dep = 0;
      while (q + 4 <= size) {
        const id = u16(q);
        const len = u16(q + 2);
        const d = q + 4;
        q = d + len;
        if (q > size) break; // afgekapt record
        if (id === 0x0809 || id === 0x0409 || id === 0x0209) {
          dep++;
          continue;
        }
        if (id === 0x000a) {
          if (--dep <= 0) break;
          continue;
        }
        if (dep !== 1) continue; // een grafiek die in het blad is ingesloten
        const r = u16(d);
        const c = u16(d + 2);
        const xf = u16(d + 4);
        switch (id) {
          case 0x002f: throw new Error(PASSWORD);
          case 0x00fd: put(r, c, sst[u32(d + 6)]); break;
          case 0x0204: case 0x00d6: put(r, c, str(d + 6, 2)); break;
          case 0x0203: put(r, c, num(f64(d + 6), xf)); break;
          case 0x027e: put(r, c, num(rkValue(i32(d + 6)), xf)); break;
          case 0x00bd:
            for (let o = d + 4, col = c; o + 6 <= d + len - 2; o += 6, col++) put(r, col, num(rkValue(i32(o + 2)), u16(o)));
            break;
          case 0x0205: put(r, c, wb[d + 7] ? XL_ERR[wb[d + 6]] || '#N/B' : !!wb[d + 6]); break;
          case 0x0006: case 0x0206: case 0x0406:
            if (u16(d + 12) === 0xffff) {
              const t = wb[d + 6];
              if (t === 0) pending = r * 16384 + c;
              else if (t === 1) put(r, c, !!wb[d + 8]);
              else if (t === 2) put(r, c, XL_ERR[wb[d + 8]] || '#N/B');
            } else put(r, c, num(f64(d + 6), xf));
            break;
          case 0x0207:
            if (pending >= 0) put(Math.floor(pending / 16384), pending % 16384, str(d, 2));
            pending = -1;
            break;
          default: break;
        }
      }
      return gridOf(cells, maxR, maxC);
    }

    const tables = [];
    if (single) tables.push({ name: 'Blad1', rows: readSheet(0) });
    else for (const s of sheets) if (s.type === 0 && s.pos < size) tables.push({ name: s.name || 'Blad' + (tables.length + 1), rows: readSheet(s.pos) });
    if (!tables.length) throw new Error('de werkmap bevat geen werkbladen');
    return { tables };
  }

  /* ---- Excel 2003 als XML (SpreadsheetML) ---- */
  function readSheetXml(text) {
    const doc = parseXml(text);
    const tables = [];
    for (const ws of doc.findAll('Worksheet')) {
      const cells = new Map();
      let maxR = -1;
      let maxC = -1;
      let r = 0;
      const table = ws.child('Table');
      for (const row of table ? table.children('Row') : []) {
        const ri = Number(row.attr('Index'));
        if (ri > 0) r = ri - 1;
        if (r > 1048575) break;
        let c = 0;
        for (const cell of row.children('Cell')) {
          const ci = Number(cell.attr('Index'));
          if (ci > 0) c = ci - 1;
          const data = cell.child('Data');
          if (data && c < 16384) {
            const type = data.attr('Type');
            const raw = data.text();
            let v = raw;
            if (type === 'Number') v = raw.trim() === '' || Number.isNaN(Number(raw)) ? raw : Number(raw);
            else if (type === 'Boolean') v = raw.trim() === '1' || /^true$/i.test(raw.trim());
            else if (type === 'DateTime') {
              const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d)(?::(\d\d))?)?/.exec(raw.trim());
              if (m) {
                const time = m[4] ? m[4] + ':' + m[5] + (m[6] && m[6] !== '00' ? ':' + m[6] : '') : '';
                const noTime = !time || time === '00:00';
                v = m[1] === '1899' ? time || '00:00' : m[3] + '-' + m[2] + '-' + m[1] + (noTime ? '' : ' ' + time);
              }
            }
            if (v !== '') {
              cells.set(r * 16384 + c, v);
              if (r > maxR) maxR = r;
              if (c > maxC) maxC = c;
            }
          }
          c += 1 + (Number(cell.attr('MergeAcross')) || 0);
        }
        r++;
      }
      tables.push({ name: ws.attr('Name') || 'Blad' + (tables.length + 1), rows: gridOf(cells, maxR, maxC) });
    }
    if (!tables.length) throw new Error('de werkmap bevat geen werkbladen');
    return { tables };
  }

  /* ====================== PowerPoint (.ppt) ====================== */
  function readPpt(ole) {
    const doc = ole.stream('PowerPoint Document');
    if (!doc || doc.length < 8) throw new Error('de presentatie is beschadigd');
    const dv = view(doc);
    const size = doc.length;
    const u16 = (o) => (o + 2 <= size ? dv.getUint16(o, true) : 0);
    const u32 = (o) => (o + 4 <= size ? dv.getUint32(o, true) : 0);
    const cu = ole.stream('Current User');
    if (cu && cu.length >= 20 && view(cu).getUint32(12, true) === 0xf3d1c4df) throw new Error(PASSWORD);
    if (ole.has('EncryptedSummary')) throw new Error(PASSWORD);

    /* Loopt de records in een bereik af: fn(type, instance, begin, eind, isContainer). */
    function each(start, end, fn) {
      let p = start;
      while (p + 8 <= end) {
        const vi = u16(p);
        const type = u16(p + 2);
        const len = u32(p + 4);
        const ds = p + 8;
        const de = Math.min(end, ds + len);
        if (fn(type, vi >> 4, ds, de, (vi & 15) === 15) === false) return false;
        p = ds + len;
      }
      return true;
    }
    const textOf = (type, ds, de) => (type === 4000 ? utf16(doc.subarray(ds, de)) : latin1(doc.subarray(ds, de)));

    /* Inspringniveau per alinea, uit de opmaak die bij de tekst hoort. */
    function levelsOf(ds, de, chars) {
      const out = [];
      let p = ds;
      let seen = 0;
      while (seen < chars && p + 10 <= de) {
        const count = u32(p);
        const level = u16(p + 4);
        const mask = u32(p + 6);
        p += 10;
        let bullet;
        if (mask & 0x000f) {
          if (mask & 1) bullet = !!(u16(p) & 1);
          p += 2;
        }
        if (mask & 0x0080) p += 2;
        if (mask & 0x0010) p += 2;
        if (mask & 0x0040) p += 2;
        if (mask & 0x0020) p += 4;
        if (mask & 0x0800) p += 2;
        if (mask & 0x1000) p += 2;
        if (mask & 0x2000) p += 2;
        if (mask & 0x4000) p += 2;
        if (mask & 0x0100) p += 2;
        if (mask & 0x0400) p += 2;
        if (mask & 0x8000) p += 2;
        if (mask & 0x100000) p += 2 + u16(p) * 4;
        if (mask & 0x10000) p += 2;
        if (mask & 0xe0000) p += 2;
        if (mask & 0x200000) p += 2;
        if (!count) break;
        out.push({ count, level: Math.min(level, 4), bullet });
        seen += count;
      }
      return out;
    }

    /* Verzamelt de teksten in een bereik: [{ type, text, levels }] (met ref voor een verwijzing naar de overzichtstekst). */
    function texts(start, end, into, depth) {
      if ((depth || 0) > 40) return into;
      let cur = null;
      each(start, end, (type, inst, ds, de, box) => {
        if (type === 3999) cur = { type: u32(ds), text: '', levels: null };
        else if (type === 4000 || type === 4008) {
          if (!cur) cur = { type: 4, text: '', levels: null };
          cur.text = textOf(type, ds, de);
          into.push(cur);
        } else if (type === 4001 && cur && cur.text) {
          try {
            cur.levels = levelsOf(ds, de, cur.text.length + 1);
          } catch (e) {
            cur.levels = null;
          }
        } else if (type === 3998) into.push({ ref: u32(ds) });
        else if (box || type === 0xf00d) texts(ds, de, into, (depth || 0) + 1);
        return true;
      });
      return into;
    }

    /* De actuele versie van elk onderdeel: via de keten van bewerkingen en hun adreslijsten. */
    const persist = new Map();
    let docAt = -1;
    try {
      let edit = cu && cu.length >= 20 ? view(cu).getUint32(16, true) : 0;
      let guard = 0;
      while (edit && edit + 8 + 20 <= size && guard++ < 64) {
        if (u16(edit + 2) !== 4085) break;
        if (u32(edit + 4) >= 32) throw new Error(PASSWORD);
        const dirAt = u32(edit + 8 + 12);
        const docRef = u32(edit + 8 + 16);
        if (u16(dirAt + 2) === 6002) {
          const de = Math.min(size, dirAt + 8 + u32(dirAt + 4));
          let p = dirAt + 8;
          while (p + 4 <= de) {
            const head = u32(p);
            const id = head & 0xfffff;
            const count = head >>> 20;
            p += 4;
            for (let i = 0; i < count && p + 4 <= de; i++, p += 4) if (!persist.has(id + i)) persist.set(id + i, u32(p));
          }
        }
        if (docAt < 0 && persist.has(docRef)) docAt = persist.get(docRef);
        edit = u32(edit + 8 + 8);
      }
    } catch (e) {
      if (e.message === PASSWORD) throw e;
    }
    if (docAt < 0 || u16(docAt + 2) !== 1000) {
      docAt = -1;
      each(0, size, (type, inst, ds) => {
        if (type === 1000) docAt = ds - 8;
        return docAt < 0;
      });
    }

    /* De dia's op volgorde, met de overzichtstekst die in het document zelf staat. */
    const slides = [];
    if (docAt >= 0) {
      each(docAt + 8, Math.min(size, docAt + 8 + u32(docAt + 4)), (type, inst, ds, de) => {
        if (type !== 4080 || inst !== 0) return true;
        let slide = null;
        let cur = null;
        each(ds, de, (t, i2, s2, e2) => {
          if (t === 1011) {
            slide = { ref: u32(s2), outline: [] };
            slides.push(slide);
            cur = null;
          } else if (!slide) return true;
          else if (t === 3999) cur = { type: u32(s2), text: '', levels: null };
          else if (t === 4000 || t === 4008) {
            if (!cur) cur = { type: 4, text: '', levels: null };
            cur.text = textOf(t, s2, e2);
            slide.outline.push(cur);
          } else if (t === 4001 && cur && cur.text) {
            try {
              cur.levels = levelsOf(s2, e2, cur.text.length + 1);
            } catch (e) {
              cur.levels = null;
            }
          }
          return true;
        });
        return true;
      });
    }
    /* Zonder adreslijst horen de dia's bij de dia-onderdelen in de volgorde waarin die in het bestand staan. */
    const inFile = [];
    if (!persist.size) {
      each(0, size, (type, inst, ds) => {
        if (type === 1006) inFile.push(ds - 8);
        return true;
      });
    }
    slides.forEach((s, n) => {
      const at = persist.size ? persist.get(s.ref) : inFile[n];
      s.items = [];
      if (at != null && u16(at + 2) === 1006) {
        const found = texts(at + 8, Math.min(size, at + 8 + u32(at + 4)), []);
        const used = new Set();
        for (const f of found) {
          if (f.ref != null) {
            if (s.outline[f.ref] && !used.has(f.ref)) {
              used.add(f.ref);
              s.items.push(s.outline[f.ref]);
            }
          } else s.items.push(f);
        }
        s.outline.forEach((o, i) => {
          if (!used.has(i) && !found.some((f) => f.ref == null && f.text === o.text)) s.items.push(o);
        });
      } else s.items = s.outline;
    });
    /* Geen bruikbare inhoudsopgave: dan alle dia's op de volgorde waarin ze in het bestand staan. */
    if (!slides.some((s) => s.items.length)) {
      slides.length = 0;
      each(0, size, (type, inst, ds, de) => {
        if (type === 1006) slides.push({ items: texts(ds, de, []).filter((f) => f.ref == null) });
        return true;
      });
    }
    if (!slides.length) throw new Error('de presentatie bevat geen dia\u2019s');

    const clean = (s) => s.replace(/[\u0000-\u0008\u000c\u000e-\u001f]/g, '');
    const lineHtml = (s) => esc(s.trim()).replace(/\u000b/g, '<br>');
    let html = '';
    let title = '';
    slides.forEach((s, n) => {
      const items = s.items.filter((it) => it.type !== 2 && clean(it.text).replace(/[\s\u000b]/g, ''));
      const ti = items.findIndex((it) => it.type === 0 || it.type === 6);
      const head = ti >= 0 ? clean(items[ti].text).replace(/[\r\n\u000b]+/g, ' ').trim() : '';
      if (!title && head) title = head;
      html += '<h2>' + esc(head || 'Dia ' + (n + 1)) + '</h2>';
      items.forEach((it, i) => {
        if (i === ti) return;
        /* Hoofdtekst van een dia is een opsomming, tenzij de alinea-opmaak het teken uitzet; een los
           tekstvak is gewone tekst, tenzij de opmaak het teken aanzet. Het niveau komt ook uit die opmaak. */
        const body = it.type === 1 || it.type === 7 || it.type === 8;
        const blocks = [];
        let li = 0;
        let left = it.levels && it.levels.length ? it.levels[0].count : Infinity;
        for (const para of clean(it.text).split('\r')) {
          while (left <= 0 && it.levels && li < it.levels.length - 1) left += it.levels[++li].count;
          const lv = (it.levels && it.levels[li]) || {};
          const bullet = lv.bullet == null ? body : lv.bullet;
          if (para.replace(/[\s\u000b]/g, '')) blocks.push({ t: 'p', html: lineHtml(para), list: bullet ? { ordered: false, level: lv.level || 0 } : null });
          left -= para.length + 1;
        }
        html += renderBlocks(blocks);
      });
    });
    const out = { html };
    if (title) out.title = title.slice(0, 120);
    return out;
  }

  /* ====================== Aanmelden ====================== */
  const kindOf = (bytes) => T.markupKind(bytes);
  const asText = (bytes) => {
    const b = bytes;
    if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return utf16(b.subarray(2));
    if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return new TextDecoder('utf-8').decode(b.subarray(3));
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(b);
    } catch (e) {
      return new TextDecoder('windows-1252').decode(b);
    }
  };
  const isZip = (b) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
  const looksBinary = (b) => {
    const n = Math.min(b.length, 2048);
    for (let i = 0; i < n; i++) if (b[i] === 0) return true;
    return false;
  };

  async function readDocFile(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const ole = needOle(bytes);
    if (ole) {
      if (ole.has('WordDocument')) return readDoc(ole);
      if (ole.has('EncryptedPackage')) throw new Error(PASSWORD);
      throw new Error('dit is geen Word-document');
    }
    if (kindOf(bytes) === 'wordml') return readWordXml(asText(bytes));
    if (isZip(bytes)) throw new Error('dit is een nieuw Word-document met een oude naam; geef het de extensie .docx');
    if (looksBinary(bytes)) throw new Error('dit is geen Word-document dat Pillar kan lezen');
    /* Platte tekst met de naam .doc komt voor bij oude programma's. */
    return T.readTxt(asText(bytes), {});
  }

  async function readXlsFile(input, info) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const ole = needOle(bytes);
    if (ole) {
      const wb = ole.stream('Workbook') || ole.stream('Book');
      if (wb) return readWorkbook(wb);
      if (ole.has('EncryptedPackage')) throw new Error(PASSWORD);
      throw new Error('dit is geen Excel-werkmap');
    }
    if (kindOf(bytes) === 'spreadsheetml') return readSheetXml(asText(bytes));
    if (isZip(bytes)) throw new Error('dit is een nieuwe Excel-werkmap met een oude naam; geef het de extensie .xlsx');
    /* Een losse werkmapstroom zonder omhulsel (heel oude Excel-versies en sommige exportprogramma's). */
    if (bytes.length > 8 && bytes[0] === 0x09 && (bytes[1] === 0x08 || bytes[1] === 0x04 || bytes[1] === 0x02)) return readWorkbook(bytes);
    if (looksBinary(bytes)) throw new Error('dit is geen Excel-werkmap die Pillar kan lezen');
    /* Veel programma's bewaren een tabel met tabs of puntkomma's onder de naam .xls. */
    const name = String((info && (info.title || info.name)) || '').replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]+$/i, '');
    return { tables: [{ name: name || 'Blad1', rows: T.readDelimited(asText(bytes)) }] };
  }

  async function readPptFile(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const ole = needOle(bytes);
    if (!ole) throw new Error(isZip(bytes) ? 'dit is een nieuwe presentatie met een oude naam; geef het de extensie .pptx' : 'dit is geen PowerPoint-presentatie');
    if (ole.has('PowerPoint Document')) return readPpt(ole);
    if (ole.has('EncryptedPackage')) throw new Error(PASSWORD);
    throw new Error('dit is geen PowerPoint-presentatie');
  }

  const has = (bytes, ...names) => {
    const ole = oleOf(bytes);
    return !!ole && names.some((n) => ole.has(n));
  };
  const KNOWN = ['WordDocument', 'Workbook', 'Book', 'PowerPoint Document'];

  const FORMATS = [
    {
      id: 'doc', name: 'Word 97-2003-document', group: 'write', open: 'write', binary: true, mime: 'application/msword',
      ext: ['doc', 'dot'],
      sniff: (bytes, ext) => has(bytes, 'WordDocument') || (/^(doc|dot|xml)$/.test(ext) && kindOf(bytes) === 'wordml'),
      read: readDocFile,
    },
    {
      id: 'xls', name: 'Excel 97-2003-werkmap', group: 'sheets', open: 'sheets', binary: true, mime: 'application/vnd.ms-excel',
      ext: ['xls', 'xlt'],
      sniff: (bytes, ext) => has(bytes, 'Workbook', 'Book') || (/^(xls|xlt|xml)$/.test(ext) && kindOf(bytes) === 'spreadsheetml'),
      read: readXlsFile,
    },
    {
      id: 'ppt', name: 'PowerPoint 97-2003-presentatie', group: 'slides', open: 'slides', binary: true, mime: 'application/vnd.ms-powerpoint',
      ext: ['ppt', 'pps', 'pot'],
      sniff: (bytes) => has(bytes, 'PowerPoint Document'),
      read: readPptFile,
    },
    {
      /* Vangnet: elk ander bestand in het oude Office-omhulsel (Publisher, Visio, een beveiligd nieuw document…). */
      id: 'ole', name: 'Oud Office-bestand', group: 'other', open: 'write', binary: true,
      ext: [],
      sniff: (bytes, ext) => {
        if (!OLE.isOle(bytes) || ext === 'msg' || ext === 'mpp') return false;
        const ole = oleOf(bytes);
        return !ole || (!KNOWN.some((n) => ole.has(n)) && !ole.has('__properties_version1.0'));
      },
      read: async (input) => {
        const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
        const ole = needOle(bytes);
        if (ole && (ole.has('EncryptedPackage') || ole.has('EncryptionInfo'))) throw new Error(PASSWORD);
        throw new Error(UNKNOWN);
      },
    },
  ];

  const api = { readDoc, readWorkbook, readPpt, readWordXml, readSheetXml, readDocFile, readXlsFile, readPptFile, dateKind, serialText, formats: FORMATS };
  if (NODE) module.exports = api;
  else root.PillarFmtLegacy = api;
  if (root.Pillar && root.Pillar.formats) FORMATS.forEach((f) => root.Pillar.formats.register(Object.assign({ app: null }, f)));
})(typeof window !== 'undefined' ? window : globalThis);
