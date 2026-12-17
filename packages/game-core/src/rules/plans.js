// Subscription plans and which perks each one unlocks.
// The server must call these: never trust the page to say what a player may do.
const TIER = { FREE: 0, CLUB: 1, PRO: 2, LEGEND: 3 };
const NAMES = ['Free', 'Club', 'Pro', 'Legend'];

// perk -> lowest plan that has it. freeTry: every other plan gets ONE go first (Dogara's rule).
const PERKS = {
  planC:            { min: TIER.CLUB,   freeTry: true },
  advancedBadgeKit: { min: TIER.CLUB,   freeTry: true },
  extraSquads:      { min: TIER.CLUB,   freeTry: false },
  auctions:         { min: TIER.CLUB,   freeTry: false },   // hosting; daily limits in LIMITS
  matchLook:        { min: TIER.PRO,    freeTry: true },
  moreThanOneGroup: { min: TIER.LEGEND, freeTry: false },
  customTournament: { min: TIER.LEGEND, freeTry: true },
  legendaryStyles:  { min: TIER.LEGEND, freeTry: false },
  freeApplyPlan:    { min: TIER.LEGEND, freeTry: false },
};

const LIMITS = {
  studyPerDay:     [1, 3, 5, 7],   // Dogara, phase 10: Free 1, Club 3, Pro 5, Legend 7 (more from the + sheet)
  instructions:    [2, 3, 5, 8],
  chantsPerDay:    [6, 8, 10, 12],   // the chants a new club starts with (a stock: never refilled, Chant pack in the shop adds 5)   // advanced instructions per game plan
  marketListings:  [8, 12, 16, 24],
  dailySpins:      [1, 2, 3, 4],
  trainingPerDay:  [3, 4, 5, 6],
  monthlyMW:       [0, 1000, 3000, 8000],
  dailyBonusPct:   [0, 10, 20, 30],
  shopDiscountPct: [0, 0, 5, 10],
  // auctions (Dogara): Free can't host and joins one a day; paid plans 3 a day up to unlimited
  auctionHostsPerDay: [0, 3, 10, Infinity],
  auctionJoinsPerDay: [1, 3, 10, Infinity],
};

// Site themes by plan (Dogara): Free has the classic look; Club adds one; Pro two good ones; Legend three legendary ones.
const THEMES = [
  { key: 'classic', name: 'Classic', tier: 0, about: 'The Fourside navy and cream.' },
  { key: 'pitch', name: 'Night Pitch', tier: 1, about: 'Deep green, like a floodlit pitch after dark.' },
  { key: 'floodlights', name: 'Floodlights', tier: 2, about: 'Cool steel and bright white, stadium lights on.' },
  { key: 'dusk', name: 'Derby Dusk', tier: 2, about: 'Plum and warm sand, kick-off at sunset.' },
  { key: 'obsidian', name: 'Obsidian Gold', tier: 3, about: 'Black and gold. Trophy-cabinet quiet.' },
  { key: 'royal', name: 'Royal Eko', tier: 3, about: 'Royal blue with cream and gold trim.' },
  { key: 'emerald', name: 'Emerald Crown', tier: 3, about: 'Rich emerald with gold, for champions.' },
];
const themeOk = (club, key) => { const t = THEMES.find((x) => x.key === key); return !!t && tierOf(club) >= t.tier; };
function tierOf(club) { const t = club && club.subTier; return Number.isInteger(t) && t >= 0 && t <= 3 ? t : 0; }

/** Can this club use the perk? Returns { ok, viaFreeTry, reason }. tried = set/array of perks already tried. */
function canUse(club, perk, tried = []) {
  const p = PERKS[perk];
  if (!p) throw new Error('Unknown perk: ' + perk);
  if (tierOf(club) >= p.min) return { ok: true, viaFreeTry: false };
  const used = tried instanceof Set ? tried.has(perk) : tried.includes(perk);
  if (p.freeTry && !used) return { ok: true, viaFreeTry: true };
  return { ok: false, reason: 'Needs ' + NAMES[p.min] + (p.min < 3 ? ' or above' : '') };
}

function limit(club, name) { const row = LIMITS[name]; if (!row) throw new Error('Unknown limit: ' + name); const L = require('./levels'); return row[tierOf(club)] + (club && club.id ? L.perkAdd(L.mgrLevel(club), name) : 0); }

module.exports = { THEMES, themeOk, TIER, NAMES, PERKS, LIMITS, tierOf, canUse, limit };
