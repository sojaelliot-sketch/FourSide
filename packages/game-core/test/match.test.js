// Group 3: match rules (rewards, what a match does to players, Study opponent).
const test = require('node:test');
const assert = require('node:assert/strict');
const { match: M, players: P } = require('../src');

let seed = 11;
const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const squad = () => P.starterSquad(rng).map((p, i) => ({ ...p, id: 'p' + i, condition: 100, morale: 70 }));

test('rewards: bot values, MOTM bonus, AI taper after 20 and 40 a day, division always full', () => {
  assert.equal(M.rewards({ kind: 'quick', result: 'win', motmMine: true }).total, 130);
  assert.equal(M.rewards({ kind: 'quick', result: 'draw' }).total, 40);
  assert.equal(M.rewards({ kind: 'quick', result: 'loss' }).total, 20);
  assert.equal(M.rewards({ kind: 'quick', result: 'win', aiCountToday: 21 }).total, 32);
  assert.ok(M.rewards({ kind: 'quick', result: 'win', aiCountToday: 21 }).note);
  assert.equal(M.rewards({ kind: 'quick', result: 'win', aiCountToday: 41 }).total, 8);
  assert.equal(M.rewards({ kind: 'division', result: 'win', aiCountToday: 99 }).total, 80);
  assert.equal(M.rewards({ kind: 'division', result: 'win', stadiumBonusPct: 10 }).total, 88);
});

test('manager rating: win +25, loss -15, scaled by difficulty', () => {
  assert.equal(M.mmrDelta('win', 'Medium'), 25);
  assert.equal(M.mmrDelta('win', 'Easy'), 15);
  assert.equal(M.mmrDelta('loss', 'Hard'), -21);
  assert.equal(M.rankFor(1350), 'Gold');
});

test('after a match: tired, XP, morale; a red card bans him for the next one, which he then serves', () => {
  const sq = squad();
  const played = ['p0', 'p1', 'p2', 'p3'];
  const r = M.afterMatch({ squad: sq, played, tally: { p3: { goals: 2, yellow: 0, red: 0 }, p2: { goals: 0, yellow: 2, red: 1 } }, gf: 2, ga: 0, motmId: 'p3', captainId: 'p1', rng });
  assert.equal(r.result, 'win');
  for (const id of played) assert.ok(r.patches[id].condition < 100);
  assert.equal(r.patches.p3.goals, 2);
  assert.equal(r.patches.p3.morale, 70 + 2 + 3 + 3 + 5 + 1);
  assert.equal(r.patches.p2.suspended, 1);
  assert.ok(r.events.some((e) => e.kind === 'red'));
  assert.ok(r.patches.p0.xp > 0 || r.patches.p0.level > 1, 'keeper clean sheet XP');
  // next match without p2: his ban is served
  const sq2 = sq.map((p) => ({ ...p, ...(r.patches[p.id] || {}) }));
  const r2 = M.afterMatch({ squad: sq2, played: ['p0', 'p1', 'p3', 'p4'], gf: 0, ga: 1, rng });
  assert.equal(r2.patches.p2.suspended, 0);
  assert.ok(r2.events.some((e) => e.kind === 'ban_served'));
});

test('five yellows over time = a one-match ban', () => {
  let p = { ...squad()[1], yellowsTowardBan: 4 };
  const r = M.afterMatch({ squad: [p], played: [p.id], tally: { [p.id]: { goals: 0, yellow: 1, red: 0 } }, gf: 1, ga: 1, rng });
  assert.equal(r.patches[p.id].suspended, 1);
  assert.equal(r.patches[p.id].yellowsTowardBan, 0);
});

test('Study opponent: a high press gets a long-ball plan and the approach that beats theirs', () => {
  const opp = { name: 'Iron Wolves', form: 'The Diamond', tc: { tactic: 'balanced', style: 'press', sliders: { press: 4, line: 3, mentality: 2 } },
    players: [{ name: 'Keeper', role: 'GK', gk: 58, pace: 50, shoot: 30 }, { name: 'Quick', role: 'FW', pace: 90, shoot: 82, gk: 18 }, { name: 'B', role: 'MF', pace: 60, shoot: 60, gk: 18 }, { name: 'C', role: 'DF', pace: 55, shoot: 40, gk: 18 }] };
  const r = M.scout(opp, { approach: 'balanced', style: 'possession', sliders: {} }, 72);
  assert.equal(r.plan.approach, 'attack');
  assert.equal(r.plan.sliders.passing, 4);
  assert.ok(r.weaknesses.some((w) => /keeper/.test(w)));
  assert.ok(r.strengths.some((w) => /Quick/.test(w)));
});
