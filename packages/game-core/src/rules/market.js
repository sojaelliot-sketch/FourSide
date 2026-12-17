// The transfer market: prices, fees, the house, packs, the agent, offers, auctions and the window.
// Numbers are the bot's (models/Market.js, config/constants.js) unless marked "web".
//
// No duplicates (Dogara's rule): every player exists once. Nothing here makes a copy of a player.
// The house sells free agents (players nobody owns: released, quick-sold, sold to AI clubs),
// packs and the agent draw from the same pool, and new players are only made when the pool
// has nobody fitting. Once the hand-made roster arrives (last touches) the server can switch
// making new players off, and the pool is all there is.
const B = require('./bot');
const P = require('./players');
const plans = require('./plans');
const time = require('./time');

const ok = (x = {}) => ({ ok: true, ...x });
const no = (reason) => ({ ok: false, reason });
const round5 = (x) => Math.max(5, Math.round(x / 5) * 5);
const round10 = (x) => Math.max(10, Math.round(x / 10) * 10);

const MARKET = {
  MIN_RATIO: B.MARKET.MIN_PRICE_RATIO,          // 0.35 x value
  MAX_RATIO: B.MARKET.MAX_PRICE_RATIO,          // 4 x value
  QUICK_SELL: B.MARKET.QUICK_SELL_RATIO,        // 35% of value, paid by the house at once
  LISTING_HOURS: B.MARKET.USER_LISTING_HOURS,   // 24
  LISTING_FEE: B.MARKET.LISTING_FEE,            // 10 MW, not returned
  TAX: B.ECONOMY.TRANSACTION_TAX,               // 5% off every sale between managers (a coin sink)
  AI_BUY_RATIO: B.MARKET.AI_CLUB_BUY_RATIO,     // AI clubs snap up listings at or under 65% of value...
  AI_GRACE_HOURS: B.MARKET.AI_CLUB_GRACE_HOURS, // ...once they've been up 2 hours, so managers see bargains first
  AI_BUY_CHANCE: 0.06,                          // per 5-minute tick, per bargain (bot)
  HOUSE_TARGET: 24, DEADLINE_HOUSE_TARGET: 36,  // house listings kept up (deadline day: more, web)
  HOUSE_HOURS: [10, 36], HOUSE_MARKUP: [1.05, 1.35],
  HOUSE_MIX: { Common: 32, Rare: 38, Elite: 26, Legendary: 4 },
  SQUAD_MAX: 20,                                // first-team players a club may hold (web: stops hoarding the one-of-a-kind pool)
  OFFER_HOURS: 48, OFFERS_OPEN_MAX: 10, OFFER_MAX_PLAYERS: 3,
  WATCH_MAX: 50,
  AGENT_MIX: { Common: 55, Rare: 31, Elite: 12, Legendary: 2 },   // bot !agent
  AGENT_PRICE: 0.85,                            // web: the agent's pick is 15% under value (the design shows 1,200 for 1,400)
  PUSH_RATIO: 3,                                // the market watch bot looks at deals at 3x value or more between managers
};

const PACKS = {
  // a little more than the bot's 350 / 800 / 2,000 (Dogara, pre-phase 10); the shop lever moves them further
  starter: { name: 'Starter pack', ...B.PACKS.STARTER, cost: 400 },
  pro: { name: 'Pro pack', ...B.PACKS.PRO, cost: 950 },
  elite: { name: 'Elite pack', ...B.PACKS.ELITE, cost: 2350 },
};

const AUCTION = {
  NEED: [3, 5, 8, 10], MINUTES: [5, 15, 30],
  MIN_STEP: B.AUCTION.MIN_BID_STEP,             // 50
  START_MIN_RATIO: 0.35, START_DEFAULT: 0.8,
  GATHER_HOURS: 24,                             // not enough managers in a day: called off, player back
  SNIPE_MS: 30_000,                             // a bid in the last 30 s puts 30 s back on the clock
  MAX_LIVE_PER_CLUB: 3,
};

// ─── the window: open all week, deadline Sunday 9 PM Lagos, shut until Monday 9 AM (web) ───
const WINDOW = { DEADLINE_HOUR: 21, REOPEN_HOUR: 9 };
const lagosWeekday = (t) => new Date(+t + time.OFFSET_MS).getUTCDay();   // 0 = Sunday
function windowState(t = Date.now()) {
  const wd = lagosWeekday(t);
  const deadline = wd === 0 ? time.lagosAt(t, WINDOW.DEADLINE_HOUR) : time.lagosAt(t + (7 - wd) * 86400_000, WINDOW.DEADLINE_HOUR);
  const shut = (wd === 0 && t >= deadline) || (wd === 1 && t < time.lagosAt(t, WINDOW.REOPEN_HOUR));
  const opensAt = !shut ? null : wd === 0 ? time.lagosAt(t + 86400_000, WINDOW.REOPEN_HOUR) : time.lagosAt(t, WINDOW.REOPEN_HOUR);
  return { open: !shut, deadlineDay: wd === 0 && !shut, deadlineAt: shut ? null : new Date(deadline).toISOString(), opensAt: opensAt ? new Date(opensAt).toISOString() : null };
}

// ─── prices ───
function bounds(p) { const v = P.value(p); return { value: v, min: round5(v * MARKET.MIN_RATIO), max: round5(v * MARKET.MAX_RATIO) }; }
function checkPrice(p, price) {
  const b = bounds(p);
  if (!Number.isInteger(price) || price < b.min) return no(`The lowest price for him is ${b.min} MW.`);
  if (price > b.max) return no(`The highest price for him is ${b.max} MW (4x his value).`);
  return ok(b);
}
const quickSell = (p) => round5(P.value(p) * MARKET.QUICK_SELL);
// the thermostat can move the tax between 3% and 10% (starts at 5%)
const taxRate = () => require('./economyMeter').levers().marketTaxPct / 100;
const tax = (price) => Math.round(price * taxRate());
const sellerGets = (price) => price - tax(price);
const listingLimit = (club) => plans.limit(club, 'marketListings') + (club.marketSlots || 0);
const agentPrice = (p) => round10(P.value(p) * MARKET.AGENT_PRICE);

function rollRarity(weights, rng = Math.random) { return P.weighted(rng, Object.fromEntries(Object.entries(weights).filter(([, w]) => w > 0))); }
function housePrice(p, rng = Math.random) { const [a, b] = MARKET.HOUSE_MARKUP; return round10(P.value(p) * (a + rng() * (b - a))); }
function houseHours(rng = Math.random) { const [a, b] = MARKET.HOUSE_HOURS; return a + Math.floor(rng() * (b - a + 1)); }

/** Does an AI club buy this listing on this tick? */
function aiBuys(listing, value, t, rng = Math.random, deadlineDay = false) {
  if (!listing.sellerClubId) return false;
  if (t - Date.parse(listing.createdAt) < MARKET.AI_GRACE_HOURS * 3600_000) return false;
  if (listing.price > value * MARKET.AI_BUY_RATIO) return false;
  return rng() < MARKET.AI_BUY_CHANCE * (deadlineDay ? 2 : 1);
}

// ─── squads: who can leave, and who covers ───
const locked = (p) => !!p.lock;

/** Can these players leave? The club must keep a keeper and three outfield players who aren't leaving or in another deal. */
function canLetGo(squad, leavingIds) {
  const leaving = new Set(leavingIds);
  const rest = squad.filter((p) => !leaving.has(p.id) && !locked(p));
  if (rest.filter((x) => x.role === 'goalkeeper').length < 1 || rest.filter((x) => x.role !== 'goalkeeper').length < 3) return no('You need to keep at least a keeper and three outfield players.');
  return ok();
}
const roomFor = (squad, coming, leaving = 0) => squad.length - leaving + coming <= MARKET.SQUAD_MAX;

/** Take a player out of a lineup; if he started, the best fit left (not in a deal) takes his place. */
function coverDeparture(lineup, playerId, remaining, now = Date.now()) {
  const l = { ...lineup, outfield: [...lineup.outfield], bench: (lineup.bench || []).filter((id) => id !== playerId) };
  const slot = l.gk === playerId ? ['gk', null] : l.outfield.indexOf(playerId) >= 0 ? ['outfield', l.outfield.indexOf(playerId)] : null;
  if (l.captain === playerId) l.captain = null;
  if (!slot) return l;
  const used = new Set([l.gk, ...l.outfield]);
  const keeper = slot[0] === 'gk';
  const fit = (p) => !P.isInjured(p, now) && !(p.suspended > 0);
  const pool = remaining.filter((p) => p.id !== playerId && !used.has(p.id) && (p.role === 'goalkeeper') === keeper)
    .sort((a, b) => (fit(b) - fit(a)) || (locked(a) - locked(b)) || (P.matchDayOvr(b, now) - P.matchDayOvr(a, now)));
  const sub = pool[0];
  const id = sub ? sub.id : null;
  if (slot[1] == null) l.gk = id; else l.outfield[slot[1]] = id;
  if (id) l.bench = l.bench.filter((b) => b !== id);
  if (!l.captain) l.captain = l.outfield.find(Boolean) || null;
  return l;
}

// ─── offers ───
/** An offer between managers: what they give (players), what they want (players), plus coins from the sender. */
function checkOffer({ give, want, coins, giveValue, wantValue }) {
  if (!Array.isArray(give) || !Array.isArray(want)) return no('Pick the players for the offer.');
  if (!want.length) return no('Pick at least one of their players.');
  if (give.length > MARKET.OFFER_MAX_PLAYERS || want.length > MARKET.OFFER_MAX_PLAYERS) return no(`Up to ${MARKET.OFFER_MAX_PLAYERS} players a side.`);
  if (!Number.isInteger(coins) || coins < 0) return no('Coins must be a whole number.');
  if (!give.length && !coins) return no('Offer coins, players or both.');
  // Same bounds as a listing, so offers can't be used to pass coins to another account.
  if (coins > Math.max(0, wantValue * MARKET.MAX_RATIO - giveValue)) return no('That\'s far more than they\'re worth. Offer less.');
  if (!give.length && coins < wantValue * MARKET.MIN_RATIO) return no(`Offer at least ${round5(wantValue * MARKET.MIN_RATIO)} MW.`);
  return ok();
}

// ─── auctions ───
function checkAuction({ need, minutes, start }, p) {
  if (!AUCTION.NEED.includes(need)) return no('Pick how many managers must join: 3, 5, 8 or 10.');
  if (!AUCTION.MINUTES.includes(minutes)) return no('Pick 5, 15 or 30 minutes.');
  const b = bounds(p);
  if (!Number.isInteger(start) || start < round10(b.value * AUCTION.START_MIN_RATIO)) return no(`Start at ${round10(b.value * AUCTION.START_MIN_RATIO)} MW or more.`);
  if (start > b.max) return no(`Start at ${b.max} MW or less.`);
  return ok();
}
const nextBid = (a) => (a.bidderClubId ? a.bid + AUCTION.MIN_STEP : a.start);
const afterBidEnds = (endsAtMs, t) => (endsAtMs - t < AUCTION.SNIPE_MS ? t + AUCTION.SNIPE_MS : endsAtMs);

module.exports = {
  MARKET, PACKS, AUCTION, WINDOW, windowState, lagosWeekday,
  bounds, checkPrice, quickSell, tax, taxRate, sellerGets, listingLimit, agentPrice, rollRarity, housePrice, houseHours, aiBuys,
  locked, canLetGo, roomFor, coverDeparture, checkOffer, checkAuction, nextBid, afterBidEnds,
};
