/* Pillar Mail — het deel dat in het hoofdproces draait: accounts, IMAP en SMTP.
   Het venster roept via preload.js `pillarDesktop.mail.call(methode, parameters)` aan; dat komt hier
   binnen in call(). Meldingen terug naar het venster gaan via ctx.emit(payload).

   Wat waar staat (alles onder de gebruikersmap, in de map mail/):
     accounts.json            de accounts; het wachtwoord versleuteld met safeStorage (op Windows DPAPI)
     state.json               per account tot waar Postvak IN al gezien is (voor meldingen van nieuwe post)
     recent.json              eerder gebruikte adressen, voor automatisch aanvullen
     cache/<account>/…        mappenlijst, berichtenlijsten en gelezen berichten (.eml), om zonder
                              verbinding te kunnen lezen en de lijst meteen te tonen */
'use strict';
const { app, BrowserWindow, Notification, dialog, safeStorage, shell } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const U = require('../js/mailutil');

const methods = {};
const MAX_MESSAGE = 60 * 1024 * 1024; // grotere berichten halen we niet in hun geheel op
const MAX_INDEX = 1500; // zoveel regels van een berichtenlijst bewaren we per map
const POLL_MS = 3 * 60 * 1000;

/* Een fout met een begrijpelijke tekst en een code waar het venster op kan reageren. */
function fail(message, code) {
  const e = new Error(message);
  e.code = code || 'mail';
  e.friendly = true;
  return e;
}

async function call(ctx, event, method, params) {
  const fn = Object.prototype.hasOwnProperty.call(methods, method) ? methods[method] : null;
  if (!fn) return { ok: false, error: 'Onbekende opdracht: ' + method };
  try {
    const result = await fn(ctx, params || {}, event);
    return { ok: true, result: result === undefined ? null : result };
  } catch (e) {
    const err = explain(e);
    return { ok: false, error: err.message, code: err.code };
  }
}

/* ---------- Foutmeldingen in gewone taal ---------- */
function explain(e, host) {
  if (e && e.friendly) return e;
  const code = String((e && e.code) || '');
  const text = String((e && (e.responseText || e.response || e.message)) || '').trim();
  const where = host ? ' (' + host + ')' : '';
  if ((e && e.authenticationFailed) || code === 'EAUTH' || /AUTHENTICATIONFAILED|Invalid credentials|authentication failed|\b535\b/i.test(text)) {
    return fail('Aanmelden geweigerd' + where + ': controleer het e-mailadres en het wachtwoord. Bij Gmail, iCloud en Yahoo heb je een app-wachtwoord nodig.', 'auth');
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || code === 'EDNS') return fail('De server' + where + ' is niet gevonden. Controleer de servernaam en je internetverbinding.', 'offline');
  if (code === 'ECONNREFUSED') return fail('De server' + where + ' weigert de verbinding op deze poort. Controleer de poort en de beveiliging.', 'offline');
  if (code === 'ENETUNREACH' || code === 'EHOSTUNREACH' || code === 'ENETDOWN') return fail('Geen verbinding met het netwerk.', 'offline');
  if (/TIMEOUT|ETIMEDOUT|ETIME/i.test(code) || /timed? ?out/i.test(text)) return fail('De server' + where + ' reageert niet. Controleer je internetverbinding, de servernaam en de poort.', 'offline');
  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ALTNAME/i.test(code)) return fail('Het beveiligingscertificaat van de server' + where + ' is niet te vertrouwen.', 'tls');
  if (/WRONG_VERSION_NUMBER|wrong version number|ETLS|EPROTO/i.test(code + ' ' + text)) return fail('De gekozen beveiliging past niet bij deze poort' + where + '. Probeer SSL/TLS (poort 993 of 465) of STARTTLS (poort 143 of 587).', 'tls');
  if (code === 'ECONNRESET' || code === 'EPIPE' || code === 'NoConnection' || code === 'EConnectionClosed' || code === 'ECONNECTION' || code === 'ESOCKET' || code === 'ClosedAfterConnectTLS' || code === 'ClosedAfterConnectText') {
    return fail('De verbinding met de server' + where + ' is verbroken.', 'offline');
  }
  if (code === 'EENVELOPE') return fail('De server weigert een van de ontvangers: ' + text, 'send');
  if (code === 'EMESSAGE') return fail('De server weigert het bericht: ' + text, 'send');
  if (e && e.syscall && ['ENOENT', 'EACCES', 'EPERM', 'EBUSY', 'ENOSPC', 'EROFS', 'EISDIR'].includes(code)) return fail(require('./lib').explain(e), 'disk');
  if (e && (e.serverResponseCode || e.responseStatus || e.responseCode)) return fail('De server meldt: ' + (text || 'de opdracht is geweigerd'), 'server');
  return fail(text || 'onbekende fout', code || 'mail');
}

const connectionLost = (e, client) => {
  const code = String((e && e.code) || '');
  return (client && !client.usable) || ['NoConnection', 'ECONNRESET', 'EPIPE', 'EConnectionClosed', 'ETIMEDOUT'].includes(code);
};

/* ---------- Schijf ---------- */
let base = null; // de map mail/ in de gebruikersmap
const mailDir = (ctx) => base || (base = ctx.userFile('mail'));
const mailFile = (ctx, ...parts) => path.join(mailDir(ctx), ...parts);

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return fallback;
  }
}
function writeFile(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, data);
  try {
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.writeFileSync(file, data);
    fs.rmSync(tmp, { force: true });
  }
}
const writeJson = (file, value) => {
  try {
    writeFile(file, JSON.stringify(value));
  } catch (e) { /* de cache is niet onmisbaar */ }
};

const validId = (id) => typeof id === 'string' && /^[a-z0-9]{6,40}$/.test(id);
const boxKey = (box) => crypto.createHash('sha1').update(String(box)).digest('hex').slice(0, 20);
const cacheDir = (ctx, accId, box) => (box == null ? mailFile(ctx, 'cache', accId) : mailFile(ctx, 'cache', accId, boxKey(box)));

/* ---------- Accounts en wachtwoorden ---------- */
let accounts = null;
const sessionSecrets = new Map(); // wachtwoorden die niet versleuteld bewaard konden worden: alleen deze sessie

function loadAccounts(ctx) {
  if (!accounts) {
    const list = readJson(mailFile(ctx, 'accounts.json'), []);
    accounts = Array.isArray(list) ? list.filter((a) => a && validId(a.id)) : [];
  }
  return accounts;
}
function saveAccounts(ctx) {
  writeFile(mailFile(ctx, 'accounts.json'), JSON.stringify(accounts, null, 1));
}

/* Alleen voor de tests op Linux zonder sleutelring: PILLAR_MAIL_TEST_SECRETS=1 bewaart het wachtwoord
   leesbaar (base64). In de echte app gebeurt dit nooit; daar is het safeStorage of niet bewaren. */
const TEST_SECRETS = process.env.PILLAR_MAIL_TEST_SECRETS === '1' && !app.isPackaged;

function canEncrypt() {
  try {
    if (!safeStorage.isEncryptionAvailable()) return false;
    /* Op Linux zonder sleutelring "versleutelt" Chromium met een vast wachtwoord; dat telt niet. */
    if (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text') return false;
    return true;
  } catch (e) {
    return false;
  }
}
function protect(password) {
  if (canEncrypt()) return 'safe:' + safeStorage.encryptString(password).toString('base64');
  if (TEST_SECRETS) return 'test:' + Buffer.from(password, 'utf8').toString('base64');
  return '';
}
function secretOf(acc) {
  if (sessionSecrets.has(acc.id)) return sessionSecrets.get(acc.id);
  const s = String(acc.secret || '');
  try {
    if (s.startsWith('safe:')) return safeStorage.decryptString(Buffer.from(s.slice(5), 'base64'));
    if (s.startsWith('test:') && TEST_SECRETS) return Buffer.from(s.slice(5), 'base64').toString('utf8');
  } catch (e) { /* de sleutel van Windows is veranderd: het wachtwoord moet opnieuw worden ingevuld */ }
  return '';
}

const SECURITY = ['ssl', 'starttls', 'none'];
function cleanServer(s, fallbackPort) {
  const host = String((s && s.host) || '').trim().toLowerCase();
  const port = Number(s && s.port);
  if (!host || /[\s/\\@]/.test(host)) throw fail('Vul een geldige servernaam in.', 'input');
  return {
    host,
    port: Number.isInteger(port) && port > 0 && port < 65536 ? port : fallbackPort,
    security: SECURITY.includes(s.security) ? s.security : 'ssl',
  };
}
function cleanAccount(input, existing) {
  const email = String(input.email || '').trim();
  if (!U.validAddress(email)) throw fail('Vul een geldig e-mailadres in.', 'input');
  return {
    id: existing ? existing.id : crypto.randomBytes(6).toString('hex'),
    name: String(input.name || '').trim().slice(0, 120),
    email,
    user: String(input.user || '').trim() || email,
    imap: cleanServer(input.imap, 993),
    smtp: cleanServer(input.smtp, 587),
    signature: String(input.signature || '').slice(0, 20000),
    saveSent: input.saveSent !== false,
    looseTls: input.looseTls === true,
    secret: existing ? existing.secret : '',
  };
}
const publicAccount = (a) => ({
  id: a.id, name: a.name, email: a.email, user: a.user, imap: a.imap, smtp: a.smtp, signature: a.signature,
  saveSent: a.saveSent !== false, looseTls: !!a.looseTls, hasPassword: !!secretOf(a),
});

function need(ctx, id) {
  const acc = validId(id) && loadAccounts(ctx).find((a) => a.id === id);
  if (!acc) throw fail('Dit account bestaat niet meer.', 'account');
  return acc;
}

methods['accounts.list'] = (ctx) => ({ accounts: loadAccounts(ctx).map(publicAccount), canStore: canEncrypt() || TEST_SECRETS });

methods['accounts.save'] = (ctx, p) => {
  const list = loadAccounts(ctx);
  const existing = p.account && validId(p.account.id) ? list.find((a) => a.id === p.account.id) : null;
  const acc = cleanAccount(p.account || {}, existing);
  const password = typeof p.password === 'string' ? p.password : '';
  if (password) {
    acc.secret = protect(password);
    if (acc.secret) sessionSecrets.delete(acc.id);
    else sessionSecrets.set(acc.id, password);
  }
  if (!secretOf(acc)) throw fail('Vul het wachtwoord in.', 'input');
  if (existing) list[list.indexOf(existing)] = acc;
  else list.push(acc);
  saveAccounts(ctx);
  dropClient(acc.id);
  return publicAccount(acc);
};

methods['accounts.remove'] = (ctx, p) => {
  const acc = need(ctx, p.id);
  accounts = loadAccounts(ctx).filter((a) => a !== acc);
  saveAccounts(ctx);
  dropClient(acc.id);
  sessionSecrets.delete(acc.id);
  fs.rmSync(cacheDir(ctx, acc.id), { recursive: true, force: true });
  const state = readJson(mailFile(ctx, 'state.json'), {});
  delete state[acc.id];
  writeJson(mailFile(ctx, 'state.json'), state);
  return true;
};

/* Probeert aan te melden bij de IMAP- en de SMTP-server zonder iets op te slaan. */
methods['accounts.test'] = async (ctx, p) => {
  const existing = p.account && validId(p.account.id) ? loadAccounts(ctx).find((a) => a.id === p.account.id) : null;
  const acc = cleanAccount(p.account || {}, existing);
  const password = (typeof p.password === 'string' && p.password) || (existing ? secretOf(existing) : '');
  if (!password) throw fail('Vul het wachtwoord in.', 'input');
  const out = { imap: { ok: true }, smtp: { ok: true } };
  const { ImapFlow } = require('imapflow');
  const client = new ImapFlow({ ...imapOptions(acc, password), verifyOnly: true });
  client.on('error', () => {});
  try {
    await client.connect();
    if (acc.imap.security === 'starttls' && !client.secureConnection) throw fail('De server biedt geen STARTTLS aan; de verbinding zou onbeveiligd zijn.', 'tls');
  } catch (e) {
    out.imap = { ok: false, error: explain(e, acc.imap.host).message };
  }
  try {
    client.close();
  } catch (e) { /* al gesloten */ }
  const transport = smtpTransport(acc, password);
  try {
    await transport.verify();
  } catch (e) {
    out.smtp = { ok: false, error: explain(e, acc.smtp.host).message };
  }
  transport.close();
  return out;
};

/* ---------- Verbindingen ---------- */
const conns = new Map(); // account-id → { client, pending }

function imapOptions(acc, password) {
  const local = /^(localhost|127\.|\[?::1\]?$)/.test(acc.imap.host);
  return {
    host: acc.imap.host,
    port: acc.imap.port,
    secure: acc.imap.security === 'ssl',
    auth: { user: acc.user, pass: password },
    logger: false,
    tls: { rejectUnauthorized: !(acc.looseTls || local) },
    clientInfo: { name: 'Pillar Mail', version: app.getVersion() },
    connectionTimeout: 20000,
    greetingTimeout: 15000,
    maxIdleTime: 10 * 60 * 1000,
  };
}

function smtpTransport(acc, password) {
  const nodemailer = require('nodemailer');
  const local = /^(localhost|127\.|\[?::1\]?$)/.test(acc.smtp.host);
  return nodemailer.createTransport({
    host: acc.smtp.host,
    port: acc.smtp.port,
    secure: acc.smtp.security === 'ssl',
    requireTLS: acc.smtp.security === 'starttls',
    ignoreTLS: acc.smtp.security === 'none',
    auth: { user: acc.user, pass: password },
    tls: { rejectUnauthorized: !(acc.looseTls || local) },
    connectionTimeout: 20000,
    greetingTimeout: 15000,
    socketTimeout: 120000,
  });
}

function dropClient(accId) {
  const entry = conns.get(accId);
  if (!entry) return;
  conns.delete(accId);
  try {
    entry.client.close();
  } catch (e) { /* al gesloten */ }
}

function getClient(ctx, acc) {
  let entry = conns.get(acc.id);
  if (entry) {
    if (entry.pending) return entry.pending;
    if (entry.client.usable) return Promise.resolve(entry.client);
    dropClient(acc.id);
  }
  const password = secretOf(acc);
  if (!password) return Promise.reject(fail('Vul het wachtwoord van ' + acc.email + ' opnieuw in bij Accounts.', 'password'));
  const { ImapFlow } = require('imapflow');
  const client = new ImapFlow(imapOptions(acc, password));
  entry = { client, pending: null };
  client.on('error', () => {}); // zonder luisteraar zou een verbroken verbinding de app laten stoppen
  client.on('close', () => {
    if (conns.get(acc.id) === entry) conns.delete(acc.id);
  });
  client.on('exists', (info) => {
    if (info && info.count > info.prevCount && String(info.path).toUpperCase() === 'INBOX') checkSoon(ctx, acc.id);
  });
  entry.pending = client.connect().then(
    () => {
      entry.pending = null;
      if (acc.imap.security === 'starttls' && !client.secureConnection) {
        dropClient(acc.id);
        throw fail('De server ' + acc.imap.host + ' biedt geen STARTTLS aan; Pillar maakt geen onbeveiligde verbinding.', 'tls');
      }
      return client;
    },
    (e) => {
      if (conns.get(acc.id) === entry) conns.delete(acc.id);
      throw explain(e, acc.imap.host);
    }
  );
  conns.set(acc.id, entry);
  return entry.pending;
}

/* Voert fn uit op de verbinding van het account, zo nodig met de map box geopend. Is de verbinding
   intussen weggevallen, dan wordt er één keer opnieuw verbonden. */
async function run(ctx, acc, box, fn) {
  for (let attempt = 0; ; attempt++) {
    let client = null;
    try {
      client = await getClient(ctx, acc);
      if (box == null) return await fn(client);
      const lock = await client.getMailboxLock(box);
      try {
        return await fn(client, client.mailbox);
      } finally {
        lock.release();
      }
    } catch (e) {
      if (attempt === 0 && client && !e.friendly && connectionLost(e, client)) {
        dropClient(acc.id);
        continue;
      }
      throw explain(e, acc.imap.host);
    }
  }
}

app.on('before-quit', () => {
  for (const id of [...conns.keys()]) dropClient(id);
});

/* ---------- Mappen ---------- */
const foldersFile = (ctx, accId) => mailFile(ctx, 'cache', accId, 'folders.json');
const cachedFolders = (ctx, accId) => {
  const list = readJson(foldersFile(ctx, accId), null);
  return Array.isArray(list) ? list : null;
};

async function fetchFolders(ctx, acc) {
  const raw = await run(ctx, acc, null, (c) => c.list({ statusQuery: { messages: true, unseen: true } }));
  const list = raw
    .filter((f) => !(f.flags && f.flags.has('\\Noselect')) && !(f.flags && f.flags.has('\\NonExistent')))
    .map((f) => ({
      path: f.path,
      name: f.name,
      delimiter: f.delimiter || '/',
      specialUse: f.specialUse || '',
      flags: [...(f.flags || [])],
      total: (f.status && f.status.messages) || 0,
      unseen: (f.status && f.status.unseen) || 0,
    }));
  const arranged = U.arrangeFolders(list);
  writeJson(foldersFile(ctx, acc.id), arranged);
  return arranged;
}

async function foldersOf(ctx, acc) {
  return cachedFolders(ctx, acc.id) || fetchFolders(ctx, acc);
}

/* De map met een bepaalde rol; bestaat die niet, dan wordt ze aangemaakt. */
async function roleFolder(ctx, acc, role, create) {
  let folders = await foldersOf(ctx, acc);
  let f = U.findRole(folders, role);
  if (!f) {
    folders = await fetchFolders(ctx, acc);
    f = U.findRole(folders, role);
  }
  if (f || !create) return f ? f.path : null;
  const name = { sent: 'Sent', drafts: 'Drafts', trash: 'Trash', archive: 'Archive', junk: 'Junk' }[role];
  const made = await run(ctx, acc, null, (c) => c.mailboxCreate(name));
  await fetchFolders(ctx, acc);
  return made.path;
}

methods['folders.list'] = async (ctx, p) => {
  const acc = need(ctx, p.accountId);
  const cached = cachedFolders(ctx, acc.id);
  if (p.cached && cached) return { folders: cached, cached: true };
  try {
    return { folders: await fetchFolders(ctx, acc) };
  } catch (e) {
    if (cached) return { folders: cached, offline: true, error: e.message, code: e.code };
    throw e;
  }
};

function folderName(name) {
  const n = String(name || '').trim();
  if (!n || n.length > 120 || /[\u0000-\u001f"*%\\]/.test(n)) throw fail('Deze mapnaam kan niet. Gebruik geen aanhalingstekens, sterretjes of schuine strepen.', 'input');
  return n;
}

methods['folders.create'] = async (ctx, p) => {
  const acc = need(ctx, p.accountId);
  const name = folderName(p.name);
  const made = await run(ctx, acc, null, (c) => c.mailboxCreate(p.parent ? [String(p.parent), name] : name));
  return { path: made.path, folders: await fetchFolders(ctx, acc) };
};

methods['folders.rename'] = async (ctx, p) => {
  const acc = need(ctx, p.accountId);
  const name = folderName(p.name);
  const folders = await foldersOf(ctx, acc);
  const f = folders.find((x) => x.path === p.path);
  if (!f || f.role) throw fail('Deze map kan geen andere naam krijgen.', 'input');
  const parts = String(f.path).split(f.delimiter);
  parts[parts.length - 1] = name;
  const res = await run(ctx, acc, null, (c) => c.mailboxRename(f.path, parts.join(f.delimiter)));
  fs.rmSync(cacheDir(ctx, acc.id, f.path), { recursive: true, force: true });
  return { path: res.newPath, folders: await fetchFolders(ctx, acc) };
};

methods['folders.remove'] = async (ctx, p) => {
  const acc = need(ctx, p.accountId);
  const folders = await foldersOf(ctx, acc);
  const f = folders.find((x) => x.path === p.path);
  if (!f || f.role) throw fail('Deze map kan niet worden verwijderd.', 'input');
  await run(ctx, acc, null, (c) => c.mailboxDelete(f.path));
  fs.rmSync(cacheDir(ctx, acc.id, f.path), { recursive: true, force: true });
  return { folders: await fetchFolders(ctx, acc) };
};

/* Verwijdert alle berichten in een map definitief (bedoeld voor Prullenbak en Ongewenst). */
methods['folders.empty'] = async (ctx, p) => {
  const acc = need(ctx, p.accountId);
  const box = String(p.path);
  await run(ctx, acc, box, async (c, mb) => {
    if (mb.exists) await c.messageDelete('1:*');
  });
  fs.rmSync(cacheDir(ctx, acc.id, box), { recursive: true, force: true });
  return { folders: await fetchFolders(ctx, acc).catch(() => cachedFolders(ctx, acc.id) || []) };
};

/* ---------- Berichtenlijst ---------- */
const indexFile = (ctx, accId, box) => path.join(cacheDir(ctx, accId, box), 'index.json');
const emlFile = (ctx, accId, box, uid) => path.join(cacheDir(ctx, accId, box), Number(uid) + '.eml');

function loadIndex(ctx, accId, box) {
  const ix = readJson(indexFile(ctx, accId, box), null);
  return ix && Array.isArray(ix.items) ? ix : { uidValidity: '', total: 0, items: [] };
}
const saveIndex = (ctx, accId, box, ix) => writeJson(indexFile(ctx, accId, box), ix);

/* Past een regel in de bewaarde lijst aan (of verwijdert die met patch = null). */
function patchIndex(ctx, accId, box, uids, patch) {
  const ix = loadIndex(ctx, accId, box);
  const set = new Set(uids.map(Number));
  if (patch) ix.items.forEach((m) => set.has(m.uid) && Object.assign(m, patch));
  else {
    ix.items = ix.items.filter((m) => !set.has(m.uid));
    for (const uid of set) fs.rmSync(emlFile(ctx, accId, box, uid), { force: true });
  }
  saveIndex(ctx, accId, box, ix);
}

const addr = (list) => (list || []).filter((a) => a && a.address).map((a) => ({ name: a.name || '', address: a.address }));

/* Het tekstdeel waaruit het fragment voor de lijst komt, en of er bijlagen zijn. */
function inspectStructure(node) {
  const out = { text: null, html: null, attach: false };
  (function walk(n) {
    if (!n) return;
    if (n.childNodes && n.childNodes.length) return n.childNodes.forEach(walk);
    const type = String(n.type || '').toLowerCase();
    const named = (n.dispositionParameters && n.dispositionParameters.filename) || (n.parameters && n.parameters.name);
    const attached = n.disposition === 'attachment' || (named && !type.startsWith('text/') && !(n.id && type.startsWith('image/')));
    if (attached) out.attach = true;
    else if (type === 'text/plain' && !out.text) out.text = n;
    else if (type === 'text/html' && !out.html) out.html = n;
  })(node);
  return out;
}

function decodePart(buf, encoding, charset) {
  let bytes = buf;
  const enc = String(encoding || '').toLowerCase();
  if (enc === 'base64') {
    const clean = buf.toString('latin1').replace(/[^A-Za-z0-9+/]/g, '');
    bytes = Buffer.from(clean.slice(0, clean.length - (clean.length % 4)), 'base64');
  } else if (enc === 'quoted-printable') {
    const s = buf.toString('latin1').replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
    bytes = Buffer.from(s, 'latin1');
  }
  for (const cs of [charset, 'utf-8', 'latin1']) {
    try {
      return new TextDecoder(String(cs || 'utf-8').toLowerCase()).decode(bytes);
    } catch (e) { /* onbekende tekenset: probeer de volgende */ }
  }
  return '';
}

function summarize(msg) {
  const env = msg.envelope || {};
  const flags = msg.flags || new Set();
  const info = inspectStructure(msg.bodyStructure);
  let references = [];
  if (msg.headers) {
    const m = /^references:\s*([\s\S]*?)\r?\n(?!\s)/im.exec(msg.headers.toString('latin1') + '\r\n\r\n');
    if (m) references = U.idList(m[1].replace(/\s+/g, ' '));
  }
  const part = info.text || info.html;
  const when = env.date instanceof Date && !isNaN(env.date) ? env.date : msg.internalDate;
  return {
    uid: msg.uid,
    subject: env.subject || '',
    from: addr(env.from),
    to: addr(env.to),
    cc: addr(env.cc),
    date: when ? new Date(when).getTime() : 0,
    seen: flags.has('\\Seen'),
    flagged: flags.has('\\Flagged'),
    answered: flags.has('\\Answered'),
    draft: flags.has('\\Draft'),
    size: msg.size || 0,
    attach: info.attach,
    preview: '',
    messageId: U.cleanId(env.messageId),
    inReplyTo: U.cleanId(env.inReplyTo),
    references,
    _part: part ? { key: part.part || '1', encoding: part.encoding, charset: part.parameters && part.parameters.charset, html: part === info.html } : null,
  };
}

/* Haalt voor berichten zonder fragment het begin van de tekst op: per soort tekstdeel één opdracht. */
async function fillPreviews(client, items, known) {
  const groups = new Map();
  for (const it of items) {
    const old = known.get(it.uid);
    if (old && old.preview) it.preview = old.preview;
    else if (it._part) {
      const k = it._part.key + '|' + (it._part.html ? 'h' : 't');
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(it);
    }
  }
  for (const list of groups.values()) {
    const { key, html } = list[0]._part;
    const byUid = new Map(list.map((it) => [it.uid, it]));
    try {
      for await (const msg of client.fetch(list.map((it) => it.uid).join(','), { uid: true, bodyParts: [{ key, start: 0, maxLength: html ? 6000 : 900 }] }, { uid: true })) {
        const it = byUid.get(msg.uid);
        const buf = msg.bodyParts && [...msg.bodyParts.values()][0];
        if (!it || !buf) continue;
        const text = decodePart(buf, it._part.encoding, it._part.charset);
        it.preview = U.snippet(it._part.html ? U.htmlToText(text.replace(/<[^>]*$/, '')) : text, 160);
      }
    } catch (e) { /* zonder fragment is de lijst nog steeds bruikbaar */ }
  }
  for (const it of items) delete it._part;
}

function searchCriteria(q) {
  const s = U.parseSearch(q);
  const c = {};
  if (s.from) c.from = s.from;
  if (s.to) c.to = s.to;
  if (s.subject) c.subject = s.subject;
  if (s.unseen) c.seen = false;
  if (s.flagged) c.flagged = true;
  if (s.text) c.or = [{ from: s.text }, { subject: s.text }, { body: s.text }];
  return Object.keys(c).length ? c : { all: true };
}

methods['messages.cached'] = (ctx, p) => {
  const acc = need(ctx, p.accountId);
  const ix = loadIndex(ctx, acc.id, String(p.path));
  return { items: ix.items.slice(0, Math.max(1, Math.min(Number(p.limit) || 50, 500))), total: Math.max(ix.total, ix.items.length), cached: true };
};

/* Een deel van de berichtenlijst, nieuwste eerst. Met query zoekt de server. Zonder verbinding komt
   de bewaarde lijst terug met offline: true. */
methods['messages.list'] = async (ctx, p) => {
  const acc = need(ctx, p.accountId);
  const box = String(p.path);
  const limit = Math.max(1, Math.min(Number(p.limit) || 50, 200));
  const offset = Math.max(0, Number(p.offset) || 0);
  const query = String(p.query || '').trim();
  let ix = loadIndex(ctx, acc.id, box);
  try {
    return await run(ctx, acc, box, async (c, mb) => {
      const validity = String(mb.uidValidity);
      if (ix.uidValidity && ix.uidValidity !== validity) {
        fs.rmSync(cacheDir(ctx, acc.id, box), { recursive: true, force: true });
        ix = { uidValidity: validity, total: 0, items: [] };
      }
      ix.uidValidity = validity;
      const total = mb.exists || 0;
      let range;
      let found = null;
      const byUid = {};
      if (query) {
        const uids = ((await c.search(searchCriteria(query), { uid: true })) || []).sort((a, b) => b - a);
        found = uids.length;
        const page = uids.slice(offset, offset + limit);
        if (!page.length) return { items: [], total: found };
        range = page.join(',');
        byUid.uid = true;
      } else {
        if (!total || offset >= total) {
          if (!offset) {
            ix.items = [];
            ix.total = 0;
            saveIndex(ctx, acc.id, box, ix);
          }
          return { items: [], total };
        }
        const hi = total - offset;
        range = Math.max(1, hi - limit + 1) + ':' + hi;
      }
      const items = [];
      for await (const msg of c.fetch(range, { uid: true, envelope: true, flags: true, bodyStructure: true, size: true, internalDate: true, headers: ['references'] }, byUid)) {
        items.push(summarize(msg));
      }
      items.sort((a, b) => b.uid - a.uid);
      const known = new Map(ix.items.map((m) => [m.uid, m]));
      await fillPreviews(c, items, known);
      /* Werk de bewaarde lijst bij: wat de server in dit bereik niet meer heeft, verdwijnt. */
      const fresh = new Set(items.map((m) => m.uid));
      if (!query && items.length) {
        const hiUid = items[0].uid;
        const loUid = items[items.length - 1].uid;
        const gone = ix.items.filter((m) => !fresh.has(m.uid) && m.uid >= loUid && (m.uid <= hiUid || offset === 0));
        for (const m of gone) fs.rmSync(emlFile(ctx, acc.id, box, m.uid), { force: true });
        const goneSet = new Set(gone.map((m) => m.uid));
        ix.items = ix.items.filter((m) => !goneSet.has(m.uid));
      }
      ix.items = ix.items.filter((m) => !fresh.has(m.uid)).concat(items).sort((a, b) => b.uid - a.uid).slice(0, MAX_INDEX);
      ix.total = total;
      saveIndex(ctx, acc.id, box, ix);
      return { items, total: query ? found : total };
    });
  } catch (e) {
    if (e.code === 'offline' && !query) {
      return { items: ix.items.slice(offset, offset + limit), total: ix.items.length, offline: true, error: e.message };
    }
    throw e;
  }
};

/* ---------- Eén bericht ---------- */
const parsedCache = new Map(); // sleutel → ontleed bericht; alleen de laatste paar
function remember(key, value) {
  parsedCache.delete(key);
  parsedCache.set(key, value);
  while (parsedCache.size > 6) parsedCache.delete(parsedCache.keys().next().value);
  return value;
}

async function parseRaw(raw) {
  const mod = require('postal-mime');
  const PostalMime = mod.default || mod;
  return PostalMime.parse(raw);
}

const flat = (list) => {
  const out = [];
  for (const a of [].concat(list || [])) {
    if (a && Array.isArray(a.group)) out.push(...flat(a.group));
    else if (a && a.address) out.push({ name: a.name || '', address: a.address });
  }
  return out;
};
const bytesOf = (content) => (typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content.buffer ? content.buffer : content, content.byteOffset || 0, content.byteLength));

/* Maakt van een ontleed bericht wat het venster nodig heeft. Afbeeldingen die in het bericht zelf
   zitten (cid:) worden in de HTML gezet; de overige delen worden als bijlage genoemd. */
function toView(mail, size) {
  let html = mail.html || '';
  const attachments = [];
  (mail.attachments || []).forEach((a, index) => {
    const type = String(a.mimeType || 'application/octet-stream').toLowerCase();
    const cid = U.cleanId(a.contentId);
    const data = bytesOf(a.content);
    let inline = false;
    if (cid && html && /^image\/(png|jpe?g|gif|webp)$/.test(type) && data.length < 4 * 1024 * 1024) {
      const ref = 'cid:' + cid;
      if (html.includes(ref)) {
        html = html.split(ref).join('data:' + type + ';base64,' + data.toString('base64'));
        inline = true;
      }
    }
    if (!inline) attachments.push({ index, name: U.safeFileName(a.filename, 'bijlage-' + (index + 1)), type, size: data.length, risky: U.riskyAttachment(a.filename) });
  });
  const when = mail.date ? new Date(mail.date).getTime() : 0;
  const header = (key) => {
    const h = (mail.headers || []).find((x) => x.key === key);
    return h ? String(h.value || '') : '';
  };
  return {
    subject: mail.subject || '',
    from: flat(mail.from),
    to: flat(mail.to),
    cc: flat(mail.cc),
    bcc: flat(mail.bcc),
    replyTo: flat(mail.replyTo),
    date: isNaN(when) ? 0 : when,
    messageId: U.cleanId(mail.messageId),
    inReplyTo: U.cleanId(mail.inReplyTo),
    references: U.idList(mail.references),
    html,
    text: mail.text || '',
    attachments,
    size: size || 0,
    listUnsubscribe: header('list-unsubscribe'),
  };
}

/* De ruwe inhoud van een bericht: uit de cache, anders van de server (en dan de cache in). */
async function rawMessage(ctx, acc, box, uid, markSeen) {
  const file = emlFile(ctx, acc.id, box, uid);
  let raw = null;
  try {
    raw = fs.readFileSync(file);
  } catch (e) { /* nog niet eerder gelezen */ }
  if (raw) {
    if (markSeen) run(ctx, acc, box, (c) => c.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true })).catch(() => {});
    return raw;
  }
  raw = await run(ctx, acc, box, async (c) => {
    const msg = await c.fetchOne(String(uid), { uid: true, size: true }, { uid: true });
    if (!msg) throw fail('Dit bericht staat niet meer op de server.', 'gone');
    if (msg.size > MAX_MESSAGE) throw fail('Dit bericht is te groot om te openen (' + U.formatSize(msg.size) + ').', 'size');
    const full = await c.fetchOne(String(uid), { uid: true, source: true }, { uid: true });
    if (!full || !full.source) throw fail('Dit bericht staat niet meer op de server.', 'gone');
    if (markSeen) await c.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true }).catch(() => {});
    return full.source;
  });
  try {
    writeFile(file, raw);
  } catch (e) { /* zonder cache werkt het ook */ }
  return raw;
}

async function parsedMessage(ctx, acc, box, uid, markSeen) {
  const key = acc.id + '|' + box + '|' + uid;
  const raw = await rawMessage(ctx, acc, box, uid, markSeen);
  if (parsedCache.has(key)) return remember(key, parsedCache.get(key));
  return remember(key, { mail: await parseRaw(raw), size: raw.length });
}

methods['messages.get'] = async (ctx, p) => {
  const acc = need(ctx, p.accountId);
  const box = String(p.path);
  const uid = Number(p.uid);
  const markSeen = p.markSeen !== false;
  const { mail, size } = await parsedMessage(ctx, acc, box, uid, markSeen);
  if (markSeen) patchIndex(ctx, acc.id, box, [uid], { seen: true });
  return { ...toView(mail, size), uid, path: box, accountId: acc.id };
};

/* ---------- Markeren, verplaatsen, verwijderen ---------- */
const uidList = (uids) => {
  const list = [].concat(uids || []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (!list.length) throw fail('Geen bericht gekozen.', 'input');
  return list;
};

methods['messages.flag'] = async (ctx, p) => {
  const acc = need(ctx, p.accountId);
  const box = String(p.path);
  const uids = uidList(p.uids);
  const flag = p.flag === 'flagged' ? '\\Flagged' : '\\Seen';
  await run(ctx, acc, box, (c) => (p.value ? c.messageFlagsAdd(uids.join(','), [flag], { uid: true }) : c.messageFlagsRemove(uids.join(','), [flag], { uid: true })));
  patchIndex(ctx, acc.id, box, uids, p.flag === 'flagged' ? { flagged: !!p.value } : { seen: !!p.value });
  return true;
};

async function moveTo(ctx, acc, box, uids, target) {
  if (target === box) return;
  await run(ctx, acc, box, (c) => c.messageMove(uids.join(','), target, { uid: true }));
  patchIndex(ctx, acc.id, box, uids, null);
}

methods['messages.move'] = async (ctx, p) => {
  const acc = need(ctx, p.accountId);
  await moveTo(ctx, acc, String(p.path), uidList(p.uids), String(p.target));
  return true;
};

methods['messages.archive'] = async (ctx, p) => {
  const acc = need(ctx, p.accountId);
  const target = await roleFolder(ctx, acc, 'archive', true);
  await moveTo(ctx, acc, String(p.path), uidList(p.uids), target);
  return { target };
};

/* Verwijderen: naar de Prullenbak; wat daar al in zit (of als er geen Prullenbak is) definitief. */
methods['messages.remove'] = async (ctx, p) => {
  const acc = need(ctx, p.accountId);
  const box = String(p.path);
  const uids = uidList(p.uids);
  const trash = await roleFolder(ctx, acc, 'trash', true).catch(() => null);
  if (trash && trash !== box && !p.permanent) {
    await moveTo(ctx, acc, box, uids, trash);
    return { moved: true, target: trash };
  }
  await run(ctx, acc, box, (c) => c.messageDelete(uids.join(','), { uid: true }));
  patchIndex(ctx, acc.id, box, uids, null);
  return { moved: false };
};

/* ---------- Bijlagen en .eml ---------- */
const loose = new Map(); // losse .eml-bestanden die het venster toont: sleutel → ontleed bericht

async function attachmentOf(ctx, p) {
  let mail;
  if (p.eml) {
    const hit = loose.get(String(p.eml));
    if (!hit) throw fail('Dit bericht is niet meer geopend.', 'gone');
    mail = hit.mail;
  } else {
    const acc = need(ctx, p.accountId);
    mail = (await parsedMessage(ctx, acc, String(p.path), Number(p.uid), false)).mail;
  }
  const a = (mail.attachments || [])[Number(p.index)];
  if (!a) throw fail('Deze bijlage bestaat niet.', 'gone');
  return { name: U.safeFileName(a.filename, 'bijlage-' + (Number(p.index) + 1)), type: a.mimeType || 'application/octet-stream', data: bytesOf(a.content) };
}

methods['attachments.save'] = async (ctx, p, event) => {
  const a = await attachmentOf(ctx, p);
  const ext = U.extOf(a.name);
  const res = await dialog.showSaveDialog(ctx.winOf(event), {
    title: 'Bijlage opslaan',
    defaultPath: path.join(ctx.lastDir(), a.name),
    filters: ext ? [{ name: ext.toUpperCase() + '-bestand', extensions: [ext] }, { name: 'Alle bestanden', extensions: ['*'] }] : [{ name: 'Alle bestanden', extensions: ['*'] }],
  });
  if (res.canceled || !res.filePath) return null;
  ctx.setLastDir(path.dirname(res.filePath));
  fs.writeFileSync(res.filePath, a.data);
  return { path: res.filePath, name: path.basename(res.filePath) };
};

/* Slaat alle bijlagen van een bericht op in één map; bestaande bestanden worden niet overschreven. */
methods['attachments.saveAll'] = async (ctx, p, event) => {
  const res = await dialog.showOpenDialog(ctx.winOf(event), { title: 'Map kiezen voor de bijlagen', defaultPath: ctx.lastDir(), properties: ['openDirectory', 'createDirectory'] });
  if (res.canceled || !res.filePaths.length) return null;
  const dir = res.filePaths[0];
  ctx.setLastDir(dir);
  let count = 0;
  for (const index of [].concat(p.indexes || [])) {
    const a = await attachmentOf(ctx, { ...p, index });
    const ext = path.extname(a.name);
    const stem = a.name.slice(0, a.name.length - ext.length);
    let file = path.join(dir, a.name);
    for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, stem + ' (' + n + ')' + ext);
    fs.writeFileSync(file, a.data);
    count++;
  }
  return { dir, count };
};

/* Opent een bijlage met het programma dat Windows daarvoor heeft. Programma's en scripts niet:
   die kunnen alleen worden opgeslagen. */
methods['attachments.open'] = async (ctx, p) => {
  const a = await attachmentOf(ctx, p);
  if (U.riskyAttachment(a.name)) throw fail('“' + a.name + '” kan een programma of script zijn en wordt daarom niet rechtstreeks geopend. Sla de bijlage op als je de afzender vertrouwt.', 'risky');
  const dir = path.join(app.getPath('temp'), 'pillar-mail', crypto.randomBytes(5).toString('hex'));
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, a.name);
  fs.writeFileSync(file, a.data);
  const err = await shell.openPath(file);
  if (err) throw fail('Windows kan “' + a.name + '” niet openen: ' + err, 'open');
  return true;
};

methods['messages.saveEml'] = async (ctx, p, event) => {
  const acc = need(ctx, p.accountId);
  const raw = await rawMessage(ctx, acc, String(p.path), Number(p.uid), false);
  const res = await dialog.showSaveDialog(ctx.winOf(event), {
    title: 'Bericht opslaan',
    defaultPath: path.join(ctx.lastDir(), U.safeFileName(p.name, 'bericht') + '.eml'),
    filters: [{ name: 'E-mailbericht', extensions: ['eml'] }],
  });
  if (res.canceled || !res.filePath) return null;
  const file = /\.eml$/i.test(res.filePath) ? res.filePath : res.filePath + '.eml';
  ctx.setLastDir(path.dirname(file));
  fs.writeFileSync(file, raw);
  known.add(fileKey(file));
  return { path: file, name: path.basename(file) };
};

/* .eml-bestanden die Mail deze sessie zelf heeft opgeslagen. Samen met wat de gebruiker in Windows
   heeft aangewezen (ctx.isOffered) zijn dat de enige paden die het venster mag laten inlezen. */
const known = new Set();
const fileKey = (file) => {
  const full = path.resolve(String(file));
  return process.platform === 'win32' ? full.toLowerCase() : full;
};

async function showEml(raw, name) {
  if (raw.length > MAX_MESSAGE) throw fail('Dit bestand is te groot om te openen.', 'size');
  const mail = await parseRaw(raw);
  const token = crypto.randomBytes(8).toString('hex');
  loose.set(token, { mail });
  while (loose.size > 8) loose.delete(loose.keys().next().value);
  return { ...toView(mail, raw.length), eml: token, name: name || '' };
}

/* Toont een .eml-bestand: gekozen in een Openen-venster, of aangeleverd als pad of als inhoud. */
methods['eml.pick'] = async (ctx, p, event) => {
  const res = await dialog.showOpenDialog(ctx.winOf(event), {
    title: 'E-mailbericht openen',
    defaultPath: ctx.lastDir(),
    properties: ['openFile'],
    filters: [{ name: 'E-mailbericht', extensions: ['eml'] }, { name: 'Alle bestanden', extensions: ['*'] }],
  });
  if (res.canceled || !res.filePaths.length) return null;
  ctx.setLastDir(path.dirname(res.filePaths[0]));
  return showEml(fs.readFileSync(res.filePaths[0]), path.basename(res.filePaths[0]));
};
methods['eml.read'] = async (ctx, p) => {
  const file = String(p.path || '');
  if (!/\.eml$/i.test(file) || !path.isAbsolute(file)) throw fail('Dit is geen .eml-bestand.', 'input');
  if (!known.has(fileKey(file)) && !(ctx.isOffered && ctx.isOffered(file))) throw fail('Pillar opent alleen een bestand dat je zelf hebt aangewezen. Kies het met “E-mailbestand openen”.', 'input');
  return showEml(fs.readFileSync(file), path.basename(file));
};
methods['eml.parse'] = async (ctx, p) => showEml(Buffer.from(p.bytes || []), String(p.name || ''));

/* ---------- Schrijven en verzenden ---------- */
const picked = new Map(); // bestanden die de gebruiker als bijlage heeft aangewezen: sleutel → pad

methods['compose.pickFiles'] = async (ctx, p, event) => {
  const res = await dialog.showOpenDialog(ctx.winOf(event), { title: 'Bijlagen toevoegen', defaultPath: ctx.lastDir(), properties: ['openFile', 'multiSelections'] });
  if (res.canceled || !res.filePaths.length) return [];
  ctx.setLastDir(path.dirname(res.filePaths[0]));
  return res.filePaths.map((file) => {
    const token = crypto.randomBytes(8).toString('hex');
    picked.set(token, file);
    return { token, name: path.basename(file), size: fs.statSync(file).size };
  });
};

async function resolveAttachments(ctx, acc, list) {
  const out = [];
  for (const a of [].concat(list || [])) {
    if (a.token) {
      const file = picked.get(String(a.token));
      if (!file) throw fail('Een bijlage is niet meer beschikbaar; voeg haar opnieuw toe.', 'input');
      out.push({ filename: path.basename(file), content: fs.readFileSync(file) });
    } else if (a.ref) {
      const src = await attachmentOf(ctx, { accountId: acc.id, ...a.ref });
      out.push({ filename: src.name, content: src.data, contentType: src.type });
    } else if (a.data) {
      out.push({ filename: U.safeFileName(a.name, 'bijlage'), content: Buffer.from(a.data), contentType: a.type || undefined });
    }
  }
  return out;
}

const clean = (list) => U.dedupeAddresses([].concat(list || []).map((a) => ({ name: String(a.name || '').trim(), address: String(a.address || '').trim() }))).filter((a) => U.validAddress(a.address));

/* Bouwt het bericht op. Met keepBcc blijft de Bcc-regel staan (voor Concepten en Verzonden). */
async function buildMessage(ctx, acc, p, keepBcc, ids) {
  const MailComposer = require('nodemailer/lib/mail-composer');
  const options = {
    from: { name: acc.name, address: acc.email },
    to: clean(p.to),
    cc: clean(p.cc),
    bcc: clean(p.bcc),
    subject: String(p.subject || ''),
    text: String(p.text || ''),
    html: p.html ? String(p.html) : undefined,
    attachDataUrls: true,
    attachments: ids.attachments,
    messageId: ids.messageId,
    date: ids.date,
    inReplyTo: p.inReplyTo || undefined,
    references: p.references && p.references.length ? p.references : undefined,
    headers: { 'X-Mailer': 'Pillar Mail' },
  };
  const C = MailComposer.default || MailComposer;
  const node = new C(options).compile();
  node.keepBcc = !!keepBcc;
  return new Promise((resolve, reject) => node.build((err, buf) => (err ? reject(err) : resolve(buf))));
}

async function prepare(ctx, acc, p) {
  return {
    messageId: '<' + crypto.randomUUID() + '@' + (U.domainOf(acc.email) || 'pillar.local') + '>',
    date: new Date(),
    attachments: await resolveAttachments(ctx, acc, p.attachments),
  };
}

function noteRecipients(ctx, list) {
  const file = mailFile(ctx, 'recent.json');
  const recent = readJson(file, []);
  const all = Array.isArray(recent) ? recent : [];
  for (const a of list) {
    const hit = all.find((r) => r.address.toLowerCase() === a.address.toLowerCase());
    if (hit) {
      hit.count = (hit.count || 0) + 1;
      hit.last = Date.now();
      if (a.name) hit.name = a.name;
    } else all.push({ name: a.name, address: a.address, count: 1, last: Date.now() });
  }
  all.sort((a, b) => b.last - a.last);
  writeJson(file, all.slice(0, 400));
}
methods['recents.list'] = (ctx) => {
  const recent = readJson(mailFile(ctx, 'recent.json'), []);
  return Array.isArray(recent) ? recent : [];
};

async function dropDraft(ctx, acc, draft) {
  if (!draft || !draft.path || !draft.uid) return;
  await run(ctx, acc, String(draft.path), (c) => c.messageDelete(String(Number(draft.uid)), { uid: true })).catch(() => {});
  patchIndex(ctx, acc.id, String(draft.path), [Number(draft.uid)], null);
}

methods['compose.send'] = async (ctx, p) => {
  const acc = need(ctx, p.accountId);
  const password = secretOf(acc);
  if (!password) throw fail('Vul het wachtwoord van ' + acc.email + ' opnieuw in bij Accounts.', 'password');
  const rcpt = clean([].concat(p.to || [], p.cc || [], p.bcc || []));
  if (!rcpt.length) throw fail('Vul minstens één geldig e-mailadres in.', 'input');
  const ids = await prepare(ctx, acc, p);
  const raw = await buildMessage(ctx, acc, p, false, ids);
  const transport = smtpTransport(acc, password);
  try {
    await transport.sendMail({ envelope: { from: acc.email, to: rcpt.map((a) => a.address) }, raw });
  } catch (e) {
    throw explain(e, acc.smtp.host);
  } finally {
    transport.close();
  }
  noteRecipients(ctx, rcpt);
  /* Het bericht is weg. Wat hierna misgaat (kopie in Verzonden, concept opruimen) mag dat niet verbergen. */
  const result = { sent: true, warning: '' };
  if (acc.saveSent !== false) {
    try {
      const sent = await roleFolder(ctx, acc, 'sent', true);
      const copy = p.bcc && clean(p.bcc).length ? await buildMessage(ctx, acc, p, true, ids) : raw;
      await run(ctx, acc, null, (c) => c.append(sent, copy, ['\\Seen']));
      result.sentFolder = sent;
    } catch (e) {
      result.warning = 'Het bericht is verzonden, maar kon niet in Verzonden worden gezet: ' + explain(e).message;
    }
  }
  if (p.reply && p.reply.path && p.reply.uid && p.reply.kind !== 'forward') {
    const uid = String(Number(p.reply.uid));
    await run(ctx, acc, String(p.reply.path), (c) => c.messageFlagsAdd(uid, ['\\Answered'], { uid: true })).catch(() => {});
    patchIndex(ctx, acc.id, String(p.reply.path), [Number(uid)], { answered: true });
  }
  await dropDraft(ctx, acc, p.draft);
  return result;
};

/* Bewaart het bericht in Concepten; een eerdere versie van hetzelfde concept wordt vervangen. */
methods['compose.saveDraft'] = async (ctx, p) => {
  const acc = need(ctx, p.accountId);
  const ids = await prepare(ctx, acc, p);
  const raw = await buildMessage(ctx, acc, p, true, ids);
  const drafts = await roleFolder(ctx, acc, 'drafts', true);
  const res = await run(ctx, acc, null, (c) => c.append(drafts, raw, ['\\Draft', '\\Seen']));
  await dropDraft(ctx, acc, p.draft);
  return { path: drafts, uid: (res && res.uid) || 0 };
};

/* ---------- Bijblijven ---------- */
let pollTimer = null;
const soon = new Map();

function checkSoon(ctx, accId) {
  clearTimeout(soon.get(accId));
  soon.set(accId, setTimeout(() => {
    const acc = loadAccounts(ctx).find((a) => a.id === accId);
    if (acc) checkAccount(ctx, acc).catch(() => {});
  }, 1500));
}

function notify(ctx, acc, fresh) {
  try {
    if (!Notification.isSupported()) return;
    const first = fresh[0];
    const n = new Notification({
      title: fresh.length === 1 ? 'Nieuwe e-mail van ' + (U.displayName(first.from[0]) || 'onbekend') : fresh.length + ' nieuwe e-mails voor ' + acc.email,
      body: fresh.length === 1 ? first.subject || '(geen onderwerp)' : fresh.slice(0, 3).map((m) => U.displayName(m.from[0]) + ': ' + (m.subject || '(geen onderwerp)')).join('\n'),
      silent: false,
    });
    n.on('click', () => {
      const win = BrowserWindow.getAllWindows().find((w) => /\/mail\.html/.test(w.webContents.getURL())) || BrowserWindow.getAllWindows()[0];
      if (win) {
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
      }
      ctx.emit({ type: 'open-message', accountId: acc.id, path: 'INBOX', uid: first.uid });
    });
    n.show();
  } catch (e) { /* meldingen zijn een extraatje */ }
}

/* Kijkt of er in Postvak IN iets bij is gekomen sinds de vorige keer. */
async function checkAccount(ctx, acc) {
  const stateFile = mailFile(ctx, 'state.json');
  const status = await run(ctx, acc, null, (c) => c.status('INBOX', { messages: true, unseen: true, uidNext: true, uidValidity: true }));
  const state = readJson(stateFile, {});
  const prev = state[acc.id];
  const validity = String(status.uidValidity);
  let fresh = [];
  if (prev && prev.uidValidity === validity && status.uidNext > prev.uidNext) {
    fresh = await run(ctx, acc, 'INBOX', async (c) => {
      const list = [];
      for await (const msg of c.fetch(prev.uidNext + ':*', { uid: true, envelope: true, flags: true }, { uid: true })) {
        if (msg.uid >= prev.uidNext && !(msg.flags && msg.flags.has('\\Seen'))) list.push({ uid: msg.uid, subject: (msg.envelope && msg.envelope.subject) || '', from: addr(msg.envelope && msg.envelope.from) });
      }
      return list.sort((a, b) => b.uid - a.uid);
    }).catch(() => []);
  }
  state[acc.id] = { uidValidity: validity, uidNext: status.uidNext };
  writeJson(stateFile, state);
  ctx.emit({ type: 'counts', accountId: acc.id, path: 'INBOX', unseen: status.unseen || 0, total: status.messages || 0 });
  if (fresh.length) {
    ctx.emit({ type: 'new-mail', accountId: acc.id, path: 'INBOX', messages: fresh.slice(0, 10) });
    notify(ctx, acc, fresh);
  }
  return { unseen: status.unseen || 0, total: status.messages || 0, fresh: fresh.length };
}

async function checkAll(ctx) {
  const out = {};
  for (const acc of loadAccounts(ctx)) {
    try {
      out[acc.id] = await checkAccount(ctx, acc);
      ctx.emit({ type: 'status', accountId: acc.id, state: 'online' });
    } catch (e) {
      out[acc.id] = { error: e.message, code: e.code };
      ctx.emit({ type: 'status', accountId: acc.id, state: e.code === 'offline' ? 'offline' : 'error', message: e.message, code: e.code });
    }
  }
  return out;
}

/* Start het periodiek controleren (één keer per sessie) en controleert meteen. */
methods['sync.start'] = (ctx) => {
  if (!pollTimer) {
    pollTimer = setInterval(() => checkAll(ctx).catch(() => {}), Number(process.env.PILLAR_MAIL_POLL_MS) || POLL_MS);
    if (pollTimer.unref) pollTimer.unref();
    pruneCache(ctx);
  }
  return true;
};
methods['sync.check'] = (ctx) => checkAll(ctx);

/* Ruimt gelezen berichten op die al lang niet meer zijn geopend. */
function pruneCache(ctx) {
  const limit = Date.now() - 120 * 86400000;
  try {
    const root = mailFile(ctx, 'cache');
    for (const acc of fs.readdirSync(root)) {
      for (const box of fs.readdirSync(path.join(root, acc), { withFileTypes: true })) {
        if (!box.isDirectory()) continue;
        const dir = path.join(root, acc, box.name);
        for (const f of fs.readdirSync(dir)) {
          if (!f.endsWith('.eml')) continue;
          const st = fs.statSync(path.join(dir, f));
          if (Math.max(st.atimeMs, st.mtimeMs) < limit) fs.rmSync(path.join(dir, f), { force: true });
        }
      }
    }
  } catch (e) { /* nog geen cache */ }
}

module.exports = { call, methods };
