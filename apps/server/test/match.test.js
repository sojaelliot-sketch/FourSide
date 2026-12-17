process.env.STUDY_MS = process.env.STUDY_MS || '2500';   // keep Study quick in tests (live: 12 s budget)
// Group 3: Matches. Run with: npm test -w @volta/server
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb } = require('@volta/db');
const { createApp } = require('../src/app');
const R = require('@volta/match-sim/src/runner');

const quiet = { log() {}, error: (...a) => { if (process.env.SHOWERR) console.error(...a); } };

async function boot() {
  const clock = { t: Date.parse('2026-12-15T12:00:00Z') };
  let seed = 7;
  const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const db = openDb({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'volta-match-')), backupEveryHours: 0 });
  const app = createApp({ db, log: quiet, config: { publicDir: path.resolve(__dirname, '../../web/public'), ownerEmail: 'boss@volta.test', startJobs: false, now: () => clock.t, rng, matchTickMs: 5 } });
  const port = await app.start(0);
  const base = `http://127.0.0.1:${port}`;
  const client = () => {
    let cookie = '';
    const call = async (method, p, body, headers = {}) => {
      const r = await fetch(base + p, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
      const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
      return { status: r.status, body: await r.json().catch(() => null) };
    };
    return { get: (p) => call('GET', p), post: (p, b = {}, h) => call('POST', p, b, h), signup: (n) => call('POST', '/api/signup', { email: `${n}@volta.test`, password: 'kick-off-2026', clubName: `${n} FC` }) };
  };
  const clubOf = (n) => db.store.findOne('clubs', (c) => c.name === `${n} FC`);
  const give = (n, mw) => db.coins.addCoins(clubOf(n).id, mw, 'test');
  return { db, app, clock, client, clubOf, give, close: async () => { await app.stop(); await db.close(); } };
}


const key = () => 'k' + Math.random().toString(36).slice(2, 12);
const missionMW = (s, n) => s.db.store.find('coinLedger', (r) => r.clubId === s.clubOf(n).id && /^mission/.test(r.reason)).reduce((t, r) => t + r.delta, 0);
const settle = async (s, id) => { for (let i = 0; i < 200 && s.db.store.get('matches', id).status === 'live'; i++) await new Promise((r) => setTimeout(r, 10)); };

test('quick match: 10 MW to play, server plays it, rewards, players and record update', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('ada');
  const play = (await a.get('/api/play')).body;
  assert.equal(play.entryFee, 10);
  assert.equal(play.lineupOk, true);
  const before = (await a.get('/api/club')).body;
  const st = await a.post('/api/match/start', { kind: 'quick', difficulty: 'Easy' }, { 'Idempotency-Key': key() });
  assert.equal(st.status, 200, JSON.stringify(st.body));
  assert.equal(st.body.status, 'live');
  assert.equal(st.body.header.players.length, 8);
  assert.equal(s.clubOf('ada').coins, 290);
  assert.match((await a.post('/api/match/start', { kind: 'quick', difficulty: 'Easy' })).body.error, /already have a match/);
  const sk = await a.post('/api/match/control', { id: st.body.matchId, t: 'skip' });
  assert.equal(sk.status, 200, JSON.stringify(sk.body));
  const r = sk.body.result;
  const want = { win: 80, draw: 40, loss: 20 }[r.result] + (r.motm.team === 0 ? 50 : 0);
  assert.equal(r.rewards.total, Math.round(want * 1));
  assert.equal(s.clubOf('ada').coins - missionMW(s, 'ada'), 290 + r.rewards.total);
  const c = s.clubOf('ada');
  assert.equal(c.wins + c.draws + c.losses, 1);
  assert.equal(c.goalsFor, r.score[0]);
  const after = (await a.get('/api/club')).body;
  const starters = [before.lineup.gk, ...before.lineup.outfield];
  for (const id of starters) {
    const p0 = before.players.find((p) => p.id === id), p1 = after.players.find((p) => p.id === id);
    assert.ok(p1.condition < p0.condition, 'starters get tired');
    assert.ok(p1.level > p0.level || p1.xp > p0.xp, 'starters gain XP');
  }
  const list = (await a.get('/api/matches')).body.matches;
  assert.equal(list.length, 1);
  assert.equal(list[0].replay, true);
  const one = (await a.get('/api/matches/one?id=' + st.body.matchId)).body;
  assert.ok(one.log.length > 10, 'full commentary kept');
  assert.equal(one.log.filter((l) => /^GOAL!/.test(l.text)).length, r.score[0] + r.score[1], 'every goal is in the full log');
  assert.ok((await a.get('/api/inbox')).body.items.some((n) => /vs /.test(n.title)));
  await s.close();
});

test('live changes: tactics, half-time talk and sub, then the replay plays the same match', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('ada');
  const st = (await a.post('/api/match/start', { kind: 'quick', difficulty: 'Medium' })).body;
  const id = st.matchId;
  assert.equal((await a.post('/api/match/control', { id, t: 'approach', v: 'attack' })).status, 200);
  assert.equal((await a.post('/api/match/control', { id, t: 'mentality', v: 4 })).status, 200);
  assert.match((await a.post('/api/match/control', { id, t: 'press', v: 9 })).body.error, /0 to 4/);
  assert.match((await a.post('/api/match/control', { id, t: 'talk', v: 'fire' })).body.error, /half-time/);
  assert.match((await a.post('/api/match/control', { id, t: 'shoot', v: 'power' })).body.error, /Unknown/);
  // run the clock to half-time
  const run = s.app.match.runs.get(id);
  await new Promise((r) => setTimeout(r, 50));
  if (!run.htSince) { while (R.advance(run.run, 500) === 'ok'); run.htSince = s.clock.t; }
  { const tr = await a.post('/api/match/control', { id, t: 'talk', v: 'fire' }); assert.equal(tr.status, 200, JSON.stringify(tr.body)); }
  const benchOk = run.run.m.teams[0].bench.length > 0;
  if (benchOk) assert.equal((await a.post('/api/match/control', { id, t: 'sub', out: 3, bench: 0 })).status, 200);
  assert.equal((await a.post('/api/match/control', { id, t: 'resume' })).status, 200);
  assert.equal((await a.post('/api/match/control', { id, t: 'speed', v: 4 })).status, 200);
  const res = (await a.post('/api/match/control', { id, t: 'skip' })).body.result;
  const rp = (await a.get('/api/matches/replay?id=' + id)).body;
  assert.ok(rp.inputs.length >= 4);
  const again = R.finish(R.replay(rp));
  assert.deepEqual(again.m.score, res.score, 'replay gives the same score');
  await s.close();
});

test('division match: once a day; AI rewards shrink after 20 a day', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('ada');
  const d = (await a.post('/api/match/start', { kind: 'division' })).body;
  await a.post('/api/match/control', { id: d.matchId, t: 'skip' });
  assert.match((await a.post('/api/match/start', { kind: 'division' })).body.error, /today/);
  assert.equal((await a.get('/api/play')).body.division.played, true);
  await s.db.store.transaction((tx) => { const c = tx.findOne('clubs', (x) => x.name === 'ada FC'); tx.update('clubs', c.id, { aiPay: { day: '2026-12-15', n: 20 } }); });
  const q = (await a.post('/api/match/start', { kind: 'quick', difficulty: 'Easy' })).body;
  const r = (await a.post('/api/match/control', { id: q.matchId, t: 'skip' })).body.result;
  assert.equal(r.rewards.factor, 0.4);
  assert.ok(r.rewards.note);
  await s.close();
});

test('injured or suspended starters: the best fit takes their place for the match', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('ada');
  const v = (await a.get('/api/club')).body;
  const banned = v.lineup.outfield[0];
  await s.db.store.transaction((tx) => tx.update('players', banned, { suspended: 1 }));
  const r = await a.post('/api/match/start', { kind: 'quick', difficulty: 'Easy' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.swaps.length, 1);
  assert.equal(r.body.swaps[0].why, 'suspended');
  assert.ok(!r.body.header.players.some((p) => p.id === banned));
  await a.post('/api/match/control', { id: r.body.matchId, t: 'skip' });
  assert.equal(s.db.store.get('players', banned).suspended, 0, 'sitting it out serves the ban');
  // a banned keeper with no other keeper plays anyway, and that match serves his ban (no club gets stuck)
  const gk = v.lineup.gk;
  await s.db.store.transaction((tx) => tx.update('players', gk, { suspended: 1 }));
  const w = await a.post('/api/match/start', { kind: 'quick', difficulty: 'Easy' });
  assert.equal(w.status, 200, JSON.stringify(w.body));
  assert.ok(w.body.swaps.some((x) => x.why === 'ban_waived'));
  await a.post('/api/match/control', { id: w.body.matchId, t: 'skip' });
  assert.equal(s.db.store.get('players', gk).suspended, 0, 'playing with a waived ban serves it');
  // the lineup can be saved with him in it while nobody can cover
  // (a red card in the matches above could ban someone else: clear those so only the keeper's ban counts)
  await s.db.store.transaction((tx) => { for (const p of tx.find('players', (x) => (x.suspended || x.injuredUntil) && x.id !== gk)) tx.update('players', p.id, { suspended: 0, injuredUntil: null }); tx.update('players', gk, { suspended: 1 }); });
  const lu = await a.post('/api/club/lineup', { lineup: (await a.get('/api/club')).body.lineup }); assert.equal(lu.status, 200, JSON.stringify(lu.body));
  await s.db.store.transaction((tx) => tx.update('players', gk, { suspended: 0 }));
  // injured with nobody left to cover: the match won't start (and nothing is charged)
  const coins = s.clubOf('ada').coins;
  const later = new Date(Date.now() + 86400_000).toISOString();
  await s.db.store.transaction((tx) => { for (const p of tx.find('players', (x) => x.role !== 'goalkeeper')) tx.update('players', p.id, { injuredUntil: later }); });
  assert.match((await a.post('/api/match/start', { kind: 'quick', difficulty: 'Easy' })).body.error, /nobody fit/);
  assert.equal(s.clubOf('ada').coins, coins);
  await s.close();
});

test('a match cut off by a restart is finished from its saved inputs', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('ada');
  const st = (await a.post('/api/match/start', { kind: 'quick', difficulty: 'Easy' })).body;
  await a.post('/api/match/control', { id: st.matchId, t: 'approach', v: 'bus' });
  s.app.match.stop(); s.app.match.runs.clear();          // the server "dies"
  assert.equal(s.db.store.get('matches', st.matchId).status, 'live');
  assert.equal(await s.app.match.recover(), 1);
  const m = s.db.store.get('matches', st.matchId);
  assert.equal(m.status, 'done');
  assert.ok(Number.isInteger(m.score[0]));
  await s.close();
});

test('Study opponent: free preview, daily limit, scout report gives one more, apply costs 150', async () => {
  const s = await boot();
  const a = s.client(); await a.signup('ada');
  const pv = (await a.get('/api/study/preview')).body;
  assert.ok(pv.opponent && pv.formation && pv.chances);
  const rep = await a.post('/api/study', {});
  assert.equal(rep.status, 200, JSON.stringify(rep.body));
  assert.ok(rep.body.advice.length >= 1);
  assert.ok(rep.body.before.win >= 0 && rep.body.after.win >= 0);
  assert.ok(rep.body.keep ? rep.body.after.win === rep.body.before.win : rep.body.after.win >= rep.body.before.win, 'Study never suggests a plan that does worse');
  assert.ok(rep.body.confidence && rep.body.confidence.pct >= 1 && rep.body.confidence.pct <= 99, JSON.stringify(rep.body.confidence));
  if (rep.body.buy) {   // the best plan needs a tactic you don't own: applying it is refused until you buy it
    const no = await a.post('/api/study/apply', { reportId: rep.body.id, slot: 'B' });
    assert.equal(no.status, 400); assert.equal(no.body.code, 'needs_buy');
  }
  const again = (await a.post('/api/study', {})).body;
  assert.equal(again.id, rep.body.id, 'same opponent today is free');
  const c = s.clubOf('ada');
  await s.db.store.transaction((tx) => { for (const t of ['x', 'y', 'z']) tx.insert('studyReports', 'f' + t, { clubId: c.id, day: '2026-12-15', target: t, pending: false, report: {} }); tx.remove('studyReports', rep.body.id); });
  assert.match((await a.post('/api/study', {})).body.error, /Buy more Studies/);
  await s.db.store.transaction((tx) => tx.update('clubs', c.id, { inventory: { ...tx.get('clubs', c.id).inventory, scoutReports: 1 } }));
  const r2 = await a.post('/api/study', {});
  assert.equal(r2.status, 200);
  assert.equal(s.clubOf('ada').inventory.scoutReports, 0);

  const ap = await a.post('/api/study/apply', { reportId: r2.body.id, slot: 'B' });
  assert.equal(ap.status, 200, JSON.stringify(ap.body));
  assert.equal(ap.body.cost, 150);
  // only the apply is charged (a background league tick may pay a match reward meanwhile)
  assert.deepEqual(s.db.store.find('coinLedger', (r) => r.clubId === s.clubOf('ada').id && r.reason === 'study_apply').map((r) => r.delta), [-150]);
  assert.equal(s.clubOf('ada').squads.list[0].activePlan, 'B');
  await s.close();
});

test('advanced instructions and man marking reach the engine', async () => {
  const s = await boot();
  try {
    const a = s.client(); await a.signup('Marker'); await s.give('Marker', 500);
    const base = { formation: '1-1-1', approach: 'balanced', style: 'press', sliders: { mentality: 2, press: 2, tempo: 2, width: 2, line: 2, passing: 2 } };
    let r = await a.post('/api/club/plan', { slot: 'A', plan: { ...base, instr: ['shootSight', 'stayWide', 'getStuckIn'] } });
    assert.equal(r.status, 400, 'free plan allows 2');
    r = await a.post('/api/club/plan', { slot: 'A', plan: { ...base, instr: ['shootSight', 'workBox'] } });
    assert.equal(r.status, 400, 'clashing instructions');
    r = await a.post('/api/club/plan', { slot: 'A', plan: { ...base, instr: ['shootSight', 'stayWide'], title: 'Wing storm' } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const op = await a.post('/api/match/opponent', { kind: 'quick', difficulty: 'Easy' });
    assert.equal(op.status, 200, JSON.stringify(op.body));
    assert.equal(op.body.players.length, 4);
    const st = await a.post('/api/match/start', { kind: 'quick', difficulty: 'Easy', plan: 'A', marks: { 1: 2, 2: 2, 3: 9 } }, { 'Idempotency-Key': key() });
    assert.equal(st.status, 200, JSON.stringify(st.body));
    const rp = s.db.store.findOne('replays', (x) => x.matchId === st.body.matchId);
    assert.equal(rp.cfg.away.name, op.body.name, 'same opponent as the marking screen');
    assert.deepEqual(rp.cfg.home.marks, { 1: 2 });
    assert.deepEqual(rp.cfg.home.instr, ['shootSight', 'stayWide']);
    assert.equal(rp.cfg.home.formName, 'Wing storm');
    const run = R.start(rp.cfg, rp.seed);
    assert.deepEqual(run.m.teams[0].tc.instr, ['shootSight', 'stayWide']);
  } finally { await s.close(); }
});

test('play modes: Daily Comeback starts behind, Gauntlet pots and cash-out, Draft Clash picks in turn', async () => {
  const s = await boot();
  const mk = async (n) => { const c = s.client(); await c.signup(n); await c.get('/api/club'); return c; };
  const a = await mk('ada'); await mk('bola'); await mk('cara');
  await s.give('ada', 2000);
  const md = async () => (await a.get('/api/modes')).body;
  let v = await md();
  assert.ok(v.comeback.startMin >= 58 && v.comeback.score[1] > v.comeback.score[0]);
  // the comeback: the engine starts at the scenario's minute and score
  let r = await a.post('/api/match/start', { kind: 'comeback' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const rp = s.db.store.findOne('replays', (x) => x.matchId === r.body.matchId);
  assert.equal(rp.cfg.startMin, v.comeback.startMin);
  assert.deepEqual(rp.cfg.startScore, v.comeback.score);
  await a.post('/api/match/control', { id: r.body.matchId, t: 'skip' });
  const m1 = s.db.store.get('matches', r.body.matchId);
  assert.equal(m1.status, 'done');
  assert.ok(m1.score[1] >= v.comeback.score[1], 'their goals before the start count');
  assert.equal((await a.post('/api/match/start', { kind: 'comeback' })).status, 400, 'one a day');
  // the gauntlet
  assert.equal((await a.post('/api/match/start', { kind: 'gauntlet' })).status, 400, 'enter first');
  const c0 = s.clubOf('ada').coins;
  assert.equal((await a.post('/api/modes/gauntlet/enter')).status, 200);
  assert.equal(s.clubOf('ada').coins, c0 - 50);
  r = await a.post('/api/match/start', { kind: 'gauntlet' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  await a.post('/api/match/control', { id: r.body.matchId, t: 'skip' });
  const g = (await md()).gauntlet;
  const m2 = s.db.store.get('matches', r.body.matchId);
  if (m2.score[0] > m2.score[1]) {
    assert.equal(g.status, 'ready'); assert.equal(g.round, 2); assert.equal(g.pot, 120);
    const before = s.clubOf('ada').coins;
    assert.equal((await a.post('/api/modes/gauntlet/cashout')).body.won, 120);
    assert.equal(s.clubOf('ada').coins, before + 120);
  } else assert.equal(g.status, 'idle', 'a draw or loss ends the run');
  // the draft
  assert.equal((await a.post('/api/modes/draft/new')).status, 200);
  for (let i = 0; i < 4; i++) {
    const d = (await md()).draft.cur;
    if (d.status === 'ready') break;
    const p = d.pool.find((x) => x.canPick && (d.you.some((y) => y.gk) || i < 3 ? !x.gk : x.gk)) || d.pool.find((x) => x.canPick);
    assert.ok(p, 'something to pick');
    const pr = await a.post('/api/modes/draft/pick', { playerId: p.id });
    assert.equal(pr.status, 200, JSON.stringify(pr.body));
  }
  const d = (await md()).draft.cur;
  assert.equal(d.status, 'ready');
  assert.equal(d.you.length, 4); assert.equal(d.ai.length, 4);
  assert.equal(d.you.filter((x) => x.gk).length, 1); assert.equal(d.ai.filter((x) => x.gk).length, 1);
  const car0 = JSON.stringify(s.db.store.find('careers').map((x) => [x.id, x.apps]));
  r = await a.post('/api/match/start', { kind: 'draft' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const rp3 = s.db.store.findOne('replays', (x) => x.matchId === r.body.matchId);
  assert.deepEqual(rp3.cfg.home.players.map((p) => p.id).sort(), d.you.map((x) => x.id).sort());
  await a.post('/api/match/control', { id: r.body.matchId, t: 'skip' });
  assert.equal((await md()).draft.cur, null);
  assert.equal(JSON.stringify(s.db.store.find('careers').map((x) => [x.id, x.apps])), car0, 'a draft match doesn\'t touch anyone\'s Hall of Fame');
  await s.close();
});

test('owner AI difficulty dial eases AI sides (phase 10)', async () => {
  const s = await boot();
  try {
    const a = s.client(); await a.signup('Dialler'); await s.give('Dialler', 500);
    await s.db.store.transaction((tx) => tx.insert('gameSettings', 'aiDial', { dial: 0.5, at: new Date().toISOString() }));
    const r = await a.post('/api/match/start', { kind: 'quick', difficulty: 'Medium' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const rep = s.db.store.find('replays', () => true).pop();
    assert.equal(rep.cfg.away.aiDial, 0.5);
  } finally { await s.close(); }
});

test('chants: only chants the manager starts come off the stock; a new match never refills it', async () => {
  const s = await boot();
  const a = s.client();
  await a.signup('Sing');
  await s.db.store.transaction((tx) => tx.update('clubs', s.clubOf('Sing').id, { chants: 3 }));
  const st = (await a.post('/api/match/start', { kind: 'quick', difficulty: 'Easy' })).body;
  let ok = false;
  for (let i = 0; i < 40 && !ok; i++) { const r = await a.post('/api/match/control', { id: st.matchId, t: 'chant' }); ok = r.status === 200; if (!ok) await new Promise((res) => setTimeout(res, 20)); }
  assert.ok(ok, 'the chant was accepted');
  await a.post('/api/match/control', { id: st.matchId, t: 'skip' });
  await settle(s, st.matchId);
  assert.equal(s.clubOf('Sing').chants, 2);
  assert.equal((await a.get('/api/club')).body.chantsLeft, 2);
  // a match the manager skips straight away spends nothing, even if the crowd sings on its own
  const st2 = (await a.post('/api/match/start', { kind: 'quick', difficulty: 'Easy' })).body;
  await a.post('/api/match/control', { id: st2.matchId, t: 'skip' });
  await settle(s, st2.matchId);
  assert.equal(s.clubOf('Sing').chants, 2);
  await s.close();
});
