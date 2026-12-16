/* ═══ contest: control, saves, headers, tackles ═══ */
function contest() {
  const b = M.ball;
  if (!b.owner) {
    /* aerial: headers from crosses and corners */
    if (b.cross && b.z >= 7 && b.z < 34) {
      let best = null, bd = 20;
      M.players.forEach((p) => { if (p.cd > 0 || !live(p) || p.role === 'GK') return; const d = dHypot(p.x - b.x, p.y - b.y) - pf(p, 'header') * 14; if (d < bd) { bd = d; best = p; } });
      const gk = M.players.find((p) => p.role === 'GK' && live(p) && dHypot(p.x - b.x, p.y - b.y) < 26 && inBox(b.x, b.y, p.team));
      if (gk && Math.random() < 0.06 + gk.gk / 99 * 0.1 + pf(gk, 'claim') * 0.25) { b.owner = gk; b.lastTouch = gk; b.z = 0; b.cross = false; gk.hold = rint(26, 44); M.saves[gk.team]++; feed(gk.short + ' comes and claims the cross.'); return; }
      if (best && Math.random() < 0.34 + pf(best, 'header') * 0.3) {
        const atk = b.lastTouch && b.lastTouch.team === best.team;
        const gx = goalX(best.team);
        b.cross = false;
        if (atk && Math.abs(gx - best.x) < BOX + 20) {
          const aimY = P.cy + rnd(GH * 0.42, -GH * 0.42);
          const T = tacOf(best.team);
          const hs = (0.18 - T.setp * 0.06) * clamp(1 - pf(best, 'header'), 0.4, 1);
          let a = dAtan2(aimY - b.y, gx - b.x) + rnd(hs, -hs);
          kickBall(best, dCos(a) * 8.4, dSin(a) * 8.4, -0.5);
          b.z = 18; b.shot = { by: best, type: 'header' };
          M.shots[best.team]++; M.xg[best.team] += 0.14; best.rat += 0.1;
          M.label = { text: 'Header', x: b.x, y: b.y, t: 60 };
          feed(pick([best.short + ' rises highest and heads it goalward!', 'Header from ' + best.short + '!', best.short + ' gets his head on it!']));
        } else {
          const a = dAtan2(rnd(1, -1) * 120, dirOf(best.team) * 200);
          kickBall(best, dCos(a) * 7, dSin(a) * 7, 3);
          if (!atk && Math.random() < 0.5) feed(best.short + ' heads it clear.');
        }
        return;
      }
    }
    const zLim = (p) => (p.role === 'GK' && inBox(p.x, p.y, p.team) ? 30 : p.wall && M.wallT > 0 ? 16 : 9);
    let best = null, bd = 17;
    M.players.forEach((p) => {
      if (p.cd > 0 || !live(p)) return;
      if (b.z >= zLim(p)) return;
      const d = dHypot(p.x - b.x, p.y - b.y);
      const reach = p.role === 'GK' ? 15 + (p.gk / 99) * 11 + pf(p, 'reach') * 12 : p.wall ? 14 : 16 + pf(p, 'intercept') * 8 + (b.shot ? pf(p, 'block') * 9 : 0);
      if (d < reach && d < bd + (p.role === 'GK' ? 6 : 0)) { bd = d; best = p; }
    });
    if (M.wallT > 0) M.wallT--;
    if (best) {
      const sp = dHypot(b.vx, b.vy);
      const ctrl = best.role === 'GK' ? 0.46 + (best.gk / 99) * 0.52 + pf(best, 'reflex') * 0.3 : 0.62 + (best.tech / 99) * 0.45 + pf(best, 'touch') * 0.3;
      const shot = b.shot;
      if (best.wall && shot) {
        b.vx = -b.vx * 0.35 + rnd(2, -2); b.vy = rnd(3, -3); b.vz = 2; b.spin = 0; best.cd = 14; b.lastTouch = best; b.shot = null;
        feed('Blocked by the wall!'); M.label = { text: 'Blocked', x: b.x, y: b.y, t: 50 }; best.wall = false;
        return;
      }
      /* first-time volley from a knock-down or cut-back */
      if (best.role !== 'GK' && shot == null && b.lastTouch && b.lastTouch.team === best.team && b.lastPass !== false && Math.abs(goalX(best.team) - best.x) < BOX + 40 && sp > 3 && sp < 9 && Math.random() < 0.18 + pf(best, 'volley') * 0.4) {
        b.owner = best; best.wind = { power: 1, type: Math.random() < 0.5 ? 'power' : 'placed', t: 0, max: 1, volley: true }; releaseShot(best); M.label.text = 'Volley'; return;
      }
      if (sp < 11 * ctrl) {
        if (best.role === 'GK' && shot && shot.by.team !== best.team) { M.saves[best.team]++; M.sot[shot.by.team]++; best.rat += 0.28; feed(pick([best.short + ' holds on to it. Safe hands.', 'Saved by ' + best.short + '.', best.short + ' gathers it comfortably.'])); M.label = { text: 'Save', x: b.x, y: b.y, t: 50 }; }
        if (b.lastTouch && b.lastTouch.team !== best.team) M.counter = { team: best.team, t: 110 };
        b.owner = best; b.lastTouch = best; b.z = 0; b.cross = false; b.shot = null; b.spin = 0;
        best.tgt = null; best.think = 1;
        if (best.role === 'GK') best.hold = rint(24, 44);
      } else {
        b.vx = -b.vx * 0.42 + rnd(2, -2); b.vy = -b.vy * 0.42 + rnd(2, -2); b.spin = 0; best.cd = 14; b.lastTouch = best;
        if (best.role === 'GK' && shot && shot.by.team !== best.team) {
          M.saves[best.team]++; M.sot[shot.by.team]++; best.rat += 0.3; b.shot = null;
          feed(pick([best.short + ' parries it away!', 'Great save from ' + best.short + '!', best.short + ' gets a strong hand to it!']), 'big');
          M.label = { text: 'Save', x: b.x, y: b.y, t: 60 };
          if (Math.random() < 0.45) { const atk = 1 - best.team; M.corners[atk]++; return restart('corner', atk, ownX(best.team) + dirOf(best.team) * 6, b.y < P.cy ? P.y + 6 : P.b - 6); }
        }
      }
    }
    /* keepers read shots (curl fools the read) */
    M.players.forEach((p) => {
      if (p.role !== 'GK' || p.dive > 0 || !live(p)) return;
      const line = ownX(p.team), toward = (p.team === 0 && b.vx < -2) || (p.team === 1 && b.vx > 2);
      if (toward && Math.abs(b.x - line) < 180 && Math.abs(b.y - P.cy) < GH * 1.1) {
        const t = Math.abs((b.x - line) / (b.vx || 1));
        const iy = b.y + b.vy * t;
        const readErr = ((1 - p.gk / 99) * 26 + Math.abs(b.spin) * 900) * clamp(1 - pf(p, 'reflex'), 0.5, 1);
        p.tgt = { x: line + dirOf(p.team) * 12, y: clamp(iy + rnd(readErr, -readErr), P.cy - GH / 2 - 8, P.cy + GH / 2 + 8) };
        p.dive = 26; p.think = 8;
      }
    });
  } else {
    const o = b.owner;
    M.players.forEach((p) => {
      if (p.team === o.team || p.cd > 0 || !live(p)) return;
      const T = tacOf(p.team);
      const d = dHypot(p.x - o.x, p.y - o.y);
      if (d < 26) {
        const ch = (0.034 + ((p.def - o.tech) / 99) * 0.034 + (p.role === 'GK' ? 0.05 : 0)) * (0.75 + T.aggression * 0.7) * (o.wind ? 1.3 : 1) * (1 + pf(p, 'tackle')) * clamp(1 - pf(o, 'resist'), 0.5, 1.2);
        if (Math.random() >= clamp(ch, 0.008, 0.16)) { if (d < 21 && Math.random() < 0.004 + (T.aggression + pf(p, 'aggro')) * 0.006) awardFoul(o, p); return; }
        const foul = Math.random() < clamp(0.1 + T.aggression * 0.16 - (p.def / 99) * 0.06 + pf(p, 'aggro') * 0.12 - pf(p, 'clean') * 0.1, 0.01, 0.5);
        if (foul) { awardFoul(o, p); return; }
        b.owner = null; b.lastTouch = p; o.wind = null;
        const a = dAtan2(p.vy || rnd(1, -1), p.vx || rnd(1, -1));
        b.vx = dCos(a) * rnd(4.4, 2); b.vy = dSin(a) * rnd(4.4, 2);
        o.cd = 22; p.cd = 7; p.rat += 0.12;
        M.counter = { team: p.team, t: 120 };
        if (Math.random() < 0.16) feed(pick([p.short + ' wins it back.', p.short + ' nips in and takes it.', 'Good tackle from ' + p.short + '.']));
      }
    });
  }
}

