/* Pillar — XML lezen en schrijven, voor Office- en OpenDocument-bestanden.
   Een eigen, kleine lezer in plaats van DOMParser, zodat de omzetters ook buiten de browser te testen zijn.
   Elementen worden op hun lokale naam gezocht (zonder voorvoegsel): `p` vindt zowel <w:p> als <a:p>. */
(function (root) {
  'use strict';

  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
  function decode(s) {
    if (s.indexOf('&') < 0) return s;
    return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, e) => {
      if (e[0] === '#') {
        const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        try {
          return String.fromCodePoint(code);
        } catch (err) {
          return '';
        }
      }
      return Object.prototype.hasOwnProperty.call(ENT, e) ? ENT[e] : m;
    });
  }

  const localOf = (name) => {
    const i = name.indexOf(':');
    return i < 0 ? name : name.slice(i + 1);
  };

  class Node {
    constructor(name) {
      this.name = name; // met voorvoegsel, zoals in het bestand
      this.local = localOf(name);
      this.attrs = {};
      this.kids = []; // elementen (Node) en tekst (string)
      this.parent = null;
    }
    /* Attribuut op exacte naam ('r:id'), anders op lokale naam ('val' vindt 'w:val'). */
    attr(name, fallback) {
      if (Object.prototype.hasOwnProperty.call(this.attrs, name)) return this.attrs[name];
      for (const k in this.attrs) if (localOf(k) === name) return this.attrs[k];
      return fallback === undefined ? null : fallback;
    }
    num(name, fallback) {
      const v = this.attr(name);
      const n = v == null || v === '' ? NaN : Number(v);
      return Number.isFinite(n) ? n : fallback === undefined ? null : fallback;
    }
    /* Kindelementen, eventueel alleen met deze lokale naam. */
    children(local) {
      const out = [];
      for (const k of this.kids) if (typeof k !== 'string' && (!local || k.local === local)) out.push(k);
      return out;
    }
    child(local) {
      for (const k of this.kids) if (typeof k !== 'string' && k.local === local) return k;
      return null;
    }
    /* Volgt een pad van kindelementen: path('pPr', 'jc'). */
    path(...locals) {
      let n = this;
      for (const l of locals) {
        n = n.child(l);
        if (!n) return null;
      }
      return n;
    }
    /* Eerste nakomeling met deze lokale naam. */
    find(local) {
      for (const k of this.kids) {
        if (typeof k === 'string') continue;
        if (k.local === local) return k;
        const deep = k.find(local);
        if (deep) return deep;
      }
      return null;
    }
    findAll(local, out) {
      out = out || [];
      for (const k of this.kids) {
        if (typeof k === 'string') continue;
        if (k.local === local) out.push(k);
        k.findAll(local, out);
      }
      return out;
    }
    /* Alle tekst in dit element en zijn nakomelingen. */
    text() {
      let s = '';
      for (const k of this.kids) s += typeof k === 'string' ? k : k.text();
      return s;
    }
  }

  const VOID = /^(br|img|hr|input|col|meta|link|area|base|embed|source|track|wbr)$/;

  /* Leest een XML-tekst en geeft het hoofdelement. Opmerkingen, verwerkingsinstructies en DOCTYPE vallen weg. */
  function parse(src) {
    return read(src, false);
  }

  /* Leest HTML zoals de browser die uitschrijft (innerHTML): elementen zonder sluittag zoals <br> en <img>
     zijn toegestaan en namen worden kleine letters. Geeft een omhullend element '#fragment' met de inhoud. */
  function parseHtml(src) {
    return read(src, true);
  }

  function read(src, html) {
    const s = String(src);
    const len = s.length;
    const doc = new Node(html ? '#fragment' : '#document');
    let cur = doc;
    let i = 0;
    while (i < len) {
      const lt = s.indexOf('<', i);
      if (lt < 0) {
        if (cur !== doc || html) cur.kids.push(decode(s.slice(i)));
        break;
      }
      if (lt > i && (cur !== doc || html)) cur.kids.push(decode(s.slice(i, lt)));
      const c = s.charCodeAt(lt + 1);
      if (c === 33) { // <!
        if (s.startsWith('<!--', lt)) {
          const end = s.indexOf('-->', lt + 4);
          i = end < 0 ? len : end + 3;
        } else if (s.startsWith('<![CDATA[', lt)) {
          const end = s.indexOf(']]>', lt + 9);
          cur.kids.push(s.slice(lt + 9, end < 0 ? len : end));
          i = end < 0 ? len : end + 3;
        } else {
          /* DOCTYPE, eventueel met een interne deelverzameling tussen [ ] */
          let depth = 0;
          let j = lt + 2;
          for (; j < len; j++) {
            const ch = s[j];
            if (ch === '[') depth++;
            else if (ch === ']') depth--;
            else if (ch === '>' && depth <= 0) break;
          }
          i = j + 1;
        }
        continue;
      }
      if (c === 63) { // <?
        const end = s.indexOf('?>', lt + 2);
        i = end < 0 ? len : end + 2;
        continue;
      }
      if (c === 47) { // </
        const end = s.indexOf('>', lt + 2);
        if (html) {
          /* Sluit tot en met het element met deze naam; een sluittag zonder begin valt weg. */
          const name = s.slice(lt + 2, end < 0 ? len : end).trim().toLowerCase();
          let n = cur;
          while (n !== doc && n.name !== name) n = n.parent;
          if (n !== doc) cur = n.parent;
        } else if (cur.parent) cur = cur.parent;
        i = end < 0 ? len : end + 1;
        continue;
      }
      /* Begintag: naam, attributen, eventueel zelfsluitend. */
      let j = lt + 1;
      while (j < len && !/[\s/>]/.test(s[j])) j++;
      const node = new Node(html ? s.slice(lt + 1, j).toLowerCase() : s.slice(lt + 1, j));
      node.parent = cur;
      let selfClose = html && VOID.test(node.name);
      for (;;) {
        while (j < len && /\s/.test(s[j])) j++;
        if (j >= len) break;
        if (s[j] === '>') {
          j++;
          break;
        }
        if (s[j] === '/') {
          selfClose = true;
          j++;
          continue;
        }
        let k = j;
        while (k < len && !/[\s=/>]/.test(s[k])) k++;
        const an = html ? s.slice(j, k).toLowerCase() : s.slice(j, k);
        while (k < len && /\s/.test(s[k])) k++;
        if (s[k] === '=') {
          k++;
          while (k < len && /\s/.test(s[k])) k++;
          const q = s[k];
          if (q === '"' || q === "'") {
            const end = s.indexOf(q, k + 1);
            node.attrs[an] = decode(s.slice(k + 1, end < 0 ? len : end));
            k = end < 0 ? len : end + 1;
          } else {
            let e = k;
            while (e < len && !/[\s>]/.test(s[e])) e++;
            node.attrs[an] = decode(s.slice(k, e));
            k = e;
          }
        } else if (an) {
          node.attrs[an] = '';
        } else {
          k++;
        }
        j = k;
      }
      cur.kids.push(node);
      if (!selfClose) cur = node;
      i = j;
    }
    if (html) return doc;
    const top = doc.children()[0];
    if (!top) throw new Error('dit is geen geldig XML-bestand');
    top.parent = null;
    return top;
  }

  /* ---------- Schrijven ---------- */
  /* Tekens die in XML 1.0 niet mogen voorkomen, vallen weg. */
  const clean = (s) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');
  const esc = (s) => clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const attr = (s) => esc(s).replace(/"/g, '&quot;').replace(/\n/g, '&#10;').replace(/\t/g, '&#9;');

  /* Bouwt een element: tag('w:p', { 'w:val': 1 }, inhoud…). Inhoud is al XML; gebruik esc() voor tekst. */
  function tag(name, attrs, ...content) {
    let out = '<' + name;
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        out += ' ' + k + '="' + attr(v === true ? '1' : v) + '"';
      }
    }
    const body = content.flat(Infinity).filter((c) => c != null && c !== false).join('');
    return body === '' ? out + '/>' : out + '>' + body + '</' + name + '>';
  }

  const DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

  const api = { parse, parseHtml, Node, decode, esc, attr, tag, DECL, localOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PillarXml = api;
})(typeof window !== 'undefined' ? window : globalThis);
