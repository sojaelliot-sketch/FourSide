// Security basics: headers on every page, the API ceiling, and a new password signing out other devices.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb } = require('@volta/db');
const { createApp } = require('../src/app');

async function boot(config = {}) {
  const db = openDb({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'volta-sec-')), backupEveryHours: 0 });
  const app = createApp({ db, log: { log() {}, error() {} }, config: { publicDir: path.resolve(__dirname, '../../web/public'), startJobs: false, ...config } });
  const base = `http://127.0.0.1:${await app.start(0)}`;
  const client = () => {
    let cookie = '';
    const call = async (method, p, body) => {
      const r = await fetch(base + p, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
      return { status: r.status, headers: r.headers, body: await r.json().catch(() => null) };
    };
    return { get: (p) => call('GET', p), post: (p, b = {}) => call('POST', p, b) };
  };
  return { app, base, client, close: async () => { await app.stop(); await db.close(); } };
}

test('pages carry a strict Content-Security-Policy and the other safety headers', async () => {
  const s = await boot();
  for (const p of ['/', '/login', '/game', '/api/health']) {
    const r = await fetch(s.base + p);
    const csp = r.headers.get('content-security-policy') || '';
    // the game page's design runtime needs 'unsafe-eval'; still no inline or outside scripts anywhere
    assert.match(csp, p === '/game' ? /script-src 'self' 'unsafe-eval'(;|$)/ : /script-src 'self'(;|$)/, p);
    assert.match(csp, /frame-ancestors 'none'/, p);
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  }
  // no page may need an inline script (the CSP would block it)
  const dir = path.resolve(__dirname, '../../web/public');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.ok(!/<script>/.test(html) && !/\son(click|load|error|submit)=/.test(html), `${f} has inline script`);
  }
  await s.close();
});

test('the API has a ceiling per person', async () => {
  const s = await boot({ apiPerMinute: 20 });
  const a = s.client();
  await a.post('/api/signup', { email: 'cap@volta.test', password: 'kick-off-2026', clubName: 'Cap FC' });
  let last;
  for (let i = 0; i < 25; i++) last = await a.get('/api/me');
  assert.equal(last.status, 429);
  await s.close();
});

test('a new password signs out other devices but keeps this one', async () => {
  const s = await boot();
  const a = s.client(), b = s.client();
  await a.post('/api/signup', { email: 'pw@volta.test', password: 'kick-off-2026', clubName: 'Pw FC' });
  await b.post('/api/login', { email: 'pw@volta.test', password: 'kick-off-2026' });
  assert.equal((await b.get('/api/me')).status, 200);
  assert.equal((await a.post('/api/password/change', { oldPassword: 'kick-off-2026', newPassword: 'kick-off-2027' })).status, 200);
  assert.equal((await a.get('/api/me')).status, 200, 'this device stays signed in');
  assert.equal((await b.get('/api/me')).status, 401, 'the other device is signed out');
  await s.close();
});

test('security watch: wrong passwords, other sites, owner probes and floods are recorded; owner can block a network', async () => {
  const s = await boot({ ownerEmail: 'boss@volta.test', securityFlushMs: 0 });
  const boss = s.client(), eve = s.client();
  await boss.post('/api/signup', { email: 'boss@volta.test', password: 'kick-off-2026', clubName: 'Boss FC' });
  await eve.post('/api/signup', { email: 'eve@volta.test', password: 'kick-off-2026', clubName: 'Eve FC' });
  for (let i = 0; i < 3; i++) assert.equal((await s.client().post('/api/login', { email: 'boss@volta.test', password: 'wrong-pass-123' })).status, 401);
  assert.equal((await eve.get('/api/owner/overview')).status, 404);
  const cross = await fetch(s.base + '/api/club/daily', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' }, body: '{}' });
  assert.equal(cross.status, 403);
  const big = await fetch(s.base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'x'.repeat(20_000) }) });
  assert.equal(big.status, 413, 'too big gets a clear answer, not a dropped connection');
  await eve.post('/api/club/lineup', { __proto__: null, ['__proto__']: { role: 'owner' } });

  const v = (await boss.get('/api/owner/security')).body;
  const kinds = Object.fromEntries(v.byKind.map((k) => [k.kind, k.count]));
  assert.equal(kinds.login_fail, 3);
  assert.ok(kinds.owner_probe >= 1 && kinds.cross_site >= 1 && kinds.too_big >= 1 && kinds.bad_input >= 1, JSON.stringify(kinds));
  assert.ok(v.topIps.length >= 1 && /^[a-f0-9]{24}$/.test(v.topIps[0].hash));
  assert.doesNotMatch(JSON.stringify(v), /127\.0\.0\.1/, 'full addresses are never shown or kept');
  assert.equal(v.guards.length >= 8, true);
  assert.equal((await eve.get('/api/owner/security')).status, 404);

  // the owner can't block the network they are on (that would lock them out)
  const mine = await boss.post('/api/owner/security/block', { hash: v.topIps[0].hash, hours: 24 });
  assert.equal(mine.status, 400);
  assert.match(mine.body.error, /using right now/);
  // sign out / suspend an account
  const eveId = (await eve.get('/api/me')).body.account.id;
  assert.equal((await boss.post('/api/owner/security/account', { accountId: eveId, action: 'suspend' })).status, 200);
  assert.equal((await eve.get('/api/me')).status, 401, 'suspended and signed out');
  assert.equal((await boss.post('/api/owner/security/account', { accountId: eveId, action: 'lift' })).status, 200);
  await s.close();
});

test('a sign-in from a new network tells the player', async () => {
  const s = await boot({ trustProxy: true, securityFlushMs: 0 });
  const a = s.client();
  await a.post('/api/signup', { email: 'ann@volta.test', password: 'kick-off-2026', clubName: 'Ann FC' });
  const login = (ip) => fetch(s.base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) Mobile' }, body: JSON.stringify({ email: 'ann@volta.test', password: 'kick-off-2026' }) });
  assert.equal((await login('102.89.1.1')).status, 200);
  assert.equal((await login('102.89.1.1')).status, 200);
  const r = await login('41.58.7.7');
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const inbox = await (await fetch(s.base + '/api/inbox', { headers: { Cookie: cookie } })).json();
  const items = inbox.items || inbox.notifications || [];
  const alerts = items.filter((n) => /New sign-in/.test(n.title));
  assert.equal(alerts.length, 2, 'signup network -> first login network is new, then 41.58 is new; same network again is quiet');
  assert.match(alerts[0].body, /41\.58\.x\.x/);
  await s.close();
});

test('blocked network gets nothing', async () => {
  const s = await boot({ trustProxy: true, securityFlushMs: 0 });
  await s.app.security.block({ hash: s.app.security.hashIp('9.9.9.9'), hours: 1 });
  const r = await fetch(s.base + '/api/me', { headers: { 'X-Forwarded-For': '9.9.9.9' } });
  assert.equal(r.status, 403);
  const ok = await fetch(s.base + '/api/me', { headers: { 'X-Forwarded-For': '8.8.8.8' } });
  assert.equal(ok.status, 401);
  await s.close();
});
