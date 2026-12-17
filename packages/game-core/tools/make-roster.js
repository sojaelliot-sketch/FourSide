#!/usr/bin/env node
// Makes the hand-made roster: 1,000 made-up players, each one unique, written to src/data/roster.json.
// Seeded, so running it again gives exactly the same players (change SEED for a different roster).
//
//   node packages/game-core/tools/make-roster.js           write the file
//   node packages/game-core/tools/make-roster.js --check   fail if the file is not what this script makes
//
// Mix (Dogara: ~1,000 players, many countries, varied traits and ratings, ~370 with PlayStyles):
//   rarity   Legendary 40, Elite 140, Rare 300, Common 520; keepers 140 of them
//   PlayStyles: all Legendary and Elite players, 130 Rare and 60 Common = 370 holders
//   behaviours: about three in four players have one, some have two
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const NAMES = require('../src/data/names.json');
const B = require('../src/rules/bot');
const PS = require('../src/rules/playstyles');

const SEED = 20261215;
const OUT = path.resolve(__dirname, '../src/data/roster.json');
const MIX = { Legendary: { n: 40, gk: 5, ps: 40 }, Elite: { n: 140, gk: 20, ps: 140 }, Rare: { n: 300, gk: 40, ps: 130 }, Common: { n: 520, gk: 75, ps: 60 } };

// Real footballers' names the random combinations could make. Never used.
const BLOCK = new Set([
  'Joao Pereira', 'Luis Hernandez', 'Marko Babic', 'Nemanja Nikolic', 'Jakub Kaminski', 'Viktor Johansson', 'Rasmus Kristensen',
  'Sander Berg', 'Eoin Doyle', 'Hamza Mathlouthi', 'Drissa Diarra', 'Mamadou Sarr', 'Kwabena Owusu', 'Ahmed Musa', 'Andre Ayew',
  'Kevin Omondi', 'Jordan Morris', 'Ivan Rakitic', 'Lucas Ribeiro', 'Rafael Leao', 'Diego Lopes', 'Ruben Dias', 'Hugo Ekitike',
  'Daniel Munoz', 'Carlos Valencia', 'Juan Valencia', 'Lukas Hradecky', 'Leon Bailey', 'Emre Can', 'Ryan Mendes', 'Theo Bernard',
  'Kevin Mbabu', 'Mohamed Ali', 'Nicolas Gomez', 'Ivan Navarro', 'Tom Holmes', 'Owen Wright', 'Ben Turner', 'Moussa Sarr',
]);

function seeded(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rng = seeded(SEED);
const int = (a, b) => a + Math.floor(rng() * (b - a + 1));
const pick = (xs) => xs[Math.floor(rng() * xs.length)];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function weighted(w) { const t = Object.values(w).reduce((a, b) => a + b, 0); let r = rng() * t; for (const [k, v] of Object.entries(w)) { r -= v; if (r < 0) return k; } return Object.keys(w)[0]; }
function shuffle(xs) { for (let i = xs.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [xs[i], xs[j]] = [xs[j], xs[i]]; } return xs; }
const normal = () => (rng() + rng() + rng() - 1.5) / 1.5; // about -1..1, bunched in the middle

// Player types: how his stats lean, which line he plays, which PlayStyles suit him.
const TYPES = {
  stopper: { pos: 'DEF', lean: { stamina: 6, composure: 4, shooting: -10, skill: -4 }, ps: { shadow: 3, brick: 3, slider: 2, enforcer: 3, tower: 3, reader: 2, engine: 1 } },
  ballplayer: { pos: 'DEF', lean: { composure: 7, skill: 3, stamina: 2, shooting: -9 }, ps: { reader: 3, switch: 3, laser: 2, shadow: 2, silk: 1, brick: 1 } },
  fullback: { pos: 'DEF', lean: { pace: 6, stamina: 5, shooting: -7, composure: -1 }, ps: { whip: 3, burst: 2, engine: 3, shadow: 2, quickfeet: 2, presser: 2 } },
  anchor: { pos: 'MID', lean: { stamina: 6, composure: 5, pace: -4, shooting: -5 }, ps: { reader: 3, enforcer: 2, laser: 3, onetwo: 2, presser: 2, engine: 2 } },
  playmaker: { pos: 'MID', lean: { skill: 7, composure: 5, pace: -3, stamina: -3 }, ps: { keypass: 4, laser: 3, onetwo: 3, silk: 3, switch: 2, outside: 2, deadball: 2, ranger: 1 } },
  boxtobox: { pos: 'MID', lean: { stamina: 7, pace: 2, shooting: 1, composure: -2 }, ps: { engine: 4, presser: 3, ranger: 2, rocket: 2, onetwo: 2, enforcer: 1 } },
  winger: { pos: 'MID', lean: { pace: 8, skill: 5, stamina: -3, composure: -4 }, ps: { burst: 4, quickfeet: 3, showboat: 3, whip: 3, curler: 2, escape: 2, outside: 1 } },
  poacher: { pos: 'FWD', lean: { shooting: 8, composure: 4, stamina: -6, skill: -2 }, ps: { dinker: 4, volley: 3, header: 2, quickfeet: 2, rocket: 1, curler: 1 } },
  target: { pos: 'FWD', lean: { shooting: 6, stamina: 4, pace: -6, composure: 2 }, ps: { header: 4, tower: 2, rocket: 3, enforcer: 2, volley: 2 } },
  speedster: { pos: 'FWD', lean: { pace: 9, shooting: 4, composure: -5, stamina: -3 }, ps: { burst: 4, quickfeet: 3, dinker: 2, escape: 2, rocket: 2 } },
  creator: { pos: 'FWD', lean: { skill: 7, shooting: 4, stamina: -6, pace: 0 }, ps: { curler: 4, showboat: 3, silk: 3, keypass: 2, deadball: 3, ranger: 2, outside: 2 } },
  keeper: { pos: 'GK', lean: {}, ps: { cat: 4, longarms: 3, claimer: 3, sweeper: 2, launcher: 2, spotstop: 2 } },
};
const OUT_TYPES = { stopper: 6, ballplayer: 4, fullback: 4, anchor: 4, playmaker: 5, boxtobox: 4, winger: 5, poacher: 5, target: 3, speedster: 4, creator: 4 };
const TRAIT_W = { leader: 6, hothead: 8, icecold: 7, clutch: 7, workhorse: 9, walker: 5, selfish: 6, teamplayer: 9, entertainer: 7, ironman: 6, fragile: 5, loyal: 7, ego: 3 };
const CLASH = [['workhorse', 'walker'], ['selfish', 'teamplayer'], ['ironman', 'fragile'], ['icecold', 'hothead'], ['ego', 'teamplayer'], ['ego', 'loyal']];

const used = new Set();
function nameFor(country) {
  const c = NAMES.countries[country];
  for (let i = 0; i < 200; i++) {
    const first = pick(c.first), last = pick(c.last), n = `${first} ${last}`;
    if (!used.has(n.toLowerCase()) && !BLOCK.has(n)) { used.add(n.toLowerCase()); return { name: n, short: last }; }
  }
  return null; // this country has run out: the caller picks another
}

function statsFor(rarity, type) {
  const r = B.RARITY[rarity];
  const lo = r.statMin, hi = r.statMax;
  // Legendary sits lower in its band so the best are rare: OVR adds a rarity bonus and stops at 99
  const centre = rarity === 'Legendary' ? lo - 4 + (hi - lo) * clamp(0.3 + normal() * 0.35, 0, 0.9) : lo + (hi - lo) * clamp(0.5 + normal() * 0.42, 0.05, 0.95);
  const keys = type === 'keeper' ? ['reflex', 'positioning', 'anticipation', 'strength', 'composure'] : ['pace', 'skill', 'shooting', 'stamina', 'composure'];
  const s = {};
  for (const k of keys) s[k] = Math.round(clamp(centre + (TYPES[type].lean[k] || 0) + normal() * 5, Math.max(30, lo - (rarity === 'Legendary' ? 10 : 8)), hi));
  return s;
}

function playstylesFor(rarity, type) {
  const pool = { ...TYPES[type].ps };
  const n = rarity === 'Legendary' ? int(2, 4) : rarity === 'Elite' ? int(1, 3) : rarity === 'Rare' ? int(1, 2) : 1;
  const plusChance = { Legendary: 0.6, Elite: 0.3, Rare: 0.06, Common: 0 }[rarity];
  const out = [];
  for (let i = 0; i < n && Object.keys(pool).length; i++) {
    const k = weighted(pool); delete pool[k];
    out.push(rng() < plusChance ? k + '+' : k);
  }
  if (rarity === 'Legendary' && !out.some(PS.isPlus)) out[0] += '+';   // every Legendary has at least one Plus
  return out;
}

function traitsFor(rarity, captainish) {
  const roll = rng();
  const n = roll < 0.24 ? 0 : roll < 0.84 ? 1 : 2;
  const w = { ...TRAIT_W };
  if (rarity === 'Common') delete w.ego;                         // only stars have a big ego
  if (captainish) w.leader *= 3;
  const out = [];
  for (let i = 0; i < n; i++) {
    const k = weighted(w); delete w[k];
    if (out.some((x) => CLASH.some(([a, b]) => (a === x && b === k) || (b === x && a === k)))) continue;
    out.push(k);
  }
  return out;
}

function make() {
  const players = [];
  const countries = Object.keys(NAMES.weights);
  let n = 0;
  for (const [rarity, m] of Object.entries(MIX)) {
    // who gets PlayStyles: a shuffled list so it isn't just the first ones made
    const holders = shuffle([...Array(m.n).keys()]).slice(0, m.ps);
    const has = new Set(holders);
    for (let i = 0; i < m.n; i++) {
      const type = i < m.gk ? 'keeper' : weighted(OUT_TYPES);
      let country = weighted(NAMES.weights), nm = nameFor(country);
      while (!nm) { country = pick(countries); nm = nameFor(country); }
      const age = clamp(Math.round(25 + normal() * 7 + (rarity === 'Legendary' ? 3 : 0)), 17, 37);
      const stats = statsFor(rarity, type);
      const potential = age <= 21 ? weighted({ Medium: 2, High: 4, Star: rarity === 'Common' ? 1 : 3 }) : age >= 31 ? 'Low' : weighted(B.PLAYER.POTENTIAL_WEIGHTS[rarity]);
      const p = {
        rosterId: 'R' + String(++n).padStart(4, '0'),
        name: nm.name, short: nm.short, country, role: type === 'keeper' ? 'goalkeeper' : 'outfield', pos: TYPES[type].pos, type,
        rarity, potential, age, foot: rng() < 0.23 ? 'Left' : 'Right', stats,
        playstyles: has.has(i) ? playstylesFor(rarity, type) : [],
        traits: traitsFor(rarity, (stats.composure || 0) >= B.RARITY[rarity].statMin + 10 && age >= 26),
      };
      // passing (added in phase 10): worked out from his game after the dice above, so the rest of the roster is unchanged
      if (p.role !== 'goalkeeper') { const v = require('../src/rules/players').passingFor(p), st = {}; for (const [k, x] of Object.entries(p.stats)) { st[k] = x; if (k === 'shooting') st.passing = v; } p.stats = st; }
      players.push(p);
    }
  }
  return players;
}

const roster = make();
const body = JSON.stringify({ note: 'The hand-made Fourside roster: made-up players, each one unique. Made by tools/make-roster.js (seeded); do not edit by hand.', seed: SEED, players: roster }, null, 0).replace(/\},\{"rosterId"/g, '},\n{"rosterId"') + '\n';
if (process.argv.includes('--check')) {
  const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  if (now !== body) { console.error('roster.json is not what tools/make-roster.js makes. Run: node packages/game-core/tools/make-roster.js'); process.exit(1); }
  console.log('roster.json is up to date');
} else {
  fs.writeFileSync(OUT, body);
  const by = (f) => roster.reduce((o, p) => { const k = f(p); o[k] = (o[k] || 0) + 1; return o; }, {});
  console.log(`wrote ${roster.length} players to ${path.relative(process.cwd(), OUT)}`);
  console.log('rarity', by((p) => p.rarity));
  console.log('position', by((p) => p.pos));
  console.log('countries', Object.keys(by((p) => p.country)).length, by((p) => p.country));
  console.log('with PlayStyles', roster.filter((p) => p.playstyles.length).length, 'Plus', roster.filter((p) => p.playstyles.some(PS.isPlus)).length);
  console.log('with behaviours', roster.filter((p) => p.traits.length).length, by((p) => p.traits.join('+') || 'none'));
}
