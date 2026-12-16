// On the real site /fs-real.js sets window.FS_REAL (server calls, live events); in the design file it is null.
const REAL = (typeof window !== 'undefined' && window.FS_REAL) || null;
const MENU = [
  { label: 'Club', items: [['overview', 'Overview'], ['squad', 'Squad'], ['tactics', 'Tactics']] },
  { label: 'Develop', items: [['training', 'Training and medical'], ['academy', 'Youth academy'], ['contracts', 'Contracts and morale']] },
  { label: 'Club life', items: [['stadium', 'Stadium'], ['money', 'Finances'], ['identity', 'Identity and honours']] },
];
const fmt = (n) => n.toLocaleString('en-US');
function star(cx, cy, R, r) {
  let d = '';
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5; const rad = i % 2 ? r : R; d += (i ? 'L' : 'M') + (cx + rad * Math.cos(a)).toFixed(2) + ' ' + (cy + rad * Math.sin(a)).toFixed(2) + ' '; }
  return d + 'Z ';
}
function bands(vertical, w, step) { let d = ''; for (let p = step / 2 - w / 2; p < 120; p += step) d += vertical ? `M${p} 0 h${w} v120 h${-w} Z ` : `M0 ${p} h100 v${w} h-100 Z `; return d; }
function checkD() { let d = ''; for (let y = 0; y < 120; y += 20) for (let x = (y / 20) % 2 ? 20 : 0; x < 100; x += 40) d += `M${x} ${y} h20 v20 h-20 Z `; return d; }
