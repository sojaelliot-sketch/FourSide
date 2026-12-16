const CAPS = ['500', '2,500', '10,000', '30,000', '60,000'];
const DECOS = [
  ['ultras', 'Ultras section', 'A home end that never sits down. +5 fan energy at home.', 1500],
  ['flares', 'Flares and smoke', 'Coloured smoke in the ultras end. Needs ultras.', 900],
  ['flags', 'Flags around the ground', 'Club flags along every stand.', 400],
  ['banners', 'Club banner', 'Your club name across the main stand.', 300],
  ['lights', 'Floodlights', 'Night matches under the lights.', 1200],
  ['screen', 'Big screen', 'Live score and goal replays.', 2000],
  ['statue', 'Legend statue', 'Your greatest player, in gold, outside the ground.', 2500],
  ['drums', 'Drums', 'The ultras keep a beat. +2% home momentum. Needs ultras.', 250],
];
const PITCHES = [['stripes', 'Stripes', 0], ['checks', 'Checks', 500], ['diagonal', 'Diagonal', 600], ['circles', 'Circles', 800]];
const U_COLOURS = [['#1E2738', 'Navy'], ['#F1E6CF', 'Cream'], ['#6E2C3A', 'Claret'], ['#2E4A3C', 'Forest'], ['#C9A75A', 'Gold'], ['#2F4B8A', 'Royal'], ['#A63D40', 'Crimson'], ['#1A1A1A', 'Black']];
const KIT_DEFAULTS = {
  home: { c1: '#1E2738', c2: '#2F4B8A', trim: '#F1E6CF', pattern: 'stripes', collar: 'crew', sleeves: 'short', sleeve: 'c1', cuffs: true, sponsor: 'FOURSIDE', sponsorOn: true, badgeOn: true },
  away: { c1: '#F1E6CF', c2: '#1E2738', trim: '#1E2738', pattern: 'band', collar: 'vneck', sleeves: 'short', sleeve: 'c1', cuffs: true, sponsor: 'FOURSIDE', sponsorOn: true, badgeOn: true },
  gk: { c1: '#3F7A5A', c2: '#2E4A3C', trim: '#F7F5F0', pattern: 'plain', collar: 'polo', sleeves: 'long', sleeve: 'c1', cuffs: true, sponsor: 'FOURSIDE', sponsorOn: true, badgeOn: true },
};
const K_PATTERNS = [['plain', 'Plain'], ['stripes', 'Stripes'], ['pinstripes', 'Pinstripes'], ['hoops', 'Hoops'], ['halves', 'Halves'], ['sash', 'Sash'], ['chevrons', 'Chevrons'], ['check', 'Check'], ['split', 'Quarters'], ['band', 'Chest band'], ['panels', 'Side panels']];
function kitBg(k) {
  const a = k.c1, b = k.c2;
  switch (k.pattern) {
    case 'stripes': return `repeating-linear-gradient(90deg, ${a} 0 6px, ${b} 6px 12px)`;
    case 'pinstripes': return `repeating-linear-gradient(90deg, ${a} 0 5px, ${b} 5px 6.5px)`;
    case 'hoops': return `repeating-linear-gradient(0deg, ${a} 0 6px, ${b} 6px 12px)`;
    case 'halves': return `linear-gradient(90deg, ${a} 50%, ${b} 50%)`;
    case 'sash': return `linear-gradient(135deg, ${a} 38%, ${b} 38% 62%, ${a} 62%)`;
    case 'chevrons': return `repeating-linear-gradient(135deg, ${a} 0 7px, ${b} 7px 12px)`;
    case 'check': return `conic-gradient(${a} 25%, ${b} 0 50%, ${a} 0 75%, ${b} 0) 0 0 / 12px 12px`;
    case 'split': return `conic-gradient(${b} 25%, ${a} 0 50%, ${b} 0 75%, ${a} 0)`;
    case 'band': return `linear-gradient(0deg, ${a} 38%, ${b} 38% 62%, ${a} 62%)`;
    case 'panels': return `linear-gradient(90deg, ${b} 20%, ${a} 20% 80%, ${b} 80%)`;
    default: return a;
  }
}
const KIT_PRESETS = [
  ['Classic', { c1: '#1E2738', c2: '#2F4B8A', trim: '#F1E6CF', pattern: 'stripes', collar: 'crew', sleeves: 'short', sleeve: 'c1' }],
  ['Retro', { c1: '#6E2C3A', c2: '#C9A75A', trim: '#F1E6CF', pattern: 'hoops', collar: 'polo', sleeves: 'long', sleeve: 'c1' }],
  ['Clean', { c1: '#F7F5F0', c2: '#1E2738', trim: '#1E2738', pattern: 'band', collar: 'vneck', sleeves: 'short', sleeve: 'c2' }],
  ['Sash', { c1: '#2E4A3C', c2: '#F1E6CF', trim: '#F1E6CF', pattern: 'sash', collar: 'crew', sleeves: 'short', sleeve: 'c1' }],
  ['Checkers', { c1: '#A63D40', c2: '#F7F5F0', trim: '#1A1A1A', pattern: 'check', collar: 'wrap', sleeves: 'short', sleeve: 'trim' }],
  ['Halves', { c1: '#1A1A1A', c2: '#C9A75A', trim: '#C9A75A', pattern: 'halves', collar: 'polo', sleeves: 'long', sleeve: 'trim' }],
];
