/* Controleert op Windows wat de installer heeft neergezet (of, met "weg", dat de-installeren alles opruimt).
   Wordt in GitHub Actions gedraaid na een stille installatie:
     node tests/installed-check.js        → alles moet er staan
     node tests/installed-check.js weg    → alles moet weer weg zijn */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const lib = require('../desktop/lib.js');

const gone = process.argv[2] === 'weg';
const dir = path.join(process.env.LOCALAPPDATA, 'Programs', 'Pillar');
const startMenu = path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
const problems = [];
let checks = 0;

function expect(ok, what) {
  checks++;
  if (!ok) problems.push(what);
}
function reg(key, value) {
  try {
    return execFileSync('reg', ['query', key, ...(value === undefined ? [] : value === '' ? ['/ve'] : ['/v', value])], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (e) {
    return null;
  }
}
const present = (thing, what) => expect(gone ? !thing : !!thing, what + (gone ? ' staat er nog' : ' ontbreekt'));

/* Het programma zelf en de pictogrammen. */
present(fs.existsSync(path.join(dir, 'Pillar.exe')), 'Pillar.exe');
if (!gone) {
  expect(fs.existsSync(path.join(dir, 'resources', 'app.asar')), 'resources/app.asar ontbreekt');
  for (const name of ['pillar', 'file', ...Object.keys(lib.APPS)]) {
    expect(fs.existsSync(path.join(dir, 'resources', 'icons', name + '.ico')), 'pictogram ' + name + '.ico ontbreekt');
  }
}

/* Snelkoppelingen in het startmenu: Pillar zelf en elke app apart. */
present(fs.existsSync(path.join(startMenu, 'Pillar.lnk')), 'snelkoppeling Pillar');
for (const type of Object.keys(lib.APPS)) {
  const lnk = path.join(startMenu, 'Pillar ' + lib.APPS[type] + '.lnk');
  present(fs.existsSync(lnk), 'snelkoppeling Pillar ' + lib.APPS[type]);
  if (!gone && fs.existsSync(lnk)) {
    /* Een .lnk bewaart argumenten en taakbalk-ID als UTF-16 (of als gewone tekst in oude vorm);
       zoek op bytes, want de tekst begint niet altijd op een even positie. */
    const raw = fs.readFileSync(lnk);
    const has = (text) => raw.includes(Buffer.from(text, 'utf16le')) || raw.includes(Buffer.from(text, 'latin1'));
    expect(has('--app=' + type), 'snelkoppeling Pillar ' + lib.APPS[type] + ' start niet met --app=' + type);
    expect(has('app.pillar.desktop.' + type), 'snelkoppeling Pillar ' + lib.APPS[type] + ' heeft geen eigen taakbalk-ID');
  }
}

/* .pillar-bestanden en antwoorden op een formulier zijn eigen bestandstypen van Pillar: dubbelklikken
   opent ze. Na het de-installeren laat de installer de sleutel van de extensie leeg achter; het gaat erom
   dat die nergens meer naar verwijst. */
function defaultOf(key) {
  const out = reg(key, '');
  const m = out && /REG_SZ[ \t]+(\S.*?)\s*$/m.exec(out);
  return m && !/^\(.*\)$/.test(m[1]) ? m[1] : '';
}
for (const ext of ['pillar', 'pillarantwoord']) {
  const progId = defaultOf('HKCU\\Software\\Classes\\.' + ext);
  present(progId, 'de koppeling van .' + ext + '-bestanden');
  if (!gone && progId) {
    const cmd = defaultOf('HKCU\\Software\\Classes\\' + progId + '\\shell\\open\\command');
    expect(/Pillar\.exe/i.test(cmd) && cmd.includes('%1'), '.' + ext + '-bestanden openen niet met Pillar.exe (' + (cmd || 'geen opdracht') + ')');
  }
}

/* Office- en tekstbestanden: Pillar staat bij "Openen met", maar neemt de standaard-app niet over. */
const soorten = { Documenten: 'Write', Spreadsheets: 'Sheets', Presentaties: 'Slides' };
for (const groep of Object.keys(soorten)) {
  for (const ext of lib.OPENABLE[groep]) {
    present(reg('HKCU\\Software\\Classes\\.' + ext + '\\OpenWithProgids', 'Pillar.' + soorten[groep]), '"Openen met" voor .' + ext);
  }
}
for (const ext of lib.OPENABLE.Overig) {
  const out = reg('HKCU\\Software\\Classes\\.' + ext + '\\OpenWithProgids');
  present(out && /Pillar\.\w+/.test(out), '"Openen met" voor .' + ext);
}
for (const id of ['Write', 'Sheets', 'Slides', 'Agenda', 'Draw', 'Forms', 'Mail', 'Open']) {
  const cmd = reg('HKCU\\Software\\Classes\\Pillar.' + id + '\\shell\\open\\command', '');
  present(cmd, 'het bestandssoort Pillar.' + id);
  if (!gone && cmd) expect(cmd.includes('Pillar.exe') && cmd.includes('%1'), 'Pillar.' + id + ' opent het bestand niet met Pillar.exe');
}
if (!gone) {
  const docx = reg('HKCU\\Software\\Classes\\.docx', '');
  expect(!docx || !/Pillar/.test(docx.split('\n').filter((l) => /REG_SZ/.test(l)).join('')), 'de installer heeft de standaard-app voor .docx overgenomen');
}

if (problems.length) {
  console.error((gone ? 'Na de-installeren' : 'Na installeren') + ' klopt er iets niet:\n - ' + problems.join('\n - '));
  process.exit(1);
}
console.log((gone ? 'De-installatie' : 'Installatie') + ' in orde: ' + checks + ' controles.');
