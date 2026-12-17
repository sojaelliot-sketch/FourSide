// PlayStyles, behaviours, chemistry and captaincy: what makes two 80-rated players play differently.
//
// PlayStyles are special abilities, modelled on the kind football games give their stars, with our
// own names. A player can have the normal version ('curler') or the stronger Plus version ('curler+').
// Behaviours (traits) are character: how he decides, how hard he works, how he gets on with others.
//
// Both reach the match engine as one small effects object, `pf` (numbers, 0 = no effect), so every
// effect really changes what happens on the pitch. Chemistry and captaincy change the whole team.
const PLUS = 1.7; // a Plus PlayStyle is this much stronger than the normal one

const PLAYSTYLES = [
  // Shooting
  { key: 'curler', name: 'Curler', group: 'Shooting', about: 'Bends placed shots into the far corner, more accurately.', fx: { finesse: 0.18 } },
  { key: 'rocket', name: 'Rocket', group: 'Shooting', about: 'Power shots fly harder and straighter.', fx: { power: 0.18 } },
  { key: 'deadball', name: 'Dead-ball Ace', group: 'Shooting', about: 'Takes the free kicks and penalties, and puts them where he wants.', fx: { deadball: 0.25 } },
  { key: 'dinker', name: 'Ice Finisher', group: 'Shooting', about: 'Calm one-on-ones: finishes better close to the keeper.', fx: { close: 0.2 } },
  { key: 'volley', name: 'Volley King', group: 'Shooting', about: 'Hits more first-time volleys, and hits them true.', fx: { volley: 0.25 } },
  { key: 'header', name: 'Header Hunter', group: 'Shooting', about: 'Wins more crosses in the box and heads them on target.', fx: { header: 0.25 } },
  { key: 'ranger', name: 'Long Ranger', group: 'Shooting', about: 'Shoots from distance, and scores from there.', fx: { long: 0.2 } },
  // Passing
  { key: 'keypass', name: 'Key Passer', group: 'Passing', about: 'Sees the through ball nobody else sees, and weights it right.', fx: { through: 0.22 } },
  { key: 'laser', name: 'Laser Pass', group: 'Passing', about: 'Every pass arrives on the money.', fx: { pass: 0.2 } },
  { key: 'switch', name: 'Switch Play', group: 'Passing', about: 'Long balls over the top land on a team-mate.', fx: { loft: 0.25 } },
  { key: 'onetwo', name: 'One-Two', group: 'Passing', about: 'Quick short passing: likes the short ball and rarely misplaces it.', fx: { short: 0.22 } },
  { key: 'whip', name: 'Whipped Cross', group: 'Passing', about: 'Crosses from wide arrive right on a head.', fx: { cross: 0.25 } },
  // Ball control
  { key: 'burst', name: 'Burst', group: 'Ball control', about: 'Higher top speed over distance.', fx: { speed: 0.05 } },
  { key: 'quickfeet', name: 'Quick Feet', group: 'Ball control', about: 'Gets up to speed faster.', fx: { accel: 0.14 } },
  { key: 'escape', name: 'Escape Artist', group: 'Ball control', about: 'Hard to tackle when pressed.', fx: { resist: 0.22 } },
  { key: 'showboat', name: 'Showboat', group: 'Ball control', about: 'Takes players on with tricks and keeps the ball doing it.', fx: { dribble: 0.25, resist: 0.08 } },
  { key: 'silk', name: 'Silk Touch', group: 'Ball control', about: 'Kills any pass dead with his first touch.', fx: { touch: 0.2 } },
  { key: 'outside', name: 'Outside Boot', group: 'Ball control', about: 'Uses the outside of the foot: a bit better at bent shots and passes.', fx: { finesse: 0.08, pass: 0.08 } },
  // Defending
  { key: 'shadow', name: 'Shadow', group: 'Defending', about: 'Stays on his man and picks the moment: wins more, fouls less.', fx: { tackle: 0.16, clean: 0.25 } },
  { key: 'brick', name: 'Brick Wall', group: 'Defending', about: 'Throws himself in front of shots.', fx: { block: 0.3 } },
  { key: 'reader', name: 'Reader', group: 'Defending', about: 'Reads passes and steps in to cut them out.', fx: { intercept: 0.25 } },
  { key: 'slider', name: 'Slider', group: 'Defending', about: 'Slide tackles from further away. Wins lots, gives some fouls.', fx: { tackle: 0.34, clean: 0 } },
  { key: 'enforcer', name: 'Enforcer', group: 'Defending', about: 'Strong in the duel, with or without the ball.', fx: { tackle: 0.12, resist: 0.12 } },
  { key: 'tower', name: 'Sky Tower', group: 'Defending', about: 'Owns the air at both ends.', fx: { header: 0.3 } },
  // Physical
  { key: 'engine', name: 'Engine', group: 'Physical', about: 'Runs all game: tires much more slowly.', fx: { stamina: 0.3 } },
  { key: 'presser', name: 'Hunter', group: 'Physical', about: 'Presses from further away to win the ball back.', fx: { pressMore: 0.35 } },
  // Keepers
  { key: 'cat', name: 'Cat Reflexes', group: 'Keeper', gk: true, about: 'Reacts faster to shots and holds more of them.', fx: { reflex: 0.2 } },
  { key: 'longarms', name: 'Long Arms', group: 'Keeper', gk: true, about: 'Reaches shots other keepers can\'t.', fx: { reach: 0.25 } },
  { key: 'claimer', name: 'Cross Claimer', group: 'Keeper', gk: true, about: 'Comes for crosses and catches them.', fx: { claim: 0.4 } },
  { key: 'sweeper', name: 'Sweeper Keeper', group: 'Keeper', gk: true, about: 'Rushes off his line to close down attackers.', fx: { rush: 0.3 } },
  { key: 'launcher', name: 'Launcher', group: 'Keeper', gk: true, about: 'Accurate distribution with hands and feet.', fx: { pass: 0.25, loft: 0.2 } },
  { key: 'spotstop', name: 'Spot Stopper', group: 'Keeper', gk: true, about: 'Saves more penalties.', fx: { penSave: 0.3 } },
];
const BY_KEY = new Map(PLAYSTYLES.map((s) => [s.key, s]));

// Behaviours: character, not skill. Some help, some hurt, most do both.
const TRAITS = [
  { key: 'leader', name: 'Leader', about: 'A born captain: lifts everyone with the armband, and the dressing room likes him.', fx: { lead: 0.45 }, chem: 3 },
  { key: 'hothead', name: 'Hot-head', about: 'Flies into tackles: wins more of them, but fouls and gets booked more.', fx: { tackle: 0.08, aggro: 0.5 } },
  { key: 'icecold', name: 'Ice-cold', about: 'Never panics: better penalties and steady late in games.', fx: { pens: 0.3, clutch: 0.06 } },
  { key: 'clutch', name: 'Big Moment', about: 'At his very best from the 75th minute.', fx: { clutch: 0.16 } },
  { key: 'workhorse', name: 'Workhorse', about: 'Presses all day and barely tires.', fx: { stamina: 0.15, pressMore: 0.25 } },
  { key: 'walker', name: 'Walker', about: 'Saves his legs: hardly presses, but stays fresh.', fx: { stamina: 0.12, pressMore: -0.5 } },
  { key: 'selfish', name: 'Selfish', about: 'Shoots when he should pass.', fx: { shootMore: 0.3, passBias: -0.15 }, chem: -2 },
  { key: 'teamplayer', name: 'Team Player', about: 'Passes when he should, and the team gels around him.', fx: { shootMore: -0.15, passBias: 0.15 }, chem: 4 },
  { key: 'entertainer', name: 'Entertainer', about: 'Always wants to take a man on.', fx: { dribbleMore: 0.3 } },
  { key: 'ironman', name: 'Iron Man', about: 'Hardly ever gets injured.', fx: {}, injury: 0.4 },
  { key: 'fragile', name: 'Glass Ankles', about: 'Picks up knocks more often.', fx: {}, injury: 1.8 },
  { key: 'loyal', name: 'Loyal', about: 'Bonds with his club fast: chemistry grows twice as quickly.', fx: {}, chemGain: 2 },
  { key: 'ego', name: 'Big Ego', about: 'Brilliant, but sulks and hurts chemistry unless he wears the armband.', fx: { shootMore: 0.15 }, chem: -6 },
];
const TRAIT = new Map(TRAITS.map((t) => [t.key, t]));

const baseKey = (k) => String(k).replace(/\+$/, '');
const isPlus = (k) => String(k).endsWith('+');

/** Names and info for a player's PlayStyles, for pages. */
function describe(p) {
  return {
    playstyles: (p.playstyles || []).map((k) => { const s = BY_KEY.get(baseKey(k)); return s ? { key: k, name: s.name + (isPlus(k) ? '+' : ''), group: s.group, plus: isPlus(k), about: s.about } : null; }).filter(Boolean),
    traits: (p.traits || []).map((k) => { const t = TRAIT.get(k); return t ? { key: k, name: t.name, about: t.about } : null; }).filter(Boolean),
  };
}

/** The engine's effects object for one player: PlayStyles (Plus x1.7) and behaviours added up. */
function effects(p) {
  const out = {};
  const add = (fx, k = 1) => { for (const [n, v] of Object.entries(fx || {})) out[n] = Math.round(((out[n] || 0) + v * k) * 1000) / 1000; };
  for (const k of p.playstyles || []) { const s = BY_KEY.get(baseKey(k)); if (s) add(s.fx, isPlus(k) ? PLUS : 1); }
  for (const k of p.traits || []) { const t = TRAIT.get(k); if (t) add(t.fx); }
  return out;
}

/** Which PlayStyle gives each effect, by name ('Curler+'), so the match can show it when it fires. */
function names(p) {
  const out = {};
  for (const k of p.playstyles || []) { const s = BY_KEY.get(baseKey(k)); if (!s) continue; for (const n of Object.keys(s.fx)) if (!out[n] || isPlus(k)) out[n] = s.name + (isPlus(k) ? '+' : ''); }
  return out;
}

/** How a player likes to shoot, from his PlayStyles (else the engine decides from his stats). */
function shotStyle(p) {
  const e = effects(p);
  if ((e.finesse || 0) > (e.power || 0)) return 'finesse';
  if ((e.power || 0) > 0) return 'power';
  return '';
}

/** How likely he is to get injured, as a multiplier (Iron Man 0.4, Glass Ankles 1.8). */
const injuryMult = (p) => (p.traits || []).reduce((m, k) => m * ((TRAIT.get(k) || {}).injury || 1), 1);
/** How fast his chemistry grows (Loyal x2). */
const chemGain = (p) => (p.traits || []).reduce((m, k) => m * ((TRAIT.get(k) || {}).chemGain || 1), 1);

// ─── chemistry ───────────────────────────────────────────────────────────────
// Where countries are, so neighbours link a little even when the flag is different.
const REGION = {
  NG: 'WA', GH: 'WA', SN: 'WA', CI: 'WA', CM: 'WA', ML: 'WA', BF: 'WA', GN: 'WA',
  EG: 'NA', MA: 'NA', DZ: 'NA', TN: 'NA',
  ZA: 'SA', KE: 'EA', TZ: 'EA', UG: 'EA', ET: 'EA', ZM: 'SA', ZW: 'SA', AO: 'SA', CD: 'CA',
  BR: 'SAM', AR: 'SAM', CO: 'SAM', UY: 'SAM', CL: 'SAM', PE: 'SAM', EC: 'SAM',
  ES: 'EU', PT: 'EU', FR: 'EU', GB: 'EU', DE: 'EU', IT: 'EU', NL: 'EU', BE: 'EU', HR: 'EU', RS: 'EU', PL: 'EU', SE: 'EU', DK: 'EU', NO: 'EU', IE: 'EU', CH: 'EU', AT: 'EU', GR: 'EU', TR: 'EU',
  JP: 'AS', KR: 'AS', CN: 'AS', SA: 'AS', IR: 'AS', AU: 'AS',
  US: 'NAM', MX: 'NAM', CA: 'NAM', JM: 'NAM', CR: 'NAM',
};
const LINE = { DEF: 0, MID: 1, FWD: 2 };
const DAY = 86_400_000;

/**
 * Team chemistry, 0-100, for a lineup ({ gk, outfield:[3], captain }) and the slots it plays in
 * (['DEF','MID','FWD'] for the outfield spots). Made of:
 *   played together: each starter's own chemistry, earned match by match (half of it)
 *   links: same country +5 a pair, same region +2, both at the club 2+ weeks +2
 *   position: natural line +5, next line +1, two lines away -4
 *   behaviours: Team Player and Leader help; Selfish hurts; Big Ego hurts unless he's captain
 * Returns { value, parts } so pages can show why.
 */
function chemistry(lineup, players, slots = [], now = Date.now(), bonds = null) {
  const byId = new Map(players.map((p) => [p.id, p]));
  const on = [lineup.gk, ...(lineup.outfield || [])].map((id) => byId.get(id)).filter(Boolean);
  if (!on.length) return { value: 0, parts: {} };
  const und = understanding(on.map((p) => p.id), bonds);
  // a quarter from each man's own games for the club, the rest from games with THESE team-mates
  const played = on.reduce((t, p) => t + Math.min(100, p.chemistry || 0), 0) / on.length * 0.2 + und * 0.35;
  let links = 0;
  const settled = (p) => p.joinedAt && now - Date.parse(p.joinedAt) >= 14 * DAY;
  for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
    const a = on[i], b = on[j];
    if (a.country && a.country === b.country) links += 5;
    else if (REGION[a.country] && REGION[a.country] === REGION[b.country]) links += 2;
    if (settled(a) && settled(b)) links += 2;
  }
  links = Math.min(30, links);
  let position = 0;
  (lineup.outfield || []).forEach((id, i) => {
    const p = byId.get(id), want = slots[i];
    if (!p || !want || LINE[p.pos] == null || LINE[want] == null) return;
    const gap = Math.abs(LINE[p.pos] - LINE[want]);
    position += gap === 0 ? 5 : gap === 1 ? 1 : -4;
  });
  // good passers knit a side together: the outfield's passing, against an average of 65 (-5 to +8)
  const outf = on.filter((p) => p.role !== 'goalkeeper' && p.pos !== 'GK');
  const passAvg = outf.length ? outf.reduce((t, p) => t + passOf(p), 0) / outf.length : 65;
  const passing = Math.max(-5, Math.min(8, Math.round((passAvg - 65) * 0.3)));
  let traits = 0;
  for (const p of on) for (const k of p.traits || []) {
    const t = TRAIT.get(k); if (!t || !t.chem) continue;
    if (k === 'ego' && p.id === lineup.captain) continue;
    traits += t.chem;
  }
  const value = Math.max(0, Math.min(100, Math.round(played + links + position + passing + traits + 20)));
  return { value, understanding: und, parts: { played: Math.round(played), links, position, passing, traits } };
}
// ─── understanding: the same four, again and again ──────────────────────────
// Every match two players start together their bond grows (+1, capped); a pair that stops playing
// together slowly drifts apart. Understanding (0-100) is the average of the six pairs: about 15 games
// together for full understanding. It feeds chemistry and, in the engine, passing and runs in behind.
const BOND = { PER_GAME: 1, FULL: 15, MAX: 20, DRIFT: 0.5 };
/** His passing stat (older saves: from skill and composure). */
const passOf = (p) => { const s = p.stats || {}; return Number(s.passing) || Math.round(((Number(s.skill) || 60) + (Number(s.composure) || 60)) / 2); };
const bondKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
function understanding(ids, bonds) {
  if (!bonds || ids.length < 2) return 0;
  let t = 0, n = 0;
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { t += Math.min(1, (bonds[bondKey(ids[i], ids[j])] || 0) / BOND.FULL); n++; }
  return Math.round((t / n) * 100);
}
/**
 * Bonds after a match: starters' pairs +1; other pairs that include a starter drift apart a little.
 * passing (optional, id -> passing stat): two good passers click faster (up to +50%), two poor ones slower (down to -25%).
 */
function bondsAfter(bonds, starterIds, passing = null) {
  const out = { ...(bonds || {}) }, on = new Set(starterIds);
  for (const k of Object.keys(out)) { const [a, b] = k.split('|'); if ((on.has(a) || on.has(b)) && !(on.has(a) && on.has(b))) { out[k] = Math.round((out[k] - BOND.DRIFT) * 100) / 100; if (out[k] <= 0) delete out[k]; } }
  for (let i = 0; i < starterIds.length; i++) for (let j = i + 1; j < starterIds.length; j++) { const k = bondKey(starterIds[i], starterIds[j]); const pa = passing ? ((passing[starterIds[i]] || 65) + (passing[starterIds[j]] || 65)) / 2 : 65; const gain = BOND.PER_GAME * (1 + Math.max(-0.25, Math.min(0.5, (pa - 65) / 50))); out[k] = Math.min(BOND.MAX, Math.round(((out[k] || 0) + gain) * 100) / 100); }
  return out;
}
/** What chemistry does to every player's stats in a match: 0 → x0.94, 50 → x1.00, 100 → x1.06. */
const chemMult = (chem) => 0.94 + Math.max(0, Math.min(100, chem)) * 0.0012;

// ─── captaincy ───────────────────────────────────────────────────────────────
/**
 * How much the captain lifts the team, 0-1: his composure (or, for a keeper, his composure too),
 * plus the Leader behaviour; a Hot-head or Big Ego captain lifts less (an Ego still likes the armband).
 */
function leadership(p) {
  if (!p) return 0;
  const comp = Number((p.stats || {}).composure) || 60;
  let v = Math.max(0, (comp - 45) / 50) * 0.55;
  for (const k of p.traits || []) v += ((TRAIT.get(k) || {}).fx || {}).lead || 0;
  if ((p.traits || []).includes('hothead')) v -= 0.15;
  return Math.max(0, Math.min(1, Math.round(v * 100) / 100));
}
/** What the captain does to the others' stats: up to +3%, and up to +4 composure. */
const captainMult = (lead) => 1 + lead * 0.03;
const captainComposure = (lead) => Math.round(lead * 4);

// ─── giving a new player his PlayStyles and behaviours (the balance bot's new players) ───
// Same odds as the hand-made roster: every Legendary and Elite, 43% of Rare and 12% of Common have PlayStyles.
const POOLS = {
  GK: { cat: 4, longarms: 3, claimer: 3, sweeper: 2, launcher: 2, spotstop: 2 },
  DEF: { shadow: 3, brick: 3, slider: 2, enforcer: 3, tower: 3, reader: 3, switch: 2, whip: 1, engine: 2 },
  MID: { keypass: 3, laser: 3, onetwo: 3, silk: 2, engine: 3, presser: 2, burst: 2, showboat: 2, whip: 2, ranger: 2, deadball: 1 },
  FWD: { dinker: 3, volley: 2, header: 2, rocket: 3, curler: 3, burst: 2, quickfeet: 2, escape: 2, showboat: 1 },
};
const PS_CHANCE = { Legendary: 1, Elite: 1, Rare: 0.43, Common: 0.12 };
const TRAIT_ODDS = { leader: 6, hothead: 8, icecold: 7, clutch: 7, workhorse: 9, walker: 5, selfish: 6, teamplayer: 9, entertainer: 7, ironman: 6, fragile: 5, loyal: 7, ego: 3 };
function roll(rng, { rarity = 'Common', pos = 'MID', favour = null } = {}) {
  const pickW = (w) => { const t = Object.values(w).reduce((a, b) => a + b, 0); let r = rng() * t; for (const [k, v] of Object.entries(w)) { r -= v; if (r < 0) return k; } return Object.keys(w)[0]; };
  const playstyles = [];
  if (rng() < (PS_CHANCE[rarity] ?? 0)) {
    const pool = { ...(POOLS[pos] || POOLS.MID) };
    // favour (balance bot): PlayStyles the market is short of are more likely (weight x favour[key])
    if (favour) for (const k of Object.keys(pool)) pool[k] *= favour[k] || 1;
    const n = rarity === 'Legendary' ? 2 + Math.floor(rng() * 3) : rarity === 'Elite' ? 1 + Math.floor(rng() * 3) : rarity === 'Rare' ? 1 + Math.floor(rng() * 2) : 1;
    const plus = { Legendary: 0.6, Elite: 0.3, Rare: 0.06, Common: 0 }[rarity] || 0;
    for (let i = 0; i < n && Object.keys(pool).length; i++) { const k = pickW(pool); delete pool[k]; playstyles.push(rng() < plus ? k + '+' : k); }
    if (rarity === 'Legendary' && !playstyles.some(isPlus)) playstyles[0] += '+';
  }
  const traits = [];
  const r = rng();
  if (r >= 0.24) {
    const w = { ...TRAIT_ODDS }; if (rarity === 'Common') delete w.ego;
    traits.push(pickW(w));
  }
  return { playstyles, traits };
}

module.exports = { BOND, bondKey, understanding, bondsAfter,
  POOLS, roll,
  PLAYSTYLES, TRAITS, PLUS, BY_KEY, TRAIT, REGION, baseKey, isPlus, describe, effects, names, shotStyle,
  injuryMult, chemGain, chemistry, passOf, chemMult, leadership, captainMult, captainComposure,
};
