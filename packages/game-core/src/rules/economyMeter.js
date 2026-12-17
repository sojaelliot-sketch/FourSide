// The economy meter (watching only, for now). Every night it records how much MW exists,
// how much was made and spent, and works out whether prices are drifting up (inflation).
// Later (group 8) the thermostat moves the levers by itself, inside these limits.

const TARGET_WEEKLY_PCT = 2;     // MW per active club may grow about 2% a week, no more
const LEVERS = {
  luxuryPricePct: { min: 80, max: 150, step: 5, start: 100 },   // shop luxuries (decorations, styles), never essentials
  marketTaxPct: { min: 3, max: 10, step: 1, start: 5 },        // bot's 5% to start
  rewardPct: { min: 85, max: 115, step: 5, start: 100 },       // match and daily rewards
  // total control (Dogara): every other price in the game follows one of these too
  costPct: { min: 90, max: 120, step: 3, start: 100 },          // training, stadium, academy, entry fees, surgery
  shopPricePct: { min: 90, max: 125, step: 3, start: 100 },     // every shop item, packs and XP included
  marketPricePct: { min: 85, max: 130, step: 3, start: 100 },   // player values: market price bounds, pool, agent and quick-sell prices
};
const startLevers = () => Object.fromEntries(Object.entries(LEVERS).map(([k, v]) => [k, v.start]));

/** Average of a list. */
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/**
 * snaps: daily snapshots, oldest first: { day, totalMW, made, spent, activeClubs, boughtMW? }.
 * Returns how hot the economy is and which way each lever would move.
 */
function analyse(snaps, levers = startLevers()) {
  const last = snaps.slice(-7);
  const prev = snaps.slice(-14, -7);
  const perClub = (s) => (s.activeClubs > 0 ? s.totalMW / s.activeClubs : 0);
  const nowPer = avg(last.map(perClub));
  const thenPer = avg(prev.map(perClub));
  const weeklyPct = thenPer > 0 ? ((nowPer - thenPer) / thenPer) * 100 : null;
  const made = last.reduce((a, s) => a + s.made, 0);
  const spent = last.reduce((a, s) => a + s.spent, 0);
  const sinkRatio = made > 0 ? spent / made : null;   // 1 = every MW made was spent again

  let status = 'learning';
  if (weeklyPct != null) status = weeklyPct > TARGET_WEEKLY_PCT * 2 ? 'hot' : weeklyPct > TARGET_WEEKLY_PCT ? 'warm' : weeklyPct < -TARGET_WEEKLY_PCT ? 'cold' : 'calm';

  const dir = { hot: 1, warm: 1, calm: 0, cold: -1, learning: 0 }[status];
  const move = (k, sign) => {
    const L = LEVERS[k];
    return Math.max(L.min, Math.min(L.max, levers[k] + sign * dir * L.step));
  };
  const suggested = { luxuryPricePct: move('luxuryPricePct', 1), marketTaxPct: move('marketTaxPct', 1), rewardPct: move('rewardPct', -1) };

  const notes = {
    learning: 'Needs two weeks of data before it can judge.',
    calm: 'MW is growing at a healthy pace. Nothing to change.',
    warm: 'MW is growing a little fast. A small nudge would cool it.',
    hot: 'MW is piling up fast. Prices will feel cheap soon; nudge the levers.',
    cold: 'Players are short of MW. Rewards could go up a step.',
  };
  return { status, weeklyPct: weeklyPct == null ? null : Math.round(weeklyPct * 10) / 10, target: TARGET_WEEKLY_PCT, sinkRatio: sinkRatio == null ? null : Math.round(sinkRatio * 100) / 100, made, spent, levers, suggested, applied: false, note: notes[status] };
}

// The levers in force now (the server loads them at start and after every thermostat decision).
let current = startLevers();
const levers = () => current;
const setLevers = (l) => { current = { ...startLevers(), ...(l || {}) }; return current; };

module.exports = { TARGET_WEEKLY_PCT, LEVERS, startLevers, analyse, levers, setLevers };
