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

async function boot() {
  const clock = { t: TUE };
  let seed = 5;
  const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const db = openDb({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'volta-comps-')), backupEveryHours: 0 });
  const app = createApp({ db, log: quiet, config: { publicDir: path.resolve(__dirname, '../../web/public'), startJobs: false, now: () => clock.t, rng, compsTickMs: 1e9, marketTickMs: 1e9, matchTickMs: 5, onlineTickMs: 5 } });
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
    return {
      get: (p) => call('GET', p), post: (p, b = {}) => call('POST', p, b), signup: (n) => call('POST', '/api/signup', { email: `${n}@volta.test`, password: 'kick-off-2026', clubName: `${n} FC` }),
      connect: () => new Promise((res, rej) => { ws = new WebSocket(base.replace('http', 'ws') + '/live', { headers: { Cookie: cookie, Origin: base } }); ws.on('open', res); ws.on('error', rej); }),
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
  assert.match((await a.post('/api/match/start', { kind: 'division' })).body.error, /real manager/);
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
  // everyone simulates their ties until there's a winner
  for (let guard = 0; guard < 10; guard++) {
    cup = (await ms[0].get('/api/comps/cup')).body;
    if (cup.status === 'done') break;
    for (const r of cup.rounds) for (const t of r.ties) if (t.status === 'open' && Date.parse(s.db.store.get('fixtures', t.id).opensAt) <= s.clock.t) {
      const who = ms.find((m, i) => [`${['ada', 'bola', 'chidi', 'dayo', 'efe'][i]} FC`].includes(t.home));
      const res = await who.post('/api/comps/simulate', { fixtureId: t.id });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      if (res.body.score[0] === res.body.score[1]) assert.ok(res.body.pens, 'a draw goes to penalties');
    }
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
  await s.app.comps.tick();   // nobody pressed Play in the final: it's worked out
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
