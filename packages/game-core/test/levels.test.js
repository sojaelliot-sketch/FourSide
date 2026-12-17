const test = require('node:test');
const assert = require('node:assert/strict');
const { levels: L } = require('../src');

test('levels: one curve for managers and teams, titles, team XP from the record, manager XP from actions', () => {
  assert.equal(L.levelOf(0).level, 1);
  assert.equal(L.levelOf(99).level, 1);
  assert.equal(L.levelOf(100).level, 2);
  assert.equal(L.levelOf(1000).level, 5);
  assert.equal(L.levelOf(1000).title, 'Coach');
  assert.equal(L.levelOf(4500, 'team').title, 'Regional');
  const m = L.levelOf(150);
  assert.deepEqual([m.into, m.need, m.toNext, m.pct], [50, 200, 150, 25]);
  assert.equal(L.levelOf(1e9).level, L.MAX_LEVEL);
  assert.equal(L.levelOf(1e9).max, true);
  assert.equal(L.teamXp({ wins: 2, draws: 1, losses: 1, goalsFor: 5 }, [{ kind: 'cup' }]), 40 + 8 + 3 + 10 + 300);
  assert.equal(L.managerXp({ mxp: 40 }, 2), 90);
  assert.equal(L.matchXp({ result: 'win', live: true }), 20);
  assert.equal(L.matchXp({ result: 'loss', live: false }), 4);
  assert.equal(L.matchXp({ result: 'win', live: true, quit: true }), 0);
});
