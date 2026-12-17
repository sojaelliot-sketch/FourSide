/* ═══ steering ═══ */
function seek(p, tx, ty, boost) {
  const T = tacOf(p.team);
  const dx = tx - p.x, dy = ty - p.y, d = dHypot(dx, dy) || 1;
  const stam = 0.7 + 0.3 * (p.stam / 100);   /* tired legs are slow legs */
  const counter = M.counter && M.counter.team === p.team && M.counter.t > 0 ? 1.06 + T.counter * 0.16 : 1;
  const max = (1.8 + (p.pace / 99) * 1.8) * (boost || 1) * stam * counter * (1 + (d > 60 ? pf(p, 'speed') : 0)) * (1 + edgeOf(p.team) * 0.04) * (1 + liftOf(p.team) * 0.07);
  const acc = (0.085 + (p.pace / 99) * 0.085) * (1 + pf(p, 'accel')) * (p.role === 'GK' && p.dive > 0 ? 0.6 + (p.gk / 99) * 1.4 + pf(p, 'reflex') : 1);   /* a keeper's spring comes from his keeping */
  const want = Math.min(max, d * 0.26);
  p.vx += ((dx / d) * want - p.vx) * acc * 2.2; p.vy += ((dy / d) * want - p.vy) * acc * 2.2;
  const sp = dHypot(p.vx, p.vy);
  if (sp > max) { p.vx *= max / sp; p.vy *= max / sp; }
  p.run = sp;
  const chase = M.ball.owner && M.ball.owner.team !== p.team ? 1.35 : 1;   /* chasing the ball wears you down: the side without it tires first */
  const drain = (sp > 2.5 ? 0.012 : 0.004) * chase * (1 + T.press * 0.4) * T.drain * (1 - liftOf(p.team) * 0.45);
  p.stam = clamp(p.stam - drain * clamp(1.5 - p.fit / 80, 0.25, 0.95) * clamp(1 - pf(p, 'stamina'), 0.4, 1.3) + 0.0013, 22, 100);
}
function integrate(p) {
  p.x = clamp(p.x + p.vx, P.x - 14, P.r + 14); p.y = clamp(p.y + p.vy, P.y - 14, P.b + 14);
  const sp = dHypot(p.vx, p.vy);
  if (sp > 0.35) { p.fx = lerp(p.fx, p.vx / sp, 0.25); p.fy = lerp(p.fy, p.vy / sp, 0.25); }
  p.vx *= 0.995; p.vy *= 0.995;
}
function separate() {
  const L = M.players.filter(live);
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const a = L[i], c = L[j];
    const dx = c.x - a.x, dy = c.y - a.y, d = dHypot(dx, dy);
    if (d < PR * 2 && d > 0.01) { const push = (PR * 2 - d) / 2 / d; a.x -= dx * push; a.y -= dy * push; c.x += dx * push; c.y += dy * push; }
  }
}
function nearest(list, x, y, f) { let b = null, bd = 1e9; list.forEach((p) => { if (f && !f(p)) return; const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; b = p; } }); return b; }
function pressureAt(x, y, team) { let n = 0; M.players.forEach((p) => { if (p.team === team || !live(p)) return; const d = dHypot(p.x - x, p.y - y); if (d < 62) n += 1 - d / 62; }); return n; }
function laneBlocked(ax, ay, bx, by, team, tol) {
  const d = dHypot(bx - ax, by - ay), n = Math.max(2, Math.floor(d / 22));
  for (let i = 1; i < n; i++) { const t = i / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t; for (const q of M.players) if (q.team !== team && live(q) && dHypot(q.x - x, q.y - y) < (tol || 15)) return true; }
  return false;
}
const mates = (p) => M.players.filter((q) => q.team === p.team && q !== p && live(q));
const foes = (t) => M.players.filter((q) => q.team !== t && live(q));
const prog = (p, q) => (p.team === 0 ? (q.x - P.x) / P.w : (P.r - q.x) / P.w);
function lastLine(team) { /* deepest outfield defender of the other side, in our attacking direction */
  const opp = foes(team).filter((q) => q.role !== 'GK');
  if (!opp.length) return goalX(team);
  return team === 0 ? Math.max(...opp.map((q) => q.x)) : Math.min(...opp.map((q) => q.x));
}

