/* ═══════════ Fourside match engine · 4-a-side (keeper + 3) ═══════════ */
const W = 1000, H = 620;
const P = { x: 60, y: 52, w: 880, h: 516 };
P.cx = P.x + P.w / 2; P.cy = P.y + P.h / 2; P.r = P.x + P.w; P.b = P.y + P.h;
const GH = 132, BR = 5.6, PR = 10.5, MINPF = 0.0152;
const BOX = 118, BOXH = 250;
const STEP_MS = 1000 / 60;
/* looks and sounds use their own dice, so the match itself plays the same on the server and in the page */
/* the same maths on every computer: only + - * / and sqrt, which give identical results everywhere,
   so a match played on the server and drawn in the page stay in step */
const dHypot = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z);
const PI2 = Math.PI * 2, HPI = Math.PI / 2;
function dSin(x) {
  x = x - PI2 * Math.round(x / PI2);                       // -pi..pi
  if (x > HPI) x = Math.PI - x; else if (x < -HPI) x = -Math.PI - x;  // -pi/2..pi/2
  const x2 = x * x;
  return x * (1 - x2 / 6 * (1 - x2 / 20 * (1 - x2 / 42 * (1 - x2 / 72 * (1 - x2 / 110 * (1 - x2 / 156 * (1 - x2 / 210)))))));
}
const dCos = (x) => dSin(x + HPI);
function dAtan(x) {                                       // |x| <= 1
  const r = x / (1 + Math.sqrt(1 + x * x));               // halve the angle twice for a fast series
  const s = r / (1 + Math.sqrt(1 + r * r)), s2 = s * s;
  let sum = 0, term = s;
  for (let k = 0; k < 12; k++) { sum += term / (2 * k + 1); term *= -s2; }
  return 4 * sum;
}
function dAtan2(y, x) {
  if (x === 0 && y === 0) return 0;
  const ax = Math.abs(x), ay = Math.abs(y);
  let a = ay <= ax ? dAtan(ay / ax) : HPI - dAtan(ax / ay);
  if (x < 0) a = Math.PI - a;
  return y < 0 ? -a : a;
}
const fxRand = (() => { let a = 0x9E3779B9; return () => { a ^= a << 13; a ^= a >>> 17; a ^= a << 5; return (a >>> 0) / 4294967296; }; })();

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (hi, lo = 0) => lo + Math.random() * (hi - lo);
const rint = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const lerp = (a, b, t) => a + (b - a) * t;
const goalX = (side) => (side === 0 ? P.r : P.x);
const ownX = (side) => (side === 0 ? P.x : P.r);
const dirOf = (side) => (side === 0 ? 1 : -1);
const inBox = (x, y, side) => Math.abs(x - ownX(side)) < BOX && Math.abs(y - P.cy) < BOXH / 2;
const live = (p) => !p.off;
/* PlayStyles and behaviours: p.pf holds their effects (game-core rules/playstyles.js). 0 = none. */
/* PlayStyle strength in the match (tuned with sims so each one visibly does its job) */
const PF_SCALE = 2.1;
const pf = (p, k) => ((p && p.pf && p.pf[k]) || 0) * PF_SCALE;
/* a PlayStyle doing its job: a gold tag over the player for a moment, so you can see it work (looks only, no randomness) */
function psFire(p, key) {
  const n = p && p.psn && p.psn[key];
  if (!n || !(pf(p, key) > 0) || typeof M === 'undefined' || !M) return;
  M.psTags = (M.psTags || []).filter((q) => q.p !== p).concat([{ p, text: n, t: 80 }]).slice(-3);
  M.psFired = M.psFired || [0, 0]; M.psFired[p.team]++;
  p.psSaid = p.psSaid || {};
  if (!p.psSaid[n] && typeof feed === 'function') { p.psSaid[n] = 1; feed('✦ ' + n + ' · ' + p.short + '\'s PlayStyle at work.'); }   /* the first time each one fires, the commentary names it */
}
/* Big Moment / Ice-cold: steadier from the 75th minute */
const clutchK = (p) => (typeof M !== 'undefined' && M && M.min > 75 ? pf(p, 'clutch') : 0);
const sigma = (n) => (n > 0 ? '+' + n : '' + n);

const BASIC = {
  '1-1-1': [['DEF', 50, 68], ['MID', 50, 46], ['FWD', 50, 22]],
  '2-1': [['DEF', 30, 66], ['DEF', 70, 66], ['FWD', 50, 24]],
  '1-2': [['DEF', 50, 66], ['FWD', 32, 24], ['FWD', 68, 24]],
  '0-3-0': [['MID', 30, 54], ['MID', 70, 54], ['MID', 50, 34]],
  '3-0': [['DEF', 22, 66], ['DEF', 50, 70], ['DEF', 78, 66]],
  '0-3': [['FWD', 22, 26], ['FWD', 50, 20], ['FWD', 78, 26]],
};
const AP_NAMES = { attack: 'All-out attack', balanced: 'Balanced', bus: 'Park the bus', waste: 'Run the clock', siege: 'Late siege', mind: 'Mind games' };
const ST_NAMES = { press: 'High press', counter: 'Counter-attack', possession: 'Possession', direct: 'Direct', compact: 'Compact', tiki: 'Tiki-taka', gegen: 'Gegenpress', route1: 'Route One', cat: 'Catenaccio', wings: 'Wing Play', total: 'Total Football', flair: 'Street Flair', lowblock: 'Low Block', setp: 'Set-piece Kings', rope: 'Rope-a-dope' };
const MENT = ['Very defensive', 'Defensive', 'Balanced', 'Attacking', 'Very attacking'];
const PRESSN = ['Stand off', 'Light', 'Medium', 'High', 'Relentless'];
const ROLE = { GK: 'GK', DEF: 'DF', MID: 'MF', FWD: 'FW' };
const FIRST = ['Chidi', 'Emeka', 'Kwame', 'Bayo', 'Femi', 'Jide', 'Musa', 'Seun', 'Ade', 'Obi', 'Tayo', 'Kelechi', 'Nnamdi', 'Ola', 'Dayo', 'Sani'];
const LAST = ['Okoro', 'Balogun', 'Eze', 'Adeyemi', 'Lawal', 'Nwosu', 'Ibrahim', 'Bakare', 'Okonkwo', 'Afolabi', 'Danjuma', 'Uche', 'Ojo', 'Bello', 'Garba', 'Onu'];

function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function seeded(seed) { let a = seed || 1; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* advanced instructions (Tactics page) and what each one changes */
const INSTR = { shootSight: { shoot: 0.2 }, workBox: { shoot: -0.15, risk: -0.05 }, playOut: { gkLong: -0.5, direct: -0.15 }, goLong: { gkLong: 0.5, direct: 0.1 }, stayWide: { width: 0.25, cross: 0.15 }, narrow: { width: -0.25 }, crossEarly: { cross: 0.3 }, dribbleMore: { dribble: 0.25 }, counterPress: { press: 0.12 }, offsideTrap: { line: 0.22 }, dropDeep: { line: -0.22, push: -0.1 }, getStuckIn: { aggression: 0.25 }, stayOnFeet: { aggression: -0.25 }, sweeperKeeper: { sweeper: 0.35 }, killGame: { tempo: -0.3, push: -0.3, risk: -0.2 } };
/* tactics → dials (0..1). This is where tactics bite. */
/* style families and who beats whom: press beats possession and compact, possession beats compact and direct,
   compact beats direct and counter, direct beats counter and press, counter beats press and possession */
const STYLE_FAMILY = { press: 'press', gegen: 'press', total: 'press', possession: 'possession', tiki: 'possession', flair: 'possession', compact: 'compact', lowblock: 'compact', setp: 'compact', counter: 'counter', cat: 'counter', rope: 'counter', direct: 'direct', route1: 'direct', wings: 'direct' };
const EDGE_BEATS = { press: ['possession', 'compact'], possession: ['compact', 'direct'], compact: ['direct', 'counter'], direct: ['counter', 'press'], counter: ['press', 'possession'] };
/* balance: how each family does on its own (tuned with sims so no style is simply best) */
const STYLE_BASE = { possession: -0.6, press: 0.3, compact: 0.05, direct: 0.55, counter: 0.75 };
const EDGE_NAME = { press: 'Pressing', possession: 'Possession', compact: 'A compact block', direct: 'Direct play', counter: 'Counter-attacking' };
const edgeOf = (t) => (typeof M !== 'undefined' && M && M.tac && M.tac[t] && M.tac[t].edge) || 0;
function dials(tc, min, score) {
  const s = tc.sliders || {};
  const v = (k) => (s[k] == null ? 2 : s[k]) / 4;
  const d = { line: v('line'), press: v('press'), tempo: v('tempo'), width: v('width'), direct: v('passing'), push: v('mentality'), shoot: 0.2 + v('mentality') * 0.5, risk: 0.25 + v('tempo') * 0.3 + v('mentality') * 0.15, aggression: 0.35, counter: 0.3, sweeper: 0.2 + v('line') * 0.55, dribble: 0.3, cross: 0.25, setp: 0, drain: 1, gkLong: 0.3, mind: 0, cpress: 0 };
  const add = (o) => { for (const k in o) d[k] += o[k]; };
  const AP = { attack: { shoot: 0.18, push: 0.32, line: 0.16, risk: 0.12, press: 0.1 }, bus: { line: -0.38, push: -0.4, press: -0.22, counter: 0.5, shoot: -0.06, width: -0.15 }, waste: { tempo: -0.32, aggression: 0.15, risk: -0.18, push: -0.15 }, mind: { aggression: 0.1, mind: 1 }, balanced: {}, siege: {} };
  const ST = { press: { press: 0.26, line: 0.08, drain: 0.25 }, counter: { counter: 0.5, line: -0.12, direct: 0.18 }, possession: { direct: -0.3, risk: -0.08, tempo: -0.08 }, direct: { direct: 0.32, tempo: 0.1 }, compact: { width: -0.3 }, tiki: { direct: -0.45, risk: -0.25, tempo: 0.05, drain: -0.1 }, gegen: { press: 0.45, line: 0.15, drain: 0.45, cpress: 1 }, route1: { direct: 0.55, gkLong: 0.6 }, cat: { line: -0.4, counter: 0.45, press: -0.1 }, wings: { width: 0.36, cross: 0.5 }, total: { push: 0.15, press: 0.1, risk: 0.05, tempo: 0.05 }, flair: { dribble: 0.45, risk: 0.2 }, lowblock: { line: -0.45, press: -0.3, width: -0.15 }, setp: { setp: 1 }, rope: { line: -0.15, counter: 0.25 } };
  add(AP[tc.tactic] || {});
  add(ST[tc.style] || {});
  const TALK = { fire: { aggression: 0.2, press: 0.12, push: 0.06 }, demand: { push: 0.16, shoot: 0.1, tempo: 0.06 }, calm: { aggression: -0.2, risk: -0.1, tempo: -0.06 }, praise: { risk: 0.06, dribble: 0.08 } };
  if (tc.talk) add(TALK[tc.talk] || {});
  const late = (tc.tactic === 'siege' && min > 75) || (tc.style === 'rope' && min > 70);
  if (late) add({ push: 0.45, shoot: 0.22, line: 0.2, press: 0.25, risk: 0.15 });
  /* advanced instructions from the Tactics page */
  for (const k of tc.instr || []) {
    if (k === 'killGame') { const me = tc.side || 0, lead = score ? score[me] - score[1 - me] : 0; if (lead > 0 && min > 70) add(INSTR.killGame); }
    else if (k === 'counterPress') { add(INSTR.counterPress); d.cpress = 1; }
    else if (INSTR[k]) add(INSTR[k]);
  }
  for (const k of ['line', 'press', 'tempo', 'width', 'direct', 'push', 'shoot', 'risk', 'aggression', 'counter', 'sweeper', 'dribble', 'cross', 'gkLong']) d[k] = clamp(d[k], 0, 1);
  d.shotPref = tc.shotPref || 'mixed';
  d.und = tc.und || 0;   /* understanding: how long these four have played together */
  return d;
}

/* Quality gaps show on the pitch: below 70 a point of stat costs 1.6 points of play, above it a point
   buys 1.35 (capped at 99). A 60 side is clearly slower, sloppier and weaker than an 80 side. */
const STAT_AMP = { MID: 70, LOW: 1.3, HIGH: 1.2 };
const amp = (v) => Math.round(v < STAT_AMP.MID ? Math.max(20, STAT_AMP.MID - (STAT_AMP.MID - v) * STAT_AMP.LOW) : Math.min(99, STAT_AMP.MID + (v - STAT_AMP.MID) * STAT_AMP.HIGH));
/* keepers: a softer drop below 70 (a weak keeper is beatable, not a sieve: weak sides were shipping 7 a game) */
const gkAmp = (v) => (v < STAT_AMP.MID ? Math.round(STAT_AMP.MID - (STAT_AMP.MID - v) / STAT_AMP.LOW * 1.1) : v);
function statsOf(p, role) {
  const st = {}; (p.stats || []).forEach(([k, val]) => { st[k] = amp(val); });
  const o = amp(p.ovr || 65);
  const pfx = p.pf && typeof p.pf === 'object' ? { pf: p.pf, psn: p.psn && typeof p.psn === 'object' ? p.psn : undefined } : {};
  if (role === 'GK') return { ...pfx, pace: 52, shoot: 30, pass: st.Composure || o - 8, tech: 42, def: 50, gk: gkAmp(Math.round(((st.Reflex || o) + (st.Positioning || o) + (st.Anticipation || o)) / 3)), fit: 80, tac: st.Anticipation || o };
  const sk = st.Skill || o, sh = st.Shooting || o, sty = String(p.style || '').toLowerCase();
  /* how this player likes to shoot: from his type, then his stats */
  const shotStyle = /finisher|poacher|target|power|striker|bull/.test(sty) ? 'power' : /finesse|curl|playmaker|winger|inside|trick|maestro|magician|creator/.test(sty) ? 'finesse' : sk - sh >= 6 ? 'finesse' : sh - sk >= 6 ? 'power' : 'all-round';
  return { ...pfx, pace: st.Pace || o, shoot: sh, pass: st.Passing || Math.round((sk + (st.Composure || o)) / 2), tech: sk, def: Math.min(99, role === 'DF' ? o + 6 : role === 'MF' ? o - 2 : o - 14), gk: 18, fit: st.Stamina || o, tac: st.Composure || o, shotStyle };
}
/* A player's character, from his stats, his PlayStyles and a fixed roll from his name (no match randomness used):
   calm (keeps his head), ego (shoots before he passes), flair (tries things), work (runs for the team), aggr (goes to ground). 0 to 1. */
function personality(pl, role, st) {
  const h = hashStr(String(pl.name || 'P') + '#pers');
  const r = (k) => ((h >>> (k * 5)) & 31) / 31;
  const c = (v) => clamp(v, 0, 1);
  const f = (k) => (pl.pf && pl.pf[k]) || 0;
  return {
    calm: c(((st.tac - 50) / 45) * 0.7 + r(0) * 0.3 + f('resist') * 0.5),
    ego: c((role === 'FW' ? 0.35 : role === 'MF' ? 0.15 : 0.02) + ((st.shoot - st.pass) / 40) * 0.4 + r(1) * 0.35 + f('shootMore') * 0.5 - f('passBias') * 0.4),
    flair: c(((st.tech - 55) / 40) * 0.7 + r(2) * 0.3 + f('dribbleMore') * 0.5),
    work: c(((st.fit - 50) / 45) * 0.7 + r(3) * 0.3 + f('pressMore') * 0.4),
    aggr: c(r(4) * 0.6 + (role === 'DF' ? 0.25 : role === 'MF' ? 0.12 : 0) + f('aggro') * 0.6 - f('clean') * 0.5),
  };
}
const toHome = (x, y) => ({ hx: 0.055 + ((88 - y) / 66) * 0.6, hy: 0.5 + (x - 50) * 0.0095 });

function teamFrom(t, side) {
  const players = (t.players || []).map((pl, i) => {
    const role = i === 0 ? 'GK' : ROLE[pl.role] || 'MF';
    const h = i === 0 ? { hx: 0.04, hy: 0.5 } : toHome(pl.x, pl.y);
    const st = statsOf(pl, role);
    return { name: pl.name, short: pl.short || pl.name, num: pl.num || [1, 4, 8, 9][i], role, hx: h.hx, hy: h.hy, ...st, pers: personality(pl, role, st), pk: !!pl.pk || undefined, fk: !!pl.fk || undefined, oop: pl.oop || undefined };
  });
  const bench = (t.bench || []).map((pl) => ({ ...pl }));
  return { name: t.name, short: t.short || t.name.slice(0, 3).toUpperCase(), kit: t.kit, gkKit: t.gkKit, players, bench, tc: { sliders: { ...(t.sliders || {}) }, tactic: t.tactic || 'balanced', style: t.style || 'possession', shotPref: 'mixed', side, instr: Array.isArray(t.instr) ? t.instr.filter((k) => INSTR[k]) : [], marks: t.marks && typeof t.marks === 'object' ? { ...t.marks } : {}, und: clamp(Number(t.und) || 0, 0, 1), chant: t.chant ? String(t.chant).slice(0, 80) : null, crowd: clamp(t.crowd == null ? 0.3 : Number(t.crowd) || 0, 0, 1), chantUses: clamp(Math.round(t.chants == null ? 2 : Number(t.chants) || 0), 0, 10), styles: Array.isArray(t.styles) && t.styles.length ? t.styles.filter((k) => ST_NAMES[k]) : null }, form: t.formName || '', manager: t.manager || '' };
}

function aiTeam(a) {
  const R = seeded(hashStr(a.name || 'AI'));
  const lvl = a.level || 70;
  const keys = ['1-1-1', '2-1', '1-2', '0-3-0'];
  const fk = a.formation && BASIC[a.formation] ? a.formation : keys[Math.floor(R() * keys.length)];
  const spots = BASIC[fk];
  const used = new Set();
  const nm = () => { let n = '', k = 0; do { n = FIRST[Math.floor(R() * FIRST.length)] + ' ' + LAST[Math.floor(R() * LAST.length)]; k++; } while (used.has(n.split(' ')[1]) && k < 20); used.add(n.split(' ')[1]); return n; };
  const mk = (role, x, y, i) => {
    const o = Math.round(lvl + (R() * 12 - 6));
    const name = nm();
    const j = () => Math.round(o + (R() * 14 - 7));
    const stats = role === 'GK' ? [['Reflex', j()], ['Positioning', j()], ['Anticipation', j()]] : [['Pace', j() + (role === 'FWD' ? 4 : 0)], ['Skill', j()], ['Shooting', j() + (role === 'FWD' ? 6 : role === 'DEF' ? -8 : 0)], ['Stamina', j()], ['Composure', j()]];
    return { name, short: name.split(' ')[1], num: [1, 4, 8, 9][i], role, x, y, ovr: o, stats };
  };
  const players = [mk('GK', 50, 88, 0), ...spots.map(([r, x, y], i) => mk(r, x, y, i + 1))];
  const bench = [mk('MID', 50, 46, 5), mk('FWD', 50, 22, 6)].map((b, i) => ({ ...b, num: 12 + i }));
  const sl = { mentality: 1 + Math.floor(R() * 3), press: 1 + Math.floor(R() * 3), tempo: 1 + Math.floor(R() * 3), width: 1 + Math.floor(R() * 3), line: 1 + Math.floor(R() * 3), passing: 1 + Math.floor(R() * 3) };
  return { name: a.name, short: a.short, kit: a.kit, gkKit: a.gkKit, players, bench, sliders: { ...sl, ...(a.sliders || {}) }, tactic: a.tactic || pick(['attack', 'balanced', 'bus']), style: a.style || pick(['press', 'counter', 'possession', 'direct', 'compact']), formName: fk, manager: a.manager, und: a.und || 0, chant: a.chant || null, crowd: a.crowd };
}

function demoCfg() {
  return {
    mode: 'match', online: false, kind: 'Quick match',
    home: { name: 'Harbour Athletic', short: 'HAR', kit: { c1: '#1E2738', c2: '#2F4B8A', trim: '#F1E6CF' }, gkKit: { c1: '#3F7A5A', c2: '#2E4A3C', trim: '#F7F5F0' }, sliders: { mentality: 2, press: 2, tempo: 2, width: 2, line: 2, passing: 2 }, tactic: 'balanced', style: 'possession', formName: 'The Diamond',
      players: [{ name: 'Tunde Ade', short: 'Ade', role: 'GK', x: 50, y: 88, ovr: 78, stats: [['Reflex', 82], ['Positioning', 76], ['Anticipation', 74]] }, { name: 'Kofi Mensah', short: 'Mensah', role: 'DEF', x: 50, y: 68, ovr: 72, stats: [['Pace', 68], ['Skill', 66], ['Shooting', 58], ['Stamina', 84], ['Composure', 74]] }, { name: 'Ilan Duarte', short: 'Duarte', role: 'MID', x: 50, y: 46, ovr: 80, stats: [['Pace', 72], ['Skill', 86], ['Shooting', 70], ['Stamina', 76], ['Composure', 84]] }, { name: 'Sami Okafor', short: 'Okafor', role: 'FWD', x: 50, y: 22, ovr: 86, stats: [['Pace', 90], ['Skill', 82], ['Shooting', 91], ['Stamina', 70], ['Composure', 80]] }],
      bench: [{ name: 'Ravi Kahn', short: 'Kahn', role: 'FWD', ovr: 70, stats: [['Pace', 84], ['Skill', 74], ['Shooting', 66], ['Stamina', 70], ['Composure', 58]] }, { name: 'Yusuf Bello', short: 'Bello', role: 'MID', ovr: 61, stats: [['Pace', 70], ['Skill', 60], ['Shooting', 54], ['Stamina', 64], ['Composure', 56]] }],
      stadium: { tier: 3, name: 'Harbour Park', cap: '10,000', deco: ['flags', 'ultras'] } },
    away: { auto: true, name: 'Northside Rovers', short: 'NSR', level: 74, kit: { c1: '#8A2F3B', c2: '#F1E6CF', trim: '#F1E6CF' }, gkKit: { c1: '#C9A24A', c2: '#7A5E22', trim: '#141A26' } },
    approaches: ['attack', 'balanced', 'bus'],
  };
}

