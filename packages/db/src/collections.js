'use strict';
// The rules for every collection: which fields each record must have, and which
// fields must be unique. A record that breaks a rule is refused before it's saved.
//
// New collections (squads, players, matches...) are added here as each feature moves over.
// The full plan for all of them is in docs/postgres-later/schema.prisma.

const is = {
  str: (v) => typeof v === 'string' && v.length > 0,
  strOrNull: (v) => v == null || typeof v === 'string',
  int: (v) => Number.isInteger(v),
  num: (v) => typeof v === 'number' && Number.isFinite(v),
  bool: (v) => typeof v === 'boolean',
  date: (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v)),
  dateOrNull: (v) => v == null || (typeof v === 'string' && !Number.isNaN(Date.parse(v))),
  oneOf: (...xs) => (v) => xs.includes(v),
};

/** Make a validator from { field: check }. Returns the first problem, or null. */
function shape(fields) {
  return (doc) => {
    for (const [field, check] of Object.entries(fields)) {
      if (!check(doc[field])) return `"${field}" is missing or wrong (${JSON.stringify(doc[field])})`;
    }
    return null;
  };
}

const collections = {
  // Who signs in.
  accounts: {
    unique: ['email'],
    validate: shape({
      email: (v) => v == null || (is.str(v) && v === v.toLowerCase() && v.includes('@')),
      passwordHash: is.strOrNull,
      passwordSalt: is.strOrNull,
      status: is.oneOf('active', 'suspended', 'deleted'),
      clubId: is.strOrNull,
      whatsappId: is.strOrNull,
      lastLoginAt: is.dateOrNull,
      // 'player' (default), 'owner' (Dogara: sees the owner area), 'ai' (an AI manager that keeps the game lively)
      role: (v) => v == null || ['player', 'owner', 'ai'].includes(v),
      warnings: (v) => v == null || is.int(v),
      mutedUntil: is.dateOrNull,        // can't post or chat until then
      suspendedUntil: is.dateOrNull,    // can't sign in until then
    }),
  },

  // Signed-in browsers. The id is the scrambled token, never the token itself.
  sessions: {
    validate: shape({
      accountId: is.str,
      expiresAt: is.date,
      lastSeenAt: is.date,
      userAgent: is.strOrNull,
    }),
  },

  // The game save. Bot clubs will arrive with a whatsappId and no accountId.
  clubs: {
    unique: ['name', 'accountId', 'whatsappId', 'refCode'],
    validate: shape({
      name: (v) => is.str(v) && v.length <= 24,
      accountId: is.strOrNull,
      whatsappId: is.strOrNull,
      coins: (v) => is.int(v) && v >= 0,
      mmr: is.int,
      rank: is.str,
      wins: is.int, draws: is.int, losses: is.int,
      refCode: is.strOrNull,
    }),
  },

  // Every coin in or out, with the reason. Never edited after it's written.
  coinLedger: {
    validate: shape({
      clubId: is.str,
      delta: is.int,
      balanceAfter: (v) => is.int(v) && v >= 0,
      reason: is.str,
    }),
  },

  // The inbox. kind: challenge, reward, report, moderation, system, ...
  notifications: {
    validate: shape({
      accountId: is.str,
      kind: is.str,
      title: (v) => is.str(v) && v.length <= 120,
      body: (v) => v == null || (typeof v === 'string' && v.length <= 600),
      readAt: is.dateOrNull,
    }),
  },

  // A player reporting something: a post, chat message, club name, badge, profile, group.
  // `snapshot` keeps what was reported as it was, so deleting it later hides nothing.
  reports: {
    validate: shape({
      reporterId: is.str,
      targetType: is.oneOf('club', 'account', 'post', 'reply', 'message', 'group', 'badge'),
      targetId: is.str,
      targetAccountId: is.strOrNull,
      reason: is.oneOf('abuse', 'cheating', 'spam', 'offensive_name', 'other'),
      note: (v) => v == null || (typeof v === 'string' && v.length <= 500),
      status: is.oneOf('open', 'actioned', 'dismissed', 'escalated'),
      outcome: is.strOrNull,
    }),
  },

  // Bugs and ideas sent from the Feedback button.
  feedback: {
    validate: shape({
      accountId: is.str,
      kind: is.oneOf('bug', 'idea', 'other'),
      text: (v) => is.str(v) && v.length <= 2000,
      page: is.strOrNull,
      status: is.oneOf('new', 'planned', 'done', 'wont_do'),
    }),
  },

  // Everything the moderation bots (and the owner) did, for the owner area.
  modActions: {
    validate: shape({
      actor: is.str,                   // e.g. 'bot:referee', 'bot:economy', 'owner'
      action: is.oneOf('warn', 'mute', 'suspend', 'hide', 'flag', 'dismiss', 'escalate', 'lift', 'note'),
      accountId: is.strOrNull,
      reason: is.str,
    }),
  },

  // Things a bot noticed that the owner may want to look at (big coin jumps, alt accounts, odd matches).
  flags: {
    validate: shape({
      kind: is.oneOf('coins', 'alt', 'match', 'report', 'other'),
      accountId: is.strOrNull,
      summary: is.str,
      status: is.oneOf('open', 'cleared', 'actioned'),
      dayKey: is.strOrNull,            // stops the same flag being raised twice in a day
    }),
  },

  // One-time keys: a buy or bet sent twice (laggy double tap, retry) is only done once.
  idempotencyKeys: {
    validate: shape({ accountId: is.str, key: is.str, expiresAt: is.date }),
  },

  // When each timed job last ran, so a restart catches up on anything missed.
  jobRuns: {
    validate: shape({ lastRunAt: is.date, ok: is.bool }),
  },

  // Players. Every player exists ONCE in the whole game (Dogara's rule): he belongs to one club,
  // or to nobody (clubId null = free agent, the pool that the market, packs and the agent draw from).
  // Moving a player changes clubId on this one record; nothing ever copies him.
  // Names are unique, and rosterId (the fixed id of a hand-made roster player, last touches) too.
  // academy: set = youth prospect. lock: { kind: 'listing'|'auction'|'agent'|'loan' (pledged as collateral), id } while he's in a deal.
  players: {
    unique: ['name', 'rosterId'],
    repair: repairPlayerNames,
    validate: shape({
      clubId: is.strOrNull,
      name: (v) => is.str(v) && v.length <= 40,
      role: is.oneOf('outfield', 'goalkeeper'),
      pos: is.oneOf('GK', 'DEF', 'MID', 'FWD'),
      rarity: is.oneOf('Common', 'Rare', 'Elite', 'Legendary'),
      stats: (v) => v && typeof v === 'object' && Object.values(v).every((x) => Number.isInteger(x) && x >= 1 && x <= 99),
      level: (v) => is.int(v) && v >= 1 && v <= 30,
      condition: (v) => is.num(v) && v >= 0 && v <= 100,
      morale: (v) => is.num(v) && v >= 0 && v <= 100,
      lock: (v) => v == null || (typeof v === 'object' && ['listing', 'auction', 'agent', 'loan'].includes(v.kind) && is.str(v.id)),
    }),
  },

  // ─── the market (group 5) ───
  // A player for sale. sellerClubId null = the house (Fourside market selling a free agent).
  listings: {
    validate: shape({
      playerId: is.str, sellerClubId: is.strOrNull, price: (v) => is.int(v) && v > 0,
      status: is.oneOf('active', 'sold', 'expired', 'cancelled'),
      expiresAt: is.date, buyerClubId: is.strOrNull,
    }),
  },
  // An offer from one manager to another: coins and/or players for some of theirs. 48 hours to answer.
  offers: {
    validate: shape({
      fromClubId: is.str, toClubId: is.str, give: Array.isArray, want: Array.isArray, coins: (v) => is.int(v) && v >= 0,
      status: is.oneOf('open', 'accepted', 'declined', 'cancelled', 'expired', 'countered', 'failed'),
      expiresAt: is.date,
    }),
  },
  // Auctions (Pro and Legend, one free try): gather N managers, then timed bidding.
  auctions: {
    validate: shape({
      playerId: is.str, sellerClubId: is.str, need: is.int, minutes: is.int, start: is.int,
      status: is.oneOf('gathering', 'live', 'sold', 'unsold', 'cancelled'),
      joined: Array.isArray, bid: is.int, bidderClubId: is.strOrNull, endsAt: is.dateOrNull,
    }),
  },
  // Every finished deal, for "Deals done", rumours, the owner area and the market watch bot.
  sales: {
    validate: shape({
      playerId: is.str, fromClubId: is.strOrNull, toClubId: is.strOrNull, price: is.int,
      via: is.oneOf('listing', 'house', 'quick_sell', 'ai_club', 'offer', 'auction', 'pack', 'agent', 'release', 'gift', 'seized'),
    }),
  },

  // Songs the owner has added (with the artist's permission noted), and monthly play counts.
  songs: {
    validate: shape({ title: is.str, artist: is.str, file: is.str, mood: is.str, permission: is.str, active: is.bool }),
  },
  songPlays: {
    validate: shape({ songId: is.str, month: is.str, plays: is.int }),
  },

  // Matches (group 3). One small row per match for lists and tables; the heavy part
  // (engine config, the manager's inputs, the full commentary) is in replays, kept for
  // each club's last matches only (see services/match.js), so the files stay small.
  matches: {
    validate: shape({
      clubId: is.str, accountId: is.str,
      kind: is.oneOf('quick', 'division', 'tutorial', 'online', 'shootout', 'comeback', 'gauntlet', 'draft'),
      status: is.oneOf('live', 'done'),
      seed: is.int, day: is.str,
      startedAt: is.date,
    }),
  },
  replays: {
    validate: shape({ matchId: is.str, clubId: is.str, seed: is.int, cfg: (v) => !!v && typeof v === 'object', inputs: Array.isArray }),
  },
  // Friends (group 4). One row per pair; status pending until the other side accepts.
  friends: {
    validate: shape({ from: is.str, to: is.str, status: is.oneOf('pending', 'accepted') }),
  },
  // Challenges between friends: the 5-minute lobby.
  challenges: {
    validate: shape({
      fromClubId: is.str, toClubId: is.str, fromAccountId: is.str, toAccountId: is.str,
      mode: is.oneOf('match', 'shootout'), stake: is.int,
      status: is.oneOf('waiting', 'accepted', 'declined', 'cancelled', 'expired'),
      expiresAt: is.date,
    }),
  },
  // Study opponent reports (Free 3 a day, Club 5, Pro 8, Legend unlimited).
  studyReports: {
    validate: shape({ clubId: is.str, day: is.str, target: is.str }),
  },

  // ─── competitions (group 6) ───
  // One season a week (Monday to Sunday, Lagos). id = the Monday's date.
  seasons: { validate: shape({ key: is.str, n: is.int, status: is.oneOf('running', 'done') }) },
  // A league of 8: slots hold a real club (clubId) or a made-up AI club (ai). Fixtures point at slots,
  // so a new manager can take over an AI club's place mid-week.
  leagues: { validate: shape({ season: is.str, tier: is.int, n: is.int, slots: (v) => Array.isArray(v) && v.length === 8, status: is.oneOf('running', 'done') }) },
  // Every competition game: league, cup and tournament ties. sides: [{ slot } | { clubId } | null (a bye)].
  fixtures: {
    validate: shape({
      comp: is.oneOf('league', 'cup', 'tourn', 'battle'), compId: is.str, round: is.int, sides: (v) => Array.isArray(v) && v.length === 2,
      deadlineAt: is.date, status: is.oneOf('open', 'live', 'done'),
    }),
  },
  cups: { validate: shape({ season: is.str, status: is.oneOf('entries', 'running', 'done', 'cancelled'), entries: Array.isArray, pool: is.int }) },
  tournaments: {
    validate: shape({
      name: is.str, kind: is.oneOf('daily', 'custom'), mode: is.oneOf('match', 'shootout'), size: is.int, entry: is.int,
      startsAt: is.date, status: is.oneOf('joining', 'running', 'done', 'cancelled'), entries: Array.isArray,
    }),
  },
  bets: { validate: shape({ clubId: is.str, picks: Array.isArray, stake: is.int, odds: is.num, status: is.oneOf('open', 'won', 'lost', 'void'), day: is.str }) },
  predictions: { validate: shape({ clubId: is.str, season: is.str, fixtureId: is.str, result: is.oneOf('H', 'D', 'A') }) },
  // Player numbers per month and per season, for the Golden Boot and Player of the Month. id = playerId:scope.
  statLines: { validate: shape({ playerId: is.str, scope: is.str, apps: is.int, goals: is.int }) },
  trophies: { validate: shape({ clubId: is.str, kind: is.str, name: is.str }) },
  // Awards already given (so nothing is paid twice). id = e.g. 'potm:2026-12'.
  awards: { validate: shape({ kind: is.str, key: is.str }) },

  // ─── community (group 7) ───
  // News posts (with an optional poll) and their replies. hidden: taken down by the referee bot.
  posts: { validate: shape({ clubId: is.str, accountId: is.str, text: is.str, hypes: Array.isArray, hidden: is.bool }) },
  replies: { validate: shape({ postId: is.str, clubId: is.str, accountId: is.str, text: is.str, hidden: is.bool }) },
  // Lounge chat. room: a public room id or 'group:<id>'.
  chat: { validate: shape({ room: is.str, clubId: is.str, accountId: is.str, text: is.str, hidden: is.bool }) },
  groups: {
    unique: ['name', 'tag'],
    validate: shape({ name: is.str, tag: is.str, ownerClubId: is.str, members: Array.isArray, bank: (v) => is.int(v) && v >= 0, open: is.bool, xp: is.int, status: is.oneOf('active', 'closed') }),
  },
  // Group battles: N members a side, one fixture per pair (comp 'battle'), stake from each bank.
  battles: { validate: shape({ fromGroupId: is.str, toGroupId: is.str, size: is.int, stake: is.int, kind: is.oneOf('challenge', 'cup', 'derby'), status: is.oneOf('asked', 'playing', 'done', 'declined', 'expired', 'cancelled') }) },
  // Group League (weekly) and Group Cup (monthly) entries and results. id = 'league:<season>' / 'cup:<month>'.
  groupComps: { validate: shape({ kind: is.oneOf('league', 'cup'), key: is.str, status: is.oneOf('open', 'running', 'done', 'cancelled'), entries: Array.isArray }) },
  // Live events for a day (id = '<day>:<kind>') and who claimed or answered (id = '<eventId>:<clubId>').
  events: { validate: shape({ kind: is.str, day: is.str, startsAt: is.date, endsAt: is.date }) },
  eventClaims: { validate: shape({ eventId: is.str, clubId: is.str }) },
  // Coins and players sent between friends.
  gifts: { validate: shape({ fromClubId: is.str, toClubId: is.str, kind: is.oneOf('coins', 'player'), day: is.str }) },

  // ─── club life (rebuild phase 4) ───
  // Loans: from the Fourside Bank (lenderId null) or from a friend. owed = amount + fee or interest.
  loans: { validate: shape({ borrowerId: is.str, lenderId: is.strOrNull, amount: is.int, owed: is.int, paid: is.int, status: is.oneOf('offered', 'active', 'overdue', 'paid', 'declined', 'expired', 'seized') }) },
  // A player's matches for one club (id = clubId:playerId); the Hall of Fame reads these.
  careers: { validate: shape({ clubId: is.str, playerId: is.str, name: is.str, apps: is.int, goals: is.int, motm: is.int }) },

  // ─── money (group 8) ───
  // One row per checkout. reference is what Paystack sends back; credited once, by the webhook only.
  payments: {
    unique: ['reference'],
    validate: shape({ accountId: is.str, clubId: is.str, product: is.str, currency: is.str, amount: is.int, reference: is.str, status: is.oneOf('pending', 'paid', 'failed', 'refunded', 'mismatch') }),
  },
  redeemCodes: { unique: ['code'], validate: shape({ code: is.str, kind: is.oneOf('mw', 'plan'), maxUses: is.int, uses: is.int, active: is.bool }) },
  // id = '<code>:<clubId>' so a club can use a code once
  redemptions: { validate: shape({ code: is.str, clubId: is.str }) },
  // Password reset links: only a hash of the token is kept.
  passwordResets: { unique: ['tokenHash'], validate: shape({ accountId: is.str, tokenHash: is.str, expiresAt: is.date }) },

  // The economy meter: one row per day (Lagos time).
  // What the AI managers did (owner page).
  // Shared squads, scores and goal clips (public pages at /s/<id>).
  shares: { validate: shape({ kind: is.oneOf('squad', 'score', 'goal'), clubId: is.str, accountId: is.str, day: is.str }) },
  aiActions: { validate: shape({ accountId: is.str, kind: is.str, text: is.str, at: is.date }) },
  // The market balance bot's runs (how big the pool was, what it added and why).
  balanceRuns: { validate: shape({ at: is.date, poolSize: is.int, target: is.int, added: is.int }) },
  // The inflation thermostat's levers and memory (one doc, id 'current').
  economyState: {
    validate: shape({ auto: is.bool }),
  },
  // Owner game settings (one doc per setting): 'aiDial' = AI difficulty 0.4 to 1 (phase 10).
  gameSettings: { validate: shape({ at: is.date }) },

  // Security watch: suspicious activity, one row per kind + address + account + Lagos day (count goes up).
  // Addresses are kept only as a hash plus a masked form (102.89.x.x), never in full.
  secEvents: { validate: shape({ kind: is.str, day: is.str, count: is.int, first: is.date, last: is.date }) },
  // The networks each account signs in from (hashes only), to spot a sign-in from somewhere new.
  knownDevices: { validate: shape({ accountId: is.str, at: is.date }) },
  // Which parts of the game are used, per Lagos day (owner analysis "What people use").
  usageDays: { unique: ['day'], validate: shape({ day: is.str, at: is.date }) },

  // Ballon d'Or nights (phase 9), id = 'YYYY-MM': nominees (winner first), invitations, status.
  ceremonies: { validate: shape({ month: is.str, status: is.oneOf('scheduled', 'voting', 'live', 'done', 'none') }) },
  // Legendary players released to managers each Lagos day (packs, the agent, house listings): scarce by supply.
  legendReleases: {
    unique: ['day'],
    validate: shape({ day: is.str, released: is.int }),
  },

  economySnapshots: {
    unique: ['day'],
    validate: shape({ day: is.str, totalMW: is.int, made: is.int, spent: is.int, activeClubs: is.int }),
  },
};

/** Old saves could hold two players with the same name. Give the later ones a middle initial. */
function repairPlayerNames(col) {
  const seen = new Set();
  let fixed = 0;
  const docs = [...col.values()].sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  for (const d of docs) seen.add(String(d.name || '').toLowerCase());
  const counts = new Map();
  for (const d of docs) {
    const k = String(d.name || '').toLowerCase();
    counts.set(k, (counts.get(k) || 0) + 1);
    if (counts.get(k) === 1) continue;
    const parts = String(d.name).split(' ');
    const last = parts.pop();
    for (const L of 'ABCDEFGHIJKLMNOPRSTUVWY') {
      const n = [...parts, `${L}.`, last].join(' ');
      if (!seen.has(n.toLowerCase())) { seen.add(n.toLowerCase()); col.set(d.id, { ...d, name: n }); fixed++; break; }
    }
  }
  return fixed;
}

module.exports = { collections, shape, is, repairPlayerNames };
