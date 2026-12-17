'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { aiBrain: B } = require('..');

test('AI managers answer what was said, in their own voice', () => {
  const p = { manager: 'Tunde', country: 'NG', voice: 'hype' };
  assert.strictEqual(B.readMessage('who is free for a friendly?').kind, 'play');
  assert.strictEqual(B.readMessage('when is the cup draw').kind, 'cup');
  assert.strictEqual(B.readMessage('nice weather'), null);
  assert.ok(B.readMessage('tunde you there', { name: 'Tunde' }).me);
  const r = B.replyTo(p, { text: 'who is free for a friendly?', club: 'Oasis FC' }, { friends: false }, () => 0.99);
  assert.match(r.text, /friend/);
  assert.strictEqual(B.judgeOffer({ getValue: 1200, loseValue: 1000, losesStarter: false }), 'accept');
  assert.strictEqual(B.judgeOffer({ getValue: 1200, loseValue: 1000, losesStarter: true }), 'think');
  assert.strictEqual(B.judgeOffer({ getValue: 300, loseValue: 1000, losesStarter: false }), 'decline');
  assert.strictEqual(B.moodOf(['W', 'W', 'W']), 2);
});
