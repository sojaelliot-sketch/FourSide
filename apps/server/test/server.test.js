// Run with: npm test -w @volta/server
// Starts the real server on a spare port with a throwaway data folder.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const WebSocket = require('ws');
const { openDb } = require('@volta/db');
const { createApp } = require('../src/app');
const { dueSince } = require('../src/jobs');
const { time } = require('@volta/game-core');

const quiet = { log() {}, error() {} };

async function boot(extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'volta-srv-'));
  const db = openDb({ dir, backupEveryHours: 0 });
  const app = createApp({ db, log: quiet, config: { publicDir: path.resolve(__dirname, '../../web/public'), ownerEmail: 'boss@volta.test', startJobs: false, ...extra } });
  const port = await app.start(0);
  const base = `http://127.0.0.1:${port}`;
  return { db, app, port, base, async close() { await app.stop(); await db.close(); } };
}

function client(base) {
  let cookie = '';
  const call = async (method, p, body, headers = {}) => {
    const r = await fetch(base + p, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    const set = r.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return {
    get: (p) => call('GET', p), post: (p, b = {}, h) => call('POST', p, b, h),
    get cookie() { return cookie; },
    signup: (n, extra = {}) => call('POST', '/api/signup', { email: `${n}@volta.test`, password: 'kick-off-2026', clubName: `${n} FC`, ...extra }),
  };
}

function openLive(port, cookie) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/live`, { headers: { Cookie: cookie } });
  const events = [];
  const waiters = [];
  ws.on('message', (m) => { const e = JSON.parse(m); events.push(e); waiters.splice(0).forEach((w) => w()); });
  const next = (pred, ms = 3000) => new Promise((resolve, reject) => {
    const check = () => { const e = events.find(pred); if (e) { resolve(e); return true; } return false; };
    if (check()) return;
    const t = setTimeout(() => reject(new Error('timed out waiting for live event')), ms);
    const loop = () => { if (check()) clearTimeout(t); else waiters.push(loop); };
    waiters.push(loop);
  });
  return { ws, events, next, opened: new Promise((r, j) => { ws.once('open', r); ws.once('unexpected-response', (req, res) => { req.destroy(); j(Object.assign(new Error('refused'), { status: res.statusCode })); }); }) };
}

test('sign up, me, inbox welcome, logout', async () => {
  const s = await boot();
  const a = client(s.base);
  const r = await a.signup('ada');
  assert.equal(r.status, 201);
  assert.equal(r.body.club.coins, 300);
  assert.equal(r.body.account.role, 'player');
  const me = await a.get('/api/me');
  assert.equal(me.body.unread, 1);
  const inbox = await a.get('/api/inbox');
  assert.equal(inbox.body.items[0].title, 'Welcome to Fourside');
  assert.equal((await a.post('/api/inbox/read', { all: true })).body.unread, 0);
  assert.equal((await a.get('/api/coins/history')).body.history[0].reason, 'starting_coins');
  await a.post('/api/logout');
  assert.equal((await a.get('/api/me')).status, 401);
  await s.close();
});

test('offensive and staff-looking club names are refused at sign-up', async () => {
  const s = await boot();
  const a = client(s.base);
  assert.equal((await a.signup('x', { clubName: 'Fuck FC' })).body.code, 'bad_club_name');
  assert.equal((await a.signup('y', { clubName: 'Fourside Official' })).body.code, 'bad_club_name');
  await s.close();
});

test('the owner email becomes the owner; only the owner can open the owner API', async () => {
  const s = await boot();
  const boss = client(s.base);
  const p = client(s.base);
  assert.equal((await boss.signup('boss')).body.account.role, 'owner');
  await p.signup('pat');
  assert.equal((await p.get('/api/owner/overview')).status, 404);
  const o = await boss.get('/api/owner/overview');
  assert.equal(o.status, 200);
  assert.equal(o.body.players.total, 2);
  assert.equal(o.body.economy.totalMW, 600);
  assert.equal((await client(s.base).get('/api/owner/overview')).status, 401);
  await s.close();
});

test('feedback: sent, listed for the owner, and the player is told when it is done', async () => {
  const s = await boot();
  const boss = client(s.base); await boss.signup('boss');
  const p = client(s.base); await p.signup('pat');
  assert.equal((await p.post('/api/feedback', { kind: 'bug', text: 'hi' })).status, 400);
  const f = await p.post('/api/feedback', { kind: 'idea', text: 'Add a night mode for the stadium', page: '/club' });
  assert.equal(f.status, 201);
  const list = await boss.get('/api/owner/feedback');
  assert.equal(list.body.items[0].club, 'pat FC');
  await boss.post('/api/owner/feedback/status', { id: f.body.id, status: 'done' });
  const inbox = await p.get('/api/inbox');
  assert.ok(inbox.body.items.some((n) => n.title === 'Your feedback is done'));
  await s.close();
});

test('referee bot: an offensive club name is reset and the owner of it warned', async () => {
  const s = await boot();
  const p = client(s.base); await p.signup('pat');
  const bad = client(s.base); await bad.signup('bad');
  // sneak a bad name past sign-up (as if the rules changed later)
  const club = s.db.store.findOne('clubs', (c) => c.name === 'bad FC');
  await s.db.store.transaction((tx) => tx.update('clubs', club.id, { name: 'Werey United' }));
  const r = await p.post('/api/reports', { targetType: 'club', targetId: club.id, reason: 'offensive_name' });
  assert.equal(r.status, 201);
  assert.equal(r.body.status, 'actioned');
  const renamed = s.db.store.get('clubs', club.id);
  assert.match(renamed.name, /^Club /);
  const acc = s.db.store.get('accounts', club.accountId);
  assert.equal(acc.warnings, 1);
  assert.ok((await bad.get('/api/inbox')).body.items.some((n) => n.title === 'Your club name was changed'));
  assert.ok((await p.get('/api/inbox')).body.items.some((n) => n.title === 'Report received'));
  assert.equal(s.db.moderation.log((m) => m.actor === 'bot:referee').length >= 1, true);
  await s.close();
});

test('referee bot: never punishes from text a page claims it showed; cheating goes to the owner', async () => {
  const s = await boot();
  const boss = client(s.base); await boss.signup('boss');
  const p = client(s.base); await p.signup('pat');
  const q = client(s.base); await q.signup('quinn');
  const qAcc = s.db.store.findOne('accounts', (a) => a.email === 'quinn@volta.test');
  // a post the server doesn't hold: refused, and what the page says it showed punishes nobody
  const r1 = await p.post('/api/reports', { targetType: 'post', targetId: 'post-1', reason: 'abuse', shown: 'I will kill you' });
  assert.equal(r1.status, 404);
  assert.equal(s.db.store.get('accounts', qAcc.id).warnings, 0);
  const r2 = await p.post('/api/reports', { targetType: 'account', targetId: qAcc.id, reason: 'cheating', note: 'he won 30-0' });
  assert.equal(r2.body.status, 'escalated');
  assert.ok(s.db.moderation.flags((f) => f.kind === 'match').length === 1);
  assert.ok((await boss.get('/api/inbox')).body.items.some((n) => n.title === 'A report needs you'));
  // can't report yourself, can't report twice
  assert.equal((await q.post('/api/reports', { targetType: 'account', targetId: qAcc.id, reason: 'spam' })).body.code, 'self_report');
  await p.post('/api/reports', { targetType: 'account', targetId: qAcc.id, reason: 'other' });
  assert.equal((await p.post('/api/reports', { targetType: 'account', targetId: qAcc.id, reason: 'other' })).status, 409);
  await s.close();
});

test('owner can overrule: suspend, which signs the player out, then lift', async () => {
  const s = await boot();
  const boss = client(s.base); await boss.signup('boss');
  const p = client(s.base); await p.signup('pat');
  const q = client(s.base); await q.signup('quinn');
  const qAcc = s.db.store.findOne('accounts', (a) => a.email === 'quinn@volta.test');
  const r = await p.post('/api/reports', { targetType: 'account', targetId: qAcc.id, reason: 'abuse' });
  assert.equal((await boss.post('/api/owner/reports/decide', { id: r.body.id, decision: 'suspend', minutes: 60, reason: 'Abusive in chat' })).status, 200);
  assert.equal((await q.get('/api/me')).status, 401, 'signed out');
  const again = await client(s.base).post('/api/login', { email: 'quinn@volta.test', password: 'kick-off-2026' });
  assert.equal(again.status, 403);
  await boss.post('/api/owner/reports/decide', { id: r.body.id, decision: 'lift' });
  assert.equal((await client(s.base).post('/api/login', { email: 'quinn@volta.test', password: 'kick-off-2026' })).status, 200);
  await s.close();
});

test('timekeeper lifts a suspension once its time is up', async () => {
  const s = await boot();
  const q = client(s.base); await q.signup('quinn');
  const acc = s.db.store.findOne('accounts', (a) => a.email === 'quinn@volta.test');
  await s.db.moderation.act({ actor: 'bot:referee', kind: 'suspend', accountId: acc.id, reason: 'test', minutes: 1 });
  await s.db.store.transaction((tx) => tx.update('accounts', acc.id, { suspendedUntil: new Date(Date.now() - 1000).toISOString() }));
  assert.equal(await s.db.moderation.expire(), 1);
  assert.equal(s.db.store.get('accounts', acc.id).status, 'active');
  await s.close();
});

test('live channel: refuses signed-out pages, pushes coins and inbox, catches up after a drop', async () => {
  const s = await boot();
  const a = client(s.base); await a.signup('ada');
  await assert.rejects(openLive(s.port, '').opened, { status: 401 });
  const club = s.db.store.findOne('clubs', (c) => c.name === 'ada FC');
  const acc = s.db.store.findOne('accounts', (x) => x.email === 'ada@volta.test');

  const l1 = openLive(s.port, a.cookie);
  await l1.opened;
  await l1.next((e) => e.t === 'ready');
  l1.ws.send(JSON.stringify({ t: 'hello', since: 0 }));
  await s.db.coins.addCoins(club.id, 50, 'test_reward');
  const coins = await l1.next((e) => e.t === 'coins');
  assert.equal(coins.coins, 350);
  await s.db.notifications.add(acc.id, { title: 'Challenge from Bola' });
  const n = await l1.next((e) => e.t === 'notification');
  assert.equal(n.notification.title, 'Challenge from Bola');
  const lastSeen = n.seq;
  l1.ws.close();

  // while away
  await s.db.coins.addCoins(club.id, -10, 'test_spend');
  await s.db.notifications.add(acc.id, { title: 'You were away' });

  const l2 = openLive(s.port, a.cookie);
  await l2.opened;
  await l2.next((e) => e.t === 'ready');
  l2.ws.send(JSON.stringify({ t: 'hello', since: lastSeen }));
  await l2.next((e) => e.t === 'caught_up');
  assert.deepEqual(l2.events.filter((e) => e.seq > lastSeen && !['ready', 'caught_up'].includes(e.t)).map((e) => e.t), ['coins', 'notification'], JSON.stringify(l2.events));
  // too far behind: asked to reload
  l2.ws.send(JSON.stringify({ t: 'hello', since: -5 }));
  l2.ws.close();
  await s.close();
});

test('live channel: other sites cannot connect', async () => {
  const s = await boot();
  const a = client(s.base); await a.signup('ada');
  const ws = new WebSocket(`ws://127.0.0.1:${s.port}/live`, { headers: { Cookie: a.cookie, Origin: 'https://evil.example' } });
  await assert.rejects(new Promise((r, j) => { ws.once('open', r); ws.once('unexpected-response', (req, res) => { req.destroy(); j(new Error(String(res.statusCode))); }); }), /403/);
  await s.close();
});

test('coin watch and alt watch raise a flag once a day and tell the owner', async () => {
  const s = await boot();
  const boss = client(s.base); await boss.signup('boss');
  const p = client(s.base); await p.signup('pat');
  const club = s.db.store.findOne('clubs', (c) => c.name === 'pat FC');
  await s.db.coins.addCoins(club.id, 25000, 'match_reward');
  assert.equal((await s.app.bots.coinWatch()).raised, 1);
  assert.equal((await s.app.bots.coinWatch()).raised, 0, 'not twice in a day');
  for (const n of ['a1', 'a2', 'a3']) await client(s.base).signup(n);   // same address as boss and pat
  assert.equal((await s.app.bots.altWatch()).raised, 1);
  const flags = await boss.get('/api/owner/flags');
  assert.deepEqual(flags.body.items.map((f) => f.kind).sort(), ['alt', 'coins']);
  await s.close();
});

test('economy meter records yesterday and the owner can read it', async () => {
  const s = await boot();
  const boss = client(s.base); await boss.signup('boss');
  const r = await s.app.bots.meter(Date.now() + 86400_000);   // pretend it's tomorrow: today becomes "yesterday"
  assert.equal(r.day, time.lagosDay());
  const e = await boss.get('/api/owner/economy');
  assert.equal(e.body.days.at(-1).made, 300);
  assert.equal(e.body.reading.status, 'learning', 'one day of data: the thermostat only watches');
  assert.equal(e.body.levers.rewardPct, 100);
  await s.close();
});

test('timed jobs: a missed daily job runs once after a restart, not twice', () => {
  const job = { name: 'x', at: '00:05' };
  const now = time.lagosAt(Date.now(), 12);              // noon Lagos
  assert.equal(dueSince(job, 0, now), true, 'never ran: due');
  assert.equal(dueSince(job, now - 3600_000, now), false, 'ran this morning');
  assert.equal(dueSince(job, now - 30 * 3600_000, now), true, 'server was off since yesterday morning');
  assert.equal(dueSince({ everyMinutes: 5 }, now - 4 * 60_000, now), false);
  assert.equal(dueSince({ everyMinutes: 5 }, now - 6 * 60_000, now), true);
});

test('owner can run a job by hand and see the job list', async () => {
  const s = await boot();
  const boss = client(s.base); await boss.signup('boss');
  const r = await boss.post('/api/owner/jobs/run', { name: 'housekeeping' });
  assert.equal(r.body.ok, true);
  const list = await boss.get('/api/owner/jobs');
  assert.equal(list.body.items.find((j) => j.name === 'housekeeping').last.ok, true);
  await s.close();
});

test('rate limits, other-site posts and bad bodies are refused', async () => {
  const s = await boot();
  const p = client(s.base); await p.signup('pat');
  for (let i = 0; i < 10; i++) await p.post('/api/feedback', { kind: 'idea', text: `idea number ${i}` });
  assert.equal((await p.post('/api/feedback', { kind: 'idea', text: 'one too many' })).status, 429);
  const evil = await fetch(s.base + '/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example', Cookie: p.cookie }, body: '{}' });
  assert.equal(evil.status, 403);
  const notJson = await fetch(s.base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'x' });
  assert.equal(notJson.status, 400);
  const raw = await new Promise((r) => require('node:http').get({ host: '127.0.0.1', port: s.port, path: '/..%2fpackage.json' }, (res) => { res.resume(); r(res.statusCode); }));
  assert.equal(raw, 403);
  assert.equal((await fetch(s.base + '/api/health').then((r) => r.json())).ok, true);
  await s.close();
});

test('pages are served compressed', async () => {
  const s = await boot();
  const r = await fetch(s.base + '/widgets.js', { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-encoding'), 'gzip');
  await s.close();
});

test('the game menu is served, and an email can only be used once', async () => {
  const s = await boot();
  for (const p of ['/game', '/fs-real.js', '/site.css', '/vendor/support.js', '/Badge.dc.html', '/login', '/signup', '/']) assert.equal((await fetch(s.base + p)).status, 200, p);
  assert.match(await fetch(s.base + '/game').then((r) => r.text()), /<x-dc>[\s\S]*FS_REAL|fs-real\.js/);
  const a = client(s.base); await a.signup('dee');
  const again = await fetch(s.base + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'DEE@volta.test', password: 'kick-off-2026', clubName: 'Another Club' }) });
  assert.equal(again.status, 409);
  await s.close();
});
