/* ═══ goal party: confetti, fireworks, the ultras and their flares ═══ */
function celebrate(side) {
  const look = side === 0 ? LOOK().celebrate || 'classic' : 'classic', k = M.teams[side].kit;
  const cols = look === 'gold' || look === 'crown' ? ['#E2CB95', '#C9A24A', '#F7E7B4', '#FFF6E3'] : [k.c1, k.c2, '#F1E6CF', k.trim || '#E2CB95'];
  M.parts = M.parts || [];
  const conf = look === 'fireworks' || look === 'lightning' ? 40 : 110;
  for (let i = 0; i < conf; i++) M.parts.push({ x: fxRand() * W, y: -10 - fxRand() * 140, vx: (fxRand() - 0.5) * 1.3, vy: 1.3 + fxRand() * 1.9, c: cols[i % 4], t: 180, r: fxRand() * 6, long: look === 'streamers' });
  if (look === 'lightning') { M.bolt = { t: 70, x: goalX(1 - side), seed: fxRand() }; M.flash = 14; }
  if (look === 'crown') M.crown = { t: 160, x: M.lastScorer ? M.lastScorer.x : W / 2, y: M.lastScorer ? M.lastScorer.y : H / 2 };
  if (look === 'fireworks' || look === 'gold') for (let i = 0; i < 4; i++) { const cx = 160 + i * 220 + fxRand() * 60, cy = 110 + fxRand() * 120; for (let j = 0; j < 32; j++) { const a = (j / 32) * Math.PI * 2, v = 2 + fxRand() * 1.6; M.parts.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, c: cols[(i + j) % 4], t: 70 + i * 14, fw: true, d: i * 14 }); } }
  M.cheer = { side, t: 240 };
}
function drawCheer(ctx) {
  const ch = M.cheer; if (!ch) return;
  const st = M.cfg.stadium || M.cfg.home.stadium || { tier: 2, deco: [] };
  const tier = clamp(st.tier || 2, 1, 5), depth = 10 + tier * 7, side = Math.min(P.x - 12, depth), top = Math.min(P.y - 12, depth);
  const k = M.teams[ch.side].kit, tt = Date.now() / 90, a = Math.min(1, ch.t / 40);
  ctx.save(); ctx.globalAlpha = a;
  /* fans jump: home end and the long stand for the home side, the away corner for the visitors */
  const zones = ch.side === 0 ? [[2, P.y - 6, side - 2, P.b + 6], [4, P.y - 10 - top, W * 0.7, P.y - 14]] : [[W * 0.73, P.y - 10 - top, W - 4, P.y - 14]];
  zones.forEach(([x0, y0, x1, y1]) => { for (let y = y0 + 4; y < y1; y += 9) for (let x = x0 + 4; x < x1; x += 9) { const j = Math.max(0, Math.sin(tt + x * 0.31 + y * 0.17)) * 2.4; ctx.fillStyle = ((x + y) / 9) % 3 < 1 ? k.c2 : k.c1; ctx.globalAlpha = a * 0.85; ctx.beginPath(); ctx.arc(x, y - j, 2.6, 0, Math.PI * 2); ctx.fill(); } });
  if (ch.side === 0) {
    /* flares light up in the home end */
    const spots = [[side / 2, P.cy - 90], [side / 2, P.cy - 20], [side / 2, P.cy + 50], [side / 2, P.cy + 110], [120, P.y - 12 - top / 2], [300, P.y - 12 - top / 2], [480, P.y - 12 - top / 2]];
    spots.forEach(([x, y], i) => {
      const fl = 0.75 + 0.25 * Math.sin(tt * 2.3 + i * 1.7) + fxRand() * 0.15, rr = 16 * fl;
      const g = ctx.createRadialGradient(x, y, 1, x, y, rr * 2.2); g.addColorStop(0, 'rgba(255,236,200,' + 0.95 * a + ')'); g.addColorStop(0.25, 'rgba(255,120,60,' + 0.8 * a + ')'); g.addColorStop(1, 'rgba(255,60,30,0)');
      ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rr * 2.2, 0, Math.PI * 2); ctx.fill();
      if (fxRand() < 0.35) (M.smoke = M.smoke || []).push({ x, y, vx: 0.3 + fxRand() * 0.4, vy: -0.25 - fxRand() * 0.3, r: 4, t: 90 });
    });
  }
  ctx.restore();
  (M.smoke || []).forEach((q) => { q.x += q.vx; q.y += q.vy; q.r += 0.18; q.t--; ctx.fillStyle = 'rgba(200,190,185,' + Math.max(0, q.t / 90) * 0.22 + ')'; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.fill(); });
  if (M.smoke) M.smoke = M.smoke.filter((q) => q.t > 0);
}
