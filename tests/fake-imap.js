/* Een kleine IMAP-nepserver voor de tests van Pillar Mail. Draait in het testproces, zonder TLS,
   en kent genoeg van het protocol voor wat de app (via imapflow) gebruikt: LOGIN, LIST, STATUS,
   SELECT, FETCH, STORE, COPY, MOVE, EXPUNGE, APPEND, SEARCH, CREATE, RENAME, DELETE, IDLE, NOOP
   en LOGOUT. Berichten staan in het geheugen; de test kan er zelf bij (server.box('INBOX')). */
'use strict';
const net = require('node:net');

const CRLF = '\r\n';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ---------- MIME, net genoeg voor ENVELOPE en BODYSTRUCTURE ---------- */
function splitHeader(raw) {
  let i = raw.indexOf('\r\n\r\n');
  let gap = 4;
  if (i < 0) {
    i = raw.indexOf('\n\n');
    gap = 2;
  }
  if (i < 0) return { head: raw, body: Buffer.alloc(0) };
  return { head: raw.subarray(0, i + gap / 2), body: raw.subarray(i + gap) };
}

function parseHeaders(head) {
  const out = {};
  const lines = head.toString('latin1').replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/);
  for (const line of lines) {
    const m = /^([^:\s]+):\s*(.*)$/.exec(line);
    if (m && !(m[1].toLowerCase() in out)) out[m[1].toLowerCase()] = m[2].trim();
  }
  return out;
}

function parseParams(value) {
  const parts = String(value || '').split(';');
  const main = parts.shift().trim().toLowerCase();
  const params = {};
  for (const p of parts) {
    const m = /^\s*([^=\s]+)\s*=\s*("((?:[^"\\]|\\.)*)"|[^;]*)\s*$/.exec(p);
    if (m) params[m[1].toLowerCase()] = m[3] != null ? m[3].replace(/\\(.)/g, '$1') : m[2].trim();
  }
  return { main, params };
}

/* Bouwt de boom van delen van een bericht. */
function parseMime(raw) {
  const { head, body } = splitHeader(raw);
  const headers = parseHeaders(head);
  const ct = parseParams(headers['content-type'] || 'text/plain');
  const node = { raw, head, body, headers, type: ct.main || 'text/plain', params: ct.params, children: [] };
  if (node.type.startsWith('multipart/') && ct.params.boundary) {
    const text = body.toString('latin1');
    const marker = '--' + ct.params.boundary;
    let pos = text.indexOf(marker);
    while (pos >= 0) {
      const lineEnd = text.indexOf('\n', pos);
      if (text.startsWith(marker + '--', pos) || lineEnd < 0) break;
      let next = text.indexOf('\n' + marker, lineEnd);
      if (next < 0) next = text.length;
      let end = next;
      if (text[end - 1] === '\r') end--;
      node.children.push(parseMime(body.subarray(lineEnd + 1, end)));
      pos = next < text.length ? next + 1 : -1;
    }
  }
  return node;
}

/* Zoekt een deel op nummer ("1", "1.2"); een bericht zonder delen is zelf deel 1. */
function findPart(root, id) {
  let node = root;
  for (const n of String(id).split('.').map(Number)) {
    if (!node.children.length) {
      if (n !== 1) return null;
      continue;
    }
    node = node.children[n - 1];
    if (!node) return null;
  }
  return node;
}

/* ---------- Uitvoer ---------- */
const quoted = (s) => '"' + String(s).replace(/(["\\])/g, '\\$1') + '"';
/* Een tekst als IMAP-string: tussen aanhalingstekens als dat kan, anders als literal. */
function str(s) {
  if (s == null) return ['NIL'];
  const text = String(s);
  if (/^[\x20-\x7e]*$/.test(text) && text.length < 500) return [quoted(text)];
  const buf = Buffer.from(text, 'latin1');
  return ['{' + buf.length + '}' + CRLF, buf];
}
const flat = (parts) => Buffer.concat(parts.flat(Infinity).map((p) => (Buffer.isBuffer(p) ? p : Buffer.from(p, 'latin1'))));

function addressList(value) {
  if (!value) return ['NIL'];
  const out = [];
  const re = /(?:"((?:[^"\\]|\\.)*)"|([^<,]*?))\s*<([^<>@\s]+)@([^<>\s]+)>|([^\s,<>@]+)@([^\s,<>]+)/g;
  let m;
  while ((m = re.exec(value))) {
    const name = m[1] != null ? m[1].replace(/\\(.)/g, '$1') : (m[2] || '').trim();
    const local = m[3] || m[5];
    const host = m[4] || m[6];
    out.push(['(', str(name || null), ' NIL ', str(local), ' ', str(host), ')']);
  }
  return out.length ? ['(', out, ')'] : ['NIL'];
}

function envelope(h) {
  const from = addressList(h.from);
  return ['(', str(h.date || null), ' ', str(h.subject || null), ' ', from, ' ', h.sender ? addressList(h.sender) : from, ' ',
    h['reply-to'] ? addressList(h['reply-to']) : from, ' ', addressList(h.to), ' ', addressList(h.cc), ' ', addressList(h.bcc), ' ',
    str(h['in-reply-to'] || null), ' ', str(h['message-id'] || null), ')'];
}

function paramList(params) {
  const keys = Object.keys(params || {});
  if (!keys.length) return ['NIL'];
  return ['(', keys.map((k, i) => [i ? ' ' : '', quoted(k), ' ', str(params[k])]), ')'];
}

function bodyStructure(node) {
  if (node.children.length) {
    return ['(', node.children.map(bodyStructure), ' ', quoted(node.type.split('/')[1] || 'mixed'), ' ', paramList(node.params), ' NIL NIL NIL)'];
  }
  const [type, subtype] = node.type.split('/');
  const disp = node.headers['content-disposition'] ? parseParams(node.headers['content-disposition']) : null;
  const out = ['(', quoted(type), ' ', quoted(subtype || 'plain'), ' ', paramList(node.params), ' ', str(node.headers['content-id'] || null), ' NIL ',
    quoted(node.headers['content-transfer-encoding'] || '7bit'), ' ', String(node.body.length)];
  if (type === 'text') out.push(' ', String(node.body.toString('latin1').split('\n').length));
  out.push(' NIL ', disp ? ['(', quoted(disp.main), ' ', paramList(disp.params), ')'] : 'NIL', ' NIL NIL)');
  return out;
}

function internalDate(d) {
  const p = (n) => String(n).padStart(2, '0');
  return '"' + p(d.getUTCDate()) + '-' + MONTHS[d.getUTCMonth()] + '-' + d.getUTCFullYear() + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds()) + ' +0000"';
}

/* ---------- Invoer ontleden ---------- */
/* Maakt van een opdrachtregel (stukken tekst en literals) een lijst van woorden en geneste lijsten. */
function tokenize(parts) {
  const root = [];
  const stack = [root];
  const top = () => stack[stack.length - 1];
  for (const part of parts) {
    if (Buffer.isBuffer(part)) {
      top().push({ literal: part });
      continue;
    }
    let i = 0;
    while (i < part.length) {
      const ch = part[i];
      if (ch === ' ') i++;
      else if (ch === '(') {
        const list = [];
        top().push(list);
        stack.push(list);
        i++;
      } else if (ch === ')') {
        if (stack.length > 1) stack.pop();
        i++;
      } else if (ch === '"') {
        let s = '';
        i++;
        while (i < part.length && part[i] !== '"') {
          if (part[i] === '\\') i++;
          s += part[i++];
        }
        i++;
        top().push({ quoted: s });
      } else {
        let s = '';
        let depth = 0;
        while (i < part.length) {
          const c = part[i];
          if (c === '[') depth++;
          else if (c === ']') depth--;
          else if (!depth && (c === ' ' || c === '(' || c === ')')) break;
          s += c;
          i++;
        }
        top().push(s);
      }
    }
  }
  return root;
}
const text = (t) => (t == null ? '' : typeof t === 'string' ? t : t.quoted != null ? t.quoted : t.literal ? t.literal.toString('utf8') : '');

/* "1:3,5,7:*" → of een nummer erbij hoort; max is de waarde van *. */
function inSet(set, n, max) {
  return String(set).split(',').some((r) => {
    const [a, b] = r.split(':').map((x) => (x === '*' ? max : Number(x)));
    if (b === undefined) return n === a;
    return n >= Math.min(a, b) && n <= Math.max(a, b);
  });
}

/* ---------- De server ---------- */
class FakeImap {
  constructor(opts) {
    this.user = (opts && opts.user) || 'test@example.org';
    this.pass = (opts && opts.pass) || 'geheim';
    this.boxes = new Map();
    this.sessions = new Set();
    this.log = [];
    this.validity = 1000;
    for (const [name, use] of [['INBOX', ''], ['Drafts', '\\Drafts'], ['Sent', '\\Sent'], ['Trash', '\\Trash'], ['Junk', '\\Junk'], ['Archive', '\\Archive']]) this.addBox(name, use);
    this.server = net.createServer((socket) => this.accept(socket));
  }

  listen() {
    return new Promise((resolve) => this.server.listen(0, '127.0.0.1', () => {
      this.port = this.server.address().port;
      resolve(this.port);
    }));
  }

  close() {
    for (const s of this.sessions) s.socket.destroy();
    return new Promise((resolve) => this.server.close(resolve));
  }

  /* Verbreekt alle verbindingen, alsof het netwerk wegvalt. */
  dropAll() {
    for (const s of this.sessions) s.socket.destroy();
  }

  addBox(name, use) {
    const box = { name, use: use || '', uidValidity: ++this.validity, uidNext: 1, messages: [] };
    this.boxes.set(name, box);
    return box;
  }

  box(name) {
    return this.boxes.get(name);
  }

  /* Zet een bericht in een map; verbindingen die de map open hebben krijgen dat te horen. */
  add(name, raw, flags, date) {
    const box = this.boxes.get(name);
    const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw).replace(/\r?\n/g, '\r\n'), 'utf8');
    const msg = { uid: box.uidNext++, flags: new Set(flags || []), raw: buf, date: date || new Date(), mime: null };
    box.messages.push(msg);
    for (const s of this.sessions) if (s.selected === box) s.send('* ' + box.messages.length + ' EXISTS');
    return msg;
  }

  accept(socket) {
    const session = {
      socket, authed: false, selected: null, buf: Buffer.alloc(0), parts: [], need: 0, idleTag: null,
      send: (line) => {
        if (!socket.destroyed) socket.write(Buffer.isBuffer(line) ? Buffer.concat([line, Buffer.from(CRLF)]) : line + CRLF);
      },
    };
    this.sessions.add(session);
    socket.on('error', () => {});
    socket.on('close', () => this.sessions.delete(session));
    socket.on('data', (chunk) => {
      session.buf = Buffer.concat([session.buf, chunk]);
      this.pump(session);
    });
    session.send('* OK [CAPABILITY IMAP4rev1 UIDPLUS MOVE IDLE SPECIAL-USE] Pillar-nepserver klaar');
  }

  /* Leest regels en literals uit de buffer tot er een hele opdracht is. */
  pump(s) {
    for (;;) {
      if (s.need) {
        if (s.buf.length < s.need) return;
        s.parts.push(Buffer.from(s.buf.subarray(0, s.need)));
        s.buf = s.buf.subarray(s.need);
        s.need = 0;
        continue;
      }
      const nl = s.buf.indexOf('\r\n');
      if (nl < 0) return;
      const line = s.buf.subarray(0, nl).toString('utf8');
      s.buf = s.buf.subarray(nl + 2);
      const lit = /\{(\d+)(\+?)\}$/.exec(line);
      if (lit) {
        s.parts.push(line.slice(0, lit.index));
        s.need = Number(lit[1]);
        if (!lit[2]) s.send('+ Ga door');
        if (!s.need) s.parts.push(Buffer.alloc(0));
        continue;
      }
      s.parts.push(line);
      const parts = s.parts;
      s.parts = [];
      try {
        this.command(s, parts);
      } catch (e) {
        const tag = String(parts[0]).split(' ')[0] || '*';
        s.send(tag + ' BAD Interne fout van de nepserver: ' + e.message);
      }
    }
  }

  command(s, parts) {
    if (s.idleTag) {
      if (/^DONE$/i.test(String(parts[0]).trim())) {
        s.send(s.idleTag + ' OK IDLE beëindigd');
        s.idleTag = null;
      }
      return;
    }
    const tokens = tokenize(parts);
    const tag = text(tokens.shift());
    let name = text(tokens.shift()).toUpperCase();
    let uid = false;
    if (name === 'UID') {
      uid = true;
      name = text(tokens.shift()).toUpperCase();
    }
    this.log.push((uid ? 'UID ' : '') + name);
    const ok = (msg) => s.send(tag + ' OK ' + (msg || name + ' voltooid'));
    const no = (msg) => s.send(tag + ' NO ' + msg);

    if (name === 'CAPABILITY') {
      s.send('* CAPABILITY IMAP4rev1 UIDPLUS MOVE IDLE SPECIAL-USE');
      return ok();
    }
    if (name === 'NOOP') return ok();
    if (name === 'LOGOUT') {
      s.send('* BYE Tot ziens');
      ok();
      return s.socket.end();
    }
    if (name === 'LOGIN') {
      if (text(tokens[0]) === this.user && text(tokens[1]) === this.pass) {
        s.authed = true;
        return ok('LOGIN voltooid');
      }
      return no('[AUTHENTICATIONFAILED] Invalid credentials');
    }
    if (!s.authed) return s.send(tag + ' BAD Eerst aanmelden');

    if (name === 'LIST' || name === 'LSUB') {
      const pattern = text(tokens[1]);
      if (pattern === '') {
        s.send('* ' + name + ' (\\Noselect) "/" ""');
        return ok();
      }
      const re = new RegExp('^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/%/g, '[^/]*') + '$');
      for (const box of this.boxes.values()) {
        if (!re.test(box.name)) continue;
        const kids = [...this.boxes.keys()].some((k) => k.startsWith(box.name + '/'));
        s.send('* ' + name + ' (' + [kids ? '\\HasChildren' : '\\HasNoChildren', name === 'LIST' ? box.use : ''].filter(Boolean).join(' ') + ') "/" ' + quoted(box.name));
      }
      return ok();
    }
    if (name === 'STATUS') {
      const box = this.boxes.get(text(tokens[0]));
      if (!box) return no('Map bestaat niet');
      const items = (tokens[1] || []).map((t) => text(t).toUpperCase());
      const val = {
        MESSAGES: box.messages.length, RECENT: 0, UIDNEXT: box.uidNext, UIDVALIDITY: box.uidValidity,
        UNSEEN: box.messages.filter((m) => !m.flags.has('\\Seen')).length,
      };
      s.send('* STATUS ' + quoted(box.name) + ' (' + items.filter((i) => i in val).map((i) => i + ' ' + val[i]).join(' ') + ')');
      return ok();
    }
    if (name === 'SELECT' || name === 'EXAMINE') {
      const box = this.boxes.get(text(tokens[0]));
      if (!box) {
        s.selected = null;
        return no('[NONEXISTENT] Map bestaat niet');
      }
      s.selected = box;
      s.send('* ' + box.messages.length + ' EXISTS');
      s.send('* 0 RECENT');
      s.send('* FLAGS (\\Answered \\Flagged \\Deleted \\Seen \\Draft)');
      s.send('* OK [PERMANENTFLAGS (\\Answered \\Flagged \\Deleted \\Seen \\Draft \\*)] Vlaggen toegestaan');
      s.send('* OK [UIDVALIDITY ' + box.uidValidity + '] UID’s geldig');
      s.send('* OK [UIDNEXT ' + box.uidNext + '] Volgende UID');
      return ok('[READ-WRITE] ' + name + ' voltooid');
    }
    if (name === 'CREATE') {
      const path = text(tokens[0]);
      if (this.boxes.has(path)) return no('[ALREADYEXISTS] Map bestaat al');
      this.addBox(path);
      return ok();
    }
    if (name === 'DELETE') {
      const path = text(tokens[0]);
      if (!this.boxes.has(path) || path === 'INBOX') return no('Kan deze map niet verwijderen');
      this.boxes.delete(path);
      return ok();
    }
    if (name === 'RENAME') {
      const from = text(tokens[0]);
      const to = text(tokens[1]);
      const box = this.boxes.get(from);
      if (!box || this.boxes.has(to)) return no('Kan deze map niet hernoemen');
      this.boxes.delete(from);
      box.name = to;
      this.boxes.set(to, box);
      return ok();
    }
    if (name === 'SUBSCRIBE' || name === 'UNSUBSCRIBE') return ok();
    if (name === 'APPEND') {
      const box = this.boxes.get(text(tokens[0]));
      if (!box) return no('[TRYCREATE] Map bestaat niet');
      const lit = tokens.find((t) => t && t.literal);
      const flags = Array.isArray(tokens[1]) ? tokens[1].map(text) : [];
      if (!lit) return s.send(tag + ' BAD Geen bericht');
      const msg = this.add(box.name, lit.literal, flags);
      return ok('[APPENDUID ' + box.uidValidity + ' ' + msg.uid + '] APPEND voltooid');
    }
    if (name === 'IDLE') {
      s.idleTag = tag;
      return s.send('+ idling');
    }

    const box = s.selected;
    if (name === 'CLOSE' || name === 'UNSELECT') {
      s.selected = null;
      return ok();
    }
    if (!box) return s.send(tag + ' BAD Geen map geopend');

    const maxSeq = box.messages.length;
    const maxUid = box.messages.length ? box.messages[box.messages.length - 1].uid : 0;
    /* De berichten die bij een reeks horen, als [bericht, volgnummer]. */
    const pick = (set) => box.messages.map((m, i) => [m, i + 1]).filter(([m, seq]) => (uid ? inSet(set, m.uid, maxUid) : inSet(set, seq, maxSeq)));
    const expunge = (victims) => {
      for (let i = box.messages.length - 1; i >= 0; i--) {
        if (!victims.has(box.messages[i])) continue;
        box.messages.splice(i, 1);
        for (const other of this.sessions) if (other.selected === box) other.send('* ' + (i + 1) + ' EXPUNGE');
      }
    };

    if (name === 'FETCH') {
      const set = text(tokens[0]);
      let items = Array.isArray(tokens[1]) ? tokens[1] : [tokens[1]];
      /* Een onderdeel als BODY.PEEK[HEADER.FIELDS (X)] is door de haakjes in stukken geknipt: plak het weer aan elkaar. */
      const joined = [];
      for (let i = 0; i < items.length; i++) {
        let it = items[i];
        if (typeof it === 'string' && /\[[^\]]*$/.test(it) && Array.isArray(items[i + 1])) {
          it = it + ' (' + items[i + 1].map(text).join(' ') + ')' + (typeof items[i + 2] === 'string' ? items[i + 2] : '');
          i += 2;
        }
        joined.push(it);
      }
      items = joined.map((t) => text(t));
      for (const [m, seq] of pick(set)) {
        const out = [];
        const add = (...p) => out.push(out.length ? ' ' : '', ...p);
        let wantsUid = uid;
        for (const raw of items) {
          const item = raw.toUpperCase();
          if (!m.mime) m.mime = parseMime(m.raw);
          if (item === 'UID') wantsUid = true;
          else if (item === 'FLAGS') add('FLAGS (' + [...m.flags].join(' ') + ')');
          else if (item === 'ENVELOPE') add('ENVELOPE ', envelope(m.mime.headers));
          else if (item === 'BODYSTRUCTURE' || item === 'BODY') add(item + ' ', bodyStructure(m.mime));
          else if (item === 'RFC822.SIZE') add('RFC822.SIZE ' + m.raw.length);
          else if (item === 'INTERNALDATE') add('INTERNALDATE ' + internalDate(m.date));
          else {
            const b = /^BODY(\.PEEK)?\[(.*?)\](?:<(\d+)(?:\.(\d+))?>)?$/i.exec(raw);
            if (!b) continue;
            const section = b[2];
            let data;
            const fields = /^HEADER\.FIELDS \((.*)\)$/i.exec(section);
            if (section === '') data = m.raw;
            else if (/^HEADER$/i.test(section)) data = Buffer.concat([m.mime.head, Buffer.from(CRLF)]);
            else if (/^TEXT$/i.test(section)) data = m.mime.body;
            else if (fields) {
              const want = fields[1].toLowerCase().split(/\s+/);
              const lines = m.mime.head.toString('latin1').split(/\r?\n(?![ \t])/).filter((l) => want.includes(l.split(':')[0].toLowerCase()));
              data = Buffer.from(lines.map((l) => l + CRLF).join('') + CRLF, 'latin1');
            } else {
              const part = findPart(m.mime, section.replace(/\.MIME$/i, ''));
              data = part ? part.body : Buffer.alloc(0);
            }
            let label = 'BODY[' + section + ']';
            if (b[3] != null) {
              const start = Number(b[3]);
              data = data.subarray(start, b[4] != null ? start + Number(b[4]) : undefined);
              label += '<' + start + '>';
            }
            add(label + ' {' + data.length + '}' + CRLF, data);
            if (!b[1]) m.flags.add('\\Seen');
          }
        }
        if (wantsUid) out.unshift('UID ' + m.uid, out.length ? ' ' : '');
        s.send(flat(['* ' + seq + ' FETCH (', out, ')']));
      }
      return ok();
    }
    if (name === 'STORE') {
      const set = text(tokens[0]);
      const mode = text(tokens[1]).toUpperCase();
      const flags = (Array.isArray(tokens[2]) ? tokens[2] : tokens.slice(2)).map(text);
      for (const [m, seq] of pick(set)) {
        if (mode.startsWith('+')) flags.forEach((f) => m.flags.add(f));
        else if (mode.startsWith('-')) flags.forEach((f) => m.flags.delete(f));
        else m.flags = new Set(flags);
        if (!mode.includes('.SILENT')) s.send('* ' + seq + ' FETCH (UID ' + m.uid + ' FLAGS (' + [...m.flags].join(' ') + '))');
      }
      return ok();
    }
    if (name === 'COPY' || name === 'MOVE') {
      const target = this.boxes.get(text(tokens[1]));
      if (!target) return no('[TRYCREATE] Doelmap bestaat niet');
      const chosen = pick(text(tokens[0]));
      const src = [];
      const dst = [];
      for (const [m] of chosen) {
        const copy = { uid: target.uidNext++, flags: new Set(m.flags), raw: m.raw, date: m.date, mime: m.mime };
        target.messages.push(copy);
        src.push(m.uid);
        dst.push(copy.uid);
      }
      if (chosen.length) s.send('* OK [COPYUID ' + target.uidValidity + ' ' + src.join(',') + ' ' + dst.join(',') + '] Gekopieerd');
      if (name === 'MOVE') expunge(new Set(chosen.map(([m]) => m)));
      for (const other of this.sessions) if (other.selected === target && chosen.length) other.send('* ' + target.messages.length + ' EXISTS');
      return ok();
    }
    if (name === 'EXPUNGE') {
      const set = uid && tokens[0] ? text(tokens[0]) : null;
      expunge(new Set(box.messages.filter((m) => m.flags.has('\\Deleted') && (!set || inSet(set, m.uid, maxUid)))));
      return ok();
    }
    if (name === 'SEARCH') {
      const lower = (m) => m.raw.toString('utf8').toLowerCase();
      const header = (m, key) => {
        if (!m.mime) m.mime = parseMime(m.raw);
        return String(m.mime.headers[key] || '').toLowerCase();
      };
      /* Leest één zoekvoorwaarde en geeft een functie (bericht, volgnummer) → waar/onwaar. */
      const read = (list) => {
        const t = list.shift();
        if (Array.isArray(t)) {
          const all = [];
          const copy = t.slice();
          while (copy.length) all.push(read(copy));
          return (m, seq) => all.every((f) => f(m, seq));
        }
        const key = text(t).toUpperCase();
        const arg = () => text(list.shift()).toLowerCase();
        if (key === 'ALL') return () => true;
        if (key === 'CHARSET') {
          list.shift();
          return () => true;
        }
        if (key === 'UNSEEN') return (m) => !m.flags.has('\\Seen');
        if (key === 'SEEN') return (m) => m.flags.has('\\Seen');
        if (key === 'FLAGGED') return (m) => m.flags.has('\\Flagged');
        if (key === 'UNFLAGGED') return (m) => !m.flags.has('\\Flagged');
        if (key === 'DELETED') return (m) => m.flags.has('\\Deleted');
        if (key === 'UNDELETED') return (m) => !m.flags.has('\\Deleted');
        if (key === 'FROM' || key === 'TO' || key === 'CC' || key === 'SUBJECT') {
          const v = arg();
          return (m) => header(m, key.toLowerCase()).includes(v);
        }
        if (key === 'BODY' || key === 'TEXT') {
          const v = arg();
          return (m) => lower(m).includes(v);
        }
        if (key === 'OR') {
          const a = read(list);
          const b = read(list);
          return (m, seq) => a(m, seq) || b(m, seq);
        }
        if (key === 'NOT') {
          const a = read(list);
          return (m, seq) => !a(m, seq);
        }
        if (key === 'UID') {
          const set = text(list.shift());
          return (m) => inSet(set, m.uid, maxUid);
        }
        if (/^[\d:*,]+$/.test(key)) return (m, seq) => inSet(key, seq, maxSeq);
        throw new Error('onbekende zoekterm ' + key);
      };
      const tests = [];
      const list = tokens.slice();
      while (list.length) tests.push(read(list));
      const hits = box.messages.map((m, i) => [m, i + 1]).filter(([m, seq]) => tests.every((f) => f(m, seq))).map(([m, seq]) => (uid ? m.uid : seq));
      s.send('* SEARCH' + (hits.length ? ' ' + hits.join(' ') : ''));
      return ok();
    }
    return s.send(tag + ' BAD Onbekende opdracht ' + name);
  }
}

module.exports = { FakeImap };
