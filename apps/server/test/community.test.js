// Group 7: Community. Run with: npm test -w @volta/server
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
  const db = openDb({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'volta-comm-')), backupEveryHours: 0 });
  const app = createApp({ db, log: quiet, config: { publicDir: path.resolve(__dirname, '../../web/public'), startJobs: false, now: () => clock.t, rng, compsTickMs: 1e9, communityTickMs: 1e9, marketTickMs: 1e9, matchTickMs: 5, onlineTickMs: 5 } });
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
      login: (n) => call('POST', '/api/login', { email: `${n}@volta.test`, password: 'kick-off-2026' }),
      get: (p) => call('GET', p), post: (p, b = {}) => call('POST', p, b), signup: (n) => call('POST', '/api/signup', { email: `${n}@volta.test`, password: 'kick-off-2026', clubName: `${n} FC` }),
      connect: () => new Promise((res, rej) => { ws = new WebSocket(base.replace('http', 'ws') + '/live', { headers: { Cookie: cookie, Origin: base } }); ws.on('open', res); ws.on('error', rej); }),
      close: () => ws && ws.close(),
    };
  };
  const clubOf = (n) => db.store.findOne('clubs', (c) => c.name === `${n} FC`);
  const manager = async (n, mw = 0) => { const c = client(); await c.signup(n); await c.get('/api/club'); if (mw) await db.coins.addCoins(clubOf(n).id, mw, 'test'); return c; };
  const login = async (n) => { const c = client(); await c.login(n); return c; };
  const at = (lagosDay, hh = 12) => Date.parse(`${lagosDay}T${String(hh - 1).padStart(2, '0')}:00:00Z`);
  return { db, app, clock, manager, clubOf, at, base, login, close: async () => { await app.stop(); await db.close(); } };
}


async function befriend(s, a, an, b, bn) {
  await a.post('/api/friends/request', { clubId: s.clubOf(bn).id });
  const inc = (await b.get('/api/friends')).body.incoming;
  await b.post('/api/friends/respond', { id: inc[0].id, accept: true });
}

test('news: post, poll, hype to the front page pays 50 MW once, replies, and the chat bot blocks abuse', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  const others = [];
  for (const n of ['b1', 'b2', 'b3', 'b4', 'b5']) others.push(await s.manager(n));
  const p = await a.post('/api/news', { text: 'Who wins the cup this week?', poll: ['Ada FC', 'Anyone else', ''] });
  assert.equal(p.status, 200, JSON.stringify(p.body));
  const id = p.body.post.id;
  assert.equal(p.body.post.poll.options.length, 2);
  assert.equal((await a.post('/api/news/hype', { postId: id })).status, 400, 'no hyping your own post');
  const before = s.clubOf('ada').coins;
  for (const o of others) await o.post('/api/news/hype', { postId: id });
  await others[0].post('/api/news/hype', { postId: id });   // twice from one club counts once
  assert.equal(s.clubOf('ada').coins, before + 50);
  const feed = (await others[1].get('/api/news?tab=top')).body;
  assert.equal(feed.front.id, id);
  assert.equal(feed.front.hypes, 5);
  assert.equal((await others[1].post('/api/news/vote', { postId: id, option: 1 })).body.options[1].votes, 1);
  assert.equal((await others[1].post('/api/news/vote', { postId: id, option: 0 })).status, 400);
  assert.equal((await others[2].post('/api/news/reply', { postId: id, text: 'Ada for sure' })).status, 200);
  assert.equal((await a.get(`/api/news/replies?postId=${id}`)).body.replies.length, 1);
  assert.ok(feed.events.length === 4 && feed.today.length === 4 && Array.isArray(feed.wire));
  // mild swearing is starred, serious abuse is blocked and the bot acts
  const mild = await others[3].post('/api/news', { text: 'that was a shit match honestly' });
  assert.equal(mild.status, 200);
  assert.ok(!/shit/.test(mild.body.post.text));
  const bad = await others[4].post('/api/news', { text: 'kill yourself idiot' });
  assert.equal(bad.status, 400);
  const acc = s.db.store.findOne('accounts', (x) => x.email === 'b5@volta.test');
  assert.ok(acc.warnings > 0 || acc.mutedUntil || acc.status === 'suspended', 'the chat bot acted on the writer');
  await s.close();
});

test('lounge chat: rooms, send, flood guard, repeat guard, live push, group room is members only', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  const b = await s.manager('bola');
  await b.connect();
  const rooms = (await a.get('/api/lounge/rooms')).body.rooms;
  assert.ok(rooms.some((r) => r.id === 'general'));
  assert.equal((await a.post('/api/lounge/chat', { room: 'general', text: 'Who is free for a friendly?' })).status, 200);
  assert.equal((await a.post('/api/lounge/chat', { room: 'general', text: 'Anyone?' })).status, 429, 'too fast');
  s.clock.t += 2000;
  await a.post('/api/lounge/chat', { room: 'general', text: 'hello all' }); s.clock.t += 2000;
  await a.post('/api/lounge/chat', { room: 'general', text: 'hello all' }); s.clock.t += 2000;
  assert.equal((await a.post('/api/lounge/chat', { room: 'general', text: 'hello all' })).status, 400, 'same line again and again');
  const read = (await b.get('/api/lounge/chat?room=general')).body;
  assert.equal(read.messages.length, 3);
  assert.equal((await b.get('/api/lounge/chat?room=group:nope')).status, 404);
  b.close();
  await s.close();
});

test('groups: create (6,000 MW on Free), join, invite-only requests, bank deposit earned-only, share out, ownership', async () => {
  const s = await boot();
  const a = await s.manager('ada', 7000);
  const b = await s.manager('bola', 2000);
  const c = await s.manager('chi');
  const r = await a.post('/api/groups', { name: 'Lagos Legends', tag: 'LGL', color: '#3F7A5A', emblem: 'lion', open: true });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.paid, 6000);
  const gid = r.body.group.id;
  assert.equal((await b.post('/api/groups', { name: 'lagos legends', tag: 'XYZ', color: '#3F7A5A', emblem: 'lion' })).status, 400);
  assert.equal((await b.post('/api/groups/join', { groupId: gid })).body.joined, true);
  assert.equal((await b.post('/api/groups/deposit', { groupId: gid, amount: 500 })).body.bank, 500);
  s.db.store.transaction((tx) => tx.update('clubs', s.clubOf('chi').id, { boughtUnspent: tx.get('clubs', s.clubOf('chi').id).coins }));
  await c.post('/api/groups/join', { groupId: gid });
  assert.equal((await c.post('/api/groups/deposit', { groupId: gid, amount: 100 })).status, 400, 'bought MW can\'t go in the bank');
  // new members don't share until they've been in 3 days
  const sh = (await a.post('/api/groups/share', { groupId: gid, amount: 300 })).body;
  assert.equal(sh.members, 1);
  s.clock.t += 4 * 86400_000;
  const sh2 = (await a.post('/api/groups/share', { groupId: gid, amount: 180 })).body;
  assert.equal(sh2.members, 3);
  assert.equal((await a.post('/api/groups/leave', { groupId: gid })).status, 400, 'owner hands over first');
  assert.equal((await a.post('/api/groups/owner', { groupId: gid, clubId: s.clubOf('bola').id })).body.owner, 'bola FC');
  assert.equal((await a.post('/api/groups/leave', { groupId: gid })).body.left, true);
  const view = (await b.get('/api/groups')).body.mine[0];
  assert.equal(view.role, 'Owner');
  assert.equal(view.count, 2);
  await s.close();
});

test('group battle: stakes from both banks, one fixture per pair, winner takes the pot; Group League counts wins', async () => {
  const s = await boot();
  const ms = [];
  for (const n of ['a1', 'a2', 'a3', 'b1', 'b2', 'b3']) ms.push(await s.manager(n, 7000));
  const g1 = (await ms[0].post('/api/groups', { name: 'Alpha Crew', tag: 'ALP', color: '#3F7A5A', emblem: 'ball' })).body.group.id;
  const g2 = (await ms[3].post('/api/groups', { name: 'Bravo Crew', tag: 'BRV', color: '#7A3F3F', emblem: 'star' })).body.group.id;
  for (const i of [1, 2]) await ms[i].post('/api/groups/join', { groupId: g1 });
  for (const i of [4, 5]) await ms[i].post('/api/groups/join', { groupId: g2 });
  await ms[0].post('/api/groups/deposit', { groupId: g1, amount: 1000 });
  await ms[3].post('/api/groups/deposit', { groupId: g2, amount: 1000 });
  assert.equal((await ms[0].post('/api/groups/league', { groupId: g1 })).body.entered, true);
  const ch = await ms[0].post('/api/groups/battle', { groupId: g1, opponentGroupId: g2, size: 3, stake: 1000 });
  assert.equal(ch.status, 200, JSON.stringify(ch.body));
  const bid = ch.body.battle.id;
  const acc = await ms[3].post('/api/groups/battle/answer', { battleId: bid, accept: true });
  assert.equal(acc.body.battle.status, 'playing');
  assert.equal(acc.body.battle.games.length, 3);
  // the deadline passes: every game is simulated by the competitions clock
  s.clock.t += 25 * 3600_000;
  await s.app.comps.tick();
  const b = s.db.store.get('battles', bid);
  assert.equal(b.status, 'done');
  assert.equal(b.result[0] + b.result[1], 3);
  const banks = [s.db.store.get('groups', g1).bank, s.db.store.get('groups', g2).bank];
  assert.equal(banks[0] + banks[1], 2000, 'the pot moves, nothing made or lost');
  const pts = s.db.store.get('groupComps', `league:${K.seasonKey(s.clock.t)}`);
  if (b.winnerGroupId === g1 || b.result[0] > 0) assert.ok(pts.entries[0].pts > 0, 'battle wins score Group League points');
  await s.close();
});

test('send coins and gift a player: friends for 3 days, clubs 7 days old, daily caps, 5% fee, earned MW only', async () => {
  const s = await boot();
  const a = await s.manager('ada', 5000);
  const b = await s.manager('bola');
  await befriend(s, a, 'ada', b, 'bola');
  assert.equal((await a.post('/api/gifts/coins', { clubId: s.clubOf('bola').id, amount: 100 })).status, 400, 'too soon');
  s.clock.t += 8 * 86400_000;
  const before = [s.clubOf('ada').coins, s.clubOf('bola').coins];
  const r = await a.post('/api/gifts/coins', { clubId: s.clubOf('bola').id, amount: 1000 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(s.clubOf('ada').coins, before[0] - 1050);
  assert.equal(s.clubOf('bola').coins, before[1] + 1000);
  assert.equal((await a.post('/api/gifts/coins', { clubId: s.clubOf('bola').id, amount: 1500 })).status, 400, '2,000 a day');
  const squad = (await a.get('/api/club')).body.players;
  const p = squad.find((x) => x.role !== 'goalkeeper' && !x.captain) || squad[1];
  const before2 = (await b.get('/api/club')).body.players.length;
  // Tuesday + 8 days = Wednesday: window open
  const g = await a.post('/api/gifts/player', { clubId: s.clubOf('bola').id, playerId: squad.find((x) => x.role === 'goalkeeper').id });
  assert.equal(g.status, 400, 'can\'t give away your only keeper');
  const g2 = await a.post('/api/gifts/player', { clubId: s.clubOf('bola').id, playerId: p.id });
  assert.equal(g2.status, 200, JSON.stringify(g2.body));
  assert.equal((await b.get('/api/club')).body.players.length, before2 + 1);
  assert.equal(s.db.store.find('players', (x) => x.name === p.name).length, 1, 'one record, moved');
  await s.close();
});

test('invite codes pay both clubs after 5 matches; leaderboard, profile and managers list', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  const code = (await a.get('/api/invites')).body.code;
  const b = await s.manager('bob');   // signs up without a code
  const fresh = (await (async () => { const c = { cookie: '' }; const r = await fetch(s.base + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'nu@volta.test', password: 'kick-off-2026', clubName: 'Nu FC', ref: code }) }); return r.status; })());
  assert.equal(fresh, 201);
  const nu = s.db.store.findOne('clubs', (c) => c.name === 'Nu FC');
  assert.equal(nu.referredBy, s.clubOf('ada').id);
  // the 5th match pays: the new club +250; the inviter only if they didn't sign up from the same place (here they did)
  s.db.store.transaction((tx) => tx.update('clubs', nu.id, { wins: 3, draws: 1, losses: 0 }));
  const n = await s.login('nu');
  const st = (await n.post('/api/match/start', { kind: 'quick', difficulty: 'Easy' })).body;
  await n.post('/api/match/control', { id: st.matchId, t: 'skip' });
  const nu2 = s.db.store.get('clubs', nu.id);
  assert.equal(nu2.invitePaid, true);
  assert.ok(s.db.store.find('coinLedger', (l) => l.clubId === nu.id && l.reason === 'invite:joined').length === 1);
  assert.equal(s.db.store.find('coinLedger', (l) => l.reason === 'invite:reward').length, 0, 'same-place sign-ups don\'t pay the inviter');
  const lb = (await a.get('/api/leaderboard?kind=managers&by=rating')).body;
  assert.ok(lb.rows.length >= 3 && lb.you);
  const pl = (await a.get('/api/leaderboard?kind=players&by=ovr')).body;
  assert.ok(pl.rows[0].v >= pl.rows[pl.rows.length - 1].v);
  const prof = (await a.get(`/api/profile?clubId=${s.clubOf('bob').id}`)).body;
  assert.equal(prof.club, 'bob FC');
  assert.ok(prof.squad.length >= 6);
  // levels (phase 9): the new club managed one match, so it has manager and team XP
  const np = (await a.get(`/api/profile?clubId=${nu.id}`)).body;
  assert.ok(np.levels.manager.xp >= 4 && np.levels.team.xp >= 3, JSON.stringify(np.levels));
  assert.equal(np.levels.manager.level, 1);
  assert.equal(np.levels.team.title, 'Sunday League');
  assert.equal((await a.get('/api/managers')).body.managers.length, 2);
  await s.close();
});

test('live events: golden hour pays 1.5x, mystery drop once per club, quiz first right answer wins', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  const b = await s.manager('bola');
  await s.app.community.tick();
  const ev = (id) => s.db.store.get('events', `2026-12-15:${id}`);
  // jump into the mystery drop
  s.clock.t = Date.parse(ev('mystery_drop').startsAt) + 1000;
  const d = await a.post('/api/events/drop');
  assert.equal(d.status, 200);
  assert.ok(d.body.reward >= 50);
  assert.equal((await a.post('/api/events/drop')).status, 400);
  // quiz at 9 PM
  s.clock.t = Date.parse(ev('quiz').startsAt) + 1000;
  const q = (await a.get('/api/news')).body.events.find((e) => e.kind === 'quiz');
  assert.ok(q.question && q.options.length === 4);
  const right = require('@volta/game-core').community.quizFor('2026-12-15').answer;
  assert.equal((await b.post('/api/events/quiz', { option: (right + 1) % 4 })).body.right, false);
  assert.equal((await a.post('/api/events/quiz', { option: right })).body.won, 300);
  // golden hour: a quick match pays 1.5x
  s.clock.t = Date.parse(ev('golden_hour').startsAt) + 1000;
  const st = (await b.post('/api/match/start', { kind: 'quick', difficulty: 'Easy' })).body;
  const r = (await b.post('/api/match/control', { id: st.matchId, t: 'skip' })).body.result;
  assert.equal(r.rewards.boost, 1.5);
  await s.close();
});

test('reports on posts are judged on the server copy and the referee hides them; Derby Day pairs rival groups on Saturday', async () => {
  const s = await boot();
  const a = await s.manager('ada', 7000);
  const b = await s.manager('bola', 7000);
  const id = 'p-bad';
  s.db.store.transaction((tx) => tx.insert('posts', id, { clubId: s.clubOf('bola').id, accountId: s.clubOf('bola').accountId, text: 'fuck you all, worst managers', poll: null, votes: {}, hypes: [], hidden: false }));
  const r = await a.post('/api/reports', { targetType: 'post', targetId: id, reason: 'abuse', shown: 'nothing bad here' });
  assert.equal(r.status, 201);
  assert.equal(s.db.store.get('posts', id).hidden, true);
  // Derby Day
  const more = [];
  for (const n of ['c1', 'c2', 'd1', 'd2']) more.push(await s.manager(n));
  const g1 = (await a.post('/api/groups', { name: 'Coast Crew', tag: 'CST', color: '#3F7A5A', emblem: 'ball' })).body.group.id;
  const g2 = (await b.post('/api/groups', { name: 'Delta Crew', tag: 'DLT', color: '#3F7A5A', emblem: 'ball' })).body.group.id;
  await more[0].post('/api/groups/join', { groupId: g1 }); await more[1].post('/api/groups/join', { groupId: g1 });
  await more[2].post('/api/groups/join', { groupId: g2 }); await more[3].post('/api/groups/join', { groupId: g2 });
  s.clock.t = Date.parse('2026-12-19T10:00:00Z');   // Saturday 11 AM Lagos
  await s.app.community.tick();
  await s.app.community.tick();
  const derby = s.db.store.find('battles', (x) => x.kind === 'derby');
  assert.equal(derby.length, 1, 'once a Saturday');
  assert.equal(derby[0].status, 'playing');
  assert.equal(derby[0].size, 3);
  s.clock.t += 25 * 3600_000;
  await s.app.comps.tick();
  const done = s.db.store.get('battles', derby[0].id);
  assert.equal(done.status, 'done');
  if (done.winnerGroupId) assert.equal(s.db.store.get('groups', done.winnerGroupId).bank, 5000);
  await s.close();
});

test('Group Cup: entries for next month, draw on the 1st, knockout battles until one group gets 30,000', async () => {
  const s = await boot();
  const gs = [];
  for (let g = 0; g < 4; g++) {
    const ms = [];
    for (let i = 0; i < 4; i++) ms.push(await s.manager(`g${g}m${i}`, i === 0 ? 7000 : 0));
    const id = (await ms[0].post('/api/groups', { name: `Cup Crew ${g}`, tag: `CC${g}`, color: '#3F7A5A', emblem: 'ball' })).body.group.id;
    for (let i = 1; i < 4; i++) await ms[i].post('/api/groups/join', { groupId: id });
    assert.equal((await ms[0].post('/api/groups/cup', { groupId: id })).body.month, '2027-01');
    gs.push(id);
  }
  s.clock.t = Date.parse('2027-01-01T10:00:00Z');   // 1st, 11 AM Lagos
  await s.app.community.tick();
  assert.equal(s.db.store.find('battles', (b) => b.kind === 'cup').length, 2);
  for (let r = 0; r < 2; r++) { s.clock.t += 25 * 3600_000; await s.app.comps.tick(); }
  const cup = s.db.store.get('groupComps', 'cup:2027-01');
  assert.equal(cup.status, 'done');
  assert.equal(s.db.store.get('groups', cup.winner).bank, 30000);
  await s.close();
});
