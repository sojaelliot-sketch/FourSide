/* ═══ step ═══ */
function step() {
  M.ripples.forEach((r) => { r.t--; }); M.ripples = M.ripples.filter((r) => r.t > 0);
  if (M.flash > 0) M.flash--;
  if (M.cheer && --M.cheer.t <= 0) M.cheer = null;
  if (M.parts && M.parts.length) { M.parts.forEach((q) => { if (q.d > 0) { q.d--; return; } q.x += q.vx; q.y += q.vy; if (q.fw) { q.vx *= 0.96; q.vy = q.vy * 0.96 + 0.04; } else q.r += 0.15; q.t--; }); M.parts = M.parts.filter((q) => q.t > 0); }
  if (M.label && --M.label.t <= 0) M.label = null;
  if (M.psTags && M.psTags.length) M.psTags = M.psTags.filter((q) => --q.t > 0);
  if (M.banner && --M.banner.t <= 0) M.banner = null;
  if (M.cardEv && M.cardEv.passive && ++M.cardEv.t > 110) M.cardEv = null;
  if (M.state === 'shootout') { shootoutStep(); return; }
  if (M.state === 'half' && M.htWait) { return; }
  if (M.state === 'goal' || M.state === 'half' || M.state === 'end') { M.hold--; handleHold(); return; }
  if (M.state === 'kickoff') {
    M.hold--;
    if (M.hold <= 0) {
      M.state = 'play'; const t = M.kicker;
      const mate = M.players.filter((q) => q.team === t.team && q.role !== 'GK' && q !== t && live(q)).sort((a, c) => dHypot(a.x - t.x, a.y - t.y) - dHypot(c.x - t.x, c.y - t.y))[0];
      M.ball.owner = t; if (mate) passTo(t, mate, false);
    } else { M.players.forEach((p) => { if (p !== M.kicker) { const h = homeSpot(p); seek(p, Math.max(Math.min(h.x, p.team === 0 ? P.cx - 10 : 1e9), p.team === 1 ? P.cx + 10 : -1e9), h.y, 0.5); } integrate(p); }); return; }
  }
  if (M.state === 'set') { refFollow(); setPieceStep(); return; }
  if (M.state === 'card') { cardStep(); return; }
  if (M.state === 'pen') { refFollow(); penaltyStep(); return; }

  M.min += MINPF;
  if (M.min >= M.aiCheck) { M.aiCheck += 5; aiManager(); refreshTac(0); refreshTac(1); }
  const b = M.ball;
  M.players.forEach((p) => { p.marked = false; });
  M.players.forEach((p) => {
    if (!live(p)) return;
    if (p.cd > 0) p.cd--;
    if (p.beaten > 0) p.beaten--;
    if (p.hold > 0) { p.hold--; if (p.hold === 0 && b.owner === p) gkDistribute(p); }
    if (p.wind && b.owner !== p) p.wind = null;   /* lost it, passed it or it was blocked: the wind-up ring goes with it (phase 10 fix: it used to stay and flicker) */
    if (p.wind) {
      p.wind.t++; p.wind.bar = Math.min(1, p.wind.t / p.wind.max);
      const closed = M.players.some((q) => q.team !== p.team && live(q) && dHypot(q.x - p.x, q.y - p.y) < 17);
      if (closed && Math.random() < (p.wind.type === 'power' ? 0.42 : 0.3)) { p.wind = null; const o = bestOut(p); if (o) passTo(p, o, false); else clearIt(p); }
      else if (p.wind.t >= p.wind.max && b.owner === p) releaseShot(p);
    }
    if (--p.think <= 0) { think(p); p.think = Math.max(3, rint(5, 13) - Math.round(p.tac / 25) - Math.round(tacOf(p.team).tempo * 3) - Math.round(tacOf(p.team).und * 2) - Math.round(liftOf(p.team) * 2)); }
    if (b.owner === p && p.role !== 'GK') {
      if (p.skill && p.skill.t-- > 0) seek(p, p.skill.x, p.skill.y, 1.16);   /* bursting past his man */
      else { p.skill = null; p.tgt = p.tgt || { x: goalX(p.team), y: P.cy }; seek(p, p.tgt.x, p.tgt.y, p.wind ? 0.45 : 0.98); }
    } else if (p.skill) p.skill = null;
    if ((b.owner !== p || p.role === 'GK') && p.tgt) {
      let boost = p.beaten > 0 ? 0.55 : 1;   /* just been beaten: turning to chase */
      if (p.role === 'GK' && p.dive > 0) { const gq = 0.25 + (p.gk / 99) * 0.75; boost = 1.0 + gq * gq * 1.35 + pf(p, 'reflex') * 0.6;   /* even a poor keeper can still get across */ p.dive--; }
      if (!b.owner && dHypot(b.x - p.x, b.y - p.y) < 130) boost = 1.08;
      seek(p, p.tgt.x, p.tgt.y, boost);
    }
    integrate(p);
  });
  separate();
  gkShield();
  refFollow();
  ballStep();
  contest();
  if (M.counter && M.counter.t > 0) M.counter.t--;
  if (b.owner) M.poss[b.owner.team]++; else if (b.lastTouch) M.poss[b.lastTouch.team]++;
  clockCheck();
}
/* a keeper with the ball in his hands has a small invisible shield: nobody may run at him and press him (Dogara, phase 10) */
const GK_SHIELD = 46;
function gkShield() {
  const g = M.ball.owner;
  if (!g || g.role !== 'GK' || !(g.hold > 0)) return;
  M.players.forEach((q) => {
    if (q.team === g.team || !live(q)) return;
    const dx = q.x - g.x, dy = q.y - g.y, d = dHypot(dx, dy);
    if (d >= GK_SHIELD) return;
    const ux = d > 0.01 ? dx / d : -dirOf(g.team), uy = d > 0.01 ? dy / d : 0;
    q.x = g.x + ux * GK_SHIELD; q.y = g.y + uy * GK_SHIELD;
    const vin = q.vx * ux + q.vy * uy; if (vin < 0) { q.vx -= vin * ux; q.vy -= vin * uy; }
  });
}
function gkDistribute(p) {
  const T = tacOf(p.team);
  const fw = mates(p).filter((q) => q.role !== 'GK').sort((a, c) => prog(p, c) - prog(p, a))[0];
  if (fw && Math.random() < T.gkLong * 0.8 + T.direct * 0.3) { passTo(p, fw, true); return; }
  const o = bestOut(p);
  if (o) passTo(p, o, dHypot(o.x - p.x, o.y - p.y) > 235); else clearIt(p);
}
function rotateV(b, s) { const c = dCos(s), n = dSin(s); const vx = b.vx * c - b.vy * n; b.vy = b.vx * n + b.vy * c; b.vx = vx; }
function ballStep() {
  const b = M.ball;
  if (b.owner) {
    const p = b.owner;
    const tx = p.x + p.fx * 13, ty = p.y + p.fy * 13;
    b.vx = tx - b.x; b.vy = ty - b.y;
    b.x = lerp(b.x, tx, 0.5); b.y = lerp(b.y, ty, 0.5); b.z = 0; b.vz = 0; b.spin = 0;
    if (p.role === 'GK' && p.hold === 0) p.hold = rint(24, 46);
  } else {
    if (b.spin) { rotateV(b, b.spin); b.spin *= 0.996; }
    b.x += b.vx; b.y += b.vy; b.vx *= 0.9845; b.vy *= 0.9845;
    b.z += b.vz; b.vz -= 0.3;
    if (b.z <= 0) { b.z = 0; b.spin *= 0.4; if (b.vz < -0.9) b.vz = -b.vz * 0.44; else b.vz = 0; if (dHypot(b.vx, b.vy) < 3) b.cross = false; }
    if (Math.abs(b.vx) < 0.05 && Math.abs(b.vy) < 0.05) { b.vx *= 0.9; b.vy *= 0.9; }
    bounds();
  }
  b.trail.push({ x: b.x, y: b.y, z: b.z });
  if (b.trail.length > 18) b.trail.shift();
}
function bounds() {
  const b = M.ball, lt = b.lastTouch;
  if (M.state !== 'play' && M.state !== 'pen') return;
  if (b.y < P.y - 2 || b.y > P.b + 2) {
    const team = lt ? 1 - lt.team : 0;
    return restart('throw', team, clamp(b.x, P.x + 24, P.r - 24), b.y < P.cy ? P.y : P.b);
  }
  const mouth = Math.abs(b.y - P.cy) < GH / 2 - 2;
  const post = Math.abs(Math.abs(b.y - P.cy) - GH / 2) < 6;
  for (const side of [0, 1]) {
    const gx = goalX(side);
    const past = side === 0 ? b.x > P.r - BR : b.x < P.x + BR;
    if (!past) continue;
    if (mouth && b.z < 24) { if ((side === 0 && b.x > P.r + 6) || (side === 1 && b.x < P.x - 6)) { goalScored(side); return; } }
    else if (post && Math.abs(b.vx) > 3 && b.z < 26) { b.vx = -b.vx * 0.7; b.vy += rnd(2, -2); b.spin = 0; feed('Off the post!', 'big'); M.ripples.push({ x: b.x, y: b.y, t: 24 }); M.label = { text: 'Woodwork', x: b.x, y: b.y, t: 60 }; }
    else {
      if (shotMissed(side)) {}
      if (lt && lt.team !== side) { M.corners[side]++; return restart('corner', side, gx - dirOf(side) * 6, b.y < P.cy ? P.y + 6 : P.b - 6); }
      return restart('goalkick', 1 - side, gx - dirOf(side) * 40, P.cy + (b.y < P.cy ? -38 : 38));
    }
  }
}
function shotMissed(side) {
  const b = M.ball;
  if (b.shot && b.shot.dbg) b.shot.dbg.res = b.z > 20 ? 'over' : 'wide';
  if (b.shot && b.shot.by.team === side) { feed(pick([b.z > 20 ? 'Over the bar.' : 'Wide of the post.', 'Just wide.', 'Off target.'])); b.shot = null; }
  return false;
}

