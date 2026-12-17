// Runs a match on the server: the same engine as the page, but with a seeded dice
// so a match can be played again exactly from (cfg, seed, inputs). That gives:
//   - replays without storing frames (store the seed and the manager's inputs),
//   - restart safety (a match cut off by a restart is finished from its inputs),
//   - a full event log (the engine's own feed keeps only the newest 40 lines).
'use strict';
const sim = require('./engine');

const STEPS_PER_SEC = 60;            // the engine's clock: one step is 1/60 s at 1x
const HALF_TIME_MS = 15000;          // team talks and subs (Dogara: 15 s)

/** mulberry32: small, fast, good enough for a game. */
function seededRng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Run fn with Math.random swapped for this match's dice. Node runs one thing at a time, so this is safe. */
function withDice(run, fn) {
  const real = Math.random;
  Math.random = run.rng;
  try { sim.use(run.m); return fn(); } finally { Math.random = real; }
}

const APPROACHES = ['attack', 'balanced', 'bus', 'waste', 'siege', 'mind'];
const TALKS = ['fire', 'demand', 'calm', 'praise'];

/**
 * Start a match. cfg is the engine's config (see engine demoCfg); every player may carry an id.
 * Returns a run: { m, rng, seed, step, log, inputs, tally }.
 */
function start(cfg, seed) {
  const run = { cfg, seed: seed >>> 0, rng: seededRng(seed), step: 0, log: [], inputs: [], tally: {}, lastFeed: null, halfTimeAt: null };
  run.m = withDice(run, () => sim.newMatch(cfg));
  // online kick-off countdown: the server waits 5 s on the wall clock, so the engine starts at kick-off
  if (run.m.state === 'countdown') { run.m.state = 'kickoff'; run.m.hold = 40; run.m.cdMs = 0; }
  // the engine copies players without their ids: put them back by slot
  for (const side of [0, 1]) {
    const src = side === 0 ? cfg.home : cfg.away;
    const list = run.m.players.filter((p) => p.team === side);
    list.forEach((p, i) => { p.id = src.players && src.players[i] ? src.players[i].id || null : null; });
    run.m.teams[side].bench.forEach((b, i) => { b.id = src.bench && src.bench[i] ? src.bench[i].id || null : null; });
  }
  collect(run);
  return run;
}

/** Copy new commentary lines into the full log. The engine adds newest first. */
function collect(run) {
  const f = run.m.feed;
  const fresh = [];
  for (const e of f) { if (e === run.lastFeed) break; fresh.push(e); }
  if (f.length) run.lastFeed = f[0];
  for (let i = fresh.length - 1; i >= 0; i--) run.log.push({ step: run.step, min: fresh[i].min, text: fresh[i].text, kind: fresh[i].kind || '' });
}

/**
 * Play up to n steps. Stops early at half-time (if waiting for the managers) and at full time.
 * Returns 'halftime', 'ended' or 'ok'.
 */
function advance(run, n) {
  return withDice(run, () => {
    for (let i = 0; i < n; i++) {
      const m = run.m;
      if (m.ended) return 'ended';
      if (m.htWait) return 'halftime';
      sim.step();
      run.step++;
      collect(run);
      if (m.htWait && run.halfTimeAt == null) { run.halfTimeAt = run.step; return 'halftime'; }
    }
    return run.m.ended ? 'ended' : run.m.htWait ? 'halftime' : 'ok';
  });
}

/** Bank a player's numbers under his id before a sub swaps someone else into his slot. */
function bank(run, p) {
  if (!p.id) return;
  const t = run.tally[p.id] || { goals: 0, yellow: 0, red: 0, rat: 0, played: true, team: p.team };
  t.goals += p.goals || 0;
  if (p.card >= 1) t.yellow = Math.max(t.yellow, p.card >= 2 ? 2 : 1);
  if (p.sentOff) t.red = 1;
  t.rat = Math.max(t.rat, p.rat || 0);
  run.tally[p.id] = t;
}

/**
 * A manager's change during the match (side 0 = home, 1 = away).
 * input: { t:'approach', v } | { t:'mentality'|'press'|'tempo'|'width'|'line'|'passing', v:0..4 } | { t:'talk', v } | { t:'sub', out:slot, bench:index } | { t:'chant' } | { t:'resume' }
 * { t:'shotpow', v:0..3 }: how hard your players strike (Dogara, phase 10: placed, normal, hard, full power).
 * Returns { ok, reason }. Applied inputs are recorded with the step they happened at.
 */
function apply(run, side, input) {
  const m = run.m;
  if (m.ended) return { ok: false, reason: 'The match is over.' };
  const tc = m.teams[side].tc;
  const r = withDice(run, () => {
    switch (input && input.t) {
      case 'approach':
        if (!APPROACHES.includes(input.v)) return { ok: false, reason: 'No such approach.' };
        tc.tactic = input.v; break;
      case 'style': {
        const ok = tc.styles || ['press', 'counter', 'possession', 'direct', 'compact'];
        if (!ok.includes(input.v)) return { ok: false, reason: 'You don\'t own that style.' };
        tc.style = input.v; sim.refreshTac(side); sim.refreshTac(1 - side);
        return { ok: true };
      }
      case 'mentality': case 'press': case 'tempo': case 'width': case 'line': case 'passing': {
        const v = Number(input.v);
        if (!Number.isInteger(v) || v < 0 || v > 4) return { ok: false, reason: 'Sliders go from 0 to 4.' };
        tc.sliders[input.t] = v; break;
      }
      case 'talk':
        if (!m.htWait) return { ok: false, reason: 'Team talks are at half-time.' };
        if (!TALKS.includes(input.v)) return { ok: false, reason: 'No such team talk.' };
        tc.talk = input.v; m.talk[side] = input.v; break;
      case 'sub': {
        const onPitch = m.players.filter((p) => p.team === side);
        const outP = onPitch[Number(input.out)];
        const bi = Number(input.bench);
        const bench = m.teams[side].bench;
        if (!outP || outP.off || outP.sentOff) return { ok: false, reason: 'Pick a player who is on the pitch.' };
        if (!Number.isInteger(bi) || !bench[bi]) return { ok: false, reason: 'Pick someone from the bench.' };
        if (m.subsLeft[side] <= 0) return { ok: false, reason: 'No subs left.' };
        const inId = bench[bi].id || null;
        bank(run, outP);
        if (!sim.doSub(side, outP, bi)) return { ok: false, reason: 'That sub can\'t be made now.' };
        outP.id = inId;
        break;
      }
      case 'pen':
        if (!sim.penPick(side, Number(input.v))) return { ok: false, reason: 'Not your pick now.' };
        return { ok: true };
      case 'shotpow': {
        const v = Number(input.v);
        if (!Number.isInteger(v) || v < 0 || v > 3) return { ok: false, reason: 'Shot power goes from 0 to 3.' };
        tc.shotPow = v; break;
      }
      case 'chant':
        if (!m.chants || m.chants[side] <= 0) return { ok: false, reason: 'The crowd has used all its chants.' };
        if (sim.liftOf(side) > 0) return { ok: false, reason: 'They are still singing.' };
        if (!sim.doChant(side)) return { ok: false, reason: 'Not now.' };
        run.chanted = run.chanted || [0, 0]; run.chanted[side]++;   // only chants a manager starts come off the club's paid stock
        break;
      case 'resume':
        if (!m.htWait) return { ok: false, reason: 'Not at half-time.' };
        m.htWait = false; break;
      default: return { ok: false, reason: 'Unknown change.' };
    }
    const prevTac = m.tac[side] || {};
    m.tac[side] = { ...sim.dials(tc, m.min, m.score), edge: prevTac.edge || 0, styleKey: prevTac.styleKey };   // keep the style edge (it only changes with the style)
    return { ok: true };
  });
  if (r.ok) { run.inputs.push({ at: run.step, side, ...pick(input) }); collect(run); }
  return r;
}
const pick = (i) => { const o = { t: i.t }; for (const k of ['v', 'out', 'bench']) if (i[k] !== undefined) o[k] = i[k]; return o; };

/** Play to the end with no more changes (skip, leave, or a match cut off by a restart). */
function finish(run, maxSteps = 40000) {
  while (!run.m.ended && run.step < maxSteps) {
    const s = advance(run, 2000);
    if (s === 'halftime') apply(run, 0, { t: 'resume' });
  }
  return run;
}

/** Play a stored match again from its seed and inputs (replays, restarts, checks). */
function replay({ cfg, seed, inputs = [] }, { untilStep = Infinity } = {}) {
  const run = start(cfg, seed);
  const queue = inputs.slice();
  while (!run.m.ended && run.step < untilStep && run.step < 40000) {
    while (queue.length && queue[0].at <= run.step) { const i = queue.shift(); apply(run, i.side, i); }
    const next = queue.length ? queue[0].at : Infinity;
    const s = advance(run, Math.max(1, Math.min(2000, next - run.step, untilStep - run.step)));
    if (s === 'halftime' && !(queue.length && queue[0].at <= run.step)) {
      // nobody pressed resume: half-time ran out on its own
      if (!queue.some((i) => i.t === 'resume' && i.at === run.step)) apply(run, 0, { t: 'resume' });
    }
  }
  return run;
}

const r1 = (x) => Math.round(x * 10) / 10;

/** Names, kits and slots: sent once when a page opens the match. */
function header(run) {
  const m = run.m;
  return {
    teams: m.teams.map((t) => ({ name: t.name, short: t.short, kit: t.kit, gkKit: t.gkKit, form: t.form, manager: t.manager, bench: t.bench.map((b) => ({ id: b.id || null, name: b.name, short: b.short || b.name, role: b.role })) })),
    players: m.players.map((p) => ({ id: p.id || null, team: p.team, name: p.name, short: p.short, num: p.num, role: p.role })),
    kind: run.cfg.kind || 'Match', online: !!run.cfg.online,
  };
}

/** A small picture of the match right now (about 10 a second go to the page). */
function frame(run) {
  const m = run.m, b = m.ball;
  return {
    step: run.step, min: Math.floor(m.min), half: m.half, state: m.state, score: m.score.slice(), htWait: !!m.htWait,
    ball: [r1(b.x), r1(b.y), r1(b.z || 0)],
    p: m.players.map((p) => [r1(p.x), r1(p.y), (p.off ? 1 : 0) | (p.card >= 1 ? 2 : 0) | (p.sentOff ? 4 : 0) | (b.owner === p ? 8 : 0), Math.round(p.stam)]),
    names: m.players.map((p) => p.short),
    subsLeft: m.subsLeft.slice(),
    cc: m.cc ? m.cc.text : '',
    banner: m.banner && m.banner.t > 0 ? { text: m.banner.text, sub: m.banner.sub || '' } : null,
  };
}

/** Everything that matters once the whistle goes. */
function summary(run) {
  const m = run.m;
  for (const p of m.players) bank(run, p);
  const best = m.players.filter((p) => !p.sentOff).sort((a, c) => (c.rat || 0) - (a.rat || 0))[0] || m.players[0];
  const stats = {};
  for (const k of ['poss', 'shots', 'sot', 'corners', 'fouls', 'yel', 'red', 'saves', 'drib', 'dribOk', 'pass', 'passOk', 'xg']) stats[k] = (m[k] || [0, 0]).slice();
  stats.xg = m.xg.map((x) => Math.round(x * 100) / 100);
  const pt = m.poss[0] + m.poss[1];
  if (pt) stats.possPct = [Math.round((m.poss[0] / pt) * 100), 100 - Math.round((m.poss[0] / pt) * 100)];
  const chantsSung = [0, 1].map((t) => Math.max(0, ((m.teams[t].tc || {}).chantUses || 0) - ((m.chants || [])[t] || 0)));
  return {
    chantsSung, chantsStarted: (run.chanted || [0, 0]).slice(),
    score: (m.reg || m.score).slice(), pens: m.reg ? [m.score[0] - m.reg[0], m.score[1] - m.reg[1]] : null, steps: run.step,
    motm: { team: best.team, id: best.id || null, name: best.name, rating: r1(Math.min(10, best.rat || 6)) },
    stats,
    players: Object.entries(run.tally).map(([id, t]) => ({ id, team: t.team, goals: t.goals, yellow: t.yellow, red: t.red, rating: r1(Math.min(10, t.rat)) })),
    booked: m.booked.map((x) => ({ team: x.team, name: x.name, kind: x.kind, min: x.min })),
    goals: (m.goalLog || []).slice(),
  };
}

module.exports = { STEPS_PER_SEC, HALF_TIME_MS, seededRng, start, advance, apply, finish, replay, header, frame, summary, APPROACHES, TALKS };
