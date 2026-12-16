/* ═══ plans, shop and scouting ═══ */

/* other saved squads (the bot's !squads / !buysquad / !switchsquad: up to 3, a slot costs 2,500 MW) */
const mkSquad = (pre, names, drop) => PLAYERS_MAIN.map((p, i) => ({ ...p, id: pre + (i + 1), name: names[i][0], short: names[i][1], ovr: Math.max(52, p.ovr - drop - (i % 3) * 2), lv: Math.max(1, p.lv - 2), captain: i === 1, injured: false, mood: 'Content', form: 'Average', value: String(Math.max(200, Math.round((parseInt(p.value.replace(',', ''), 10) * (1 - drop / 40)) / 10) * 10)), stats: p.stats.map(([k, v]) => [k, Math.max(45, v - drop)]) }));
const SQUAD_SETS = [
  null,
  mkSquad('r', [['Emeka Obi', 'Obi'], ['Dayo Lawal', 'Lawal'], ['Kenji Arai', 'Arai'], ['Musa Diallo', 'Diallo'], ['Tom Reyes', 'Reyes'], ['Ade Bakare', 'Bakare'], ['Jonah Pike', 'Pike'], ['Ivo Petrov', 'Petrov']], 8),
  mkSquad('t', [['Sule Kano', 'Kano'], ['Ben Oduya', 'Oduya'], ['Luca Neri', 'Neri'], ['Femi Ojo', 'Ojo'], ['Raul Vega', 'Vega'], ['Chidi Eze', 'Eze'], ['Paul Mbah', 'Mbah'], ['Nils Berg', 'Berg']], 14),
];
SQUAD_SETS[0] = PLAYERS_MAIN;
const SQUAD_NAMES = ['First team', 'Rotation squad', 'Youth squad'];
const ALL_SQUAD_PLAYERS = SQUAD_SETS.flat();
/* balls and goal celebrations for the shop; Legendary ones come with Legend */
const BALLS = [
  { k: 'classic', name: 'Classic', rar: 'Free', price: 0, c: '#F7F5F0' },
  { k: 'leather', name: 'Retro leather', rar: 'Common', price: 300, c: '#9A6B3F' },
  { k: 'gold', name: 'Gold', rar: 'Rare', price: 800, c: '#E2CB95' },
  { k: 'ice', name: 'Ice', rar: 'Rare', price: 800, c: '#CFEAF7' },
  { k: 'night', name: 'Night glow', rar: 'Epic', price: 1500, c: '#EAF4FF' },
  { k: 'comet', name: 'Comet', rar: 'Legendary', price: 0, c: '#F0A050', legend: true },
  { k: 'galaxy', name: 'Galaxy', rar: 'Legendary', price: 0, c: '#8A6FD1', legend: true },
];
const CELEBS = [
  { k: 'classic', name: 'Confetti', rar: 'Free', price: 0, about: 'Club-colour confetti on every goal.' },
  { k: 'streamers', name: 'Streamers', rar: 'Common', price: 300, about: 'Long ribbons pour down from the stands.' },
  { k: 'fireworks', name: 'Fireworks', rar: 'Rare', price: 900, about: 'Bursts over the pitch.' },
  { k: 'gold', name: 'Gold rain', rar: 'Epic', price: 1500, about: 'Gold confetti and gold bursts.' },
  { k: 'lightning', name: 'Lightning strike', rar: 'Legendary', price: 0, about: 'The sky cracks over the goal.', legend: true },
  { k: 'crown', name: 'Crown burst', rar: 'Legendary', price: 0, about: 'A gold crown rises over the scorer.', legend: true },
];
const RAR_C = { Free: '#A7B0C2', Common: '#C9CFDA', Rare: '#7FA7CF', Epic: '#B59AE0', Legendary: '#E2CB95' };
/* the bot's !daily: 30 MW, +15% per streak day, max 150 */
const dailyAmt = (n) => Math.min(150, Math.round(30 * (1 + (n - 1) * 0.15)));
const dayKey = (d) => { const x = new Date(d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
