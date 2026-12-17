// Copies the game data out of the design prototype into src/data/*.json, so the
// server and the pages read one source of truth.
//   node tools/extract-from-design.js          write the files
//   node tools/extract-from-design.js --check  fail if they are out of date
// Only plain data is copied (prices, plans, items). Colours and page text stay in the design.
const fs = require('fs');
const path = require('path');

const LOGIC = path.join(__dirname, '../../../design/source/main/logic');
const OUT = path.join(__dirname, '../src/data');
const files = ['players-sample', 'tactics', 'stadium-tiers', 'squads-styles-daily', 'plans-and-prices', 'stadium-and-kits']
  .map((f) => fs.readFileSync(path.join(LOGIC, 'data', f + '.js'), 'utf8')).join('\n');
const v = new Function(files + '\nreturn { FORMS, APPROACHES, STYLES, SLIDERS, BASE_SLIDERS, INSTRUCTIONS, INSTR_CLASH, INSTR_LIMIT, TIERS, CAPS, DECOS, PITCHES, BALLS, CELEBS, PLAN_NAMES, PLANS, PLAN_ROWS, STUDY_LIMIT, COIN_PACKS, SHOP_ITEMS, SQUAD_NAMES };')();

// the spin wheel lives inside a component: read its array literal
const spinSrc = fs.readFileSync(path.join(LOGIC, 'component/01-club-overview-spin-missions.js'), 'utf8');
const SPIN = new Function('return ' + spinSrc.match(/const SPIN = (\[[\s\S]*?\n\s*\]);/)[1])();

const num = (s) => Number(String(s).replace(/[^0-9.]/g, ''));
const strip = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

const out = {
  'tactics.json': {
    formations: v.FORMS.map((f) => strip(f, [])),
    approaches: v.APPROACHES,
    styles: v.STYLES,
    sliders: v.SLIDERS,
    baseSliders: v.BASE_SLIDERS,
    instructions: v.INSTRUCTIONS.map(([key, name, about, group]) => ({ key, name, about, group })),
    instructionClash: v.INSTR_CLASH,
    instructionsPerPlan: v.INSTR_LIMIT,
  },
  'stadium.json': {
    tiers: v.TIERS.map((t, i) => ({ ...t, capacity: num(v.CAPS[i]) })),
    decorations: v.DECOS.map(([key, name, about, price]) => ({ key, name, about, price })),
    pitchPatterns: v.PITCHES.map(([key, name, price]) => ({ key, name, price })),
  },
  'plans.json': {
    plans: v.PLANS.map((p) => ({ tier: p.k, name: p.name, monthNaira: num(p.price), yearNaira: num(p.year.split('(')[0]) || 0, tag: p.tag, mostPicked: !!p.best })),
    table: v.PLAN_ROWS.map(([perk, ...byTier]) => ({ perk, byTier })),
    studyPerDay: v.STUDY_LIMIT.map((n) => (n === Infinity ? null : n)),
  },
  'shop.json': {
    items: v.SHOP_ITEMS,
    balls: v.BALLS.map((b) => strip(b, ['c'])),
    celebrations: v.CELEBS,
    coinPacks: v.COIN_PACKS.map(([mw, tag, naira]) => ({ mw: num(mw), naira: num(naira), tag: tag || null })),
  },
  'daily.json': {
    spin: SPIN.map((z) => ({ label: z.label, weight: z.w, coins: z.coins || 0, jackpot: !!z.jackpot })),
  },
  'squads.json': { names: v.SQUAD_NAMES },
};

const check = process.argv.includes('--check');
let stale = [];
fs.mkdirSync(OUT, { recursive: true });
for (const [name, data] of Object.entries(out)) {
  const text = JSON.stringify(data, null, 2) + '\n';
  const file = path.join(OUT, name);
  if (check) { if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) stale.push(name); }
  else fs.writeFileSync(file, text);
}
if (check && stale.length) { console.error('game-core data is out of date with the design: ' + stale.join(', ') + '\nRun: node packages/game-core/tools/extract-from-design.js'); process.exit(1); }
console.log(check ? 'game-core data matches the design' : 'wrote ' + Object.keys(out).length + ' data files to src/data');
