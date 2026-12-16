// Community (group 7): News posts and polls, Lounge chat, groups, leaderboards, sending coins,
// gifting players, invite codes and live events. Pure rules: no saving here.
const { checkText, isRepeat, nameProblem } = require('./moderation');

// ─── News ───
const NEWS = {
  POST_MIN: 3, POST_MAX: 500, REPLY_MAX: 300,
  POLL_MIN: 2, POLL_MAX: 4, OPTION_MAX: 60,
  POSTS_PER_DAY: 10, REPLIES_PER_DAY: 60,
  FRONT_PAGE_HYPES: 5,        // this many hypes puts a post on the front page...
  FRONT_PAGE_PAY: 50,         // ...and pays its writer once
  KEEP_DAYS: 30,
};

// ─── Lounge chat ───
const CHAT = {
  ROOMS: [
    { id: 'general', name: 'General' },
    { id: 'transfers', name: 'Transfer talk' },
    { id: 'matchday', name: 'Matchday' },
    { id: 'banter', name: 'Banter' },
  ],
  MAX: 300, KEEP: 200, SHOW: 60,
  GAP_MS: 1500,               // at least this long between two messages
  PER_MINUTE: 12,
};

// ─── Groups ───
const GROUPS = {
  MAX_MEMBERS: 10, NAME_MIN: 3, NAME_MAX: 24, TAG_MIN: 2, TAG_MAX: 4, ABOUT_MAX: 140,
  COST: [6000, 6000, 3000, 3000],        // by plan: Free, Club, Pro, Legend (Legend's first is free)
  EMBLEMS: ['star', 'crown', 'ball', 'bolt', 'flame', 'wave', 'anchor', 'castle', 'shield', 'wing', 'lion'],  // the first 8 are the ones the page offers
  DEPOSIT_MIN: 50, DEPOSIT_MAX: 5000, DEPOSITS_PER_DAY: 5000,  // per member per day
  BATTLE_SIZES: [3, 4, 5], BATTLE_STAKES: [500, 1000, 2500, 5000],
  BATTLE_ANSWER_HOURS: 24, BATTLE_PLAY_HOURS: 24,
  LEAGUE_PRIZES: [20000, 10000, 5000], LEAGUE_MIN_GROUPS: 4,
  AI_POINTS_PER_DAY: 3,                  // wins against AI sides score for the group at most 3 times a member a day
  CUP_PRIZE: 30000, CUP_MIN: 4, CUP_SIZE: 4,
  DERBY_PRIZE: 5000, DERBY_SIZE: 4,
  LEVEL_XP: [0, 3, 8, 15, 25, 40, 60, 85, 115, 150],   // battle wins + league points needed for each level
};

function groupLevel(xp) { let l = 1; for (let i = 0; i < GROUPS.LEVEL_XP.length; i++) if (xp >= GROUPS.LEVEL_XP[i]) l = i + 1; return l; }

function checkGroupSpec({ name, tag, about = '', color = '#3F7A5A', emblem = 'ball', open = true } = {}) {
  name = String(name || '').trim().replace(/\s+/g, ' ');
  tag = String(tag || '').trim().toUpperCase();
  about = String(about || '').trim();
  if (name.length < GROUPS.NAME_MIN || name.length > GROUPS.NAME_MAX) return { ok: false, reason: `Group names need ${GROUPS.NAME_MIN} to ${GROUPS.NAME_MAX} characters.` };
  const np = nameProblem(name); if (np) return { ok: false, reason: np };
  if (!/^[A-Z0-9]+$/.test(tag) || tag.length < GROUPS.TAG_MIN || tag.length > GROUPS.TAG_MAX) return { ok: false, reason: 'The tag is 2 to 4 letters or numbers.' };
  if (nameProblem(tag)) return { ok: false, reason: 'Pick another tag.' };
  if (about.length > GROUPS.ABOUT_MAX) return { ok: false, reason: `Keep the description under ${GROUPS.ABOUT_MAX} characters.` };
  if (about && checkText(about).level) return { ok: false, reason: 'The description isn\'t allowed. Change it.' };
  if (!/^#[0-9a-fA-F]{6}$/.test(String(color))) return { ok: false, reason: 'Pick a colour.' };
  if (!GROUPS.EMBLEMS.includes(emblem)) return { ok: false, reason: 'Pick an emblem.' };
  return { ok: true, spec: { name, tag, about, color, emblem, open: open !== false } };
}

/** Pair two groups' members for a battle: best against best by rating. Returns [[a, b], ...] of club ids. */
function battlePairs(aClubs, bClubs, size) {
  const by = (l) => l.slice().sort((x, y) => y.mmr - x.mmr || x.id.localeCompare(y.id)).slice(0, size).map((c) => c.id);
  const a = by(aClubs), b = by(bClubs);
  return a.map((id, i) => [id, b[i]]).filter(([x, y]) => x && y);
}

// ─── sending coins and players between friends ───
const GIFTS = {
  COINS_MIN: 50, COINS_MAX_DAY: 2000, RECEIVE_MAX_DAY: 3000, FEE_PCT: 5,
  FRIENDS_FOR_DAYS: 3, ACCOUNT_DAYS: 7,
  PLAYERS_PER_DAY: 2,
};
const giftFee = (amount) => Math.ceil(amount * GIFTS.FEE_PCT / 100);

// ─── invites ───
const INVITES = { MATCHES_NEEDED: 5, INVITER_PAY: 500, NEW_CLUB_PAY: 250, MAX_PAID: 20 };

// ─── live events (9 AM to 10 PM Lagos) ───
const EVENTS = {
  GOLDEN_HOUR: { name: 'Golden Hour', minutes: 60, boost: 1.5, about: 'Matches pay 1.5×' },
  FLASH_SALE: { name: 'Flash Sale', minutes: 120, cutPct: 20, about: 'Market prices cut 20% on house players' },
  QUIZ: { name: 'Quiz', hour: 21, minutes: 30, prize: 300, about: 'First right answer wins 300 MW' },
  MYSTERY_DROP: { name: 'Mystery Drop', minutes: 120, claims: 150, about: 'Claim a free reward' },
  DROP_REWARDS: [[50, 45], [100, 30], [150, 15], [250, 8], [500, 2]],   // [MW, weight]
};

/** Today's event times (Lagos hours), from a seeded rng so a restart gives the same day. */
function dayEvents(dayKey, rng) {
  const hour = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
  return [
    { kind: 'golden_hour', startHour: hour(12, 20), minutes: EVENTS.GOLDEN_HOUR.minutes },
    { kind: 'flash_sale', startHour: hour(9, 19), minutes: EVENTS.FLASH_SALE.minutes },
    { kind: 'quiz', startHour: EVENTS.QUIZ.hour, minutes: EVENTS.QUIZ.minutes },
    { kind: 'mystery_drop', startHour: hour(10, 19), minutes: EVENTS.MYSTERY_DROP.minutes },
  ].map((e) => ({ ...e, day: dayKey }));
}
function dropReward(rng) {
  const total = EVENTS.DROP_REWARDS.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [mw, w] of EVENTS.DROP_REWARDS) { if ((r -= w) < 0) return mw; }
  return EVENTS.DROP_REWARDS[0][0];
}

const QUIZ = [
  ['How many players does each side have on the pitch in Fourside?', ['3', '4', '5', '11'], 1],
  ['What does MOTM stand for?', ['Move of the match', 'Man of the match', 'Most on the move', 'Match over the minute'], 1],
  ['How long is a Fourside season?', ['One day', 'One week', 'One month', 'One year'], 1],
  ['How many clubs are in a Fourside league?', ['6', '8', '10', '12'], 1],
  ['A win in the league is worth how many points?', ['1', '2', '3', '4'], 2],
  ['Which card sends a player off?', ['Yellow', 'Red', 'Green', 'Blue'], 1],
  ['How many kicks does each side take in a shootout before sudden death?', ['3', '4', '5', '6'], 2],
  ['What is the transfer tax when you sell a player on the market?', ['2%', '5%', '10%', '15%'], 1],
  ['Which position wears gloves?', ['Striker', 'Winger', 'Goalkeeper', 'Defender'], 2],
  ['When does the Fourside Cup draw happen?', ['Monday', 'Wednesday', 'Thursday', 'Sunday'], 2],
  ['How many divisions are there in Fourside?', ['2', '3', '4', '5'], 2],
  ['What is the most players a group can have?', ['5', '8', '10', '20'], 2],
  ['Which country hosted the first World Cup in 1930?', ['Brazil', 'Italy', 'Uruguay', 'England'], 2],
  ['How many minutes is a standard 11-a-side match?', ['80', '90', '100', '120'], 1],
  ['What is it called when a player scores three goals in one match?', ['A brace', 'A hat-trick', 'A treble', 'A clean sheet'], 1],
  ['Which African country reached the World Cup semi-final in 2022?', ['Senegal', 'Ghana', 'Morocco', 'Nigeria'], 2],
  ['What is a "clean sheet"?', ['No cards', 'No goals let in', 'No fouls', 'No subs'], 1],
  ['Nigeria\'s national team is nicknamed the…', ['Black Stars', 'Super Eagles', 'Lions', 'Pharaohs'], 1],
  ['Ghana\'s national team is nicknamed the…', ['Black Stars', 'Super Eagles', 'Elephants', 'Bafana Bafana'], 0],
  ['How far is the penalty spot from the goal line in 11-a-side?', ['9 m', '11 m', '13 m', '16 m'], 1],
  ['What does the offside rule stop?', ['Time wasting', 'Goal hanging', 'Hand ball', 'Diving'], 1],
  ['How many substitutes can most competitions use in a 90-minute match today?', ['3', '4', '5', '7'], 2],
  ['A player shown two yellow cards gets…', ['A warning', 'A red card', 'A penalty', 'Nothing'], 1],
  ['Which tournament do African national teams play every two years?', ['Copa América', 'AFCON', 'Euros', 'Gold Cup'], 1],
  ['The Fourside Golden Boot goes to the player with the most…', ['Assists', 'Goals', 'Clean sheets', 'Wins'], 1],
  ['In Fourside, when do AI-against-AI league games finish?', ['9 AM', '12 noon', '6 PM', 'Midnight'], 2],
  ['What happens if you miss a league game against a real manager?', ['You lose 3-0', 'It is simulated', 'It is cancelled', 'It is replayed next week'], 1],
  ['How many hypes put a News post on the front page?', ['3', '5', '10', '20'], 1],
];
function quizFor(dayKey) {
  let h = 0; for (const ch of String(dayKey)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [q, options, answer] = QUIZ[h % QUIZ.length];
  return { q, options, answer };
}

// ─── leaderboards ───
const BOARDS = {
  managers: { rating: 'mmr', wins: 'wins', goals: 'goalsFor', money: 'coins' },
  players: { ovr: 'ovr', goals: 'goals', motm: 'motms', value: 'value' },
  SIZE: 50,
};

// ─── text checks shared by posts, replies and chat ───
/**
 * Check something a player wants to say. Returns { ok, text, block?, reason?, level, action? }.
 * level 1 (mild swearing): shown with the word starred out. Level 2+: blocked, and the bots act.
 * recent = this player's last few messages, to stop the same line again and again.
 */
function checkSay(raw, { max, min = 1, recent = [] } = {}) {
  const text = String(raw || '').replace(/\s+/g, ' ').trim();
  if (text.length < min) return { ok: false, block: true, reason: min > 1 ? `Write at least ${min} characters.` : 'Write something first.' };
  if (text.length > max) return { ok: false, block: true, reason: `Keep it under ${max} characters.` };
  if (isRepeat(text, recent)) return { ok: false, block: true, reason: 'You\'ve said that already.', level: 1, spam: true };
  const c = checkText(text);
  if (c.level >= 2) return { ok: false, block: true, reason: 'That breaks the rules, so it wasn\'t sent.', level: c.level, categories: c.categories };
  if (c.categories.includes('spam')) return { ok: false, block: true, reason: 'Links and shouting aren\'t allowed.', level: 1, spam: true };
  return { ok: true, text: c.level === 1 ? c.clean : text, level: c.level };
}

module.exports = {
  NEWS, CHAT, GROUPS, GIFTS, INVITES, EVENTS, BOARDS, QUIZ,
  groupLevel, checkGroupSpec, battlePairs, giftFee, dayEvents, dropReward, quizFor, checkSay,
};
