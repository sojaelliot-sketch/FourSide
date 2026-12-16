// Group 4: Online play. Run with: npm test -w @volta/server
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb } = require('@volta/db');
const { createApp } = require('../src/app');
const WebSocket = require('ws');
const { online: ON } = require('@volta/game-core');

const quiet = { log() {}, error() {} };

async function boot() {
  const clock = { t: Date.parse('2026-12-15T12:00:00Z') };
  let seed = 7;
  const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const db = openDb({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'volta-online-')), backupEveryHours: 0 });
  const app = createApp({ db, log: quiet, config: { publicDir: path.resolve(__dirname, '../../web/public'), ownerEmail: 'boss@volta.test', startJobs: false, now: () => clock.t, rng, matchTickMs: 5, onlineTickMs: 5 } });
  const port = await app.start(0);
  const base = `http://127.0.0.1:${port}`;
  const client = () => {
    let cookie = '';
    const call = async (method, p, body, headers = {}) => {
      const r = await fetch(base + p, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
      const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
      return { status: r.status, body: await r.json().catch(() => null) };
    };
    const events = [];
    let ws = null;
    const connect = () => new Promise((res, rej) => { ws = new WebSocket(base.replace('http', 'ws') + '/live', { headers: { Cookie: cookie, Origin: base } }); ws.on('message', (d) => events.push(JSON.parse(String(d)))); ws.on('open', res); ws.on('error', rej); });
    const disconnect = () => new Promise((res) => { ws.on('close', res); ws.close(); });
    return { events, connect, disconnect, get: (p) => call('GET', p), post: (p, b = {}, h) => call('POST', p, b, h), signup: (n) => call('POST', '/api/signup', { email: `${n}@volta.test`, password: 'kick-off-2026', clubName: `${n} FC` }) };
  };
  const clubOf = (n) => db.store.findOne('clubs', (c) => c.name === `${n} FC`);
  const give = (n, mw) => db.coins.addCoins(clubOf(n).id, mw, 'test');
  return { db, app, clock, client, clubOf, give, close: async () => { await app.stop(); await db.close(); } };
}



const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 3000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timed out waiting'); await wait(10); } };

async function friendsPair(s) {
  const a = s.client(); await a.signup('ada'); await a.get('/api/club');
  const b = s.client(); await b.signup('bola'); await b.get('/api/club');
  const bid = s.clubOf('bola').id;
  assert.equal((await a.post('/api/friends/request', { clubId: bid })).body.status, 'requested');
  const inc = (await b.get('/api/friends')).body.incoming;
  assert.equal(inc.length, 1);
  assert.equal((await b.post('/api/friends/respond', { id: inc[0].id, accept: true })).body.status, 'friends');
  await a.connect(); await b.connect();
  return { a, b, aid: s.clubOf('ada').id, bid };
}

test('friends: find by name or Fourside ID, request, accept; only friends can be challenged', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('ada');
  const b = s.client(); await b.signup('bola');
  const c = s.client(); await c.signup('chidi');
  const bola = s.clubOf('bola');
  const vid = ON.voltaId(bola);
  assert.match(vid, /^#[A-Z]{3}-\d{4}$/);
  assert.equal((await a.get('/api/friends/search?q=' + encodeURIComponent(vid))).body.results[0].clubId, bola.id);
  assert.equal((await a.get('/api/friends/search?q=bol')).body.results[0].relation, 'none');
  await a.post('/api/friends/request', { clubId: bola.id });
  assert.equal((await a.get('/api/friends/search?q=bol')).body.results[0].relation, 'requested');
  assert.match((await a.post('/api/friends/request', { clubId: bola.id })).body.error, /already asked/);
  // bola asking back accepts
  assert.equal((await b.post('/api/friends/request', { clubId: s.clubOf('ada').id })).body.status, 'friends');
  assert.equal((await a.get('/api/friends')).body.friends[0].name, 'bola FC');
  assert.ok((await a.get('/api/inbox')).body.items.some((n) => n.title === 'New friend'));
  assert.match((await a.post('/api/challenge', { clubId: s.clubOf('chidi').id })).body.error, /only challenge friends/);
  assert.match((await a.post('/api/challenge', { clubId: bola.id })).body.error, /isn't online/);
  await s.close();
});

test('online match: lobby, accept, both pay 10, each controls their side, leaving counts as a loss', async () => {
  const s = await boot();
  const { a, b, bid } = await friendsPair(s);
  const ch = await a.post('/api/challenge', { clubId: bid, mode: 'match' });
  assert.equal(ch.status, 200, JSON.stringify(ch.body));
  await until(() => b.events.some((e) => e.t === 'challenge.incoming'));
  assert.equal((await b.get('/api/challenges')).body.incoming.length, 1);
  assert.match((await a.post('/api/challenge', { clubId: bid })).body.error, /already have a challenge/);
  const acc = await b.post('/api/challenge/accept', { id: ch.body.challenge.id });
  assert.equal(acc.status, 200, JSON.stringify(acc.body));
  const id = acc.body.matchId;
  assert.equal(s.clubOf('ada').coins, 290); assert.equal(s.clubOf('bola').coins, 290);
  await until(() => a.events.some((e) => e.t === 'challenge.accepted'));
  const vb = (await b.get('/api/match/live?id=' + id)).body;
  assert.equal(vb.side, 1); assert.equal(vb.online, true); assert.equal(vb.canSkip, false);
  assert.match((await b.post('/api/match/control', { id, t: 'approach', v: 'bus' })).body.error, /kick-off/);
  s.clock.t += 6000;                                      // the 5-second countdown passes
  assert.equal((await b.post('/api/match/control', { id, t: 'approach', v: 'bus' })).status, 200);
  assert.match((await a.post('/api/match/control', { id, t: 'speed', v: 4 })).body.error, /fixed/);
  assert.match((await a.post('/api/match/control', { id, t: 'skip' })).body.error, /no skipping/);
  await until(() => a.events.some((e) => e.t === 'match.frame') && b.events.some((e) => e.t === 'match.frame'));
  // a third manager watches
  const c = s.client(); await c.signup('chidi');
  assert.equal((await c.get('/api/live-matches')).body.matches.length, 1);
  const w = await c.post('/api/watch', { id });
  assert.equal(w.body.side, -1);
  assert.match((await c.post('/api/match/control', { id, t: 'approach', v: 'attack' })).body.error, /isn't your match/);
  // bola walks out
  const lv = await b.post('/api/match/control', { id, t: 'leave' });
  assert.equal(lv.status, 200, JSON.stringify(lv.body));
  const m = s.db.store.get('matches', id);
  assert.equal(m.status, 'done'); assert.equal(m.forfeit, 1);
  assert.ok(m.score[0] > m.score[1], 'the one who stayed wins');
  assert.equal(m.awayRewards.total, 0);
  assert.ok(s.clubOf('ada').coins > 290);
  assert.equal(s.clubOf('bola').losses, 1);
  await a.disconnect(); await b.disconnect();
  await s.close();
});

test('a manager who drops out of an online match has 20 seconds to come back', async () => {
  const s = await boot();
  const { a, b, bid } = await friendsPair(s);
  const ch = (await a.post('/api/challenge', { clubId: bid })).body;
  const id = (await b.post('/api/challenge/accept', { id: ch.challenge.id })).body.matchId;
  s.clock.t += 6000;
  await b.disconnect();
  await until(() => a.events.some((e) => e.t === 'match.opponent_away'));
  s.clock.t += 21000;
  await until(() => s.db.store.get('matches', id).status === 'done');
  assert.equal(s.db.store.get('matches', id).forfeit, 1);
  await a.disconnect();
  await s.close();
});

test('lobby: nothing is charged if it runs out or the challenger leaves', async () => {
  const s = await boot();
  const { a, b, bid } = await friendsPair(s);
  const c1 = (await a.post('/api/challenge', { clubId: bid })).body.challenge;
  s.clock.t += ON.LOBBY_MS + 1000;
  await until(() => s.db.store.get('challenges', c1.id).status === 'expired');
  assert.match((await b.post('/api/challenge/accept', { id: c1.id })).body.error, /closed/);
  const c2 = (await a.post('/api/challenge', { clubId: bid })).body.challenge;
  await a.disconnect();
  s.clock.t += 21000;
  await until(() => s.db.store.get('challenges', c2.id).status === 'expired');
  assert.equal(s.clubOf('ada').coins, 300); assert.equal(s.clubOf('bola').coins, 300);
  await b.disconnect();
  await s.close();
});

test('penalty shootout: both stake, picks stay hidden until both are in, winner takes the pot', async () => {
  const s = await boot();
  const { a, b, bid } = await friendsPair(s);
  assert.match((await a.post('/api/challenge', { clubId: bid, mode: 'shootout', stake: 75 })).body.error, /50, 100 or 250/);
  const ch = (await a.post('/api/challenge', { clubId: bid, mode: 'shootout', stake: 100 })).body.challenge;
  const id = (await b.post('/api/challenge/accept', { id: ch.id })).body.matchId;
  assert.equal(s.clubOf('ada').coins, 200); assert.equal(s.clubOf('bola').coins, 200);
  assert.match((await a.post('/api/shootout/pick', { id, spot: 0 })).body.error, /Wait/);
  for (let i = 0; i < 80 && s.app.online.shootouts.has(id); i++) {
    s.clock.t += 6000;
    await until(() => !s.app.online.shootouts.has(id) || s.app.online.shootouts.get(id).phase === 'pick');
    if (!s.app.online.shootouts.has(id)) break;
    const r1 = await a.post('/api/shootout/pick', { id, spot: i % 6 });
    assert.equal(r1.status, 200, JSON.stringify(r1.body));
    const picked = b.events.filter((e) => e.t === 'shootout.picked').pop();
    assert.equal(picked.spot, undefined, 'the other side never sees where');
    await b.post('/api/shootout/pick', { id, spot: (i * 5) % 6 });
  }
  const end = await s.app.online.shootoutView({ id: s.db.store.get('matches', id).accountId }, id);
  assert.equal(end.status, 'done');
  const wins = s.db.store.find('coinLedger', (r) => r.reason === 'shootout_win');
  assert.equal(wins.length, 1);
  assert.equal(wins[0].delta, 200, 'winner takes both stakes');
  const missions = (n) => s.db.store.find('coinLedger', (r) => r.clubId === s.clubOf(n).id && /^mission/.test(r.reason)).reduce((t, r) => t + r.delta, 0);
  assert.equal(s.clubOf('ada').coins + s.clubOf('bola').coins - missions('ada') - missions('bola'), 600, 'no MW made or lost apart from missions');
  assert.ok(end.score[0] !== end.score[1]);
  await a.disconnect(); await b.disconnect();
  await s.close();
});

test('the same two friends: rewards stop after 5 matches a day', async () => {
  const s = await boot();
  const { a, b, bid } = await friendsPair(s);
  let last;
  for (let i = 0; i < 6; i++) {
    const ch = (await a.post('/api/challenge', { clubId: bid })).body.challenge;
    const id = (await b.post('/api/challenge/accept', { id: ch.id })).body.matchId;
    s.clock.t += 6000;
    last = (await a.post('/api/match/control', { id, t: 'leave' })).body.result;
  }
  assert.equal(last.sides[1].rewards.total, 0);
  // and the watch bot flags them (6 games, one side won every time)
  assert.ok(await s.app.online.winTradingWatch() >= 1);
  assert.ok(s.db.moderation.flags((f) => f.kind === 'match' && f.data.type === 'win_trading').length >= 1);
  assert.match(last.sides[1].rewards.note, /5 times today/);
  await a.disconnect(); await b.disconnect();
  await s.close();
});
