/* Pillar — hulpfuncties van de bureaublad-app zonder Electron, zodat ze los te testen zijn. */
'use strict';
const path = require('node:path');

const WIN = process.platform === 'win32';

/* Alleen deze bestanden en mappen horen bij de pagina's van Pillar. */
const PUBLIC = /^\/([a-z]+\.html|(css|js|img)\/[\w.-]+)$/;

const FILTERS = {
  pillar: 'Pillar-bestand',
  html: 'Webpagina',
  doc: 'Word-document',
  docx: 'Word-document',
  odt: 'OpenDocument-tekst',
  rtf: 'RTF-document',
  md: 'Markdown-bestand',
  txt: 'Tekstbestand',
  csv: 'CSV-bestand',
  tsv: 'Tekst met tabs',
  xlsx: 'Excel-werkmap',
  ods: 'OpenDocument-spreadsheet',
  pptx: 'PowerPoint-presentatie',
  odp: 'OpenDocument-presentatie',
  pdf: 'PDF-document',
  png: 'PNG-afbeelding',
  svg: 'SVG-afbeelding',
  ics: 'Agendabestand',
  vcf: 'Visitekaartje',
  xml: 'XML-bestand',
  json: 'JSON-bestand',
  eml: 'E-mailbericht',
  pillarantwoord: 'Antwoord op een Pillar-formulier',
};

/* De apps van Pillar; elke app heeft een eigen pagina, snelkoppeling en pictogram. */
const APPS = {
  write: 'Write', sheets: 'Sheets', slides: 'Slides', notes: 'Notes', agenda: 'Agenda',
  base: 'Base', draw: 'Draw', project: 'Project', forms: 'Forms', mail: 'Mail',
};

/* Bestanden die Pillar kan openen en omzetten; gebruikt voor het Openen-venster. De installer
   (build/installer.nsh) zet Pillar bij dezelfde extensies in "Openen met". */
const OPENABLE = {
  Documenten: ['docx', 'doc', 'dotx', 'dot', 'odt', 'rtf', 'txt', 'md', 'html', 'htm'],
  Spreadsheets: ['xlsx', 'xls', 'xlsm', 'xltx', 'ods', 'csv', 'tsv'],
  Presentaties: ['pptx', 'ppt', 'ppsx', 'pps', 'potx', 'odp'],
  Overig: ['ics', 'vcf', 'eml', 'json', 'xml', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'pillarantwoord'],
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

/* De sprekersweergave van Slides: pillar://app/slides.html?presenter=<document-id>. */
function isPresenterUrl(url) {
  const u = appUrl(url);
  return !!u && u.pathname === '/slides.html' && validId(u.searchParams.get('presenter'));
}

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

/* Haalt de bestanden uit de opdrachtregel (dubbelklik in de Verkenner, "Openen met"). Elk bestaand
   bestand telt: een .pillar-bestand gaat open zoals het is, een ander bestand wordt omgezet.
   Mappen en de eigen onderdelen van de app (bij starten vanuit de broncode) doen niet mee. */
function fileArgs(argv, cwd, exists) {
  const out = [];
  for (const arg of (argv || []).slice(1)) {
    if (typeof arg !== 'string' || !arg || arg.startsWith('-') || !extOf(arg) || /^(asar|js|exe)$/.test(extOf(arg))) continue;
    const full = path.resolve(cwd || '.', arg);
    if (exists(full) && !out.some((f) => samePath(f, full))) out.push(full);
  }
  return out;
}

/* De app waarmee Pillar is gestart: `--app=write` uit een snelkoppeling in het startmenu. */
function appArg(argv) {
  for (const arg of (argv || []).slice(1)) {
    const m = typeof arg === 'string' && /^--app=([a-z]+)$/.exec(arg);
    if (m && Object.prototype.hasOwnProperty.call(APPS, m[1])) return m[1];
  }
  return null;
}

/* Bij welke app hoort een pagina? '/write.html' → 'write'; de startpagina en onbekende pagina's → null. */
function appOfPage(pathname) {
  const m = /^\/([a-z]+)\.html$/.exec(String(pathname || ''));
  return m && Object.prototype.hasOwnProperty.call(APPS, m[1]) ? m[1] : null;
}

/* De filters van het Openen-venster. */
function openFilters() {
  const all = ['pillar', ...Object.values(OPENABLE).flat()];
  return [
    { name: 'Alle ondersteunde bestanden', extensions: all },
    { name: 'Pillar-bestand', extensions: ['pillar'] },
    ...Object.keys(OPENABLE).map((name) => ({ name, extensions: OPENABLE[name] })),
    { name: 'Alle bestanden', extensions: ['*'] },
  ];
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

module.exports = {
  APPS, OPENABLE, validId, kvFile, pathKey, samePath, extOf, withExt, cleanName, filterFor, appUrl, isAppUrl, resolveAsset,
  fileArgs, appArg, appOfPage, openFilters, isPresenterUrl, explain,
};
