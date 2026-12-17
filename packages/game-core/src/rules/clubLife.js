// Club life (rebuild phase 4): savings, loans, chant, achievements, Hall of Fame.
// Numbers are game-design choices, kept here so tests and the page agree.

const SAVINGS = {
  RATE_PCT: 1,          // interest a day on the savings balance
  DAY_CAP: 200,         // most interest paid in one day
  MIN_FOR_INTEREST: 100,
  MAX: 1_000_000,
};

const BANK = {
  MIN: 500, MAX: 10_000,
  VALUE_SHARE: 0.3,     // you can borrow up to 30% of your squad's value (between MIN and MAX)
  FEE_PCT: 10,          // flat fee, added to what you owe
  DAYS: 7,
};

const FRIEND_LOAN = { MIN: 100, MAX: 5_000, MAX_INTEREST_PCT: 20, MIN_DAYS: 1, MAX_DAYS: 14, OFFER_HOURS: 48 };

const CHANT_MAX = 80;

/** How much the bank lends you now. */
function bankLimit(squadValue) {
  const raw = Math.round((squadValue * BANK.VALUE_SHARE) / 100) * 100;
  return Math.max(BANK.MIN, Math.min(BANK.MAX, raw));
}
// Loans over 1,000 MW need collateral: players (counted at 80% of value) or your stadium (60% of what its tier cost).
// Unpaid 3 days after the due date, ALL of it is sold (players at full value, a stadium tier at what it counts for)
// and the lender keeps every coin, even past what was owed.
const COLLATERAL = { OVER: 1000, PLAYER_SHARE: 0.8, STADIUM_SHARE: 0.6, GRACE_DAYS: 3 };
const bankOwed = (amount) => amount + Math.ceil((amount * BANK.FEE_PCT) / 100);
const friendOwed = (amount, pct) => amount + Math.ceil((amount * pct) / 100);
function interestFor(savings) {
  if (savings < SAVINGS.MIN_FOR_INTEREST) return 0;
  return Math.min(SAVINGS.DAY_CAP, Math.floor((savings * SAVINGS.RATE_PCT) / 100));
}

// Achievements: each reads a number from the club's facts; reached once, paid once.
const ACHIEVEMENTS = [
  { key: 'win1', name: 'First win', about: 'Win a match.', metric: 'wins', target: 1, reward: 100 },
  { key: 'win10', name: 'Ten wins', about: 'Win 10 matches.', metric: 'wins', target: 10, reward: 300 },
  { key: 'win50', name: 'Fifty wins', about: 'Win 50 matches.', metric: 'wins', target: 50, reward: 1000 },
  { key: 'win200', name: 'Serial winners', about: 'Win 200 matches.', metric: 'wins', target: 200, reward: 3000 },
  { key: 'run5', name: 'On a run', about: 'Win 5 matches in a row.', metric: 'bestWinStreak', target: 5, reward: 400 },
  { key: 'run10', name: 'Unstoppable', about: 'Win 10 matches in a row.', metric: 'bestWinStreak', target: 10, reward: 1500 },
  { key: 'goals50', name: 'Fifty goals', about: 'Score 50 goals.', metric: 'goalsFor', target: 50, reward: 300 },
  { key: 'goals250', name: 'Goal machine', about: 'Score 250 goals.', metric: 'goalsFor', target: 250, reward: 1200 },
  { key: 'daily7', name: 'Every day', about: 'Reach a 7-day daily streak.', metric: 'bestStreak', target: 7, reward: 200 },
  { key: 'daily30', name: 'Never miss', about: 'Reach a 30-day daily streak.', metric: 'bestStreak', target: 30, reward: 1000 },
  { key: 'ground2', name: 'City club', about: 'Build City Arena (tier 2).', metric: 'groundTier', target: 2, reward: 300 },
  { key: 'ground4', name: 'Legends live here', about: "Build Legends' Dome (tier 4).", metric: 'groundTier', target: 4, reward: 2000 },
  { key: 'decos4', name: 'Matchday magic', about: 'Own 4 stadium decorations.', metric: 'decos', target: 4, reward: 300 },
  { key: 'academy3', name: 'Talent factory', about: 'Upgrade your academy to level 3.', metric: 'academyLevel', target: 3, reward: 300 },
  { key: 'squad10', name: 'Strength in depth', about: 'Have 10 first-team players.', metric: 'squadSize', target: 10, reward: 200 },
  { key: 'mmr1200', name: 'Rising manager', about: 'Reach a manager rating of 1,200.', metric: 'mmr', target: 1200, reward: 300 },
  { key: 'mmr1500', name: 'Top manager', about: 'Reach a manager rating of 1,500.', metric: 'mmr', target: 1500, reward: 1000 },
  { key: 'trophy1', name: 'Silverware', about: 'Win a trophy.', metric: 'trophies', target: 1, reward: 500 },
  { key: 'trophy5', name: 'Full cabinet', about: 'Win 5 trophies.', metric: 'trophies', target: 5, reward: 2000 },
  { key: 'friends3', name: 'In good company', about: 'Have 3 friends.', metric: 'friends', target: 3, reward: 150 },
  { key: 'saver', name: 'Rainy day fund', about: 'Have 2,000 MW in savings.', metric: 'savings', target: 2000, reward: 200 },
  { key: 'chant', name: 'Sing it loud', about: 'Write your club chant.', metric: 'chant', target: 1, reward: 50 },
];

/** facts: { wins, bestWinStreak, ... } -> list with progress, and the keys newly reached. */
function achievements(facts, paid = {}) {
  const list = ACHIEVEMENTS.map((a) => {
    const v = Number(facts[a.metric]) || 0;
    return { key: a.key, name: a.name, about: a.about, reward: a.reward, target: a.target, progress: Math.min(v, a.target), done: v >= a.target, paidAt: paid[a.key] || null };
  });
  return { list, fresh: list.filter((a) => a.done && !a.paidAt).map((a) => a.key) };
}

module.exports = { COLLATERAL, SAVINGS, BANK, FRIEND_LOAN, CHANT_MAX, ACHIEVEMENTS, bankLimit, bankOwed, friendOwed, interestFor, achievements };
