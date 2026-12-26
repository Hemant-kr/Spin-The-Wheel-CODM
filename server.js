// CODM Wheel of Fortune server. Needs only Node.js 18 or newer: no npm packages.
// Start with:  node server.js
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const readWeapons = require('./xlsx-read.js'), MODES = require('./modes.js');

const PORT = process.env.PORT || 3000;
const SPIN_MS = 5500;             // how long a spin lasts
const MAX_PLAYERS = 40;
const IDLE_HOURS = 12;            // a session is forgotten after this long without anyone in it
const SAVE = path.join(os.tmpdir(), 'codm-wheel-sessions.json'); // lets sessions survive a restart
const PAGES = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/text.js': ['text.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'],
  '/weapons.xlsx': ['weapons.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'] };

const rooms = new Map(), live = new Map();  // live: things that are never saved (open requests, timers)
const rnd = n => crypto.randomInt(n), token = () => crypto.randomBytes(18).toString('base64url');
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1);[a[i], a[j]] = [a[j], a[i]]; } return a; };
class Oops extends Error { constructor(code, status = 400) { super(code); this.status = status; } }
const cleanName = s => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);

/* ---- sessions ---- */
const liveOf = r => { let l = live.get(r.code); if (!l) live.set(r.code, l = { waiting: new Set(), seen: new Map(), spin: null, online: '' }); return l; };
let saving;
function save() { clearTimeout(saving); saving = setTimeout(() => fs.writeFile(SAVE, JSON.stringify([...rooms.values()]), { mode: 0o600 }, () => {}), 800); }
function bump(r) { r.v++; r.touched = Date.now(); save(); const l = liveOf(r), w = [...l.waiting]; l.waiting.clear(); w.forEach(f => f()); }
try { for (const r of JSON.parse(fs.readFileSync(SAVE, 'utf8'))) if (Date.now() - r.touched < IDLE_HOURS * 36e5) { r.v += 1000; if (!MODES.some(m => m.id === r.mode)) { r.mode = MODES[0].id; r.step = 0; } rooms.set(r.code, r); } } catch {}

function addPlayer(r, name, tok = null) {
  if (r.players.length >= MAX_PLAYERS) throw new Oops('full');
  let n = 1; while (r.players.some(p => p.name === 'Player ' + n)) n++;
  const p = { id: r.nextId++, name: name || 'Player ' + n, auto: !name, token: tok, gun: r.allGun || null };
  r.players.push(p); return p;
}
function createRoom(b) {
  if (rooms.size >= 300) throw new Oops('busy', 503);
  const name = cleanName(b.name); if (!name) throw new Oops('needName');
  let code; do code = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[rnd(24)]).join(''); while (rooms.has(code));
  const tok = token();
  const r = { code, v: 1, touched: Date.now(), host: tok, nextId: 1, players: [], types: readWeapons(fs.readFileSync(path.join(__dirname, 'weapons.xlsx'))),
    used: [], off: [], mode: MODES[0].id, step: 0, type: null, allGun: null, round: 1, last: null, undo: [], history: [], teams: null };
  addPlayer(r, name, tok);
  const count = Math.min(MAX_PLAYERS, Math.max(1, parseInt(b.count) || 1));
  while (r.players.length < count) addPlayer(r);
  rooms.set(code, r); liveOf(r).seen.set(tok, Date.now()); save();
  return { room: code, token: tok };
}
const online = (r, t) => !!t && Date.now() - (liveOf(r).seen.get(t) || 0) < 40000;
function joinRoom(r, b) {
  const name = cleanName(b.name); if (!name) throw new Oops('needName');
  const tok = token(), same = r.players.find(p => p.name.toLowerCase() === name.toLowerCase());
  if (same?.token && (online(r, same.token) || same.token === r.host)) throw new Oops('nameTaken');
  const seat = same || r.players.find(p => !p.token && p.auto);
  if (seat) Object.assign(seat, { name, auto: false, token: tok }); else addPlayer(r, name, tok);
  liveOf(r).seen.set(tok, Date.now()); bump(r);
  return { room: r.code, token: tok };
}

/* ---- rounds and spins ---- */
const stepsOf = r => MODES.find(m => m.id === r.mode).steps, stepOf = r => stepsOf(r)[r.step];
const freeGuns = (r, type) => { const no = new Set([...r.used.map(u => u.gun), ...r.off]); return r.types.filter(t => !type || t.name === type).flatMap(t => t.guns).filter(g => !no.has(g)); };
const waiting = r => r.players.filter(p => !p.gun);
const over = r => !stepOf(r) || (stepOf(r) === 'gun-each' && r.players.length > 0 && !waiting(r).length);
function wheelItems(r) {
  const k = stepOf(r);
  if (k === 'type') { const need = stepsOf(r).slice(r.step + 1).includes('gun-each') ? Math.max(1, r.players.length) : 1; return r.types.map(t => t.name).filter(t => freeGuns(r, t).length >= need); }
  return freeGuns(r, r.type);
}
const undoPoint = (r, x) => r.undo.push({ step: r.step, type: r.type, guns: [], pids: [], ...x });
function lockGun(r, gun, by) { r.used.push({ gun, by, round: r.round }); }

function commit(r, s) {
  if (s.kind === 'format') dealTeams(r, s.items[s.index]);
  else {
    const val = s.items[s.index], p = r.players.find(q => q.id === s.pid);
    if (s.kind === 'type') { undoPoint(r); r.type = val; r.step++; }
    if (s.kind === 'gun-all') { undoPoint(r, { guns: [val], pids: r.players.map(q => q.id) }); r.players.forEach(q => q.gun = val); r.allGun = val; lockGun(r, val, '*'); r.step++; }
    if (s.kind === 'gun-each') { if (!p) return; undoPoint(r, { guns: [val], pids: [p.id] }); p.gun = val; lockGun(r, val, p.name); nextStep(r); }
    r.last = { kind: s.kind, value: val, name: p?.name || null };
  }
}
const nextStep = r => { if (!waiting(r).length && stepsOf(r)[r.step + 1]) r.step++; };
function startSpin(r, s) {
  const l = liveOf(r);
  if (!s.items.length) throw new Oops(s.kind === 'type' ? 'noType' : 'noGuns');
  l.spin = { ...s, id: r.v + 1, index: rnd(s.items.length), at: Date.now(), ms: SPIN_MS, tilt: rnd(1000) / 1000 };
  setTimeout(() => { const done = l.spin; l.spin = null; if (rooms.get(r.code) === r) { commit(r, done); bump(r); } }, SPIN_MS);
}
function closeRound(r) {
  if (r.players.some(p => p.gun)) {
    r.history.push({ round: r.round, mode: r.mode, type: r.type, all: r.allGun, picks: r.players.filter(p => p.gun).map(p => ({ name: p.name, gun: p.gun })) });
    r.history = r.history.slice(-60); r.round++;
  }
  r.players.forEach(p => p.gun = null); Object.assign(r, { step: 0, type: null, allGun: null, last: null, undo: [] });
}

/* ---- teams ---- */
function formats(n) {
  const out = new Map(), add = a => out.set(a.join(), a);
  for (let k = 2; k <= n; k++) if (k <= 4 || n % k === 0) add(Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0)));
  if (n >= 4) add([n - 1, 1]);
  if (n >= 6) add([n - 2, 2]);
  return [...out.values()];
}
function dealTeams(r, sizes) { const ids = shuffle(r.players.map(p => p.id)); r.teams = sizes.map(s => ids.splice(0, s)); }

/* ---- everything a person can press ---- */
const HOST = {
  mode(r, b) { if (!MODES.some(m => m.id === b.id)) throw new Oops('bad'); if (b.id !== r.mode) { closeRound(r); r.mode = b.id; } },
  newRound: closeRound,
  newSession(r) { closeRound(r); Object.assign(r, { used: [], history: [], round: 1, teams: null }); },
  undo(r) {
    const u = r.undo.pop(); if (!u) throw new Oops('noUndo');
    r.players.forEach(p => { if (u.pids.includes(p.id) || (r.allGun && u.guns.includes(p.gun))) p.gun = null; });
    r.used = r.used.filter(x => !u.guns.includes(x.gun)); Object.assign(r, { step: u.step, type: u.type, allGun: null, last: null });
  },
  dealRest(r) {
    if (stepOf(r) !== 'gun-each') throw new Oops('bad');
    const w = waiting(r), guns = shuffle(freeGuns(r, r.type)); if (!w.length) throw new Oops('roundOver'); if (guns.length < w.length) throw new Oops('noGuns');
    undoPoint(r, { guns: guns.slice(0, w.length), pids: w.map(p => p.id) });
    w.forEach((p, i) => { p.gun = guns[i]; lockGun(r, guns[i], p.name); }); r.last = null; nextStep(r);
  },
  count(r, b) {
    const n = Math.min(MAX_PLAYERS, Math.max(1, parseInt(b.n) || 1));
    while (r.players.length < n) addPlayer(r);
    while (r.players.length > n) { const i = r.players.findLastIndex(p => p.auto && !p.token); if (i < 0) throw new Oops('seatsTaken'); r.players.splice(i, 1); }
  },
  add(r, b) { const n = cleanName(b.name); if (!n) throw new Oops('needName'); if (r.players.some(p => p.name.toLowerCase() === n.toLowerCase())) throw new Oops('nameTaken'); addPlayer(r, n); },
  remove(r, b) { r.players = r.players.filter(p => p.id !== b.pid); },
  makeHost(r, b) { const p = r.players.find(q => q.id === b.pid); if (!p?.token) throw new Oops('bad'); r.host = p.token; },
  gun(r, b) {
    if (r.used.some(u => u.gun === b.gun)) r.used = r.used.filter(u => u.gun !== b.gun);
    else if (r.off.includes(b.gun)) r.off = r.off.filter(g => g !== b.gun);
    else if (r.types.some(t => t.guns.includes(b.gun))) r.off.push(b.gun);
  },
  typeOff(r, b) { const g = r.types.find(t => t.name === b.type)?.guns; if (!g) throw new Oops('bad'); const all = g.every(x => r.off.includes(x) || r.used.some(u => u.gun === x)); r.off = r.off.filter(x => !g.includes(x)); if (!all) r.off.push(...g.filter(x => !r.used.some(u => u.gun === x))); },
  spinTeams(r) { startSpin(r, { kind: 'format', items: formats(r.players.length) }); },
  teams(r, b) { const s = Array.isArray(b.sizes) ? b.sizes.map(Number) : []; if (s.length < 2 || s.some(x => !Number.isInteger(x) || x < 1) || s.reduce((a, x) => a + x, 0) !== r.players.length) throw new Oops('badSizes'); dealTeams(r, s); },
  swap(r, b) { if (!r.teams) throw new Oops('bad'); r.teams = r.teams.map(t => t.map(id => id === b.a ? b.b : id === b.b ? b.a : id)); },
};
const ANYONE = {
  spin(r, b, me, isHost) {
    const kind = stepOf(r); if (!me && !isHost) throw new Oops('notIn', 403);
    if (!r.players.length) throw new Oops('noPlayers'); if (over(r)) throw new Oops('roundOver');
    let p = null;
    if (kind === 'gun-each') { p = isHost ? r.players.find(q => q.id === b.pid) || waiting(r)[0] : me; if (p.gun) throw new Oops('haveGun'); }
    startSpin(r, { kind, items: wheelItems(r), pid: p?.id, name: p?.name || null, by: me?.name || null });
  },
  rename(r, b, me, isHost) {
    const p = r.players.find(q => q.id === b.pid), n = cleanName(b.name); if (!p || (p !== me && !isHost)) throw new Oops('hostOnly', 403); if (!n) throw new Oops('needName');
    if (r.players.some(q => q !== p && q.name.toLowerCase() === n.toLowerCase())) throw new Oops('nameTaken');
    if (p.name !== n) { r.used.forEach(u => { if (u.by === p.name) u.by = n; }); p.name = n; p.auto = false; }
  },
  takeHost(r, b, me, isHost, tok) { if (!me || online(r, r.host)) throw new Oops('hostOnly', 403); r.host = tok; },
};
const DURING_SPIN = ['rename', 'add', 'count', 'takeHost', 'makeHost'];
function act(r, b) {
  const me = b.token ? r.players.find(p => p.token === b.token) : null, isHost = !!b.token && b.token === r.host, name = String(b.act);
  const host = Object.hasOwn(HOST, name), fn = host ? HOST[name] : Object.hasOwn(ANYONE, name) ? ANYONE[name] : null;
  if (!fn) throw new Oops('bad'); if (host && !isHost) throw new Oops('hostOnly', 403);
  if (liveOf(r).spin && !DURING_SPIN.includes(name)) throw new Oops('spinning', 409);
  fn(r, b, me, isHost, b.token); bump(r);
}

/* ---- what each person sees ---- */
function view(r, tok) {
  const l = liveOf(r), me = tok ? r.players.find(p => p.token === tok) : null;
  return { v: r.v, code: r.code, me: me?.id ?? null, isHost: !!tok && tok === r.host, hostOnline: online(r, r.host),
    players: r.players.map(p => ({ id: p.id, name: p.name, gun: p.gun, joined: !!p.token, online: online(r, p.token), host: !!p.token && p.token === r.host })),
    types: r.types, used: r.used, off: r.off, mode: r.mode, step: r.step, type: r.type, round: r.round, last: r.last, over: over(r), items: wheelItems(r),
    canUndo: r.undo.length > 0, history: r.history, teams: r.teams, formats: formats(r.players.length), spin: l.spin && { ...l.spin, elapsed: Date.now() - l.spin.at } };
}
setInterval(() => {
  for (const r of rooms.values()) {
    const l = liveOf(r), now = r.players.map(p => +online(r, p.token)).join('') + online(r, r.host);
    if (now !== l.online) { const first = l.online === ''; l.online = now; if (!first) { const t = r.touched; bump(r); if (!now.includes('1') && !now.includes('true')) r.touched = t; } }
    if (Date.now() - r.touched > IDLE_HOURS * 36e5) { rooms.delete(r.code); live.delete(r.code); save(); }
  }
}, 8000).unref();

/* ---- web server ---- */
const body = (req, max) => new Promise((ok, no) => { const a = []; let n = 0; req.on('data', c => { n += c.length; if (n > max) { no(new Oops('tooBig', 413)); req.resume(); } else a.push(c); }).on('end', () => ok(Buffer.concat(a))).on('error', no); });
const json = (res, o, status = 200) => { if (!res.writableEnded && !res.destroyed) { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); } };
const getRoom = c => { const r = rooms.get(String(c || '').toUpperCase()); if (!r) throw new Oops('noRoom', 404); return r; };
const lan = () => Object.values(os.networkInterfaces()).flat().filter(i => i.family === 'IPv4' && !i.internal).map(i => `http://${i.address}:${PORT}`).sort((a, b) => b.includes('//192.168.') - a.includes('//192.168.'));

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x'), q = u.searchParams;
    if (req.method === 'GET') {
      if (u.pathname === '/api/config') return json(res, { modes: MODES, lan: lan() });
      if (u.pathname === '/api/state') { // answers at once if something is new, or waits up to 25 s for news
        const r = getRoom(q.get('room')), tok = q.get('token'), l = liveOf(r), known = !!tok && (tok === r.host || r.players.some(p => p.token === tok));
        if (known) l.seen.set(tok, Date.now());
        if (+q.get('v') !== r.v) return json(res, view(r, tok));
        const reply = () => { clearTimeout(timer); l.waiting.delete(reply); if (known) l.seen.set(tok, Date.now()); json(res, view(r, tok)); };
        const timer = setTimeout(reply, 25000); l.waiting.add(reply);
        return res.on('close', () => { clearTimeout(timer); l.waiting.delete(reply); });
      }
      const f = Object.hasOwn(PAGES, u.pathname) && PAGES[u.pathname];
      if (!f) { res.writeHead(404); return res.end('Not found'); }
      const data = await fs.promises.readFile(path.join(__dirname, f[0]));
      res.writeHead(200, { 'content-type': f[1] + (f[1].startsWith('text') ? '; charset=utf-8' : ''), 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' }); return res.end(data);
    }
    if (req.method !== 'POST') throw new Oops('bad', 405);
    if (u.pathname === '/api/weapons') { // host loads another Excel sheet for this session
      const r = getRoom(q.get('room')); if (req.headers['x-token'] !== r.host) throw new Oops('hostOnly', 403);
      const buf = await body(req, 2e6); let types; try { types = readWeapons(buf); } catch { throw new Oops('badSheet'); }
      if (liveOf(r).spin) throw new Oops('spinning', 409);
      closeRound(r); r.types = types; const all = new Set(types.flatMap(t => t.guns)); r.used = r.used.filter(x => all.has(x.gun)); r.off = []; bump(r); return json(res, { ok: 1 });
    }
    let b; try { b = JSON.parse(await body(req, 1e4)); } catch (e) { throw e instanceof Oops ? e : new Oops('bad'); }
    if (!b || typeof b !== 'object') throw new Oops('bad');
    if (u.pathname === '/api/create') return json(res, createRoom(b));
    if (u.pathname === '/api/join') return json(res, joinRoom(getRoom(b.room), b));
    if (u.pathname === '/api/do') { act(getRoom(b.room), b); return json(res, { ok: 1 }); }
    throw new Oops('bad', 404);
  } catch (e) { if (!(e instanceof Oops)) console.error(e); json(res, { error: e instanceof Oops ? e.message : 'server' }, e.status || 500); }
});
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Is the site already running?` : e); process.exit(1); });
server.listen(PORT, () => {
  try { const t = readWeapons(fs.readFileSync(path.join(__dirname, 'weapons.xlsx'))); console.log(`weapons.xlsx: ${t.reduce((n, x) => n + x.guns.length, 0)} guns in ${t.length} types`); } catch (e) { console.error('Could not read weapons.xlsx:', e.message); }
  console.log(`\nCODM Wheel is running.\n  On this computer:    http://localhost:${PORT}\n  Friends on your Wi-Fi: ${lan().join('  ') || '(no network found)'}\n\nPress Ctrl+C to stop.`);
});
