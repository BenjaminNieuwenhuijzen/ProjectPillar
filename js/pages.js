/* Pillar Write — rekenwerk voor pagina's: papierformaten, pagina-einden, kop- en voetteksten,
   inhoudsopgave en het omzetten van documenten uit V1. Zonder DOM, zodat het los te testen is. */
(function (root) {
  'use strict';

  const MM = 96 / 25.4; // CSS-pixels per millimeter
  const SIZES = {
    A4: { w: 210, h: 297, label: 'A4 (21 × 29,7 cm)' },
    A5: { w: 148, h: 210, label: 'A5 (14,8 × 21 cm)' },
    A3: { w: 297, h: 420, label: 'A3 (29,7 × 42 cm)' },
    Letter: { w: 215.9, h: 279.4, label: 'Letter (21,59 × 27,94 cm)' },
  };
  const DEFAULT_MARGIN = 25.4;
  const TOKENS = /(\{pagina\}|\{paginas\}|\{datum\}|\{titel\})/gi;

  const num = (v, fallback) => (typeof v === 'number' && isFinite(v) ? v : fallback);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const round = (v) => Math.round(v * 100) / 100;

  /* ---------- Pagina-instelling ---------- */
  /* Maakt van wat er in een bestand staat een volledige, geldige pagina-instelling (maten in mm). */
  function normalizePage(p) {
    p = p && typeof p === 'object' ? p : {};
    const size = SIZES[p.size] ? p.size : 'A4';
    const orientation = p.orientation === 'landscape' ? 'landscape' : 'portrait';
    const s = SIZES[size];
    const w = orientation === 'landscape' ? s.h : s.w;
    const h = orientation === 'landscape' ? s.w : s.h;
    const m = p.margins && typeof p.margins === 'object' ? p.margins : {};
    const margins = {
      top: clamp(num(m.top, DEFAULT_MARGIN), 0, 100),
      right: clamp(num(m.right, DEFAULT_MARGIN), 0, 100),
      bottom: clamp(num(m.bottom, DEFAULT_MARGIN), 0, 100),
      left: clamp(num(m.left, DEFAULT_MARGIN), 0, 100),
    };
    /* Er moet altijd ruimte voor tekst overblijven. */
    const minW = 40;
    const minH = 40;
    if (w - margins.left - margins.right < minW) {
      const over = (minW - (w - margins.left - margins.right)) / 2;
      margins.left = Math.max(0, margins.left - over);
      margins.right = Math.max(0, w - minW - margins.left);
    }
    if (h - margins.top - margins.bottom < minH) {
      const over = (minH - (h - margins.top - margins.bottom)) / 2;
      margins.top = Math.max(0, margins.top - over);
      margins.bottom = Math.max(0, h - minH - margins.top);
    }
    for (const k of Object.keys(margins)) margins[k] = round(margins[k]);
    return { size, orientation, margins };
  }

  /* Afmetingen van de pagina in CSS-pixels: het blad, de marges en het tekstvlak. */
  function dims(page) {
    const p = normalizePage(page);
    const s = SIZES[p.size];
    const wmm = p.orientation === 'landscape' ? s.h : s.w;
    const hmm = p.orientation === 'landscape' ? s.w : s.h;
    const d = {
      wmm, hmm,
      w: wmm * MM, h: hmm * MM,
      mt: p.margins.top * MM, mr: p.margins.right * MM, mb: p.margins.bottom * MM, ml: p.margins.left * MM,
    };
    d.cw = d.w - d.ml - d.mr;
    d.ch = d.h - d.mt - d.mb;
    return d;
  }

  /* ---------- Regels ---------- */
  /* Maakt van de rechthoeken van stukjes tekst de regels van een alinea. Elke regel loopt van het
     midden tussen twee opeenvolgende regels tot het volgende midden; de eerste begint op top en de
     laatste eindigt op bottom (de binnenkant van het blok). */
  function groupLines(rects, top, bottom) {
    const list = (rects || []).filter((r) => r.bottom > r.top).slice().sort((a, b) => a.top - b.top || a.bottom - b.bottom);
    const lines = [];
    for (const r of list) {
      const cur = lines[lines.length - 1];
      const mid = (r.top + r.bottom) / 2;
      if (cur && ((mid >= cur.top && mid <= cur.bottom) || ((cur.top + cur.bottom) / 2 >= r.top && (cur.top + cur.bottom) / 2 <= r.bottom))) {
        cur.top = Math.min(cur.top, r.top);
        cur.bottom = Math.max(cur.bottom, r.bottom);
      } else {
        lines.push({ top: r.top, bottom: r.bottom });
      }
    }
    if (top == null) top = lines.length ? lines[0].top : 0;
    if (bottom == null) bottom = lines.length ? lines[lines.length - 1].bottom : top;
    if (!lines.length) return [{ top, bottom }];
    const out = [];
    let start = Math.min(top, lines[0].top);
    for (let i = 0; i < lines.length; i++) {
      const end = i === lines.length - 1 ? Math.max(bottom, lines[i].bottom) : (lines[i].bottom + lines[i + 1].top) / 2;
      out.push({ top: start, bottom: end });
      start = end;
    }
    return out;
  }

  /* ---------- Pagina-einden ----------
     blocks is de inhoud van het document van boven naar beneden, gemeten zonder pagina-einden
     (y = 0 is de bovenkant van het tekstvlak van pagina 1):
       { top, bottom }      buitenkant van het blok
       kind                 'leaf' (alinea die tussen regels mag breken) of 'atom' (blijft heel)
       lines                [{ top, bottom }] of een functie die dat geeft (alleen bij 'leaf')
       startTop             bovenkant van het buitenste element dat met dit blok begint
       mt                   bovenmarge daarvan (telt alleen na een gedwongen pagina-einde)
       forced               er hoort een pagina-einde vóór dit blok
       keepNext             niet scheiden van het volgende blok (koppen)
       keepTogether         niet tussen regels breken
     opts: { ch: hoogte van het tekstvlak, gap: afstand tussen het tekstvlak van twee pagina's }
     Resultaat: { pages, cuts, pageOf, endPage, shiftAt }. Elke cut zegt: schuif alles vanaf blok
     `block` (line 0) of vanaf regel `line` in dat blok `shift` pixels omlaag; `before` is wat er
     daarvoor al verschoven was. Dezelfde regels als bij het afdrukken: minstens twee regels van
     een alinea aan weerszijden van een pagina-einde, en koppen blijven bij wat erop volgt. */
  function paginate(blocks, opts) {
    const ch = opts.ch;
    const step = ch + opts.gap;
    const orphans = opts.orphans || 2;
    const widows = opts.widows || 2;
    const EPS = opts.eps == null ? 0.3 : opts.eps;
    const n = blocks.length;
    const cuts = [];
    const pageOf = new Array(n);
    const endPage = new Array(n);
    const shiftAt = new Array(n);
    const before = new Array(n); // de stand vlak voordat een blok aan de beurt kwam
    let shift = 0;
    let page = 0;
    let first = 0; // eerste blok dat op deze pagina begint
    let clean = true; // de pagina begint precies met dat blok (en niet met de rest van een alinea)
    let used = false; // er staat al iets op deze pagina
    let broke = -1; // blok waarvoor net een nieuwe pagina is begonnen

    const linesOf = (b) => {
      if (typeof b.lines !== 'function') return b.lines || [];
      if (!b._lines) b._lines = b.lines() || [];
      return b._lines;
    };
    const newPage = (i, forced) => {
      const b = blocks[i];
      const start = b.startTop == null ? b.top : b.startTop;
      const s = (page + 1) * step - (start + shift) + (forced ? b.mt || 0 : 0);
      cuts.push({ block: i, line: 0, shift: s, before: shift, forced: !!forced });
      shift += s;
      page++;
      first = i;
      clean = true;
      used = false;
      broke = i;
    };

    let i = 0;
    let guard = n * 6 + 50;
    while (i < n && guard-- > 0) {
      const b = blocks[i];
      if (broke !== i) {
        before[i] = { shift, page, first, clean, cuts: cuts.length };
        if (b.forced && used) {
          newPage(i, true);
          continue;
        }
      }
      const pageBottom = page * step + ch;
      const place = () => {
        shiftAt[i] = shift;
        pageOf[i] = page;
        endPage[i] = page;
        used = true;
        i++;
      };
      if (b.bottom + shift <= pageBottom + EPS) {
        place();
        continue;
      }
      if (b.kind === 'leaf' && !b.keepTogether) {
        const lines = linesOf(b);
        const count = lines.length;
        const fit = (from, bottom) => {
          let k = from;
          while (k < count && lines[k].bottom + shift <= bottom + EPS) k++;
          return k;
        };
        const fits = fit(0, pageBottom);
        let k = fits;
        /* Zoals de browser bij het afdrukken: te weinig regels onderaan gaat vóór te weinig regels bovenaan. */
        if (k < orphans) k = 0;
        else if (k < count && count - k < widows) k = Math.max(orphans, count - widows);
        if (k <= 0 && !used) k = Math.max(1, fits); // op een lege pagina moet er iets komen te staan
        if (k >= count) {
          place();
          continue;
        }
        if (k > 0) {
          /* De alinea breekt tussen regels; een lange alinea kan over meer pagina's lopen. */
          shiftAt[i] = shift;
          pageOf[i] = page;
          let from = k;
          while (from < count) {
            const s = (page + 1) * step - (lines[from].top + shift);
            cuts.push({ block: i, line: from, shift: s, before: shift, forced: false });
            shift += s;
            page++;
            let next = fit(from, page * step + ch);
            if (next >= count) break;
            if (count - next < widows) next = count - widows;
            if (next <= from) next = from + 1;
            from = next;
          }
          endPage[i] = page;
          first = i + 1;
          clean = false;
          used = true;
          i++;
          continue;
        }
      }
      if (!used) {
        /* Past zelfs op een lege pagina niet: laat staan, het loopt dan over de rand. */
        place();
        continue;
      }
      /* Pagina-einde vóór dit blok; een kop die ervoor staat, verhuist mee. */
      let t = i;
      while (t > first && blocks[t - 1].keepNext) t--;
      if (t === first && clean) t = i;
      if (t < i) {
        const s = before[t];
        shift = s.shift;
        page = s.page;
        first = s.first;
        clean = s.clean;
        cuts.length = s.cuts;
        i = t;
      }
      newPage(i, false);
    }
    return { pages: page + 1, cuts, pageOf, endPage, shiftAt };
  }

  /* Het gebied waar regels omheen moeten lopen: banden [boven, onder] ten opzichte van het zwevende
     element, als CSS-polygoon. Tussen de banden is de vorm nul breed, dus daar loopt de tekst door. */
  function polygon(bands) {
    const pts = [];
    const f = (v) => Math.round(v * 100) / 100 + 'px';
    for (const [a, b] of bands) pts.push('0 ' + f(a), '100% ' + f(a), '100% ' + f(b), '0 ' + f(b));
    return 'polygon(' + pts.join(', ') + ')';
  }

  /* ---------- Kop- en voetteksten ---------- */
  const text = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 300) : '');
  const three = (o) => {
    o = o && typeof o === 'object' ? o : {};
    return { left: text(o.left), center: text(o.center), right: text(o.right) };
  };
  const emptyHf = (o) => !o.left && !o.center && !o.right;

  function normalizeHf(data) {
    data = data && typeof data === 'object' ? data : {};
    const fp = data.firstPage && typeof data.firstPage === 'object' ? data.firstPage : {};
    return {
      header: three(data.header),
      footer: three(data.footer),
      firstPage: { different: !!fp.different, header: three(fp.header), footer: three(fp.footer) },
    };
  }

  /* Vult {pagina}, {paginas}, {datum} en {titel} in voor weergave op het scherm. */
  function expand(str, ctx) {
    return String(str || '').replace(TOKENS, (m) => {
      switch (m.toLowerCase()) {
        case '{pagina}': return String(ctx.page);
        case '{paginas}': return String(ctx.pages);
        case '{datum}': return ctx.date || '';
        default: return ctx.title || '';
      }
    });
  }

  const cssString = (s) => '"' + String(s).replace(/[\\"]/g, '\\$&').replace(/[\n\r\f]/g, ' ') + '"';

  /* Dezelfde tekst als waarde voor `content` in een margevak bij het afdrukken. */
  function cssContent(str, ctx) {
    if (!str) return 'none';
    const parts = [];
    for (const part of String(str).split(TOKENS)) {
      if (!part) continue;
      switch (part.toLowerCase()) {
        case '{pagina}': parts.push('counter(page)'); break;
        case '{paginas}': parts.push('counter(pages)'); break;
        case '{datum}': parts.push(cssString(ctx.date || '')); break;
        case '{titel}': parts.push(cssString(ctx.title || '')); break;
        default: parts.push(cssString(part));
      }
    }
    return parts.join(' ') || 'none';
  }

  /* De @page-regels voor afdrukken en pdf: formaat, marges en de kop- en voettekst in de marge. */
  function printCss(page, hf, ctx) {
    const p = normalizePage(page);
    const d = dims(p);
    const h = normalizeHf(hf);
    const mm = (v) => round(v) + 'mm';
    const boxes = (head, foot) => {
      const font = 'font: 9pt Arial, Helvetica, sans-serif; color: #555; vertical-align: middle;';
      const box = (name, value, align) => '  @' + name + ' { content: ' + cssContent(value, ctx) + '; text-align: ' + align + '; ' + font + ' }\n';
      return box('top-left', head.left, 'left') + box('top-center', head.center, 'center') + box('top-right', head.right, 'right') +
        box('bottom-left', foot.left, 'left') + box('bottom-center', foot.center, 'center') + box('bottom-right', foot.right, 'right');
    };
    let css = '@page {\n  size: ' + mm(d.wmm) + ' ' + mm(d.hmm) + ';\n  margin: ' +
      [p.margins.top, p.margins.right, p.margins.bottom, p.margins.left].map(mm).join(' ') + ';\n' + boxes(h.header, h.footer) + '}\n';
    if (h.firstPage.different) css += '@page :first {\n' + boxes(h.firstPage.header, h.firstPage.footer) + '}\n';
    return css;
  }

  /* ---------- Inhoudsopgave ---------- */
  /* Zet de koppen om naar niveaus 1 t/m 3, gerekend vanaf het hoogste niveau dat voorkomt. */
  function tocLevels(heads) {
    const list = (heads || []).filter((h) => h && String(h.text || '').trim());
    if (!list.length) return [];
    const min = Math.min(...list.map((h) => h.level));
    return list
      .map((h) => Object.assign({}, h, { text: String(h.text).replace(/\s+/g, ' ').trim(), level: h.level - min + 1 }))
      .filter((h) => h.level <= 3);
  }

  /* ---------- Documenten uit V1 ----------
     In V1 was <h1> de titel en waren <h2>–<h4> Kop 1–3. Vanaf V2 is <p class="title"> de titel en
     zijn <h1>–<h4> Kop 1–4, zoals in andere tekstverwerkers en in Word-bestanden. */
  function migrateHtml(html) {
    return String(html == null ? '' : html).replace(/<(\/?)h([1-4])(?=[\s>/])/gi, (m, close, level) => {
      if (level === '1') return close ? '</p' : '<p class="title"';
      return '<' + close + 'h' + (Number(level) - 1);
    });
  }

  const api = {
    MM, SIZES, DEFAULT_MARGIN, normalizePage, dims, groupLines, paginate, polygon,
    normalizeHf, emptyHf, expand, cssContent, printCss, tocLevels, migrateHtml,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PillarPages = api;
})(typeof window !== 'undefined' ? window : globalThis);
