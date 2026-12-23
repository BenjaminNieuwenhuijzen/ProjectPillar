/* Pillar Mail in de echte bureaublad-app, tegen nepservers in dit testproces: een IMAP-server
   (tests/fake-imap.js) en een SMTP-server (smtp-server), allebei zonder TLS op 127.0.0.1.
   Uitvoeren met: node --test tests/mail.e2e.js (op Linux zonder beeldscherm: xvfb-run -a node --test tests/mail.e2e.js)

   Wachtwoorden: op Linux zonder sleutelring heeft Electron geen safeStorage. Alleen daarvoor zet deze
   test PILLAR_MAIL_TEST_SECRETS=1, waarmee de niet-ingepakte app het wachtwoord leesbaar gecodeerd
   bewaart. Op Windows gebruikt de test, net als de echte app, DPAPI via safeStorage. */
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');
const F = require('./mail-fixtures');

const ROOT = process.env.PILLAR_APP ? path.resolve(process.env.PILLAR_APP) : path.join(__dirname, '..');
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), 'pillar-' + name + '-'));
const FALLBACK = process.platform === 'linux';

let imap;
let smtp;
let app;
let win;
const userData = tmp('mail');
const outDir = tmp('mail-uit');
const errors = [];

async function launch() {
  app = await electron.launch({
    executablePath: require('electron'),
    args: [ROOT, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
    env: { ...process.env, PILLAR_USER_DATA: userData, PILLAR_MAIL_POLL_MS: '600000', ...(FALLBACK ? { PILLAR_MAIL_TEST_SECRETS: '1' } : {}) },
  });
  win = await app.firstWindow();
  await win.waitForLoadState('load');
  win.on('pageerror', (e) => errors.push('pagina: ' + e.message));
  win.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text());
  });
  await win.goto('pillar://app/mail.html');
  await win.waitForSelector('#appbar .ab-app');
}

async function until(check, what, ms) {
  const end = Date.now() + (ms || 10000);
  let last;
  while (Date.now() < end) {
    try {
      last = await check();
      if (last) return last;
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail('Niet gebeurd binnen ' + (ms || 10000) / 1000 + ' seconden: ' + what + (last instanceof Error ? ' (' + last.message + ')' : ''));
}

const answerSave = (file) =>
  app.evaluate(({ dialog }, f) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: f });
  }, file);
const answerOpen = (files) =>
  app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: f });
  }, files);

const row = (text) => win.locator('.ml-row', { hasText: text });
const subjects = () => win.locator('.ml-row .ml-row-subject .s').allTextContents();
const folderButton = (name) => win.locator('.ml-folder', { hasText: name });
const badge = async (name) => {
  const b = folderButton(name).locator('.ml-badge');
  return (await b.count()) ? Number(await b.textContent()) : 0;
};
const toast = (text) => win.waitForSelector('.toast:has-text("' + text + '")');
/* De inhoud van het geopende bericht staat in een afgeschermd stukje pagina (shadow root). */
const inBody = (fn, arg) => win.evaluate(([src, a]) => {
  const hosts = document.querySelectorAll('.ml-msg.open .ml-html');
  const host = hosts[hosts.length - 1];
  return new Function('root', 'arg', 'return (' + src + ')(root, arg)')(host.shadowRoot, a);
}, [fn.toString(), arg]);
const flagsOf = (box, subject) => {
  const m = imap.box(box).messages.find((x) => x.raw.toString('utf8').includes('Subject: ' + subject));
  return m ? [...m.flags] : null;
};
const inBox = (box) => imap.box(box).messages.map((m) => (/^Subject: (.*)$/m.exec(m.raw.toString('utf8')) || [])[1]);

async function openMessage(text) {
  await row(text).click();
  await win.waitForSelector('.ml-msg.open .ml-html');
}

before(async () => {
  imap = await F.startImap();
  smtp = await F.startSmtp();
  await launch();
});

after(async () => {
  if (app) await app.close().catch(() => {});
  if (imap) await imap.close().catch(() => {});
  if (smtp) await smtp.close().catch(() => {});
  for (const dir of [userData, outDir]) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch (e) { /* Windows houdt soms nog even een bestand vast */ }
  }
});

test('zonder account toont Mail een welkomstscherm', async () => {
  await win.waitForSelector('#btn-add-account');
  assert.match(await win.textContent('#welcome'), /Welkom bij Pillar Mail/);
  assert.equal(await win.isHidden('#mail'), true);
});

test('account toevoegen: verkeerd wachtwoord geeft een begrijpelijke melding, het goede werkt', async () => {
  await win.click('#btn-add-account');
  await win.fill('#acc-name', 'Test Gebruiker');
  await win.fill('#acc-email', 'iemand@gmail.com');
  assert.match(await win.textContent('dialog[open] .ml-note'), /app-wachtwoord/, 'uitleg bij Gmail');
  assert.equal(await win.inputValue('#acc-imap-host'), 'imap.gmail.com', 'servers van de aanbieder zijn ingevuld');
  await win.fill('#acc-email', 'iemand@hotmail.com');
  assert.match(await win.textContent('dialog[open] .ml-note'), /OAuth/, 'eerlijke melding bij Microsoft');

  await win.fill('#acc-email', F.USER);
  await win.fill('#acc-password', 'fout-wachtwoord');
  await win.fill('#acc-imap-host', '127.0.0.1');
  await win.fill('#acc-imap-port', String(imap.port));
  await win.selectOption('#acc-imap-sec', 'none');
  await win.fill('#acc-smtp-host', '127.0.0.1');
  await win.fill('#acc-smtp-port', String(smtp.port));
  await win.selectOption('#acc-smtp-sec', 'none');
  await win.fill('#acc-signature', 'Met vriendelijke groet,\nTest Gebruiker');
  await win.click('#acc-test');
  await win.waitForSelector('#acc-result .ml-note.bad');
  assert.match(await win.textContent('#acc-result'), /wachtwoord/i);

  await win.fill('#acc-password', F.PASS);
  await win.click('#acc-test');
  await win.waitForSelector('#acc-result .ml-note.good');
  await win.click('#acc-save');
  await win.waitForSelector('.ml-row');
  await until(async () => (await subjects()).length === 4, 'vier rijen in de lijst');
});

test('het wachtwoord staat niet leesbaar op schijf en gaat niet terug naar het venster', async () => {
  const file = path.join(userData, 'mail', 'accounts.json');
  const raw = fs.readFileSync(file, 'utf8');
  assert.ok(!raw.includes(F.PASS), 'geen wachtwoord in platte tekst in accounts.json');
  const [acc] = JSON.parse(raw);
  assert.equal(acc.email, F.USER);
  if (FALLBACK) assert.match(acc.secret, /^(test|safe):/, 'op Linux zonder sleutelring de afgebakende testopslag');
  else assert.match(acc.secret, /^safe:/, 'versleuteld met safeStorage');
  const seen = await win.evaluate(() => Pillar.desktop.mail.call('accounts.list', {}));
  assert.equal(seen.ok, true);
  assert.ok(!JSON.stringify(seen).includes(F.PASS), 'het venster krijgt het wachtwoord niet');
  assert.equal(seen.result.accounts[0].hasPassword, true);
  assert.equal('secret' in seen.result.accounts[0], false);
});

test('de lijst toont mappen, afzenders, onderwerpen en groepeert een gesprek', async () => {
  assert.deepEqual(await win.locator('.ml-folder .ml-folder-name').allTextContents(), ['Postvak IN', 'Concepten', 'Verzonden', 'Archief', 'Ongewenst', 'Prullenbak']);
  assert.deepEqual(await subjects(), ['Factuur 2026-118', 'Nieuw in café Zuid', 'Re: Vraag over de offerte', 'Welkom bij het project']);
  assert.equal(await win.textContent('#list-title'), 'Postvak IN');
  assert.equal(await win.textContent('#list-count'), '5 berichten');
  assert.equal(await badge('Postvak IN'), 3, 'drie ongelezen berichten');
  assert.match(await win.title(), /^\(3\) Mail/);
  const thread = row('Vraag over de offerte');
  assert.equal(await thread.locator('.ml-count').textContent(), '2');
  assert.match(await thread.locator('.ml-row-from').textContent(), /Jan, Piet/);
  assert.equal(await row('Factuur').locator('[title="Met bijlage"]').count(), 1);
  assert.equal(await row('Welkom').evaluate((n) => n.classList.contains('unread')), false);
  assert.equal(await row('Factuur').evaluate((n) => n.classList.contains('unread')), true);
  await win.click('#f-unread');
  assert.equal((await subjects()).length, 3);
  await win.click('#f-all');
});

test('een bericht lezen: opgeschoonde html, afbeeldingen van internet eerst geblokkeerd', async () => {
  await openMessage('Zuid');
  assert.equal(await win.textContent('.ml-thread-head h2'), 'Nieuw in café Zuid');
  assert.match(await win.textContent('.ml-msg.open .ml-msg-from'), /Nieuwsbrief Café Zuid/);
  const seen = await inBody((root) => ({
    kop: root.querySelector('#kop').textContent,
    kleur: getComputedStyle(root.querySelector('#kop')).color,
    scripts: root.querySelectorAll('script, iframe, form, input, button').length,
    onclick: root.querySelectorAll('[onclick]').length,
    js: root.querySelector('#js').hasAttribute('href'),
    link: root.querySelector('#link').getAttribute('href'),
    doel: root.querySelector('#link').getAttribute('target'),
    logo: root.querySelector('#logo').getAttribute('src').slice(0, 22),
    pixel: root.querySelector('#pixel').getAttribute('src'),
    css: [...root.querySelectorAll('style')].map((s) => s.textContent).join(''),
  }));
  assert.equal(seen.kop, 'Nieuw in café Zuid');
  assert.equal(seen.kleur, 'rgb(176, 64, 156)', 'de opmaak van het bericht werkt binnen het bericht');
  assert.equal(seen.scripts, 0, 'geen scripts, kaders of formulieren');
  assert.equal(seen.onclick, 0);
  assert.equal(seen.js, false, 'javascript:-koppelingen zijn weg');
  assert.equal(seen.link, 'https://cafezuid.example/kaart');
  assert.equal(seen.doel, '_blank');
  assert.equal(seen.logo, 'data:image/png;base64,', 'de afbeelding uit het bericht zelf wordt getoond');
  assert.equal(seen.pixel, null, 'de afbeelding van internet is niet geladen');
  assert.ok(!/tracker\.example/.test(seen.css) && !/position\s*:\s*fixed/.test(seen.css), 'stijlen laden niets van buiten');
  assert.equal(await win.evaluate(() => window.gehackt), undefined, 'er is geen script uit het bericht uitgevoerd');
  assert.equal(await win.evaluate(() => getComputedStyle(document.querySelector('h2')).color === 'rgb(176, 64, 156)'), false, 'de opmaak lekt niet naar de app');

  assert.match(await win.textContent('.ml-blocked'), /Afbeeldingen van internet zijn niet geladen/);
  await win.click('.ml-blocked button');
  await until(() => inBody((root) => root.querySelector('#pixel').getAttribute('src') === 'https://tracker.example/open.gif?u=42'), 'afbeelding van internet na toestemming');
  assert.equal(await win.locator('.ml-blocked').count(), 0);

  /* Lezen zet het bericht ook op de server op gelezen. */
  await until(() => flagsOf('INBOX', '=?utf-8?Q?Nieuw_in_caf=C3=A9_Zuid?=').includes('\\Seen'), 'gelezen-markering op de server');
  assert.equal(await badge('Postvak IN'), 2);
  assert.equal(await row('Zuid').evaluate((n) => n.classList.contains('unread')), false);
});

test('een mailto-koppeling in een bericht begint een nieuw bericht', async () => {
  await inBody((root) => root.querySelector('#mailto').click());
  await win.waitForSelector('.ml-compose');
  assert.equal(await win.inputValue('#c-to'), 'reserveren@cafezuid.example');
  assert.equal(await win.inputValue('#c-subject'), 'Tafel');
  await win.click('.ml-compose [aria-label="Sluiten"]');
  await win.waitForSelector('.ml-compose', { state: 'detached' });
});

test('doorsturen: de opmaak van het bericht raakt de app niet en laadt niets van internet', async () => {
  const titleColor = () => win.evaluate(() => getComputedStyle(document.getElementById('list-title')).color);
  const before = await titleColor();
  const requests = [];
  const onRequest = (r) => requests.push(r.url());
  win.on('request', onRequest);
  await win.keyboard.press('Control+Shift+F');
  await win.waitForSelector('.ml-compose');
  assert.equal(await win.textContent('.ml-c-head strong'), 'Doorsturen');
  assert.equal(await win.inputValue('#c-subject'), 'Fwd: Nieuw in café Zuid');
  assert.match(await win.textContent('#c-editor'), /Doorgestuurd bericht[\s\S]*Van: Nieuwsbrief Café Zuid[\s\S]*nieuwe kaart/);
  assert.equal(await win.locator('#c-editor style, #c-editor [class], #c-editor [id], #c-editor script, #c-editor form').count(), 0);
  assert.equal(await win.locator('#c-editor img[data-remote]').count(), 1, 'de afbeelding van internet staat klaar maar is niet geladen');
  assert.equal(await titleColor(), before, 'de kleur uit het stijlblad van het bericht lekt niet naar de app');
  await win.fill('#c-to', 'sanne@example.org');
  await win.click('#c-send');
  await win.waitForSelector('.ml-compose', { state: 'detached' });
  await until(() => smtp.sent.length === 1, 'het doorgestuurde bericht bij de SMTP-server');
  win.off('request', onRequest);
  assert.deepEqual(requests.filter((u) => /tracker\.example/.test(u)), [], 'er is niets bij de afzender opgehaald');
  const raw = smtp.sent[0].raw.replace(/=\r\n/g, '').replace(/=3D/g, '=');
  assert.match(raw, /^Subject: Fwd: Nieuw in =\?UTF-8\?Q\?caf=C3=A9\?= Zuid$|^Subject: =\?UTF-8\?[QB]\?/m);
  assert.match(raw, /src="https:\/\/tracker\.example\/open\.gif\?u=42"/, 'in het verzonden bericht staat de afbeelding er weer in');
  assert.ok(!/data-remote/.test(raw));
  assert.deepEqual(smtp.sent[0].to, ['sanne@example.org']);
});

test('een gesprek toont alle berichten; beantwoorden komt aan bij de SMTP-server en in Verzonden', async () => {
  await row('Vraag over de offerte').click();
  await win.waitForSelector('.ml-msg.open .ml-html');
  assert.equal(await win.locator('.ml-msg').count(), 2, 'twee berichten in het gesprek');
  assert.equal(await win.locator('.ml-msg.open').count(), 1, 'alleen het nieuwste is opengeklapt');
  assert.match(await inBody((root) => root.textContent), /Ik sluit me aan bij Jan/);

  await win.keyboard.press('Control+Shift+R');
  await win.waitForSelector('.ml-compose');
  assert.equal(await win.textContent('.ml-c-head strong'), 'Allen beantwoorden');
  assert.equal(await win.inputValue('#c-to'), 'Piet Bakker <piet@example.org>');
  assert.equal(await win.inputValue('#c-subject'), 'Re: Vraag over de offerte');
  assert.match(await win.textContent('#c-editor'), /Met vriendelijke groet,\s*Test Gebruiker[\s\S]*schreef Piet Bakker[\s\S]*Ik sluit me aan bij Jan/);
  await win.click('.ml-c-toggle');
  await win.fill('#c-cc', 'jan@example.org');
  await win.focus('#c-editor');
  await win.keyboard.press('Control+Home');
  await win.keyboard.type('Dank, de offerte komt donderdag. Café wordt goed verstuurd?');
  await win.keyboard.press('Control+Enter');
  await win.waitForSelector('.ml-compose', { state: 'detached' });
  await toast('Bericht verzonden');

  assert.equal(smtp.sent.length, 2);
  const mail = smtp.sent[1];
  assert.equal(mail.from, F.USER);
  assert.deepEqual(mail.to.sort(), ['jan@example.org', 'piet@example.org']);
  assert.match(mail.raw, /^From: Test Gebruiker <test@example\.org>$/m);
  assert.match(mail.raw, /^Subject: Re: Vraag over de offerte$/m);
  assert.match(mail.raw, /^In-Reply-To: <vraag-2@example\.org>$/m);
  assert.match(mail.raw, /^References: <vraag-1@example\.org> <vraag-2@example\.org>$/m);
  assert.match(mail.raw, /multipart\/alternative/, 'opgemaakte tekst met een platte-tekstversie');
  assert.match(mail.raw, /Content-Type: text\/plain/);
  assert.match(mail.raw, /Content-Type: text\/html/);
  assert.match(mail.raw, /Dank, de offerte komt donderdag/);
  assert.ok(!/^Bcc:/m.test(mail.raw));

  await until(() => imap.box('Sent').messages.length === 2, 'kopie in Verzonden');
  assert.match(imap.box('Sent').messages[1].raw.toString('utf8'), /Subject: Re: Vraag over de offerte/);
  assert.ok(imap.box('Sent').messages[1].flags.has('\\Seen'));
  await until(() => flagsOf('INBOX', 'Re: Vraag over de offerte').includes('\\Answered'), 'beantwoord-markering');

  await folderButton('Verzonden').click();
  await until(async () => (await subjects())[0] === 'Re: Vraag over de offerte' && (await subjects()).length === 2, 'de berichten in Verzonden');
  assert.match(await win.locator('.ml-row .ml-row-from').first().textContent(), /Aan: Piet Bakker/);
  await folderButton('Postvak IN').click();
  await until(async () => (await subjects()).length === 4, 'terug in Postvak IN');
});

test('een bijlage opslaan', async () => {
  await openMessage('Factuur');
  await win.waitForSelector('.ml-att');
  assert.deepEqual(await win.locator('.ml-att .ml-att-name').allTextContents(), ['factuur-2026-118.txt', 'specificatie.csv']);
  const file = path.join(outDir, 'factuur.txt');
  await answerSave(file);
  await win.click('.ml-att >> nth=0 >> button');
  await until(() => fs.existsSync(file), 'de opgeslagen bijlage');
  assert.equal(fs.readFileSync(file, 'utf8'), 'Factuur 2026-118\nTotaal: 1.250,00 euro\n');

  /* Doorsturen neemt de bijlagen mee. */
  const sentBefore = smtp.sent.length;
  await win.click('.ml-tools .btn[aria-label="Doorsturen"]');
  await win.waitForSelector('.ml-compose');
  assert.deepEqual(await win.locator('.ml-c-atts .ml-att-name').allTextContents(), ['factuur-2026-118.txt', 'specificatie.csv']);
  await win.fill('#c-to', 'boekhouder@example.org');
  await win.click('#c-send');
  await win.waitForSelector('.ml-compose', { state: 'detached' });
  await until(() => smtp.sent.length === sentBefore + 1, 'het doorgestuurde bericht met bijlagen');
  const fwd = smtp.sent[sentBefore].raw;
  assert.match(fwd, /filename="?factuur-2026-118\.txt"?/);
  assert.match(fwd, /filename="?specificatie\.csv"?/);
  assert.ok(fwd.includes(Buffer.from('post;bedrag\nmateriaal;800\nuren;450\n').toString('base64')), 'de inhoud van de bijlage gaat mee');

  const dir = path.join(outDir, 'alles');
  fs.mkdirSync(dir);
  await answerOpen([dir]);
  await win.click('.ml-atts-all');
  await until(() => fs.existsSync(path.join(dir, 'specificatie.csv')), 'alle bijlagen in de map');
  assert.equal(fs.readFileSync(path.join(dir, 'specificatie.csv'), 'utf8'), 'post;bedrag\nmateriaal;800\nuren;450\n');
  assert.ok(fs.existsSync(path.join(dir, 'factuur-2026-118.txt')));
});

test('een bericht opslaan als .eml en dat bestand weer openen', async () => {
  const file = path.join(outDir, 'factuur.eml');
  await answerSave(file);
  await win.click('.ml-tools .btn[aria-label="Meer acties"]');
  await win.click('.menu >> text=Opslaan als e-mailbestand');
  await until(() => fs.existsSync(file), 'het .eml-bestand');
  assert.match(fs.readFileSync(file, 'utf8'), /Subject: Factuur 2026-118/);

  /* Het venster mag niet zomaar een pad laten inlezen: alleen wat Mail zelf opsloeg of wat de gebruiker aanwees. */
  const other = path.join(outDir, 'niet-aangewezen.eml');
  fs.copyFileSync(file, other);
  const refused = await win.evaluate((f) => Pillar.desktop.mail.call('eml.read', { path: f }), other);
  assert.equal(refused.ok, false);
  assert.match(refused.error, /zelf hebt aangewezen/);
  const view = await win.evaluate((f) => Pillar.desktop.mail.call('eml.read', { path: f }), file);
  assert.equal(view.ok, true);
  assert.equal(view.result.subject, 'Factuur 2026-118');
  assert.equal(view.result.attachments.length, 2);
  await answerOpen([file]);
  await win.keyboard.press('Control+O');
  await win.waitForSelector('.ml-file-note');
  assert.match(await win.textContent('.ml-file-note'), /factuur\.eml/);
  assert.equal(await win.textContent('.ml-thread-head h2'), 'Factuur 2026-118');
  assert.equal(await win.locator('.ml-att').count(), 2);
  await folderButton('Postvak IN').click();
  await until(async () => (await subjects()).length === 4, 'terug in Postvak IN');
});

test('vlag zetten, verplaatsen en verwijderen werken door op de server', async () => {
  await row('Welkom').hover();
  await row('Welkom').locator('.ml-row-tools button[aria-label="Vlag zetten"]').click();
  await until(() => flagsOf('INBOX', 'Welkom bij het project').includes('\\Flagged'), 'vlag op de server');
  assert.equal(await row('Welkom').locator('[title="Met vlag"]').count(), 1);

  /* Markeren als ongelezen. */
  await row('Welkom').click({ button: 'right' });
  await win.click('.menu >> text=Markeren als ongelezen');
  await until(() => !flagsOf('INBOX', 'Welkom bij het project').includes('\\Seen'), 'ongelezen op de server');
  assert.equal(await row('Welkom').evaluate((n) => n.classList.contains('unread')), true);

  /* Archiveren verplaatst naar Archief. */
  await row('Zuid').hover();
  await row('Zuid').locator('.ml-row-tools button[aria-label="Archiveren"]').click();
  await until(() => imap.box('Archive').messages.length === 1, 'bericht in Archief');
  assert.equal((await subjects()).includes('Nieuw in café Zuid'), false);

  /* Verplaatsen naar een nieuwe map. */
  await win.locator('.ml-acc button').click();
  await win.click('.menu >> text=Nieuwe map');
  await win.fill('dialog[open] input', 'Projecten');
  await win.click('dialog[open] button.primary');
  await folderButton('Projecten').waitFor();
  assert.ok(imap.box('Projecten'), 'de map bestaat op de server');
  await row('Welkom').click({ button: 'right' });
  await win.click('.menu >> text=Verplaatsen naar');
  await win.selectOption('dialog[open] select', 'Projecten');
  await win.click('dialog[open] button.primary');
  await until(() => imap.box('Projecten').messages.length === 1, 'bericht in Projecten');
  assert.deepEqual(inBox('Projecten'), ['Welkom bij het project']);

  /* Verwijderen met de Delete-toets gaat naar de Prullenbak (het hele gesprek). */
  await row('Vraag over de offerte').click();
  await win.waitForSelector('.ml-msg.open .ml-html');
  await win.locator('#list-title').click();
  await win.keyboard.press('Delete');
  await until(() => imap.box('Trash').messages.length === 2, 'het gesprek in de Prullenbak');
  await until(async () => (await subjects()).join() === 'Factuur 2026-118', 'alleen de factuur blijft over');
  assert.deepEqual(inBox('INBOX'), ['Factuur 2026-118']);

  /* In de Prullenbak is verwijderen definitief, na een vraag. */
  await folderButton('Prullenbak').click();
  await until(async () => (await subjects()).length === 1, 'het gesprek in de Prullenbak');
  await win.locator('.ml-row').first().hover();
  await win.locator('.ml-row').first().locator('.ml-row-tools button[aria-label="Verwijderen"]').click();
  await win.click('dialog[open] button.danger');
  await until(() => imap.box('Trash').messages.length === 0, 'definitief verwijderd');
  await folderButton('Postvak IN').click();
  await until(async () => (await subjects()).join() === 'Factuur 2026-118', 'terug in Postvak IN');
});

test('nieuw bericht: aanvullen van adressen, bijlage, concept bewaren en verzenden', async () => {
  await win.keyboard.press('Control+N');
  await win.waitForSelector('.ml-compose');
  assert.match(await win.textContent('#c-editor'), /Met vriendelijke groet/);
  /* Piet stond in het antwoord van daarnet en wordt dus voorgesteld. */
  await win.click('#c-to');
  await win.keyboard.type('pie');
  await win.waitForSelector('.ml-suggest button');
  assert.match(await win.textContent('.ml-suggest'), /Piet Bakker/);
  await win.keyboard.press('Enter');
  assert.equal(await win.inputValue('#c-to'), 'Piet Bakker <piet@example.org>, ');
  await win.click('.ml-c-toggle');
  await win.fill('#c-bcc', 'geheim@example.org');
  await win.fill('#c-subject', 'Planning week 52');
  await win.click('#c-editor');
  await win.keyboard.press('Control+Home');
  await win.keyboard.type('Hierbij de ');
  await win.keyboard.press('Control+B');
  await win.keyboard.type('planning');
  await win.keyboard.press('Control+B');
  await win.keyboard.type('.');

  const attach = path.join(outDir, 'planning.txt');
  fs.writeFileSync(attach, 'maandag: start\n');
  await answerOpen([attach]);
  await win.click('.ml-c-tools [aria-label="Bijlage toevoegen"]');
  await win.waitForSelector('.ml-c-atts .ml-att');
  assert.equal(await win.textContent('.ml-c-atts .ml-att-name'), 'planning.txt');

  await win.click('#c-draft');
  await until(() => imap.box('Drafts').messages.length === 1, 'het concept in Concepten');
  assert.ok(imap.box('Drafts').messages[0].flags.has('\\Draft'));
  assert.match(imap.box('Drafts').messages[0].raw.toString('utf8'), /Subject: Planning week 52/);
  /* Nog een keer bewaren vervangt het concept in plaats van er een bij te zetten. */
  await win.click('#c-editor');
  await win.keyboard.press('Control+End');
  await win.keyboard.type(' Tot maandag.');
  await win.keyboard.press('Control+S');
  await until(() => imap.box('Drafts').messages.length === 1 && /Tot maandag/.test(imap.box('Drafts').messages[0].raw.toString('utf8')), 'het bijgewerkte concept');

  const sentBefore = smtp.sent.length;
  const copies = imap.box('Sent').messages.length;
  await win.click('#c-send');
  await win.waitForSelector('.ml-compose', { state: 'detached' });
  await until(() => smtp.sent.length === sentBefore + 1, 'het bericht bij de SMTP-server');
  const mail = smtp.sent[sentBefore];
  assert.deepEqual(mail.to.sort(), ['geheim@example.org', 'piet@example.org'], 'bcc krijgt het bericht wel');
  assert.ok(!/geheim@example\.org/.test(mail.raw), 'maar staat niet in het bericht');
  assert.match(mail.raw, /<b>planning<\/b>/);
  assert.match(mail.raw, /filename="?planning\.txt"?/);
  assert.match(mail.raw, new RegExp(Buffer.from('maandag: start\n').toString('base64')));
  await until(() => imap.box('Drafts').messages.length === 0, 'het concept is opgeruimd na verzenden');
  await until(() => imap.box('Sent').messages.length === copies + 1, 'kopie in Verzonden');
});

test('een concept opent weer in het schrijfvenster', async () => {
  await win.keyboard.press('Control+N');
  await win.waitForSelector('.ml-compose');
  await win.fill('#c-to', 'sanne@example.org');
  await win.fill('#c-subject', 'Later afmaken');
  await win.click('#c-editor');
  await win.keyboard.press('Control+Home');
  await win.keyboard.type('Eerste opzet.');
  await win.click('.ml-compose [aria-label="Sluiten"]');
  await win.click('dialog[open] button.primary'); // Concept bewaren
  await win.waitForSelector('.ml-compose', { state: 'detached' });
  await until(() => imap.box('Drafts').messages.length === 1, 'het concept in Concepten');

  await folderButton('Concepten').click();
  await row('Later afmaken').click();
  await win.waitForSelector('.ml-compose');
  assert.equal(await win.textContent('.ml-c-head strong'), 'Concept');
  assert.equal(await win.inputValue('#c-to'), 'sanne@example.org');
  assert.equal(await win.inputValue('#c-subject'), 'Later afmaken');
  assert.match(await win.textContent('#c-editor'), /Eerste opzet\./);
  await win.click('#c-discard');
  await win.click('dialog[open] button.danger');
  await win.waitForSelector('.ml-compose', { state: 'detached' });
  await until(() => imap.box('Drafts').messages.length === 0, 'het concept is weggegooid');
  await folderButton('Postvak IN').click();
  await until(async () => (await subjects()).join() === 'Factuur 2026-118', 'terug in Postvak IN');
});

test('nieuwe post verschijnt bij het controleren; zoeken gebeurt op de server', async () => {
  imap.add('INBOX', F.plain({ from: '"Sanne de Vries" <sanne@example.org>', subject: 'Notulen van dinsdag', date: new Date(), id: 'notulen@example.org', text: 'De notulen staan klaar. Zoekwoord: kameleon.' }), [], new Date());
  /* De app kijkt zelf om de paar minuten; hier vragen we dat rechtstreeks. De lijst werkt zich dan vanzelf bij. */
  const checked = await win.evaluate(() => Pillar.desktop.mail.call('sync.check', {}));
  assert.equal(checked.ok, true);
  await until(async () => (await subjects()).join() === 'Notulen van dinsdag,Factuur 2026-118', 'het nieuwe bericht in de lijst');
  imap.add('INBOX', F.plain({ from: '"Jan Jansen" <jan@example.org>', subject: 'Nog iets', date: new Date(), id: 'nog-iets@example.org', text: 'Kort bericht.' }), ['\\Seen'], new Date());
  await win.keyboard.press('F5');
  await until(async () => (await subjects())[0] === 'Nog iets', 'vernieuwen met F5 haalt nieuwe post op');
  await row('Nog iets').click({ button: 'right' });
  await win.click('.menu >> text=Verwijderen');
  await until(async () => (await subjects()).join() === 'Notulen van dinsdag,Factuur 2026-118', 'weer twee berichten');

  /* Staat Postvak IN open op de server, dan meldt die nieuwe post meteen (IDLE) en hoeft niemand iets te doen. */
  imap.add('INBOX', F.plain({ from: '"Piet Bakker" <piet@example.org>', subject: 'Vanzelf binnen', date: new Date(), id: 'vanzelf@example.org', text: 'Dit bericht komt binnen zonder vernieuwen.' }), [], new Date());
  await until(async () => (await subjects())[0] === 'Vanzelf binnen', 'nieuwe post zonder vernieuwen', 15000);
  await until(async () => (await badge('Postvak IN')) === 2, 'de teller loopt mee');
  await row('Vanzelf binnen').click({ button: 'right' });
  await win.click('.menu >> text=Verwijderen');
  await until(async () => (await subjects()).join() === 'Notulen van dinsdag,Factuur 2026-118', 'weer twee berichten');
  await until(async () => (await badge('Postvak IN')) === 1, 'één ongelezen bericht (de factuur is al gelezen)');
  assert.match(await win.textContent('#st-count'), /1 ongelezen bericht in Postvak IN/);
  assert.match(await win.title(), /^\(1\) Mail/);

  await win.fill('.ml-search input', 'kameleon');
  await win.keyboard.press('Enter');
  await until(async () => (await subjects()).join() === 'Notulen van dinsdag', 'één zoekresultaat');
  assert.match(await win.textContent('#list-banner'), /Zoekresultaten voor “kameleon”/);
  assert.ok(imap.log.includes('UID SEARCH') || imap.log.includes('SEARCH'), 'de server heeft gezocht');
  await win.fill('.ml-search input', 'van:admin');
  await win.keyboard.press('Enter');
  await until(async () => (await subjects()).join() === 'Factuur 2026-118', 'zoeken op afzender');
  await win.click('#list-banner button');
  await until(async () => (await subjects()).length === 2, 'de hele map weer');
});

test('mappen: bladeren door een grote map, naam wijzigen, verwijderen en leegmaken', async () => {
  imap.addBox('Werk');
  for (let i = 1; i <= 60; i++) {
    imap.add('Werk', F.plain({ from: '"Lijst" <lijst@example.org>', subject: 'Weekbericht ' + i, date: F.day(1, i % 24), id: 'week-' + i + '@example.org', text: 'Bericht ' + i }), ['\\Seen'], new Date(Date.UTC(2026, 10, 1, 0, i)));
  }
  await win.keyboard.press('F5');
  await folderButton('Werk').waitFor();
  await folderButton('Werk').click();
  await until(async () => (await win.locator('.ml-row').count()) === 50, 'de eerste vijftig berichten');
  assert.equal(await win.textContent('#list-count'), '60 berichten');
  await win.click('#btn-more');
  await until(async () => (await win.locator('.ml-row').count()) === 60, 'alle zestig berichten');
  assert.equal(await win.locator('#btn-more').count(), 0);

  await folderButton('Projecten').click({ button: 'right' });
  await win.click('.menu >> text=Naam wijzigen');
  await win.fill('dialog[open] input', 'Klanten');
  await win.click('dialog[open] button.primary');
  await folderButton('Klanten').waitFor();
  assert.ok(imap.box('Klanten') && !imap.box('Projecten'), 'de map heet op de server nu Klanten');
  assert.deepEqual(inBox('Klanten'), ['Welkom bij het project'], 'de berichten zijn meegegaan');

  await folderButton('Klanten').click({ button: 'right' });
  await win.click('.menu >> text=Map verwijderen');
  await win.click('dialog[open] button.danger');
  await until(() => !imap.box('Klanten'), 'de map is van de server verwijderd');
  await until(async () => (await folderButton('Klanten').count()) === 0, 'de map is uit de zijbalk');

  assert.ok(imap.box('Trash').messages.length > 0, 'er staat iets in de Prullenbak');
  await folderButton('Prullenbak').click({ button: 'right' });
  await win.click('.menu >> text=Prullenbak leegmaken');
  await win.click('dialog[open] button.danger');
  await until(() => imap.box('Trash').messages.length === 0, 'de Prullenbak is leeg');
  await folderButton('Postvak IN').click();
  await until(async () => (await subjects()).join() === 'Notulen van dinsdag,Factuur 2026-118', 'terug in Postvak IN');
});

test('samen met Agenda: contacten aanvullen, afspraak maken, afzender bewaren; slepen van een bijlage', async () => {
  const agendaId = await win.evaluate(() => Pillar.store.create('agenda', 'Mijn agenda', {
    cats: [], events: [], tasks: [], contacts: [{ id: 'c1', name: 'Karin Agenda', org: '', role: '', email: 'karin@agenda.example', phone: '', mobile: '', address: '', birthday: '', notes: '' }],
  }).id);
  const agenda = () => win.evaluate((id) => Pillar.store.get(id).data, agendaId);

  await win.keyboard.press('Control+N');
  await win.waitForSelector('.ml-compose');
  await win.click('#c-to');
  await win.keyboard.type('kar');
  await win.waitForSelector('.ml-suggest button');
  assert.match(await win.textContent('.ml-suggest'), /Karin Agenda\s*karin@agenda\.example/);
  await win.keyboard.press('Tab');
  assert.equal(await win.inputValue('#c-to'), 'Karin Agenda <karin@agenda.example>, ');
  await win.fill('#c-subject', 'Met een gesleepte bijlage');
  /* Een bestand op het schrijfvenster laten vallen. */
  await win.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['gesleepte inhoud\n'], 'gesleept.txt', { type: 'text/plain' }));
    document.querySelector('.ml-compose').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await win.waitForSelector('.ml-c-atts .ml-att');
  assert.equal(await win.textContent('.ml-c-atts .ml-att-name'), 'gesleept.txt');
  const sentBefore = smtp.sent.length;
  await win.click('#c-send');
  await win.waitForSelector('.ml-compose', { state: 'detached' });
  await until(() => smtp.sent.length === sentBefore + 1, 'het bericht met de gesleepte bijlage');
  assert.deepEqual(smtp.sent[sentBefore].to, ['karin@agenda.example']);
  assert.match(smtp.sent[sentBefore].raw, /filename="?gesleept\.txt"?/);
  assert.ok(smtp.sent[sentBefore].raw.includes(Buffer.from('gesleepte inhoud\n').toString('base64')));

  await openMessage('Notulen');
  await win.click('.ml-tools .btn[aria-label="Meer acties"]');
  await win.click('.menu >> text=Afspraak maken in Agenda');
  assert.equal(await win.inputValue('dialog[open] input[type="text"]'), 'Notulen van dinsdag');
  await win.fill('dialog[open] input[type="date"]', '2027-01-12');
  await win.click('dialog[open] button.primary');
  await toast('Afspraak gezet');
  const [event] = (await agenda()).events;
  assert.equal(event.title, 'Notulen van dinsdag');
  assert.equal(event.date, '2027-01-12');
  assert.equal(event.start, '09:00');
  assert.match(event.notes, /E-mail van Sanne de Vries <sanne@example\.org>[\s\S]*kameleon/);

  await win.click('.ml-tools .btn[aria-label="Meer acties"]');
  await win.click('.menu >> text=Afzender toevoegen aan contacten');
  await until(async () => (await agenda()).contacts.length === 2, 'de afzender bij de contacten');
  assert.deepEqual((await agenda()).contacts.map((c) => [c.name, c.email]), [['Karin Agenda', 'karin@agenda.example'], ['Sanne de Vries', 'sanne@example.org']]);
});

test('een bericht exporteren als pdf', async () => {
  const file = path.join(outDir, 'notulen.pdf');
  await answerSave(file);
  await win.click('.ml-tools .btn[aria-label="Meer acties"]');
  await win.click('.menu >> text=Exporteren als pdf');
  await until(() => fs.existsSync(file) && fs.statSync(file).size > 1000, 'het pdf-bestand', 20000);
  assert.equal(fs.readFileSync(file).subarray(0, 5).toString('latin1'), '%PDF-');
});

test('openen vanuit Windows: een .eml-bestand en een mailto-adres via het adres van de pagina', async () => {
  const file = path.join(outDir, 'factuur.eml');
  assert.ok(fs.existsSync(file), 'het eerder opgeslagen .eml-bestand');
  await win.goto('pillar://app/mail.html?eml=' + encodeURIComponent(file));
  await win.waitForSelector('.ml-file-note');
  assert.equal(await win.textContent('.ml-thread-head h2'), 'Factuur 2026-118');
  assert.equal(await win.locator('.ml-att').count(), 2);
  assert.ok(!/eml=/.test(win.url()), 'het pad blijft niet in het adres staan');
  await until(async () => (await subjects()).length === 2, 'de gewone lijst staat ernaast');

  await win.goto('pillar://app/mail.html?mailto=' + encodeURIComponent('mailto:karin@agenda.example?subject=Hallo%20daar&body=Eerste%20regel'));
  await win.waitForSelector('.ml-compose');
  assert.equal(await win.inputValue('#c-to'), 'karin@agenda.example');
  assert.equal(await win.inputValue('#c-subject'), 'Hallo daar');
  assert.match(await win.textContent('#c-editor'), /^Eerste regel/);
  await win.click('#c-discard');
  await win.waitForSelector('.ml-compose', { state: 'detached' });
  await until(async () => (await subjects()).join() === 'Notulen van dinsdag,Factuur 2026-118', 'de lijst');
});

test('na opnieuw starten zonder verbinding staat de post er nog (cache)', async () => {
  /* Zorg dat het bericht met bijlagen is gelezen en dus bewaard. */
  await openMessage('Factuur');
  await win.waitForSelector('.ml-att');
  const cache = path.join(userData, 'mail', 'cache');
  assert.ok(fs.existsSync(cache), 'de cache staat in de gebruikersmap');
  await app.close();
  await imap.close();
  imap = null;

  await launch();
  await until(async () => (await subjects()).join() === 'Notulen van dinsdag,Factuur 2026-118', 'de lijst uit de cache');
  assert.deepEqual((await win.locator('.ml-folder .ml-folder-name').allTextContents()).slice(0, 3), ['Postvak IN', 'Concepten', 'Verzonden']);
  await win.waitForSelector('#list-banner:not([hidden])');
  assert.match(await win.textContent('#list-banner'), /Geen verbinding/);
  await openMessage('Factuur');
  assert.match(await inBody((root) => root.textContent), /In de bijlage vind je factuur 2026-118/);
  assert.equal(await win.locator('.ml-att').count(), 2);
  const file = path.join(outDir, 'offline.csv');
  await answerSave(file);
  await win.click('.ml-att >> nth=1 >> button');
  await until(() => fs.existsSync(file), 'bijlage opslaan zonder verbinding');
  assert.equal(fs.readFileSync(file, 'utf8'), 'post;bedrag\nmateriaal;800\nuren;450\n');
  assert.match(await win.textContent('#st-conn'), /Geen verbinding/);
});

test('er zijn geen fouten in het venster gemeld', () => {
  assert.deepEqual(errors.filter((e) => !/ERR_CONNECTION|net::|Failed to load resource/.test(e)), []);
});
