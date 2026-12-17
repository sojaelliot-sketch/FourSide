/* ═══ brain ═══ */
/* Situational awareness: what the scoreboard, the clock, the numbers and the ball say to one team right now.
   urgency: behind and running out of time. protect: ahead late on. danger: the ball near our goal. short: men down. */
function situation(team) {
  const diff = M.score[team] - M.score[1 - team], left = clamp((90 - M.min) / 90, 0, 1);
  const lateness = clamp((M.min - 55) / 35, 0, 1);
  const men = M.players.filter((q) => q.team === team && q.sentOff).length - M.players.filter((q) => q.team !== team && q.sentOff).length;
  const b = M.ball, danger = clamp(1 - dHypot(b.x - ownX(team), b.y - P.cy) / 300, 0, 1);
  return { diff, left, urgency: diff < 0 ? clamp((0.35 + lateness * 0.65) * (diff <= -2 ? 1.2 : 1), 0, 1) : 0, protect: diff > 0 ? Math.max(lateness * (diff >= 2 ? 0.6 : 1), diff >= 3 ? clamp(0.3 + (diff - 3) * 0.15, 0, 0.75) : 0) : 0, ease: diff >= 3 ? clamp(0.4 + (diff - 3) * 0.2, 0, 1) : 0, danger, short: men > 0 ? men : 0 };
}
const persOf = (p) => p.pers || { calm: 0.5, ego: 0.3, flair: 0.4, work: 0.5, aggr: 0.3 };
/* vision: a great passer sees the through ball others don't and dares to play it; a poor one doesn't look for it */
const VISION = (p) => clamp((p.pass - 72) / 99 * 1.2, -0.25, 0.3) + pf(p, 'through') * 0.2;
function decideCarrier(p) {
  if (p.wind) return;   /* already winding up: he is committed to the shot (re-deciding restarted the ring) */
  const T = tacOf(p.team), gx = goalX(p.team), dir = dirOf(p.team);
  const dg = dHypot(gx - p.x, P.cy - p.y);
  const press = pressureAt(p.x, p.y, p.team);
  const ang = 1 - clamp(Math.abs(p.y - P.cy) / (GH * 2.4), 0, 1);
  const blocked = laneBlocked(p.x, p.y, gx, P.cy, p.team, 13) ? 0.45 : 1;
  const reachK = 1 + pf(p, 'long') * 0.9; /* Long Ranger: shoots from further out */
  /* awareness: a keeper caught off his line turns a long shot into a real chance */
  const kp = M.players.find((q) => q.team !== p.team && q.role === 'GK' && live(q));
  const gkOff = kp ? clamp((dHypot(kp.x - gx, kp.y - P.cy) - 40) / 90, 0, 1) : 1;
  const shotQ = clamp(1 - dg / (430 * reachK * (1 + gkOff * 0.6)), 0, 1) * (0.45 + 0.55 * ang) * blocked * (1 + gkOff * 0.35);
  const S = situation(p.team), C = persOf(p);
  /* behind late: shoot sooner; a selfish striker shoots sooner; protecting a lead: only clear chances */
  const thr = 0.44 - (p.shoot / 99) * 0.13 - p.tac * 0.0009 - T.shoot * 0.12 - pf(p, 'shootMore') * 0.12 - S.urgency * 0.07 - (C.ego - 0.3) * 0.08 + S.protect * 0.05 + S.ease * 0.1;   /* three up: the game is won, they stop forcing it and keep the ball */
  const panic = press > 1.9 + T.risk * 0.8 + (C.calm - 0.5) * 0.7;
  if (!panic && shotQ > thr && dg < 420 * reachK * (1 + gkOff * 0.6)) { if (gkOff > 0.6 && dg > 250 && Math.random() < 0.5) feed(p.short + ' spots the keeper off his line…'); beginShot(p); return; }
  /* ahead late on in their third with nobody close: take it to the corner flag and run the clock down */
  if (S.protect > 0.6 && press < 0.7 && Math.abs(gx - p.x) < P.w * 0.22 && C.calm > 0.35) {
    p.tgt = { x: gx - dir * 14, y: p.y < P.cy ? P.y + 14 : P.b - 14 };
    if (Math.random() < 0.01) feed(p.short + ' takes it to the corner flag to run the clock down.');
    return;
  }

  const myScore = prog(p, p) * 1.15 - press * 0.55 * (1 - pf(p, 'resist')) * (1.25 - C.calm * 0.5) + T.dribble * 0.22 + pf(p, 'dribble') * 0.25 + pf(p, 'dribbleMore') * 0.3 - pf(p, 'passBias') * 0.25 + (C.flair - 0.4) * 0.22 + (C.ego - 0.3) * 0.12;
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
    s += loft ? pf(p, 'loft') * 0.2 : d < 200 ? pf(p, 'short') * 0.15 : 0;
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
        const race = chaser ? dHypot(chaser.x - spot.x, chaser.y - spot.y) / (0.7 + chaser.pace / 99) - dHypot(q.x - spot.x, q.y - spot.y) / (0.7 + q.pace / 99) + tacOf(p.team).und * 30 + pf(p, 'through') * 28 : 80;   /* a Key Passer releases it the moment the run starts */
        const tbl = laneBlocked(p.x, p.y, spot.x, spot.y, p.team, 12);
        const s2 = 0.75 + behind / 600 + race / 160 + T.direct * 0.25 + T.risk * 0.2 - (tbl ? 0.5 * clamp(1 - pf(p, 'through') * 0.8, 0.3, 1) : 0) + pf(p, 'through') * 0.35 + S.urgency * 0.18 - S.protect * 0.2 + (C.flair - 0.4) * 0.15;
        if (s2 + VISION(p) > bs && race > -10 - (p.pass - 70) * 0.5) { bs = s2; best = q; bSpot = spot; bLoft = tbl; bCross = false; }
      }
    }
  });
  /* dribbling: take the man on when skill, flair and space say so (never in our own third unless he's brilliant) */
  const to = !panic && !(p.toWait > M.min) ? takeOnTarget(p) : null;
  if (to) {
    const edge = ((p.tech * 0.6 + p.pace * 0.4) - to.o.def) / 99;
    const zone = prog(p, p) > 0.62 ? 0.28 : prog(p, p) < 0.35 ? -0.55 : 0;
    const ts = -0.02 + T.dribble * 0.4 + pf(p, 'dribble') * 0.45 + pf(p, 'dribbleMore') * 0.45 + (C.flair - 0.4) * 0.7 + (C.ego - 0.3) * 0.25 + edge * 1.1 + zone + to.space * 0.35 + S.urgency * 0.15 - S.protect * 0.35;
    if (ts > bs && ts > myScore - 0.15) { takeOn(p, to); return; }
  }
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
/* the defender in front of the carrier, and the side of him with more room */
function takeOnTarget(p) {
  const dir = dirOf(p.team);
  const o = nearest(foes(p.team).filter((q) => q.role !== 'GK' && !(q.beaten > 0)), p.x, p.y);
  if (!o) return null;
  const d = dHypot(o.x - p.x, o.y - p.y), ahead = (o.x - p.x) * dir;
  if (d > 48 || d < 8 || ahead < -2) return null;
  let best = null, bv = -9;
  for (const side of [-1, 1]) {
    const ty = clamp(o.y + side * 34, P.y + 18, P.b - 18), tx = clamp(o.x + dir * 46, P.x + 16, P.r - 16);
    const v = -pressureAt(tx, ty, p.team) - Math.abs(ty - P.cy) / 700;
    if (v > bv) { bv = v; best = { x: tx, y: ty, o }; }
  }
  best.space = clamp(1 + bv, 0, 1);
  return best;
}
/* a skill move: dribbling, pace and flair against his defending; win it and he's left behind, lose it and he has the ball */
function takeOn(p, t) {
  const o = t.o, C = persOf(p), b = M.ball;
  const skill = (p.tech * 0.7 + p.pace * 0.3) / 99;   /* dribbling is mostly skill, a little pace (Dogara, phase 10: success follows the stat) */
  const chance = clamp(0.32 + (skill - o.def / 99) * 1.35 + (C.flair - 0.4) * 0.2 + pf(p, 'dribble') * 0.32 + pf(p, 'dribbleMore') * 0.12 + pf(p, 'resist') * 0.1 - pf(o, 'tackle') * 0.2 + t.space * 0.12 - (p.stam < 40 ? 0.08 : 0), 0.08, 0.9);
  M.drib[p.team]++; p.toWait = M.min + 2.5;   /* not straight away again */
  if (Math.random() < chance) {
    M.dribOk[p.team]++;
    o.beaten = 28; o.cd = Math.max(o.cd, 20);
    p.skill = { t: 24, x: t.x, y: t.y }; p.tgt = { x: t.x, y: t.y }; p.think = 24; p.rat += 0.07;
    M.label = { text: p.tech >= 84 ? ['Nutmeg', 'Elastico', 'Step-over', 'Roulette', 'Rainbow flick'][Math.floor(fxRand() * 5)] : 'Skill', x: p.x, y: p.y, t: 46, cls: p.tech >= 84 ? 'top' : null };   /* a great dribbler beats men with real tricks */
    psFire(p, pf(p, 'dribble') > 0 ? 'dribble' : 'resist');
    p.kq = (p.kq || 0) + 0.12 + (p.tech - 70) / 99 * 0.5;   /* a man beaten means space to shoot into */
    if (Math.random() < 0.4) feed(pick([p.short + ' skips past ' + o.short + '!', 'Lovely feint from ' + p.short + ', ' + o.short + ' is left behind.', p.short + ' beats his man.']));
  } else {
    if (Math.random() < clamp(0.08 + (persOf(o).aggr - 0.3) * 0.3 + pf(o, 'aggro') * 0.15, 0.02, 0.35) * (inBox(o.x, o.y, o.team) ? 0.4 : 1)) { awardFoul(p, o); return; }
    b.owner = null; b.lastTouch = o; p.wind = null;
    const a = dAtan2(o.vy || rnd(1, -1), o.vx || rnd(1, -1));
    b.vx = dCos(a) * rnd(3.6, 1.6); b.vy = dSin(a) * rnd(3.6, 1.6);
    p.cd = 20; o.cd = 6; o.rat += 0.1;
    if (p.tech < 66) M.label = { text: 'Heavy touch', x: p.x, y: p.y, t: 40, cls: 'bad' };   /* a mid dribbler knocks it too far */
    M.counter = { team: o.team, t: 110 };
    if (Math.random() < 0.35) feed(pick([o.short + ' reads it and takes the ball.', o.short + ' isn\'t fooled.', 'Good defending from ' + o.short + '.']));
  }
}
function think(p) {
  const b = M.ball, T = tacOf(p.team), mine = b.owner && b.owner.team === p.team;
  if (p.role === 'GK') { p.tgt = gkSpot(p); return; }
  if (b.owner === p) { decideCarrier(p); return; }
  if (mine) {
    const h = homeSpot(p), gx = goalX(p.team), dir = dirOf(p.team);
    const counterOn = M.counter && M.counter.team === p.team && M.counter.t > 0;
    const S = situation(p.team), C = persOf(p);
    /* behind late: more bodies forward; ahead late: the defenders stay home; tired players with little work rate save their legs */
    const legs = p.stam < 40 ? 0.55 + C.work * 0.45 : 1;
    const push = (p.role === 'FW' ? 0.32 : p.role === 'MF' ? 0.19 : 0.07) * (0.55 + T.push * 0.9) * (counterOn ? 1 + T.counter * 0.8 : 1)
      * (1 + S.urgency * (p.role === 'DF' ? 1.6 : 0.5)) * (1 - S.protect * (p.role === 'FW' ? 0.15 : 0.45)) * (1 - S.short * 0.2) * legs;
    let x = h.x + (gx - h.x) * push + rnd(18, -18), y = h.y + rnd(28, -28);
    if (p.role === 'FW') {
      const line = lastLine(p.team);
      if ((x - line) * dir > 0) x = line - dir * 6; /* stay level with their last man */
      /* read the back line: drift towards the biggest gap between their defenders */
      const backs = foes(p.team).filter((o) => o.role !== 'GK' && live(o) && Math.abs(o.x - line) < 120).map((o) => o.y).sort((a, c) => a - c);
      if (backs.length) {
        const edges = [P.y + 30, ...backs, P.b - 30]; let gy = y, gw = 0;
        for (let k = 1; k < edges.length; k++) { const w = edges[k] - edges[k - 1]; if (w > gw) { gw = w; gy = (edges[k] + edges[k - 1]) / 2; } }
        y = lerp(y, gy, 0.35 + p.tac / 400);
      }
      if (pressureAt(x, y, p.team) > 1.1) y += (y < P.cy ? -1 : 1) * 50;
      /* timed run in behind: the carrier has his head up and the striker is quicker than their last man */
      const c = b.owner;
      if (c && c !== p && pressureAt(c.x, c.y, c.team) < 0.8 && prog(p, c) > 0.3) {
        const lastMan = nearest(foes(p.team).filter((o) => o.role !== 'GK'), line, y);
        const faster = lastMan ? p.pace - lastMan.pace : 10;
        if (faster > -4 + (1 - C.work) * 6 && Math.abs(goalX(p.team) - line) > 120) x = line + dir * (24 + clamp(faster, 0, 30));
      }
    }
    /* support angle for the carrier: don't stand in a line with him */
    if (b.owner && Math.abs(b.owner.y - y) < 40 && Math.abs(b.owner.x - x) < 120) y += (y < b.owner.y ? -1 : 1) * 55;
    p.tgt = { x: clamp(x, P.x + 14, P.r - 14), y: clamp(y, P.y + 18, P.b - 18) };
  } else {
    const pack = M.players.filter((q) => q.team === p.team && q.role !== 'GK' && live(q)).sort((a, c) => dHypot(a.x - b.x, a.y - b.y) - dHypot(c.x - b.x, c.y - b.y));
    const cp = M.counter && M.counter.team !== p.team && M.counter.t > 80 && T.cpress ? 1 : 0;
    const S = situation(p.team), C = persOf(p);
    /* behind late: everyone hunts the ball; a man down or ahead late: fewer go, the rest hold the shape */
    const pressers = Math.max(1, 1 + Math.round(T.press * 1.6 + S.urgency * 1.2 - S.short * 0.8 - S.protect * 0.6) + cp);
    const rank = pack.indexOf(p);
    const inZone = p.team === 0 ? b.x < P.x + P.w * (0.32 + T.line * 0.58) : b.x > P.r - P.w * (0.32 + T.line * 0.58);
    const pressR = (90 + T.press * 170) * clamp(1 + pf(p, 'pressMore') * 0.6, 0.5, 1.5) * (1 + S.urgency * 0.35 + (C.work - 0.5) * 0.3) * (p.stam < 35 ? 0.7 + C.work * 0.3 : 1) * (1 + liftOf(p.team) * 0.2); /* Hunter / Workhorse press further, a Walker barely */
    if (b.owner && b.owner.role === 'GK' && b.owner.hold > 0) {   /* keeper has it in his hands: drop off and pick up a man, no pressing him */
      const h = homeSpot(p); p.tgt = { x: lerp(h.x, ownX(p.team), 0.12), y: h.y };
    } else if (rank === 0 && (inZone || dHypot(p.x - b.x, p.y - b.y) < pressR)) { p.tgt = { x: b.x + b.vx * 4, y: b.y + b.vy * 4 }; }
    else if (rank > 0 && rank < pressers && inZone && dHypot(p.x - b.x, p.y - b.y) < pressR) {
      const cut = b.owner ? { x: b.owner.x + (ownX(p.team) - b.owner.x) * 0.18, y: b.owner.y + (P.cy - b.owner.y) * 0.1 } : { x: b.x, y: b.y };
      p.tgt = cut;
    } else {
      const h = homeSpot(p);
      /* man marking set before the match: stay goal-side of your man wherever he goes */
      const mk = M.teams[p.team].tc.marks, mi = mk ? mk[p.idx] : null;
      const man = mi != null ? M.players.find((q) => q.team !== p.team && q.idx === Number(mi) && live(q)) : null;
      const foe = man || nearest(foes(p.team).filter((q) => q.role !== 'GK'), h.x, h.y, (q) => !q.marked);
      if (man) {
        man.marked = true;
        const og = ownX(p.team);
        p.tgt = { x: man.x + (og - man.x) * 0.12, y: man.y + (P.cy - man.y) * 0.05 };
      } else if (foe && dHypot(foe.x - h.x, foe.y - h.y) < 150 && p.role !== 'FW') {
        foe.marked = true;
        const og = ownX(p.team);
        p.tgt = { x: foe.x + (og - foe.x) * 0.16, y: foe.y + (P.cy - foe.y) * 0.06 };
      } else p.tgt = { x: h.x - (goalX(p.team) - h.x) * 0.06, y: h.y };
      /* the ball is in our half: hard workers track back, lazy forwards stay up */
      if (p.role !== 'DF' && (b.x - P.cx) * dirOf(p.team) < 0 && !man) { const back = (p.role === 'FW' ? 0.1 : 0.22) * (0.4 + C.work); p.tgt = { x: lerp(p.tgt.x, ownX(p.team), back), y: p.tgt.y }; }
      if (rank === 0) p.tgt = { x: lerp(p.tgt.x, b.x, 0.25 + C.aggr * 0.25), y: lerp(p.tgt.y, b.y, 0.25 + C.aggr * 0.25) }; /* standing off: the calm jockey, the hot-headed close in */
      /* danger near our goal: the nearest midfielder drops in to help */
      if (S.danger > 0.55 && p.role === 'MF' && rank <= 2) { const og = ownX(p.team); p.tgt = { x: lerp(p.tgt.x, og + dirOf(p.team) * 90, 0.5), y: lerp(p.tgt.y, P.cy, 0.4) }; }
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

