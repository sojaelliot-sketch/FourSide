// AI managers: a set number of made-up managers (Dogara: ten) who make the game feel alive.
// Each has a character: when they're usually on, how often they play, trade, train, chat and post.
// They come online in sessions like a person (a few times a day, 10-40 minutes), do one thing at a
// time with pauses in between, and go offline again. They use the same game actions as everyone,
// so they follow every rule (coins, the market window, no duplicate players).
// The owner page shows each one, what it did, and can switch them on or off.
const { GameError } = require('@volta/db');
const { newId } = require('@volta/db/src/ids');
const { newClubRecord, freeRefCode } = require('@volta/db/src/clubs');
const { time, club: CL, players: P } = require('@volta/game-core');

const MIN = 60_000;
// Ten characters. hours = Lagos hours they're usually on; the numbers are how likely each action is.
const PEOPLE = [
  { key: 'tunde', manager: 'Tunde', club: 'Surulere Strikers', country: 'NG', hours: [[6, 8], [12, 14], [19, 23]], play: 5, trade: 2, train: 3, chat: 3, post: 1, difficulty: 'Medium', voice: 'hype' },
  { key: 'amaka', manager: 'Amaka', club: 'Enugu Coal City', country: 'NG', hours: [[7, 9], [17, 22]], play: 4, trade: 3, train: 4, chat: 2, post: 2, difficulty: 'Hard', voice: 'calm' },
  { key: 'kwesi', manager: 'Kwesi', club: 'Kumasi Kings', country: 'GH', hours: [[10, 13], [20, 24]], play: 4, trade: 4, train: 2, chat: 3, post: 1, difficulty: 'Medium', voice: 'banter' },
  { key: 'bisi', manager: 'Bisi', club: 'Ibadan Ravens', country: 'NG', hours: [[5, 7], [13, 15], [21, 24]], play: 3, trade: 1, train: 5, chat: 1, post: 1, difficulty: 'Easy', voice: 'calm' },
  { key: 'musa', manager: 'Musa', club: 'Kano Sahara FC', country: 'NG', hours: [[8, 11], [16, 19]], play: 6, trade: 1, train: 2, chat: 2, post: 1, difficulty: 'Medium', voice: 'short' },
  { key: 'zanele', manager: 'Zanele', club: 'Soweto Sparks', country: 'ZA', hours: [[9, 12], [18, 22]], play: 4, trade: 3, train: 3, chat: 4, post: 2, difficulty: 'Hard', voice: 'hype' },
  { key: 'chidi', manager: 'Chidi', club: 'Onitsha Bridge FC', country: 'NG', hours: [[11, 14], [22, 25]], play: 3, trade: 5, train: 1, chat: 2, post: 1, difficulty: 'Medium', voice: 'banter' },
  { key: 'wanjiru', manager: 'Wanjiru', club: 'Nairobi Thunder', country: 'KE', hours: [[6, 9], [19, 22]], play: 4, trade: 2, train: 4, chat: 2, post: 1, difficulty: 'Medium', voice: 'calm' },
  { key: 'femi', manager: 'Femi', club: 'Lekki Lagoon FC', country: 'NG', hours: [[12, 16], [20, 23]], play: 5, trade: 3, train: 2, chat: 5, post: 3, difficulty: 'Hard', voice: 'hype' },
  { key: 'aisha', manager: 'Aisha', club: 'Abuja Capital Stars', country: 'NG', hours: [[7, 10], [15, 17], [20, 22]], play: 4, trade: 2, train: 3, chat: 2, post: 1, difficulty: 'Medium', voice: 'short' },
];

// How they talk in the Lounge. Short, a bit messy, like people.
const LINES = {
  hype: ['who wants smoke today 😤', 'my striker is cooking this week', 'just won again, league table looking nice', 'golden hour where you at 🔥', 'that last goal was crazy', 'anyone else grinding the league today?'],
  calm: ['good games everyone', 'training my keeper today, he needs it', 'tough loss earlier but we move', 'anyone know when the cup draw is?', 'nice to see the lounge busy', 'chemistry really matters, played the same 4 all week'],
  banter: ['who left the defence at home lol', 'my midfield >>> yours', 'ref bot was sleeping on that one 😂', 'market prices are mad today', 'i want that legendary keeper badly', 'gg to whoever beat me, I will be back'],
  short: ['gg', 'league match done', 'up the stars', 'one more match then sleep', 'good luck all', 'nice'],
};
const WIN_POSTS = ['Big win for {club} today! {score} 💪', '{club} keep climbing. {score} and three points.', 'What a game. {club} {score}.'];

function createAiManagers({ db, club: CS, match, comps, market, community, rng = Math.random, now = () => Date.now(), count = 10, log = console }) {
  const roll = (p) => rng() < p;
  const pick = (xs) => xs[Math.floor(rng() * xs.length)];
  const state = new Map();   // aiKey -> { online, sessionEnds, nextAt }
  let enabled = true, timer = null;

  const lagosHour = (t) => (new Date(t + time.OFFSET_MS).getUTCHours() + new Date(t + time.OFFSET_MS).getUTCMinutes() / 60);
  const usuallyOn = (p, t) => { const h = lagosHour(t); return p.hours.some(([a, b]) => (h >= a && h < b) || (b > 24 && h < b - 24)); };

  /** Make sure the AI managers exist (only once each: same key, same club). */
  async function ensure() {
    const list = PEOPLE.slice(0, count);
    await db.store.transaction((tx) => {
      for (const p of list) {
        if (tx.findOne('accounts', (a) => a.role === 'ai' && a.aiKey === p.key)) continue;
        let name = p.club;
        for (let k = 2; tx.findOne('clubs', (c) => c.name.toLowerCase() === name.toLowerCase()); k++) name = `${p.club} ${k}`;
        const accountId = newId(), clubId = newId();
        tx.insert('clubs', clubId, { ...newClubRecord({ name, accountId, refCode: freeRefCode(tx), coins: 300 }), country: p.country, managerName: p.manager });
        tx.insert('coinLedger', newId(), { clubId, delta: 300, balanceAfter: 300, reason: 'starting_coins' });
        tx.insert('accounts', accountId, { email: null, passwordHash: null, passwordSalt: null, status: 'active', clubId, whatsappId: null, lastLoginAt: null, role: 'ai', aiKey: p.key, aiOn: true, warnings: 0, mutedUntil: null, suspendedUntil: null });
      }
    });
    for (const a of accounts()) await CS.view(a).catch((e) => log.error('[ai] setup', a.aiKey, e.message));
  }
  const accounts = () => db.store.find('accounts', (a) => a.role === 'ai' && PEOPLE.slice(0, count).some((p) => p.key === a.aiKey));
  const personOf = (a) => PEOPLE.find((p) => p.key === a.aiKey);

  async function note(a, kind, text) {
    await db.store.transaction((tx) => tx.insert('aiActions', newId(), { accountId: a.id, aiKey: a.aiKey, kind, text, at: new Date(now()).toISOString() }));
  }

  // ─── what they do ───
  async function playMatch(a, p) {
    const ov = await comps.overview(a).catch(() => null);
    const f = ov && (ov.today || []).find((x) => x.mine && x.status === 'open');
    if (f && f.vsManager) {
      if (f.waiting || roll(0.5)) { await comps.ready(a, { fixtureId: f.id }); return note(a, 'league', `Pressed ready for the league match ${f.home} v ${f.away}`); }
    } else if (f) {
      const r = await match.start(a, { kind: 'division' }).catch(() => null);
      if (r) return note(a, 'league', `Started the league match ${f.home} v ${f.away}`);
    }
    await match.start(a, { kind: 'quick', difficulty: p.difficulty });
    return note(a, 'match', `Started a quick match (${p.difficulty})`);
  }
  async function train(a) {
    const c = await CS.view(a);
    if ((c.club.coins || 0) < 150) return null;   // keeps money back for the market, like a careful manager
    const ps = (c.players || []).filter((x) => !x.injuredUntil);
    if (!ps.length) return null;
    const pl = pick(ps);
    await CS.train(a, { playerId: pl.id, stat: CL.smartStat(db.store.get('players', pl.id)) });
    return note(a, 'train', `Trained ${pl.name}`);
  }
  async function trade(a, { need = null } = {}) {
    const c = await CS.view(a);
    const squad = (c.players || []).length;
    const keepers = (c.players || []).filter((x) => x.role === 'goalkeeper' && !x.injuredUntil).length;
    const want = need || (keepers < 2 ? 'goalkeeper' : null);
    if (want || (squad < 10 && roll(0.7))) {
      const m = await market.market(a, {});
      const affordable = (m.listings || []).filter((l) => l.price <= m.coins * (want ? 0.9 : 0.5) && !l.mine && (!want || l.role === want))
        .sort((x, y) => (y.ovr || 0) - (x.ovr || 0));
      if (affordable.length) {
        const l = affordable[Math.min(affordable.length - 1, Math.floor(rng() * 3))];
        await market.buy(a, { listingId: l.id }, 'ai-' + newId());
        return note(a, 'buy', `Bought ${l.name} (${l.pos}) for ${l.price} MW`);
      }
      if (want) return null;
    }
    // put a spare bench player up for sale
    const lu = c.lineup || {};
    const lineup = new Set([lu.gk, ...(lu.outfield || [])]);
    const raw = db.store.find('players', (x) => x.clubId === a.clubId && !x.academy && !x.lock);
    const spare = raw.filter((x) => !lineup.has(x.id) && !x.captain).sort((x, y) => P.ovr(x) - P.ovr(y))[0];
    if (spare && raw.length > 6) {
      const price = Math.max(10, Math.round(P.value(spare) * (1 + rng() * 0.3) / 5) * 5);
      await market.list(a, { playerId: spare.id, price }, 'ai-' + newId());
      return note(a, 'sell', `Listed ${spare.name} for ${price} MW`);
    }
    return null;
  }
  async function chat(a, p) {
    const text = pick(LINES[p.voice] || LINES.short);
    await community.chatSend(a, { room: 'general', text });
    return note(a, 'chat', `Said "${text}" in the Lounge`);
  }
  async function post(a) {
    const last = db.store.find('matches', (m) => m.accountId === a.id && m.status === 'done' && m.result === 'win').sort((x, y) => (y.endedAt || '').localeCompare(x.endedAt || ''))[0];
    if (!last || now() - Date.parse(last.endedAt) > 3 * 3600_000) return null;
    const club = db.store.get('clubs', a.clubId);
    const text = pick(WIN_POSTS).replace('{club}', club.name).replace('{score}', (last.score || []).join('-'));
    await community.post(a, { text }, 'ai-' + newId());
    return note(a, 'post', `Posted on News: "${text}"`);
  }
  async function daily(a) {
    await CS.claimDaily(a, {}, 'ai-' + newId());
    return note(a, 'daily', 'Claimed the daily reward');
  }

  /** One step for one AI manager: come online, do one thing, or go offline, like a person would. */
  async function stepFor(a) {
    const p = personOf(a); if (!p) return;
    const t = now();
    let s = state.get(a.aiKey);
    if (!s) {   // after a restart, pick up where they were: still in a session that began under 40 minutes ago
      s = { online: false, nextAt: 0, sessionEnds: 0, didDaily: null };
      const mine = db.store.find('aiActions', (x) => x.accountId === a.id).sort((x, y) => y.at.localeCompare(x.at));
      const lastOn = mine.find((x) => x.kind === 'online');
      if (mine[0] && mine[0].kind !== 'offline' && lastOn && t - Date.parse(lastOn.at) < 40 * MIN) { s.online = true; s.sessionEnds = Date.parse(lastOn.at) + 40 * MIN; }
      if (mine.some((x) => x.kind === 'daily' && time.lagosDay(Date.parse(x.at)) === time.lagosDay(t))) s.didDaily = time.lagosDay(t);
    }
    state.set(a.aiKey, s);
    if (!a.aiOn || a.status !== 'active') { s.online = false; return; }
    // someone is waiting for them to kick off a league match: answer within a few minutes if they're around
    if (!s.online) {
      const chance = usuallyOn(p, t) ? 0.12 : 0.004;   // a few sessions a day in their hours, rarely at other times
      if (!roll(chance)) return;
      s.online = true; s.sessionEnds = t + (10 + rng() * 30) * MIN; s.nextAt = t + rng() * 2 * MIN;
      await db.store.transaction((tx) => tx.update('accounts', a.id, { lastLoginAt: new Date(t).toISOString() }));
      await db.store.transaction((tx) => tx.insert('sessions', 'ai-' + newId(), { accountId: a.id, expiresAt: new Date(s.sessionEnds).toISOString(), lastSeenAt: new Date(t).toISOString(), userAgent: 'Fourside AI manager' }));
      await note(a, 'online', 'Came online');
      return;
    }
    if (t >= s.sessionEnds) { s.online = false; await note(a, 'offline', 'Went offline'); return; }
    if (t < s.nextAt) return;
    s.nextAt = t + (1 + rng() * 5) * MIN;   // a pause before the next thing, like a person reading the page
    const day = time.lagosDay(t);
    try {
      if (s.didDaily !== day) { s.didDaily = day; await daily(a).catch(() => null); return; }
      if (db.store.findOne('matches', (m) => m.accountId === a.id && m.status === 'live')) return;   // watching their match
      const w = { play: p.play, trade: p.trade, train: p.train, chat: p.chat, post: p.post };
      const tot = Object.values(w).reduce((x, y) => x + y, 0);
      let r = rng() * tot, what = 'play';
      for (const [k, v] of Object.entries(w)) { r -= v; if (r < 0) { what = k; break; } }
      if (what === 'play') await playMatch(a, p).catch((e) => { if (e instanceof GameError && /can't play/.test(e.message)) return trade(a, { need: /keeper/i.test(e.message) ? 'goalkeeper' : null }); throw e; });
      else if (what === 'trade') await trade(a);
      else if (what === 'train') await train(a);
      else if (what === 'chat') await chat(a, p);
      else await post(a);
    } catch (e) {
      if (!(e instanceof GameError)) log.error('[ai]', a.aiKey, e); else if (process.env.AI_DEBUG) log.error('[ai rule]', a.aiKey, e.code, e.message);   // a rule said no (no coins, window shut): a person would just move on
    }
  }

  async function tick() {
    if (!enabled) return;
    for (const a of accounts()) await stepFor(a);
  }

  function status() {
    const t = now();
    const since = new Date(time.lagosAt(t, 0)).toISOString();
    return {
      enabled, count: accounts().length,
      managers: accounts().map((a) => {
        const p = personOf(a) || {}, c = db.store.get('clubs', a.clubId) || {}, s = state.get(a.aiKey) || {};
        const acts = db.store.find('aiActions', (x) => x.accountId === a.id && x.at >= since);
        return {
          id: a.id, key: a.aiKey, manager: p.manager, club: c.name, country: c.country, on: !!a.aiOn, online: s.online != null ? !!s.online : (() => { const last = db.store.find('aiActions', (x) => x.accountId === a.id).sort((x, y) => y.at.localeCompare(x.at))[0]; return !!(last && last.kind !== 'offline' && t - Date.parse(last.at) < 40 * MIN); })(),
          usualHours: (p.hours || []).map(([x, y]) => `${x % 24}:00-${y % 24}:00`).join(', '), style: p.voice,
          lastSeen: a.lastLoginAt, coins: c.coins, record: `${c.wins || 0}-${c.draws || 0}-${c.losses || 0}`, rank: c.rank, mmr: c.mmr,
          matchesToday: db.store.count('matches', (m) => m.accountId === a.id && m.startedAt >= since), actionsToday: acts.length,
        };
      }),
      recent: db.store.find('aiActions').sort((x, y) => y.at.localeCompare(x.at)).slice(0, 60).map((x) => ({ ...x, club: (db.store.get('clubs', (db.store.get('accounts', x.accountId) || {}).clubId) || {}).name })),
    };
  }
  async function setOn({ id, on, all } = {}) {
    if (all != null) { enabled = !!all; return status(); }
    await db.store.transaction((tx) => { const a = tx.get('accounts', String(id)); if (!a || a.role !== 'ai') throw new GameError('not_found', 'No such AI manager.', 404); tx.update('accounts', a.id, { aiOn: !!on }); });
    return status();
  }

  function startTimer(ms) { if (ms < 1e8) timer = setInterval(() => tick().catch((e) => log.error('[ai] tick', e)), ms); }
  return { PEOPLE, ensure, tick, stepFor, status, setOn, startTimer, stop: () => clearInterval(timer), actions: { playMatch, train, trade, chat, post, daily }, accounts };
}

module.exports = { createAiManagers, PEOPLE };
