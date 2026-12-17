// The inflation thermostat (phase 9). Fourside's MW works like a small country's money, so this
// borrows what real central banks and big online-game economies (EVE Online's monthly economic
// reports) do:
//   1. Measure: money supply per active manager (M), a price index of what managers actually pay
//      each other for players of the same quality (P), and the faucets (MW made) against the
//      sinks (MW spent) by kind.
//   2. Target: M may grow about 2% a week (new managers bring new players, so a little growth is
//      healthy) and prices should stay flat (0-2% a week).
//   3. Act like a careful central bank: a PI controller (how far off now + how long it has been
//      off), a dead band so it ignores noise, one small step a day at most, and no flip-flopping.
//   4. Bought MW keeps its value: the thermostat cools the economy by paying a little less in
//      rewards and taxing trades a little more first. Shop luxury prices move only as a last resort,
//      and MW bundle prices and essentials never move.
const { LEVERS, startLevers } = require('./economyMeter');

const TARGET = { moneyWeeklyPct: 2, priceWeeklyPct: 1 };
const DEAD_BAND = 0.6;            // |signal| below this: leave everything alone
const KP = 0.35, KI = 0.12;      // how hard it reacts to "off now" and to "off for days"
const I_MAX = 12;                 // the memory term can't run away
const COOLDOWN_DAYS = 2;          // a lever that just moved one way waits 2 days before moving back
const SPIKE_X = 3;                // a day minting 3x the usual is flagged for the owner

const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const median = (xs) => { if (!xs.length) return null; const s = xs.slice().sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const round1 = (x) => (x == null ? null : Math.round(x * 10) / 10);

/** Faucets (MW printed) and sinks (MW destroyed) by plain name, from the ledger's reasons. */
const KINDS = {
  rewards: ['match_reward', 'mode:', 'daily', 'hustle', 'spin', 'mission', 'mission_bonus', 'invite:', 'event:', 'news:', 'subscription_grant', 'tutorial'],
  prizes: ['cup:prize', 'tourn:prize', 'tourn:pool', 'season:', 'predict:', 'potm', 'award', 'bet'],
  bought: ['purchase', 'redeem'],
  fees: ['match_entry', 'tourn:entry', 'tourn:refund', 'cup:entry', 'refund_reversal'],
  club: ['training', 'upkeep', 'wages', 'stadium_upgrade', 'study_apply', 'player'],
  shop: ['decoration', 'pitch_pattern', 'seats', 'ground_rename', 'shop:', 'style', 'pack', 'kit', 'badge', 'rename'],
};
// money that mostly changes hands between managers: only what's left over (tax, fees, bank payouts) counts
const NET = { market: /^market:/, gifts: /^gift:/, loans: /^loan/, savings: /^savings:/, groups: /^group:/, shootouts: /^shootout_/ };
function kindOf(reason) {
  for (const [k, list] of Object.entries(KINDS)) if (list.some((r) => (r.endsWith(':') ? reason.startsWith(r) : reason === r || reason.startsWith(r + ':')))) return k;
  return 'other';
}
/** byReason {reason: {made, spent}} -> { faucets: {kind: MW}, sinks: {kind: MW} }. */
function flowsByKind(byReason = {}) {
  const faucets = {}, sinks = {}, net = {};
  for (const [r, v] of Object.entries(byReason)) {
    const nk = Object.keys(NET).find((k) => NET[k].test(r));
    if (nk) { net[nk] = (net[nk] || 0) + (v.made || 0) - (v.spent || 0); continue; }
    const k = kindOf(r);
    if (v.made) faucets[k] = (faucets[k] || 0) + v.made;
    if (v.spent) sinks[k] = (sinks[k] || 0) + v.spent;
  }
  for (const [k, n] of Object.entries(net)) { if (n > 0) faucets[k] = n; else if (n < 0) sinks[k] = -n; }
  return { faucets, sinks };
}

/**
 * Price index from player sales: sales [{ at (ms), price, rarity, ovr }].
 * Same-quality baskets (rarity + 5-point OVR band); weekly change = weighted geometric mean of
 * each basket's median this week over last week, weighted by how often it trades.
 */
function priceChange(sales, nowMs) {
  const W = 7 * 86_400_000;
  const key = (s) => `${s.rarity || '?'}:${Math.floor((s.ovr || 0) / 5) * 5}`;
  const cur = new Map(), prev = new Map();
  for (const s of sales) {
    const age = nowMs - s.at;
    const m = age >= 0 && age < W ? cur : age >= W && age < 2 * W ? prev : null;
    if (!m || !(s.price > 0)) continue;
    const k = key(s); if (!m.has(k)) m.set(k, []); m.get(k).push(s.price);
  }
  let wsum = 0, lsum = 0, n = 0;
  for (const [k, xs] of cur) {
    const ys = prev.get(k); if (!ys) continue;
    const w = Math.min(xs.length, ys.length);
    lsum += w * Math.log(median(xs) / median(ys)); wsum += w; n += w;
  }
  if (n < 4) return { pct: null, sales: n };   // too few comparable sales to judge
  return { pct: round1((Math.exp(lsum / wsum) - 1) * 100), sales: n };
}

/**
 * The daily decision. snaps: daily snapshots oldest first ({ day, totalMW, activeClubs, made, spent,
 * byReason, priceWeeklyPct }); levers: current lever values; mem: { integral, lastMove: {lever: {day, dir}} }.
 * Returns the reading, the new levers, the moves made (with reasons in plain words) and new memory.
 */
function thermostat(snaps, levers = startLevers(), mem = {}) {
  const day = snaps.length ? snaps[snaps.length - 1].day : null;
  const per = (s) => (s.activeClubs > 0 ? s.totalMW / s.activeClubs : 0);
  const last = snaps.slice(-7), prev = snaps.slice(-14, -7);
  const moneyWeeklyPct = prev.length >= 3 && avg(prev.map(per)) > 0 ? round1((avg(last.map(per)) / avg(prev.map(per)) - 1) * 100) : null;
  const priceWeeklyPct = snaps.length ? snaps[snaps.length - 1].priceWeeklyPct ?? null : null;
  const made = last.reduce((a, s) => a + (s.made || 0), 0), spent = last.reduce((a, s) => a + (s.spent || 0), 0);
  const sinkRatio = made > 0 ? Math.round((spent / made) * 100) / 100 : null;
  const velocity = last.length && avg(last.map((s) => s.totalMW)) > 0 ? round1((spent / 7 / avg(last.map((s) => s.totalMW))) * 100) : null;   // % of all MW spent per day

  // gap: money growth over target and price change over target, prices count a bit more (that's what managers feel)
  const parts = [];
  if (moneyWeeklyPct != null) parts.push({ w: 0.45, v: moneyWeeklyPct - TARGET.moneyWeeklyPct });
  if (priceWeeklyPct != null) parts.push({ w: 0.55, v: priceWeeklyPct - TARGET.priceWeeklyPct });
  if (!parts.length && sinkRatio != null && snaps.length >= 3) parts.push({ w: 1, v: (1 - sinkRatio) * 10 });   // early days: are we making far more than we spend?
  const wsum = parts.reduce((a, p) => a + p.w, 0);
  const gap = wsum ? parts.reduce((a, p) => a + p.w * p.v, 0) / wsum : null;

  const integral = gap == null ? (mem.integral || 0) : Math.max(-I_MAX, Math.min(I_MAX, (mem.integral || 0) * 0.85 + gap));
  const signal = gap == null ? 0 : KP * gap + KI * integral;
  let status = 'learning';
  if (gap != null) status = signal > 2.5 ? 'hot' : signal > DEAD_BAND ? 'warm' : signal < -2.5 ? 'cold' : signal < -DEAD_BAND ? 'cool' : 'calm';
  const heat = gap == null ? 50 : Math.max(0, Math.min(100, Math.round(50 + signal * 12)));

  // spike watch: one day minting far more than the 7 days before
  const lastDay = snaps[snaps.length - 1], before = snaps.slice(-8, -1);
  const spike = lastDay && before.length >= 3 && avg(before.map((s) => s.made || 0)) > 0 && (lastDay.made || 0) > SPIKE_X * avg(before.map((s) => s.made || 0));

  // act: one lever, one step, in order of what hurts bought MW least
  const next = { ...levers }, moves = [], lastMove = { ...(mem.lastMove || {}) };
  const daysSince = (k) => { const lm = lastMove[k]; return lm && day ? (Date.parse(day) - Date.parse(lm.day)) / 86_400_000 : Infinity; };
  const tryMove = (k, dir, why) => {
    const L = LEVERS[k], lm = lastMove[k];
    if (lm && lm.dir === -dir && daysSince(k) < COOLDOWN_DAYS) return false;     // no flip-flopping
    if (lm && daysSince(k) < 1) return false;                                       // one step a day
    const to = Math.max(L.min, Math.min(L.max, next[k] + dir * L.step));
    if (to === next[k]) return false;
    moves.push({ lever: k, from: next[k], to, why }); next[k] = to; lastMove[k] = { day, dir };
    return true;
  };
  if (gap != null && Math.abs(signal) > DEAD_BAND) {
    const hot = signal > 0;
    const why = hot
      ? `MW per manager ${moneyWeeklyPct != null ? (moneyWeeklyPct >= 0 ? '+' : '') + moneyWeeklyPct + '% this week' : 'growing'}${priceWeeklyPct != null ? ', player prices ' + (priceWeeklyPct >= 0 ? '+' : '') + priceWeeklyPct + '%' : ''}: cooling`
      : `MW per manager ${moneyWeeklyPct != null ? moneyWeeklyPct + '% this week' : 'shrinking'}${priceWeeklyPct != null ? ', player prices ' + priceWeeklyPct + '%' : ''}: warming`;
    // cooling: take MW out first (rewards, tax); only if it stays warm do prices follow the money: costs, then the shop,
    // player values when player prices themselves climb, and luxuries last. Warming undoes it in reverse.
    const warmDays = mem.warmDays || 0, up = (k) => (next[k] > LEVERS[k].start ? -1 : 0);
    const order = hot
      ? [['rewardPct', -1], ['marketTaxPct', 1], ...(warmDays >= 3 ? [['costPct', 1]] : []), ...(warmDays >= 4 ? [['shopPricePct', 1]] : []), ...(priceWeeklyPct != null && priceWeeklyPct > TARGET.priceWeeklyPct * 2 ? [['marketPricePct', 1]] : []), ...(status === 'hot' && (mem.hotDays || 0) >= 6 ? [['luxuryPricePct', 1]] : [])]
      : [['luxuryPricePct', up('luxuryPricePct')], ['marketPricePct', up('marketPricePct')], ['shopPricePct', up('shopPricePct')], ['costPct', up('costPct')], ['marketTaxPct', up('marketTaxPct')], ['rewardPct', 1], ['marketTaxPct', -1],
        ...(status === 'cold' && (mem.coldDays || 0) >= 4 ? [['costPct', -1], ['shopPricePct', -1]] : []), ...(priceWeeklyPct != null && priceWeeklyPct < -TARGET.priceWeeklyPct * 2 ? [['marketPricePct', -1]] : [])];
    for (const [k, d] of order) if (d && tryMove(k, d, why)) break;
  } else if (gap != null && status === 'calm') {
    // calm for a while: drift luxury prices back to normal (bought MW worth the same again)
    for (const k of ['luxuryPricePct', 'shopPricePct', 'costPct', 'marketPricePct']) if (next[k] !== 100 && daysSince(k) >= 3 && tryMove(k, next[k] > 100 ? -1 : 1, 'Calm again: prices drift back to normal')) break;
  }

  const say = {
    learning: 'Still learning: it needs a week or two of games and trades before it judges.',
    calm: 'Healthy. MW and prices are growing at a normal pace, so nothing moves.',
    warm: 'A little warm. MW is piling up a bit fast, so it takes a small step to cool it.',
    hot: 'Hot. Managers have a lot of MW and prices are climbing. It is cooling step by step.',
    cool: 'A little cool. Managers are short of MW, so it eases off.',
    cold: 'Cold. MW is scarce and prices are falling. It is paying a bit more.',
  }[status];
  return {
    day, status, heat, say, signal: round1(signal), gap: round1(gap), target: TARGET,
    moneyWeeklyPct, priceWeeklyPct, sinkRatio, velocity, made, spent, spike: !!spike,
    levers: next, moves,
    mem: { integral: round1(integral), lastMove, hotDays: status === 'hot' ? (mem.hotDays || 0) + 1 : 0, warmDays: status === 'hot' || status === 'warm' ? (mem.warmDays || 0) + 1 : 0, coldDays: status === 'cold' ? (mem.coldDays || 0) + 1 : 0 },
  };
}

/** What a lever means for players, in plain words (for the Analysis page). */
const LEVER_TEXT = {
  rewardPct: { name: 'Match and daily rewards', unit: '%', hint: 'Lower = less MW printed' },
  marketTaxPct: { name: 'Transfer tax', unit: '%', hint: 'Higher = more MW removed on every sale' },
  luxuryPricePct: { name: 'Luxury shop prices', unit: '%', hint: 'Decorations, pitch, seats, balls, celebrations: last resort' },
  costPct: { name: 'Club costs', unit: '%', hint: 'Training, stadium, academy, entry fees, surgery' },
  shopPricePct: { name: 'Shop prices', unit: '%', hint: 'Every shop item, packs and XP' },
  marketPricePct: { name: 'Player values', unit: '%', hint: 'Market price limits, pool, agent and quick-sell prices' },
};

module.exports = { TARGET, DEAD_BAND, KINDS, kindOf, flowsByKind, priceChange, thermostat, LEVER_TEXT };
