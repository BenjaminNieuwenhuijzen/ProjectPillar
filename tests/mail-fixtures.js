/* Voorbeeldberichten en nepservers voor de tests van Pillar Mail. */
'use strict';
const { SMTPServer } = require('smtp-server');
const { FakeImap } = require('./fake-imap');

const USER = 'test@example.org';
const PASS = 'geheim-123';

/* Een png van één pixel, als bijlage en als afbeelding in een bericht. */
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const day = (n, h) => new Date(Date.UTC(2026, 11, n, h || 9, 0, 0));
const rfc = (d) => d.toUTCString().replace('GMT', '+0000');

function plain(o) {
  return [
    'From: ' + o.from, 'To: ' + (o.to || USER), o.cc ? 'Cc: ' + o.cc : null, 'Subject: ' + o.subject, 'Date: ' + rfc(o.date),
    'Message-ID: <' + o.id + '>', o.inReplyTo ? 'In-Reply-To: <' + o.inReplyTo + '>' : null, o.inReplyTo ? 'References: <' + o.inReplyTo + '>' : null,
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: 8bit', '', o.text, '',
  ].filter((l) => l !== null).join('\r\n');
}

const MESSAGES = {
  welkom: plain({
    from: '"Sanne de Vries" <sanne@example.org>', subject: 'Welkom bij het project', date: day(14), id: 'welkom@example.org',
    text: 'Hoi,\r\n\r\nFijn dat je meedoet. Hieronder de planning voor volgende week.\r\n\r\nGroet,\r\nSanne',
  }),
  vraag: plain({
    from: '"Jan Jansen" <jan@example.org>', subject: 'Vraag over de offerte', date: day(15), id: 'vraag-1@example.org', cc: '"Piet Bakker" <piet@example.org>',
    text: 'Dag,\r\n\r\nKun je de offerte voor vrijdag sturen? Het gaat om 12 stuks.\r\n\r\nMet vriendelijke groet,\r\nJan Jansen',
  }),
  vraag2: plain({
    from: '"Piet Bakker" <piet@example.org>', subject: 'Re: Vraag over de offerte', date: day(16), id: 'vraag-2@example.org', inReplyTo: 'vraag-1@example.org',
    text: 'Ik sluit me aan bij Jan: vrijdag zou mooi zijn.\r\n\r\nPiet',
  }),
  nieuwsbrief: [
    'From: "Nieuwsbrief Café Zuid" <nieuws@cafezuid.example>', 'To: ' + USER, 'Subject: =?utf-8?Q?Nieuw_in_caf=C3=A9_Zuid?=', 'Date: ' + rfc(day(17)),
    'Message-ID: <nieuws-1@cafezuid.example>', 'MIME-Version: 1.0', 'Content-Type: multipart/related; boundary="rel"', '',
    '--rel', 'Content-Type: multipart/alternative; boundary="alt"', '',
    '--alt', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: quoted-printable', '', 'Deze week in caf=C3=A9 Zuid: nieuwe kaart.', '',
    '--alt', 'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: 8bit', '',
    '<html><head><style>h1{color:#b0409c} .bad{background:url(https://tracker.example/bg.png)} body{position:fixed}</style><script>window.gehackt = 1</script></head>',
    '<body><h1 id="kop">Nieuw in café Zuid</h1><p onclick="window.gehackt = 2">Deze week een <b>nieuwe kaart</b>.</p>',
    '<p><img id="logo" src="cid:logo@cafezuid" alt="logo" width="24" height="24"> <img id="pixel" src="https://tracker.example/open.gif?u=42" alt=""></p>',
    '<p><a id="link" href="https://cafezuid.example/kaart">Bekijk de kaart</a> of <a id="mailto" href="mailto:reserveren@cafezuid.example?subject=Tafel">reserveer</a>. <a id="js" href="javascript:alert(1)">klik</a></p>',
    '<form action="https://tracker.example/post"><input name="wachtwoord"><button>Verstuur</button></form><iframe src="https://tracker.example/frame"></iframe></body></html>', '',
    '--alt--', '',
    '--rel', 'Content-Type: image/png; name="logo.png"', 'Content-Transfer-Encoding: base64', 'Content-ID: <logo@cafezuid>', 'Content-Disposition: inline; filename="logo.png"', '', PIXEL, '',
    '--rel--', '',
  ].join('\r\n'),
  factuur: [
    'From: "Administratie Bouwbedrijf" <admin@bouw.example>', 'To: ' + USER, 'Subject: Factuur 2026-118', 'Date: ' + rfc(day(18)),
    'Message-ID: <factuur-118@bouw.example>', 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="mix"', '',
    '--mix', 'Content-Type: text/plain; charset=utf-8', '', 'In de bijlage vind je factuur 2026-118 en de specificatie.', '',
    '--mix', 'Content-Type: text/plain; name="factuur-2026-118.txt"', 'Content-Disposition: attachment; filename="factuur-2026-118.txt"', 'Content-Transfer-Encoding: base64', '',
    Buffer.from('Factuur 2026-118\nTotaal: 1.250,00 euro\n').toString('base64'), '',
    '--mix', 'Content-Type: application/octet-stream; name="specificatie.csv"', 'Content-Disposition: attachment; filename="specificatie.csv"', 'Content-Transfer-Encoding: base64', '',
    Buffer.from('post;bedrag\nmateriaal;800\nuren;450\n').toString('base64'), '',
    '--mix--', '',
  ].join('\r\n'),
};

/* Een IMAP-nepserver met een gevuld Postvak IN. */
async function startImap() {
  const imap = new FakeImap({ user: USER, pass: PASS });
  await imap.listen();
  imap.add('INBOX', MESSAGES.welkom, ['\\Seen'], day(14));
  imap.add('INBOX', MESSAGES.vraag, ['\\Seen'], day(15));
  imap.add('INBOX', MESSAGES.vraag2, [], day(16));
  imap.add('INBOX', MESSAGES.nieuwsbrief, [], day(17));
  imap.add('INBOX', MESSAGES.factuur, [], day(18));
  return imap;
}

/* Een SMTP-nepserver die bijhoudt wat er is verzonden: smtp.sent = [{ from, to, raw }]. */
function startSmtp() {
  return new Promise((resolve) => {
    const sent = [];
    const server = new SMTPServer({
      authOptional: false,
      allowInsecureAuth: true,
      disabledCommands: ['STARTTLS'],
      logger: false,
      onAuth(auth, session, cb) {
        if (auth.username === USER && auth.password === PASS) cb(null, { user: USER });
        else cb(new Error('Invalid credentials'));
      },
      onData(stream, session, cb) {
        const chunks = [];
        stream.on('data', (c) => chunks.push(c));
        stream.on('end', () => {
          sent.push({ from: session.envelope.mailFrom.address, to: session.envelope.rcptTo.map((r) => r.address), raw: Buffer.concat(chunks).toString('utf8') });
          cb();
        });
      },
    });
    server.on('error', () => {});
    server.listen(0, '127.0.0.1', () => resolve({ server, sent, port: server.server.address().port, close: () => new Promise((r) => server.close(r)) }));
  });
}

module.exports = { USER, PASS, PIXEL, MESSAGES, startImap, startSmtp, plain, day };
