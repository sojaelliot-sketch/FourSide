// Players: making them, rating them (OVR), valuing them, and how far they can grow.
// Formulas are the bot's (models/Player.js, utils/growth.js) so a player is worth the same everywhere.
const B = require('./bot');
const NAMES = require('../data/names.json');

const OUT = ['pace', 'skill', 'shooting', 'stamina', 'composure'];
const GK = ['reflex', 'positioning', 'anticipation', 'strength', 'composure'];
const WEIGHTS = {
  outfield: { shooting: 0.26, skill: 0.24, pace: 0.22, composure: 0.16, stamina: 0.12 },
  goalkeeper: { reflex: 0.30, positioning: 0.25, anticipation: 0.20, composure: 0.13, strength: 0.12 },
};
const RARITY_OVR_BONUS = { Legendary: 8, Elite: 5, Rare: 2, Common: 0 };
const VALUE_CURVE = { Common: { base: 60, mid: 55 }, Rare: { base: 220, mid: 70 }, Elite: { base: 650, mid: 81 }, Legendary: { base: 2000, mid: 92 } };
const GROWTH = {
  XP: { appearance: 10, win: 8, draw: 4, goal: 12, cleanSheet: 10, motm: 15 },
  MAX_LEVEL: 30,
  POTENTIAL_GAINS: { Low: [1, 1], Medium: [1, 2], High: [2, 2], Star: [2, 3] },
  POTENTIAL_CEILING: { Low: 0, Medium: 3, High: 6, Star: 10 },
};

const isKeeper = (p) => p.role === 'goalkeeper';
const statKeys = (p) => (isKeeper(p) ? GK : OUT);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const int = (rng, a, b) => a + Math.floor(rng() * (b - a + 1));
const pick = (rng, xs) => xs[Math.floor(rng() * xs.length)];
function weighted(rng, w) { const t = Object.values(w).reduce((a, b) => a + b, 0); let r = rng() * t; for (const [k, v] of Object.entries(w)) { r -= v; if (r < 0) return k; } return Object.keys(w)[0]; }

function ovr(p) {
  const s = p.stats || {};
  let t = 0, tw = 0;
  for (const [k, w] of Object.entries(WEIGHTS[isKeeper(p) ? 'goalkeeper' : 'outfield'])) { const v = Number(s[k]); if (v > 0) { t += v * w; tw += w; } }
  const base = tw ? t / tw : 50;
  const level = Math.min(10, Math.max(0, ((p.level || 1) - 1) * 0.5));
  return Math.max(1, Math.min(99, Math.round(base + (RARITY_OVR_BONUS[p.rarity] || 0) + level + (p.captain ? 2 : 0))));
}

function value(p) {
  const curve = VALUE_CURVE[p.rarity] || VALUE_CURVE.Common;
  const avg = statKeys(p).reduce((t, k) => t + (Number(p.stats[k]) || 0), 0) / 5;
  const v = curve.base * Math.pow(1.08, avg - curve.mid) * (1 + (Math.max(1, p.level || 1) - 1) * 0.08)
    * (p.form === 'Hot' ? 1.1 : p.form === 'Cold' ? 0.9 : 1) * (p.age >= 34 ? 0.85 : p.age <= 21 ? 1.1 : 1);
  return Math.max(10, Math.round(v / 5) * 5);
}

const ceiling = (p) => Math.min(99, (B.RARITY[p.rarity] || B.RARITY.Common).statMax + (GROWTH.POTENTIAL_CEILING[p.potential] ?? 3));
const xpForNext = (level) => 40 + 20 * level;

/** Outfield position from the stats: the line he's best suited to. */
function positionFor(role, s) {
  if (role === 'goalkeeper') return 'GK';
  const fwd = s.shooting * 1.2 + s.pace * 0.8, mid = s.skill * 1.2 + s.composure * 0.8, def = s.stamina * 1.1 + s.composure * 0.9;
  return fwd >= mid && fwd >= def ? 'FWD' : mid >= def ? 'MID' : 'DEF';
}

/**
 * A made-up name nobody else in the game has. isTaken(name) says if a name is used (case ignored).
 * Tries names from his country, then adds a middle initial, then a number as a last resort,
 * so it never fails. The hand-made roster (last touches) brings its own names.
 */
function uniqueName(rng = Math.random, country = 'NG', isTaken = () => false) {
  const c = NAMES.countries[country] || NAMES.countries.NG;
  for (let i = 0; i < 40; i++) {
    const first = pick(rng, c.first), last = pick(rng, c.last);
    if (!isTaken(`${first} ${last}`)) return { name: `${first} ${last}`, last };
  }
  const letters = 'ABCDEFGHIJKLMNOPRSTUVWY';
  for (let i = 0; i < 80; i++) {
    const first = pick(rng, c.first), last = pick(rng, c.last), mid = letters[Math.floor(rng() * letters.length)];
    const n = `${first} ${mid}. ${last}`;
    if (!isTaken(n)) return { name: n, last };
  }
  const first = pick(rng, c.first), last = pick(rng, c.last);
  for (let k = 2; ; k++) if (!isTaken(`${first} ${last} ${k}`)) return { name: `${first} ${last} ${k}`, last };
}

/** A new made-up player. opts.isTaken(name) keeps the name unique. opts: { rarity, role, country, age:[min,max], statRange:[min,max], potential } */
function generate(rng = Math.random, opts = {}) {
  const rarity = opts.rarity || 'Common';
  const role = opts.role || (rng() < 0.15 ? 'goalkeeper' : 'outfield');
  const country = opts.country || weighted(rng, NAMES.weights);
  const c = NAMES.countries[country] || NAMES.countries.NG;
  const [lo, hi] = opts.statRange || [B.RARITY[rarity].statMin, B.RARITY[rarity].statMax];
  const stats = {};
  for (const k of role === 'goalkeeper' ? GK : OUT) stats[k] = int(rng, lo, hi);
  const { name, last } = uniqueName(rng, country, opts.isTaken);
  const p = {
    name, short: last, country, role, pos: opts.pos || positionFor(role, stats), rarity,
    potential: opts.potential || weighted(rng, B.PLAYER.POTENTIAL_WEIGHTS[rarity]),
    age: int(rng, ...(opts.age || [17, 32])), stats, level: 1, xp: 0,
    condition: 100, form: 'Normal', formPoints: 0, morale: 70, injuredUntil: null, suspended: 0, nickname: null, captain: false,
    playstyles: [], traits: [],
  };
  p.contract = { seasons: int(rng, 1, 3), wage: wageFor(p) };
  return p;
}

/** The bot's starter squad: a keeper and three outfield players, all Common, plus a bench of 2. */
function starterSquad(rng = Math.random, country = null, isTaken = () => false) {
  const made = new Set();
  const taken = (n) => made.has(n.toLowerCase()) || isTaken(n);
  const make = (role, pos) => { const p = generate(rng, { rarity: 'Common', role, pos, country: country && rng() < 0.5 ? country : null, age: [18, 29], isTaken: taken }); made.add(p.name.toLowerCase()); return p; };
  return [make('goalkeeper', 'GK'), make('outfield', 'DEF'), make('outfield', 'MID'), make('outfield', 'FWD'), make('outfield', null), make('outfield', null)];
}

/** XP after a match; returns { xp, level, levelsGained, gains } (stats change on a copy). */
function addXp(p, amount, rng = Math.random) {
  const out = { ...p, stats: { ...p.stats } };
  out.xp = (out.xp || 0) + amount;
  let levelsGained = 0; const gains = {};
  while (out.level < GROWTH.MAX_LEVEL && out.xp >= xpForNext(out.level)) {
    out.xp -= xpForNext(out.level); out.level++; levelsGained++;
    const [a, b] = GROWTH.POTENTIAL_GAINS[out.potential] || [1, 2];
    let points = int(rng, a, b) + (out.age <= 22 && rng() < 0.35 ? 1 : 0);
    const cap = ceiling(out);
    for (let tries = 0; points > 0 && tries < 20; tries++) {
      const k = statKeys(out).slice().sort((x, y) => (out.stats[x] - out.stats[y]) + (rng() - 0.5) * 12)[0];
      if (out.stats[k] >= cap) continue;
      out.stats[k]++; gains[k] = (gains[k] || 0) + 1; points--;
    }
  }
  return { player: out, levelsGained, gains };
}

// ─── fitness, form and morale (bot utils/fitness.js, utils/morale.js) ───
function conditionMult(c) {
  c = clamp(c == null ? 100 : c, 0, 100);
  if (c >= 80) return 0.97 + 0.03 * (c - 80) / 20;
  if (c >= 50) return 0.85 + 0.12 * (c - 50) / 30;
  return 0.70 + 0.15 * c / 50;
}
const formMod = (f) => (f === 'Hot' ? 1.06 : f === 'Cold' ? 0.94 : 1);
function moraleMod(p) { const m = clamp(p.morale ?? 70, 0, 100); return m >= 65 ? 1 + 0.04 * (m - 65) / 35 : 0.93 + 0.07 * m / 65; }
const mood = (m) => (m >= 85 ? 'Delighted' : m >= 65 ? 'Happy' : m >= 45 ? 'Content' : m >= 25 ? 'Unsettled' : 'Furious');
const isInjured = (p, now = Date.now()) => !!(p.injuredUntil && Date.parse(p.injuredUntil) > now);
/** What he'd play like today: OVR x condition x form x morale (0 if injured). */
function matchDayOvr(p, now = Date.now()) {
  if (isInjured(p, now)) return 0;
  return Math.min(99, Math.round(ovr(p) * conditionMult(p.condition) * formMod(p.form) * moraleMod(p)));
}
/** Condition comes back 3 points every 30 minutes (bot). */
function recover(p, ms, regenBonusPct = 0) {
  const ticks = Math.floor(ms / 1800_000);
  return clamp(Math.round((p.condition ?? 100) + ticks * 3 * (1 + regenBonusPct / 100)), 0, 100);
}

// ─── contracts (bot utils/contracts.js) ───
const WAGE_RATE = 0.03, MIN_WAGE = 5, MAX_SEASONS = 3;
const wageFor = (p) => Math.max(MIN_WAGE, Math.round((value(p) * WAGE_RATE) / 5) * 5);
function renewFee(p, seasons) { return wageFor(p) * (p.rarity === 'Legendary' ? 3 : 2) * clamp(seasons, 1, MAX_SEASONS); }

/** Public card for the page. */
function view(p, now = Date.now()) {
  return {
    id: p.id, name: p.nickname || p.name, realName: p.name, short: p.short, country: p.country, role: p.role, pos: p.pos, rarity: p.rarity,
    potential: p.potential, age: p.age, level: p.level, xp: p.xp, xpNext: xpForNext(p.level), stats: p.stats, ovr: ovr(p), matchOvr: matchDayOvr(p, now),
    value: value(p), condition: p.condition, form: p.form, morale: p.morale, mood: mood(p.morale), injuredUntil: isInjured(p, now) ? p.injuredUntil : null,
    suspended: p.suspended || 0, captain: !!p.captain, contract: p.contract, ceiling: ceiling(p), playstyles: p.playstyles || [], traits: p.traits || [], abilities: require('./playstyles').describe(p),
    academy: !!p.academy, inDeal: p.lock ? p.lock.kind : null, insuredUntil: p.insuredUntil || null, boosts: p.boosts || {},
  };
}

module.exports = { OUT, GK, WEIGHTS, GROWTH, uniqueName, statKeys, ovr, value, ceiling, xpForNext, positionFor, generate, starterSquad, addXp, conditionMult, formMod, moraleMod, mood, isInjured, matchDayOvr, recover, WAGE_RATE, MAX_SEASONS, wageFor, renewFee, view, weighted, int, clamp };
