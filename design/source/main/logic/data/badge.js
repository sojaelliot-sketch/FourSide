const B_SHAPES = [
  ['shield', 'Shield', 'M50 4 L94 16 V56 C94 84 74 104 50 116 C26 104 6 84 6 56 V16 Z'],
  ['heater', 'Classic', 'M8 8 H92 V50 C92 82 72 104 50 116 C28 104 8 82 8 50 Z'],
  ['crest', 'Crest', 'M8 30 C8 14 28 6 50 6 C72 6 92 14 92 30 V60 C92 88 72 106 50 116 C28 106 8 88 8 60 Z'],
  ['round', 'Round', 'M50 14 A46 46 0 1 1 49.99 14 Z'],
  ['diamond', 'Diamond', 'M50 6 L95 60 L50 114 L5 60 Z'],
  ['hexagon', 'Hexagon', 'M50 6 L94 31 V89 L50 114 L6 89 V31 Z'],
  ['square', 'Square', 'M18 10 H82 Q90 10 90 18 V102 Q90 110 82 110 H18 Q10 110 10 102 V18 Q10 10 18 10 Z'],
  ['star', 'Star', star(50, 62, 52, 26)],
];
const B_PATTERNS = [
  ['plain', 'Plain', ''], ['stripes', 'Stripes', bands(true, 12, 24)], ['pinstripes', 'Pinstripes', bands(true, 2.5, 10)], ['hoops', 'Hoops', bands(false, 12, 24)],
  ['halves', 'Halves', 'M50 0 H100 V120 H50 Z'], ['sash', 'Sash', 'M0 0 H26 L100 94 V120 H74 L0 26 Z'],
  ['chevrons', 'Chevrons', 'M0 22 L50 46 L100 22 V36 L50 60 L0 36 Z M0 62 L50 86 L100 62 V76 L50 100 L0 76 Z'],
  ['check', 'Check', checkD()], ['quarters', 'Quarters', 'M50 0 H100 V60 H50 Z M0 60 H50 V120 H0 Z'],
];
const B_EMBLEMS = [
  ['none', 'None', '', 'M8 32 L32 8'],
  ['ball', 'Ball', 'M20 13 L26.7 17.8 L24.1 25.7 L15.9 25.7 L13.3 17.8 Z', 'M20 4 A16 16 0 1 1 19.99 4 Z M20 13 V4 M26.7 17.8 L35 15 M24.1 25.7 L29 33 M15.9 25.7 L11 33 M13.3 17.8 L5 15'],
  ['star', 'Star', star(20, 21, 18, 7.5), ''],
  ['crown', 'Crown', '', 'M6 30 L4 12 L13 20 L20 8 L27 20 L36 12 L34 30 Z M6 35 H34'],
  ['anchor', 'Anchor', '', 'M20 4 A3.5 3.5 0 1 1 19.99 4 M20 11 V35 M12 16 H28 M5 24 C5 32 13 36 20 36 C27 36 35 32 35 24 M2 27 L5 22 L8 27 M32 27 L35 22 L38 27'],
  ['bolt', 'Bolt', 'M24 2 L8 22 H19 L15 38 L32 15 H21 Z', ''],
  ['wave', 'Wave', '', 'M2 14 C8 8 14 8 20 14 C26 20 32 20 38 14 M2 24 C8 18 14 18 20 24 C26 30 32 30 38 24 M2 34 C8 28 14 28 20 34 C26 40 32 40 38 34'],
  ['castle', 'Castle', '', 'M8 37 V14 H12 V8 H16 V14 H18 V8 H22 V14 H24 V8 H28 V14 H32 V37 Z M17 37 V29 A3 3 0 0 1 23 29 V37'],
  ['tree', 'Tree', 'M20 3 L33 21 H26 L35 32 H5 L14 21 H7 Z M18 32 H22 V39 H18 Z', ''],
  ['flame', 'Flame', 'M20 3 C27 12 33 18 33 26 A13 13 0 0 1 7 26 C7 20 11 15 14 11 C16 18 18 20 21 20 C23 15 23 9 20 3 Z', ''],
];
const B_COLOURS = [['#1E2738', 'Navy'], ['#0F1522', 'Midnight'], ['#2F4B8A', 'Royal'], ['#7FA7CF', 'Sky'], ['#2F6F73', 'Teal'], ['#2E4A3C', 'Forest'], ['#3F7A5A', 'Emerald'], ['#6E2C3A', 'Claret'], ['#A63D40', 'Crimson'], ['#D9823B', 'Amber'], ['#C9A75A', 'Gold'], ['#5B4A82', 'Purple'], ['#F1E6CF', 'Cream'], ['#F7F5F0', 'White'], ['#8A93A3', 'Grey'], ['#1A1A1A', 'Black']];
const B_FONTS = [['modern', 'Modern', "'Space Grotesk', sans-serif"], ['classic', 'Classic', "'DM Serif Display', serif"], ['athletic', 'Athletic', "'Oswald', sans-serif"]];
const B_LAYOUTS = [['letters-emblem', 'Letters on top'], ['emblem-letters', 'Emblem on top'], ['letters', 'Letters only'], ['emblem', 'Emblem only']];
const B_OUTLINES = [['none', 'None'], ['thin', 'Thin'], ['bold', 'Bold'], ['double', 'Double']];
const START_BADGE = { shape: 'shield', c1: '#1E2738', c2: '#2F4B8A', trim: '#F1E6CF', pattern: 'plain', emblem: 'anchor', letters: 'HA', font: 'modern', layout: 'letters-emblem', outline: 'thin', stars: 1, ribbon: true, year: '2026' };
const PRESETS = [
  ['Harbour', {}],
  ['Old school', { shape: 'heater', c1: '#6E2C3A', c2: '#C9A75A', trim: '#F1E6CF', pattern: 'stripes', emblem: 'crown', font: 'classic', layout: 'emblem-letters', outline: 'double', stars: 0, ribbon: false }],
  ['Roundel', { shape: 'round', c1: '#2E4A3C', c2: '#3F7A5A', trim: '#F7F5F0', pattern: 'hoops', emblem: 'ball', font: 'athletic', layout: 'emblem', outline: 'bold', stars: 0, ribbon: false }],
  ['Modern', { shape: 'hexagon', c1: '#0F1522', c2: '#2F4B8A', trim: '#7FA7CF', pattern: 'halves', emblem: 'bolt', font: 'modern', layout: 'emblem', outline: 'thin', stars: 0, ribbon: false }],
  ['Champions', { shape: 'crest', c1: '#1A1A1A', c2: '#C9A75A', trim: '#C9A75A', pattern: 'sash', emblem: 'star', font: 'classic', layout: 'letters-emblem', outline: 'double', stars: 3, ribbon: true }],
  ['Street', { shape: 'diamond', c1: '#D9823B', c2: '#1E2738', trim: '#F7F5F0', pattern: 'check', emblem: 'flame', font: 'athletic', layout: 'letters', outline: 'bold', stars: 0, ribbon: false }],
];
