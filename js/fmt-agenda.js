/* Pillar — bestandsformaten van de agenda: iCalendar (.ics) en vCard (.vcf).
   Het lezen en schrijven van de regels zelf doet js/calendar.js; dit bestand maakt er een agenda van
   (en andersom) en meldt de twee formaten aan bij het register (js/formats.js).
   Werkt in de browser (window.PillarFmtAgenda) en in Node (module.exports) voor de tests. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const C = node ? require('./calendar.js') : root.PillarCalendar;

  const COLORS = ['#2470c9', '#0e8f7e', '#c8325e', '#a8720b', '#5b4bdb', '#5d7c1d', '#b0409c'];
  let seq = 0;
  const uid = () => (root.Pillar && root.Pillar.uid ? root.Pillar.uid() : Date.now().toString(36) + (seq++).toString(36).padStart(6, '0'));
  const MAX = 5000;

  /* De naam van de agenda zoals die in het bestand staat (X-WR-CALNAME), of ''. */
  function calendarName(text) {
    const m = /^X-WR-CALNAME(?:;[^:\r\n]*)?:(.*)$/im.exec(String(text));
    return m ? m[1].replace(/\\([,;\\])/g, '$1').replace(/\\n/gi, ' ').trim().slice(0, 40) : '';
  }

  /* iCalendar → agenda. Afspraken zonder categorie komen in één categorie met de naam van de agenda of het bestand. */
  function icsToAgenda(text, title) {
    const found = C.parseICS(String(text || ''));
    if (!found.events.length && !found.tasks.length) throw new Error('in dit bestand staan geen afspraken of taken');
    const cats = [];
    const catId = (name) => {
      const label = String(name || '').trim().slice(0, 40);
      if (!label) return '';
      let c = cats.find((x) => x.name.toLowerCase() === label.toLowerCase());
      if (!c && cats.length < 30) cats.push((c = { id: uid(), name: label, color: COLORS[cats.length % COLORS.length] }));
      return c ? c.id : '';
    };
    const fallback = calendarName(text) || String(title || '').trim().slice(0, 40) || 'Geïmporteerd';
    const events = found.events.slice(0, MAX).map((e) => {
      const { category, ...rest } = e;
      return { id: uid(), ...rest, cat: catId(category || fallback) };
    });
    const tasks = found.tasks.slice(0, MAX).map((t) => ({ id: uid(), title: t.title, due: t.due || '', done: !!t.done, prio: false, notes: t.notes || '' }));
    if (!cats.length) catId(fallback);
    return { cats, events, tasks, contacts: [], view: events.length ? 'month' : 'tasks' };
  }

  /* Agenda → iCalendar, met de categorie bij elke afspraak. */
  function agendaToIcs(data, title, stamp) {
    data = data || {};
    const cats = new Map((Array.isArray(data.cats) ? data.cats : []).map((c) => [c.id, c.name]));
    return C.toICS(Array.isArray(data.events) ? data.events : [], Array.isArray(data.tasks) ? data.tasks : [], {
      name: title || '', stamp, category: (ev) => cats.get(ev.cat) || '',
    });
  }

  /* vCard → agenda met die contacten. */
  function vcfToAgenda(text) {
    const found = C.parseVCF(String(text || ''));
    if (!found.length) throw new Error('in dit bestand staan geen contacten');
    return {
      cats: ['Werk', 'Privé', 'Familie'].map((name, i) => ({ id: uid(), name, color: COLORS[i] })),
      events: [], tasks: [], view: 'contacts',
      contacts: found.slice(0, MAX).map((c) => ({ id: uid(), ...c })),
    };
  }

  function agendaToVcf(data) {
    const contacts = (data && Array.isArray(data.contacts) ? data.contacts : []).slice();
    contacts.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'nl', { sensitivity: 'base' }));
    return C.toVCF(contacts);
  }

  /* Begint de inhoud (na een eventuele BOM en witruimte) met deze tekst? */
  function startsWith(bytes, word) {
    let i = 0;
    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3;
    while (i < bytes.length && (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0d || bytes[i] === 0x0a)) i++;
    for (let k = 0; k < word.length; k++) if ((bytes[i + k] | 0x20) !== (word.charCodeAt(k) | 0x20)) return false;
    return true;
  }

  const formats = [
    {
      id: 'ics', ext: ['ics', 'ical'], name: 'Agendabestand (iCalendar)', app: 'agenda', group: 'agenda', binary: false, mime: 'text/calendar;charset=utf-8',
      sniff: (bytes) => startsWith(bytes, 'BEGIN:VCALENDAR'),
      read: async (text, info) => icsToAgenda(text, info && info.title),
      write: async (data, info) => agendaToIcs(data, info && info.title),
    },
    {
      id: 'vcf', ext: ['vcf', 'vcard'], name: 'Visitekaartjes (vCard)', app: 'agenda', group: 'agenda', binary: false, mime: 'text/vcard;charset=utf-8',
      sniff: (bytes) => startsWith(bytes, 'BEGIN:VCARD'),
      read: async (text) => vcfToAgenda(text),
      write: async (data) => agendaToVcf(data),
    },
  ];

  const api = { icsToAgenda, agendaToIcs, vcfToAgenda, agendaToVcf, calendarName, startsWith, formats };
  if (node) module.exports = api;
  else {
    root.PillarFmtAgenda = api;
    if (root.Pillar && root.Pillar.formats) for (const f of formats) root.Pillar.formats.register(f);
  }
})(typeof window !== 'undefined' ? window : globalThis);
