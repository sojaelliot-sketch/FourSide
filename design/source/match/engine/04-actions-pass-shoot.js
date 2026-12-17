/* ═══ actions ═══ */
function kickBall(p, vx, vy, vz, spin) {
  const b = M.ball; b.owner = null; b.lastTouch = p; b.vx = vx; b.vy = vy; b.vz = vz || 0; b.spin = spin || 0; b.cross = false; b.shot = null; b.pq = 0; b.passBy = null;
  p.cd = 18; p.wall = false;
}
function xgOf(x, y, team) {
  const gx = goalX(team), d = dHypot(gx - x, P.cy - y);
  const ang = 1 - clamp(Math.abs(y - P.cy) / (GH * 2.2), 0, 1);
  return clamp((1 - d / 430) * (0.35 + 0.65 * ang), 0.01, 0.92) * 0.3;
}
function shotType(p, T, dg) {
  /* the player decides, by his type and the chance in front of him */
  const ss = p.shotStyle || 'all-round', r = Math.random();
  /* a Curler leans to finesse shots and a Rocket to power shots: they play to their PlayStyle */
  if (pf(p, 'finesse') > 0 && r < pf(p, 'finesse') * 1.6) return 'finesse';
  if (pf(p, 'power') > 0 && r > 1 - pf(p, 'power') * 1.6) return 'power';
  const wide = Math.abs(p.y - P.cy) > GH * 0.45;
  if (dg > 260) return ss === 'finesse' ? (r < 0.75 ? 'finesse' : 'power') : ss === 'power' ? (r < 0.85 ? 'power' : 'finesse') : (r < 0.55 ? 'power' : 'finesse');
  if (ss === 'finesse') return wide || r < 0.55 ? 'finesse' : r < 0.85 ? 'placed' : 'power';
  if (ss === 'power') return r < 0.6 ? 'power' : r < 0.9 ? 'placed' : 'finesse';
  if (wide && p.tech > 64 && r < 0.6) return 'finesse';
  return r < 0.28 ? 'power' : r < 0.58 ? 'finesse' : 'placed';
}
/* shot power, picked by the manager during the match (Dogara, phase 10): 0 soft and placed, 1 normal, 2 hard, 3 full power.
   Harder = a faster ball the keeper has less time for, but a longer wind-up and a wilder strike, far wilder for a poor finisher. */
const SHOT_ACC = { MIN: 0.03, K: 0.22, D: 46 };   /* shot error in radians: a top finisher's floor, and how fast it grows as shooting drops */
const SHOT_POW = { NAMES: ['Placed', 'Normal', 'Hard', 'Full power'], K: [0.82, 1, 1.14, 1.28], ERR: [0.7, 1, 1.3, 1.75], WIND: [-1, 0, 2, 5] };
function shotPowOf(t) { const v = M.teams[t] && M.teams[t].tc ? M.teams[t].tc.shotPow : null; return v == null ? 1 : clamp(Math.round(v), 0, 3); }
function beginShot(p, forced) {
  const T = tacOf(p.team), lv = shotPowOf(p.team);
  const dg = dHypot(goalX(p.team) - p.x, P.cy - p.y);
  let type = forced || shotType(p, T, dg);
  if (!forced && lv === 0 && type === 'power') type = Math.random() < 0.5 ? 'placed' : 'finesse';
  if (!forced && lv === 3 && type === 'placed') type = 'power';
  const power = clamp(0.55 + p.shoot / 160 + T.shoot * 0.2 + rnd(0.15, -0.05), 0.4, 1.25);
  const base = Math.round(13 - p.shoot / 16 - T.tempo * 3);
  p.wind = { t: 0, max: Math.max(5, base + (type === 'power' ? 7 : type === 'finesse' ? 2 : 0) + SHOT_POW.WIND[lv]), power, bar: 0, type, lv };
}
function releaseShot(p, fk) {
  sfx('shot', 0.8);
  const b = M.ball, gx = goalX(p.team), w = p.wind || { power: 1, type: 'placed' };
  const T = tacOf(p.team), opT = tacOf(1 - p.team);
  const type = w.type, lv = fk || w.volley ? 1 : (w.lv == null ? shotPowOf(p.team) : w.lv);
  const powK = SHOT_POW.K[lv], powErr = 1 + (SHOT_POW.ERR[lv] - 1) * clamp(1.45 - p.shoot / 99, 0.5, 1.2);   /* a 98 finisher keeps a full-power shot on target, a 67 skies it */
  const mind = opT.mind ? 1.12 : 1;
  const setp = fk ? 1.6 - T.setp * 0.35 - pf(p, 'deadball') * 0.6 : 1;   /* over the wall is hard: set-piece work and Dead Ball takers make it easier */
  let aimY, errK, pwK, vz = 0, spin = 0;
  const near = b.y < P.cy ? -1 : 1;
  /* how good a finisher he is (Dogara, phase 10): a 98 picks the corner and hits it, a 67 aims safer and still sprays some wide */
  const gap = clamp((96 - p.shoot) / SHOT_ACC.D, 0, 1), side = Math.random() < 0.5 ? -1 : 1;
  const corner = (GH / 2 - 18 - gap * 12 + (gap < 0.25 ? (0.25 - gap) * 36 : 0)) * (0.55 + Math.random() * 0.45);
  if (type === 'finesse') {
    aimY = P.cy - near * (GH / 2 - rnd(30, 12) - gap * 10);
    errK = 0.6 * clamp(1.35 - (p.tech * 0.5 + p.shoot * 0.5) / 99 * 0.7, 0.6, 1.2); pwK = 0.82;   /* the bend is a skill: good technique puts it in the corner */
  } else if (type === 'power') {
    aimY = P.cy + side * corner * 0.85;
    errK = 1.45; pwK = 1.3; vz = rnd(1.4, 0);
  } else {
    aimY = P.cy + side * corner;
    errK = 1; pwK = 1;
  }
  const D = dHypot(gx - b.x, aimY - b.y);
  let a = dAtan2(aimY - b.y, gx - b.x);
  /* PlayStyles: each one only helps the shot it is about */
  const dgk = dHypot(gx - b.x, P.cy - b.y);
  const help = (type === 'finesse' ? pf(p, 'finesse') : 0) + (type === 'power' ? pf(p, 'power') : 0) + (fk ? pf(p, 'deadball') : 0)
    + (dgk < 170 ? pf(p, 'close') : 0) + (dgk > 290 ? pf(p, 'long') : 0) + (w.volley ? pf(p, 'volley') : 0) + clutchK(p) + (p.kq || 0);
  p.kq = 0;
  /* a Curler picks a corner he can actually hit; a Rocket keeps it down and on target */
  if (type === 'finesse' && pf(p, 'finesse') > 0) { aimY += (P.cy - aimY) * Math.min(0.24, pf(p, 'finesse') * 0.3); a = dAtan2(aimY - b.y, gx - b.x); }
  if (type === 'power' && pf(p, 'power') > 0) { aimY += (P.cy - aimY) * Math.min(0.3, pf(p, 'power') * 0.5); a = dAtan2(aimY - b.y, gx - b.x); vz *= clamp(1 - pf(p, 'power'), 0.4, 1); }
  /* composure: a man closing you down hurts a nervy finisher far more than a cool one */
  let near2 = 999; M.players.forEach((q) => { if (q.team !== p.team && q.role !== 'GK' && !q.off && !(q.beaten > 0)) near2 = Math.min(near2, dHypot(q.x - p.x, q.y - p.y)); });
  const press = near2 < 50 ? 1 + (1 - p.tac / 99) * 2.6 * (1 - near2 / 50) : 1;
  const err = press * (SHOT_ACC.MIN + SHOT_ACC.K * (gap * Math.sqrt(gap))) * (0.6 + D / 520) * (1.25 - w.power * 0.25) * errK * mind * setp * clamp(1 - help * 1.5, 0.3, 1.2) * (1 - edgeOf(p.team) * 0.2) * (1 - liftOf(p.team) * 0.25) * powErr + (fk ? 0.13 * setp : 0);
  const de = rnd(err * (1 + (1 - p.stam / 100) * 0.6), -err * (1 + (1 - p.stam / 100) * 0.6)); a += de;   /* and tired shots */
  const pw = (8.6 + (p.shoot / 99) * 4.6) * (0.82 + w.power * 0.26) * pwK * powK * (fk ? 0.85 : 1) * (type === 'power' ? 1 + pf(p, 'power') * 0.5 : 1);
  if (fk) { let n = 0, dd = 0, vv = pw; while (dd < D && n < 200) { dd += vv; vv *= 0.9845; n++; } vz = Math.max(3.6, (10 + 0.15 * n * n) / n); }
  if (type === 'finesse' || fk) {
    const farSign = aimY < b.y ? -1 : 1;
    const k = fk ? 0.0105 : 0.0085 + (p.tech / 99) * 0.004;
    spin = (p.team === 0 ? -farSign : farSign) * k;
    if (!fk) vz = 2.2;   /* a curler is lifted a touch so it bends in the air */
    /* aim off by exactly the bend this ball will take on its way to the target (same physics as the flight) */
    a -= curlBend(pw, vz, spin, D);
  }
  if (D > 300 && type !== 'finesse' && !fk) vz = Math.max(vz, rnd(2.2, 0.6));
  const skied = !fk && gap > 0.45 && Math.random() < (gap - 0.45) * 0.4;   /* a poor finisher leans back and skies some (Dogara: 67 is bad but can still score) */
  if (skied) vz += 3.4 + gap * 2;
  kickBall(p, dCos(a) * pw, dSin(a) * pw, vz, spin);
  b.shot = { by: p, type, q: clamp(help * 0.45 + (p.shoot - 70) / 99 * 0.6 + Math.max(0, p.shoot - 85) / 99 * 1.6, -0.15, 0.6) };   /* PlayStyles and a real finisher's strike are harder to keep out */
  psFire(p, fk ? 'deadball' : w.volley ? 'volley' : type === 'finesse' && pf(p, 'finesse') > 0 ? 'finesse' : type === 'power' && pf(p, 'power') > 0 ? 'power' : dgk > 290 ? 'long' : dgk < 170 ? 'close' : 'finesse');   /* a shot struck with the right PlayStyle is harder to keep out */
  p.wind = null;
  M.shots[p.team]++; p.rat += 0.1;
  if (M.dbg) { b.shot.dbg = { t: p.team, r: p.role, sh: p.shoot, lv, on: Math.abs(aimY + dHypot(gx - b.x, aimY - b.y) * de - P.cy) < GH / 2 - 2, d: Math.round(D), type, n2: Math.round(near2), res: 'other' }; M.dbg.push(b.shot.dbg); }
  const xg = xgOf(b.x, b.y, p.team) * (type === 'finesse' ? 1.08 : 1);
  M.xg[p.team] += xg;
  const elite = p.shoot >= 88;   /* the class of the strike, on the pitch: a top finisher's shots read differently */
  M.label = { text: fk ? 'Free kick' : skied ? 'Skied it' : type === 'finesse' ? (elite ? 'Curled, top corner' : 'Finesse shot') : type === 'power' ? (elite ? 'Rocket' : 'Power shot') : elite ? 'Clinical finish' : 'Shot', x: b.x, y: b.y, t: 70, team: p.team, cls: skied ? 'bad' : elite ? 'top' : null };
  if (elite && !fk && !skied) { M.flash = Math.max(M.flash || 0, 4); if (fxRand() < 0.5) feed(nm0(p) + ' strikes it like a top finisher: low, hard and into the corner.'); }
  if (skied && fxRand() < 0.6) feed(nm0(p) + ' leans back and blazes it high.');
  if (type === 'power') M.flash = 6;
  const nm = p.short;
  if (fk) feed(nm + ' curls the free kick over the wall…');
  else if (type === 'finesse') feed(pick([nm + ' opens the body and bends one toward the far post.', 'Finesse shot from ' + nm + ', curling away from the keeper.', nm + ' tries to place it, curling into the far corner.']));
  else if (type === 'power') feed(pick([nm + ' winds up and absolutely leathers it!', 'Power shot from ' + nm + '. That is hit hard.', nm + ' puts his laces through it from ' + (D > 260 ? 'distance' : 'close in') + '.']));
  else feed(pick([nm + ' shoots.', nm + ' tries his luck.', 'Sight of goal for ' + nm + '.']));
}
/* the angle a ball with this pace, lift and spin bends through before it has travelled dist (mirrors ballStep) */
const nm0 = (p) => p.short || p.name;
function curlBend(pw, vz0, spin0, dist) {
  let x = 0, y = 0, vx = pw, vy = 0, z = 0, vz = vz0, sp = spin0, n = 0;
  while (x < dist && n < 240) {
    if (sp) { const c = dCos(sp), sn = dSin(sp); const nx = vx * c - vy * sn; vy = vx * sn + vy * c; vx = nx; sp *= 0.996; }
    x += vx; y += vy; vx *= 0.9845; vy *= 0.9845; z += vz; vz -= 0.3;
    if (z <= 0) { z = 0; sp *= 0.4; vz = vz < -0.9 ? -vz * 0.44 : 0; }
    n++;
  }
  return dAtan2(y, x);
}
function passTo(p, t, lofted, spot) {
  sfx('kick', lofted ? 0.6 : 0.4);
  const b = M.ball, T = tacOf(p.team);
  const tx0 = spot ? spot.x : t.x, ty0 = spot ? spot.y : t.y;
  const d = dHypot(tx0 - b.x, ty0 - b.y);
  const lead = spot ? 0 : Math.min(26, d * 0.11) * (1 + T.tempo * 0.3);
  const tx = tx0 + (spot ? 0 : t.vx * lead * 0.5), ty = ty0 + (spot ? 0 : t.vy * lead * 0.5);
  let a = dAtan2(ty - b.y, tx - b.x);
  const help = pf(p, 'pass') + (lofted ? pf(p, 'loft') : d < 200 ? pf(p, 'short') : 0) + (spot ? pf(p, 'through') * 1.3 : 0) + clutchK(p);
  const gapP = clamp((95 - p.pass) / 35, 0, 1.4), err = (0.02 + 0.16 * gapP * Math.sqrt(gapP)) * (1 + T.risk * 0.25) * clamp(1 - help * 1.4, 0.3, 1.2) * (1 - edgeOf(p.team) * 0.45) * (1.12 - p.tech / 99 * 0.24) * (1 - T.und * 0.5) * (1 - liftOf(p.team) * 0.45 + liftOf(1 - p.team) * 0.18) * (1 + (1 - p.stam / 100) * 0.7) * (1.2 - p.tac / 99 * 0.4); const dp = rnd(err, -err); a += dp;   /* tired legs make sloppy passes */   /* players who know each other find each other */
  const sp = clamp(d * 0.088, 3.4, 8.6) * (lofted ? 1.08 : 1) * (0.94 + T.tempo * 0.12) * (0.9 + p.pass / 99 * 0.18);   /* crisp, firm passes from a good passer */
  kickBall(p, dCos(a) * sp, dSin(a) * sp, lofted ? rnd(3.6, 2.4) : 0);
  p.rat += 0.02; M.lastPasser = p; p.kq = 0;
  b.passBy = p; if (M.pass) M.pass[p.team]++;   /* counted to show pass accuracy (completed when a teammate takes it) */
  b.pq = clamp(help, 0, 1.2);   /* a pass from a Laser, One-Two or Key Passer is weighted past the man: harder to cut out */
  /* a pass from a playmaker (Incisive, Key Pass, One-Two) leaves the receiver a cleaner chance */
  if (t && t !== p) t.kq = (spot ? pf(p, 'through') * 0.6 : 0) + (d < 200 ? pf(p, 'short') * 0.3 : 0) + (p.pass - 70) / 99 * (spot ? 0.9 : 0.45);   /* Passing: a great passer's ball arrives in stride, ready to finish; a poor one's has to be fixed first */
  if (spot) psFire(p, 'through'); else if (lofted && d > 230) psFire(p, 'loft');
  /* the class of the pass, on the pitch: a great passer's through ball is pinpoint, a poor one's goes astray */
  if (spot && p.pass >= 82) M.label = { text: 'Pinpoint pass', x: b.x, y: b.y, t: 50, team: p.team, cls: 'top' };
  else if (Math.abs(dp) * d > 22 && p.pass < 68) M.label = { text: 'Loose pass', x: b.x, y: b.y, t: 45, team: p.team, cls: 'bad' };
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

