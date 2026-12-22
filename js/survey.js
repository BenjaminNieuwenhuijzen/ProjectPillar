/* Pillar Forms — rekenwerk zonder de bouwweergave: vraagtypen, vertakking, validatie, quizscore, telling,
   CSV, antwoordbestanden en het losse invulbestand.
   Werkt in de browser (window.PillarSurvey) en in Node (module.exports) voor de tests.

   Het bestand heeft drie lagen:
   - core():        alles wat óók in het losse invulbestand nodig is (vertakking, validatie, score, inpakken);
   - fillFactory(): de invulweergave zelf, voor de app én voor het losse invulbestand;
   - de rest:       normaliseren, tellen, exporteren en importeren; alleen in de app.
   core en fillFactory worden met toString() in het invulbestand gezet en mogen daarom niets gebruiken
   dat buiten de eigen functie staat. */
(function (root) {
  'use strict';

  function core() {
    const TYPES = {
      text: 'Korte tekst', long: 'Lange tekst', single: 'Eén keuze', multi: 'Meerdere keuzes', dropdown: 'Keuzelijst',
      scale: 'Schaal', stars: 'Sterren', yesno: 'Ja of nee', number: 'Getal', date: 'Datum', time: 'Tijd',
      email: 'E-mailadres', rank: 'Rangschikken', grid: 'Raster', section: 'Sectiekop', note: 'Toelichting',
    };
    const OPS = {
      is: 'is', not: 'is niet', has: 'bevat', gt: 'is groter dan', lt: 'is kleiner dan', answered: 'is ingevuld', empty: 'is leeg',
    };
    const YES = 'Ja';
    const NO = 'Nee';

    const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const isQuestion = (it) => !!it && it.type !== 'section' && it.type !== 'note';
    const hasOptions = (it) => it.type === 'single' || it.type === 'multi' || it.type === 'dropdown' || it.type === 'rank';
    const isEmpty = (v) =>
      v == null || v === '' || (typeof v === 'number' && !isFinite(v)) || (Array.isArray(v) && !v.length) ||
      (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);

    /* Leest een getal in Nederlandse of Engelse schrijfwijze; null als het geen getal is. */
    function num(v) {
      if (typeof v === 'number') return isFinite(v) ? v : null;
      const s = String(v == null ? '' : v).trim().replace(/\s/g, '').replace(',', '.');
      return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? parseFloat(s) : null;
    }
    const lower = (v) => String(v == null ? '' : v).trim().toLowerCase();
    const optionsOf = (it) => (it.type === 'yesno' ? [YES, NO] : it.options || []);

    /* Brengt een antwoord in de vorm die bij het vraagtype hoort; undefined als er niets bruikbaars staat. */
    function coerce(item, v) {
      if (v == null) return undefined;
      switch (item.type) {
        case 'text': case 'long': case 'email': {
          const s = String(v).slice(0, 20000);
          return s.trim() ? s : undefined;
        }
        case 'date': return /^\d{4}-\d{2}-\d{2}$/.test(v) ? String(v) : undefined;
        case 'time': return /^\d{2}:\d{2}$/.test(v) ? String(v) : undefined;
        case 'number': case 'scale': case 'stars': {
          const n = num(v);
          return n == null ? undefined : n;
        }
        case 'single': case 'dropdown': case 'yesno': {
          const s = String(Array.isArray(v) ? v[0] || '' : v).slice(0, 2000);
          return s.trim() ? s : undefined;
        }
        case 'multi': case 'rank': {
          const list = (Array.isArray(v) ? v : [v]).map((x) => String(x).slice(0, 2000)).filter((x) => x.trim());
          const out = list.filter((x, i) => list.indexOf(x) === i && (item.type !== 'rank' || (item.options || []).includes(x)));
          return out.length ? out : undefined;
        }
        case 'grid': {
          if (typeof v !== 'object' || Array.isArray(v)) return undefined;
          const out = {};
          for (const r of item.rows || []) if ((item.cols || []).includes(v[r])) out[r] = v[r];
          return Object.keys(out).length ? out : undefined;
        }
        default: return undefined;
      }
    }

    /* ---------- Vertakking ---------- */
    function testWhen(when, source, v) {
      const empty = isEmpty(v);
      if (when.op === 'answered') return !empty;
      if (when.op === 'empty') return empty;
      if (empty) return when.op === 'not';
      const want = when.value;
      const list = Array.isArray(v) ? v : typeof v === 'object' ? Object.values(v) : null;
      if (when.op === 'gt' || when.op === 'lt') {
        const text = source.type === 'date' || source.type === 'time';
        const a = text ? String(v) : num(v);
        const b = text ? String(want) : num(want);
        if (a == null || b == null || b === '') return false;
        return when.op === 'gt' ? a > b : a < b;
      }
      if (when.op === 'has') return list ? list.some((x) => lower(x).includes(lower(want))) : lower(v).includes(lower(want));
      const same = list
        ? list.some((x) => lower(x) === lower(want))
        : typeof v === 'number' ? num(want) === v : lower(v) === lower(want);
      return when.op === 'not' ? !same : same;
    }

    /* Welke onderdelen zijn zichtbaar bij deze antwoorden? Een verborgen sectiekop verbergt alles tot de
       volgende sectiekop; een voorwaarde kijkt alleen naar een eerdere vraag die zelf zichtbaar is. */
    function visibility(form, answers) {
      const vis = {};
      const seen = {};
      let sectionOn = true;
      for (const it of form.items) {
        let on = true;
        if (it.when && it.when.q) {
          const src = seen[it.when.q];
          on = !!src && testWhen(it.when, src, vis[src.id] ? (answers || {})[src.id] : undefined);
        }
        if (it.type === 'section') sectionOn = on;
        else on = on && sectionOn;
        vis[it.id] = on;
        if (isQuestion(it)) seen[it.id] = it;
      }
      return vis;
    }

    /* ---------- Validatie ---------- */
    function validate(item, value) {
      if (!isQuestion(item)) return '';
      const v = coerce(item, value);
      if (isEmpty(v)) {
        if (item.type === 'number' && !isEmpty(value)) return 'Vul een getal in.';
        if (!item.required) return '';
        return hasOptions(item) || item.type === 'yesno' || item.type === 'grid' || item.type === 'scale' || item.type === 'stars' ? 'Kies een antwoord.' : 'Vul dit veld in.';
      }
      const opts = optionsOf(item);
      switch (item.type) {
        case 'text': case 'long': {
          const len = v.trim().length;
          if (item.minLen > 0 && len < item.minLen) return 'Gebruik minstens ' + item.minLen + ' tekens.';
          if (item.maxLen > 0 && len > item.maxLen) return 'Gebruik hoogstens ' + item.maxLen + ' tekens.';
          if (item.pattern) {
            let re = null;
            try {
              re = new RegExp('^(?:' + item.pattern + ')$');
            } catch (e) { /* een ongeldig patroon keurt niets af */ }
            if (re && !re.test(v.trim())) return item.patternHint || 'Dit antwoord heeft niet de gevraagde vorm.';
          }
          return '';
        }
        case 'email':
          return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? '' : 'Vul een geldig e-mailadres in, zoals naam@voorbeeld.nl.';
        case 'number':
          if (item.whole && Math.round(v) !== v) return 'Vul een heel getal in.';
          if (item.min != null && v < item.min) return 'Vul ' + nlNum(item.min) + ' of meer in.';
          if (item.max != null && v > item.max) return 'Vul ' + nlNum(item.max) + ' of minder in.';
          return '';
        case 'scale':
          return Math.round(v) === v && v >= item.min && v <= item.max ? '' : 'Kies een waarde van ' + item.min + ' tot en met ' + item.max + '.';
        case 'stars':
          return Math.round(v) === v && v >= 1 && v <= item.max ? '' : 'Kies 1 tot en met ' + item.max + ' sterren.';
        case 'date':
          if (item.minDate && v < item.minDate) return 'Kies een datum op of na ' + nlDate(item.minDate) + '.';
          if (item.maxDate && v > item.maxDate) return 'Kies een datum op of voor ' + nlDate(item.maxDate) + '.';
          return '';
        case 'single': case 'dropdown': case 'yesno':
          return opts.includes(v) || (item.other && item.type === 'single') ? '' : 'Kies een van de antwoorden.';
        case 'multi': {
          if (!item.other && v.some((x) => !opts.includes(x))) return 'Kies uit de antwoorden.';
          if (item.minSel > 0 && v.length < item.minSel) return 'Kies er minstens ' + item.minSel + '.';
          if (item.maxSel > 0 && v.length > item.maxSel) return 'Kies er hoogstens ' + item.maxSel + '.';
          return '';
        }
        case 'rank':
          return item.required && v.length < opts.length ? 'Zet alle antwoorden in een volgorde.' : '';
        case 'grid':
          return item.required && Object.keys(v).length < (item.rows || []).length ? 'Kies in elke rij een antwoord.' : '';
        default: return '';
      }
    }

    /* Controleert alle zichtbare vragen. Geeft { errors: { vraag-id: melding }, visible }. */
    function validateAll(form, answers) {
      const visible = visibility(form, answers);
      const errors = {};
      for (const it of form.items) {
        if (!visible[it.id] || !isQuestion(it)) continue;
        const msg = validate(it, (answers || {})[it.id]);
        if (msg) errors[it.id] = msg;
      }
      return { errors, visible };
    }

    /* De antwoorden zoals ze worden bewaard: alleen van zichtbare vragen, in de juiste vorm. */
    function clean(form, answers) {
      const visible = visibility(form, answers);
      const out = {};
      for (const it of form.items) {
        if (!visible[it.id] || !isQuestion(it)) continue;
        const v = coerce(it, (answers || {})[it.id]);
        if (!isEmpty(v)) out[it.id] = v;
      }
      return out;
    }

    /* ---------- Tonen ---------- */
    function nlDate(iso) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
      return m ? m[3] + '-' + m[2] + '-' + m[1] : String(iso || '');
    }
    function nlNum(n) {
      return String(Math.round(n * 100) / 100).replace('.', ',');
    }
    function stamp(ms) {
      const d = new Date(ms);
      const p = (n) => String(n).padStart(2, '0');
      return p(d.getDate()) + '-' + p(d.getMonth() + 1) + '-' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    }
    function formatAnswer(item, v) {
      if (isEmpty(v)) return '';
      switch (item.type) {
        case 'date': return nlDate(v);
        case 'number': case 'scale': return nlNum(v);
        case 'stars': return nlNum(v) + ' van ' + item.max;
        case 'multi': return v.join('; ');
        case 'rank': return v.map((x, i) => i + 1 + '. ' + x).join('; ');
        case 'grid': return (item.rows || []).filter((r) => v[r]).map((r) => r + ': ' + v[r]).join('; ');
        default: return String(v);
      }
    }

    /* ---------- Quiz ---------- */
    function isGradable(item) {
      if (!isQuestion(item) || item.type === 'grid' || item.type === 'long') return false;
      if (item.type === 'rank') return item.correct === true;
      return !isEmpty(item.correct);
    }
    function isCorrect(item, value) {
      const v = coerce(item, value);
      if (isEmpty(v) || !isGradable(item)) return false;
      const c = item.correct;
      switch (item.type) {
        case 'multi': {
          const want = (Array.isArray(c) ? c : [c]).map(lower).sort();
          const got = v.map(lower).sort();
          return want.length === got.length && want.every((x, i) => x === got[i]);
        }
        case 'rank': return v.length === item.options.length && v.every((x, i) => x === item.options[i]);
        case 'number': case 'scale': case 'stars': return num(c) === v;
        case 'text': case 'email': return String(c).split('|').some((x) => lower(x) === lower(v));
        default: return lower(c) === lower(v);
      }
    }
    function correctText(item) {
      if (!isGradable(item)) return '';
      if (item.type === 'rank') return item.options.map((x, i) => i + 1 + '. ' + x).join('; ');
      if (item.type === 'text' || item.type === 'email') return String(item.correct).split('|').map((x) => x.trim()).join(' of ');
      return formatAnswer(item, coerce(item, item.correct)) || String(item.correct);
    }
    /* Punten voor één inzending: alleen zichtbare vragen met een juist antwoord tellen mee. */
    function score(form, answers) {
      const visible = visibility(form, answers);
      const out = { points: 0, max: 0, items: {} };
      for (const it of form.items) {
        if (!visible[it.id] || !isGradable(it)) continue;
        const max = it.points > 0 ? it.points : 1;
        const ok = isCorrect(it, (answers || {})[it.id]);
        out.items[it.id] = { ok, points: ok ? max : 0, max };
        out.max += max;
        if (ok) out.points += max;
      }
      return out;
    }

    /* ---------- Antwoord inpakken ---------- */
    function b64e(text) {
      const bytes = new TextEncoder().encode(text);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    function b64d(code) {
      const s = String(code).replace(/-/g, '+').replace(/_/g, '/');
      const bin = atob(s + '==='.slice((s.length + 3) % 4));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    }
    /* De inhoud van een antwoordbestand (.pillarantwoord). */
    function pack(form, response) {
      return {
        pillarAntwoord: 1, form: form.id, formTitle: form.heading || '', id: response.id,
        at: new Date(response.at).toISOString(), answers: response.answers,
      };
    }
    const BEGIN = '-----PILLAR-ANTWOORD-----';
    const END = '-----EINDE PILLAR-ANTWOORD-----';
    /* Leesbare tekst voor een e-mail, met onderaan het antwoord in een vorm die Pillar kan teruglezen. */
    function mailBody(form, response) {
      const lines = ['Antwoord op “' + (form.heading || 'formulier') + '”', 'Ingezonden: ' + stamp(response.at), ''];
      for (const it of form.items) {
        if (!isQuestion(it) || isEmpty(response.answers[it.id])) continue;
        lines.push((it.title || 'Vraag') + ': ' + formatAnswer(it, response.answers[it.id]));
      }
      const code = b64e(JSON.stringify(pack(form, response))).replace(/(.{64})/g, '$1\n');
      lines.push('', 'Voor de maker van het formulier: plak dit hele bericht in Pillar Forms (Antwoorden → Plakken uit e-mail).', BEGIN, code, END);
      return lines.join('\n');
    }

    return {
      TYPES, OPS, YES, NO, BEGIN, END, uid, isQuestion, hasOptions, isEmpty, num, lower, optionsOf, coerce, testWhen, visibility,
      validate, validateAll, clean, nlDate, nlNum, stamp, formatAnswer, isGradable, isCorrect, correctText, score,
      b64e, b64d, pack, mailBody,
    };
  }

  /* ---------- De invulweergave ----------
     mount(root, form, opts) bouwt het formulier in root. opts:
       onSubmit(response)   wordt aangeroepen met { id, at, answers } zodra er geldig is ingezonden
       actions              knoppen op het bedankscherm: [{ label, primary, action(api) }]
       standalone           het losse invulbestand: bedankscherm met Opslaan, E-mailen en Kopiëren
       autoReset            aantal seconden waarna een leeg formulier klaarstaat (kioskmodus) */
  function fillFactory(C) {
    return function mount(root, form, opts) {
      opts = opts || {};
      const d = root.ownerDocument;
      const st = form.settings || {};
      const prefix = 'pf' + C.uid();
      let answers = {};
      let errors = {};
      let page = 0;
      let timer = null;
      let nodes = {};
      let groups = [];

      function h(tag, attrs) {
        const n = d.createElement(tag);
        for (const k in attrs || {}) {
          const v = attrs[k];
          if (v == null || v === false) continue;
          if (k === 'class') n.className = v;
          else if (k === 'text') n.textContent = v;
          else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
          else n.setAttribute(k, v === true ? '' : v);
        }
        for (let i = 2; i < arguments.length; i++) {
          const kid = arguments[i];
          if (Array.isArray(kid)) kid.forEach((x) => x != null && n.append(x));
          else if (kid != null) n.append(kid);
        }
        return n;
      }

      function set(id, value) {
        if (C.isEmpty(value)) delete answers[id];
        else answers[id] = value;
        if (errors[id]) {
          delete errors[id];
          showError(id);
        }
        refresh();
      }
      function showError(id) {
        const node = nodes[id];
        if (!node) return;
        const box = node.querySelector('.pf-error');
        if (!box) return;
        box.textContent = errors[id] || '';
        node.classList.toggle('pf-invalid', !!errors[id]);
      }

      /* Lijst met keuzerondjes of vinkjes, met zo nodig "Anders…". */
      function choiceList(it, many) {
        const name = prefix + it.id;
        const wrap = h('div', { class: 'pf-options', role: many ? 'group' : 'radiogroup' });
        const boxes = [];
        let otherBox = null;
        let otherText = null;
        const read = () => {
          const picked = boxes.filter((b) => b.checked).map((b) => b.value);
          if (otherBox && otherBox.checked && otherText.value.trim()) picked.push(otherText.value.trim());
          set(it.id, many ? picked : picked[0] || '');
        };
        for (const opt of C.optionsOf(it)) {
          const box = h('input', { type: many ? 'checkbox' : 'radio', name, value: opt, onchange: read });
          boxes.push(box);
          wrap.append(h('label', { class: 'pf-opt' }, box, h('span', { text: opt })));
        }
        if (it.other && it.type !== 'yesno') {
          otherBox = h('input', { type: many ? 'checkbox' : 'radio', name, value: '', onchange: () => {
            read();
            if (otherBox.checked) otherText.focus();
          } });
          otherText = h('input', { type: 'text', class: 'pf-input pf-other', placeholder: 'Anders, namelijk…', 'aria-label': 'Anders, namelijk', oninput: () => {
            if (otherText.value.trim()) otherBox.checked = true;
            read();
          } });
          wrap.append(h('label', { class: 'pf-opt' }, otherBox, h('span', { text: 'Anders:' }), otherText));
        }
        if (it.type === 'yesno') wrap.classList.add('pf-inline');
        return wrap;
      }

      function control(it) {
        const id = prefix + it.id;
        const field = (type, extra) => {
          const input = h(type === 'textarea' ? 'textarea' : 'input', Object.assign({ id, class: 'pf-input', type: type === 'textarea' ? null : type }, extra));
          input.addEventListener('input', () => set(it.id, input.value));
          return input;
        };
        switch (it.type) {
          case 'text': return field('text', { maxlength: it.maxLen > 0 ? it.maxLen : null, placeholder: 'Jouw antwoord' });
          case 'long': return field('textarea', { rows: 4, placeholder: 'Jouw antwoord' });
          case 'email': return field('email', { placeholder: 'naam@voorbeeld.nl', autocomplete: 'email' });
          case 'number': return field('text', { inputmode: 'decimal', class: 'pf-input pf-short', placeholder: '0' });
          case 'date': return field('date', { class: 'pf-input pf-short', min: it.minDate || null, max: it.maxDate || null });
          case 'time': return field('time', { class: 'pf-input pf-short' });
          case 'single': case 'yesno': return choiceList(it, false);
          case 'multi': return choiceList(it, true);
          case 'dropdown': {
            const sel = h('select', { id, class: 'pf-input pf-select', onchange: () => set(it.id, sel.value) }, h('option', { value: '', text: 'Kies…' }));
            for (const opt of it.options) sel.append(h('option', { value: opt, text: opt }));
            return sel;
          }
          case 'scale': {
            const row = h('div', { class: 'pf-scale', role: 'radiogroup' });
            if (it.minLabel) row.append(h('span', { class: 'pf-scale-label', text: it.minLabel }));
            for (let n = it.min; n <= it.max; n++) {
              const value = n;
              row.append(h('label', { class: 'pf-scale-step' },
                h('input', { type: 'radio', name: id, value: String(n), onchange: () => set(it.id, value) }), h('span', { text: String(n) })));
            }
            if (it.maxLabel) row.append(h('span', { class: 'pf-scale-label', text: it.maxLabel }));
            return row;
          }
          case 'stars': {
            const row = h('div', { class: 'pf-stars', role: 'radiogroup' });
            const paint = (n) => row.querySelectorAll('button').forEach((b, i) => {
              b.classList.toggle('on', i < n);
              b.setAttribute('aria-checked', String(i + 1 === n));
            });
            for (let n = 1; n <= it.max; n++) {
              const value = n;
              row.append(h('button', { type: 'button', role: 'radio', class: 'pf-star', 'aria-label': n + (n === 1 ? ' ster' : ' sterren'), text: '★', onclick: () => {
                const next = answers[it.id] === value ? 0 : value;
                paint(next);
                set(it.id, next || '');
              } }));
            }
            paint(0);
            return row;
          }
          case 'rank': {
            /* Aanklikken in volgorde van voorkeur; nog eens klikken haalt een antwoord uit de rij. */
            const order = [];
            let shown = it.options.slice();
            if (st.quiz && it.correct === true) shown = shown.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
            const wrap = h('div', { class: 'pf-rank' });
            const paint = () => wrap.querySelectorAll('button').forEach((b) => {
              const at = order.indexOf(b.dataset.opt);
              b.classList.toggle('on', at >= 0);
              b.firstChild.textContent = at >= 0 ? String(at + 1) : '';
            });
            shown.forEach((opt) => {
              wrap.append(h('button', { type: 'button', class: 'pf-rank-item', 'data-opt': opt, onclick: () => {
                const at = order.indexOf(opt);
                if (at >= 0) order.splice(at, 1);
                else order.push(opt);
                paint();
                set(it.id, order.slice());
              } }, h('span', { class: 'pf-rank-no' }), h('span', { text: opt })));
            });
            return h('div', null, h('p', { class: 'pf-hint', text: 'Klik de antwoorden aan in jouw volgorde. Klik er nog eens op om een antwoord terug te zetten.' }), wrap);
          }
          case 'grid': {
            const table = h('table', { class: 'pf-grid' });
            table.append(h('tr', null, h('th'), it.cols.map((c) => h('th', { scope: 'col', text: c }))));
            const value = {};
            it.rows.forEach((r, ri) => {
              table.append(h('tr', null, h('th', { scope: 'row', text: r }), it.cols.map((c) =>
                h('td', null, h('input', { type: 'radio', name: id + 'r' + ri, 'aria-label': r + ': ' + c, onchange: () => {
                  value[r] = c;
                  set(it.id, Object.assign({}, value));
                } })))));
            });
            return h('div', { class: 'pf-grid-wrap' }, table);
          }
          default: return null;
        }
      }

      function buildItem(it) {
        if (it.type === 'section') {
          return h('section', { class: 'pf-section', 'data-id': it.id }, h('h2', { text: it.title || 'Sectie' }), it.help ? h('p', { text: it.help }) : null);
        }
        if (it.type === 'note') {
          return h('div', { class: 'pf-note', 'data-id': it.id },
            it.title ? h('h3', { text: it.title }) : null,
            it.help ? h('p', { text: it.help }) : null,
            it.image ? h('img', { src: it.image, alt: it.title || '' }) : null);
        }
        const direct = ['text', 'long', 'email', 'number', 'date', 'time', 'dropdown'].indexOf(it.type) >= 0;
        const title = h(direct ? 'label' : 'div', { class: 'pf-title', for: direct ? prefix + it.id : null, text: it.title || 'Vraag zonder titel' });
        if (it.required) title.append(h('span', { class: 'pf-req', title: 'Verplicht', text: ' *' }));
        return h('div', { class: 'pf-q pf-t-' + it.type, 'data-id': it.id },
          title,
          it.help ? h('p', { class: 'pf-help', text: it.help }) : null,
          control(it),
          h('p', { class: 'pf-error', role: 'alert' }));
      }

      /* In "één vraag per scherm" hoort bij elke vraag wat er direct boven staat (sectiekop, toelichting). */
      function regroup(visible) {
        groups = [];
        let cur = [];
        for (const it of form.items) {
          if (!visible[it.id]) continue;
          cur.push(it.id);
          if (C.isQuestion(it)) {
            groups.push(cur);
            cur = [];
          }
        }
        if (cur.length) {
          if (groups.length) groups[groups.length - 1] = groups[groups.length - 1].concat(cur);
          else groups.push(cur);
        }
        if (!groups.length) groups.push([]);
        if (page > groups.length - 1) page = groups.length - 1;
      }

      let bar = null;
      let barText = null;
      let prevBtn = null;
      let nextBtn = null;
      let sendBtn = null;

      function refresh() {
        const visible = C.visibility(form, answers);
        regroup(visible);
        const onPage = st.paged ? groups[page] : null;
        let total = 0;
        let filled = 0;
        for (const it of form.items) {
          const node = nodes[it.id];
          node.hidden = !visible[it.id] || (onPage ? onPage.indexOf(it.id) < 0 : false);
          if (visible[it.id] && C.isQuestion(it)) {
            total++;
            if (!C.isEmpty(answers[it.id])) filled++;
          }
        }
        if (bar) {
          const part = st.paged ? (page + 1) / groups.length : total ? filled / total : 0;
          bar.style.width = Math.round(part * 100) + '%';
          barText.textContent = st.paged ? 'Vraag ' + (page + 1) + ' van ' + groups.length : filled + ' van ' + total + ' beantwoord';
        }
        if (prevBtn) {
          prevBtn.hidden = !st.paged || page === 0;
          nextBtn.hidden = !st.paged || page >= groups.length - 1;
          sendBtn.hidden = !!st.paged && page < groups.length - 1;
        }
      }

      function check(ids) {
        const res = C.validateAll(form, answers);
        let first = null;
        for (const it of form.items) {
          if (ids && ids.indexOf(it.id) < 0) continue;
          if (!C.isQuestion(it)) continue;
          if (res.errors[it.id]) errors[it.id] = res.errors[it.id];
          else delete errors[it.id];
          showError(it.id);
          if (errors[it.id] && !first) first = it.id;
        }
        return first;
      }
      function reveal(id) {
        const node = nodes[id];
        if (node.scrollIntoView) node.scrollIntoView({ block: 'center' });
        const input = node.querySelector('input, textarea, select, button');
        if (input) input.focus({ preventScroll: true });
      }

      function go(delta) {
        if (delta > 0) {
          const bad = check(groups[page]);
          if (bad) return reveal(bad);
        }
        page = Math.max(0, Math.min(groups.length - 1, page + delta));
        refresh();
        const first = groups[page].map((id) => nodes[id].querySelector('input, textarea, select')).filter(Boolean)[0];
        if (first) first.focus();
      }

      function submit() {
        const bad = check(null);
        if (bad) {
          if (st.paged) {
            const at = groups.findIndex((g) => g.indexOf(bad) >= 0);
            if (at >= 0 && at !== page) {
              page = at;
              refresh();
            }
          }
          return reveal(bad);
        }
        const response = { id: C.uid(), at: Date.now(), answers: C.clean(form, answers) };
        if (opts.onSubmit) opts.onSubmit(response);
        done(response);
      }

      function saveFile(name, text) {
        const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name });
        d.body.append(a);
        a.click();
        a.remove();
      }

      function done(response) {
        root.textContent = '';
        const card = h('div', { class: 'pf-card pf-done' }, h('h1', { text: 'Bedankt!' }), h('p', { class: 'pf-thanks', text: st.thanks || 'Je antwoord is ingezonden.' }));
        if (st.quiz && st.showScore !== false) {
          const sc = C.score(form, response.answers);
          if (sc.max) {
            card.append(h('p', { class: 'pf-score', text: 'Je score: ' + sc.points + ' van ' + sc.max + (sc.max === 1 ? ' punt' : ' punten') }));
            const list = h('div', { class: 'pf-review' });
            for (const it of form.items) {
              const r = sc.items[it.id];
              if (!r) continue;
              list.append(h('div', { class: 'pf-review-item ' + (r.ok ? 'ok' : 'bad') },
                h('strong', { text: (r.ok ? '✓ ' : '✗ ') + (it.title || 'Vraag') }),
                h('div', { text: 'Jouw antwoord: ' + (C.formatAnswer(it, response.answers[it.id]) || '(geen)') }),
                r.ok ? null : h('div', { text: 'Juiste antwoord: ' + C.correctText(it) }),
                it.feedback ? h('div', { class: 'pf-feedback', text: it.feedback }) : null));
            }
            card.append(list);
          }
        }
        const row = h('div', { class: 'pf-actions' });
        const api = { reset };
        if (opts.standalone) {
          const fileName = 'Antwoord ' + (form.heading || 'formulier').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 60).trim() + ' ' + response.id + '.pillarantwoord';
          const body = C.mailBody(form, response);
          card.append(h('p', { class: 'pf-hint pf-next', text: 'Je antwoord staat nog alleen op dit apparaat. Bewaar het als bestand en stuur dat naar de maker van dit formulier' + (st.email ? ', of verstuur het per e-mail.' : '.') }));
          row.append(h('button', { type: 'button', class: 'pf-btn pf-primary', text: 'Antwoord opslaan als bestand', onclick: () => saveFile(fileName, JSON.stringify(C.pack(form, response))) }));
          if (st.email) {
            row.append(h('a', { class: 'pf-btn', text: 'Antwoord e-mailen', href: 'mailto:' + encodeURIComponent(st.email).replace(/%40/g, '@') +
              '?subject=' + encodeURIComponent('Antwoord op ' + (form.heading || 'formulier')) + '&body=' + encodeURIComponent(body) }));
          }
          const copy = h('button', { type: 'button', class: 'pf-btn', text: 'Antwoord kopiëren', onclick: () => {
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(body).then(() => (copy.textContent = 'Gekopieerd'), () => {});
          } });
          row.append(copy);
        }
        (opts.actions || []).forEach((a) => {
          row.append(h('button', { type: 'button', class: 'pf-btn' + (a.primary ? ' pf-primary' : ''), text: a.label, onclick: () => a.action(api) }));
        });
        if (row.childNodes.length) card.append(row);
        root.append(card);
        if (opts.autoReset > 0) {
          let left = opts.autoReset;
          const note = h('p', { class: 'pf-hint pf-next' });
          card.append(note);
          const tick = () => {
            if (left <= 0) return reset();
            note.textContent = 'Over ' + left + (left === 1 ? ' seconde' : ' seconden') + ' staat er een leeg formulier klaar.';
            left--;
            timer = setTimeout(tick, 1000);
          };
          tick();
        }
      }

      function reset() {
        clearTimeout(timer);
        answers = {};
        errors = {};
        page = 0;
        nodes = {};
        root.textContent = '';
        root.classList.add('pf');
        root.style.setProperty('--pf-accent', st.accent || '#128a5c');
        const head = h('header', { class: 'pf-card pf-head' }, h('h1', { text: form.heading || 'Formulier zonder titel' }));
        if (form.intro) head.append(h('p', { text: form.intro }));
        if (form.items.some((it) => it.required)) head.append(h('p', { class: 'pf-legend', text: '* Verplicht' }));
        root.append(head);
        bar = barText = null;
        if (st.progress) {
          bar = h('div', { class: 'pf-bar-fill' });
          barText = h('span', { class: 'pf-bar-text' });
          root.append(h('div', { class: 'pf-progress' }, h('div', { class: 'pf-bar' }, bar), barText));
        }
        const body = h('form', { class: 'pf-body', novalidate: true, onsubmit: (e) => {
          e.preventDefault();
          if (st.paged && page < groups.length - 1) go(1);
          else submit();
        } });
        for (const it of form.items) {
          nodes[it.id] = buildItem(it);
          body.append(nodes[it.id]);
        }
        prevBtn = h('button', { type: 'button', class: 'pf-btn pf-prev', text: 'Vorige', onclick: () => go(-1) });
        nextBtn = h('button', { type: 'button', class: 'pf-btn pf-primary pf-next-btn', text: 'Volgende', onclick: () => go(1) });
        sendBtn = h('button', { type: 'submit', class: 'pf-btn pf-primary pf-send', text: 'Verzenden' });
        body.append(h('div', { class: 'pf-nav' }, prevBtn, h('span', { class: 'pf-grow' }), nextBtn, sendBtn));
        root.append(body);
        refresh();
      }

      reset();
      return { reset, answers: () => C.clean(form, answers), destroy: () => clearTimeout(timer) };
    };
  }

  /* Opmaak van de invulweergave; staat ook in het losse invulbestand. */
  const FILL_CSS = [
    '.pf{--pf-accent:#128a5c;--pf-line:#dcd8cd;--pf-ink:#1d1c22;--pf-ink2:#55535e;color:var(--pf-ink);font:15px/1.5 "Inter",system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;max-width:720px;margin:0 auto;display:flex;flex-direction:column;gap:14px;text-align:left}',
    '.pf *,.pf *::before,.pf *::after{box-sizing:border-box}',
    '.pf [hidden]{display:none!important}',
    '.pf-card,.pf-q,.pf-note{background:#fff;border:1px solid var(--pf-line);border-radius:12px;padding:20px 22px}',
    '.pf-head{border-top:8px solid var(--pf-accent)}',
    '.pf-head h1,.pf-done h1{margin:0 0 6px;font:600 28px/1.2 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}',
    '.pf-head p,.pf-done p{margin:6px 0 0;color:var(--pf-ink2);white-space:pre-wrap}',
    '.pf-head .pf-legend{font-size:13px;color:#b3261e}',
    '.pf-body{display:flex;flex-direction:column;gap:14px;margin:0}',
    '.pf-section{margin-top:10px;padding:12px 22px;border-radius:12px;background:var(--pf-accent);color:#fff}',
    '.pf-section h2{margin:0;font-size:18px;font-weight:600}',
    '.pf-section p{margin:4px 0 0;opacity:.92;white-space:pre-wrap}',
    '.pf-note h3{margin:0 0 4px;font-size:16px}',
    '.pf-note p{margin:0;color:var(--pf-ink2);white-space:pre-wrap}',
    '.pf-note img{display:block;max-width:100%;height:auto;margin-top:10px;border-radius:8px}',
    '.pf-title{display:block;font-size:16px;font-weight:600;margin-bottom:2px}',
    '.pf-req{color:#b3261e}',
    '.pf-help,.pf-hint{margin:0 0 4px;font-size:13px;color:var(--pf-ink2);white-space:pre-wrap}',
    '.pf-q>.pf-input,.pf-q>.pf-options,.pf-q>.pf-scale,.pf-q>.pf-stars,.pf-q>div:not(.pf-title){margin-top:10px}',
    '.pf-input{display:block;width:100%;min-height:40px;padding:8px 11px;border:1px solid var(--pf-line);border-radius:8px;background:#fff;font:inherit;color:inherit}',
    'textarea.pf-input{resize:vertical;line-height:1.45}',
    '.pf-input:focus{outline:2px solid var(--pf-accent);outline-offset:-1px}',
    '.pf-short{width:200px;max-width:100%}',
    '.pf-select{width:auto;min-width:220px;max-width:100%}',
    '.pf-options{display:flex;flex-direction:column;gap:2px}',
    '.pf-options.pf-inline{flex-direction:row;gap:10px}',
    '.pf-opt{display:flex;align-items:center;gap:10px;padding:7px 8px;border-radius:8px;cursor:pointer}',
    '.pf-opt:hover{background:#f5f3ee}',
    '.pf-opt input[type=radio],.pf-opt input[type=checkbox],.pf-grid input{width:18px;height:18px;margin:0;flex:none;accent-color:var(--pf-accent)}',
    '.pf-inline .pf-opt{border:1px solid var(--pf-line);padding:8px 18px 8px 12px}',
    '.pf-other{min-height:34px;padding:4px 9px;flex:1}',
    '.pf-scale{display:flex;flex-wrap:wrap;align-items:center;gap:6px}',
    '.pf-scale-label{font-size:13px;color:var(--pf-ink2);margin:0 4px}',
    '.pf-scale-step{position:relative;cursor:pointer}',
    '.pf-scale-step input{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;cursor:pointer}',
    '.pf-scale-step span{display:flex;align-items:center;justify-content:center;width:40px;height:40px;border:1px solid var(--pf-line);border-radius:50%;font-weight:600;background:#fff}',
    '.pf-scale-step input:checked+span{background:var(--pf-accent);border-color:var(--pf-accent);color:#fff}',
    '.pf-scale-step input:focus-visible+span{outline:2px solid var(--pf-accent);outline-offset:2px}',
    '.pf-stars{display:flex;gap:2px}',
    '.pf-star{border:0;background:transparent;padding:0 2px;font-size:32px;line-height:1;color:#d8d4c9;cursor:pointer}',
    '.pf-star.on{color:#e8a80c}',
    '.pf-rank{display:flex;flex-direction:column;gap:6px;margin-top:8px}',
    '.pf-rank-item{display:flex;align-items:center;gap:10px;padding:8px 12px;border:1px solid var(--pf-line);border-radius:8px;background:#fff;font:inherit;color:inherit;text-align:left;cursor:pointer}',
    '.pf-rank-item.on{border-color:var(--pf-accent)}',
    '.pf-rank-no{display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;border:1px dashed #b9b5aa;font-size:13px;font-weight:600;flex:none}',
    '.pf-rank-item.on .pf-rank-no{background:var(--pf-accent);border:0;color:#fff}',
    '.pf-grid-wrap{overflow-x:auto}',
    '.pf-grid{border-collapse:collapse;width:100%}',
    '.pf-grid th,.pf-grid td{padding:8px 10px;text-align:center;font-weight:500;font-size:14px}',
    '.pf-grid th[scope=row]{text-align:left;font-weight:400}',
    '.pf-grid tr+tr{border-top:1px solid #ebe8e0}',
    '.pf-error{margin:8px 0 0;font-size:13px;font-weight:500;color:#b3261e}',
    '.pf-error:empty{display:none}',
    '.pf-invalid{border-color:#b3261e}',
    '.pf-progress{display:flex;align-items:center;gap:12px}',
    '.pf-bar{flex:1;height:8px;border-radius:4px;background:#e2dfd6;overflow:hidden}',
    '.pf-bar-fill{height:100%;width:0;background:var(--pf-accent);transition:width .2s}',
    '.pf-bar-text{font-size:13px;color:var(--pf-ink2);white-space:nowrap}',
    '.pf-nav,.pf-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:4px}',
    '.pf-grow{flex:1}',
    '.pf-actions{margin-top:18px}',
    '.pf-btn{display:inline-flex;align-items:center;height:40px;padding:0 18px;border:1px solid var(--pf-line);border-radius:8px;background:#fff;font:inherit;font-weight:600;color:inherit;text-decoration:none;cursor:pointer}',
    '.pf-btn:hover{background:#f5f3ee}',
    '.pf-btn:focus-visible{outline:2px solid var(--pf-accent);outline-offset:2px}',
    '.pf-primary{background:var(--pf-accent);border-color:var(--pf-accent);color:#fff}',
    '.pf-primary:hover{background:var(--pf-accent);filter:brightness(1.08)}',
    '.pf-done .pf-score{font-size:20px;font-weight:600;color:var(--pf-ink)}',
    '.pf-done .pf-next{margin-top:14px}',
    '.pf-review{display:flex;flex-direction:column;gap:8px;margin-top:14px}',
    '.pf-review-item{padding:10px 12px;border-radius:8px;border-left:4px solid #128a5c;background:#f0f7f3;font-size:14px}',
    '.pf-review-item.bad{border-left-color:#b3261e;background:#fbf0ef}',
    '.pf-feedback{margin-top:4px;color:var(--pf-ink2);font-style:italic}',
  ].join('\n');

  const C = core();
  const mountFill = fillFactory(C);

  /* ---------- Formulier maken en opschonen ---------- */
  const ACCENTS = ['#128a5c', '#2470c9', '#5b4bdb', '#c8325e', '#cc5a14', '#a8720b', '#46618f', '#1d1c22'];

  function newItem(type, title) {
    const it = { id: C.uid(), type: C.TYPES[type] ? type : 'text', title: title || '', help: '' };
    if (C.isQuestion(it)) it.required = false;
    if (C.hasOptions(it)) it.options = ['Optie 1', 'Optie 2'];
    if (it.type === 'single' || it.type === 'multi') it.other = false;
    if (it.type === 'scale') Object.assign(it, { min: 1, max: 5, minLabel: '', maxLabel: '' });
    if (it.type === 'stars') it.max = 5;
    if (it.type === 'grid') Object.assign(it, { rows: ['Rij 1', 'Rij 2'], cols: ['Kolom 1', 'Kolom 2', 'Kolom 3'] });
    return it;
  }

  const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const str = (v, max) => String(v == null ? '' : v).slice(0, max || 4000);
  const int = (v, lo, hi, def) => {
    const n = Math.round(Number(v));
    return isFinite(n) && v !== '' && v != null ? Math.min(hi, Math.max(lo, n)) : def;
  };
  const strings = (list, max) => {
    const out = [];
    for (const x of Array.isArray(list) ? list : []) {
      const s = str(x, 500).trim();
      if (s && !out.includes(s)) out.push(s);
      if (out.length >= (max || 200)) break;
    }
    return out;
  };

  /* Een id is een korte reeks kleine letters en cijfers. (Een regex alleen is niet genoeg: undefined wordt "undefined".) */
  const isId = (v, min) => typeof v === 'string' && v.length >= min && /^[a-z0-9]{1,40}$/.test(v);

  function normalizeItem(raw, ids) {
    const it = { id: isId(raw.id, 4) && !ids.has(raw.id) ? raw.id : C.uid(), type: C.TYPES[raw.type] ? raw.type : 'text' };
    ids.add(it.id);
    it.title = str(raw.title, 500);
    it.help = str(raw.help, 4000);
    if (it.type === 'note') {
      if (typeof raw.image === 'string' && /^data:image\/(png|jpe?g|gif|webp);base64,/.test(raw.image)) it.image = raw.image;
    } else if (it.type !== 'section') {
      it.required = !!raw.required;
      if (C.hasOptions(it)) {
        it.options = strings(raw.options);
        if (!it.options.length) it.options = ['Optie 1'];
      }
      if (it.type === 'single' || it.type === 'multi') it.other = !!raw.other;
      if (it.type === 'scale') {
        it.min = int(raw.min, 0, 1, 1);
        it.max = int(raw.max, 2, 10, 5);
        it.minLabel = str(raw.minLabel, 80);
        it.maxLabel = str(raw.maxLabel, 80);
      }
      if (it.type === 'stars') it.max = int(raw.max, 3, 10, 5);
      if (it.type === 'grid') {
        it.rows = strings(raw.rows, 50);
        it.cols = strings(raw.cols, 12);
        if (!it.rows.length) it.rows = ['Rij 1'];
        if (!it.cols.length) it.cols = ['Kolom 1'];
      }
      if (it.type === 'text' || it.type === 'long') {
        if (raw.minLen > 0) it.minLen = int(raw.minLen, 1, 20000, 1);
        if (raw.maxLen > 0) it.maxLen = int(raw.maxLen, 1, 20000, 1);
        if (raw.pattern) it.pattern = str(raw.pattern, 300);
        if (raw.patternHint) it.patternHint = str(raw.patternHint, 300);
      }
      if (it.type === 'number') {
        if (C.num(raw.min) != null) it.min = C.num(raw.min);
        if (C.num(raw.max) != null) it.max = C.num(raw.max);
        if (raw.whole) it.whole = true;
      }
      if (it.type === 'multi') {
        if (raw.minSel > 0) it.minSel = int(raw.minSel, 1, 200, 1);
        if (raw.maxSel > 0) it.maxSel = int(raw.maxSel, 1, 200, 1);
      }
      if (it.type === 'date') {
        if (/^\d{4}-\d{2}-\d{2}$/.test(raw.minDate)) it.minDate = raw.minDate;
        if (/^\d{4}-\d{2}-\d{2}$/.test(raw.maxDate)) it.maxDate = raw.maxDate;
      }
      /* Quiz */
      if (it.type === 'rank') {
        if (raw.correct === true) it.correct = true;
      } else if (it.type === 'multi') {
        const c = strings(raw.correct).filter((x) => it.options.includes(x));
        if (c.length) it.correct = c;
      } else if (!C.isEmpty(raw.correct) && raw.correct !== true && it.type !== 'grid' && it.type !== 'long') {
        it.correct = typeof raw.correct === 'number' ? raw.correct : str(raw.correct, 500);
      }
      if (raw.points > 0) it.points = int(raw.points, 1, 1000, 1);
      if (raw.feedback) it.feedback = str(raw.feedback, 2000);
    }
    if (obj(raw.when) && raw.when.q && C.OPS[raw.when.op]) {
      it.when = { q: String(raw.when.q), op: raw.when.op, value: raw.when.value == null ? '' : typeof raw.when.value === 'number' ? raw.when.value : str(raw.when.value, 500) };
    }
    return it;
  }

  /* Een voorwaarde mag alleen naar een eerdere vraag wijzen; andere vervallen. */
  function fixConditions(form) {
    const before = new Set();
    for (const it of form.items) {
      if (it.when && !before.has(it.when.q)) delete it.when;
      if (C.isQuestion(it)) before.add(it.id);
    }
  }

  /* Maakt van wat er in een bestand staat een geldig formulier; nooit een fout, hooguit een leeg formulier. */
  function normalize(raw) {
    const d = obj(raw) ? raw : {};
    const ids = new Set();
    const form = {
      id: isId(d.id, 6) ? d.id : C.uid(),
      heading: str(d.heading, 300),
      intro: str(d.intro, 8000),
      items: (Array.isArray(d.items) ? d.items : []).filter(obj).slice(0, 500).map((x) => normalizeItem(x, ids)),
      settings: {},
      responses: [],
    };
    fixConditions(form);
    const s = obj(d.settings) ? d.settings : {};
    form.settings = {
      thanks: str(s.thanks, 2000) || 'Je antwoord is ingezonden.',
      accent: /^#[0-9a-f]{6}$/i.test(s.accent) ? s.accent : ACCENTS[0],
      progress: !!s.progress,
      paged: !!s.paged,
      quiz: !!s.quiz,
      showScore: s.showScore !== false,
      email: str(s.email, 200).trim(),
    };
    const seen = new Set();
    for (const r of Array.isArray(d.responses) ? d.responses : []) {
      const clean = cleanResponse(form, r);
      if (clean && !seen.has(clean.id)) {
        seen.add(clean.id);
        form.responses.push(clean);
      }
    }
    return form;
  }

  /* Eén inzending in de bewaarde vorm: alleen antwoorden op bestaande vragen, in de juiste vorm. */
  function cleanResponse(form, r) {
    if (!obj(r) || !obj(r.answers)) return null;
    const at = typeof r.at === 'number' ? r.at : Date.parse(r.at);
    const out = { id: isId(r.id, 6) ? r.id : C.uid(), at: isFinite(at) ? at : Date.now(), answers: {} };
    if (typeof r.source === 'string') out.source = r.source.slice(0, 20);
    for (const it of form.items) {
      if (!C.isQuestion(it)) continue;
      const v = C.coerce(it, r.answers[it.id]);
      if (!C.isEmpty(v)) out.answers[it.id] = v;
    }
    return out;
  }

  /* Het formulier zonder antwoorden, zoals het in het invulbestand komt. Met hideKey ook zonder de sleutel van de quiz. */
  function publicForm(form, hideKey) {
    const copy = JSON.parse(JSON.stringify({ id: form.id, heading: form.heading, intro: form.intro, items: form.items, settings: form.settings }));
    if (hideKey) {
      for (const it of copy.items) {
        delete it.correct;
        delete it.points;
        delete it.feedback;
      }
    }
    return copy;
  }

  /* ---------- Antwoorden inlezen ---------- */
  /* Leest de inhoud van een antwoordbestand; null als het er geen is. */
  function parseResponse(text) {
    let p = text;
    if (typeof text === 'string') {
      try {
        p = JSON.parse(text.replace(/^\uFEFF/, ''));
      } catch (e) {
        return null;
      }
    }
    if (!obj(p) || p.pillarAntwoord !== 1 || typeof p.form !== 'string' || !obj(p.answers)) return null;
    return { form: p.form, formTitle: str(p.formTitle, 300), id: str(p.id, 40), at: p.at, answers: p.answers };
  }

  /* Haalt alle antwoorden uit geplakte tekst: een of meer e-mails, of de inhoud van een antwoordbestand.
     E-mailprogramma's breken regels af en zetten er soms > voor; alles wat geen code is, valt weg. */
  function extractResponses(text) {
    const out = [];
    const src = String(text || '');
    const re = /-{3,}\s*PILLAR-ANTWOORD\s*-{3,}([\s\S]*?)-{3,}\s*EINDE PILLAR-ANTWOORD/g;
    let m;
    while ((m = re.exec(src))) {
      try {
        const p = parseResponse(C.b64d(m[1].replace(/[^A-Za-z0-9_-]/g, '')));
        if (p) out.push(p);
      } catch (e) { /* beschadigd blok: overslaan */ }
    }
    if (!out.length) {
      const direct = parseResponse(src.trim());
      if (direct) out.push(direct);
    }
    return out;
  }

  /* Voegt ingelezen antwoorden toe aan het formulier. Dubbele en vreemde antwoorden worden geteld, niet toegevoegd. */
  function merge(form, incoming, source) {
    const res = { added: 0, duplicate: 0, foreign: 0, invalid: 0, foreignTitles: [] };
    const known = new Set(form.responses.map((r) => r.id));
    for (const p of incoming) {
      if (!p) {
        res.invalid++;
      } else if (p.form !== form.id) {
        res.foreign++;
        if (p.formTitle && !res.foreignTitles.includes(p.formTitle)) res.foreignTitles.push(p.formTitle);
      } else if (!isId(p.id, 6)) {
        res.invalid++;
      } else if (known.has(p.id)) {
        res.duplicate++;
      } else {
        const clean = cleanResponse(form, { id: p.id, at: p.at, answers: p.answers, source: source || 'bestand' });
        known.add(clean.id);
        form.responses.push(clean);
        res.added++;
      }
    }
    form.responses.sort((a, b) => a.at - b.at);
    return res;
  }

  function mergeSummary(res) {
    const parts = [];
    const n = (count, one, many) => count + ' ' + (count === 1 ? one : many);
    parts.push(res.added ? n(res.added, 'antwoord toegevoegd', 'antwoorden toegevoegd') : 'Geen nieuwe antwoorden');
    if (res.duplicate) parts.push(n(res.duplicate, 'stond er al', 'stonden er al'));
    if (res.foreign) parts.push(n(res.foreign, 'hoort', 'horen') + ' bij een ander formulier' + (res.foreignTitles.length ? ' (' + res.foreignTitles.join(', ') + ')' : ''));
    if (res.invalid) parts.push(n(res.invalid, 'was', 'waren') + ' geen geldig antwoord');
    return parts.join(' · ');
  }

  /* ---------- Tellen ---------- */
  const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
  function median(list) {
    if (!list.length) return null;
    const s = list.slice().sort((a, b) => a - b);
    const mid = s.length >> 1;
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }

  /* Verdeelt getallen over hoogstens acht even brede klassen. */
  function histogram(values) {
    if (!values.length) return [];
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    const distinct = [...new Set(values)].sort((a, b) => a - b);
    if (distinct.length <= 8) return distinct.map((v) => ({ label: C.nlNum(v), count: values.filter((x) => x === v).length }));
    const bins = 8;
    const width = (hi - lo) / bins;
    const out = [];
    for (let i = 0; i < bins; i++) {
      const a = lo + i * width;
      const b = i === bins - 1 ? hi : lo + (i + 1) * width;
      out.push({ label: C.nlNum(a) + '–' + C.nlNum(b), count: values.filter((v) => (i === bins - 1 ? v >= a && v <= b : v >= a && v < b)).length });
    }
    return out;
  }

  /* Vat de antwoorden op één vraag samen. n is het aantal inzendingen met een antwoord op deze vraag. */
  function tally(item, responses) {
    const values = [];
    for (const r of responses) {
      const v = C.coerce(item, r.answers[item.id]);
      if (!C.isEmpty(v)) values.push(v);
    }
    const out = { type: item.type, n: values.length, total: responses.length };
    const pct = (count) => (values.length ? count / values.length : 0);
    const stats = () => ({ mean: mean(values), median: median(values), min: values.length ? Math.min(...values) : null, max: values.length ? Math.max(...values) : null });
    switch (item.type) {
      case 'single': case 'dropdown': case 'yesno': case 'multi': {
        const opts = C.optionsOf(item);
        const counts = opts.map(() => 0);
        const others = [];
        for (const v of values) {
          for (const x of Array.isArray(v) ? v : [v]) {
            const at = opts.indexOf(x);
            if (at >= 0) counts[at]++;
            else others.push(x);
          }
        }
        out.options = opts.map((label, i) => ({ label, count: counts[i], pct: pct(counts[i]) }));
        if (others.length) out.options.push({ label: 'Anders', count: others.length, pct: pct(others.length), other: true });
        out.others = others;
        break;
      }
      case 'scale': case 'stars': {
        out.dist = [];
        for (let n = item.type === 'stars' ? 1 : item.min; n <= item.max; n++) {
          const count = values.filter((v) => v === n).length;
          out.dist.push({ label: String(n), count, pct: pct(count) });
        }
        Object.assign(out, stats());
        break;
      }
      case 'number':
        Object.assign(out, stats(), { sum: values.reduce((a, b) => a + b, 0), dist: histogram(values) });
        break;
      case 'rank':
        out.ranks = item.options.map((label) => {
          const places = values.map((v) => v.indexOf(label)).filter((i) => i >= 0).map((i) => i + 1);
          return { label, avg: mean(places), first: places.filter((p) => p === 1).length, n: places.length };
        }).sort((a, b) => (a.avg == null ? 1e9 : a.avg) - (b.avg == null ? 1e9 : b.avg));
        break;
      case 'grid':
        out.cols = item.cols.slice();
        out.rows = item.rows.map((label) => {
          const counts = item.cols.map((c) => values.filter((v) => v[label] === c).length);
          return { label, counts, n: counts.reduce((a, b) => a + b, 0) };
        });
        break;
      case 'date':
        out.texts = values.slice().sort().map((v) => C.nlDate(v));
        break;
      default:
        out.texts = values.map(String);
    }
    return out;
  }

  /* Samenvatting van de quiz over alle inzendingen. */
  function quizStats(form, responses) {
    const scores = responses.map((r) => C.score(form, r.answers));
    const points = scores.map((s) => s.points);
    const max = scores.reduce((m, s) => Math.max(m, s.max), 0);
    const perItem = {};
    for (const it of form.items) {
      if (!C.isGradable(it)) continue;
      const seen = scores.filter((s) => s.items[it.id]);
      perItem[it.id] = { n: seen.length, ok: seen.filter((s) => s.items[it.id].ok).length };
    }
    return {
      n: responses.length, max, mean: mean(points), median: median(points),
      best: points.length ? Math.max(...points) : null, worst: points.length ? Math.min(...points) : null, points, perItem,
    };
  }

  /* De waarden waarop bij een vraag kan worden gefilterd, uit de antwoorden zelf. */
  function filterValues(item, responses) {
    const out = [];
    const add = (x) => {
      const s = String(x);
      if (s && !out.includes(s)) out.push(s);
    };
    for (const r of responses) {
      const v = r.answers[item.id];
      if (C.isEmpty(v)) continue;
      if (Array.isArray(v)) v.forEach(add);
      else if (typeof v === 'object') Object.values(v).forEach(add);
      else add(C.formatAnswer(item, v));
    }
    const fixed = C.optionsOf(item);
    return out.sort((a, b) => {
      const ia = fixed.indexOf(a);
      const ib = fixed.indexOf(b);
      if (ia >= 0 || ib >= 0) return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib);
      return a.localeCompare(b, 'nl', { numeric: true });
    });
  }

  /* Inzendingen waarvan het antwoord op één vraag een bepaalde waarde heeft; een lege waarde zoekt de niet-beantwoorde. */
  function filterResponses(form, responses, filter) {
    if (!filter || !filter.q) return responses;
    const item = form.items.find((it) => it.id === filter.q);
    if (!item) return responses;
    const want = C.lower(filter.value);
    return responses.filter((r) => {
      const v = r.answers[item.id];
      if (filter.value === '' || filter.value == null) return C.isEmpty(v);
      if (C.isEmpty(v)) return false;
      const list = Array.isArray(v) ? v : typeof v === 'object' ? Object.values(v) : [C.formatAnswer(item, v), String(v)];
      return list.some((x) => C.lower(x) === want);
    });
  }

  /* ---------- Tabel en CSV ---------- */
  /* Kolommen van de antwoordentabel: een rastervraag krijgt een kolom per rij. */
  function columns(form) {
    const cols = [];
    for (const it of form.items) {
      if (!C.isQuestion(it)) continue;
      const title = it.title || 'Vraag zonder titel';
      if (it.type === 'grid') for (const r of it.rows) cols.push({ item: it, row: r, title: title + ' [' + r + ']' });
      else cols.push({ item: it, title });
    }
    return cols;
  }
  function cellValue(col, response) {
    const v = response.answers[col.item.id];
    if (C.isEmpty(v)) return '';
    if (col.row != null) return v[col.row] || '';
    const t = col.item.type;
    if (t === 'number' || t === 'scale' || t === 'stars') return v;
    return C.formatAnswer(col.item, v);
  }
  /* De antwoorden als rijen met een kopregel; getallen blijven getallen. */
  function toRows(form, responses) {
    const cols = columns(form);
    const quiz = form.settings.quiz && form.items.some(C.isGradable);
    const rows = [['Ingezonden', ...cols.map((c) => c.title), ...(quiz ? ['Score', 'Maximaal'] : [])]];
    for (const r of responses) {
      const row = [C.stamp(r.at), ...cols.map((c) => cellValue(c, r))];
      if (quiz) {
        const s = C.score(form, r.answers);
        row.push(s.points, s.max);
      }
      rows.push(row);
    }
    return rows;
  }
  /* CSV zoals Excel in Nederland het verwacht: puntkomma's, komma als decimaalteken, regels met CRLF. */
  function toCSV(rows, delimiter) {
    const sep = delimiter || ';';
    const cell = (v) => {
      let s = typeof v === 'number' ? String(v).replace('.', ',') : String(v == null ? '' : v);
      /* Een antwoord dat met = + - of @ begint, mag in een spreadsheet geen formule worden. */
      if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return /["\r\n]/.test(s) || s.includes(sep) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return rows.map((r) => r.map(cell).join(sep)).join('\r\n');
  }

  /* ---------- Het losse invulbestand ---------- */
  const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /* Eén HTML-bestand dat zonder Pillar in elke browser werkt: formulier, opmaak en script staan erin.
     De sleutel van een quiz gaat alleen mee als de invuller na afloop de score mag zien. */
  function standaloneHtml(form) {
    const hideKey = !(form.settings.quiz && form.settings.showScore !== false);
    const data = JSON.stringify(publicForm(form, hideKey)).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    return [
      '<!doctype html>',
      '<html lang="nl">',
      '<head>',
      '<meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
      '<meta name="generator" content="Pillar Forms">',
      '<title>' + escHtml(form.heading || 'Formulier') + '</title>',
      '<style>',
      'html{background:#f5f3ee}body{margin:0;padding:24px 14px 48px}',
      '.pf-foot{max-width:720px;margin:18px auto 0;text-align:center;font:12px system-ui,sans-serif;color:#8a8794}',
      FILL_CSS,
      '</style>',
      '</head>',
      '<body>',
      '<main id="pf-root"></main>',
      '<p class="pf-foot">Gemaakt met Pillar Forms. Je antwoorden blijven op dit apparaat tot je ze zelf verstuurt.</p>',
      '<noscript><p style="font:16px system-ui,sans-serif;text-align:center">Zet JavaScript aan om dit formulier in te vullen.</p></noscript>',
      '<script>',
      '(function () {',
      '"use strict";',
      'var form = ' + data + ';',
      'var C = (' + core.toString() + ')();',
      'var mount = (' + fillFactory.toString() + ')(C);',
      'mount(document.getElementById("pf-root"), form, { standalone: true });',
      '})();',
      '</scr' + 'ipt>',
      '</body>',
      '</html>',
      '',
    ].join('\n');
  }

  const api = Object.assign({}, C, {
    core: C, mountFill, FILL_CSS, ACCENTS, newItem, normalize, fixConditions, cleanResponse, publicForm, parseResponse, extractResponses,
    merge, mergeSummary, mean, median, histogram, tally, quizStats, filterValues, filterResponses, columns, cellValue, toRows, toCSV, standaloneHtml,
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PillarSurvey = api;
})(typeof window !== 'undefined' ? window : globalThis);
