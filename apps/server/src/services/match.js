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
const { match: M, club: C, plans, players: P, time, bot: BOT, online: ON } = core;
const stadium = core.data.stadium;

const fail = (reason, code = 'not_allowed') => { throw new GameError(code, reason); };
const must = (r) => { if (!r.ok) fail(r.reason); return r; };

const KEEP_MATCHES = 30;     // per club, in the list
const KEEP_REPLAYS = 10;     // per club, with the full commentary and inputs
const MAX_MATCH_MS = 20 * 60_000;
const MAX_PAUSE_MS = 3 * 60_000;      // an offline match waits at most 3 minutes while its manager changes the game plan
const STUDY_SIMS = 10;       // matches played behind the scenes for a win %
const APPLY_PLAN_COST = 150;
const KICKOFF_COUNTDOWN_MS = 5000;   // online: both pages count down 5 s
const MAX_WATCHERS = 200;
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
    return must(M.teamCfg({ club, squad, planSlot: plan || squad.activePlan || 'A', players, now: now(), approach, words }));
  }

  // ─── Play page ───
  async function playView(account) {
    return db.store.transaction((tx) => {
      const club = CS.clubOf(tx, account.id);
      CS.ensureSetupTx(tx, club);
      const c = tx.get('clubs', club.id);
      const squad = CS.activeSquad(c);
      const players = CS.squadOf(tx, c.id);
      const rating = C.teamRating(squad.lineup, players, now());
      const fx = divisionFixtureTx(tx, c, rating.ovr);
      const lc = C.checkLineup(squad.lineup, players, now());
      const d = today();
      const studied = tx.find('studyReports', (r) => r.clubId === c.id && r.day === d).length;
      const lm = liveMatchOf(tx, c.id);
      return {
        rating, lineupOk: lc.ok, lineupProblem: lc.ok ? null : lc.reason,
        division: { opponent: fx.away.name, level: fx.away.level, played: fx.fixtureId ? !!fx.played : !!(c.daily && c.daily.divisionDay === d), chances: chances(rating.ovr, fx.away.level), fixtureId: fx.fixtureId || null, realManager: !!fx.real, note: fx.block || null },
        aiMatchesToday: c.aiPay && c.aiPay.day === d ? c.aiPay.n : 0, aiFullPay: 20,
        study: { used: studied, limit: limitText(plans.limit(c, 'studyPerDay')), scoutReports: (c.inventory && c.inventory.scoutReports) || 0 },
        entryFee: BOT.ECONOMY.MATCH_ENTRY_FEE, tutorialDone: !!c.tutorialDone,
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
    if (!['quick', 'division', 'tutorial'].includes(kind)) fail('Pick a quick match, your division match or the tutorial.');
    const res = await CS.act(account, key, (tx, club) => {
      if (liveMatchOf(tx, club.id)) fail('You already have a match on. Finish it first.', 'busy');
      const approach = body.approach && R.APPROACHES.includes(body.approach) ? body.approach : null;
      const mine = myTeam(tx, club, { plan: body.plan, approach, words: body.words });
      const d = today();
      let away, difficulty = null, fixtureId = null, flipped = false;
      if (kind === 'quick') { difficulty = body.difficulty || 'Medium'; away = must(M.quickOpponent(mine.rating.ovr, difficulty, rng)).team; }
      else if (kind === 'division') {
        const fx = divisionFixtureTx(tx, club, mine.rating.ovr);
        if (fx.block) fail(fx.block, 'real_fixture');
        if (fx.fixtureId ? fx.played : club.daily && club.daily.divisionDay === d) fail('You\'ve played today\'s division match. The next one is tomorrow.');
        away = fx.away; fixtureId = fx.fixtureId || null; flipped = !!fx.flipped;
      } else {
        if (club.tutorialDone) fail('You\'ve done the tutorial already.');
        away = M.aiTeam({ name: 'Fourside Academy', short: 'VAC', c1: '#F1E6CF', c2: '#1E2738', level: mine.rating.ovr - 12 });
      }
      const entry = kind === 'tutorial' ? 0 : BOT.ECONOMY.MATCH_ENTRY_FEE;
      if (entry) CS_charge(tx, club, entry, 'match_entry');
      const cfg = M.matchCfg({ kind, home: mine.team, away });
      if (kind === 'tutorial') cfg.tutorial = true;
      const seed = Math.floor(rng() * 2 ** 31);
      const id = newId();
      tx.insert('matches', id, {
        clubId: club.id, accountId: account.id, kind, difficulty, status: 'live', seed, day: d, startedAt: new Date(now()).toISOString(),
        plan: body.plan || CS.activeSquad(club).activePlan, captain: mine.lineup.captain, home: club.name, away: away.name, entry,
        ...(fixtureId ? { fixtureId, flipped } : {}),
      });
      if (fixtureId) for (const fn of hooks.started || []) fn(tx, fixtureId, id);
      tx.insert('replays', newId(), { matchId: id, clubId: club.id, seed, cfg, inputs: [] });
      if (kind === 'division') tx.update('clubs', club.id, { daily: { ...(tx.get('clubs', club.id).daily || {}), divisionDay: d } });
      return { matchId: id, swaps: mine.swaps || [] };
    });
    if (!runs.has(res.matchId)) {
      const m = db.store.get('matches', res.matchId);
      if (m && m.status === 'live') boot(m);
    }
    return { matchId: res.matchId, swaps: res.swaps || [], ...openView(res.matchId, account.id) };
  }
  const CS_charge = (tx, club, amount, reason) => addCoinsTx(tx, club.id, -amount, reason);

  function sidesOf(m) { return [{ accountId: m.accountId, clubId: m.clubId }, m.awayClubId ? { accountId: m.awayAccountId, clubId: m.awayClubId } : null]; }
  const sideOf = (st, accountId) => st.sides.findIndex((s) => s && s.accountId === accountId);
  const audience = (st) => [...new Set([...st.sides.filter(Boolean).map((s) => s.accountId), ...st.watchers])];
  const sendAll = (st, ev) => { for (const a of audience(st)) live.send(a, ev); };

  function boot(m, { startDelayMs = 0 } = {}) {
    const rp = db.store.findOne('replays', (r) => r.matchId === m.id);
    const run = rp.inputs.length ? R.replay({ cfg: rp.cfg, seed: rp.seed, inputs: rp.inputs }) : R.start(rp.cfg, rp.seed);
    const st = {
      id: m.id, run, sides: sidesOf(m), kind: m.kind, online: !!rp.cfg.online, speed: 1, htSince: null, ready: [false, false],
      startedMs: Date.parse(m.startedAt), sentLog: run.log.length, sentInp: run.inputs.length, paused: null, watchers: new Set(), away: [null, null], waitUntil: now() + startDelayMs, forfeit: null,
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
      status: 'live', side: accountId ? sideOf(st, accountId) : -1, online: st.online, header: R.header(st.run), frame: R.frame(st.run), log: st.run.log,
      speed: st.speed, canSkip: offline(st), kickoffInMs: Math.max(0, st.waitUntil - now()), ready: st.ready.slice(), watchers: st.watchers.size,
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
      if (now() - st.htSince < R.HALF_TIME_MS && !(st.ready[0] && (!st.online || st.ready[1]))) return;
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
    st.htSince = null; st.ready = [false, false];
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
      if (st.ready[0] && (!st.online || st.ready[1])) await resumeNow(st);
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
      if (!st.online) continue;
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
    else if (quit === s) rw = { result: 0, motm: 0, total: 0, factor: 0, note: 'You left the match, so it counts as a loss and pays nothing.' };
    else if (m.kind === 'online' && pairN > ON.PAIR_FULL_PAY) rw = { result: 0, motm: 0, total: 0, factor: 0, note: `You two have played ${ON.PAIR_FULL_PAY} times today: more matches between you pay nothing until tomorrow.` };
    else rw = M.rewards({ kind: m.kind, result, motmMine: !!motmId, aiCountToday: aiCount || 1, stadiumBonusPct: s === 0 && tier ? Number(tier.coins) || 0 : 0 });
    const boost = m.kind !== 'tutorial' && rw.total > 0 && hooks.boost ? hooks.boost(tx, m) : 1;   // Golden Hour (group 7)
    if (boost > 1) rw = { ...rw, total: Math.round(rw.total * boost), boost, note: `${rw.note ? rw.note + ' ' : ''}Golden Hour: ×${boost}.` };
    if (rw.total > 0) addCoinsTx(tx, club.id, rw.total, 'match_reward', { refType: 'match', refId: m.id });
    // players
    const capt = s === 0 ? m.captain : m.awayCaptain;
    const fx = M.afterMatch({ squad, played: mine.map((p) => p.id), tally, gf, ga, motmId, captainId: capt, live: watched, now: now(), rng });
    for (const [id, ch] of Object.entries(fx.patches)) tx.update('players', id, ch);
    // careers at this club (the Hall of Fame reads these)
    if (m.kind !== 'tutorial') for (const p of mine) {
      const pl = tx.get('players', p.id); if (!pl) continue;
      const id = club.id + ':' + p.id, row = tx.get('careers', id);
      const add = { apps: 1, goals: (tally[p.id] && tally[p.id].goals) || 0, motm: motmId === p.id ? 1 : 0 };
      if (row) tx.update('careers', id, { name: pl.nickname || pl.name, apps: row.apps + add.apps, goals: row.goals + add.goals, motm: row.motm + add.motm, lastAt: new Date(now()).toISOString() });
      else tx.insert('careers', id, { clubId: club.id, playerId: p.id, name: pl.nickname || pl.name, pos: pl.pos, ...add, lastAt: new Date(now()).toISOString() });
    }
    // club record
    const c = tx.get('clubs', club.id);
    const dm = m.kind === 'tutorial' ? 0 : M.mmrDelta(result, m.difficulty || 'Medium');
    const mmr = Math.max(0, (c.mmr || 1000) + dm);
    tx.update('clubs', club.id, {
      wins: c.wins + (result === 'win' ? 1 : 0), draws: c.draws + (result === 'draw' ? 1 : 0), losses: c.losses + (result === 'loss' ? 1 : 0),
      goalsFor: (c.goalsFor || 0) + gf, goalsAgainst: (c.goalsAgainst || 0) + ga, mmr, rank: M.rankFor(mmr),
      winStreak: result === 'win' ? (c.winStreak || 0) + 1 : 0, bestWinStreak: Math.max(c.bestWinStreak || 0, result === 'win' ? (c.winStreak || 0) + 1 : 0), form: [result[0].toUpperCase(), ...(c.form || [])].slice(0, 5),
      ...(m.kind === 'tutorial' ? { tutorialDone: true } : {}),
    });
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
    for (const c of [h, a]) addCoinsTx(tx, c.id, -BOT.ECONOMY.MATCH_ENTRY_FEE, 'match_entry');
    const cfg = M.matchCfg({ kind: 'online', home: ht.team, away: at.team, online: true });
    cfg.pvp = true;
    const seed = Math.floor(rng() * 2 ** 31);
    const id = newId();
    tx.insert('matches', id, {
      clubId: h.id, accountId: ch.fromAccountId, awayClubId: a.id, awayAccountId: ch.toAccountId, kind: 'online', difficulty: 'Medium', status: 'live', seed,
      day: today(), startedAt: new Date(now()).toISOString(), captain: ht.lineup.captain, awayCaptain: at.lineup.captain, home: h.name, away: a.name, entry: BOT.ECONOMY.MATCH_ENTRY_FEE, challengeId: ch.id,
      ...(ch.fixtureId ? { fixtureId: ch.fixtureId, flipped: !!ch.flipped } : {}),
    });
    if (ch.fixtureId) for (const fn of hooks.started || []) fn(tx, ch.fixtureId, id);
    tx.insert('replays', newId(), { matchId: id, clubId: h.id, awayClubId: a.id, seed, cfg, inputs: [] });
    return id;
  }
  function bootOnline(matchId) {
    const m = db.store.get('matches', matchId);
    if (m && m.status === 'live' && !runs.has(matchId)) boot(m, { startDelayMs: KICKOFF_COUNTDOWN_MS });
  }

  /** Live now: online matches anyone can watch. */
  function liveNow() {
    return [...runs.values()].filter((st) => st.online && !st.settling).map((st) => ({
      id: st.id, home: st.run.m.teams[0].name, away: st.run.m.teams[1].name, score: st.run.m.score.slice(), min: Math.floor(st.run.m.min), half: st.run.m.half, watchers: st.watchers.size,
    }));
  }
  function watchStart(account, body = {}) {
    const st = runs.get(String(body.id || ''));
    if (!st || !st.online) fail('That match isn\'t on any more.', 'not_live');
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
    if (!m || (m.accountId !== account.id && m.awayAccountId !== account.id)) fail('No such match.', 'not_found');
    if (m.status === 'live') return { match: { id: m.id, status: 'live' }, ...openView(m.id, account.id) };
    const rp = replayOf(db.store, m.id);
    return { match: { id: m.id, kind: m.kind, home: m.home, away: m.away, score: m.score, result: m.result, rewards: m.rewards, motm: m.motm, stats: m.stats, booked: m.booked, events: m.events, startedAt: m.startedAt, endedAt: m.endedAt }, log: rp && rp.log ? rp.log : null };
  }
  /** The page plays the match again with the same engine: config + seed + inputs. */
  async function replayData(account, id) {
    const m = db.store.get('matches', String(id || ''));
    if (!m || (m.accountId !== account.id && m.awayAccountId !== account.id)) fail('No such match.', 'not_found');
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
      const opp = R.start(M.matchCfg({ kind: 'division', home: mine.team, away: fx.away }), 1).m.teams[1];
      return { opponent: opp.name, formation: opp.form, approach: opp.tc.tactic, style: opp.tc.style, level: fx.away.level, chances: chances(mine.rating.ovr, fx.away.level) };
    });
  }

  /** Full report: counts toward the daily limit (a scout report from the shop gives one more). Same day, same opponent = free again. */
  async function study(account, body = {}, key = null) {
    const prep = await CS.act(account, key, (tx, club) => {
      const d = today();
      const mine = myTeam(tx, club);
      const fx = divisionFixtureTx(tx, club, mine.rating.ovr);
      const target = 'division:' + fx.away.name;
      const prior = tx.findOne('studyReports', (r) => r.clubId === club.id && r.day === d && r.target === target);
      if (prior) return { reportId: prior.id, ready: true };
      const used = tx.find('studyReports', (r) => r.clubId === club.id && r.day === d).length;
      const lim = plans.limit(club, 'studyPerDay');
      let usedScout = false;
      if (used >= lim) {
        const inv = club.inventory || {};
        if (!(inv.scoutReports > 0)) fail(`That's your ${lim} Study opponent reports for today. A scout report (150 MW in the shop) gives one more, or a bigger plan gives more each day.`, 'limit');
        tx.update('clubs', club.id, { inventory: { ...inv, scoutReports: inv.scoutReports - 1 } });
        usedScout = true;
      }
      const id = newId();
      tx.insert('studyReports', id, { clubId: club.id, day: d, target, pending: true, usedScout });
      return { reportId: id, ready: false, cfgHome: mine.team, away: fx.away, plan: CS.activeSquad(club).plans[CS.activeSquad(club).activePlan] };
    });
    if (prep.ready) return studyGet(account, prep.reportId);
    // play the matches behind the scenes, letting live matches tick in between
    try { return await finishStudy(account, prep); } catch (e) {
      await db.store.transaction((tx) => { if (tx.get('studyReports', prep.reportId)) tx.remove('studyReports', prep.reportId); });
      throw e;
    }
  }

  async function finishStudy(account, prep) {
    const cur = { approach: prep.plan.approach, style: prep.plan.style, sliders: prep.plan.sliders || {} };
    const before = await simChances(prep.cfgHome, prep.away);
    const opp = R.start(M.matchCfg({ kind: 'division', home: prep.cfgHome, away: prep.away }), 1).m.teams[1];
    const rep = M.scout(opp, cur, prep.away.level);
    const club = db.store.findOne('clubs', (c) => c.accountId === account.id);
    const owns = (p) => C.checkPlan(club, 'A', { ...prep.plan, approach: p.approach, style: p.style, sliders: pickSliders(p.sliders || {}) }, club.tried || []).ok;
    let note = null;
    if (!owns({ ...cur, style: rep.plan.style })) note = `The style that suits this game best is one you don't own yet (${rep.plan.style}).`;
    if (!owns({ ...cur, approach: rep.plan.approach })) note = (note ? note + ' ' : '') + 'The approach that beats theirs is one you don\'t own yet.';
    // Try the scout's plan and the safer half-steps towards it; only suggest a change that does better than what you have.
    const key = (p) => JSON.stringify([p.approach, p.style, pickSliders(p.sliders || {})]);
    const seen = new Set([key(cur)]);
    const cands = [rep.plan, { ...cur, approach: rep.plan.approach }, { ...cur, style: rep.plan.style }]
      .filter((p) => { const k = key(p); if (seen.has(k) || !owns(p)) return false; seen.add(k); return true; });
    const pts = (r) => 3 * r.win + r.draw;
    let best = null;
    for (const p of cands) {
      const res = await simChances({ ...prep.cfgHome, tactic: p.approach, style: p.style, sliders: pickSliders(p.sliders || {}) }, prep.away);
      if (!best || pts(res) > pts(best.res) || (pts(res) === pts(best.res) && res.loss < best.res.loss)) best = { p, res };
    }
    let after;
    if (!best || pts(best.res) <= pts(before) || best.res.win < before.win) {
      rep.plan = { ...cur, sliders: pickSliders(cur.sliders) };
      rep.keep = true;
      after = before;
      note = 'Your current plan already gives you the best chance against them: every change we tried did no better. Keep it.' + (note ? ' ' + note : '');
    } else {
      rep.plan = { ...best.p, sliders: pickSliders(best.p.sliders || {}) };
      after = best.res;
    }
    await db.store.transaction((tx) => tx.update('studyReports', prep.reportId, { pending: false, report: { ...rep, note }, before, after, formation: prep.plan.formation }));
    return studyGet(account, prep.reportId);
  }

  async function simChances(home, away) {
    const out = { win: 0, draw: 0, loss: 0, goalsFor: 0, goalsAgainst: 0 };
    for (let i = 1; i <= STUDY_SIMS; i++) {
      const run = R.finish(R.start(M.matchCfg({ kind: 'division', home, away }), 7919 * i));
      const [a, b] = run.m.score;
      out[a > b ? 'win' : a === b ? 'draw' : 'loss']++; out.goalsFor += a; out.goalsAgainst += b;
      await new Promise((r) => setImmediate(r));
    }
    const pct = (k) => Math.round((out[k] / STUDY_SIMS) * 100);
    return { win: pct('win'), draw: pct('draw'), loss: 100 - pct('win') - pct('draw'), avgScore: [Math.round(out.goalsFor / STUDY_SIMS * 10) / 10, Math.round(out.goalsAgainst / STUDY_SIMS * 10) / 10], sims: STUDY_SIMS };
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
      const plan = must(C.checkPlan(club, slot, { formation: r.formation || cur.formation, approach: r.report.plan.approach, style: r.report.plan.style, sliders: pickSliders(r.report.plan.sliders) }, club.tried || [])).plan;
      const free = plans.canUse(club, 'freeApplyPlan').ok;
      if (!free) CS_charge(tx, club, APPLY_PLAN_COST, 'study_apply');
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

  function stop() { if (timer) clearInterval(timer); timer = null; }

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
    onSettledTx: (fn) => { hooks.settled.push(fn); },
    onStartedTx: (fn) => { (hooks.started = hooks.started || []).push(fn); },
    onAnySettledTx: (fn) => { (hooks.any = hooks.any || []).push(fn); },
    setRewardBoost: (fn) => { hooks.boost = fn; },
    playView, start, control, openView: (account, id) => openView(mineMatch(account, id).id, account.id), startOnlineTx, bootOnline, liveNow, watchStart, watchStop, liveMatchOf, recent, one, replayData, studyPreview, study, studyGet, studyApply, recover, stop, runs, tick };
}

module.exports = { createMatchService };
