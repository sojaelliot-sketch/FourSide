// Online play (group 4): friends, challenges, the lobby and penalty shootouts between two managers.
// Rules from the design and Dogara: you can only challenge accepted friends who are online; the
// challenger waits in a lobby for 5 minutes; if either side leaves, it expires and no MW is taken.
const B = require('./bot');

const FRIENDS_MAX = 200;
const LOBBY_MS = 5 * 60_000;
const RECONNECT_GRACE_MS = 20_000;       // an online player who drops gets 20 s to come back
const CHALLENGES_PER_HOUR = 20;
const SHOOTOUT_STAKES = [50, 100, 250];  // Play page
const SHOOTOUT_PICK_MS = 5000;           // 5 s to pick a corner or a dive
const PAIR_FULL_PAY = 5;                 // the same two clubs: rewards for the first 5 matches a day, then none (stops win trading)
const ZONES = [[-1, 1], [0, 1], [1, 1], [-1, 0], [0, 0], [1, 0]];   // the 6 spots, as in the match screen
const ZONE_NAMES = ['top left', 'top middle', 'top right', 'bottom left', 'bottom middle', 'bottom right'];

/** Fourside ID shown on profiles and used to find friends: #HAR-1412 */
function voltaId(club) {
  const short = (club.short || club.name.replace(/[^A-Za-z]/g, '').slice(0, 3) || 'VOL').toUpperCase().slice(0, 3).padEnd(3, 'X');
  let h = 0; for (const c of club.id) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
  return `#${short}-${String(1000 + (h % 9000))}`;
}

const normalId = (q) => String(q || '').trim().toUpperCase().replace(/^#?/, '#');

/** Mulberry32, so a shootout can be checked again from its seed and picks. */
function dice(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/**
 * One kick, the same sums as the match screen's shootout (match-sim penStrike):
 * the shot lands near the chosen spot, worse shooters and rushed shots stray more,
 * a keeper who dives the right way and is close enough saves it.
 * aim, dive = 0..5 (null = ran out of time: the shooter rushes it down the middle, the keeper stays put).
 */
function kick({ aim, dive, shooting, keeping, rng }) {
  const rushed = aim == null;
  const sc = ZONES[rushed ? 4 : aim], kc = ZONES[dive == null ? 4 : dive];
  const randn = () => (rng() + rng() + rng() - 1.5) / 1.5;
  const base = { u: sc[0] * 0.68, v: sc[1] ? 0.76 : 0.2 };
  const err = (1 - shooting / 99) * 0.42 + (rushed ? 0.3 : 0) + 0.06;
  const u = base.u + randn() * err, v = Math.max(0.04, Math.min(1.3, base.v + randn() * err * 0.7));
  const keep = { u: kc[0] * 0.6, v: kc[1] ? 0.7 : 0.25 };
  let res;
  if (Math.abs(u) > 1.05 || v > 1.06) res = 'miss';
  else if (Math.abs(u) > 0.95 || v > 0.95) res = 'post';
  else res = Math.hypot(u - keep.u, (v - keep.v) * 1.3) < 0.3 + (keeping / 99) * 0.2 ? 'saved' : 'goal';
  return { res, aim: rushed ? 4 : aim, dive: dive == null ? 4 : dive, rushed, shot: { u: Math.round(u * 100) / 100, v: Math.round(v * 100) / 100 } };
}

/** Is the shootout over? kicks = [[true,false,...],[...]] (true = scored). Five each, then sudden death. */
function shootoutOver(kicks) {
  const [k0, k1] = kicks;
  const g0 = k0.filter(Boolean).length, g1 = k1.filter(Boolean).length;
  if (k0.length <= 5 && k1.length <= 5) {
    const r0 = 5 - k0.length, r1 = 5 - k1.length;
    if (g0 + r0 < g1 || g1 + r1 < g0) return true;
    if (k0.length === 5 && k1.length === 5 && g0 !== g1) return true;
    return false;
  }
  return k0.length === k1.length && g0 !== g1;
}

/** Who shoots next: sides take turns, each through its takers (best shooters first). */
function nextTurn(kicks) { return kicks[0].length > kicks[1].length ? 1 : 0; }

/** Pot for a shootout: both stakes; the winner takes it (double the stake). */
const pot = (stake) => stake * 2;

module.exports = {
  FRIENDS_MAX, LOBBY_MS, RECONNECT_GRACE_MS, CHALLENGES_PER_HOUR, SHOOTOUT_STAKES, SHOOTOUT_PICK_MS, PAIR_FULL_PAY, ZONES, ZONE_NAMES,
  ENTRY: B.ECONOMY.MATCH_ENTRY_FEE, voltaId, normalId, dice, kick, shootoutOver, nextTurn, pot,
};
