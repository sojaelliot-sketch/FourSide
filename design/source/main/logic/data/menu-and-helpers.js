// On the real site /fs-real.js sets window.FS_REAL (server calls, live events); in the design file it is null.
const REAL = (typeof window !== 'undefined' && window.FS_REAL) || null;
// luxury prices follow the economy thermostat (100% normally; set from the club view)
// tactics are rock-paper-scissors in the engine (match engine 01: STYLE_FAMILY / EDGE_BEATS): shown on each style card
const TAC_FAM = { press: 'press', gegen: 'press', total: 'press', possession: 'possession', tiki: 'possession', flair: 'possession', compact: 'compact', lowblock: 'compact', setp: 'compact', counter: 'counter', cat: 'counter', rope: 'counter', direct: 'direct', route1: 'direct', wings: 'direct' };
const TAC_BEATS = { press: ['possession', 'compact'], possession: ['compact', 'direct'], compact: ['direct', 'counter'], direct: ['counter', 'press'], counter: ['press', 'possession'] };
const TAC_WORD = { press: 'pressing', possession: 'possession', compact: 'compact blocks', direct: 'direct play', counter: 'counter-attacks' };
const tacEdgeText = (key) => { const f = TAC_FAM[key]; if (!f) return ''; const lose = Object.keys(TAC_BEATS).filter((k) => TAC_BEATS[k].includes(f)); return ' · Beats ' + TAC_BEATS[f].map((k) => TAC_WORD[k]).join(' and ') + '; weak against ' + lose.map((k) => TAC_WORD[k]).join(' and '); };
const luxP = (p) => Math.round(p * ((REAL && REAL.luxPct) || 100) / 100);
const MENU = [
  { label: 'Club', items: [['overview', 'Overview'], ['squad', 'Squad'], ['tactics', 'Tactics']] },
  { label: 'Develop', items: [['training', 'Training and medical'], ['academy', 'Youth academy'], ['contracts', 'Contracts and morale']] },
  { label: 'Club life', items: [['stadium', 'Stadium'], ['money', 'Finances'], ['identity', 'Identity and honours']] },
];
const fmt = (n) => n.toLocaleString('en-US');
// out of position (same rule as the server, game-core players.posFit): next door -8%, across the pitch -18%
const posFitUi = (pos, role) => { const o = { DEF: 0, MID: 1, FWD: 2 }; return pos in o && role in o ? [1, 0.92, 0.82][Math.abs(o[pos] - o[role])] : 1; };
const setTags = (p, s) => (p.captain ? ' (C)' : '') + (s && s.rPk === p.id ? ' (P)' : '') + (s && s.rFk === p.id ? ' (FK)' : '');
function star(cx, cy, R, r) {
  let d = '';
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5; const rad = i % 2 ? r : R; d += (i ? 'L' : 'M') + (cx + rad * Math.cos(a)).toFixed(2) + ' ' + (cy + rad * Math.sin(a)).toFixed(2) + ' '; }
  return d + 'Z ';
}
function bands(vertical, w, step) { let d = ''; for (let p = step / 2 - w / 2; p < 120; p += step) d += vertical ? `M${p} 0 h${w} v120 h${-w} Z ` : `M0 ${p} h100 v${w} h-100 Z `; return d; }
function checkD() { let d = ''; for (let y = 0; y < 120; y += 20) for (let x = (y / 20) % 2 ? 20 : 0; x < 100; x += 40) d += `M${x} ${y} h20 v20 h-20 Z `; return d; }
