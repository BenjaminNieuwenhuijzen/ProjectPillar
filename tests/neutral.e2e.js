/* Tests van de neutrale omzetters van Notes, Agenda, Base en Draw en van de agendaformaten (.ics, .vcf):
   start de echte app, zet documenten om tussen de apps en opent het resultaat.
   Uitvoeren met: node --test tests/neutral.e2e.js (op Linux zonder beeldscherm: xvfb-run -a …) */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = process.env.PILLAR_APP ? path.resolve(process.env.PILLAR_APP) : path.join(__dirname, '..');
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), 'pillar-' + name + '-'));
const MINE = ['notes', 'agenda', 'base', 'draw'];
const TEMPLATES = { notes: 'project', agenda: 'werkweek', base: 'klanten', draw: 'stroomschema' };

async function launch(userData, args) {
  const app = await electron.launch({
    executablePath: require('electron'),
    args: [ROOT, ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...(args || [])],
    env: { ...process.env, PILLAR_USER_DATA: userData },
  });
  const win = await app.firstWindow();
  await win.waitForLoadState('load');
  /* Elke fout in een pagina telt, behalve een omzetter van een andere werker die er nog niet is. */
  const errors = [];
  win.on('pageerror', (e) => errors.push(String(e && e.message)));
  win.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|ERR_FILE_NOT_FOUND|net::ERR/.test(m.text())) errors.push(m.text());
  });
  return { app, win, errors };
}

const answerSave = (app, file) =>
  app.evaluate(({ dialog }, f) => {
    dialog.showSaveDialog = async () => (f ? { canceled: false, filePath: f } : { canceled: true });
  }, file);
const answerOpen = (app, file) =>
  app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, file);

async function until(check, what) {
  const end = Date.now() + 10000;
  let last;
  while (Date.now() < end) {
    try {
      last = await check();
      if (last) return last;
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail('Niet gebeurd binnen 10 seconden: ' + what + (last instanceof Error ? ' (' + last.message + ')' : ''));
}

const hub = async (win) => {
  await win.goto('pillar://app/index.html');
  await win.waitForSelector('#doc-list');
};
/* Laadt de omzetters op de pagina die nu open staat. */
const ready = (win) => win.evaluate(async () => {
  await window.Pillar.withFormats();
  return window.Pillar.neutral.types();
});
/* Wat er van een document in de app in beeld staat. */
const visible = {
  notes: (win) => win.evaluate(() => document.body.innerText),
  agenda: (win) => win.evaluate(() => document.body.innerText),
  base: (win) => win.evaluate(() => document.body.innerText),
  draw: (win) => win.evaluate(() => [...document.querySelectorAll('svg text')].map((t) => t.textContent).join('\n') + '\n' + document.body.innerText),
};
const openDoc = async (win, type, id) => {
  await win.goto('pillar://app/' + type + '.html?id=' + id);
  await win.waitForSelector('.ab-title');
  await win.waitForTimeout(250);
};
const storeDoc = (win, id) => win.evaluate((i) => window.Pillar.store.get(i), id);

/* Maakt van elk van de vier apps een document uit een sjabloon en geeft { type: id }. */
async function seed(win) {
  const ids = {};
  for (const type of MINE) {
    await win.goto('pillar://app/' + type + '.html?template=' + TEMPLATES[type]);
    await win.waitForSelector('.ab-title');
    ids[type] = new URL(win.url()).searchParams.get('id');
  }
  await hub(win);
  /* De agenda uit het sjabloon heeft geen contacten; zet er twee bij. */
  await win.evaluate((id) => {
    const P = window.Pillar;
    const doc = P.store.get(id);
    doc.data.contacts.push(
      { id: P.uid(), name: 'Anna Zoet', org: 'Bakkerij Zoet', role: 'Eigenaar', email: 'anna@voorbeeld.example', phone: '010 1234567', mobile: '06 12345678', address: 'Dorpsstraat 1, Rotterdam', birthday: '1980-05-17', notes: '' },
      { id: P.uid(), name: 'Bram de Boer', org: '', role: '', email: 'bram@voorbeeld.example', phone: '', mobile: '', address: '', birthday: '', notes: 'Fietsenmaker' });
    P.store.save(doc);
  }, ids.agenda);
  return ids;
}

test('elk van de vier apps laat zich omzetten naar elke andere app en terug', async () => {
  const { app, win, errors } = await launch(tmp('data'));
  try {
    const ids = await seed(win);
    const types = await ready(win);
    for (const t of MINE) assert.ok(types.includes(t), 'omzetter voor ' + t + ' is aangemeld');

    /* Alle paren in één keer in de pagina: bron → neutraal → doel → neutraal → bron. */
    const result = await win.evaluate(({ ids, mine }) => {
      const P = window.Pillar;
      const out = { made: [], problems: [], neutral: {} };
      for (const src of mine) {
        const doc = P.store.get(ids[src]);
        const n = P.neutral.to(src, doc.data, doc.title);
        out.neutral[src] = { html: n.html.length, tables: n.tables.map((t) => [t.name, t.rows.length]) };
        if (!n.html || !Array.isArray(n.tables)) out.problems.push(src + ': to() geeft geen html of tabellen');
        for (const dst of P.neutral.types()) {
          if (dst === src) continue;
          try {
            const made = P.formats.convert(doc, dst);
            const back = P.neutral.to(dst, made.data, made.title);
            if (!back.html) out.problems.push(src + ' → ' + dst + ': leeg na terugzetten');
            const again = P.neutral.from(src, { ...back, title: doc.title });
            if (!again || typeof again !== 'object') out.problems.push(src + ' → ' + dst + ' → ' + src + ': geen gegevens');
            out.made.push({ src, dst, id: made.id });
          } catch (e) {
            out.problems.push(src + ' → ' + dst + ': ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e));
          }
        }
        /* En terug naar zichzelf via de eigen neutrale vorm. */
        try {
          const self = P.store.create(src, doc.title + ' (heen en terug)', P.neutral.from(src, n));
          out.made.push({ src, dst: src, id: self.id });
        } catch (e) {
          out.problems.push(src + ' → ' + src + ': ' + e);
        }
      }
      return out;
    }, { ids, mine: MINE });
    assert.deepEqual(result.problems, []);
    for (const src of MINE) assert.ok(result.neutral[src].html > 50, src + ' geeft een document met inhoud');

    /* Open elk gemaakt document echt in zijn app: geen fouten, en de app toont het. */
    for (const m of result.made) {
      await openDoc(win, m.dst, m.id);
      assert.deepEqual(errors, [], 'fouten bij het openen van ' + m.src + ' → ' + m.dst);
      assert.match(win.url(), new RegExp(m.dst + '\\.html\\?id=' + m.id), m.src + ' → ' + m.dst + ' blijft open');
    }
    const id = (src, dst) => result.made.find((m) => m.src === src && m.dst === dst).id;

    /* Notes → Base: de tabel uit de pagina Planning wordt een Base-tabel met de koppen als velden. */
    let d = await storeDoc(win, id('notes', 'base'));
    const planning = d.data.tables.find((t) => t.name === 'Planning');
    assert.ok(planning, 'tabel Planning');
    assert.deepEqual(planning.fields.map((f) => f.name), ['Fase', 'Wat', 'Gereed']);
    assert.equal(planning.rows.length, 3);
    assert.equal(planning.rows[0][planning.fields[0].id], 'Start');

    /* Notes → Notes: secties en pagina's blijven, afvinklijsten ook. */
    const notesSrc = await storeDoc(win, ids.notes);
    d = await storeDoc(win, id('notes', 'notes'));
    assert.deepEqual(d.data.sections.map((s) => [s.name, s.pages.map((p) => p.title)]), notesSrc.data.sections.map((s) => [s.name, s.pages.map((p) => p.title)]));
    assert.match(d.data.sections[2].pages[0].html, /<ul class="todo"><li>Eerste idee<\/li><\/ul>/);
    assert.match(d.data.sections[0].pages[0].html, /<h3>Doel<\/h3>/);

    /* Notes → Draw: tekst op de pagina, koppen groot; de tabel als raster van rechthoeken. */
    d = await storeDoc(win, id('notes', 'draw'));
    const drawn = d.data.pages.flatMap((p) => p.items);
    assert.ok(drawn.some((it) => it.kind === 'text' && it.text === 'Overzicht' && it.bold && it.size >= 26));
    assert.ok(drawn.filter((it) => it.kind === 'rect').length >= 12, 'raster van de tabel Planning');
    assert.ok(drawn.every((it) => it.kind === 'line' || (it.x >= 0 && it.y >= 0 && it.y + it.h <= 1123 + 1)), 'alles staat binnen de pagina');
    await openDoc(win, 'draw', d.id);
    assert.match(await visible.draw(win), /Doel en afspraken/);

    /* Base → Notes: elke tabel een pagina met de tabel erin. */
    d = await storeDoc(win, id('base', 'notes'));
    assert.deepEqual(d.data.sections.map((s) => s.pages.map((p) => p.title)), [['Klanten', 'Orders']]);
    assert.match(d.data.sections[0].pages[0].html, /<table>.*Bakkerij Zoet.*<\/table>/s);
    await openDoc(win, 'notes', d.id);
    assert.match(await visible.notes(win), /Bakkerij Zoet/);

    /* Base → Base: veldtypen worden teruggevonden; verwijzingen zijn tekst geworden. */
    d = await storeDoc(win, id('base', 'base'));
    const types2 = (t) => Object.fromEntries(t.fields.map((f) => [f.name, f.type]));
    assert.deepEqual(types2(d.data.tables[0]), { Naam: 'text', Contactpersoon: 'text', 'E-mail': 'link', Telefoon: 'text', Plaats: 'text', Status: 'text', 'Klant sinds': 'date' });
    assert.deepEqual(types2(d.data.tables[1]), { Omschrijving: 'text', Klant: 'text', Datum: 'date', Bedrag: 'money', Betaald: 'bool', Status: 'text' });
    const orders = d.data.tables[1];
    const val = (r, name) => r[orders.fields.find((f) => f.name === name).id];
    assert.equal(val(orders.rows[0], 'Klant'), 'Bakkerij Zoet');
    assert.equal(val(orders.rows[2], 'Bedrag'), 1290.5);
    assert.equal(val(orders.rows[0], 'Betaald'), true);
    assert.equal(val(orders.rows[0], 'Datum'), '2026-10-06');
    await openDoc(win, 'base', d.id);
    assert.match(await visible.base(win), /Fietsenwinkel De Ketting/);

    /* Een kolom met weinig verschillende waarden wordt een keuzeveld; getallen blijven getallen. */
    await ready(win);
    const typed = await win.evaluate(() => {
      const rows = [['Artikel', 'Soort', 'Aantal', 'Prijs', 'Website', 'Toelichting']];
      for (let i = 0; i < 9; i++) rows.push(['Artikel ' + i, i % 2 ? 'Groot' : 'Klein', i + 1, 2.5 * i, 'www.voorbeeld.example/' + i, i === 3 ? 'Een lange toelichting.\nMet een tweede regel.' : '']);
      const data = window.Pillar.neutral.from('base', { title: 'Voorraad', tables: [{ name: 'Voorraad', rows }], html: '' });
      const t = data.tables[0];
      return { fields: t.fields.map((f) => [f.name, f.type, f.options || null]), first: t.fields.map((f) => t.rows[1][f.id]), n: t.rows.length };
    });
    assert.deepEqual(typed.fields, [['Artikel', 'text', null], ['Soort', 'choice', ['Klein', 'Groot']], ['Aantal', 'number', null], ['Prijs', 'money', null], ['Website', 'link', null], ['Toelichting', 'long', null]]);
    assert.deepEqual(typed.first, ['Artikel 1', 'Groot', 2, 2.5, 'www.voorbeeld.example/1', undefined]);
    assert.equal(typed.n, 9);

    /* Base → Agenda: klanten worden contacten, orders (met een datum) afspraken. */
    d = await storeDoc(win, id('base', 'agenda'));
    assert.equal(d.data.contacts.length, 5);
    assert.deepEqual([d.data.contacts[0].name, d.data.contacts[0].email, d.data.contacts[0].phone], ['Bakkerij Zoet', 'anna@bakkerijzoet.example', '010 123 45 67']);
    assert.equal(d.data.events.length, 6);
    assert.deepEqual([d.data.events[0].title, d.data.events[0].date, d.data.events[0].allDay], ['Nieuwe website', '2026-10-06', true]);
    /* Wat de agenda niet kent, staat in de notities; de afspraken krijgen de naam van de tabel als categorie. */
    assert.equal(d.data.events[0].notes, 'Klant: Bakkerij Zoet\nBedrag: 2450\nBetaald: Ja\nStatus: Geleverd');
    assert.deepEqual(d.data.cats.map((c) => c.name), ['Orders']);
    assert.ok(d.data.events.every((e) => e.cat === d.data.cats[0].id));
    assert.equal(d.data.contacts[0].address, 'Rotterdam');
    assert.equal(d.data.contacts[0].notes, 'Contactpersoon: Anna Zoet\nStatus: Actief\nKlant sinds: 14-03-2023');
    await openDoc(win, 'agenda', d.id);

    /* Agenda → Base → Agenda: afspraken met tijd en herhaling, taken en contacten komen terug. */
    const agendaSrc = await storeDoc(win, ids.agenda);
    d = await storeDoc(win, id('agenda', 'base'));
    assert.deepEqual(d.data.tables.map((t) => t.name), ['Afspraken', 'Taken', 'Contacten']);
    assert.equal(d.data.tables[0].fields.find((f) => f.name === 'Datum').type, 'date');
    d = await storeDoc(win, id('agenda', 'agenda'));
    const ev = (e, cats) => [e.title, e.date, e.start, e.stop, e.repeat, (cats.find((c) => c.id === e.cat) || {}).name];
    const byDate = (a, b) => (a.date + a.start).localeCompare(b.date + b.start);
    assert.deepEqual(d.data.events.slice().sort(byDate).map((e) => ev(e, d.data.cats)), agendaSrc.data.events.slice().sort(byDate).map((e) => ev(e, agendaSrc.data.cats)));
    assert.deepEqual(d.data.tasks.map((t) => [t.title, t.due, t.done, t.prio]), agendaSrc.data.tasks.map((t) => [t.title, t.due, t.done, t.prio]));
    assert.deepEqual(d.data.contacts.map((c) => [c.name, c.email, c.mobile, c.birthday, c.address]), [
      ['Anna Zoet', 'anna@voorbeeld.example', '06 12345678', '1980-05-17', 'Dorpsstraat 1, Rotterdam'], ['Bram de Boer', 'bram@voorbeeld.example', '', '', '']]);

    /* Draw → Notes en Base: de teksten van de vormen en de verbindingen. */
    d = await storeDoc(win, id('draw', 'notes'));
    /* De naam van de tekenpagina wordt de sectie, de grote titel op de tekening de pagina. */
    assert.deepEqual(d.data.sections.map((x) => [x.name, x.pages.map((p) => p.title)]), [['Aanvraag', ['Aanvraag afhandelen']]]);
    const drawPage = d.data.sections[0].pages[0];
    assert.match(drawPage.html, /Gegevens controleren/);
    assert.match(drawPage.html, /<li>Alles compleet\? → Aanvraag verwerken \(ja\)<\/li>/);
    d = await storeDoc(win, id('draw', 'base'));
    assert.deepEqual(d.data.tables.map((t) => t.name), ['Teksten', 'Verbindingen']);
    assert.deepEqual(d.data.tables[1].fields.map((f) => f.name), ['Pagina', 'Van', 'Naar', 'Bijschrift']);
    assert.equal(d.data.tables[1].rows.length, 7);

    /* Draw → Draw: de teksten komen als tekstvakken terug. */
    d = await storeDoc(win, id('draw', 'draw'));
    assert.ok(d.data.pages[0].items.some((it) => it.kind === 'text' && it.text === 'Aanvraag afhandelen'));
    assert.deepEqual(errors, []);
  } finally {
    await app.close().catch(() => {});
  }
});

/* Een kleine PNG van 3 × 2 beeldpunten. */
const PNG = 'data:image/png;base64,' + (() => {
  const zlib = require('node:zlib');
  const crc = (buf) => {
    let c = ~0;
    for (const b of buf) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    return (~c) >>> 0;
  };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(300, 0);
  head.writeUInt32BE(200, 4);
  head[8] = 8;
  head[9] = 2;
  const raw = Buffer.alloc(200 * (1 + 300 * 3), 0x80);
  for (let y = 0; y < 200; y++) raw[y * 901] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64');
})();

test('een document met koppen, lijsten, een tabel en een afbeelding komt goed in de vier apps', async () => {
  const { app, win, errors } = await launch(tmp('data'));
  try {
    await hub(win);
    await ready(win);
    const html =
      '<p>Inleiding vooraf.</p><h1>Project Zon</h1><p>Doel van het project.</p><h2>Planning</h2>' +
      '<table><tbody><tr><th>Datum</th><th>Onderwerp</th><th>Plaats</th><th>Begin</th></tr>' +
      '<tr><td>12-01-2027</td><td>Startoverleg</td><td>Kantoor</td><td>10:00</td></tr><tr><td>15 februari 2027</td><td>Oplevering</td><td></td><td></td></tr></tbody></table>' +
      '<h2>Acties</h2><ul><li>[x] Offerte sturen</li><li>[ ] Planning maken</li></ul><p>Kick-off op 3 maart 2027 om 14.30 uur in de kantine</p><p>Taart regelen</p>' +
      '<h1>Bijlagen</h1><p><img src="' + PNG + '" alt="Schets van het dak"></p>';
    const made = await win.evaluate(({ html, mine }) => {
      const P = window.Pillar;
      const out = {};
      for (const type of mine) out[type] = P.store.create(type, 'Project Zon', P.neutral.from(type, { title: 'Project Zon', html })).id;
      return out;
    }, { html, mine: MINE });

    /* Notes: kop 1 = sectie, kop 2 = pagina; de tekst vooraf en de tekst direct onder een sectie worden pagina's. */
    let d = await storeDoc(win, made.notes);
    assert.deepEqual(d.data.sections.map((s) => [s.name, s.pages.map((p) => p.title)]), [
      ['Algemeen', ['Project Zon']], ['Project Zon', ['Project Zon', 'Planning', 'Acties']], ['Bijlagen', ['Bijlagen']]]);
    const acties = d.data.sections[1].pages[2].html;
    assert.match(acties, /<ul class="todo"><li data-done="">Offerte sturen<\/li><li>Planning maken<\/li><\/ul>/);
    assert.match(d.data.sections[2].pages[0].html, /<img src="data:image\/png/);
    assert.match(d.data.sections[1].pages[1].html, /<table>/);
    await openDoc(win, 'notes', made.notes);
    assert.match(await visible.notes(win), /Inleiding vooraf/);

    /* Agenda: de tabel met een datumkolom wordt afspraken; regels met een datum ook; de rest taken. */
    d = await storeDoc(win, made.agenda);
    assert.deepEqual(d.data.events.map((e) => [e.title, e.date, e.allDay, e.start, e.stop, e.place]), [
      ['Startoverleg', '2027-01-12', false, '10:00', '11:00', 'Kantoor'],
      ['Oplevering', '2027-02-15', true, '', '', ''],
      ['Kick-off in de kantine', '2027-03-03', false, '14:30', '15:30', ''],
    ]);
    assert.deepEqual(d.data.cats.map((c) => c.name), ['Planning', 'Project Zon']);
    assert.deepEqual(d.data.events.map((e) => d.data.cats.findIndex((c) => c.id === e.cat)), [0, 0, 1]);
    assert.deepEqual(d.data.tasks.map((t) => [t.title, t.done]), [
      ['Inleiding vooraf.', false], ['Doel van het project.', false], ['Offerte sturen', true], ['Planning maken', false], ['Taart regelen', false]]);
    await openDoc(win, 'agenda', made.agenda);
    assert.deepEqual(errors, []);

    /* Base: de tabel wordt een tabel met velden van het juiste type. */
    d = await storeDoc(win, made.base);
    assert.deepEqual(d.data.tables.map((t) => t.name), ['Planning']);
    assert.deepEqual(d.data.tables[0].fields.map((f) => [f.name, f.type]), [['Datum', 'date'], ['Onderwerp', 'text'], ['Plaats', 'text'], ['Begin', 'text']]);
    assert.equal(d.data.tables[0].rows[1][d.data.tables[0].fields[0].id], '2027-02-15');
    await openDoc(win, 'base', made.base);
    assert.match(await visible.base(win), /Startoverleg/);

    /* Draw: tekst en raster op staande pagina's, de afbeelding op een eigen liggende pagina, passend en met bijschrift. */
    d = await storeDoc(win, made.draw);
    assert.equal(d.data.pages.length, 2);
    const [flow, picture] = d.data.pages;
    assert.deepEqual([flow.w, flow.h], [794, 1123]);
    assert.ok(flow.items.some((it) => it.kind === 'text' && it.text === 'Project Zon' && it.size === 32 && it.bold));
    assert.equal(flow.items.filter((it) => it.kind === 'rect').length, 12);
    assert.ok(flow.items.some((it) => it.kind === 'text' && /☑|\[x\] Offerte sturen/.test(it.text)));
    assert.deepEqual([picture.w, picture.h, picture.name], [1123, 794, 'Schets van het dak']);
    const img = picture.items.find((it) => it.kind === 'image');
    assert.deepEqual([img.w, img.h], [300, 200], 'de afbeelding houdt haar eigen maat en verhouding');
    assert.ok(img.x > 0 && img.y > 0 && img.x + img.w < picture.w && img.y + img.h < picture.h);
    assert.ok(picture.items.some((it) => it.kind === 'text' && it.text === 'Schets van het dak'));
    /* Geen overlap: elk volgend tekstvak of raster begint onder het vorige. */
    const tops = flow.items.filter((it) => it.kind === 'text').map((it) => [it.y, it.y + it.h]);
    for (let i = 1; i < tops.length; i++) assert.ok(tops[i][0] >= tops[i - 1][1], 'tekstvak ' + i + ' overlapt het vorige');
    await openDoc(win, 'draw', made.draw);
    assert.match(await visible.draw(win), /Doel van het project/);
    assert.deepEqual(errors, []);

    /* Een grote afbeelding wordt verkleind tot ze op de pagina past (hier: alleen de maat uit de PNG-kop telt). */
    await ready(win);
    const big = await win.evaluate((src) => {
      const bin = atob(src.split(',')[1]);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      new DataView(bytes.buffer).setUint32(16, 3000);
      new DataView(bytes.buffer).setUint32(20, 4000);
      let s = '';
      for (const b of bytes) s += String.fromCharCode(b);
      const data = window.Pillar.neutral.from('draw', { title: 'Foto', html: '<img src="data:image/png;base64,' + btoa(s) + '">' });
      return data.pages.map((p) => ({ w: p.w, h: p.h, name: p.name, items: p.items.map((it) => ({ kind: it.kind, x: it.x, y: it.y, w: it.w, h: it.h })) }));
    }, PNG);
    assert.equal(big.length, 1, 'alleen de pagina met de afbeelding, geen lege tekstpagina ervoor');
    assert.deepEqual([big[0].w, big[0].h, big[0].name], [794, 1123, 'Afbeelding']);
    const it = big[0].items[0];
    assert.equal(Math.round((it.w / it.h) * 100), 75);
    assert.ok(it.x >= 40 && it.y >= 40 && it.x + it.w <= 754 && it.y + it.h <= 1083);
  } finally {
    await app.close().catch(() => {});
  }
});

const ICS = [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Verenigingsjaar',
  'BEGIN:VEVENT', 'SUMMARY:Ledenvergadering', 'DTSTART:20270310T193000', 'DTEND:20270310T213000', 'LOCATION:Clubhuis', 'END:VEVENT',
  'BEGIN:VEVENT', 'SUMMARY:Zomerkamp', 'DTSTART;VALUE=DATE:20270712', 'DTEND;VALUE=DATE:20270717', 'CATEGORIES:Jeugd', 'END:VEVENT',
  'BEGIN:VTODO', 'SUMMARY:Zaal reserveren', 'DUE;VALUE=DATE:20270301', 'END:VTODO',
  'END:VCALENDAR', '',
].join('\r\n');
const VCF = [
  'BEGIN:VCARD', 'VERSION:3.0', 'FN:Carla Groen', 'ORG:Hoveniersbedrijf Groen', 'EMAIL:carla@voorbeeld.example', 'TEL;TYPE=CELL:06 87654321', 'BDAY:1975-09-02', 'END:VCARD',
  'BEGIN:VCARD', 'VERSION:3.0', 'FN:Daan Visser', 'EMAIL:daan@voorbeeld.example', 'END:VCARD', '',
].join('\r\n');

test('een .ics en een .vcf openen vanaf de startpagina en importeren in andere apps', async () => {
  const dir = tmp('docs');
  const ics = path.join(dir, 'Vereniging.ics');
  const vcf = path.join(dir, 'Leden.vcf');
  fs.writeFileSync(ics, ICS);
  fs.writeFileSync(vcf, VCF);
  const { app, win, errors } = await launch(tmp('data'));
  try {
    /* Bestand openen op de startpagina: een .ics wordt een nieuwe agenda. */
    await hub(win);
    await answerOpen(app, ics);
    await win.click('#btn-open');
    await win.waitForURL(/agenda\.html\?id=/);
    await win.waitForSelector('.ab-title');
    assert.equal(await win.inputValue('.ab-title'), 'Vereniging');
    let d = await storeDoc(win, new URL(win.url()).searchParams.get('id'));
    assert.equal(d.type, 'agenda');
    assert.equal(d.file, undefined, 'het .ics-bestand wordt niet aan het document gekoppeld');
    assert.deepEqual(d.data.events.map((e) => [e.title, e.date, e.end, e.start, e.place]), [
      ['Ledenvergadering', '2027-03-10', '', '19:30', 'Clubhuis'], ['Zomerkamp', '2027-07-12', '2027-07-16', '', '']]);
    assert.deepEqual(d.data.cats.map((c) => c.name), ['Verenigingsjaar', 'Jeugd']);
    assert.deepEqual(d.data.tasks.map((t) => [t.title, t.due]), [['Zaal reserveren', '2027-03-01']]);

    /* In Agenda: Importeren uit ander bestand… met een .vcf geeft een agenda met die contacten. */
    await answerOpen(app, vcf);
    await win.click('.ab-menu-btn:has-text("Bestand")');
    await win.click('.menu-item:has-text("Importeren uit ander bestand")');
    await until(async () => {
      const id = new URL(win.url()).searchParams.get('id');
      return id && id !== d.id;
    }, 'het geïmporteerde bestand gaat open');
    await win.waitForSelector('.ab-title');
    d = await storeDoc(win, new URL(win.url()).searchParams.get('id'));
    assert.deepEqual(d.data.contacts.map((c) => [c.name, c.email, c.mobile, c.birthday]), [
      ['Carla Groen', 'carla@voorbeeld.example', '06 87654321', '1975-09-02'], ['Daan Visser', 'daan@voorbeeld.example', '', '']]);
    await until(async () => /Carla Groen/.test(await visible.agenda(win)), 'de contacten staan in beeld');

    /* In Base: dezelfde .vcf importeren geeft een tabel Contacten. */
    await win.goto('pillar://app/base.html');
    await win.waitForSelector('.ab-title');
    await answerOpen(app, vcf);
    await win.click('.ab-menu-btn:has-text("Bestand")');
    await win.click('.menu-item:has-text("Importeren uit ander bestand")');
    await win.waitForURL(/base\.html\?id=/);
    await until(async () => /Carla Groen/.test(await visible.base(win)), 'de contacten staan in de tabel');
    d = await storeDoc(win, new URL(win.url()).searchParams.get('id'));
    assert.deepEqual(d.data.tables.map((t) => t.name), ['Afspraken', 'Contacten'].filter((n) => n === 'Contacten'));
    assert.equal(d.data.tables[0].fields.find((f) => f.name === 'E-mail').type, 'link');
    assert.equal(d.data.tables[0].fields.find((f) => f.name === 'Verjaardag').type, 'date');

    /* In Notes: de .ics importeren geeft pagina's Afspraken en Taken met een tabel. */
    await win.goto('pillar://app/notes.html');
    await win.waitForSelector('.ab-title');
    await answerOpen(app, ics);
    await win.click('.ab-menu-btn:has-text("Bestand")');
    await win.click('.menu-item:has-text("Importeren uit ander bestand")');
    await win.waitForURL(/notes\.html\?id=/);
    await until(async () => /Ledenvergadering/.test(await visible.notes(win)), 'de afspraken staan op de pagina');
    d = await storeDoc(win, new URL(win.url()).searchParams.get('id'));
    assert.deepEqual(d.data.sections.map((s) => s.pages.map((p) => p.title)), [['Afspraken', 'Taken']]);

    /* In Draw: de .ics importeren geeft een pagina met de tabellen als raster. */
    await win.goto('pillar://app/draw.html');
    await win.waitForSelector('.ab-title');
    await answerOpen(app, ics);
    await win.click('.ab-menu-btn:has-text("Bestand")');
    await win.click('.menu-item:has-text("Importeren uit ander bestand")');
    await win.waitForURL(/draw\.html\?id=/);
    await until(async () => /Zomerkamp/.test(await visible.draw(win)), 'de afspraken staan op de tekening');

    /* Een .csv (als de tekstformaten er al zijn) in Agenda, Base en Notes. */
    const hasCsv = await win.evaluate(async () => {
      const F = await window.Pillar.withFormats();
      return !!F.byExt('csv');
    });
    if (hasCsv) {
      const csv = path.join(dir, 'Rooster.csv');
      fs.writeFileSync(csv, 'Datum;Onderwerp;Plaats\r\n05-04-2027;Voorjaarsschoonmaak;Clubhuis\r\n19-04-2027;Toernooi;Sporthal\r\n');
      for (const type of ['agenda', 'base', 'notes']) {
        await win.goto('pillar://app/' + type + '.html');
        await win.waitForSelector('.ab-title');
        await answerOpen(app, csv);
        await win.click('.ab-menu-btn:has-text("Bestand")');
        await win.click('.menu-item:has-text("Importeren uit ander bestand")');
        await win.waitForURL(new RegExp(type + '\\.html\\?id='));
        await win.waitForSelector('.ab-title');
        d = await until(async () => {
          const got = await storeDoc(win, new URL(win.url()).searchParams.get('id'));
          return got && got.title === 'Rooster' ? got : null;
        }, 'de csv is ' + type + ' geworden');
        if (type === 'agenda') assert.deepEqual(d.data.events.map((e) => [e.title, e.date, e.place]), [['Voorjaarsschoonmaak', '2027-04-05', 'Clubhuis'], ['Toernooi', '2027-04-19', 'Sporthal']]);
        if (type === 'base') assert.deepEqual(d.data.tables[0].fields.map((f) => [f.name, f.type]), [['Datum', 'date'], ['Onderwerp', 'text'], ['Plaats', 'text']]);
        if (type === 'notes') assert.match(d.data.sections[0].pages[0].html, /<table>.*Toernooi.*<\/table>/s);
      }
    }
    assert.deepEqual(errors, []);
  } finally {
    await app.close().catch(() => {});
  }
});

test('de vensters Openen in andere app en Exporteren als ander bestandstype', async () => {
  const dir = tmp('docs');
  const { app, win, errors } = await launch(tmp('data'));
  try {
    const ids = await seed(win);

    /* Vanuit Base naar Agenda via het venster. */
    await openDoc(win, 'base', ids.base);
    await win.click('.ab-menu-btn:has-text("Bestand")');
    await win.click('.menu-item:has-text("Openen in andere app")');
    await win.waitForSelector('dialog[open] .fmt-item.app');
    const apps = await win.$$eval('dialog[open] .fmt-item.app strong', (ns) => ns.map((n) => n.textContent));
    for (const name of ['Pillar Notes', 'Pillar Agenda', 'Pillar Draw']) assert.ok(apps.includes(name), name + ' staat in het venster');
    assert.ok(!apps.includes('Pillar Base'), 'de eigen app staat er niet bij');
    assert.ok(!apps.includes('Pillar Mail'), 'Mail heeft geen documenten');
    assert.equal(await win.isDisabled('dialog[open] .dlg-foot .btn.primary'), true, 'eerst kiezen, dan openen');
    await win.click('dialog[open] .fmt-item.app:has-text("Pillar Agenda")');
    await win.click('dialog[open] .dlg-foot .btn.primary');
    await win.waitForURL(/agenda\.html\?id=/);
    await win.waitForSelector('.ab-title');
    assert.equal(await win.inputValue('.ab-title'), 'Klanten en orders');
    const made = await storeDoc(win, new URL(win.url()).searchParams.get('id'));
    assert.equal(made.data.contacts.length, 5);
    assert.ok((await storeDoc(win, ids.base)).data.tables.length === 2, 'het oorspronkelijke bestand blijft zoals het is');

    /* Vanuit Agenda exporteren als .ics en als .vcf via het venster. */
    await openDoc(win, 'agenda', ids.agenda);
    for (const [ext, start] of [['ics', 'BEGIN:VCALENDAR'], ['vcf', 'BEGIN:VCARD']]) {
      const out = path.join(dir, 'Uit.' + ext);
      await answerSave(app, out);
      await win.click('.ab-menu-btn:has-text("Bestand")');
      await win.click('.menu-item:has-text("Exporteren als ander bestandstype")');
      await win.waitForSelector('dialog[open] .fmt-item');
      assert.equal(await win.isDisabled('dialog[open] .dlg-foot .btn.primary'), true);
      await win.click('dialog[open] .fmt-item[data-id="' + ext + '"]');
      await win.click('dialog[open] .dlg-foot .btn.primary');
      await until(() => fs.existsSync(out), 'het bestand ' + ext + ' is geschreven');
      const text = fs.readFileSync(out, 'utf8');
      assert.ok(text.startsWith(start), ext + ' begint met ' + start);
      if (ext === 'ics') assert.match(text, /SUMMARY:Weekstart[\s\S]*CATEGORIES:Werk/);
      if (ext === 'vcf') assert.match(text, /FN:Anna Zoet/);
      await win.waitForSelector('dialog[open]', { state: 'detached' });
    }

    /* Vanuit Notes exporteren als .ics: het notitieblok gaat via de neutrale vorm naar een agenda. */
    await openDoc(win, 'notes', ids.notes);
    await win.click('.ab-menu-btn:has-text("Bestand")');
    await win.click('.menu-item:has-text("Exporteren als ander bestandstype")');
    await win.waitForSelector('dialog[open] .fmt-item[data-id="ics"]');
    const heads = await win.$$eval('dialog[open] .fmt-head', (ns) => ns.map((n) => n.textContent));
    assert.ok(heads.includes('Agenda en contacten'));
    const out = path.join(dir, 'Notities.ics');
    await answerSave(app, out);
    await win.click('dialog[open] .fmt-item[data-id="ics"]');
    await win.click('dialog[open] .dlg-foot .btn.primary');
    await until(() => fs.existsSync(out), 'het notitieblok is als .ics geschreven');
    assert.match(fs.readFileSync(out, 'utf8'), /BEGIN:VTODO[\s\S]*SUMMARY:Eerste idee/);
    assert.deepEqual(errors, []);
  } finally {
    await app.close().catch(() => {});
  }
});
