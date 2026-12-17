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
  // Phase 9 (Dogara): Legendary is scarce by SUPPLY, not by price. However many packs are opened,
  // only this many Legendary players reach managers a day (packs + agent + house listings together);
  // past it, a Legendary roll becomes Elite. Grows slowly with the number of managers.
  LEGEND_RELEASE_BASE: 1,
  LEGEND_RELEASE_PER: 30,   // one more a day per 30 managers
  LEGEND_RELEASE_MAX: 6,
};
/** How many Legendary players may reach managers today. */
const legendRelease = (managers = 0) => Math.min(BAL.LEGEND_RELEASE_MAX, BAL.LEGEND_RELEASE_BASE + Math.floor(Math.max(0, managers) / BAL.LEGEND_RELEASE_PER));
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


// ─── scarcity (phase 9, Dogara): new players fill what the market is short of ───
// Positions, the stat a player is best at, and PlayStyles are counted across the free-agent pool.
// Whatever is rare in the pool is made more often, so the market stays varied and nothing runs out.
const POS_SHARE = { GK: 0.14, DEF: 0.29, MID: 0.29, FWD: 0.28 };
const OUT_STATS = ['pace', 'skill', 'shooting', 'passing', 'stamina', 'composure'];
const POS_KEY_STATS = { DEF: ['stamina', 'composure'], MID: ['passing', 'skill'], FWD: ['shooting', 'pace'] };
const bestStat = (p) => OUT_STATS.slice().sort((a, b) => (p.stats[b] || 0) - (p.stats[a] || 0))[0];

/** What the pool is short of. pool = free agents. Returns weights and a note for each. */
function scarcity(pool, playstyleKeys = []) {
  const n = pool.length || 1;
  const pos = {}, stat = {}, ps = {};
  for (const k of Object.keys(POS_SHARE)) pos[k] = 0;
  for (const k of OUT_STATS) stat[k] = 0;
  for (const k of playstyleKeys) ps[k] = 0;
  for (const p of pool) {
    pos[p.pos] = (pos[p.pos] || 0) + 1;
    if (p.role !== 'goalkeeper') stat[bestStat(p)]++;
    for (const k of p.playstyles || []) { const b = String(k).replace(/\+$/, ''); ps[b] = (ps[b] || 0) + 1; }
  }
  // weight = how far under its fair share it is (1 = at share, up to 4 when missing)
  const posW = {}, statW = {}, psW = {};
  for (const [k, share] of Object.entries(POS_SHARE)) posW[k] = Math.min(4, Math.max(0.25, share / Math.max(0.02, pos[k] / n)));
  const outN = Math.max(1, n - (pos.GK || 0));
  for (const k of OUT_STATS) statW[k] = Math.min(4, Math.max(0.25, 0.2 / Math.max(0.02, stat[k] / outN)));
  const psAvg = Math.max(1, Object.values(ps).reduce((a, b) => a + b, 0) / Math.max(1, playstyleKeys.length));
  for (const k of playstyleKeys) psW[k] = Math.min(5, Math.max(0.3, psAvg / Math.max(0.5, ps[k])));
  return { pos, stat, ps, posW, statW, psW, size: pool.length };
}

/** Pick a key by weight. */
function pickW(rng, w) { const t = Object.values(w).reduce((a, b) => a + b, 0); let r = rng() * t; for (const [k, v] of Object.entries(w)) { r -= v; if (r < 0) return k; } return Object.keys(w)[0]; }

/**
 * The shape of one new player from the scarcity: his position, the stat he is best at,
 * and why. The caller makes the player, then tunes his stats with shapeStats.
 */
function design(rng, sc) {
  // fill the biggest gap first: how many each position is short of its share (a little jitter breaks ties)
  const gap = (counts, shares, size) => Object.entries(shares).map(([k, sh]) => [k, sh * (size + 1) - (counts[k] || 0) + rng() * 0.5]).sort((a, b) => b[1] - a[1])[0][0];
  const pos = gap(sc.pos, POS_SHARE, sc.size);
  const outSize = Math.max(0, sc.size - (sc.pos.GK || 0));
  const focus = pos === 'GK' ? null : gap(sc.stat, Object.fromEntries(OUT_STATS.map((k) => [k, 0.2])), outSize);
  const why = [];
  const share = (k) => Math.round(((sc.pos[k] || 0) / Math.max(1, sc.size)) * 100);
  if (sc.posW[pos] > 1.15) why.push(`${pos} short (${share(pos)}% of the market, ${Math.round(POS_SHARE[pos] * 100)}% wanted)`);
  if (focus && sc.statW[focus] > 1.15) why.push(`few ${focus} specialists (${sc.stat[focus]})`);
  return { pos, focus, why };
}

/** His stats tuned to his position and focus: key stats up, the rest down, so his OVR stays in his rarity. */
function shapeStats(stats, pos, focus, rng) {
  const s = { ...stats };
  if (pos === 'GK') return s;
  const keys = new Set([...(POS_KEY_STATS[pos] || []), focus].filter(Boolean));
  let moved = 0;
  for (const k of keys) { const add = k === focus ? 6 + Math.floor(rng() * 5) : 3 + Math.floor(rng() * 3); s[k] = Math.min(99, (s[k] || 50) + add); moved += add; }
  const rest = OUT_STATS.filter((k) => !keys.has(k));
  for (const k of rest) s[k] = Math.max(25, (s[k] || 50) - Math.round(moved / rest.length / 1.5));
  // his focus is his best stat: that is what the market was short of
  if (focus) { const top = Math.max(...OUT_STATS.filter((k) => k !== focus).map((k) => s[k] || 0)); if (s[focus] <= top) s[focus] = Math.min(99, top + 2); }
  return s;
}

module.exports = { BAL, RARITIES, plan, legendRelease, POS_SHARE, OUT_STATS, scarcity, design, shapeStats, bestStat };
