const test = require('node:test');
const assert = require('node:assert/strict');
const { community: K } = require('..');

test('community rules: group spec, battle pairs, checkSay, events, quiz, gift fee', () => {
  assert.equal(K.checkGroupSpec({ name: 'Lagos Legends', tag: 'lgl', color: '#112233', emblem: 'lion' }).spec.tag, 'LGL');
  assert.equal(K.checkGroupSpec({ name: 'Fourside Staff', tag: 'VS', color: '#112233', emblem: 'lion' }).ok, false);
  assert.equal(K.checkGroupSpec({ name: 'Good Name', tag: 'TOOLONG', color: '#112233', emblem: 'lion' }).ok, false);
  const pairs = K.battlePairs([{ id: 'a', mmr: 900 }, { id: 'b', mmr: 1200 }, { id: 'c', mmr: 1000 }], [{ id: 'x', mmr: 1100 }, { id: 'y', mmr: 1300 }], 3);
  assert.deepEqual(pairs, [['b', 'y'], ['c', 'x']]);
  assert.equal(K.checkSay('  hello   there ', { max: 50 }).text, 'hello there');
  assert.equal(K.checkSay('x'.repeat(60), { max: 50 }).ok, false);
  assert.equal(K.checkSay('same thing', { max: 50, recent: ['same thing', 'Same  thing'] }).ok, false);
  assert.equal(K.checkSay('visit www.freecoins.com', { max: 80 }).ok, false);
  const ev = K.dayEvents('2026-12-15', () => 0.5);
  assert.equal(ev.length, 4);
  for (const e of ev) assert.ok(e.startHour >= 9 && e.startHour + e.minutes / 60 <= 22, e.kind);
  const q = K.quizFor('2026-12-15');
  assert.ok(q.options[q.answer]);
  assert.equal(K.giftFee(1000), 50);
  assert.equal(K.groupLevel(0), 1);
  assert.equal(K.groupLevel(8), 3);
  for (let i = 0; i < 50; i++) assert.ok(K.dropReward(Math.random) >= 50);
});
