/* Pillar — brug tussen de pagina's en het hoofdproces van de bureaublad-app.
   De pagina's krijgen alleen deze functies te zien, niet Node of Electron zelf. */
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const listeners = [];
ipcRenderer.on('library:changed', () => listeners.forEach((fn) => fn()));
const mailListeners = [];
ipcRenderer.on('mail:event', (e, payload) => mailListeners.forEach((fn) => fn(payload)));

contextBridge.exposeInMainWorld('pillarDesktop', {
  platform: process.platform,

  /* Interne bibliotheek, met dezelfde vorm als localStorage. */
  kv: {
    getItem: (key) => ipcRenderer.sendSync('kv:get', key),
    setItem: (key, value) => {
      if (!ipcRenderer.sendSync('kv:set', key, value)) throw new Error('Schrijven naar de bibliotheek is mislukt');
    },
    removeItem: (key) => {
      ipcRenderer.sendSync('kv:remove', key);
    },
  },
  onLibraryChanged: (fn) => {
    listeners.push(fn);
  },

  claim: (docId) => ipcRenderer.sendSync('doc:claim', docId),
  takePending: () => ipcRenderer.sendSync('file:pending'),
  read: (docId) => ipcRenderer.sendSync('file:read', docId),
  adopt: (file, docId) => ipcRenderer.sendSync('file:adopt', file, docId),
  unlink: (docId) => ipcRenderer.sendSync('file:unlink', docId),
  write: (docId, text, force) => ipcRenderer.invoke('file:write', docId, text, force === true),
  writeSync: (docId, text) => ipcRenderer.sendSync('file:write-sync', docId, text),
  open: (title) => ipcRenderer.invoke('file:open', title),
  pickSave: (docId, name) => ipcRenderer.invoke('file:pick-save', docId, name),
  exportFile: (name, data) => ipcRenderer.invoke('file:export', name, data),
  exportPdf: (name) => ipcRenderer.invoke('file:export-pdf', name),
  reveal: (docId) => ipcRenderer.invoke('file:reveal', docId),

  /* Pillar Mail: alle aanvragen lopen via één kanaal naar desktop/mail.js; meldingen komen via onEvent terug. */
  mail: {
    call: (method, params) => ipcRenderer.invoke('mail:call', method, params),
    onEvent: (fn) => {
      mailListeners.push(fn);
    },
  },
});
