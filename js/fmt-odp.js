/* Pillar — OpenDocument-presentatie (.odp, van LibreOffice Impress en andere) lezen en schrijven voor Slides.
   Een .odp is een zip met content.xml (de dia's), styles.xml (het diamodel en de stijlen) en de afbeeldingen.

   Lezen: diaformaat, achtergrond, tekstvakken met opmaak en lijsten, vormen, lijnen, afbeeldingen (ook
   bijgesneden en gedraaid), groepen, tabellen, grafieken, notities, voettekst, verborgen dia's en overgangen.
   Schrijven: hetzelfde, met vormen als eigen pad (zodat ze er in LibreOffice net zo uitzien als in Slides)
   en grafieken als echte grafiekobjecten. Animaties gaan niet mee. Zonder DOM; werkt in de browser
   (PillarFmtOdp) en in Node (tests). Deelt de tekst- en afbeeldingshulpjes met js/fmt-pptx.js. */
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const X = NODE ? require('./xml.js') : root.PillarXml;
  const Z = NODE ? require('./zip.js') : root.PillarZip;
  const D = NODE ? require('./deck.js') : root.PillarDeck;
  const U = (NODE ? require('./fmt-pptx.js') : root.PillarFmtPptx).util;
  const T = X.tag;
  const esc = X.esc;
  const { THEMES, uid, clamp, r1, r2, mix, isDark, cssColor } = U;

  const H = 540;
  const MIME = 'application/vnd.oasis.opendocument.presentation';
  const r3 = (v) => Math.round(v * 1000) / 1000;

  /* Lengtes staan in een .odp met een eenheid erachter; hier alles in centimeters. */
  const UNITS = { cm: 1, mm: 0.1, in: 2.54, pt: 2.54 / 72, px: 2.54 / 96, pc: 2.54 / 6 };
  function lenCm(v) {
    const m = /^\s*(-?\d*\.?\d+(?:e-?\d+)?)\s*(cm|mm|in|pt|px|pc)?\s*$/i.exec(v == null ? '' : String(v));
    return m ? +m[1] * UNITS[(m[2] || 'cm').toLowerCase()] : null;
  }
  const pctOf = (v) => {
    const m = /^\s*(-?[\d.]+)%\s*$/.exec(v == null ? '' : String(v));
    return m ? clamp(+m[1] / 100, 0, 1) : null;
  };
  const localAttrs = (node) => {
    const out = {};
    if (node) for (const key in node.attrs) out[key.slice(key.indexOf(':') + 1)] = node.attrs[key];
    return out;
  };

  /* De vormen van Slides en hun naam in LibreOffice. Bij het schrijven krijgt een vorm geen naam maar een eigen
     pad ('non-primitive'): bij een bekende naam tekent LibreOffice zijn eigen versie, die er anders uitziet.
     Bij het lezen herkent pillarShape de vormen van Slides aan dat pad terug. */
  const NATIVE_OUT = {
    rect: 'rectangle', round: 'round-rectangle', ellipse: 'ellipse', triangle: 'isosceles-triangle', rtriangle: 'right-triangle', diamond: 'diamond',
    pentagon: 'pentagon', hexagon: 'hexagon', star: 'star5', heart: 'heart', plus: 'cross', chevron: 'chevron', arrow: 'right-arrow', arrowLeft: 'left-arrow',
    arrowUp: 'up-arrow', arrowDown: 'down-arrow', arrow2: 'left-right-arrow', callout: 'round-rectangular-callout', calloutRound: 'round-callout',
  };
  const NATIVE_IN = {};
  for (const key in NATIVE_OUT) NATIVE_IN[NATIVE_OUT[key]] = key;
  Object.assign(NATIVE_IN, {
    'rectangular-callout': 'callout', 'cloud-callout': 'calloutRound', octagon: 'hexagon', 'pentagon-right': 'chevron', 'up-down-arrow': 'arrow2', ring: 'ellipse',
    cloud: 'ellipse', smiley: 'ellipse', sun: 'ellipse', moon: 'ellipse', 'block-arc': 'ellipse', 'circle-pie': 'ellipse', can: 'round', star4: 'star', star6: 'star',
    star8: 'star', star12: 'star', star24: 'star', bang: 'star', 'notched-right-arrow': 'arrow', 'striped-right-arrow': 'arrow', 'flowchart-decision': 'diamond',
    'flowchart-connector': 'ellipse', 'flowchart-alternate-process': 'round', 'flowchart-terminator': 'round', 'flowchart-extract': 'triangle', 'flowchart-preparation': 'hexagon',
  });
  const nativeShape = (type) => NATIVE_IN[type] || (/callout/.test(type) ? 'callout' : /left-arrow/.test(type) ? 'arrowLeft' : /up-arrow/.test(type) ? 'arrowUp' :
    /down-arrow/.test(type) ? 'arrowDown' : /arrow/.test(type) ? 'arrow' : /star/.test(type) ? 'star' : /round/.test(type) ? 'round' : 'rect');
  /* De indeling van een dia: LibreOffice noemt ze AL<n>T<soort>, Pillar schrijft de eigen naam. */
  const LAYOUT_T = { 0: 'title', 1: 'content', 11: 'content', 3: 'two', 10: 'two', 12: 'two', 19: 'only', 20: 'blank' };
  const LAYOUT_KEYS = ['title', 'content', 'two', 'section', 'quote', 'big', 'closing', 'only', 'blank'];
  const ALIGN_IN = { start: 'left', left: 'left', center: 'center', end: 'right', right: 'right', justify: 'left' };

  /* Het pad van een OpenDocument-vorm als stappen [['M', x, y], ['L', x, y], ['C', …], ['Z']]; null als het
     formules of andere opdrachten bevat. */
  function pathSteps(d) {
    const tokens = String(d || '').trim().split(/[\s,]+/).filter(Boolean);
    const need = { M: 2, L: 2, C: 6 };
    const steps = [];
    let cmd = null;
    for (let i = 0; i < tokens.length;) {
      const t = tokens[i];
      if (/^[A-Za-z]$/.test(t)) {
        if (t === 'Z') steps.push(['Z']);
        else if (t !== 'N' && !need[t]) return null;
        cmd = need[t] ? t : null;
        i++;
        continue;
      }
      if (!cmd) return null;
      const nums = tokens.slice(i, i + need[cmd]).map(Number);
      if (nums.length < need[cmd] || nums.some((v) => !Number.isFinite(v))) return null;
      steps.push([cmd, ...nums]);
      i += need[cmd];
      if (cmd === 'M') cmd = 'L';
    }
    return steps.length ? steps : null;
  }
  /* Welke vorm van Slides dit pad is (zoals writeOdp het schrijft), of null. vw en vh: het vak van het pad. */
  function pillarShape(steps, vw, vh) {
    const tol = Math.max(vw, vh) * 0.006 + 2;
    for (const shape of D.SHAPE_KEYS) {
      if (shape === 'line') continue;
      const h = U.CALLOUT_BODY[shape] ? vh / U.CALLOUT_BODY[shape] : vh;
      const mine = pathSteps(enhancedPath(D.shapePath(shape, vw / 100, h / 100, 0), 100));
      if (!mine || mine.length !== steps.length) continue;
      if (mine.every((m, i) => m[0] === steps[i][0] && m.every((v, k) => k === 0 || Math.abs(v - steps[i][k]) <= tol))) return shape;
    }
    return null;
  }

  /* ====================== Lezen ====================== */
  async function readOdp(input, info) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (U.isOle(bytes)) throw new Error(U.PASSWORD);
    if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) throw new Error('dit is geen OpenDocument-presentatie');
    let zip;
    try {
      zip = await Z.read(bytes);
    } catch (e) {
      throw new Error(U.zipMessage(e));
    }
    const textOfFile = async (name) => {
      try {
        return zip.has(name) ? await zip.text(name) : null;
      } catch (e) {
        throw new Error(/wachtwoord/i.test(String(e && e.message)) ? U.PASSWORD : U.zipMessage(e));
      }
    };
    const manifest = await textOfFile('META-INF/manifest.xml');
    if (manifest && /encryption-data/.test(manifest)) throw new Error(U.PASSWORD);
    const parse = (s) => {
      try {
        return s ? X.parse(s) : null;
      } catch (e) {
        return null;
      }
    };
    const content = parse(await textOfFile('content.xml'));
    const styles = parse(await textOfFile('styles.xml'));
    const body = content && content.child('body');
    const pres = body && (body.child('presentation') || body.child('drawing'));
    if (!pres) {
      if (body && body.child('text')) throw new Error('dit is een tekstdocument, geen presentatie');
      if (body && body.child('spreadsheet')) throw new Error('dit is een rekenblad, geen presentatie');
      if (zip.has('ppt/presentation.xml')) throw new Error('dit is een PowerPoint-presentatie met de verkeerde extensie; geef het bestand de extensie .pptx');
      throw new Error('dit bestand bevat geen presentatie');
    }
    const pages = pres.children('page');
    if (!pages.length) throw new Error('deze presentatie bevat geen dia\u2019s');
    const dropped = {};
    const drop = (what) => (dropped[what] = (dropped[what] || 0) + 1);

    /* --- Stijlen: automatische stijlen van content.xml en styles.xml, en de gedeelde stijlen --- */
    const maps = { content: new Map(), styles: new Map(), common: new Map() };
    function indexStyles(holder, map) {
      if (!holder) return;
      for (const n of holder.children()) {
        const name = n.attr('style:name') || n.attr('draw:name');
        if (n.local === 'style') map.set(n.attr('style:family') + '|' + name, n);
        else if (n.local === 'default-style') map.set('default|' + n.attr('style:family'), n);
        else if (name) map.set(n.local + '|' + name, n);
      }
    }
    indexStyles(content.child('automatic-styles'), maps.content);
    if (styles) {
      indexStyles(styles.child('automatic-styles'), maps.styles);
      indexStyles(styles.child('styles'), maps.common);
    }
    indexStyles(content.child('styles'), maps.common);
    const find = (scope, key) => maps[scope].get(key) || maps.common.get(key) || null;
    const fontFaces = new Map();
    for (const doc of [content, styles]) {
      const decls = doc && doc.child('font-face-decls');
      if (decls) for (const f of decls.children('font-face')) fontFaces.set(f.attr('style:name'), f.attr('svg:font-family', ''));
    }
    const chains = new Map();
    function chainOf(scope, family, name) {
      const key = scope + '|' + family + '|' + name;
      if (chains.has(key)) return chains.get(key);
      const chain = [];
      let node = name ? find(scope, family + '|' + name) : null;
      while (node && !chain.includes(node) && chain.length < 20) {
        chain.push(node);
        const parent = node.attr('style:parent-style-name');
        node = parent ? maps.common.get(family + '|' + parent) || find(scope, family + '|' + parent) : null;
      }
      chains.set(key, chain);
      return chain;
    }
    const propCache = new Map();
    /* De eigenschappen van een stijl met die van de stijlen waar ze van erft; withDefault ook de standaard van de soort. */
    function props(scope, family, name, section, withDefault) {
      const key = [scope, family, name, section, withDefault ? 1 : 0].join('|');
      if (propCache.has(key)) return propCache.get(key);
      const chain = chainOf(scope, family, name).slice();
      if (withDefault) {
        const def = maps.common.get('default|' + (family === 'presentation' ? 'graphic' : family));
        if (def) chain.push(def);
      }
      const out = {};
      for (let i = chain.length - 1; i >= 0; i--) Object.assign(out, localAttrs(chain[i].child(section)));
      propCache.set(key, out);
      return out;
    }

    /* --- Diaformaat --- */
    const masterPages = new Map();
    const masterHolder = styles && styles.child('master-styles');
    if (masterHolder) for (const m of masterHolder.children('master-page')) masterPages.set(m.attr('style:name'), m);
    const masterOf = (page) => masterPages.get(page.attr('draw:master-page-name')) || null;
    const firstMaster = masterOf(pages[0]) || [...masterPages.values()][0] || null;
    const layout = firstMaster && maps.styles.get('page-layout|' + firstMaster.attr('style:page-layout-name'));
    const layoutProps = localAttrs(layout && layout.child('page-layout-properties'));
    const pw = lenCm(layoutProps['page-width']) || 28;
    const ph = lenCm(layoutProps['page-height']) || 15.75;
    const wide = Math.abs(pw / ph - 16 / 9) < Math.abs(pw / ph - 4 / 3);
    const W = wide ? 960 : 720;
    const k = Math.min(W / pw, H / ph);
    const ox = (W - pw * k) / 2;
    const oy = (H - ph * k) / 2;

    /* --- Het thema van Slides: dat van Pillar zelf als het bestand uit Pillar komt, anders licht of donker --- */
    const pageBg = (scope, styleName) => {
      const p = props(scope, 'drawing-page', styleName, 'drawing-page-properties', false);
      if (p.fill === 'solid' && cssColor(p['fill-color'])) return { hex: cssColor(p['fill-color']) };
      if (p.fill === 'gradient') {
        const g = find(scope, 'gradient|' + p['fill-gradient-name']);
        const hex = g && cssColor(g.attr('draw:start-color'));
        return hex ? { hex } : null;
      }
      if (p.fill === 'bitmap') {
        const img = find(scope, 'fill-image|' + p['fill-image-name']);
        return img ? { image: img } : null;
      }
      return null;
    };
    const masterBg = firstMaster ? pageBg('styles', firstMaster.attr('draw:style-name')) : null;
    const masterName = firstMaster ? firstMaster.attr('style:display-name') || String(firstMaster.attr('style:name', '')).replace(/_20_/g, ' ') : '';
    const own = /^Pillar (.+)$/.exec(masterName);
    const ownKey = own && Object.keys(THEMES).find((key) => THEMES[key].name === own[1]);
    const pillar = !!ownKey;
    const themeKey = ownKey || (masterBg && masterBg.hex && isDark(masterBg.hex) ? 'nacht' : 'krijt');
    const th = THEMES[themeKey];

    /* --- Tekst --- */
    /* layers: de tekst-eigenschappen van dichtbij (de tekst zelf) naar ver weg (de vorm, de standaard). */
    function runStyle(layers, env) {
      const get = (name) => {
        for (const l of layers) if (l[name] != null) return l[name];
        return null;
      };
      let scale = 1;
      let size = null;
      for (const l of layers) {
        const v = l['font-size'];
        if (v == null) continue;
        const p = /^([\d.]+)%$/.exec(v);
        if (p) scale *= +p[1] / 100;
        else if (lenCm(v) != null) {
          size = lenCm(v);
          break;
        }
      }
      const out = { fs: r2((size == null ? 18 * UNITS.pt : size) * scale * k) };
      const weight = get('font-weight');
      out.b = weight === 'bold' || +weight >= 600;
      out.i = /italic|oblique/.test(get('font-style') || '');
      const under = get('text-underline-style');
      out.u = !!under && under !== 'none';
      const colored = layers.find((l) => l.color != null || l['use-window-font-color'] === 'true');
      const hex = colored && colored.color != null ? cssColor(colored.color) : null;
      out.color = hex || (isDark(env.textBg || env.bg) ? '#ffffff' : '#000000');
      const a = hex ? pctOf(colored.opacity) : null;
      if (a != null && a < 1 && a > 0) out.a = a;
      const name = get('font-name');
      if (name === 'Thema-titel' || name === 'Thema-tekst') out.font = null;
      else out.font = U.fontKey(name ? fontFaces.get(name) || name : get('font-family'));
      return out;
    }
    const plainText = (node) => {
      let out = '';
      for (const c of node.kids) {
        if (typeof c === 'string') out += c;
        else if (c.local === 's') out += ' '.repeat(Math.max(1, c.num('text:c', 1)));
        else if (c.local === 'tab') out += ' ';
        else if (c.local === 'line-break') out += '\n';
        else if (c.local !== 'annotation' && c.local !== 'note') out += plainText(c);
      }
      return out;
    };
    /* Het soort lijst op dit niveau: 'ul', 'ol' of null (een lijst zonder teken, zo bewaart LibreOffice gewone alinea's). */
    function listKind(scope, styleName, level, st) {
      let node = styleName ? find(scope, 'list-style|' + styleName) : null;
      if (!node && st) {
        for (const s of st.chain) {
          const gp = s.child('graphic-properties');
          node = gp && gp.child('list-style');
          if (node) break;
        }
      }
      if (!node) return styleName ? null : 'ul';
      const lv = node.children().find((c) => c.attr('text:level') === String(level));
      if (!lv) return null;
      if (lv.local === 'list-level-style-number') return lv.attr('style:num-format', '') ? 'ol' : null;
      if (lv.local === 'list-level-style-bullet') return (lv.attr('text:bullet-char', '\u2022') || '').trim() ? 'ul' : null;
      return lv.local === 'list-level-style-image' ? 'ul' : null;
    }
    /* De alinea's in een tekstvak, vorm of cel. st = de stijl van de vorm (of null), extra = lagen tussen alinea en vorm. */
    function textOf(holder, st, env, extra) {
      const scope = env.scope;
      const shapeText = st ? st.text : [];
      const shapePara = st ? st.para : [];
      const outline = st && st.outline;
      const paras = [];
      let firstList = null;
      function runsOf(node, layers, runs) {
        for (const c of node.kids) {
          if (typeof c === 'string') {
            if (c) runs.push({ t: c, ...runStyle(layers, env) });
          } else if (c.local === 's') runs.push({ t: ' '.repeat(Math.max(1, c.num('text:c', 1))), ...runStyle(layers, env) });
          else if (c.local === 'tab') runs.push({ t: ' ', ...runStyle(layers, env) });
          else if (c.local === 'line-break') runs.push({ br: true });
          else if (c.local === 'span' || c.local === 'a') {
            const name = c.attr('text:style-name');
            runsOf(c, name ? [props(scope, 'text', name, 'text-properties', false), ...layers] : layers, runs);
          } else if (c.local !== 'annotation' && c.local !== 'note' && c.local !== 'soft-page-break') {
            const s = plainText(c);
            if (s) runs.push({ t: s, ...runStyle(layers, env) });
          }
        }
      }
      function para(p, list, lvl) {
        const name = p.attr('text:style-name');
        const pp = name ? props(scope, 'paragraph', name, 'paragraph-properties', false) : {};
        const layers = [];
        if (name) layers.push(props(scope, 'paragraph', name, 'text-properties', false));
        if (outline && lvl > 0) layers.push(props(scope, 'presentation', outline + (lvl + 1), 'text-properties', false));
        layers.push(...(extra || []), ...shapeText);
        const runs = [];
        runsOf(p, layers, runs);
        /* Tekst uit een bestand kan regeleinden en inspringing van de XML bevatten. */
        for (const r of runs) if (r.t) r.t = r.t.replace(/[\t\r\n]+/g, ' ');
        const filled = runs.some((r) => r.t && r.t.trim());
        const al = ALIGN_IN[pp['text-align']] || ALIGN_IN[(shapePara.find((l) => l['text-align']) || {})['text-align']] || 'left';
        if (firstList == null) firstList = list || '';
        paras.push({ al, list: filled ? list : null, lvl: Math.max(0, lvl), runs: runs.filter((r) => r.br || r.t), base: runStyle(layers, env) });
      }
      function walk(node, listStyle, level) {
        for (const c of node.children()) {
          if (c.local === 'p' || c.local === 'h') para(c, level ? listKind(scope, listStyle, level, st) : null, level - 1);
          else if (c.local === 'list') {
            const name = c.attr('text:style-name') || listStyle;
            for (const item of c.children()) {
              if (item.local === 'list-item') walk(item, name, level + 1);
              else if (item.local === 'list-header') walk(item, '\u0000', level + 1);
            }
          }
        }
      }
      walk(holder, null, 0);
      while (paras.length && !paras[paras.length - 1].runs.some((r) => r.t)) paras.pop();
      const first = paras[0];
      return { paras, bullets: firstList === 'ul' || firstList === 'ol', base: first ? { ...first.base, al: first.al } : { ...runStyle(shapeText, env), al: 'left' } };
    }
    /* Zet de tekst en de opmaak ervan in een element. def = wat Slides zelf zou kiezen. */
    function applyText(el, text, def) {
      const filled = text.paras.some((p) => p.runs.some((r) => r.t));
      const sum = filled ? U.summarize(text.paras) : { ...text.base, a: text.base.a == null ? 1 : text.base.a };
      if (sum.fs == null) sum.fs = text.base.fs;
      if (!sum.color) sum.color = text.base.color;
      el.html = filled ? U.parasToHtml(text.paras, sum) : '';
      el.fs = clamp(r1(sum.fs), 6, 300);
      if (sum.color && sum.color !== def.color) el.color = sum.color;
      if (sum.al !== def.al) el.al = sum.al;
      if (!!sum.b !== !!def.b) el.b = !!sum.b;
      if (sum.i) el.i = true;
      if (sum.u) el.u = true;
      if (sum.font) el.font = sum.font;
      return sum;
    }

    /* --- Plaats en stijl van een vorm --- */
    function geometry(n) {
      let w = lenCm(n.attr('svg:width')) || 0;
      let h = lenCm(n.attr('svg:height')) || 0;
      let cx = (lenCm(n.attr('svg:x')) || 0) + w / 2;
      let cy = (lenCm(n.attr('svg:y')) || 0) + h / 2;
      let rot = 0;
      const re = /(rotate|translate|scale|matrix)\s*\(([^)]*)\)/g;
      let m;
      while ((m = re.exec(n.attr('draw:transform', '')))) {
        const args = m[2].trim().split(/[\s,]+/);
        if (m[1] === 'rotate') {
          const a = (parseFloat(args[0]) || 0) * (/deg/.test(args[0]) ? Math.PI / 180 : 1);
          const c = Math.cos(a);
          const s = Math.sin(a);
          [cx, cy] = [cx * c + cy * s, -cx * s + cy * c];
          rot -= (a * 180) / Math.PI;
        } else if (m[1] === 'translate') {
          cx += lenCm(args[0]) || 0;
          cy += lenCm(args[1]) || 0;
        } else if (m[1] === 'scale') {
          const sx = parseFloat(args[0]) || 1;
          const sy = args.length > 1 ? parseFloat(args[1]) || 1 : sx;
          cx *= sx;
          cy *= sy;
          w *= Math.abs(sx);
          h *= Math.abs(sy);
        } else {
          const [a, b, c, d] = args.slice(0, 4).map((v) => parseFloat(v) || 0);
          [cx, cy] = [a * cx + c * cy + (lenCm(args[4]) || 0), b * cx + d * cy + (lenCm(args[5]) || 0)];
          rot += (Math.atan2(b, a) * 180) / Math.PI;
          w *= Math.hypot(a, b) || 1;
          h *= Math.hypot(c, d) || 1;
        }
      }
      return { x: ox + (cx - w / 2) * k, y: oy + (cy - h / 2) * k, w: w * k, h: h * k, rot };
    }
    const boxOf = (b) => {
      const out = { x: r1(b.x), y: r1(b.y), w: r1(Math.max(0, b.w)), h: r1(Math.max(0, b.h)) };
      const rot = U.normRot(b.rot || 0);
      if (rot) out.rot = rot;
      return out;
    };
    function styleOf(n, env) {
      const pres = n.attr('presentation:style-name');
      const family = pres ? 'presentation' : 'graphic';
      const name = pres || n.attr('draw:style-name');
      const chain = chainOf(env.scope, family, name);
      const textStyle = n.attr('draw:text-style-name');
      const parent = chain.map((s) => s.attr('style:name', '')).find((s) => /-outline1$/.test(s));
      return {
        chain, g: props(env.scope, family, name, 'graphic-properties', true),
        text: [textStyle ? props(env.scope, 'paragraph', textStyle, 'text-properties', false) : {}, props(env.scope, family, name, 'text-properties', true)],
        para: [textStyle ? props(env.scope, 'paragraph', textStyle, 'paragraph-properties', false) : {}, props(env.scope, family, name, 'paragraph-properties', true)],
        outline: parent ? parent.replace(/1$/, '') : null,
      };
    }
    function fillOf(g, scope) {
      if (g.fill === 'solid' || (g.fill == null && g['fill-color'])) return cssColor(g['fill-color']);
      if (g.fill === 'gradient') {
        const grad = find(scope, 'gradient|' + g['fill-gradient-name']);
        return (grad && cssColor(grad.attr('draw:start-color'))) || null;
      }
      if (g.fill === 'hatch') return cssColor(g['fill-color']);
      return null;
    }
    function strokeOf(g) {
      if (!g.stroke || g.stroke === 'none') return null;
      const out = { hex: cssColor(g['stroke-color']) || '#000000', sw: clamp(r1((lenCm(g['stroke-width']) || 0) * k), 1, 40), a: pctOf(g['stroke-opacity']) };
      if (g.stroke === 'dash') out.dash = /dot|stip|punkt/i.test(g['stroke-dash'] || '') && !/dash|streep/i.test(g['stroke-dash'] || '') ? 'dot' : 'dash';
      return out;
    }
    const VA = { top: 'top', middle: 'middle', bottom: 'bottom', justify: 'top' };
    const push = (env, el) => {
      if (env.group) el.group = env.group;
      if (env.deco) el.deco = true;
      env.out.push(el);
    };

    /* --- Tekstvakken en vormen --- */
    function emit(n, st, box, shape, text, env, o) {
      const fill = fillOf(st.g, env.scope);
      const line = strokeOf(st.g);
      const hasText = text.paras.some((p) => p.runs.some((r) => r.t));
      const op = pctOf(st.g.opacity);
      const shadow = st.g.shadow === 'visible';
      if (!fill && !line && !hasText && !o.keep) return;
      const va = VA[st.g['textarea-vertical-align']] || 'top';
      if (!line && shape === 'rect' && (o.frame || !fill)) {
        const el = { id: uid(), type: 'text', ...boxOf(box) };
        if (fill) el.fill = fill;
        if (o.title) el.role = 'title';
        const sum = applyText(el, text, { color: th.fg, al: 'left', b: !!o.title });
        if (va !== 'top') el.va = va;
        if (text.bullets && (!hasText || text.paras.every((p) => p.list || !p.runs.length))) el.bullets = true;
        if (sum.a < 1) {
          if (!el.color && Math.abs(sum.a - 0.72) < 0.02) el.muted = true;
          else el.op = clamp(r2(sum.a), 0.05, 1);
        } else if (fill && op != null && op < 1) el.op = clamp(r2(op), 0.05, 1);
        /* Tekst die niet afbreekt, krijgt de ruimte die ze nodig heeft. */
        if (hasText && st.g['wrap-option'] === 'no-wrap' && !el.rot) {
          const need = Math.max(...text.paras.map((p) => p.runs.reduce((n, r) => n + (r.t ? r.t.length * (r.fs || el.fs) * 0.56 : 0), 0))) + 18;
          if (need > el.w) {
            const al = el.al || 'left';
            if (al === 'center') el.x = r1(el.x - (need - el.w) / 2);
            else if (al === 'right') el.x = r1(el.x - (need - el.w));
            el.w = r1(need);
          }
        }
        if (shadow) el.shadow = true;
        push(env, el);
        return;
      }
      let b = { ...box };
      if (U.CALLOUT_BODY[shape]) b = U.calloutFull(b, U.CALLOUT_BODY[shape], b.rot);
      /* In een .odp valt de lijn half buiten het vak, in Slides erbinnen. */
      if (line) b = { ...b, x: b.x - line.sw / 2, y: b.y - line.sw / 2, w: b.w + line.sw, h: b.h + line.sw };
      const el = { id: uid(), type: 'shape', shape, ...boxOf(b) };
      if (!fill) el.fill = 'none';
      else if (fill !== th.accent) el.fill = fill;
      if (line) {
        el.stroke = line.hex;
        el.sw = line.sw;
        if (line.dash) el.dash = line.dash;
      }
      if (hasText) {
        applyText(el, text, { color: fill ? D.contrast(fill) : th.fg, al: 'center', b: false });
        if (el.fs === 20) delete el.fs;
        if (va !== 'middle') el.va = va;
      }
      const a = fill ? op : line && line.a;
      if (a != null && a < 1) el.op = clamp(r2(a), 0.05, 1);
      if (shadow) el.shadow = true;
      push(env, el);
    }

    function readLine(n, st, env) {
      const line = strokeOf(st.g);
      if (!line) return;
      const p1 = [ox + (lenCm(n.attr('svg:x1')) || 0) * k, oy + (lenCm(n.attr('svg:y1')) || 0) * k];
      const p2 = [ox + (lenCm(n.attr('svg:x2')) || 0) * k, oy + (lenCm(n.attr('svg:y2')) || 0) * k];
      const el = {
        id: uid(), type: 'shape', shape: 'line', x: r1(Math.min(p1[0], p2[0])), y: r1(Math.min(p1[1], p2[1])),
        w: r1(Math.abs(p1[0] - p2[0])), h: r1(Math.abs(p1[1] - p2[1])), stroke: line.hex, sw: line.sw,
      };
      if (p1[0] > p2[0]) el.fx = true;
      if (p1[1] > p2[1]) el.fy = true;
      if (line.dash) el.dash = line.dash;
      const start = !!st.g['marker-start'];
      const end = !!st.g['marker-end'];
      el.heads = start && end ? 'both' : end ? 'end' : start ? 'start' : 'none';
      if (el.stroke === th.accent) delete el.stroke;
      if (line.a != null && line.a < 1) el.op = clamp(r2(line.a), 0.05, 1);
      if (st.g.shadow === 'visible') el.shadow = true;
      push(env, el);
    }

    /* Een vrije vorm (veelhoek of pad) wordt een tekening. */
    function readPath(n, st, box, env) {
      const vb = (n.attr('svg:viewBox') || '').trim().split(/[\s,]+/).map(Number);
      let d = n.attr('svg:d');
      if (!d && n.attr('draw:points')) d = 'M' + n.attr('draw:points').trim().split(/\s+/).join('L') + (n.local === 'polygon' ? 'Z' : '');
      if (!d || vb.length !== 4 || !(vb[2] > 0) || !(vb[3] > 0) || !(box.w > 0) || !(box.h > 0)) return;
      const fill = n.local === 'polyline' ? null : fillOf(st.g, env.scope);
      const line = strokeOf(st.g);
      if (!fill && !line) return;
      const sw = line ? (line.sw * vb[2]) / box.w : 0;
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + [vb[0] - sw / 2, vb[1] - sw / 2, vb[2] + sw, vb[3] + sw].map(r1).join(' ') + '" preserveAspectRatio="none">' +
        '<path d="' + esc(d) + '" fill="' + (fill || 'none') + '" fill-rule="evenodd"' + (line ? ' stroke="' + line.hex + '" stroke-width="' + r1(sw) + '" stroke-linejoin="round"' : '') + '/></svg>';
      const grow = line ? line.sw : 0;
      const el = { id: uid(), type: 'image', ...boxOf({ ...box, x: box.x - grow / 2, y: box.y - grow / 2, w: box.w + grow, h: box.h + grow }), src: U.svgUrl(svg) };
      if (st.g.shadow === 'visible') el.shadow = true;
      push(env, el);
    }

    function readShape(n, env) {
      const st = styleOf(n, env);
      if (n.local === 'line' || n.local === 'connector' || n.local === 'measure') return readLine(n, st, env);
      let box = geometry(n);
      if (n.local === 'polygon' || n.local === 'polyline' || n.local === 'path') return readPath(n, st, box, env);
      const eg = n.child('enhanced-geometry');
      const type = eg ? eg.attr('draw:type', '') : '';
      let shape = 'rect';
      if (n.local === 'ellipse' || n.local === 'circle') shape = 'ellipse';
      else if (n.local === 'rect') shape = (lenCm(n.attr('draw:corner-radius')) || 0) > 0 ? 'round' : 'rect';
      else if (type.startsWith('ooxml-')) {
        const name = type.slice(6);
        if (U.isLinePreset(name)) return;
        shape = U.shapeOfPreset(name);
        if (name === 'upDownArrow') box = { ...box, x: box.x + box.w / 2 - box.h / 2, y: box.y + box.h / 2 - box.w / 2, w: box.h, h: box.w, rot: box.rot + 90 };
      } else if (type === 'non-primitive' || !type) {
        const vb = eg ? (eg.attr('svg:viewBox') || '').trim().split(/[\s,]+/).map(Number) : [];
        const steps = eg && vb.length === 4 && vb[2] > 0 && vb[3] > 0 && !vb[0] && !vb[1] ? pathSteps(eg.attr('draw:enhanced-path')) : null;
        const known = steps && pillarShape(steps, vb[2], vb[3]);
        if (known) shape = known;
        else if (steps && !plainText(n).trim()) {
          /* Een vrije vorm zonder tekst wordt een tekening met hetzelfde pad. */
          const d = steps.map((q) => q[0] + q.slice(1).join(' ')).join('');
          return readPath({ local: 'path', attr: (name, fb) => (name === 'svg:viewBox' ? vb.join(' ') : name === 'svg:d' ? d : fb) }, st, box, env);
        }
      } else if (type) {
        shape = nativeShape(type);
        if (type === 'up-down-arrow') box = { ...box, x: box.x + box.w / 2 - box.h / 2, y: box.y + box.h / 2 - box.w / 2, w: box.h, h: box.w, rot: box.rot + 90 };
      }
      let flipH = eg && eg.attr('draw:mirror-horizontal') === 'true';
      if (eg && eg.attr('draw:mirror-vertical') === 'true') {
        box.rot += 180;
        flipH = !flipH;
      }
      if (flipH && U.MIRROR[shape]) shape = U.MIRROR[shape];
      const fill = fillOf(st.g, env.scope);
      const text = textOf(n, st, { ...env, textBg: fill || env.bg });
      emit(n, st, box, shape, text, env, { title: pillar && /^Titel /.test(n.attr('draw:name', '')) });
    }

    /* --- Afbeeldingen --- */
    const dataUrls = new Map();
    async function readImage(images, st, box, env, what) {
      let missing = null;
      for (const im of images) {
        const href = im.attr('xlink:href');
        let data = null;
        let key = null;
        if (href && /^https?:/i.test(href)) {
          push(env, { id: uid(), type: 'image', ...boxOf(box), src: href });
          return true;
        }
        if (href) {
          key = U.resolvePath('', href.replace(/^\.\//, ''));
          data = zip.has(key) ? await zip.bytes(key) : null;
        } else if (im.child('binary-data')) data = Z.fromBase64(im.child('binary-data').text().replace(/\s+/g, ''));
        if (!data || !data.length) continue;
        const kind = U.imageKind(data);
        if (!U.SHOWN[kind]) {
          missing = missing || what || kind || (/\.([a-z0-9]+)$/i.exec(href || '') || [])[1] || 'onbekend';
          continue;
        }
        let src = key && dataUrls.get(key);
        if (!src) {
          src = 'data:' + U.SHOWN[kind] + ';base64,' + Z.toBase64(data);
          if (key) dataUrls.set(key, src);
        }
        const el = { id: uid(), type: 'image', ...boxOf(box), src };
        /* Bijsnijden staat er als lengte per kant, gemeten aan de afbeelding op ware grootte. */
        const clip = /rect\(([^)]*)\)/.exec(st.g.clip || '');
        const size = clip && U.imageSize(data);
        if (size && size.w && size.h) {
          const [t, r, b, l] = clip[1].split(/[\s,]+/).filter(Boolean).map((v) => lenCm(v) || 0);
          const nw = (size.w / size.dpi) * 2.54;
          const nh = (size.h / size.dpi) * 2.54;
          const f = (v) => clamp(Math.round(v * 10000) / 10000, 0, 0.95);
          const crop = { l: f(l / nw), t: f(t / nh), r: f(r / nw), b: f(b / nh) };
          if (crop.l + crop.t + crop.r + crop.b > 0.0005 && crop.l + crop.r < 0.95 && crop.t + crop.b < 0.95) el.crop = crop;
        }
        const op = pctOf(st.g['image-opacity']);
        if (op != null && op < 1) el.op = clamp(r2(op), 0.05, 1);
        if (st.g.shadow === 'visible') el.shadow = true;
        push(env, el);
        return true;
      }
      if (missing) {
        drop('afbeeldingen');
        push(env, U.missingImage(boxOf(box), missing));
        return true;
      }
      return false;
    }

    /* --- Tabellen --- */
    function readTable(table, st, box, env) {
      const scope = env.scope;
      const widths = [];
      for (const c of table.findAll('table-column')) {
        const w = lenCm(props(scope, 'table-column', c.attr('table:style-name'), 'table-column-properties', false)['column-width']) || 1;
        for (let i = Math.min(50, c.num('table:number-columns-repeated', 1)); i > 0; i--) widths.push(w);
      }
      const rows = [];
      for (const tr of table.findAll('table-row')) {
        const row = [];
        for (const tc of tr.children()) {
          if (tc.local !== 'table-cell' && tc.local !== 'covered-table-cell') continue;
          const name = tc.attr('table:style-name') || tr.attr('table:default-cell-style-name');
          const gp = props(scope, 'table-cell', name, 'graphic-properties', false);
          const fill = fillOf(gp, scope) || cssColor(props(scope, 'table-cell', name, 'table-cell-properties', false)['background-color']);
          const text = textOf(tc, st, { ...env, textBg: fill || env.bg }, [props(scope, 'table-cell', name, 'text-properties', false)]);
          for (let i = Math.min(50, tc.num('table:number-columns-repeated', 1)); i > 0; i--) row.push({ paras: text.paras, fill });
        }
        if (row.length) rows.push(row);
      }
      if (!rows.length) return;
      const cols = Math.max(...rows.map((r) => r.length));
      while (widths.length < cols) widths.push(widths[widths.length - 1] || 1);
      widths.length = cols;
      const all = U.summarize(rows.flat().flatMap((c) => c.paras));
      const head = table.attr('table:use-first-row-styles') === 'true';
      const band = table.attr('table:use-banding-rows-styles') === 'true';
      const el = { id: uid(), type: 'table', ...boxOf({ ...box, rot: 0 }) };
      const bandFill = mix(env.bg, th.fg, 0.08);
      el.cells = rows.map((row, r) => row.map((c) => {
        const top = head && r === 0;
        const ownFill = top ? th.accent : band && (r - (head ? 1 : 0)) % 2 === 1 ? bandFill : null;
        const filled = c.fill && c.fill !== ownFill && c.fill !== env.bg ? c.fill : null;
        const sum = U.summarize(c.paras);
        /* Slides kleurt de tekst in een gevulde cel en in de kopregel zelf, en zet de kopregel vet. */
        const base = { fs: all.fs, al: sum.al, b: top, i: false, u: false, font: all.font, color: filled ? D.contrast(filled) : top ? D.contrast(th.accent) : all.color };
        const cell = { html: U.parasToHtml(c.paras.map((p) => ({ ...p, al: sum.al, runs: top ? p.runs.map((x) => (x.br ? x : { ...x, b: true })) : p.runs })), base) };
        if (sum.al !== 'left') cell.al = sum.al;
        if (filled) cell.fill = filled;
        return cell;
      }));
      const total = widths.reduce((s, v) => s + v, 0);
      el.cw = widths.map((v) => v / total);
      el.head = head;
      el.band = band;
      el.fs = clamp(r1(all.fs || 18), 6, 120);
      if (all.font) el.font = all.font;
      if (all.color && all.color !== th.fg) el.color = all.color;
      D.fixTable(el);
      push(env, el);
    }

    /* --- Grafieken: een eigen documentje in de zip, met de gegevens in een tabel --- */
    async function readChart(object, box, env) {
      const dir = U.resolvePath('', (object.attr('xlink:href') || '').replace(/^\.\//, '').replace(/\/$/, ''));
      const doc = dir ? parse(await textOfFile(dir + '/content.xml')) : null;
      const chart = doc && doc.path('body', 'chart', 'chart');
      const plot = chart && chart.child('plot-area');
      const table = chart && chart.child('table');
      if (!plot || !table) return false;
      const cmap = new Map();
      indexStyles(doc.child('automatic-styles'), cmap);
      const cp = (name, section) => localAttrs(cmap.get('chart|' + name) && cmap.get('chart|' + name).child(section));
      const cls = String(chart.attr('chart:class', '')).replace(/^chart:/, '');
      const plotProps = cp(plot.attr('chart:style-name'), 'chart-properties');
      const kind = cls === 'circle' || cls === 'ring' ? 'pie' : cls === 'bar' ? (plotProps.vertical === 'true' ? 'bar' : 'column') : 'line';
      const grid = table.findAll('table-row').map((tr) => tr.children('table-cell').map((tc) => ({ text: plainText(tc).trim(), value: tc.attr('office:value') })));
      if (grid.length < 2) return false;
      const colOf = (addr) => {
        const m = /\$?([A-Z]+)\$?\d+/.exec(String(addr || '').split('.').pop() || '');
        return m ? m[1].split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : -1;
      };
      const pal = U.paletteOf(th);
      const bodyRows = grid.slice(1);
      let series = plot.children('series').map((s, i) => {
        const col = colOf(s.attr('chart:values-cell-range-address'));
        if (col < 1) return null;
        const out = { name: (grid[0][col] && grid[0][col].text) || 'Reeks ' + (i + 1), values: bodyRows.map((r) => (r[col] && Number.isFinite(+r[col].value) ? +r[col].value : 0)) };
        const gp = cp(s.attr('chart:style-name'), 'graphic-properties');
        const hex = cssColor(kind === 'line' ? gp['stroke-color'] : gp['fill-color']);
        if (kind !== 'pie' && hex && hex !== pal[i % pal.length]) out.color = hex;
        return out;
      }).filter(Boolean);
      if (!series.length) series = grid[0].slice(1).map((c, i) => ({ name: c.text || 'Reeks ' + (i + 1), values: bodyRows.map((r) => (r[i + 1] && Number.isFinite(+r[i + 1].value) ? +r[i + 1].value : 0)) }));
      if (!series.length) return false;
      const cats = bodyRows.map((r, i) => (r[0] && r[0].text) || String(i + 1));
      /* In LibreOffice staat de eerste categorie van een staafgrafiek onderaan, in Slides bovenaan. */
      const xAxis = plot.children('axis').find((a) => a.attr('chart:dimension') === 'x');
      if (kind === 'bar' && cp(xAxis && xAxis.attr('chart:style-name'), 'chart-properties')['reverse-direction'] !== 'true') {
        cats.reverse();
        for (const s of series) s.values.reverse();
      }
      const labelled = [plot, ...plot.children('series')].some((n) => /value|percentage/.test(cp(n.attr('chart:style-name'), 'chart-properties')['data-label-number'] || ''));
      const el = {
        id: uid(), type: 'chart', ...boxOf({ ...box, rot: 0 }), kind, title: chart.child('title') ? plainText(chart.child('title')).trim() : '',
        cats, series, legend: !!chart.child('legend'), labels: labelled,
      };
      D.fixChart(el);
      push(env, el);
      return true;
    }

    async function readFrame(n, env) {
      const cls = n.attr('presentation:class');
      /* Voettekst en dianummer staan soms als vak op de dia zelf (zo zet LibreOffice een PowerPoint-bestand om). */
      if (cls === 'footer' && env.foot && n.child('text-box')) env.foot.text = plainText(n.child('text-box')).trim() || env.foot.text;
      if (cls === 'page-number' && env.foot && n.find('page-number')) env.foot.num = true;
      if (cls && (env.deco || /^(page-number|footer|header|date-time|notes|page|handout)$/.test(cls))) return;
      const st = styleOf(n, env);
      const box = geometry(n);
      const table = n.child('table');
      const object = n.child('object') || n.child('object-ole');
      const images = n.children('image');
      const textBox = n.child('text-box');
      const empty = n.attr('presentation:placeholder') === 'true';
      if (table) return readTable(table, st, box, env);
      if (object && object.local === 'object' && (await readChart(object, box, env))) return;
      if (images.length && !empty && (await readImage(images, st, box, env, object ? 'ingesloten object' : null))) return;
      if (object) return drop('ingesloten objecten');
      if (!textBox) return;
      const titled = cls === 'title' || (pillar && /^Titel /.test(n.attr('draw:name', '')));
      const fill = fillOf(st.g, env.scope);
      const text = empty ? { paras: [], bullets: cls === 'outline', base: { ...runStyle(st.text, env), al: ALIGN_IN[(st.para.find((l) => l['text-align']) || {})['text-align']] || 'left' } }
        : textOf(textBox, st, { ...env, textBg: fill || env.bg });
      emit(n, st, box, 'rect', text, env, { frame: true, title: titled, keep: pillar || /^(title|subtitle|outline)$/.test(cls || '') });
    }

    async function readNode(n, env) {
      if (n.local === 'g') {
        const inner = { ...env, group: env.group || uid(), out: [] };
        for (const c of n.children()) await readNode(c, inner);
        if (inner.out.length === 1 && !env.group) delete inner.out[0].group;
        env.out.push(...inner.out);
      } else if (n.local === 'frame') await readFrame(n, env);
      else if (/^(custom-shape|rect|ellipse|circle|line|connector|measure|polygon|polyline|path)$/.test(n.local)) readShape(n, env);
      else if (n.local === 'par' || n.local === 'animations') {
        /* Een animatie wijst een onderdeel van de dia aan; zonder doel is het alleen de overgang van de dia. */
        const aimed = (node) => node.children().some((c) => c.attr('smil:targetElement') != null || c.attr('draw:shape-id') != null || aimed(c));
        if (aimed(n)) drop('alle animaties');
      }
      else if (n.local === 'control' || n.local === 'caption' || n.local === 'scene') drop('overige onderdelen');
    }

    /* --- Overgang, notities, voettekst --- */
    function transitionOf(dp) {
      const type = dp.type;
      if (!type || type === 'none') return null;
      const out = { type: /push|slide/i.test(type) ? 'push' : /fade|dissolve/i.test(type) ? 'fade' : /iris|ellipse|zoom|fan|clock|pinWheel/i.test(type) ? 'zoom' : 'wipe' };
      out.dur = { slow: 1, medium: 0.75, fast: 0.5 }[dp['transition-speed']] || 0.75;
      const sub = dp.subtype || '';
      const back = dp.direction === 'reverse';
      if (out.type === 'push') out.dir = { fromLeft: 'right', fromRight: 'left', fromTop: 'down', fromBottom: 'up' }[sub] || 'left';
      if (out.type === 'wipe') out.dir = /top|vertical/i.test(sub) ? (back ? 'up' : 'down') : back ? 'left' : 'right';
      return D.fixTransition(out);
    }
    function notesOf(page) {
      const notes = page.child('notes');
      const frame = notes && notes.children('frame').find((f) => f.attr('presentation:class') === 'notes');
      const box = frame && frame.child('text-box');
      return box ? box.findAll('p').map((p) => plainText(p).replace(/[\t\r]+/g, ' ')).join('\n').trim() : '';
    }
    const footers = new Map();
    for (const d of pres.children('footer-decl')) footers.set(d.attr('presentation:name'), plainText(d).trim());

    /* --- De dia's --- */
    const data = { theme: themeKey, slides: [] };
    if (!wide) data.size = '4:3';
    const feet = [];
    for (const page of pages) {
      const dp = props('content', 'drawing-page', page.attr('draw:style-name'), 'drawing-page-properties', false);
      const master = masterOf(page);
      const bg = pageBg('content', page.attr('draw:style-name')) || (master && pageBg('styles', master.attr('draw:style-name'))) || { hex: '#ffffff' };
      const bgHex = bg.hex || '#ffffff';
      const slide = { id: uid(), bg: bgHex === th.bg ? null : bgHex, notes: notesOf(page), els: [] };
      const env = { scope: 'content', out: slide.els, group: null, deco: false, bg: bgHex, foot: { text: '', num: false } };
      if (bg.image) {
        const fake = { g: {} };
        await readImage([bg.image], fake, { x: 0, y: 0, w: W, h: H, rot: 0 }, { ...env, deco: true });
      }
      /* Wat op het diamodel getekend is (logo's, balken) hoort bij het beeld van elke dia. */
      if (master && dp['background-objects-visible'] !== 'false') {
        for (const n of master.children()) await readNode(n, { ...env, scope: 'styles', deco: true, foot: null });
      }
      for (const n of page.children()) await readNode(n, env);
      const pl = page.attr('presentation:presentation-page-layout-name', '');
      const lay = /^Pillar-/.test(pl) ? pl.slice(7) : LAYOUT_T[(/^AL\d+T(\d+)$/.exec(pl) || [])[1]];
      if (LAYOUT_KEYS.includes(lay)) slide.layout = lay;
      if (dp.visibility === 'hidden') slide.hidden = true;
      const trans = transitionOf(dp);
      if (trans) slide.trans = trans;
      feet.push({
        text: (dp['display-footer'] === 'true' && footers.get(page.attr('presentation:use-footer-name'))) || env.foot.text,
        num: dp['display-page-number'] === 'true' || env.foot.num, title: slide.layout === 'title',
      });
      data.slides.push(slide);
    }
    const withFoot = feet.filter((f) => f.text || f.num);
    if (withFoot.length) data.footer = { text: (withFoot.find((f) => f.text) || {}).text || '', num: withFoot.some((f) => f.num), skipTitle: !withFoot.some((f) => f.title) };
    Object.defineProperty(data, 'dropped', { value: dropped, enumerable: false });
    U.giveNotes(info, dropped);
    return data;
  }

  /* ====================== Schrijven ====================== */
  const NS = {
    'xmlns:office': 'urn:oasis:names:tc:opendocument:xmlns:office:1.0', 'xmlns:style': 'urn:oasis:names:tc:opendocument:xmlns:style:1.0',
    'xmlns:text': 'urn:oasis:names:tc:opendocument:xmlns:text:1.0', 'xmlns:table': 'urn:oasis:names:tc:opendocument:xmlns:table:1.0',
    'xmlns:draw': 'urn:oasis:names:tc:opendocument:xmlns:drawing:1.0', 'xmlns:fo': 'urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0',
    'xmlns:xlink': 'http://www.w3.org/1999/xlink', 'xmlns:dc': 'http://purl.org/dc/elements/1.1/', 'xmlns:meta': 'urn:oasis:names:tc:opendocument:xmlns:meta:1.0',
    'xmlns:number': 'urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0', 'xmlns:presentation': 'urn:oasis:names:tc:opendocument:xmlns:presentation:1.0',
    'xmlns:svg': 'urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0', 'xmlns:chart': 'urn:oasis:names:tc:opendocument:xmlns:chart:1.0',
    'xmlns:smil': 'urn:oasis:names:tc:opendocument:xmlns:smil-compatible:1.0', 'xmlns:anim': 'urn:oasis:names:tc:opendocument:xmlns:animation:1.0',
    'xmlns:loext': 'urn:org:documentfoundation:names:experimental:office:xmlns:loext:1.0', 'office:version': '1.3',
  };
  const pct = (v) => Math.round(clamp(v, 0, 1) * 100) + '%';

  /* Een boog uit een SVG-pad als bezierkrommen: [[x1, y1, x2, y2, x, y], …]. */
  function arcToCubics(x1, y1, rx, ry, large, sweep, x2, y2) {
    rx = Math.abs(rx);
    ry = Math.abs(ry);
    if (!rx || !ry || (x1 === x2 && y1 === y2)) return [[x1, y1, x2, y2, x2, y2]];
    const dx = (x1 - x2) / 2;
    const dy = (y1 - y2) / 2;
    const lambda = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
    if (lambda > 1) {
      rx *= Math.sqrt(lambda);
      ry *= Math.sqrt(lambda);
    }
    const sign = large === sweep ? -1 : 1;
    const num = Math.max(0, rx * rx * ry * ry - rx * rx * dy * dy - ry * ry * dx * dx);
    const co = sign * Math.sqrt(num / (rx * rx * dy * dy + ry * ry * dx * dx || 1));
    const cxp = (co * rx * dy) / ry;
    const cyp = (-co * ry * dx) / rx;
    const cx = cxp + (x1 + x2) / 2;
    const cy = cyp + (y1 + y2) / 2;
    const a1 = Math.atan2((dy - cyp) / ry, (dx - cxp) / rx);
    let da = Math.atan2((-dy - cyp) / ry, (-dx - cxp) / rx) - a1;
    if (sweep && da < 0) da += Math.PI * 2;
    if (!sweep && da > 0) da -= Math.PI * 2;
    const parts = Math.max(1, Math.ceil(Math.abs(da) / (Math.PI / 2) - 1e-9));
    const step = da / parts;
    const t = (4 / 3) * Math.tan(step / 4);
    const out = [];
    for (let i = 0; i < parts; i++) {
      const b1 = a1 + i * step;
      const b2 = b1 + step;
      out.push([
        cx + rx * (Math.cos(b1) - t * Math.sin(b1)), cy + ry * (Math.sin(b1) + t * Math.cos(b1)),
        cx + rx * (Math.cos(b2) + t * Math.sin(b2)), cy + ry * (Math.sin(b2) - t * Math.cos(b2)),
        cx + rx * Math.cos(b2), cy + ry * Math.sin(b2),
      ]);
    }
    return out;
  }
  /* Een SVG-pad (alleen hoofdletters, zoals PillarDeck.shapePath ze maakt) als pad van een OpenDocument-vorm. */
  function enhancedPath(d, scale) {
    let out = '';
    let x = 0;
    let y = 0;
    const n = (v) => Math.round(v * scale);
    const re = /([MLHVCQAZ])([^MLHVCQAZ]*)/g;
    let m;
    while ((m = re.exec(d))) {
      const a = m[2].trim() ? m[2].trim().split(/[\s,]+/).map(Number) : [];
      const cmd = m[1];
      if (cmd === 'Z') out += 'Z ';
      else if (cmd === 'H') for (const v of a) out += 'L ' + n((x = v)) + ' ' + n(y) + ' ';
      else if (cmd === 'V') for (const v of a) out += 'L ' + n(x) + ' ' + n((y = v)) + ' ';
      else if (cmd === 'M' || cmd === 'L') {
        for (let i = 0; i + 1 < a.length; i += 2) out += (cmd === 'M' && i === 0 ? 'M ' : 'L ') + n((x = a[i])) + ' ' + n((y = a[i + 1])) + ' ';
      } else if (cmd === 'C') {
        for (let i = 0; i + 5 < a.length; i += 6) out += 'C ' + a.slice(i, i + 6).map(n).join(' ') + ' ', (x = a[i + 4]), (y = a[i + 5]);
      } else if (cmd === 'Q') {
        for (let i = 0; i + 3 < a.length; i += 4) {
          const c = [x + ((a[i] - x) * 2) / 3, y + ((a[i + 1] - y) * 2) / 3, a[i + 2] + ((a[i] - a[i + 2]) * 2) / 3, a[i + 3] + ((a[i + 1] - a[i + 3]) * 2) / 3, a[i + 2], a[i + 3]];
          out += 'C ' + c.map(n).join(' ') + ' ';
          x = a[i + 2];
          y = a[i + 3];
        }
      } else if (cmd === 'A') {
        for (let i = 0; i + 6 < a.length; i += 7) {
          for (const c of arcToCubics(x, y, a[i], a[i + 1], !!a[i + 3], !!a[i + 4], a[i + 5], a[i + 6])) out += 'C ' + c.map(n).join(' ') + ' ';
          x = a[i + 5];
          y = a[i + 6];
        }
      }
    }
    return out + 'N';
  }
  const odfText = (s) => esc(String(s).replace(/\u00a0/g, ' ')).replace(/^ /, '<text:s/>').replace(/ {2,}/g, (m) => ' <text:s' + (m.length > 2 ? ' text:c="' + (m.length - 1) + '"' : '') + '/>');

  async function writeOdp(data, info) {
    data = data && Array.isArray(data.slides) ? data : { slides: [] };
    const slides = data.slides.filter((s) => s && typeof s === 'object');
    /* Een presentatie zonder dia's kan geen programma openen. */
    if (!slides.length) slides.push({ els: [] });
    const th = THEMES[data.theme] || THEMES.marmer;
    const wide = data.size !== '4:3';
    const W = wide ? 960 : 720;
    const PW = 28;
    const PH = wide ? 15.75 : 21;
    const C = PW / W;
    const cm = (px) => r3((+px || 0) * C) + 'cm';
    const pt = (px) => r2((((+px || 0) * C) / 2.54) * 72) + 'pt';
    const col = (c) => (D.isColor(c) ? cssColor(c) : null);
    const title = String((info && info.title) || 'Presentatie');
    const stamp = new Date().toISOString().replace(/\.\d+Z$/, '');
    const master = 'Pillar_20_' + th.name;
    const opOf = (e) => (e.op != null && +e.op < 1 ? clamp(+e.op, 0.05, 1) : 1);

    const files = [];
    const entries = [];
    const file = (name, type, body, store) => {
      files.push({ name, data: body, store: !!store });
      entries.push({ name, type });
    };

    /* --- Automatische stijlen: elke combinatie van eigenschappen één keer --- */
    const autos = [];
    const names = new Map();
    const counters = {};
    function named(prefix, key, make) {
      let name = names.get(prefix + '|' + key);
      if (!name) {
        counters[prefix] = (counters[prefix] || 0) + 1;
        name = prefix + counters[prefix];
        names.set(prefix + '|' + key, name);
        autos.push(make(name));
      }
      return name;
    }
    const style = (prefix, family, attrs, inner) => named(prefix, family + JSON.stringify(attrs || {}) + inner, (name) => T('style:style', { 'style:name': name, 'style:family': family, ...attrs }, inner));
    const graphic = (p, family, parent) => style(family === 'presentation' ? 'pr' : 'gr', family || 'graphic', { 'style:parent-style-name': parent || 'standard' }, T('style:graphic-properties', p));
    const shadowOf = (e) => (e.shadow ? {
      'draw:shadow': 'visible', 'draw:shadow-offset-x': '0cm', 'draw:shadow-offset-y': cm(6), 'draw:shadow-color': '#000000', 'draw:shadow-opacity': '32%', 'loext:shadow-blur': cm(8),
    } : { 'draw:shadow': 'hidden' });

    /* --- Tekst --- */
    const faces = new Set(['Thema-titel', 'Thema-tekst']);
    function textStyle(r, base) {
      const pick = (key) => (r[key] != null ? r[key] : base[key]);
      const font = pick('font');
      const face = font && U.FONT_NAMES[font] ? U.FONT_NAMES[font] : base.title ? 'Thema-titel' : 'Thema-tekst';
      faces.add(face);
      const size = pt(pick('fs'));
      return style('T', 'text', null, T('style:text-properties', {
        'fo:color': pick('color') || th.fg, 'loext:opacity': base.a < 1 ? pct(base.a) : null, 'style:font-name': face, 'fo:font-size': size, 'style:font-size-asian': size,
        'style:font-size-complex': size, 'fo:font-weight': pick('b') ? 'bold' : 'normal', 'fo:font-style': pick('i') ? 'italic' : 'normal',
        'style:text-underline-style': pick('u') ? 'solid' : 'none', 'style:text-underline-width': pick('u') ? 'auto' : null, 'style:text-underline-color': pick('u') ? 'font-color' : null,
      }));
    }
    const paraStyle = (p, base) => style('P', 'paragraph', null, T('style:paragraph-properties', {
      'fo:text-align': { center: 'center', right: 'end' }[p.al || base.al] || 'start', 'fo:margin-left': '0cm', 'fo:margin-right': '0cm', 'fo:margin-top': '0cm',
      'fo:margin-bottom': p.list ? cm(0.35 * base.fs) : '0cm', 'fo:text-indent': '0cm', 'fo:line-height': base.title ? '90%' : '100%',
    }));
    const listStyle = (kind, base) => named('L', kind + '|' + base.fs + '|' + (base.color || ''), (name) => T('text:list-style', { 'style:name': name }, [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (kind === 'ol'
      ? T('text:list-level-style-number', { 'text:level': n, 'style:num-suffix': '.', 'style:num-format': '1' },
        T('style:list-level-properties', { 'text:space-before': cm(1.15 * base.fs * (n - 1)), 'text:min-label-width': cm(1.15 * base.fs) }),
        T('style:text-properties', { 'fo:color': base.color || th.fg, 'fo:font-size': '100%' }))
      : T('text:list-level-style-bullet', { 'text:level': n, 'text:bullet-char': '\u2022' },
        T('style:list-level-properties', { 'text:space-before': cm(1.15 * base.fs * (n - 1) + 0.3 * base.fs), 'text:min-label-width': cm(0.85 * base.fs) }),
        T('style:text-properties', { 'fo:font-family': 'Arial', 'fo:color': base.color || th.fg, 'fo:font-size': '100%' }))))));
    function textXml(paras, base) {
      const para = (p) => T('text:p', { 'text:style-name': paraStyle(p, base) }, p.runs.length
        ? p.runs.map((r) => (r.br ? '<text:line-break/>' : T('text:span', { 'text:style-name': textStyle(r, base) }, odfText(r.t))))
        : T('text:span', { 'text:style-name': textStyle({}, base) }));
      let out = '';
      for (let i = 0; i < paras.length;) {
        const p = paras[i];
        if (!p.list) {
          out += para(p);
          i++;
          continue;
        }
        let items = '';
        for (; i < paras.length && paras[i].list === p.list; i++) {
          let x = para(paras[i]);
          for (let l = clamp(paras[i].lvl || 0, 0, 8); l > 0; l--) x = T('text:list', null, T('text:list-item', null, x));
          items += T('text:list-item', null, x);
        }
        out += T('text:list', { 'text:style-name': listStyle(p.list, base) }, items);
      }
      return out;
    }
    const alignOf = (al, fallback) => (al === 'left' || al === 'center' || al === 'right' ? al : fallback);
    const vaOf = (va, fallback) => (va === 'top' || va === 'middle' || va === 'bottom' ? va : fallback);

    /* Plaats en afmetingen; een gedraaide vorm staat er als draaiing om de oorsprong plus een verschuiving. */
    function place(b, rot) {
      const attrs = { 'svg:width': cm(b.w), 'svg:height': cm(b.h) };
      const deg = U.normRot(rot || 0);
      if (!deg) return { ...attrs, 'svg:x': cm(b.x), 'svg:y': cm(b.y) };
      const a = (-deg * Math.PI) / 180;
      const hw = ((+b.w || 0) / 2) * C;
      const hh = ((+b.h || 0) / 2) * C;
      const tx = (+b.x || 0) * C + hw - (hw * Math.cos(a) + hh * Math.sin(a));
      const ty = (+b.y || 0) * C + hh - (-hw * Math.sin(a) + hh * Math.cos(a));
      return { ...attrs, 'draw:transform': 'rotate (' + Math.round(a * 1e6) / 1e6 + ') translate (' + r3(tx) + 'cm ' + r3(ty) + 'cm)' };
    }

    /* --- Onderdelen van een dia; st is de toestand van de dia die geschreven wordt --- */
    function textFrame(e, st) {
      const isTitle = e.role === 'title';
      const holder = isTitle && !st.titleDone && !st.inGroup;
      if (holder) st.titleDone = true;
      const color = col(e.color);
      const base = {
        fs: clamp(+e.fs || 24, 6, 300), color, b: e.b == null ? isTitle : !!e.b, i: !!e.i, u: !!e.u, font: e.font, al: alignOf(e.al, 'left'), title: isTitle,
        a: opOf(e) * (e.muted && !color ? 0.72 : 1),
      };
      let paras = U.htmlToParas(e.html, base.fs);
      if (!paras.length && e.bullets) paras = [{ list: 'ul', lvl: 0, runs: [] }];
      const fill = col(e.fill);
      const p = {
        'draw:stroke': 'none', 'draw:fill': fill ? 'solid' : 'none', 'draw:fill-color': fill, 'draw:opacity': fill && opOf(e) < 1 ? pct(opOf(e)) : null,
        'draw:textarea-horizontal-align': 'justify', 'draw:textarea-vertical-align': vaOf(e.va, 'top'), 'draw:auto-grow-height': 'false', 'draw:auto-grow-width': 'false',
        'fo:min-height': '0cm', 'fo:padding-top': cm(4), 'fo:padding-bottom': cm(4), 'fo:padding-left': cm(8), 'fo:padding-right': cm(8), 'fo:wrap-option': 'wrap', ...shadowOf(e),
      };
      const n = ++st.count;
      return T('draw:frame', {
        'draw:name': (isTitle ? 'Titel ' : 'Tekstvak ') + n, [holder ? 'presentation:style-name' : 'draw:style-name']: holder ? graphic(p, 'presentation', master + '-title') : graphic(p),
        'draw:layer': 'layout', ...place(e, e.rot), 'presentation:class': holder ? 'title' : null, 'presentation:user-transformed': holder ? 'true' : null,
      }, T('draw:text-box', null, textXml(paras, base) || '<text:p/>'));
    }

    const strokeProps = (stroke, sw, dash, op) => (stroke ? {
      'draw:stroke': dash === 'dash' || dash === 'dot' ? 'dash' : 'solid', 'draw:stroke-dash': dash === 'dot' ? 'Pillar_Stip' : dash === 'dash' ? 'Pillar_Streep' : null,
      'svg:stroke-width': cm(sw), 'svg:stroke-color': stroke, 'svg:stroke-opacity': op < 1 ? pct(op) : null, 'draw:stroke-linejoin': 'round', 'svg:stroke-linecap': dash ? 'round' : 'butt',
    } : { 'draw:stroke': 'none' });

    function lineXml(e, st) {
      const stroke = col(e.stroke) || th.accent;
      const sw = clamp(+e.sw || 3, 1, 40);
      const heads = e.heads || 'none';
      const mw = cm(Math.max(10, sw * 3.6) * 0.84);
      const marker = (side, on) => (on ? { ['draw:marker-' + side]: 'Pillar_Pijl', ['draw:marker-' + side + '-width']: mw, ['draw:marker-' + side + '-center']: 'false' } : null);
      const p = D.linePoints(e);
      return T('draw:line', {
        'draw:name': 'Lijn ' + ++st.count, 'draw:layer': 'layout',
        'draw:style-name': graphic({ ...strokeProps(stroke, sw, e.dash, opOf(e)), 'svg:stroke-linecap': 'round', 'draw:fill': 'none', ...marker('start', heads === 'start' || heads === 'both'), ...marker('end', heads === 'end' || heads === 'both'), ...shadowOf(e) }),
        'svg:x1': cm((+e.x || 0) + p.x1), 'svg:y1': cm((+e.y || 0) + p.y1), 'svg:x2': cm((+e.x || 0) + p.x2), 'svg:y2': cm((+e.y || 0) + p.y2),
      });
    }

    function shapeXml(e, st) {
      if (e.shape === 'line') return lineXml(e, st);
      const shape = D.SHAPE_KEYS.includes(e.shape) ? e.shape : 'rect';
      const stroke = col(e.stroke);
      const sw = stroke ? clamp(+e.sw || 3, 1, 40) : 0;
      const op = opOf(e);
      const own = e.fill === 'none' ? null : col(e.fill);
      const fill = e.fill === 'none' ? null : own || th.accent;
      const box = { x: (+e.x || 0) + sw / 2, y: (+e.y || 0) + sw / 2, w: Math.max(1, (+e.w || 0) - sw), h: Math.max(1, (+e.h || 0) - sw) };
      /* Bij een tekstballon is het vak alleen de ballon; de punt steekt er in het pad onder uit. */
      const body = U.CALLOUT_BODY[shape];
      const frame = body ? U.calloutBody(box, body, e.rot) : box;
      const inset = D.textInset(shape);
      const S = 100;
      const base = {
        fs: clamp(+e.fs || 20, 6, 300), color: col(e.color) || (fill ? D.contrast(fill) : null), b: !!e.b, i: !!e.i, u: !!e.u, font: e.font, al: alignOf(e.al, 'center'), a: op,
      };
      return T('draw:custom-shape', {
        'draw:name': 'Vorm ' + ++st.count, 'draw:layer': 'layout', ...place(frame, e.rot),
        'draw:style-name': graphic({
          ...strokeProps(stroke, sw, e.dash, op), 'draw:fill': fill ? 'solid' : 'none', 'draw:fill-color': fill, 'draw:opacity': fill && op < 1 ? pct(op) : null,
          'draw:textarea-horizontal-align': 'justify', 'draw:textarea-vertical-align': vaOf(e.va, 'middle'), 'draw:auto-grow-height': 'false', 'draw:auto-grow-width': 'false',
          'fo:padding-top': cm(2), 'fo:padding-bottom': cm(2), 'fo:padding-left': cm(4), 'fo:padding-right': cm(4), 'fo:wrap-option': 'wrap', ...shadowOf(e),
        }),
      }, textXml(U.htmlToParas(e.html, base.fs), base), T('draw:enhanced-geometry', {
        'svg:viewBox': '0 0 ' + Math.round(frame.w * S) + ' ' + Math.round(frame.h * S), 'draw:type': 'non-primitive',
        'draw:text-areas': [inset[0] * box.w, inset[1] * box.h, (1 - inset[2]) * box.w, (1 - inset[3]) * box.h].map((v) => Math.round(v * S)).join(' '),
        'draw:enhanced-path': enhancedPath(D.shapePath(shape, box.w, box.h, 0), S),
      }));
    }

    const pictures = new Map();
    function picture(key, ext, bytes) {
      if (pictures.has(key)) return pictures.get(key);
      const name = 'Pictures/afbeelding' + (pictures.size + 1) + '.' + ext;
      file(name, U.SHOWN[ext] || 'application/octet-stream', bytes, true);
      pictures.set(key, name);
      return name;
    }
    async function imageXml(e, st) {
      const src = String(e.src || '');
      const parsed = /^data:/i.test(src) ? Z.parseDataUrl(src) : null;
      let kind = parsed ? U.imageKind(parsed.bytes) : null;
      if (!parsed || !U.SHOWN[kind]) {
        if (!/^https?:/i.test(src)) return '';
        return shapeXml({ ...e, type: 'shape', shape: 'rect', fill: '#ececf1', stroke: '#a8a8b4', sw: 1, dash: 'dash', color: '#6a6a78', fs: 12, html: esc('Afbeelding van internet: ' + src) }, st);
      }
      let bytes = parsed.bytes;
      const image = (name, type) => T('draw:image', { 'xlink:href': name, 'xlink:type': 'simple', 'xlink:show': 'embed', 'xlink:actuate': 'onLoad', 'draw:mime-type': type }, '<text:p/>');
      let inner = '';
      if (kind === 'svg' || kind === 'webp') {
        const png = await U.rasterize(src, +e.w || 100, +e.h || 100);
        if (kind === 'svg') inner = image(picture(src, 'svg', bytes), U.SHOWN.svg) + (png ? image(picture('png:' + src, 'png', png), U.SHOWN.png) : '');
        else if (png) {
          bytes = png;
          kind = 'png';
        }
      }
      if (!inner) inner = image(picture(src, kind, bytes), U.SHOWN[kind]);
      const c = D.cropOf(e);
      const size = c.l + c.t + c.r + c.b > 0.0005 ? U.imageSize(bytes) : null;
      const clip = size && size.w && size.h ? 'rect(' + [(c.t * size.h) / size.dpi, (c.r * size.w) / size.dpi, (c.b * size.h) / size.dpi, (c.l * size.w) / size.dpi].map((v) => Math.round(v * 2.54 * 1e5) / 1e5 + 'cm').join(', ') + ')' : null;
      const op = opOf(e);
      return T('draw:frame', {
        'draw:name': 'Afbeelding ' + ++st.count, 'draw:layer': 'layout', ...place(e, e.rot),
        'draw:style-name': graphic({ 'draw:stroke': 'none', 'draw:fill': 'none', 'fo:clip': clip, 'draw:image-opacity': op < 1 ? pct(op) : null, 'draw:color-mode': 'standard', ...shadowOf(e) }),
      }, inner);
    }

    function tableXml(e, st) {
      const t = D.fixTable({ cells: e.cells, cw: e.cw });
      const fs = clamp(+e.fs || 18, 6, 120);
      const rows = t.cells.length;
      const edge = mix(st.bg, th.fg, 0.26);
      const columns = t.cw.map((f) => T('table:table-column', { 'table:style-name': style('co', 'table-column', null, T('style:table-column-properties', { 'style:column-width': cm((+e.w || 0) * f), 'style:use-optimal-column-width': 'false' })) }));
      const row = style('ro', 'table-row', null, T('style:table-row-properties', { 'style:row-height': cm((+e.h || 0) / rows), 'style:use-optimal-row-height': 'false' }));
      const body = t.cells.map((cells, r) => T('table:table-row', { 'table:style-name': row }, cells.map((cell) => {
        const head = !!e.head && r === 0;
        const own = col(cell.fill);
        const fill = own || (head ? th.accent : e.band && (r - (e.head ? 1 : 0)) % 2 === 1 ? mix(st.bg, th.fg, 0.08) : null);
        const base = { fs, color: own ? D.contrast(own) : head ? D.contrast(th.accent) : col(e.color), b: head, i: false, u: false, font: e.font, al: alignOf(cell.al, 'left'), a: 1 };
        const paras = U.htmlToParas(cell.html, fs);
        return T('table:table-cell', {
          'table:style-name': style('ce', 'table-cell', null, T('loext:graphic-properties', {
            'draw:fill': fill ? 'solid' : 'none', 'draw:fill-color': fill, 'draw:textarea-vertical-align': 'middle', 'fo:padding-top': cm(0.3 * fs), 'fo:padding-bottom': cm(0.3 * fs),
            'fo:padding-left': cm(0.55 * fs), 'fo:padding-right': cm(0.55 * fs),
          }) + T('style:paragraph-properties', { 'fo:border': cm(1) + ' solid ' + edge })),
        }, textXml(paras.length ? paras : [{ runs: [] }], base));
      })));
      return T('draw:frame', { 'draw:name': 'Tabel ' + ++st.count, 'draw:style-name': graphic({ 'draw:stroke': 'none', 'draw:fill': 'none' }), 'draw:layer': 'layout', ...place(e, 0) },
        T('table:table', { 'table:template-name': 'default', 'table:use-first-row-styles': e.head ? 'true' : 'false', 'table:use-banding-rows-styles': e.band ? 'true' : 'false' }, columns, body));
    }

    let charts = 0;
    function chartXml(e, st) {
      const c = D.fixChart({ kind: e.kind, title: e.title, cats: Array.isArray(e.cats) ? e.cats.slice() : [], series: (Array.isArray(e.series) ? e.series : []).map((s) => ({ ...s })), legend: e.legend, labels: e.labels });
      const pal = U.paletteOf(th);
      const pie = c.kind === 'pie';
      const line = c.kind === 'line';
      const series = pie ? c.series.slice(0, 1) : c.series;
      const n = c.cats.length;
      const L = (i) => String.fromCharCode(66 + i);
      const px = clamp(Math.min(+e.w || 300, +e.h || 200) / 22, 9, 15);
      const stylesXml = [];
      const cs = (inner) => {
        stylesXml.push(T('style:style', { 'style:name': 'ch' + (stylesXml.length + 1), 'style:family': 'chart' }, inner));
        return 'ch' + stylesXml.length;
      };
      const textP = (k, bold) => T('style:text-properties', { 'fo:color': th.fg, 'fo:font-family': 'Arial', 'fo:font-size': pt(px * k), 'fo:font-weight': bold ? 'bold' : 'normal' });
      const hair = (a) => T('style:graphic-properties', { 'draw:stroke': 'solid', 'svg:stroke-width': cm(1), 'svg:stroke-color': mix(st.bg, th.fg, a) });
      const label = c.labels ? { 'chart:data-label-number': pie ? 'percentage' : 'value', 'chart:data-label-text': 'false', 'chart:data-label-symbol': 'false' } : null;
      const horizontal = c.kind === 'bar';
      const range = (i) => 'local-table.$' + L(i) + '$2:.$' + L(i) + '$' + (n + 1);
      const ser = series.map((s, i) => {
        const color = col(s.color) || pal[i % pal.length];
        const name = cs(T('style:chart-properties', { ...(line ? { 'chart:symbol-type': 'automatic', 'chart:symbol-width': cm(7), 'chart:symbol-height': cm(7) } : null), ...label }) +
          T('style:graphic-properties', line ? { 'draw:stroke': 'solid', 'svg:stroke-width': cm(2.5), 'svg:stroke-color': color, 'draw:fill': 'solid', 'draw:fill-color': color } : { 'draw:stroke': 'none', 'draw:fill': 'solid', 'draw:fill-color': color }) + textP(0.85, pie));
        return T('chart:series', { 'chart:style-name': name, 'chart:values-cell-range-address': range(i), 'chart:label-cell-address': 'local-table.$' + L(i) + '$1', 'chart:class': 'chart:' + (pie ? 'circle' : line ? 'line' : 'bar') },
          pie ? c.cats.map((_, k) => T('chart:data-point', { 'chart:style-name': cs(T('style:graphic-properties', { 'draw:stroke': 'none', 'draw:fill': 'solid', 'draw:fill-color': pal[k % pal.length] }) + textP(0.85, true)) })) : T('chart:data-point', { 'chart:repeated': n }));
      });
      const legend = c.legend && (pie || series.length > 1);
      const cell = (v) => (typeof v === 'number' ? T('table:table-cell', { 'office:value-type': 'float', 'office:value': v }, T('text:p', null, String(v))) : T('table:table-cell', { 'office:value-type': 'string' }, T('text:p', null, esc(v))));
      const chart = T('chart:chart', { 'svg:width': cm(e.w), 'svg:height': cm(e.h), 'xlink:href': '.', 'xlink:type': 'simple', 'chart:class': 'chart:' + (pie ? 'circle' : line ? 'line' : 'bar'), 'chart:style-name': cs(T('style:graphic-properties', { 'draw:stroke': 'none', 'draw:fill': 'none' })) },
        c.title ? T('chart:title', { 'chart:style-name': cs(textP(1.35, true)) }, T('text:p', null, esc(c.title))) : null,
        legend ? T('chart:legend', { 'chart:legend-position': 'bottom', 'style:legend-expansion': 'wide', 'chart:style-name': cs(T('style:graphic-properties', { 'draw:stroke': 'none', 'draw:fill': 'none' }) + textP(1)) }) : null,
        T('chart:plot-area', { 'chart:style-name': cs(T('style:chart-properties', { 'chart:vertical': horizontal ? 'true' : 'false', 'chart:include-hidden-cells': 'false', 'chart:auto-position': 'true', 'chart:auto-size': 'true', 'chart:angle-offset': pie ? 90 : null, ...(line ? { 'chart:symbol-type': 'automatic' } : null) })), 'chart:data-source-has-labels': 'both' },
          T('chart:axis', { 'chart:dimension': 'x', 'chart:name': 'primary-x', 'chart:style-name': cs(T('style:chart-properties', { 'chart:display-label': pie ? 'false' : 'true', 'chart:reverse-direction': horizontal ? 'true' : 'false', 'chart:visible': pie ? 'false' : 'true' }) + hair(0.55) + textP(1)) },
            T('chart:categories', { 'table:cell-range-address': 'local-table.$A$2:.$A$' + (n + 1) })),
          T('chart:axis', { 'chart:dimension': 'y', 'chart:name': 'primary-y', 'chart:style-name': cs(T('style:chart-properties', { 'chart:display-label': pie ? 'false' : 'true', 'chart:visible': pie ? 'false' : 'true', 'chart:gap-width': 40, 'chart:reverse-direction': pie ? 'true' : null, 'chart:axis-position': horizontal ? 'end' : null }) + T('style:graphic-properties', { 'draw:stroke': 'none' }) + textP(1)) },
            pie ? null : T('chart:grid', { 'chart:class': 'major', 'chart:style-name': cs(hair(0.16)) })),
          ser, T('chart:wall', { 'chart:style-name': cs(T('style:graphic-properties', { 'draw:stroke': 'none', 'draw:fill': 'none' })) }),
          T('chart:floor', { 'chart:style-name': cs(T('style:graphic-properties', { 'draw:stroke': 'none', 'draw:fill': 'none' })) })),
        T('table:table', { 'table:name': 'local-table' },
          T('table:table-header-columns', null, '<table:table-column/>'), T('table:table-columns', null, T('table:table-column', { 'table:number-columns-repeated': series.length })),
          T('table:table-header-rows', null, T('table:table-row', null, '<table:table-cell><text:p/></table:table-cell>', series.map((s) => cell(String(s.name))))),
          T('table:table-rows', null, c.cats.map((name, k) => T('table:table-row', null, cell(String(name)), series.map((s) => cell(+s.values[k] || 0)))))));
      const dir = 'Object ' + ++charts;
      entries.push({ name: dir + '/', type: 'application/vnd.oasis.opendocument.chart' });
      file(dir + '/content.xml', 'text/xml', X.DECL + T('office:document-content', NS, T('office:automatic-styles', null, stylesXml), T('office:body', null, T('office:chart', null, chart))));
      return T('draw:frame', { 'draw:name': 'Grafiek ' + ++st.count, 'draw:style-name': graphic({ 'draw:stroke': 'none', 'draw:fill': 'none' }), 'draw:layer': 'layout', ...place(e, 0) },
        T('draw:object', { 'xlink:href': './' + dir, 'xlink:type': 'simple', 'xlink:show': 'embed', 'xlink:actuate': 'onLoad' }));
    }

    async function elementXml(e, st) {
      if (!e || typeof e !== 'object') return '';
      if (e.type === 'text') return textFrame(e, st);
      if (e.type === 'shape') return shapeXml(e, st);
      if (e.type === 'image') return imageXml(e, st);
      if (e.type === 'table' && Array.isArray(e.cells)) return tableXml(e, st);
      if (e.type === 'chart') return chartXml(e, st);
      return '';
    }

    /* --- De dia's --- */
    const foot = data.footer && typeof data.footer === 'object' && (data.footer.text || data.footer.num) ? data.footer : null;
    const layouts = new Set();
    let pagesXml = '';
    for (let i = 0; i < slides.length; i++) {
      const s = slides[i];
      const els = Array.isArray(s.els) ? s.els.filter((e) => e && typeof e === 'object') : [];
      const bg = col(s.bg);
      const st = { bg: bg || th.bg, titleDone: false, inGroup: false, count: 0 };
      let inner = '';
      const done = new Set();
      for (const e of els) {
        if (done.has(e)) continue;
        const members = e.group ? els.filter((x) => x.group === e.group) : [e];
        if (members.length < 2) {
          done.add(e);
          inner += await elementXml(e, st);
          continue;
        }
        st.inGroup = true;
        let group = '';
        for (const m of members) {
          done.add(m);
          group += await elementXml(m, st);
        }
        st.inGroup = false;
        inner += T('draw:g', { 'draw:name': 'Groep ' + ++st.count }, group);
      }
      const shown = foot && !(foot.skipTitle !== false && s.layout === 'title');
      const t = D.fixTransition(s.trans);
      const trans = t ? {
        'presentation:transition-speed': t.dur >= 0.9 ? 'slow' : t.dur >= 0.6 ? 'medium' : 'fast',
        'smil:type': t.type === 'push' ? 'pushWipe' : t.type === 'wipe' ? 'barWipe' : t.type === 'zoom' ? 'irisWipe' : 'fade',
        'smil:subtype': t.type === 'push' ? { left: 'fromRight', right: 'fromLeft', up: 'fromBottom', down: 'fromTop' }[t.dir || 'left']
          : t.type === 'wipe' ? (t.dir === 'up' || t.dir === 'down' ? 'topToBottom' : 'leftToRight') : t.type === 'zoom' ? 'rectangle' : 'crossfade',
        'smil:direction': t.type === 'wipe' && (t.dir === 'up' || !t.dir || t.dir === 'left') ? 'reverse' : null,
      } : null;
      const dp = style('dp', 'drawing-page', null, T('style:drawing-page-properties', {
        'presentation:background-visible': 'true', 'presentation:background-objects-visible': 'true', 'draw:fill': bg ? 'solid' : null, 'draw:fill-color': bg,
        'presentation:display-footer': shown && foot.text ? 'true' : 'false', 'presentation:display-page-number': shown && foot.num ? 'true' : 'false',
        'presentation:display-date-time': 'false', 'presentation:visibility': s.hidden ? 'hidden' : null, ...trans,
      }));
      const notes = typeof s.notes === 'string' ? s.notes.trim() : '';
      if (notes) {
        const nb = { fs: (12 * 2.54) / 72 / C, color: '#000000', b: false, i: false, u: false, font: null, al: 'left', a: 1 };
        inner += T('presentation:notes', { 'draw:style-name': style('dp', 'drawing-page', null, T('style:drawing-page-properties', { 'presentation:display-header': 'false', 'presentation:display-footer': 'false', 'presentation:display-page-number': 'false', 'presentation:display-date-time': 'false' })) },
          T('draw:page-thumbnail', { 'draw:layer': 'layout', 'svg:width': '17cm', 'svg:height': r3((17 * PH) / PW) + 'cm', 'svg:x': '2cm', 'svg:y': '1.5cm', 'draw:page-number': i + 1, 'presentation:class': 'page' }),
          T('draw:frame', { 'presentation:style-name': graphic({ 'draw:stroke': 'none', 'draw:fill': 'none', 'draw:auto-grow-height': 'false' }, 'presentation', master + '-notes'), 'draw:layer': 'layout', 'svg:width': '17cm', 'svg:height': '13cm', 'svg:x': '2cm', 'svg:y': '14.5cm', 'presentation:class': 'notes', 'presentation:user-transformed': 'true' },
            T('draw:text-box', null, notes.split(/\r?\n/).map((l) => T('text:p', { 'text:style-name': paraStyle({}, nb) }, T('text:span', { 'text:style-name': textStyle({}, nb) }, odfText(l)))))));
      }
      const lay = LAYOUT_KEYS.includes(s.layout) ? s.layout : null;
      if (lay) layouts.add(lay);
      pagesXml += T('draw:page', { 'draw:name': 'page' + (i + 1), 'draw:style-name': dp, 'draw:master-page-name': master, 'presentation:presentation-page-layout-name': lay ? 'Pillar-' + lay : null, 'presentation:use-footer-name': shown && foot.text ? 'ftr1' : null }, inner);
    }

    /* --- content.xml, styles.xml en de rest van het pakket --- */
    const faceDecls = T('office:font-face-decls', null, [...faces].map((f) => {
      const family = f === 'Thema-titel' ? (th.serifTitle ? 'Georgia' : 'Arial') : f === 'Thema-tekst' ? (th.serifBody ? 'Georgia' : 'Arial') : f;
      return T('style:font-face', { 'style:name': f, 'svg:font-family': /\s/.test(family) ? "'" + family + "'" : family, 'style:font-family-generic': /Georgia|Times/.test(family) ? 'roman' : /Courier/.test(family) ? 'modern' : 'swiss' });
    }));
    file('content.xml', 'text/xml', X.DECL + T('office:document-content', NS, '<office:scripts/>', faceDecls, T('office:automatic-styles', null, autos),
      T('office:body', null, T('office:presentation', null, foot && foot.text ? T('presentation:footer-decl', { 'presentation:name': 'ftr1' }, esc(String(foot.text))) : null, pagesXml))));

    const noLine = { 'draw:stroke': 'none', 'draw:fill': 'none' };
    const pres = (suffix, gp, tp) => T('style:style', { 'style:name': master + '-' + suffix, 'style:family': 'presentation' }, T('style:graphic-properties', gp || noLine), tp ? T('style:text-properties', tp) : null);
    const footText = (name, al) => T('style:style', { 'style:name': name, 'style:family': 'paragraph' }, T('style:paragraph-properties', { 'fo:text-align': al }),
      T('style:text-properties', { 'fo:font-size': pt(13), 'fo:color': th.fg, 'loext:opacity': '62%', 'style:font-name': 'Thema-tekst' }));
    const footFrame = (cls, box, pStyle, inner) => T('draw:frame', { 'presentation:style-name': 'Mpr1', 'draw:text-style-name': pStyle, 'draw:layer': 'backgroundobjects', ...place(box, 0), 'presentation:class': cls },
      T('draw:text-box', null, T('text:p', { 'text:style-name': pStyle }, inner)));
    file('styles.xml', 'text/xml', X.DECL + T('office:document-styles', NS, faceDecls,
      T('office:styles', null,
        T('draw:marker', { 'draw:name': 'Pillar_Pijl', 'draw:display-name': 'Pillar pijl', 'svg:viewBox': '0 0 20 30', 'svg:d': 'M10 0l-10 30h20z' }),
        T('draw:stroke-dash', { 'draw:name': 'Pillar_Streep', 'draw:display-name': 'Pillar streep', 'draw:style': 'round', 'draw:dots1': 1, 'draw:dots1-length': '250%', 'draw:distance': '250%' }),
        T('draw:stroke-dash', { 'draw:name': 'Pillar_Stip', 'draw:display-name': 'Pillar stip', 'draw:style': 'round', 'draw:dots1': 1, 'draw:dots1-length': '1%', 'draw:distance': '200%' }),
        T('style:default-style', { 'style:family': 'graphic' }, T('style:graphic-properties', { 'svg:stroke-color': '#000000', 'draw:fill-color': '#ffffff', 'fo:wrap-option': 'wrap' }),
          T('style:paragraph-properties', { 'style:writing-mode': 'lr-tb' }),
          T('style:text-properties', { 'fo:color': th.fg, 'style:font-name': 'Thema-tekst', 'fo:font-size': pt(24), 'fo:language': 'nl', 'fo:country': 'NL' })),
        T('style:style', { 'style:name': 'standard', 'style:family': 'graphic' }, T('style:graphic-properties', { ...noLine, 'draw:shadow': 'hidden' })),
        [...layouts].map((l) => T('style:presentation-page-layout', { 'style:name': 'Pillar-' + l })),
        pres('background'), pres('backgroundobjects'), pres('notes', null, { 'fo:font-size': '12pt', 'fo:color': '#000000' }),
        [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => T('style:style', { 'style:name': master + '-outline' + n, 'style:family': 'presentation', 'style:parent-style-name': n > 1 ? master + '-outline' + (n - 1) : null },
          n === 1 ? T('style:graphic-properties', noLine) + T('style:text-properties', { 'fo:font-size': pt(23), 'fo:color': th.fg, 'style:font-name': 'Thema-tekst' }) : null)),
        pres('subtitle', null, { 'fo:font-size': pt(24), 'fo:color': th.fg, 'style:font-name': 'Thema-tekst' }),
        pres('title', { ...noLine, 'draw:textarea-vertical-align': 'middle' }, { 'fo:font-size': pt(38), 'fo:font-weight': 'bold', 'fo:color': th.fg, 'style:font-name': 'Thema-titel' })),
      T('office:automatic-styles', null,
        T('style:page-layout', { 'style:name': 'PM0' }, T('style:page-layout-properties', { 'fo:margin-top': '0cm', 'fo:margin-bottom': '0cm', 'fo:margin-left': '0cm', 'fo:margin-right': '0cm', 'fo:page-width': '21cm', 'fo:page-height': '29.7cm', 'style:print-orientation': 'portrait' })),
        T('style:page-layout', { 'style:name': 'PM1' }, T('style:page-layout-properties', { 'fo:margin-top': '0cm', 'fo:margin-bottom': '0cm', 'fo:margin-left': '0cm', 'fo:margin-right': '0cm', 'fo:page-width': PW + 'cm', 'fo:page-height': PH + 'cm', 'style:print-orientation': 'landscape' })),
        T('style:style', { 'style:name': 'Mdp1', 'style:family': 'drawing-page' }, T('style:drawing-page-properties', { 'draw:background-size': 'border', 'draw:fill': 'solid', 'draw:fill-color': th.bg })),
        T('style:style', { 'style:name': 'Mdp2', 'style:family': 'drawing-page' }, T('style:drawing-page-properties', { 'presentation:display-header': 'false', 'presentation:display-footer': 'false', 'presentation:display-page-number': 'false', 'presentation:display-date-time': 'false' })),
        T('style:style', { 'style:name': 'Mpr1', 'style:family': 'presentation', 'style:parent-style-name': master + '-backgroundobjects' },
          T('style:graphic-properties', { ...noLine, 'draw:textarea-vertical-align': 'middle', 'draw:auto-grow-height': 'false', 'fo:padding-top': '0cm', 'fo:padding-bottom': '0cm', 'fo:padding-left': '0cm', 'fo:padding-right': '0cm' })),
        footText('MP1', 'start'), footText('MP2', 'end')),
      T('office:master-styles', null,
        T('draw:layer-set', null, ['layout', 'background', 'backgroundobjects', 'controls', 'measurelines'].map((l) => T('draw:layer', { 'draw:name': l }))),
        T('style:master-page', { 'style:name': master, 'style:display-name': 'Pillar ' + th.name, 'style:page-layout-name': 'PM1', 'draw:style-name': 'Mdp1' },
          footFrame('footer', { x: 36, y: H - 36, w: W - 72 - 80, h: 22 }, 'MP1', '<presentation:footer/>'),
          footFrame('page-number', { x: W - 36 - 70, y: H - 36, w: 70, h: 22 }, 'MP2', '<text:page-number>&lt;number&gt;</text:page-number>'),
          T('presentation:notes', { 'style:page-layout-name': 'PM0', 'draw:style-name': 'Mdp2' })))));
    file('meta.xml', 'text/xml', X.DECL + T('office:document-meta', { 'xmlns:office': NS['xmlns:office'], 'xmlns:meta': NS['xmlns:meta'], 'xmlns:dc': NS['xmlns:dc'], 'office:version': '1.3' },
      T('office:meta', null, T('meta:generator', null, 'Pillar'), T('dc:title', null, esc(title)), T('meta:creation-date', null, stamp), T('dc:date', null, stamp))));
    const manifest = X.DECL + T('manifest:manifest', { 'xmlns:manifest': 'urn:oasis:names:tc:opendocument:xmlns:manifest:1.0', 'manifest:version': '1.3' },
      T('manifest:file-entry', { 'manifest:full-path': '/', 'manifest:version': '1.3', 'manifest:media-type': MIME }),
      entries.map((e) => T('manifest:file-entry', { 'manifest:full-path': e.name, 'manifest:media-type': e.type })));
    return Z.write([{ name: 'mimetype', data: MIME, store: true }, ...files, { name: 'META-INF/manifest.xml', data: manifest }]);
  }

  /* ====================== Aanmelden ====================== */
  const FORMAT = {
    id: 'odp', ext: ['odp', 'otp'], name: 'OpenDocument-presentatie', app: 'slides', binary: true, mime: MIME,
    read: (bytes, info) => readOdp(bytes, info), write: (data, info) => writeOdp(data, info),
  };
  const api = { readOdp, writeOdp, format: FORMAT, enhancedPath };
  if (NODE) module.exports = api;
  else root.PillarFmtOdp = api;
  if (root.Pillar && root.Pillar.formats) root.Pillar.formats.register(FORMAT);
})(typeof window !== 'undefined' ? window : globalThis);
