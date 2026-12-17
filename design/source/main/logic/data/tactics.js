const RC = { Common: '#A7B0C2', Rare: '#A9C1E8', Elite: '#E2CB95', Legendary: '#F1E6CF' };
const FORMS = [
  { key: '1-1-1', name: 'The Diamond', about: 'One in each line. No weaknesses, no tricks.', price: 0, fx: [0, 0, 0], spots: [['DEF', 50, 68], ['MID', 50, 46], ['FWD', 50, 22]] },
  { key: '2-1', name: 'The Wall', about: 'Two at the back, one up top. Quick on the break.', price: 0, fx: [-4, 0, 6], spots: [['DEF', 30, 66], ['DEF', 70, 66], ['FWD', 50, 24]] },
  { key: '1-2', name: 'Twin Strikers', about: 'Two forwards. More shots, fewer bodies behind.', price: 0, fx: [6, -1, -5], spots: [['DEF', 50, 66], ['FWD', 32, 24], ['FWD', 68, 24]] },
  { key: '0-3-0', name: 'Midfield Triangle', about: 'Three in midfield. Keep the ball, wear them down.', price: 0, fx: [-2, 7, -2], spots: [['MID', 30, 54], ['MID', 70, 54], ['MID', 50, 34]] },
  { key: '3-0', name: 'Fortress', about: 'Everyone behind the ball. Protect a lead.', price: 0, fx: [-10, -3, 11], spots: [['DEF', 22, 66], ['DEF', 50, 70], ['DEF', 78, 66]] },
  { key: '0-3', name: 'Blitz', about: 'All three forward. For when you need a goal.', price: 0, fx: [10, 0, -10], spots: [['FWD', 22, 26], ['FWD', 50, 20], ['FWD', 78, 26]] },
  { key: 'wing', name: 'Wing Wall', about: 'One holds the middle, two hug the touchlines.', price: 900, fx: [3, 2, 2], spots: [['DEF', 50, 70], ['MID', 16, 42], ['MID', 84, 42]] },
  { key: 'f9', name: 'False Nine', about: 'No striker. Your forward drops deep and drags defenders out.', price: 1200, fx: [2, 6, 0], spots: [['DEF', 50, 68], ['MID', 30, 46], ['MID', 56, 36]] },
  { key: 'sweep', name: 'Sweeper Line', about: 'A last man behind a stopper, one runner up top.', price: 800, fx: [-3, -1, 8], spots: [['DEF', 50, 78], ['DEF', 30, 62], ['FWD', 70, 28]] },
  { key: 'ovl', name: 'Left Overload', about: 'Crowd the left side and break through it.', price: 1000, fx: [5, 3, -3], spots: [['DEF', 56, 66], ['MID', 20, 48], ['FWD', 30, 24]] },
  { key: 'ovr', name: 'Right Overload', about: 'Crowd the right side and break through it.', price: 1000, fx: [5, 3, -3], spots: [['DEF', 44, 66], ['MID', 80, 48], ['FWD', 70, 24]] },
  { key: 'hook', name: 'The Hook', about: 'Zig-zag passing lanes for quick one-twos.', price: 1500, fx: [4, 5, -2], spots: [['DEF', 30, 64], ['MID', 70, 46], ['FWD', 32, 24]] },
  { key: 'pyr', name: 'Pyramid', about: 'A playmaker feeds two strikers.', price: 1400, fx: [7, 3, -6], spots: [['MID', 50, 56], ['FWD', 28, 26], ['FWD', 72, 26]] },
  { key: 'high', name: 'High Line', about: 'Everyone pushed up. Offside trap, big risk.', price: 1800, fx: [8, 4, -9], spots: [['DEF', 50, 52], ['MID', 28, 34], ['FWD', 70, 20]] },
  { key: 'wedge', name: 'The Wedge', about: 'Two deep midfielders shield a lone striker.', price: 1100, fx: [-1, 4, 4], spots: [['MID', 30, 58], ['MID', 70, 58], ['FWD', 50, 22]] },
];
const APPROACHES = [
  { key: 'attack', name: 'All-out attack', about: 'Beats balanced. Overloads a side that sits in the middle.', price: 0, fx: [8, 0, -6] },
  { key: 'balanced', name: 'Balanced', about: 'Beats park the bus. Patient passing picks the lock.', price: 0, fx: [0, 2, 0] },
  { key: 'bus', name: 'Park the bus', about: 'Beats all-out attack. Soak it up, kill them on the counter.', price: 0, fx: [-8, -2, 9] },
  { key: 'waste', name: 'Run the clock', about: 'Protect a lead: slow every restart. Risk of yellow cards.', price: 700, fx: [-4, 3, 5] },
  { key: 'siege', name: 'Late siege', about: 'Calm for 80 minutes, then everyone attacks.', price: 1100, fx: [5, 0, -2] },
  { key: 'mind', name: 'Mind games', about: 'Wind them up. Lowers rival composure all match.', price: 1600, fx: [2, 2, 2] },
];
const STYLES = [
  { key: 'press', name: 'High press', about: 'Win it back high.', price: 0, fx: [2, 3, -1], fxText: 'Control +3 · tires players faster', drain: 10 },
  { key: 'counter', name: 'Counter-attack', about: 'Let them have it, then break.', price: 0, fx: [1, -3, 2], fxText: 'Counter +5', drain: 0 },
  { key: 'possession', name: 'Possession', about: 'Keep the ball and save your legs.', price: 0, fx: [-1, 5, 0], fxText: 'Control +5 · saves energy', drain: -6 },
  { key: 'direct', name: 'Direct', about: 'Get it forward quickly.', price: 0, fx: [3, -3, 0], fxText: 'Attack +3', drain: 0 },
  { key: 'compact', name: 'Compact', about: 'Stay narrow and tight.', price: 0, fx: [-1, 0, 3], fxText: 'Defence +3', drain: -2 },
  { key: 'tiki', name: 'Tiki-taka', about: 'Short passes and endless triangles.', price: 1500, fx: [1, 9, 0], fxText: 'Control +9 · slower tempo', drain: -4 },
  { key: 'gegen', name: 'Gegenpress', about: 'Lose it, win it back in five seconds.', price: 2000, fx: [5, 4, 1], fxText: 'Attack +5 · heavy energy use', drain: 18 },
  { key: 'route1', name: 'Route One', about: 'Keeper to striker. Skip midfield.', price: 600, fx: [4, -6, 0], fxText: 'Attack +4 · Control −6', drain: -4 },
  { key: 'cat', name: 'Catenaccio', about: 'Lock the door, then break once.', price: 1800, fx: [-4, -1, 10], fxText: 'Defence +10', drain: -2 },
  { key: 'wings', name: 'Wing Play', about: 'Get wide and whip crosses in.', price: 900, fx: [4, 1, -1], fxText: 'Attack +4 · needs width', drain: 4 },
  { key: 'total', name: 'Total Football', about: 'Anyone plays anywhere. Needs high chemistry.', price: 3000, fx: [6, 6, 3], fxText: 'All round +5 · chemistry 75+', drain: 8 },
  { key: 'flair', name: 'Street Flair', about: 'Skills, nutmegs and risks.', price: 1200, fx: [6, -2, -3], fxText: 'Dribbles +6 · more turnovers', drain: 4 },
  { key: 'lowblock', name: 'Low Block', about: 'Two banks deep, wait for a mistake.', price: 800, fx: [-3, -2, 8], fxText: 'Defence +8', drain: -6 },
  { key: 'setp', name: 'Set-piece Kings', about: 'Win corners and free kicks, score from them.', price: 1000, fx: [3, 0, 1], fxText: 'Set pieces +12', drain: 0 },
  { key: 'rope', name: 'Rope-a-dope', about: 'Invite pressure late, then strike.', price: 1400, fx: [2, -1, 5], fxText: 'Late goals +8', drain: -2 },
];
const SLIDERS = [
  ['mentality', 'Mentality', ['Very defensive', 'Defensive', 'Balanced', 'Attacking', 'Very attacking'], 'More attacking means more shots and more gaps behind.'],
  ['press', 'Pressing', ['Stand off', 'Light', 'Medium', 'High', 'Relentless'], 'Harder pressing wins the ball back but tires legs.'],
  ['tempo', 'Tempo', ['Patient', 'Steady', 'Normal', 'Quick', 'Lightning'], 'Faster play creates chances and gives the ball away more.'],
  ['width', 'Width', ['Very narrow', 'Narrow', 'Normal', 'Wide', 'Very wide'], 'Wide stretches them; narrow keeps you compact.'],
  ['line', 'Defensive line', ['Very deep', 'Deep', 'Normal', 'High', 'Very high'], 'A high line squeezes space but fears pace in behind.'],
  ['passing', 'Passing', ['Very short', 'Short', 'Mixed', 'Direct', 'Long balls'], 'Short keeps the ball; direct gets it forward fast.'],
];
const INSTRUCTIONS = [
  ['shootSight', 'Shoot on sight', 'Shoot from further out.', 'att'],
  ['workBox', 'Work it into the box', 'Only shoot from good spots.', 'att'],
  ['dribbleMore', 'Run at them', 'Take players on more.', 'att'],
  ['stayWide', 'Stay wide', 'Hug the touchline and cross.', 'att'],
  ['narrow', 'Play through the middle', 'Keep it tight and central.', 'att'],
  ['crossEarly', 'Cross early', 'Get the ball into the box fast.', 'att'],
  ['playOut', 'Play out from the back', 'Keeper rolls it short.', 'build'],
  ['goLong', 'Keeper goes long', 'Skip the midfield from goal kicks.', 'build'],
  ['killGame', 'Kill the game when ahead', 'After 70 minutes with a lead, slow it all down.', 'build'],
  ['counterPress', 'Counter-press', 'Win it back the moment you lose it.', 'def'],
  ['offsideTrap', 'Offside trap', 'Step up together. Risky against pace.', 'def'],
  ['dropDeep', 'Drop deep', 'Sit back and keep the space small.', 'def'],
  ['getStuckIn', 'Get stuck in', 'Harder tackles, more cards.', 'def'],
  ['stayOnFeet', 'Stay on your feet', 'Fewer fouls, softer tackles.', 'def'],
  ['sweeperKeeper', 'Sweeper keeper', 'Keeper rushes out to clear balls in behind.', 'def'],
];
const INSTR_CLASH = [['shootSight', 'workBox'], ['stayWide', 'narrow'], ['playOut', 'goLong'], ['offsideTrap', 'dropDeep'], ['getStuckIn', 'stayOnFeet']];
const INSTR_LIMIT = [2, 3, 5, 8];
const BASE_SLIDERS = { mentality: 2, press: 2, tempo: 2, width: 2, line: 2, passing: 2 };
const BASE_PLAN = { formation: '1-1-1', tactic: 'balanced', style: 'possession', sliders: BASE_SLIDERS, pos: {}, instr: [], ptitle: '' };
const clamp = (v) => Math.max(6, Math.min(96, Math.round(v)));
const roleAt = (y) => (y >= 62 ? 'DEF' : y >= 38 ? 'MID' : 'FWD');
