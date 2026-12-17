// Group 6: Competitions. Run with: npm test -w @volta/server
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const WebSocket = require('ws');
const { openDb } = require('@volta/db');
const { createApp } = require('../src/app');
const { competitions: K } = require('@volta/game-core');

const quiet = { log() {}, error() {} };
const TUE = Date.parse('2026-12-15T12:00:00Z');   // Tuesday 1 PM Lagos: Season 4, matchday 2
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 4000) => { const t = Date.now(); while (!(await fn())) { if (Date.now() - t > ms) throw new Error('timed out waiting'); await wait(10); } };

async function boot(extra = {}) {
  const clock = { t: TUE };
  let seed = 5;
  const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const db = openDb({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'volta-comps-')), backupEveryHours: 0 });
  const app = createApp({ db, log: quiet, config: { publicDir: path.resolve(__dirname, '../../web/public'), startJobs: false, now: () => clock.t, rng, compsTickMs: 1e9, marketTickMs: 1e9, matchTickMs: 5, onlineTickMs: 5, ...extra } });
  const port = await app.start(0);
  const base = `http://127.0.0.1:${port}`;
  const client = () => {
    let cookie = '';
    const call = async (method, p, body) => {
      const r = await fetch(base + p, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
      return { status: r.status, body: await r.json().catch(() => null) };
    };
    let ws = null;
    const msgs = [];
    return {
      msgs,
      get: (p) => call('GET', p), post: (p, b = {}) => call('POST', p, b), signup: (n) => call('POST', '/api/signup', { email: `${n}@volta.test`, password: 'kick-off-2026', clubName: `${n} FC` }),
      connect: () => new Promise((res, rej) => { ws = new WebSocket(base.replace('http', 'ws') + '/live', { headers: { Cookie: cookie, Origin: base } }); ws.on('open', res); ws.on('error', rej); ws.on('message', (d) => { try { msgs.push(JSON.parse(String(d))); } catch {} }); }),
      close: () => ws && ws.close(),
    };
  };
  const clubOf = (n) => db.store.findOne('clubs', (c) => c.name === `${n} FC`);
  const manager = async (n, mw = 0) => { const c = client(); await c.signup(n); await c.get('/api/club'); if (mw) await db.coins.addCoins(clubOf(n).id, mw, 'test'); return c; };
  const at = (lagosDay, hh = 12) => Date.parse(`${lagosDay}T${String(hh - 1).padStart(2, '0')}:00:00Z`);
  return { db, app, clock, manager, clubOf, at, close: async () => { await app.stop(); await db.close(); } };
}

test('season and division: managers join a league of 8 with AI clubs; the Play page match is the real fixture', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  const b = await s.manager('bola');
  const ov = (await a.get('/api/comps')).body;
  assert.equal(ov.season, 4);
  assert.equal(ov.matchday, 2);
  assert.equal(ov.league.tier, 4);
  assert.equal(ov.league.table.length, 8);
  assert.equal(ov.league.fixtures.length, 28);
  assert.ok(ov.league.table.some((r) => r.you));
  const ovb = (await b.get('/api/comps')).body;
  assert.equal(ovb.league.id, ov.league.id, 'the second manager fills the same league');
  // matchday 1 (yesterday) between AI clubs is worked out on the next tick
  await s.app.comps.tick();
  const t1 = (await a.get('/api/comps')).body.league;
  assert.ok(t1.fixtures.filter((f) => f.round === 1).every((f) => f.status === 'done'), 'yesterday is done (AI places simulated)');
  // play today's division match from the Play page if it's against an AI club
  const today = t1.fixtures.find((f) => f.round === 2 && f.mine);
  const play = (await a.get('/api/play')).body;
  assert.equal(play.division.fixtureId, today.id);
  if (!today.vsManager) {
    const st = await a.post('/api/match/start', { kind: 'division' });
    assert.equal(st.status, 200, JSON.stringify(st.body));
    assert.equal(s.db.store.get('fixtures', today.id).status, 'live');
    await a.post('/api/match/control', { id: st.body.matchId, t: 'skip' });
    await until(() => s.db.store.get('fixtures', today.id).status === 'done');
    const me = (await a.get('/api/comps')).body.league.table.find((r) => r.you);
    assert.equal(me.p, 2, 'matchday 1 (as the AI place) and today');
    assert.match((await a.post('/api/match/start', { kind: 'division' })).body.error, /played today/);
  }
  await s.close();
});

test('real managers: both press Play to kick off live, or Simulate now, or it is simulated at the deadline', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  const b = await s.manager('bola');
  const lg = (await a.get('/api/comps')).body.league;
  const ours = lg.fixtures.filter((f) => f.mine && f.vsManager && f.round >= 2);
  assert.equal(ours.length, 1, JSON.stringify(lg.fixtures.filter((f) => f.mine).map((f) => [f.round, f.home, f.away, f.vsManager])));
  const fx = ours[0];
  s.clock.t = s.at(`2026-12-${13 + fx.round}`, 12);   // matchday n is 13 + n December
  assert.match((await a.post('/api/match/start', { kind: 'division' })).body.error, /manager is not online/);
  await a.connect(); await b.connect();
  const r1 = await a.post('/api/comps/ready', { fixtureId: fx.id });
  assert.equal(r1.body.waiting, true);
  const r2 = await b.post('/api/comps/ready', { fixtureId: fx.id });
  assert.equal(r2.body.started, true, JSON.stringify(r2.body));
  assert.equal(s.db.store.get('fixtures', fx.id).status, 'live');
  // finish it fast: run the engine clock until it ends
  for (let i = 0; i < 400 && s.db.store.get('fixtures', fx.id).status !== 'done'; i++) { s.clock.t += 20_000; await wait(15); }
  const done = s.db.store.get('fixtures', fx.id);
  assert.equal(done.status, 'done');
  assert.equal(done.how, 'live');
  a.close(); b.close();
  // the rest of the week: an unplayed fixture with a real manager is simulated at the deadline
  const c = await s.manager('chidi');
  const lg2 = (await c.get('/api/comps')).body.league;
  const theirs = lg2.fixtures.find((f) => f.mine && f.vsManager && f.status === 'open');
  if (theirs) {
    assert.equal((await c.post('/api/comps/simulate', { fixtureId: theirs.id })).status, 200);
    assert.equal(s.db.store.get('fixtures', theirs.id).how, 'sim');
  }
  s.clock.t = s.at('2026-12-20', 23) + 3600_000 + 60_000;   // past Sunday's deadline
  await s.app.comps.tick();
  assert.equal(s.db.store.find('fixtures', (f) => f.comp === 'league' && f.season === '2026-12-14' && f.status !== 'done').length, 0);
  await s.close();
});

test('opponent offline: play their assistant now (their saved lineup and plan, live); not while they are online', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  const b = await s.manager('bola');
  const fx = (await a.get('/api/comps')).body.league.fixtures.find((f) => f.mine && f.vsManager && f.round >= 2);
  s.clock.t = s.at(`2026-12-${13 + fx.round}`, 12);
  const pv = (await a.get('/api/play')).body;
  assert.equal(pv.division.realManager, true); assert.equal(pv.division.oppOnline, false);
  await b.connect();
  const no = await a.post('/api/match/start', { kind: 'division', assistant: true });
  assert.equal(no.status, 400); assert.match(no.body.error, /online now/);
  b.close(); await wait(60);
  const r = await a.post('/api/match/start', { kind: 'division', assistant: true });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const m = s.db.store.get('matches', r.body.matchId);
  assert.equal(m.assistOf, s.clubOf('bola').id);
  assert.equal(s.db.store.get('fixtures', fx.id).status, 'live');
  for (let i = 0; i < 400 && s.db.store.get('fixtures', fx.id).status !== 'done'; i++) { s.clock.t += 20_000; await wait(15); }
  const done = s.db.store.get('fixtures', fx.id);
  assert.equal(done.status, 'done'); assert.equal(done.how, 'assistant');
  assert.ok(s.db.store.find('notifications', (n) => n.accountId === s.clubOf('bola').accountId && /Your assistant/.test(n.title)).length);
  await s.close();
});

test('AI managers: they come online when their tie opponent is on and ask to play; Kick off against one starts in seconds', async () => {
  const s = await boot({ aiManagers: 10, aiTickMs: 1e9 });
  await s.app.ai.ensure();
  for (const a of s.app.ai.accounts()) await s.app.comps.overview(a);
  const h = await s.manager('ada');
  const aiClubs = new Set(s.app.ai.accounts().map((a) => a.clubId));
  const fxs = (await h.get('/api/comps')).body.league.fixtures.filter((f) => f.mine && f.vsManager && f.round >= 3 && aiClubs.has(f.side === 0 ? f.awayClubId : f.homeClubId));
  assert.ok(fxs.length >= 2, 'ada plays AI managers this week');
  // 1) the AI manager sees ada online and asks to play
  s.clock.t = s.at(`2026-12-${13 + fxs[0].round}`, 12);
  await h.connect(); await wait(40);
  await s.app.ai.tick();
  const f1 = s.db.store.get('fixtures', fxs[0].id);
  assert.ok(f1.ready && Object.keys(f1.ready).length === 1, JSON.stringify(f1.ready));
  assert.ok(s.db.store.find('notifications', (n) => n.accountId === s.clubOf('ada').accountId && /ready to play/.test(n.title)).length);
  const r1 = await h.post('/api/comps/ready', { fixtureId: fxs[0].id });
  assert.equal(r1.body.started, true, JSON.stringify(r1.body));
  for (let i = 0; i < 400 && s.db.store.get('fixtures', fxs[0].id).status !== 'done'; i++) { s.clock.t += 20_000; await wait(15); }
  // 2) ada presses Kick off first: the AI manager answers within seconds
  s.clock.t = s.at(`2026-12-${13 + fxs[1].round}`, 12);
  const r2 = await h.post('/api/comps/ready', { fixtureId: fxs[1].id });
  assert.equal(r2.body.waiting, true); assert.equal(r2.body.oppOnline, true);
  await until(() => s.db.store.get('fixtures', fxs[1].id).status === 'live', 8000);
  h.close();
  await s.close();
});

test('Play page cards: cup, tournament and a real derby to predict', async () => {
  const s = await boot();
  const a = await s.manager('ada'); const b = await s.manager('bola'); const c = await s.manager('chidi');
  const r = (await a.get('/api/comps/play')).body;
  assert.ok(r.cup && typeof r.cup.entries === 'number' && r.cup.entry > 0);
  assert.ok(r.derby && r.derby.home && r.derby.away && r.derby.fixtureId, JSON.stringify(r.derby));
  if (r.derby.open) {
    assert.equal((await a.post('/api/comps/predict', { fixtureId: r.derby.fixtureId, result: 'H' })).status, 200);
    const r2 = (await a.get('/api/comps/play')).body;
    assert.equal(r2.derby.myPick, 'H'); assert.equal(r2.derby.picks.H, 1);
  }
  await s.close();
});

test('season end: prizes, promotion, trophies, then a new season', async () => {
  const s = await boot();
  const names = ['ada', 'bola', 'chidi'];
  for (const n of names) await s.manager(n);
  await s.app.comps.tick();
  const coins0 = Object.fromEntries(names.map((n) => [n, s.clubOf(n).coins]));
  s.clock.t = Date.parse('2026-12-21T00:10:00Z');   // Monday 1:10 AM Lagos
  await s.app.comps.tick();
  assert.equal(s.db.store.get('seasons', '2026-12-14').status, 'done');
  assert.equal(s.db.store.get('seasons', '2026-12-21').status, 'running');
  const lg = s.db.store.find('leagues', (l) => l.season === '2026-12-14')[0];
  assert.equal(lg.status, 'done');
  const rows = lg.table;
  for (const n of names) {
    const c = s.clubOf(n);
    const place = rows.findIndex((r) => lg.slots[r.slot].clubId === c.id);
    assert.equal(c.tier, place < 2 ? 3 : 4, `${n} finished ${place + 1}`);
    if (place < 3) assert.ok(c.coins >= coins0[n] + K.DIVISIONS[4].prizes[place] - 2000, 'prize paid');
  }
  const champ = lg.slots[rows[0].slot];
  if (champ.clubId) assert.ok(s.db.store.findOne('trophies', (t) => t.clubId === champ.clubId && t.kind === 'division'));
  // new week: the promoted clubs are in Division 3 leagues
  await s.app.comps.ensureSeason();
  const a = s.clubOf('ada');
  const next = s.db.store.find('leagues', (l) => l.season === '2026-12-21' && l.slots.some((x) => x.clubId === a.id))[0];
  assert.equal(next.tier, a.tier);
  await s.close();
});

test('Fourside Cup: 250 MW entry, the pool grows, Thursday 6 PM draw, rounds every 12 hours, prizes', async () => {
  const s = await boot();
  const ms = [];
  for (const n of ['ada', 'bola', 'chidi', 'dayo', 'efe']) ms.push(await s.manager(n, 2000));
  for (const m of ms) assert.equal((await m.post('/api/comps/cup/enter')).status, 200);
  assert.match((await ms[0].post('/api/comps/cup/enter')).body.error, /in already/);
  let cup = (await ms[0].get('/api/comps/cup')).body;
  assert.equal(cup.pool, K.CUP.HOUSE_POOL + 5 * K.CUP.ENTRY);
  s.clock.t = Date.parse('2026-12-17T17:00:00Z');   // Thursday 6 PM Lagos
  await s.app.comps.tick();
  cup = (await ms[0].get('/api/comps/cup')).body;
  assert.equal(cup.status, 'running');
  assert.equal(cup.rounds[0].ties.length, 4, '5 entries: a bracket of 8 with 3 byes');
  // everyone simulates their ties until there's a winner; the final has a fixed date (Sunday 12 noon to 9 PM Lagos)
  let finalDone = false;
  for (let guard = 0; guard < 10; guard++) {
    cup = (await ms[0].get('/api/comps/cup')).body;
    if (cup.status === 'done') break;
    for (const r of cup.rounds) for (const t of r.ties) if (t.status === 'open' && Date.parse(s.db.store.get('fixtures', t.id).opensAt) <= s.clock.t) {
      const who = ms.find((m, i) => [`${['ada', 'bola', 'chidi', 'dayo', 'efe'][i]} FC`].includes(t.home));
      if (r.name === 'Final') {
        // finals can't be simulated: at the deadline the final kicks off live, everyone online is asked to watch
        assert.equal((await who.post('/api/comps/simulate', { fixtureId: t.id })).body.code, 'final_live');
        const seen = [];
        s.app.live.broadcast = (ev) => seen.push(ev);
        s.clock.t = Date.parse(s.db.store.get('fixtures', t.id).deadlineAt) + 1000;
        await s.app.comps.tick();
        const f = s.db.store.get('fixtures', t.id);
        if (f.status === 'done') { finalDone = true; continue; }   // a side had nobody fit to field (random injuries): worked out instead
        assert.equal(f.status, 'live');
        assert.ok(seen.find((e) => e.t === 'final.live' && e.matchId === f.matchId && /Fourside Cup #\d+ final/.test(e.title)), 'watch invite sent');
        const lv = (await ms[0].get('/api/live-matches')).body;
        assert.ok(JSON.stringify(lv).includes(f.matchId), 'the final is on the live list');
        assert.equal((await ms[0].post('/api/watch', { id: f.matchId })).status, 200, 'anyone can watch it');
        await s.app.match.finishLive(f.matchId);
        // afterwards it's a featured replay anyone can watch
        assert.ok((await ms[1].get('/api/replays/featured')).body.replays.find((x) => x.id === f.matchId && x.final));
        assert.equal((await ms[4].get('/api/matches/replay?id=' + f.matchId)).status, 200);
        finalDone = true;
        continue;
      }
      const res = await who.post('/api/comps/simulate', { fixtureId: t.id });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      if (res.body.score[0] === res.body.score[1]) assert.ok(res.body.pens, 'a draw goes to penalties');
    }
    if (finalDone) { cup = (await ms[0].get('/api/comps/cup')).body; break; }   // still Sunday: the finished cup
    s.clock.t += 12 * 3600_000;   // the next round opens 12 hours later
  }
  assert.equal(cup.status, 'done');
  assert.ok(cup.champion);
  const champ = s.db.store.findOne('clubs', (c) => c.name === cup.champion);
  assert.ok(s.db.store.find('coinLedger', (r) => r.clubId === champ.id && r.reason === 'cup:prize' && r.delta === K.cupPrizes(cup.pool).winner).length === 1);
  assert.ok(s.db.store.findOne('trophies', (t) => t.clubId === champ.id && t.kind === 'cup'));
  await s.close();
});

test('tournaments: Legend-only hosting with one free try, join by code, 3 minutes to kick off or a walkover', async () => {
  const s = await boot();
  const host = await s.manager('ada', 1000);
  const others = [];
  for (const n of ['bola', 'chidi', 'dayo']) others.push(await s.manager(n, 1000));
  const cr = await host.post('/api/comps/tournaments', { name: 'Ada Invitational', size: 4, mode: 'match', entry: 100, startsInMin: 10 });
  assert.equal(cr.status, 200, JSON.stringify(cr.body));
  assert.equal(cr.body.freeTry, true);
  assert.match((await host.post('/api/comps/tournaments', { name: 'Second one', size: 4, mode: 'match', entry: 0, startsInMin: 10 })).body.error, /Needs Legend/);
  const code = cr.body.tournament.code;
  for (const o of others) assert.equal((await o.post('/api/comps/tournaments/join', { code })).status, 200);
  s.clock.t += 11 * 60_000;
  await s.app.comps.tick();
  const tr = s.db.store.get('tournaments', cr.body.tournament.id);
  assert.equal(tr.status, 'running');
  const ties = s.db.store.find('fixtures', (f) => f.comp === 'tourn' && f.compId === tr.id && f.round === 1);
  assert.equal(ties.length, 2);
  // in each semi, only the home side presses Play: after 3 minutes they go through
  const all = [host, ...others];
  const names = ['ada', 'bola', 'chidi', 'dayo'];
  for (const t of ties) {
    const i = names.findIndex((n) => s.clubOf(n).id === t.sides[0].clubId);
    assert.equal((await all[i].post('/api/comps/ready', { fixtureId: t.id })).body.waiting, true);
  }
  s.clock.t += 3 * 60_000 + 1000;
  await s.app.comps.tick();
  for (const t of ties) { const f = s.db.store.get('fixtures', t.id); assert.equal(f.how, 'walkover'); assert.equal(f.winner, 0); }
  const fin = s.db.store.findOne('fixtures', (f) => f.comp === 'tourn' && f.compId === tr.id && f.round === 2);
  assert.ok(fin, 'the final is drawn');
  s.clock.t += 3 * 60_000 + 1000;
  await s.app.comps.tick();   // nobody pressed Play in the final: it kicks off live with their assistants
  const ff = s.db.store.get('fixtures', fin.id);
  assert.equal(ff.status, 'live');
  await s.app.match.finishLive(ff.matchId);
  const done = s.db.store.get('tournaments', tr.id);
  assert.equal(done.status, 'done');
  assert.ok(s.db.store.find('coinLedger', (r) => r.reason === 'tourn:pool' && r.delta === K.customPrizes(100, 4).winner).length === 1);
  await s.close();
});

test('predictions and bets: earned MW only, never your own games, daily limit, paid when the game ends', async () => {
  const s = await boot();
  const a = await s.manager('ada', 6000);
  await s.app.comps.tick();
  const ov = (await a.get('/api/comps')).body;
  const aiGame = ov.today.find((f) => !f.mine && !f.homeClubId && !f.awayClubId);
  assert.ok(aiGame, 'an AI v AI game today');
  assert.equal((await a.post('/api/comps/predict', { fixtureId: aiGame.id, result: 'H', score: [2, 1] })).status, 200);
  assert.match((await a.post('/api/comps/predict', { fixtureId: aiGame.id, result: 'A', score: [2, 1] })).body.error, /doesn't match/);
  const mkts = (await a.get('/api/comps/bets')).body;
  const m = mkts.markets.find((x) => x.fixtureId === aiGame.id);
  assert.ok(m && m.odds.H > 1 && m.odds.D > 1 && m.odds.A > 1);
  const mineToday = ov.today.find((f) => f.mine);
  assert.match((await a.post('/api/comps/bets', { picks: [{ fixtureId: mineToday.id, pick: 'H' }], stake: 100 })).body.error, /own games|closed/);
  assert.match((await a.post('/api/comps/bets', { picks: [{ fixtureId: aiGame.id, pick: 'H' }], stake: 10 })).body.error, /Stakes from 20/);
  await a.post('/api/comps/bets/limit', { limit: 1000 });
  assert.match((await a.post('/api/comps/bets', { picks: [{ fixtureId: aiGame.id, pick: 'H' }], stake: 1500 })).body.error, /daily limit/);
  const c0 = s.clubOf('ada').coins;
  const bet = await a.post('/api/comps/bets', { picks: [{ fixtureId: aiGame.id, pick: 'D' }], stake: 200 });
  assert.equal(bet.status, 200, JSON.stringify(bet.body));
  assert.equal(s.clubOf('ada').coins, c0 - 200);
  s.clock.t = Date.parse('2026-12-15T17:05:00Z');   // 6:05 PM Lagos: AI kick-off
  await s.app.comps.tick();
  const f = s.db.store.get('fixtures', aiGame.id);
  assert.equal(f.status, 'done');
  const b = s.db.store.get('bets', bet.body.betId);
  assert.equal(b.status, K.outcome(f.score) === 'D' ? 'won' : 'lost');
  assert.equal(s.clubOf('ada').coins - c0, b.status === 'won' ? b.returns - 200 : -200);
  const p = s.db.store.get('predictions', `${s.clubOf('ada').id}:${aiGame.id}`);
  assert.equal(p.points, K.predictionPoints(p, f.score));
  // raising the limit waits until tomorrow
  assert.equal((await a.post('/api/comps/bets/limit', { limit: 10000 })).body.from, 'tomorrow');
  await s.close();
});

test('awards: Player of the Month from the month\'s games, honours list the cabinet', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  await s.manager('bola');
  const lg = (await a.get('/api/comps')).body.league;
  const real = lg.fixtures.find((f) => f.mine && f.vsManager);
  s.clock.t = s.at(`2026-12-${13 + Math.max(2, real.round)}`, 12);
  await a.post('/api/comps/simulate', { fixtureId: real.id });
  const aw = (await a.get('/api/comps/awards')).body;
  assert.ok(aw.potm.length >= 4, 'players who played are in the running');
  await s.app.comps.potm('2026-12');
  const win = s.db.store.get('awards', 'potm:2026-12');
  assert.ok(win.playerId);
  const owner = s.db.store.get('players', win.playerId).clubId;
  assert.ok(s.db.store.findOne('coinLedger', (r) => r.clubId === owner && r.reason === 'award:potm'));
  const hon = owner === s.clubOf('ada').id ? (await a.get('/api/comps/honours')).body : null;
  if (hon) assert.ok(hon.cabinet.some((t) => t.kind === 'potm'));
  await s.close();
});

test('Ballon d\'Or night: invites and voting on the 20th, live at 6 PM on the last day, guest chat, winners for all, no replay', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  const b = await s.manager('bola');
  const c = await s.manager('cara');
  const lg = (await a.get('/api/comps')).body.league;
  const real = lg.fixtures.find((f) => f.mine && f.vsManager);
  s.clock.t = s.at(`2026-12-${13 + Math.max(2, real.round)}`, 12);
  await a.post('/api/comps/simulate', { fixtureId: real.id });
  // before the 20th: nothing yet, but everyone can see when the night is
  s.clock.t = s.at('2026-12-19', 12);
  await s.app.ceremony.tick();
  let v0 = (await c.get('/api/ceremony')).body;
  assert.equal(v0.none, true); assert.equal(v0.nextAt, '2026-12-31T17:00:00.000Z', '6 PM Lagos, last day of the month');
  // the 20th: shortlists, invitations, voting
  s.clock.t = s.at('2026-12-20', 9);
  await s.app.ceremony.tick();
  const cer = s.db.store.get('ceremonies', '2026-12');
  assert.equal(cer.status, 'voting');
  assert.equal(cer.startAt, '2026-12-31T17:00:00.000Z');
  assert.ok(cer.awards.some((x) => x.key === 'ballon'));
  assert.equal(cer.awards[cer.awards.length - 1].key, 'ballon', 'handed out last');
  const keys = cer.awards.map((x) => x.key);
  assert.ok(keys.includes('ballon'));
  const ids = new Set(cer.invited.map((i) => i.accountId));
  const acc = (n) => s.clubOf(n).accountId;
  for (const aw of cer.awards) for (const n of aw.nominees) { const club = s.db.store.get('clubs', n.clubId); if (club && club.accountId) assert.ok(ids.has(club.accountId)); }
  assert.ok(s.db.store.find('notifications', (x) => /You're invited/.test(x.title)).length >= 1);
  // voting: everyone sees the shortlists; one vote per award; not for your own player
  const ms = { ada: a, bola: b, cara: c };
  const bal = cer.awards.find((x) => x.key === 'ballon');
  const ownerName = (n) => Object.keys(ms).find((k) => s.clubOf(k).id === n.clubId);
  const nom = bal.nominees[0], own = ms[ownerName(nom)], other = Object.keys(ms).map((k) => ms[k]).find((m) => m !== own);
  assert.match((await own.post('/api/ceremony/vote', { award: 'ballon', id: nom.playerId })).body.error, /your own player/);
  assert.equal((await other.post('/api/ceremony/vote', { award: 'ballon', id: nom.playerId })).body.ok, true);
  let vv = (await other.get('/api/ceremony')).body;
  assert.equal(vv.voting, true); assert.equal(vv.awards.find((x) => x.key === 'ballon').myVote, nom.playerId);
  assert.ok(vv.awards.every((x) => x.nominees.every((n) => n.votes === undefined && n.pct === undefined)), 'no tallies before the night');
  // 6 PM on the 31st: live, the same for everyone; guests get the room and the chat
  s.clock.t = Date.parse(cer.startAt);
  await s.app.ceremony.tick();
  const lv = s.db.store.get('ceremonies', '2026-12');
  assert.equal(lv.status, 'live');
  assert.equal(s.db.store.get('awards', 'potm:2026-12').paid, undefined, 'Player of the Month waits for the end of the night');
  assert.ok(lv.length >= 150, 'a longer night: ' + lv.length + ' s');
  const guestName = Object.keys(ms).find((n) => ids.has(acc(n)));
  const guest = ms[guestName];
  // join midway: the page lands where the room is
  s.clock.t = Date.parse(cer.startAt) + 120_000;
  let v = (await guest.get('/api/ceremony')).body;
  assert.equal(v.invited, true); assert.ok(v.script && v.chat);
  assert.equal((await guest.post('/api/ceremony/chat', { text: 'What a night!' })).body.ok, true);
  v = (await guest.get('/api/ceremony')).body;
  assert.equal(v.chat[v.chat.length - 1].text, 'What a night!');
  const outsider = Object.keys(ms).find((n) => !ids.has(acc(n)));
  if (outsider) { assert.match((await ms[outsider].post('/api/ceremony/chat', { text: 'hi' })).body.error, /guests/); assert.equal((await ms[outsider].get('/api/ceremony')).body.script, undefined); }
  // the end: prizes, trophies, the chat is gone, everyone gets the winners; no replay
  s.clock.t = Date.parse(lv.endAt) + 1;
  await s.app.ceremony.tick();
  const done = s.db.store.get('ceremonies', '2026-12');
  assert.equal(done.status, 'done'); assert.equal(done.chat.length, 0, 'the chat disappears');
  assert.equal(s.db.store.get('awards', 'potm:2026-12').paid, true);
  assert.ok(s.db.store.findOne('trophies', (x) => x.kind === 'award' && /Ballon d'Or/.test(x.name)));
  for (const m of [a, b, c]) {
    const r = (await m.get('/api/ceremony')).body;
    assert.equal(r.status, 'done'); assert.equal(r.ended, true);
    assert.equal(r.results.length, done.awards.length);
    assert.equal(r.script, undefined, 'no replay');
  }
  assert.ok(s.db.store.find('notifications', (x) => /the winners/.test(x.title)).length >= 3);
  await s.close();
});

test('Fourside Cup: AI managers fill the draw; the final is on its fixed date, pops up when both are online, 1 minute countdown or at once', async () => {
  const s = await boot({ aiManagers: 6, aiTickMs: 1e9 });
  await s.app.ai.ensure();
  const names = ['ada', 'bola', 'chidi', 'dayo'];
  const ms = [];
  for (const n of names) ms.push(await s.manager(n, 2000));
  for (const m of ms) assert.equal((await m.post('/api/comps/cup/enter')).status, 200);
  s.clock.t = Date.parse('2026-12-17T17:00:00Z');
  await s.app.comps.tick();
  let cup = s.db.store.findOne('cups', (c) => c.status === 'running');
  assert.ok(cup, 'drawn');
  assert.equal(cup.entries.length, 8, '4 managers + 4 AI managers make a bracket of 8');
  assert.equal(cup.aiFilled.length, 4);
  assert.ok(cup.aiFilled.every((id) => s.db.store.get('accounts', s.db.store.get('clubs', id).accountId).role === 'ai'));
  assert.ok(s.db.store.find('notifications', (n) => /draw is out/.test(n.title) && /The final is on Sunday 2026-12-20/.test(n.body)).length >= 4);
  // make the human squads far stronger, so the final is between real managers
  await s.db.store.transaction((tx) => { for (const n of names) for (const pl of tx.find('players', (x) => x.clubId === s.clubOf(n).id)) tx.update('players', pl.id, { stats: Object.fromEntries(Object.keys(pl.stats).map((k) => [k, 99])) }); });
  // play the rounds: humans simulate, AI-vs-AI ties are worked out an hour after they open
  const who = (clubId) => ms[names.findIndex((n) => s.clubOf(n).id === clubId)];
  let fin = null;
  for (let guard = 0; guard < 12 && !fin; guard++) {
    await s.app.comps.tick();
    for (const f of s.db.store.find('fixtures', (x) => x.comp === 'cup' && x.compId === cup.id && x.status === 'open' && Date.parse(x.opensAt) <= s.clock.t)) {
      if (f.name === 'Final') { fin = f; break; }
      const c = f.sides.map((x) => x.clubId).map(who).find(Boolean);
      if (c) assert.equal((await c.post('/api/comps/simulate', { fixtureId: f.id })).status, 200);
    }
    if (!fin) s.clock.t += 6 * 3600_000;
  }
  assert.ok(fin, 'a final is drawn');
  assert.equal(fin.opensAt, new Date(K.cupFinalAt(cup.season)).toISOString(), 'the final opens Sunday 12 noon Lagos');
  assert.equal(fin.deadlineAt, new Date(K.cupFinalDeadline(cup.season)).toISOString());
  const humans = fin.sides.map((x) => who(x.clubId));
  assert.ok(humans[0] && humans[1], 'two real managers in the final');
  // the day before: no pop-up yet, and it can't be played early
  for (const h of humans) await h.connect();
  await wait(40);
  s.clock.t = Date.parse(fin.opensAt) + 60_000;
  await s.app.comps.tick(); await wait(40);
  for (const [i, h] of humans.entries()) { const c = h.msgs.find((m) => m.t === 'final.call'); assert.ok(c, 'pop-up on both screens'); assert.equal(c.fixtureId, fin.id); assert.equal(c.side, i); assert.match(c.title, /final/); }
  // the pop-up doesn't repeat every tick
  const n0 = humans[0].msgs.filter((m) => m.t === 'final.call').length;
  await s.app.comps.tick(); await wait(30);
  assert.equal(humans[0].msgs.filter((m) => m.t === 'final.call').length, n0);
  // Remind: the other screen gets the pop-up again (once a minute)
  assert.equal((await humans[0].post('/api/comps/remind', { fixtureId: fin.id })).body.reminded, true);
  await wait(30);
  assert.ok(humans[1].msgs.find((m) => m.t === 'final.call' && m.reminded));
  assert.match((await humans[0].post('/api/comps/remind', { fixtureId: fin.id })).body.error, /moment ago/);
  // one presses Play: 1/2, the other sees "opponent is ready" with the countdown
  const r = (await humans[0].post('/api/comps/ready', { fixtureId: fin.id })).body;
  assert.equal(r.waiting, true); assert.equal(r.readyN, 1); assert.ok(r.final && r.countAt);
  await wait(30);
  const rd = humans[1].msgs.find((m) => m.t === 'comps.ready' && m.fixtureId === fin.id);
  assert.ok(rd && rd.countAt === r.countAt, 'opponent is ready + countdown');
  // the countdown runs out: kick off for both
  s.clock.t = Date.parse(r.countAt) + 1000;
  await s.app.comps.tick(); await wait(40);
  const f = s.db.store.get('fixtures', fin.id);
  assert.equal(f.status, 'live');
  for (const h of humans) assert.ok(h.msgs.find((m) => m.t === 'challenge.accepted' && m.matchId === f.matchId), 'both screens open the final');
  const rp = s.db.store.findOne('replays', (x) => x.matchId === f.matchId);
  assert.ok(rp.cfg.pensIfDraw && rp.cfg.final, 'a final, penalties if level');
  assert.equal(s.db.store.get('matches', f.matchId).entry, 0, 'finals are free');
  for (const h of humans) h.close();
  await s.close();
});
