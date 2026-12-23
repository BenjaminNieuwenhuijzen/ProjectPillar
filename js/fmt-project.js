/* Pillar — Microsoft Project XML (.xml, MSPDI) lezen en schrijven voor Pillar Project.
   Het rekenwerk zit in js/schedule.js; dit bestand meldt het formaat aan bij het register. */
(function () {
  'use strict';
  const P = window.Pillar;
  const S = window.PillarSchedule;
  if (!P || !P.formats || !S) return;
  const dec = new TextDecoder('utf-8');
  const isoToday = () => {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  const holidays = () => (window.PillarCalendar ? window.PillarCalendar.holidaysNL : undefined);

  P.formats.register({
    id: 'mspdi', ext: ['xml'], name: 'Microsoft Project XML', app: 'project', group: 'project', mime: 'application/xml',
    /* Een gewoon XML-bestand is tekst; alleen de XML van Microsoft Project is een planning. */
    sniff(bytes, ext) {
      if (ext !== 'xml') return false;
      const head = dec.decode(bytes.subarray(0, 2000));
      return /<Project[\s>]/.test(head) && head.includes('schemas.microsoft.com/project');
    },
    read(text, info) {
      const res = S.fromMSPDI(text, { uid: P.uid, today: isoToday() });
      if (!res) throw new Error('dit is geen planning van Microsoft Project');
      if (res.title && info) info.title = res.title;
      return res.project;
    },
    write(data, info) {
      return S.toMSPDI(data, S.schedule(data, { holidays: holidays() }), (info && info.title) || 'Project');
    },
  });
})();
