'use strict';
const test = require('node:test');
const assert = require('node:assert');
test('out of position: OVR drops in another slot; set-piece takers stay on the lineup', () => {
  const P = require('../src/rules/players');
  assert.equal(P.posFit('DEF', 'DEF'), 1);
  assert.equal(P.posFit('DEF', 'MID'), 0.92);
  assert.equal(P.posFit('FWD', 'DEF'), 0.82);
  assert.equal(P.posFit('GK', 'FWD'), 1);
  const C = require('../src/rules/club');
  const squad = P.starterSquad().map((p, i) => ({ ...p, id: 'p' + i }));
  const gk = squad.find((p) => p.role === 'goalkeeper'), out = squad.filter((p) => p.role !== 'goalkeeper').slice(0, 3);
  const l = { gk: gk.id, outfield: out.map((p) => p.id), bench: [], captain: out[0].id, pkTaker: out[1].id, fkTaker: gk.id };
  const r = C.checkLineup(l, squad);
  assert.ok(r.ok);
  assert.equal(r.lineup.pkTaker, out[1].id);
  assert.equal(r.lineup.fkTaker, null);   // a keeper can't be the free-kick taker
  const right = C.teamRating(r.lineup, squad, Date.now(), out.map((p) => p.pos));
  const wrong = C.teamRating(r.lineup, squad, Date.now(), out.map((p) => (p.pos === 'DEF' ? 'FWD' : 'DEF')));
  assert.ok(wrong.ovr < right.ovr, `out of position ${wrong.ovr} < ${right.ovr}`);
});
