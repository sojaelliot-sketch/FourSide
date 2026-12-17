// Builds the Fourside server: the API, the live channel, the timed jobs and the moderation bots.
// index.js starts it; the tests start it on a spare port with a throwaway data folder.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { GameError } = require('@volta/db');
const H = require('./http');
const { createLive } = require('./live');
const { createJobs } = require('./jobs');
const { createBots } = require('./bots');
const { createClubService } = require('./services/club');
const { createClubLifeService } = require('./services/clubLife');
const { createMusicService } = require('./services/music');
const { createMatchService } = require('./services/match');
const { createOnlineService } = require('./services/online');
const { createRosterService } = require('./services/roster');
const { createBalanceService } = require('./services/balance');
const { createAnalytics } = require('./services/analytics');
const { createAiManagers } = require('./services/aiManagers');
const { createShareService } = require('./services/share');
const { createMarketService } = require('./services/market');
const { createCompetitionsService } = require('./services/competitions');
const { createCeremonyService } = require('./services/ceremony');
const { createModesService } = require('./services/modes');
const { createCommunityService } = require('./services/community');
const { createMoneyService, createPaystack } = require('./services/money');
const { createMailer } = require('./services/mailer');
const { createSecurity } = require('./services/security');
const { createUsage } = require('./services/usage');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json',
  '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:", "img-src 'self' data: blob:", "media-src 'self' blob:",
  "connect-src 'self' ws: wss:", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
].join('; ');
// The game page is built from the design file, whose runtime turns the page's template and logic into code
// in the browser: it needs 'unsafe-eval' (still no inline or outside scripts).
const CSP_GAME = CSP.replace("script-src 'self'", "script-src 'self' 'unsafe-eval'");

/**
 * config: { publicDir, cookieSecure, trustProxy, ownerEmail, jobsTickMs, startJobs }
 */
function createApp({ db, config = {}, log = console }) {
  const cfg = { cookieName: 'volta_session', cookieSecure: false, trustProxy: false, ownerEmail: null, startJobs: true, ...config };
  const limiter = H.makeLimiter();
  const live = createLive({ db, cookieName: cfg.cookieName, log });
  const bots = createBots({ db, log });
  const security = createSecurity({ db, now: cfg.now || (() => Date.now()), log, flushMs: cfg.securityFlushMs != null ? cfg.securityFlushMs : 5000 });
  const usage = createUsage({ db, now: cfg.now || (() => Date.now()), log, flushMs: cfg.securityFlushMs != null ? cfg.securityFlushMs : 10_000 });
  if (cfg.now && db.store) db.store.clock = cfg.now;
  const roster = createRosterService({ db, rng: cfg.rng || Math.random, now: cfg.now || (() => Date.now()), allowNewPlayers: cfg.allowNewPlayers !== false, log });
  // The hand-made roster (~1,000 players) goes into the free-agent pool at start (cfg.roster; tests leave it off).
  const rosterReady = cfg.roster ? roster.load().catch((e) => { log.error('[roster] could not load the roster:', e); return null; }) : Promise.resolve(null);
  const balance = createBalanceService({ db, roster, rng: cfg.rng || Math.random, now: cfg.now || (() => Date.now()), log });
  const analytics = createAnalytics({ db, live, now: cfg.now || (() => Date.now()) });
  const club = createClubService({ db, roster, rng: cfg.rng || Math.random, now: cfg.now || (() => Date.now()) });
  const life = createClubLifeService({ db, roster, act: club.act, now: cfg.now || (() => Date.now()) });
  const music = createMusicService({ db, now: cfg.now || (() => Date.now()) });
  const match = createMatchService({ db, live, club, rng: cfg.rng || Math.random, now: cfg.now || (() => Date.now()), log, tickMs: cfg.matchTickMs || 100 });
  const online = createOnlineService({ db, live, club, match, rng: cfg.rng || Math.random, now: cfg.now || (() => Date.now()), log, tickMs: cfg.onlineTickMs || 250 });
  const market = createMarketService({ db, live, club, roster, rng: cfg.rng || Math.random, now: cfg.now || (() => Date.now()), log, tickMs: cfg.marketTickMs || 1000 });
  const comps = createCompetitionsService({ db, live, club, match, online, rng: cfg.rng || Math.random, now: cfg.now || (() => Date.now()), log, tickMs: cfg.compsTickMs || 5000, liveShow: !!cfg.liveShow });
  const community = createCommunityService({ db, live, club, match, comps, market, roster, rng: cfg.rng || Math.random, now: cfg.now || (() => Date.now()), log, tickMs: cfg.communityTickMs || 10_000 });
  const modes = createModesService({ db, club, match, rng: cfg.rng || Math.random, now: cfg.now || (() => Date.now()) });
  const ceremony = createCeremonyService({ db, live, comps, now: cfg.now || (() => Date.now()), log, tickMs: cfg.ceremonyTickMs || 5000 });
  const mailer = cfg.mailer || createMailer({ apiKey: cfg.resendKey || null, from: cfg.mailFrom || undefined, log });
  const paystack = cfg.paystack || (cfg.paystackSecret ? createPaystack({ secretKey: cfg.paystackSecret }) : null);
  const money = createMoneyService({ db, live, club, roster, mailer, paystack, currencies: cfg.currencies || ['NGN'], publicUrl: cfg.publicUrl || null, now: cfg.now || (() => Date.now()), log, tickMs: cfg.moneyTickMs || 60_000 });
  // AI managers (Dogara: ten) that keep the game lively. cfg.aiManagers = how many (0 = none; tests leave it off).
  const ai = createAiManagers({ db, live, club, match, comps, market, community, online, rng: cfg.rng || Math.random, now: cfg.now || (() => Date.now()), count: cfg.aiManagers || 0, log });
  const jobs = createJobs({ db, jobs: [...bots.jobs, ...club.jobs, ...life.jobs, ...online.jobs, ...roster.jobs, ...balance.jobs, ...market.jobs, ...comps.jobs, { name: 'security-tidy', at: '03:20', about: 'Clear suspicious-activity rows older than 60 days', run: () => security.prune() }], log, tickMs: cfg.jobsTickMs || 30_000 });
  const startedAt = Date.now();

  const share = createShareService({ db, club, publicDir: cfg.publicDir, publicUrl: cfg.publicUrl || null, now: cfg.now || (() => Date.now()) });
  const ctx = { security, usage, share, db, live, bots, jobs, club, life, music, match, online, roster, rosterReady, balance, analytics, ai, market, comps, ceremony, modes, community, money, mailer, limiter, cfg, startedAt, log };
  const routes = {};
  for (const mod of ['auth', 'inbox', 'reports', 'owner', 'club', 'match', 'online', 'market', 'comps', 'community', 'money', 'share', 'life', 'ceremony', 'modes']) {
    for (const [k, v] of Object.entries(require(`./routes/${mod}`)(ctx))) {
      if (routes[k]) throw new Error(`Route ${k} is defined twice (routes/${mod}.js)`);   // a second one would silently replace the first
      routes[k] = v;
    }
  }
  routes['GET /api/health'] = { auth: false, handler: () => ({ ok: !db.store.broken, uptimeSeconds: Math.round((Date.now() - startedAt) / 1000), online: live.onlineCount() }) };

  // Values the game's own pages never send: keys that try to reach object internals, minus or giant numbers, deep nesting.
  function hostile(body, depth = 0) {
    if (depth > 4) return true;
    if (Array.isArray(body)) return body.length > 200 || body.some((v) => v && typeof v === 'object' && hostile(v, depth + 1));
    if (!body || typeof body !== 'object') return false;
    for (const [k, v] of Object.entries(body)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return true;
      if (typeof v === 'number' && (!Number.isFinite(v) || Math.abs(v) > 1e9)) return true;
      if (typeof v === 'string' && v.length > 4000) return true;
      if (v && typeof v === 'object' && hostile(v, depth + 1)) return true;
    }
    return false;
  }

  async function handleApi(req, res, url) {
    res.setHeader('Cache-Control', 'no-store');
    const ip = H.clientIp(req, cfg.trustProxy);
    // an address the owner blocked gets nothing (the owner page lists it, with how often it came back)
    if (security.isBlocked(ip) && url.pathname !== '/api/pay/webhook') { security.note('blocked_hit', { ip }); return H.send(res, 403, { error: 'Access from your network is blocked. If this is a mistake, contact Fourside support.' }); }
    const route = routes[`${req.method} ${url.pathname}`];
    if (!route) { if (url.pathname.startsWith('/api/owner')) security.note('owner_probe', { ip, detail: url.pathname }); return H.send(res, 404, { error: 'Not found.' }); }
    if (req.method !== 'GET' && !H.sameOrigin(req)) { security.note('cross_site', { ip, detail: url.pathname + ' from ' + String(req.headers.origin || req.headers['sec-fetch-site'] || '').slice(0, 60) }); return H.send(res, 403, { error: 'Request refused.' }); }
    try {
      let account = null;
      if (route.auth !== false || route.optionalAuth) {
        account = await db.sessions.authenticate(H.readCookie(req, cfg.cookieName));
        if (!account && route.auth !== false) return H.send(res, 401, { error: 'Not signed in.' });
      }
      if (route.owner && (!account || account.role !== 'owner')) { security.note('owner_probe', { ip, accountId: account ? account.id : null, detail: url.pathname }); return H.send(res, 404, { error: 'Not found.' }); }
      usage.hit(url.pathname, account);
      // A ceiling for everyone on top of each route's own limit: far above what a person can tap,
      // low enough that a script can't flood the server.
      const caller = account ? account.id : H.clientIp(req, cfg.trustProxy);
      if (cfg.apiPerMinute !== 0 && !limiter.hit(`api:${caller}`, cfg.apiPerMinute || 600, 60_000)) { security.note('rate_limited', { ip, accountId: account ? account.id : null, detail: 'all requests' }); return H.send(res, 429, { error: 'Slow down a little and try again in a minute.' }); }
      if (req.method === 'POST' && cfg.apiPerMinute !== 0 && !limiter.hit(`post:${caller}`, Math.round((cfg.apiPerMinute || 600) / 4), 60_000)) { security.note('rate_limited', { ip, accountId: account ? account.id : null, detail: 'changes' }); return H.send(res, 429, { error: 'Slow down a little and try again in a minute.' }); }
      if (route.limit) {
        const who = account ? account.id : H.clientIp(req, cfg.trustProxy);
        if (!limiter.hit(`${route.limit.key}:${who}`, route.limit.max, route.limit.windowMs)) {
          security.note(route.limit.key === 'forgot' ? 'reset_spam' : 'rate_limited', { ip, accountId: account ? account.id : null, detail: route.limit.key });
          return H.send(res, 429, { error: route.limit.message || 'Slow down a little and try again in a minute.' });
        }
      }
      const body = req.method === 'POST' ? await H.readJson(req) : null;
      const idemKey = req.headers['idempotency-key'] || null;
      if (body && hostile(body)) security.note('bad_input', { ip, accountId: account ? account.id : null, detail: url.pathname });
      const out = await route.handler({ req, res, url, account, body, idemKey, ip, country: H.clientCountry(req) });
      if (!res.headersSent) H.send(res, (out && out.$status) || 200, out && out.$status ? out.body : out || { ok: true });
    } catch (err) {
      if (err.status === 413) { security.note('too_big', { ip: H.clientIp(req, cfg.trustProxy), detail: url.pathname }); res.setHeader('Connection', 'close'); }
      if (err instanceof GameError || err.status === 400 || err.status === 413) return H.send(res, err.status || 400, { error: err.message, code: err.code });
      log.error(`[api] ${req.method} ${url.pathname}:`, err);
      H.send(res, 500, { error: 'Something went wrong on our side. Please try again.' });
    }
  }

  const server = http.createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    // Pages may only run Fourside's own scripts: an injected <script> or onclick= does nothing.
    res.setHeader('Content-Security-Policy', /^\/game(\.html)?$/.test(req.url.split('?')[0]) ? CSP_GAME : CSP);
    if (cfg.cookieSecure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return handleApi(req, res, url);
    // The owner page exists only for the owner: everyone else gets the normal "page not found".
    if (/^\/owner(\.html|\.js|\.css)?$/.test(url.pathname)) {
      return db.sessions.authenticate(H.readCookie(req, cfg.cookieName)).catch(() => null)
        .then((a) => { if (!(a && a.role === 'owner') && url.pathname !== '/owner.css') security.note('owner_probe', { ip: H.clientIp(req, cfg.trustProxy), accountId: a ? a.id : null, detail: url.pathname }); serveStatic(req, a && a.role === 'owner' ? url.pathname : '/__no_such_page__', res); });
    }
    // A shared squad, score or goal: a public page with the card and a "Join Fourside" button.
    const sh = url.pathname.match(/^\/s\/([A-Za-z0-9_-]+)$/);
    if (sh) {
      return share.page(sh[1], req).then((html) => {
        if (!html) return serveStatic(req, '/__no_such_page__', res);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
        res.end(html);
      }).catch((e) => { log.error('[share page]', e); res.writeHead(500); res.end(); });
    }
    if (url.pathname === '/share.html') return serveStatic(req, '/__no_such_page__', res);   // only through /s/<id>
    serveStatic(req, url.pathname, res);
  });
  // slow or stuck connections are dropped instead of tying the server up
  server.headersTimeout = 15_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 10_000;
  live.attach(server);

  // Static files: compressed when the browser accepts it, cached briefly (Cloudflare caches in front later).
  function serveStatic(req, urlPath, res) {
    const dir = cfg.publicDir;
    let rel;
    try { rel = decodeURIComponent(urlPath); } catch { res.writeHead(400); return res.end(); }
    let file = path.join(dir, rel === '/' ? 'index.html' : rel);
    if (!file.startsWith(dir + path.sep)) { res.writeHead(403); return res.end(); }
    if (!path.extname(file)) file += '.html';   // /signup -> signup.html
    fs.readFile(file, (err, data) => {
      if (err) {
        return fs.readFile(path.join(dir, '404.html'), (e2, page) => {
          res.writeHead(404, { 'Content-Type': e2 ? 'text/plain' : 'text/html; charset=utf-8' });
          res.end(e2 ? 'Not found' : page);
        });
      }
      const ext = path.extname(file);
      const headers = { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300' };
      if (/\bgzip\b/.test(req.headers['accept-encoding'] || '') && /^(\.html|\.css|\.js|\.svg|\.json)$/.test(ext) && data.length > 1024) {
        headers['Content-Encoding'] = 'gzip';
        headers.Vary = 'Accept-Encoding';
        data = zlib.gzipSync(data);
      }
      // songs and videos: byte ranges, so phones (Safari needs them) can stream, seek and never stall at a point
      if (/^\.(mp3|mp4|m4a|ogg|webm)$/.test(ext)) {
        headers['Accept-Ranges'] = 'bytes';
        const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
        if (m) {
          let a = m[1] === '' ? data.length - Number(m[2]) : Number(m[1]);
          let b = m[1] === '' || m[2] === '' ? data.length - 1 : Math.min(Number(m[2]), data.length - 1);
          a = Math.max(0, a);
          if (a > b || a >= data.length) { res.writeHead(416, { 'Content-Range': `bytes */${data.length}` }); return res.end(); }
          res.writeHead(206, { ...headers, 'Content-Range': `bytes ${a}-${b}/${data.length}`, 'Content-Length': b - a + 1 });
          return res.end(req.method === 'HEAD' ? undefined : data.subarray(a, b + 1));
        }
        headers['Content-Length'] = data.length;
      }
      res.writeHead(200, headers);
      res.end(data);
    });
  }

  // Passing joined the player stats in phase 10: players saved before then get theirs once, the roster's own value when he has one
  async function addPassing() {
    const fromRoster = new Map(require('@volta/game-core/src/data/roster.json').players.filter((r) => r.stats && r.stats.passing != null).map((r) => [r.rosterId, r.stats.passing]));
    const n = await db.store.transaction((tx) => {
      let k = 0;
      for (const p of tx.find('players', (x) => x.role !== 'goalkeeper' && x.stats && x.stats.passing == null)) {
        const v = (p.rosterId && fromRoster.get(p.rosterId)) || require('@volta/game-core').players.passingFor(p);
        tx.update('players', p.id, { stats: { ...p.stats, passing: v } }); k++;
      }
      return k;
    });
    if (n) log.log(`[players] gave ${n} player(s) a passing stat.`);
  }

  async function start(port) {
    await rosterReady;
    await addPassing().catch((e) => log.error('[players] passing:', e));
    if (cfg.ownerEmail) {
      const o = await db.accounts.setRoleByEmail(cfg.ownerEmail, 'owner');
      log.log(o ? `Owner account: ${o.email}` : `Owner email ${cfg.ownerEmail} has no account yet: it becomes the owner when it signs up.`);
    }
    const added = !cfg.seedSongs ? 0 : await music.seed(path.join(cfg.publicDir || '', 'music', 'songs.json')).catch((e) => { log.error('[music] songs.json:', e.message); return 0; });
    if (added) log.log(`Added ${added} song(s) from music/songs.json.`);
    await new Promise((resolve, reject) => {
      const onError = (e) => { server.off('listening', onOk); reject(e); };
      const onOk = () => { server.off('error', onError); resolve(); };
      server.once('error', onError);
      server.once('listening', onOk);
      server.listen(port);
    });
    const cut = await match.recover();
    if (cut) log.log(`Finished ${cut} match(es) that a restart cut off.`);
    const so = await online.recover();
    if (so) log.log(`Called off ${so} shootout(s) that a restart cut off; stakes returned.`);
    if (cfg.aiManagers) { await ai.ensure(); ai.startTimer(cfg.aiTickMs || 60_000); log.log(`${cfg.aiManagers} AI managers are in the game.`); }
    if (cfg.startJobs) await jobs.start();
    return server.address().port;
  }

  async function stop() {
    ai.stop();
    jobs.stop();
    match.stop();
    online.stop();
    market.stop();
    comps.stop();
    ceremony.stop();
    community.stop();
    money.stop();
    limiter.stop();
    security.stop(); usage.stop();
    await security.flush().catch(() => {}); await usage.flush().catch(() => {});
    live.close();
    await new Promise((r) => server.close(() => r()));
  }

  return { security, usage, share, server, live, bots, jobs, club, life, music, match, online, roster, balance, analytics, ai, market, comps, ceremony, community, money, mailer, routes, start, stop, ctx };
}

module.exports = { createApp };
