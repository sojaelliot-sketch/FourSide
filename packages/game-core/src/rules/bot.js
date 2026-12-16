// Numbers copied from the WhatsApp bot's config/constants.js, so the website and the bot
// play by the same rules. Gambling games (slots, coinflip, high-low) are left out on purpose.
module.exports = Object.freeze({
  ECONOMY: {
    STARTING_CURRENCY: 300, WIN_REWARD: 80, DRAW_REWARD: 40, LOSS_REWARD: 20, MVP_BONUS: 50,
    DAILY_BASE: 30, STREAK_MULTIPLIER: 1.15, MAX_DAILY: 150, MATCH_ENTRY_FEE: 10,
    TRANSACTION_TAX: 0.05, SAVINGS_INTEREST: 0.01, SAVINGS_MIN: 1000, INTEREST_CAP: 200,
  },
  PACKS: {
    STARTER: { cost: 350, count: 4, weights: { Common: 70, Rare: 25, Elite: 5, Legendary: 0 } },
    PRO: { cost: 800, count: 4, weights: { Common: 40, Rare: 40, Elite: 18, Legendary: 2 } },
    ELITE: { cost: 2000, count: 5, weights: { Common: 10, Rare: 40, Elite: 38, Legendary: 12 } },
  },
  RARITY: {
    Common: { bonus: 400, statMin: 40, statMax: 70 },
    Rare: { bonus: 1500, statMin: 60, statMax: 80 },
    Elite: { bonus: 3000, statMin: 72, statMax: 90 },
    Legendary: { bonus: 5000, statMin: 85, statMax: 99 },
  },
  PLAYER: {
    CONDITION_DECAY_MATCH: 5, CONDITION_DECAY_TRAINING: 3, FORM_BOOST_PCT: 5, CHEMISTRY_CAP: 1.15, MATCH_GAIN: 2, PRICE_GROWTH_GOAL: 0.02,
    POTENTIAL_WEIGHTS: {
      Common: { Low: 50, Medium: 40, High: 10, Star: 0 },
      Rare: { Low: 20, Medium: 45, High: 30, Star: 5 },
      Elite: { Low: 5, Medium: 25, High: 50, Star: 20 },
      Legendary: { Low: 0, Medium: 10, High: 40, Star: 50 },
    },
  },
  TRAINING: { BASE_COST: 150, ELITE_COST: 400, GREAT_ROLL: 70, POOR_ROLL: 30, STAT_CAP: 99, LEVEL_SCALE: 0.1 },
  MMR: {
    WIN: 25, DRAW: 5, LOSS: -15, DIFFICULTY_SCALE: { Easy: 0.6, Medium: 1.0, Hard: 1.4 },
    RANKS: [
      { label: 'Bronze', min: 0 }, { label: 'Silver', min: 1100 }, { label: 'Gold', min: 1300 },
      { label: 'Platinum', min: 1500 }, { label: 'Diamond', min: 1800 }, { label: 'Legend', min: 2100 },
    ],
  },
  AI: { EASY: { statBase: 55, randomness: 0.4 }, MEDIUM: { statBase: 70, randomness: 0.2 }, HARD: { statBase: 85, randomness: 0.05 } },
  STADIUM_BONUSES: {
    sunday_pitch: { tier: 0, cost: 0, upkeep: 0, trainingMult: 1.0, currencyBonus: 0 },
    local_ground: { tier: 1, cost: 1500, upkeep: 75, trainingMult: 1.15, currencyBonus: 0.05 },
    city_arena: { tier: 2, cost: 5000, upkeep: 200, trainingMult: 1.35, currencyBonus: 0.10 },
    volta_colosseum: { tier: 3, cost: 12000, upkeep: 450, trainingMult: 1.65, currencyBonus: 0.20 },
    legends_dome: { tier: 4, cost: 25000, upkeep: 900, trainingMult: 2.0, currencyBonus: 0.30 },
  },
  SHOP: { ENERGY_RESTORE: 250, FORM_BOOST: 350, FOCUS_BOOST: 150, RENAME_TOKEN: 100, SURGERY_COST: 500, SURGERY_LIMIT: 3, INSURANCE_COST: 200 },
  INJURY: { CHANCE_PER_EVENT: 0.02, MIN_HOURS: 6, MAX_HOURS: 48 },
  REFERRAL: { REWARD: 150, REFEREE_BONUS: 100 },
  ACADEMY: { SCOUT_COST: 200, SCOUT_SLOTS: 2, YOUTH_STAT_MIN: 35, YOUTH_STAT_MAX: 60 },
  MARKET: {
    MIN_PRICE_RATIO: 0.35, MAX_PRICE_RATIO: 4, QUICK_SELL_RATIO: 0.35, USER_LISTING_HOURS: 24,
    MAX_LISTINGS_PER_USER: 8, LISTING_FEE: 10, AI_CLUB_BUY_RATIO: 0.65, AI_CLUB_GRACE_HOURS: 2,
  },
  SQUAD: { STARTING_XI_SIZE: 4, BENCH_SIZE: 4, MAX_SQUADS: 3, EXTRA_SQUAD_COST: 2500 },
  MODERATION: { WARNINGS_BEFORE_BAN: 3 },
  RATELIMIT: { WINDOW_MS: 60_000, MAX_IN_WINDOW: 20, BLOCK_MS: 30_000 },
  TBET: { MIN_STAKE: 20, MAX_STAKE: 5000, PAYOUT_MULT: 2.5 },
  AUCTION: { DURATION_MS: 60_000, MIN_BID_STEP: 50 },
  TOURNAMENT: { MAX_PRIZE: 10000, MAX_PLAYERS: 16, REWARDS_BY_ROUND: { winner: 1500, runner_up: 600, semi: 250 } },
  PENALTY: { ROUNDS: 5, MIN_STAKE: 20, MAX_STAKE: 2000, WIN_REWARD_MULT: 1.8 },
});
