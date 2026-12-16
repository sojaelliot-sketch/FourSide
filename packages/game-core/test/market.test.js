const test = require('node:test');
const assert = require('node:assert/strict');
const { market: MK, players: P } = require('../src');

test('market rules: price bounds, tax, offers capped, the cover rule and unique names', () => {
  let seed = 3; const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const p = P.generate(rng, { rarity: 'Rare' });
  const b = MK.bounds(p);
  assert.ok(MK.checkPrice(p, b.min).ok && MK.checkPrice(p, b.max).ok);
  assert.equal(MK.checkPrice(p, b.max + 5).ok, false);
  assert.equal(MK.sellerGets(1000), 950);
  assert.equal(MK.checkOffer({ give: [], want: ['x'], coins: 5000, giveValue: 0, wantValue: 1000 }).ok, false);
  assert.equal(MK.checkOffer({ give: [], want: ['x'], coins: 2000, giveValue: 0, wantValue: 1000 }).ok, true);
  assert.equal(MK.afterBidEnds(100_000, 90_000), 120_000);
  assert.equal(MK.afterBidEnds(200_000, 90_000), 200_000);
  // cover: the starter who leaves is replaced by the best fit of the same role
  const sq = P.starterSquad(rng).map((x, i) => ({ ...x, id: 'p' + i }));
  const lineup = { gk: 'p0', outfield: ['p1', 'p2', 'p3'], bench: ['p4', 'p5'], captain: 'p1' };
  const l = MK.coverDeparture(lineup, 'p1', sq.filter((x) => x.id !== 'p1'));
  assert.ok(!l.outfield.includes('p1') && l.outfield.every(Boolean));
  assert.equal(l.bench.length, 1);
  assert.ok(l.captain && l.captain !== 'p1');
  // names never repeat, even when almost everything is taken
  const taken = new Set();
  for (let i = 0; i < 3000; i++) { const n = P.uniqueName(rng, 'NG', (x) => taken.has(x.toLowerCase())).name; assert.ok(!taken.has(n.toLowerCase())); taken.add(n.toLowerCase()); }
});
