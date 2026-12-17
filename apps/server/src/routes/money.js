// Money and launch (group 8): the shop, Paystack checkout and webhook, redeem codes, retiring a club,
// and the owner's payments and codes.
const { cookieHeader } = require('../http');

module.exports = (ctx) => {
  const { money: M, cfg } = ctx;
  const post = (fn, max = 20, key = 'money') => ({ limit: { key, max, windowMs: 60_000 }, handler: ({ account, body, idemKey }) => fn(account, body || {}, idemKey) });
  return {
    'GET /api/pay/shop': { handler: ({ account, country }) => M.shop(account, { country }) },
    'POST /api/pay/currency': post(M.setCurrency),
    'POST /api/pay/start': { limit: { key: 'pay', max: 10, windowMs: 60_000 }, handler: ({ account, body, country, req }) => M.start(account, body || {}, { country, host: req.headers.host }) },
    'GET /api/pay/status': { handler: ({ account, url }) => M.status(account, { reference: url.searchParams.get('reference') }) },
    'GET /api/pay/history': { handler: ({ account }) => M.myPayments(account) },
    // Paystack calls this; the signature over the raw body is what's trusted, not a session
    'POST /api/pay/webhook': { auth: false, handler: async ({ req, body, ip }) => {
      try { return await M.webhook(req.rawBody, req.headers['x-paystack-signature'], body); }
      catch (e) { if (e.code === 'forbidden' && ctx.security) ctx.security.note('bad_webhook', { ip, detail: String((body && body.event) || '').slice(0, 40) }); throw e; }
    } },
    'POST /api/redeem': { limit: { key: 'redeem', max: 10, windowMs: 3600_000, message: 'Too many tries. Wait an hour.' }, handler: ({ account, body, idemKey }) => M.redeem(account, body || {}, idemKey) },
    'POST /api/club/retire': { limit: { key: 'retire', max: 5, windowMs: 3600_000 }, handler: ({ account, body, res }) => M.retire(account, body || {}).then((r) => { res.setHeader('Set-Cookie', cookieHeader(cfg.cookieName, '', 0, cfg.cookieSecure)); return r; }) },
    'GET /api/owner/payments': { owner: true, handler: ({ url }) => M.ownerPayments({ month: url.searchParams.get('month') }) },
    'GET /api/owner/codes': { owner: true, handler: () => M.codeList() },
    'POST /api/owner/codes': { owner: true, handler: ({ body }) => M.codeCreate(body || {}) },
    'POST /api/owner/codes/off': { owner: true, handler: ({ body }) => M.codeOff(body || {}) },
  };
};
