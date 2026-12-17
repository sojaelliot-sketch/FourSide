// Last touches: PlayStyles, behaviours, chemistry, captaincy and the 1,000-player roster.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { playstyles: PS, players: P, club: C, match: M } = require('../src');
const ROSTER = require('../src/data/roster.json').players;
const NAMES = require('../src/data/names.json');

test('PlayStyles: our own names, every one does something, Plus is stronger', () => {
  assert.ok(PS.PLAYSTYLES.length >= 30);
  assert.equal(new Set(PS.PLAYSTYLES.map((s) => s.key)).size, PS.PLAYSTYLES.length);
  assert.equal(new Set(PS.PLAYSTYLES.map((s) => s.name)).size, PS.PLAYSTYLES.length);
  for (const s of PS.PLAYSTYLES) assert.ok(Object.keys(s.fx).length, s.key);
  assert.ok(PS.effects({ playstyles: ['curler+'] }).finesse > PS.effects({ playstyles: ['curler'] }).finesse);
  assert.equal(PS.shotStyle({ playstyles: ['curler'] }), 'finesse');
  assert.equal(PS.shotStyle({ playstyles: ['rocket'] }), 'power');
  const d = PS.describe({ playstyles: ['keypass+'], traits: ['leader'] });
  assert.equal(d.playstyles[0].name, 'Key Passer+');
  assert.equal(d.traits[0].name, 'Leader');
  assert.ok(PS.injuryMult({ traits: ['ironman'] }) < 1 && PS.injuryMult({ traits: ['fragile'] }) > 1);
  assert.equal(PS.chemGain({ traits: ['loyal'] }), 2);
});

test('chemistry: countries, position fit and behaviours; captaincy from composure and Leader', () => {
  const mk = (id, country, pos, traits = [], extra = {}) => ({ id, country, pos, traits, role: pos === 'GK' ? 'goalkeeper' : 'outfield', stats: { composure: 70 }, ...extra });
  const same = [mk('g', 'NG', 'GK'), mk('a', 'NG', 'DEF'), mk('b', 'NG', 'MID'), mk('c', 'NG', 'FWD')];
  const mixed = [mk('g', 'NG', 'GK'), mk('a', 'JP', 'FWD'), mk('b', 'BR', 'DEF'), mk('c', 'SE', 'DEF')];
  const lineup = { gk: 'g', outfield: ['a', 'b', 'c'], captain: 'a' };
  const slots = ['DEF', 'MID', 'FWD'];
  const hi = PS.chemistry(lineup, same, slots).value, lo = PS.chemistry(lineup, mixed, slots).value;
  assert.ok(hi > lo + 30, `${hi} vs ${lo}`);
  assert.ok(PS.chemMult(hi) > 1 && PS.chemMult(lo) < 1);
  // a Big Ego hurts unless he has the armband
  const ego = same.map((p) => (p.id === 'b' ? { ...p, traits: ['ego'] } : p));
  assert.ok(PS.chemistry(lineup, ego, slots).value < hi);
  assert.equal(PS.chemistry({ ...lineup, captain: 'b' }, ego, slots).value, hi);
  // the captain
  assert.ok(PS.leadership({ stats: { composure: 90 }, traits: ['leader'] }) > PS.leadership({ stats: { composure: 90 } }));
  assert.ok(PS.leadership({ stats: { composure: 90 }, traits: ['hothead'] }) < PS.leadership({ stats: { composure: 90 } }));
  const r = C.teamRating(lineup, same.map((p) => ({ ...p, rarity: 'Rare', stats: { pace: 70, skill: 70, shooting: 70, stamina: 70, composure: 70 }, level: 1 })), Date.now(), slots);
  assert.ok(r.strength > 0 && r.captain && r.captain.id === 'a');
});

test('the roster: 1,000 unique made-up players, 46 countries, 370 with PlayStyles, and the file is what the tool makes', () => {
  assert.equal(ROSTER.length, 1000);
  assert.equal(new Set(ROSTER.map((p) => p.name.toLowerCase())).size, 1000, 'no name twice');
  assert.equal(new Set(ROSTER.map((p) => p.rosterId)).size, 1000);
  assert.ok(new Set(ROSTER.map((p) => p.country)).size >= 40);
  for (const p of ROSTER) assert.ok(NAMES.countries[p.country], p.country);
  assert.equal(ROSTER.filter((p) => p.playstyles.length).length, 370);
  const ovr = (r) => ROSTER.filter((p) => p.rarity === r).map((p) => P.ovr({ ...p, level: 1 }));
  assert.ok(Math.max(...ovr('Common')) < Math.min(...ovr('Legendary')));
  assert.ok(Math.max(...ovr('Legendary')) <= 99);
  for (const p of ROSTER) for (const k of p.playstyles) {
    const s = PS.BY_KEY.get(PS.baseKey(k));
    assert.ok(s, k);
    assert.equal(!!s.gk, p.role === 'goalkeeper', `${p.name}: ${k}`);
  }
  for (const p of ROSTER) for (const k of p.traits) assert.ok(PS.TRAIT.get(k), k);
  execFileSync(process.execPath, [path.resolve(__dirname, '../tools/make-roster.js'), '--check'], { stdio: 'pipe' });
});

test('a team for the engine carries PlayStyles, chemistry and the captain', () => {
  const roster = ROSTER.filter((p) => p.rarity === 'Elite');
  const gk = { ...roster.find((p) => p.role === 'goalkeeper'), id: 'g', level: 1, condition: 100, morale: 70 };
  const out = roster.filter((p) => p.role === 'outfield').slice(0, 3).map((p, i) => ({ ...p, id: 'o' + i, level: 1, condition: 100, morale: 70 }));
  const players = [gk, ...out];
  const squad = { lineup: { gk: 'g', outfield: out.map((p) => p.id), bench: [], captain: 'o0' }, plans: { A: { formation: '1-1-1', approach: 'balanced', style: 'press', sliders: {} } }, activePlan: 'A' };
  const r = M.teamCfg({ club: { name: 'Test FC', owned: {} }, squad, players });
  assert.ok(r.ok, r.reason);
  assert.equal(typeof r.team.chem, 'number');
  assert.ok(r.team.players.some((p) => p.pf && Object.keys(p.pf).length));
  assert.equal(r.team.players.find((p) => p.captain).id, 'o0');
});

test('understanding: the same four together build it, breaking them up lets it fade, and it lifts chemistry', () => {
  const PS = require('../src/rules/playstyles');
  const four = ['a', 'b', 'c', 'd'];
  let bonds = {};
  assert.equal(PS.understanding(four, bonds), 0);
  for (let i = 0; i < 8; i++) bonds = PS.bondsAfter(bonds, four);
  const half = PS.understanding(four, bonds);
  for (let i = 0; i < 10; i++) bonds = PS.bondsAfter(bonds, four);
  assert.ok(half > 40 && half < 70, 'about half after 8 games: ' + half);
  assert.equal(PS.understanding(four, bonds), 100);
  const swapped = ['a', 'b', 'c', 'e'];
  const before = bonds['a|d'];
  for (let i = 0; i < 12; i++) { bonds = PS.bondsAfter(bonds, swapped); if (i === 1) assert.ok(PS.understanding(swapped, bonds) < PS.understanding(four, bonds), 'the newcomer is still learning'); }
  assert.ok(bonds['a|d'] < before && PS.understanding(four, bonds) < 100, 'd drifted from the others');
  const players = four.map((id) => ({ id, pos: 'MID', chemistry: 0 }));
  const lineup = { gk: 'a', outfield: ['b', 'c', 'd'] };
  assert.ok(PS.chemistry(lineup, players, [], Date.now(), bonds).value > PS.chemistry(lineup, players, [], Date.now(), {}).value);
});
