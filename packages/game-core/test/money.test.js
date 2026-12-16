const test = require('node:test');
const assert = require('node:assert/strict');
const { money: K } = require('..');

test('money rules: currency choice, products in minor units, plan changes, code checks', () => {
  assert.equal(K.currencyFor({ country: 'GH', enabled: ['NGN', 'GHS'] }), 'GHS');
  assert.equal(K.currencyFor({ country: 'GH', enabled: ['NGN'] }), 'NGN');
  assert.equal(K.currencyFor({ country: 'NG', choice: 'GHS', enabled: ['NGN', 'GHS'] }), 'GHS');
  assert.equal(K.currencyFor({ country: 'US', enabled: ['NGN', 'USD'] }), 'NGN', 'no country match: the first one on');
  assert.equal(K.product('mw:6000', 'NGN').minor, 245000);
  assert.equal(K.product('plan:3:year', 'NGN').price, 75000);
  assert.equal(K.product('mw:7', 'NGN'), null);
  assert.equal(K.product('plan:2:week', 'NGN'), null);
  // every bundle is cheaper per MW than the one before
  for (const cur of Object.keys(K.CURRENCIES)) {
    const per = K.BUNDLES.map((b) => b.price[cur] / b.mw);
    for (let i = 1; i < per.length; i++) assert.ok(per[i] <= per[i - 1], `${cur} bundle ${i}`);
  }
  const now = Date.parse('2026-12-15T12:00:00Z'), D = 86400_000;
  const same = K.planAfter({ tier: 2, until: new Date(now + 10 * D).toISOString() }, { tier: 2, days: 30 }, now);
  assert.equal(Date.parse(same.until), now + 40 * D);
  assert.equal(K.planAfter({ tier: 3, until: new Date(now + 10 * D).toISOString() }, { tier: 1, days: 30 }, now).ok, false);
  const up = K.planAfter({ tier: 1, until: new Date(now + 10 * D).toISOString() }, { tier: 3, days: 30 }, now);
  assert.equal(Date.parse(up.until), now + 30 * D + Math.floor(10 * D * 1500 / 7500), 'unused Club days carry over at their value');
  assert.equal(K.checkCodeSpec({ code: 'abc', kind: 'mw', mw: 10 }).ok, false);
  assert.equal(K.checkCodeSpec({ code: 'launch-500', kind: 'mw', mw: 500 }).spec.code, 'LAUNCH-500');
  assert.equal(K.checkCodeSpec({ code: 'PROWEEK', kind: 'plan', tier: 2, days: 7 }).ok, true);
});
