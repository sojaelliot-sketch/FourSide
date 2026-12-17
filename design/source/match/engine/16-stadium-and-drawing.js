/* ═══ your stadium around the pitch ═══ */
function drawStadium(ctx) {
  const st = M.cfg.stadium || M.cfg.home.stadium || { tier: 2, name: '', deco: [] };
  if (st.fourside) { drawFoursideStadium(ctx, st); return; }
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
/* ═══ the Fourside Stadium: the public home of every final. Neutral ground: each stand is split between the two sets of fans,
   a gold-rimmed bowl, the name on the roof, tifos at both ends, a giant screen, the crest in the centre circle ═══ */
function drawFoursideStadium(ctx, st) {
  const T = M.teams, R = seeded(hashStr('fourside-final'));
  const GOLD = '#E2CB95';
  const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0B101A'); bg.addColorStop(1, '#101726');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const home = [T[0].kit.c1, T[0].kit.c2, T[0].kit.trim || '#F1E6CF', '#C9CFDA'], away = [T[1].kit.c1, T[1].kit.c2, T[1].kit.trim || '#F1E6CF', '#C9CFDA'];
  const top = P.y - 12, side = P.x - 12;
  const block = (x0, y0, x1, y1, cols, dens, step) => {
    ctx.fillStyle = '#1B2130'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    for (let y = y0 + step / 2; y < y1; y += step) {
      ctx.fillStyle = 'rgba(226,203,149,0.05)'; ctx.fillRect(x0, y + step / 2 - 0.5, x1 - x0, 1);
      for (let x = x0 + step / 2; x < x1; x += step) {
        if (R() > dens) continue;
        ctx.fillStyle = cols[Math.floor(R() * cols.length)]; ctx.globalAlpha = 0.55 + R() * 0.4;
        ctx.beginPath(); ctx.arc(x + (R() - 0.5) * 2, y + (R() - 0.5) * 2, step * 0.34, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  };
  /* long stand: home fans left of halfway, away fans right; ends: one each; the bottom stands either side of the dugouts */
  block(0, 0, P.cx, top, home, 0.98, 7); block(P.cx, 0, W, top, away, 0.98, 7);
  block(0, top, side, P.b + 12, home, 0.98, 7); block(W - side, top, W, P.b + 12, away, 0.98, 7);
  block(0, P.b + 12, P.cx - 230, H, home, 0.98, 7); block(P.cx + 230, P.b + 12, W, H, away, 0.98, 7);
  /* tifos at both ends: FINAL in each side's colours */
  [[0, home], [1, away]].forEach(([t, cols]) => {
    const x0 = t === 0 ? 2 : W - side + 2, w = side - 4;
    for (let i = 0; i < 10; i++) { ctx.fillStyle = i % 2 ? cols[0] : cols[1]; ctx.globalAlpha = 0.82; ctx.fillRect(x0, P.cy - 150 + i * 30, w, 30); }
    ctx.globalAlpha = 1;
    ctx.save(); ctx.translate(x0 + w / 2, P.cy); ctx.rotate(t === 0 ? -Math.PI / 2 : Math.PI / 2);
    ctx.fillStyle = 'rgba(15,21,34,0.82)'; ctx.font = '700 15px "Space Grotesk", sans-serif'; ctx.textAlign = 'center'; ctx.fillText('FINAL · ' + T[t].short, 0, 5); ctx.restore();
  });
  /* the gold rim of the bowl */
  ctx.strokeStyle = 'rgba(226,203,149,0.55)'; ctx.lineWidth = 2; ctx.strokeRect(side - 2, top - 2, W - 2 * side + 4, P.b + 14 - top + 4);
  ctx.strokeStyle = 'rgba(226,203,149,0.18)'; ctx.lineWidth = 6; ctx.strokeRect(side - 6, top - 6, W - 2 * side + 12, P.b + 22 - top);
  /* the roof with the name in gold */
  const rf = ctx.createLinearGradient(0, 0, 0, 20); rf.addColorStop(0, 'rgba(0,0,0,0.7)'); rf.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = rf; ctx.fillRect(0, 0, W, 20);
  ctx.fillStyle = 'rgba(11,16,26,0.86)'; roundRect(ctx, P.cx - 120, 3, 240, 20, 10); ctx.fill(); ctx.strokeStyle = GOLD; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = GOLD; ctx.font = '700 11px "Space Grotesk", sans-serif'; ctx.textAlign = 'center'; ctx.fillText('F O U R S I D E   S T A D I U M', P.cx, 17);
  /* floodlight towers: four big ones */
  [[8, 8], [W - 8, 8], [8, H - 8], [W - 8, H - 8]].forEach(([x, y]) => { const g = ctx.createRadialGradient(x, y, 2, x, y, 120); g.addColorStop(0, 'rgba(255,248,228,0.5)'); g.addColorStop(1, 'rgba(255,248,228,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 120, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#FFF8E4'; ctx.fillRect(x - 6, y - 3, 12, 6); });
  /* the giant screen */
  ctx.fillStyle = '#070A11'; roundRect(ctx, W - 176, 26, 150, 34, 5); ctx.fill(); ctx.strokeStyle = 'rgba(226,203,149,0.6)'; ctx.stroke();
  ctx.fillStyle = GOLD; ctx.font = '600 9px Inter, sans-serif'; ctx.textAlign = 'center'; ctx.fillText((M.cfg.final || 'THE FINAL').toUpperCase().slice(0, 30), W - 101, 40);
  ctx.fillStyle = 'rgba(241,230,207,0.8)'; ctx.fillText(T[0].short + '  v  ' + T[1].short, W - 101, 53);
  /* boards: gold FOURSIDE FINAL */
  ctx.fillStyle = '#0F1522'; ctx.fillRect(P.x, P.y - 10, P.w, 6); ctx.fillRect(P.x, P.b + 4, P.cx - 240 - P.x, 6); ctx.fillRect(P.cx + 240, P.b + 4, P.r - P.cx - 240, 6);
  ctx.fillStyle = GOLD; ctx.font = '700 6px "Space Grotesk", sans-serif'; ctx.textAlign = 'center';
  for (let x = P.x + 40; x < P.r; x += 120) ctx.fillText(((x / 120) | 0) % 2 ? 'FOURSIDE' : 'THE FINAL', x, P.y - 5);
  /* name plate */
  ctx.fillStyle = 'rgba(11,16,26,0.9)'; roundRect(ctx, 6, H - 22, 250, 18, 9); ctx.fill(); ctx.strokeStyle = 'rgba(226,203,149,0.5)'; ctx.stroke();
  ctx.fillStyle = GOLD; ctx.font = '500 9px Inter, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('Fourside Stadium · ' + (st.cap || '60,000') + ' · home of every final', 14, H - 10);
  [0, 1].forEach((t) => { const x0 = t === 0 ? P.cx - 220 : P.cx + 60; ctx.fillStyle = 'rgba(10,14,22,0.92)'; roundRect(ctx, x0, P.b + 8, 160, 22, 6); ctx.fill(); ctx.strokeStyle = 'rgba(226,203,149,0.35)'; ctx.lineWidth = 1; ctx.stroke(); });
  ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(226,203,149,0.35)'; ctx.strokeRect(P.cx - 230, P.b + 4, 460, 46); ctx.setLineDash([]);
  drawPitch(ctx, true);
}
/* finals only, every frame: pyro at the corners at kick-off, after goals and at full time, gold confetti for the champions */
function drawFinalFx(ctx) {
  if (!M.cfg.final || M.shootout) return;
  const fx = M.finFx || (M.finFx = { pyro: 0, conf: [], lastGoals: 0, ko: false, ft: false });
  const goals = M.score[0] + M.score[1];
  if (!fx.ko && M.state !== 'countdown' && M.state !== 'kickoff') { fx.ko = true; fx.pyro = 150; }
  if (goals > fx.lastGoals) { fx.lastGoals = goals; fx.pyro = 120; }
  if (M.ended && !fx.ft) { fx.ft = true; fx.pyro = 260; fx.confT = 600; }
  if (fx.pyro > 0) {
    fx.pyro--;
    const a = Math.min(1, fx.pyro / 30);
    [[P.x - 4, P.y - 4], [P.r + 4, P.y - 4], [P.x - 4, P.b + 4], [P.r + 4, P.b + 4], [P.cx - 260, P.y - 6], [P.cx + 260, P.y - 6]].forEach(([x, y], i) => {
      const h = (28 + 14 * Math.sin(Date.now() / 60 + i * 1.9) + fxRand() * 10) * a;
      const g = ctx.createLinearGradient(x, y, x, y - h); g.addColorStop(0, 'rgba(255,240,200,' + 0.95 * a + ')'); g.addColorStop(0.35, 'rgba(255,150,60,' + 0.85 * a + ')'); g.addColorStop(1, 'rgba(255,90,40,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - 6, y); ctx.quadraticCurveTo(x - 3, y - h * 0.6, x, y - h); ctx.quadraticCurveTo(x + 3, y - h * 0.6, x + 6, y); ctx.fill();
    });
  }
  if (fx.confT > 0) {
    fx.confT--;
    if (fx.conf.length < 260) for (let i = 0; i < 4; i++) fx.conf.push({ x: fxRand() * W, y: -6, vx: (fxRand() - 0.5) * 0.8, vy: 0.9 + fxRand() * 1.4, r: fxRand() * Math.PI, c: fxRand() < 0.6 ? '#E2CB95' : fxRand() < 0.5 ? '#F1E6CF' : M.teams[M.score[0] >= M.score[1] ? 0 : 1].kit.c1 });
  }
  fx.conf.forEach((q) => { q.x += q.vx + Math.sin(q.y / 30) * 0.4; q.y += q.vy; q.r += 0.08; ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.r); ctx.fillStyle = q.c; ctx.fillRect(-3, -1.5, 6, 3); ctx.restore(); });
  fx.conf = fx.conf.filter((q) => q.y < H + 8);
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
function drawPitch(ctx, fin) {
  const stripes = 12, sw = P.w / stripes, pc = fin ? ['#24492F', '#2B5637'] : PITCHES[LOOK().pitch] || PITCHES.classic;
  for (let i = 0; i < stripes; i++) { ctx.fillStyle = i % 2 ? pc[0] : pc[1]; ctx.fillRect(P.x + i * sw, P.y, sw + 0.5, P.h); }
  if (fin) {
    /* final-day mowing: a checkerboard over the stripes, and the Fourside crest in the centre circle */
    ctx.fillStyle = 'rgba(255,255,255,0.025)'; for (let i = 0; i < stripes; i++) for (let j = 0; j < 8; j++) if ((i + j) % 2) ctx.fillRect(P.x + i * sw, P.y + (j * P.h) / 8, sw, P.h / 8);
    ctx.save(); ctx.globalAlpha = 0.16; ctx.fillStyle = '#E2CB95'; ctx.font = '700 34px "Space Grotesk", sans-serif'; ctx.textAlign = 'center'; ctx.fillText('FS', P.cx, P.cy + 12); ctx.restore();
  }
  const g = ctx.createRadialGradient(P.cx, P.cy, 80, P.cx, P.cy, 620); g.addColorStop(0, 'rgba(255,255,255,0.03)'); g.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = g; ctx.fillRect(P.x, P.y, P.w, P.h);
  ctx.strokeStyle = 'rgba(241,230,207,0.62)'; ctx.lineWidth = 2;
  ctx.strokeRect(P.x, P.y, P.w, P.h);
  ctx.beginPath(); ctx.moveTo(P.cx, P.y); ctx.lineTo(P.cx, P.b); ctx.stroke();
  ctx.beginPath(); ctx.arc(P.cx, P.cy, 62, 0, Math.PI * 2); ctx.stroke();
  if (fin) { ctx.save(); ctx.strokeStyle = 'rgba(226,203,149,0.55)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(P.cx, P.cy, 68, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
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
  drawFinalFx(ctx);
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
    const spd = dHypot(p.vx, p.vy);
    if (p.pace >= 84 && spd > 3.1) {   /* a quick player at full tilt leaves a streak: you can see who has the legs */
      const ux = p.vx / spd, uy = p.vy / spd, len = 10 + (spd - 3.1) * 9;
      ctx.strokeStyle = 'rgba(241,230,207,0.22)'; ctx.lineWidth = 2;
      for (const off of [-4, 0, 4]) { ctx.beginPath(); ctx.moveTo(p.x - ux * PR - uy * off, p.y - uy * PR + ux * off); ctx.lineTo(p.x - ux * (PR + len) - uy * off, p.y - uy * (PR + len) + ux * off); ctx.stroke(); }
    }
    ctx.fillStyle = k.c1; ctx.beginPath(); ctx.arc(p.x, p.y, PR, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(p.x, p.y, PR, 0, Math.PI * 2); ctx.clip(); ctx.fillStyle = k.c2; ctx.fillRect(p.x - 3, p.y - PR, 6, PR * 2); ctx.restore();
    ctx.strokeStyle = k.trim || '#F1E6CF'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, PR, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = k.trim || '#F1E6CF'; ctx.beginPath(); ctx.arc(p.x + p.fx * (PR - 2.5), p.y + p.fy * (PR - 2.5), 2.2, 0, Math.PI * 2); ctx.fill();
    if (p.card >= 1) { ctx.fillStyle = '#F2C94C'; roundRect(ctx, p.x + PR - 3, p.y - PR - 6, 6, 9, 1); ctx.fill(); }
    if (p.sentOff) { ctx.fillStyle = '#D64545'; roundRect(ctx, p.x + PR + 4, p.y - PR - 6, 6, 9, 1); ctx.fill(); }
    ctx.font = '500 10px Inter, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(237,239,243,' + (b.owner === p ? 0.95 : 0.55) + ')';
    ctx.fillText(p.short, p.x, p.y + PR + 13);
    if (p.wind && M.ball.owner === p) {   /* the shot bar: fills once, coloured by the shot power the manager picked */
      const wc = ['#9CCB9F', '#E2CB95', '#E8A07A', '#E07A7A'][p.wind.lv == null ? 1 : p.wind.lv];
      ctx.strokeStyle = 'rgba(15,21,34,0.55)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(p.x, p.y, PR + 9, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = wc; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, PR + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(p.wind.bar, 0, 1)); ctx.stroke();
    }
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
  /* PlayStyle tags: gold, over the player whose PlayStyle just did its job */
  (M.psTags || []).forEach((q) => {
    const a = Math.min(1, q.t / 16, (80 - q.t + 4) / 8);
    ctx.font = '700 10px Inter, sans-serif'; ctx.textAlign = 'center';
    const tx = '✦ ' + q.text, tw = ctx.measureText(tx).width + 14, lx = clamp(q.p.x, P.x + tw / 2, P.r - tw / 2), ly = clamp(q.p.y - 24 - (80 - q.t) * 0.12, P.y + 10, P.b - 8);
    ctx.fillStyle = 'rgba(226,203,149,' + 0.92 * a + ')'; roundRect(ctx, lx - tw / 2, ly - 10, tw, 16, 8); ctx.fill();
    ctx.fillStyle = 'rgba(20,26,38,' + a + ')'; ctx.fillText(tx, lx, ly + 2);
  });
  /* labels */
  if (M.label && !M.label.fixed && M.label.x != null) {
    const a = Math.min(1, M.label.t / 20);
    ctx.font = '600 12px Inter, sans-serif'; ctx.textAlign = 'center';
    const tw = ctx.measureText(M.label.text).width + 18, lx = clamp(M.label.x, P.x + tw / 2, P.r - tw / 2), ly = clamp(M.label.y - 30, P.y + 14, P.b - 10);
    ctx.fillStyle = 'rgba(15,21,34,' + 0.8 * a + ')'; roundRect(ctx, lx - tw / 2, ly - 13, tw, 22, 11); ctx.fill();
    if (M.label.cls === 'top') { ctx.strokeStyle = 'rgba(226,203,149,' + a + ')'; ctx.lineWidth = 1.5; roundRect(ctx, lx - tw / 2, ly - 13, tw, 22, 11); ctx.stroke(); }   /* a top player's moment: gold edge */
    ctx.fillStyle = M.label.cls === 'top' ? 'rgba(226,203,149,' + a + ')' : M.label.cls === 'bad' ? 'rgba(224,150,140,' + a + ')' : 'rgba(241,230,207,' + a + ')'; ctx.fillText(M.label.text, lx, ly + 2);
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
  /* the chant: a banner of the words over the singing end, and scarves in the stand while they sing */
  const ce = M.chantEv;
  if (ce && M.min < ce.min + 1.6) {
    const k = clamp((M.min - ce.min) / 0.15, 0, 1) * clamp((ce.min + 1.6 - M.min) / 0.3, 0, 1);
    const bx = ce.t === 0 ? P.x + P.w * 0.27 : P.x + P.w * 0.73, by = P.y + 30;
    ctx.save(); ctx.globalAlpha = k; ctx.font = '500 13px "Space Grotesk", Inter, sans-serif'; ctx.textAlign = 'center';
    const txt = '\u266A ' + ce.txt + ' \u266A', w = Math.min(P.w * 0.5, ctx.measureText(txt).width + 28);
    ctx.fillStyle = 'rgba(15,21,34,0.88)'; roundRect(ctx, bx - w / 2, by - 13, w, 24, 12); ctx.fill();
    ctx.strokeStyle = '#E2CB95'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = '#F1E6CF'; ctx.fillText(txt.length > 60 ? txt.slice(0, 58) + '\u2026' : txt, bx, by + 4); ctx.restore();
  }
  for (let t = 0; t < 2; t++) if (M.lift && M.min < M.lift[t]) {
    const kit = M.teams[t].kit || {}, col = kit.primary || kit.a || '#E2CB95', sx0 = t === 0 ? P.x - 34 : P.x + P.w + 22;
    ctx.save(); ctx.globalAlpha = 0.6; ctx.fillStyle = col;
    for (let i = 0; i < 16; i++) { const sy = P.y + 24 + i * ((P.h - 48) / 16), sx = sx0 + Math.sin(M.min * 40 + i * 0.9) * 4; ctx.fillRect(sx, sy, 12, 3); }
    ctx.restore();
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

