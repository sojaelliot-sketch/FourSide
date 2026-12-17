const test = require('node:test');
const assert = require('node:assert');
const { modes } = require('../src');

test('Daily Comeback: a different scenario every day, never the same title or opponent style two days running', () => {
  let prev = null; const titles = new Set(), styles = new Set();
  for (let i = 0; i < 400; i++) {
    const day = new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10);
    const c = modes.comebackOf(day);
    assert.equal(c.day, day);
    assert.ok(c.score[1] > c.score[0] && c.startMin >= 45 && c.startMin < 71);
    assert.ok(c.twist && c.twist.text && c.opp.tactic && c.opp.style && c.opp.formation);
    if (prev) { assert.notEqual(c.title, prev.title, day); assert.notEqual(c.twist.key, prev.twist.key, day); }
    titles.add(c.title); styles.add(c.twist.key); prev = c;
    assert.deepEqual(modes.comebackOf(day), c, 'same for everyone all day');
  }
  assert.equal(titles.size, modes.CB_TITLES.length);
  assert.equal(styles.size, modes.CB_TWISTS.length);
});
