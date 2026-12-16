const STATUS_DOT = { Online: '#9CCB9F', 'In a match': '#E2CB95', Away: '#A7B0C2', Offline: '#7D879A' };
const ROOMS = [
  ['general', 'General', 128, [['Tobi', 'Who is free for a friendly? Bring your best four.'], ['Zara', 'Coastline just hit 1,500 rating. Come and take it.'], ['Amara', 'Anyone selling a keeper above 75?'], ['Jide', 'Gegenpress drains legs too fast, I went back to possession.']]],
  ['transfers', 'Transfer talk', 42, [['Kemi', 'Auction for Paolo Ricci needs two more managers to start.'], ['Femi', 'Swapping Uche Nwosu for any Rare defender.'], ['Tobi', 'Paying 2,000 MW for a playmaker, DM me.']]],
  ['div2', 'Division 2', 18, [['Amara', 'Title race is tight. Harbour, see you on matchday 8.'], ['Kemi', 'Northside are coming for that top spot.']]],
  ['banter', 'Banter', 64, [['Jide', 'Kestrel Town lost to a team with three defenders. Again.'], ['Zara', 'Park the bus all you want, we still score.'], ['Tobi', 'Ballon d\'Or votes open on the 20th, Chidi Eze for sure.']]],
];
const STAT_KEYS = ['Pace', 'Skill', 'Shooting', 'Stamina', 'Composure'];
const TAKEN = ['northside rovers', 'kestrel town', 'coastline fc'];
const pickRand = (a) => a[Math.floor(Math.random() * a.length)];

