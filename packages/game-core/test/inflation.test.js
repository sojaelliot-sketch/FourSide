const test = require('node:test');
const assert = require('node:assert/strict');
const { inflation: I, economyMeter: E, market: MK, match: M } = require('../src');

const days = (n, f) => Array.from({ length: n }, (_, i) => ({ day: new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10), activeClubs: 100, made: 10000, spent: 9000, ...f(i) }));

test('thermostat: calm economy leaves the levers alone', () => {
  const r = I.thermostat(days(14, (i) => ({ totalMW: 100000 * (1 + 0.003 * i), priceWeeklyPct: 1 })));
  assert.equal(r.status, 'calm');
  assert.equal(r.moves.length, 0);
});

test('thermostat: hot economy cuts rewards first (bought MW keeps its value), then taxes, never luxury at once', () => {
  const snaps = days(14, (i) => ({ totalMW: Math.round(100000 * Math.pow(1.02, i)), priceWeeklyPct: 9 }));
  const r1 = I.thermostat(snaps);
  assert.ok(['hot', 'warm'].includes(r1.status));
  assert.deepEqual(r1.moves.map((m) => [m.lever, m.to]), [['rewardPct', 95]]);
  // next day: rewards just moved, the tax goes up instead? no: one lever a day, rewards again allowed after a day
  const next = [...snaps, { ...snaps[13], day: '2026-12-15', totalMW: snaps[13].totalMW * 1.02 }];
  const r2 = I.thermostat(next, r1.levers, r1.mem);
  assert.equal(r2.moves.length, 1);
  assert.equal(r2.levers.luxuryPricePct, 100, 'luxury prices only move after 6 hot days');
});

test('thermostat: cold economy pays more; no flip-flop within the cooldown', () => {
  const cold = days(14, (i) => ({ totalMW: Math.round(100000 * Math.pow(0.98, i)), priceWeeklyPct: -6 }));
  const r = I.thermostat(cold, { ...E.startLevers(), rewardPct: 95 }, { lastMove: { rewardPct: { day: '2026-12-14', dir: -1 } } });
  assert.ok(!r.moves.some((m) => m.lever === 'rewardPct'), 'rewards moved down yesterday: not back up today');
  const r2 = I.thermostat(cold);
  assert.equal(r2.moves[0].lever, 'rewardPct');
  assert.equal(r2.moves[0].to, 105);
});

test('price index: same-quality baskets, weekly change', () => {
  const now = Date.UTC(2026, 11, 20), D = 86_400_000;
  const sales = [];
  for (let k = 0; k < 6; k++) { sales.push({ at: now - 10 * D, price: 1000, rarity: 'Rare', ovr: 72 }); sales.push({ at: now - 2 * D, price: 1100, rarity: 'Rare', ovr: 73 }); }
  const pc = I.priceChange(sales, now);
  assert.equal(pc.pct, 10);
  assert.equal(I.priceChange(sales.slice(0, 2), now).pct, null, 'too few sales: no judgement');
});

test('levers reach the game: market tax and match rewards', () => {
  E.setLevers({ marketTaxPct: 8, rewardPct: 90 });
  assert.equal(MK.tax(1000), 80);
  const r = M.rewards({ kind: 'division', result: 'win', motmMine: false });
  E.setLevers({});
  const base = M.rewards({ kind: 'division', result: 'win', motmMine: false });
  assert.equal(r.result, Math.round(base.result * 0.9));
  assert.equal(MK.tax(1000), 50);
});

test('faucets and sinks by kind; trades are neither', () => {
  const f = I.flowsByKind({ match_reward: { made: 500, spent: 0 }, purchase: { made: 300, spent: 0 }, decoration: { made: 0, spent: 200 }, 'market:buy': { made: 0, spent: 1000 }, 'market:sale': { made: 950, spent: 0 }, match_entry: { made: 0, spent: 40 } });
  assert.deepEqual(f.faucets, { rewards: 500, bought: 300 });
  assert.deepEqual(f.sinks, { shop: 200, fees: 40, market: 50 }, 'a sale only destroys its 5% tax');
});

test('wages: the bill is capped at 30% of the week\'s income and at the balance; wages count as a club sink', () => {
  const core = require('../src');
  const pl = [{ contract: { wage: 40 } }, { contract: { wage: 60 } }];
  assert.deepEqual(core.club.wageBill(pl, 1000, 500), { full: 100, cap: 300, due: 100 });
  assert.equal(core.club.wageBill(pl, 200, 500).due, 60);
  assert.equal(core.club.wageBill(pl, 1000, 20).due, 20);
  assert.equal(core.inflation.kindOf('wages'), 'club');
  assert.equal(core.balance.legendRelease(0), 1);
  assert.equal(core.balance.legendRelease(60), 3);
  assert.equal(core.balance.legendRelease(10000), 6);
});

test('total control: a long hot spell moves costs, shop prices and player values too, and calm brings them back', () => {
  const E = require('../src/rules/economyMeter');
  let snaps = days(14, (i) => ({ totalMW: Math.round(100000 * Math.pow(1.03, i)), priceWeeklyPct: 9 }));
  let lv = E.startLevers(), mem = {}; const moved = new Set();
  for (let d = 0; d < 40; d++) {
    const r = I.thermostat(snaps, lv, mem); lv = r.levers; mem = r.mem; r.moves.forEach((m) => moved.add(m.lever));
    const last = snaps[snaps.length - 1];
    snaps = snaps.slice(1).concat([{ ...last, day: new Date(Date.parse(last.day) + 86400000).toISOString().slice(0, 10), totalMW: Math.round(last.totalMW * 1.03) }]);
  }
  for (const k of ['rewardPct', 'marketTaxPct', 'costPct', 'shopPricePct', 'marketPricePct', 'luxuryPricePct']) assert.ok(moved.has(k), k + ' should move');
  assert.ok(lv.shopPricePct > 100 && lv.costPct > 100 && lv.marketPricePct > 100);
  for (const k of Object.keys(E.LEVERS)) assert.ok(lv[k] >= E.LEVERS[k].min && lv[k] <= E.LEVERS[k].max);
  // the prices follow the levers
  E.setLevers({ ...lv });
  const econ = require('../src/rules/economy');
  assert.equal(econ.costPrice(100), lv.costPct);
  E.setLevers({});
});
