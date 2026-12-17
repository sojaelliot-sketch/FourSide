// Group 8: Money and launch. Run with: npm test -w @volta/server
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

const crypto = require('node:crypto');
const SECRET = 'sk_test_volta';
const fakeMail = { sent: [], send: async (m) => { fakeMail.sent.push(m); return { sent: true }; } };
const paid = new Map();   // reference -> what the fake Paystack says on verify
const fakePay = {
  initialize: async (o) => { fakePay.last = o; return { authorization_url: `https://checkout.paystack.test/${o.reference}`, reference: o.reference }; },
  verify: async (ref) => paid.get(ref) || { status: 'ongoing' },
  signatureOk: (raw, sig) => !!raw && sig === crypto.createHmac('sha512', SECRET).update(raw).digest('hex'),
};
const sign = (body) => { const raw = JSON.stringify(body); return { raw, sig: crypto.createHmac('sha512', SECRET).update(raw).digest('hex') }; };

async function boot() {
  const clock = { t: TUE };
  let seed = 5;
  const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const db = openDb({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'volta-money-')), backupEveryHours: 0 });
  const app = createApp({ db, log: quiet, config: { publicDir: path.resolve(__dirname, '../../web/public'), startJobs: false, now: () => clock.t, rng, compsTickMs: 1e9, communityTickMs: 1e9, moneyTickMs: 1e9, paystack: fakePay, mailer: fakeMail, currencies: ['NGN', 'GHS'], marketTickMs: 1e9, matchTickMs: 5, onlineTickMs: 5 } });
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
      cookie: () => cookie,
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
  return { db, app, clock, manager, clubOf, at, base, login, client, close: async () => { await app.stop(); await db.close(); } };
}



const hook = (s, body, sig) => { const x = sign(body); return fetch(s.base + '/api/pay/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Paystack-Signature': sig || x.sig }, body: x.raw }).then((r) => r.status); };

test('shop: prices in the visitor\'s currency (Cloudflare country, then their choice), payments on', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  const ng = (await a.get('/api/pay/shop')).body;
  assert.equal(ng.currency, 'NGN');
  assert.equal(ng.bundles.find((b) => b.mw === 6000).text, '₦2,490');
  assert.equal(ng.plans[1].monthText, '₦3,900');
  const gh = await fetch(s.base + '/api/pay/shop', { headers: { Cookie: a.cookie(), 'CF-IPCountry': 'GH' } }).then((r) => r.json());
  assert.equal(gh.currency, 'GHS');
  await a.post('/api/pay/currency', { currency: 'NGN' });
  const back = await fetch(s.base + '/api/pay/shop', { headers: { Cookie: a.cookie(), 'CF-IPCountry': 'GH' } }).then((r) => r.json());
  assert.equal(back.currency, 'NGN', 'their own choice wins');
  assert.equal((await a.post('/api/pay/currency', { currency: 'KES' })).status, 400, 'KES isn\'t switched on here');
  await s.close();
});

test('buying MW: checkout, signed webhook credits once, wrong amount or bad signature gives nothing', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  const st = await a.post('/api/pay/start', { product: 'mw:6000' });
  assert.equal(st.status, 200, JSON.stringify(st.body));
  assert.match(st.body.url, /checkout\.paystack\.test/);
  assert.equal(fakePay.last.amount, 249000, 'kobo');
  assert.equal(fakePay.last.currency, 'NGN');
  const ref = st.body.reference;
  const before = s.clubOf('ada').coins;
  assert.equal(await hook(s, { event: 'charge.success', data: { reference: ref, amount: 249000, currency: 'NGN', status: 'success' } }, 'bad'), 401);
  assert.equal(s.clubOf('ada').coins, before);
  assert.equal(await hook(s, { event: 'charge.success', data: { reference: ref, amount: 249000, currency: 'NGN', status: 'success' } }), 200);
  assert.equal(await hook(s, { event: 'charge.success', data: { reference: ref, amount: 249000, currency: 'NGN', status: 'success' } }), 200);
  assert.equal(s.clubOf('ada').coins, before + 6000, 'credited once');
  assert.equal(s.clubOf('ada').boughtUnspent, 6000);
  assert.equal((await a.get(`/api/pay/status?reference=${ref}`)).body.status, 'paid');
  // bought MW can't be bet or gifted: spending uses earned MW first
  await s.db.coins.addCoins(s.clubOf('ada').id, -(before + 1000), 'test_spend');
  assert.equal(s.clubOf('ada').boughtUnspent, 5000);
  // a payment for the wrong amount is held for the owner
  const st2 = (await a.post('/api/pay/start', { product: 'mw:1000' })).body;
  await hook(s, { event: 'charge.success', data: { reference: st2.reference, amount: 100, currency: 'NGN' } });
  assert.equal((await a.get(`/api/pay/status?reference=${st2.reference}`)).body.status, 'mismatch');
  // a missed webhook: the return page asks, the server checks with Paystack itself
  const st3 = (await a.post('/api/pay/start', { product: 'mw:1000' })).body;
  paid.set(st3.reference, { status: 'success', amount: 55000, currency: 'NGN' });
  const c0 = s.clubOf('ada').coins;
  assert.equal((await a.get(`/api/pay/status?reference=${st3.reference}`)).body.status, 'paid');
  assert.equal(s.clubOf('ada').coins, c0 + 1000);
  // a refund takes back what's left
  await hook(s, { event: 'refund.processed', data: { transaction_reference: st3.reference } });
  assert.equal(s.clubOf('ada').coins, c0);
  await s.close();
});

test('plans: a month of Pro with its monthly MW, same plan adds days, no downgrade mid-plan, ends with a reminder first', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  const st = (await a.post('/api/pay/start', { product: 'plan:2:month' })).body;
  const c0 = s.clubOf('ada').coins;
  await hook(s, { event: 'charge.success', data: { reference: st.reference, amount: 390000, currency: 'NGN' } });
  const c = s.clubOf('ada');
  assert.equal(c.subTier, 2);
  assert.equal(c.coins, c0 + 3000, 'Pro monthly MW straight away');
  const until = Date.parse(c.subUntil);
  assert.ok(Math.abs(until - (s.clock.t + 30 * 86400_000)) < 5000);
  assert.equal((await a.post('/api/pay/start', { product: 'plan:1:month' })).status, 400, 'no switching down mid-plan');
  const st2 = (await a.post('/api/pay/start', { product: 'plan:2:month' })).body;
  await hook(s, { event: 'charge.success', data: { reference: st2.reference, amount: 390000, currency: 'NGN' } });
  assert.ok(Math.abs(Date.parse(s.clubOf('ada').subUntil) - (until + 30 * 86400_000)) < 5000, 'adds 30 days');
  assert.equal(s.clubOf('ada').coins, c0 + 3000, 'no second grant in the same month');
  s.clock.t = Date.parse(s.clubOf('ada').subUntil) - 2 * 86400_000;
  await s.app.money.tick();
  assert.ok((await a.get('/api/inbox')).body.items.some((n) => /ends soon/.test(n.title)));
  s.clock.t += 3 * 86400_000;
  await s.app.money.tick();
  assert.equal(s.clubOf('ada').subTier, 0);
  await s.close();
});

test('redeem codes: owner makes them; one use per club; limits and end dates work', async () => {
  const s = await boot();
  const boss = s.client(); await boss.signup('boss');
  s.db.store.transaction((tx) => tx.update('accounts', s.clubOf('boss').accountId, { role: 'owner' }));
  const a = await s.manager('ada');
  const b = await s.manager('bola');
  assert.equal((await a.post('/api/owner/codes', { code: 'LAUNCH500', kind: 'mw', mw: 500, maxUses: 1 })).status, 404, 'owner only');
  assert.equal((await boss.post('/api/owner/codes', { code: 'launch500', kind: 'mw', mw: 500, maxUses: 1 })).status, 200);
  assert.equal((await boss.post('/api/owner/codes', { code: 'PROWEEK', kind: 'plan', tier: 2, days: 7, maxUses: 10 })).status, 200);
  const c0 = s.clubOf('ada').coins;
  assert.equal((await a.post('/api/redeem', { code: 'launch500' })).body.gave, '500 MW');
  assert.equal(s.clubOf('ada').coins, c0 + 500);
  assert.equal((await b.post('/api/redeem', { code: 'LAUNCH500' })).body.error, 'That code has been used up.');
  assert.equal((await a.post('/api/redeem', { code: 'PROWEEK' })).status, 200);
  assert.equal(s.clubOf('ada').subTier, 2);
  assert.equal((await a.post('/api/redeem', { code: 'PROWEEK' })).status, 400, 'once per club');
  assert.equal((await a.post('/api/redeem', { code: 'NOPE123' })).status, 400);
  await s.close();
});

test('forgot password: same answer for any email, one-hour link, new password works and old sessions end', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  fakeMail.sent.length = 0;
  const r1 = await fetch(s.base + '/api/password/forgot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'ada@volta.test' }) }).then((r) => r.json());
  const r2 = await fetch(s.base + '/api/password/forgot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'nobody@volta.test' }) }).then((r) => r.json());
  assert.equal(r1.message, r2.message);
  assert.equal(fakeMail.sent.length, 1);
  const token = /token=([\w-]+)/.exec(fakeMail.sent[0].text)[1];
  const reset = (password) => fetch(s.base + '/api/password/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, password }) }).then((r) => r.status);
  assert.equal(await reset('new-password-2027'), 200);
  assert.equal(await reset('again-password-2027'), 400, 'a link works once');
  assert.equal((await a.get('/api/me')).status, 401, 'signed out everywhere');
  const login = await fetch(s.base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'ada@volta.test', password: 'new-password-2027' }) });
  assert.equal(login.status, 200);
  await s.close();
});

test('retire a club: password and name to confirm; players go back to the free-agent pool; the email can sign up again', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  const ids = (await a.get('/api/club')).body.players.map((p) => p.id);
  assert.equal((await a.post('/api/club/retire', { password: 'wrong-one-123', clubName: 'ada FC' })).status, 403);
  assert.equal((await a.post('/api/club/retire', { password: 'kick-off-2026', clubName: 'someone else' })).status, 400);
  assert.equal((await a.post('/api/club/retire', { password: 'kick-off-2026', clubName: 'ada fc' })).body.retired, true);
  for (const id of ids) assert.equal(s.db.store.get('players', id).clubId, null, 'free agent again');
  assert.equal((await a.get('/api/me')).status, 401);
  const again = await s.manager('ada');
  assert.equal((await again.get('/api/me')).status, 200, 'a fresh start with the same email');
  await s.close();
});

test('extra Studies are real money only: checkout, webhook adds them to the inventory (phase 10)', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  const shop = (await a.get('/api/pay/shop')).body;
  assert.deepEqual(shop.studies.map((x) => x.studies), [1, 3, 5, 10]);
  const st = await a.post('/api/pay/start', { product: 'study:3' });
  assert.equal(st.status, 200, JSON.stringify(st.body));
  assert.equal(fakePay.last.amount, 50000, 'kobo');
  assert.equal(await hook(s, { event: 'charge.success', data: { reference: st.body.reference, amount: 50000, currency: 'NGN', status: 'success' } }), 200);
  assert.equal(s.clubOf('ada').inventory.scoutReports, 3);
  assert.equal((await a.post('/api/club/studies', { pack: 'study3' })).status, 404, 'no MW route');
  assert.equal((await a.post('/api/shop/buy', { item: 'scout' })).status, 400, 'no MW scout report');
  await s.close();
});

test('manager XP is bought with real money only (Paystack), never with MW', async () => {
  const s = await boot();
  const a = await s.manager('ada');
  const shop = (await a.get('/api/pay/shop')).body;
  assert.deepEqual(shop.xp.map((x) => x.xp), [100, 250, 500, 1000, 1500]);
  const before = s.clubOf('ada').mxp || 0;
  const st = await a.post('/api/pay/start', { product: 'xp:250' });
  assert.equal(st.status, 200, JSON.stringify(st.body));
  assert.equal(fakePay.last.amount, 60000, 'kobo');
  assert.equal(await hook(s, { event: 'charge.success', data: { reference: st.body.reference, amount: 60000, currency: 'NGN', status: 'success' } }), 200);
  assert.equal(s.clubOf('ada').mxp, before + 250);
  assert.equal((await a.post('/api/club/xp', { pack: 'xp100' })).status, 404, 'no MW route');
  await s.close();
});

