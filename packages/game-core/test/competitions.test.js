const test = require('node:test');
const assert = require('node:assert/strict');
const { competitions: K } = require('../src');

test('competitions rules: calendar, fixtures, table, movement, draw, odds, predictions', () => {
  const t = Date.parse('2026-12-15T12:00:00Z');
  assert.equal(K.seasonKey(t), '2026-12-14');
  assert.equal(K.seasonNumber('2026-12-14'), 4);
  assert.equal(K.matchdayOf(t), 2);
  assert.equal(K.seasonKey(Date.parse('2026-12-20T22:30:00Z')), '2026-12-14', 'Sunday 11:30 PM Lagos is still this season');
  assert.equal(K.seasonKey(Date.parse('2026-12-20T23:30:00Z')), '2026-12-21', 'Monday 00:30 Lagos is next season');
  const rr = K.roundRobin();
  const pairs = new Set(rr.flat().map(([a, b]) => [a, b].sort().join()));
  assert.equal(rr.length, 7); assert.equal(pairs.size, 28);
  const homes = Array(8).fill(0); for (const [a] of rr.flat()) homes[a]++;
  assert.ok(homes.every((h) => h === 3 || h === 4));
  const fx = [{ status: 'done', round: 1, sides: [{ slot: 0 }, { slot: 1 }], score: [2, 0] }, { status: 'done', round: 2, sides: [{ slot: 1 }, { slot: 2 }], score: [1, 1] }];
  const tb = K.table(Array(8).fill({}), fx);
  assert.equal(tb[0].slot, 0); assert.equal(tb[0].pts, 3); assert.equal(tb.find((r) => r.slot === 1).pts, 1);
  assert.equal(K.movement(4, 0), 3); assert.equal(K.movement(4, 7), 4); assert.equal(K.movement(1, 0), 1); assert.equal(K.movement(2, 6), 3);
  const ties = K.draw(['a', 'b', 'c', 'd', 'e']);
  assert.equal(ties.length, 4); assert.equal(ties.filter((x) => x[1] === null).length, 3);
  const o = K.odds(70, 70); assert.ok(o.H < o.A, 'home edge');
  assert.equal(K.predictionPoints({ result: 'H', score: [2, 1] }, [2, 1]), 5);
  assert.equal(K.predictionPoints({ result: 'H', score: [3, 1] }, [2, 1]), 3);
  assert.equal(K.predictionPoints({ result: 'A' }, [2, 1]), 0);
  const p = K.penalties(70, 66, 70, 66); assert.notEqual(p[0], p[1]);
});
