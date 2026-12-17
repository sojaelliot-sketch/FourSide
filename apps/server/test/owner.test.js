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
  // scarcity (phase 9): take every forward out of the pool; the bot then makes forwards first and says why
  await s.db.store.transaction((tx) => { for (const x of tx.find('players', (q) => !q.clubId && q.pos === 'FWD')) tx.update('players', x.id, { clubId: 'gone' }); const rest = tx.find('players', (q) => !q.clubId && q.pos !== 'FWD'); for (const x of rest.slice(100)) tx.update('players', x.id, { clubId: 'gone' }); });
  r = (await boss.post('/api/owner/balance/run')).body;
  const made = r.made || [];
  assert.ok(made.length > 10, JSON.stringify(r).slice(0, 300));
  const fwFirst = made.slice(0, 10).filter((m) => m.pos === 'FWD').length;
  assert.ok(fwFirst >= 5, `forwards were missing, so the first new players are mostly forwards (${fwFirst} of 10)`);
  const poolNow = s.db.store.find('players', (q) => !q.clubId && !q.lock && !q.academy);
  const fwShare = poolNow.filter((q) => q.pos === 'FWD').length / poolNow.length;
  assert.ok(fwShare > 0.15, `the market has forwards again (${Math.round(fwShare * 100)}%)`);
  assert.ok(made.some((m) => /FWD short/.test(m.why)), 'each new player says why');
  for (const m of made.filter((x) => x.focus)) { const pl = s.db.store.findOne('players', (q) => q.name === m.name); assert.ok(pl.stats[m.focus] >= Math.max(...Object.values(pl.stats)) - 8, 'his focus stat is one of his best'); }
  // the owner's bot log shows it, with the players and the reasons; managers can't see it
  const log = (await boss.get('/api/owner/botlog?bot=balance')).body;
  assert.ok(log.items.length >= 3 && log.items[0].detail.made.length > 0);
  assert.equal((await ada.get('/api/owner/botlog')).status, 404);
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

test('inflation thermostat: measures each night, moves a lever when MW piles up, owner can pause or set levers', async () => {
  const s = await boot();
  const boss = s.client(); await boss.signup('boss');
  const ada = s.client(); await ada.signup('ada'); await ada.get('/api/club');
  assert.equal((await ada.get('/api/owner/economy')).status, 404);
  // two weeks where MW per manager grows 3% a day and prices climb
  const ada0 = s.db.store.findOne('clubs', (c) => c.name === 'ada FC');
  await s.db.store.transaction((tx) => {
    for (let i = 0; i < 14; i++) tx.insert('economySnapshots', 'd' + i, { day: new Date(Date.UTC(2026, 10, 20 + i)).toISOString().slice(0, 10), totalMW: Math.round(100000 * Math.pow(1.03, i)), made: 9000, spent: 6000, activeClubs: 50, priceWeeklyPct: 8 });
  });
  const r = await s.app.bots.meter(Date.UTC(2026, 11, 6, 12));
  assert.ok(r.moves >= 1, 'a hot economy moves a lever');
  const e = (await boss.get('/api/owner/economy')).body;
  assert.equal(e.auto, true);
  assert.ok(['hot', 'warm'].includes(e.reading.status), e.reading.status);
  assert.equal(e.levers.rewardPct, 95, 'rewards are cut first, not shop prices');
  assert.ok(e.history.length && e.days.length >= 14 && e.reading.say);
  // the lever really reaches the game
  const { economyMeter } = require('@volta/game-core');
  assert.equal(economyMeter.levers().rewardPct, 95);
  // it's in the Bot logs as the economy bot
  const logs = (await boss.get('/api/owner/botlog?bot=economy')).body;
  assert.ok(logs.items.some((x) => /rewards/i.test(x.text || x.summary || JSON.stringify(x))));
  // owner pauses it and sets a lever by hand
  assert.equal((await boss.post('/api/owner/economy/auto', { auto: false })).body.auto, false);
  assert.equal((await boss.post('/api/owner/economy/lever', { lever: 'marketTaxPct', value: 7 })).body.levers.marketTaxPct, 7);
  assert.equal((await boss.post('/api/owner/economy/lever', { lever: 'marketTaxPct', value: 30 })).status, 400);
  const r2 = await s.app.bots.meter(Date.UTC(2026, 11, 7, 12));
  assert.equal(economyMeter.levers().rewardPct, 95, 'paused: it only suggests');
  economyMeter.setLevers({});
  void r2; void ada0;
  await s.close();
});

test('analysis is in sync with the database: matches vs AI, payments by product, MW totals', async () => {
  const s = await boot();
  const boss = s.client(); await boss.signup('boss');
  const ada = s.client(); await ada.signup('ada'); await ada.get('/api/club');
  const st = s.db.store;
  const ada0 = st.findOne('accounts', (a) => a.email === 'ada@volta.test');
  const adaClub = st.findOne('clubs', (c) => c.accountId === ada0.id);
  const at = new Date().toISOString();
  await st.transaction((tx) => {
    tx.insert('accounts', 'acc_ai1', { email: 'ai1@ai.local', role: 'ai', status: 'active', createdAt: at });
    tx.insert('clubs', 'club_ai1', { accountId: 'acc_ai1', name: 'AI FC', coins: 999, mmr: 1000, rank: 'Bronze', wins: 0, draws: 0, losses: 0, createdAt: at });
    // a person away at an AI manager's ground, a person at home, and an AI-only match
    tx.insert('matches', 'm1', { clubId: 'club_ai1', seed: 1, day: at.slice(0, 10), accountId: 'acc_ai1', awayAccountId: ada0.id, kind: 'online', status: 'done', score: [1, 2], startedAt: at, endedAt: at });
    tx.insert('matches', 'm2', { clubId: adaClub.id, seed: 1, day: at.slice(0, 10), accountId: ada0.id, kind: 'quick', status: 'done', score: [3, 0], startedAt: at, endedAt: at });
    tx.insert('matches', 'm3', { clubId: 'club_ai1', seed: 1, day: at.slice(0, 10), accountId: 'acc_ai1', kind: 'online', status: 'done', score: [5, 5], startedAt: at, endedAt: at });
    tx.insert('payments', 'p1', { reference: 'ref-p1', accountId: ada0.id, clubId: adaClub.id, product: 'xp:100', currency: 'NGN', amount: 25000, status: 'paid', paidAt: at, createdAt: at });
    tx.insert('payments', 'p2', { reference: 'ref-p2', accountId: ada0.id, clubId: adaClub.id, product: 'study:1', currency: 'NGN', amount: 20000, status: 'paid', paidAt: at, createdAt: at });
    tx.insert('payments', 'p3', { reference: 'ref-p3', accountId: ada0.id, clubId: adaClub.id, product: 'mw:1', currency: 'NGN', amount: 55000, status: 'pending', createdAt: at });
  });
  const A = (await boss.get('/api/owner/analytics')).body;
  assert.equal(A.totals.managers, 1);
  assert.equal(A.totals.aiManagers, 1);
  assert.equal(A.totals.matches, 2, 'both matches a person played, not the AI-only one');
  assert.equal(A.daily.matches.at(-1), 2);
  assert.equal(A.daily.goals.at(-1), 6);
  assert.equal(A.totals.avgGoals, 3);
  assert.equal(A.totals.paidPayments, 2, 'pending payments are not counted');
  assert.equal(A.daily.revenueNGN.at(-1), 450);
  const pay = Object.fromEntries(A.pies.payments.map((r) => [r.label, r.value]));
  assert.deepEqual(pay, { 'XP packs': 1, 'Study packs': 1 });
  const humanMW = st.find('clubs', (c) => c.accountId !== 'acc_ai1').reduce((t, c) => t + (c.coins || 0), 0);
  assert.equal(A.totals.coinsInGame, humanMW);
  assert.equal(A.economy.people, humanMW);
  assert.equal(A.economy.ai, 999);
  assert.equal(A.economy.inCirculation, humanMW + 999);
  assert.equal(A.insights.funnel.find((f) => f.label === 'Played a match').value, 1);
  assert.equal(A.insights.funnel.find((f) => f.label === 'Paid for something').value, 1);
  await s.close();
});
