/* Pillar — hoofdproces van de bureaublad-app (Electron).
   Toont de pagina's van Pillar in een venster en regelt alles wat een browser niet mag:
   bestanden op schijf lezen en schrijven, Openen- en Opslaan-vensters en .pillar-bestanden uit de Verkenner. */
'use strict';
const { app, BrowserWindow, Menu, dialog, ipcMain, protocol, screen, session, shell } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const lib = require('./lib');
const mail = require('./mail');

const ROOT = path.join(__dirname, '..');
const HUB = 'pillar://app/index.html';
const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: http:; " +
  "font-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

if (process.env.PILLAR_USER_DATA) app.setPath('userData', path.resolve(process.env.PILLAR_USER_DATA));
if (process.platform === 'win32') app.setAppUserModelId('app.pillar.desktop');
app.commandLine.appendSwitch('lang', 'nl');
protocol.registerSchemesAsPrivileged([{ scheme: 'pillar', privileges: { standard: true, secure: true } }]);

const userFile = (name) => path.join(app.getPath('userData'), name);
const libraryDir = () => userFile('library');

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return fallback;
  }
}
/* Schrijft eerst naar een tijdelijk bestand, zodat een crash halverwege het oude bestand heel laat.
   Windows weigert het omwisselen soms als een virusscanner het bestand net leest; schrijf dan direct. */
function writeWhole(file, text) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, text, 'utf8');
  try {
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.writeFileSync(file, text, 'utf8');
    fs.rmSync(tmp, { force: true });
  }
}
function writeJson(file, value) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeWhole(file, JSON.stringify(value));
  } catch (e) { /* instellingen zijn niet onmisbaar */ }
}

/* ---------- Koppelingen tussen documenten en bestanden ----------
   Het venster noemt alleen document-id's. Welk pad daarbij hoort, bepaalt de gebruiker in een
   Openen- of Opslaan-venster of door een bestand te openen vanuit de Verkenner. */
let links = {};
const offered = new Set(); // paden die de gebruiker deze sessie zelf heeft aangewezen
const claims = new Map(); // document-id → id van het venster dat het bewerkt
const pending = new Map(); // venster-id → pad dat na het laden geopend moet worden
const known = new Map(); // document-id → hoe het bestand eruitzag toen Pillar het voor het laatst las of schreef
let lastDir = '';

const saveLinks = () => writeJson(userFile('links.json'), links);
const docForPath = (file) => Object.keys(links).find((id) => lib.samePath(links[id], file)) || null;

const digest = (text) => crypto.createHash('sha1').update(text).digest('hex');

function link(docId, file) {
  for (const id of Object.keys(links)) if (id !== docId && lib.samePath(links[id], file)) delete links[id];
  links[docId] = file;
  known.delete(docId);
  saveLinks();
  try {
    app.addRecentDocument(file);
  } catch (e) { /* niet op elk platform beschikbaar */ }
}

function readPillarFile(file) {
  try {
    const text = fs.readFileSync(file, 'utf8');
    return { ok: true, path: file, name: path.basename(file), text, mtime: fs.statSync(file).mtimeMs };
  } catch (e) {
    return { ok: false, path: file, name: path.basename(file), reason: e.code === 'ENOENT' ? 'missing' : 'error', message: lib.explain(e) };
  }
}

/* Is het bestand veranderd sinds Pillar het voor het laatst las of schreef? Een andere tijdstempel
   alleen is geen bewijs (netwerkschijven ronden die af), dus bij twijfel telt de inhoud. */
function changedOutside(docId, file) {
  const last = known.get(docId);
  if (!last) return false;
  try {
    if (fs.statSync(file).mtimeMs === last.mtime) return false;
    return digest(fs.readFileSync(file, 'utf8')) !== last.hash;
  } catch (e) {
    return false; // het bestand is weg of onleesbaar: schrijven zet het terug
  }
}

/* Schrijfacties van een venster komen in volgorde binnen en worden hier meteen afgehandeld,
   dus de laatste aanvraag bepaalt wat er in het bestand staat. Met force overschrijft de
   gebruiker bewust een bestand dat buiten Pillar is veranderd. */
function writePillarFile(event, docId, text, force) {
  const file = lib.validId(docId) && links[docId];
  if (!file || typeof text !== 'string') return { ok: false, reason: 'unlinked', message: 'Dit document is niet aan een bestand gekoppeld.' };
  if (force !== true && changedOutside(docId, file)) return { ok: false, reason: 'changed', message: 'het bestand is buiten Pillar gewijzigd' };
  try {
    fs.writeFileSync(file, text, 'utf8');
    const mtime = fs.statSync(file).mtimeMs;
    known.set(docId, { mtime, hash: digest(text) });
    return { ok: true, mtime };
  } catch (e) {
    return { ok: false, reason: 'error', message: lib.explain(e) };
  }
}

/* Een bestand van een ander programma (Word, Excel, tekst, …): het venster krijgt de inhoud en maakt er
   een nieuw Pillar-document van. Het bestand zelf blijft zoals het is en wordt niet gekoppeld. */
const MAX_FOREIGN = 200 * 1024 * 1024;
function readForeignFile(file) {
  const name = path.basename(file);
  try {
    if (fs.statSync(file).size > MAX_FOREIGN) return { ok: false, path: file, name, reason: 'error', message: 'het bestand is te groot om te openen' };
    const bytes = new Uint8Array(fs.readFileSync(file));
    offered.add(lib.pathKey(file));
    return { ok: true, foreign: true, path: file, name, bytes };
  } catch (e) {
    return { ok: false, path: file, name, reason: e.code === 'ENOENT' ? 'missing' : 'error', message: lib.explain(e) };
  }
}

function describe(file) {
  if (lib.extOf(file) !== 'pillar') return readForeignFile(file);
  const res = readPillarFile(file);
  if (res.ok) {
    offered.add(lib.pathKey(file));
    res.docId = docForPath(file);
  }
  return res;
}

/* ---------- Vensters ---------- */
function windowState() {
  const s = readJson(userFile('window.json'), {});
  return {
    width: Number.isFinite(s.width) ? Math.max(720, s.width) : 1280,
    height: Number.isFinite(s.height) ? Math.max(480, s.height) : 860,
    maximized: !!s.maximized,
  };
}

function isHub(win) {
  const u = lib.appUrl(win.webContents.getURL());
  return !!u && u.pathname === '/index.html' && !win.webContents.isLoading();
}

function focus(win) {
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/* ---------- Eén pakket, losse apps ----------
   Elke app heeft in Windows een eigen snelkoppeling, pictogram en knop op de taakbalk. Een venster
   neemt de identiteit aan van de app die het toont. */
const iconFile = (name) => path.join(app.isPackaged ? path.join(process.resourcesPath, 'icons') : path.join(ROOT, 'build', 'icons'), name + '.ico');
const APP_ID = 'app.pillar.desktop';

function brand(win) {
  if (process.platform !== 'win32' || win.isDestroyed()) return;
  const u = lib.appUrl(win.webContents.getURL());
  const type = u ? lib.appOfPage(u.pathname) : null;
  if (win.pillarApp === type) return;
  win.pillarApp = type;
  const icon = iconFile(type || 'pillar');
  try {
    win.setAppDetails({
      appId: type ? APP_ID + '.' + type : APP_ID,
      appIconPath: icon,
      appIconIndex: 0,
      relaunchCommand: '"' + process.execPath + '"' + (type ? ' --app=' + type : ''),
      relaunchDisplayName: type ? 'Pillar ' + lib.APPS[type] : 'Pillar',
    });
    if (fs.existsSync(icon)) win.setIcon(icon);
  } catch (e) { /* zonder eigen identiteit werkt het venster gewoon */ }
}

/* Rechtermuisknop op Pillar in de taakbalk of het startmenu: direct naar een app. */
function jumpList() {
  if (process.platform !== 'win32') return;
  try {
    app.setUserTasks(Object.keys(lib.APPS).map((type) => ({
      program: process.execPath,
      arguments: '--app=' + type,
      iconPath: iconFile(type),
      iconIndex: 0,
      title: 'Pillar ' + lib.APPS[type],
      description: 'Pillar ' + lib.APPS[type] + ' openen',
    })));
  } catch (e) { /* niet onmisbaar */ }
}

function createWindow(file, appType) {
  const state = windowState();
  const win = new BrowserWindow({
    width: state.width,
    height: state.height,
    minWidth: 720,
    minHeight: 480,
    show: false,
    title: 'Pillar',
    icon: process.platform === 'linux' ? path.join(__dirname, 'icon.png') : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });
  const wc = win.webContents;
  const id = wc.id;
  win.setMenuBarVisibility(false);
  if (state.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());

  win.on('close', () => {
    const b = win.getNormalBounds();
    writeJson(userFile('window.json'), { width: b.width, height: b.height, maximized: win.isMaximized() });
  });
  win.on('closed', () => {
    release(id);
    pending.delete(id);
  });

  /* Alleen de eigen pagina's van Pillar mogen in het venster; andere adressen gaan naar de browser. */
  wc.setWindowOpenHandler(({ url }) => {
    /* De sprekersweergave van Slides is een eigen venster naast de presentatie. */
    if (lib.isPresenterUrl(url)) {
      /* Zet het venster op het scherm waar de presentatie niet staat. */
      const here = screen.getDisplayMatching(win.getBounds());
      const other = screen.getAllDisplays().find((d) => d.id !== here.id);
      const area = (other || here).workArea;
      const width = Math.min(1100, area.width - 80);
      const height = Math.min(680, area.height - 80);
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          x: Math.round(area.x + (area.width - width) / 2), y: Math.round(area.y + (area.height - height) / 2),
          width, height, minWidth: 640, minHeight: 400, title: 'Sprekersweergave – Pillar Slides', autoHideMenuBar: true,
          webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
        },
      };
    }
    openExternal(url);
    return { action: 'deny' };
  });
  wc.on('did-create-window', (child) => {
    child.setMenuBarVisibility(false);
    child.webContents.setWindowOpenHandler(({ url }) => {
      openExternal(url);
      return { action: 'deny' };
    });
    child.webContents.on('will-navigate', (e, url) => {
      if (lib.isPresenterUrl(url)) return;
      e.preventDefault();
      openExternal(url);
    });
    child.webContents.on('before-input-event', (e, input) => shortcut(child, e, input));
    child.webContents.on('did-finish-load', () => brand(child));
  });
  wc.on('will-navigate', (e, url) => {
    if (lib.isAppUrl(url)) return;
    e.preventDefault();
    openExternal(url);
  });
  wc.on('did-navigate', () => {
    release(id);
    brand(win);
  });
  wc.on('before-input-event', (e, input) => shortcut(win, e, input));
  wc.on('context-menu', (e, params) => contextMenu(win, params));

  if (file) pending.set(id, file);
  win.loadURL(appType && !file ? 'pillar://app/' + appType + '.html' : HUB);
  return win;
}

function release(winId) {
  for (const [docId, holder] of claims) if (holder === winId) claims.delete(docId);
}

function openExternal(url) {
  if (/^(https?:|mailto:|tel:)/i.test(url)) shell.openExternal(url).catch(() => {});
}

/* Opent een bestand van schijf: in het venster dat het al bewerkt, anders in een venster dat op de
   startpagina staat, anders in een nieuw venster. */
function openFile(file) {
  const docId = docForPath(file);
  const holder = docId && claims.has(docId) && BrowserWindow.getAllWindows().find((w) => w.webContents.id === claims.get(docId));
  if (holder) return focus(holder);
  const idle = BrowserWindow.getAllWindows().find(isHub);
  if (!idle) return createWindow(file);
  pending.set(idle.webContents.id, file);
  idle.loadURL(HUB);
  focus(idle);
}

/* Sneltoetsen die een browser zelf afhandelt maar een kaal Electron-venster niet. */
function shortcut(win, e, input) {
  if (input.type !== 'keyDown') return;
  const wc = win.webContents;
  const ctrl = (input.control || input.meta) && !input.alt;
  if (ctrl && !input.shift && (input.key === '+' || input.key === '=')) wc.setZoomLevel(Math.min(wc.getZoomLevel() + 0.5, 4));
  else if (ctrl && !input.shift && input.key === '-') wc.setZoomLevel(Math.max(wc.getZoomLevel() - 0.5, -3));
  else if (ctrl && !input.shift && input.key === '0') wc.setZoomLevel(0);
  else if (input.key === 'F11') win.setFullScreen(!win.isFullScreen());
  else if (!app.isPackaged && ctrl && input.shift && input.key.toLowerCase() === 'i') wc.toggleDevTools();
  else return;
  e.preventDefault();
}

/* Rechtermuisknop: spellingsuggesties en knippen, kopiëren en plakken. */
function contextMenu(win, params) {
  const items = [];
  for (const word of params.dictionarySuggestions || []) {
    items.push({ label: word, click: () => win.webContents.replaceMisspelling(word) });
  }
  if (params.misspelledWord) {
    items.push({ label: 'Toevoegen aan woordenboek', click: () => win.webContents.session.addWordToSpellCheckerDictionary(params.misspelledWord) });
    items.push({ type: 'separator' });
  }
  const can = params.editFlags || {};
  if (params.isEditable) {
    items.push({ label: 'Knippen', role: 'cut', enabled: !!can.canCut });
    items.push({ label: 'Kopiëren', role: 'copy', enabled: !!can.canCopy });
    items.push({ label: 'Plakken', role: 'paste', enabled: !!can.canPaste });
    items.push({ label: 'Plakken zonder opmaak', role: 'pasteAndMatchStyle', enabled: !!can.canPaste });
    items.push({ type: 'separator' }, { label: 'Alles selecteren', role: 'selectAll' });
  } else if (params.selectionText && params.selectionText.trim()) {
    items.push({ label: 'Kopiëren', role: 'copy' });
  }
  if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
}

/* ---------- Verkeer met de vensters ---------- */
/* Alleen de eigen pagina's in een eigen venster mogen iets vragen. Tijdens het sluiten van een
   pagina is het frame soms al weg; dan telt het adres van het venster. */
function trusted(event) {
  if (!BrowserWindow.fromWebContents(event.sender)) return false;
  let frame = null;
  try {
    frame = event.senderFrame;
  } catch (e) { /* frame bestaat niet meer */ }
  return lib.isAppUrl(frame ? frame.url : event.sender.getURL());
}
const winOf = (event) => BrowserWindow.fromWebContents(event.sender);

/* Synchrone aanroep: het venster wacht op het antwoord. */
function sync(channel, fn) {
  ipcMain.on(channel, (event, ...args) => {
    let result = null;
    try {
      if (trusted(event)) result = fn(event, ...args);
    } catch (e) {
      result = null;
    }
    event.returnValue = result === undefined ? null : result;
  });
}
function handle(channel, fn) {
  ipcMain.handle(channel, (event, ...args) => (trusted(event) ? fn(event, ...args) : null));
}

function registerIpc() {
  /* De interne bibliotheek: alles wat de webversie in de browseropslag bewaart. */
  sync('kv:get', (e, key) => {
    const file = lib.kvFile(libraryDir(), key);
    if (!file) return null;
    try {
      return fs.readFileSync(file, 'utf8');
    } catch (err) {
      return null;
    }
  });
  sync('kv:set', (e, key, value) => {
    const file = lib.kvFile(libraryDir(), key);
    if (!file || typeof value !== 'string') return false;
    try {
      fs.mkdirSync(libraryDir(), { recursive: true });
      writeWhole(file, value);
    } catch (err) {
      return false;
    }
    notifyOthers(e.sender);
    return true;
  });
  sync('kv:remove', (e, key) => {
    const file = lib.kvFile(libraryDir(), key);
    if (!file) return false;
    fs.rmSync(file, { force: true });
    notifyOthers(e.sender);
    return true;
  });

  /* Eén venster per document, zodat twee vensters elkaars werk niet overschrijven. */
  sync('doc:claim', (e, docId) => {
    if (!lib.validId(docId)) return false;
    const holder = claims.get(docId);
    const other = holder && holder !== e.sender.id && BrowserWindow.getAllWindows().find((w) => w.webContents.id === holder);
    if (other) {
      focus(other);
      return false;
    }
    claims.set(docId, e.sender.id);
    return true;
  });

  sync('file:pending', (e) => {
    const file = pending.get(e.sender.id);
    pending.delete(e.sender.id);
    return file ? describe(file) : null;
  });
  sync('file:read', (e, docId) => {
    const file = lib.validId(docId) && links[docId];
    if (!file) return { ok: false, reason: 'unlinked' };
    const res = readPillarFile(file);
    if (res.ok) known.set(docId, { mtime: res.mtime, hash: digest(res.text) });
    else known.delete(docId);
    return res;
  });
  sync('file:adopt', (e, file, docId) => {
    if (!lib.validId(docId) || typeof file !== 'string' || !offered.has(lib.pathKey(file))) return false;
    link(docId, file);
    return true;
  });
  sync('file:unlink', (e, docId) => {
    if (links[docId]) {
      delete links[docId];
      known.delete(docId);
      saveLinks();
    }
    return true;
  });
  sync('file:write-sync', writePillarFile);
  handle('file:write', writePillarFile);

  handle('file:open', async (e, title) => {
    const res = await dialog.showOpenDialog(winOf(e), {
      title: typeof title === 'string' && title ? title.slice(0, 60) : 'Openen',
      defaultPath: lastDir || app.getPath('documents'),
      properties: ['openFile'],
      filters: lib.openFilters(),
    });
    if (res.canceled || !res.filePaths.length) return null;
    lastDir = path.dirname(res.filePaths[0]);
    return describe(res.filePaths[0]);
  });

  handle('file:pick-save', async (e, docId, name) => {
    if (!lib.validId(docId)) return null;
    const current = links[docId];
    const res = await dialog.showSaveDialog(winOf(e), {
      title: 'Opslaan als Pillar-bestand',
      defaultPath: current || path.join(lastDir || app.getPath('documents'), lib.cleanName(name, 'pillar')),
      filters: [{ name: 'Pillar-bestand', extensions: ['pillar'] }],
    });
    if (res.canceled || !res.filePath) return null;
    const file = lib.withExt(res.filePath, 'pillar');
    lastDir = path.dirname(file);
    offered.add(lib.pathKey(file));
    link(docId, file);
    return { path: file, name: path.basename(file) };
  });

  handle('file:export', async (e, name, data) => {
    const ext = lib.extOf(name);
    const res = await dialog.showSaveDialog(winOf(e), {
      title: 'Exporteren',
      defaultPath: path.join(lastDir || app.getPath('documents'), lib.cleanName(name, ext)),
      filters: [lib.filterFor(ext)],
    });
    if (res.canceled || !res.filePath) return null;
    const file = lib.withExt(res.filePath, ext);
    lastDir = path.dirname(file);
    try {
      fs.writeFileSync(file, typeof data === 'string' ? data : Buffer.from(data));
      return { path: file, name: path.basename(file) };
    } catch (err) {
      return { error: lib.explain(err) };
    }
  });

  handle('file:export-pdf', async (e, name) => {
    const res = await dialog.showSaveDialog(winOf(e), {
      title: 'Exporteren als pdf',
      defaultPath: path.join(lastDir || app.getPath('documents'), lib.cleanName(name, 'pdf')),
      filters: [lib.filterFor('pdf')],
    });
    if (res.canceled || !res.filePath) return null;
    const file = lib.withExt(res.filePath, 'pdf');
    lastDir = path.dirname(file);
    try {
      fs.writeFileSync(file, await e.sender.printToPDF({ printBackground: true, pageSize: 'A4', preferCSSPageSize: true }));
      return { path: file, name: path.basename(file) };
    } catch (err) {
      return { error: lib.explain(err) };
    }
  });

  /* Pillar Mail: het venster noemt een methode en parameters; desktop/mail.js doet het werk. */
  handle('mail:call', (e, method, params) => mail.call(mailContext, e, method, params));

  handle('file:reveal', (e, docId) => {
    const file = lib.validId(docId) && links[docId];
    if (file && fs.existsSync(file)) shell.showItemInFolder(file);
    return !!file;
  });
}

/* Wat desktop/mail.js van het hoofdproces nodig heeft. */
const mailContext = {
  userFile,
  explain: lib.explain,
  winOf: (event) => BrowserWindow.fromWebContents(event.sender),
  /* Stuurt een melding naar alle vensters die Mail tonen. */
  emit(payload) {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.webContents.isDestroyed()) w.webContents.send('mail:event', payload);
    }
  },
  /* Heeft de gebruiker dit bestand deze sessie zelf aangewezen (Openen-venster, Verkenner)? */
  isOffered: (file) => typeof file === 'string' && offered.has(lib.pathKey(file)),
  lastDir: () => lastDir || app.getPath('documents'),
  setLastDir(dir) {
    lastDir = dir;
  },
};

function notifyOthers(sender) {
  for (const w of BrowserWindow.getAllWindows()) {
    if (w.webContents !== sender && !w.webContents.isDestroyed()) w.webContents.send('library:changed');
  }
}

/* ---------- Start ---------- */
async function serve(request) {
  const asset = lib.resolveAsset(ROOT, request.url);
  if (!asset) return new Response('Niet gevonden', { status: 404 });
  try {
    return new Response(await fs.promises.readFile(asset.file), {
      headers: { 'Content-Type': asset.type, 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' },
    });
  } catch (e) {
    return new Response('Niet gevonden', { status: 404 });
  }
}

function spellcheck() {
  try {
    const want = ['nl', 'en-US'].filter((l) => session.defaultSession.availableSpellCheckerLanguages.includes(l));
    if (want.length) session.defaultSession.setSpellCheckerLanguages(want);
  } catch (e) { /* op Windows en macOS kiest het systeem de talen */ }
}

function isFile(file) {
  try {
    return fs.statSync(file).isFile();
  } catch (e) {
    return false;
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (e, argv, cwd) => {
    const files = lib.fileArgs(argv, cwd, isFile);
    if (files.length) files.forEach(openFile);
    else createWindow(null, lib.appArg(argv));
  });

  app.whenReady().then(() => {
    links = readJson(userFile('links.json'), {});
    if (!links || typeof links !== 'object' || Array.isArray(links)) links = {};
    Menu.setApplicationMenu(null);
    protocol.handle('pillar', serve);
    session.defaultSession.setPermissionRequestHandler((wc, permission, done) => {
      done(['fullscreen', 'clipboard-read', 'clipboard-sanitized-write'].includes(permission));
    });
    spellcheck();
    registerIpc();
    jumpList();
    const files = lib.fileArgs(process.argv, process.cwd(), isFile);
    if (files.length) files.forEach((f) => createWindow(f));
    else createWindow(null, lib.appArg(process.argv));
  });

  app.on('window-all-closed', () => app.quit());
}
