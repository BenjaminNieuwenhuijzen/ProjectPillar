/* Pillar — Markdown lezen en schrijven.
   Lezen: Markdown → eenvoudige HTML (koppen, nadruk, code, lijsten, afvinklijsten, citaten, koppelingen,
   afbeeldingen, tabellen). Schrijven: dezelfde HTML → Markdown. Werkt met de neutrale vorm, zonder DOM. */
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const X = NODE ? require('./xml.js') : root.PillarXml;
  const T = NODE ? require('./fmt-text.js') : root.PillarFmtText;
  const { esc, attr, isBlock, hasBlockKids, styleMap, hasClass } = T.util;

  /* ====================== Lezen ====================== */
  const RE_FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^`]*)$/;
  const RE_ATX = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
  const RE_HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
  const RE_QUOTE = /^ {0,3}>/;
  const RE_ITEM = /^( *)([-*+]|\d{1,9}[.)])(?: +(.*)|)$/;
  const RE_TABLE_SEP = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
  const SAFE_TAG = /^<\/?(br|b|i|u|s|em|strong|sub|sup|kbd|mark|del|ins|code)\s*\/?>$/i;

  const safeUrl = (url) => (/^\s*(javascript|vbscript|data:(?!image\/))/i.test(url) ? '' : url);

  /* Opmaak binnen een regel. stash bewaart stukken die al HTML zijn, zodat latere stappen ze met rust laten. */
  function inline(src, refs, stash) {
    const top = !stash;
    stash = stash || [];
    const keep = (html) => '\u0001' + (stash.push(html) - 1) + '\u0002';
    let s = String(src);
    s = s.replace(/\\([\\`*_{}[\]()#+\-.!|<>~&=])/g, (m, c) => keep(esc(c)));
    s = s.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (m, t, code) => keep('<code>' + esc(code.replace(/^ (.*) $/, '$1').replace(/\n/g, ' ')) + '</code>'));
    s = s.replace(/!\[([^\]]*)\]\(\s*(<[^>]*>|[^\s)]*)(?:\s+["']([^"']*)["'])?\s*\)/g, (m, alt, url) => {
      url = safeUrl(url.replace(/^<|>$/g, ''));
      return url ? keep('<img src="' + attr(url) + '" alt="' + attr(alt) + '">') : keep(esc(alt));
    });
    s = s.replace(/\[((?:[^[\]]|\[[^\]]*\])*)\]\(\s*(<[^>]*>|(?:[^\s()]|\([^\s()]*\))*)(?:\s+["']([^"']*)["'])?\s*\)/g, (m, text, url) => {
      url = safeUrl(url.replace(/^<|>$/g, ''));
      const body = inline(text, refs, stash);
      return keep(url ? '<a href="' + attr(url) + '">' + body + '</a>' : body);
    });
    s = s.replace(/\[([^[\]]+)\](?:\[([^[\]]*)\])?/g, (m, text, id) => {
      const ref = refs && refs[(id || text).toLowerCase().replace(/\s+/g, ' ')];
      return ref ? keep('<a href="' + attr(ref) + '">' + inline(text, refs, stash) + '</a>') : m;
    });
    s = s.replace(/<((?:https?|ftp|mailto):[^\s<>]+)>/g, (m, url) => keep('<a href="' + attr(url) + '">' + esc(url.replace(/^mailto:/, '')) + '</a>'));
    s = s.replace(/<([^\s<>@]+@[^\s<>@]+\.[a-z]{2,})>/gi, (m, mail) => keep('<a href="mailto:' + attr(mail) + '">' + esc(mail) + '</a>'));
    s = s.replace(/<\/?[a-z][a-z0-9]*\s*\/?>/gi, (m) => (SAFE_TAG.test(m) ? keep(m.toLowerCase().replace(/\s*\/>/, '>')) : m));
    s = s.replace(/&(?:[a-zA-Z][a-zA-Z0-9]*|#\d+|#x[0-9a-fA-F]+);/g, (m) => keep(m));
    s = esc(s);
    /* De tekst is hier al ontsnapt, dus het adres kan zo in het attribuut. */
    if (top) s = s.replace(/(^|[\s(])((?:https?:\/\/|www\.)[^\s<"]*[^\s<".,;:!?)\]'])/g, (m, pre, url) =>
      pre + keep('<a href="' + (/^www\./.test(url) ? 'https://' + url : url) + '">' + url + '</a>'));
    s = s.replace(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, '<b><i>$1</i></b>');
    s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<b>$1</b>');
    s = s.replace(/(^|[^\w\\])__(?=\S)([\s\S]*?\S)__(?!\w)/g, '$1<b>$2</b>');
    s = s.replace(/\*(?=\S)([^*]*?\S)\*/g, '<i>$1</i>');
    s = s.replace(/(^|[^\w\\])_(?=\S)([^_]*?\S)_(?!\w)/g, '$1<i>$2</i>');
    s = s.replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<s>$1</s>');
    s = s.replace(/(?: {2,}|\\)\n/g, '<br>').replace(/ *\n */g, ' ');
    if (!top) return s;
    let prev;
    do {
      prev = s;
      s = s.replace(/\u0001(\d+)\u0002/g, (m, i) => stash[Number(i)]);
    } while (s !== prev);
    return s;
  }

  /* Regels die een lopende alinea afbreken. Een genummerde lijst doet dat alleen als ze met 1 begint,
     zodat een regel die toevallig met "2024. " begint gewoon bij de alinea blijft. */
  const blockStart = (line) => RE_FENCE.test(line) || RE_ATX.test(line) || RE_HR.test(line) || RE_QUOTE.test(line) || /^ {0,3}([-*+]|1[.)]) +\S/.test(line);

  function splitRow(line) {
    let s = line.trim();
    if (s[0] === '|') s = s.slice(1);
    if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
    const cells = [];
    let cur = '';
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '\\' && s[i + 1] === '|') {
        cur += '|';
        i++;
      } else if (s[i] === '|') {
        cells.push(cur.trim());
        cur = '';
      } else cur += s[i];
    }
    cells.push(cur.trim());
    return cells;
  }

  function list(lines, start, refs) {
    const first = RE_ITEM.exec(lines[start]);
    const base = first[1].length;
    const ordered = /\d/.test(first[2]);
    const items = [];
    let loose = false;
    let i = start;
    while (i < lines.length) {
      const m = RE_ITEM.exec(lines[i]);
      if (!m || m[1].length < base || m[1].length > base + 1 || /\d/.test(m[2]) !== ordered || RE_HR.test(lines[i])) break;
      const content = m[1].length + m[2].length + 1;
      const body = [m[3] || ''];
      i++;
      while (i < lines.length) {
        const line = lines[i];
        if (!line.trim()) {
          /* Een lege regel hoort bij het item als de tekst erna nog is ingesprongen. */
          let j = i + 1;
          while (j < lines.length && !lines[j].trim()) j++;
          if (j >= lines.length) break;
          const ind = /^ */.exec(lines[j])[0].length;
          if (ind >= base + 2) {
            body.push('');
            i++;
            continue;
          }
          const next = RE_ITEM.exec(lines[j]);
          if (next && next[1].length >= base && next[1].length <= base + 1 && /\d/.test(next[2]) === ordered) loose = true;
          break;
        }
        const ind = /^ */.exec(line)[0].length;
        const item = RE_ITEM.exec(line);
        if (item && item[1].length <= base + 1) break;
        if (ind >= base + 2) body.push(line.slice(Math.min(ind, content)));
        else if (!blockStart(line) && body[body.length - 1] !== '') body.push(line.trim());
        else break;
        i++;
      }
      while (i < lines.length && !lines[i].trim()) {
        /* Lege regels tussen items slaan we over als de lijst daarna doorloopt. */
        let j = i;
        while (j < lines.length && !lines[j].trim()) j++;
        const next = j < lines.length && RE_ITEM.exec(lines[j]);
        if (next && next[1].length >= base && next[1].length <= base + 1 && /\d/.test(next[2]) === ordered) i = j;
        else break;
      }
      items.push(body);
    }
    let todo = false;
    const parts = items.map((body) => {
      let done = null;
      const t = /^\[([ xX])\](?: +|$)/.exec(body[0]);
      if (t) {
        todo = true;
        done = t[1] !== ' ';
        body[0] = body[0].slice(t[0].length);
      }
      let html = blocks(body, refs);
      if (!loose) html = html.replace(/^<p>([\s\S]*?)<\/p>/, '$1');
      return '<li' + (done ? ' data-done=""' : '') + '>' + (html || '<br>') + '</li>';
    });
    const n = ordered ? parseInt(first[2], 10) : 1;
    const open = ordered ? '<ol' + (n !== 1 ? ' start="' + n + '"' : '') + '>' : todo ? '<ul class="todo">' : '<ul>';
    return { html: open + parts.join('') + (ordered ? '</ol>' : '</ul>'), next: i };
  }

  function blocks(lines, refs) {
    let out = '';
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) {
        i++;
        continue;
      }
      let m = RE_FENCE.exec(line);
      if (m) {
        const close = new RegExp('^ {0,3}' + m[1][0] + '{' + m[1].length + ',}[ \\t]*$');
        const indent = /^ */.exec(line)[0].length;
        const body = [];
        i++;
        while (i < lines.length && !close.test(lines[i])) body.push(lines[i++].replace(new RegExp('^ {0,' + indent + '}'), ''));
        i++;
        out += '<pre>' + esc(body.join('\n')) + '</pre>';
        continue;
      }
      m = RE_ATX.exec(line);
      if (m) {
        out += '<h' + m[1].length + '>' + inline(m[2] || '', refs) + '</h' + m[1].length + '>';
        i++;
        continue;
      }
      if (RE_HR.test(line)) {
        out += '<hr>';
        i++;
        continue;
      }
      if (RE_QUOTE.test(line)) {
        const body = [];
        while (i < lines.length && (RE_QUOTE.test(lines[i]) || (lines[i].trim() && body.length && body[body.length - 1].trim() && !blockStart(lines[i])))) {
          body.push(lines[i].replace(/^ {0,3}> ?/, ''));
          i++;
        }
        out += '<blockquote>' + blocks(body, refs) + '</blockquote>';
        continue;
      }
      m = RE_ITEM.exec(line);
      if (m && m[1].length <= 3) {
        const res = list(lines, i, refs);
        out += res.html;
        i = res.next;
        continue;
      }
      if (line.includes('|') && i + 1 < lines.length && RE_TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes('-') &&
        splitRow(lines[i + 1]).length === splitRow(line).length) {
        const head = splitRow(line);
        const align = splitRow(lines[i + 1]).map((c) => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : /^:-/.test(c) ? 'left' : ''));
        const cell = (tag, text, c) => '<' + tag + (align[c] ? ' style="text-align:' + align[c] + '"' : '') + '>' + (inline(text || '', refs) || '<br>') + '</' + tag + '>';
        let html = '<table><tbody><tr>' + head.map((h, c) => cell('th', h, c)).join('') + '</tr>';
        i += 2;
        while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
          const row = splitRow(lines[i]);
          html += '<tr>' + head.map((h, c) => cell('td', row[c], c)).join('') + '</tr>';
          i++;
        }
        out += html + '</tbody></table>';
        continue;
      }
      if (/^ {4}/.test(line)) {
        const body = [];
        while (i < lines.length && (/^ {4}/.test(lines[i]) || !lines[i].trim())) body.push(lines[i++].replace(/^ {1,4}/, ''));
        while (body.length && !body[body.length - 1].trim()) body.pop();
        out += '<pre>' + esc(body.join('\n')) + '</pre>';
        continue;
      }
      /* Gewone alinea, eventueel met een onderstreepte kop (=== of ---). */
      const para = [];
      let heading = 0;
      while (i < lines.length && lines[i].trim()) {
        if (para.length && /^ {0,3}=+[ \t]*$/.test(lines[i])) {
          heading = 1;
          i++;
          break;
        }
        if (para.length && /^ {0,3}-+[ \t]*$/.test(lines[i])) {
          heading = 2;
          i++;
          break;
        }
        if (para.length && (blockStart(lines[i]) ||
          (lines[i].includes('|') && i + 1 < lines.length && RE_TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes('-')))) break;
        para.push(lines[i].replace(/^ +/, ''));
        i++;
      }
      const text = inline(para.join('\n').replace(/[ \t]+$/, ''), refs);
      out += heading ? '<h' + heading + '>' + text + '</h' + heading + '>' : '<p>' + text + '</p>';
    }
    return out;
  }

  function mdToHtml(src) {
    const refs = {};
    const lines = [];
    let fence = null;
    for (const line of String(src == null ? '' : src).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n')) {
      const f = RE_FENCE.exec(line);
      if (f && (!fence || (f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()))) fence = fence ? null : f[1];
      const ref = !fence && /^ {0,3}\[([^\]]+)\]:\s*<?([^\s>]+)>?(?:\s+["'(].*["')])?\s*$/.exec(line);
      if (ref) refs[ref[1].toLowerCase().replace(/\s+/g, ' ')] = safeUrl(ref[2]);
      else lines.push(line);
    }
    return blocks(lines, refs) || '<p><br></p>';
  }

  /* ====================== Schrijven ====================== */
  /* Tekens die in Markdown iets betekenen, krijgen een schuine streep ervoor. */
  function mdText(s) {
    return s.replace(/[ \t\r\n]+/g, ' ')
      .replace(/([\\`*[\]<])/g, '\\$1')
      .replace(/(^|[^\p{L}\p{N}])_/gu, '$1\\_').replace(/_(?=[^\p{L}\p{N}]|$)/gu, (m, at, all) => (all[at - 1] === '\\' ? m : '\\_'))
      .replace(/~~/g, '\\~~').replace(/&(?=[a-zA-Z][a-zA-Z0-9]*;|#\d+;|#x[0-9a-fA-F]+;)/g, '\\&');
  }

  /* Zet nadruktekens om de kern van de tekst; spaties aan de rand blijven erbuiten. */
  function wrap(mark, inner) {
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
    return m[2] ? m[1] + mark + m[2] + mark + m[3] : inner;
  }

  function mdUrl(url) {
    const u = String(url || '');
    return /[\s()<>]/.test(u) ? '<' + u.replace(/[<>]/g, encodeURIComponent).replace(/\n/g, '') + '>' : u;
  }

  function mdInlineNode(k) {
    const inner = () => mdInline(k);
    switch (k.name) {
      case 'br': return '  \n';
      case 'b': case 'strong': return wrap('**', inner());
      case 'i': case 'em': return wrap('*', inner());
      case 's': case 'strike': case 'del': return wrap('~~', inner());
      case 'code': case 'kbd': case 'tt': case 'samp': {
        const t = k.text().replace(/\s+/g, ' ');
        if (!t.trim()) return t;
        return t.includes('`') ? '`` ' + t + ' ``' : '`' + t + '`';
      }
      case 'a': {
        const href = k.attrs.href;
        const text = inner();
        if (!href || !text.trim()) return text;
        if (k.text().trim() === href && /^(https?|ftp|mailto):[^\s<>]+$/.test(href)) return '<' + href + '>';
        return '[' + text.trim() + '](' + mdUrl(href) + ')';
      }
      case 'img': return k.attrs.src ? '![' + mdText(k.attrs.alt || '') + '](' + mdUrl(k.attrs.src) + ')' : '';
      case 'sub': case 'sup': case 'u': case 'mark': {
        const t = inner();
        return t.trim() ? '<' + k.name + '>' + t + '</' + k.name + '>' : t;
      }
      case 'input': return '';
      default: {
        let t = inner();
        const st = styleMap(k);
        if (/^(bold|[6-9]00)$/.test(st['font-weight'] || '')) t = wrap('**', t);
        if (st['font-style'] === 'italic') t = wrap('*', t);
        if (/line-through/.test(st['text-decoration'] || st['text-decoration-line'] || '')) t = wrap('~~', t);
        return t;
      }
    }
  }

  function mdInline(node) {
    let s = '';
    for (const k of node.kids) s += typeof k === 'string' ? mdText(k) : mdInlineNode(k);
    return s;
  }

  /* Ruimt een alinea op en beschermt een begin dat anders als kop, lijst of citaat zou worden gelezen. */
  function tidy(s) {
    return s.replace(/ *\n */g, (m) => (/ {2}\n/.test(m) ? '  \n' : '\n')).replace(/^\s+|\s+$/g, '')
      .replace(/^(#{1,6}|>|[-+])(?=\s|$)/gm, '\\$1').replace(/^(\d{1,9})([.)])(?=\s)/gm, '$1\\$2').replace(/^(=+|-{3,})\s*$/gm, '\\$1');
  }

  function mdList(node) {
    const ordered = node.name === 'ol';
    const todo = hasClass(node, 'todo');
    let n = Number(node.attrs.start) || 1;
    const out = [];
    const nested = (k) => typeof k !== 'string' && (k.name === 'ul' || k.name === 'ol');
    for (const k of node.kids) {
      if (typeof k === 'string') continue;
      if (nested(k)) {
        /* Een lijst direct in een lijst (zo maakt de browser dat soms) hoort bij het vorige item. */
        const sub = mdList(k).split('\n').map((l) => (l ? '  ' + l : l)).join('\n');
        if (out.length) out[out.length - 1] += '\n' + sub;
        else out.push(sub);
        continue;
      }
      if (k.name !== 'li') continue;
      let marker = ordered ? n++ + '. ' : '- ';
      const pad = ' '.repeat(marker.length);
      const box = k.find('input');
      if (todo) marker += k.attrs['data-done'] != null ? '[x] ' : '[ ] ';
      else if (box && box.attrs.type === 'checkbox') marker += box.attrs.checked != null ? '[x] ' : '[ ] ';
      const parts = mdBlocks(k);
      /* Alleen tekst en geneste lijsten: alles direct onder elkaar. Met alinea's erin: een lege regel ertussen. */
      const simple = k.kids.every((x) => typeof x === 'string' || !isBlock(x) || nested(x));
      const body = parts.join(simple ? '\n' : '\n\n');
      out.push(marker + body.split('\n').map((l, i) => (i && l ? pad + l : l)).join('\n'));
    }
    return out.join('\n');
  }

  function mdTable(node) {
    const rows = node.findAll('tr').map((tr) => tr.children().filter((c) => c.name === 'td' || c.name === 'th'));
    if (!rows.length) return '';
    const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
    const text = (c) => (c ? tidy(mdCell(c)).replace(/ {2}\n|\n/g, '<br>').replace(/\|/g, '\\|') : '');
    const line = (cells) => '| ' + Array.from({ length: width }, (x, i) => cells[i] || '').join(' | ') + ' |';
    const sep = Array.from({ length: width }, (x, i) => {
      const a = rows[0][i] ? styleMap(rows[0][i])['text-align'] : '';
      return a === 'center' ? ':---:' : a === 'right' ? '---:' : a === 'left' ? ':---' : '---';
    });
    return [line(rows[0].map(text)), line(sep), ...rows.slice(1).map((r) => line(r.map(text)))].join('\n');
  }
  /* Een cel kan alinea's bevatten; in een Markdown-tabel wordt dat één regel met <br> ertussen. */
  const mdCell = (c) => (hasBlockKids(c) ? mdBlocks(c).join('\n') : mdInline(c));

  function mdBlocks(node) {
    const out = [];
    let buf = '';
    const flush = () => {
      const t = tidy(buf);
      buf = '';
      if (t) out.push(t);
    };
    for (const k of node.kids) {
      if (typeof k === 'string') {
        buf += mdText(k);
        continue;
      }
      const n = k.name;
      if (/^h[1-6]$/.test(n)) {
        flush();
        const t = mdInline(k).replace(/\s*\n\s*/g, ' ').trim();
        if (t) out.push('#'.repeat(Number(n[1])) + ' ' + t);
      } else if (n === 'blockquote') {
        flush();
        const inner = (hasBlockKids(k) ? mdBlocks(k) : [tidy(mdInline(k))]).filter(Boolean).join('\n\n');
        if (inner) out.push(inner.split('\n').map((l) => (l ? '> ' + l : '>')).join('\n'));
      } else if (n === 'pre') {
        flush();
        const text = k.text().replace(/\n$/, '');
        const fence = /`{3,}/.test(text) ? '````' : '```';
        out.push(fence + '\n' + text + '\n' + fence);
      } else if (n === 'ul' || n === 'ol') {
        flush();
        const t = mdList(k);
        if (t) out.push(t);
      } else if (n === 'table') {
        flush();
        const t = mdTable(k);
        if (t) out.push(t);
      } else if (n === 'hr') {
        flush();
        out.push('---');
      } else if (isBlock(k)) {
        flush();
        if (hasBlockKids(k)) out.push(...mdBlocks(k));
        else {
          const t = tidy(mdInline(k));
          if (t) out.push(t);
        }
      } else buf += mdInlineNode(k);
    }
    flush();
    return out;
  }

  const htmlToMd = (html) => mdBlocks(X.parseHtml(String(html == null ? '' : html))).join('\n\n') + '\n';

  const readMd = (text) => ({ html: mdToHtml(text) });
  const writeMd = (n) => htmlToMd(n && n.html);

  const FORMATS = [{
    id: 'md', name: 'Markdown', group: 'text', open: 'write', mime: 'text/markdown;charset=utf-8',
    ext: ['md', 'markdown'],
    read: async (text) => readMd(text),
    write: async (n) => writeMd(n),
  }];

  const api = { mdToHtml, htmlToMd, readMd, writeMd, formats: FORMATS };
  if (NODE) module.exports = api;
  else root.PillarFmtMd = api;
  if (root.Pillar && root.Pillar.formats) FORMATS.forEach((f) => root.Pillar.formats.register(Object.assign({ app: null, binary: false }, f)));
})(typeof window !== 'undefined' ? window : globalThis);
