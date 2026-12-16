// My Club rules: lineups and game plans, training, the youth academy, contracts and morale,
// stadium, kits and badge, daily missions, and what each shop item does.
// Pure functions: they check and calculate; the server saves.
const B = require('./bot');
const P = require('./players');
const PS = require('./playstyles');
const plans = require('./plans');
const tactics = require('../data/tactics.json');
const stadium = require('../data/stadium.json');
const shop = require('../data/shop.json');

const ok = (x = {}) => ({ ok: true, ...x });
const no = (reason) => ({ ok: false, reason });

// ─── lineups and game plans ─────────────────────────────────────────────────
const SLIDERS = tactics.sliders.map((s) => s[0]);
const FORMATION = Object.fromEntries(tactics.formations.map((f) => [f.key, f]));
const APPROACH = Object.fromEntries(tactics.approaches.map((a) => [a.key, a]));
const STYLE = Object.fromEntries(tactics.styles.map((s) => [s.key, s]));
const ownsTactic = (club, kind, key) => { const it = { formation: FORMATION, approach: APPROACH, style: STYLE }[kind][key]; return !!it && (it.price === 0 || (club.owned || {})[kind + ':' + key]); };

function defaultPlan(name = 'A') { return { name, formation: '1-1-1', approach: 'balanced', style: 'press', sliders: { ...tactics.baseSliders } }; }

/** A game plan the club may use. Returns { ok, plan } (cleaned) or { ok:false, reason }. */
function checkPlan(club, slot, plan, tried = []) {
  if (!['A', 'B', 'C'].includes(slot)) return no('Plans are A, B or C.');
  if (slot === 'C') { const c = plans.canUse(club, 'planC', tried); if (!c.ok) return no('Plan C: ' + c.reason); }
  if (!plan || typeof plan !== 'object') return no('Send the plan.');
  if (!FORMATION[plan.formation]) return no('No such formation.');
  if (!APPROACH[plan.approach]) return no('No such approach.');
  if (!STYLE[plan.style]) return no('No such play style.');
  for (const [kind, key] of [['formation', plan.formation], ['approach', plan.approach], ['style', plan.style]]) if (!ownsTactic(club, kind, key)) return no(`Buy that ${kind} in the shop first.`);
  const sliders = {};
  for (const k of SLIDERS) { const v = Number((plan.sliders || {})[k]); if (!Number.isInteger(v) || v < 0 || v > 4) return no('Each slider has 5 steps (0 to 4).'); sliders[k] = v; }
  // Optional: your own shape drawn on the pitch (3 outfield spots) on top of the formation it started from.
  let shape = null;
  if (plan.shape != null) {
    const sp = plan.shape;
    if (!Array.isArray(sp) || sp.length !== 3 || !sp.every((d) => Array.isArray(d) && ['DEF', 'MID', 'FWD'].includes(d[0]) && [d[1], d[2]].every((v) => Number.isFinite(v) && v >= 0 && v <= 100))) return no('That shape is not right: three outfield spots.');
    shape = sp.map(([r, x, y]) => [r, Math.round(x), Math.round(y)]);
  }
  return ok({ plan: { name: slot, formation: plan.formation, approach: plan.approach, style: plan.style, sliders, ...(shape ? { shape } : {}) } });
}

/**
 * lineup = { gk, outfield: [3 ids], bench: [up to 4 ids], captain }. players = this club's players.
 * Injured or suspended players can't start.
 */
function checkLineup(lineup, players, now = Date.now(), { saving = false } = {}) {
  const byId = new Map(players.map((p) => [p.id, p]));
  if (!lineup || !Array.isArray(lineup.outfield) || lineup.outfield.length !== 3) return no('Pick a keeper and three outfield players.');
  const bench = Array.isArray(lineup.bench) ? lineup.bench : [];
  if (bench.length > B.SQUAD.BENCH_SIZE) return no(`Up to ${B.SQUAD.BENCH_SIZE} on the bench.`);
  const all = [lineup.gk, ...lineup.outfield, ...bench];
  if (new Set(all).size !== all.length) return no('A player can only be in one place.');
  for (const id of all) if (!byId.has(id)) return no('That player isn\'t in your squad.');
  const gk = byId.get(lineup.gk);
  if (gk.role !== 'goalkeeper') return no('Your keeper must be a goalkeeper.');
  for (const id of lineup.outfield) if (byId.get(id).role === 'goalkeeper') return no('Keepers can\'t play outfield.');
  for (const id of [lineup.gk, ...lineup.outfield]) {
    const p = byId.get(id);
    const unfit = P.isInjured(p, now) ? 'injured' : (p.suspended || 0) > 0 ? 'suspended' : null;
    if (!unfit) continue;
    // Saving a lineup: an unfit player may stay when nobody fit of his kind is free to take his place
    // (one keeper in the squad, say). At kick-off the match covers him or waives a ban (match.js).
    const keeper = p.role === 'goalkeeper';
    const cover = players.some((x) => (x.role === 'goalkeeper') === keeper && !x.academy && ![lineup.gk, ...lineup.outfield].includes(x.id) && !P.isInjured(x, now) && !((x.suspended || 0) > 0));
    if (saving && !cover) continue;
    return no(`${p.name} is ${unfit}.`);
  }
  const captain = lineup.captain && [lineup.gk, ...lineup.outfield].includes(lineup.captain) ? lineup.captain : lineup.outfield[0];
  return ok({ lineup: { gk: lineup.gk, outfield: [...lineup.outfield], bench, captain } });
}

/** Best available lineup from a squad (used for new clubs and when the saved one has an injured player). */
function autoLineup(players, now = Date.now()) {
  const fit = players.filter((p) => !P.isInjured(p, now) && !(p.suspended > 0)).sort((a, b) => P.matchDayOvr(b, now) - P.matchDayOvr(a, now));
  const gk = fit.find((p) => p.role === 'goalkeeper') || players.find((p) => p.role === 'goalkeeper');
  const out = fit.filter((p) => p.role !== 'goalkeeper').slice(0, 3);
  const used = new Set([gk && gk.id, ...out.map((p) => p.id)]);
  const bench = players.filter((p) => !used.has(p.id)).slice(0, B.SQUAD.BENCH_SIZE).map((p) => p.id);
  return { gk: gk ? gk.id : null, outfield: out.map((p) => p.id), bench, captain: out[0] ? out[0].id : null };
}

/** Team strength the way the match engine sees it, plus chemistry from games played together. */
/**
 * How strong a lineup is. ovr = average match-day OVR; chemistry 0-100 (playstyles.js: played together,
 * countries, position fit, behaviours); captain = his leadership 0-1; strength = OVR with chemistry,
 * the captain and PlayStyles counted in, the number to compare two teams by.
 * slots = the formation's lines for the 3 outfield spots (['DEF','MID','FWD']); without it, position fit is skipped.
 */
function teamRating(lineup, players, now = Date.now(), slots = []) {
  const byId = new Map(players.map((p) => [p.id, p]));
  const on = [lineup.gk, ...lineup.outfield].map((id) => byId.get(id)).filter(Boolean);
  if (!on.length) return { ovr: 0, chemistry: 0, captain: null, strength: 0 };
  const avg = on.reduce((t, p) => t + P.matchDayOvr({ ...p, captain: p.id === lineup.captain }, now), 0) / on.length;
  const chemistry = PS.chemistry(lineup, players, slots, now).value;
  const cap = byId.get(lineup.captain);
  const leadership = PS.leadership(cap);
  const styles = on.reduce((t, p) => t + (p.playstyles || []).reduce((u, k) => u + (PS.isPlus(k) ? 1.7 : 1), 0), 0);
  const strength = Math.round(avg * PS.chemMult(chemistry) * (1 + leadership * 0.02) + styles * 0.4);
  return { ovr: Math.round(avg), chemistry, captain: cap ? { id: cap.id, name: cap.name, leadership } : null, strength };
}

// ─── training (bot utils/training.js) ───────────────────────────────────────
const TRAIN = { PER_DAY_FALLBACK: 3, TIRE: 6, MIN_CONDITION: 25 };

function trainCost(p, stat, elite) {
  const base = elite ? B.TRAINING.ELITE_COST : B.TRAINING.BASE_COST;
  const v = Number(p.stats[stat]) || 60;
  return Math.round((base * (1 + ((p.level || 1) - 1) * B.TRAINING.LEVEL_SCALE) * (1 + Math.max(0, v - 70) / 40)) / 5) * 5;
}

/** The stat that adds the most OVR right now (null if he's maxed out). */
function smartStat(p) {
  const w = P.WEIGHTS[p.role === 'goalkeeper' ? 'goalkeeper' : 'outfield'];
  const cap = P.ceiling(p);
  let best = null, score = 0;
  for (const k of P.statKeys(p)) { const room = cap - (p.stats[k] || 0); if (room <= 0) continue; const s = w[k] * Math.min(room, 4) * (1 + room / 40); if (s > score) { score = s; best = k; } }
  return best;
}

/**
 * One training session. club for the daily limit (plans) and stadium multiplier.
 * Returns { ok, cost, stat, gain, player (new copy) } or { ok:false, reason }.
 */
function train(club, p, { stat = null, elite = false, today, rng = Math.random, extra = 0 } = {}) {
  stat = stat || smartStat(p);
  if (!stat) return no(`${p.name} has hit his ceiling in every stat. Matches still level him up.`);
  if (!P.statKeys(p).includes(stat)) return no('He can\'t train that stat.');
  const cap = P.ceiling(p);
  const before = p.stats[stat];
  if (before >= cap) return no(`That stat is maxed at ${cap}.`);
  const done = p.trainDay === today ? p.trainCount || 0 : 0;
  const perDay = plans.limit(club, 'trainingPerDay') + extra;
  if (done >= perDay) return no(`${p.name} has trained ${perDay} times today. Back tomorrow.`);
  if ((p.condition ?? 100) < TRAIN.MIN_CONDITION) return no(`${p.name} is too tired to train (${p.condition}%).`);
  if (P.isInjured(p)) return no(`${p.name} is injured.`);
  const mult = Number((stadium.tiers[club.ground ? club.ground.tier : 0] || stadium.tiers[0]).train) || 1;
  const xp2 = p.boosts && p.boosts.xp2Until && Date.parse(p.boosts.xp2Until) > Date.now() ? 2 : 1;
  const r = rng();
  const raw = elite ? (r < 0.2 ? 5 : r < 0.6 ? 3 : 2) : (r < 0.15 ? 3 : r < 0.6 ? 2 : r < 0.85 ? 1 : 0);
  const room = cap - before;
  let gain = Math.round(raw * Math.min(1, 0.35 + room / 12) * mult);
  if (elite && gain < 1) gain = 1;
  gain = Math.max(0, Math.min(room, gain));
  const next = { ...p, stats: { ...p.stats, [stat]: before + gain }, condition: Math.max(0, (p.condition ?? 100) - TRAIN.TIRE), trainDay: today, trainCount: done + 1, xp: (p.xp || 0) + 5 * xp2 };
  const verdict = gain >= 4 ? 'Outstanding session!' : gain >= 2 ? 'Great session.' : gain === 1 ? 'Small step forward.' : 'Nothing clicked today.';
  return ok({ cost: trainCost(p, stat, elite), stat, gain, before, cap, player: next, sessionsLeft: perDay - done - 1, verdict, ovrBefore: P.ovr(p), ovrAfter: P.ovr(next) });
}

// ─── medical ────────────────────────────────────────────────────────────────
const SURGERY_PER_DAY = B.SHOP.SURGERY_LIMIT;

// ─── youth academy (bot utils/academyLife.js) ───────────────────────────────
const ACADEMY = { COST: [0, 0, 1500, 4000, 9000, 18000], CEILING: { Star: 82, High: 74, Medium: 66, Low: 58 }, GROW: { Star: [2, 3], High: [1, 2], Medium: [1, 1], Low: [0, 1] }, SCOUT_COST: B.ACADEMY.SCOUT_COST };
const academySlots = (level) => B.ACADEMY.SCOUT_SLOTS + (Math.max(1, level) - 1);

function prospect(level, rng = Math.random, country = null, isTaken = () => false) {
  const p = P.generate(rng, { isTaken, rarity: 'Common', age: [15, 18], statRange: [B.ACADEMY.YOUTH_STAT_MIN, B.ACADEMY.YOUTH_STAT_MAX], potential: P.weighted(rng, { Medium: 30, High: 50, Star: 20 }), country: country && rng() < 0.6 ? country : null });
  const wonder = level >= 3 && rng() < 0.02 * level;
  const bump = (level - 1) * 3 + (wonder ? 10 : 0);
  for (const k of Object.keys(p.stats)) p.stats[k] = Math.min(75, p.stats[k] + bump);
  if (wonder) p.potential = 'Star';
  else if (p.potential !== 'Star' && rng() < 0.06 * (level - 1)) p.potential = p.potential === 'Medium' ? 'High' : 'Star';
  p.pos = P.positionFor(p.role, p.stats);
  p.wonderkid = wonder;
  return p;
}

/** Grow a prospect for the days since he last grew (at most 7 at once). */
function growProspect(p, now = Date.now(), rng = Math.random) {
  const last = Date.parse((p.academy && p.academy.lastGrowth) || p.createdAt || new Date(now).toISOString());
  const days = Math.min(7, Math.floor((now - last) / 86400_000));
  if (days < 1) return null;
  const [lo, hi] = ACADEMY.GROW[p.potential] || ACADEMY.GROW.Medium;
  const cap = ACADEMY.CEILING[p.potential] || 66;
  const stats = { ...p.stats };
  for (let d = 0; d < days; d++) for (const k of Object.keys(stats)) stats[k] = Math.min(cap, stats[k] + P.int(rng, lo, hi));
  return { ...p, stats, academy: { ...(p.academy || {}), lastGrowth: new Date(now).toISOString() } };
}

// ─── contracts and morale ───────────────────────────────────────────────────
function renew(p, seasons) {
  seasons = Math.max(1, Math.min(P.MAX_SEASONS, Number(seasons) || 1));
  if ((p.morale ?? 70) < 30) return no(`${p.name} isn't happy enough to sign (morale ${p.morale}).`);
  const cur = (p.contract && p.contract.seasons) || 0;
  if (cur >= P.MAX_SEASONS) return no(`${p.name} is already signed for ${cur} seasons, the most.`);
  const add = Math.min(seasons, P.MAX_SEASONS - cur);
  return ok({ fee: P.renewFee(p, add), contract: { seasons: cur + add, wage: P.wageFor(p) }, added: add, morale: Math.min(100, (p.morale ?? 70) + 8) });
}

/** Team talks: what each one does to morale. 'fire' and 'demand' risk upsetting low-morale players. */
const TALKS = {
  praise: { about: 'Tell him he\'s doing great.', delta: (m) => (m >= 65 ? 3 : 6) },
  calm: { about: 'Take the pressure off.', delta: (m) => (m < 45 ? 8 : 2) },
  demand: { about: 'Ask for more.', delta: (m) => (m >= 65 ? 4 : -4) },
  promise: { about: 'Promise him a start in the next match.', delta: () => 10 },
};
const TALK_COOLDOWN_H = 24;
function talk(p, kind, now = Date.now()) {
  const t = TALKS[kind];
  if (!t) return no('Pick praise, calm, demand or promise.');
  if (p.lastTalkAt && now - Date.parse(p.lastTalkAt) < TALK_COOLDOWN_H * 3600_000) return no(`You spoke to ${p.name} recently. Give it a day.`);
  const morale = Math.max(0, Math.min(100, (p.morale ?? 70) + t.delta(p.morale ?? 70)));
  return ok({ morale, promise: kind === 'promise' ? new Date(now + 3 * 86400_000).toISOString() : null });
}

// ─── stadium ────────────────────────────────────────────────────────────────
const DECO = Object.fromEntries(stadium.decorations.map((d) => [d.key, d]));
const NEEDS_ULTRAS = ['flares', 'drums'];
function stadiumUpgrade(club) {
  const tier = (club.ground && club.ground.tier) || 0;
  const next = stadium.tiers[tier + 1];
  if (!next) return no('Your ground is already the biggest there is.');
  return ok({ tier: tier + 1, cost: next.cost, name: next.name, capacity: next.capacity });
}
function canBuyDeco(club, key) {
  const d = DECO[key];
  if (!d) return no('No such decoration.');
  const owned = (club.ground && club.ground.decos) || [];
  if (owned.includes(key)) return no('Already in your ground.');
  if (NEEDS_ULTRAS.includes(key) && !owned.includes('ultras')) return no('Needs the ultras section first.');
  return ok({ price: d.price });
}
const upkeepOf = (club) => (stadium.tiers[(club.ground && club.ground.tier) || 0] || {}).upkeep || 0;

// ─── kits and badge ─────────────────────────────────────────────────────────
const HEX = /^#[0-9A-Fa-f]{6}$/;
const K_PATTERNS = ['plain', 'stripes', 'pinstripes', 'hoops', 'halves', 'sash', 'chevrons', 'check', 'split', 'band', 'panels'];
const B_SHAPES = ['shield', 'heater', 'crest', 'round', 'diamond', 'hexagon', 'square', 'star'];
const B_PATTERNS = ['plain', 'stripes', 'pinstripes', 'hoops', 'halves', 'sash', 'chevrons', 'check', 'quarters'];
const B_EMBLEMS = ['none', 'ball', 'star', 'crown', 'anchor', 'bolt', 'wave', 'castle', 'tree', 'flame'];
const BASIC = 4;   // free plan: the first 4 shapes and patterns; colours are always free

const DEFAULT_KITS = {
  home: { c1: '#1E2738', c2: '#2F4B8A', trim: '#F1E6CF', pattern: 'stripes', collar: 'crew', sleeves: 'short', sleeve: 'c1', cuffs: true, sponsor: 'FOURSIDE', sponsorOn: true, badgeOn: true },
  away: { c1: '#F1E6CF', c2: '#1E2738', trim: '#1E2738', pattern: 'band', collar: 'vneck', sleeves: 'short', sleeve: 'c1', cuffs: true, sponsor: 'FOURSIDE', sponsorOn: true, badgeOn: true },
  gk: { c1: '#3F7A5A', c2: '#2E4A3C', trim: '#F7F5F0', pattern: 'plain', collar: 'polo', sleeves: 'long', sleeve: 'c1', cuffs: true, sponsor: 'FOURSIDE', sponsorOn: true, badgeOn: true },
};
// A side the club already wears, or the starting kit, never needs the full designer.
const sameKit = (a, b) => !!a && !!b && ['c1', 'c2', 'trim', 'pattern', 'collar', 'sleeves', 'sleeve', 'cuffs', 'sponsor', 'sponsorOn', 'badgeOn'].every((k) => String(a[k]) === String(b[k]));

function checkKit(club, kit, tried = []) {
  const out = {};
  let advanced = false;
  for (const side of ['home', 'away', 'gk']) {
    const k = kit && kit[side];
    if (!k) return no('Send home, away and keeper kits.');
    if (![k.c1, k.c2, k.trim].every((c) => HEX.test(c))) return no('Colours must look like #1E2738.');
    const pi = K_PATTERNS.indexOf(k.pattern);
    if (pi < 0) return no('No such kit pattern.');
    const kept = sameKit(k, club.kits && club.kits[side]) || sameKit(k, DEFAULT_KITS[side]);
    if (!kept && (pi >= BASIC || k.sponsorOn === false || (k.sponsor && k.sponsor !== 'FOURSIDE'))) advanced = true;
    out[side] = {
      c1: k.c1, c2: k.c2, trim: k.trim, pattern: k.pattern,
      collar: ['crew', 'vneck', 'polo', 'wrap'].includes(k.collar) ? k.collar : 'crew', sleeves: k.sleeves === 'long' ? 'long' : 'short',
      sleeve: ['c1', 'c2', 'trim'].includes(k.sleeve) ? k.sleeve : 'c1', cuffs: !!k.cuffs,
      sponsor: String(k.sponsor || 'FOURSIDE').slice(0, 14), sponsorOn: k.sponsorOn !== false, badgeOn: k.badgeOn !== false,
    };
  }
  if (advanced) { const c = plans.canUse(club, 'advancedBadgeKit', tried); if (!c.ok) return no('Full kit designer: ' + c.reason); return ok({ kit: out, viaFreeTry: c.viaFreeTry, advanced }); }
  return ok({ kit: out, advanced });
}

function checkBadge(club, b, tried = []) {
  if (!b) return no('Send the badge.');
  const si = B_SHAPES.indexOf(b.shape), pi = B_PATTERNS.indexOf(b.pattern);
  if (si < 0 || pi < 0 || !B_EMBLEMS.includes(b.emblem || 'none')) return no('That badge has a part we don\'t know.');
  const colours = [b.c1, b.c2, b.c3].filter(Boolean);
  if (colours.length < 2 || !colours.every((c) => HEX.test(c))) return no('Badge colours must look like #1E2738.');
  const letters = String(b.letters || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  const stars = Math.max(0, Math.min(3, Number(b.stars) || 0));
  const badge = { shape: b.shape, pattern: b.pattern, emblem: b.emblem || 'none', c1: b.c1, c2: b.c2, c3: b.c3 || b.c1, letters, font: ['modern', 'classic', 'athletic'].includes(b.font) ? b.font : 'modern', layout: ['letters-emblem', 'emblem-letters', 'letters', 'emblem'].includes(b.layout) ? b.layout : 'letters-emblem', outline: ['none', 'thin', 'bold', 'double'].includes(b.outline) ? b.outline : 'none', stars, est: b.est ? Math.max(1850, Math.min(2100, Number(b.est) || 2026)) : null };
  const advanced = si >= BASIC || pi >= BASIC;
  if (advanced) { const c = plans.canUse(club, 'advancedBadgeKit', tried); if (!c.ok) return no('Full badge designer: ' + c.reason); return ok({ badge, viaFreeTry: c.viaFreeTry, advanced }); }
  return ok({ badge, advanced });
}

// ─── daily missions (bot utils/missions.js) ─────────────────────────────────
const MISSIONS = {
  play: { text: 'Play {n} matches', n: [2, 3], reward: 80, event: 'match', how: 'Any match counts: quick match, division, cup or online.' },
  win: { text: 'Win {n} matches', n: [1, 2], reward: 110, event: 'win', how: 'Quick matches on Easy are a good start.' },
  goals: { text: 'Score {n} goals', n: [4, 6], reward: 90, event: 'goals', how: 'Attacking approaches create more chances.' },
  online: { text: 'Play a match against a friend', n: [1, 1], reward: 140, event: 'online', how: 'Challenge a friend from Lounge or Play.' },
  division: { text: 'Play your division match', n: [1, 1], reward: 110, event: 'division', how: 'It\'s on Play, once a day.' },
  buy: { text: 'Sign a player from the market', n: [1, 1], reward: 70, event: 'market_buy', how: 'Transfers, Market.' },
  sell: { text: 'List a player on the market', n: [1, 1], reward: 50, event: 'market_sell', how: 'Transfers, Sell.' },
  train: { text: 'Train a player {n} times', n: [1, 2], reward: 60, event: 'train', how: 'My Club, Training.' },
  news: { text: 'Post or hype on News', n: [1, 1], reward: 40, event: 'news', how: 'Open News and hype a post you like.' },
  daily: { text: 'Claim your daily reward', n: [1, 1], reward: 30, event: 'daily', how: 'The Daily card on Overview.' },
};
const MISSION_BONUS = 120, MISSION_STREAK_STEP = 20, MISSION_STREAK_CAP = 7;

function seeded(seed) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0; return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}

/** Today's 3 missions for a club (the same 3 all day). One is always a match mission. */
function missionsFor(clubId, day, reroll = 0) {
  const rnd = seeded(clubId + day + (reroll ? ':' + reroll : ''));
  const keys = Object.keys(MISSIONS);
  const matchy = ['play', 'win', 'goals', 'online', 'division'];
  const picked = [matchy[Math.floor(rnd() * matchy.length)]];
  while (picked.length < 3) { const k = keys[Math.floor(rnd() * keys.length)]; if (!picked.includes(k) && !(matchy.includes(k) && picked.filter((x) => matchy.includes(x)).length >= 2)) picked.push(k); }
  return picked.map((key) => { const d = MISSIONS[key]; const n = d.n[0] + Math.floor(rnd() * (d.n[1] - d.n[0] + 1)); return { key, text: d.text.replace('{n}', n), how: d.how, target: n, progress: 0, reward: d.reward + (n - d.n[0]) * 20, done: false }; });
}

/** Count an event. Returns { state, paid, bonus } where paid = MW for missions just finished. */
function trackMission(state, event, amount = 1) {
  const s = structuredClone(state);
  let paid = 0, bonus = 0;
  for (const m of s.list) {
    if (m.done || MISSIONS[m.key].event !== event) continue;
    m.progress = Math.min(m.target, m.progress + amount);
    if (m.progress >= m.target) { m.done = true; paid += m.reward; }
  }
  if (!s.bonusPaid && s.list.every((m) => m.done)) {
    s.streak = Math.min(MISSION_STREAK_CAP, (s.streak || 0) + 1);
    bonus = MISSION_BONUS + MISSION_STREAK_STEP * (s.streak - 1);
    s.bonusPaid = true; s.bonus = bonus;
  }
  return { state: s, paid, bonus };
}

// ─── shop ───────────────────────────────────────────────────────────────────
const SHOP = Object.fromEntries(shop.items.map((i) => [i.k, i]));

module.exports = {
  SLIDERS, FORMATION, APPROACH, STYLE, ownsTactic, defaultPlan, checkPlan, checkLineup, autoLineup, teamRating,
  TRAIN, trainCost, smartStat, train, SURGERY_PER_DAY,
  ACADEMY, academySlots, prospect, growProspect,
  renew, TALKS, talk,
  DECO, stadiumUpgrade, canBuyDeco, upkeepOf, tiers: stadium.tiers, pitchPatterns: stadium.pitchPatterns,
  K_PATTERNS, B_SHAPES, B_PATTERNS, B_EMBLEMS, checkKit, checkBadge,
  MISSIONS, MISSION_BONUS, missionsFor, trackMission, seeded,
  SHOP,
};
