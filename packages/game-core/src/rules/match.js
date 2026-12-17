// Matches: turning a club into a team the engine can play, AI opponents, rewards,
// and what a match does to the players afterwards. Numbers are the bot's
// (game-engine/matchSession.js, utils/morale.js, utils/fitness.js, utils/discipline.js).
const B = require('./bot');
const P = require('./players');
const C = require('./club');
const PS = require('./playstyles');
const plans = require('./plans');
const tactics = require('../data/tactics.json');

const ok = (x = {}) => ({ ok: true, ...x });
const no = (reason) => ({ ok: false, reason });
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const FORMATION = Object.fromEntries(tactics.formations.map((f) => [f.key, f]));

const KINDS = { quick: 'Quick match', division: 'Division match', tutorial: 'Tutorial', comeback: 'Daily Comeback', gauntlet: 'Gauntlet', draft: 'Draft Clash' };
const DIFFICULTY = { Easy: -8, Medium: 0, Hard: 6 };
const DEFAULT_KIT = { c1: '#1E2738', c2: '#2F4B8A', trim: '#F1E6CF' };
const DEFAULT_GK = { c1: '#3F7A5A', c2: '#2E4A3C', trim: '#F7F5F0' };

// Made-up opponents for AI matches. Real clubs replace them in division play later (group 6).
const OPPONENTS = [
  ['Northside Rovers', 'NSR', '#8A2F3B', '#F1E6CF'], ['Kestrel Town', 'KES', '#C9A24A', '#141A26'], ['Coastline FC', 'CST', '#2A7F9E', '#F7F5F0'],
  ['Harmattan United', 'HAU', '#B5651D', '#F1E6CF'], ['Iron Wolves', 'IRW', '#4A4F5A', '#E0E3EA'], ['Delta Mariners', 'DLM', '#1F5F4A', '#F1E6CF'],
  ['Savannah Stars', 'SAV', '#D4A017', '#1E2738'], ['Kano Comets', 'KAN', '#5B3A8E', '#F7F5F0'], ['Port City', 'PTC', '#14365C', '#C9A24A'],
  ['Red Clay FC', 'RCF', '#A3362B', '#141A26'], ['Lagoon Athletic', 'LGA', '#2F8F83', '#141A26'], ['Plateau Rangers', 'PLR', '#3C6E3A', '#F1E6CF'],
  ['Atlantic Albion', 'ATA', '#F7F5F0', '#1E2738'], ['Sahel Sporting', 'SHS', '#E07A2F', '#F7F5F0'], ['Riverside Royals', 'RVR', '#6B2D5C', '#F1E6CF'],
  ['Granite Town', 'GRT', '#7A7F88', '#141A26'],
];

function hash(s) { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; }

/** Colour distance, to swap to the away kit when two kits look alike. */
function hexDist(a, b) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}
const kitFor = (k) => (k ? { c1: k.c1, c2: k.c2, trim: k.trim, pattern: k.pattern } : { ...DEFAULT_KIT });

/** Engine stats for one player: his stats scaled by how he'd play today (condition, form, morale). */
function engineStats(p, now, team = null) {
  const day = P.matchDayOvr(p, now), base = P.ovr(p);
  // team = { mult, composure }: chemistry and the captain's lift (see playstyles.js)
  const f = (base ? day / base : 1) * (team ? team.mult : 1);
  p = P.withPassing(p);
  const s = (k) => clamp(Math.round(((p.stats[k] || 50) + (k === 'composure' && team ? team.composure : 0)) * f), 1, 99);
  if (p.role === 'goalkeeper') return [['Reflex', s('reflex')], ['Positioning', s('positioning')], ['Anticipation', s('anticipation')], ['Composure', s('composure')]];
  return [['Pace', s('pace')], ['Skill', s('skill')], ['Shooting', s('shooting')], ['Passing', s('passing')], ['Stamina', s('stamina')], ['Composure', s('composure')]];
}

/**
 * A club's team for the engine. squad = the active squad record, plan = 'A'|'B'|'C', players = the club's players.
 * Returns { ok, team, lineup, rating } or { ok:false, reason }.
 */
// how loud the club's end is when the chant starts (0..1): a bigger ground, an ultras section and a big tifo all help
function crowdOf(g) {
  if (!g) return 0.3;
  const u = g.ultras, ul = (g.decos || []).includes('ultras');
  return Math.min(1, 0.15 + (g.tier || 0) * 0.12 + (ul ? 0.2 : 0) + (u && u.size === 'big' ? 0.1 : u && u.size === 'medium' ? 0.05 : 0) + ((g.decos || []).includes('flares') ? 0.05 : 0));
}
/** Chants the club has left. A stock, not a daily allowance (Dogara, 2026-12-17): a new club starts with its plan's
 *  number, every chant sung comes off, and nothing refills it. More come from the shop (Chant pack). */
function chantsLeft(club) {
  if (!club) return 0;
  return club.chants != null ? Math.max(0, club.chants) : plans.limit(club, 'chantsPerDay');
}
const CHANTS_PER_MATCH_MAX = 10;
function teamCfg({ club, squad, planSlot, players, now = Date.now(), approach = null, words = null }) {
  const plan = (squad.plans || {})[planSlot || squad.activePlan || 'A'];
  if (!plan) return no('That game plan is empty. Set it up in Tactics first.');
  if (planSlot === 'C') { const c = plans.canUse(club, 'planC', club.tried || []); if (!c.ok) return no('Plan C comes with the Club plan and above. You have had your free try: Plans A and B are yours to change any time.'); }
  // Injured or banned starters: the best fit available takes their place for this match (bot: "fields your best fit replacement").
  const fixed = coverAbsences(squad.lineup, players, now);
  if (!fixed.ok) return no(fixed.reason + ' Change your lineup in Squad first.');
  if (fixed.waived.length) players = players.map((p) => (fixed.waived.includes(p.id) ? { ...p, suspended: 0 } : p));
  const lc = C.checkLineup(fixed.lineup, players, now);
  if (!lc.ok) return no(lc.reason + ' Change your lineup in Squad first.');
  const lineup = lc.lineup;
  const byId = new Map(players.map((p) => [p.id, p]));
  const base = FORMATION[plan.formation] || FORMATION['1-1-1'];
  const form = plan.shape && plan.shape.length === 3 ? { ...base, name: 'Custom · ' + base.name, spots: plan.shape } : base;
  const gk = byId.get(lineup.gk);
  // Chemistry and the captain lift (or drag) everyone; PlayStyles and behaviours go in as pf.
  const rating = C.teamRating(lineup, players, now, form.spots.map((s) => s[0]), club.bonds || null);
  const lead = rating.captain ? rating.captain.leadership : 0;
  const boost = (p) => ({ mult: PS.chemMult(rating.chemistry) * (p.id === lineup.captain ? 1 : PS.captainMult(lead)), composure: p.id === lineup.captain ? 0 : PS.captainComposure(lead) });
  // out of position: his stats and OVR drop in a slot that isn't his position (P.posFit)
  const fitOf = (p, spot, i) => (i === 0 || !spot ? 1 : P.posFit(p.pos, spot[0]));
  const mk = (p, spot, i) => { const fit = fitOf(p, spot, i), b = boost(p); return { id: p.id, name: p.nickname || p.name, short: p.short || (p.nickname || p.name).split(' ').pop(), num: [1, 4, 8, 9][i], role: i === 0 ? 'GK' : spot[0], x: i === 0 ? 50 : spot[1], y: i === 0 ? 88 : spot[2], ovr: Math.round(P.matchDayOvr({ ...p, captain: p.id === lineup.captain }, now) * fit), style: PS.shotStyle(p), pf: PS.effects(p), psn: PS.names(p), captain: p.id === lineup.captain || undefined, pk: (i > 0 && p.id === lineup.pkTaker) || undefined, fk: (i > 0 && p.id === lineup.fkTaker) || undefined, oop: fit < 1 ? { pos: p.pos, fit } : undefined, stats: engineStats(p, now, { ...b, mult: b.mult * fit }) }; };
  const team = {
    name: club.name, short: club.short || club.name.slice(0, 3).toUpperCase(), manager: club.managerName || '',
    kit: kitFor(club.kits && club.kits.home), awayKit: kitFor(club.kits && club.kits.away), gkKit: club.kits && club.kits.gk ? kitFor(club.kits.gk) : { ...DEFAULT_GK },
    sliders: { ...plan.sliders }, tactic: approach || plan.approach, style: plan.style, styles: tactics.styles.filter((x) => C.ownsTactic(club, 'style', x.key) || x.key === plan.style).map((x) => x.key), formName: plan.title || form.name, instr: (plan.instr || []).slice(),
    players: [mk(gk, null, 0), ...lineup.outfield.map((id, i) => mk(byId.get(id), form.spots[i], i + 1))],
    bench: lineup.bench.map((id) => byId.get(id)).filter((p) => p && !P.isInjured(p, now) && !(p.suspended > 0)).map((p, i) => ({ ...mk(p, [p.pos === 'GK' ? 'MID' : p.pos || 'MID', 50, 46], 1), num: 12 + i })),
    chant: club.chant || null, crowd: crowdOf(club.ground), chants: Math.min(CHANTS_PER_MATCH_MAX, chantsLeft(club)),
    stadium: club.ground ? { tier: club.ground.tier || 0, name: club.ground.name, deco: club.ground.decos || [] } : null,
  };
  if (words && ['respect', 'win', 'wind', 'hex'].includes(words)) team.words = words;
  team.chem = rating.chemistry; team.lead = lead; team.und = (rating.understanding || 0) / 100;
  return ok({ team, lineup, swaps: fixed.swaps, rating });
}

/** Swap out starters who can't play (injured or suspended) for the best available player of the same kind. */
function coverAbsences(lineup, players, now = Date.now()) {
  if (!lineup || !Array.isArray(lineup.outfield)) return no('Pick a keeper and three outfield players.');
  const byId = new Map(players.map((p) => [p.id, p]));
  const out = (p) => !p || P.isInjured(p, now) || (p.suspended || 0) > 0;
  const l = { ...lineup, outfield: [...lineup.outfield], bench: [...(lineup.bench || [])] };
  const used = new Set([l.gk, ...l.outfield]);
  const swaps = [], waived = [];
  const best = (keeper) => players.filter((p) => !used.has(p.id) && !out(p) && (p.role === 'goalkeeper') === keeper).sort((a, b) => P.matchDayOvr(b, now) - P.matchDayOvr(a, now))[0];
  const slots = [['gk', null], ...l.outfield.map((_, i) => ['outfield', i])];
  for (const [k, i] of slots) {
    const id = i == null ? l[k] : l[k][i];
    const p = byId.get(id);
    if (!out(p)) continue;
    const sub = best(k === 'gk');
    // Nobody to cover a banned player (a squad with one keeper, say): he plays, and the match counts
    // as his ban served. Otherwise a club could never play again to serve it.
    if (!sub && p && !P.isInjured(p, now)) { waived.push(p.id); swaps.push({ out: p.name, in: p.name, why: 'ban_waived' }); continue; }
    if (!sub) return no(`${p ? p.name : 'A starter'} is injured and there's nobody fit to replace him. Sign a player in Transfers.`);
    used.add(sub.id);
    if (i == null) l[k] = sub.id; else l[k][i] = sub.id;
    l.bench = l.bench.filter((b) => b !== sub.id);
    swaps.push({ out: p ? p.name : '?', in: sub.name, why: p && P.isInjured(p, now) ? 'injured' : 'suspended' });
  }
  if (swaps.length && l.captain && !used.has(l.captain)) l.captain = null;
  return ok({ lineup: l, swaps, waived });
}

/** An AI opponent around a level. Same name always plays the same players. */
/* The owner's AI difficulty dial (Analysis page, Dogara phase 10): 1 = full strength, 0.4 = much easier.
   A generated AI side loses levels; an AI manager's real squad plays below its stats. Its in-match decisions get slower too. */
function easeAuto(team, dial) {
  if (!team || !(dial < 1)) return team;
  return { ...team, level: clamp(Math.round(team.level - (1 - dial) * 20), 40, 95), aiDial: dial };
}
function easeTeam(team, dial) {
  if (!team || !(dial < 1)) return team;
  const f = 1 - (1 - dial) * 0.25, ease = (p) => ({ ...p, ovr: Math.round((p.ovr || 65) * f), stats: (p.stats || []).map(([k, v]) => [k, Math.round(v * f)]) });
  return { ...team, aiDial: dial, players: team.players.map(ease), bench: (team.bench || []).map(ease) };
}
function aiTeam({ name, short, c1, c2, level }) {
  return { auto: true, name, short, level: clamp(Math.round(level), 45, 95), kit: { c1, c2, trim: c2 }, gkKit: { c1: '#C9A24A', c2: '#7A5E22', trim: '#141A26' }, manager: 'AI' };
}

/** Quick-match opponent: random club, level from your team rating and the difficulty. */
function quickOpponent(rating, difficulty, rng = Math.random) {
  if (!(difficulty in DIFFICULTY)) return no('Pick Easy, Medium or Hard.');
  const [name, short, c1, c2] = OPPONENTS[Math.floor(rng() * OPPONENTS.length)];
  return ok({ team: aiTeam({ name, short, c1, c2, level: rating + DIFFICULTY[difficulty] + Math.round(rng() * 4 - 2) }) });
}

/** Today's division opponent (one a day, the same all day). Group 6 swaps in real fixtures. */
function divisionOpponent(clubId, day, rating) {
  const h = hash(clubId + ':' + day);
  const [name, short, c1, c2] = OPPONENTS[h % OPPONENTS.length];
  return aiTeam({ name, short, c1, c2, level: rating + ((h >>> 8) % 7) - 3 });
}

/** The engine config for a match. */
function matchCfg({ kind, home, away, online = false }) {
  const h = { ...home }, a = { ...away };
  if (!a.auto && a.awayKit && hexDist(h.kit.c1, a.kit.c1) < 90) a.kit = a.awayKit;
  if (a.auto && hexDist(h.kit.c1, a.kit.c1) < 90) a.kit = { c1: a.kit.c2, c2: a.kit.c1, trim: a.kit.c1 };
  return { mode: 'match', online, kind: KINDS[kind] || 'Match', home: h, away: a, approaches: ['attack', 'balanced', 'bus', 'waste', 'siege', 'mind'] };
}

const resultOf = (gf, ga) => (gf > ga ? 'win' : gf === ga ? 'draw' : 'loss');

/**
 * Coins after a match. aiCountToday = how many AI matches this club has been paid for today, this one included.
 * The bot pays AI matches in full for the first 20 a day, 40% up to 40, then 10% (stops !play farming).
 * Division matches always pay in full. rewardPct = the economy meter's reward lever (85–115, 100 = normal).
 */
function rewards({ kind, result, motmMine, aiCountToday = 1, rewardPct = require('./economyMeter').levers().rewardPct, stadiumBonusPct = 0 }) {
  const E = B.ECONOMY;
  const base = result === 'win' ? E.WIN_REWARD : result === 'draw' ? E.DRAW_REWARD : E.LOSS_REWARD;
  const ai = kind === 'quick';
  const factor = !ai ? 1 : aiCountToday <= 20 ? 1 : aiCountToday <= 40 ? 0.4 : 0.1;
  const f = factor * (clamp(rewardPct, 85, 115) / 100) * (1 + stadiumBonusPct / 100);
  const result$ = Math.round(base * f);
  const motm$ = motmMine ? Math.round(E.MVP_BONUS * f) : 0;
  const note = ai && aiCountToday === 21 ? 'That\'s 20 AI matches today: AI rewards are smaller until tomorrow. Division and online matches still pay in full.' : null;
  return { result: result$, motm: motm$, total: result$ + motm$, factor, note };
}

/** Manager rating change (bot MMR): win +25, draw +5, loss −15, scaled by difficulty. */
function mmrDelta(result, difficulty = 'Medium') {
  const base = B.MMR[result.toUpperCase()] || 0;
  return Math.round(base * (B.MMR.DIFFICULTY_SCALE[difficulty] || 1));
}
function rankFor(mmr) { let r = B.MMR.RANKS[0].label; for (const x of B.MMR.RANKS) if (mmr >= x.min) r = x.label; return r; }

const YELLOW_LIMIT = 5;
const DRAIN = { live: 9, sim: 6 };
const formPoints = (p) => (typeof p.formPoints === 'number' ? p.formPoints : p.form === 'Hot' ? 5 : p.form === 'Cold' ? -5 : 0);
const formFor = (pts) => (pts >= 4 ? 'Hot' : pts <= -4 ? 'Cold' : 'Normal');

/**
 * What a match does to your players. Returns { patches: {id: changes}, events: [...] }.
 *  squad   = all the club's (non-academy) players, as saved
 *  played  = ids of everyone who played (starters and subs who came on)
 *  tally   = per player id: { goals, yellow, red, rating }
 *  motmId  = the man of the match, if he's yours
 *  live    = a match the manager watched (tires more than a simulated one)
 */
function afterMatch({ squad, played, tally = {}, gf, ga, motmId = null, captainId = null, live = true, now = Date.now(), rng = Math.random }) {
  const result = resultOf(gf, ga);
  const ids = new Set(played);
  const patches = {}, events = [];
  const nowIso = new Date(now).toISOString();
  const capOn = captainId && ids.has(captainId);
  const X = P.GROWTH.XP;
  for (const p of squad) {
    if (!ids.has(p.id)) continue;
    const t = tally[p.id] || { goals: 0, yellow: 0, red: 0 };
    const ch = {};
    // condition (fitness.drainFor)
    const stamina = Number(p.stats.stamina) || 60;
    const fct = p.role === 'goalkeeper' ? 0.5 : Math.max(0.7, 1.25 - stamina / 200);
    ch.condition = Math.max(0, (p.condition ?? 100) - Math.max(1, Math.round((live ? DRAIN.live : DRAIN.sim) * fct)));
    ch.matchesPlayed = (p.matchesPlayed || 0) + 1;
    ch.lastPlayedAt = nowIso;
    // form (fitness.afterMatchForm)
    let fd = (result === 'win' ? 2 : result === 'loss' ? -2 : 0) + t.goals * 2;
    if (p.role === 'goalkeeper' && ga === 0) fd += 2;
    if ((p.condition ?? 100) < 40) fd -= 1;
    ch.formPoints = clamp(Math.round(formPoints(p) * 0.7 + fd), -10, 10);
    ch.form = formFor(ch.formPoints);
    if (ch.form !== (p.form || 'Normal')) events.push({ kind: 'form', id: p.id, name: p.name, to: ch.form });
    // morale (morale.afterMatch)
    let md = 2 + (result === 'win' ? 3 : result === 'draw' ? 1 : -2) + (t.goals ? 3 : 0) + (motmId === p.id ? 5 : 0);
    if (capOn && result === 'win' && p.id !== captainId) md += 1;
    ch.morale = clamp(Math.round((p.morale ?? 70) + md), 0, 100);
    // chemistry from playing together (bot PLAYER.MATCH_GAIN)
    ch.chemistry = Math.min(100, (p.chemistry || 0) + B.PLAYER.MATCH_GAIN * PS.chemGain(p)); // Loyal: twice as fast
    // goals and cards
    ch.goals = (p.goals || 0) + t.goals;
    ch.apps = (p.apps || 0) + 1;
    if (motmId === p.id) ch.motms = (p.motms || 0) + 1;
    if ((p.suspended || 0) > 0) ch.suspended = p.suspended - 1;   // played with a waived ban (no cover): it counts as served
    if (t.red) { ch.suspended = Math.max(1, p.suspended || 0); ch.suspendedAt = nowIso; ch.redCards = (p.redCards || 0) + 1; events.push({ kind: 'red', id: p.id, name: p.name }); }
    if (t.yellow && !t.red) {
      const toward = (p.yellowsTowardBan || 0) + 1;
      ch.yellowCards = (p.yellowCards || 0) + 1;
      if (toward >= YELLOW_LIMIT) { ch.yellowsTowardBan = 0; ch.suspended = Math.max(1, p.suspended || 0); ch.suspendedAt = nowIso; events.push({ kind: 'yellow_ban', id: p.id, name: p.name }); }
      else { ch.yellowsTowardBan = toward; if (toward === YELLOW_LIMIT - 1) events.push({ kind: 'yellow_warning', id: p.id, name: p.name }); }
    }
    // XP and levels (growth.js)
    const xp = X.appearance + (result === 'win' ? X.win : result === 'draw' ? X.draw : 0) + t.goals * X.goal + (motmId === p.id ? X.motm : 0) + (ga === 0 && p.role === 'goalkeeper' ? X.cleanSheet : 0);
    const g = P.addXp(p, xp, rng);
    ch.xp = g.player.xp; ch.level = g.player.level; ch.stats = g.player.stats;
    if (g.levelsGained) events.push({ kind: 'level', id: p.id, name: p.name, level: g.player.level, gains: g.gains });
    // injuries (matchSession.rollInjury): fresh legs dodge most knocks, insurance protects
    const insured = p.insuredUntil && Date.parse(p.insuredUntil) > now;
    const fresh = p.condition ?? 100;
    if (!insured && !P.isInjured(p, now) && rng() < 0.03 * PS.injuryMult(p) && rng() >= (fresh >= 80 ? 0.6 : fresh >= 60 ? 0.35 : fresh >= 40 ? 0.1 : 0)) {
      const hours = B.INJURY.MIN_HOURS + Math.floor(rng() * (B.INJURY.MAX_HOURS - B.INJURY.MIN_HOURS + 1));
      ch.injuredUntil = new Date(now + hours * 3600_000).toISOString();
      events.push({ kind: 'injury', id: p.id, name: p.name, hours });
    }
    patches[p.id] = ch;
  }
  // Players who sat it out: a banned player has served his ban; stars left out sulk (morale.js).
  const ranked = squad.filter((p) => !P.isInjured(p, now) && !(p.suspended > 0)).sort((a, b) => P.ovr(b) - P.ovr(a));
  const stars = new Set(ranked.slice(0, 4).map((p) => p.id));
  const weakest = Math.min(...squad.filter((p) => ids.has(p.id)).map((p) => P.ovr(p)), 99);
  for (const p of squad) {
    if (ids.has(p.id)) continue;
    const ch = {};
    if ((p.suspended || 0) > 0) { ch.suspended = p.suspended - 1; if (!ch.suspended) events.push({ kind: 'ban_served', id: p.id, name: p.name }); }
    else if (!P.isInjured(p, now)) {
      const m = p.morale ?? 70;
      if (stars.has(p.id) && P.ovr(p) >= weakest + 3) ch.morale = clamp(m - 6, 0, 100);
      else if (m > 40) ch.morale = Math.max(40, m - 1);
    }
    if (Object.keys(ch).length) patches[p.id] = ch;
  }
  return { result, patches, events };
}

// ─── Study opponent ─────────────────────────────────────────────────────────
// Approach counters as the Tactics page explains them: attack beats balanced, balanced beats the bus, the bus beats attack.
const BEATS = { balanced: 'attack', bus: 'balanced', attack: 'bus', waste: 'attack', siege: 'balanced', mind: 'balanced' };

/**
 * What the opponent does and how to beat them.
 * opp = the engine's team (from a started match: { name, form, tc:{sliders,tactic,style}, players:[{name,role,pace,gk,...}] }).
 * mine = your plan { approach, style, sliders }. Returns the report and a suggested plan (style may need buying: the caller checks).
 */
function scout(opp, mine, level = null) {
  const s = opp.tc.sliders || {};
  const strengths = [], weaknesses = [], advice = [];
  const plan = { approach: BEATS[opp.tc.tactic] || 'balanced', style: mine.style, sliders: { ...tactics.baseSliders, ...(mine.sliders || {}) } };
  const outfield = opp.players.filter((p) => p.role !== 'GK');
  const keeper = opp.players.find((p) => p.role === 'GK');
  const fastest = outfield.slice().sort((a, b) => b.pace - a.pace)[0];
  const gkRating = keeper ? Math.round(keeper.gk) : 60;
  const sharpest = outfield.slice().sort((a, b) => b.shoot - a.shoot)[0];
  if ((s.press ?? 2) >= 3) { strengths.push('They press high and hard.'); weaknesses.push('Space behind their press.'); advice.push('Go long over their press: more direct passing and a quicker tempo.'); plan.sliders.passing = 4; plan.sliders.tempo = 3; plan.style = 'direct'; }
  if ((s.line ?? 2) >= 3) { weaknesses.push('A high defensive line.'); advice.push('Your quickest forward can run in behind their high line.'); plan.sliders.line = Math.min(plan.sliders.line, 1); }
  if ((s.line ?? 2) <= 1 || opp.tc.tactic === 'bus') { strengths.push('They sit deep and crowd the box.'); advice.push('Stretch them: play wider and cross.'); plan.sliders.width = 4; plan.style = 'wings'; }
  if ((s.mentality ?? 2) >= 3 || opp.tc.tactic === 'attack') { strengths.push('They throw players forward.'); weaknesses.push('Gaps when they lose the ball.'); advice.push('Stay compact and hit them on the break.'); if (plan.style !== 'wings') plan.style = 'counter'; }
  if (fastest && fastest.pace >= 80) strengths.push(`${fastest.name} is quick (pace ${Math.round(fastest.pace)}).`);
  if (sharpest && sharpest.shoot >= 80) strengths.push(`${sharpest.name} finishes well (shooting ${Math.round(sharpest.shoot)}).`);
  if (gkRating < 62) { weaknesses.push(`Their keeper is weak (about ${gkRating}).`); advice.push('Shoot on sight: a more attacking mentality.'); plan.sliders.mentality = Math.max(plan.sliders.mentality, 3); }
  else if (gkRating >= 78) strengths.push(`A strong keeper (about ${gkRating}).`);
  const nm = (k) => (tactics.approaches.find((a) => a.key === k) || {}).name || k;
  advice.unshift(`Use ${nm(plan.approach)}: it beats their ${nm(opp.tc.tactic)}.`);
  return {
    opponent: { name: opp.name, formation: opp.form, approach: opp.tc.tactic, style: opp.tc.style, sliders: s, level, keeper: gkRating },
    strengths, weaknesses, advice, plan,
  };
}

/** The Fourside Stadium: the public home of every cup and tournament final (Dogara, pre-phase 10). Neutral: both ends are split between the two sets of fans. */
const FOURSIDE_STADIUM = { fourside: true, tier: 5, name: 'Fourside Stadium', cap: '60,000', deco: ['lights', 'screen', 'flags'] };
/** A final's pre-match show on both pages before kick-off (walk-out, the trophy, the countdown). */
const FINAL_SHOW_MS = 24_000;

module.exports = { CHANTS_PER_MATCH_MAX, easeAuto, easeTeam, chantsLeft, FOURSIDE_STADIUM, FINAL_SHOW_MS, coverAbsences, KINDS, DIFFICULTY, OPPONENTS, teamCfg, aiTeam, quickOpponent, divisionOpponent, matchCfg, resultOf, rewards, mmrDelta, rankFor, afterMatch, scout, YELLOW_LIMIT, engineStats, hexDist };
