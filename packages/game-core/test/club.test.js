const { test } = require('node:test');
const assert = require('node:assert');
test('AI research: the biggest weakness in recent matches picks who trains what', () => {
  const C = require('../src/rules/club');
  const mk = (id, role, stats) => ({ id, role: role === 'goalkeeper' ? role : 'outfield', pos: { goalkeeper: 'GK', defender: 'DEF', midfielder: 'MID', forward: 'FWD' }[role], rarity: 'Rare', ovr: 60, level: 1, stats });
  const players = [mk('g', 'goalkeeper', { reflex: 50, positioning: 60, anticipation: 60, composure: 60, strength: 60 }), mk('d', 'defender', { shooting: 40, skill: 50, pace: 60, composure: 45, stamina: 60 }), mk('m', 'midfielder', { shooting: 50, skill: 55, pace: 60, composure: 60, stamina: 60 }), mk('f', 'forward', { shooting: 52, skill: 60, pace: 70, composure: 60, stamina: 60 })];
  const ids = players.map((p) => p.id);
  const side = (o) => ({ goals: 1, shots: 10, sot: 4, xg: 1.1, drib: 6, dribOk: 4, possPct: 50, ...o });
  // wasteful in front of goal: a forward or midfielder works on shooting
  let r = C.research([1, 2, 3].map(() => ({ mine: side({ goals: 0, xg: 2.2 }), theirs: side({}) })), players, ids);
  assert.equal(r.stat, 'shooting'); assert.ok(['f', 'm'].includes(r.playerId)); assert.equal(r.need, 'finish');
  // leaky keeper: the keeper works on reflexes
  r = C.research([1, 2, 3].map(() => ({ mine: side({}), theirs: side({ goals: 3, sot: 4, shots: 8 }) })), players, ids);
  assert.ok(['reflex', 'composure'].includes(r.stat));
  assert.equal(C.research([], players, ids), null);
});
