/* Pillar Mail — de hulpfuncties zonder scherm: adressen, onderwerpen, gesprekken, mappen, tekst. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../js/mailutil.js');

test('adressen ontleden en weer opschrijven', () => {
  const list = U.parseAddresses('"Vries, Sanne de" <sanne@example.org>, jan@example.org; Piet <PIET@example.org>');
  assert.deepEqual(list, [
    { name: 'Vries, Sanne de', address: 'sanne@example.org' },
    { name: '', address: 'jan@example.org' },
    { name: 'Piet', address: 'PIET@example.org' },
  ]);
  assert.equal(U.formatAddress(list[0]), '"Vries, Sanne de" <sanne@example.org>');
  assert.equal(U.formatAddress(list[1]), 'jan@example.org');
  assert.equal(U.formatAddresses(list.slice(1)), 'jan@example.org, Piet <PIET@example.org>');
  assert.deepEqual(U.parseAddresses(''), []);
  assert.deepEqual(U.parseAddresses(U.formatAddresses(list)), list);
});

test('adressen controleren, weergeven en ontdubbelen', () => {
  assert.equal(U.validAddress('a@b.nl'), true);
  assert.equal(U.validAddress('a@b'), false);
  assert.equal(U.validAddress('a b@c.nl'), false);
  assert.equal(U.domainOf('A@B.NL'), 'b.nl');
  assert.equal(U.displayName({ name: '', address: 'jan@e.org' }), 'jan');
  assert.equal(U.displayName({ name: 'Jan Jansen', address: 'jan@e.org' }), 'Jan Jansen');
  assert.equal(U.initials({ name: 'Sanne de Vries', address: 's@e.org' }), 'SV');
  assert.equal(U.initials({ name: '', address: 'jan@e.org' }), 'J');
  assert.equal(U.initials(null), '?');
  assert.match(U.colorFor('jan@e.org'), /^#[0-9a-f]{6}$/i);
  assert.equal(U.colorFor('jan@e.org'), U.colorFor('jan@e.org'));
  assert.deepEqual(U.dedupeAddresses([{ name: '', address: 'A@b.nl' }, { name: 'An', address: 'a@b.nl' }, { name: '', address: '' }]), [{ name: 'An', address: 'A@b.nl' }]);
});

test('aanbieders herkennen aan het domein', () => {
  const gmail = U.guessProvider('iemand@gmail.com');
  assert.equal(gmail.key, 'gmail');
  assert.deepEqual(gmail.imap, { host: 'imap.gmail.com', port: 993, security: 'ssl' });
  assert.equal(gmail.appPassword, true);
  assert.equal(gmail.saveSent, false, 'Gmail zet verzonden post zelf in Verzonden');
  assert.match(gmail.note, /app-wachtwoord/);
  for (const [mail, key] of [['a@icloud.com', 'icloud'], ['a@yahoo.com', 'yahoo'], ['a@ziggo.nl', 'ziggo'], ['a@kpnmail.nl', 'kpn'], ['a@xs4all.nl', 'xs4all'], ['a@fastmail.com', 'fastmail'], ['a@gmx.net', 'gmx'], ['a@proton.me', 'proton']]) {
    const p = U.guessProvider(mail);
    assert.equal(p && p.key, key, mail);
    assert.ok(p.imap.host && p.smtp.host, mail);
  }
  const ms = U.guessProvider('iemand@hotmail.com');
  assert.equal(ms.unsupported, true);
  assert.match(ms.note, /OAuth/);
  const own = U.guessProvider('ik@mijnbedrijf.nl');
  assert.equal(own.known, false);
  assert.equal(own.imap.host, 'imap.mijnbedrijf.nl');
  assert.equal(own.smtp.host, 'smtp.mijnbedrijf.nl');
  assert.equal(U.guessProvider('geen adres'), null);
  assert.equal(U.providerByKey('gmail').name, 'Gmail');
  for (const p of U.PROVIDERS) {
    assert.ok(['ssl', 'starttls', 'none'].includes(p.imap.security), p.key);
    assert.ok(['ssl', 'starttls', 'none'].includes(p.smtp.security), p.key);
    assert.ok(Array.isArray(p.domains), p.key);
  }
});

test('onderwerpen bij antwoorden en doorsturen', () => {
  assert.equal(U.replySubject('Hoi'), 'Re: Hoi');
  assert.equal(U.replySubject('Re: Hoi'), 'Re: Hoi');
  assert.equal(U.replySubject('RE: Antw: hoi'), 'RE: Antw: hoi');
  assert.equal(U.replySubject(''), 'Re: ');
  assert.equal(U.forwardSubject('Hoi'), 'Fwd: Hoi');
  assert.equal(U.forwardSubject('Fwd: hoi'), 'Fwd: hoi');
  assert.equal(U.baseSubject('Re: FW: [lijst] Hoi'), '[lijst] Hoi');
  assert.equal(U.baseSubject('Antw: Doorst: AW: Hoi'), 'Hoi');
});

test('berichten groeperen tot gesprekken', () => {
  const items = [
    { uid: 1, subject: 'Vraag', date: 100, messageId: 'a@x', seen: true },
    { uid: 2, subject: 'Re: Vraag', date: 200, messageId: 'b@x', inReplyTo: 'a@x', references: ['a@x'], seen: false, flagged: true },
    { uid: 3, subject: 'Iets anders', date: 150, messageId: 'c@x', seen: true, attach: true },
    { uid: 4, subject: 'Re: Vraag', date: 300, messageId: 'd@x', references: ['a@x', 'b@x'], seen: false },
    { uid: 5, subject: 'Vraag', date: 50, messageId: 'e@x', seen: true },
  ];
  const threads = U.groupThreads(items);
  assert.deepEqual(threads.map((t) => t.items.map((m) => m.uid)), [[4, 2, 1], [3], [5]], 'nieuwste gesprek boven, nieuwste bericht eerst');
  const [first, second] = threads;
  assert.equal(first.latest.uid, 4);
  assert.equal(first.count, 3);
  assert.equal(first.unread, 2);
  assert.equal(first.flagged, true);
  assert.equal(second.attach, true);
  assert.equal(second.unread, 0);
  assert.equal(new Set(threads.map((t) => t.key)).size, 3, 'elke groep heeft een eigen sleutel');
  assert.deepEqual(U.groupThreads([]), []);
});

test('een antwoord zonder verwijzing hoort bij de berichten met hetzelfde onderwerp', () => {
  const threads = U.groupThreads([
    { uid: 1, subject: 'Offerte', date: 100, messageId: 'a@x' },
    { uid: 2, subject: 'RE: Offerte', date: 200, messageId: '' },
    { uid: 3, subject: 'Planning', date: 300, messageId: 'z@x' },
    { uid: 4, subject: 'Planning', date: 400, messageId: 'y@x' },
  ]);
  assert.deepEqual(threads.map((t) => t.items.map((m) => m.uid)), [[4], [3], [2, 1]], 'zonder antwoord blijven gelijke onderwerpen losse berichten');
  assert.equal(threads[2].key, 't:1', 'de sleutel hangt aan het oudste bericht');
});

test('aan wie een antwoord gaat', () => {
  const msg = {
    from: [{ name: 'Jan', address: 'jan@e.org' }],
    to: [{ name: '', address: 'IK@e.org' }, { name: 'P', address: 'p@e.org' }],
    cc: [{ name: '', address: 'c@e.org' }, { name: '', address: 'jan@e.org' }],
    replyTo: [],
  };
  assert.deepEqual(U.replyRecipients(msg, ['ik@e.org'], false), { to: [{ name: 'Jan', address: 'jan@e.org' }], cc: [] });
  assert.deepEqual(U.replyRecipients(msg, ['ik@e.org'], true), {
    to: [{ name: 'Jan', address: 'jan@e.org' }, { name: 'P', address: 'p@e.org' }],
    cc: [{ name: '', address: 'c@e.org' }],
  });
  /* Reply-To gaat voor de afzender. */
  assert.deepEqual(U.replyRecipients({ ...msg, replyTo: [{ name: '', address: 'lijst@e.org' }] }, ['ik@e.org'], false).to, [{ name: '', address: 'lijst@e.org' }]);
  /* Een antwoord op je eigen bericht gaat naar de oorspronkelijke ontvangers. */
  const own = U.replyRecipients({ from: [{ name: '', address: 'ik@e.org' }], to: [{ name: 'P', address: 'p@e.org' }], cc: [], replyTo: [] }, ['ik@e.org'], false);
  assert.deepEqual(own.to, [{ name: 'P', address: 'p@e.org' }]);
});

test('kopregels voor een antwoord', () => {
  assert.deepEqual(U.replyHeaders({ messageId: 'b@x', references: ['a@x'], inReplyTo: 'a@x' }), { inReplyTo: '<b@x>', references: ['<a@x>', '<b@x>'] });
  assert.deepEqual(U.replyHeaders({ messageId: 'b@x', references: [], inReplyTo: 'a@x' }), { inReplyTo: '<b@x>', references: ['<a@x>', '<b@x>'] });
  assert.deepEqual(U.replyHeaders({ messageId: '', references: [], inReplyTo: '' }), { inReplyTo: '', references: [] });
  assert.equal(U.cleanId(' <a@b> '), 'a@b');
  assert.deepEqual(U.idList('<a@b>\r\n <c@d>'), ['a@b', 'c@d']);
});

test('aanhalen bij antwoorden en doorsturen', () => {
  const date = new Date(2026, 11, 16, 9, 0).getTime();
  const reply = U.quoteReply({ from: [{ name: 'Jan', address: 'jan@e.org' }], date, html: '', text: 'Hoi <b>\nJan' });
  assert.match(reply, /Op wo 16 december 2026 om 09:00 schreef Jan &lt;jan@e\.org&gt;:/);
  assert.match(reply, /<blockquote[^>]*><p>Hoi &lt;b&gt;<br>Jan<\/p><\/blockquote>$/);
  const fwd = U.quoteForward({ from: [{ name: 'Jan', address: 'jan@e.org' }], to: [{ name: '', address: 'ik@e.org' }], cc: [], subject: 'Hoi & zo', date, html: '<p>x</p>', text: '' });
  assert.match(fwd, /Doorgestuurd bericht/);
  assert.match(fwd, /<b>Van:<\/b> Jan &lt;jan@e\.org&gt;/);
  assert.match(fwd, /<b>Onderwerp:<\/b> Hoi &amp; zo/);
  assert.match(fwd, /<p>x<\/p>$/);
});

test('html omzetten naar platte tekst en terug', () => {
  assert.equal(U.htmlToText('<p>Hoi <b>daar</b></p><ul><li>een</li><li>twee</li></ul><a href="https://x.nl">link</a><script>stiekem()</script><style>p{}</style>'), 'Hoi daar\n\n• een\n• twee\nlink (https://x.nl)');
  assert.equal(U.htmlToText('a<br>b&nbsp;&amp;&nbsp;c'), 'a\nb & c');
  assert.equal(U.htmlToText(''), '');
  assert.equal(U.textToHtml('Hoi\n\nzie https://x.nl/a?b=1 <b>'), '<p>Hoi</p><p>zie <a href="https://x.nl/a?b=1">https://x.nl/a?b=1</a> &lt;b&gt;</p>');
  assert.equal(U.textToHtml('a\nb'), '<p>a<br>b</p>');
  assert.equal(U.decodeEntities('a &amp; b &#233; &euro;'), 'a & b é €');
  assert.equal(U.esc('<a href="x">&'), '&lt;a href=&quot;x&quot;&gt;&amp;');
  const s = U.snippet('a  b\n\nc '.repeat(40), 30);
  assert.ok(s.length <= 31 && s.endsWith('…'), s);
  assert.equal(U.snippet('kort', 30), 'kort');
});

test('stijlen uit een bericht onschadelijk maken', () => {
  const css = U.cleanCss('a{background:url(https://x/y.png);color:red} @import url(https://x/z.css); b{behavior:url(x.htc);width:expression(alert(1))}', false);
  assert.doesNotMatch(css, /https?:/);
  assert.doesNotMatch(css, /@import|expression|behavior/i);
  assert.match(css, /color:red/);
  assert.match(U.cleanCss('a{background:url(https://x/y.png)}', true), /url\(https:\/\/x\/y\.png\)/, 'met toestemming mogen afbeeldingen van internet');
  assert.doesNotMatch(U.cleanCss('a{background:url(javascript:alert(1))}', true), /javascript/i);
  /* Omwegen om toch iets van internet te laden. */
  for (const sneaky of [
    'a{background:u\\72l(https://t.example/a.png)}',
    'a{background:image-set("https://t.example/a.png" 1x)}',
    'a{background:-webkit-image-set(url(https://t.example/a.png) 1x)}',
    'a{background:url(https://t.example/a.png',
    'a{color:red}/* */ b{cursor:url(http://t.example/c.cur),auto}',
    '@font-face{font-family:x;src:url(https://t.example/f.woff)}',
    '@import "https://t.example/x.css";a{color:blue}',
    'a{background:URL( "HTTPS://t.example/a.png" )}',
  ]) assert.doesNotMatch(U.cleanCss(sneaky, false), /https?:\/\/|u\\?72l/i, sneaky);
  assert.match(U.cleanCss('a{background:url(data:image/png;base64,AAAA)}', false), /url\(data:image\/png;base64,AAAA\)/, 'een afbeelding in het bericht zelf mag');
  assert.equal(U.cleanCss('', false), '');
});

test('mappen herkennen en ordenen', () => {
  const list = U.arrangeFolders([
    { path: 'Werk', name: 'Werk', delimiter: '/' },
    { path: 'INBOX', name: 'INBOX', delimiter: '/' },
    { path: 'Sent Items', name: 'Sent Items' },
    { path: 'Werk/Klant', name: 'Klant', delimiter: '/' },
    { path: 'Bak', name: 'Bak', specialUse: '\\Trash' },
    { path: 'Concepten', name: 'Concepten' },
    { path: 'Spam', name: 'Spam' },
  ]);
  assert.deepEqual(list.map((f) => [f.path, f.role, f.label, f.depth]), [
    ['INBOX', 'inbox', 'Postvak IN', 0],
    ['Concepten', 'drafts', 'Concepten', 0],
    ['Sent Items', 'sent', 'Verzonden', 0],
    ['Spam', 'junk', 'Ongewenst', 0],
    ['Bak', 'trash', 'Prullenbak', 0],
    ['Werk', '', 'Werk', 0],
    ['Werk/Klant', '', 'Klant', 1],
  ].sort((a, b) => list.findIndex((f) => f.path === a[0]) - list.findIndex((f) => f.path === b[0])));
  assert.equal(list[0].role, 'inbox', 'Postvak IN staat bovenaan');
  assert.ok(list.findIndex((f) => f.path === 'Werk') > list.findIndex((f) => f.role === 'trash'), 'eigen mappen komen na de vaste mappen');
  assert.equal(U.findRole(list, 'sent').path, 'Sent Items');
  assert.equal(U.findRole(list, 'archive'), null);
  assert.equal(U.folderRole({ path: '[Gmail]/Verzonden berichten', name: 'Verzonden berichten', specialUse: '\\Sent' }), 'sent');
  assert.equal(U.folderRole({ path: 'Deleted Items', name: 'Deleted Items' }), 'trash');
  assert.equal(U.folderRole({ path: 'Archive', name: 'Archive' }), 'archive');
  assert.equal(U.folderRole({ path: 'Projecten', name: 'Projecten' }), '');
  assert.equal(U.ROLE_LABEL.inbox, 'Postvak IN');
});

test('een zoekvraag ontleden', () => {
  assert.deepEqual(U.parseSearch('van:jan offerte is:ongelezen onderwerp:"twee woorden"'), { from: 'jan', to: '', subject: 'twee woorden', text: 'offerte', unseen: true, flagged: false });
  assert.deepEqual(U.parseSearch('from:a@b.nl to:c is:vlag'), { from: 'a@b.nl', to: 'c', subject: '', text: '', unseen: false, flagged: true });
  assert.deepEqual(U.parseSearch('  gewoon  wat tekst '), { from: '', to: '', subject: '', text: 'gewoon wat tekst', unseen: false, flagged: false });
});

test('bijlagen: risico, bestandsnaam en grootte', () => {
  assert.equal(U.riskyAttachment('setup.exe'), true);
  assert.equal(U.riskyAttachment('factuur.pdf.js'), true);
  assert.equal(U.riskyAttachment('Macro.DOCM'), true);
  assert.equal(U.riskyAttachment('factuur.pdf'), false);
  assert.equal(U.riskyAttachment('foto.jpg'), false);
  assert.equal(U.extOf('A.TXT'), 'txt');
  assert.equal(U.extOf('geen'), '');
  const safe = U.safeFileName('a/b:c*?.txt');
  assert.doesNotMatch(safe, /[\\/:*?"<>|]/);
  assert.match(safe, /\.txt$/);
  assert.ok(U.safeFileName(''), 'een lege naam krijgt een standaardnaam');
  assert.doesNotMatch(U.safeFileName('..\\..\\kwaad.txt'), /\\|\.\.[\\/]/);
  assert.equal(U.safeFileName('CON.txt'), '_CON.txt', 'apparaatnamen van Windows worden ontweken');
  assert.equal(U.safeFileName('', 'bericht'), 'bericht');
  assert.equal(U.formatSize(0), '0 B');
  assert.equal(U.formatSize(1536), '2 kB');
  assert.equal(U.formatSize(5 * 1024 * 1024), '5,0 MB');
});

test('datums in de lijst en in het leesvenster', () => {
  const now = new Date(2026, 11, 22, 12).getTime();
  assert.equal(U.listDate(new Date(2026, 11, 22, 8, 5).getTime(), now), '08:05');
  assert.equal(U.listDate(new Date(2026, 11, 20, 8, 5).getTime(), now), 'zo');
  assert.equal(U.listDate(new Date(2026, 5, 2).getTime(), now), '2 jun');
  assert.equal(U.listDate(new Date(2024, 5, 2).getTime(), now), '2 jun 2024');
  assert.equal(U.listDate(0, now), '');
  assert.equal(U.longDate(new Date(2026, 11, 16, 9, 0).getTime()), 'wo 16 december 2026 om 09:00');
});
