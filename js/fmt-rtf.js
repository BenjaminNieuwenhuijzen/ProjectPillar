/* Pillar — RTF lezen en schrijven (Rich Text Format, het uitwisselformaat van Word en WordPad).
   Lezen: tekst in elke codepagina en Unicode, alinea's, koppen, vet/cursief/onderstreept/doorgehaald,
   lettergrootte, kleur, markering, uitlijning, lijsten, tabellen, koppelingen en afbeeldingen (png/jpeg).
   Schrijven: dezelfde set. Werkt met de neutrale vorm, zonder DOM. */
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const X = NODE ? require('./xml.js') : root.PillarXml;
  const Z = NODE ? require('./zip.js') : root.PillarZip;
  const T = NODE ? require('./fmt-text.js') : root.PillarFmtText;
  const I = NODE ? require('./fmt-image.js') : root.PillarFmtImage;
  const { esc, attr, isBlock, hasBlockKids, styleMap, hasClass, cssColor, cssPoints } = T.util;

  /* ====================== Lezen ====================== */
  const CHARSET_CP = { 0: 1252, 1: 1252, 2: 1252, 77: 10000, 128: 932, 129: 949, 134: 936, 136: 950, 161: 1253, 162: 1254, 163: 1258, 177: 1255, 178: 1256, 186: 1257, 204: 1251, 222: 874, 238: 1250 };
  const CP_LABEL = {
    874: 'windows-874', 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 1250: 'windows-1250', 1251: 'windows-1251', 1252: 'windows-1252',
    1253: 'windows-1253', 1254: 'windows-1254', 1255: 'windows-1255', 1256: 'windows-1256', 1257: 'windows-1257', 1258: 'windows-1258',
    10000: 'macintosh', 65001: 'utf-8', 866: 'ibm866',
  };
  const decoders = {};
  function decodeBytes(bytes, cp) {
    const label = CP_LABEL[cp] || 'windows-1252';
    try {
      const d = decoders[label] || (decoders[label] = new TextDecoder(label));
      return d.decode(Uint8Array.from(bytes));
    } catch (e) {
      return String.fromCharCode.apply(null, bytes);
    }
  }

  function latin1(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return s;
  }

  const SYMBOLS = {
    emdash: '\u2014', endash: '\u2013', emspace: '\u2003', enspace: '\u2002', qmspace: '\u2005', bullet: '\u2022',
    lquote: '\u2018', rquote: '\u2019', ldblquote: '\u201c', rdblquote: '\u201d', zwj: '\u200d', zwnj: '\u200c',
  };
  /* Groepen waarvan de inhoud geen documenttekst is. */
  const SKIP = new Set([
    'header', 'headerl', 'headerr', 'headerf', 'footer', 'footerl', 'footerr', 'footerf', 'footnote', 'annotation', 'atnid', 'atnauthor',
    'atntime', 'atnref', 'object', 'objdata', 'nonshppict', 'shp', 'shpinst', 'do', 'xe', 'tc', 'bkmkstart', 'bkmkend', 'generator',
    'datafield', 'template', 'private', 'pgdsctbl', 'listtable', 'listoverridetable', 'revtbl', 'rsidtbl', 'themedata',
    'colorschememapping', 'latentstyles', 'datastore', 'filetbl', 'operator', 'userprops', 'mmathPr', 'falt', 'panose', 'password',
    'ftnsep', 'ftnsepc', 'ftncn', 'aftnsep', 'aftnsepc', 'aftncn', 'xmlnstbl', 'fontemb', 'fontfile', 'keywords', 'comment', 'doccomm',
  ]);

  const newChar = () => ({ b: false, i: false, u: false, s: false, sup: false, sub: false, fs: 24, cf: 0, bg: 0, f: null, hidden: false });
  const newPara = () => ({ align: '', intbl: false, level: -1, li: 0, ls: 0, pn: null, heading: 0, rule: false, marker: null });

  /* Leest RTF en geeft { html, title }. Invoer: bytes of een tekst waarin elk teken één byte is. */
  function readRtf(input) {
    const s = typeof input === 'string' ? input : latin1(input instanceof Uint8Array ? input : new Uint8Array(input));
    if (!/^[\s\u00ef\u00bb\u00bf]*\{\\rtf/.test(s.slice(0, 64))) throw new Error('dit is geen rtf-bestand');
    const len = s.length;
    const fonts = {};
    const colors = [];
    const styles = {};
    let defCp = 1252;
    let title = '';
    let color = null; // de kleur die in de kleurentabel wordt opgebouwd

    const blocks = [];
    let runs = [];
    let para = newPara();
    let table = null;
    let row = null;
    let rowHdr = false;
    let cellParas = [];
    let pend = [];
    let pendCp = 0;

    let st = { dest: 'body', uc: 1, skip: 0, star: false, c: newChar(), field: null, pict: null, sty: null, font: null };
    const stack = [];

    /* ---- tekst opvangen ---- */
    function addRun(t) {
      const c = st.c;
      const font = c.f != null ? fonts[c.f] : null;
      const fmt = {
        b: c.b, i: c.i, u: c.u, s: c.s, sup: c.sup, sub: c.sub, fs: c.fs, cf: c.cf, bg: c.bg, mono: !!(font && font.mono),
        href: st.field ? hrefOf(st.field) : '',
      };
      const key = JSON.stringify(fmt);
      const last = runs[runs.length - 1];
      if (last && last.key === key) last.text += t;
      else runs.push({ key, fmt, text: t });
    }
    function hrefOf(field) {
      if (field.url === undefined) {
        const m = /HYPERLINK\s+(?:\\l\s+)?"([^"]*)"/i.exec(field.inst) || /HYPERLINK\s+(\S+)/i.exec(field.inst);
        field.url = m ? m[1] : '';
      }
      return field.url;
    }
    function text(t) {
      switch (st.dest) {
        case 'body': if (!st.c.hidden) addRun(t); break;
        case 'listtext': case 'pntext': para.marker = (para.marker || '') + t; break;
        case 'fldinst': if (st.field) st.field.inst += t; break;
        case 'infotitle': title += t; break;
        case 'pict': if (st.pict) st.pict.hex.push(t); break;
        case 'stylesheet': if (st.sty) st.sty.name += t; break;
        case 'colortbl':
          for (const ch of t) {
            if (ch !== ';') continue;
            colors.push(color ? '#' + [color.r, color.g, color.b].map((v) => (v || 0).toString(16).padStart(2, '0')).join('') : null);
            color = null;
          }
          break;
        default: break;
      }
    }
    function flushPend() {
      if (!pend.length) return;
      const t = decodeBytes(pend, pendCp);
      pend = [];
      text(t);
    }
    function cpNow() {
      const font = st.c.f != null ? fonts[st.c.f] : null;
      return (font && font.cp) || defCp;
    }
    function byte(b) {
      const cp = cpNow();
      if (pend.length && cp !== pendCp) flushPend();
      pendCp = cp;
      pend.push(b);
    }
    function put(t) {
      flushPend();
      text(t);
    }

    /* ---- alinea's, lijsten en tabellen ---- */
    function takePara() {
      flushPend();
      const marker = para.marker;
      let list = null;
      if (!para.heading && (marker != null || para.pn || para.ls > 0)) {
        const ordered = para.pn ? para.pn.ordered : marker != null && /^\s*(\d+|[a-zA-Z]{1,3}|[ivxlcIVXLC]+)[.)]/.test(marker);
        /* Het niveau staat in \ilvl (Word); WordPad geeft het alleen aan met de inspringing. */
        list = { ordered, level: para.level >= 0 ? para.level : Math.max(0, Math.min(8, Math.round(para.li / 720) - 1)) };
      }
      const p = { t: 'p', runs, align: para.align, list, heading: para.heading, rule: para.rule };
      runs = [];
      para.marker = null;
      return p;
    }
    function closeTable() {
      if (row && row.length) {
        if (!table) table = { t: 'table', rows: [] };
        table.rows.push({ cells: row, hdr: rowHdr });
      }
      row = null;
      if (table) blocks.push(table);
      table = null;
    }
    function endPara() {
      const p = takePara();
      if (para.intbl) {
        cellParas.push(p);
        return;
      }
      closeTable();
      blocks.push(p);
    }
    function endCell() {
      const p = takePara();
      if (p.runs.length || !cellParas.length) cellParas.push(p);
      if (!row) row = [];
      row.push(cellParas);
      cellParas = [];
    }
    function endRow() {
      if (!table) table = { t: 'table', rows: [] };
      if (row) table.rows.push({ cells: row, hdr: rowHdr });
      row = null;
      rowHdr = false;
    }

    function endPict(p) {
      if (!p || !p.type) return;
      const hex = p.hex.join('').replace(/[^0-9a-fA-F]/g, '');
      const bytes = p.bin || new Uint8Array(hex.length >> 1);
      if (!p.bin) for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
      if (!bytes.length) return;
      const nat = I.info(bytes) || {};
      let w = p.wgoal ? Math.round((p.wgoal * (p.sx || 100)) / 100 / 15) : nat.width || p.w;
      let h = p.hgoal ? Math.round((p.hgoal * (p.sy || 100)) / 100 / 15) : nat.height || p.h;
      if (!(w > 0 && h > 0)) w = h = 0;
      if (st.dest === 'body' && !st.c.hidden) {
        flushPend();
        runs.push({ key: 'img' + runs.length, img: { src: 'data:image/' + p.type + ';base64,' + Z.toBase64(bytes), w, h } });
      }
    }

    /* ---- stuurwoorden ---- */
    function word(w, p, has) {
      if (st.star) {
        /* {\*\woord …}: een groep die lezers mogen overslaan als ze het woord niet kennen. */
        st.star = false;
        if (w === 'shppict') return;
        if (w === 'fldinst' && st.dest === 'body') st.dest = 'fldinst';
        else if (w === 'pn' && st.dest === 'body') {
          st.dest = 'pn';
          para.pn = { ordered: false };
        } else st.dest = 'skip';
        return;
      }
      const on = !has || p !== 0;
      switch (st.dest) {
        case 'skip': return;
        case 'fonttbl':
          if (w === 'f') st.font = fonts[p] = fonts[p] || { cp: 0, mono: false };
          else if (w === 'fcharset' && st.font) st.font.cp = CHARSET_CP[p] || 0;
          else if (w === 'cpg' && st.font) st.font.cp = p;
          else if (w === 'fmodern' && st.font) st.font.mono = true;
          else if (SKIP.has(w)) st.dest = 'skip';
          return;
        case 'colortbl':
          if (w === 'red' || w === 'green' || w === 'blue') {
            color = color || {};
            color[w[0]] = Math.max(0, Math.min(255, p));
          }
          return;
        case 'stylesheet':
          if (!st.sty) return;
          if (w === 's') st.sty.num = p;
          else if (w === 'outlinelevel' && p >= 0 && p < 6) st.sty.level = p + 1;
          else if (w === 'u') {
            st.sty.name += String.fromCharCode(p < 0 ? p + 65536 : p);
            st.skip = st.uc;
          }
          return;
        case 'pict': {
          const pic = st.pict;
          if (!pic) return;
          if (w === 'pngblip') pic.type = 'png';
          else if (w === 'jpegblip') pic.type = 'jpeg';
          else if (w === 'picw') pic.w = p;
          else if (w === 'pich') pic.h = p;
          else if (w === 'picwgoal') pic.wgoal = p;
          else if (w === 'pichgoal') pic.hgoal = p;
          else if (w === 'picscalex') pic.sx = p;
          else if (w === 'picscaley') pic.sy = p;
          return;
        }
        case 'pn':
          if (w === 'pnlvlblt') para.pn.ordered = false;
          else if (/^pn(lvlbody|dec|lcltr|ucltr|lcrm|ucrm|ord|ordt|card)$/.test(w)) para.pn.ordered = true;
          return;
        case 'info':
          if (w === 'title') st.dest = 'infotitle';
          return;
        case 'listtext': case 'pntext': case 'fldinst': case 'infotitle':
          if (w === 'u') {
            put(String.fromCharCode(p < 0 ? p + 65536 : p));
            st.skip = st.uc;
          } else if (w === 'f') st.c.f = p;
          return;
        default: break;
      }
      /* Documenttekst. */
      const c = st.c;
      switch (w) {
        case 'par': case 'sect': endPara(); break;
        case 'pard': flushPend(); para = Object.assign(newPara(), { marker: para.marker }); break;
        case 'plain': st.c = Object.assign(newChar(), { hidden: c.hidden }); break;
        case 'b': c.b = on; break;
        case 'i': c.i = on; break;
        case 'ul': case 'uld': case 'uldb': case 'ulw': case 'uldash': case 'ulwave': case 'ulth': c.u = on; break;
        case 'ulnone': c.u = false; break;
        case 'strike': case 'striked': c.s = on; break;
        case 'super': c.sup = on; c.sub = false; break;
        case 'sub': c.sub = on; c.sup = false; break;
        case 'nosupersub': c.sup = c.sub = false; break;
        case 'fs': if (has && p > 0) c.fs = p; break;
        case 'cf': c.cf = has ? p : 0; break;
        case 'highlight': case 'cb': case 'chcbpat': c.bg = has ? p : 0; break;
        case 'f': flushPend(); c.f = p; break;
        case 'v': case 'deleted': c.hidden = on; break;
        case 'ql': para.align = ''; break;
        case 'qc': para.align = 'center'; break;
        case 'qr': para.align = 'right'; break;
        case 'qj': para.align = 'justify'; break;
        case 'intbl': para.intbl = true; break;
        case 'ilvl': para.level = p || 0; break;
        case 'li': para.li = p || 0; break;
        case 'ls': para.ls = p || 0; break;
        case 's': para.heading = styles[p] || para.heading; break;
        case 'outlinelevel': if (has && p >= 0 && p < 6) para.heading = p + 1; break;
        case 'brdrb': para.rule = true; break;
        case 'trowd': rowHdr = false; break;
        case 'trhdr': rowHdr = true; break;
        case 'cell': endCell(); break;
        case 'row': endRow(); break;
        case 'nestcell': put('\n'); break;
        case 'tab': put('\t'); break;
        case 'line': case 'lbr': put('\n'); break;
        case 'u': put(String.fromCharCode(p < 0 ? p + 65536 : p)); st.skip = st.uc; break;
        case 'uc': st.uc = has ? Math.max(0, p) : 1; break;
        case 'ansicpg': if (p > 0) defCp = p; break;
        case 'mac': defCp = 10000; break;
        case 'field': st.field = { inst: '' }; break;
        case 'fonttbl': st.dest = 'fonttbl'; break;
        case 'colortbl': st.dest = 'colortbl'; color = null; break;
        case 'stylesheet': st.dest = 'stylesheet'; break;
        case 'info': st.dest = 'info'; break;
        case 'pict': flushPend(); st.dest = 'pict'; st.pict = { type: '', hex: [], bin: null }; break;
        case 'listtext': st.dest = 'listtext'; para.marker = para.marker || ''; break;
        case 'pntext': st.dest = 'pntext'; para.marker = para.marker || ''; break;
        case 'fldinst': st.dest = 'fldinst'; break;
        default:
          if (Object.prototype.hasOwnProperty.call(SYMBOLS, w)) put(SYMBOLS[w]);
          else if (SKIP.has(w)) st.dest = 'skip';
          break;
      }
    }

    /* ---- de lezer zelf ---- */
    let i = 0;
    while (i < len) {
      const ch = s[i];
      if (ch === '{') {
        flushPend();
        stack.push(st);
        st = Object.assign({}, st, { c: Object.assign({}, st.c), star: false, skip: 0, font: null });
        if (st.dest === 'stylesheet') st.sty = { num: 0, name: '', level: 0 };
        i++;
      } else if (ch === '}') {
        flushPend();
        const closed = st;
        /* Na de laatste accolade is het document af; wat er nog achter staat, hoort er niet bij. */
        st = stack.pop() || closed;
        st.skip = 0;
        const done = !stack.length;
        if (closed.dest === 'pict' && st.dest !== 'pict') endPict(closed.pict);
        if (closed.dest === 'stylesheet' && closed.sty && closed.sty !== st.sty) {
          const m = /(?:heading|kop|titre|berschrift)\s*(\d)/i.exec(closed.sty.name);
          const level = m ? Number(m[1]) : closed.sty.level;
          if (level >= 1 && level <= 6) styles[closed.sty.num] = level;
        }
        i++;
        if (done) break;
      } else if (ch === '\\') {
        const n = s[i + 1];
        if (n === "'") {
          const b = parseInt(s.substr(i + 2, 2), 16);
          i += 4;
          if (st.skip > 0) st.skip--;
          else if (!Number.isNaN(b)) byte(b);
        } else if (n === undefined) {
          i++;
        } else if (/[a-zA-Z]/.test(n)) {
          let j = i + 1;
          while (j < len && /[a-zA-Z]/.test(s[j])) j++;
          const name = s.slice(i + 1, j);
          let k = j;
          if (s[k] === '-') k++;
          while (k < len && s[k] >= '0' && s[k] <= '9') k++;
          const has = k > j && !(k === j + 1 && s[j] === '-');
          const param = has ? parseInt(s.slice(j, k), 10) : 0;
          i = has ? k : j;
          if (s[i] === ' ') i++;
          if (name === 'bin') {
            /* Ruwe bytes: alleen zinvol in een afbeelding. */
            const n2 = Math.max(0, Math.min(param, len - i));
            if (st.dest === 'pict' && st.pict) {
              const bin = new Uint8Array(n2);
              for (let q = 0; q < n2; q++) bin[q] = s.charCodeAt(i + q) & 0xff;
              st.pict.bin = bin;
            }
            i += n2;
          } else if (st.skip > 0 && name !== 'u') st.skip--;
          else {
            if (name !== 'u') flushPend();
            word(name, param, has);
          }
        } else {
          i += 2;
          if (n === '*') st.star = true;
          else if (st.skip > 0) st.skip--;
          else if (n === '~') put('\u00a0');
          else if (n === '_') put('\u2011');
          else if (n === '-' || n === ':' || n === '|') { /* afbreekstreepje en indexcodes: niets zichtbaars */ } else if (n === '\n' || n === '\r') {
            if (st.dest === 'body') endPara();
          } else put(n);
        }
      } else if (ch === '\r' || ch === '\n') {
        i++;
      } else {
        if (st.skip > 0) {
          st.skip--;
          i++;
          continue;
        }
        const code = ch.charCodeAt(0);
        if (code >= 0x80 && code <= 0xff) {
          byte(code);
          i++;
        } else {
          let j = i + 1;
          while (j < len && !/[{}\\\r\n\u0080-\uffff]/.test(s[j])) j++;
          put(s.slice(i, j));
          i = j;
        }
      }
    }
    flushPend();
    if (runs.length) endPara();
    if (cellParas.length) endCell();
    closeTable();

    /* ---- naar HTML ---- */
    const sizes = {};
    const count = (rs) => rs.forEach((r) => {
      if (r.fmt) sizes[r.fmt.fs] = (sizes[r.fmt.fs] || 0) + r.text.length;
    });
    for (const b of blocks) {
      if (b.t === 'p') {
        if (!b.heading) count(b.runs);
      } else b.rows.forEach((r) => r.cells.forEach((c) => c.forEach((p) => count(p.runs))));
    }
    const base = Number(Object.keys(sizes).sort((a, b) => sizes[b] - sizes[a])[0]) || 24;

    function runsHtml(rs, plain) {
      let out = '';
      for (const r of rs) {
        if (r.img) {
          out += '<img src="' + r.img.src + '"' + (r.img.w ? ' width="' + r.img.w + '" height="' + r.img.h + '"' : '') + ' alt="">';
          continue;
        }
        const f = r.fmt;
        let h = esc(r.text).replace(/ {2}/g, ' \u00a0').replace(/\n/g, '<br>');
        if (f.mono) h = '<code>' + h + '</code>';
        if (f.sup) h = '<sup>' + h + '</sup>';
        if (f.sub) h = '<sub>' + h + '</sub>';
        if (f.s) h = '<s>' + h + '</s>';
        if (f.u && !f.href) h = '<u>' + h + '</u>';
        if (f.i) h = '<i>' + h + '</i>';
        if (f.b && !plain) h = '<b>' + h + '</b>';
        const css = [];
        if (!plain && f.fs !== base) css.push('font-size:' + f.fs / 2 + 'pt');
        const fg = f.cf > 0 ? colors[f.cf] : null;
        if (fg && fg !== '#000000' && !f.href && !plain) css.push('color:' + fg);
        const bg = f.bg > 0 ? colors[f.bg] : null;
        if (bg && bg !== '#ffffff') css.push('background-color:' + bg);
        if (css.length) h = '<span style="' + css.join(';') + '">' + h + '</span>';
        if (f.href) h = '<a href="' + attr(f.href) + '">' + h + '</a>';
        out += h;
      }
      return out;
    }
    const isEmpty = (p) => !p.runs.some((r) => r.img || r.text.replace(/[\s\u00a0]/g, ''));
    const isMono = (p) => !isEmpty(p) && p.runs.every((r) => r.fmt && (r.fmt.mono || !r.text.trim()));
    const plainText = (p) => p.runs.map((r) => r.text || '').join('');

    let html = '';
    for (let n = 0; n < blocks.length; n++) {
      const b = blocks[n];
      if (b.t === 'table') {
        html += '<table><tbody>';
        for (const r of b.rows) {
          html += '<tr>';
          for (const cell of r.cells) {
            const tag = r.hdr ? 'th' : 'td';
            const align = cell.length && cell[0].align ? ' style="text-align:' + cell[0].align + '"' : '';
            html += '<' + tag + align + '>' + (cell.filter((p) => !isEmpty(p)).map((p) => runsHtml(p.runs, r.hdr)).join('<br>') || '<br>') + '</' + tag + '>';
          }
          html += '</tr>';
        }
        html += '</tbody></table>';
        continue;
      }
      if (b.list) {
        /* Opeenvolgende lijstalinea's vormen samen één (geneste) lijst. */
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
          html += '<li>' + (runsHtml(it.runs) || '<br>');
          n++;
        }
        while (open.length) html += '</li></' + open.pop() + '>';
        n--;
        continue;
      }
      const style = b.align ? ' style="text-align:' + b.align + '"' : '';
      if (b.heading && !isEmpty(b)) html += '<h' + b.heading + style + '>' + runsHtml(b.runs, true) + '</h' + b.heading + '>';
      else if (b.rule && isEmpty(b)) html += '<hr>';
      else if (isMono(b)) {
        let code = plainText(b);
        while (n + 1 < blocks.length && blocks[n + 1].t === 'p' && !blocks[n + 1].list && isMono(blocks[n + 1])) code += '\n' + plainText(blocks[++n]);
        html += '<pre>' + esc(code) + '</pre>';
      } else html += '<p' + style + '>' + (runsHtml(b.runs) || '<br>') + '</p>';
    }
    const out = { html: html || '<p><br></p>' };
    title = title.replace(/\s+/g, ' ').trim();
    if (title) out.title = title.slice(0, 120);
    return out;
  }

  /* ====================== Schrijven ====================== */
  const HEAD_FS = [0, 40, 32, 28, 24, 22, 22];
  const PAGE_WIDTH = 9026; // A4 met marges van 2,54 cm, in twips (1/20 punt)

  function rtfText(str, pre) {
    const s = pre ? String(str) : String(str).replace(/[ \t\r\n]+/g, ' ');
    let out = '';
    for (let i = 0; i < s.length; i++) {
      const code = s.charCodeAt(i);
      const ch = s[i];
      if (ch === '\\' || ch === '{' || ch === '}') out += '\\' + ch;
      else if (ch === '\n') out += '\\line ';
      else if (ch === '\r') continue;
      else if (ch === '\t') out += '\\tab ';
      else if (code === 0xa0) out += '\\~';
      else if (code < 0x80) out += ch;
      else out += '\\u' + (code > 32767 ? code - 65536 : code) + '?';
    }
    return out;
  }

  function writeRtf(n, info) {
    const title = (info && info.title) || (n && n.title) || '';
    const colors = [];
    const colorIdx = (hex) => {
      let i = colors.indexOf(hex);
      if (i < 0) i = colors.push(hex) - 1;
      return i + 1;
    };
    const LINK = colorIdx('#0563c1');

    function pict(node) {
      const data = Z.parseDataUrl(node.attrs.src);
      if (!data) return '';
      const kind = I.info(data.bytes);
      if (!kind || (kind.ext !== 'png' && kind.ext !== 'jpg')) return '';
      const st = styleMap(node);
      let w = parseFloat(node.attrs.width) || parseFloat(st.width) || kind.width || 0;
      let h = parseFloat(node.attrs.height) || parseFloat(st.height) || 0;
      if (!h && kind.width) h = (w * kind.height) / kind.width;
      if (!(w > 0 && h > 0)) {
        w = 200;
        h = 150;
      }
      if (w > 600) {
        h = (h * 600) / w;
        w = 600;
      }
      let hex = '';
      for (let i = 0; i < data.bytes.length; i++) {
        hex += (data.bytes[i] < 16 ? '0' : '') + data.bytes[i].toString(16);
        if (i % 64 === 63) hex += '\n';
      }
      return '{\\pict\\' + (kind.ext === 'png' ? 'pngblip' : 'jpegblip') + '\\picw' + (kind.width || Math.round(w)) + '\\pich' + (kind.height || Math.round(h)) +
        '\\picwgoal' + Math.round(w * 15) + '\\pichgoal' + Math.round(h * 15) + '\n' + hex + '}';
    }

    function inlineNode(k, pre) {
      const inner = () => inline(k, pre);
      switch (k.name) {
        case 'br': return '\\line ';
        case 'b': case 'strong': return '{\\b ' + inner() + '}';
        case 'i': case 'em': return '{\\i ' + inner() + '}';
        case 'u': case 'ins': return '{\\ul ' + inner() + '}';
        case 's': case 'strike': case 'del': return '{\\strike ' + inner() + '}';
        case 'sup': return '{\\super ' + inner() + '}';
        case 'sub': return '{\\sub ' + inner() + '}';
        case 'code': case 'kbd': case 'tt': case 'samp': return '{\\f2 ' + inner() + '}';
        case 'img': return pict(k);
        case 'a': {
          const href = k.attrs.href;
          if (!href) return inner();
          return '{\\field{\\*\\fldinst{HYPERLINK "' + rtfText(href.replace(/"/g, '%22'), true) + '"}}{\\fldrslt{\\ul\\cf' + LINK + ' ' + inner() + '}}}';
        }
        case 'input': case 'script': case 'style': return '';
        default: {
          const st = styleMap(k);
          let words = '';
          if (/^(bold|[6-9]00)$/.test(st['font-weight'] || '')) words += '\\b';
          if (st['font-style'] === 'italic') words += '\\i';
          const deco = st['text-decoration'] || st['text-decoration-line'] || '';
          if (/underline/.test(deco)) words += '\\ul';
          if (/line-through/.test(deco)) words += '\\strike';
          const pt = cssPoints(st['font-size']);
          if (pt) words += '\\fs' + Math.round(pt * 2);
          const fg = cssColor(st.color || (k.name === 'font' ? k.attrs.color : ''));
          if (fg) words += '\\cf' + colorIdx(fg);
          const bg = cssColor(st['background-color'] || st.background);
          if (bg) words += '\\highlight' + colorIdx(bg);
          if (k.name === 'mark' && !bg) words += '\\highlight' + colorIdx('#ffff00');
          return words ? '{' + words + ' ' + inner() + '}' : inner();
        }
      }
    }
    function inline(node, pre) {
      let out = '';
      for (const k of node.kids) {
        if (typeof k === 'string') out += rtfText(k, pre);
        else if (isBlock(k) && (k.name === 'ul' || k.name === 'ol' || k.name === 'table')) continue;
        else if (isBlock(k)) out += (out && !/\\line $/.test(out) ? '\\line ' : '') + inline(k, pre);
        else out += inlineNode(k, pre);
      }
      return out;
    }
    const trim = (t) => t.replace(/^ +/, '').replace(/ +$/, '').replace(/(\\line )+$/, '');
    const alignOf = (node) => {
      const a = styleMap(node)['text-align'] || node.attrs.align || '';
      return a === 'center' ? '\\qc' : a === 'right' ? '\\qr' : a === 'justify' ? '\\qj' : '';
    };

    function list(node, level, ctx) {
      let out = '';
      const ordered = node.name === 'ol';
      const todo = hasClass(node, 'todo');
      let num = Number(node.attrs.start) || 1;
      for (const k of node.kids) {
        if (typeof k === 'string') continue;
        if (k.name === 'ul' || k.name === 'ol') {
          out += list(k, level + 1, ctx);
          continue;
        }
        if (k.name !== 'li') continue;
        const marker = ordered
          ? '{\\pntext\\f0 ' + num + '.\\tab}{\\*\\pn\\pnlvlbody\\pnf0\\pnindent0\\pnstart' + num++ + '\\pndec{\\pntxta.}}'
          : "{\\pntext\\f1\\'B7\\tab}{\\*\\pn\\pnlvlblt\\pnf1\\pnindent0{\\pntxtb\\'B7}}";
        let body = trim(inline(k, false));
        if (todo) body = (k.attrs['data-done'] != null ? '\\u9745?' : '\\u9744?') + ' ' + body;
        out += '\\pard' + marker + '\\fi-360\\li' + 720 * (level + 1) + (ctx.quote ? '\\ri720' : '') + '\\sa60 ' + body + '\\par\n';
        for (const sub of k.kids) if (typeof sub !== 'string' && (sub.name === 'ul' || sub.name === 'ol')) out += list(sub, level + 1, ctx);
      }
      return out;
    }

    function table(node) {
      const rows = node.findAll('tr').map((tr) => tr.children().filter((c) => c.name === 'td' || c.name === 'th'));
      const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
      if (!width) return '';
      let out = '';
      for (const r of rows) {
        out += '\\trowd\\trgaph108\\trleft-108' + (r.length && r.every((c) => c.name === 'th') ? '\\trhdr' : '');
        for (let c = 0; c < width; c++) {
          out += '\\clbrdrt\\brdrs\\brdrw10\\clbrdrl\\brdrs\\brdrw10\\clbrdrb\\brdrs\\brdrw10\\clbrdrr\\brdrs\\brdrw10\\cellx' + (Math.round((PAGE_WIDTH * (c + 1)) / width) - 108);
        }
        out += '\n';
        for (let c = 0; c < width; c++) {
          const cell = r[c];
          const body = cell ? trim(inline(cell, false)) : '';
          out += '\\pard\\intbl' + (cell ? alignOf(cell) : '') + ' ' + (cell && cell.name === 'th' && body ? '{\\b ' + body + '}' : body) + '\\cell\n';
        }
        out += '\\row\n';
      }
      return out;
    }

    function blocks(node, ctx) {
      let out = '';
      let buf = '';
      const quote = ctx.quote ? '\\li720\\ri720' : '';
      const para = (body, props) => '\\pard' + (props || '') + quote + '\\sa160 ' + (ctx.quote && body ? '{\\i ' + body + '}' : body) + '\\par\n';
      const flush = () => {
        const t = trim(buf);
        buf = '';
        if (t) out += para(t, '');
      };
      for (const k of node.kids) {
        if (typeof k === 'string') {
          buf += rtfText(k, false);
          continue;
        }
        const name = k.name;
        if (/^h[1-6]$/.test(name)) {
          flush();
          const lv = Number(name[1]);
          const t = trim(inline(k, false));
          if (t) out += '\\pard\\s' + lv + '\\outlinelevel' + (lv - 1) + '\\keepn\\sb240\\sa120' + alignOf(k) + ' {\\b\\fs' + HEAD_FS[lv] + ' ' + t + '}\\par\n';
        } else if (name === 'pre') {
          flush();
          out += '\\pard\\sa160 {\\f2\\fs20 ' + rtfText(k.text().replace(/\n$/, ''), true) + '}\\par\n';
        } else if (name === 'hr') {
          flush();
          out += '\\pard\\brdrb\\brdrs\\brdrw10\\brsp20\\sa160 \\par\n';
        } else if (name === 'ul' || name === 'ol') {
          flush();
          out += list(k, 0, ctx);
        } else if (name === 'table') {
          flush();
          out += table(k);
        } else if (name === 'blockquote') {
          flush();
          if (hasBlockKids(k)) out += blocks(k, Object.assign({}, ctx, { quote: true }));
          else {
            const t = trim(inline(k, false));
            if (t) out += '\\pard\\li720\\ri720\\sa160 {\\i ' + t + '}\\par\n';
          }
        } else if (isBlock(k)) {
          flush();
          if (hasBlockKids(k)) out += blocks(k, ctx);
          else out += para(trim(inline(k, false)), alignOf(k));
        } else buf += inlineNode(k, false);
      }
      flush();
      return out;
    }

    const body = blocks(X.parseHtml(String((n && n.html) || '')), { quote: false });
    const rgb = (hex) => '\\red' + parseInt(hex.slice(1, 3), 16) + '\\green' + parseInt(hex.slice(3, 5), 16) + '\\blue' + parseInt(hex.slice(5, 7), 16) + ';';
    return '{\\rtf1\\ansi\\ansicpg1252\\deff0\\deflang1043' +
      '{\\fonttbl{\\f0\\fswiss\\fcharset0 Arial;}{\\f1\\fnil\\fcharset2 Symbol;}{\\f2\\fmodern\\fcharset0 Courier New;}}\n' +
      '{\\colortbl ;' + colors.map(rgb).join('') + '}\n' +
      '{\\stylesheet{\\s0 Normal;}' + [1, 2, 3, 4, 5, 6].map((l) => '{\\s' + l + '\\outlinelevel' + (l - 1) + ' heading ' + l + ';}').join('') + '}\n' +
      (title ? '{\\info{\\title ' + rtfText(title, false) + '}}\n' : '') +
      '\\paperw11906\\paperh16838\\margl1440\\margr1440\\margt1440\\margb1440\\viewkind4\\uc1\\f0\\fs22\n' +
      (body || '\\pard\\par\n') + '}\n';
  }

  const FORMATS = [{
    id: 'rtf', name: 'Opgemaakte tekst (RTF)', group: 'write', open: 'write', binary: true, mime: 'application/rtf',
    ext: ['rtf'],
    sniff: (bytes) => bytes.length > 5 && bytes[0] === 0x7b && bytes[1] === 0x5c && bytes[2] === 0x72 && bytes[3] === 0x74 && bytes[4] === 0x66,
    read: async (bytes) => readRtf(bytes),
    write: async (n, info) => writeRtf(n, info),
  }];

  const api = { readRtf, writeRtf, rtfText, formats: FORMATS };
  if (NODE) module.exports = api;
  else root.PillarFmtRtf = api;
  if (root.Pillar && root.Pillar.formats) FORMATS.forEach((f) => root.Pillar.formats.register(Object.assign({ app: null }, f)));
})(typeof window !== 'undefined' ? window : globalThis);
