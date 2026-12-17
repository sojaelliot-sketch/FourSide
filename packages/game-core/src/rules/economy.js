// Coins (MW): match rewards, the daily streak, shop prices and fees. Values from the bot unless marked.
const lever = (k) => require('./economyMeter').levers()[k] || 100;
const plans = require('./plans');

const MATCH = { entry: 10, win: 80, draw: 40, loss: 20, motm: 50 }; // bot values
const SHOOTOUT_PAYOUT = 2;                                           // a won shootout pays double the stake
const SHOOTOUT_STAKES = [50, 100, 250];

function matchReward(result, { motm = false } = {}) {
  const base = { win: MATCH.win, draw: MATCH.draw, loss: MATCH.loss }[result];
  if (base === undefined) throw new Error('result must be win, draw or loss');
  return base + (motm ? MATCH.motm : 0);
}

/* the bot's !daily: 30 MW, +15% per streak day, max 150; plans add 10/20/30% on top */
function dailyAmount(streakDay, club) {
  const n = Math.max(1, Math.floor(streakDay));
  const base = Math.min(150, Math.round(30 * (1 + (n - 1) * 0.15)));
  return Math.round(base * (1 + plans.limit(club, 'dailyBonusPct') / 100));
}

/** Day 7 of every week also gives a Starter pack. */
const dailyGivesPack = (streakDay) => streakDay > 0 && streakDay % 7 === 0;

/**
 * Claim today's daily reward. streak = { n, last } where last is 'YYYY-MM-DD' (server's day, Africa/Lagos).
 * savers = streak savers owned. Returns the new streak, the coins, and whether a saver was used.
 */
function claimDaily(streak, today, { savers = 0, club } = {}) {
  const s = { n: 0, last: '', best: 0, ...streak };
  if (s.last === today) return { ok: false, reason: 'Already claimed today', streak: s };
  const gap = s.last ? daysBetween(s.last, today) : Infinity;
  let n, usedSaver = false;
  if (gap === 1) n = s.n + 1;
  else if (gap === 2 && savers > 0) { n = s.n + 1; usedSaver = true; }
  else n = 1;
  const next = { n, last: today, best: Math.max(s.best || 0, n) };
  return { ok: true, streak: next, coins: dailyAmount(n, club), pack: dailyGivesPack(n) ? 'starter' : null, usedSaver };
}

function daysBetween(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }

/** Shop price after the plan discount (Pro 5%, Legend 10%). Coin packs are never discounted. */
function shopPrice(price, club) { return Math.round(price * (1 - plans.limit(club, 'shopDiscountPct') / 100) * lever('shopPricePct') / 100); }
/** Club costs (training, stadium, academy, entry fees, surgery) follow the thermostat's cost lever. */
function costPrice(price) { return Math.round(price * lever('costPct') / 100); }
/** Player values follow the thermostat's player-value lever. */
const marketScale = () => lever('marketPricePct') / 100;
/** Luxuries (decorations, pitch patterns, seats, balls, celebrations): the thermostat's last-resort lever applies. */
function luxuryPrice(price, club) { return Math.round(shopPrice(price, club) * require('./economyMeter').levers().luxuryPricePct / 100); }
/** Rewards printed from nothing (daily, hustle): the thermostat's reward lever applies. */
function scaledReward(coins) { return Math.round(coins * require('./economyMeter').levers().rewardPct / 100); }

/* my suggested prices (not confirmed by Dogara) */
const GROUP_COST = 6000;
function groupCost(club, groupsOwnedEver = 0) {
  const t = plans.tierOf(club);
  if (t === plans.TIER.LEGEND && groupsOwnedEver === 0) return 0;
  return t >= plans.TIER.PRO ? 3000 : GROUP_COST;
}

const STUDY_APPLY_COST = 150;   // apply a "how to beat them" plan; free on Legend
function applyPlanCost(club) { return plans.canUse(club, 'freeApplyPlan').ok ? 0 : STUDY_APPLY_COST; }

const SCOUT_REPORT = 150;       // one extra Study report
const CLUB_RENAME = 1500;       // first rename free
const BADGE_CHANGE = 200;       // first design free (bot)

module.exports = { costPrice, marketScale, MATCH, SHOOTOUT_PAYOUT, SHOOTOUT_STAKES, matchReward, dailyAmount, dailyGivesPack, claimDaily, daysBetween, shopPrice, luxuryPrice, scaledReward, GROUP_COST, groupCost, STUDY_APPLY_COST, applyPlanCost, SCOUT_REPORT, CLUB_RENAME, BADGE_CHANGE };
