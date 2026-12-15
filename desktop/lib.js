/* Pillar — hulpfuncties van de bureaublad-app zonder Electron, zodat ze los te testen zijn. */
'use strict';
const path = require('node:path');

const WIN = process.platform === 'win32';

/* Alleen deze bestanden en mappen horen bij de pagina's van Pillar. */
const PUBLIC = /^\/(index\.html|write\.html|sheets\.html|slides\.html|(css|js|img)\/[\w.-]+)$/;

const FILTERS = {
  pillar: 'Pillar-bestand',
  html: 'Webpagina',
  doc: 'Word-document',
  txt: 'Tekstbestand',
  csv: 'CSV-bestand',
  pdf: 'PDF-document',
};

const MIME = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
};

const validId = (id) => typeof id === 'string' && /^[a-z0-9]{6,40}$/.test(id);

/* Sleutel van de interne bibliotheek → bestandsnaam, of null als de sleutel niet van Pillar is. */
function kvFile(dir, key) {
  const m = typeof key === 'string' && /^pillar:(index|(doc|sync):[a-z0-9]{6,40})$/.exec(key);
  return m ? path.join(dir, m[1].replace(':', '-') + '.json') : null;
}

const pathKey = (file) => {
  const full = path.resolve(String(file));
  return WIN ? full.toLowerCase() : full;
};
const samePath = (a, b) => pathKey(a) === pathKey(b);

const extOf = (name) => path.extname(String(name || '')).slice(1).toLowerCase();

function withExt(file, ext) {
  return ext && extOf(file) !== ext ? file + '.' + ext : file;
}

/* Maakt van een voorgestelde naam een veilige bestandsnaam met de juiste extensie. */
function cleanName(name, ext) {
  const base = String(name || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return withExt(base || 'pillar', ext);
}

const filterFor = (ext) => (ext ? { name: FILTERS[ext] || ext.toUpperCase() + '-bestand', extensions: [ext] } : { name: 'Alle bestanden', extensions: ['*'] });

/* De pagina's van Pillar staan op pillar://app/…; al het andere hoort niet in het venster. */
function appUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'pillar:' && u.host === 'app' ? u : null;
  } catch (e) {
    return null;
  }
}
const isAppUrl = (url) => !!appUrl(url);

/* Zet een pillar://-adres om naar een bestand binnen de app, of null als het daar niet hoort. */
function resolveAsset(root, url) {
  const u = appUrl(url);
  if (!u) return null;
  let rel;
  try {
    rel = decodeURIComponent(u.pathname);
  } catch (e) {
    return null;
  }
  if (rel === '/') rel = '/index.html';
  if (!PUBLIC.test(rel) || !MIME[extOf(rel)]) return null;
  return { file: path.join(root, rel), type: MIME[extOf(rel)] };
}

/* Haalt de .pillar-bestanden uit de opdrachtregel (dubbelklik in de Verkenner, "Openen met"). */
function fileArgs(argv, cwd, exists) {
  const out = [];
  for (const arg of (argv || []).slice(1)) {
    if (typeof arg !== 'string' || arg.startsWith('-') || extOf(arg) !== 'pillar') continue;
    const full = path.resolve(cwd || '.', arg);
    if (exists(full) && !out.some((f) => samePath(f, full))) out.push(full);
  }
  return out;
}

/* Foutmelding in gewone taal voor de meest voorkomende schijffouten. */
function explain(err) {
  switch (err && err.code) {
    case 'ENOENT': return 'het bestand of de map bestaat niet meer';
    case 'EACCES':
    case 'EPERM': return 'geen toestemming om dit bestand te lezen of te schrijven';
    case 'EBUSY': return 'het bestand is in gebruik door een ander programma';
    case 'ENOSPC': return 'de schijf is vol';
    case 'EROFS': return 'de schijf is alleen-lezen';
    case 'EISDIR': return 'dit is een map, geen bestand';
    default: return (err && err.message) || 'onbekende fout';
  }
}

module.exports = { validId, kvFile, pathKey, samePath, extOf, withExt, cleanName, filterFor, appUrl, isAppUrl, resolveAsset, fileArgs, explain };
