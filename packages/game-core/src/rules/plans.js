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
  studyPerDay:     [3, 5, 8, Infinity],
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

function limit(club, name) { const row = LIMITS[name]; if (!row) throw new Error('Unknown limit: ' + name); return row[tierOf(club)]; }

module.exports = { TIER, NAMES, PERKS, LIMITS, tierOf, canUse, limit };
