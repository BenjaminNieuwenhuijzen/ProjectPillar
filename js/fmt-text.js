/* Pillar — tekstformaten: platte tekst, webpagina, CSV/TSV, JSON en XML.
   Alle omzetters hier werken met de neutrale vorm { title, html, tables } (zie neutral.js) en hebben
   geen DOM nodig, zodat ze ook buiten de browser te testen zijn. Markdown en RTF staan in eigen bestanden
   (fmt-md.js, fmt-rtf.js) en gebruiken de hulpjes van dit bestand. */
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const X = NODE ? require('./xml.js') : root.PillarXml;

  /* ---------- Hulpjes voor alle tekstformaten ---------- */
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const attr = (s) => esc(s).replace(/"/g, '&quot;');

  const BLOCK = /^(p|div|h[1-6]|ul|ol|li|table|thead|tbody|tfoot|tr|td|th|blockquote|pre|hr|section|article|header|footer|figure|figcaption|dl|dt|dd|caption|main|nav|aside|address|center)$/;
  const isBlock = (n) => typeof n !== 'string' && BLOCK.test(n.name);
  const hasBlockKids = (n) => n.kids.some(isBlock);

  /* style="a: b; c: d" → { a: 'b', c: 'd' } */
  function styleMap(node) {
    const out = {};
    const s = node.attrs && node.attrs.style;
    if (!s) return out;
    for (const part of s.split(';')) {
      const i = part.indexOf(':');
      if (i > 0) out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
    }
    return out;
  }

  const hasClass = (node, name) => (' ' + ((node.attrs && node.attrs.class) || '') + ' ').includes(' ' + name + ' ');

  /* Kleur uit CSS (#rgb, #rrggbb, rgb(r, g, b), een paar namen) → '#rrggbb', of null. */
  const NAMED = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', gray: '#808080', grey: '#808080', orange: '#ffa500', purple: '#800080' };
  function cssColor(v) {
    const s = String(v || '').trim().toLowerCase();
    let m = /^#([0-9a-f]{3})$/.exec(s);
    if (m) return '#' + m[1].split('').map((c) => c + c).join('');
    m = /^#([0-9a-f]{6})/.exec(s);
    if (m) return '#' + m[1];
    m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(s);
    if (m) return '#' + [m[1], m[2], m[3]].map((x) => Math.min(255, Number(x)).toString(16).padStart(2, '0')).join('');
    return NAMED[s] || null;
  }

  /* Lettergrootte uit CSS → punten, of null. */
  function cssPoints(v) {
    const m = /^([\d.]+)\s*(pt|px|em|rem|%)?$/.exec(String(v || '').trim().toLowerCase());
    if (!m) return null;
    const n = Number(m[1]);
    if (!Number.isFinite(n) || n <= 0) return null;
    switch (m[2]) {
      case 'px': return Math.round(n * 7.5) / 10;
      case 'em': case 'rem': return Math.round(n * 110) / 10;
      case '%': return Math.round(n * 1.1) / 10;
      default: return n;
    }
  }

  const extOf = (name) => {
    const m = /\.([a-z0-9]+)$/i.exec(String(name || ''));
    return m ? m[1].toLowerCase() : '';
  };

  /* Het begin van een bestand als tekst (zonder BOM en zonder de nullen van UTF-16), om de soort te herkennen. */
  function headOf(bytes, max) {
    if (typeof bytes === 'string') return bytes.slice(0, max || 4096);
    let s = '';
    const n = Math.min(bytes.length, max || 4096);
    for (let i = 0; i < n; i++) if (bytes[i] !== 0) s += String.fromCharCode(bytes[i]);
    return s.replace(/^(\u00ef\u00bb\u00bf|\u00ff\u00fe|\u00fe\u00ff)/, '');
  }

  /* Wat voor opmaaktaal is dit? 'html', 'spreadsheetml', 'wordml', 'msproject', 'xml' of null. */
  function markupKind(bytes) {
    const head = headOf(bytes).replace(/^\s+/, '');
    if (head[0] !== '<') return null;
    if (/<Project\b/.test(head) && /schemas\.microsoft\.com\/project/.test(head)) return 'msproject';
    if (/urn:schemas-microsoft-com:office:spreadsheet/.test(head) && /<(\w+:)?Workbook\b/.test(head)) return 'spreadsheetml';
    if (/<w:wordDocument\b/.test(head) || /schemas\.microsoft\.com\/office\/word\/2003\/wordml/.test(head)) return 'wordml';
    if (/^<!doctype\s+html/i.test(head) || /<html[\s>]/i.test(head) || /<(body|head|table|div|p|meta)[\s>]/i.test(head)) return 'html';
    return 'xml';
  }

  /* ---------- Platte tekst ---------- */
  const CODE_EXT = /^(log|ini|cfg|conf|yaml|yml|toml|env|bat|cmd|ps1|sh|py|js|ts|css|sql|c|h|cpp|java|cs|go|rs|php|rb)$/;

  /* Regel tekst → HTML; inspringing aan het begin blijft staan als harde spaties. */
  function lineHtml(line) {
    const m = /^[ \t]+/.exec(line);
    if (!m) return esc(line);
    return m[0].replace(/\t/g, '    ').replace(/ /g, '\u00a0') + esc(line.slice(m[0].length));
  }

  /* Alinea's zijn gescheiden door een lege regel; regels binnen een alinea worden <br>.
     Code en instellingenbestanden blijven letterlijk staan in één codeblok. */
  function readTxt(text, info) {
    const src = String(text == null ? '' : text).replace(/\r\n?/g, '\n').replace(/\u0000/g, '');
    if (info && CODE_EXT.test(extOf(info.name))) return { html: '<pre>' + esc(src.replace(/\n+$/, '')) + '</pre>' };
    const body = src.replace(/^\n+|\s+$/g, '');
    if (!body) return { html: '<p><br></p>' };
    let html = '';
    for (const part of body.split(/(\n{2,})/)) {
      if (part[0] === '\n') html += '<p><br></p>'.repeat(Math.floor((part.length - 2) / 2));
      else html += '<p>' + part.split('\n').map(lineHtml).join('<br>') + '</p>';
    }
    return { html };
  }

  /* HTML → platte tekst. Blokken (alinea's, koppen, lijsten, tabellen) worden gescheiden door een lege regel;
     lijstitems en tabelrijen staan elk op een eigen regel, tabelcellen gescheiden door een tab. */
  function htmlToText(html) {
    const out = [];
    let buf = '';
    const tidy = (s) => s.replace(/[ \t]*\n[ \t]*/g, '\n').replace(/^[ \t]+|[ \t]+$/g, '').replace(/^\n+|\n+$/g, '');
    const flush = () => {
      const t = tidy(buf);
      buf = '';
      if (t) out.push(t);
      return !!t;
    };
    const inline = (node, pre) => {
      let s = '';
      for (const k of node.kids) {
        if (typeof k === 'string') s += pre ? k : k.replace(/[ \t\r\n]+/g, ' ');
        else if (k.name === 'br') s += '\n';
        else if (k.name === 'img') s += k.attrs.alt ? '[' + k.attrs.alt + ']' : '';
        else s += inline(k, pre);
      }
      return s;
    };
    const list = (node, depth) => {
      const lines = [];
      let n = Number(node.attrs.start) || 1;
      const push = (li) => {
        const own = { kids: li.kids.filter((k) => typeof k === 'string' || (k.name !== 'ul' && k.name !== 'ol')) };
        let mark = node.name === 'ol' ? n++ + '. ' : '• ';
        if (hasClass(node, 'todo')) mark = li.attrs['data-done'] != null ? '[x] ' : '[ ] ';
        lines.push('  '.repeat(depth) + mark + tidy(inline(own)).replace(/\n+/g, ' '));
        for (const k of li.kids) if (typeof k !== 'string' && (k.name === 'ul' || k.name === 'ol')) lines.push(list(k, depth + 1));
      };
      for (const k of node.kids) {
        if (typeof k === 'string') continue;
        if (k.name === 'li') push(k);
        else if (k.name === 'ul' || k.name === 'ol') lines.push(list(k, depth + 1));
      }
      return lines.filter(Boolean).join('\n');
    };
    const walk = (node) => {
      for (const k of node.kids) {
        if (typeof k === 'string') buf += k.replace(/[ \t\r\n]+/g, ' ');
        else if (k.name === 'br') buf += '\n';
        else if (k.name === 'img') buf += k.attrs.alt ? '[' + k.attrs.alt + ']' : '';
        else if (k.name === 'hr') {
          flush();
          out.push('----------');
        } else if (k.name === 'pre') {
          flush();
          out.push(inline(k, true).replace(/\n+$/, ''));
        } else if (k.name === 'ul' || k.name === 'ol') {
          flush();
          const t = list(k, 0);
          if (t) out.push(t);
        } else if (k.name === 'table') {
          flush();
          const rows = k.findAll('tr').map((tr) => tr.children().filter((c) => c.name === 'td' || c.name === 'th')
            .map((c) => tidy(inline(c)).replace(/\s*\n\s*/g, ' ')).join('\t'));
          if (rows.length) out.push(rows.join('\n'));
        } else if (isBlock(k)) {
          flush();
          const before = out.length;
          walk(k);
          const any = flush() || out.length > before;
          /* Een lege alinea is een bewuste witregel. */
          if (!any && (k.name === 'p' || k.name === 'div')) out.push('');
        } else walk(k);
      }
    };
    walk(X.parseHtml(String(html == null ? '' : html)));
    flush();
    return out.join('\n\n').replace(/\u00a0/g, ' ');
  }

  const writeTxt = (n) => htmlToText(n && n.html) + '\n';

  /* ---------- Webpagina ---------- */
  function readHtml(text) {
    let s = String(text == null ? '' : text);
    const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(s);
    s = s.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|head|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, '');
    const body = /<body\b[^>]*>([\s\S]*?)(?:<\/body\s*>|$)/i.exec(s);
    if (body) s = body[1];
    s = s.replace(/<\?xml[\s\S]*?\?>/gi, '').replace(/<!doctype[^>]*>/gi, '').replace(/<\/?(html|body)\b[^>]*>/gi, '')
      /* Word schrijft eigen elementen als <o:p> in zijn HTML; die horen niet bij de inhoud. */
      .replace(/<\/?[a-z][\w-]*:[^>]*>/gi, '');
    const out = { html: s.trim() || '<p><br></p>' };
    const title = t ? X.decode(t[1].replace(/\s+/g, ' ').trim()) : '';
    if (title) out.title = title.slice(0, 120);
    return out;
  }

  const PAGE_CSS =
    'body{font-family:Arial,Helvetica,sans-serif;font-size:11pt;line-height:1.5;color:#111;max-width:16cm;margin:2.5cm auto;padding:0 1cm}' +
    'p{margin:0 0 8pt}h1{font-size:26pt;margin:0 0 10pt}h2{font-size:18pt;margin:16pt 0 6pt}h3{font-size:14pt;margin:14pt 0 4pt}h4,h5,h6{font-size:12pt;margin:12pt 0 4pt;color:#444}' +
    'blockquote{margin:8pt 0;padding-left:14pt;border-left:3px solid #c9c5ba;color:#444;font-style:italic}' +
    'pre{padding:10pt 12pt;background:#f4f2ed;font:10pt "Courier New",monospace;white-space:pre-wrap}code{font-family:"Courier New",monospace}' +
    'table{border-collapse:collapse;width:100%;margin:0 0 8pt}td,th{border:1px solid #9a968c;padding:4pt 6pt;vertical-align:top}th{background:#f4f2ed;text-align:left}' +
    'img{max-width:100%}hr{border:0;border-top:1px solid #b9b5aa;margin:14pt 0}a{color:#2b5fc7}' +
    'ul.todo{list-style:none;padding-left:1.4em}ul.todo>li::before{content:"\\2610";display:inline-block;width:1.4em;margin-left:-1.4em}' +
    'ul.todo>li[data-done]::before{content:"\\2611"}ul.todo>li[data-done]{color:#777;text-decoration:line-through}';

  function writeHtml(n, info) {
    const title = (info && info.title) || (n && n.title) || 'Naamloos';
    return '<!doctype html>\n<html lang="nl">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' +
      esc(title) + '</title>\n<style>' + PAGE_CSS + '</style>\n</head>\n<body>\n' + ((n && n.html) || '') + '\n</body>\n</html>\n';
  }

  /* ---------- CSV en TSV ---------- */
  /* Kiest het scheidingsteken dat buiten aanhalingstekens het vaakst en het regelmatigst voorkomt. */
  function detectDelimiter(text) {
    const lines = [];
    let cur = '';
    let quoted = false;
    for (let i = 0; i < text.length && lines.length < 20; i++) {
      const c = text[i];
      if (c === '"') quoted = !quoted;
      if (c === '\n' && !quoted) {
        if (cur.trim()) lines.push(cur);
        cur = '';
      } else cur += c;
    }
    if (cur.trim() && lines.length < 20) lines.push(cur);
    let best = ';';
    let bestScore = 0;
    for (const d of [';', ',', '\t', '|']) {
      const counts = lines.map((l) => {
        let n = 0;
        let q = false;
        for (const c of l) {
          if (c === '"') q = !q;
          else if (c === d && !q) n++;
        }
        return n;
      });
      const total = counts.reduce((a, b) => a + b, 0);
      if (!total) continue;
      const same = counts.filter((c) => c === counts[0] && c > 0).length;
      /* Regelmaat weegt zwaarder dan aantal: in "1,5;2,5" is de puntkomma het scheidingsteken. */
      const score = (same / counts.length) * 1000 + total / (counts.length || 1) + (d === ';' || d === '\t' ? 0.5 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = d;
      }
    }
    return best;
  }

  /* Tekst uit een cel → getal, boolean of tekst. Met een komma als scheidingsteken gelden Engelse getallen
     (1,234.56), anders Nederlandse (1.234,56). Voorloopnullen en lange cijferreeksen blijven tekst. */
  function cellValue(raw, english) {
    const t = String(raw == null ? '' : raw).replace(/\u00a0/g, ' ').trim();
    if (t === '') return null;
    if (/^-?\d+$/.test(t)) return (/^-?0\d/.test(t) || t.replace('-', '').length > 15) ? t : Number(t);
    if (english) {
      if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) return Number(t.replace(/,/g, ''));
      if (/^-?\d*\.\d+$/.test(t)) return Number(t);
    } else {
      if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
      if (/^-?\d*,\d+$/.test(t)) return Number(t.replace(',', '.'));
      if (/^-?\d+\.\d+$/.test(t)) return Number(t);
    }
    if (/^-?\d+(\.\d+)?e[+-]?\d+$/i.test(t)) return Number(t);
    const u = t.toUpperCase();
    if (u === 'WAAR' || u === 'TRUE') return true;
    if (u === 'ONWAAR' || u === 'FALSE') return false;
    return String(raw).replace(/\u00a0/g, ' ');
  }

  /* Leest gescheiden tekst naar rijen met ruwe teksten. */
  function parseDelimited(text, delim) {
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    let wasQuoted = false;
    const s = String(text).replace(/\r\n?/g, '\n');
    const endCell = () => {
      row.push(wasQuoted ? { q: cell } : cell);
      cell = '';
      wasQuoted = false;
    };
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (quoted) {
        if (c === '"') {
          if (s[i + 1] === '"') {
            cell += '"';
            i++;
          } else quoted = false;
        } else cell += c;
      } else if (c === '"' && cell.trim() === '') {
        quoted = true;
        wasQuoted = true;
        cell = '';
      } else if (c === delim) endCell();
      else if (c === '\n') {
        endCell();
        rows.push(row);
        row = [];
      } else cell += c;
    }
    if (cell !== '' || wasQuoted || row.length) {
      endCell();
      rows.push(row);
    }
    return rows;
  }

  function readDelimited(text, delim) {
    const src = String(text == null ? '' : text).replace(/^\ufeff/, '');
    /* Excel zet soms "sep=;" op de eerste regel om het scheidingsteken vast te leggen. */
    const sep = /^sep=(.)\r?\n/i.exec(src);
    const body = sep ? src.slice(sep[0].length) : src;
    const d = delim || (sep ? sep[1] : detectDelimiter(body));
    const rows = parseDelimited(body, d).map((r) => r.map((c) => cellValue(typeof c === 'object' ? c.q : c, d === ',')));
    for (const r of rows) while (r.length && r[r.length - 1] == null) r.pop();
    while (rows.length && !rows[rows.length - 1].length) rows.pop();
    return rows;
  }

  const readCsv = (text, info) => ({ tables: [{ name: tableName(info), rows: readDelimited(text) }] });
  const readTsv = (text, info) => ({ tables: [{ name: tableName(info), rows: readDelimited(text, '\t') }] });
  function tableName(info) {
    const base = String((info && (info.title || info.name)) || '').replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]+$/i, '');
    return (base || 'Tabel').slice(0, 60);
  }

  function cellText(v) {
    if (v == null) return '';
    if (v === true) return 'WAAR';
    if (v === false) return 'ONWAAR';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v).replace('.', ',') : '';
    return String(v);
  }

  /* De tabellen van een document. Zijn ze niet meegegeven, dan komen ze uit de tekst: elke <table> wordt een
     tabel, en een document zonder tabellen wordt één kolom met een regel per alinea. */
  function tablesOf(n) {
    const given = ((n && n.tables) || []).filter((t) => t && t.rows);
    if (given.length || !n || !n.html) return given;
    const doc = X.parseHtml(String(n.html));
    const tableOf = (node) => {
      let up = node.parent;
      while (up && up.name !== 'table') up = up.parent;
      return up || null;
    };
    const out = doc.findAll('table').filter((t) => !tableOf(t)).map((t, i) => ({
      name: 'Tabel ' + (i + 1),
      rows: t.findAll('tr').filter((tr) => tableOf(tr) === t).map((tr) => tr.children().filter((c) => c.name === 'td' || c.name === 'th').map((c) => cellValue(c.text().replace(/\s+/g, ' ').trim()))),
    }));
    if (out.length) return out;
    const lines = htmlToText(n.html).split('\n').filter((l) => l.trim());
    return lines.length ? [{ name: 'Tekst', header: false, rows: lines.map((l) => l.split('\t').map((c) => cellValue(c))) }] : [];
  }

  /* Eén tabel: alleen die tabel. Meerdere tabellen: allemaal onder elkaar, elk met de naam op een eigen regel
     erboven en een lege regel ertussen, zodat er niets verloren gaat. */
  function writeDelimited(n, delim) {
    const tables = tablesOf(n);
    const quote = (v) => {
      const t = cellText(v);
      return t.includes(delim) || /["\n\r]/.test(t) || /^\s|\s$/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    };
    const parts = [];
    for (const t of tables) {
      const lines = [];
      if (tables.length > 1) lines.push(quote(t.name || 'Tabel'));
      for (const r of t.rows) lines.push(r.map(quote).join(delim));
      parts.push(lines.join('\r\n'));
    }
    return parts.join('\r\n\r\n') + '\r\n';
  }
  const writeCsv = (n) => '\ufeff' + writeDelimited(n, ';');
  const writeTsv = (n) => writeDelimited(n, '\t');

  /* ---------- JSON ---------- */
  const isRecord = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
  const jsonCell = (v) => (v == null ? null : typeof v === 'object' ? JSON.stringify(v) : v);

  function jsonTable(name, arr) {
    if (!Array.isArray(arr) || !arr.length) return null;
    if (arr.every(isRecord)) {
      const keys = [];
      for (const o of arr) for (const k of Object.keys(o)) if (!keys.includes(k)) keys.push(k);
      if (!keys.length) return null;
      return { name, rows: [keys, ...arr.map((o) => keys.map((k) => jsonCell(o[k])))] };
    }
    if (arr.every(Array.isArray)) return { name, header: false, rows: arr.map((r) => r.map(jsonCell)) };
    return null;
  }

  /* Een lijst van objecten of van rijen wordt een tabel; een object met zulke lijsten wordt een tabel per lijst.
     Al het andere (en JSON met een fout erin) wordt leesbare tekst in een codeblok. */
  function readJson(text, info) {
    const src = String(text == null ? '' : text).replace(/^\ufeff/, '');
    let value;
    try {
      value = JSON.parse(src);
    } catch (e) {
      return { html: '<pre>' + esc(src.replace(/\s+$/, '')) + '</pre>', open: 'write' };
    }
    const tables = [];
    const top = jsonTable(tableName(info), value);
    if (top) tables.push(top);
    else if (isRecord(value)) {
      for (const k of Object.keys(value)) {
        const t = jsonTable(k.slice(0, 60), value[k]);
        if (t) tables.push(t);
      }
    }
    if (tables.length) return { tables, open: 'sheets' };
    return { html: '<pre>' + esc(JSON.stringify(value, null, 2)) + '</pre>', open: 'write' };
  }

  /* Eén tabel → een lijst van objecten (eerste rij = sleutels); meerdere tabellen → een object per tabelnaam. */
  function writeJson(n) {
    const tables = tablesOf(n);
    const conv = (t) => {
      if (t.header === false) return t.rows;
      const [head, ...rest] = t.rows;
      if (!head) return [];
      const seen = {};
      const keys = head.map((h, i) => {
        let k = cellText(h).trim() || 'kolom ' + (i + 1);
        if (seen[k]) k += ' ' + ++seen[k];
        else seen[k] = 1;
        return k;
      });
      return rest.map((r) => {
        const o = {};
        keys.forEach((k, i) => {
          o[k] = r[i] === undefined ? null : r[i];
        });
        return o;
      });
    };
    let value;
    if (tables.length === 1) value = conv(tables[0]);
    else {
      value = {};
      tables.forEach((t, i) => {
        let name = t.name || 'Tabel ' + (i + 1);
        while (Object.prototype.hasOwnProperty.call(value, name)) name += ' ';
        value[name] = conv(t);
      });
    }
    return JSON.stringify(value, null, 2) + '\n';
  }

  /* ---------- XML (algemeen) ---------- */
  const readXml = (text) => ({ html: '<pre>' + esc(String(text == null ? '' : text).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').replace(/\s+$/, '')) + '</pre>' });

  const OFFICE_EXT = /^(doc|dot|xls|xlt|ppt|pps|pot)$/;

  const FORMATS = [
    {
      id: 'txt', name: 'Platte tekst', group: 'text', open: 'write', mime: 'text/plain;charset=utf-8',
      ext: ['txt', 'text', 'log', 'ini', 'cfg', 'conf', 'yaml', 'yml', 'toml', 'env', 'bat', 'cmd', 'ps1', 'sh', 'py', 'js', 'ts', 'css', 'sql', 'c', 'h', 'cpp', 'java', 'cs', 'go', 'rs', 'php', 'rb'],
      read: async (text, info) => readTxt(text, info),
      write: async (n) => writeTxt(n),
    },
    {
      id: 'html', name: 'Webpagina', group: 'text', open: 'write', mime: 'text/html;charset=utf-8',
      ext: ['html', 'htm', 'xhtml'],
      /* Een .doc of .xls waarvan de inhoud HTML is (zo schrijft ook Pillar zijn ".doc") hoort hier. */
      sniff: (bytes, ext) => OFFICE_EXT.test(ext) && markupKind(bytes) === 'html',
      read: async (text, info) => {
        const out = readHtml(text);
        /* Een ".xls" met HTML erin is een tabel uit een webprogramma: die hoort in Sheets. */
        const e = extOf(info && info.name);
        if (e === 'xls' || e === 'xlt') out.open = 'sheets';
        else if (e === 'ppt' || e === 'pps' || e === 'pot') out.open = 'slides';
        return out;
      },
      write: async (n, info) => writeHtml(n, info),
    },
    {
      id: 'csv', name: 'CSV-bestand (puntkomma)', group: 'data', open: 'sheets', mime: 'text/csv;charset=utf-8',
      ext: ['csv'],
      read: async (text, info) => readCsv(text, info),
      write: async (n) => writeCsv(n),
    },
    {
      id: 'tsv', name: 'Tekst met tabs', group: 'data', open: 'sheets', mime: 'text/tab-separated-values;charset=utf-8',
      ext: ['tsv', 'tab'],
      read: async (text, info) => readTsv(text, info),
      write: async (n) => writeTsv(n),
    },
    {
      id: 'json', name: 'JSON-gegevens', group: 'data', open: 'sheets', mime: 'application/json',
      ext: ['json'],
      read: async (text, info) => readJson(text, info),
      write: async (n) => writeJson(n),
    },
    {
      id: 'xml', name: 'XML-bestand', group: 'data', open: 'write',
      ext: ['xml'],
      /* Alleen gewone XML: Microsoft Project, Excel 2003 en Word 2003 hebben eigen omzetters. */
      sniff: (bytes, ext) => ext === 'xml' && !/^(msproject|spreadsheetml|wordml)$/.test(markupKind(bytes) || ''),
      read: async (text) => readXml(text),
    },
  ];

  const api = {
    readTxt, writeTxt, htmlToText, readHtml, writeHtml, readCsv, readTsv, readDelimited, parseDelimited, detectDelimiter,
    writeCsv, writeTsv, writeDelimited, readJson, writeJson, readXml, cellValue, cellText, markupKind, headOf, formats: FORMATS,
    util: { esc, attr, isBlock, hasBlockKids, styleMap, hasClass, cssColor, cssPoints, extOf },
  };
  if (NODE) module.exports = api;
  else root.PillarFmtText = api;
  if (root.Pillar && root.Pillar.formats) FORMATS.forEach((f) => root.Pillar.formats.register(Object.assign({ app: null, binary: false }, f)));
})(typeof window !== 'undefined' ? window : globalThis);
