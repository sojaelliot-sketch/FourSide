// Matches (group 3): the server plays every match, so nobody can fake a result.
// The engine is the same one the page draws with (@volta/match-sim). A match is
// fully described by its config, a seed and the manager's inputs, so:
//   - the page gets about 10 small frames a second over the live channel,
//   - a replay is the same three things played again,
//   - a match cut off by a restart is finished from what was saved.
const { GameError } = require('@volta/db');
const { addCoinsTx } = require('@volta/db/src/coins');
const { newId } = require('@volta/db/src/ids');
const R = require('@volta/match-sim/src/runner');
const core = require('@volta/game-core');
const { match: M, club: C, plans, players: P, time, bot: BOT, online: ON, economy } = core;
const stadium = core.data.stadium;

const fail = (reason, code = 'not_allowed') => { throw new GameError(code, reason); };
const must = (r) => { if (!r.ok) fail(r.reason); return r; };

const KEEP_MATCHES = 30;     // per club, in the list
const KEEP_REPLAYS = 10;     // per club, with the full commentary and inputs
const MAX_MATCH_MS = 20 * 60_000;
const MAX_PAUSE_MS = 3 * 60_000;      // an offline match waits at most 3 minutes while its manager changes the game plan
const APPLY_PLAN_COST = 150;
const KICKOFF_COUNTDOWN_MS = 5000;   // online: both pages count down 5 s
const MAX_WATCHERS = 200;
const FINAL_LEAD_MS = 60_000;      // a final is announced a minute before kick-off
const SLIDERS = ['mentality', 'press', 'tempo', 'width', 'line', 'passing'];

function createMatchService({ db, live, club: CS, rng = Math.random, now = () => Date.now(), log = console, tickMs = 100 }) {
  const today = () => time.lagosDay(now());
  const runs = new Map();          // matchId -> { id, run, accountId, clubId, kind, speed, htSince, startedMs, sentLog }
  let timer = null;

  // ─── helpers ───
  const replayOf = (tx, matchId) => tx.findOne('replays', (r) => r.matchId === matchId);
  const liveMatchOf = (tx, clubId) => tx.findOne('matches', (m) => (m.clubId === clubId || m.awayClubId === clubId) && m.status === 'live');
  const offline = (st) => !st.run.cfg.online;

  // Competitions (group 6) plug in here: today's real league fixture, and a call after every finished match.
  const hooks = { division: null, settled: [] };

  /** Today's division opponent, fixed for the day once someone looks at it. */
  function divisionFixtureTx(tx, club, rating) {
    const d = today();
    if (hooks.division) {
      const f = hooks.division(tx, club);
      if (f) return { day: d, ...f };   // { away, fixtureId, played, real, block }
    }
    if (club.nextMatch && club.nextMatch.day === d && club.nextMatch.away) return club.nextMatch;
    const away = M.divisionOpponent(club.id, d, rating);
    const nm = { day: d, away };
    tx.update('clubs', club.id, { nextMatch: nm });
    return nm;
  }

  /** Rough chances from the two ratings (the full sim runs in Study opponent). */
  function chances(mine, theirs) {
    const win = 1 / (1 + Math.exp(-(mine - theirs) / 6));
    const draw = 0.22;
    const w = Math.round(win * (1 - draw) * 100), dr = Math.round(draw * 100);
    return { win: w, draw: dr, loss: 100 - w - dr };
  }

  function myTeam(tx, club, { plan, approach, words } = {}) {
    const squad = CS.activeSquad(club);
    const players = CS.squadOf(tx, club.id);
    const r = must(M.teamCfg({ club, squad, planSlot: plan || squad.activePlan || 'A', players, now: now(), approach, words }));
    const acc = club.accountId && tx.get('accounts', club.accountId);
    if (acc && acc.role === 'ai') r.team = M.easeTeam(r.team, aiDial());   // the owner's AI difficulty dial
    return r;
  }
  /** The owner's AI difficulty dial (0.4 to 1), set on the Analysis page. */
  const aiDial = () => { const r = db.store.get('gameSettings', 'aiDial'); return r && r.dial != null ? Math.max(0.4, Math.min(1, Number(r.dial))) : 1; };
  const easeAi = (team) => (team && team.auto ? M.easeAuto(team, aiDial()) : team);

  // ─── Play page ───
  async function playView(account) {
    return db.store.transaction((tx) => {
      const club = CS.clubOf(tx, account.id);
      CS.ensureSetupTx(tx, club);
      const c = tx.get('clubs', club.id);
      const squad = CS.activeSquad(c);
      const players = CS.squadOf(tx, c.id);
      const rating = C.teamRating(squad.lineup, players, now(), [], club.bonds || null);
      const fx = divisionFixtureTx(tx, c, rating.ovr);
      const lc = C.checkLineup(squad.lineup, players, now());
      const d = today();
      const studied = tx.find('studyReports', (r) => r.clubId === c.id && r.day === d).length;
      const lm = liveMatchOf(tx, c.id);
      return {
        rating, lineupOk: lc.ok, lineupProblem: lc.ok ? null : lc.reason,
        division: { opponent: fx.away.name, level: fx.away.level, played: fx.fixtureId ? !!fx.played : !!(c.daily && c.daily.divisionDay === d), chances: chances(rating.ovr, fx.away.level), fixtureId: fx.fixtureId || null, realManager: !!fx.real, oppOnline: fx.real ? !!fx.oppOnline : null, waiting: !!fx.waiting, note: fx.block || null },
        aiMatchesToday: c.aiPay && c.aiPay.day === d ? c.aiPay.n : 0, aiFullPay: 20,
        study: { used: studied, limit: limitText(plans.limit(c, 'studyPerDay')), scoutReports: (c.inventory && c.inventory.scoutReports) || 0 },
        pay: (() => { const r = (result, motmMine) => M.rewards({ kind: 'division', result, motmMine }); return { win: r('win').total, draw: r('draw').total, loss: r('loss').total, motm: r('win', true).motm }; })(),
        entryFee: economy.costPrice(BOT.ECONOMY.MATCH_ENTRY_FEE), tutorialDone: !!c.tutorialDone,
        liveMatch: lm ? lm.id : null,
        recent: recentTx(tx, c.id, 5),
      };
    });
  }
  const limitText = (n) => (n === Infinity ? 'unlimited' : n);

  // ─── starting a match ───
  /** body: { kind:'quick'|'division'|'tutorial', difficulty:'Easy'|'Medium'|'Hard', plan:'A'|'B'|'C', approach, words } */
  async function start(account, body = {}, key = null) {
    const kind = body.kind;
    const isMode = core.modes.MODE_KINDS.includes(kind);   // the three new play modes (phase 9): services/modes.js
    if (!['quick', 'division', 'tutorial'].includes(kind) && !isMode) fail('Pick a quick match, your division match or the tutorial.');
    const res = await CS.act(account, key, (tx, club) => {
      if (liveMatchOf(tx, club.id)) fail('You already have a match on. Finish it first.', 'busy');
      const approach = body.approach && R.APPROACHES.includes(body.approach) ? body.approach : null;
      // a draft side is built from the drafted players, so your own squad's fitness doesn't matter there
      const mine = kind === 'draft' ? { team: null, rating: { ovr: 70 }, lineup: {} } : myTeam(tx, club, { plan: body.plan, approach, words: body.words });
      const d = today();
      let away, difficulty = null, fixtureId = null, flipped = false, assistOf = null, viaCup = false, final = null, mode = null;
      if (isMode) {
        if (!hooks.mode) fail('Not available.');
        mode = hooks.mode.setup(tx, club, kind, body, mine);
        away = mode.away;
        if (mode.home) mine.team = mode.home;
      }
      else if (kind === 'quick') {
        difficulty = body.difficulty || 'Medium';
        // the opponent shown on the man-marking screen, if it was picked in the last half hour
        const nq = club.nextQuick;
        away = nq && nq.difficulty === difficulty && now() - nq.at < 30 * 60_000 ? nq.away : must(M.quickOpponent(mine.rating.ovr, difficulty, rng)).team;
        if (nq) tx.update('clubs', club.id, { nextQuick: null });
      }
      else if (kind === 'division' && (body.assistant || body.fixtureId)) {
        // a real manager who isn't online: their assistant plays their saved lineup and plan, live, now
        if (!hooks.assist) fail('Not available.');
        const fid = body.fixtureId || (divisionFixtureTx(tx, club, mine.rating.ovr) || {}).fixtureId;
        const a = hooks.assist(tx, club, fid);
        const oc = tx.get('clubs', a.oppClubId);
        away = myTeam(tx, oc).team;
        fixtureId = a.fixtureId; flipped = a.flipped; assistOf = oc.id; viaCup = a.comp === 'cup'; final = a.final || null;
      }
      else if (kind === 'division') {
        const fx = divisionFixtureTx(tx, club, mine.rating.ovr);
        if (fx.block) fail(fx.block, fx.oppOnline ? 'real_fixture_online' : 'real_fixture');
        if (fx.fixtureId ? fx.played : club.daily && club.daily.divisionDay === d) fail('You\'ve played today\'s division match. The next one is tomorrow.');
        away = fx.away; fixtureId = fx.fixtureId || null; flipped = !!fx.flipped;
      } else {
        if (club.tutorialDone) fail('You\'ve done the tutorial already.');
        away = M.aiTeam({ name: 'Fourside Academy', short: 'VAC', c1: '#F1E6CF', c2: '#1E2738', level: mine.rating.ovr - 12 });
      }
      const entry = mode ? mode.entry || 0 : kind === 'tutorial' ? 0 : economy.costPrice(BOT.ECONOMY.MATCH_ENTRY_FEE);
      if (entry) CS_charge(tx, club, entry, mode ? `mode:${kind}:entry` : 'match_entry');
      const marks = cleanMarks(body.marks);
      if (marks) mine.team.marks = marks;
      away = easeAi(away);
      const cfg = M.matchCfg({ kind, home: mine.team, away });
      if (kind === 'tutorial') cfg.tutorial = true;
      if (mode && mode.cfg) Object.assign(cfg, mode.cfg);
      const seed = Math.floor(rng() * 2 ** 31);
      const id = newId();
      tx.insert('matches', id, {
        clubId: club.id, accountId: account.id, kind, difficulty, status: 'live', seed, day: d, startedAt: new Date(now()).toISOString(),
        plan: body.plan || CS.activeSquad(club).activePlan, captain: mine.lineup.captain, home: club.name, away: away.name, entry,
        ...(fixtureId ? { fixtureId, flipped } : {}), ...(assistOf ? { assistOf } : {}), ...(final ? { broadcast: { title: final } } : {}), ...(mode ? { mode: mode.meta || {} } : {}),
      });
      if (fixtureId) for (const fn of hooks.started || []) fn(tx, fixtureId, id);
      tx.insert('replays', newId(), { matchId: id, clubId: club.id, seed, cfg, inputs: [] });
      if (kind === 'division' && !viaCup) tx.update('clubs', club.id, { daily: { ...(tx.get('clubs', club.id).daily || {}), divisionDay: d } });
      return { matchId: id, swaps: mine.swaps || [] };
    });
    if (!runs.has(res.matchId)) {
      const m = db.store.get('matches', res.matchId);
      if (m && m.status === 'live') { boot(m); if (m.broadcast) live.broadcast({ t: 'final.live', matchId: m.id, title: m.broadcast.title, home: m.home, away: m.away, kickoffInMs: 0 }); }
    }
    return { matchId: res.matchId, swaps: res.swaps || [], ...openView(res.matchId, account.id) };
  }
  const CS_charge = (tx, club, amount, reason) => addCoinsTx(tx, club.id, -amount, reason);

  /** Man marking: { myOutfieldIdx (1-3): theirOutfieldIdx (1-3) }, each of theirs marked once at most. */
  function cleanMarks(m) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
    const out = {}, used = new Set();
    for (const [k, v] of Object.entries(m)) {
      const a = Number(k), b = Number(v);
      if (![1, 2, 3].includes(a) || ![1, 2, 3].includes(b) || used.has(b)) continue;
      used.add(b); out[a] = b;
    }
    return Object.keys(out).length ? out : null;
  }

  /** Who you will face, for the man-marking screen. body: { kind:'quick'|'division', difficulty } */
  async function opponent(account, body = {}) {
    const kind = body.kind === 'division' ? 'division' : 'quick';
    return CS.act(account, null, (tx, club) => {
      const mine = myTeam(tx, club, { plan: body.plan });
      let away;
      if (kind === 'division') {
        const fx = divisionFixtureTx(tx, club, mine.rating.ovr);
        if (fx.block) fail(fx.block, 'real_fixture');
        away = fx.away;
      } else {
        const difficulty = body.difficulty || 'Medium';
        const nq = club.nextQuick;
        if (nq && nq.difficulty === difficulty && now() - nq.at < 30 * 60_000) away = nq.away;
        else { away = must(M.quickOpponent(mine.rating.ovr, difficulty, rng)).team; tx.update('clubs', club.id, { nextQuick: { difficulty, away, at: now() } }); }
      }
      const t = R.start(M.matchCfg({ kind, home: mine.team, away }), 1).m.teams[1];
      const role = { GK: 'GK', DF: 'DEF', MF: 'MID', FW: 'FWD' };
      return { name: away.name, short: t.short, kit: t.kit, gkKit: t.gkKit, form: t.form || '', players: t.players.map((p, i) => ({ i, name: p.name, short: p.short, role: role[p.role] || p.role, ovr: Math.round(p.role === 'GK' ? p.gk : (p.pace + p.shoot + p.pass + p.tech + p.fit) / 5), hx: p.hx, hy: p.hy })) };
    });
  }

  function sidesOf(m) { return [{ accountId: m.accountId, clubId: m.clubId }, m.awayClubId ? { accountId: m.awayAccountId, clubId: m.awayClubId } : null]; }
  const sideOf = (st, accountId) => st.sides.findIndex((s) => s && s.accountId === accountId);
  const audience = (st) => [...new Set([...st.sides.filter(Boolean).map((s) => s.accountId), ...st.watchers])];
  const sendAll = (st, ev) => { for (const a of audience(st)) live.send(a, ev); };

  function boot(m, { startDelayMs = 0 } = {}) {
    const rp = db.store.findOne('replays', (r) => r.matchId === m.id);
    const run = rp.inputs.length ? R.replay({ cfg: rp.cfg, seed: rp.seed, inputs: rp.inputs }) : R.start(rp.cfg, rp.seed);
    const st = {
      id: m.id, run, sides: sidesOf(m), kind: m.kind, online: !!rp.cfg.online, broadcast: m.broadcast || null, speed: 1, htSince: null, ready: [false, false],
      assist: !!m.assistOf, startedMs: Date.parse(m.startedAt), sentLog: run.log.length, sentInp: run.inputs.length, paused: null, watchers: new Set(), away: [null, null], waitUntil: now() + startDelayMs, forfeit: null,
    };
    runs.set(m.id, st);
    if (!timer) { timer = setInterval(tick, tickMs); timer.unref?.(); }
    return st;
  }

  /** What a page needs to show a match it has just opened (or reopened, or is watching). */
  function openView(matchId, accountId = null) {
    const st = runs.get(matchId);
    if (!st) return { status: 'done' };
    return {
      status: 'live', side: accountId ? sideOf(st, accountId) : -1, online: st.online, final: st.broadcast ? st.broadcast.title : null, header: R.header(st.run), frame: R.frame(st.run), log: st.run.log,
      speed: st.speed, canSkip: offline(st) && !st.assist, kickoffInMs: Math.max(0, st.waitUntil - now()), ready: st.ready.slice(), watchers: st.watchers.size,
      halfTimeLeftMs: st.htSince ? Math.max(0, R.HALF_TIME_MS - (now() - st.htSince)) : null,
      // the page plays the same engine in step with the server: config, dice seed and every change so far
      cfg: st.run.cfg, seed: st.run.seed, step: st.run.step, inputs: st.run.inputs, paused: !!st.paused,
    };
  }

  // ─── the clock ───
  function tick() {
    for (const st of [...runs.values()]) {
      try { stepOne(st); } catch (e) { log.error('[match] tick', st.id, e); finishNow(st).catch((x) => log.error('[match] finish', x)); }
    }
    if (!runs.size && timer) { clearInterval(timer); timer = null; }
  }

  function stepOne(st) {
    if (st.settling) return;
    const run = st.run;
    if (now() < st.waitUntil) return;                                 // online kick-off countdown
    if (st.paused) { if (now() - st.paused < MAX_PAUSE_MS) return; st.paused = null; sendAll(st, { t: 'match.paused', id: st.id, paused: false }); }
    if (now() - st.startedMs > MAX_MATCH_MS) return finishNow(st);
    if (st.online) for (const s of [0, 1]) if (st.away[s] && now() - st.away[s] > ON.RECONNECT_GRACE_MS) return forfeit(st, s);
    if (st.htSince) {
      if (now() - st.htSince < R.HALF_TIME_MS && !(st.online ? st.ready[0] && st.ready[1] : st.ready[0] || st.ready[1])) return;
      resumeNow(st).catch((e) => log.error('[match] resume', e));
      return;
    }
    st.acc = (st.acc || 0) + (R.STEPS_PER_SEC * tickMs / 1000) * st.speed;
    const n = Math.floor(st.acc);
    if (!n) return;
    st.acc -= n;
    const s = R.advance(run, n);
    push(st);
    if (s === 'halftime') { st.htSince = now(); st.ready = [false, false]; sendAll(st, { t: 'match.halftime', id: st.id, leftMs: R.HALF_TIME_MS }); }
    if (s === 'ended') settle(st).catch((e) => log.error('[match] settle', e));
  }

  function push(st) {
    const lines = st.run.log.slice(st.sentLog);
    st.sentLog = st.run.log.length;
    const n0 = st.sentInp, inp = st.run.inputs.slice(n0);
    st.sentInp = st.run.inputs.length;
    sendAll(st, { t: 'match.frame', id: st.id, f: R.frame(st.run), lines, ...(inp.length ? { inp, n0 } : {}) });
  }

  async function saveInput(st) {
    const saved = st.run.inputs[st.run.inputs.length - 1];
    await db.store.transaction((tx) => { const rp = replayOf(tx, st.id); if (rp) tx.update('replays', rp.id, { inputs: [...rp.inputs, saved] }); });
  }
  async function resumeNow(st) {
    if (!st.htSince) return;
    st.htSince = null; st.ready = [false, false]; st.paused = null;   // a pause left over from the game-plan screen must not freeze the second half
    if (R.apply(st.run, 0, { t: 'resume' }).ok) await saveInput(st);
    push(st);
  }

  // ─── the managers' changes ───
  /** body: { id, t: approach|mentality|press|tempo|width|line|passing|talk|sub|resume|speed|skip|leave, v, out, bench } */
  async function control(account, body = {}) {
    const st = runs.get(String(body.id || ''));
    if (!st) fail('That match isn\'t on any more.', 'not_live');
    const side = sideOf(st, account.id);
    if (side < 0) fail('That isn\'t your match.', 'not_yours');
    if (st.settling) fail('The match is over.', 'not_live');
    const t = body.t;
    if (t === 'speed') {
      if (!offline(st)) fail('Speed is fixed in online matches.');
      if (st.assist && Number(body.v) > 1) fail('This counts against a real manager: it plays at normal speed.');
      const v = Number(body.v); if (![1, 2, 4].includes(v)) fail('Speed is 1x, 2x or 4x.');
      st.speed = v; return { ok: true, speed: v };
    }
    if (t === 'pause') {
      if (!offline(st)) fail('Online matches keep running.');
      st.paused = body.v ? now() : null;
      sendAll(st, { t: 'match.paused', id: st.id, paused: !!st.paused });
      return { ok: true, paused: !!st.paused };
    }
    if (t === 'skip') {
      if (!offline(st)) fail('There\'s no skipping an online match.');
      // a real manager's assistant: it counts in full for both clubs, so it is played out like a live game
      if (st.assist) fail('This counts against a real manager: no skipping, play it out.');
      return { ok: true, result: await finishNow(st) };
    }
    if (t === 'leave') {
      if (!offline(st)) return { ok: true, result: await forfeit(st, side) };   // leaving online = a loss
      return { ok: true, result: await finishNow(st) };
    }
    if (t === 'resume') {
      if (!st.htSince) fail('Not at half-time.');
      st.ready[side] = true;
      sendAll(st, { t: 'match.ready', id: st.id, ready: st.ready.slice() });
      // online: both must be ready; otherwise the one manager in it (home OR away: an away assistant match too) decides
      if (st.online ? st.ready[0] && st.ready[1] : st.ready[side]) await resumeNow(st);
      return { ok: true, waiting: !!st.htSince };
    }
    if (now() < st.waitUntil) fail('Wait for kick-off.');
    const r = R.apply(st.run, side, { t, v: body.v, out: body.out, bench: body.bench });
    if (!r.ok) fail(r.reason);
    await saveInput(st);   // so a restart (or a replay) plays the same match
    push(st);
    return { ok: true };
  }

  /** Skip or a stuck match: play the rest at once and settle. */
  async function finishNow(st) {
    if (st.settling) return st.settled;
    R.finish(st.run);
    push(st);
    return settle(st);
  }

  /** An online manager left (or didn't come back in time): he loses. */
  function forfeit(st, side) {
    if (st.settling) return st.settled;
    st.forfeit = side;
    sendAll(st, { t: 'match.forfeit', id: st.id, side });
    return settle(st);
  }

  /** The page's live channel opened or closed: online matches give a dropped manager 20 s. */
  live.onPresence?.((accountId, isOnline) => {
    for (const st of runs.values()) {
      if (!isOnline) st.watchers.delete(accountId);
      if (!st.online || st.broadcast) continue;   // a final plays on: an absent manager's assistant runs the side
      const s = sideOf(st, accountId);
      if (s < 0) continue;
      st.away[s] = isOnline ? null : now();
      sendAll(st, { t: isOnline ? 'match.back' : 'match.opponent_away', id: st.id, side: s, graceMs: ON.RECONNECT_GRACE_MS });
    }
  });

  // ─── the final whistle ───
  function settle(st) {
    if (st.settling) return st.settled;
    st.settling = true;
    st.settled = settleRun(st.id, st.run, { live: true, forfeit: st.forfeit }).then((result) => {
      runs.delete(st.id);
      st.sides.forEach((s, i) => { if (s && result) live.toAccount(s.accountId, { t: 'match.end', id: st.id, result: result.sides ? result.sides[i] : result }); });
      for (const w of st.watchers) live.send(w, { t: 'match.end', id: st.id, score: result && result.score });
      return result;
    }).catch((e) => {
      // try again on the next tick; after 3 failures leave it for the restart check (recover)
      st.fails = (st.fails || 0) + 1;
      if (st.fails >= 3) runs.delete(st.id); else st.settling = false;
      throw e;
    });
    return st.settled;
  }

  async function settleRun(matchId, run, { live: watched, forfeit: quit = null }) {
    const sum = R.summary(run);
    let score = sum.score.slice();
    if (quit != null) { const w = 1 - quit; if (score[w] <= score[quit]) score = w === 0 ? [3, 0] : [0, 3]; }
    const out = await db.store.transaction((tx) => {
      const m = tx.get('matches', matchId);
      if (!m || m.status !== 'live') return m ? m.result : null;
      const sides = sidesOf(m);
      const d = time.lagosDay(Date.parse(m.startedAt));
      let pairN = 0;
      if (m.kind === 'online') {
        pairN = tx.find('matches', (x) => x.kind === 'online' && x.status === 'done' && x.day === d && [x.clubId, x.awayClubId].sort().join() === [m.clubId, m.awayClubId].sort().join()).length + 1;
      }
      const per = sides.map((s, i) => (s ? settleSide(tx, m, i, { sum, score, watched, quit, pairN }) : null));
      tx.update('matches', matchId, {
        status: 'done', endedAt: new Date(now()).toISOString(), score, playedScore: sum.score, result: M.resultOf(score[0], score[1]), forfeit: quit,
        rewards: per[0].rewards, mmrDelta: per[0].mmrDelta, awayRewards: per[1] ? per[1].rewards : null,
        motm: sum.motm, stats: sum.stats, booked: sum.booked, events: per[0].events,
      });
      const rp = replayOf(tx, matchId);
      if (rp) tx.update('replays', rp.id, { inputs: run.inputs, log: run.log, steps: run.step });
      if (m.fixtureId) for (const fn of hooks.settled) fn(tx, tx.get('matches', matchId), score, sum);
      for (const fn of hooks.any || []) fn(tx, tx.get('matches', matchId), score);
      for (const s of sides) if (s) pruneTx(tx, s.clubId);
      return { ...per[0], sides: per };
    });
    watch(matchId, sum).catch(() => {});
    return out;
  }

  const mxpTx = (tx, id, n) => { const c = id && tx.get('clubs', id); if (c && c.accountId && n > 0) tx.update('clubs', id, { mxp: (c.mxp || 0) + n }); };   // manager XP (phase 9)
  /** One club's side of a finished match: coins, players, record, missions, inbox. */
  function settleSide(tx, m, s, { sum, score, watched, quit, pairN }) {
    const clubId = s === 0 ? m.clubId : m.awayClubId;
    const club = tx.get('clubs', clubId);
    const squad = CS.squadOf(tx, club.id);
    const gf = score[s], ga = score[1 - s];
    const result = M.resultOf(gf, ga);
    const mine = sum.players.filter((p) => p.team === s);
    const tally = Object.fromEntries(mine.map((p) => [p.id, p]));
    const motmId = sum.motm.team === s ? sum.motm.id : null;
    const d = time.lagosDay(Date.parse(m.startedAt));
    // coins
    let aiCount = 0;
    if (m.kind === 'quick') { aiCount = (club.aiPay && club.aiPay.day === d ? club.aiPay.n : 0) + 1; tx.update('clubs', club.id, { aiPay: { day: d, n: aiCount } }); }
    const tier = club.ground && !club.ground.dormant ? stadium.tiers[club.ground.tier || 0] : null;
    let rw;
    if (m.kind === 'tutorial') rw = { result: 300, motm: 0, total: 300, factor: 1, note: 'Tutorial done: +300 MW.' };
    else if (quit === s) { rw = { result: 0, motm: 0, total: 0, factor: 0, note: 'You left the match, so it counts as a loss and pays nothing.' }; if (m.mode && hooks.mode) hooks.mode.reward(tx, m, club, 'loss'); }
    else if (m.kind === 'online' && pairN > ON.PAIR_FULL_PAY) rw = { result: 0, motm: 0, total: 0, factor: 0, note: `You two have played ${ON.PAIR_FULL_PAY} times today: more matches between you pay nothing until tomorrow.` };
    else if (m.mode && hooks.mode) rw = hooks.mode.reward(tx, m, club, result, [gf, ga]);
    else rw = M.rewards({ kind: m.kind, result, motmMine: !!motmId, aiCountToday: aiCount || 1, stadiumBonusPct: s === 0 && tier ? Number(tier.coins) || 0 : 0 });
    const boost = m.kind !== 'tutorial' && rw.total > 0 && hooks.boost ? hooks.boost(tx, m) : 1;   // Golden Hour (group 7)
    if (boost > 1) rw = { ...rw, total: Math.round(rw.total * boost), boost, note: `${rw.note ? rw.note + ' ' : ''}Golden Hour: ×${boost}.` };
    if (rw.total > 0) addCoinsTx(tx, club.id, rw.total, m.mode ? `mode:${m.kind}` : 'match_reward', { refType: 'match', refId: m.id });
    // players
    const capt = s === 0 ? m.captain : m.awayCaptain;
    const fx = M.afterMatch({ squad, played: mine.map((p) => p.id), tally, gf, ga, motmId, captainId: capt, live: watched, now: now(), rng });
    for (const [id, ch] of Object.entries(fx.patches)) tx.update('players', id, ch);
    // careers at this club (the Hall of Fame reads these)
    if (m.kind !== 'tutorial' && m.kind !== 'draft') for (const p of mine) {
      const pl = tx.get('players', p.id); if (!pl) continue;
      const id = club.id + ':' + p.id, row = tx.get('careers', id);
      const add = { apps: 1, goals: (tally[p.id] && tally[p.id].goals) || 0, motm: motmId === p.id ? 1 : 0 };
      if (row) tx.update('careers', id, { name: pl.nickname || pl.name, apps: row.apps + add.apps, goals: row.goals + add.goals, motm: row.motm + add.motm, lastAt: new Date(now()).toISOString() });
      else tx.insert('careers', id, { clubId: club.id, playerId: p.id, name: pl.nickname || pl.name, pos: pl.pos, ...add, lastAt: new Date(now()).toISOString() });
    }
    // club record
    const c = tx.get('clubs', club.id);
    const dm = m.kind === 'tutorial' || m.mode ? 0 : M.mmrDelta(result, m.difficulty || 'Medium');
    const mmr = Math.max(0, (c.mmr || 1000) + dm);
    // understanding: the four who played together this match grow closer (playstyles.bondsAfter)
    const bondIds = m.kind === 'tutorial' || m.kind === 'draft' ? [] : mine.map((p) => p.id).filter((id) => { const pl = tx.get('players', id); return pl && pl.clubId === club.id; }).slice(0, 4);
    if (bondIds.length >= 2) tx.update('clubs', club.id, { bonds: core.playstyles.bondsAfter(c.bonds, bondIds, Object.fromEntries(bondIds.map((id) => [id, core.playstyles.passOf(tx.get('players', id))]))) });
    tx.update('clubs', club.id, {
      wins: c.wins + (result === 'win' ? 1 : 0), draws: c.draws + (result === 'draw' ? 1 : 0), losses: c.losses + (result === 'loss' ? 1 : 0),
      goalsFor: (c.goalsFor || 0) + gf, goalsAgainst: (c.goalsAgainst || 0) + ga, mmr, rank: M.rankFor(mmr),
      winStreak: result === 'win' ? (c.winStreak || 0) + 1 : 0, bestWinStreak: Math.max(c.bestWinStreak || 0, result === 'win' ? (c.winStreak || 0) + 1 : 0), form: [result[0].toUpperCase(), ...(c.form || [])].slice(0, 5),
      ...(m.kind === 'tutorial' ? { tutorialDone: true } : {}),
    });
    // the crowd's voice: chants the manager started come off the club's stock, which never refills by itself
    // (an assistant or a skipped match can still sing, but never spends what the manager paid for)
    const sung = m.assistOf === club.id ? 0 : (sum.chantsStarted || [0, 0])[s] || 0;
    if (sung > 0 && club.accountId) tx.update('clubs', club.id, { chants: Math.max(0, core.match.chantsLeft(c) - sung) });
    if (m.kind !== 'tutorial') mxpTx(tx, club.id, core.levels.matchXp({ result, live: !!watched && m.assistOf !== club.id, quit: quit === s }));
    // missions
    CS.trackTx(tx, club.id, 'match');
    if (result === 'win') CS.trackTx(tx, club.id, 'win');
    if (gf) CS.trackTx(tx, club.id, 'goals', gf);
    if (m.kind === 'division') CS.trackTx(tx, club.id, 'division');
    if (m.kind === 'online') CS.trackTx(tx, club.id, 'online');
    // a note in the inbox
    const word = result === 'win' ? 'Won' : result === 'draw' ? 'Drew' : 'Lost';
    const extra = fx.events.filter((e) => ['red', 'yellow_ban', 'injury', 'level'].includes(e.kind)).map(eventText);
    db.notifications.addTx(tx, club.accountId, {
      kind: 'match', title: `${word} ${gf}–${ga} vs ${s === 0 ? m.away : m.home}`,
      body: [`+${rw.total} MW${rw.motm ? ' (with man of the match)' : ''}.`, rw.note, ...extra].filter(Boolean).join(' '), link: '/play?match=' + m.id,
    });
    return { matchId: m.id, side: s, score: [gf, ga], result, rewards: rw, mmrDelta: dm, motm: sum.motm, events: fx.events, stats: sum.stats, forfeit: quit };
  }

  // ─── online matches (group 4): started from an accepted challenge ───
  /** Inside the challenge's transaction: both clubs pay the entry, the match is saved. Boot it with bootOnline after. */
  function startOnlineTx(tx, ch) {
    const home = tx.get('clubs', ch.fromClubId), away = tx.get('clubs', ch.toClubId);
    for (const c of [home, away]) { CS.ensureSetupTx(tx, c); if (liveMatchOf(tx, c.id)) fail(`${c.name} is already in a match.`, 'busy'); }
    const h = tx.get('clubs', home.id), a = tx.get('clubs', away.id);
    const ht = myTeam(tx, h), at = myTeam(tx, a);
    if (!ch.final) for (const c of [h, a]) addCoinsTx(tx, c.id, -economy.costPrice(BOT.ECONOMY.MATCH_ENTRY_FEE), 'match_entry');   // finals are free
    const cfg = M.matchCfg({ kind: 'online', home: ht.team, away: at.team, online: true });
    cfg.pvp = true;
    if (ch.knockout) cfg.pensIfDraw = true;   // cup and tournament ties: level after 90 = penalties, played on the pitch
    if (ch.final) { cfg.final = ch.final; cfg.stadium = { ...M.FOURSIDE_STADIUM }; }   // every final is played at the Fourside Stadium
    const seed = Math.floor(rng() * 2 ** 31);
    const id = newId();
    tx.insert('matches', id, {
      clubId: h.id, accountId: ch.fromAccountId, awayClubId: a.id, awayAccountId: ch.toAccountId, kind: 'online', difficulty: 'Medium', status: 'live', seed,
      day: today(), startedAt: new Date(now()).toISOString(), captain: ht.lineup.captain, awayCaptain: at.lineup.captain, home: h.name, away: a.name, entry: ch.final ? 0 : economy.costPrice(BOT.ECONOMY.MATCH_ENTRY_FEE), challengeId: ch.id, ...(ch.final ? { broadcast: { title: ch.final } } : {}),
      ...(ch.fixtureId ? { fixtureId: ch.fixtureId, flipped: !!ch.flipped } : {}),
    });
    if (ch.fixtureId) for (const fn of hooks.started || []) fn(tx, ch.fixtureId, id);
    tx.insert('replays', newId(), { matchId: id, clubId: h.id, awayClubId: a.id, seed, cfg, inputs: [] });
    return id;
  }
  // ─── finals, played live (phase 9) ───
  /** A cup or tournament final whose managers didn't kick it off themselves: it is played live on the server at
   *  full length, anyone can watch, and a manager who comes online takes over their side (else their assistant plays
   *  their saved lineup and plan). No entry fee; it never forfeits because someone is away. */
  function startFinalTx(tx, { fixtureId, clubIds, title, flipped = false }) {
    const [h, a] = clubIds.map((id) => tx.get('clubs', id));
    for (const c of [h, a]) { CS.ensureSetupTx(tx, c); if (liveMatchOf(tx, c.id)) return null; }
    const ht = myTeam(tx, tx.get('clubs', h.id)), at = myTeam(tx, tx.get('clubs', a.id));
    const cfg = M.matchCfg({ kind: 'online', home: ht.team, away: at.team, online: true });
    cfg.pvp = true; cfg.pensIfDraw = true; cfg.final = title; cfg.stadium = { ...M.FOURSIDE_STADIUM };
    const seed = Math.floor(rng() * 2 ** 31), id = newId();
    tx.insert('matches', id, {
      clubId: h.id, accountId: h.accountId, awayClubId: a.id, awayAccountId: a.accountId, kind: 'online', difficulty: 'Medium', status: 'live', seed,
      day: today(), startedAt: new Date(now() + FINAL_LEAD_MS).toISOString(), captain: ht.lineup.captain, awayCaptain: at.lineup.captain, home: h.name, away: a.name, entry: 0,
      fixtureId, flipped, broadcast: { title },
    });
    for (const fn of hooks.started || []) fn(tx, fixtureId, id);
    tx.insert('replays', newId(), { matchId: id, clubId: h.id, awayClubId: a.id, seed, cfg, inputs: [] });
    return id;
  }
  /** Boot a final after its transaction, and ask everyone online if they want to watch. */
  function bootFinal(matchId) {
    const m = db.store.get('matches', matchId);
    if (!m || m.status !== 'live' || runs.has(matchId)) return;
    boot(m, { startDelayMs: FINAL_LEAD_MS });
    // a manager who is online plays their own final (their page opens it); otherwise their assistant does
    for (const a of [m.accountId, m.awayAccountId]) if (a) live.toAccount(a, { t: 'challenge.accepted', id: 'fixture', matchId, mode: 'match', kickoffInMs: FINAL_LEAD_MS });
    live.broadcast({ t: 'final.live', matchId, title: m.broadcast.title, home: m.home, away: m.away, kickoffInMs: FINAL_LEAD_MS });
  }

  function bootOnline(matchId) {
    const m = db.store.get('matches', matchId);
    if (m && m.status === 'live' && !runs.has(matchId)) boot(m, { startDelayMs: m.broadcast ? M.FINAL_SHOW_MS : KICKOFF_COUNTDOWN_MS });
    return m && m.broadcast ? M.FINAL_SHOW_MS : KICKOFF_COUNTDOWN_MS;   // a final has its pre-match show first
  }

  /** Live now: online matches anyone can watch. */
  function liveNow() {
    return [...runs.values()].filter((st) => (st.online || st.broadcast) && !st.settling).map((st) => ({
      id: st.id, final: st.broadcast ? st.broadcast.title : null, kickoffInMs: Math.max(0, st.waitUntil - now()), home: st.run.m.teams[0].name, away: st.run.m.teams[1].name, score: st.run.m.score.slice(), min: Math.floor(st.run.m.min), half: st.run.m.half, watchers: st.watchers.size,
    }));
  }
  function watchStart(account, body = {}) {
    const st = runs.get(String(body.id || ''));
    if (!st || (!st.online && !st.broadcast)) fail('That match isn\'t on any more.', 'not_live');
    if (sideOf(st, account.id) < 0) {
      if (st.watchers.size >= MAX_WATCHERS) fail('That match is full of watchers. Try another one.');
      st.watchers.add(account.id);
    }
    return openView(st.id, account.id);
  }
  function watchStop(account, body = {}) {
    const st = runs.get(String(body.id || ''));
    if (st) st.watchers.delete(account.id);
    return { ok: true };
  }

  function eventText(e) {
    switch (e.kind) {
      case 'red': return `${e.name} was sent off and misses your next match.`;
      case 'yellow_ban': return `${e.name} reached ${M.YELLOW_LIMIT} yellow cards and misses your next match.`;
      case 'injury': return `${e.name} is injured for about ${e.hours} hours.`;
      case 'level': return `${e.name} reached level ${e.level}.`;
      default: return '';
    }
  }

  /** Keep each club's newest matches and replays; older ones go (the JSON files stay small). */
  function pruneTx(tx, clubId) {
    const ms = tx.find('matches', (m) => m.clubId === clubId && m.status === 'done').sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    for (const m of ms.slice(KEEP_MATCHES)) tx.remove('matches', m.id);
    const keep = new Set(ms.slice(0, KEEP_REPLAYS).map((m) => m.id));
    for (const r of tx.find('replays', (r) => r.clubId === clubId && r.log && !keep.has(r.matchId))) tx.remove('replays', r.id);
  }

  /** The match watch bot: every result is played on the server, so a fake score can't happen; it still checks for odd ones. */
  async function watch(matchId, sum) {
    const [a, b] = sum.score;
    if (a > 15 || b > 15 || (sum.steps && sum.steps < 5000)) {
      const m = db.store.get('matches', matchId);
      await db.moderation.flag({ actor: 'bot:match-watch', kind: 'match', accountId: m && m.accountId, summary: `Odd match ${a}-${b} in ${sum.steps} steps`, data: { type: 'odd_match', matchId }, dayKey: matchId });
    }
  }

  // ─── lists and replays ───
  function recentTx(tx, clubId, n = 20) {
    return tx.find('matches', (m) => (m.clubId === clubId || m.awayClubId === clubId) && m.status === 'done' && m.kind !== 'shootout').sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, n)
      .map((m) => {
        const away = m.awayClubId === clubId;
        const score = away ? [m.score[1], m.score[0]] : m.score;
        const rw = away ? m.awayRewards : m.rewards;
        return { id: m.id, kind: m.kind, difficulty: m.difficulty, home: m.home, away: m.away, side: away ? 1 : 0, opponent: away ? m.home : m.away, score, result: M.resultOf(score[0], score[1]), motm: m.motm ? m.motm.name : null, coins: rw ? rw.total : 0, at: m.endedAt, forfeit: m.forfeit ?? null, replay: !!replayOf(tx, m.id) };
      });
  }
  async function recent(account) {
    const club = db.store.findOne('clubs', (c) => c.accountId === account.id);
    if (!club) return { matches: [] };
    return { matches: recentTx(db.store, club.id, 20), live: (liveMatchOf(db.store, club.id) || {}).id || null };
  }
  async function one(account, id) {
    const m = db.store.get('matches', String(id || ''));
    if (!m) fail('No such match.', 'not_found');   // anyone can watch anyone's replay (phase 9)
    if (m.status === 'live') return { match: { id: m.id, status: 'live' }, ...openView(m.id, account.id) };
    const rp = replayOf(db.store, m.id);
    return { match: { id: m.id, kind: m.kind, home: m.home, away: m.away, score: m.score, result: m.result, rewards: m.rewards, motm: m.motm, stats: m.stats, booked: m.booked, events: m.events, startedAt: m.startedAt, endedAt: m.endedAt }, log: rp && rp.log ? rp.log : null };
  }
  /** The page plays the match again with the same engine: config + seed + inputs. */
  /** Replays worth watching: finals first, then the newest big games between real managers (last 3 days). */
  function featured() {
    const since = new Date(now() - 3 * 86_400_000).toISOString();
    const ms = db.store.find('matches', (m) => m.status === 'done' && m.endedAt >= since && (m.broadcast || (m.kind === 'online' && m.awayClubId) || m.fixtureId));
    const kept = new Set(db.store.find('replays', (r) => r.log).map((r) => r.matchId));
    const goals = (m) => (m.score ? m.score[0] + m.score[1] : 0);
    return { replays: ms.filter((m) => kept.has(m.id)).sort((a, b) => (b.broadcast ? 1 : 0) - (a.broadcast ? 1 : 0) || b.endedAt.slice(0, 13).localeCompare(a.endedAt.slice(0, 13)) || goals(b) - goals(a)).slice(0, 8)
      .map((m) => ({ id: m.id, home: m.home, away: m.away, score: m.score, final: m.broadcast ? m.broadcast.title : null, kind: m.kind, at: m.endedAt })) };
  }
  async function replayData(account, id) {
    const m = db.store.get('matches', String(id || ''));
    if (!m) fail('No such match.', 'not_found');   // anyone can watch anyone's replay (phase 9)
    const rp = replayOf(db.store, m.id);
    if (!rp || m.status !== 'done') fail('That replay isn\'t kept any more. The last ' + KEEP_REPLAYS + ' matches have replays.', 'not_found');
    return { cfg: rp.cfg, seed: rp.seed, inputs: rp.inputs, steps: rp.steps || null };
  }

  // ─── Study opponent ───
  /** Free preview: who, shape, approach, level. */
  async function studyPreview(account) {
    return db.store.transaction((tx) => {
      const club = CS.clubOf(tx, account.id);
      CS.ensureSetupTx(tx, club);
      const c = tx.get('clubs', club.id);
      const mine = myTeam(tx, c);
      const fx = divisionFixtureTx(tx, c, mine.rating.ovr);
      // a real manager's club: their own saved team, not just a name (a name alone crashed the preview)
      let away = fx.away;
      if (fx.real && fx.oppClubId) { const oc = tx.get('clubs', fx.oppClubId); try { away = myTeam(tx, oc).team; } catch { away = { ...M.divisionOpponent(oc.id, today(), fx.away.level || 70), name: oc.name }; } }
      const opp = R.start(M.matchCfg({ kind: 'division', home: mine.team, away }), 1).m.teams[1];
      return { opponent: opp.name, real: !!fx.real, formation: opp.form, approach: opp.tc.tactic, style: opp.tc.style, level: fx.away.level, chances: chances(mine.rating.ovr, fx.away.level) };
    });
  }

  /** Full report: counts toward the daily limit (a scout report from the shop gives one more). Same day, same opponent = free again.
   *  body.clubId studies a real manager's club (their saved team and plan); otherwise today's division opponent (real or AI). */
  async function study(account, body = {}, key = null) {
    const tStart = Date.now();
    const prep = await CS.act(account, key, (tx, club) => {
      const d = today();
      const mine = myTeam(tx, club);
      // Study exactly the side that was tapped: a manager's club (by id or name), the quick-match side you were offered,
      // or today's league opponent. A name we can't match is refused, never swapped for another team.
      let away = null, oppClub = null, kind = 'division';
      const name = String(body.clubName || '').trim().slice(0, 60);
      const nq = club.nextQuick && now() - club.nextQuick.at < 30 * 60_000 ? club.nextQuick : null;
      const leagueFx = () => divisionFixtureTx(tx, club, mine.rating.ovr);
      if (body.clubId) {
        oppClub = tx.get('clubs', String(body.clubId));
        if (!oppClub || !oppClub.accountId || oppClub.id === club.id) fail('Pick another manager to study.', 'not_found');
      } else if (body.quick) {
        if (!nq) fail('Open the quick match first, then study the side you are offered.', 'not_found');
        away = nq.away; kind = 'quick';
      } else if (name) {
        const fx = leagueFx();
        const byName = tx.findOne('clubs', (c) => c.accountId && c.id !== club.id && c.name.toLowerCase() === name.toLowerCase());
        if (byName) oppClub = byName;
        else if (fx.away && fx.away.name === name) { if (fx.real && fx.oppClubId) oppClub = tx.get('clubs', fx.oppClubId); else away = fx.away; }
        else if (nq && nq.away.name === name) { away = nq.away; kind = 'quick'; }
        else fail(`Couldn't find ${name} to study. Open them from the Play page or the league table.`, 'not_found');
      } else {
        const fx = leagueFx();
        if (fx.real && fx.oppClubId) oppClub = tx.get('clubs', fx.oppClubId);
        else away = fx.away;
      }
      if (oppClub) {
        let t = null;
        try { t = myTeam(tx, oppClub); } catch { t = null; }
        away = t ? t.team : M.divisionOpponent(oppClub.id, d, oppClub.mmr ? Math.round(oppClub.mmr / 20) : 70);
        if (!t) away = { ...away, name: oppClub.name };
      }
      const target = oppClub ? 'club:' + oppClub.id : kind + ':' + away.name;
      const prior = tx.findOne('studyReports', (r) => r.clubId === club.id && r.day === d && r.target === target);
      if (prior) return { reportId: prior.id, ready: true };
      const used = tx.find('studyReports', (r) => r.clubId === club.id && r.day === d).length;
      const lim = plans.limit(club, 'studyPerDay');
      let usedScout = false;
      if (used >= lim) {
        const inv = club.inventory || {};
        if (!(inv.scoutReports > 0)) fail(`That's your ${lim} Study opponent reports for today. Buy more Studies from the + next to your Metaworks (real money), or a bigger plan gives more each day.`, 'limit');
        tx.update('clubs', club.id, { inventory: { ...inv, scoutReports: inv.scoutReports - 1 } });
        usedScout = true;
      }
      const id = newId();
      tx.insert('studyReports', id, { clubId: club.id, day: d, target, pending: true, usedScout });
      const real = oppClub ? realBackground(tx, oppClub) : null;
      return { reportId: id, ready: false, quick: account.role === 'ai', cfgHome: mine.team, away: easeAi(away), real, level: away.level || (oppClub ? Math.round((oppClub.mmr || 1000) / 14) : null), plan: CS.activeSquad(club).plans[CS.activeSquad(club).activePlan] };
    });
    if (prep.ready) return studyGet(account, prep.reportId);
    prep.t0 = tStart;
    // play the matches behind the scenes, letting live matches tick in between
    try { return await finishStudy(account, prep); } catch (e) {
      await db.store.transaction((tx) => { if (tx.get('studyReports', prep.reportId)) tx.remove('studyReports', prep.reportId); });
      throw e;
    }
  }

  /** What only a real club has: its results, the plans it keeps, fitness and bans. */
  function realBackground(tx, oc) {
    const ms = tx.find('matches', (m) => m.status === 'done' && (m.clubId === oc.id || m.awayClubId === oc.id) && m.kind !== 'shootout').sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 10);
    const res = ms.map((m) => { const s = m.awayClubId === oc.id ? 1 : 0, a = m.score[s], b = m.score[1 - s]; return a > b ? 'W' : a < b ? 'L' : 'D'; });
    const sq = CS.activeSquad(oc);
    const plansKept = ['A', 'B', 'C'].map((k) => sq.plans && sq.plans[k]).filter(Boolean).map((p) => p.formation);
    const t = now();
    const ps = CS.squadOf(tx, oc.id);
    const starters = [sq.lineup && sq.lineup.gk, ...((sq.lineup && sq.lineup.outfield) || [])].filter(Boolean);
    const tired = ps.filter((p) => starters.includes(p.id) && (p.condition || 100) < 75).map((p) => `${p.name} (${Math.round(p.condition)}% fit)`);
    const out = ps.filter((p) => starters.includes(p.id) && ((p.injuredUntil && Date.parse(p.injuredUntil) > t) || p.suspended > 0)).map((p) => p.name);
    return { name: oc.name, manager: oc.managerName || null, rating: oc.mmr || 1000, form: res.slice(0, 5), record: { w: oc.wins || 0, d: oc.draws || 0, l: oc.losses || 0 }, plansKept, tired, out, active: sq.activePlan || 'A' };
  }

  const STUDY_BASE = 60, STUDY_TRY = 16, STUDY_FINAL = 60, STUDY_CANDS = 8, STUDY_MS = Number(process.env.STUDY_MS) || 12000;
  const TAC = core.data.tactics;
  const nameOf = (list, k) => ((list.find((x) => x.key === k) || {}).name || k);

  async function finishStudy(account, prep) {
    const cur = { approach: prep.plan.approach, style: prep.plan.style, sliders: pickSliders(prep.plan.sliders || {}) };
    const club = db.store.findOne('clubs', (c) => c.accountId === account.id);
    let [nBase, nTry, nFinal] = prep.quick ? [16, 6, 16] : [STUDY_BASE, STUDY_TRY, STUDY_FINAL];   // AI managers think a bit less hard
    const t0 = prep.t0 || Date.now();
    // Time budget (Dogara, phase 10): a Study is ready within 15 s, whatever the server. The first batch tells us how fast
    // this machine simulates; everything after it is sized to finish by STUDY_MS (with room to spare for the report).
    const firstN = Math.min(nBase, 24);
    const warm = Math.min(firstN, 6), tw = Date.now();
    const b0a = await simMany(prep.cfgHome, prep.away, warm, 0);   // wakes the worker threads (their start-up isn't counted below)
    const tb = Date.now();
    const b0b = firstN > warm ? await simMany(prep.cfgHome, prep.away, firstN - warm, warm) : null;
    const base0 = b0b ? mergeSims(b0a, b0b) : b0a;
    const per = b0b ? (Date.now() - tb) / (firstN - warm) : (Date.now() - tw) / warm;   // wall time per match, threads already counted
    const left = STUDY_MS - (Date.now() - t0) - 900;
    const want = per * ((nBase - firstN) + STUDY_CANDS * nTry + 4 * nFinal);
    if (want > left) { const f = Math.max(0.15, left / Math.max(1, want)); nBase = Math.max(firstN, Math.floor(firstN + (nBase - firstN) * f)); nTry = Math.max(3, Math.floor(nTry * f)); nFinal = Math.max(nTry, Math.floor(nFinal * f)); }
    const base = nBase > firstN ? mergeSims(base0, await simMany(prep.cfgHome, prep.away, nBase - firstN, firstN)) : base0;
    const before = base.chances;
    const opp = R.start(M.matchCfg({ kind: 'division', home: prep.cfgHome, away: prep.away }), 1).m.teams[1];
    const rep = M.scout(opp, cur, prep.level);
    const owns = (p) => C.checkPlan(club, 'A', { ...prep.plan, approach: p.approach, style: p.style, sliders: pickSliders(p.sliders || {}) }, club.tried || []).ok;
    // Search everything, owned or not, so the advice is the real best: the scout's plan, every approach with your style and
    // with the scout's; then the best two again over more matches. If the best needs a tactic you don't own, you're asked to
    // buy it (you can't apply it free), and the best plan you DO own is given too.
    const keyOf = (p) => JSON.stringify([p.approach, p.style, pickSliders(p.sliders || {})]);
    const seen = new Set([keyOf(cur)]);
    const pool = [rep.plan, { ...cur, approach: rep.plan.approach }, { ...cur, style: rep.plan.style }];
    for (const a of TAC.approaches) { pool.push({ ...cur, approach: a.key }); pool.push({ ...rep.plan, approach: a.key }); }
    const cands = pool.filter((p) => { const k = keyOf(p); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, STUDY_CANDS);
    const pts = (r) => 3 * r.win + r.draw;
    const tried = [];
    const triedRes = await Promise.all(cands.map((p) => simMany(planned(prep.cfgHome, p), prep.away, nTry, 0)));
    cands.forEach((p, i) => tried.push({ p, own: owns(p), res: triedRes[i].chances }));
    tried.sort((a, b) => pts(b.res) - pts(a.res) || a.res.loss - b.res.loss);
    const finals = [];
    const topAll = tried.slice(0, 2), topOwned = tried.filter((t) => t.own).slice(0, 2);
    const fin = [...new Set([...topAll, ...topOwned])];
    const finRes = await Promise.all(fin.map((t) => simMany(planned(prep.cfgHome, t.p), prep.away, nFinal, 0)));
    fin.forEach((t, i) => finals.push({ p: t.p, own: t.own, res: finRes[i].chances, pts: finRes[i].pts }));
    const pick = (list) => list.reduce((b, t) => (!b || pts(t.res) > pts(b.res) ? t : b), null);
    const bestAll0 = pick(finals), bestOwned0 = pick(finals.filter((t) => t.own));
    // confidence: paired matches (same luck for both plans), how sure we are the advice beats (or, to keep, isn't beaten by) your plan
    const conf = (t) => {
      if (!t) return null;
      const m = Math.min(t.pts.length, base.pts.length), d = [];
      for (let k = 0; k < m; k++) d.push(t.pts[k] - base.pts[k]);
      const mean = d.reduce((x, y) => x + y, 0) / m, sd = Math.sqrt(d.reduce((x, y) => x + (y - mean) ** 2, 0) / Math.max(1, m - 1)) || 1;
      const z = mean / (sd / Math.sqrt(m));
      return Math.round(100 / (1 + Math.exp(-1.7 * z)));   // close to the normal curve
    };
    // only advise a change that is really better: more points AND at least as many wins AND we're fairly sure (a coin flip isn't advice)
    const better = (t) => !!t && pts(t.res) > pts(before) && t.res.win >= before.win && conf(t) >= 60;
    const bestAll = better(bestAll0) ? bestAll0 : pick(finals.filter(better)), bestOwned = better(bestOwned0) ? bestOwned0 : pick(finals.filter((t) => t.own && better(t)));
    let after, confidence;
    let note = null, buy = null, ownedAlt = null;
    if (!better(bestAll)) {
      rep.plan = { ...cur }; rep.keep = true; after = before;
      confidence = bestAll0 ? 100 - conf(bestAll0) : 90;
      note = 'Your current plan already gives you the best chance against them: every change we tried did no better. Keep it.';
    } else {
      rep.plan = { ...bestAll.p, sliders: pickSliders(bestAll.p.sliders || {}) };
      after = bestAll.res; confidence = conf(bestAll);
      // the headline matches the plan we picked (the scout's first idea may have lost to another one)
      const an = nameOf(TAC.approaches, rep.plan.approach), sn = nameOf(TAC.styles, rep.plan.style);
      const lead = rep.plan.approach !== cur.approach ? `Use ${an}${rep.plan.style !== cur.style ? ' with ' + sn : ''}: it did best against their ${nameOf(TAC.approaches, opp.tc.tactic)}.` : rep.plan.style !== cur.style ? `Keep ${an} but switch your style to ${sn}.` : 'Keep your approach and style, and use these instruction changes.';
      rep.advice = [lead, ...rep.advice.slice(1)];
      if (!bestAll.own) {
        const need = [];
        if (!C.ownsTactic(club, 'approach', rep.plan.approach)) need.push({ kind: 'approach', key: rep.plan.approach, name: nameOf(TAC.approaches, rep.plan.approach), price: economy.shopPrice((C.APPROACH[rep.plan.approach] || {}).price || 0, club) });
        if (!C.ownsTactic(club, 'style', rep.plan.style)) need.push({ kind: 'style', key: rep.plan.style, name: nameOf(TAC.styles, rep.plan.style), price: economy.shopPrice((C.STYLE[rep.plan.style] || {}).price || 0, club) });
        buy = need.map((x) => ({ ...x, item: x.kind + ':' + x.key }));
        note = `The best plan uses ${buy.map((x) => x.name).join(' and ')}, which you don't own yet. Buy ${buy.length > 1 ? 'them' : 'it'} to apply this plan.`;
        if (better(bestOwned)) ownedAlt = { plan: { ...bestOwned.p, sliders: pickSliders(bestOwned.p.sliders || {}) }, after: bestOwned.res, confidence: conf(bestOwned) };
      }
    }
    confidence = Math.max(1, Math.min(99, confidence));
    rep.confidence = { pct: confidence, label: confidence >= 80 ? 'High' : confidence >= 60 ? 'Medium' : 'Low', matches: Math.min(nFinal, nBase) };
    if (buy) rep.buy = buy;
    if (ownedAlt) rep.ownedAlt = ownedAlt;
    const analysis = analyse(opp, base, prep, rep, cur, before, after);
    await db.store.transaction((tx) => tx.update('studyReports', prep.reportId, { pending: false, report: { ...rep, note, analysis, tried: tried.length + 1, sims: nBase + tried.length * nTry + finals.length * nFinal }, before, after, formation: prep.plan.formation }));
    return studyGet(account, prep.reportId);
  }
  const planned = (home, p) => ({ ...home, tactic: p.approach, style: p.style, sliders: pickSliders(p.sliders || {}) });

  /** n matches with paired seeds (every plan meets the same luck). Side 1 is the opponent. */
  let pool = null;
  const simPool = () => pool || (pool = require('./simPool').createSimPool({ size: cfgSimThreads() }));
  const cfgSimThreads = () => (process.env.SIM_THREADS != null ? Number(process.env.SIM_THREADS) : undefined);
  async function simMany(home, away, n, off) {
    const acc = { win: 0, draw: 0, loss: 0, gf: 0, ga: 0, pts: [], goals: [], stats: { fouls: [0, 0], yel: [0, 0], red: [0, 0], corners: [0, 0], shots: [0, 0], sot: [0, 0], saves: [0, 0], possPct: [0, 0] }, players: {} };
    const seeds = Array.from({ length: n }, (_, k) => 7919 * (k + 1 + off));
    const sums = await simPool().run(home, away, seeds);   // spread over worker threads
    for (const sum of sums) {
      const [a, b] = sum.score;
      acc[a > b ? 'win' : a === b ? 'draw' : 'loss']++; acc.gf += a; acc.ga += b; acc.pts.push(a > b ? 3 : a === b ? 1 : 0);
      acc.goals.push(...sum.goals);
      for (const k of Object.keys(acc.stats)) if (sum.stats[k]) for (const s of [0, 1]) acc.stats[k][s] += sum.stats[k][s];
    }
    const pct = (k) => Math.round((acc[k] / n) * 100);
    acc.n = n;
    acc.chances = { win: pct('win'), draw: pct('draw'), loss: 100 - pct('win') - pct('draw'), avgScore: [Math.round((acc.gf / n) * 10) / 10, Math.round((acc.ga / n) * 10) / 10], sims: n };
    return acc;
  }

  /** Two batches of the same plan as one (paired seeds carry on: the second batch starts where the first ended). */
  function mergeSims(a, b) {
    const acc = { win: a.win + b.win, draw: a.draw + b.draw, loss: a.loss + b.loss, gf: a.gf + b.gf, ga: a.ga + b.ga, pts: a.pts.concat(b.pts), goals: a.goals.concat(b.goals), stats: {}, players: {} };
    for (const k of Object.keys(a.stats)) acc.stats[k] = [0, 1].map((s) => a.stats[k][s] + b.stats[k][s]);
    const n = a.n + b.n, pct = (k) => Math.round((acc[k] / n) * 100);
    acc.n = n;
    acc.chances = { win: pct('win'), draw: pct('draw'), loss: 100 - pct('win') - pct('draw'), avgScore: [Math.round((acc.gf / n) * 10) / 10, Math.round((acc.ga / n) * 10) / 10], sims: n };
    return acc;
  }

  /** Everything the Study screen shows, worked out from the matches above and the real club's record. */
  function analyse(opp, base, prep, rep, cur, before, after) {
    const n = base.n, theirs = base.goals.filter((g) => g.side === 1), ours = base.goals.filter((g) => g.side === 0);
    const share = (list, keyFn, keys) => { const c = Object.fromEntries(keys.map((k) => [k, 0])); for (const g of list) c[keyFn(g)]++; const t = list.length; return keys.map((k) => ({ k, v: t ? Math.round((c[k] / t) * 100) : 0 })); };
    const WAYS = ['Through balls and close range', 'Crosses and headers', 'Power shots', 'Finesse shots', 'Set pieces'];
    const wayOf = (g) => (g.sp ? 'Set pieces' : g.cross || g.way === 'header' ? 'Crosses and headers' : g.way === 'power' ? 'Power shots' : g.way === 'finesse' ? 'Finesse shots' : 'Through balls and close range');
    const per = (x) => Math.round((x / n) * 10) / 10;
    const s = opp.tc.sliders || {};
    const pc = (v) => Math.round(10 + (Number(v ?? 2) / 4) * 80);
    const outfield = opp.players.filter((p) => p.role !== 'GK'), keeper = opp.players.find((p) => p.role === 'GK');
    const goalsBy = (list, k) => { const c = {}; for (const g of list) if (g[k]) c[g[k]] = (c[g[k]] || 0) + 1; return c; };
    const sc = goalsBy(theirs, 'by'), as = goalsBy(theirs, 'ass');
    const idOf = (p) => p.id || p.name;
    const danger = outfield.slice().sort((a, b) => (sc[idOf(b)] || 0) - (sc[idOf(a)] || 0) || b.shoot - a.shoot)[0];
    const maker = outfield.filter((p) => p !== danger).sort((a, b) => (as[idOf(b)] || 0) - (as[idOf(a)] || 0) || b.tech - a.tech)[0];
    const weak = outfield.filter((p) => p !== danger && p !== maker && p.role !== 'FWD' && p.role !== 'FW').sort((a, b) => (a.def + a.pace) - (b.def + b.pace))[0] || outfield[0];
    const saves = base.stats.saves[1], conceded = ours.length, svPct = saves + conceded ? Math.round((saves / (saves + conceded)) * 100) : 0;
    const late = theirs.filter((g) => g.min >= 60).length, theirsSp = theirs.filter((g) => g.sp).length;
    const lanesT = share(theirs, (g) => ['Left', 'Middle', 'Right'][g.lane], ['Left', 'Middle', 'Right']);
    const buckets = [0, 15, 30, 45, 60, 75].map((m) => ({ k: m + 1 + '–' + (m + 15) + "'", f: theirs.filter((g) => g.min >= m && g.min < m + 15 + (m === 75 ? 30 : 0)).length, a: ours.filter((g) => g.min >= m && g.min < m + 15 + (m === 75 ? 30 : 0)).length }));
    const real = prep.real;
    const habits = [
      theirs.length ? `${Math.round((late / theirs.length) * 100)}% of their goals came after the 60th minute${late / theirs.length > 0.45 ? ': keep your legs and your shape late on.' : '.'}` : 'They hardly scored against you in our matches: be patient.',
      (s.press ?? 2) >= 3 ? 'They press high and early: a quick, direct pass gets you past it.' : 'They press only in their own half: you get time on the ball.',
      (s.line ?? 2) >= 3 ? 'Their line sits high: runs in behind hurt them.' : (s.line ?? 2) <= 1 ? 'They sit deep: width and crosses open them up.' : 'Their line holds the middle of the pitch.',
      `Their keeper stopped ${svPct}% of your shots on target${svPct < 65 ? ': shoot early and often.' : svPct > 78 ? ': work the ball closer before you shoot.' : '.'}`,
    ];
    if (theirs.length && theirsSp / theirs.length >= 0.3) habits.push(`${Math.round((theirsSp / theirs.length) * 100)}% of their goals came from set pieces: give away fewer fouls and corners.`);
    const fitness = real ? (real.out.length ? `Missing: ${real.out.join(', ')}. ` : '') + (real.tired.length ? `Tired: ${real.tired.join(', ')}.` : real.out.length ? '' : 'Nobody banned. Everyone fit.') : 'An AI side: everyone fit.';
    const tips = [];
    if (danger) tips.push({ role: 'Danger man', name: danger.name, line: `${danger.role} · ${sc[idOf(danger)] || 0} ${(sc[idOf(danger)] || 0) === 1 ? 'goal' : 'goals'} in ${n} matches · pace ${Math.round(danger.pace)} · shooting ${Math.round(danger.shoot)}`, tip: danger.pace >= 75 ? 'Drop your line a step: he lives on runs in behind.' : 'Close him down early: he needs a yard to shoot.' });
    if (maker) tips.push({ role: 'Playmaker', name: maker.name, line: `${maker.role} · ${as[idOf(maker)] || 0} ${(as[idOf(maker)] || 0) === 1 ? 'assist' : 'assists'} in ${n} matches · skill ${Math.round(maker.tech)}`, tip: 'Press him and they have to go long.' });
    if (weak) tips.push({ role: 'Weak link', name: weak.name, line: `${weak.role} · defending ${Math.round(weak.def)} · pace ${Math.round(weak.pace)}`, tip: 'Attack his side with your quickest player.' });
    if (keeper) tips.push({ role: 'Keeper', name: keeper.name, line: `GK · about ${Math.round(keeper.gk)} · saved ${svPct}% in our matches`, tip: svPct < 65 ? 'Shoot from range: he gives chances away.' : 'Finesse shots to the far post work best.' });
    const shapes = real && real.plansKept.length ? Object.entries(real.plansKept.reduce((o, f) => { o[f] = (o[f] || 0) + 1; return o; }, {})).map(([f, c]) => ({ name: f, pct: Math.round((c / real.plansKept.length) * 100) })) : [{ name: opp.form, pct: 100 }];
    return {
      club: opp.name, mgr: real ? real.manager || 'of ' + real.name : 'AI', form: real && real.form.length ? real.form.join(' ') : '—', rating: real ? real.rating : null, ovr: Math.round(opp.players.reduce((t, p) => t + (p.ovr || 0), 0) / Math.max(1, opp.players.length)) || prep.level,
      record: real ? real.record : null, shapes, approach: nameOf(TAC.approaches, opp.tc.tactic), style: nameOf(TAC.styles, opp.tc.style), habits,
      prof: [['Pressing', pc(s.press)], ['Tempo', pc(s.tempo)], ['Width', pc(s.width)], ['Defensive line', pc(s.line)], ['Direct passing', pc(s.passing)], ['Aggression', Math.min(95, Math.round(15 + (base.stats.fouls[1] / n) * 9))]].map(([k, v]) => ({ k, v })),
      lanes: lanesT, ways: share(theirs, wayOf, WAYS), conc: share(ours, wayOf, WAYS), buckets, players: tips, fitness,
      disc: `${per(base.stats.fouls[1])} fouls and ${per(base.stats.yel[1] + base.stats.red[1])} cards a match: ${base.stats.fouls[1] / n > 4 ? 'expect free kicks in range.' : 'they stay on their feet.'}`,
      setp: `They win ${per(base.stats.corners[1])} corners a match and ${theirs.length ? Math.round((theirsSp / theirs.length) * 100) : 0}% of their goals come from set pieces. ${ours.length ? Math.round((ours.filter((g) => g.sp).length / ours.length) * 100) : 0}% of yours against them did.`,
      shots: { ours: per(base.stats.shots[0]), theirs: per(base.stats.shots[1]) }, avgScore: before.avgScore,
      winNow: before.win, winPlan: after.win, keep: !!rep.keep,
      why: rep.keep ? 'Your plan already does best against them.' : `${rep.advice[0] || ''} In our matches it took your win chance from ${before.win}% to ${after.win}%.`,
      change: rep.keep ? null : { approach: nameOf(TAC.approaches, rep.plan.approach), style: nameOf(TAC.styles, rep.plan.style), sliders: rep.plan.sliders, from: { approach: cur.approach, style: cur.style, sliders: cur.sliders } },
    };
  }

  async function studyGet(account, id) {
    const club = db.store.findOne('clubs', (c) => c.accountId === account.id);
    const r = db.store.get('studyReports', String(id || ''));
    if (!r || !club || r.clubId !== club.id) fail('No such report.', 'not_found');
    if (r.pending) return { id: r.id, pending: true };
    return { id: r.id, day: r.day, ...r.report, before: r.before, after: r.after, applied: r.applied || null, applyCost: plans.canUse(club, 'freeApplyPlan').ok ? 0 : APPLY_PLAN_COST };
  }

  /** Put the report's plan into one of your plan slots (150 MW, free on Legend). body: { reportId, slot } */
  async function studyApply(account, body = {}, key = null) {
    return CS.act(account, key, (tx, club) => {
      const r = tx.get('studyReports', String(body.reportId || ''));
      if (!r || r.clubId !== club.id || r.pending) fail('No such report.', 'not_found');
      if (r.day !== today()) fail('That report is from another day. Study them again.');
      const slot = body.slot || 'A';
      const sq = CS.activeSquad(club);
      const cur = sq.plans[slot] || C.defaultPlan(slot);
      const src = body.owned && r.report.ownedAlt ? r.report.ownedAlt.plan : r.report.plan;
      for (const [kind, k] of [['approach', src.approach], ['style', src.style]]) if (!C.ownsTactic(club, kind, k)) fail(`This plan needs ${nameOf(kind === 'approach' ? TAC.approaches : TAC.styles, k)}, which you don't own. Buy it first.`, 'needs_buy');
      const plan = must(C.checkPlan(club, slot, { formation: r.formation || cur.formation, approach: src.approach, style: src.style, sliders: pickSliders(src.sliders), instr: cur.instr, title: cur.title }, club.tried || [])).plan;
      const free = plans.canUse(club, 'freeApplyPlan').ok;
      if (!free) CS_charge(tx, club, APPLY_PLAN_COST, 'study_apply');
      mxpTx(tx, club.id, core.levels.MGR.study);
      const squads = structuredClone(club.squads);
      squads.list[squads.active].plans[slot] = plan;
      squads.list[squads.active].activePlan = slot;
      tx.update('clubs', club.id, { squads });
      tx.update('studyReports', r.id, { applied: { slot, at: new Date(now()).toISOString() } });
      return { ok: true, slot, plan, cost: free ? 0 : APPLY_PLAN_COST };
    });
  }
  const pickSliders = (s) => Object.fromEntries(SLIDERS.map((k) => [k, Math.max(0, Math.min(4, Math.round(Number(s[k] ?? 2))))]));

  // ─── restarts ───
  /** Matches cut off by a restart are played to the end from their saved inputs and settled. */
  async function recover() {
    const cut = db.store.find('matches', (m) => m.status === 'live' && m.kind !== 'shootout');
    for (const m of cut) {
      try {
        const rp = db.store.findOne('replays', (r) => r.matchId === m.id);
        const run = R.finish(R.replay({ cfg: rp.cfg, seed: rp.seed, inputs: rp.inputs }));
        await settleRun(m.id, run, { live: false });
      } catch (e) { log.error('[match] recover', m.id, e); }
    }
    return cut.length;
  }

  function stop() { if (timer) clearInterval(timer); timer = null; if (pool) { pool.close(); pool = null; } }

  const mineMatch = (account, id) => { const m = db.store.get('matches', String(id || '')); if (!m || (m.accountId !== account.id && m.awayAccountId !== account.id)) fail('No such match.', 'not_found'); return m; };
  /**
   * Play a whole match at once, inside a transaction (competitions: missed deadlines, "Simulate now").
   * sides: [{ clubId } or { team }] (a real club, or a made-up AI team). weaken: [f0, f1], e.g. 0.95 = 5% weaker.
   * Real clubs are paid and their players changed as for any match. Returns { score, sum, matchId }.
   */
  function simulateTx(tx, { sides, kind = 'division', fixtureId = null, weaken = [1, 1], seed = Math.floor(rng() * 2 ** 31) }) {
    const real = sides.map((x) => (x.clubId ? tx.get('clubs', x.clubId) : null));
    // the engine and the match record want a real club first: flip if only the away side is real
    const flip = !real[0] && !!real[1];
    const order = flip ? [1, 0] : [0, 1];
    const teams = order.map((i) => {
      if (!real[i]) return { team: { ...sides[i].team } };
      CS.ensureSetupTx(tx, real[i]);
      const c = tx.get('clubs', real[i].id);
      try { const t = myTeam(tx, c); return { team: t.team, lineup: t.lineup, club: c }; } catch { return { broken: true, club: c }; }
    });
    const scale = (team, f) => (f >= 1 ? team : { ...team, players: team.players.map((p) => ({ ...p, ovr: Math.round(p.ovr * f) })), ...(team.level ? { level: Math.round(team.level * f) } : {}) });
    let score, sum = null;
    if (teams.some((t) => t.broken)) {
      // a club with no team that can play loses 0-3 (both broken: 0-0)
      score = [teams[0].broken ? 0 : 3, teams[1].broken ? 0 : 3];
      if (teams[0].broken && teams[1].broken) score = [0, 0];
      sum = { score, motm: { team: 0, id: null, name: '', rating: 6 }, stats: {}, players: [], booked: [] };
    } else {
      const cfg = M.matchCfg({ kind, home: scale(teams[0].team, weaken[order[0]]), away: scale(teams[1].team, weaken[order[1]]) });
      const run = R.finish(R.start(cfg, seed));
      sum = R.summary(run);
      score = sum.score.slice();
    }
    let matchId = null;
    if (teams.some((t) => t.club)) {
      const h = teams[0].club;
      const a = teams[1].club || null;
      matchId = newId();
      tx.insert('matches', matchId, {
        clubId: h.id, accountId: h.accountId, ...(a ? { awayClubId: a.id, awayAccountId: a.accountId } : {}),
        kind: a ? 'online' : kind, difficulty: 'Medium', status: 'live', seed, day: today(), startedAt: new Date(now()).toISOString(),
        captain: teams[0].lineup ? teams[0].lineup.captain : null, awayCaptain: teams[1].lineup ? teams[1].lineup.captain : null,
        home: h.name, away: a ? a.name : teams[1].team.name, entry: 0, simulated: true, ...(fixtureId ? { fixtureId, flipped: flip } : {}),
      });
      const m = tx.get('matches', matchId);
      const per = sidesOf(m).map((sd, i) => (sd && !teams[i].broken ? settleSide(tx, m, i, { sum, score, watched: false, quit: null, pairN: 0 }) : null));
      tx.update('matches', matchId, { status: 'done', endedAt: new Date(now()).toISOString(), score, playedScore: score, result: M.resultOf(score[0], score[1]), rewards: per[0] ? per[0].rewards : null, awayRewards: per[1] ? per[1].rewards : null, motm: sum.motm, stats: sum.stats, booked: sum.booked });
      pruneTx(tx, h.id);
      if (a) pruneTx(tx, a.id);
    }
    return { score: flip ? [score[1], score[0]] : score, sum, matchId, flipped: flip };
  }

  /** A real club's team for a quick sum (ratings for odds, pens). */
  function teamOfTx(tx, club) { try { return myTeam(tx, club); } catch { return null; } }

  return {
    simulateTx, teamOfTx,
    setDivisionSource: (fn) => { hooks.division = fn; },
    setAssistSource: (fn) => { hooks.assist = fn; },
    onSettledTx: (fn) => { hooks.settled.push(fn); },
    onStartedTx: (fn) => { (hooks.started = hooks.started || []).push(fn); },
    onAnySettledTx: (fn) => { (hooks.any = hooks.any || []).push(fn); },
    setRewardBoost: (fn) => { hooks.boost = fn; },
    setModes: (m) => { hooks.mode = m; },
    playView, start, opponent, control, openView: (account, id) => openView(mineMatch(account, id).id, account.id), startOnlineTx, bootOnline, startFinalTx, bootFinal, featured, finishLive: (id) => (runs.get(id) ? finishNow(runs.get(id)) : null), liveNow, watchStart, watchStop, liveMatchOf, recent, one, replayData, aiDial, studyPreview, study, studyGet, studyApply, recover, stop, runs, tick };
}

module.exports = { createMatchService };
