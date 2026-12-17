// Competitions (group 6): weekly seasons with divisions 1-4, the weekly Fourside Cup, daily and custom
// tournaments, predictions, bets on earned MW, awards and honours. Rules: game-core rules/competitions.js.
//
// How a game gets played:
//   - against an AI club: the manager plays it as their division match any time on the day (Play page);
//   - against a real manager: both press Play (POST /api/comps/ready) and it kicks off live for both,
//     or either one presses Simulate now; otherwise it's simulated at the deadline, 5% weaker;
//   - AI club against AI club: worked out at 6 PM on the day.
// Pushes: comps.ready (the other side is waiting), plus the usual match pushes once a tie kicks off.
const { GameError } = require('@volta/db');
const { addCoinsTx } = require('@volta/db/src/coins');
const { newId } = require('@volta/db/src/ids');
const core = require('@volta/game-core');
const { competitions: K, match: M, club: CL, plans, time, players: P } = core;

const fail = (reason, code = 'not_allowed') => { throw new GameError(code, reason); };
const must = (r) => { if (!r.ok) fail(r.reason); return r; };
const DAY = 86400_000, HOUR = 3600_000;
const iso = (t) => new Date(t).toISOString();
const READY_MS = 3 * 60_000;
const FINAL_COUNT_MS = 60_000;     // a final: once one manager presses Play, it kicks off 60 s later (at once if both press)
const FINAL_CALL_EVERY = 15 * 60_000;   // on final day, both online: the pop-up comes back every 15 minutes until it's played

function createCompetitionsService({ db, live, club: CS, match: MS, online: ON, rng = Math.random, now = () => Date.now(), log = console, tickMs = 5000, liveShow = false }) {
  const act = (account, key, fn) => CS.act(account, key, fn);
  const note = (tx, clubId, n) => { const c = clubId && tx.get('clubs', clubId); if (c && c.accountId) db.notifications.addTx(tx, c.accountId, n); };
  const pay = (tx, clubId, amt, reason) => { if (amt > 0 && clubId && tx.get('clubs', clubId)) addCoinsTx(tx, clubId, amt, reason); };

  // ─── who is on each side ───
  const leagueOf = (tx, id) => tx.get('leagues', id);
  /** A fixture side as { clubId } (real) or { ai } (made-up), or null for a bye. */
  function sideOf(tx, fx, i) {
    const s = fx.sides[i];
    if (!s) return null;
    if (fx.comp === 'league') { const lg = leagueOf(tx, fx.compId); const slot = lg.slots[s.slot]; return slot.clubId ? { clubId: slot.clubId } : { ai: slot.ai }; }
    return { clubId: s.clubId };
  }
  const isAiClub = (tx, clubId) => { const c = tx.get('clubs', clubId); const a = c && tx.get('accounts', c.accountId); return !!(a && a.role === 'ai'); };
  const nameOf = (tx, side) => (!side ? 'Bye' : side.ai ? side.ai.name : (tx.get('clubs', side.clubId) || {}).name || 'A club');
  const sideIndex = (tx, fx, clubId) => [0, 1].find((i) => { const s = sideOf(tx, fx, i); return s && s.clubId === clubId; });
  const ratingOf = (tx, side) => {
    if (!side) return 0;
    if (side.ai) return side.ai.level;
    const c = tx.get('clubs', side.clubId);
    if (!c || !c.squads) return 55;
    return CL.teamRating(CS.activeSquad(c).lineup, CS.squadOf(tx, c.id), now()).ovr || 55;
  };
  const aiTeam = (ai) => M.aiTeam({ name: ai.name, short: ai.short, c1: ai.c1, c2: ai.c2, level: ai.level });

  // ─── seasons and leagues ───
  const seasonNow = () => K.seasonKey(now());
  function scheduleTx(tx, leagueId, key, skipBefore = 0) {
    K.roundRobin().forEach((games, r) => {
      const md = r + 1;
      for (const [a, b] of games) {
        tx.insert('fixtures', newId(), { comp: 'league', compId: leagueId, season: key, round: md, sides: [{ slot: a }, { slot: b }], deadlineAt: iso(K.matchdayDeadline(key, md)), kickoffAt: iso(K.seasonStart(key) + (md - 1) * DAY + 18 * HOUR), status: 'open', score: null, ready: {} });
      }
    });
  }
  function newLeagueTx(tx, key, tier, n, clubIds) {
    const ai = K.aiFill(tier, `${key}:${tier}:${n}`, K.LEAGUE_SIZE);
    const slots = ai.map((a, i) => ({ clubId: clubIds[i] || null, ai: a }));
    const id = newId();
    tx.insert('leagues', id, { season: key, tier, n, slots, status: 'running' });
    scheduleTx(tx, id, key);
    for (const c of clubIds) tx.update('clubs', c, { league: { season: key, id, tier } });
    return id;
  }
  /** Start the season this week if it hasn't started: leagues from each club's division, AI clubs fill the gaps. */
  function ensureSeasonTx(tx) {
    const key = seasonNow();
    if (tx.get('seasons', key)) return key;
    tx.insert('seasons', key, { key, n: K.seasonNumber(key), status: 'running' });
    const cutoff = iso(now() - 14 * DAY);
    const clubs = tx.find('clubs', (c) => c.accountId && c.setupDone && (c.updatedAt || '') >= cutoff);
    for (const tier of K.TIERS) {
      const mine = clubs.filter((c) => (c.tier || 4) === tier).sort((a, b) => (b.mmr || 0) - (a.mmr || 0));
      const count = Math.ceil(mine.length / K.LEAGUE_SIZE);
      const groups = Array.from({ length: count }, () => []);
      mine.forEach((c, i) => groups[i % count].push(c.id));
      groups.forEach((g, i) => newLeagueTx(tx, key, tier, i + 1, g));
    }
    tx.insert('cups', key, { season: key, status: 'entries', entries: [], pool: K.CUP.HOUSE_POOL, round: 0 });
    return key;
  }
  /** A club that isn't in a league this week takes over an AI club's place in its division (results so far stay with the place). */
  function myLeagueTx(tx, club0) {
    const key = ensureSeasonTx(tx);
    const club = tx.get('clubs', club0.id);   // starting the season may have just placed this club
    if (club.league && club.league.season === key) return leagueOf(tx, club.league.id);
    if (!club.setupDone) return null;
    const tier = club.tier || 4;
    const open = tx.find('leagues', (l) => l.season === key && l.tier === tier && l.slots.some((s) => !s.clubId))
      .sort((a, b) => b.slots.filter((s) => s.clubId).length - a.slots.filter((s) => s.clubId).length)[0];
    if (!open) {
      const n = tx.find('leagues', (l) => l.season === key && l.tier === tier).length + 1;
      const id = newLeagueTx(tx, key, tier, n, []);
      return takeOverTx(tx, leagueOf(tx, id), club, key);
    }
    return takeOverTx(tx, open, club, key);
  }
  function takeOverTx(tx, lg, club, key) {
    // the AI place with the fewest games played so far (they're all equal before matchday 1)
    const i = lg.slots.findIndex((s) => !s.clubId);
    const slots = lg.slots.map((s, k) => (k === i ? { ...s, clubId: club.id, tookOver: s.ai.name } : s));
    tx.update('leagues', lg.id, { slots });
    tx.update('clubs', club.id, { league: { season: key, id: lg.id, tier: lg.tier } });
    const md = K.matchdayOf(now());
    if (md > 1) db.notifications.addTx(tx, club.accountId, { kind: 'comps', title: `You're in ${K.DIVISIONS[lg.tier].name}`, body: `You've taken ${lg.slots[i].ai.name}'s place for the rest of this week: their results so far stay on the table.`, link: '/comps' });
    return leagueOf(tx, lg.id);
  }

  // ─── the division match on the Play page (group 3's hook) ───
  function divisionToday(tx, club) {
    const lg = myLeagueTx(tx, club);
    if (!lg) return null;
    const slot = lg.slots.findIndex((s) => s.clubId === club.id);
    const md = K.matchdayOf(now());
    const fx = tx.findOne('fixtures', (f) => f.comp === 'league' && f.compId === lg.id && f.round === md && f.sides.some((s) => s.slot === slot));
    if (!fx) return null;
    const me = fx.sides.findIndex((s) => s.slot === slot);
    const opp = sideOf(tx, fx, 1 - me);
    const played = fx.status !== 'open';
    if (opp.ai) return { away: aiTeam(opp.ai), fixtureId: fx.id, played, flipped: me === 1 };
    const oc = tx.get('clubs', opp.clubId);
    const oppOnline = !!live.isOnline(oc.accountId);
    return { away: { name: oc.name, level: ratingOf(tx, opp) }, oppClubId: oc.id, fixtureId: fx.id, played, real: true, oppOnline, waiting: !!(fx.ready && fx.ready[1 - me] && now() - Date.parse(fx.ready[1 - me]) < READY_MS),
      block: played ? null : oppOnline ? `${oc.name}'s manager is online. Kick off and the game starts as soon as they press Play too.` : `${oc.name}'s manager is not online. Play their assistant now, remind them, or simulate it.` };
  }
  /** Ties a club can kick off now against another manager: today's division match, an open cup round, a tournament round. */
  function openTiesOf(clubId) {
    const t = now();
    return db.store.find('fixtures', (f) => f.status === 'open' && f.sides.some(Boolean)).filter((f) => {
      if (f.comp === 'league' && f.round !== K.matchdayOf(t)) return false;
      if (f.comp === 'cup' && Date.parse(f.opensAt || 0) > t) return false;
      if (f.comp === 'tourn' && Date.parse(f.startBy || 0) < t) return false;
      return true;
    }).map((f) => {
      const tx = db.store;   // read-only lookups
      const me = sideIndex(tx, f, clubId);
      if (me == null) return null;
      const them = sideOf(tx, f, 1 - me);
      if (!them || them.ai || !them.clubId) return null;
      return { fixtureId: f.id, comp: f.comp, oppClubId: them.clubId, theyReady: !!(f.ready && f.ready[1 - me] && t - Date.parse(f.ready[1 - me]) < READY_MS), iReady: !!(f.ready && f.ready[me] && t - Date.parse(f.ready[me]) < READY_MS) };
    }).filter(Boolean);
  }
  /** "Fourside Cup #3 final" / "Daily Cup final" when f is a final, else null. Finals are always played live. */
  function finalTitle(tx, f) {
    if (!f || f.name !== 'Final' || (f.comp !== 'cup' && f.comp !== 'tourn')) return null;
    if (f.comp === 'cup') return `Fourside Cup #${K.seasonNumber(f.season)} final`;
    const tr = tx.get('tournaments', f.compId);
    return tr && tr.mode !== 'shootout' ? `${tr.name} final` : null;
  }
  /** "Play their assistant now": the other manager is offline, so their assistant takes their saved lineup and plan, live. */
  function assistTx(tx, club, fixtureId) {
    const { f, me, them } = myFixtureTx(tx, club, fixtureId);
    if (!them || them.ai) fail('Play AI clubs from the Play page.');
    if (f.comp === 'tourn') fail('Tournament games are played live by both managers.');
    if (f.comp === 'cup' && Date.parse(f.opensAt || 0) > now()) fail('This round hasn\'t started.');
    if (f.comp === 'league' && f.round !== K.matchdayOf(now())) fail('That division match isn\'t today.');
    const oc = tx.get('clubs', them.clubId);
    if (live.isOnline(oc.accountId)) fail(`${oc.name}'s manager is online now: kick off and it starts when they press Play too.`, 'opp_online');
    return { fixtureId: f.id, oppClubId: oc.id, flipped: me === 1, comp: f.comp, final: finalTitle(tx, f) };
  }

  // ─── results ───
  function addStatsTx(tx, fx, sum, fixScore) {
    if (!sum || !sum.players) return;
    const month = time.lagosMonth(now());
    const scopes = [`month:${month}`, ...(fx.comp === 'league' ? [`league:${fx.season}`] : [])];
    for (const t of sum.players) {
      const p = tx.get('players', t.id);
      if (!p || !p.clubId) continue;
      const si = sideIndex(tx, fx, p.clubId);
      if (si == null) continue;
      const won = fixScore[si] > fixScore[1 - si];
      const motm = sum.motm && sum.motm.id === t.id;
      for (const scope of scopes) {
        const id = `${t.id}:${scope}`;
        const cur = tx.get('statLines', id);
        const line = { playerId: t.id, clubId: p.clubId, scope, name: p.name, apps: (cur ? cur.apps : 0) + 1, goals: (cur ? cur.goals : 0) + (t.goals || 0), ratingSum: Math.round(((cur ? cur.ratingSum : 0) + (t.rating || 6)) * 10) / 10, wins: (cur ? cur.wins : 0) + (won ? 1 : 0), cs: (cur ? cur.cs || 0 : 0) + (p.pos === 'GK' && fixScore[1 - si] === 0 ? 1 : 0), motm: (cur ? cur.motm : 0) + (motm ? 1 : 0), leagueId: fx.comp === 'league' ? fx.compId : (cur && cur.leagueId) || null };
        if (cur) tx.update('statLines', id, line); else tx.insert('statLines', id, line);
      }
    }
  }

  /** Save a fixture's result (score is in the fixture's home/away order), then everything that hangs on it. */
  function recordTx(tx, fx, score, { how, matchId = null, sum = null, pens = null }) {
    const f = tx.get('fixtures', fx.id);
    if (!f || f.status === 'done') return;
    let winner = score[0] > score[1] ? 0 : score[1] > score[0] ? 1 : null;
    if (winner == null && f.comp !== 'league') {
      if (!pens) {
        const [a, b] = [sideOf(tx, f, 0), sideOf(tx, f, 1)];
        pens = K.penalties(ratingOf(tx, a), ratingOf(tx, a) - 4, ratingOf(tx, b), ratingOf(tx, b) - 4, rng);
      }
      winner = pens[0] > pens[1] ? 0 : 1;
    }
    // worked out by the server: shown live over a few minutes, and bets settle when it ends
    const show = liveShow && (how === 'ai' || how === 'sim') && !pens && (f.comp === 'league' || f.comp === 'cup') ? { from: iso(now()), tl: K.goalTimeline(score, rng) } : null;
    tx.update('fixtures', f.id, { status: 'done', score, pens, winner, how, matchId: matchId || f.matchId || null, doneAt: iso(now()), ...(show ? { show, betsDue: iso(now() + K.SHOW_MINUTES * 60000), betsDone: false } : {}) });
    addStatsTx(tx, f, sum, score);
    if (!show) settleBetsTx(tx, f.id);
    scorePredictionsTx(tx, f.id, score);
    if (f.comp === 'cup') advanceCupTx(tx, f.compId);
    if (f.comp === 'tourn') advanceTournTx(tx, f.compId);
    for (const fn of doneHooks) fn(tx, tx.get('fixtures', f.id));
  }
  const doneHooks = [];

  /** Work a fixture out now. weakFor: sides that missed it play 5% weaker. */
  function resolveTx(tx, fx, { how = 'sim', weakFor = [] } = {}) {
    const sides = [sideOf(tx, fx, 0), sideOf(tx, fx, 1)];
    if (!sides[0] || !sides[1]) return recordTx(tx, fx, sides[0] ? [1, 0] : [0, 1], { how: 'bye' });
    if (sides[0].ai && sides[1].ai) return recordTx(tx, fx, K.aiResult(sides[0].ai.level, sides[1].ai.level, rng), { how: 'ai' });
    const mode = fx.comp === 'tourn' ? (tx.get('tournaments', fx.compId) || {}).mode : 'match';
    if (mode === 'shootout') {
      const [a, b] = sides.map((s) => ratingOf(tx, s));
      const pens = K.penalties(a, a - 4, b, b - 4, rng);
      return recordTx(tx, fx, pens, { how, pens });
    }
    const weaken = [0, 1].map((i) => (weakFor.includes(i) && sides[i].clubId ? K.SIM_WEAKER : 1));
    const r = MS.simulateTx(tx, { sides: sides.map((s) => (s.clubId ? { clubId: s.clubId } : { team: aiTeam(s.ai) })), kind: 'division', fixtureId: fx.id, weaken });
    return recordTx(tx, fx, r.score, { how, matchId: r.matchId, sum: r.sum });
  }

  // a live match or shootout for a fixture kicked off / finished (hooks from the match and online services)
  MS.onStartedTx((tx, fixtureId, matchId) => { const f = tx.get('fixtures', fixtureId); if (f && f.status === 'open') tx.update('fixtures', f.id, { status: 'live', matchId }); });
  const settled = (tx, m, score, sum) => {
    const f = tx.get('fixtures', m.fixtureId);
    if (!f || f.status === 'done') return;
    // the match record has the club that started it first; turn the score round to the fixture's order
    const i0 = sideIndex(tx, f, m.clubId);
    const fixScore = i0 === 1 ? [score[1], score[0]] : score.slice();
    const pens = m.kind === 'shootout' ? fixScore : sum && sum.pens ? (i0 === 1 ? [sum.pens[1], sum.pens[0]] : sum.pens.slice()) : null;   // a level knockout tie went to penalties on the pitch
    recordTx(tx, f, fixScore, { how: m.assistOf ? 'assistant' : 'live', matchId: m.id, sum, pens });
    if (m.assistOf) {
      const won = score[0] > score[1] ? 'lost' : score[1] > score[0] ? 'won' : 'drew';
      note(tx, m.assistOf, { kind: 'comps', title: `Your assistant ${won} ${score[1]}–${score[0]} v ${m.home}`, body: `You weren't online, so your assistant played your ${f.comp === 'cup' ? 'cup tie' : 'division match'} with your saved lineup and plan. Watch the replay from Play.`, link: '/play' });
    }
  };
  MS.onSettledTx(settled);
  ON.onShootoutSettledTx(settled);
  MS.setDivisionSource((tx, club) => divisionToday(tx, club));
  MS.setAssistSource(assistTx);
  const waitHooks = [];

  // ─── playing a fixture against another manager ───
  function myFixtureTx(tx, club, fixtureId) {
    const f = tx.get('fixtures', String(fixtureId || ''));
    if (!f) fail('No such game.', 'not_found');
    const me = sideIndex(tx, f, club.id);
    if (me == null) fail('That isn\'t your game.');
    if (f.status === 'done') fail('That game has been played.');
    if (f.status === 'live') fail('That game is on now.');
    const them = sideOf(tx, f, 1 - me);
    return { f, me, them };
  }
  const ready = async (account, { fixtureId } = {}) => {
    let started = null;
    const out = await act(account, null, (tx, club) => {
      const { f, me, them } = myFixtureTx(tx, club, fixtureId);
      if (!them || them.ai) fail(f.comp === 'league' ? 'Play AI clubs from the Play page.' : 'No opponent yet.');
      if (f.comp === 'tourn' && Date.parse(f.startBy) < now()) fail('Too late: the 3 minutes to kick off are up.');
      const t = now();
      const readyNow = { ...(f.ready || {}), [me]: iso(t) };
      const theirs = readyNow[1 - me];
      const oc = tx.get('clubs', them.clubId);
      if (theirs && t - Date.parse(theirs) < READY_MS && live.isOnline(oc.accountId)) {
        const mode = f.comp === 'tourn' ? tx.get('tournaments', f.compId).mode : 'match';
        const [h, a] = [sideOf(tx, f, 0).clubId, sideOf(tx, f, 1).clubId];
        started = ON.startFixtureTx(tx, { fixtureId: f.id, mode, homeClubId: h, awayClubId: a, knockout: f.comp !== 'league', final: mode === 'match' ? finalTitle(tx, f) : null });
        tx.update('fixtures', f.id, { ready: readyNow });
        return { started: true, matchId: started.matchId, mode, $go: oc.accountId, $from: club.name, fixtureId: f.id, $final: mode === 'match' ? finalTitle(tx, f) : null, $names: [nameOf(tx, sideOf(tx, f, 0)), nameOf(tx, sideOf(tx, f, 1))] };
      }
      const fin = finalTitle(tx, f), countAt = fin ? (f.countAt && Date.parse(f.countAt) > t ? f.countAt : iso(t + FINAL_COUNT_MS)) : null;
      tx.update('fixtures', f.id, { ready: readyNow, ...(fin ? { countAt } : {}) });
      db.notifications.addTx(tx, oc.accountId, { kind: 'comps', title: `${club.name} is ready to play`, body: fin ? `${fin}: they pressed Play. It kicks off in a minute, at once if you press Play too.` : 'Your game kicks off as soon as you press Play too (within 3 minutes).', link: '/comps' });
      return { waiting: true, oppOnline: !!live.isOnline(oc.accountId), mgr: oc.name, $to: oc.accountId, $from: club.name, fixtureId: f.id, final: fin, countAt, readyN: Object.keys(readyNow).length };
    });
    // an AI manager answers a waiting opponent: it comes online and kicks off within a few seconds
    if (out.waiting) for (const fn of waitHooks) if (fn(out.$to, out.fixtureId)) out.oppOnline = true;
    // the manager who was waiting sees "<club> pressed Play" just before the kick-off countdown
    if (out.$go) { live.toAccount(out.$go, { t: 'comps.go', fixtureId: out.fixtureId, from: out.$from }); delete out.$go; delete out.$from; }
    if (started) ON.bootFixture(started);
    // a final: everyone online is asked if they want to watch it
    if (out.$final) live.broadcast({ t: 'final.live', matchId: out.matchId, title: out.$final, home: out.$names[0], away: out.$names[1], kickoffInMs: (started && started.kickoffInMs) || 5000 });
    delete out.$final; delete out.$names;
    if (out.$to) { live.toAccount(out.$to, { t: 'comps.ready', fixtureId: out.fixtureId, from: out.$from, final: out.final || null, countAt: out.countAt || null }); delete out.$to; delete out.$from; }
    return out;
  };
  /** "Simulate now": either manager can have a real-manager league or cup game worked out now, at full strength. */
  const simulateNow = (account, { fixtureId } = {}) => act(account, null, (tx, club) => {
    const { f, them } = myFixtureTx(tx, club, fixtureId);
    if (f.comp === 'tourn') fail('Tournament games are played live.');
    if (finalTitle(tx, f)) fail('Finals are played live: kick off, or it kicks off live at the deadline and everyone can watch.', 'final_live');
    if (!them || them.ai) fail('Play AI clubs from the Play page.');
    if (f.comp === 'cup' && Date.parse(f.opensAt || 0) > now()) fail('This round hasn\'t started.');
    resolveTx(tx, f, { how: 'sim' });
    const done = tx.get('fixtures', f.id);
    return { score: done.score, pens: done.pens, winner: done.winner };
  });
  // the final-day pop-up: what each side needs to show it
  const calls = [];
  const callEv = (tx, f, i, opp, reminded = false) => ({ t: 'final.call', fixtureId: f.id, title: finalTitle(tx, f), opp, side: i, deadlineAt: f.deadlineAt, countAt: f.countAt || null, ready: Object.keys(f.ready || {}).length, reminded });
  const flushCalls = () => { while (calls.length) { const c = calls.shift(); live.toAccount(c.to, c.ev); } };
  const remind0 = (account, { fixtureId } = {}) => act(account, null, (tx, club) => {
    const { f, me, them } = myFixtureTx(tx, club, fixtureId);
    if (!them || them.ai) fail('No manager to remind.');
    const last = (f.reminded || {})[me], fin = finalTitle(tx, f);
    if (last && now() - Date.parse(last) < (fin ? 60_000 : HOUR)) fail(fin ? 'You reminded them a moment ago.' : 'You reminded them less than an hour ago.');
    if (fin) { const oc = tx.get('clubs', them.clubId); tx.update('fixtures', f.id, { reminded: { ...(f.reminded || {}), [me]: iso(now()) } }); calls.push({ to: oc.accountId, ev: callEv(tx, f, 1 - me, club.name, true) }); return { reminded: true, final: fin }; }
    tx.update('fixtures', f.id, { reminded: { ...(f.reminded || {}), [me]: iso(now()) } });
    note(tx, them.clubId, { kind: 'comps', title: `${club.name} wants to play your game`, body: `Deadline ${new Date(f.deadlineAt).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', weekday: 'short', hour: 'numeric', minute: '2-digit' })}. If you don't play, it's simulated with you 5% weaker.`, link: '/comps' });
    return { reminded: true };
  });
  const remind = async (account, body) => { const r = await remind0(account, body); flushCalls(); return r; };

  // ─── the Fourside Cup ───
  const cupOf = (tx) => tx.get('cups', ensureSeasonTx(tx));
  const cupEnter = (account, _b, key) => act(account, key, (tx, club) => {
    const cup = cupOf(tx);
    if (cup.status !== 'entries' || now() >= K.cupDrawAt(cup.season)) fail('Entries are closed. The next cup opens on Monday.');
    if (cup.entries.includes(club.id)) fail('You\'re in already.');
    addCoinsTx(tx, club.id, -K.CUP.ENTRY, 'cup:entry');
    tx.update('cups', cup.id, { entries: [...cup.entries, club.id], pool: cup.pool + K.CUP.ENTRY });
    return { entered: true, pool: cup.pool + K.CUP.ENTRY };
  });
  function cupRoundTx(tx, cup, pairs, round, startAt) {
    const left = pairs.length * 2;
    const byes = [];
    // the final is on its fixed date (Sunday 12 noon to 9 PM Lagos); earlier rounds share the time before it
    const final = left === 2, hrs = K.cupRoundHours(cup.season, cup.size || left);
    const opens = final ? Math.max(startAt, K.cupFinalAt(cup.season)) : startAt, due = final ? Math.max(opens + 3 * HOUR, K.cupFinalDeadline(cup.season)) : startAt + hrs * HOUR;
    for (const [a, b] of pairs) {
      const id = newId();
      tx.insert('fixtures', id, { comp: 'cup', compId: cup.id, season: cup.season, round, name: K.roundName(left), sides: [a ? { clubId: a } : null, b ? { clubId: b } : null], opensAt: iso(opens), deadlineAt: iso(due), status: 'open', score: null, ready: {} });
      if (!a || !b) byes.push([id, a ? [1, 0] : [0, 1]]);
    }
    for (const [id, sc] of byes) recordTx(tx, tx.get('fixtures', id), sc, { how: 'bye' });   // after the whole round exists
  }
  function cupDrawTx(tx, cup) {
    // not enough managers by the draw: AI managers fill the bracket up to 8 (or the next full bracket)
    if (cup.entries.length > 0) {
      const target = K.bracketSize(Math.max(K.CUP.FILL_TO, cup.entries.length));
      const aiClubs = tx.find('accounts', (a) => a.role === 'ai' && a.clubId && !cup.entries.includes(a.clubId) && tx.get('clubs', a.clubId)).map((a) => a.clubId).sort(() => rng() - 0.5);
      const add = aiClubs.slice(0, Math.max(0, target - cup.entries.length));
      if (add.length) { tx.update('cups', cup.id, { entries: [...cup.entries, ...add], aiFilled: add }); cup = tx.get('cups', cup.id); }
    }
    if (cup.entries.length < K.CUP.MIN_ENTRIES) {
      tx.update('cups', cup.id, { status: 'cancelled' });
      for (const c of cup.entries.filter((x) => !(cup.aiFilled || []).includes(x))) { addCoinsTx(tx, c, K.CUP.ENTRY, 'cup:refund'); note(tx, c, { kind: 'comps', title: 'Fourside Cup called off', body: `Fewer than ${K.CUP.MIN_ENTRIES} clubs entered. Your ${K.CUP.ENTRY} MW is back.` }); }
      return;
    }
    const seeds = cup.entries.map((id) => tx.get('clubs', id)).filter(Boolean).sort((a, b) => (b.mmr || 0) - (a.mmr || 0)).map((c) => c.id);
    const ties = K.draw(seeds, rng);
    tx.update('cups', cup.id, { status: 'running', round: 1, size: K.bracketSize(seeds.length) });
    cupRoundTx(tx, tx.get('cups', cup.id), ties, 1, K.cupDrawAt(cup.season));
    const fin = new Date(K.cupFinalAt(cup.season) + time.OFFSET_MS).toISOString().slice(0, 10);
    for (const c of seeds) note(tx, c, { kind: 'comps', title: 'The Fourside Cup draw is out', body: `Play your tie within ${K.cupRoundHours(cup.season, K.bracketSize(seeds.length))} hours. A draw goes to penalties. The final is on Sunday ${fin}, 12 noon to 9 PM.`, link: '/comps?tab=cup' });
  }
  function advanceCupTx(tx, cupId) {
    const cup = tx.get('cups', cupId);
    if (!cup || cup.status !== 'running') return;
    const ties = tx.find('fixtures', (f) => f.comp === 'cup' && f.compId === cupId && f.round === cup.round).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    if (ties.some((f) => f.status !== 'done')) return;
    const winners = ties.map((f) => f.sides[f.winner].clubId);
    if (winners.length === 1) return finishCupTx(tx, cup, ties[0]);
    const pairs = [];
    for (let i = 0; i < winners.length; i += 2) pairs.push([winners[i], winners[i + 1]]);
    const last = Math.max(...ties.map((f) => Date.parse(f.deadlineAt)));
    tx.update('cups', cup.id, { round: cup.round + 1 });
    cupRoundTx(tx, tx.get('cups', cup.id), pairs, cup.round + 1, Math.max(now(), last));
  }
  function finishCupTx(tx, cup, final) {
    const pz = K.cupPrizes(cup.pool);
    const champ = final.sides[final.winner].clubId, runner = final.sides[1 - final.winner].clubId;
    const semis = tx.find('fixtures', (f) => f.comp === 'cup' && f.compId === cup.id && f.round === cup.round - 1).map((f) => f.sides[1 - f.winner] && f.sides[1 - f.winner].clubId).filter(Boolean);
    pay(tx, champ, pz.winner, 'cup:prize'); pay(tx, runner, pz.runnerUp, 'cup:prize');
    for (const s of semis) pay(tx, s, pz.semi, 'cup:prize');
    const n = K.seasonNumber(cup.season);
    tx.insert('trophies', newId(), { clubId: champ, kind: 'cup', name: `Fourside Cup #${n}`, season: cup.season });
    tx.update('cups', cup.id, { status: 'done', champion: champ, runnerUp: runner, final: final.score, finalPens: final.pens || null });
    note(tx, champ, { kind: 'comps', title: `You won the Fourside Cup #${n}!`, body: `+${pz.winner.toLocaleString('en')} MW and a trophy for the cabinet.` });
    note(tx, runner, { kind: 'comps', title: 'Runners-up in the Fourside Cup', body: `+${pz.runnerUp.toLocaleString('en')} MW.` });
  }

  // ─── tournaments ───
  function dailyTx(tx) {
    const t = now(), d = time.lagosDay(t);
    for (const def of K.TOURNAMENT.DAILY) {
      const id = `daily:${d}:${def.key}`;
      const at = time.lagosAt(t, def.hour);
      if (tx.get('tournaments', id) || t < at - K.TOURNAMENT.JOIN_OPENS_MS || t > at) continue;
      tx.insert('tournaments', id, { name: def.name, kind: 'daily', mode: def.mode, size: def.size, entry: 0, startsAt: iso(at), status: 'joining', entries: [], prizes: K.TOURNAMENT.PRIZES, round: 0 });
    }
  }
  const tournView = (tx, tr, club) => ({
    id: tr.id, name: tr.name, kind: tr.kind, mode: tr.mode, size: tr.size, entry: tr.entry, startsAt: tr.startsAt, status: tr.status, count: tr.entries.length,
    joined: club ? tr.entries.includes(club.id) : false, host: tr.hostClubId ? (tx.get('clubs', tr.hostClubId) || {}).name : 'Fourside', code: club && tr.hostClubId === club.id ? tr.code : undefined,
    prizes: tr.prizes, round: tr.round, champion: tr.champion ? (tx.get('clubs', tr.champion) || {}).name : null,
  });
  const tournaments = (account) => act(account, null, (tx, club) => {
    dailyTx(tx);
    const list = tx.find('tournaments', (x) => ['joining', 'running'].includes(x.status) && (x.kind === 'daily' || x.entries.includes(club.id) || x.hostClubId === club.id));
    const recent = tx.find('tournaments', (x) => x.status === 'done').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6);
    const mine = tx.find('fixtures', (f) => f.comp === 'tourn' && f.status !== 'done' && f.sides.some((s) => s && s.clubId === club.id)).map((f) => fixtureView(tx, f, club));
    return { tournaments: list.map((x) => tournView(tx, x, club)), recent: recent.map((x) => tournView(tx, x, club)), myTies: mine, host: plans.canUse(club, 'customTournament', club.tried || []), options: { sizes: K.TOURNAMENT.SIZES, entries: K.TOURNAMENT.ENTRY_FEES } };
  });
  /** The Play page's live cards: your cup tie, the tournament to join, and today's derby to predict (all real). */
  const playCards = (account) => act(account, null, (tx, club) => {
    dailyTx(tx);
    const t = now(), key = ensureSeasonTx(tx);
    const cup = cupOf(tx);
    const myTie = tx.find('fixtures', (f) => f.comp === 'cup' && f.compId === cup.id && f.status !== 'done' && f.sides.some((x) => x && x.clubId === club.id))[0] || null;
    const lost = !myTie && cup.status === 'running' && cup.entries.includes(club.id) && tx.find('fixtures', (f) => f.comp === 'cup' && f.compId === cup.id && f.status === 'done' && f.sides.some((x) => x && x.clubId === club.id)).length > 0;
    const cupCard = { n: K.seasonNumber(cup.season), status: cup.status, entered: cup.entries.includes(club.id), entries: cup.entries.length, entry: K.CUP.ENTRY, pool: cup.pool, drawAt: iso(K.cupDrawAt(cup.season)), champion: cup.champion ? (tx.get('clubs', cup.champion) || {}).name : null, out: lost, tie: myTie ? fixtureView(tx, myTie, club) : null };
    const tl = tx.find('tournaments', (x) => ['joining', 'running'].includes(x.status) && (x.kind === 'daily' || x.entries.includes(club.id))).map((x) => tournView(tx, x, club))
      .sort((a, b) => (b.joined - a.joined) || (a.status === 'joining' ? -1 : 1) || String(a.startsAt).localeCompare(String(b.startsAt)));
    // the derby: today's league game between two real managers (the closest on the table), else the top game of the day
    const md = K.matchdayOf(t);
    const today = tx.find('fixtures', (f) => f.comp === 'league' && f.season === key && f.round === md && sideIndex(tx, f, club.id) == null);
    const realBoth = (f) => { const a = sideOf(tx, f, 0), b = sideOf(tx, f, 1); return !!(a && b && a.clubId && b.clubId); };
    const score = (f) => (realBoth(f) ? 1000 : 0) + ratingOf(tx, sideOf(tx, f, 0)) + ratingOf(tx, sideOf(tx, f, 1)) + (f.status === 'live' ? 500 : f.status === 'open' ? 200 : 0);
    const df = today.sort((a, b) => score(b) - score(a))[0] || null;
    let derby = null;
    if (df) {
      const mgr = (side) => { if (!side || !side.clubId) return null; const c = tx.get('clubs', side.clubId); return c && (c.managerName || null); };
      const pk = tx.find('predictions', (p) => p.fixtureId === df.id);
      const mine = pk.find((p) => p.clubId === club.id) || null;
      let st = showing(df, t);
      const run = !st && df.status === 'live' && df.matchId && MS.runs && MS.runs.get(df.matchId);
      if (run && run.run) st = { minute: Math.floor(run.run.m.min), score: run.run.m.score.slice() };
      const cnt = { H: 0, D: 0, A: 0 }; for (const p of pk) cnt[p.result] = (cnt[p.result] || 0) + 1;
      derby = { fixtureId: df.id, home: nameOf(tx, sideOf(tx, df, 0)), away: nameOf(tx, sideOf(tx, df, 1)), homeMgr: mgr(sideOf(tx, df, 0)), awayMgr: mgr(sideOf(tx, df, 1)), real: realBoth(df),
        status: st ? 'live' : df.status, minute: st ? st.minute : null, score: st ? st.score : df.score || null, matchId: df.matchId || null, kickoffAt: df.kickoffAt || null, deadlineAt: df.deadlineAt,
        open: df.status === 'open' && !st && (!df.kickoffAt || Date.parse(df.kickoffAt) > t || realBoth(df)), myPick: mine ? mine.result : null, myPoints: mine ? mine.points : null, picks: cnt, total: pk.length };
    }
    // rivalries: the real managers you've met most (live online matches, plus league and cup games), with your record
    const h2h = new Map();
    const add = (oppId, mine, theirs) => { if (!oppId || oppId === club.id) return; const r = h2h.get(oppId) || { w: 0, d: 0, l: 0 }; r[mine > theirs ? 'w' : mine === theirs ? 'd' : 'l']++; h2h.set(oppId, r); };
    for (const m of tx.find('matches', (x) => x.status === 'done' && x.awayClubId && (x.clubId === club.id || x.awayClubId === club.id) && Array.isArray(x.score))) {
      const me0 = m.clubId === club.id; add(me0 ? m.awayClubId : m.clubId, m.score[me0 ? 0 : 1], m.score[me0 ? 1 : 0]);
    }
    for (const f of tx.find('fixtures', (x) => x.status === 'done' && x.how !== 'live' && x.comp !== 'tourn' && Array.isArray(x.score))) {
      const i = sideIndex(tx, f, club.id); if (i == null) continue;
      const o = sideOf(tx, f, 1 - i); if (!o || !o.clubId) continue;
      add(o.clubId, f.score[i], f.score[1 - i]);
    }
    const rivals = [...h2h.entries()].map(([id, r]) => { const c = tx.get('clubs', id); return c ? { clubId: id, club: c.name, manager: c.managerName || null, ...r, n: r.w + r.d + r.l } : null; })
      .filter(Boolean).sort((a, b) => b.n - a.n).slice(0, 3);
    return { cup: cupCard, tournament: tl[0] || null, tournaments: tl.length, derby, rivals };
  });
  const tournCreate = (account, b = {}, key) => act(account, key, (tx, club) => {
    const spec = { name: String(b.name || '').trim(), size: Number(b.size), mode: b.mode || 'match', entry: Number(b.entry || 0), startsInMin: Number(b.startsInMin || 30) };
    must(K.checkCustom(spec));
    if (core.moderation.checkText(spec.name).level) fail('Pick another name.');
    const perk = must(plans.canUse(club, 'customTournament', club.tried || []));
    if (perk.viaFreeTry) tx.update('clubs', club.id, { tried: [...new Set([...(club.tried || []), 'customTournament'])] });
    if (tx.find('tournaments', (x) => x.hostClubId === club.id && ['joining', 'running'].includes(x.status)).length >= 2) fail('You\'re hosting 2 already.');
    const code = Math.floor(rng() * 36 ** 6).toString(36).toUpperCase().padStart(6, '0');
    const id = newId();
    const pz = K.customPrizes(spec.entry, spec.size);
    tx.insert('tournaments', id, { name: spec.name, kind: 'custom', mode: spec.mode, size: spec.size, entry: spec.entry, startsAt: iso(now() + spec.startsInMin * 60_000), status: 'joining', entries: [], prizes: pz, round: 0, hostClubId: club.id, code });
    joinTx(tx, tx.get('tournaments', id), tx.get('clubs', club.id));
    return { tournament: tournView(tx, tx.get('tournaments', id), club), freeTry: perk.viaFreeTry };
  });
  function joinTx(tx, tr, club) {
    if (tr.status !== 'joining') fail('Entries are closed.');
    if (tr.entries.includes(club.id)) fail('You\'re in already.');
    if (tr.entries.length >= tr.size) fail('It\'s full.');
    if (tr.kind === 'daily' && now() < Date.parse(tr.startsAt) - K.TOURNAMENT.JOIN_OPENS_MS) fail('Entries open 30 minutes before the start.');
    if (tr.entry) addCoinsTx(tx, club.id, -tr.entry, 'tourn:entry', { refType: 'tournament', refId: tr.id });
    tx.update('tournaments', tr.id, { entries: [...tr.entries, club.id] });
  }
  const tournJoin = (account, { id, code } = {}, key) => act(account, key, (tx, club) => {
    dailyTx(tx);
    const tr = code ? tx.findOne('tournaments', (x) => x.code === String(code).toUpperCase().trim() && x.status === 'joining') : tx.get('tournaments', String(id || ''));
    if (!tr) fail('No tournament with that code.', 'not_found');
    joinTx(tx, tr, club);
    return { tournament: tournView(tx, tx.get('tournaments', tr.id), club) };
  });
  const tournLeave = (account, { id } = {}) => act(account, null, (tx, club) => {
    const tr = tx.get('tournaments', String(id || ''));
    if (!tr || tr.status !== 'joining' || !tr.entries.includes(club.id)) fail('You can leave before it starts.');
    if (tr.hostClubId === club.id) fail('You\'re the host: it starts without you only if you cancel it.');
    if (tr.entry) addCoinsTx(tx, club.id, tr.entry, 'tourn:refund');
    tx.update('tournaments', tr.id, { entries: tr.entries.filter((c) => c !== club.id) });
    return { left: true };
  });
  function tournRoundTx(tx, tr, pairs, round) {
    const t = now();
    const byes = [];
    for (const [a, b] of pairs) {
      const id = newId();
      tx.insert('fixtures', id, { comp: 'tourn', compId: tr.id, round, name: K.roundName(pairs.length * 2), sides: [a ? { clubId: a } : null, b ? { clubId: b } : null], opensAt: iso(t), startBy: iso(t + K.TOURNAMENT.START_WINDOW_MS), deadlineAt: iso(t + K.TOURNAMENT.ROUND_MS), status: 'open', score: null, ready: {} });
      if (!a || !b) byes.push([id, a ? [1, 0] : [0, 1]]);
      else for (const c of [a, b]) note(tx, c, { kind: 'comps', title: `${tr.name}: your ${K.roundName(pairs.length * 2).toLowerCase()} is on`, body: 'Press Play within 3 minutes or you go out.', link: '/comps?tab=tourn' });
    }
    for (const [id, sc] of byes) recordTx(tx, tx.get('fixtures', id), sc, { how: 'bye' });
  }
  function startTournTx(tx, tr) {
    if (tr.entries.length < 4) {
      tx.update('tournaments', tr.id, { status: 'cancelled' });
      for (const c of tr.entries) { if (tr.entry) addCoinsTx(tx, c, tr.entry, 'tourn:refund'); note(tx, c, { kind: 'comps', title: `${tr.name} called off`, body: 'Fewer than 4 managers joined.' + (tr.entry ? ' Your entry is back.' : '') }); }
      return;
    }
    const seeds = tr.entries.map((id) => tx.get('clubs', id)).filter(Boolean).sort((a, b) => (b.mmr || 0) - (a.mmr || 0)).map((c) => c.id);
    tx.update('tournaments', tr.id, { status: 'running', round: 1 });
    tournRoundTx(tx, tx.get('tournaments', tr.id), K.draw(seeds, rng), 1);
  }
  function advanceTournTx(tx, id) {
    const tr = tx.get('tournaments', id);
    if (!tr || tr.status !== 'running') return;
    const ties = tx.find('fixtures', (f) => f.comp === 'tourn' && f.compId === id && f.round === tr.round).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    if (ties.some((f) => f.status !== 'done')) return;
    const winners = ties.map((f) => f.sides[f.winner].clubId);
    if (winners.length === 1) {
      const f = ties[0], champ = winners[0], runner = f.sides[1 - f.winner].clubId;
      const semis = tx.find('fixtures', (x) => x.comp === 'tourn' && x.compId === id && x.round === tr.round - 1).map((x) => x.sides[1 - x.winner] && x.sides[1 - x.winner].clubId).filter(Boolean);
      const pz = tr.prizes;
      const reason = tr.kind === 'daily' ? 'tourn:prize' : 'tourn:pool';
      pay(tx, champ, pz.winner, reason); pay(tx, runner, pz.runnerUp, reason);
      for (const s of semis) pay(tx, s, pz.semi, reason);
      tx.insert('trophies', newId(), { clubId: champ, kind: 'tournament', name: tr.name, season: K.seasonKey(now()) });
      tx.update('tournaments', id, { status: 'done', champion: champ, runnerUp: runner });
      note(tx, champ, { kind: 'comps', title: `You won ${tr.name}!`, body: pz.winner ? `+${pz.winner.toLocaleString('en')} MW.` : 'The trophy is in your cabinet.' });
      return;
    }
    const pairs = [];
    for (let i = 0; i < winners.length; i += 2) pairs.push([winners[i], winners[i + 1]]);
    tx.update('tournaments', id, { round: tr.round + 1 });
    tournRoundTx(tx, tx.get('tournaments', id), pairs, tr.round + 1);
  }

  // ─── predictions ───
  function scorePredictionsTx(tx, fixtureId, score) {
    for (const p of tx.find('predictions', (x) => x.fixtureId === fixtureId && x.points == null)) tx.update('predictions', p.id, { points: K.predictionPoints(p, score) });
  }
  const predict = (account, { fixtureId, result, score } = {}) => act(account, null, (tx, club) => {
    const f = tx.get('fixtures', String(fixtureId || ''));
    if (!f || f.comp !== 'league') fail('No such game.', 'not_found');
    if (f.status !== 'open' || (f.kickoffAt && Date.parse(f.kickoffAt) <= now() && !f.sides.every((s, i) => sideOf(tx, f, i).clubId))) fail('Predictions are closed for that game.');
    if (f.round !== K.matchdayOf(now()) || f.season !== seasonNow()) fail('You can predict today\'s games.');
    if (!['H', 'D', 'A'].includes(result)) fail('Pick a home win, a draw or an away win.');
    const sc = Array.isArray(score) && score.length === 2 && score.every((n) => Number.isInteger(n) && n >= 0 && n <= 15) ? score : null;
    if (sc && K.outcome(sc) !== result) fail('That score doesn\'t match your pick.');
    const id = `${club.id}:${f.id}`;
    const row = { clubId: club.id, season: f.season, fixtureId: f.id, result, score: sc, points: null };
    if (tx.get('predictions', id)) tx.update('predictions', id, row); else tx.insert('predictions', id, row);
    return { saved: true };
  });

  // ─── bets: earned MW only, a daily limit you choose, never on your own games ───
  function oddsFor(tx, f) { const [a, b] = [sideOf(tx, f, 0), sideOf(tx, f, 1)]; return K.odds(ratingOf(tx, a), ratingOf(tx, b)); }
  function bettable(tx, f) {
    if (f.status !== 'open' || f.comp === 'tourn') return false;
    const s = [sideOf(tx, f, 0), sideOf(tx, f, 1)];
    if (!s[0] || !s[1]) return false;
    if (s[0].ai && s[1].ai) return Date.parse(f.kickoffAt) > now() && Date.parse(f.kickoffAt) - now() < DAY;
    return Date.parse(f.opensAt || f.kickoffAt || 0) - DAY < now() && Date.parse(f.deadlineAt) > now();
  }
  const limitOf = (club) => { const b = club.bets || {}; return b.limitFrom && b.limitFrom <= time.lagosDay(now()) ? b.nextLimit : (b.limit || K.BETS.DEFAULT_LIMIT); };
  const stakedToday = (tx, club) => tx.find('bets', (b) => b.clubId === club.id && b.day === time.lagosDay(now())).reduce((t, b) => t + b.stake, 0);
  // a fixture playing out live now: its minute and score so far (never the final score)
  const showing = (f, t = now()) => (f && f.show && !K.liveState(f.show, t).over ? K.liveState(f.show, t) : null);
  function liveOddsOf(tx, f, st) { const [a, b] = [sideOf(tx, f, 0), sideOf(tx, f, 1)]; return st.minute >= K.INPLAY_LAST_MINUTE ? { H: null, D: null, A: null } : K.liveOdds(ratingOf(tx, a), ratingOf(tx, b), st.score, st.minute); }
  const betsView = (account) => act(account, null, (tx, club) => {
    ensureSeasonTx(tx);
    const t = now();
    const live = tx.find('fixtures', (f) => (f.status === 'live' && f.comp !== 'tourn') || (f.show && f.betsDone === false && !K.liveState(f.show, t).over))
      .filter((f) => sideOf(tx, f, 0) && sideOf(tx, f, 1)).slice(0, 12)
      .map((f) => { const st = f.status === 'live' ? null : K.liveState(f.show, t); const mineIn = sideIndex(tx, f, club.id) != null;
        return { fixtureId: f.id, comp: f.comp, home: nameOf(tx, sideOf(tx, f, 0)), away: nameOf(tx, sideOf(tx, f, 1)), real: !st, matchId: f.matchId || null, minute: st ? st.minute : null, score: st ? st.score : null, odds: st && !mineIn ? liveOddsOf(tx, f, st) : null, yours: mineIn }; });
    const open = tx.find('fixtures', (f) => f.status === 'open' && f.comp !== 'tourn' && bettable(tx, f)).filter((f) => sideIndex(tx, f, club.id) == null).slice(0, 40);
    const markets = open.map((f) => ({ fixtureId: f.id, comp: f.comp, home: nameOf(tx, sideOf(tx, f, 0)), away: nameOf(tx, sideOf(tx, f, 1)), odds: oddsFor(tx, f), closesAt: f.kickoffAt && sideOf(tx, f, 0).ai && sideOf(tx, f, 1).ai ? f.kickoffAt : f.deadlineAt }));
    const mine = tx.find('bets', (b) => b.clubId === club.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 20);
    const pickLive = (p) => { const f = tx.get('fixtures', p.fixtureId); const st = showing(f, t); return st ? { ...p, live: { minute: st.minute, score: st.score } } : f && f.status === 'live' ? { ...p, live: { minute: null, score: null } } : p; };
    return { markets, live, bets: mine.map((b) => (b.status === 'open' ? { ...b, picks: b.picks.map(pickLive) } : b)), limit: limitOf(club), stakedToday: stakedToday(tx, club), limits: K.BETS.LIMITS, min: K.BETS.MIN, max: K.BETS.MAX, earnedOnly: Math.max(0, club.coins - (club.boughtUnspent || 0)) };
  });
  const placeBet = (account, { picks = [], stake } = {}, key) => act(account, key, (tx, club) => {
    must(K.checkSlip(picks, Number(stake)));
    const st = Number(stake);
    if (st > club.coins - (club.boughtUnspent || 0)) fail('Bets use earned Metaworks only, not bought ones.', 'not_enough_coins');
    if (stakedToday(tx, club) + st > limitOf(club)) fail(`That goes over your daily limit of ${limitOf(club).toLocaleString('en')} MW.`, 'limit');
    let odds = 1;
    const out = picks.map((p) => {
      const f = tx.get('fixtures', String(p.fixtureId || ''));
      const st = showing(f);
      if (!f || (!bettable(tx, f) && !st)) fail('One of those games is closed for bets.');
      if (sideIndex(tx, f, club.id) != null) fail('You can\'t bet on your own games.');
      if (!['H', 'D', 'A'].includes(p.pick)) fail('Pick home, draw or away.');
      const o = st ? liveOddsOf(tx, f, st)[p.pick] : oddsFor(tx, f)[p.pick];
      if (!o) fail('Betting on that is closed now.');
      odds *= o;
      return { fixtureId: f.id, pick: p.pick, odds: o, label: `${nameOf(tx, sideOf(tx, f, 0))} v ${nameOf(tx, sideOf(tx, f, 1))}: ${p.pick === 'H' ? 'home win' : p.pick === 'A' ? 'away win' : 'draw'}${st ? ` (in play, ${st.score.join('–')} at ${st.minute}')` : ''}`, result: null };
    });
    odds = Math.min(K.BETS.MAX_ODDS, Math.round(odds * 100) / 100);
    addCoinsTx(tx, club.id, -st, 'bet:stake');
    const id = newId();
    tx.insert('bets', id, { clubId: club.id, picks: out, stake: st, odds, status: 'open', day: time.lagosDay(now()), returns: Math.round(st * odds) });
    return { betId: id, odds, returns: Math.round(st * odds) };
  });
  const setLimit = (account, { limit } = {}) => act(account, null, (tx, club) => {
    const n = Number(limit);
    if (!K.BETS.LIMITS.includes(n)) fail('Pick one of the limits.');
    const cur = limitOf(club);
    // Lower limits work at once; higher ones from tomorrow (play safe).
    if (n <= cur) tx.update('clubs', club.id, { bets: { limit: n } });
    else tx.update('clubs', club.id, { bets: { limit: cur, nextLimit: n, limitFrom: time.lagosDay(now() + DAY) } });
    return { limit: n <= cur ? n : cur, from: n <= cur ? 'now' : 'tomorrow' };
  });
  function settleBetsTx(tx, fixtureId) {
    const f = tx.get('fixtures', fixtureId);
    for (const b of tx.find('bets', (x) => x.status === 'open' && x.picks.some((p) => p.fixtureId === fixtureId))) {
      const picks = b.picks.map((p) => (p.fixtureId === fixtureId ? { ...p, result: K.outcome(f.score) === p.pick ? 'won' : 'lost' } : p));
      let status = 'open';
      if (picks.some((p) => p.result === 'lost')) status = 'lost';
      else if (picks.every((p) => p.result === 'won')) status = 'won';
      tx.update('bets', b.id, { picks, status });
      if (status === 'won') { addCoinsTx(tx, b.clubId, b.returns, 'bet:win'); note(tx, b.clubId, { kind: 'comps', title: 'Your bet came in', body: `+${b.returns.toLocaleString('en')} MW.` }); }
    }
  }

  // ─── the end of a season: prizes, Golden Boot, promotion and relegation, predictions prizes ───
  function endSeasonTx(tx, key) {
    const s = tx.get('seasons', key);
    if (!s || s.status === 'done') return;
    for (const f of tx.find('fixtures', (x) => x.season === key && x.comp === 'league' && x.status !== 'done')) {
      if (f.status === 'live') continue;   // a live game finishes and records itself
      resolveTx(tx, f, { how: 'sim', weakFor: [0, 1] });
    }
    for (const lg of tx.find('leagues', (l) => l.season === key && l.status === 'running')) {
      const rows = K.table(lg.slots, tx.find('fixtures', (f) => f.comp === 'league' && f.compId === lg.id));
      const D = K.DIVISIONS[lg.tier];
      rows.forEach((r, place) => {
        const slot = lg.slots[r.slot];
        if (!slot.clubId) return;
        const prize = D.prizes[place] || 0;
        pay(tx, slot.clubId, prize, 'season:prize');
        const next = K.movement(lg.tier, place);
        tx.update('clubs', slot.clubId, { tier: next });
        if (place === 0) tx.insert('trophies', newId(), { clubId: slot.clubId, kind: 'division', name: `${D.name} champions`, season: key, n: s.n });
        note(tx, slot.clubId, { kind: 'comps', title: `Season ${s.n}: you finished ${place + 1}${['st', 'nd', 'rd'][place] || 'th'}`, body: [prize ? `+${prize.toLocaleString('en')} MW.` : '', next < lg.tier ? `Promoted to ${K.DIVISIONS[next].name}!` : next > lg.tier ? `Relegated to ${K.DIVISIONS[next].name}.` : `You stay in ${D.name}.`].filter(Boolean).join(' '), link: '/comps' });
      });
      // Golden Boot: the league's top scorer (his club gets the prize)
      const boot = tx.find('statLines', (x) => x.scope === `league:${key}` && x.leagueId === lg.id && x.goals > 0).sort((a, b) => b.goals - a.goals || a.apps - b.apps)[0];
      if (boot) {
        const p = tx.get('players', boot.playerId);
        if (p && p.clubId) { pay(tx, p.clubId, D.boot, 'season:golden_boot'); tx.insert('trophies', newId(), { clubId: p.clubId, kind: 'boot', name: `Golden Boot: ${p.name} (${boot.goals})`, season: key }); }
      }
      const champSlot = lg.slots[rows[0].slot];
      tx.update('leagues', lg.id, { status: 'done', table: rows.map((r) => ({ slot: r.slot, pts: r.pts, gd: r.gd })), champion: champSlot.clubId ? { clubId: champSlot.clubId } : { ai: champSlot.ai.name } });
    }
    // predictions: top 3 of the week
    const totals = new Map();
    for (const p of tx.find('predictions', (x) => x.season === key && x.points)) totals.set(p.clubId, (totals.get(p.clubId) || 0) + p.points);
    [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).forEach(([clubId, pts], i) => {
      pay(tx, clubId, K.PREDICT.PRIZES[i], 'predict:prize');
      note(tx, clubId, { kind: 'comps', title: `Predictions: you came ${i + 1}${['st', 'nd', 'rd'][i]} this week`, body: `${pts} points. +${K.PREDICT.PRIZES[i].toLocaleString('en')} MW.` });
    });
    tx.update('seasons', key, { status: 'done' });
  }

  // ─── Player of the Month ───
  /** The Player of the Month race, best first: points from ratings, goals, wins, MOTMs, plus managers' votes. */
  function potmRaceTx(tx, month) {
    const votes = new Map();
    for (const v of tx.find('awards', (a) => a.kind === 'potm-vote' && a.month === month)) votes.set(v.playerId, (votes.get(v.playerId) || 0) + 1);
    return tx.find('statLines', (x) => x.scope === `month:${month}`).map((x) => ({ ...x, pts: K.potmPoints(x) + (votes.get(x.playerId) || 0) * K.POTM.VOTE_POINTS })).sort((a, b) => b.pts - a.pts || a.playerId.localeCompare(b.playerId));
  }
  // defer: the Ballon d'Or night announces and pays it (so nobody hears the winner before the ceremony)
  function potmTx(tx, month, { defer = false } = {}) {
    if (tx.get('awards', `potm:${month}`)) return;
    const best = potmRaceTx(tx, month).map((x) => ({ x, pts: x.pts }))[0];
    tx.insert('awards', `potm:${month}`, { kind: 'potm', key: month, playerId: best ? best.x.playerId : null, points: best ? best.pts : 0, deferred: !!defer });
    if (!best || defer) return;
    payPotmTx(tx, month);
  }
  /** Pay Player of the Month (straight away, or when the Ballon d'Or night hands it out). */
  function payPotmTx(tx, month) {
    const a = tx.get('awards', `potm:${month}`);
    if (!a || !a.playerId || a.paid) return null;
    tx.update('awards', a.id, { paid: true });
    const p = tx.get('players', a.playerId);
    if (p && p.clubId) {
      pay(tx, p.clubId, K.POTM.PRIZE, 'award:potm');
      tx.insert('trophies', newId(), { clubId: p.clubId, kind: 'potm', name: `Player of the Month ${month}: ${p.name}` });
      note(tx, p.clubId, { kind: 'comps', title: `${p.name} is Player of the Month!`, body: `+${K.POTM.PRIZE.toLocaleString('en')} MW.` });
    }
  }
  const vote = (account, { playerId } = {}) => act(account, null, (tx, club) => {
    const t = now(), month = time.lagosMonth(t);
    if (Number(time.lagosDay(t).slice(8)) < K.POTM.VOTE_FROM_DAY) fail(`Voting opens on the ${K.POTM.VOTE_FROM_DAY}th.`);
    const p = tx.get('players', String(playerId || ''));
    if (!p || !tx.get('statLines', `${p.id}:month:${month}`)) fail('He hasn\'t played this month.');
    if (p.clubId === club.id) fail('You can\'t vote for your own player.');
    const id = `potm-vote:${month}:${club.id}`;
    const row = { kind: 'potm-vote', key: id, month, playerId: p.id, clubId: club.id };
    if (tx.get('awards', id)) tx.update('awards', id, row); else tx.insert('awards', id, row);
    return { voted: p.name };
  });

  // ─── the clock: deadlines, AI kick-offs, cup draw and rounds, tournaments, season end, month end ───
  let lastMonth = time.lagosMonth(now());
  const monthHooks = [];   // the Ballon d'Or night (phase 9) plans itself when a month ends
  async function tick() {
    const res = await db.store.transaction((tx) => {
      const t = now();
      const out = { resolved: 0, finals: [], kicks: [] };
      // a final nobody kicked off: it kicks off live on the server instead of being worked out
      const liveFinal = (f) => {
        const title = finalTitle(tx, f);
        if (!title || !MS.startFinalTx) return false;
        let id = null;
        try { id = MS.startFinalTx(tx, { fixtureId: f.id, clubIds: [sideOf(tx, f, 0).clubId, sideOf(tx, f, 1).clubId], title }); } catch (e) { id = null; }   // a side can't field a team: worked out instead
        if (id) out.finals.push(id);
        return !!id;
      };
      const key = K.seasonKey(t);
      for (const s of tx.find('seasons', (x) => x.status === 'running' && x.key !== key)) endSeasonTx(tx, s.key);
      ensureSeasonTx(tx);
      dailyTx(tx);
      for (const f of tx.find('fixtures', (x) => x.betsDone === false && Date.parse(x.betsDue) <= t)) { tx.update('fixtures', f.id, { betsDone: true }); settleBetsTx(tx, f.id); }
      for (const f of tx.find('fixtures', (x) => x.status === 'open')) {
        const sides = [sideOf(tx, f, 0), sideOf(tx, f, 1)];
        if (!sides[0] || !sides[1]) continue;
        const fin = sides[0].clubId && sides[1].clubId && Date.parse(f.opensAt || 0) <= t && Date.parse(f.deadlineAt) > t ? finalTitle(tx, f) : null;
        if (fin) {
          const cl = sides.map((s) => tx.get('clubs', s.clubId)), on = cl.map((c) => !!(c && (live.isOnline(c.accountId) || isAiClub(tx, c.id))));
          // the countdown after one pressed Play ran out: kick off now, both sides
          if (f.countAt && Date.parse(f.countAt) <= t && on[0] && on[1]) {
            try { const st = ON.startFixtureTx(tx, { fixtureId: f.id, mode: 'match', homeClubId: cl[0].id, awayClubId: cl[1].id, knockout: true, final: fin }); out.kicks.push({ st, accounts: cl.map((c) => c.accountId), title: fin, names: [cl[0].name, cl[1].name] }); continue; } catch (e) { /* one of them is busy: try on the next tick */ }
          }
          // final day and both online (an AI manager is always reachable): the pop-up on both screens
          if (on[0] && on[1] && (!f.calledAt || t - Date.parse(f.calledAt) >= FINAL_CALL_EVERY) && cl.some((c) => !isAiClub(tx, c.id))) {
            tx.update('fixtures', f.id, { calledAt: iso(t) });
            for (const i of [0, 1]) if (!isAiClub(tx, cl[i].id)) calls.push({ to: cl[i].accountId, ev: callEv(tx, tx.get('fixtures', f.id), i, cl[1 - i].name) });
          }
        }
        const bothAi = sides[0].ai && sides[1].ai;
        if (bothAi && Date.parse(f.kickoffAt) <= t) { resolveTx(tx, f, { how: 'ai' }); out.resolved++; continue; }
        if (f.comp === 'cup' && f.name !== 'Final' && Date.parse(f.opensAt) + HOUR <= t && sides.every((s) => s.clubId && isAiClub(tx, s.clubId))) { resolveTx(tx, f, { how: 'sim' }); out.resolved++; continue; }
        if (f.comp === 'tourn' && Date.parse(f.startBy) <= t) {
          // 3 minutes to kick off: whoever pressed Play goes through; nobody: worked out
          const r = f.ready || {};
          if (r[0] && !r[1]) recordTx(tx, f, [1, 0], { how: 'walkover' });
          else if (r[1] && !r[0]) recordTx(tx, f, [0, 1], { how: 'walkover' });
          else if (!liveFinal(f)) resolveTx(tx, f, { how: 'sim' });
          out.resolved++; continue;
        }
        if (Date.parse(f.deadlineAt) <= t) { if (!liveFinal(f)) resolveTx(tx, f, { how: 'sim', weakFor: [0, 1] }); out.resolved++; }
      }
      const cup = tx.get('cups', key);
      if (cup && cup.status === 'entries' && t >= K.cupDrawAt(key)) cupDrawTx(tx, cup);
      for (const tr of tx.find('tournaments', (x) => x.status === 'joining' && Date.parse(x.startsAt) <= t)) startTournTx(tx, tr);
      const month = time.lagosMonth(t);
      if (month !== lastMonth) { potmTx(tx, lastMonth, { defer: monthHooks.length > 0 }); for (const fn of monthHooks) fn(tx, lastMonth); lastMonth = month; }
      return out;
    });
    for (const id of res.finals) MS.bootFinal(id);
    for (const k of res.kicks) { ON.bootFixture(k.st); live.broadcast({ t: 'final.live', matchId: k.st.matchId, title: k.title, home: k.names[0], away: k.names[1], kickoffInMs: k.st.kickoffInMs || 5000 }); }
    flushCalls();
    return res;
  }
  let busy = false;
  const timer = setInterval(() => { if (busy) return; busy = true; tick().catch((e) => log.error('[comps]', e)).finally(() => { busy = false; }); }, tickMs);
  timer.unref();

  // ─── views ───
  function fixtureView(tx, f, club) {
    const sides = [sideOf(tx, f, 0), sideOf(tx, f, 1)];
    const me = club ? sideIndex(tx, f, club.id) : null;
    return {
      id: f.id, comp: f.comp, round: f.round, name: f.name || null, status: f.status, score: f.score, pens: f.pens || null, how: f.how || null, deadlineAt: f.deadlineAt, kickoffAt: f.kickoffAt || null, startBy: f.startBy || null,
      home: nameOf(tx, sides[0]), away: nameOf(tx, sides[1]), homeClubId: sides[0] && sides[0].clubId || null, awayClubId: sides[1] && sides[1].clubId || null,
      mine: me != null, side: me, vsManager: me != null && !!(sides[1 - me] && sides[1 - me].clubId), waiting: me != null && f.ready && f.ready[1 - me] && now() - Date.parse(f.ready[1 - me]) < READY_MS, matchId: f.matchId || null,
      oppOnline: me != null && sides[1 - me] && sides[1 - me].clubId ? !!live.isOnline((tx.get('clubs', sides[1 - me].clubId) || {}).accountId) : null,
    };
  }
  // a club's colours for the stadium's away end: home kit, else badge, else the AI club's colours
  const kitCols = (c, ai) => { const k = c && c.kits && c.kits.home; if (k && k.c1) return [k.c1, k.c2 || k.c1]; const b = c && c.badge; if (b && b.c1) return [b.c1, b.c2 || b.c1]; return ai && ai.c1 ? [ai.c1, ai.c2 || ai.c1] : null; };
  function leagueView(tx, lg, club) {
    const fixtures = tx.find('fixtures', (f) => f.comp === 'league' && f.compId === lg.id);
    const rows = K.table(lg.slots, fixtures);
    const D = K.DIVISIONS[lg.tier];
    return {
      id: lg.id, tier: lg.tier, n: lg.n, name: D.name, sub: D.sub, prizes: D.prizes, boot: D.boot,
      table: rows.map((r, i) => {
        const slot = lg.slots[r.slot]; const c = slot.clubId && tx.get('clubs', slot.clubId);
        return { pos: i + 1, club: c ? c.name : slot.ai.name, clubId: slot.clubId || null, you: !!(club && slot.clubId === club.id), ai: !slot.clubId, kit: kitCols(c, slot.ai), p: r.p, w: r.w, d: r.d, l: r.l, gf: r.gf, ga: r.ga, gd: r.gd, pts: r.pts, form: r.form, zone: K.movement(lg.tier, i) < lg.tier ? 'up' : K.movement(lg.tier, i) > lg.tier ? 'down' : '' };
      }),
      fixtures: fixtures.sort((a, b) => a.round - b.round).map((f) => fixtureView(tx, f, club)),
      scorers: tx.find('statLines', (x) => x.scope === `league:${lg.season}` && x.leagueId === lg.id && x.goals > 0).sort((a, b) => b.goals - a.goals).slice(0, 5).map((x) => ({ name: x.name, club: (tx.get('clubs', x.clubId) || {}).name || '', goals: x.goals })),
    };
  }
  const overview = (account, q = {}) => act(account, null, (tx, club) => {
    const lg = myLeagueTx(tx, club);
    const key = seasonNow();
    const md = K.matchdayOf(now());
    let view = lg;
    if (q.tier) view = tx.findOne('leagues', (l) => l.season === key && l.tier === Number(q.tier) && l.n === Number(q.n || 1)) || lg;
    const lv = view ? leagueView(tx, view, club) : null;
    const today = lv ? lv.fixtures.filter((f) => f.round === md) : [];
    const preds = new Map(tx.find('predictions', (p) => p.clubId === club.id && p.season === key).map((p) => [p.fixtureId, p]));
    const me = lv && lv.table.find((r) => r.you);
    const top = lv && lv.table[0];
    return {
      season: K.seasonNumber(key), matchday: md, matchdays: K.MATCHDAYS, endsAt: iso(K.seasonEnd(key)),
      league: lv, myTier: club.tier || 4, leagues: K.TIERS.map((t) => ({ tier: t, name: K.DIVISIONS[t].name, count: tx.find('leagues', (l) => l.season === key && l.tier === t).length })),
      raceText: me && top ? (me.pos === 1 ? `You lead by ${me.pts - (lv.table[1] || { pts: 0 }).pts} points.` : `${top.club} lead. You're ${top.pts - me.pts} points behind in ${me.pos}${['st', 'nd', 'rd'][me.pos - 1] || 'th'}.`) : null,
      today: today.map((f) => ({ ...f, myPick: preds.get(f.id) ? { result: preds.get(f.id).result, score: preds.get(f.id).score } : null })),
      myGames: tx.find('fixtures', (f) => f.status !== 'done' && f.comp !== 'league' && f.sides.some((s) => s && s.clubId === club.id)).map((f) => fixtureView(tx, f, club)),
      predictPoints: [...preds.values()].reduce((t, p) => t + (p.points || 0), 0),
    };
  });
  const cupView = (account) => act(account, null, (tx, club) => {
    const cup = cupOf(tx);
    const ties = tx.find('fixtures', (f) => f.comp === 'cup' && f.compId === cup.id).sort((a, b) => a.round - b.round || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    const pz = K.cupPrizes(cup.pool);
    const past = tx.find('cups', (c) => c.status === 'done').sort((a, b) => b.season.localeCompare(a.season)).slice(0, 8).map((c) => ({ n: K.seasonNumber(c.season), champion: (tx.get('clubs', c.champion) || {}).name, runnerUp: (tx.get('clubs', c.runnerUp) || {}).name, score: c.final, pens: c.finalPens }));
    return {
      n: K.seasonNumber(cup.season), status: cup.status, entered: cup.entries.includes(club.id), entries: cup.entries.length, entry: K.CUP.ENTRY, pool: cup.pool, prizes: pz, drawAt: iso(K.cupDrawAt(cup.season)), round: cup.round,
      rounds: [...new Set(ties.map((f) => f.round))].map((r) => ({ round: r, name: ties.find((f) => f.round === r).name, ties: ties.filter((f) => f.round === r).map((f) => fixtureView(tx, f, club)) })),
      champion: cup.champion ? (tx.get('clubs', cup.champion) || {}).name : null, past,
    };
  });
  const awards = (account) => act(account, null, (tx, club) => {
    const key = seasonNow(), month = time.lagosMonth(now());
    const lg = myLeagueTx(tx, club);
    const lines = tx.find('statLines', (x) => x.scope === `month:${month}`);
    const votes = new Map();
    for (const v of tx.find('awards', (a) => a.kind === 'potm-vote' && a.month === month)) votes.set(v.playerId, (votes.get(v.playerId) || 0) + 1);
    const potm = lines.map((x) => ({ playerId: x.playerId, name: x.name, club: (tx.get('clubs', x.clubId) || {}).name || '', pts: K.potmPoints(x) + (votes.get(x.playerId) || 0) * K.POTM.VOTE_POINTS, goals: x.goals, apps: x.apps })).sort((a, b) => b.pts - a.pts).slice(0, 10);
    const lv = lg ? leagueView(tx, lg, club) : null;
    const t = lv ? lv.table : [];
    const by = (f) => t.slice().sort(f)[0];
    const myVote = tx.get('awards', `potm-vote:${month}:${club.id}`);
    return {
      month, voteOpen: Number(time.lagosDay(now()).slice(8)) >= K.POTM.VOTE_FROM_DAY, myVote: myVote ? myVote.playerId : null, potm, prize: K.POTM.PRIZE,
      season: lv ? [
        { award: 'Golden Boot', who: lv.scorers[0] ? `${lv.scorers[0].name} (${lv.scorers[0].club})` : '—', v: lv.scorers[0] ? `${lv.scorers[0].goals} goals` : '' },
        { award: 'Best attack', who: (by((a, b) => b.gf - a.gf) || {}).club || '—', v: `${(by((a, b) => b.gf - a.gf) || {}).gf || 0} scored` },
        { award: 'Best defence', who: (by((a, b) => a.ga - b.ga) || {}).club || '—', v: `${(by((a, b) => a.ga - b.ga) || {}).ga || 0} let in` },
      ] : [],
      seasonKey: key,
    };
  });
  const honours = (account) => act(account, null, (tx, club) => ({
    cabinet: tx.find('trophies', (x) => x.clubId === club.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((x) => ({ kind: x.kind, name: x.name, at: x.createdAt })),
    champions: tx.find('leagues', (l) => l.status === 'done' && l.n === 1).sort((a, b) => b.season.localeCompare(a.season)).slice(0, 40).map((l) => ({ season: K.seasonNumber(l.season), tier: l.tier, champion: l.champion && l.champion.clubId ? (tx.get('clubs', l.champion.clubId) || {}).name : (l.champion || {}).ai })),
    cups: tx.find('cups', (c) => c.status === 'done').sort((a, b) => b.season.localeCompare(a.season)).slice(0, 20).map((c) => ({ n: K.seasonNumber(c.season), champion: (tx.get('clubs', c.champion) || {}).name, runnerUp: (tx.get('clubs', c.runnerUp) || {}).name, score: c.final, pens: c.finalPens })),
  }));

  return {
    onWaiting: (fn) => waitHooks.push(fn), openTiesOf, playCards,
    overview, cupView, cupEnter, ready, simulateNow, remind, tournaments, tournCreate, tournJoin, tournLeave, predict, betsView, placeBet, setLimit, vote, awards, honours,
    onFixtureDoneTx: (fn) => doneHooks.push(fn), sideOf, fixtureView,
    tick, stop: () => clearInterval(timer), ensureSeason: () => db.store.transaction((tx) => ensureSeasonTx(tx)), potm: (month) => db.store.transaction((tx) => potmTx(tx, month)), potmTx, potmRaceTx, payPotmTx, onMonth: (fn) => monthHooks.push(fn),
    jobs: [],
  };
}

module.exports = { createCompetitionsService };
