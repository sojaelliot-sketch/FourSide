/* ═══ your stadium around the pitch ═══ */
function drawStadium(ctx) {
  const st = M.cfg.stadium || M.cfg.home.stadium || { tier: 2, name: '', deco: [] };
  const tier = clamp(st.tier || 2, 1, 5), deco = st.deco || [];
  const T = M.teams, R = seeded(hashStr((st.name || 'ground') + tier));
  ctx.fillStyle = '#0E1420'; ctx.fillRect(0, 0, W, H);
  const fill = [0.18, 0.36, 0.6, 0.82, 0.97][tier - 1];
  const home = [T[0].kit.c1, T[0].kit.c2, '#C9CFDA', T[0].kit.trim || '#F1E6CF'], away = [T[1].kit.c1, T[1].kit.c2, '#C9CFDA'];
  const seat = st.seat || '#253047';
  const rows = [1, 2, 3, 4, 5][tier - 1];
  /* seats then fans: top stand, bottom stands either side of the dugout, end stands */
  const block = (x0, y0, x1, y1, cols, dens, step) => {
    ctx.fillStyle = shade(seat, 1); ctx.globalAlpha = 0.55; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); ctx.globalAlpha = 1;
    for (let y = y0 + step / 2; y < y1; y += step) for (let x = x0 + step / 2; x < x1; x += step) {
      if (R() > dens) continue;
      ctx.fillStyle = cols[Math.floor(R() * cols.length)]; ctx.globalAlpha = 0.45 + R() * 0.45;
      ctx.beginPath(); ctx.arc(x + (R() - 0.5) * 2, y + (R() - 0.5) * 2, step * 0.34, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  };
  const depth = 10 + rows * 7; /* stands grow with the tier */
  const top = Math.min(P.y - 12, depth), side = Math.min(P.x - 12, depth);
  block(0, P.y - 12 - top, W * 0.72, P.y - 12, home, fill, 7);
  block(W * 0.72, P.y - 12 - top, W, P.y - 12, away, fill * 0.9, 7); /* away end */
  block(0, P.y - 12, side, P.b + 12, home, fill, 7);
  block(W - side, P.y - 12, W, P.b + 12, home, fill, 7);
  block(0, P.b + 12, P.cx - 230, H, home, fill, 7);
  block(P.cx + 230, P.b + 12, W, H, home, fill, 7);
  /* ultras behind the home end */
  if (deco.includes('ultras') || st.ultras) {
    const u = st.ultras || { c1: T[0].kit.c1, c2: T[0].kit.c2 };
    for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? u.c1 : u.c2; ctx.globalAlpha = 0.75; ctx.fillRect(2, P.cy - 120 + i * 30, side - 4, 30); }
    ctx.globalAlpha = 1;
    ctx.save(); ctx.translate(side / 2, P.cy); ctx.rotate(-Math.PI / 2); ctx.fillStyle = 'rgba(15,21,34,0.75)'; ctx.font = '700 11px Inter, sans-serif'; ctx.textAlign = 'center'; ctx.fillText((u.name || 'ULTRAS').toUpperCase(), 0, 4); ctx.restore();
  }
  if (deco.includes('flags')) for (let i = 0; i < 6; i++) { const x = 40 + i * 120; ctx.fillStyle = i % 2 ? T[0].kit.c1 : T[0].kit.c2; ctx.fillRect(x, P.y - 34, 22, 14); ctx.fillStyle = '#C9CFDA'; ctx.fillRect(x - 2, P.y - 36, 2, 22); }
  if (deco.includes('banner')) { ctx.fillStyle = T[0].kit.c1; ctx.fillRect(P.cx + 130, 3, 300, 16); ctx.fillStyle = T[0].kit.trim || '#F1E6CF'; ctx.font = '700 11px "Space Grotesk", sans-serif'; ctx.textAlign = 'center'; ctx.fillText((T[0].name + ' · ' + (st.name || '')).toUpperCase(), P.cx + 280, 15); }
  /* roof from tier 3 */
  if (tier >= 3) { const g = ctx.createLinearGradient(0, 0, 0, 14); g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, 14); ctx.fillStyle = 'rgba(241,230,207,0.12)'; ctx.fillRect(0, 0, W, 2); }
  /* floodlights */
  if (tier >= 2 || deco.includes('lights')) [[10, 10], [W - 10, 10], [10, H - 10], [W - 10, H - 10]].forEach(([x, y]) => { const g = ctx.createRadialGradient(x, y, 2, x, y, 70); g.addColorStop(0, 'rgba(255,250,235,0.35)'); g.addColorStop(1, 'rgba(255,250,235,0)'); ctx.fillStyle = g; ctx.fillRect(x - 70, y - 70, 140, 140); ctx.fillStyle = '#F1E6CF'; ctx.fillRect(x - 5, y - 3, 10, 6); });
  if (deco.includes('screen')) { ctx.fillStyle = '#0B0F18'; roundRect(ctx, W - 150, 4, 120, 30, 4); ctx.fill(); ctx.strokeStyle = 'rgba(241,230,207,0.4)'; ctx.stroke(); }
  /* advertising boards along the touchlines */
  ctx.fillStyle = '#0F1522'; ctx.fillRect(P.x, P.y - 10, P.w, 6); ctx.fillRect(P.x, P.b + 4, P.cx - 240 - P.x, 6); ctx.fillRect(P.cx + 240, P.b + 4, P.r - P.cx - 240, 6);
  ctx.fillStyle = 'rgba(241,230,207,0.55)'; ctx.font = '700 6px "Space Grotesk", sans-serif'; ctx.textAlign = 'center';
  for (let x = P.x + 40; x < P.r; x += 120) ctx.fillText('FOURSIDE', x, P.y - 5);
  /* name of the ground */
  ctx.fillStyle = 'rgba(15,21,34,0.8)'; roundRect(ctx, 6, H - 22, 190, 18, 9); ctx.fill();
  ctx.fillStyle = 'rgba(241,230,207,0.8)'; ctx.font = '500 9px Inter, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText((st.name || 'Home ground') + (st.cap ? ' · ' + st.cap : '') + ' · tier ' + tier, 14, H - 10);
  /* the technical area: two dugouts */
  [0, 1].forEach((t) => {
    const x0 = t === 0 ? P.cx - 220 : P.cx + 60, w = 160;
    ctx.fillStyle = 'rgba(10,14,22,0.92)'; roundRect(ctx, x0, P.b + 8, w, 22, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(241,230,207,0.25)'; ctx.lineWidth = 1; ctx.stroke();
  });
  ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(241,230,207,0.35)'; ctx.strokeRect(P.cx - 230, P.b + 4, 460, 46); ctx.setLineDash([]);
  ctx.fillStyle = '#131B29';
  drawPitch(ctx);
}
function drawDugouts(ctx) {
  /* the subs sit on the bench, the managers prowl the technical area */
  [0, 1].forEach((t) => {
    const tm = M.teams[t], x0 = t === 0 ? P.cx - 220 : P.cx + 60;
    tm.bench.forEach((pl, i) => { const x = x0 + 14 + i * 17, y = P.b + 19; ctx.fillStyle = tm.kit.c1; ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = tm.kit.trim || '#F1E6CF'; ctx.lineWidth = 1.2; ctx.stroke(); });
    ctx.fillStyle = 'rgba(167,176,194,0.85)'; ctx.font = '500 8px Inter, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText(M.subsLeft[t] + ' subs left', x0 + 154, P.b + 22);
    const g = M.mgr[t], b = M.ball;
    const tx = clamp(b.x, t === 0 ? P.cx - 220 : P.cx + 20, t === 0 ? P.cx - 20 : P.cx + 220);
    g.x = lerp(g.x, tx, 0.02);
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(g.x + 1, P.b + 41, 6, 2.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2A2F3A'; ctx.beginPath(); ctx.arc(g.x, P.b + 38, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = t === 0 ? '#F1E6CF' : '#A9C1E8'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = 'rgba(237,239,243,0.7)'; ctx.font = '600 8px Inter, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(t === 0 ? (M.cfg.home.manager || 'You') : (tm.manager || 'Their manager'), g.x + 0, P.b + 50);
  });
}
const LOOK = () => (M && M.cfg && M.cfg.matchLook) || {};
const PITCHES = { classic: ['#2B4A3A', '#2F5040'], deep: ['#21452C', '#275234'], night: ['#1C2C2A', '#213330'] };
function drawPitch(ctx) {
  const stripes = 12, sw = P.w / stripes, pc = PITCHES[LOOK().pitch] || PITCHES.classic;
  for (let i = 0; i < stripes; i++) { ctx.fillStyle = i % 2 ? pc[0] : pc[1]; ctx.fillRect(P.x + i * sw, P.y, sw + 0.5, P.h); }
  const g = ctx.createRadialGradient(P.cx, P.cy, 80, P.cx, P.cy, 620); g.addColorStop(0, 'rgba(255,255,255,0.03)'); g.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = g; ctx.fillRect(P.x, P.y, P.w, P.h);
  ctx.strokeStyle = 'rgba(241,230,207,0.62)'; ctx.lineWidth = 2;
  ctx.strokeRect(P.x, P.y, P.w, P.h);
  ctx.beginPath(); ctx.moveTo(P.cx, P.y); ctx.lineTo(P.cx, P.b); ctx.stroke();
  ctx.beginPath(); ctx.arc(P.cx, P.cy, 62, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = 'rgba(241,230,207,0.7)'; ctx.beginPath(); ctx.arc(P.cx, P.cy, 3, 0, Math.PI * 2); ctx.fill();
  [0, 1].forEach((s) => {
    const x0 = s === 0 ? P.x : P.r, d = s === 0 ? 1 : -1;
    ctx.strokeRect(Math.min(x0, x0 + d * BOX), P.cy - BOXH / 2, BOX, BOXH);
    ctx.strokeRect(Math.min(x0, x0 + d * 40), P.cy - 80, 40, 160);
    ctx.beginPath(); ctx.arc(x0 + d * 84, P.cy, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x0 + d * 84, P.cy, 58, s === 0 ? -0.93 : Math.PI - 0.93 + 0, s === 0 ? 0.93 : Math.PI + 0.93); ctx.save(); ctx.clip(); ctx.restore();
    ctx.stroke();
    /* goal */
    ctx.fillStyle = 'rgba(241,230,207,0.08)'; ctx.fillRect(s === 0 ? x0 - 18 : x0, P.cy - GH / 2, 18, GH);
    ctx.save(); ctx.strokeStyle = 'rgba(241,230,207,0.16)'; ctx.lineWidth = 1;
    for (let k = 1; k < 9; k++) { ctx.beginPath(); ctx.moveTo(s === 0 ? x0 - 18 : x0, P.cy - GH / 2 + k * GH / 9); ctx.lineTo(s === 0 ? x0 : x0 + 18, P.cy - GH / 2 + k * GH / 9); ctx.stroke(); }
    ctx.restore();
    ctx.strokeStyle = '#F1E6CF'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x0, P.cy - GH / 2); ctx.lineTo(x0 - d * 18, P.cy - GH / 2); ctx.lineTo(x0 - d * 18, P.cy + GH / 2); ctx.lineTo(x0, P.cy + GH / 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(241,230,207,0.62)'; ctx.lineWidth = 2; ctx.fillStyle = 'rgba(241,230,207,0.7)';
  });
  [[P.x, P.y, 0], [P.r, P.y, Math.PI / 2], [P.r, P.b, Math.PI], [P.x, P.b, -Math.PI / 2]].forEach(([x, y, a]) => { ctx.beginPath(); ctx.arc(x, y, 9, a, a + Math.PI / 2); ctx.stroke(); });
}
function draw(ctx) {
  if (M.shootout) { drawPen(ctx); return; }
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  if (!M.bg && typeof document !== 'undefined' && document.createElement) { const c = document.createElement('canvas'); c.width = 2000; c.height = 1240; const g = c.getContext('2d'); if (g) { g.setTransform(2, 0, 0, 2, 0, 0); drawStadium(g); M.bg = c; } }
  if (M.bg) ctx.drawImage(M.bg, 0, 0, W, H); else drawStadium(ctx);
  drawCheer(ctx);
  drawDugouts(ctx);
  const b = M.ball;
  /* ripples */
  M.ripples.forEach((r) => { ctx.strokeStyle = 'rgba(241,230,207,' + (r.t / 24) * 0.5 + ')'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(r.x, r.y, 30 - r.t, 0, Math.PI * 2); ctx.stroke(); });
  /* through-ball / pass trail */
  const trl = LOOK().trail || 'soft', comet = trl === 'comet';
  if (trl !== 'off' && b.trail.length > 2) { ctx.lineCap = 'round'; for (let i = 1; i < b.trail.length; i++) { const a = b.trail[i - 1], c = b.trail[i]; ctx.strokeStyle = (comet ? 'rgba(226,203,149,' : 'rgba(241,230,207,') + (i / b.trail.length) * (comet ? 0.55 : 0.22) + ')'; ctx.lineWidth = (comet ? 4.5 : 2.4) * (i / b.trail.length); ctx.beginPath(); ctx.moveTo(a.x, a.y - a.z * 0.5); ctx.lineTo(c.x, c.y - c.z * 0.5); ctx.stroke(); } }
  /* players */
  const kits = M.teams.map((t) => t.kit), gks = M.teams.map((t) => t.gkKit || t.kit);
  M.players.forEach((p) => {
    if (!live(p)) return;
    ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(p.x + 2, p.y + 3, PR, PR * 0.7, 0, 0, Math.PI * 2); ctx.fill();
    if (b.owner === p) { ctx.strokeStyle = 'rgba(241,230,207,0.55)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(p.x, p.y, PR + 6, 0, Math.PI * 2); ctx.stroke(); }
    const k = p.role === 'GK' ? gks[p.team] : kits[p.team];
    ctx.fillStyle = k.c1; ctx.beginPath(); ctx.arc(p.x, p.y, PR, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(p.x, p.y, PR, 0, Math.PI * 2); ctx.clip(); ctx.fillStyle = k.c2; ctx.fillRect(p.x - 3, p.y - PR, 6, PR * 2); ctx.restore();
    ctx.strokeStyle = k.trim || '#F1E6CF'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, PR, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = k.trim || '#F1E6CF'; ctx.beginPath(); ctx.arc(p.x + p.fx * (PR - 2.5), p.y + p.fy * (PR - 2.5), 2.2, 0, Math.PI * 2); ctx.fill();
    if (p.card >= 1) { ctx.fillStyle = '#F2C94C'; roundRect(ctx, p.x + PR - 3, p.y - PR - 6, 6, 9, 1); ctx.fill(); }
    if (p.sentOff) { ctx.fillStyle = '#D64545'; roundRect(ctx, p.x + PR + 4, p.y - PR - 6, 6, 9, 1); ctx.fill(); }
    ctx.font = '500 10px Inter, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(237,239,243,' + (b.owner === p ? 0.95 : 0.55) + ')';
    ctx.fillText(p.short, p.x, p.y + PR + 13);
    if (p.wind) { ctx.strokeStyle = p.wind.type === 'power' ? '#E8A07A' : '#E2CB95'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, PR + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p.wind.bar); ctx.stroke(); }
  });
  /* referee */
  const rf = M.ref;
  if (rf) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(rf.x + 2, rf.y + 3, PR * 0.9, PR * 0.62, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1A1D24'; ctx.beginPath(); ctx.arc(rf.x, rf.y, PR * 0.9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#E2CB95'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.font = '500 9px Inter, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(226,203,149,0.7)'; ctx.fillText('Ref', rf.x, rf.y + PR + 11);
    const ev = M.cardEv;
    if (ev && ev.t > 28) {
      const showRed = ev.kind === 'red' || (ev.kind === 'second' && ev.t > 75);
      const col = showRed ? '#D64545' : '#F2C94C';
      const lift = Math.min(1, (ev.t - 28) / 12);
      ctx.save(); ctx.translate(rf.x + 4, rf.y - 16 - lift * 14); ctx.rotate(0.12);
      ctx.shadowColor = col; ctx.shadowBlur = 14; ctx.fillStyle = col; roundRect(ctx, -6, -9, 12, 17, 2); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = '#1A1D24'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(rf.x + 3, rf.y - 4); ctx.lineTo(rf.x + 4, rf.y - 8 - lift * 14); ctx.stroke();
    }
  }
  /* ball */
  const bz = b.z;
  ctx.fillStyle = 'rgba(0,0,0,' + Math.max(0.1, 0.35 - bz / 120) + ')'; ctx.beginPath(); ctx.ellipse(b.x + 1 + bz * 0.25, b.y + 2 + bz * 0.25, BR, BR * 0.7, 0, 0, Math.PI * 2); ctx.fill();
  const thrown = M.state === 'set' && M.set && M.set.type === 'throw';
  const by = b.y - bz * 0.5 - (thrown ? 10 : 0);
  const bl = LOOK().ball;
  const GLOW = { night: 'rgba(190,225,255,0.9)', ice: 'rgba(170,225,250,0.8)', comet: 'rgba(255,150,60,0.95)', galaxy: 'rgba(150,110,230,0.95)' };
  if (bl === 'comet' && (Math.abs(b.vx) + Math.abs(b.vy) > 1.2)) for (let i = 0; i < 2; i++) (M.fx = M.fx || []).push({ x: b.x, y: by, vx: (fxRand() - 0.5) * 0.6 - b.vx * 0.15, vy: (fxRand() - 0.5) * 0.6 - b.vy * 0.15, t: 18, c: fxRand() < 0.5 ? '#FFB060' : '#FF7040' });
  if (bl === 'galaxy' && fxRand() < 0.35) (M.fx = M.fx || []).push({ x: b.x + (fxRand() - 0.5) * 10, y: by + (fxRand() - 0.5) * 10, vx: 0, vy: -0.2, t: 22, c: fxRand() < 0.5 ? '#E8E0FF' : '#B59AE0' });
  if (M.fx && M.fx.length) { M.fx.forEach((q) => { q.x += q.vx; q.y += q.vy; q.t--; ctx.globalAlpha = q.t / 22; ctx.fillStyle = q.c; ctx.beginPath(); ctx.arc(q.x, q.y, 1.8, 0, Math.PI * 2); ctx.fill(); }); ctx.globalAlpha = 1; M.fx = M.fx.filter((q) => q.t > 0); }
  if (GLOW[bl]) { ctx.save(); ctx.shadowColor = GLOW[bl]; ctx.shadowBlur = 12; }
  ctx.fillStyle = { gold: '#E2CB95', night: '#EAF4FF', leather: '#9A6B3F', ice: '#DDF2FF', comet: '#FFD9A0', galaxy: '#7E62C8' }[bl] || '#F7F5F0'; ctx.beginPath(); ctx.arc(b.x, by, BR * (1 + bz / 70), 0, Math.PI * 2); ctx.fill();
  if (GLOW[bl]) ctx.restore();
  ctx.strokeStyle = bl === 'gold' ? 'rgba(122,94,34,0.8)' : 'rgba(20,26,38,0.6)'; ctx.lineWidth = 1; ctx.stroke();
  /* labels */
  if (M.label && !M.label.fixed && M.label.x != null) {
    const a = Math.min(1, M.label.t / 20);
    ctx.font = '600 12px Inter, sans-serif'; ctx.textAlign = 'center';
    const tw = ctx.measureText(M.label.text).width + 18, lx = clamp(M.label.x, P.x + tw / 2, P.r - tw / 2), ly = clamp(M.label.y - 30, P.y + 14, P.b - 10);
    ctx.fillStyle = 'rgba(15,21,34,' + 0.8 * a + ')'; roundRect(ctx, lx - tw / 2, ly - 13, tw, 22, 11); ctx.fill();
    ctx.fillStyle = 'rgba(241,230,207,' + a + ')'; ctx.fillText(M.label.text, lx, ly + 2);
  }
  if (M.label && M.label.fixed) {
    ctx.font = '600 13px Inter, sans-serif'; ctx.textAlign = 'center';
    const tw = ctx.measureText(M.label.text).width + 26;
    ctx.fillStyle = 'rgba(15,21,34,0.82)'; roundRect(ctx, W / 2 - tw / 2, P.b + 14, tw, 26, 13); ctx.fill();
    ctx.fillStyle = '#F1E6CF'; ctx.fillText(M.label.text, W / 2, P.b + 31);
  }
  drawCaption(ctx);
  drawParts(ctx);
  if (M.flash > 0) { ctx.fillStyle = 'rgba(241,230,207,' + M.flash * 0.012 + ')'; ctx.fillRect(0, 0, W, H); }
  if (M.banner) {
    const t = M.banner.t, a = Math.min(1, t / 20);
    ctx.fillStyle = 'rgba(15,21,34,' + 0.55 * a + ')'; ctx.fillRect(0, H / 2 - 56, W, 112);
    ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(241,230,207,' + a + ')';
    ctx.font = '700 52px "Space Grotesk", sans-serif'; ctx.fillText(M.banner.text.toUpperCase(), W / 2 + (M.banner.card ? 22 : 0), H / 2 + 8);
    if (M.banner.card) { const tw = ctx.measureText(M.banner.text.toUpperCase()).width; const cx0 = W / 2 - tw / 2 - 14; const cols = M.banner.card === 'yellow' ? ['#F2C94C'] : M.banner.card === 'second' ? ['#F2C94C', '#D64545'] : ['#D64545']; cols.forEach((c, k) => { ctx.save(); ctx.translate(cx0 - k * 14 + (cols.length - 1) * 7, H / 2 - 10); ctx.rotate(-0.12 + k * 0.2); ctx.globalAlpha = a; ctx.fillStyle = c; roundRect(ctx, -15, -22, 30, 42, 4); ctx.fill(); ctx.restore(); }); ctx.globalAlpha = 1; }
    if (M.banner.sub) { ctx.font = '500 15px Inter, sans-serif'; ctx.fillStyle = 'rgba(237,239,243,' + 0.8 * a + ')'; ctx.fillText(M.banner.sub, W / 2, H / 2 + 36); }
  }
}
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

/* penalties after a drawn cup tie: quick shootout result */
function quickShootout(h, a) {
  let g = [0, 0];
  for (let r = 0; r < 5; r++) { if (Math.random() < 0.72 + (h - 70) / 300) g[0]++; if (Math.random() < 0.72 + (a - 70) / 300) g[1]++; }
  while (g[0] === g[1]) { const x = Math.random() < 0.72, y = Math.random() < 0.72; g[0] += x; g[1] += y; }
  return g;
}

