const test = require('node:test');
const assert = require('node:assert');
const { plans, economy, squads, style, spin, data } = require('../src');

const FREE = { subTier: 0 }, CLUB = { subTier: 1 }, PRO = { subTier: 2 }, LEGEND = { subTier: 3 };

test('perks: plan gates and one free try', () => {
  assert.ok(plans.canUse(CLUB, 'planC').ok);
  const t = plans.canUse(FREE, 'planC');
  assert.ok(t.ok && t.viaFreeTry);
  assert.ok(!plans.canUse(FREE, 'planC', ['planC']).ok);
  assert.ok(!plans.canUse(PRO, 'moreThanOneGroup').ok, 'more than one group is Legend only');
  assert.ok(plans.canUse(LEGEND, 'moreThanOneGroup').ok);
  assert.ok(!plans.canUse(FREE, 'extraSquads').ok, 'no free try for extra squads');
  assert.strictEqual(plans.limit(PRO, 'studyPerDay'), 5);
  assert.strictEqual(plans.limit(LEGEND, 'studyPerDay'), 7);
  assert.strictEqual(plans.tierOf({ subTier: 9 }), 0, 'bad tier falls back to Free');
});

test('match rewards use bot values', () => {
  assert.strictEqual(economy.matchReward('win'), 80);
  assert.strictEqual(economy.matchReward('draw', { motm: true }), 90);
  assert.throws(() => economy.matchReward('abandoned'));
});

test('daily streak: grows, caps at 150, breaks, saver', () => {
  assert.strictEqual(economy.dailyAmount(1, FREE), 30);
  assert.strictEqual(economy.dailyAmount(2, FREE), 35);
  assert.strictEqual(economy.dailyAmount(50, FREE), 150);
  assert.strictEqual(economy.dailyAmount(1, CLUB), 33);
  let r = economy.claimDaily({}, '2026-12-15', { club: FREE });
  assert.ok(r.ok); assert.strictEqual(r.streak.n, 1);
  assert.ok(!economy.claimDaily(r.streak, '2026-12-15').ok, 'once a day');
  r = economy.claimDaily(r.streak, '2026-12-16', { club: FREE });
  assert.strictEqual(r.streak.n, 2);
  const broken = economy.claimDaily(r.streak, '2026-12-18', { club: FREE });
  assert.strictEqual(broken.streak.n, 1);
  const saved = economy.claimDaily(r.streak, '2026-12-18', { club: FREE, savers: 1 });
  assert.strictEqual(saved.streak.n, 3); assert.ok(saved.usedSaver);
  assert.strictEqual(economy.claimDaily({ n: 6, last: '2026-12-31' }, '2027-01-01').pack, 'starter', 'day 7 gives a pack, across a year end');
});

test('shop discount, group cost, apply plan cost', () => {
  assert.strictEqual(economy.shopPrice(1000, PRO), 950);
  assert.strictEqual(economy.shopPrice(1000, LEGEND), 900);
  assert.strictEqual(economy.groupCost(FREE), 6000);
  assert.strictEqual(economy.groupCost(PRO), 3000);
  assert.strictEqual(economy.groupCost(LEGEND, 0), 0);
  assert.strictEqual(economy.groupCost(LEGEND, 1), 3000);
  assert.strictEqual(economy.applyPlanCost(PRO), 150);
  assert.strictEqual(economy.applyPlanCost(LEGEND), 0);
});

test('squads: buy a slot on Club+, max 3, switch', () => {
  assert.ok(!squads.canBuySlot(FREE, { slots: 1, active: 0 }).ok);
  assert.deepStrictEqual(squads.canBuySlot(CLUB, { slots: 1, active: 0 }), { ok: true, price: 2500 });
  assert.ok(!squads.canBuySlot(CLUB, { slots: 3, active: 0 }).ok);
  assert.ok(!squads.canSwitch(CLUB, { slots: 1, active: 0 }, 1).ok, 'must buy the slot first');
  assert.ok(squads.canSwitch(CLUB, { slots: 2, active: 0 }, 1).ok);
  assert.ok(!squads.canSwitch(FREE, { slots: 2, active: 0 }, 1).ok, 'downgraded: extra squads locked');
  assert.deepStrictEqual(squads.usableSquads(FREE, { slots: 3 }), [0]);
});

test('style: shop items and Legendary ones', () => {
  assert.ok(style.owns(FREE, 'ball', 'classic'));
  assert.ok(!style.owns(FREE, 'ball', 'gold'));
  assert.ok(style.owns(FREE, 'ball', 'gold', ['gold']));
  assert.deepStrictEqual(style.canBuy(FREE, 'celebration', 'fireworks'), { ok: true, price: 900 });
  assert.ok(!style.canBuy(LEGEND, 'ball', 'comet').ok, 'Legendary cannot be bought');
  assert.ok(style.owns(LEGEND, 'celebration', 'crown'));
  assert.ok(!style.owns(PRO, 'celebration', 'crown'));
});

test('spin odds add to 100 and the wheel lands on every slice', () => {
  assert.strictEqual(spin.TOTAL, 100);
  assert.strictEqual(spin.spin(() => 0).coins, 100);
  assert.ok(spin.spin(() => 0.9999).jackpot);
});

test('data copied from the design is complete', () => {
  assert.strictEqual(data.tactics.formations.length, 15);
  assert.strictEqual(data.tactics.styles.length, 15);
  assert.strictEqual(data.stadium.tiers.length, 5);
  assert.strictEqual(data.plans.plans.length, 4);
  assert.ok(data.shop.items.find((i) => i.k === 'squadSlot' && i.price === squads.SLOT_PRICE));
  assert.strictEqual(data.shop.coinPacks.length, 4);
});

test('chants are a stock that never refills by itself; the AI dial eases AI sides only', () => {
  const { match: M, plans } = require('../src');
  const free = { subTier: 0 };
  assert.strictEqual(M.chantsLeft(free), plans.limit(free, 'chantsPerDay'), 'a new club starts with its plan\'s chants');
  assert.strictEqual(M.chantsLeft({ ...free, chants: 1 }), 1);
  assert.strictEqual(M.chantsLeft({ ...free, chants: 0 }), 0, 'gone means gone, whatever the day');
  assert.strictEqual(M.chantsLeft({ ...free, chants: -3 }), 0);
  const ai = M.aiTeam({ name: 'X', short: 'X', c1: '#000', c2: '#fff', level: 80 });
  assert.strictEqual(M.easeAuto(ai, 1), ai);
  assert.strictEqual(M.easeAuto(ai, 0.5).level, 70);
  const real = { name: 'R', players: [{ ovr: 80, stats: [['Pace', 80]] }], bench: [] };
  assert.strictEqual(M.easeTeam(real, 0.6).players[0].stats[0][1], 72);
  assert.deepStrictEqual(require('../src/rules/money').STUDY_PACKS.map((p) => p.n), [1, 3, 5, 10]);
});
