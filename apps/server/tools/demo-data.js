#!/usr/bin/env node
// Fills a NEW, EMPTY data folder with six months of made-up activity, so the owner page can be seen
// with numbers in it. Never point it at the live data folder: it refuses a folder that has data.
//
//   node apps/server/tools/demo-data.js /tmp/volta-demo
//   DATA_DIR=/tmp/volta-demo OWNER_EMAIL=owner@volta.demo npm start      (log in: owner@volta.demo / owner-demo-2026)
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { openDb } = require('@volta/db');
const { newId } = require('@volta/db/src/ids');
const { createApp } = require('../src/app');

const dir = process.argv[2];
if (!dir) { console.error('Give an empty folder: node apps/server/tools/demo-data.js /tmp/volta-demo'); process.exit(1); }
if (fs.existsSync(dir) && fs.readdirSync(dir).some((f) => f.endsWith('.json'))) { console.error(`${dir} already has data. Use a new, empty folder.`); process.exit(1); }
fs.mkdirSync(dir, { recursive: true });

let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (xs) => xs[Math.floor(rnd() * xs.length)];
const DAY = 86_400_000;
const NOW = Date.now();
const iso = (t) => new Date(t).toISOString();
const quiet = { log() {}, error: console.error };

(async () => {
  const db = openDb({ dir: path.resolve(dir), backupEveryHours: 0 });
  const app = createApp({ db, log: quiet, config: { publicDir: path.resolve(__dirname, '../../web/public'), startJobs: false, roster: true, ownerEmail: 'owner@volta.demo', matchTickMs: 1e9, onlineTickMs: 1e9, marketTickMs: 1e9, compsTickMs: 1e9, communityTickMs: 1e9, moneyTickMs: 1e9 } });
  await app.ctx.rosterReady;
  await db.accounts.signUp({ email: 'owner@volta.demo', password: 'owner-demo-2026', clubName: 'Fourside HQ', ip: '10.0.0.1' });
  await db.accounts.setRoleByEmail('owner@volta.demo', 'owner');

  // Managers joining over six months, more each month
  const perMonth = [22, 38, 61, 94, 138, 117];
  const COUNTRIES = ['NG', 'NG', 'NG', 'NG', 'NG', 'NG', 'GH', 'GH', 'KE', 'ZA', 'CM', 'SN', 'US', 'GB'];
  const WORDS = ['Lagos', 'Ikeja', 'Abuja', 'Kano', 'Accra', 'Delta', 'Harbour', 'Savannah', 'Coast', 'Eko', 'Ibadan', 'Enugu', 'Jos', 'Benin', 'Kaduna', 'Owerri', 'Calabar', 'Warri', 'Ilorin', 'Akure'];
  const ENDS = ['FC', 'United', 'Stars', 'Rovers', 'City', 'Athletic', 'Comets', 'Royals', 'Lions', 'Eagles', 'Wolves', 'Rangers'];
  const managers = [];
  const used = new Set(['Fourside HQ']);
  let n = 0;
  for (let m = 0; m < 6; m++) {
    const start = NOW - (5 - m) * 30.4 * DAY - 15 * DAY, end = Math.min(NOW - DAY / 4, start + 30.4 * DAY);
    for (let i = 0; i < perMonth[m]; i++) {
      let name; do { name = `${pick(WORDS)} ${pick(ENDS)}`; if (used.has(name)) name += ' ' + int(2, 99); } while (used.has(name)); used.add(name);
      const { account } = await db.accounts.signUp({ email: `manager${++n}@volta.demo`, password: 'demo-password-1', clubName: name, ip: `10.1.${n >> 8}.${n & 255}` });
      managers.push({ id: account.id, clubId: account.clubId, joined: start + rnd() * (end - start), country: pick(COUNTRIES), keen: rnd() });
    }
    process.stdout.write(`.`);
  }

  const S = db.store;
  const patch = (name, id, fields) => Object.assign(S.data[name].get(id), fields);
  // what signing up wrote "now" (welcome coins, the first session, notes) moves back to the day they joined
  const joinedOf = new Map(managers.flatMap((m) => [[m.id, m.joined], [m.clubId, m.joined]]));
  for (const name of ['coinLedger', 'sessions', 'notifications', 'players']) {
    for (const doc of S.data[name].values()) { const j = joinedOf.get(doc.accountId) || joinedOf.get(doc.clubId); if (j) { doc.createdAt = iso(j); if (name === 'sessions') doc.lastSeenAt = iso(j); } }
  }
  // Plans: most stay Free
  for (const m of managers) {
    patch('accounts', m.id, { createdAt: iso(m.joined) });
    const r = rnd(); const tier = r < 0.72 ? 0 : r < 0.88 ? 1 : r < 0.97 ? 2 : 3;
    patch('clubs', m.clubId, { createdAt: iso(m.joined), country: m.country, subTier: tier, coins: int(80, 9000) });
    m.tier = tier;
  }

  // Their activity: sessions, matches, coins, payments, posts, chat, reports
  const rows = { sessions: [], matches: [], coinLedger: [], payments: [], posts: [], chat: [], reports: [], modActions: [], flags: [], feedback: [], sales: [] };
  const KINDS = ['quick', 'quick', 'quick', 'division', 'division', 'online', 'shootout'];
  const EARN = ['match:win', 'match:draw', 'match:play', 'mission:daily', 'daily:claim', 'market:sale', 'award:potm', 'event:drop', 'invite:bonus'];
  const SPEND = ['market:buy', 'market:house', 'shop:item', 'pack:open', 'stadium:upgrade', 'train:player', 'match:entry', 'gift:fee'];
  let lastLeft = null;
  for (const m of managers) {
    const lastDay = NOW - (m.keen < 0.25 ? int(20, 90) : 0) * DAY;   // a quarter drift away
    for (let t = m.joined; t < Math.min(NOW, lastDay); t += DAY) {
      if (rnd() > 0.2 + m.keen * 0.65) continue;
      const at = t + rnd() * DAY * 0.9; if (at > NOW) break;
      rows.sessions.push({ accountId: m.id, createdAt: iso(at), expiresAt: iso(at + 30 * DAY), lastSeenAt: iso(at), userAgent: null });
      for (let k = int(1, 4); k > 0; k--) {
        const ms = at + k * 900_000, g1 = int(0, 4), g2 = int(0, 3);
        rows.matches.push({ clubId: m.clubId, accountId: m.id, kind: pick(KINDS), difficulty: 'Medium', status: 'done', seed: int(1, 1e9), day: iso(ms).slice(0, 10), startedAt: iso(ms), endedAt: iso(ms + 360_000), score: [g1, g2], result: g1 > g2 ? 'win' : g1 === g2 ? 'draw' : 'loss', createdAt: iso(ms) });
        rows.coinLedger.push({ clubId: m.clubId, delta: int(40, 260), balanceAfter: 500, reason: pick(EARN), createdAt: iso(ms + 400_000) });
        if (rnd() < 0.55) rows.coinLedger.push({ clubId: m.clubId, delta: -int(30, 420), balanceAfter: 300, reason: pick(SPEND), createdAt: iso(ms + 500_000) });
      }
      if (rnd() < 0.08) rows.posts.push({ clubId: m.clubId, accountId: m.id, text: 'What a game!', hypes: [], hidden: false, createdAt: iso(at + 600_000) });
      for (let c = rnd() < 0.3 ? int(1, 6) : 0; c > 0; c--) rows.chat.push({ room: 'lounge', clubId: m.clubId, accountId: m.id, text: 'gg', hidden: false, createdAt: iso(at + c * 60_000) });
      if (rnd() < 0.006) {
        rows.reports.push({ reporterId: m.id, targetAccountId: lastLeft, targetType: 'message', targetId: newId(), reason: pick(['abuse', 'spam', 'cheating']), details: 'Kept insulting people in the Lounge.', status: rnd() < 0.75 ? 'actioned' : 'escalated', createdAt: iso(at) });
        rows.modActions.push({ actor: 'bot:referee', action: pick(['warn', 'mute', 'hide', 'dismiss']), accountId: lastLeft, reason: 'Report checked by the referee bot', createdAt: iso(at + 60_000) });
      }
      if (rnd() < 0.01) rows.modActions.push({ actor: pick(['bot:chat', 'bot:chat', 'bot:referee']), action: 'hide', accountId: m.id, reason: 'Message hidden: bad language', createdAt: iso(at) });
      if (rnd() < 0.002) rows.flags.push({ actor: pick(['bot:coins', 'bot:alts', 'bot:market']), kind: pick(['coins', 'alt', 'coins']), accountId: m.id, summary: `${int(9, 30)},${int(100, 999)} MW earned in 24 hours`, status: 'open', createdAt: iso(at) });
      if (rnd() < 0.05) rows.sales.push({ playerId: newId(), fromClubId: null, toClubId: m.clubId, price: int(40, 3000), via: pick(['house', 'house', 'listing', 'pack', 'pack', 'auction', 'offer', 'agent', 'quick_sell']), name: 'x', createdAt: iso(at + 700_000) });
    }
    lastLeft = m.id;
    // payments: paying managers pay most months they're around
    if (m.tier > 0 || rnd() < 0.12) {
      for (let t = m.joined + 2 * DAY; t < Math.min(NOW, lastDay); t += 30 * DAY) {
        const plan = m.tier > 0 && rnd() < 0.7;
        const tier = m.tier || 1;
        const price = plan ? [0, 1500, 3500, 7000][tier] : pick([500, 1150, 2450, 5500]);
        rows.payments.push({ accountId: m.id, clubId: m.clubId, product: plan ? `plan:${tier}:month` : `mw:${price}`, label: plan ? ['', 'Club', 'Pro', 'Legend'][tier] + ' plan, 30 days' : `${price} MW`, currency: 'NGN', amount: price * 100, reference: 'demo-' + newId(), status: rnd() < 0.93 ? 'paid' : pick(['failed', 'pending']), tier: plan ? tier : null, paidAt: iso(t), createdAt: iso(t) });
      }
    }
  }
  rows.feedback.push(
    { accountId: managers[3].id, text: 'Please add a dark-mode match view and more celebrations.', status: 'new', createdAt: iso(NOW - 2 * DAY) },
    { accountId: managers[40].id, text: 'Can the league start on Saturdays too?', status: 'new', createdAt: iso(NOW - DAY) },
    { accountId: managers[90].id, text: 'Love the Zaylevelton song in the menu!', status: 'planned', createdAt: iso(NOW - 5 * DAY) });
  // the last week: recent sign-ins for the keen ones
  for (const m of managers) if (m.keen > 0.5) { const t = NOW - rnd() * 6 * DAY; rows.sessions.push({ accountId: m.id, createdAt: iso(t), expiresAt: iso(t + 30 * DAY), lastSeenAt: iso(t), userAgent: null }); patch('accounts', m.id, { lastLoginAt: iso(t) }); }
    else patch('accounts', m.id, { lastLoginAt: iso(Math.min(NOW - 8 * DAY, m.joined + 10 * DAY)) });

  for (const [name, list] of Object.entries(rows)) {
    const col = S.data[name];
    for (const doc of list) { const id = newId(); col.set(id, { ...doc, id, updatedAt: doc.createdAt }); }
  }
  // players: most of the roster has gone to clubs (squads, packs, the market), leaving the pool low
  const pool = S.find('players', (p) => p.rosterId && !p.clubId);
  const clubs = managers.map((m) => m.clubId);
  for (const p of pool.slice(0, 830)) patch('players', p.id, { clubId: pick(clubs) });
  for (const name of Object.keys(S.data)) S._saveCollection(name);

  // the balance bot notices and tops the market up (twice: 100 at most an hour)
  await app.balance.run();
  await app.balance.run();
  // a couple of redeem codes made from the owner page
  await app.money.codeCreate({ code: 'LAUNCH-500', kind: 'mw', mw: 500, maxUses: 1000 });
  await app.money.codeCreate({ code: 'PRO-WEEK', kind: 'plan', tier: 2, days: 7, maxUses: 50 });
  await db.close();
  console.log(`\nDemo data in ${dir}: ${managers.length} managers, ${rows.matches.length} matches, ${rows.payments.length} payments.`);
  console.log('Owner login: owner@volta.demo / owner-demo-2026');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
