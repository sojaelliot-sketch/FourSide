// Rebuild phase 4: savings, loans, chant, achievements, Hall of Fame.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb } = require('@volta/db');
const { createApp } = require('../src/app');

async function boot() {
  const clock = { t: Date.parse('2026-12-15T12:00:00Z') };
  const db = openDb({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'volta-life-')), backupEveryHours: 0 });
  const app = createApp({ db, log: { log() {}, error: (...a) => process.env.DBG && console.error(...a) }, config: { publicDir: path.resolve(__dirname, '../../web/public'), startJobs: false, now: () => clock.t } });
  const port = await app.start(0);
  const base = `http://127.0.0.1:${port}`;
  const client = () => {
    let cookie = '';
    const call = async (method, p, body) => {
      const r = await fetch(base + p, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
      return { status: r.status, body: await r.json().catch(() => null) };
    };
    return { get: (p) => call('GET', p), post: (p, b = {}) => call('POST', p, b), signup: (n) => call('POST', '/api/signup', { email: `${n}@volta.test`, password: 'kick-off-2026', clubName: `${n} FC` }) };
  };
  const clubOf = (n) => db.store.findOne('clubs', (c) => c.name === `${n} FC`);
  return { db, app, clock, client, clubOf, close: async () => { await app.stop(); await db.close(); } };
}

test('savings: deposit, 1% a day interest (capped), withdraw', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('sav'); await a.get('/api/club');
  s.db.coins.addCoins(s.clubOf('sav').id, 30000, 'test');
  assert.equal((await a.post('/api/club/savings/deposit', { amount: 5000 })).status, 200);
  await s.app.life.payInterest();
  assert.equal(s.clubOf('sav').savings.amount, 5050);
  await s.app.life.payInterest();   // same day: paid once
  assert.equal(s.clubOf('sav').savings.amount, 5050);
  await a.post('/api/club/savings/deposit', { amount: 25000 });
  s.clock.t += 86_400_000; await s.app.life.payInterest();
  assert.equal(s.clubOf('sav').savings.amount, 30050 + 200);
  const before = s.clubOf('sav').coins;
  assert.equal((await a.post('/api/club/savings/withdraw', { amount: 250 })).status, 200);
  assert.equal(s.clubOf('sav').coins, before + 250);
  assert.equal((await a.post('/api/club/savings/withdraw', { amount: 10 ** 9 })).status, 400);
  await s.close();
});

test('bank loan: limit, fee, one at a time, collected when due', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('bor'); await a.get('/api/club');
  const v = (await a.get('/api/club/life')).body;
  assert.ok(v.bank.limit >= 500);
  const r = await a.post('/api/club/loans/bank', { amount: 500 });
  assert.equal(r.status, 200); assert.equal(r.body.owed, 550);
  assert.equal((await a.post('/api/club/loans/bank', { amount: 100 })).status, 400);
  assert.equal((await a.get('/api/club/life')).body.owe, 550);
  s.clock.t += 8 * 86_400_000;
  const coins = s.clubOf('bor').coins;
  await s.app.life.collectDue();
  const l = s.db.store.findOne('loans', (x) => x.borrowerId === s.clubOf('bor').id);
  assert.equal(l.paid, Math.min(550, coins));
  await s.close();
});

test('friend loans need friends; offer, accept, repay pays the lender', async () => {
  const s = await boot();
  const a = s.client(), b = s.client(); await a.signup('len'); await b.signup('tak'); await a.get('/api/club'); await b.get('/api/club');
  const A = s.clubOf('len'), B = s.clubOf('tak');
  s.db.coins.addCoins(A.id, 2000, 'test');
  assert.equal((await a.post('/api/club/loans/offer', { clubId: B.id, amount: 1000, pct: 10, days: 5 })).status, 400);
  s.db.store.transaction((tx) => tx.insert('friends', 'f1', { from: A.id, to: B.id, status: 'accepted', acceptedAt: new Date().toISOString() }));
  const o = await a.post('/api/club/loans/offer', { clubId: B.id, amount: 1000, pct: 10, days: 5 });
  assert.equal(o.status, 200);
  const aCoins = s.clubOf('len').coins;
  assert.equal((await b.post('/api/club/loans/answer', { loanId: o.body.loanId, accept: true })).status, 200);
  assert.equal(s.clubOf('len').coins, aCoins - 1000);
  s.db.coins.addCoins(B.id, 500, 'test');
  const rp = await b.post('/api/club/loans/repay', { loanId: o.body.loanId });
  assert.equal(rp.body.paid, 1100); assert.equal(rp.body.done, true);
  assert.equal(s.clubOf('len').coins, aCoins + 100);
  await s.close();
});

test('loans over 1,000 need collateral (players or stadium); it is locked, freed on repay, taken when unpaid', async () => {
  const s = await boot();
  const a = s.client(), b = s.client(); await a.signup('col'); await b.signup('frd'); await a.get('/api/club'); await b.get('/api/club');
  const A = s.clubOf('col'), B = s.clubOf('frd');
  // a real squad value for a bigger bank limit, and a stadium
  await s.db.store.transaction((tx) => { for (const p of tx.find('players', (x) => x.clubId === A.id)) tx.update('players', p.id, { rarity: 'Elite', stats: Object.fromEntries(Object.keys(p.stats).map((k) => [k, 88])) }); tx.update('clubs', A.id, { ground: { ...(tx.get('clubs', A.id).ground || {}), tier: 2 } }); });
  const v = (await a.get('/api/club/life')).body;
  assert.ok(v.collateral.stadium && v.collateral.stadium.value === 3000, JSON.stringify(v.collateral.stadium));
  assert.equal(v.bank.max, 10000);
  const amt = 2000;
  const no = await a.post('/api/club/loans/bank', { amount: amt });
  assert.equal(no.status, 400); assert.match(no.body.error, /collateral/);
  // players: pick enough to cover what you'd owe
  const owed = amt + Math.ceil(amt / 10);
  const pick = []; let tot = 0; for (const p of v.collateral.players) { if (tot >= owed) break; pick.push(p.id); tot += p.value; }
  const ok = await a.post('/api/club/loans/bank', { amount: amt, collateral: { players: pick } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const pledged = s.db.store.get('players', pick[0]);
  assert.equal(pledged.lock.kind, 'loan');
  assert.equal((await a.post('/api/market/list', { playerId: pick[0], price: 500 })).status, 400, 'a pledged player can\'t be listed');
  // unpaid: overdue, then 3 days later the bank takes the players
  await s.db.store.transaction((tx) => tx.update('clubs', A.id, { coins: 0 }));
  s.clock.t += 8 * 86_400_000; await s.app.life.collectDue();
  s.clock.t += 3 * 86_400_000; await s.app.life.collectDue();
  const l = s.db.store.findOne('loans', (x) => x.borrowerId === A.id);
  assert.equal(l.status, 'seized');
  assert.equal(s.db.store.get('players', pick[0]).clubId, null, 'to the free-agent pool');
  for (const id of pick) assert.equal(s.db.store.get('players', id).clubId, null, 'every pledged player is sold');
  assert.ok(l.soldFor >= owed, 'sold for at least what was owed, all kept');
  // friend loan over 1,000: the borrower pledges the stadium when accepting; repaying frees it
  s.db.store.transaction((tx) => tx.insert('friends', 'f2', { from: A.id, to: B.id, status: 'accepted', acceptedAt: new Date().toISOString() }));
  await s.db.store.transaction((tx) => tx.update('clubs', B.id, { coins: 5000, ground: { ...(tx.get('clubs', B.id).ground || {}), tier: 2 } }));
  const o = await b.post('/api/club/loans/offer', { clubId: A.id, amount: 1500, pct: 10, days: 5 });
  assert.equal(o.status, 200, JSON.stringify(o.body));
  assert.equal((await a.post('/api/club/loans/answer', { loanId: o.body.loanId, accept: true })).status, 400);
  const acc = await a.post('/api/club/loans/answer', { loanId: o.body.loanId, accept: true, collateral: { stadium: true } });
  assert.equal(acc.status, 200, JSON.stringify(acc.body));
  assert.equal((await a.get('/api/club/life')).body.collateral.stadium, null, 'pledged stadium is not offered again');
  s.db.coins.addCoins(A.id, 500, 'test');
  const rp = await a.post('/api/club/loans/repay', { loanId: o.body.loanId });
  assert.equal(rp.body.done, true, JSON.stringify(rp.body));
  assert.ok((await a.get('/api/club/life')).body.collateral.stadium, 'freed after repaying');
  await s.close();
});

test('chant is checked; achievements pay once', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('cha'); await a.get('/api/club');
  assert.equal((await a.post('/api/club/chant', { chant: 'ab' })).status, 400);
  assert.equal((await a.post('/api/club/chant', { chant: 'Eko oni baje, Fourside!' })).status, 200);
  const c0 = s.clubOf('cha').coins;
  const v = (await a.get('/api/club/life')).body;
  assert.equal(v.chant, 'Eko oni baje, Fourside!');
  assert.ok(v.achievements.list.find((x) => x.key === 'chant').done);
  assert.equal(s.clubOf('cha').coins, c0 + 50);
  await a.get('/api/club/life');
  assert.equal(s.clubOf('cha').coins, c0 + 50);
  assert.ok(Array.isArray(v.hallOfFame) && Array.isArray(v.trophies));
  await s.close();
});
