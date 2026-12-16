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
  return { base, client, close: async () => { await app.stop(); await db.close(); } };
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
