// The market balance bot's rules: is the free-agent pool big enough for the number of managers?
// Dogara: make sure the market never runs out of players, never by giving players to squads,
// and never a duplicate. So the bot only ever ADDS brand-new, uniquely named free agents.
const BAL = {
  MIN_POOL: 250,            // the pool never drops below this many free agents
  PER_MANAGER: 3,           // ...or 3 per active manager (7 days), whichever is more
  LOW_WATER: 0.6,           // top up only once the pool falls under 60% of the target
  MAX_PER_RUN: 100,         // at most this many new players an hour, so a rush can't flood the game
  SHARE: { Common: 0.52, Rare: 0.30, Elite: 0.14, Legendary: 0.04 },
  LEGENDARY_MIN_CAP: 40,    // Legendary players in the whole game: the roster's 40...
  LEGENDARY_PER: 25,        // ...plus one more allowed per 25 managers
  KEEPERS: 0.14,            // share of new players who are keepers
};
const RARITIES = ['Common', 'Rare', 'Elite', 'Legendary'];

/**
 * What the pool should hold, and what to make now.
 * counts = { managers, activeManagers, pool: {rarity: n}, total: {rarity: n} }
 * Returns { target, poolSize, low, make: {rarity: n}, legendaryCap, reason }.
 */
function plan(counts) {
  const pool = counts.pool || {}, total = counts.total || {};
  const target = Math.max(BAL.MIN_POOL, Math.ceil((counts.activeManagers || 0) * BAL.PER_MANAGER));
  const poolSize = RARITIES.reduce((t, r) => t + (pool[r] || 0), 0);
  const low = Math.floor(target * BAL.LOW_WATER);
  const legendaryCap = Math.max(BAL.LEGENDARY_MIN_CAP, BAL.LEGENDARY_MIN_CAP + Math.floor((counts.managers || 0) / BAL.LEGENDARY_PER));
  const make = { Common: 0, Rare: 0, Elite: 0, Legendary: 0 };
  if (poolSize >= low) return { target, poolSize, low, make, legendaryCap, reason: `The market has ${poolSize} free agents (top-up starts under ${low}).` };
  // what each rarity is short of its share, then scaled down together if that's more than one run may add
  const want = {};
  for (const r of RARITIES) want[r] = Math.max(0, Math.round(target * BAL.SHARE[r]) - (pool[r] || 0));
  want.Legendary = Math.min(want.Legendary, Math.max(0, legendaryCap - (total.Legendary || 0)));
  const all = RARITIES.reduce((t, r) => t + want[r], 0);
  const k = all > BAL.MAX_PER_RUN ? BAL.MAX_PER_RUN / all : 1;
  for (const r of RARITIES) make[r] = Math.floor(want[r] * k);
  const n = RARITIES.reduce((t, r) => t + make[r], 0);
  return { target, poolSize, low, make, legendaryCap, reason: n ? `Only ${poolSize} free agents for ${counts.activeManagers || 0} active managers: adding ${n} new players.` : 'The pool is low but every rarity is at its share.' };
}

module.exports = { BAL, RARITIES, plan };
