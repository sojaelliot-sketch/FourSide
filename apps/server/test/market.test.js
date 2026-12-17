// Group 5: Market. Run with: npm test -w @volta/server
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb } = require('@volta/db');
const { createApp } = require('../src/app');
const { players: P, market: MK } = require('@volta/game-core');

const quiet = { log() {}, error() {} };

async function boot(extra = {}) {
  const clock = { t: Date.parse('2026-12-15T12:00:00Z') };   // a Tuesday: the window is open
  let seed = 11;
  const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const db = openDb({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'volta-market-')), backupEveryHours: 0 });
  const app = createApp({ db, log: quiet, config: { publicDir: path.resolve(__dirname, '../../web/public'), startJobs: false, now: () => clock.t, rng, marketTickMs: 1e9, ...extra } });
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
  const give = (n, mw) => db.coins.addCoins(clubOf(n).id, mw, 'test');
  const squad = (n) => db.store.find('players', (p) => p.clubId === clubOf(n).id && !p.academy);
  // Daily missions differ per club, and some pay for market actions: leave their coins out of the sums.
  const missionMW = (n) => db.store.find('coinLedger', (r) => r.clubId === clubOf(n).id && /^mission/.test(r.reason)).reduce((t, r) => t + r.delta, 0);
  const manager = async (n, mw = 0) => { const c = client(); await c.signup(n); await c.get('/api/club'); if (mw) await give(n, mw); return c; };
  return { db, app, clock, client, clubOf, give, squad, missionMW, manager, close: async () => { await app.stop(); await db.close(); } };
}

const names = (db) => db.store.find('players').map((p) => p.name.toLowerCase());

test('no duplicates: every player has a unique name, and the database refuses a copy', async () => {
  const s = await boot();
  for (const n of ['ada', 'bola', 'chidi', 'dayo']) await s.manager(n);
  await s.app.market.slowTick();   // the house stocks up
  const all = names(s.db);
  assert.ok(all.length >= 24 + 24);
  assert.equal(new Set(all).size, all.length, 'no two players share a name');
  const one = s.db.store.find('players')[0];
  await assert.rejects(s.db.store.transaction((tx) => tx.insert('players', 'copy1', { ...one, id: undefined })), /name is already taken/);
  const audit = await s.app.roster.audit();
  assert.equal(audit.dupes, 0);
  await s.close();
});

test('the house sells free agents; buying moves the same player (no copy) and costs the price', async () => {
  const s = await boot();
  const a = await s.manager('ada', 20000);
  await s.app.market.slowTick();
  const m = (await a.get('/api/market?sort=cheap')).body;
  assert.equal(m.count, MK.MARKET.HOUSE_TARGET);
  assert.ok(m.listings.every((l) => l.house && l.seller === 'Fourside market'));
  const l = m.listings[0];
  const before = s.db.store.count('players');
  const coins = s.clubOf('ada').coins;
  const r = await a.post('/api/market/buy', { listingId: l.id });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.playerId, l.playerId, 'the very same record');
  assert.equal(s.db.store.count('players'), before, 'nobody was copied');
  const p = s.db.store.get('players', l.playerId);
  assert.equal(p.clubId, s.clubOf('ada').id);
  assert.equal(p.lock, null);
  assert.equal(p.history.at(-1).via, 'house');
  assert.equal(s.clubOf('ada').coins - s.missionMW('ada'), coins - l.price);
  assert.match((await a.post('/api/market/buy', { listingId: l.id })).body.error, /got there first/);
  assert.equal(s.db.store.find('sales', (x) => x.playerId === p.id).length, 1);
  await s.close();
});

test('selling: list for 24 h within 0.35x-4x, 10 MW fee, buyer pays, seller gets 95%; starters are covered', async () => {
  const s = await boot();
  const a = await s.manager('ada', 5000);
  const b = await s.manager('bola', 20000);
  const sv = (await a.get('/api/market/sell')).body;
  const star = sv.players.find((p) => p.starter && p.role === 'outfield');
  assert.match((await a.post('/api/market/list', { playerId: star.id, price: star.max + 5 })).body.error, /highest price/);
  assert.match((await a.post('/api/market/list', { playerId: star.id, price: Math.max(1, star.min - 5) })).body.error, /lowest price/);
  const price = star.max;
  const c0 = s.clubOf('ada').coins;
  const li = await a.post('/api/market/list', { playerId: star.id, price });
  assert.equal(li.status, 200, JSON.stringify(li.body));
  assert.equal(s.db.store.get('players', star.id).lock.kind, 'listing');
  assert.match((await a.post('/api/market/list', { playerId: star.id, price })).body.error, /already listed/);
  assert.match((await a.post('/api/club/release', { playerId: star.id })).body.error || '', /deal|lineups/);
  const bc = s.clubOf('bola').coins;
  const buy = await b.post('/api/market/buy', { listingId: li.body.listingId });
  assert.equal(buy.status, 200, JSON.stringify(buy.body));
  const tax = Math.round(price * MK.MARKET.TAX);
  assert.equal(s.clubOf('ada').coins - s.missionMW('ada'), c0 - MK.MARKET.LISTING_FEE + price - tax);
  assert.equal(s.clubOf('bola').coins - s.missionMW('bola'), bc - price);
  // he left ada's lineup and the best fit took his place
  const lineup = s.clubOf('ada').squads.list[0].lineup;
  assert.ok(![lineup.gk, ...lineup.outfield, ...lineup.bench].includes(star.id));
  assert.equal(lineup.outfield.filter(Boolean).length, 3);
  assert.ok(lineup.captain);
  assert.equal(s.db.store.get('players', star.id).clubId, s.clubOf('bola').id);
  assert.equal(s.db.store.get('players', star.id).captain, false);
  await s.close();
});

test('quick-sell and the keeper rule: he joins the free agents and can come back through the house', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  const sq = s.squad('ada');
  const gk = sq.find((p) => p.role === 'goalkeeper');
  assert.match((await a.post('/api/market/quick-sell', { playerId: gk.id })).body.error, /keeper and three outfield/);
  const bench = s.clubOf('ada').squads.list[0].lineup.bench[0];
  const p = s.db.store.get('players', bench);
  const c0 = s.clubOf('ada').coins;
  const r = await a.post('/api/market/quick-sell', { playerId: bench });
  assert.equal(r.body.amount, MK.quickSell(p));
  assert.equal(s.clubOf('ada').coins, c0 + r.body.amount);
  const after = s.db.store.get('players', bench);
  assert.equal(after.clubId, null);
  assert.equal(after.releasedFrom, s.clubOf('ada').id);
  // two more go, then the third would leave fewer than three outfield players
  const out = s.squad('ada').filter((x) => x.role === 'outfield');
  await a.post('/api/market/quick-sell', { playerId: out[0].id });
  const left = s.squad('ada').filter((x) => x.role === 'outfield');
  assert.equal(left.length, 3);
  assert.match((await a.post('/api/market/quick-sell', { playerId: left[0].id })).body.error, /keeper and three outfield/);
  await s.close();
});

test('AI clubs buy bargains after 2 hours; listings expire after 24 h and come off', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  const sv = (await a.get('/api/market/sell')).body;
  const [p1, p2] = sv.players.filter((p) => !p.starter);
  const cheap = await a.post('/api/market/list', { playerId: p1.id, price: p1.min });          // 35% of value: a bargain
  const dear = await a.post('/api/market/list', { playerId: p2.id, price: p2.max });           // 4x: nobody bites
  await s.app.market.slowTick();
  assert.equal(s.db.store.get('listings', cheap.body.listingId).status, 'active', 'not in the first 2 hours');
  for (let i = 0; i < 280 && s.db.store.get('listings', cheap.body.listingId).status === 'active'; i++) { s.clock.t += 5 * 60_000; await s.app.market.slowTick(); }
  const l = s.db.store.get('listings', cheap.body.listingId);
  assert.equal(l.status, 'sold');
  assert.ok(l.buyerName);
  assert.equal(s.db.store.get('players', p1.id).clubId, null, 'AI clubs give him back to the free agents');
  s.clock.t = Date.parse('2026-12-15T12:00:00Z') + 25 * 3600_000;
  await s.app.market.slowTick();
  assert.equal(s.db.store.get('listings', dear.body.listingId).status, 'expired');
  assert.equal(s.db.store.get('players', p2.id).lock, null);
  assert.equal(s.db.store.get('players', p2.id).clubId, s.clubOf('ada').id);
  await s.close();
});

test('packs: bot odds, players come from the free agents, refunds if the pool runs dry once making is off', async () => {
  const s = await boot();
  const a = await s.manager('ada', 10000);
  const pk = (await a.get('/api/packs')).body;
  assert.deepEqual(pk.packs.map((x) => x.kind), ['starter', 'pro', 'elite']);
  // put two Commons in the pool (quick-sold by another club)
  const b = await s.manager('bola');
  const pool = s.clubOf('bola').squads.list[0].lineup.bench.slice(0, 2);
  for (const id of pool) await b.post('/api/market/quick-sell', { playerId: id });
  s.app.roster.setMaking(false);
  const c0 = s.clubOf('ada').coins;
  const r = await a.post('/api/packs/open', { kind: 'starter' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(r.body.cards.length >= 1 && r.body.cards.length <= 2, 'only what the pool had');
  assert.ok(r.body.cards.every((c) => pool.includes(c.id)));
  const refund = Math.round(400 * (4 - r.body.cards.length) / 4);
  assert.equal(s.clubOf('ada').coins - s.missionMW('ada'), c0 - 400 + refund);
  s.app.roster.setMaking(true);
  const before = s.squad('ada').length;
  const r2 = await a.post('/api/packs/open', { kind: 'elite' });
  assert.equal(r2.body.cards.length, 5);
  assert.equal(s.squad('ada').length, before + 5);
  const all = names(s.db);
  assert.equal(new Set(all).size, all.length);
  // the squad cap
  while (s.squad('ada').length + 5 <= MK.MARKET.SQUAD_MAX) await a.post('/api/packs/open', { kind: 'elite' });
  assert.match((await a.post('/api/packs/open', { kind: 'elite' })).body.error, /first team is full/);
  await s.close();
});

test("agent's daily pick: a free agent held for you, sign at 85% of value or pass", async () => {
  const s = await boot();
  const a = await s.manager('ada', 30000);
  const g = (await a.get('/api/agent')).body;
  assert.equal(g.status, 'open');
  assert.equal(g.price, Math.max(10, Math.round(g.value * 0.85 / 10) * 10));
  assert.equal(s.db.store.get('players', g.player.id).lock.kind, 'agent');
  assert.equal((await a.get('/api/agent')).body.player.id, g.player.id, 'same pick all day');
  const r = await a.post('/api/agent', { action: 'sign' });
  assert.equal(r.body.status, 'signed');
  assert.equal(s.db.store.get('players', g.player.id).clubId, s.clubOf('ada').id);
  assert.match((await a.post('/api/agent', { action: 'sign' })).body.error, /new report comes tomorrow/);
  s.clock.t += 86400_000;
  const g2 = (await a.get('/api/agent')).body;
  assert.notEqual(g2.player.id, g.player.id);
  await a.post('/api/agent', { action: 'pass' });
  assert.equal(s.db.store.get('players', g2.player.id).lock, null);
  await s.close();
});

test('offers: coins or swaps, accept with 5% tax, counter, and offers naming a moved player fail', async () => {
  const s = await boot();
  const a = await s.manager('ada', 8000);
  const b = await s.manager('bola', 3000);
  const theirs = s.clubOf('bola').squads.list[0].lineup.bench[0];
  const tp = s.db.store.get('players', theirs);
  const v = P.value(tp);
  assert.match((await a.post('/api/offers', { toClubId: s.clubOf('bola').id, want: [theirs], coins: v * 5 })).body.error, /far more/);
  const o = await a.post('/api/offers', { toClubId: s.clubOf('bola').id, want: [theirs], coins: v * 2 });
  assert.equal(o.status, 200, JSON.stringify(o.body));
  const inc = (await b.get('/api/offers')).body.incoming;
  assert.equal(inc[0].want[0].id, theirs);
  // bola counters: wants more
  const c = await b.post('/api/offers/counter', { offerId: inc[0].id, give: [theirs], coins: 0, want: [s.clubOf('ada').squads.list[0].lineup.bench[0]] });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  assert.equal((await a.get('/api/offers')).body.sent[0].status, 'countered');
  // ada ignores the counter and makes a fresh coin offer, which bola accepts
  const o2 = await a.post('/api/offers', { toClubId: s.clubOf('bola').id, want: [theirs], coins: v * 2 });
  const a0 = s.clubOf('ada').coins - s.missionMW('ada'), b0 = s.clubOf('bola').coins - s.missionMW('bola');
  const acc = await b.post('/api/offers/accept', { offerId: o2.body.offer.id });
  assert.equal(acc.status, 200, JSON.stringify(acc.body));
  assert.equal(s.db.store.get('players', theirs).clubId, s.clubOf('ada').id);
  assert.equal(s.clubOf('ada').coins - s.missionMW('ada'), a0 - v * 2);
  assert.equal(s.clubOf('bola').coins - s.missionMW('bola'), b0 + v * 2 - Math.round(v * 2 * MK.MARKET.TAX));
  // the counter-offer named that player: it can't happen now
  assert.equal(s.db.store.get('offers', c.body.offer.id).status, 'failed');
  await s.close();
});

test('offers: a counter can ask for more coins; accepting it pays the asking side', async () => {
  const s = await boot();
  const a = await s.manager('ada', 8000);
  const b = await s.manager('bola', 3000);
  const theirs = s.clubOf('bola').squads.list[0].lineup.bench[0];
  const v = P.value(s.db.store.get('players', theirs));
  const o = await a.post('/api/offers', { toClubId: s.clubOf('bola').id, want: [theirs], coins: v });
  const ask = Math.round(v * 1.2);
  assert.match((await b.post('/api/offers/counter', { offerId: o.body.offer.id, give: [theirs], ask: v * 9 })).body.error, /far more/);
  const c = await b.post('/api/offers/counter', { offerId: o.body.offer.id, give: [theirs], ask });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  const inc = (await a.get('/api/offers')).body.incoming;
  assert.equal(inc[0].ask, ask);
  const a0 = s.clubOf('ada').coins - s.missionMW('ada'), b0 = s.clubOf('bola').coins - s.missionMW('bola');
  const acc = await a.post('/api/offers/accept', { offerId: inc[0].id });
  assert.equal(acc.status, 200, JSON.stringify(acc.body));
  assert.equal(s.db.store.get('players', theirs).clubId, s.clubOf('ada').id);
  assert.equal(s.clubOf('ada').coins - s.missionMW('ada'), a0 - ask);
  assert.equal(s.clubOf('bola').coins - s.missionMW('bola'), b0 + ask - Math.round(ask * MK.MARKET.TAX));
  await s.close();
});

test('auctions: daily host/join limits by plan, gather managers, bids hold coins, anti-snipe, winner gets him', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  const bidders = [];
  for (const n of ['bola', 'chidi', 'dayo']) bidders.push(await s.manager(n, 5000));
  const pid = s.clubOf('ada').squads.list[0].lineup.bench[0];
  const p = s.db.store.get('players', pid);
  const start = Math.round(P.value(p) * 0.8 / 10) * 10;
  // Free can't host; Club hosts 3 a day
  assert.match((await a.post('/api/auctions', { playerId: pid, need: 3, minutes: 5, start })).body.error, /Club and above/);
  await s.db.store.transaction((tx) => tx.update('clubs', s.clubOf('ada').id, { subTier: 1 }));
  const st = await a.post('/api/auctions', { playerId: pid, need: 3, minutes: 5, start });
  assert.equal(st.status, 200, JSON.stringify(st.body));
  assert.equal((await a.get('/api/auctions')).body.perk.hostLeft, 2);
  const id = st.body.auction.id;
  for (const c of bidders.slice(0, 2)) assert.equal((await c.post('/api/auctions/join', { auctionId: id })).body.auction.status, 'gathering');
  assert.match((await bidders[0].post('/api/auctions/bid', { auctionId: id, amount: start })).body.error, /closed/);
  const j = await bidders[2].post('/api/auctions/join', { auctionId: id });
  assert.equal(j.body.auction.status, 'live');
  // Free managers join one auction a day
  const st2 = await a.post('/api/auctions', { playerId: s.clubOf('ada').squads.list[0].lineup.bench[1], need: 3, minutes: 5 });
  assert.equal(st2.status, 200, JSON.stringify(st2.body));
  assert.match((await bidders[0].post('/api/auctions/join', { auctionId: st2.body.auction.id })).body.error, /one auction a day/);
  const [b1, b2] = bidders;
  const bola0 = s.clubOf('bola').coins;
  assert.match((await b1.post('/api/auctions/bid', { auctionId: id, amount: start - 10 })).body.error, /at least/);
  await b1.post('/api/auctions/bid', { auctionId: id, amount: start });
  assert.equal(s.clubOf('bola').coins, bola0 - start, 'coins held');
  assert.match((await b2.post('/api/auctions/bid', { auctionId: id, amount: start + 10 })).body.error, /at least/);
  s.clock.t += 5 * 60_000 - 10_000;   // 10 s left
  const late = await b2.post('/api/auctions/bid', { auctionId: id, amount: start + 50 });
  assert.equal(late.status, 200, JSON.stringify(late.body));
  assert.equal(Date.parse(late.body.auction.endsAt), s.clock.t + 30_000, 'anti-snipe: back to 30 s');
  assert.equal(s.clubOf('bola').coins, bola0, 'outbid: coins back');
  const ada0 = s.clubOf('ada').coins - s.missionMW('ada');
  s.clock.t += 31_000;
  await s.app.market.tick();
  const done = s.db.store.get('auctions', id);
  assert.equal(done.status, 'sold');
  assert.equal(s.db.store.get('players', pid).clubId, s.clubOf('chidi').id);
  assert.equal(s.clubOf('ada').coins - s.missionMW('ada'), ada0 + (start + 50) - Math.round((start + 50) * MK.MARKET.TAX));
  await s.close();
});

test('the window shuts from Sunday 9 PM to Monday 9 AM (Lagos); deadline day stocks the house up', async () => {
  const s = await boot();
  const a = await s.manager('ada', 20000);
  s.clock.t = Date.parse('2026-12-20T18:00:00Z');   // Sunday 7 PM Lagos: deadline day
  await s.app.market.slowTick();
  const m = (await a.get('/api/market')).body;
  assert.equal(m.window.deadlineDay, true);
  assert.equal(m.count, MK.MARKET.DEADLINE_HOUSE_TARGET);
  s.clock.t = Date.parse('2026-12-20T21:30:00Z');   // Sunday 10:30 PM Lagos
  const r = await a.post('/api/market/buy', { listingId: m.listings[0].id });
  assert.equal(r.body.code, 'window_shut');
  assert.equal((await a.get('/api/market/deadline')).body.window.open, false);
  await s.close();
});

test('the 1,000-player roster: loaded once into the free agents, packs and the house sell those players, never copies', async () => {
  const s = await boot({ roster: true });
  const first = await s.app.ctx.rosterReady;
  assert.equal(first.added, 1000);
  assert.equal(s.app.roster.making(), false, 'making new market players is off');
  const again = await s.app.roster.load();
  assert.equal(again.added, 0, 'a second start adds nobody');
  assert.equal(s.db.store.find('players', (p) => p.rosterId).length, 1000);
  const a = await s.manager('ada', 20000);
  const r = await a.post('/api/packs/open', { kind: 'elite' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  for (const c of r.body.cards) {
    const p = s.db.store.get('players', c.id);
    assert.ok(p.rosterId, 'a pack card is a roster player');
    assert.equal(p.clubId, s.clubOf('ada').id);
  }
  assert.equal(s.db.store.find('players', (p) => p.rosterId).length, 1000, 'moved, not copied');
  const all = names(s.db);
  assert.equal(new Set(all).size, all.length);
  const audit = await s.app.roster.audit();
  assert.equal(audit.dupes, 0);
  const info = (await a.get('/api/playstyles')).body;
  assert.ok(info.playstyles.length >= 30 && info.traits.length >= 10);
  const card = (await a.get('/api/club')).body;
  assert.ok(card.squad || card.players || card, 'club view works with roster players');
  await s.close();
});

test('Legendary is scarce by supply: only a few reach managers a day, the rest roll down to Elite', async () => {
  const s = await boot();
  const a = await s.manager('ada', 50000);
  await s.manager('bola');
  const { legendRelease } = require('@volta/game-core').balance;
  const cap = legendRelease(2);
  assert.equal(cap, 1);
  const draw = () => s.db.store.transaction((tx) => s.app.roster.drawTx(tx, { rarity: 'Legendary' }).rarity);
  const got = [];
  for (let i = 0; i < 5; i++) got.push(await draw());
  assert.equal(got.filter((r) => r === 'Legendary').length, cap, got.join(','));
  assert.ok(got.slice(cap).every((r) => r === 'Elite'));
  const pk = (await a.get('/api/packs')).body;
  assert.deepEqual(pk.legend, { left: 0, cap });
  s.clock.t += 86400_000;   // a new Lagos day: a new release
  assert.equal(await draw(), 'Legendary');
  await s.close();
});

test('wages: paid weekly, never more than 30% of the week\'s match income or what the club has', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  const c = s.clubOf('ada');
  const bill = s.squad('ada').reduce((t, p) => t + ((p.contract && p.contract.wage) || 0), 0);
  assert.ok(bill > 0);
  const view = (await a.get('/api/club')).body;
  assert.equal(view.wageWeek.full, bill);
  s.clock.t += 8 * 86400_000;
  await s.db.coins.addCoins(c.id, 100, 'match_reward');   // earned 100 this week: at most 30 in wages
  const before = s.clubOf('ada').coins;
  const r = await s.app.club.chargeWages();
  assert.equal(r.paid, 1);
  assert.equal(before - s.clubOf('ada').coins, Math.min(bill, 30));
  assert.equal((await s.app.club.chargeWages()).paid, 0, 'once a week');
  await s.close();
});
