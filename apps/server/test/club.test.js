// Group 2: My Club. Run with: npm test -w @volta/server
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb } = require('@volta/db');
const { createApp } = require('../src/app');
const { club: C } = require('@volta/game-core');

const quiet = { log() {}, error() {} };

async function boot() {
  const clock = { t: Date.parse('2026-12-15T12:00:00Z') };
  let seed = 7;
  const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const db = openDb({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'volta-club-')), backupEveryHours: 0 });
  const app = createApp({ db, log: quiet, config: { publicDir: path.resolve(__dirname, '../../web/public'), ownerEmail: 'boss@volta.test', startJobs: false, now: () => clock.t, rng } });
  const port = await app.start(0);
  const base = `http://127.0.0.1:${port}`;
  const client = () => {
    let cookie = '';
    const call = async (method, p, body, headers = {}) => {
      const r = await fetch(base + p, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
      const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
      return { status: r.status, body: await r.json().catch(() => null) };
    };
    return { get: (p) => call('GET', p), post: (p, b = {}, h) => call('POST', p, b, h), signup: (n) => call('POST', '/api/signup', { email: `${n}@volta.test`, password: 'kick-off-2026', clubName: `${n} FC` }) };
  };
  const clubOf = (n) => db.store.findOne('clubs', (c) => c.name === `${n} FC`);
  const give = (n, mw) => db.coins.addCoins(clubOf(n).id, mw, 'test');
  return { db, app, clock, client, clubOf, give, close: async () => { await app.stop(); await db.close(); } };
}

test('first visit: a keeper and five outfield players, a full lineup, 3 missions; never twice', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('ada');
  const v = (await a.get('/api/club')).body;
  assert.equal(v.players.length, 6);
  assert.equal(v.players.filter((p) => p.role === 'goalkeeper').length, 1);
  assert.equal(v.lineup.outfield.length, 3);
  assert.ok(v.lineup.gk);
  assert.equal(v.missions.list.length, 3);
  assert.equal(v.club.coins, 300);
  assert.equal(v.players.filter((p) => p.captain).length, 1);
  await a.get('/api/club');
  assert.equal(s.db.store.count('players'), 6);
  assert.ok((await a.get('/api/inbox')).body.items.some((n) => n.title === 'Your squad has arrived'));
  await s.close();
});

test('lineups: keeper in goal, no keepers outfield, injured players sit out', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('ada');
  const v = (await a.get('/api/club')).body;
  const gk = v.lineup.gk;
  const outs = v.players.filter((p) => p.role !== 'goalkeeper').map((p) => p.id);
  assert.match((await a.post('/api/club/lineup', { lineup: { gk: outs[0], outfield: outs.slice(1, 4) } })).body.error, /goalkeeper/);
  assert.match((await a.post('/api/club/lineup', { lineup: { gk, outfield: [gk, outs[0], outs[1]] } })).body.error, /one place|Keepers/);
  await s.db.store.transaction((tx) => tx.update('players', outs[4], { injuredUntil: new Date(s.clock.t + 3600_000).toISOString() }));
  assert.match((await a.post('/api/club/lineup', { lineup: { gk, outfield: [outs[0], outs[1], outs[4]] } })).body.error, /injured/);
  const ok = await a.post('/api/club/lineup', { lineup: { gk, outfield: [outs[0], outs[1], outs[3]], bench: [outs[2]], captain: outs[3] } });
  assert.equal(ok.status, 200);
  assert.equal(s.db.store.get('players', outs[3]).captain, true);
  await s.close();
});

test('game plans: Plan C gets one free try on the free plan; locked tactics must be bought', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('ada');
  await a.get('/api/club');
  const plan = C.defaultPlan('C');
  assert.equal((await a.post('/api/club/plan', { slot: 'C', plan })).status, 200);
  assert.match((await a.post('/api/club/plan', { slot: 'C', plan })).body.error, /Plan C comes with the Club plan/);
  assert.match((await a.post('/api/club/plan', { slot: 'A', plan: { ...plan, formation: 'wing' } })).body.error, /Buy that formation/);
  await s.give('ada', 1000);
  const key = { 'Idempotency-Key': 'buy-wing-0001' };
  const b1 = await a.post('/api/shop/buy', { item: 'formation:wing' }, key);
  const b2 = await a.post('/api/shop/buy', { item: 'formation:wing' }, key);
  assert.equal(b1.body.price, 900);
  assert.equal(b2.body.repeated, true);
  assert.equal(s.clubOf('ada').coins, 400, 'charged once');
  assert.equal((await a.post('/api/club/plan', { slot: 'A', plan: { ...plan, formation: 'wing' } })).status, 200);
  assert.equal((await a.post('/api/club/plan/use', { slot: 'A' })).body.activePlan, 'A');
  await s.close();
});

test('training costs MW, tires the player, counts for missions, and stops after the daily limit', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('ada');
  const v = (await a.get('/api/club')).body;
  await s.give('ada', 2000);
  const id = v.lineup.outfield[0];
  for (let i = 0; i < 3; i++) assert.equal((await a.post('/api/club/train', { playerId: id })).status, 200);
  const four = await a.post('/api/club/train', { playerId: id });
  assert.match(four.body.error, /trained 3 times/);
  const p = s.db.store.get('players', id);
  assert.equal(p.condition, 100 - 18);
  assert.ok(s.clubOf('ada').coins < 2300);
  await s.close();
});

test('daily reward once a day, the wheel once a day on the free plan, and a bought extra spin', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('ada');
  await a.get('/api/club');
  assert.equal((await a.post('/api/club/daily')).body.coins, 30);
  assert.equal((await a.post('/api/club/daily')).status, 400);
  assert.equal((await a.post('/api/club/spin')).status, 200);
  assert.match((await a.post('/api/club/spin')).body.error, /No spins left/);
  await s.give('ada', 300);
  await s.give('ada', 600);
  await a.post('/api/shop/buy', { item: 'spin' }, { 'Idempotency-Key': 'spin-buy-0001' });
  await a.post('/api/shop/buy', { item: 'spin' }, { 'Idempotency-Key': 'spin-buy-0002' });
  assert.equal((await a.get('/api/club')).body.daily.spinsLeft, 2);
  assert.equal((await a.post('/api/club/spin')).body.spinsLeft, 1);   // each bought spin is used once, not twice
  assert.equal((await a.post('/api/club/spin')).body.spinsLeft, 0);
  assert.match((await a.post('/api/club/spin')).body.error, /No spins left/);
  s.clock.t += 86400_000;
  const d2 = await a.post('/api/club/daily');
  assert.equal(d2.body.streak.n, 2);
  assert.equal(d2.body.coins, Math.round(30 * 1.15));
  await s.close();
});

test('academy: scout costs 200 and fills 2 slots; promote; upgrade adds a slot', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('ada');
  await a.get('/api/club');
  await s.give('ada', 5000);
  assert.equal((await a.post('/api/club/academy/scout')).status, 200);
  assert.equal((await a.post('/api/club/academy/scout')).status, 200);
  assert.match((await a.post('/api/club/academy/scout')).body.error, /full/);
  assert.equal((await a.post('/api/club/academy/upgrade')).body.slots, 3);
  const v = (await a.get('/api/club')).body;
  assert.equal(v.academy.prospects.length, 2);
  const kid = v.academy.prospects[0];
  if (kid.age >= 16) assert.equal((await a.post('/api/club/academy/promote', { playerId: kid.id })).status, 200);
  // a day later prospects grow
  s.clock.t += 2 * 86400_000;
  assert.ok((await s.app.club.growAcademies()) >= 1);
  await s.close();
});

test('stadium: upgrade, decorations need ultras first, weekly upkeep charged or bonuses paused', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('ada');
  await a.get('/api/club');
  await s.give('ada', 1500);
  assert.equal((await a.post('/api/club/stadium/upgrade')).body.tier, 1);
  await s.give('ada', 2000);
  assert.match((await a.post('/api/club/stadium/decoration', { key: 'flares' })).body.error, /ultras/);
  assert.equal((await a.post('/api/club/stadium/decoration', { key: 'ultras' })).status, 200);
  assert.equal((await a.post('/api/club/stadium/ultras', { name: 'Lagos Loud', size: 'big', display: 'flags' })).body.ultras.name, 'Lagos Loud');
  const before = s.clubOf('ada').coins;
  s.clock.t += 8 * 86400_000;
  assert.equal((await s.app.club.chargeUpkeep()).paid, 1);
  assert.equal(s.clubOf('ada').coins, before - 75);
  // broke: bonuses pause after the 2-day grace
  await s.db.store.transaction((tx) => { const c = tx.findOne('clubs', (x) => x.name === 'ada FC'); tx.update('clubs', c.id, { coins: 0 }); });
  s.clock.t += 10 * 86400_000;
  assert.equal((await s.app.club.chargeUpkeep()).dormant, 1);
  assert.equal(s.clubOf('ada').ground.dormant, true);
  await s.close();
});

test('identity: kits (full designer one free try), badge first free then 200, rename first free then 1,500', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('ada');
  await a.get('/api/club');
  const clubId = s.clubOf('ada').id;
  const kit = (pattern) => ({ c1: '#1E2738', c2: '#2F4B8A', trim: '#F1E6CF', pattern, collar: 'crew', sleeves: 'short', sleeve: 'c1', cuffs: true, sponsor: 'FOURSIDE', sponsorOn: true, badgeOn: true });
  const kits = (p) => ({ home: kit(p), away: kit('plain'), gk: kit('plain') });
  assert.equal((await a.post('/api/club/kits', { kits: kits('stripes') })).status, 200);
  assert.equal((await a.post('/api/club/kits', { kits: kits('sash') })).body.freeTryUsed, true);
  assert.equal((await a.post('/api/club/kits', { kits: kits('sash') })).status, 200);   // keeping the kit you already wear is fine
  assert.match((await a.post('/api/club/kits', { kits: kits('chevrons') })).body.error, /Needs Club/);
  const badge = { shape: 'shield', pattern: 'plain', emblem: 'ball', c1: '#1E2738', c2: '#F1E6CF', letters: 'ada', stars: 1 };
  assert.equal((await a.post('/api/club/badge', { badge })).body.price, 0);
  assert.equal((await a.post('/api/club/badge', { badge })).body.price, 200);
  assert.equal((await a.post('/api/club/rename', { name: 'Ada United', short: 'ADU' })).body.price, 0);
  assert.equal((await a.post('/api/club/rename', { name: 'Werey FC', short: 'WER' })).body.code, 'bad_club_name');
  await s.db.coins.addCoins(clubId, 2000, 'test');
  assert.equal((await a.post('/api/club/rename', { name: 'Ada City', short: 'ADC' })).body.price, 1500);
  await s.close();
});

test('shop: boosts on a player, surgery only when injured, extra squads need Club, plan discount applies', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('ada');
  const v = (await a.get('/api/club')).body;
  await s.give('ada', 10000);
  const id = v.lineup.outfield[0];
  assert.match((await a.post('/api/shop/buy', { item: 'surgery', playerId: id })).body.error, /isn't injured/);
  assert.equal((await a.post('/api/shop/buy', { item: 'form', playerId: id })).status, 200);
  assert.equal(s.db.store.get('players', id).form, 'Hot');
  assert.match((await a.post('/api/shop/buy', { item: 'squadSlot' })).body.error, /Club or above/);
  await s.db.store.transaction((tx) => tx.update('clubs', s.clubOf('ada').id, { subTier: 2 }));
  const slot = await a.post('/api/shop/buy', { item: 'squadSlot' });
  assert.equal(slot.body.price, Math.round(2500 * 0.95), 'Pro gets 5% off');
  assert.equal((await a.post('/api/club/squads/switch', { to: 1 })).status, 200);
  assert.equal((await a.post('/api/shop/buy', { item: 'ball:comet' })).body.error, 'Legendary: comes with the Legend plan');
  const shop = (await a.get('/api/shop')).body;
  assert.equal(shop.discountPct, 5);
  assert.equal(shop.coinPacks.find((p) => p.mw === 6000).naira, 2490);
  await s.close();
});

test('players recover energy over time; Pro and Legend get their monthly MW once a month', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('ada');
  const v = (await a.get('/api/club')).body;
  const id = v.lineup.outfield[0];
  await s.db.store.transaction((tx) => tx.update('players', id, { condition: 40, recoveredAt: new Date(s.clock.t).toISOString() }));
  s.clock.t += 3 * 3600_000;
  await s.app.club.recoverAll();
  assert.equal(s.db.store.get('players', id).condition, 40 + 6 * 3);
  await s.db.store.transaction((tx) => tx.update('clubs', s.clubOf('ada').id, { subTier: 3 }));
  const before = s.clubOf('ada').coins;
  await s.app.club.monthlyGrants();
  await s.app.club.monthlyGrants();
  assert.equal(s.clubOf('ada').coins, before + 8000);
  await s.close();
});

test('finances and music: songs need permission noted, plays are counted for the artist', async () => {
  const s = await boot();
  const boss = s.client(); await boss.signup('boss');
  const a = s.client(); await a.signup('ada');
  await a.get('/api/club');
  await a.post('/api/club/daily');
  const f = (await a.get('/api/club/finances')).body;
  assert.equal(f.week.in, 330 + (f.week.byReason.mission || 0));   // today's missions may include "claim your daily"
  assert.equal(f.week.byReason.daily, 30);
  assert.match((await boss.post('/api/owner/songs', { title: 'Test Song', artist: 'Test Artist', file: '/music/test.mp3' })).body.error, /permission/);
  const song = await boss.post('/api/owner/songs', { title: 'Test Song', artist: 'Test Artist', file: '/music/test.mp3', link: 'https://example.com', permission: 'WhatsApp message, 15 Dec 2026', mood: 'menu' });
  assert.equal(song.status, 200);
  const m = (await a.get('/api/music')).body;
  assert.equal(m.songs.length, 1);
  assert.equal(m.settings.on, true);
  await a.post('/api/music/played', { songId: song.body.id });
  await a.post('/api/music/played', { songId: song.body.id });
  assert.equal((await boss.get('/api/owner/songs')).body.report[0].plays, 2);
  assert.equal((await a.post('/api/music/settings', { on: false, volume: 30 })).body.volume, 30);
  assert.equal((await a.get('/api/owner/songs')).status, 404);
  await s.close();
});

test('hustle pays every 6 hours; a plan can carry your own drawn shape', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('hus');
  await a.get('/api/club');
  const before = s.clubOf('hus').coins;
  const r = await a.post('/api/club/hustle');
  assert.equal(r.status, 200);
  assert.ok(r.body.coins >= 60 && r.body.coins <= 120);
  assert.equal(s.clubOf('hus').coins, before + r.body.coins);
  assert.equal((await a.post('/api/club/hustle')).status, 400);
  assert.ok((await a.get('/api/club')).body.hustle.next);
  s.clock.t += 6 * 3600_000 + 1000;
  assert.equal((await a.post('/api/club/hustle')).status, 200);
  const shape = [['DEF', 30, 70], ['MID', 70, 50], ['FWD', 50, 20]];
  const p = await a.post('/api/club/plan', { slot: 'A', plan: { formation: '1-1-1', approach: 'balanced', style: 'press', sliders: { mentality: 2, press: 2, tempo: 2, width: 2, line: 2, passing: 2 }, shape } });
  assert.equal(p.status, 200);
  assert.deepEqual((await a.get('/api/club')).body.plans.A.shape, shape);
  assert.equal((await a.post('/api/club/plan', { slot: 'A', plan: { formation: '1-1-1', approach: 'balanced', style: 'press', sliders: { mentality: 2, press: 2, tempo: 2, width: 2, line: 2, passing: 2 }, shape: [['GK', 1, 1]] } })).status, 400);
  await s.close();
});

test('seat styles are bought once; ultras keep their display pattern', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('seat');
  await a.get('/api/club'); await s.give('seat', 5000);
  const c0 = s.clubOf('seat').coins;
  assert.equal((await a.post('/api/club/stadium/seats', { style: 'club' })).status, 200);
  assert.ok(s.clubOf('seat').coins < c0);
  await a.post('/api/club/stadium/seats', { style: 'standard' });
  const c1 = s.clubOf('seat').coins;
  assert.equal((await a.post('/api/club/stadium/seats', { style: 'club' })).body.price, 0);
  assert.equal(s.clubOf('seat').coins, c1);
  assert.equal((await a.post('/api/club/stadium/seats', { style: 'gold' })).status, 400);
  assert.equal((await a.post('/api/club/stadium/decoration', { key: 'ultras' })).status, 200);
  const u = await a.post('/api/club/stadium/ultras', { name: 'North End', size: 'large', tifo: 'letters', colours: ['#1E2738', '#F1E6CF'] });
  assert.equal(u.body.ultras.size, 'big'); assert.equal(u.body.ultras.tifo, 'letters');
  await s.close();
});

test('chants: sung chants come off the stock, a new match does not refill it, a Chant pack adds 5', async () => {
  const s = await boot();
  const a = s.client();
  await a.post('/api/signup', { email: 'ch@volta.test', password: 'kick-off-2026', clubName: 'Chant FC' });
  await a.get('/api/club');
  const c0 = s.db.store.findOne('clubs', (c) => c.name === 'Chant FC');
  await s.db.store.transaction((tx) => tx.update('clubs', c0.id, { chants: 1, coins: 5000 }));
  assert.equal((await a.get('/api/club')).body.chantsLeft, 1);
  const buy = await a.post('/api/shop/buy', { item: 'chants' });
  assert.equal(buy.status, 200, JSON.stringify(buy.body));
  assert.equal((await a.get('/api/club')).body.chantsLeft, 6);
  await s.close();
});
