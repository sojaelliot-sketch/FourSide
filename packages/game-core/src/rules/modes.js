// Three new play modes (phase 9, Dogara: "genuinely fun"). All are against the AI, use the real engine,
// and pay from the same economy (reasons 'mode:*', counted as rewards by the inflation thermostat).
//
// COMEBACK  — the Daily Comeback. Everyone gets the same scenario each Lagos day: you're behind with
//             the clock running (e.g. 1–2 down at 63'). Turn it around. Win 450 (700 on hard days), draw
//             150. One try a day (two on Legend). Completed comebacks are counted on your record.
// GAUNTLET  — survival. 50 MW in, then win match after match against stronger and stronger sides. The
//             pot grows every round (120 → 300 → 600 → 1,000 → 1,600 → 2,500 → 4,000 → 6,000). Cash out
//             between rounds, or risk it: a draw or a loss ends the run and the pot is gone.
// DRAFT     — Draft Clash. Ten players from the whole game (two keepers, a Legendary or two) are laid
//             out; you and the AI pick in turn (snake order) until each side has four. Positions,
//             PlayStyles and fit matter: then you play it out. 30 MW in, win 220, draw 80. Five a day.
const DAY_HASH = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

const COMEBACK = { WIN: 450, WIN_HARD: 700, DRAW: 150, TRIES: [1, 1, 1, 2] };
// What makes each day its own: a story title, how the opponent plays (their tactic, style, shape and
// sliders really change the match), and sometimes a bonus target. No two days in a row share a title or
// an opponent style, and the minute and score change daily too.
const CB_TITLES = ['Derby day disaster', 'The great escape', 'Back from the dead', 'Rain, mud and a mountain', 'Ten minutes of madness',
  'The fans are leaving', 'Cup tie collapse', 'Silence in the stands', 'The away end is singing', 'Last chance saloon', 'Down but not out',
  'The keeper is having a blinder', 'Red-hot rivals', 'Title on the line', 'The manager\'s job is at stake', 'Under the floodlights',
  'Heads have dropped', 'One last push', 'The comeback kings', 'Nobody believes in you'];
const CB_TWISTS = [
  { key: 'bus', lv: -2, text: 'They\'ve parked the bus: four men behind the ball. Be patient, go wide, shoot from range.', opp: { tactic: 'bus', style: 'compact', sliders: { mentality: 1, line: 1, press: 1 } } },
  { key: 'press', lv: -5, text: 'They press you high and hard. Play quick, go long over the press.', opp: { tactic: 'attack', style: 'press', sliders: { press: 3, line: 3, tempo: 3 } } },
  { key: 'counter', lv: -3, text: 'They sit deep and break fast. Don\'t leave your back line empty.', opp: { tactic: 'balanced', style: 'counter', sliders: { mentality: 1, tempo: 3, line: 1 } } },
  { key: 'keepball', lv: -2, text: 'They keep the ball and run the clock. Win it back high up.', opp: { tactic: 'waste', style: 'possession', sliders: { tempo: 1, passing: 1, press: 1 } } },
  { key: 'direct', lv: -5, text: 'They go long at every chance. Win the second balls.', opp: { tactic: 'balanced', style: 'direct', sliders: { passing: 3, tempo: 3 } } },
  { key: 'allout', lv: -6, text: 'They want more goals and push everyone forward. Space behind them.', opp: { tactic: 'attack', style: 'direct', sliders: { mentality: 3, line: 3, width: 3 } } },
  { key: 'narrow', lv: -7, text: 'They pack the middle. Stretch them with width.', opp: { tactic: 'balanced', style: 'compact', sliders: { width: 1, press: 2 } } },
];
const CB_SHAPES = ['1-1-1', '2-1', '1-2', '0-3-0'];
const dayNum = (day) => Math.round(Date.parse(day + 'T12:00:00Z') / 86400000);
/**
 * The day's scenario: the same for everybody. Most days you're one goal down with 20-35 minutes left;
 * one day in four it's two down at about half-time (hard: pays more). The opponent is a bit weaker
 * than you (they're tiring), and it plays a style picked for the day. Some days carry a bonus for a big win.
 */
function comebackOf(day) {
  const h = DAY_HASH('comeback:' + day), n = dayNum(day);
  // steps of 7-8 through 20 titles and 3 through 7 styles: never the same as yesterday
  const ti = (n * 7 + Math.floor(n / 20)) % CB_TITLES.length;
  const wi = (n * 3) % CB_TWISTS.length;
  const hard = (h >>> 3) % 4 === 0;
  const startMin = hard ? 45 + (h % 8) : 55 + (h % 16);
  const theirs = hard ? 2 + ((h >>> 9) % 2) : 1 + ((h >>> 9) % 3);
  const down = hard ? 2 : 1;
  const tw = CB_TWISTS[wi];
  const level = (hard ? -10 : -6 - ((h >>> 20) % 4)) + tw.lv;   // each style tuned by sims so a good comeback is about 1 in 4
  const bonus = !hard && (h >>> 24) % 3 === 0 ? { by: 2, mw: 250, text: 'Bonus: win by two or more for 250 MW extra.' } : null;
  return { day, startMin, score: [theirs - down, theirs], level, hard, title: CB_TITLES[ti], twist: { key: tw.key, text: tw.text }, bonus,
    opp: { ...tw.opp, formation: CB_SHAPES[(h >>> 27) % CB_SHAPES.length] } };
}

const GAUNTLET = { ENTRY: 50, LEVELS: [-6, -2, 2, 5, 8, 11, 14, 17], POTS: [120, 300, 600, 1000, 1600, 2500, 4000, 6000] };
const gauntletRound = (round) => ({ round, level: GAUNTLET.LEVELS[Math.min(round, GAUNTLET.LEVELS.length) - 1], pot: GAUNTLET.POTS[Math.min(round, GAUNTLET.POTS.length) - 1], last: round >= GAUNTLET.POTS.length });

const DRAFT = { ENTRY: 30, WIN: 220, DRAW: 80, PER_DAY: 5, POOL: 10, KEEPERS: 2, ORDER: ['you', 'ai', 'ai', 'you', 'you', 'ai', 'ai', 'you'] };
/** May `side` take player p now? Exactly one keeper each, four players each. */
function canPick(state, side, p, isGk) {
  const mine = state[side];
  const left = 4 - mine.length;
  const haveGk = mine.some((x) => x.gk);
  if (left <= 0) return false;
  if (isGk) return !haveGk;
  return haveGk || left > 1;   // the last pick must be a keeper if you have none
}
/** The AI's pick: the best player it may take, with a little personality (it sometimes takes the second best). */
function aiPick(state, pool, rng = Math.random) {
  const ok = pool.filter((p) => !p.taken && canPick(state, 'ai', p, p.pos === 'GK'));
  if (!ok.length) return null;
  const needGk = !state.ai.some((x) => x.gk);
  const score = (p) => p.ovr + (p.pos === 'GK' ? (needGk && state.ai.length >= 2 ? 30 : -6) : 0) + (state.ai.some((x) => x.pos === p.pos) ? -3 : 0);
  const sorted = ok.slice().sort((a, b) => score(b) - score(a));
  return sorted[sorted.length > 1 && rng() < 0.25 ? 1 : 0];
}

const MODE_KINDS = ['comeback', 'gauntlet', 'draft'];
module.exports = { MODE_KINDS, COMEBACK, CB_TITLES, CB_TWISTS, comebackOf, GAUNTLET, gauntletRound, DRAFT, canPick, aiPick };
