// Runs whole matches headless (no canvas, no sound) and checks they finish sensibly.
const test = require('node:test');
const assert = require('node:assert');
const sim = require('../src/engine.js');

function play(mod) {
  const cfg = sim.demoCfg();
  if (mod) mod(cfg);
  const m = sim.newMatch(cfg);
  let n = 0;
  while (!m.ended && n < 30000) { sim.use(m); if (m.htWait) m.htWait = false; sim.step(); n++; }
  return { m, n };
}

test('a quick match plays to full time', () => {
  const { m, n } = play();
  assert.ok(m.ended, 'match ended');
  assert.ok(n < 30000, 'ended within the step budget');
  assert.ok(m.min >= 90, 'reached 90 minutes');
  assert.ok(m.score.every((g) => Number.isInteger(g) && g >= 0 && g < 20), 'sane score ' + m.score);
  assert.ok(m.shots[0] + m.shots[1] > 0, 'someone shot');
  assert.ok(m.feed.some((f) => /Full time/.test(f.text)), 'full-time line in the feed');
});

test('goals in the feed match the score', () => {
  const { m } = play();
  const goals = m.feed.filter((f) => /^GOAL!/.test(f.text)).length;
  // The feed keeps the newest 40 lines, so in a busy match early goals scroll off.
  // (Group 3 adds a full event log on the server for replays.)
  if (m.feed.length < 40) assert.strictEqual(goals, m.score[0] + m.score[1]);
  else assert.ok(goals <= m.score[0] + m.score[1]);
});

test('every approach runs without errors', () => {
  for (const tactic of ['attack', 'balanced', 'bus']) {
    const { m } = play((c) => { c.home.tactic = tactic; });
    assert.ok(m.ended, tactic + ' ended');
  }
});

test('never fewer than 2 players per side on the pitch', () => {
  for (let i = 0; i < 3; i++) {
    const { m } = play();
    for (const side of [0, 1]) {
      const on = m.players.filter((p) => p.team === side && !p.off).length;
      assert.ok(on >= 2, 'side ' + side + ' has ' + on);
    }
  }
});

test('quick shootout never ends level', () => {
  for (let i = 0; i < 50; i++) {
    const [a, b] = sim.quickShootout(75, 70);
    assert.notStrictEqual(a, b);
  }
});

// ── the server runner (group 3) ──
const R = require('../src/runner.js');

test('runner: same seed and inputs = the same match; the full log has every goal', () => {
  const cfg = sim.demoCfg();
  const a = R.start(cfg, 99);
  R.advance(a, 1200); R.apply(a, 0, { t: 'approach', v: 'attack' });
  R.finish(a);
  const b = R.finish(R.replay({ cfg, seed: 99, inputs: a.inputs }));
  assert.deepStrictEqual(b.m.score, a.m.score);
  assert.strictEqual(a.log.filter((l) => /^GOAL!/.test(l.text)).length, a.m.score[0] + a.m.score[1]);
  const c = R.finish(R.start(cfg, 100));
  assert.ok(c.step > 0);
});

test('runner: shooting is not a control; talks only at half-time', () => {
  const a = R.start(sim.demoCfg(), 5);
  assert.strictEqual(R.apply(a, 0, { t: 'shoot', v: 'power' }).ok, false);
  assert.strictEqual(R.apply(a, 0, { t: 'talk', v: 'fire' }).ok, false);
  while (R.advance(a, 500) === 'ok');
  assert.ok(a.m.htWait);
  assert.strictEqual(R.apply(a, 0, { t: 'talk', v: 'fire' }).ok, true);
  assert.strictEqual(R.apply(a, 0, { t: 'resume' }).ok, true);
});

// The page plays the same engine in step with the server, so the match must come out the same on every
// computer: the game logic may only use + - * / and sqrt (Math.sin, cos, atan2, hypot differ between browsers).
test('match logic uses only maths that is the same on every computer', () => {
  const fs = require('fs'), path = require('path');
  const dir = path.join(__dirname, '../../../design/source/match/engine');
  for (const f of fs.readdirSync(dir).filter((x) => /^(0[2-9]|1[01])-/.test(x))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8').split('/* ── 2.5D renderer ── */')[0];   // drawing may use any maths
    assert.ok(!/Math\.(sin|cos|tan|atan2?|hypot|exp|log|pow)\(/.test(src), f + ' uses Math.sin/cos/... : use dSin, dCos, dAtan2, dHypot');
  }
});
