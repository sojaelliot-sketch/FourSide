// Sharing: squad, score and goal links, the public page, and joining from it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb } = require('@volta/db');
const { createApp } = require('../src/app');

const quiet = { log() {}, error() {} };
async function boot() {
  const db = openDb({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'volta-share-')), backupEveryHours: 0 });
  const app = createApp({ db, log: quiet, config: { publicDir: path.resolve(__dirname, '../../web/public'), startJobs: false, publicUrl: 'https://volta.test', marketTickMs: 1e9, compsTickMs: 1e9, communityTickMs: 1e9, moneyTickMs: 1e9 } });
  const port = await app.start(0);
  const base = `http://127.0.0.1:${port}`;
  const client = () => {
    let cookie = '';
    const call = async (method, p, body) => {
      const r = await fetch(base + p, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
      const text = await r.text();
      let json = null; try { json = JSON.parse(text); } catch { /* a page */ }
      return { status: r.status, body: json, text };
    };
    return { get: (p) => call('GET', p), post: (p, b = {}) => call('POST', p, b) };
  };
  return { db, app, client, close: async () => { await app.stop(); await db.close(); } };
}

test('share a squad, a score and a goal; the page is public; friends join through it', async () => {
  const s = await boot();
  const ada = s.client();
  await ada.post('/api/signup', { email: 'ada@volta.test', password: 'kick-off-2026', clubName: 'Ada FC' });
  await ada.get('/api/club');

  // squad
  const sq = await ada.post('/api/share', { kind: 'squad' });
  assert.equal(sq.status, 200, JSON.stringify(sq.body));
  assert.match(sq.body.url, /^https:\/\/volta\.test\/s\/[A-Za-z0-9]+$/);
  const id = sq.body.url.split('/s/')[1];
  const page = await s.client().get('/s/' + id);   // signed out
  assert.equal(page.status, 200);
  assert.match(page.text, /og:title" content="Ada FC on Fourside"/);
  assert.doesNotMatch(page.text, /\{\{/);
  assert.equal((await s.client().get('/s/nope-nope-nope')).status, 404);
  assert.equal((await s.client().get('/share.html')).status, 404);
  const data = JSON.parse(page.text.match(/<script id="share-data" type="application\/json">(.*?)<\/script>/s)[1]);
  assert.equal(data.data.starters.length, 4);
  assert.ok(data.ref, 'carries the invite code');

  // play until there's a goal to share
  let m = null, goals = null;
  for (let i = 0; i < 12 && !(goals && goals.goals.some((g) => g.mine)); i++) {
    // a random injury or ban must not stop this test: heal the squad before each match
    const me = s.db.store.findOne('clubs', (c) => c.name === 'Ada FC');
    await s.db.store.transaction((tx) => { for (const p of s.db.store.find('players', (p) => p.clubId === me.id)) tx.update('players', p.id, { injuredUntil: null, suspended: 0 }); });
    const st = await ada.post('/api/match/start', { kind: 'quick', difficulty: 'Easy' });
    assert.equal(st.status, 200, JSON.stringify(st.body));
    await ada.post('/api/match/control', { id: st.body.matchId, t: 'skip' });
    m = st.body.matchId;
    goals = (await ada.get('/api/share/goals?id=' + m)).body;
  }
  const sc = await ada.post('/api/share', { kind: 'score', matchId: m });
  assert.equal(sc.status, 200);
  assert.equal((await ada.post('/api/share', { kind: 'score', matchId: m })).body.url, sc.body.url, 'same score, same link');
  const g = goals.goals.find((x) => x.mine);
  assert.ok(g, 'scored at least once in 12 easy matches');
  const gs = await ada.post('/api/share', { kind: 'goal', matchId: m, goal: g.n });
  assert.equal(gs.status, 200, JSON.stringify(gs.body));
  const gid = gs.body.url.split('/s/')[1];
  const clip = s.db.store.get('shares', gid).data.clip;
  assert.ok(clip.frames.length > 40, 'a few seconds of frames');
  assert.equal(clip.players.length, 8);
  const last = clip.frames[clip.frames.length - 1].s;
  const want = s.db.store.get('shares', gid).data.goal;
  assert.ok(last[want.side] >= 1, 'the clip ends after the goal went in');

  // someone else can't share Ada's match
  const bo = s.client();
  await bo.post('/api/signup', { email: 'bo@volta.test', password: 'kick-off-2026', clubName: 'Bo FC', ref: data.ref, share: id });
  assert.equal((await bo.post('/api/share', { kind: 'score', matchId: m })).status, 404);
  assert.equal(s.db.store.get('shares', id).joins, 1);
  assert.ok(s.db.store.get('shares', id).views >= 1);
  await s.close();
});
