// Security watch (Dogara, 2026-12-17: "make the website hard to hack ... add suspicious activity in the analysis place").
//
// - note(kind, ...) records something suspicious: a wrong password, a flood of requests, another site trying to act
//   for a player, someone poking at the owner area, a forged payment message... Notes are counted in memory and
//   written every few seconds, one row per kind + address + account + Lagos day, so a flood can't flood the database.
// - Addresses are never stored in full: only a hash (to group and block) and a masked form (102.89.x.x) to read.
// - The owner can block an address (by its hash) for some hours or for good; blocked addresses get nothing.
// - signedIn() spots a sign-in from a network the account has never used and tells the player in their inbox.
// - risk scores add up the weights below, so the owner sees the worst addresses and accounts first.
const crypto = require('node:crypto');
const { time: { lagosDay } } = require('@volta/game-core');

const KINDS = {
  login_fail: { w: 1, label: 'Wrong password', about: 'Someone typed a wrong email or password.' },
  login_locked: { w: 6, label: 'Password guessing', about: 'Too many wrong passwords in a row, so sign-ins were paused for 15 minutes.' },
  suspended_try: { w: 3, label: 'Suspended account tried to sign in', about: 'A suspended manager tried to get back in.' },
  signup_burst: { w: 8, label: 'Too many sign-ups', about: 'One address tried to make lots of clubs in a few minutes.' },
  many_accounts: { w: 5, label: 'Several clubs, one network', about: 'Three or more clubs were made from the same address (can be a shared phone network, or someone farming accounts).' },
  rate_limited: { w: 3, label: 'Request flood', about: 'More requests than a person can tap, so the server slowed them down.' },
  cross_site: { w: 6, label: 'Another site tried to act', about: 'A request came from another website, trying to act for a signed-in player. It was refused.' },
  owner_probe: { w: 8, label: 'Owner area probe', about: 'Someone who is not the owner tried the owner area. They got "page not found".' },
  bad_webhook: { w: 10, label: 'Forged payment message', about: 'A payment message without Paystack\'s signature. Nobody was credited.' },
  too_big: { w: 3, label: 'Oversized request', about: 'A request far bigger than the game ever sends. It was refused.' },
  bad_input: { w: 1, label: 'Odd input', about: 'A request with values the game never sends (minus numbers, huge numbers, wrong types).' },
  reset_spam: { w: 3, label: 'Password reset spam', about: 'Lots of "forgot password" requests from one address.' },
  blocked_hit: { w: 1, label: 'Blocked address came back', about: 'An address you blocked tried again and got nothing.' },
  new_signin: { w: 0, label: 'Sign-in from a new network', about: 'A manager signed in from a network they never used before. They were told in their inbox.' },
};

const hashIp = (ip) => crypto.createHash('sha256').update('volta-ip:' + String(ip || '')).digest('hex').slice(0, 24);
function maskIp(ip) {
  const s = String(ip || '').replace(/^::ffff:/, '');
  if (/^\d+\.\d+\.\d+\.\d+$/.test(s)) return s.split('.').slice(0, 2).join('.') + '.x.x';
  if (s.includes(':')) return s.split(':').slice(0, 3).join(':') + ':…';
  return s ? 'local' : 'unknown';
}

function createSecurity({ db, now = () => Date.now(), log = console, flushMs = 5000 } = {}) {
  const pending = new Map();
  let blocks = new Map();   // ipHash -> { until, reason, mask, at }
  const loadBlocks = () => {
    const r = db.store.get('gameSettings', 'ipBlocks');
    blocks = new Map(((r && r.list) || []).map((b) => [b.hash, b]));
  };
  loadBlocks();

  function note(kind, { ip = null, accountId = null, detail = null, n = 1 } = {}) {
    if (!KINDS[kind]) return;
    const t = now(), day = lagosDay(t), h = ip ? hashIp(ip) : '-';
    const key = `${day}|${kind}|${h}|${accountId || '-'}`;
    const p = pending.get(key) || { kind, day, ipHash: ip ? h : null, ipMask: ip ? maskIp(ip) : null, accountId, count: 0, first: t, last: t, detail: null };
    p.count += n; p.last = t;
    if (detail) p.detail = String(detail).slice(0, 160);
    pending.set(key, p);
  }

  async function flush() {
    if (!pending.size) return;
    const items = [...pending.entries()]; pending.clear();
    try {
      await db.store.transaction((tx) => {
        for (const [key, p] of items) {
          const id = 'se_' + crypto.createHash('sha1').update(key).digest('hex').slice(0, 20);
          const cur = tx.get('secEvents', id);
          if (cur) tx.update('secEvents', id, { count: cur.count + p.count, last: new Date(p.last).toISOString(), detail: p.detail || cur.detail || null });
          else tx.insert('secEvents', id, { kind: p.kind, day: p.day, ipHash: p.ipHash, ipMask: p.ipMask, accountId: p.accountId || null, count: p.count, first: new Date(p.first).toISOString(), last: new Date(p.last).toISOString(), detail: p.detail });
        }
      });
    } catch (e) { log.error('[security] flush', e.message); }
  }
  const timer = flushMs > 0 ? setInterval(() => { flush(); }, flushMs) : null;
  if (timer && timer.unref) timer.unref();

  /** Old rows go after 60 days (run by the nightly housekeeping job). */
  async function prune() {
    const cut = lagosDay(now() - 60 * 86400_000);
    await db.store.transaction((tx) => { for (const r of tx.find('secEvents', (x) => x.day < cut)) tx.remove('secEvents', r.id); });
  }

  function isBlocked(ip) {
    if (!ip || !blocks.size) return false;
    const b = blocks.get(hashIp(ip));
    if (!b) return false;
    if (b.until && Date.parse(b.until) <= now()) return false;
    return true;
  }

  async function saveBlocks() {
    const list = [...blocks.values()].filter((b) => !b.until || Date.parse(b.until) > now());
    await db.store.transaction((tx) => {
      const doc = { at: new Date(now()).toISOString(), list };
      if (tx.get('gameSettings', 'ipBlocks')) tx.update('gameSettings', 'ipBlocks', doc); else tx.insert('gameSettings', 'ipBlocks', doc);
    });
    loadBlocks();
  }
  /** Block by hash (the owner page only ever sees hashes and masks). ownerIp can't be blocked: no locking yourself out. */
  async function block({ hash, hours = 24, reason = '', ownerIp = null }) {
    hash = String(hash || '');
    if (!/^[a-f0-9]{24}$/.test(hash)) throw Object.assign(new Error('Pick an address from the list.'), { status: 400 });
    if (ownerIp && hashIp(ownerIp) === hash) throw Object.assign(new Error('That is the address you are using right now, so it can\'t be blocked.'), { status: 400 });
    const h = Number(hours);
    const ev = db.store.findOne('secEvents', (x) => x.ipHash === hash);
    blocks.set(hash, { hash, mask: ev ? ev.ipMask : 'unknown', reason: String(reason || '').slice(0, 120), at: new Date(now()).toISOString(), until: h > 0 ? new Date(now() + Math.min(h, 24 * 365) * 3600_000).toISOString() : null });
    await saveBlocks();
    return { blocked: hash };
  }
  async function unblock({ hash }) { blocks.delete(String(hash || '')); await saveBlocks(); return { unblocked: hash }; }

  /** After a good sign-in: is this a network the account has used before? If not (and it isn't the first), tell them. */
  async function signedIn(account, ip, userAgent) {
    if (!account || !ip) return;
    const h = hashIp(ip), id = 'kd_' + account.id;
    const ua = String(userAgent || '');
    const device = /iPad|Tablet/i.test(ua) ? 'tablet' : /Mobi|Android|iPhone/i.test(ua) ? 'phone' : 'computer';
    let isNew = false;
    await db.store.transaction((tx) => {
      const cur = tx.get('knownDevices', id);
      const at = new Date(now()).toISOString();
      if (!cur) { tx.insert('knownDevices', id, { accountId: account.id, at, nets: [h] }); return; }
      if (cur.nets.includes(h)) { tx.update('knownDevices', id, { at }); return; }
      isNew = true;
      tx.update('knownDevices', id, { at, nets: [...cur.nets, h].slice(-12) });
      db.notifications.addTx(tx, account.id, { kind: 'system', title: 'New sign-in to your club', body: `Someone signed in on a ${device} from a network you haven't used before (${maskIp(ip)}). If that was you, all good. If not, change your password in Settings now: it signs everyone else out.` });
    });
    if (isNew) note('new_signin', { ip, accountId: account.id, detail: device });
  }

  /** Accounts made from the same network (signupIp is the same hash the accounts table keeps). */
  function sameNetworkCount(ip) {
    const h = crypto.createHash('sha256').update('volta-ip:' + ip).digest('hex');
    return db.store.count('accounts', (a) => a.signupIp === h);
  }

  /** Everything the owner's "Suspicious activity" tab shows. */
  function view({ days = 14 } = {}) {
    const t = now(), from = lagosDay(t - (days - 1) * 86400_000), today = lagosDay(t);
    const rows = db.store.find('secEvents', (x) => x.day >= from);
    const dayList = []; for (let i = days - 1; i >= 0; i--) dayList.push(lagosDay(t - i * 86400_000));
    const name = (accountId) => { if (!accountId) return null; const c = db.clubs.getClubForAccount(accountId); const a = db.store.get('accounts', accountId); return { id: accountId, club: c ? c.name : '(no club)', status: a ? a.status : 'gone', role: a ? a.role : null }; };
    const byKind = {}, perDay = {}, ips = {}, accs = {};
    for (const r of rows) {
      const k = KINDS[r.kind] || { w: 1 };
      byKind[r.kind] = (byKind[r.kind] || 0) + r.count;
      if (k.w > 0) perDay[r.day] = (perDay[r.day] || 0) + r.count;
      const score = Math.min(60, k.w * Math.min(r.count, 10) + (r.count > 10 ? Math.log2(r.count / 10) * k.w : 0));
      if (r.ipHash && k.w > 0) {
        const o = ips[r.ipHash] || (ips[r.ipHash] = { hash: r.ipHash, mask: r.ipMask, score: 0, events: 0, kinds: {}, last: r.last, accounts: new Set() });
        o.score += score; o.events += r.count; o.kinds[r.kind] = (o.kinds[r.kind] || 0) + r.count; if (r.last > o.last) o.last = r.last; if (r.accountId) o.accounts.add(r.accountId);
      }
      if (r.accountId && k.w > 0) {
        const o = accs[r.accountId] || (accs[r.accountId] = { score: 0, events: 0, kinds: {}, last: r.last });
        o.score += score; o.events += r.count; o.kinds[r.kind] = (o.kinds[r.kind] || 0) + r.count; if (r.last > o.last) o.last = r.last;
      }
    }
    const level = (s) => (s >= 40 ? 'high' : s >= 15 ? 'medium' : 'low');
    const topIps = Object.values(ips).sort((a, b) => b.score - a.score).slice(0, 25).map((o) => ({ ...o, score: Math.round(o.score), level: level(o.score), accounts: [...o.accounts].slice(0, 5).map(name), blocked: isBlocked2(o.hash) }));
    const topAccounts = Object.entries(accs).sort((a, b) => b[1].score - a[1].score).slice(0, 20).map(([id, o]) => ({ ...name(id), ...o, score: Math.round(o.score), level: level(o.score) }));
    const recent = rows.filter((r) => (KINDS[r.kind] || {}).w !== undefined).sort((a, b) => (b.last > a.last ? 1 : -1)).slice(0, 60)
      .map((r) => ({ kind: r.kind, label: (KINDS[r.kind] || {}).label || r.kind, count: r.count, last: r.last, ipMask: r.ipMask, ipHash: r.ipHash, account: name(r.accountId), detail: r.detail }));
    const todayCount = rows.filter((r) => r.day === today && (KINDS[r.kind] || {}).w > 0).reduce((a, r) => a + r.count, 0);
    const high = topIps.filter((o) => o.level === 'high' && !o.blocked).length;
    const openCoinFlags = db.moderation ? db.moderation.flags((f) => f.status === 'open').length : 0;
    const verdict = high ? { level: 'high', text: `${high} address${high === 1 ? '' : 'es'} look${high === 1 ? 's' : ''} like an attack. Check the top of the list and block if it isn't a real player.` }
      : todayCount > 200 ? { level: 'medium', text: 'Busier than usual today, but nothing has got through. The limits are doing their job.' }
      : { level: 'calm', text: 'Calm. Nothing unusual is getting through; the guards below are all on.' };
    return {
      generatedAt: new Date(t).toISOString(), days: dayList, verdict, today: todayCount, openFlags: openCoinFlags,
      perDay: dayList.map((d) => perDay[d] || 0),
      byKind: Object.entries(byKind).map(([kind, count]) => ({ kind, count, label: (KINDS[kind] || {}).label || kind, about: (KINDS[kind] || {}).about || '', weight: (KINDS[kind] || {}).w || 0 })).sort((a, b) => b.count - a.count),
      topIps, topAccounts, recent,
      blocked: [...blocks.values()].filter((b) => !b.until || Date.parse(b.until) > t),
      guards: GUARDS,
    };
  }
  const isBlocked2 = (hash) => { const b = blocks.get(hash); return !!(b && (!b.until || Date.parse(b.until) > now())); };

  return { note, flush, prune, isBlocked, block, unblock, signedIn, sameNetworkCount, view, hashIp, maskIp, KINDS, stop: () => timer && clearInterval(timer) };
}

// What protects the site, shown on the owner page so it's clear what is already on.
const GUARDS = [
  'Passwords are stored scrambled (scrypt) and never readable, not even by you.',
  'Sign-ins pause after 10 wrong passwords per email or 30 per network in 15 minutes.',
  'Session cookies are HttpOnly and SameSite: scripts and other sites can\'t read or use them.',
  'Other websites can\'t act for a signed-in player (origin and fetch-site checks on every change).',
  'Every page only runs Fourside\'s own scripts (Content Security Policy), and can\'t be framed by other sites.',
  'Every player has a request ceiling per minute; floods are slowed and recorded here.',
  'Requests over 10 KB are refused; numbers and ids are checked on the server, never trusted from the page.',
  'Payments are only credited from messages signed by Paystack.',
  'The owner area answers "page not found" to everyone else.',
  'A sign-in from a new network tells the player, and a new password signs out every other device.',
];

module.exports = { createSecurity, KINDS, hashIp, maskIp };
