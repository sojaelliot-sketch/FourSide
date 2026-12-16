/* ═══ actions ═══ */
function kickBall(p, vx, vy, vz, spin) {
  const b = M.ball; b.owner = null; b.lastTouch = p; b.vx = vx; b.vy = vy; b.vz = vz || 0; b.spin = spin || 0; b.cross = false; b.shot = null;
  p.cd = 18; p.wall = false;
}
function xgOf(x, y, team) {
  const gx = goalX(team), d = dHypot(gx - x, P.cy - y);
  const ang = 1 - clamp(Math.abs(y - P.cy) / (GH * 2.2), 0, 1);
  return clamp((1 - d / 430) * (0.35 + 0.65 * ang), 0.01, 0.92) * 0.55;
}
function shotType(p, T, dg) {
  /* the player decides, by his type and the chance in front of him */
  const ss = p.shotStyle || 'all-round', r = Math.random();
  const wide = Math.abs(p.y - P.cy) > GH * 0.45;
  if (dg > 260) return ss === 'finesse' ? (r < 0.75 ? 'finesse' : 'power') : ss === 'power' ? (r < 0.85 ? 'power' : 'finesse') : (r < 0.55 ? 'power' : 'finesse');
  if (ss === 'finesse') return wide || r < 0.55 ? 'finesse' : r < 0.85 ? 'placed' : 'power';
  if (ss === 'power') return r < 0.6 ? 'power' : r < 0.9 ? 'placed' : 'finesse';
  if (wide && p.tech > 64 && r < 0.6) return 'finesse';
  return r < 0.28 ? 'power' : r < 0.58 ? 'finesse' : 'placed';
}
function beginShot(p, forced) {
  const T = tacOf(p.team);
  const dg = dHypot(goalX(p.team) - p.x, P.cy - p.y);
  const type = forced || shotType(p, T, dg);
  const power = clamp(0.55 + p.shoot / 160 + T.shoot * 0.2 + rnd(0.15, -0.05), 0.4, 1.25);
  const base = Math.round(13 - p.shoot / 16 - T.tempo * 3);
  p.wind = { t: 0, max: Math.max(5, base + (type === 'power' ? 7 : type === 'finesse' ? 2 : 0)), power, bar: 0, type };
}
function releaseShot(p, fk) {
  sfx('shot', 0.8);
  const b = M.ball, gx = goalX(p.team), w = p.wind || { power: 1, type: 'placed' };
  const T = tacOf(p.team), opT = tacOf(1 - p.team);
  const type = w.type;
  const mind = opT.mind ? 1.12 : 1;
  const setp = fk ? 1 - T.setp * 0.25 : 1;
  let aimY, errK, pwK, vz = 0, spin = 0;
  const near = b.y < P.cy ? -1 : 1;
  if (type === 'finesse') {
    aimY = P.cy - near * (GH / 2 - rnd(28, 15));
    errK = 0.6; pwK = 0.82;
  } else if (type === 'power') {
    aimY = P.cy + rnd(GH * 0.3, -GH * 0.3);
    errK = 1.45; pwK = 1.3; vz = rnd(1.4, 0);
  } else {
    aimY = P.cy + rnd(GH * 0.36, -GH * 0.36);
    errK = 1; pwK = 1;
  }
  const D = dHypot(gx - b.x, aimY - b.y);
  let a = dAtan2(aimY - b.y, gx - b.x);
  /* PlayStyles: each one only helps the shot it is about */
  const dgk = dHypot(gx - b.x, P.cy - b.y);
  const help = (type === 'finesse' ? pf(p, 'finesse') : 0) + (type === 'power' ? pf(p, 'power') : 0) + (fk ? pf(p, 'deadball') : 0)
    + (dgk < 170 ? pf(p, 'close') : 0) + (dgk > 290 ? pf(p, 'long') : 0) + (w.volley ? pf(p, 'volley') : 0) + clutchK(p);
  const err = (1 - p.shoot / 99) * 0.2 * (0.6 + D / 520) * (1.25 - w.power * 0.25) * errK * mind * setp * clamp(1 - help, 0.35, 1.2);
  a += rnd(err, -err);
  const pw = (8.6 + (p.shoot / 99) * 4.6) * (0.82 + w.power * 0.26) * pwK * (fk ? 0.85 : 1) * (type === 'power' ? 1 + pf(p, 'power') * 0.5 : 1);
  if (type === 'finesse' || fk) {
    const farSign = aimY < b.y ? -1 : 1;
    const k = fk ? 0.0105 : 0.0085 + (p.tech / 99) * 0.004;
    spin = (p.team === 0 ? -farSign : farSign) * k;
    let n = 0, dd = 0, vv = pw; while (dd < D && n < 200) { dd += vv; vv *= 0.9845; n++; }
    /* speed falls while the spin stays, so most of the bend comes late: offset a little less than half */
    a -= spin * n * 0.42;
  }
  if (fk) { let n = 0, dd = 0, vv = pw; while (dd < D && n < 200) { dd += vv; vv *= 0.9845; n++; } vz = Math.max(3.6, (10 + 0.15 * n * n) / n); }
  if (D > 300 && type !== 'finesse' && !fk) vz = Math.max(vz, rnd(2.2, 0.6));
  kickBall(p, dCos(a) * pw, dSin(a) * pw, vz, spin);
  b.shot = { by: p, type };
  p.wind = null;
  M.shots[p.team]++; p.rat += 0.1;
  const xg = xgOf(b.x, b.y, p.team) * (type === 'finesse' ? 1.08 : 1);
  M.xg[p.team] += xg;
  M.label = { text: fk ? 'Free kick' : type === 'finesse' ? 'Finesse shot' : type === 'power' ? 'Power shot' : 'Shot', x: b.x, y: b.y, t: 70, team: p.team };
  if (type === 'power') M.flash = 6;
  const nm = p.short;
  if (fk) feed(nm + ' curls the free kick over the wall…');
  else if (type === 'finesse') feed(pick([nm + ' opens the body and bends one toward the far post.', 'Finesse shot from ' + nm + ', curling away from the keeper.', nm + ' tries to place it, curling into the far corner.']));
  else if (type === 'power') feed(pick([nm + ' winds up and absolutely leathers it!', 'Power shot from ' + nm + '. That is hit hard.', nm + ' puts his laces through it from ' + (D > 260 ? 'distance' : 'close in') + '.']));
  else feed(pick([nm + ' shoots.', nm + ' tries his luck.', 'Sight of goal for ' + nm + '.']));
}
function passTo(p, t, lofted, spot) {
  sfx('kick', lofted ? 0.6 : 0.4);
  const b = M.ball, T = tacOf(p.team);
  const tx0 = spot ? spot.x : t.x, ty0 = spot ? spot.y : t.y;
  const d = dHypot(tx0 - b.x, ty0 - b.y);
  const lead = spot ? 0 : Math.min(26, d * 0.11) * (1 + T.tempo * 0.3);
  const tx = tx0 + (spot ? 0 : t.vx * lead * 0.5), ty = ty0 + (spot ? 0 : t.vy * lead * 0.5);
  let a = dAtan2(ty - b.y, tx - b.x);
  const help = pf(p, 'pass') + (lofted ? pf(p, 'loft') : d < 200 ? pf(p, 'short') * 0.6 : 0) + (spot ? pf(p, 'through') : 0) + clutchK(p);
  const err = (1 - p.pass / 99) * 0.15 * (1 + T.risk * 0.25) * clamp(1 - help, 0.35, 1.2); a += rnd(err, -err);
  const sp = clamp(d * 0.088, 3.4, 8.6) * (lofted ? 1.08 : 1) * (0.94 + T.tempo * 0.12);
  kickBall(p, dCos(a) * sp, dSin(a) * sp, lofted ? rnd(3.6, 2.4) : 0);
  p.rat += 0.02; M.lastPasser = p;
  if (spot && t) { t.tgt = { x: spot.x, y: spot.y }; t.think = 26; }
}
function crossTo(p, spot, inswing) {
  const b = M.ball, T = tacOf(p.team);
  const d = dHypot(spot.x - b.x, spot.y - b.y);
  const vz = 4.2;
  const n = 24;
  const sp = clamp(d / 20.2, 5, 14.5);
  let a = dAtan2(spot.y - b.y, spot.x - b.x);
  const err = (1 - p.pass / 99) * 0.12 * (1 - T.setp * 0.4) * clamp(1 - pf(p, 'cross') * 1.4 - (M.set ? pf(p, 'deadball') * 0.6 : 0), 0.3, 1);
  a += rnd(err, -err);
  let spin = 0;
  if (inswing) { spin = (Math.random() < 0.5 ? -1 : 1) * 0.006; a -= (spin * n) / 2; }
  kickBall(p, dCos(a) * sp, dSin(a) * sp, vz, spin);
  b.cross = true; M.lastPasser = p;
}
function clearIt(p) {
  const a = dAtan2(rnd(1, -1) * P.h * 0.35 + P.cy - p.y, dirOf(p.team) * 380);
  kickBall(p, dCos(a) * 8.6, dSin(a) * 8.6, rnd(4.2, 3));
}
function bestOut(p) {
  let b = null, bs = -9;
  mates(p).forEach((q) => { const d = dHypot(q.x - p.x, q.y - p.y); if (d < 50) return; const s = prog(p, q) - pressureAt(q.x, q.y, p.team) * 0.8 - d / 900; if (s > bs) { bs = s; b = q; } });
  return b;
}

