const test = require('node:test');
const assert = require('node:assert/strict');
const { ceremony: C } = require('../src');

test('awards: votes blend with performance; the vote alone decides Fans\' Favourite; shortlists refresh', () => {
  const aw = [
    { key: 'gerd', vote: 0.15, nominees: [{ playerId: 'a', name: 'A', score: 1000 }, { playerId: 'b', name: 'B', score: 700 }] },
    { key: 'ballon', vote: 0.3, nominees: [{ playerId: 'a', name: 'A', score: 100 }, { playerId: 'b', name: 'B', score: 95 }] },
    { key: 'fans', vote: 1, nominees: [{ playerId: 'a', name: 'A', score: 100 }, { playerId: 'b', name: 'B', score: 10 }] },
  ];
  const votes = { gerd: { x: 'b', y: 'b' }, ballon: { x: 'b', y: 'b', z: 'b' }, fans: { x: 'b' } };
  const d = C.decide(aw, votes);
  assert.equal(d[0].nominees[0].playerId, 'a', 'a clearly better scorer keeps the Gerd Müller Trophy');
  assert.equal(d[1].nominees[0].playerId, 'b', 'a close Ballon d\'Or race: the vote swings it');
  assert.equal(d[2].nominees[0].playerId, 'b', 'the vote alone');
  assert.equal(d[1].nominees[0].pct, 100);
  assert.equal(C.decide([aw[2]], {})[0].nominees[0].playerId, 'a', 'no votes: performance');
  const r = C.refresh([aw[0]], [{ key: 'gerd', nominees: [{ playerId: 'b', score: 2000, stat: '20 goals' }] }]);
  assert.equal(r[0].nominees.find((n) => n.playerId === 'b').score, 2000);
  assert.ok(C.AWARDS.length >= 11);
  for (const k of ['kopa', 'yashin', 'gerd', 'cruyff', 'club', 'socrates', 'ballon']) assert.ok(C.AWARDS.find((a) => a.key === k), k);
  assert.equal(new Date(C.nightAt('2027-02', 3600000)).toISOString(), '2027-02-28T17:00:00.000Z');
  assert.ok(C.script(C.AWARDS.map((a) => ({ ...a, nominees: Array(a.nominees).fill({}) }))).length > 480, 'the full night runs over 8 minutes');
});
