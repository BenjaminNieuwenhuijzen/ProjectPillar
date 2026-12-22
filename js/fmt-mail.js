/* Pillar — e-mailberichten (.eml) horen bij Pillar Mail. Mail heeft geen documenten: het bericht gaat
   open in het leesvenster van Mail. Dat kan alleen in de Windows-app, want daar leest Mail het bestand. */
(function () {
  'use strict';
  const P = window.Pillar;
  if (!P || !P.formats) return;
  const dec = new TextDecoder('utf-8');

  P.formats.register({
    id: 'eml', ext: ['eml'], name: 'E-mailbericht', app: null, group: 'other', binary: true,
    sniff(bytes, ext) {
      if (ext === 'eml') return true;
      if (ext) return false;
      return /^(Received|Return-Path|From|Date|Subject|MIME-Version|Message-ID):/im.test(dec.decode(bytes.subarray(0, 600)));
    },
    handle(file) {
      if (!P.desktop || !file.path) throw new Error('e-mailberichten openen kan alleen in de Windows-app van Pillar');
      location.href = 'mail.html?eml=' + encodeURIComponent(file.path);
    },
  });
})();
