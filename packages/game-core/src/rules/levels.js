// Levels and XP (phase 9, Dogara): managers and teams level up, shown on their profiles.
//
// TEAM XP is what happens on the pitch, worked out from the club's record so it can never drift:
//   win 20, draw 8, loss 3, every goal scored 2, plus trophies (division 400, cup 300, tournament 200,
//   Golden Boot / Player of the Month 100).
// MANAGER XP is what the manager does: managing matches (live 12, simulated or assistant 4; +8 a win,
//   +3 a draw), claiming the daily reward 5, a training session 2, a signing 5, a sale 3, a Study plan
//   applied 5, plus 25 for every achievement. It's kept as a running total on the club (mxp).
// Both use one curve: reaching level L takes 50·L·(L−1) XP (L2 = 100, L5 = 1,000, L10 = 4,500,
// L20 = 19,000, L40 = 78,000), so early levels come fast and the top takes months. Level 50 is the cap.
const MAX_LEVEL = 50;
const TEAM = { win: 20, draw: 8, loss: 3, goal: 2, trophy: { division: 400, cup: 300, tournament: 200, boot: 100, potm: 100, award: 100 } };
const MGR = { live: 12, sim: 4, win: 8, draw: 3, daily: 5, train: 2, sign: 5, sell: 3, study: 5, achievement: 25 };
const MGR_TITLES = [[1, 'Rookie'], [5, 'Coach'], [10, 'Gaffer'], [20, 'Tactician'], [30, 'Mastermind'], [40, 'Legend']];
const TEAM_TITLES = [[1, 'Sunday League'], [5, 'Local'], [10, 'Regional'], [20, 'National'], [30, 'Continental'], [40, 'World Class']];

const xpAt = (level) => 50 * level * (level - 1);
const titleOf = (list, level) => list.filter(([l]) => level >= l).pop()[1];

/** Where an XP total sits: level, title, XP into this level and what the next one needs. */
function levelOf(xp, kind = 'manager') {
  xp = Math.max(0, Math.floor(xp || 0));
  let level = 1;
  while (level < MAX_LEVEL && xp >= xpAt(level + 1)) level++;
  const floor = xpAt(level), next = level < MAX_LEVEL ? xpAt(level + 1) : null;
  return {
    level, xp, title: titleOf(kind === 'team' ? TEAM_TITLES : MGR_TITLES, level),
    into: xp - floor, need: next == null ? 0 : next - floor, toNext: next == null ? 0 : next - xp,
    pct: next == null ? 100 : Math.round(((xp - floor) / (next - floor)) * 100), max: next == null,
  };
}

/** Team XP from the club's record and its trophy cabinet. */
function teamXp(club, trophies = []) {
  const c = club || {};
  return (c.wins || 0) * TEAM.win + (c.draws || 0) * TEAM.draw + (c.losses || 0) * TEAM.loss + (c.goalsFor || 0) * TEAM.goal
    + trophies.reduce((t, x) => t + (TEAM.trophy[x.kind] || 0), 0);
}

/** Manager XP: the running total plus achievements. */
const managerXp = (club, achievementCount = 0) => Math.max(0, Math.floor((club && club.mxp) || 0)) + achievementCount * MGR.achievement;

/** Manager XP for one managed match. */
function matchXp({ result, live, quit }) {
  if (quit) return 0;
  return (live ? MGR.live : MGR.sim) + (result === 'win' ? MGR.win : result === 'draw' ? MGR.draw : 0);
}

// ─── Perks (Dogara: levels come with perks that make people want to level up) ───
// Each perk adds to a plan limit (plans.limit adds these for the manager's level) or to a reward.
const PERKS = [
  { level: 2, key: 'daily5', name: 'Matchday regular', about: '+5% on your daily reward', add: { dailyBonusPct: 5 } },
  { level: 3, key: 'hustle15', name: 'Street smart', about: 'Hustle pays 15% more', hustlePct: 15 },
  { level: 5, key: 'study1', name: "Scout's eye", about: '+1 Study opponent a day', add: { studyPerDay: 1 } },
  { level: 8, key: 'list2', name: 'Bigger shop window', about: '+2 market listings', add: { marketListings: 2 } },
  { level: 10, key: 'shop3', name: 'Trusted buyer', about: '3% off the shop', add: { shopDiscountPct: 3 } },
  { level: 12, key: 'chant3', name: 'Lungs of the stand', about: 'Chant packs cost 20% less' },
  { level: 15, key: 'train1', name: 'Extra session', about: '+1 training session per player a day', add: { trainingPerDay: 1 } },
  { level: 18, key: 'daily10', name: 'Loyal gaffer', about: '+10% more on your daily reward', add: { dailyBonusPct: 10 } },
  { level: 20, key: 'auction1', name: 'Auctioneer', about: '+1 auction to host and +1 to join a day', add: { auctionHostsPerDay: 1, auctionJoinsPerDay: 1 } },
  { level: 22, key: 'spin1', name: 'Lucky wheel', about: '+1 daily spin', add: { dailySpins: 1 } },
  { level: 25, key: 'shop6', name: 'VIP', about: 'Another 3% off the shop (6% in all)', add: { shopDiscountPct: 3 } },
  { level: 30, key: 'club30', name: 'Club legend', about: '+1 Study a day and +2 market listings', add: { studyPerDay: 1, marketListings: 2 } },
  { level: 35, key: 'hustle35', name: 'Fixer', about: 'Hustle pays another 20% more', hustlePct: 20 },
  { level: 40, key: 'daily40', name: 'Icon aura', about: '+15% more on your daily reward', add: { dailyBonusPct: 15 } },
  { level: 45, key: 'train45', name: 'Elite programme', about: '+1 more training session per player a day', add: { trainingPerDay: 1 } },
  { level: 50, key: 'icon', name: 'Fourside Icon', about: 'The animated Icon frame and the top colour', cosmetic: true },
];
// The colour of your level badge changes as you climb.
const TIERS = [
  { level: 1, name: 'Slate', color: '#A7B0C2' }, { level: 5, name: 'Bronze', color: '#C98E5A' }, { level: 10, name: 'Silver', color: '#D5DBE6' },
  { level: 20, name: 'Gold', color: '#E2CB95' }, { level: 30, name: 'Emerald', color: '#5FC79A' }, { level: 40, name: 'Royal', color: '#9C8CFF' }, { level: 50, name: 'Icon', color: '#F1E6CF' },
];
const tierOf = (level) => TIERS.filter((t) => level >= t.level).pop();
const perksAt = (level) => PERKS.filter((p) => level >= p.level);
const perkAdd = (level, name) => perksAt(level).reduce((a, p) => a + ((p.add && p.add[name]) || 0), 0);
const hustlePct = (level) => perksAt(level).reduce((a, p) => a + (p.hustlePct || 0), 0);
const chantsAt = (level) => 2 + perksAt(level).reduce((a, p) => a + (p.chants || 0), 0);
const mgrLevel = (club) => levelOf(managerXp(club, Object.keys((club && club.achievements) || {}).length)).level;
// Buy XP from the + next to your Metaworks (Dogara: a bit pricey, 100 XP for 450 MW, up to 1,500 XP).
const XP_PACKS = [
  { key: 'xp100', xp: 100, price: 450 }, { key: 'xp250', xp: 250, price: 1100 }, { key: 'xp500', xp: 500, price: 2150 },
  { key: 'xp1000', xp: 1000, price: 4200 }, { key: 'xp1500', xp: 1500, price: 6150 },
];

module.exports = { PERKS, TIERS, XP_PACKS, tierOf, perksAt, perkAdd, hustlePct, chantsAt, mgrLevel, MAX_LEVEL, TEAM, MGR, MGR_TITLES, TEAM_TITLES, xpAt, levelOf, teamXp, managerXp, matchXp };
