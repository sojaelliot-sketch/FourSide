// Last touches: the owner page, its analytics, redeem codes (owner only) and the market balance bot.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb } = require('@volta/db');
const { createApp } = require('../src/app');
const { balance: BR } = require('@volta/game-core');

const quiet = { log() {}, error() {} };
async function boot(extra = {}) {
  const db = openDb({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'volta-owner-')), backupEveryHours: 0 });
  const app = createApp({ db, log: quiet, config: { publicDir: path.resolve(__dirname, '../../web/public'), startJobs: false, ownerEmail: 'boss@volta.test', marketTickMs: 1e9, compsTickMs: 1e9, communityTickMs: 1e9, moneyTickMs: 1e9, ...extra } });
  const port = await app.start(0);
  const base = `http://127.0.0.1:${port}`;
  const client = () => {
    let cookie = '';
    const call = async (method, p, body) => {
      const r = await fetch(base + p, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
      const text = await r.text();
      let json = null; try { json = JSON.parse(text); } catch { /* a page */ }
      return { status: r.status, body: json, text };
    };
    return { get: (p) => call('GET', p), post: (p, b = {}) => call('POST', p, b), signup: (n) => call('POST', '/api/signup', { email: `${n}@volta.test`, password: 'kick-off-2026', clubName: `${n} FC` }) };
  };
  return { db, app, client, close: async () => { await app.stop(); await db.close(); } };
}

test('owner page and owner APIs: only the owner sees them; codes are made only there', async () => {
  const s = await boot();
  const boss = s.client(); await boss.signup('boss');
  const ada = s.client(); await ada.signup('ada'); await ada.get('/api/club');
  // the page itself
  assert.equal((await ada.get('/owner')).status, 404);
  assert.equal((await s.client().get('/owner')).status, 404);
  const page = await boss.get('/owner');
  assert.equal(page.status, 200); assert.match(page.text, /Owner/);
  // codes: a manager can't make one, the owner can, and the manager can use it
  assert.equal((await ada.post('/api/owner/codes', { code: 'FREE-MW', kind: 'mw', mw: 500 })).status, 404);
  const made = await boss.post('/api/owner/codes', { code: 'LAUNCH-500', kind: 'mw', mw: 500, maxUses: 10 });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const used = await ada.post('/api/redeem', { code: 'launch-500' });
  assert.equal(used.status, 200, JSON.stringify(used.body));
  // analytics
  assert.equal((await ada.get('/api/owner/analytics')).status, 404);
  const a = (await boss.get('/api/owner/analytics')).body;
  assert.equal(a.totals.managers, 1, 'the owner is not counted as a manager');
  assert.equal(a.days.length, 30); assert.equal(a.months.length, 6);
  assert.equal(a.daily.signups.at(-1), 1);
  assert.ok(a.compare.find((c) => c.key === 'signups').thisMonth >= 1);
  assert.ok(a.pies.plans.length && a.pies.coinSources.length);
  await s.close();
});

test('market balance bot: tops the free agents up with new unique players, never gives anyone players', async () => {
  // the rules: nothing while the pool is healthy; a capped, proportional top-up when it is low
  assert.equal(Object.values(BR.plan({ managers: 10, activeManagers: 10, pool: { Common: 200, Rare: 60 }, total: {} }).make).reduce((a, b) => a + b, 0), 0);
  const p = BR.plan({ managers: 400, activeManagers: 300, pool: { Common: 50, Rare: 20, Elite: 5, Legendary: 0 }, total: { Legendary: 40 } });
  const n = Object.values(p.make).reduce((a, b) => a + b, 0);
  assert.ok(n > 0 && n <= BR.BAL.MAX_PER_RUN, String(n));
  assert.ok(p.make.Common > p.make.Elite);
  assert.ok(p.make.Legendary <= 56 - 40, 'Legendary stays scarce');

  const s = await boot({ roster: true });
  await s.app.ctx.rosterReady;
  const boss = s.client(); await boss.signup('boss');
  const ada = s.client(); await ada.signup('ada'); await ada.get('/api/club');
  const adaSquad = () => s.db.store.find('players', (x) => x.clubId === s.db.store.findOne('clubs', (c) => c.name === 'ada FC').id).map((x) => x.id).sort();
  const before = adaSquad();
  // a healthy pool: nothing made
  let r = (await boss.post('/api/owner/balance/run')).body;
  assert.equal(r.added, 0);
  // empty most of the pool (as if managers bought them): the bot adds new free agents
  await s.db.store.transaction((tx) => { for (const x of tx.find('players', (q) => !q.clubId).slice(0, 900)) tx.update('players', x.id, { clubId: 'gone' }); });
  r = (await boss.post('/api/owner/balance/run')).body;
  assert.ok(r.added > 0, JSON.stringify(r));
  const fresh = s.db.store.find('players', (x) => x.madeBy === 'balance');
  assert.equal(fresh.length, r.added);
  assert.ok(fresh.every((x) => x.clubId === null), 'new players go to the market pool');
  assert.deepEqual(adaSquad(), before, 'nobody is given players');
  const names = s.db.store.find('players').map((x) => x.name.toLowerCase());
  assert.equal(new Set(names).size, names.length, 'no duplicates');
  const st = (await boss.get('/api/owner/balance')).body;
  assert.equal(st.duplicates, 0); assert.ok(st.runs.length >= 2);
  await s.close();
});

test('first-time tour: shown until finished or skipped, remembered on the account, can be shown again', async () => {
  const s = await boot();
  const ada = s.client(); await ada.signup('ada');
  assert.equal((await ada.get('/api/me')).body.account.tourDone, false);
  assert.equal((await ada.post('/api/me/tour', { done: true })).body.tourDone, true);
  assert.equal((await ada.get('/api/me')).body.account.tourDone, true);
  await ada.post('/api/me/tour', { done: false });
  assert.equal((await ada.get('/api/me')).body.account.tourDone, false);
  const page = await ada.get('/game');
  // the tour UI returns on the new game page in phase 8 of the rebuild; the account flag above is what this checks
  await s.close();
});

test('AI managers: ten join once, act like people, show on the owner page only, and stay out of the human numbers', async () => {
  let t = Date.parse('2026-12-16T17:00:00Z');   // 6 PM in Lagos: most of them are usually around
  const s = await boot({ aiManagers: 10, aiTickMs: 1e9, now: () => t });
  const boss = s.client(); await boss.signup('boss');
  const ada = s.client(); await ada.signup('ada');
  assert.equal(s.db.store.count('accounts', (a) => a.role === 'ai'), 10);
  await s.app.ai.ensure();   // a restart doesn't add them twice
  assert.equal(s.db.store.count('accounts', (a) => a.role === 'ai'), 10);
  assert.equal(new Set(s.db.store.find('clubs').map((c) => c.name.toLowerCase())).size, s.db.store.count('clubs'));
  for (const a of s.app.ai.accounts()) assert.ok(s.db.store.count('players', (p) => p.clubId === a.clubId) >= 5, 'each AI club has a squad');

  for (let i = 0; i < 240; i++) { t += 60_000; await s.app.ai.tick(); }
  const kinds = new Set(s.db.store.find('aiActions').map((x) => x.kind));
  for (const k of ['online', 'daily']) assert.ok(kinds.has(k), `AI did ${k}`);
  assert.ok(kinds.has('match') || kinds.has('league'), 'AI played');
  assert.ok(s.db.store.count('matches', (m) => s.app.ai.accounts().some((a) => a.id === m.accountId)) > 0);

  assert.notEqual((await ada.get('/api/owner/ai')).status, 200);
  const st = await boss.get('/api/owner/ai');
  assert.equal(st.status, 200); assert.equal(st.body.managers.length, 10); assert.ok(st.body.recent.length > 0);
  const one = st.body.managers[0];
  const off = await boss.post('/api/owner/ai', { id: one.id, on: false });
  assert.equal(off.body.managers.find((m) => m.id === one.id).on, false);
  const paused = await boss.post('/api/owner/ai', { all: false });
  assert.equal(paused.body.enabled, false);
  const before = s.db.store.count('aiActions');
  for (let i = 0; i < 30; i++) { t += 60_000; await s.app.ai.tick(); }
  assert.equal(s.db.store.count('aiActions'), before, 'paused AIs do nothing');

  const A = await boss.get('/api/owner/analytics');
  assert.equal(A.body.totals.managers, 1, 'AI managers are not counted as people (the owner is not a manager either)');
  assert.equal(A.body.totals.aiManagers, 10);
  await s.close();
});
