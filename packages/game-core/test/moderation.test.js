const test = require('node:test');
const assert = require('node:assert/strict');
const { moderation: m, economyMeter: e, time } = require('../src');

test('text filter: clean, mild, serious, severe, tricks and spam', () => {
  assert.equal(m.checkText('good game bro, rematch?').level, 0);
  assert.equal(m.checkText('you dey mad? mumu').severity, 'mild');
  assert.equal(m.checkText('f.u.c.k you').level, 1);
  assert.equal(m.checkText('send me naira first then i give you coins').severity, 'serious');
  assert.equal(m.checkText('I will kill you').severity, 'severe');
  assert.equal(m.checkText('n1gg3r').severity, 'severe');
  assert.ok(m.checkText('FREE COINS HERE www.scam.ng').categories.includes('spam'));
  assert.equal(m.isRepeat('gg', ['gg', 'GG']), true);
});

test('names: no swearing, nothing pretending to be Fourside staff', () => {
  assert.equal(m.nameProblem('Lagos Lions'), null);
  assert.ok(m.nameProblem('Shit FC'));
  assert.ok(m.nameProblem('Volta Admin'));
});

test('ladder: stricter with each warning and with worse words', () => {
  assert.deepEqual(m.ladder(0, 1), { kind: 'warn', minutes: 0 });
  assert.equal(m.ladder(2, 1).kind, 'mute');
  assert.equal(m.ladder(4, 1).kind, 'suspend');
  assert.equal(m.ladder(0, 3).kind, 'suspend');
});

test('referee: decides reports', () => {
  assert.equal(m.triage({ targetType: 'club', reason: 'offensive_name' }, { text: 'Werey FC' }).decision, 'act');
  assert.equal(m.triage({ targetType: 'account', reason: 'cheating' }).decision, 'escalate');
  assert.equal(m.triage({ targetType: 'account', reason: 'abuse' }).decision, 'dismiss');
  assert.equal(m.triage({ targetType: 'account', reason: 'abuse' }, { reporters: 3, reporterTrust: 0.6 }).decision, 'act');
  assert.equal(m.triage({ targetType: 'account', reason: 'abuse' }, { targetIsOwner: true }).decision, 'escalate');
});

test('match watch: spots win trading and odd scores', () => {
  const games = Array.from({ length: 7 }, () => ({ homeId: 'a', awayId: 'b', homeGoals: 5, awayGoals: 0 }));
  assert.equal(m.matchAnomalies(games)[0].kind, 'win_trading');
  assert.equal(m.matchAnomalies([{ homeId: 'a', awayId: 'c', homeGoals: 25, awayGoals: 0 }])[0].kind, 'score');
});

test('economy meter: learning, then hot when MW piles up, with levers kept in bounds', () => {
  assert.equal(e.analyse([]).status, 'learning');
  const snaps = Array.from({ length: 14 }, (_, i) => ({ day: `d${i}`, totalMW: i < 7 ? 100000 : 120000, made: 5000, spent: 2000, activeClubs: 100 }));
  const a = e.analyse(snaps);
  assert.equal(a.status, 'hot');
  assert.equal(a.suggested.luxuryPricePct, 105);
  assert.equal(a.suggested.rewardPct, 95);
  assert.equal(a.applied, false, 'watching only for now');
  const top = e.analyse(snaps, { luxuryPricePct: 150, marketTaxPct: 10, rewardPct: 85 });
  assert.deepEqual(top.suggested, { luxuryPricePct: 150, marketTaxPct: 10, rewardPct: 85 });
});

test('Lagos time', () => {
  const t = Date.parse('2026-12-14T23:30:00Z');   // 00:30 on the 15th in Lagos
  assert.equal(time.lagosDay(t), '2026-12-15');
  assert.equal(new Date(time.lagosAt(t, 0, 5)).toISOString(), '2026-12-14T23:05:00.000Z');
});
