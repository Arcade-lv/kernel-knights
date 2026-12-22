// Kernel Knights server: static files + lobbies over a hand-rolled WebSocket.
// No dependencies. Battles are simulated here from a seed; clients replay the
// same seed with shared/sim.js, so only a few hundred bytes cross the wire.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const KK = require('./shared/sim.js');

const PORT = Number(process.env.PORT) || 3410;
const HOST = process.env.HOST || '127.0.0.1';
const MAX_CLIENTS = 2000;
const MAX_ROOMS = 300;
const SEAT_GRACE_MS = 30000;

// ------------------------------------------------------------ static files
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.gif': 'image/gif', '.ico': 'image/x-icon', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8', '.jpg': 'image/jpeg', '.woff2': 'font/woff2',
};
const files = new Map();
function loadFile(urlPath, filePath) {
  const body = fs.readFileSync(filePath);
  files.set(urlPath, {
    body, type: TYPES[path.extname(filePath)] || 'application/octet-stream',
    etag: '"' + crypto.createHash('md5').update(body).digest('hex').slice(0, 16) + '"',
  });
}
function loadStatic() {
  files.clear();
  const pub = path.join(__dirname, 'public');
  (function walk(dir) {
    for (const name of fs.readdirSync(dir)) {
      const fp = path.join(dir, name);
      if (fs.statSync(fp).isDirectory()) walk(fp);
      else loadFile('/' + path.relative(pub, fp).split(path.sep).join('/'), fp);
    }
  })(pub);
  loadFile('/sim.js', path.join(__dirname, 'shared', 'sim.js'));
  versionAssets();
}
// Cloudflare tells browsers to keep JS/CSS for hours, so tag every local
// src/href in index.html with that file's hash: a deploy changes the URL and
// browsers fetch the new file, while an unchanged file stays cached.
function versionAssets() {
  const idx = files.get('/index.html');
  if (!idx) return;
  const html = idx.body.toString('utf8').replace(/\b(src|href)="([^"#:?]+)"/g, (all, attr, ref) => {
    const f = files.get('/' + ref.replace(/^\.?\//, ''));
    return f && ref !== './' ? `${attr}="${ref}?v=${f.etag.slice(1, 9)}"` : all;
  });
  const body = Buffer.from(html);
  files.set('/index.html', Object.assign({}, idx, {
    body, etag: '"' + crypto.createHash('md5').update(body).digest('hex').slice(0, 16) + '"',
  }));
}
loadStatic();

// ------------------------------------------------------------- leaderboard
// Endless mode bests, one entry per player, kept in data/leaderboard.json.
// The file is re-read when it changes on disk, so tools/leaderboard.js can
// edit it while the server runs.
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const BOARD_FILE = path.join(DATA_DIR, 'leaderboard.json');
const BOARD_KEEP = 100;
const BOARD_SHOW = 10;
let board = [];
let boardMtime = -1;
function loadBoard() {
  let st;
  try { st = fs.statSync(BOARD_FILE); } catch (e) { board = []; boardMtime = 0; return board; }
  if (st.mtimeMs === boardMtime) return board;
  try {
    const list = JSON.parse(fs.readFileSync(BOARD_FILE, 'utf8'));
    board = Array.isArray(list) ? list.filter((e) => e && e.id && e.name && e.wave > 0) : [];
  } catch (e) { console.error('leaderboard.json unreadable, keeping last copy', e.message); }
  boardMtime = st.mtimeMs;
  return board;
}
function sortBoard(list) { return list.sort((a, b) => b.wave - a.wave || a.at - b.at); }
function saveBoard() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = BOARD_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(board, null, 1));
  fs.renameSync(tmp, BOARD_FILE);
  boardMtime = fs.statSync(BOARD_FILE).mtimeMs;
}
const playerId = (tok) => crypto.createHash('sha256').update('kk:' + tok).digest('hex').slice(0, 16);
function topBoard() {
  return sortBoard(loadBoard().slice()).slice(0, BOARD_SHOW).map((e) => ({ name: e.name, wave: e.wave, at: e.at }));
}
function boardFor(c) {
  const list = sortBoard(loadBoard().slice());
  const id = c.token ? playerId(c.token) : null;
  const me = id ? list.findIndex((e) => e.id === id) : -1;
  return { t: 'board', top: topBoard(), me: me >= 0 ? { rank: me + 1, wave: list[me].wave } : null };
}
// Returns { rank, wave, improved } for a checked run.
function recordRun(c, name, cleared) {
  loadBoard();
  const id = playerId(c.token);
  let e = board.find((x) => x.id === id);
  const improved = !e || cleared > e.wave;
  if (!e) { e = { id, name, wave: cleared, at: Date.now() }; board.push(e); }
  else if (improved) { e.wave = cleared; e.at = Date.now(); }
  e.name = name;
  sortBoard(board);
  board.length = Math.min(board.length, BOARD_KEEP);
  saveBoard();
  const rank = board.indexOf(e) + 1;
  return { rank: rank > 0 ? rank : null, wave: e.wave, improved };
}

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, clients: clients.size, rooms: rooms.size }));
  }
  if (url === '/leaderboard.json') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' });
    return res.end(JSON.stringify(topBoard()));
  }
  if (process.env.NODE_ENV !== 'production' && (url === '/' || url === '/index.html')) loadStatic();
  const f = files.get(url === '/' ? '/index.html' : url);
  if (!f || (req.method !== 'GET' && req.method !== 'HEAD')) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    return res.end('Not found');
  }
  if (req.headers['if-none-match'] === f.etag) {
    res.writeHead(304, { ETag: f.etag });
    return res.end();
  }
  res.writeHead(200, { 'Content-Type': f.type, 'Content-Length': f.body.length, ETag: f.etag, 'Cache-Control': 'no-cache' });
  res.end(req.method === 'HEAD' ? undefined : f.body);
});

// --------------------------------------------------------------- websocket
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_FRAME = 64 * 1024; // a long endless run log is the biggest message

class Socket {
  constructor(sock) {
    this.sock = sock;
    this.buf = Buffer.alloc(0);
    this.frags = [];
    this.alive = true;
    this.closed = false;
    this.onmessage = null;
    this.onclose = null;
    sock.setNoDelay(true);
    sock.on('data', (d) => this.read(d));
    sock.on('close', () => this.finish());
    sock.on('error', () => this.finish());
  }
  read(d) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    while (this.buf.length >= 2) {
      const b0 = this.buf[0], b1 = this.buf[1];
      const fin = (b0 & 0x80) !== 0, op = b0 & 0x0f, masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f, off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; len = Number(this.buf.readBigUInt64BE(2)); off = 10; }
      if (!masked || len > MAX_FRAME) return this.close(1009);
      if (this.buf.length < off + 4 + len) return;
      const mask = this.buf.subarray(off, off + 4);
      const data = Buffer.from(this.buf.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      this.buf = this.buf.subarray(off + 4 + len);
      if (op === 0x8) return this.close(1000);
      if (op === 0x9) { this.frame(0xa, data); continue; }
      if (op === 0xa) { this.alive = true; continue; }
      if (op === 0x1 || op === 0x0) {
        this.frags.push(data);
        if (this.frags.reduce((n, b) => n + b.length, 0) > MAX_FRAME) return this.close(1009);
        if (fin) {
          const msg = Buffer.concat(this.frags).toString('utf8');
          this.frags = [];
          this.alive = true;
          if (this.onmessage) this.onmessage(msg);
        }
      }
    }
  }
  frame(op, payload) {
    if (this.closed) return;
    const len = payload.length;
    let head;
    if (len < 126) head = Buffer.from([0x80 | op, len]);
    else if (len < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | op; head[1] = 126; head.writeUInt16BE(len, 2); }
    else { head = Buffer.alloc(10); head[0] = 0x80 | op; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
    this.sock.write(Buffer.concat([head, payload]));
  }
  send(obj) { this.frame(0x1, Buffer.from(JSON.stringify(obj))); }
  ping() { this.frame(0x9, Buffer.alloc(0)); }
  close(code) {
    if (this.closed) return;
    const p = Buffer.alloc(2);
    p.writeUInt16BE(code || 1000, 0);
    this.frame(0x8, p);
    this.sock.end();
    this.finish();
  }
  finish() {
    if (this.closed) return;
    this.closed = true;
    this.sock.destroy();
    if (this.onclose) this.onclose();
  }
}

server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key'];
  if (req.url.split('?')[0] !== '/ws' || !key || clients.size >= MAX_CLIENTS) {
    sock.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    return;
  }
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    'Sec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  onConnect(new Socket(sock));
});

setInterval(() => {
  for (const c of clients) {
    if (!c.ws.alive) { c.ws.finish(); continue; }
    c.ws.alive = false;
    c.ws.ping();
  }
}, 25000);

// ------------------------------------------------------------------- state
const clients = new Set();
const rooms = new Map();
let nextId = 1;

function cleanName(s, fallback, max) {
  const n = String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max || 20);
  return n || fallback;
}
function randomCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c;
  do { c = ''; for (let i = 0; i < 4; i++) c += A[crypto.randomInt(A.length)]; } while (rooms.has(c));
  return c;
}

function onConnect(ws) {
  const c = { id: nextId++, ws, name: 'Knight', token: null, room: null, seat: null, bucket: 20, last: Date.now() };
  clients.add(c);
  ws.onmessage = (raw) => {
    const now = Date.now();
    c.bucket = Math.min(20, c.bucket + ((now - c.last) / 1000) * 10);
    c.last = now;
    if (--c.bucket < 0) return;
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    try { handle(c, m); } catch (e) { console.error('handler error', e); }
  };
  ws.onclose = () => {
    clients.delete(c);
    if (c.room) dropClient(c);
  };
}

function send(c, m) { if (c && !c.ws.closed) c.ws.send(m); }

function handle(c, m) {
  switch (m.t) {
    case 'hello': {
      c.name = cleanName(m.name, 'Knight');
      c.token = typeof m.token === 'string' ? m.token.slice(0, 40) : crypto.randomUUID();
      send(c, { t: 'welcome', id: c.id, token: c.token, name: c.name });
      send(c, boardFor(c));
      // Reclaim a seat after a page reload or dropped connection.
      for (const r of rooms.values()) {
        const seat = r.seats.find((s) => s.token === c.token && !s.client);
        if (seat) { attachSeat(r, seat, c); return; }
      }
      send(c, lobbyList());
      return;
    }
    case 'name': c.name = cleanName(m.name, c.name); return;
    case 'lobbies': send(c, lobbyList()); return;
    case 'board': if (c.token) send(c, boardFor(c)); return;
    case 'run': {
      // An endless run, replayed here before it can reach the leaderboard.
      if (!c.token || !m.run || Date.now() - (c.lastRun || 0) < 2000) return;
      c.lastRun = Date.now();
      const cleared = KK.checkRun(m.run);
      if (cleared < 0) return send(c, { t: 'runResult', ok: false });
      if (cleared === 0) return send(c, { t: 'runResult', ok: true, wave: 0 });
      const before = topBoard();
      const r = recordRun(c, cleanName(m.name, c.name), cleared);
      send(c, Object.assign({ t: 'runResult', ok: true, cleared }, r));
      send(c, boardFor(c));
      if (JSON.stringify(before) !== JSON.stringify(topBoard())) {
        for (const o of clients) if (o !== c && o.token) send(o, boardFor(o));
      }
      return;
    }
    case 'create': {
      if (c.room) leaveRoom(c);
      if (rooms.size >= MAX_ROOMS) return send(c, { t: 'error', key: 'full', msg: 'The keep is full. Try again later.' });
      const max = Math.max(2, Math.min(6, Math.floor(Number(m.max)) || 6));
      const r = {
        code: randomCode(), name: cleanName(m.name, c.name + "'s Keep", 24), isPublic: m.public !== false, maxSeats: max,
        seats: [], spectators: new Set(), state: 'waiting', round: 0, format: null, battle: null, last: null,
        chat: [], created: Date.now(), champions: [],
        settings: { duelTarget: KK.MATCH_WINS, ffaRounds: KK.FFA_ROUNDS },
      };
      rooms.set(r.code, r);
      joinRoom(r, c);
      lobbyChanged();
      return;
    }
    case 'join': {
      const r = rooms.get(String(m.code || '').toUpperCase().trim());
      if (!r) return send(c, { t: 'error', key: 'noKeep', msg: 'No keep with that code. It may have closed.' });
      if (c.room === r) return sendRoom(r);
      if (c.room) leaveRoom(c);
      joinRoom(r, c);
      return;
    }
    case 'leave': if (c.room) leaveRoom(c); send(c, { t: 'left' }); send(c, lobbyList()); return;
    case 'start': {
      const r = c.room;
      if (!r || r.seats[0] !== c.seat || (r.state !== 'waiting' && r.state !== 'over')) return;
      if (r.seats.length < 2) return send(c, { t: 'error', key: 'needTwo', msg: 'You need at least 2 knights to start.' });
      startMatch(r);
      return;
    }
    case 'settings': {
      // Host picks the match length between matches.
      const r = c.room;
      if (!r || r.seats[0] !== c.seat || (r.state !== 'waiting' && r.state !== 'over')) return;
      const dt = Number(m.duelTarget), fr = Number(m.ffaRounds);
      if (KK.DUEL_TARGETS.includes(dt)) r.settings.duelTarget = dt;
      if (KK.FFA_ROUND_OPTIONS.includes(fr)) r.settings.ffaRounds = fr;
      sendRoom(r);
      return;
    }
    case 'chat': {
      const r = c.room;
      const text = String(m.text || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 140);
      if (!r || !text) return;
      const line = { from: c.name, text, seat: c.seat ? r.seats.indexOf(c.seat) : -1, color: c.seat ? c.seat.color : null };
      pushChat(r, line);
      return;
    }
    case 'ready': return onReady(c, m);
    case 'unready': {
      if (c.seat && c.room.state === 'pick') { c.seat.ready = false; sendRoom(c.room); }
      return;
    }
    case 'battleDone': {
      const r = c.room;
      if (r && r.state === 'battle' && c.seat) {
        r.battle.done.add(c.seat);
        maybeFinishBattle(r);
      }
      return;
    }
  }
}

// ------------------------------------------------------------------- rooms
function newSeat(c) {
  return { client: c, token: c.token, name: c.name, color: KK.TEAM_COLORS[0], wins: 0, score: 0, perks: [], offers: [],
    bonus: 0, items: null, ready: false, pendingPerk: null, graceTimer: null };
}
function recolor(r) { r.seats.forEach((s, i) => { s.color = KK.TEAM_COLORS[i % KK.TEAM_COLORS.length]; }); }
function canSeat(r) { return r.seats.length < r.maxSeats && (r.state === 'waiting' || r.state === 'over'); }

function joinRoom(r, c) {
  c.room = r;
  if (canSeat(r)) {
    const seat = newSeat(c);
    r.seats.push(seat);
    c.seat = seat;
    recolor(r);
    sysChat(r, 'entered', { name: c.name });
  } else {
    c.seat = null;
    r.spectators.add(c);
    sysChat(r, r.seats.length >= r.maxSeats ? 'watchFull' : 'watchNext', { name: c.name });
  }
  sendRoom(r);
  if (r.state === 'battle') sendBattle(r, c);
  lobbyChanged();
}

// Spectators take free seats whenever no match is running.
function fillSeats(r) {
  for (const sp of Array.from(r.spectators)) {
    if (!canSeat(r)) break;
    r.spectators.delete(sp);
    const s = newSeat(sp);
    r.seats.push(s);
    sp.seat = s;
    sysChat(r, 'seated', { name: sp.name });
  }
  recolor(r);
}

function attachSeat(r, seat, c) {
  clearTimeout(seat.graceTimer);
  seat.client = c;
  seat.name = c.name;
  c.room = r;
  c.seat = seat;
  sysChat(r, 'reconnected', { name: c.name });
  sendRoom(r);
  if (r.state === 'battle') sendBattle(r, c);
}

// Connection lost: keep the seat warm for a while so a reload doesn't forfeit.
function dropClient(c) {
  const r = c.room;
  if (!c.seat) { r.spectators.delete(c); c.room = null; sendRoom(r); return; }
  const seat = c.seat;
  seat.client = null;
  c.room = null; c.seat = null;
  if (r.state === 'battle') maybeFinishBattle(r);
  else if (r.state === 'pick') maybeStartBattle(r);
  sendRoom(r);
  seat.graceTimer = setTimeout(() => removeSeat(r, seat, 'disconnected'), SEAT_GRACE_MS);
}

function leaveRoom(c) {
  const r = c.room;
  if (c.seat) { clearTimeout(c.seat.graceTimer); removeSeat(r, c.seat, 'left'); }
  else { r.spectators.delete(c); sendRoom(r); }
  c.room = null; c.seat = null;
}

// why: chat notice key, 'left' or 'disconnected'.
function removeSeat(r, seat, why) {
  const i = r.seats.indexOf(seat);
  if (i < 0) return;
  r.seats.splice(i, 1);
  if (seat.client) { seat.client.room = null; seat.client.seat = null; }
  if (!r.seats.length) {
    if (r.battle) clearTimeout(r.battle.timer);
    for (const sp of r.spectators) { sp.room = null; sp.seat = null; send(sp, { t: 'left' }); send(sp, lobbyList()); }
    rooms.delete(r.code);
    lobbyChanged();
    return;
  }
  sysChat(r, why, { name: seat.name });
  const midMatch = r.state === 'pick' || r.state === 'battle';
  if (midMatch && r.seats.length < 2) {
    // Last knight standing by default.
    if (r.battle) clearTimeout(r.battle.timer);
    r.battle = null;
    r.champions = [0];
    r.state = 'over';
    sysChat(r, 'defaultWin', { name: r.seats[0].name });
  } else if (r.state === 'pick') {
    maybeStartBattle(r);
  } else if (r.state === 'battle') {
    maybeFinishBattle(r);
  }
  if (r.state === 'waiting' || r.state === 'over') fillSeats(r);
  sendRoom(r);
  lobbyChanged();
}

function startMatch(r) {
  fillSeats(r);
  const n = r.seats.length;
  r.format = n === 2 ? { kind: 'duel', target: r.settings.duelTarget } : { kind: 'ffa', rounds: r.settings.ffaRounds };
  r.state = 'pick';
  r.round = 1;
  r.last = null;
  r.champions = [];
  for (const s of r.seats) {
    s.wins = 0; s.score = 0; s.perks = []; s.offers = []; s.bonus = 0; s.ready = false; s.pendingPerk = null;
  }
  recolor(r);
  if (r.format.kind === 'duel') sysChat(r, 'duelStart', { n: r.format.target });
  else sysChat(r, 'ffaStart', { k: n, r: r.format.rounds });
  sendRoom(r);
  lobbyChanged();
}

function onReady(c, m) {
  const r = c.room, s = c.seat;
  if (!r || !s || r.state !== 'pick') return;
  const items = KK.sanitizeLoadout(m.items);
  let perk = null;
  if (s.offers.length) {
    if (!s.offers.includes(m.perk)) return send(c, { t: 'error', key: 'pickBlessing', msg: 'Pick a blessing first.' });
    perk = m.perk;
  }
  const budget = KK.duelBudget(r.round) + s.bonus + KK.perkBudget(perk ? s.perks.concat([perk]) : s.perks);
  if (KK.loadoutCost(items) > budget) return send(c, { t: 'error', key: 'noGold', msg: 'Not enough gold for that loadout.' });
  s.items = items;
  s.pendingPerk = perk;
  s.ready = true;
  if (!maybeStartBattle(r)) sendRoom(r);
}

// Disconnected knights don't hold up the round; they fight with their last gear.
function maybeStartBattle(r) {
  if (r.state !== 'pick' || r.seats.length < 2) return false;
  if (!r.seats.every((s) => s.ready || !s.client)) return false;
  startBattle(r);
  return true;
}

function startBattle(r) {
  const seats = r.seats.slice();
  for (const s of seats) {
    if (s.pendingPerk) s.perks.push(s.pendingPerk);
    s.pendingPerk = null;
    s.offers = [];
    if (!s.items) s.items = Object.assign({}, KK.DEFAULT_LOADOUT);
  }
  const teams = seats.map((s) => [{ type: 'hero', name: s.name, color: s.color, items: s.items, perks: s.perks }]);
  const cfg = { seed: crypto.randomInt(1, 2 ** 31 - 1), teams };
  const result = KK.simulate(cfg);
  r.state = 'battle';
  r.battle = { cfg, result, seats, done: new Set(), timer: null };
  // Clients may watch at 1x; give them the full fight plus the end banner before moving on.
  r.battle.timer = setTimeout(() => finishBattle(r), (result.ticks / KK.TPS) * 1000 + 12000);
  sendRoom(r);
  for (const c of roomClients(r)) sendBattle(r, c);
  lobbyChanged();
}

function sendBattle(r, c) {
  const b = r.battle;
  send(c, { t: 'battle', round: r.round, cfg: b.cfg, winner: b.result.winner, placing: b.result.placing,
    you: c.seat ? b.seats.indexOf(c.seat) : -1 });
}

function maybeFinishBattle(r) {
  if (r.state !== 'battle' || !r.battle) return;
  if (r.seats.every((s) => !s.client || r.battle.done.has(s))) finishBattle(r);
}

function finishBattle(r) {
  if (!r.battle || r.state !== 'battle') return;
  const b = r.battle;
  clearTimeout(b.timer);
  r.battle = null;
  const res = b.result;
  const results = b.seats.map((s, team) => ({
    name: s.name, color: s.color, items: s.items, place: res.placing.indexOf(team) + 1,
    points: r.format.kind === 'ffa' ? KK.placePoints(res.placing, team) : team === res.winner ? 1 : 0,
  }));
  b.seats.forEach((s, team) => {
    if (r.seats.indexOf(s) < 0) return; // left mid-battle
    if (team === res.winner) s.wins++;
    else if (res.winner >= 0) s.bonus += r.format.kind === 'duel' ? 3 : 2; // catch-up gold
    s.score += results[team].points;
  });
  r.last = { round: r.round, winner: res.winner >= 0 ? b.seats[res.winner].name : null, results };

  let over = false;
  if (r.format.kind === 'duel') over = r.seats.some((s) => s.wins >= r.format.target);
  else over = r.round >= r.format.rounds;
  if (over) {
    // Most points wins; round wins break ties.
    const rank = (s) => s.score * 100 + s.wins;
    const top = Math.max(...r.seats.map(rank));
    r.champions = r.seats.map((s, i) => (rank(s) === top ? i : -1)).filter((i) => i >= 0);
    r.state = 'over';
    sysChat(r, r.champions.length > 1 ? 'champs' : 'champ', { names: r.champions.map((i) => r.seats[i].name) });
    fillSeats(r);
  } else {
    r.state = 'pick';
    r.round++;
    for (const s of r.seats) {
      s.ready = false;
      s.offers = KK.rollPerks(Math.random, 3);
    }
  }
  sendRoom(r);
  lobbyChanged();
}

function roomClients(r) {
  const out = [];
  for (const s of r.seats) if (s.client) out.push(s.client);
  for (const sp of r.spectators) out.push(sp);
  return out;
}
function pushChat(r, line) {
  r.chat.push(line);
  if (r.chat.length > 40) r.chat.shift();
  for (const c of roomClients(r)) send(c, { t: 'chat', line });
}
// Notices go out as a key + values; each browser words them in its own language.
function sysChat(r, key, params) { pushChat(r, { from: '', key, params, seat: -2 }); }

function sendRoom(r) {
  const base = {
    code: r.code, name: r.name, isPublic: r.isPublic, state: r.state, round: r.round, maxSeats: r.maxSeats,
    format: r.format, settings: r.settings, last: r.last, champions: r.champions, spectators: r.spectators.size,
    seats: r.seats.map((s) => ({ name: s.name, color: s.color, wins: s.wins, score: s.score, perks: s.perks, ready: s.ready,
      online: !!s.client })),
  };
  for (const c of roomClients(r)) {
    const view = Object.assign({}, base, { you: c.seat ? r.seats.indexOf(c.seat) : -1, chat: r.chat });
    if (c.seat) {
      view.budget = KK.duelBudget(r.round) + c.seat.bonus + KK.perkBudget(c.seat.perks);
      view.offers = c.seat.offers;
      view.items = c.seat.items;
    }
    send(c, { t: 'room', room: view });
  }
}

// --------------------------------------------------------------- lobby list
let lobbyTimer = null;
function lobbyList() {
  const list = [];
  for (const r of rooms.values()) {
    if (!r.isPublic) continue;
    list.push({ code: r.code, name: r.name, players: r.seats.map((s) => s.name), max: r.maxSeats, state: r.state,
      spectators: r.spectators.size });
  }
  // Keeps you can still sit down in come first.
  const open = (x) => (x.state === 'waiting' || x.state === 'over') && x.players.length < x.max;
  list.sort((a, b) => Number(open(b)) - Number(open(a)) || b.players.length - a.players.length);
  return { t: 'lobbies', rooms: list.slice(0, 50), online: clients.size };
}
function lobbyChanged() {
  if (lobbyTimer) return;
  lobbyTimer = setTimeout(() => {
    lobbyTimer = null;
    const m = lobbyList();
    for (const c of clients) if (!c.room && c.token) send(c, m);
  }, 300);
}

// Drop rooms whose players never came back.
setInterval(() => {
  for (const r of rooms.values()) {
    if (!r.seats.some((s) => s.client) && !r.spectators.size && Date.now() - r.created > 60000) {
      for (const s of r.seats) clearTimeout(s.graceTimer);
      if (r.battle) clearTimeout(r.battle.timer);
      rooms.delete(r.code);
      lobbyChanged();
    }
  }
}, 60000);

server.listen(PORT, HOST, () => console.log(`Kernel Knights on http://${HOST}:${PORT}`));
