/* Pillar Base — van en naar de neutrale vorm (zie neutral.js).
   Wordt op de pagina's van alle apps geladen: alleen functies op de gegevens, niets van de Base-pagina zelf.
   database = { tables: [{ id, name, fields: [{ id, name, type, options, table, w }], rows: [{ id, [veld-id]: waarde }], sort, filters, hidden }] } */
(function () {
  'use strict';
  const P = window.Pillar;
  const N = P && P.neutral;
  const T = window.PillarTable;
  if (!N || !T) return;

  const MAX_ROWS = 20000;
  const field = (name, type, extra) => ({ id: P.uid(), name, type: type || 'text', ...extra });
  const makeTable = (name, fields, rows) => ({
    id: P.uid(), name, fields, sort: null, filters: [], hidden: [],
    rows: (rows || []).map((values) => {
      const r = { id: P.uid() };
      values.forEach((v, i) => {
        if (!T.isEmpty(v) && v !== false) r[fields[i].id] = v;
      });
      return r;
    }),
  });
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);

  /* ---------- Database → neutraal ----------
     Getallen en bedragen blijven getallen, datums worden dd-mm-jjjj, vinkjes Ja/Nee,
     en een verwijzing wordt de naam van het record waarnaar ze wijst. */
  function to(data) {
    const all = list(data && data.tables);
    const byId = new Map(all.map((t) => [t.id, t]));
    function show(t, f, r, depth) {
      const v = r[f.id];
      if (f.type === 'ref') {
        const target = byId.get(f.table);
        const row = target && !T.isEmpty(v) && depth < 3 ? list(target.rows).find((x) => x.id === v) : null;
        const first = row && list(target.fields)[0];
        return first ? show(target, first, row, depth + 1) || '(naamloos)' : '';
      }
      if (f.type === 'bool') return v === true ? 'Ja' : 'Nee';
      if ((f.type === 'number' || f.type === 'money') && typeof v === 'number') return v;
      if (T.isEmpty(v)) return null;
      return depth ? T.format(f.type, v) : f.type === 'date' ? T.format('date', v) : String(v);
    }
    const tables = all.map((t) => {
      const fields = list(t.fields);
      return { name: String(t.name || 'Tabel'), rows: [fields.map((f) => String(f.name || 'Veld')), ...list(t.rows).map((r) => fields.map((f) => show(t, f, r, 0)))] };
    });
    return { html: N.tablesToHtml(tables, { headings: true }), tables };
  }

  /* ---------- Neutraal → database ---------- */
  const MONEY = /(bedrag|prijs|kosten|waarde|totaal|saldo|omzet|tarief|loon|salaris|budget|€|eur\b|price|amount|cost)/i;
  const asText = (v) => (v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : v === true ? 'ja' : v === false ? 'nee' : String(v));

  function from(n) {
    const title = String(n.title || 'Tabel');
    const names = [];
    const tables = [];
    for (const src of n.tables || []) {
      let rows = (src.rows || []).filter((r) => Array.isArray(r) && r.some((c) => c != null && asText(c).trim() !== ''));
      if (!rows.length) continue;
      rows = rows.slice(0, MAX_ROWS + 1);
      const cols = rows.reduce((m, r) => Math.max(m, r.length), 0);
      /* De eerste rij is de kopregel als er alleen tekst in staat en er geen vakken leeg zijn. */
      const first = rows[0];
      const hasHead = src.header !== false && rows.length > 1 && first.length === cols &&
        first.every((c) => typeof c === 'string' && c.trim() && T.parseNumber(c) === null);
      const body = hasHead ? rows.slice(1) : rows;
      const fields = [];
      for (let c = 0; c < cols; c++) {
        const values = body.map((r) => asText(r[c]));
        let type = T.inferType(values);
        const name = T.uniqueName(hasHead ? first[c].trim().slice(0, 60) : cols === 1 ? 'Tekst' : 'Veld ' + (c + 1), fields.map((f) => f.name));
        if (type === 'number' && MONEY.test(name)) type = 'money';
        const f = field(name, type);
        if (type === 'choice') f.options = [...new Set(values.map((v) => v.trim()).filter(Boolean))];
        fields.push(f);
      }
      const fallback = src.header === false && src.name === 'Tekst';
      const name = T.uniqueName(String((fallback ? title : src.name) || 'Tabel').slice(0, 60), names);
      names.push(name);
      tables.push(makeTable(name, fields, body.map((r) => fields.map((f, c) => {
        const raw = r[c];
        if ((f.type === 'number' || f.type === 'money') && typeof raw === 'number') return raw;
        return T.parse(f.type, asText(raw));
      }))));
    }
    if (!tables.length) tables.push(makeTable(T.uniqueName(title.slice(0, 60), []), [field('Naam'), field('Notities', 'long')]));
    return { tables, cur: tables[0].id };
  }

  N.register('base', { to, from });
})();
