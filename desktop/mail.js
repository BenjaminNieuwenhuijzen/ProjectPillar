/* Pillar Mail — het deel dat in het hoofdproces draait: accounts, IMAP en SMTP.
   Het venster roept via preload.js `pillarDesktop.mail.call(methode, parameters)` aan; dat komt hier
   binnen in call(). Meldingen terug naar het venster gaan via ctx.emit(payload). */
'use strict';

const methods = {};

async function call(ctx, event, method, params) {
  const fn = Object.prototype.hasOwnProperty.call(methods, method) ? methods[method] : null;
  if (!fn) return { ok: false, error: 'Onbekende opdracht: ' + method };
  try {
    return { ok: true, result: await fn(ctx, params || {}, event) };
  } catch (e) {
    return { ok: false, error: (e && e.message) || 'onbekende fout' };
  }
}

module.exports = { call, methods };
