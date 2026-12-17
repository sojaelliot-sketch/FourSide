// Competitions (group 6): weekly seasons, divisions, the weekly Fourside Cup, tournaments,
// predictions, bets and awards. Numbers marked "design" come from the Competitions page.
//
// A season is one week on Lagos time: Monday to Sunday, one matchday a day (7 matchdays),
// 8 clubs in a league, everyone plays everyone once. Leagues fill with made-up AI clubs
// when there aren't enough managers. Top 2 go up, bottom 2 go down, prizes Sunday night.
const B = require('./bot');
const time = require('./time');

const ok = (x = {}) => ({ ok: true, ...x });
const no = (reason) => ({ ok: false, reason });
const DAY = 86400_000, HOUR = 3600_000;

const LEAGUE_SIZE = 8;
const MATCHDAYS = LEAGUE_SIZE - 1;
const UP = 2, DOWN = 2;
const SIM_WEAKER = 0.95;            // design: "your assistant plays it for you at 5% weaker"
const SEASON_ONE = '2026-11-23';    // the Monday of Season 1 (so the week of 14 December is Season 4, as in the design)

// design: name, prizes for 1st/2nd/3rd, Golden Boot (Division 1's 2,500 from the design, scaled down the tiers)
const DIVISIONS = {
  1: { name: 'Division 1', sub: 'Elite', prizes: [25000, 12000, 6000], boot: 2500, aiLevel: 80 },
  2: { name: 'Division 2', sub: 'Championship', prizes: [12000, 6000, 3000], boot: 1800, aiLevel: 72 },
  3: { name: 'Division 3', sub: 'Junior', prizes: [6000, 3000, 1500], boot: 1300, aiLevel: 64 },
  4: { name: 'Division 4', sub: 'Academy', prizes: [3000, 1500, 800], boot: 1000, aiLevel: 56 },
};
const TIERS = [1, 2, 3, 4];

const AI_CLUBS = [
  ['Iron Wolves', 'IRW', '#3A4458', '#C7CCD6'], ['Phoenix FC', 'PHX', '#7A2E22', '#E2CB95'], ['Royal Kings', 'RKS', '#3B2F5C', '#E2CB95'],
  ['Golden Eagles', 'GEA', '#5A4A2A', '#F1E6CF'], ['Thunder FC', 'THU', '#2A3550', '#E2CB95'], ['Diamond FC', 'DIA', '#2F4B8A', '#F1E6CF'],
  ['Storm United', 'STU', '#1E2738', '#9FB3D9'], ['Abuja Stars', 'ABS', '#1F5E3A', '#F1E6CF'], ['Ibadan United', 'IBU', '#6B2D3A', '#F1E6CF'],
  ['Red Stars', 'RST', '#8A2A2A', '#F1E6CF'], ['Kano Comets', 'KNC', '#2A4A6B', '#E2CB95'], ['Blue Warriors', 'BLW', '#23407A', '#F1E6CF'],
  ['Silver Hawks', 'SVH', '#4A505C', '#E9EBEF'], ['Emerald City', 'EMC', '#1F5E4A', '#E2CB95'], ['Ruby Rangers', 'RBR', '#7A2240', '#F1E6CF'],
  ['Shadow FC', 'SHD', '#14181F', '#A7B0C2'], ['Crystal Castle', 'CRC', '#3A5A7A', '#F1E6CF'], ['Coral Club', 'CRL', '#A04A3A', '#F1E6CF'],
  ['Topaz Town', 'TPZ', '#8A6A2A', '#1E2738'], ['Pearl Palace', 'PRL', '#C9C2B0', '#1E2738'], ['Sapphire SC', 'SAP', '#1E3A7A', '#E2CB95'],
  ['Lightning Bolts', 'LTB', '#D9B43A', '#1E2738'], ['United Falcons', 'UFA', '#3A3A3A', '#E2CB95'], ['Crown Jewels', 'CRJ', '#5A2A6B', '#E2CB95'],
  ['Eko City', 'EKO', '#1E5A7A', '#F1E6CF'], ['Lagos Lions', 'LAG', '#C9A24A', '#1E2738'], ['Northside Rovers', 'NSR', '#2A5A3A', '#F1E6CF'],
  ['Port City', 'PTC', '#2A3A5A', '#9FC3D9'], ['Kestrel Town', 'KST', '#6B4A2A', '#F1E6CF'], ['Enugu Falcons', 'ENF', '#2A2A2A', '#C9A24A'],
  ['Coastline FC', 'CST', '#1F6B7A', '#F1E6CF'], ['Benin Bees', 'BNB', '#C9A23A', '#141A26'],
];

// ─── the calendar ───
const weekday = (t) => { const d = new Date(+t + time.OFFSET_MS).getUTCDay(); return d === 0 ? 7 : d; };   // Monday 1 ... Sunday 7
/** The Monday (Lagos date) that starts the season containing t. */
function seasonKey(t = Date.now()) { return time.lagosDay(+t - (weekday(t) - 1) * DAY); }
function seasonNumber(key) { return Math.round((Date.parse(key) - Date.parse(SEASON_ONE)) / (7 * DAY)) + 1; }
const seasonStart = (key) => Date.parse(`${key}T00:00:00Z`) - time.OFFSET_MS;
const matchdayOf = (t) => weekday(t);
/** The deadline of matchday md (end of that Lagos day). */
const matchdayDeadline = (key, md) => seasonStart(key) + md * DAY - 60_000;
const seasonEnd = (key) => seasonStart(key) + 7 * DAY;

// ─── fixtures ───
/** Everyone plays everyone once: 7 rounds of 4 games (circle method), home and away balanced. */
function roundRobin(n = LEAGUE_SIZE) {
  const idx = [...Array(n).keys()];
  const rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const games = [];
    for (let i = 0; i < n / 2; i++) {
      const a = idx[i], b = idx[n - 1 - i];
      games.push((i === 0 ? r % 2 === 0 : i % 2 === 0) ? [a, b] : [b, a]);
    }
    rounds.push(games);
    idx.splice(1, 0, idx.pop());
  }
  return rounds;
}

/** The table from finished fixtures. rows: [{slot, p, w, d, l, gf, ga, gd, pts, form}] best first. */
function table(slots, fixtures) {
  const rows = slots.map((_, slot) => ({ slot, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0, form: [] }));
  const done = fixtures.filter((f) => f.status === 'done').sort((a, b) => a.round - b.round);
  for (const f of done) {
    const [h, a] = [rows[f.sides[0].slot], rows[f.sides[1].slot]];
    const [x, y] = f.score;
    for (const [r, gf, ga] of [[h, x, y], [a, y, x]]) {
      r.p++; r.gf += gf; r.ga += ga;
      if (gf > ga) { r.w++; r.pts += 3; r.form.unshift('W'); } else if (gf === ga) { r.d++; r.pts += 1; r.form.unshift('D'); } else { r.l++; r.form.unshift('L'); }
    }
  }
  for (const r of rows) { r.gd = r.gf - r.ga; r.form = r.form.slice(0, 5); }
  return rows.sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || a.slot - b.slot);
}

/** Where each club goes next season from its finishing place (0-based). */
function movement(tier, place) {
  if (place < UP && tier > 1) return tier - 1;
  if (place >= LEAGUE_SIZE - DOWN && tier < 4) return tier + 1;
  return tier;
}

const hash = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
/** Seven made-up clubs for a league, different in each league, levels around the division's. */
function aiFill(tier, seed, count) {
  const h = hash(seed);
  const start = h % AI_CLUBS.length;
  const out = [];
  for (let i = 0; i < count; i++) {
    const [name, short, c1, c2] = AI_CLUBS[(start + i * 7) % AI_CLUBS.length];
    out.push({ name, short, c1, c2, level: DIVISIONS[tier].aiLevel + (((h >>> (i * 3)) % 9) - 4) });
  }
  return out;
}

/** A quick result for two AI clubs (no engine needed): goals from the level gap. */
function aiResult(levelA, levelB, rng = Math.random) {
  const goals = (mine, theirs) => {
    const lambda = Math.max(0.3, 1.4 + (mine - theirs) * 0.06);
    let k = 0, p = Math.exp(-lambda), s = p; const u = rng();
    while (u > s && k < 8) { k++; p *= lambda / k; s += p; }
    return k;
  };
  return [goals(levelA + 2, levelB), goals(levelB, levelA + 2)];   // a little home edge
}

/** Penalties after a draw in a knockout tie. Shooters and keepers rated 1-99. Returns [kicksA, kicksB]. */
function penalties(shootA, keepA, shootB, keepB, rng = Math.random) {
  const pr = (s, k) => Math.min(0.9, Math.max(0.55, 0.75 + (s - k) / 200));
  const a = [0, 0];
  for (let i = 0; i < 5; i++) { if (rng() < pr(shootA, keepB)) a[0]++; if (rng() < pr(shootB, keepA)) a[1]++; }
  for (let i = 0; a[0] === a[1] && i < 30; i++) { if (rng() < pr(shootA, keepB)) a[0]++; if (rng() < pr(shootB, keepA)) a[1]++; }
  if (a[0] === a[1]) a[rng() < 0.5 ? 0 : 1]++;
  return a;
}

// ─── the weekly Fourside Cup (design) ───
const CUP = {
  ENTRY: 250, HOUSE_POOL: 3000,            // pool = 3,000 from Fourside + 250 for each entry
  DRAW: { weekday: 4, hour: 18 },          // entries Monday to Thursday 6 PM, then the draw
  ROUND_HOURS: 12,                         // one round every 12 hours
  MIN_ENTRIES: 4,
  FILL_TO: 8,                              // short of 8 at the draw: AI managers fill the bracket (Dogara)
  FINAL: { day: 7, open: 12, deadline: 21 },   // the final has a fixed date: Sunday, open 12 noon to 9 PM Lagos (then it kicks off live)
  SPLIT: { winner: 0.5, runnerUp: 0.25, semi: 0.125 },
};
const cupDrawAt = (key) => seasonStart(key) + (CUP.DRAW.weekday - 1) * DAY + CUP.DRAW.hour * HOUR;
const cupFinalAt = (key) => seasonStart(key) + (CUP.FINAL.day - 1) * DAY + CUP.FINAL.open * HOUR;
const cupFinalDeadline = (key) => seasonStart(key) + (CUP.FINAL.day - 1) * DAY + CUP.FINAL.deadline * HOUR;
/** Hours per round before the final, so every round fits between the draw and the fixed final (12 at most). */
const cupRoundHours = (key, size) => { const pre = Math.max(1, Math.round(Math.log2(size)) - 1); return Math.min(CUP.ROUND_HOURS, Math.floor(((cupFinalAt(key) - cupDrawAt(key)) / HOUR / pre) * 10) / 10); };
const bracketSize = (n) => { let s = 2; while (s < n) s *= 2; return s; };
const roundName = (teamsLeft) => (teamsLeft === 2 ? 'Final' : teamsLeft === 4 ? 'Semi-finals' : teamsLeft === 8 ? 'Quarter-finals' : `Round of ${teamsLeft}`);
/** First round pairs, byes for the top seeds when the field isn't a power of 2. seeds: best first. */
function draw(seeds, rng = Math.random) {
  const size = bracketSize(seeds.length);
  const byes = size - seeds.length;
  const top = seeds.slice(0, byes);
  const rest = seeds.slice(byes);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  const ties = top.map((s) => [s, null]);
  for (let i = 0; i < rest.length; i += 2) ties.push([rest[i], rest[i + 1]]);
  return ties;
}
function cupPrizes(pool) { return { winner: Math.round(pool * CUP.SPLIT.winner), runnerUp: Math.round(pool * CUP.SPLIT.runnerUp), semi: Math.round(pool * CUP.SPLIT.semi) }; }

// ─── tournaments ───
const TOURNAMENT = {
  SIZES: [4, 8, 16], MAX_PRIZE: B.TOURNAMENT.MAX_PRIZE, PRIZES: { winner: B.TOURNAMENT.REWARDS_BY_ROUND.winner, runnerUp: B.TOURNAMENT.REWARDS_BY_ROUND.runner_up, semi: B.TOURNAMENT.REWARDS_BY_ROUND.semi },
  START_WINDOW_MS: 3 * 60_000,             // design: "You get 3 minutes to play each match or you go out"
  ROUND_MS: 10 * 60_000,                   // a round: 3 minutes to kick off, then the match itself
  JOIN_OPENS_MS: 30 * 60_000,
  ENTRY_FEES: [0, 50, 100, 250, 500],
  // Two a day, on Lagos time (design: Quick Classic and Spot-kick Showdown).
  DAILY: [
    { key: 'classic', name: 'Quick Classic', mode: 'match', hour: 19, size: 16 },
    { key: 'spotkick', name: 'Spot-kick Showdown', mode: 'shootout', hour: 20, size: 16 },
  ],
};
function checkCustom({ name, size, mode, entry, startsInMin }) {
  if (typeof name !== 'string' || name.trim().length < 3 || name.trim().length > 32) return no('Give it a name of 3 to 32 letters.');
  if (!TOURNAMENT.SIZES.includes(size)) return no('Pick 4, 8 or 16 managers.');
  if (!['match', 'shootout'].includes(mode)) return no('Pick matches or penalty shootouts.');
  if (!TOURNAMENT.ENTRY_FEES.includes(entry)) return no('Pick an entry fee: free, 50, 100, 250 or 500 MW.');
  if (!Number.isInteger(startsInMin) || startsInMin < 5 || startsInMin > 7 * 24 * 60) return no('Start it between 5 minutes and a week from now.');
  return ok();
}
/** A custom tournament's prizes: the entries, split 60/25/7.5/7.5, capped by the bot's 10,000 max. */
function customPrizes(entry, players) {
  const pool = Math.min(TOURNAMENT.MAX_PRIZE, entry * players);
  return { pool, winner: Math.round(pool * 0.6), runnerUp: Math.round(pool * 0.25), semi: Math.round(pool * 0.075) };
}

// ─── predictions (design: right result 3 points, exact score 2 more; top 3 each week win prizes) ───
const PREDICT = { RESULT: 3, EXACT: 2, PRIZES: [1000, 600, 300] };
const outcome = (s) => (s[0] > s[1] ? 'H' : s[0] < s[1] ? 'A' : 'D');
function predictionPoints(pick, score) {
  if (!pick || !score) return 0;
  let pts = 0;
  if (pick.result === outcome(score)) pts += PREDICT.RESULT;
  if (Array.isArray(pick.score) && pick.score[0] === score[0] && pick.score[1] === score[1]) pts += PREDICT.EXACT;
  return pts;
}

// ─── bets (decided: earned MW only; stakes 20-5,000; a daily limit you set; never your own matches) ───
const BETS = { MIN: B.TBET.MIN_STAKE, MAX: B.TBET.MAX_STAKE, LIMITS: [1000, 2500, 5000, 10000], DEFAULT_LIMIT: 5000, MARGIN: 1.08, MAX_PICKS: 5, MAX_ODDS: 50 };
/** Odds for home / draw / away from the two ratings, with the house margin. */
function odds(ratingH, ratingA) {
  const diff = (ratingH + 2) - ratingA;
  const pH0 = 1 / (1 + Math.pow(10, -diff / 14));
  const pD = Math.max(0.12, 0.28 - Math.abs(diff) * 0.006);
  const pH = pH0 * (1 - pD), pA = (1 - pH0) * (1 - pD);
  const o = (p) => Math.max(1.05, Math.round((1 / (p * BETS.MARGIN)) * 100) / 100);
  return { H: o(pH), D: o(pD), A: o(pA) };
}
// ─── matches worked out by the server are shown "live" over SHOW_MINUTES: goals come out minute by minute, bets settle at the end ───
const SHOW_MINUTES = 10, INPLAY_LAST_MINUTE = 80;
function goalTimeline(score, rng = Math.random) {
  const tl = [];
  score.forEach((n, side) => { for (let i = 0; i < n; i++) tl.push({ m: 1 + Math.floor(rng() * 90), s: side }); });
  return tl.sort((a, b) => a.m - b.m);
}
function liveState(show, t) {
  const span = SHOW_MINUTES * 60000, from = Date.parse(show.from);
  const minute = Math.max(0, Math.min(90, Math.floor(((t - from) / span) * 90)));
  const score = [0, 0];
  for (const g of show.tl) if (g.m <= minute) score[g.s]++;
  return { minute, score, over: t >= from + span };
}
function liveOdds(ratingH, ratingA, score, minute) {
  const diff = (ratingH + 2) - ratingA, share = 1 / (1 + Math.pow(10, -diff / 14));
  const left = Math.max(0, 90 - minute) / 90, lh = 2.6 * share * left, la = 2.6 * (1 - share) * left;
  const pois = (l) => { const out = []; let p = Math.exp(-l); for (let k = 0; k <= 9; k++) { out.push(p); p = (p * l) / (k + 1); } return out; };
  const ph = pois(lh), pa = pois(la);
  let H = 0, D = 0, A = 0;
  for (let i = 0; i <= 9; i++) for (let j = 0; j <= 9; j++) { const fh = score[0] + i, fa = score[1] + j, p = ph[i] * pa[j]; if (fh > fa) H += p; else if (fh < fa) A += p; else D += p; }
  const o = (p) => (p > 0.97 ? null : p < 0.02 ? null : Math.min(30, Math.max(1.03, Math.round((1 / (p * BETS.MARGIN)) * 100) / 100)));
  return { H: o(H), D: o(D), A: o(A) };
}
function checkSlip(picks, stake) {
  if (!Array.isArray(picks) || !picks.length) return no('Add a pick to your slip.');
  if (picks.length > BETS.MAX_PICKS) return no(`Up to ${BETS.MAX_PICKS} picks in a combo.`);
  if (new Set(picks.map((p) => p.fixtureId)).size !== picks.length) return no('One pick per match.');
  if (!Number.isInteger(stake) || stake < BETS.MIN || stake > BETS.MAX) return no(`Stakes from ${BETS.MIN} to ${BETS.MAX.toLocaleString('en')} MW.`);
  return ok();
}

// ─── awards ───
/** Player of the Month points (design: from ratings, goals and wins). */
const potmPoints = (line) => Math.round(line.ratingSum * 2 + line.goals * 5 + line.wins * 2 + line.motm * 4);
const POTM = { PRIZE: 2000, VOTE_FROM_DAY: 20, VOTE_POINTS: 3 };

module.exports = { SHOW_MINUTES, INPLAY_LAST_MINUTE, goalTimeline, liveState, liveOdds,
  LEAGUE_SIZE, MATCHDAYS, UP, DOWN, SIM_WEAKER, DIVISIONS, TIERS, AI_CLUBS, SEASON_ONE,
  weekday, seasonKey, seasonNumber, seasonStart, seasonEnd, matchdayOf, matchdayDeadline,
  roundRobin, table, movement, aiFill, aiResult, penalties, hash,
  CUP, cupDrawAt, cupFinalAt, cupFinalDeadline, cupRoundHours, bracketSize, roundName, draw, cupPrizes,
  TOURNAMENT, checkCustom, customPrizes,
  PREDICT, outcome, predictionPoints, BETS, odds, checkSlip, potmPoints, POTM,
};
