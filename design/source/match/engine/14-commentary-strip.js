/* ═══ live commentary strip on the canvas ═══ */
function drawCaption(ctx) {
  const cc = M.cc; if (!cc) return;
  cc.n = Math.min(cc.text.length, cc.n + 1.6); cc.age++;
  const fade = cc.age > 420 ? Math.max(0, 1 - (cc.age - 420) / 40) : 1; if (fade <= 0) return;
  ctx.save(); ctx.globalAlpha = fade; ctx.translate(8, 6); ctx.scale(1.3, 1.3); ctx.translate(-8, -6);
  ctx.font = '500 11px Inter, sans-serif';
  let txt = cc.text.slice(0, Math.floor(cc.n)); const maxW = 400;
  while (ctx.measureText(txt).width > maxW && txt.length > 4) txt = txt.slice(1);
  const w = Math.min(maxW, ctx.measureText(cc.text).width) + 66;
  const col = cc.kind === 'goal' ? '#E2CB95' : cc.kind === 'card' ? '#F2C94C' : '#F1E6CF';
  ctx.fillStyle = 'rgba(10,14,22,0.86)'; roundRect(ctx, 8, 6, w, 24, 12); ctx.fill();
  ctx.strokeStyle = cc.kind === 'goal' ? 'rgba(226,203,149,0.6)' : 'rgba(241,230,207,0.18)'; ctx.lineWidth = 1; ctx.stroke();
  /* mic and a pulsing live dot */
  const pulse = 0.5 + 0.5 * Math.sin(Date.now() / 220);
  ctx.fillStyle = 'rgba(214,69,69,' + (0.5 + pulse * 0.5) + ')'; ctx.beginPath(); ctx.arc(22, 18, 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#C9CFDA'; roundRect(ctx, 31, 11, 6, 10, 3); ctx.fill(); ctx.strokeStyle = '#C9CFDA'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(34, 17, 5, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke(); ctx.beginPath(); ctx.moveTo(34, 22); ctx.lineTo(34, 25); ctx.stroke();
  ctx.fillStyle = col; ctx.textAlign = 'left'; ctx.fillText(txt, 46, 22);
  if (cc.n < cc.text.length && Math.floor(Date.now() / 260) % 2) { ctx.fillRect(46 + ctx.measureText(txt).width + 2, 12, 1.5, 12); }
  ctx.restore();
}
function drawParts(ctx) {
  if (M.bolt && M.bolt.t > 0) {
    const bt = M.bolt; bt.t--; const R2 = seeded(Math.floor(bt.seed * 1e6) + Math.floor(bt.t / 6));
    ctx.save(); ctx.globalAlpha = Math.min(1, bt.t / 30); ctx.strokeStyle = '#EAF4FF'; ctx.shadowColor = 'rgba(170,210,255,0.95)'; ctx.shadowBlur = 16; ctx.lineWidth = 3;
    for (let k = 0; k < 2; k++) { let x = bt.x + (k ? 40 : -30), y = 0; ctx.beginPath(); ctx.moveTo(x, y); while (y < P.cy) { x += (R2() - 0.5) * 50; y += 30 + R2() * 30; ctx.lineTo(x, y); } ctx.stroke(); }
    ctx.restore(); if (bt.t <= 0) M.bolt = null;
  }
  if (M.crown && M.crown.t > 0) {
    const c = M.crown; c.t--; const a = Math.min(1, c.t / 30), lift = (160 - c.t) * 0.25, x = c.x, y = c.y - 30 - lift;
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = '#E2CB95'; ctx.shadowColor = 'rgba(226,203,149,0.9)'; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.moveTo(x - 16, y + 8); ctx.lineTo(x - 16, y - 6); ctx.lineTo(x - 8, y + 1); ctx.lineTo(x, y - 10); ctx.lineTo(x + 8, y + 1); ctx.lineTo(x + 16, y - 6); ctx.lineTo(x + 16, y + 8); ctx.closePath(); ctx.fill();
    ctx.restore(); if (c.t <= 0) M.crown = null;
  }
  if (M.parts && M.parts.length) M.parts.forEach((q) => { if (q.d > 0) return; ctx.globalAlpha = Math.min(1, q.t / 40); ctx.fillStyle = q.c; if (q.fw) { ctx.beginPath(); ctx.arc(q.x, q.y, 2.2, 0, Math.PI * 2); ctx.fill(); } else { ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.long ? Math.sin(q.r) * 0.6 : q.r); if (q.long) ctx.fillRect(-1.5, -9, 3, 18); else ctx.fillRect(-3, -1.5, 6, 3); ctx.restore(); } ctx.globalAlpha = 1; });
}
