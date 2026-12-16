/* ═══ brain ═══ */
function decideCarrier(p) {
  const T = tacOf(p.team), gx = goalX(p.team), dir = dirOf(p.team);
  const dg = dHypot(gx - p.x, P.cy - p.y);
  const press = pressureAt(p.x, p.y, p.team);
  const ang = 1 - clamp(Math.abs(p.y - P.cy) / (GH * 2.4), 0, 1);
  const blocked = laneBlocked(p.x, p.y, gx, P.cy, p.team, 13) ? 0.45 : 1;
  const reachK = 1 + pf(p, 'long') * 0.9; /* Long Ranger: shoots from further out */
  const shotQ = clamp(1 - dg / (430 * reachK), 0, 1) * (0.45 + 0.55 * ang) * blocked;
  const thr = 0.44 - (p.shoot / 99) * 0.13 - p.tac * 0.0009 - T.shoot * 0.12 - pf(p, 'shootMore') * 0.12;
  const panic = press > 1.9 + T.risk * 0.8;
  if (!panic && shotQ > thr && dg < 420 * reachK) { beginShot(p); return; }

  const myScore = prog(p, p) * 1.15 - press * 0.55 * (1 - pf(p, 'resist')) + T.dribble * 0.22 + pf(p, 'dribble') * 0.25 + pf(p, 'dribbleMore') * 0.3 - pf(p, 'passBias') * 0.25;
  let best = null, bs = -9, bLoft = false, bSpot = null, bCross = false;
  /* crosses from wide areas */
  const wide = Math.abs(p.y - P.cy) > BOXH / 2 * 0.75 && Math.abs(gx - p.x) < P.w * 0.3;
  mates(p).forEach((q) => {
    if (q.role === 'GK' && prog(p, q) > 0.35) return;
    const d = dHypot(q.x - p.x, q.y - p.y); if (d < 40 || d > 480) return;
    if (wide && q.role !== 'GK' && Math.abs(gx - q.x) < BOX + 30 && Math.abs(q.y - P.cy) < BOXH / 2) {
      const s = 0.55 + T.cross * 0.7 - pressureAt(q.x, q.y, p.team) * 0.25 + pf(p, 'cross') * 0.5 + pf(q, 'header') * 0.4;
      if (s > bs) { bs = s; best = q; bCross = true; bSpot = { x: q.x + dir * 12, y: q.y }; bLoft = true; }
    }
    const loft = d > 235 || (T.direct > 0.6 && d > 180);
    const bl = laneBlocked(p.x, p.y, q.x, q.y, p.team, loft ? 9 : 15);
    if (bl && !loft && !panic && T.risk < 0.75) return;
    let s = prog(p, q) * (1.15 + T.direct * 0.5) - pressureAt(q.x, q.y, p.team) * 0.7 - (d / 720) * (1.4 - T.direct) + (p.pass / 99) * 0.25;
    if (bl) s -= 0.35;
    s += loft ? pf(p, 'loft') * 0.35 : d < 200 ? pf(p, 'short') * 0.35 : 0;
    if (q.role === 'GK') s -= 0.55;
    if (panic) s += 0.5 - pressureAt(q.x, q.y, p.team) * 0.3;
    if (s > bs) { bs = s; best = q; bLoft = loft; bSpot = null; bCross = false; }
    /* through ball into the space behind their line */
    if (q.role !== 'GK' && q.role !== 'DF') {
      const line = lastLine(p.team);
      const behind = Math.abs(gx - line);
      const ahead = (line - q.x) * dir;
      if (behind > 110 && ahead > -30 && ahead < 120) {
        const spot = { x: clamp(line + dir * Math.min(95, behind * 0.55), P.x + 30, P.r - 30), y: clamp(q.y + rnd(30, -30), P.y + 40, P.b - 40) };
        const chaser = nearest(foes(p.team).filter((o) => o.role !== 'GK'), spot.x, spot.y);
        const race = chaser ? dHypot(chaser.x - spot.x, chaser.y - spot.y) / (0.7 + chaser.pace / 99) - dHypot(q.x - spot.x, q.y - spot.y) / (0.7 + q.pace / 99) : 80;
        const tbl = laneBlocked(p.x, p.y, spot.x, spot.y, p.team, 12);
        const s2 = 0.75 + behind / 600 + race / 160 + T.direct * 0.25 + T.risk * 0.2 - (tbl ? 0.5 : 0) + pf(p, 'through') * 0.6;
        if (s2 > bs && race > -10) { bs = s2; best = q; bSpot = spot; bLoft = tbl; bCross = false; }
      }
    }
  });
  if (best && (panic || bs > myScore + 0.06 - press * 0.12)) {
    if (bCross) { crossTo(p, bSpot, Math.random() < 0.5); if (Math.random() < 0.4) feed(p.short + ' whips a cross in.'); return; }
    if (bSpot) { passTo(p, best, bLoft, bSpot); if (Math.random() < 0.45) feed(pick(['Through ball from ' + p.short + '. ' + best.short + ' is away!', p.short + ' slides ' + best.short + ' in behind.', 'Ball over the top for ' + best.short + '.'])); return; }
    passTo(p, best, bLoft); return;
  }
  if (press > 1.5 && prog(p, p) < 0.34) { clearIt(p); return; }
  let bd = null, bv = -9;
  for (let k = -2; k <= 2; k++) {
    const a = dAtan2(P.cy - p.y, gx - p.x) + k * 0.42;
    const tx = p.x + dCos(a) * 90, ty = p.y + dSin(a) * 90;
    if (tx < P.x + 16 || tx > P.r - 16 || ty < P.y + 16 || ty > P.b - 16) continue;
    const v = (dir * tx) / 300 - pressureAt(tx, ty, p.team) * (0.85 - T.dribble * 0.3) - Math.abs(k) * 0.06;
    if (v > bv) { bv = v; bd = { x: tx, y: ty }; }
  }
  p.tgt = bd || { x: gx, y: P.cy };
}
function think(p) {
  const b = M.ball, T = tacOf(p.team), mine = b.owner && b.owner.team === p.team;
  if (p.role === 'GK') { p.tgt = gkSpot(p); return; }
  if (b.owner === p) { decideCarrier(p); return; }
  if (mine) {
    const h = homeSpot(p), gx = goalX(p.team), dir = dirOf(p.team);
    const counterOn = M.counter && M.counter.team === p.team && M.counter.t > 0;
    const push = (p.role === 'FW' ? 0.32 : p.role === 'MF' ? 0.19 : 0.07) * (0.55 + T.push * 0.9) * (counterOn ? 1 + T.counter * 0.8 : 1);
    let x = h.x + (gx - h.x) * push + rnd(18, -18), y = h.y + rnd(28, -28);
    if (p.role === 'FW') {
      const line = lastLine(p.team);
      if ((x - line) * dir > 0) x = line - dir * 6; /* stay level with their last man */
      if (pressureAt(x, y, p.team) > 1.1) y += (y < P.cy ? -1 : 1) * 50;
    }
    /* support angle for the carrier: don't stand in a line with him */
    if (b.owner && Math.abs(b.owner.y - y) < 40 && Math.abs(b.owner.x - x) < 120) y += (y < b.owner.y ? -1 : 1) * 55;
    p.tgt = { x: clamp(x, P.x + 14, P.r - 14), y: clamp(y, P.y + 18, P.b - 18) };
  } else {
    const pack = M.players.filter((q) => q.team === p.team && q.role !== 'GK' && live(q)).sort((a, c) => dHypot(a.x - b.x, a.y - b.y) - dHypot(c.x - b.x, c.y - b.y));
    const cp = M.counter && M.counter.team !== p.team && M.counter.t > 80 && T.cpress ? 1 : 0;
    const pressers = 1 + Math.round(T.press * 1.6) + cp;
    const rank = pack.indexOf(p);
    const inZone = p.team === 0 ? b.x < P.x + P.w * (0.32 + T.line * 0.58) : b.x > P.r - P.w * (0.32 + T.line * 0.58);
    const pressR = (90 + T.press * 170) * clamp(1 + pf(p, 'pressMore') * 0.6, 0.5, 1.5); /* Hunter / Workhorse press further, a Walker barely */
    if (rank === 0 && (inZone || dHypot(p.x - b.x, p.y - b.y) < pressR)) { p.tgt = { x: b.x + b.vx * 4, y: b.y + b.vy * 4 }; }
    else if (rank > 0 && rank < pressers && inZone && dHypot(p.x - b.x, p.y - b.y) < pressR) {
      const cut = b.owner ? { x: b.owner.x + (ownX(p.team) - b.owner.x) * 0.18, y: b.owner.y + (P.cy - b.owner.y) * 0.1 } : { x: b.x, y: b.y };
      p.tgt = cut;
    } else {
      const h = homeSpot(p);
      const foe = nearest(foes(p.team).filter((q) => q.role !== 'GK'), h.x, h.y, (q) => !q.marked);
      if (foe && dHypot(foe.x - h.x, foe.y - h.y) < 150 && p.role !== 'FW') {
        foe.marked = true;
        const og = ownX(p.team);
        p.tgt = { x: foe.x + (og - foe.x) * 0.16, y: foe.y + (P.cy - foe.y) * 0.06 };
      } else p.tgt = { x: h.x - (goalX(p.team) - h.x) * 0.06, y: h.y };
      if (rank === 0) p.tgt = { x: lerp(p.tgt.x, b.x, 0.35), y: lerp(p.tgt.y, b.y, 0.35) }; /* standing off: jockey, don't dive in */
    }
  }
}
function gkSpot(p) {
  const b = M.ball, T = tacOf(p.team), line = ownX(p.team), inn = dirOf(p.team);
  const threat = !b.owner || b.owner.team !== p.team;
  const sw = T.sweeper + pf(p, 'rush');
  const rush = threat && Math.abs(b.x - line) < 190 + sw * 120;
  const depth = rush ? Math.min(66 + sw * 60, Math.abs(b.x - line) * (0.34 + sw * 0.22)) : 14 + sw * 22;
  const aim = P.cy + (b.y - P.cy) * (rush ? 0.8 : 0.6);
  return { x: line + inn * depth, y: clamp(aim, P.cy - GH / 2 + 6, P.cy + GH / 2 - 6) };
}

