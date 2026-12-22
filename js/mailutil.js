/* Pillar Mail — rekenwerk zonder scherm of netwerk: adressen, aanbieders, mappen, gesprekken,
   beantwoorden en doorsturen. Wordt gebruikt door de pagina (js/mail.js), door het hoofdproces
   (desktop/mail.js) en door de tests. */
(function (root) {
  'use strict';

  /* ---------- Aanbieders ----------
     security: 'ssl' (direct versleuteld), 'starttls' (eerst gewoon, dan versleuteld) of 'none'. */
  const server = (host, port, security) => ({ host, port, security });
  const PROVIDERS = [
    {
      key: 'gmail', name: 'Gmail', domains: ['gmail.com', 'googlemail.com'],
      imap: server('imap.gmail.com', 993, 'ssl'), smtp: server('smtp.gmail.com', 465, 'ssl'),
      appPassword: true, saveSent: false,
      note: 'Gmail vraagt een app-wachtwoord in plaats van je gewone wachtwoord. Zet in je Google-account verificatie in twee stappen aan en maak daarna onder Beveiliging → App-wachtwoorden een wachtwoord voor Pillar.',
    },
    {
      key: 'icloud', name: 'iCloud', domains: ['icloud.com', 'me.com', 'mac.com'],
      imap: server('imap.mail.me.com', 993, 'ssl'), smtp: server('smtp.mail.me.com', 587, 'starttls'),
      appPassword: true,
      note: 'iCloud vraagt een app-specifiek wachtwoord. Maak er een aan op account.apple.com onder Inloggen en beveiliging → App-specifieke wachtwoorden.',
    },
    {
      key: 'yahoo', name: 'Yahoo', domains: ['yahoo.com', 'yahoo.nl', 'yahoo.co.uk', 'ymail.com'],
      imap: server('imap.mail.yahoo.com', 993, 'ssl'), smtp: server('smtp.mail.yahoo.com', 465, 'ssl'),
      appPassword: true,
      note: 'Yahoo vraagt een app-wachtwoord. Maak er een aan in je Yahoo-account onder Accountbeveiliging → App-wachtwoord genereren.',
    },
    {
      key: 'microsoft', name: 'Outlook.com / Microsoft 365',
      domains: ['outlook.com', 'outlook.nl', 'hotmail.com', 'hotmail.nl', 'live.com', 'live.nl', 'msn.com'],
      imap: server('outlook.office365.com', 993, 'ssl'), smtp: server('smtp-mail.outlook.com', 587, 'starttls'),
      unsupported: true,
      note: 'Microsoft staat voor Outlook.com, Hotmail en Microsoft 365 alleen nog aanmelden via OAuth toe. Pillar Mail ondersteunt dat nog niet, dus dit account zal bij het aanmelden worden geweigerd.',
    },
    { key: 'ziggo', name: 'Ziggo', domains: ['ziggo.nl', 'home.nl', 'upcmail.nl', 'chello.nl', 'quicknet.nl', 'casema.nl'], imap: server('imap.ziggo.nl', 993, 'ssl'), smtp: server('smtp.ziggo.nl', 587, 'starttls') },
    { key: 'kpn', name: 'KPN', domains: ['kpnmail.nl', 'kpnplanet.nl', 'planet.nl', 'hetnet.nl', 'telfort.nl'], imap: server('imap.kpnmail.nl', 993, 'ssl'), smtp: server('smtp.kpnmail.nl', 587, 'starttls') },
    { key: 'xs4all', name: 'XS4ALL', domains: ['xs4all.nl'], imap: server('imap.xs4all.nl', 993, 'ssl'), smtp: server('smtp.xs4all.nl', 465, 'ssl') },
    {
      key: 'proton', name: 'Proton Mail (Bridge)', domains: ['proton.me', 'protonmail.com', 'pm.me'],
      imap: server('127.0.0.1', 1143, 'starttls'), smtp: server('127.0.0.1', 1025, 'starttls'),
      note: 'Proton Mail werkt via Proton Mail Bridge, een programma van Proton dat op deze pc moet draaien. Gebruik het wachtwoord dat Bridge voor dit account toont, niet je Proton-wachtwoord.',
    },
    {
      key: 'fastmail', name: 'Fastmail', domains: ['fastmail.com', 'fastmail.fm', 'fastmail.nl'],
      imap: server('imap.fastmail.com', 993, 'ssl'), smtp: server('smtp.fastmail.com', 465, 'ssl'),
      appPassword: true, note: 'Fastmail vraagt een app-wachtwoord. Maak er een aan onder Settings → Privacy & Security → App passwords.',
    },
    { key: 'gmx', name: 'GMX', domains: ['gmx.com', 'gmx.net', 'gmx.de', 'gmx.nl'], imap: server('imap.gmx.com', 993, 'ssl'), smtp: server('mail.gmx.com', 587, 'starttls'), note: 'Bij GMX moet je IMAP eerst aanzetten in de instellingen van je webmail (POP3 & IMAP).' },
    { key: 'transip', name: 'TransIP', domains: [], imap: server('imap.transip.email', 993, 'ssl'), smtp: server('smtp.transip.email', 465, 'ssl') },
    { key: 'hostnet', name: 'Hostnet', domains: ['hostnet.nl'], imap: server('imap.hostnet.nl', 993, 'ssl'), smtp: server('smtp.hostnet.nl', 587, 'starttls') },
    { key: 'strato', name: 'Strato', domains: [], imap: server('imap.strato.com', 993, 'ssl'), smtp: server('smtp.strato.com', 465, 'ssl') },
    { key: 'telenet', name: 'Telenet', domains: ['telenet.be'], imap: server('imap.telenet.be', 993, 'ssl'), smtp: server('smtp.telenet.be', 587, 'starttls') },
    { key: 'proximus', name: 'Proximus', domains: ['proximus.be', 'skynet.be'], imap: server('imap.proximus.be', 993, 'ssl'), smtp: server('relay.proximus.be', 587, 'starttls') },
    { key: 'aol', name: 'AOL', domains: ['aol.com'], imap: server('imap.aol.com', 993, 'ssl'), smtp: server('smtp.aol.com', 465, 'ssl'), appPassword: true, note: 'AOL vraagt een app-wachtwoord; maak er een aan in je accountbeveiliging.' },
    { key: 'zoho', name: 'Zoho Mail', domains: ['zoho.com', 'zohomail.com', 'zohomail.eu'], imap: server('imap.zoho.eu', 993, 'ssl'), smtp: server('smtp.zoho.eu', 465, 'ssl') },
    { key: 'mailbox', name: 'mailbox.org', domains: ['mailbox.org'], imap: server('imap.mailbox.org', 993, 'ssl'), smtp: server('smtp.mailbox.org', 465, 'ssl') },
    { key: 'online', name: 'Online.nl', domains: ['online.nl'], imap: server('imap.online.nl', 993, 'ssl'), smtp: server('smtp.online.nl', 587, 'starttls') },
    { key: 'solcon', name: 'Solcon', domains: ['solcon.nl'], imap: server('imap.solcon.nl', 993, 'ssl'), smtp: server('smtp.solcon.nl', 587, 'starttls') },
  ];

  const domainOf = (email) => {
    const m = /@([^@\s>]+)\s*$/.exec(String(email || '').trim());
    return m ? m[1].toLowerCase() : '';
  };

  /* Stelt servers voor bij een e-mailadres. Bij een onbekend domein is het een gok (imap.domein / smtp.domein). */
  function guessProvider(email) {
    const domain = domainOf(email);
    if (!domain) return null;
    const known = PROVIDERS.find((p) => p.domains.includes(domain));
    if (known) return { ...known, known: true };
    if (/\.onmicrosoft\.com$/.test(domain)) return { ...PROVIDERS.find((p) => p.key === 'microsoft'), known: true };
    return {
      key: 'custom', name: domain, known: false,
      imap: server('imap.' + domain, 993, 'ssl'), smtp: server('smtp.' + domain, 587, 'starttls'),
      note: 'Pillar kent deze aanbieder niet en heeft de servers geraden. Kijk bij je aanbieder na welke IMAP- en SMTP-server je moet gebruiken.',
    };
  }

  const providerByKey = (key) => PROVIDERS.find((p) => p.key === key) || null;

  /* ---------- Adressen ---------- */
  const validAddress = (s) => /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]{2,}$/.test(String(s || '').trim()) ||
    /^[^\s@<>(),;:"]+@(localhost|\[[0-9a-f.:]+\])$/i.test(String(s || '').trim());

  /* Leest een regel met adressen: "Jan Jansen <jan@x.nl>, piet@y.nl; "Vries, A. de" <a@z.nl>". */
  function parseAddresses(input) {
    const out = [];
    let cur = '';
    let quoted = false;
    let angle = false;
    const push = () => {
      const part = cur.trim();
      cur = '';
      if (!part) return;
      let name = '';
      let address = part;
      const m = /^(.*)<([^<>]*)>\s*$/.exec(part);
      if (m) {
        name = m[1].trim().replace(/^"(.*)"$/, '$1').replace(/\\(.)/g, '$1').trim();
        address = m[2].trim();
      }
      address = address.replace(/^mailto:/i, '');
      out.push({ name, address });
    };
    for (const ch of String(input || '')) {
      if (ch === '"' && !angle) quoted = !quoted;
      else if (ch === '<' && !quoted) angle = true;
      else if (ch === '>' && !quoted) angle = false;
      if ((ch === ',' || ch === ';' || ch === '\n') && !quoted && !angle) push();
      else cur += ch;
    }
    push();
    return out;
  }

  function formatAddress(a) {
    if (!a) return '';
    const name = String(a.name || '').trim();
    if (!name || name === a.address) return a.address || '';
    return (/[,;<>"@()]/.test(name) ? '"' + name.replace(/(["\\])/g, '\\$1') + '"' : name) + ' <' + a.address + '>';
  }
  const formatAddresses = (list) => (list || []).map(formatAddress).filter(Boolean).join(', ');

  /* Hoe iemand in de lijst heet: de naam, anders het deel voor de @. */
  const displayName = (a) => (a ? String(a.name || '').trim() || String(a.address || '').split('@')[0] || '' : '');

  /* Eén regel per adres; een naam die later opduikt vult een eerdere regel zonder naam aan. */
  function dedupeAddresses(list) {
    const seen = new Map();
    const out = [];
    for (const a of list || []) {
      const k = String((a && a.address) || '').toLowerCase();
      if (!k) continue;
      const have = seen.get(k);
      if (have) {
        if (!have.name && a.name) have.name = a.name;
        continue;
      }
      const copy = { ...a };
      seen.set(k, copy);
      out.push(copy);
    }
    return out;
  }

  const initials = (a) => {
    const words = displayName(a).replace(/[^\p{L}\p{N}\s.-]/gu, '').split(/[\s.-]+/).filter(Boolean);
    if (!words.length) return '?';
    return (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
  };

  const AVATARS = ['#5b4bdb', '#0e8f7e', '#c8325e', '#a8720b', '#2470c9', '#5d7c1d', '#b0409c', '#cc5a14', '#46618f', '#128a5c'];
  function colorFor(text) {
    let h = 0;
    for (const ch of String(text || '').toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return AVATARS[h % AVATARS.length];
  }

  /* ---------- Tekst en HTML ---------- */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', euro: '€', copy: '©', reg: '®', hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', eacute: 'é', egrave: 'è', euml: 'ë', iuml: 'ï', ouml: 'ö', uuml: 'ü', aacute: 'á', agrave: 'à', ccedil: 'ç', bull: '•', middot: '·', trade: '™', laquo: '«', raquo: '»' };
  const decodeEntities = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try {
        return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
      } catch (err) {
        return '';
      }
    }
    return Object.prototype.hasOwnProperty.call(ENTITIES, e.toLowerCase()) ? ENTITIES[e.toLowerCase()] : m;
  });

  /* Maakt van HTML leesbare platte tekst (voor het tekstdeel van een bericht en voor fragmenten). */
  function htmlToText(html) {
    let s = String(html || '');
    s = s.replace(/<!--[\s\S]*?-->/g, '');
    s = s.replace(/<(style|script|head|title)\b[\s\S]*?<\/\1\s*>/gi, '');
    s = s.replace(/<a\b[^>]*href\s*=\s*("([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a\s*>/gi, (m, q, h1, h2, inner) => {
      const href = decodeEntities(h1 || h2 || '').trim();
      const text = inner.replace(/<[^>]+>/g, '').trim();
      if (!href || /^(#|javascript:)/i.test(href)) return inner;
      const plainHref = href.replace(/^mailto:/i, '');
      return !text || decodeEntities(text) === href || decodeEntities(text) === plainHref ? esc(plainHref) : inner + ' (' + esc(href) + ')';
    });
    s = s.replace(/\r?\n/g, ' ');
    s = s.replace(/<br\s*\/?>/gi, '\n');
    s = s.replace(/<li\b[^>]*>/gi, '\n• ');
    s = s.replace(/<(td|th)\b[^>]*>/gi, '\t');
    s = s.replace(/<\/(p|div|h[1-6]|blockquote|tr|table|ul|ol|pre|section|article|header|footer)\s*>/gi, '\n');
    s = s.replace(/<(p|h[1-6]|blockquote|table|ul|ol|pre|hr)\b[^>]*>/gi, '\n');
    s = s.replace(/<[^>]+>/g, '');
    s = decodeEntities(s);
    s = s.replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n');
    return s.trim();
  }

  /* Platte tekst → eenvoudige HTML, met koppelingen aanklikbaar. */
  function textToHtml(text) {
    const linkify = (line) => esc(line).replace(/\b(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/g, '<a href="$1">$1</a>');
    return String(text || '').replace(/\r\n?/g, '\n').split(/\n{2,}/).map((para) => '<p>' + (para.split('\n').map(linkify).join('<br>') || '<br>') + '</p>').join('');
  }

  /* Eén regel voor in de berichtenlijst. */
  function snippet(text, max) {
    const clean = String(text || '').replace(/^>.*$/gm, ' ').replace(/\s+/g, ' ').trim();
    const n = max || 140;
    return clean.length > n ? clean.slice(0, n - 1).trimEnd() + '…' : clean;
  }

  /* Haalt uit stijlregels alles wat iets van buiten laadt. */
  function cleanCss(css, allowRemote) {
    /* Commentaar en backslash-codes eerst weg: daarmee is 'url(' anders te verstoppen (u\72l). */
    let s = String(css || '').replace(/\/\*[\s\S]*?(\*\/|$)/g, '').replace(/\\[0-9a-f]{1,6}\s?|\\[\s\S]?/gi, '');
    s = s.replace(/@import[^;]*;?/gi, '').replace(/expression\s*\(/gi, '(').replace(/behavior\s*:/gi, 'x:').replace(/-moz-binding\s*:/gi, 'x:');
    s = s.replace(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi, (m, q, url) => {
      const u = url.trim();
      if (/^data:image\/(png|jpe?g|gif|webp);/i.test(u)) return m;
      if (allowRemote && /^https?:\/\//i.test(u)) return m;
      return 'none';
    });
    /* Wat er dan nog aan adressen staat (image-set("…"), een url( zonder haakje sluiten) mag niets ophalen. */
    if (!allowRemote) s = s.replace(/https?:\/\//gi, 'geblokkeerd:');
    return s.replace(/(javascript|vbscript)\s*:/gi, 'x:');
  }

  /* ---------- Onderwerpen en gesprekken ---------- */
  const RE_PREFIX = /^\s*((re|aw|antw|antwoord|sv|fw|fwd|doorst|wg|tr)\s*(\[\d+\])?\s*:\s*)+/i;
  const baseSubject = (s) => String(s || '').replace(RE_PREFIX, '').replace(/\s+/g, ' ').trim();
  const replySubject = (s) => (/^\s*(re|aw|antw|antwoord|sv)\s*(\[\d+\])?\s*:/i.test(String(s || '')) ? String(s).trim() : 'Re: ' + String(s || '').trim());
  const forwardSubject = (s) => (/^\s*(fw|fwd|doorst|wg|tr)\s*:/i.test(String(s || '')) ? String(s).trim() : 'Fwd: ' + String(s || '').trim());

  const cleanId = (id) => String(id || '').trim().replace(/^<|>$/g, '');
  const idList = (v) => (Array.isArray(v) ? v : String(v || '').split(/[\s,]+/)).map(cleanId).filter(Boolean);

  /* Groepeert berichten tot gesprekken op grond van Message-ID, In-Reply-To en References; berichten
     zonder die gegevens vallen samen als onderwerp (zonder Re:/Fwd:) gelijk is.
     Geeft per gesprek { key, items (nieuwste eerst), latest, unread, flagged, attach, count }. */
  function groupThreads(items) {
    const parent = new Map();
    const find = (k) => {
      let r = k;
      while (parent.get(r) !== r) r = parent.get(r);
      while (parent.get(k) !== r) {
        const next = parent.get(k);
        parent.set(k, r);
        k = next;
      }
      return r;
    };
    const add = (k) => {
      if (!parent.has(k)) parent.set(k, k);
      return k;
    };
    const union = (a, b) => {
      const ra = find(add(a));
      const rb = find(add(b));
      if (ra !== rb) parent.set(rb, ra);
    };
    const keyOf = new Map();
    /* Onderwerpen van antwoorden die zelf niet zeggen waarop ze antwoorden. */
    const loose = new Set();
    for (const it of items) {
      const own = 'u:' + it.uid;
      add(own);
      keyOf.set(it, own);
      const id = cleanId(it.messageId);
      if (id) union(own, 'm:' + id);
      const refs = [it.inReplyTo, ...(it.references || [])].map(cleanId).filter(Boolean);
      for (const ref of refs) union(own, 'm:' + ref);
      const subj = baseSubject(it.subject).toLowerCase();
      if (subj && !refs.length && RE_PREFIX.test(String(it.subject || ''))) loose.add(subj);
    }
    for (const it of items) {
      const subj = baseSubject(it.subject).toLowerCase();
      if (subj && loose.has(subj)) union(keyOf.get(it), 's:' + subj);
    }
    const groups = new Map();
    for (const it of items) {
      const r = find(keyOf.get(it));
      if (!groups.has(r)) groups.set(r, []);
      groups.get(r).push(it);
    }
    const threads = [];
    for (const list of groups.values()) {
      list.sort((a, b) => (b.date || 0) - (a.date || 0) || b.uid - a.uid);
      threads.push({
        /* De sleutel hangt aan het oudste bericht, zodat hij gelijk blijft als er een antwoord bij komt. */
        key: 't:' + Math.min(...list.map((m) => m.uid)),
        items: list,
        latest: list[0],
        count: list.length,
        unread: list.filter((m) => !m.seen).length,
        flagged: list.some((m) => m.flagged),
        attach: list.some((m) => m.attach),
      });
    }
    threads.sort((a, b) => (b.latest.date || 0) - (a.latest.date || 0) || b.latest.uid - a.latest.uid);
    return threads;
  }

  /* ---------- Beantwoorden en doorsturen ---------- */
  const MONTHS = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const DAYS = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
  const two = (n) => String(n).padStart(2, '0');

  function longDate(ts) {
    const d = new Date(ts);
    if (isNaN(d)) return '';
    return DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + ' om ' + two(d.getHours()) + ':' + two(d.getMinutes());
  }

  /* Datum voor de berichtenlijst: vandaag de tijd, deze week de dag, anders de datum. */
  function listDate(ts, now) {
    const d = new Date(ts);
    if (!ts || isNaN(d)) return '';
    const n = new Date(now || Date.now());
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(n) - day(d)) / 86400000);
    if (diff === 0) return two(d.getHours()) + ':' + two(d.getMinutes());
    if (diff === 1) return 'gisteren';
    if (diff > 1 && diff < 7) return DAYS[d.getDay()];
    const short = d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3);
    return d.getFullYear() === n.getFullYear() ? short : short + ' ' + d.getFullYear();
  }

  function formatSize(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return Math.round(n / 1024) + ' kB';
    return (n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0).replace('.', ',') + ' MB';
  }

  /* Aan wie een antwoord gaat. own: de eigen adressen (die laten we weg bij allen beantwoorden). */
  function replyRecipients(msg, own, all) {
    const mine = new Set((own || []).map((a) => String(a).toLowerCase()));
    const isMine = (a) => mine.has(String(a.address || '').toLowerCase());
    const from = (msg.replyTo && msg.replyTo.length ? msg.replyTo : msg.from) || [];
    /* Een antwoord op een eigen bericht gaat naar de oorspronkelijke ontvangers. */
    const sentByMe = (msg.from || []).some(isMine);
    let to = sentByMe ? (msg.to || []).slice() : from.slice();
    let cc = [];
    if (all) {
      if (!sentByMe) to = to.concat((msg.to || []).filter((a) => !isMine(a)));
      cc = (msg.cc || []).filter((a) => !isMine(a));
    }
    to = dedupeAddresses(to);
    const inTo = new Set(to.map((a) => a.address.toLowerCase()));
    cc = dedupeAddresses(cc).filter((a) => !inTo.has(a.address.toLowerCase()));
    return { to, cc };
  }

  /* De verwijzingen waarmee mailprogramma's een antwoord in het juiste gesprek zetten. */
  function replyHeaders(msg) {
    const id = cleanId(msg.messageId);
    const refs = idList(msg.references);
    if (!refs.length && msg.inReplyTo) refs.push(cleanId(msg.inReplyTo));
    if (id && !refs.includes(id)) refs.push(id);
    return { inReplyTo: id ? '<' + id + '>' : '', references: refs.map((r) => '<' + r + '>') };
  }

  const bodyHtml = (msg) => (msg.html ? msg.html : textToHtml(msg.text || ''));

  function quoteReply(msg) {
    const who = formatAddress((msg.from || [])[0]) || 'de afzender';
    return '<p><br></p><p>Op ' + esc(longDate(msg.date)) + ' schreef ' + esc(who) + ':</p>' +
      '<blockquote style="margin:0 0 0 .8ex;border-left:2px solid #c8c5bb;padding-left:1.2ex">' + bodyHtml(msg) + '</blockquote>';
  }

  function quoteForward(msg) {
    const line = (label, value) => (value ? '<b>' + label + ':</b> ' + esc(value) + '<br>' : '');
    return '<p><br></p><p>---------- Doorgestuurd bericht ----------<br>' +
      line('Van', formatAddresses(msg.from)) + line('Datum', longDate(msg.date)) + line('Onderwerp', msg.subject) +
      line('Aan', formatAddresses(msg.to)) + line('Cc', formatAddresses(msg.cc)) + '</p>' + bodyHtml(msg);
  }

  /* ---------- Mappen ---------- */
  const ROLE_BY_USE = { '\\Inbox': 'inbox', '\\Sent': 'sent', '\\Drafts': 'drafts', '\\Trash': 'trash', '\\Junk': 'junk', '\\Archive': 'archive', '\\All': 'archive', '\\Flagged': 'flagged' };
  const ROLE_NAMES = {
    sent: ['sent', 'sent items', 'sent messages', 'sent mail', 'verzonden', 'verzonden items', 'verzonden berichten', 'gesendet', 'gesendete elemente', 'envoyés'],
    drafts: ['drafts', 'draft', 'concepten', 'concept', 'entwürfe', 'brouillons'],
    trash: ['trash', 'deleted', 'deleted items', 'deleted messages', 'bin', 'prullenbak', 'verwijderde items', 'verwijderd', 'verwijderde berichten', 'papierkorb', 'corbeille'],
    junk: ['junk', 'junk e-mail', 'junk email', 'spam', 'bulk mail', 'ongewenst', 'ongewenste e-mail', 'ongewenste mail', 'reclame'],
    archive: ['archive', 'archives', 'archief', 'all mail', 'alle e-mail', 'archiv'],
  };
  const ROLE_LABEL = { inbox: 'Postvak IN', sent: 'Verzonden', drafts: 'Concepten', trash: 'Prullenbak', junk: 'Ongewenst', archive: 'Archief', flagged: 'Met vlag' };
  const ROLE_ORDER = ['inbox', 'drafts', 'sent', 'archive', 'junk', 'trash', 'flagged'];
  const ROLE_ICON = { inbox: 'inbox', sent: 'send', drafts: 'edit', trash: 'trash', junk: 'filter', archive: 'database', flagged: 'flag' };

  /* Welke rol een map heeft: eerst wat de server zelf zegt (SPECIAL-USE), dan gangbare namen. */
  function folderRole(folder) {
    if (!folder) return '';
    if (String(folder.path || '').toUpperCase() === 'INBOX') return 'inbox';
    if (folder.specialUse && ROLE_BY_USE[folder.specialUse]) return ROLE_BY_USE[folder.specialUse];
    for (const f of folder.flags || []) if (ROLE_BY_USE[f]) return ROLE_BY_USE[f];
    const name = String(folder.name || folder.path || '').toLowerCase();
    for (const role of Object.keys(ROLE_NAMES)) if (ROLE_NAMES[role].includes(name)) return role;
    return '';
  }

  /* Geeft de mappen een rol, een weergavenaam en een diepte, en zet ze in een logische volgorde.
     Van elke rol krijgt maar één map die rol (de server kan er meer melden). */
  function arrangeFolders(list) {
    const taken = new Set();
    const folders = (list || []).map((f) => ({ ...f }));
    /* Mappen die de server zelf aanwijst gaan voor op mappen die alleen zo heten. */
    const byStrength = folders.slice().sort((a, b) => Number(!!b.specialUse) - Number(!!a.specialUse) || String(a.path).length - String(b.path).length);
    for (const f of byStrength) {
      const role = folderRole(f);
      f.role = role && !taken.has(role) ? role : '';
      if (f.role) taken.add(f.role);
    }
    for (const f of folders) {
      f.label = f.role ? ROLE_LABEL[f.role] : f.name || f.path;
      f.icon = f.role ? ROLE_ICON[f.role] : 'folder';
      const delim = f.delimiter || '/';
      f.depth = f.role ? 0 : Math.max(0, String(f.path).split(delim).length - 1);
    }
    const rank = (f) => (f.role ? ROLE_ORDER.indexOf(f.role) : ROLE_ORDER.length);
    const system = folders.filter((f) => f.role).sort((a, b) => rank(a) - rank(b));
    const own = folders.filter((f) => !f.role).sort((a, b) => String(a.path).localeCompare(String(b.path), 'nl', { sensitivity: 'base' }));
    /* Een eigen map waarvan de bovenliggende map niet getoond wordt, krijgt geen inspringing. */
    const paths = new Set(own.map((f) => f.path));
    for (const f of own) {
      const delim = f.delimiter || '/';
      const parts = String(f.path).split(delim);
      let depth = 0;
      for (let i = 1; i < parts.length; i++) if (paths.has(parts.slice(0, i).join(delim))) depth++;
      f.depth = depth;
    }
    return system.concat(own);
  }

  const findRole = (folders, role) => (folders || []).find((f) => f.role === role) || null;

  /* ---------- Zoeken ----------
     "van:jan onderwerp:factuur bijlage" → wat de server moet zoeken. Zonder voorvoegsel: overal. */
  function parseSearch(q) {
    const out = { from: '', to: '', subject: '', text: '', unseen: false, flagged: false };
    const rest = [];
    const re = /(\w+):("([^"]*)"|\S+)|"([^"]*)"|(\S+)/g;
    let m;
    while ((m = re.exec(String(q || '')))) {
      if (m[1]) {
        const key = m[1].toLowerCase();
        const val = m[3] != null ? m[3] : m[2];
        if (key === 'van' || key === 'from') out.from = val;
        else if (key === 'aan' || key === 'to') out.to = val;
        else if (key === 'onderwerp' || key === 'subject') out.subject = val;
        else if (key === 'is' && /^(ongelezen|unread)$/i.test(val)) out.unseen = true;
        else if (key === 'is' && /^(vlag|gemarkeerd|flagged)$/i.test(val)) out.flagged = true;
        else rest.push(m[0]);
      } else rest.push(m[4] != null ? m[4] : m[5]);
    }
    out.text = rest.join(' ').trim();
    return out;
  }

  /* ---------- Bijlagen ---------- */
  const RISKY = ['exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'pif', 'js', 'jse', 'vbs', 'vbe', 'wsf', 'wsh', 'ps1', 'psm1', 'hta', 'lnk', 'jar', 'reg', 'cpl', 'msc', 'dll', 'sys', 'url', 'iso', 'img', 'vhd', 'appx', 'msix', 'docm', 'xlsm', 'pptm', 'sh'];
  const extOf = (name) => {
    const m = /\.([a-z0-9]{1,8})$/i.exec(String(name || '').trim());
    return m ? m[1].toLowerCase() : '';
  };
  const riskyAttachment = (name) => RISKY.includes(extOf(name));

  /* Maakt van een naam uit een e-mail een veilige bestandsnaam. */
  function safeFileName(name, fallback) {
    const base = String(name || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 150);
    /* Namen als CON en NUL zijn op Windows apparaten, geen bestanden. */
    if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(base)) return '_' + base;
    return base || fallback || 'bijlage';
  }

  const api = {
    PROVIDERS, guessProvider, providerByKey, domainOf,
    validAddress, parseAddresses, formatAddress, formatAddresses, displayName, dedupeAddresses, initials, colorFor,
    esc, decodeEntities, htmlToText, textToHtml, snippet, cleanCss,
    baseSubject, replySubject, forwardSubject, groupThreads, cleanId, idList,
    longDate, listDate, formatSize, replyRecipients, replyHeaders, quoteReply, quoteForward,
    folderRole, arrangeFolders, findRole, ROLE_LABEL,
    parseSearch, riskyAttachment, safeFileName, extOf,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PillarMailUtil = api;
})(typeof window !== 'undefined' ? window : globalThis);
