/* ═══ penalty shootout · 2.5D first-person ═══ */
const ZONES = [[-1, 1], [0, 1], [1, 1], [-1, 0], [0, 0], [1, 0]];
const ZNAME = { '-1,1': 'Top left', '0,1': 'Top middle', '1,1': 'Top right', '-1,0': 'Bottom left', '0,0': 'Bottom middle', '1,0': 'Bottom right' };
const PEN_TIME = 300; /* 5 seconds at 60 steps a second */
const randn = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
function setupShootKick() {
  const so = M.shootout, team = so.turn;
  const pen = (p) => p.shoot + pf(p, 'deadball') * 80 + pf(p, 'pens') * 60;
  const shooters = M.players.filter((p) => p.team === team && p.role !== 'GK').sort((a, c) => pen(c) - pen(a));
  so.taker = shooters[so.round % shooters.length];
  so.keeper = M.players.find((p) => p.team !== team && p.role === 'GK');
  so.phase = team === 0 ? 'aim' : 'dive';
  so.choice = null; so.pk = so.auto ? [null, null] : so.pk; so.sent = false; so.forced = null; so.t = 0; so.res = null; so.timer = PEN_TIME; so.rushed = false; so.shot = null; so.keep = null; so.kpos = { u: 0, v: 0.3, rot: 0 }; so.ball = null;
}
function zoneUV(c, r) { return { u: c * 0.68, v: r ? 0.76 : 0.2 }; }
function penChoose(z) {
  const so = M.shootout; if (!so || so.done || (so.phase !== 'aim' && so.phase !== 'dive')) return;
  so.choice = z;
}
function penStrike() {
  const so = M.shootout, tk = so.taker, kp = so.keeper;
  /* where the shot goes */
  let sc, kc;
  const fz = so.forced;   /* a shootout played on the server: its kick, shown here */
  if (fz) {
    sc = ZONES[fz.aim]; kc = ZONES[fz.dive];
    so.shot = { u: fz.shot.u, v: fz.shot.v, c: sc[0], r: sc[1] };
    so.keep = { u: kc[0] * 0.6, v: kc[1] ? 0.7 : 0.25, c: kc[0], r: kc[1] };
    so.res = fz.res; M.shots[tk.team]++;
    return;
  }
  if (so.auto) { sc = so.pk[so.turn]; kc = so.pk[1 - so.turn]; }
  else if (so.turn === 0) { sc = so.choice || [0, 0]; kc = Math.random() < 0.22 ? [0, 0] : pick(ZONES); }
  else { sc = pick([[-1, 1], [1, 1], [-1, 0], [1, 0], [-1, 0], [1, 0], [0, 0], [0, 1]]); kc = so.choice || [0, 0]; }
  const base = zoneUV(sc[0], sc[1]);
  const err = ((1 - tk.shoot / 99) * 0.42 + (so.rushed ? 0.3 : 0) + 0.08 + Math.min(0.12, so.round * 0.02)) * clamp(1 - pf(tk, 'deadball') * 0.8 - pf(tk, 'pens'), 0.45, 1);   /* nerves grow in sudden death */
  const u = base.u + randn() * err, v = clamp(base.v + randn() * err * 0.7, 0.04, 1.3);
  so.shot = { u, v, c: sc[0], r: sc[1] };
  const kt = zoneUV(kc[0], kc[1]);
  so.keep = { u: kc[0] * 0.6, v: kc[1] ? 0.7 : 0.25, c: kc[0], r: kc[1] };
  /* outcome */
  let res;
  if (Math.abs(u) > 1.05 || v > 1.06) res = 'miss';
  else if (Math.abs(u) > 0.95 || v > 0.95) res = 'post';
  else {
    const reach = 0.4 + (kp.gk / 99) * 0.2 + pf(kp, 'penSave') * 0.15;
    const d = dHypot(u - so.keep.u, (v - so.keep.v) * 0.95);
    res = d < reach ? 'saved' : 'goal';
  }
  so.res = res;
  M.shots[tk.team]++;
}
/* a knockout tie (cup or tournament, finals above all) that ends level goes to penalties in the same match:
   both managers pick, the shooter's manager where to aim and the keeper's manager where to dive (5 seconds each kick;
   no pick = the player decides). The score stays the 90-minute score; the shootout is kept beside it. */
function startMatchShootout() {
  M.reg = M.score.slice(); M.min = 90 + M.stoppage;
  M.shootout = { round: 0, kicks: [[], []], turn: 0, phase: 'aim', choice: null, t: 0, done: false, auto: true, pk: [null, null] };
  M.state = 'shootout'; M.hold = 0;
  M.banner = { text: 'Penalties', sub: M.score[0] + ' – ' + M.score[1] + ' after 90 minutes', t: 160 };
  feed('Full time ' + M.score[0] + ' – ' + M.score[1] + '. It goes to penalties: five each, then sudden death.', 'big');
  if (typeof sfx === 'function') sfx('whistle2');
  setupShootKick();
}
/* a manager's pick in a match shootout: side 0/1, zone index into ZONES */
function penPick(side, zi) {
  const so = M.shootout; if (!so || !so.auto || so.done || (so.phase !== 'aim' && so.phase !== 'dive') || !ZONES[zi]) return false;
  if (so.pk[side]) return false; so.pk[side] = ZONES[zi]; return true;
}
function shootoutStep() {
  const so = M.shootout;
  if (so.done) return;
  if (so.auto && (so.phase === 'aim' || so.phase === 'dive')) {
    if (so.timer > 0) so.timer--;
    if ((so.pk[0] && so.pk[1]) || so.timer <= 0) {
      const sh = so.turn;
      if (!so.pk[sh]) { so.pk[sh] = pick([[-1, 1], [1, 1], [-1, 0], [1, 0], [-1, 0], [1, 0], [0, 0], [0, 1]]); }
      if (!so.pk[1 - sh]) so.pk[1 - sh] = Math.random() < 0.22 ? [0, 0] : pick(ZONES);
      so.phase = 'kick'; so.t = 0;
    }
    return;
  }
  if ((so.phase === 'aim' || so.phase === 'dive') && M.cfg.soServer) {
    if (so.choice && !so.sent) { so.sent = true; M.cfg.soServer.pick(ZONES.findIndex((z) => z[0] === so.choice[0] && z[1] === so.choice[1])); }
    if (so.timer > 0) so.timer--;
    if (so.fq && so.fq.length) { so.forced = so.fq.shift(); so.rushed = !!so.forced.rushed; so.phase = 'kick'; so.t = 0; }
    return;
  }
  if (so.phase === 'aim' || so.phase === 'dive') {
    if (so.choice == null) {
      so.timer--;
      if (so.timer <= 0) { so.rushed = so.phase === 'aim'; so.choice = so.phase === 'aim' ? [0, 0] : [0, 0]; feed(so.phase === 'aim' ? 'Time is up: ' + so.taker.short + ' rushes it down the middle.' : 'Time is up: you stay in the middle.', 'tip'); }
      return;
    }
    so.phase = 'kick'; so.t = 0;
    return;
  }
  if (so.phase === 'kick') {
    so.t++;
    if (so.t === 26) penStrike();
    if (so.t >= 26 && so.shot) {
      const f = clamp((so.t - 26) / 24, 0, 1), e = 1 - (1 - f) * (1 - f);
      const res = so.res;
      /* keeper dive */
      const kf = clamp((so.t - 28) / 18, 0, 1), ke = dSin((kf * Math.PI) / 2);
      so.kpos = { u: lerp(0, so.keep.u, ke), v: lerp(0.3, so.keep.v, ke), rot: so.keep.c * ke * 1.1 };
      /* ball: from the spot to the goal plane, then on */
      if (f < 1) so.ball = { p: e, u: so.shot.u * e, v: so.shot.v * e + dSin(f * Math.PI) * 0.12, z: 0 };
      else {
        const k = (so.t - 50) / 20;
        if (res === 'goal') so.ball = { p: 1 + Math.min(k, 1) * 0.12, u: so.shot.u, v: Math.max(0.05, so.shot.v - k * 0.4), z: 0 };
        else if (res === 'saved' || res === 'post') so.ball = { p: Math.max(0.55, 1 - k * 0.35), u: so.shot.u + (res === 'saved' ? so.keep.c || 1 : -Math.sign(so.shot.u || 1)) * k * 0.5, v: Math.max(0.05, so.shot.v + k * 0.3 - k * k * 0.6), z: 0 };
        else so.ball = { p: 1 + k * 0.3, u: so.shot.u * (1 + k * 0.4), v: so.shot.v + k * 0.2, z: 0 };
      }
      if (so.t === 50) {
        const tk = so.taker;
        if (res === 'goal') { M.score[so.turn]++; M.sot[so.turn]++; M.flash = 8; sfx('net', 0.9); sfx('roar', so.turn === (M.you || 0) ? 1 : 0.4); if (so.turn === 0) celebrate(0); } else sfx('ooh', 0.9);
        if (res === 'saved') { M.sot[so.turn]++; M.saves[1 - so.turn]++; }
        so.kicks[so.turn].push(res === 'goal');
        const mine = so.turn === (M.you || 0);   /* words from the viewer's side (looks only) */
        const txt = { goal: mine ? 'Goal' : 'They score', saved: mine ? 'Saved' : 'You saved it', post: 'Off the post', miss: 'Missed' }[res];
        M.banner = { text: txt, sub: ((so.forced && so.forced.taker) || tk.short) + ' · ' + ZNAME[so.shot.c + ',' + so.shot.r].toLowerCase() + (!mine ? ' · you went ' + ZNAME[so.keep.c + ',' + so.keep.r].toLowerCase() : ''), t: 70 };
        feed(M.teams[so.turn].short + ': ' + tk.short + (res === 'goal' ? ' scores, ' + ZNAME[so.shot.c + ',' + so.shot.r].toLowerCase() + '.' : res === 'saved' ? ' is saved!' : res === 'post' ? ' hits the post!' : ' misses the target!'), res === 'goal' ? 'goal' : 'big');
      }
    }
    if (so.t > 120) {
      const k0 = so.kicks[0], k1 = so.kicks[1];
      const g0 = k0.filter(Boolean).length, g1 = k1.filter(Boolean).length;
      const r0 = Math.max(0, 5 - k0.length), r1 = Math.max(0, 5 - k1.length);
      let done = false;
      if (k0.length <= 5 && k1.length <= 5) { if (g0 + r0 < g1 || g1 + r1 < g0) done = true; if (k0.length === 5 && k1.length === 5 && g0 !== g1) done = true; }
      else if (k0.length === k1.length && g0 !== g1) done = true;
      if (done) { so.done = true; M.state = 'end'; M.ended = true; M.min = 0; return; }
      if (so.turn === 1) so.round++;
      so.turn = 1 - so.turn;
      setupShootKick();
    }
  }
}

/* ── 2.5D renderer ── */
const SV = { x: 0, y: 1.25, z: -4, f: 1150, hz: 230 }; /* shooter camera, behind the ball */
const GW = 6, GHT = 2.2, GZ = 11;
function pj(x, y, z) { const d = Math.max(0.3, z - SV.z); const k = SV.f / d; return { x: 500 + (x - SV.x) * k, y: SV.hz - (y - SV.y) * k, k }; }
function crowd(ctx, y0, y1, cols, seed) {
  const R = seeded(seed);
  ctx.fillStyle = '#121A28'; ctx.fillRect(0, y0, W, y1 - y0);
  for (let row = 0; row < 9; row++) {
    const yy = y0 + 8 + row * ((y1 - y0 - 12) / 9);
    for (let x = 4; x < W; x += 11) {
      const c = cols[Math.floor(R() * cols.length)];
      ctx.fillStyle = c; ctx.globalAlpha = 0.25 + R() * 0.35;
      ctx.beginPath(); ctx.arc(x + R() * 5, yy + R() * 4, 3.2, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}
function boards(ctx, y, h) {
  ctx.fillStyle = '#0F1522'; ctx.fillRect(0, y, W, h);
  ctx.fillStyle = 'rgba(241,230,207,0.55)'; ctx.font = '700 ' + Math.round(h * 0.6) + 'px "Space Grotesk", sans-serif'; ctx.textAlign = 'center';
  for (let x = 70; x < W; x += 190) ctx.fillText('FOURSIDE', x, y + h * 0.72);
}
function figure(ctx, x, y, s, kit, rot, arms, skin) {
  /* x,y = feet on screen, s = pixels per metre */
  ctx.save(); ctx.translate(x, y - s * 0.95); ctx.rotate(rot || 0); ctx.translate(0, s * 0.95);
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.32, s * 0.07, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = kit.c2 || '#222'; ctx.lineCap = 'round';
  ctx.lineWidth = s * 0.13; ctx.beginPath(); ctx.moveTo(-s * 0.1, -s * 0.9); ctx.lineTo(-s * 0.16, -s * 0.05); ctx.moveTo(s * 0.1, -s * 0.9); ctx.lineTo(s * 0.16, -s * 0.05); ctx.stroke();
  ctx.fillStyle = kit.c1; roundRect(ctx, -s * 0.24, -s * 1.5, s * 0.48, s * 0.66, s * 0.12); ctx.fill();
  ctx.fillStyle = kit.c2; ctx.fillRect(-s * 0.05, -s * 1.48, s * 0.1, s * 0.62);
  ctx.strokeStyle = kit.c1; ctx.lineWidth = s * 0.11;
  const a = arms || 0; /* 0 down, 1 up and out */
  ctx.beginPath(); ctx.moveTo(-s * 0.22, -s * 1.42); ctx.lineTo(-s * (0.36 + a * 0.3), -s * (1.0 + a * 0.75)); ctx.moveTo(s * 0.22, -s * 1.42); ctx.lineTo(s * (0.36 + a * 0.3), -s * (1.0 + a * 0.75)); ctx.stroke();
  ctx.fillStyle = kit.trim || '#F1E6CF';
  [[-1], [1]].forEach(([sd]) => { ctx.beginPath(); ctx.arc(sd * s * (0.36 + a * 0.3), -s * (1.0 + a * 0.75), s * 0.075, 0, Math.PI * 2); ctx.fill(); });
  ctx.fillStyle = skin || '#7A4B30'; ctx.beginPath(); ctx.arc(0, -s * 1.66, s * 0.13, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function zoneRectS(c, r) { /* goal-mouth zone in shooter view */
  const x0 = (c - 0.5) * GW / 3 + 0, x1 = x0 + GW / 3; const y0 = r ? GHT / 2 : 0, y1 = y0 + GHT / 2;
  const a = pj(x0 + 0.05, y1 - 0.05, GZ), b = pj(x1 - 0.05, y0 + 0.03, GZ);
  return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
}
function ballPx(ctx, x, y, r, shadowY) {
  if (shadowY != null) { ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(x, shadowY, r, r * 0.3, 0, 0, Math.PI * 2); ctx.fill(); }
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
  g.addColorStop(0, '#FFFFFF'); g.addColorStop(1, '#C9C4B8');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(20,26,38,0.75)';
  ctx.beginPath(); ctx.arc(x, y, r * 0.3, 0, Math.PI * 2); ctx.fill();
  [0, 1, 2, 3, 4].forEach((i) => { const a = i * 1.2566 - 0.3; ctx.beginPath(); ctx.arc(x + dCos(a) * r * 0.78, y + dSin(a) * r * 0.78, r * 0.17, 0, Math.PI * 2); ctx.fill(); });
}
function timerRing(ctx, so, label) {
  const left = so.timer / PEN_TIME, secs = Math.ceil(so.timer / 60);
  const x = W / 2, y = 52;
  ctx.fillStyle = 'rgba(15,21,34,0.8)'; ctx.beginPath(); ctx.arc(x, y, 30, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(241,230,207,0.15)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, 26, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = left < 0.35 ? '#E8A07A' : '#F1E6CF'; ctx.beginPath(); ctx.arc(x, y, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left); ctx.stroke();
  ctx.fillStyle = '#F1E6CF'; ctx.textAlign = 'center'; ctx.font = '700 24px "Space Grotesk", sans-serif'; ctx.fillText(String(Math.max(0, secs)), x, y + 8);
  ctx.font = '600 13px Inter, sans-serif'; ctx.fillStyle = 'rgba(15,21,34,0.8)';
  const tw = ctx.measureText(label).width + 24; roundRect(ctx, x - tw / 2, y + 40, tw, 26, 13); ctx.fill();
  ctx.fillStyle = '#F1E6CF'; ctx.fillText(label, x, y + 58);
}
function drawShooter(ctx, so) {
  const T = M.teams;
  const awayCols = [T[1].kit.c1, T[1].kit.c2, '#C9CFDA'], homeCols = [T[0].kit.c1, T[0].kit.c2, '#C9CFDA'];
  /* stands and sky */
  ctx.fillStyle = '#0D131E'; ctx.fillRect(0, 0, W, H);
  crowd(ctx, 20, 268, awayCols.concat(homeCols), 7);
  boards(ctx, 266, 24);
  /* grass with stripes, receding */
  for (let z = 26, i = 0; z > -4; z -= 1.5, i++) {
    const a = pj(0, 0, z), b = pj(0, 0, z - 1.5);
    ctx.fillStyle = i % 2 ? '#2B4A3A' : '#30523F'; ctx.fillRect(0, Math.max(a.y, 290), W, b.y - Math.max(a.y, 290) + 1);
  }
  const vg = ctx.createLinearGradient(0, 290, 0, H); vg.addColorStop(0, 'rgba(0,0,0,0.25)'); vg.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = vg; ctx.fillRect(0, 290, W, H - 290);
  /* lines */
  ctx.strokeStyle = 'rgba(241,230,207,0.75)'; ctx.lineWidth = 2;
  const line = (pts) => { ctx.beginPath(); pts.forEach(([x, z], i) => { const q = pj(x, 0, z); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }); ctx.stroke(); };
  line([[-30, GZ], [30, GZ]]);
  line([[-5, GZ], [-5, GZ - 2.5], [5, GZ - 2.5], [5, GZ]]);
  line([[-9.5, GZ], [-9.5, GZ - 8.5], [9.5, GZ - 8.5], [9.5, GZ]]);
  const sp = pj(0, 0, 0); ctx.fillStyle = 'rgba(241,230,207,0.8)'; ctx.beginPath(); ctx.ellipse(sp.x, sp.y, 9, 3, 0, 0, Math.PI * 2); ctx.fill();
  /* net */
  const NB = GZ + 1.6;
  const corners = { tl: pj(-GW / 2, GHT, GZ), tr: pj(GW / 2, GHT, GZ), bl: pj(-GW / 2, 0, GZ), br: pj(GW / 2, 0, GZ), btl: pj(-GW / 2, GHT - 0.3, NB), btr: pj(GW / 2, GHT - 0.3, NB), bbl: pj(-GW / 2, 0, NB), bbr: pj(GW / 2, 0, NB) };
  ctx.fillStyle = 'rgba(241,230,207,0.06)';
  ctx.beginPath(); ctx.moveTo(corners.btl.x, corners.btl.y); ctx.lineTo(corners.btr.x, corners.btr.y); ctx.lineTo(corners.bbr.x, corners.bbr.y); ctx.lineTo(corners.bbl.x, corners.bbl.y); ctx.closePath(); ctx.fill();
  const shake = so.res === 'goal' && so.t > 50 && so.t < 80 ? dSin(so.t) * 3 * (1 - (so.t - 50) / 30) : 0;
  ctx.strokeStyle = 'rgba(241,230,207,0.22)'; ctx.lineWidth = 1;
  for (let i = 0; i <= 24; i++) { const x = -GW / 2 + (GW * i) / 24; const a = pj(x, GHT - 0.3, NB), b = pj(x, 0, NB); ctx.beginPath(); ctx.moveTo(a.x + shake, a.y); ctx.lineTo(b.x + shake * 0.5, b.y); ctx.stroke(); }
  for (let j = 0; j <= 9; j++) { const y = ((GHT - 0.3) * j) / 9; const a = pj(-GW / 2, y, NB), b = pj(GW / 2, y, NB); ctx.beginPath(); ctx.moveTo(a.x, a.y + shake); ctx.lineTo(b.x, b.y + shake); ctx.stroke(); }
  [[corners.tl, corners.btl], [corners.tr, corners.btr]].forEach(([a, b]) => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); });
  for (let i = 0; i <= 6; i++) { const z = GZ + (1.6 * i) / 6; [-GW / 2, GW / 2].forEach((x) => { const a = pj(x, GHT - (0.3 * i) / 6, z), b = pj(x, 0, z); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }); }
  /* zones while aiming */
  if (so.phase === 'aim') {
    ZONES.forEach(([c, r]) => {
      const z = zoneRectS(c, r); const on = so.choice && so.choice[0] === c && so.choice[1] === r;
      ctx.fillStyle = on ? 'rgba(241,230,207,0.32)' : 'rgba(241,230,207,0.05)'; ctx.fillRect(z.x, z.y, z.w, z.h);
      ctx.setLineDash([6, 5]); ctx.strokeStyle = 'rgba(241,230,207,0.4)'; ctx.strokeRect(z.x, z.y, z.w, z.h); ctx.setLineDash([]);
    });
  }
  /* keeper (on the line) */
  const kp = so.kpos || { u: 0, v: 0.3, rot: 0 };
  const kz = GZ - 0.2, kx = kp.u * (GW / 2), lift = Math.max(0, kp.v - 0.3) * GHT * 0.9;
  const kf = pj(kx, lift, kz);
  const kit = (so.keeper && M.teams[so.keeper.team].gkKit) || { c1: '#C9A24A', c2: '#7A5E22', trim: '#141A26' };
  if (so.phase === 'aim' || so.phase === 'dive' || so.t < 26) { const sway = dSin(Date.now() / 260) * 0.25; const kf2 = pj(sway, 0, kz); figure(ctx, kf2.x, kf2.y, kf2.k, kit, 0, 0.55); }
  else figure(ctx, kf.x, kf.y, kf.k, kit, kp.rot, 1);
  /* posts and bar in front of the net */
  const post = (x) => { const a = pj(x, GHT, GZ), b = pj(x, 0, GZ); const w = 0.12 * a.k; ctx.fillStyle = '#F4F1EA'; ctx.fillRect(a.x - w / 2, a.y - w / 2, w, b.y - a.y + w / 2); };
  post(-GW / 2); post(GW / 2);
  const ba = pj(-GW / 2, GHT, GZ), bb = pj(GW / 2, GHT, GZ); const bw = 0.12 * ba.k; ctx.fillStyle = '#F4F1EA'; ctx.fillRect(ba.x - bw / 2, ba.y - bw / 2, bb.x - ba.x + bw, bw);
  if (so.res === 'post' && so.t > 48 && so.t < 62) { ctx.strokeStyle = 'rgba(241,230,207,' + (62 - so.t) / 14 + ')'; ctx.lineWidth = 3; const q = pj(clamp(so.shot.u, -1, 1) * GW / 2, clamp(so.shot.v, 0, 1) * GHT, GZ); ctx.beginPath(); ctx.arc(q.x, q.y, 14 + (so.t - 48) * 3, 0, Math.PI * 2); ctx.stroke(); }
  /* ball */
  let bp = { x: 0, y: 0.11, z: 0 };
  if (so.ball) { const zz = so.ball.p * GZ; bp = { x: so.ball.u * (GW / 2), y: 0.11 + Math.max(0, so.ball.v * GHT - 0.11 * (1 - so.ball.p)), z: zz }; }
  else if (so.phase === 'kick' && so.t < 26) bp = { x: 0, y: 0.11 + (so.t > 18 ? 0.02 : 0), z: 0 };
  const bq = pj(bp.x, bp.y, bp.z), sh = pj(bp.x, 0, bp.z);
  const behindKeeper = bp.z > kz;
  if (!behindKeeper || so.res === 'goal') ballPx(ctx, bq.x, bq.y, Math.max(3, 0.11 * bq.k), sh.y);
  /* run-up: the boot comes in */
  if (so.phase === 'kick' && so.t < 30) { const f = so.t / 26; ctx.fillStyle = M.teams[so.turn].kit.c1; ctx.save(); ctx.translate(500 - 160 + f * 120, H + 40 - f * 90); ctx.rotate(-0.5); roundRect(ctx, -26, -90, 52, 150, 22); ctx.fill(); ctx.fillStyle = '#141A26'; roundRect(ctx, -30, -110, 66, 34, 14); ctx.fill(); ctx.restore(); }
  if (so.phase === 'aim') timerRing(ctx, so, so.choice ? 'Locked in' : 'Pick your spot: tap the goal');
}
/* keeper's first-person view: the posts frame your screen */
const FR = { x0: 70, x1: 930, y0: 56, y1: 586 };
function frUV(u, v) { return { x: lerp(FR.x0, FR.x1, (u + 1) / 2), y: lerp(FR.y1, FR.y0, v) }; }
function drawKeeper(ctx, so) {
  const T = M.teams;
  ctx.fillStyle = '#0D131E'; ctx.fillRect(0, 0, W, H);
  crowd(ctx, 0, 262, [T[0].kit.c1, T[0].kit.c2, '#C9CFDA'], 11);
  boards(ctx, 258, 22);
  const hz = 300, cam = { y: 1.6, z: 11.6, f: 820 };
  const pk = (x, y, z) => { const d = Math.max(0.3, cam.z - z), k = cam.f / d; return { x: 500 + x * k, y: hz - (y - cam.y) * k, k }; };
  for (let z = -24, i = 0; z < 11.6; z += 1.5, i++) { const a = pk(0, 0, z), b = pk(0, 0, z + 1.5); ctx.fillStyle = i % 2 ? '#2B4A3A' : '#30523F'; ctx.fillRect(0, Math.max(a.y, 280), W, b.y - Math.max(a.y, 280) + 1); }
  ctx.strokeStyle = 'rgba(241,230,207,0.7)'; ctx.lineWidth = 2;
  const line = (pts) => { ctx.beginPath(); pts.forEach(([x, z], i) => { const q = pk(x, 0, z); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }); ctx.stroke(); };
  line([[-9.5, GZ - 8.5], [9.5, GZ - 8.5]]); line([[-5, GZ - 2.5], [5, GZ - 2.5]]); line([[-5, GZ - 2.5], [-5, GZ]]); line([[5, GZ - 2.5], [5, GZ]]); line([[-9.5, GZ - 8.5], [-9.5, GZ]]); line([[9.5, GZ - 8.5], [9.5, GZ]]);
  const sp = pk(0, 0, 0); ctx.fillStyle = 'rgba(241,230,207,0.8)'; ctx.beginPath(); ctx.ellipse(sp.x, sp.y, 6, 2, 0, 0, Math.PI * 2); ctx.fill();
  /* the taker */
  const tk = so.taker; const tkit = T[so.turn].kit;
  const run = so.phase === 'kick' ? clamp(so.t / 26, 0, 1) : 0;
  const tp = pk(-0.9 + run * 0.75, 0, -2.2 + run * 2.05);
  figure(ctx, tp.x, tp.y, tp.k, tkit, run > 0.9 ? 0.25 : 0, 0.1);
  /* ball */
  if (!so.ball) { const bq = pk(0, 0.11, 0); ballPx(ctx, bq.x, bq.y, Math.max(3, 0.11 * bq.k), bq.y + 0.11 * bq.k); }
  /* net beyond the frame */
  ctx.fillStyle = 'rgba(13,19,30,0.55)';
  ctx.fillRect(0, 0, FR.x0, H); ctx.fillRect(FR.x1, 0, W - FR.x1, H); ctx.fillRect(FR.x0, 0, FR.x1 - FR.x0, FR.y0);
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.rect(FR.x0, FR.y0, FR.x1 - FR.x0, H); ctx.clip('evenodd');
  ctx.strokeStyle = 'rgba(241,230,207,0.16)'; ctx.lineWidth = 1;
  for (let x = -40; x < W + 40; x += 14) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 30, H); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x + 30, 0); ctx.lineTo(x, H); ctx.stroke(); }
  ctx.restore();
  /* redraw the open goal mouth on top of the mesh */
  ctx.save(); ctx.beginPath(); ctx.rect(FR.x0, FR.y0, FR.x1 - FR.x0, FR.y1 - FR.y0); ctx.clip();
  ctx.restore();
  /* posts: big, close, the edges of your world */
  const pg = ctx.createLinearGradient(0, 0, 40, 0); pg.addColorStop(0, '#D9D4C8'); pg.addColorStop(1, '#FFFFFF');
  ctx.fillStyle = '#F4F1EA';
  ctx.fillRect(FR.x0 - 26, FR.y0 - 26, 26, H); ctx.fillRect(FR.x1, FR.y0 - 26, 26, H); ctx.fillRect(FR.x0 - 26, FR.y0 - 26, FR.x1 - FR.x0 + 52, 26);
  ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(FR.x0 - 8, FR.y0, 8, H); ctx.fillRect(FR.x1 + 18, FR.y0, 8, H); ctx.fillRect(FR.x0, FR.y0 - 8, FR.x1 - FR.x0, 8);
  /* zones */
  if (so.phase === 'dive') {
    ZONES.forEach(([c, r]) => {
      const a = frUV(c * 2 / 3 - 1 / 3, r ? 1 : 0.5), b = frUV(c * 2 / 3 + 1 / 3, r ? 0.5 : 0);
      const on = so.choice && so.choice[0] === c && so.choice[1] === r;
      ctx.fillStyle = on ? 'rgba(241,230,207,0.22)' : 'rgba(241,230,207,0.035)'; ctx.fillRect(a.x + 4, a.y + 4, b.x - a.x - 8, b.y - a.y - 8);
      ctx.setLineDash([7, 6]); ctx.strokeStyle = 'rgba(241,230,207,0.32)'; ctx.strokeRect(a.x + 4, a.y + 4, b.x - a.x - 8, b.y - a.y - 8); ctx.setLineDash([]);
    });
  }
  /* incoming ball */
  if (so.ball) {
    const p = Math.min(so.ball.p, 1.2);
    const s0 = pk(0, 0.11, 0); const end = frUV(clamp(so.ball.u, -1.3, 1.3), clamp(so.ball.v, -0.1, 1.2));
    const e = Math.min(1, p);
    const x = lerp(s0.x, end.x, e * e), y = lerp(s0.y, end.y, e * e);
    const r = lerp(Math.max(3, 0.11 * s0.k), 64, Math.pow(e, 3));
    if (so.res !== 'saved' || so.t < 52) ballPx(ctx, x, y, r, null);
  }
  /* your gloves */
  const kp = so.kpos || { u: 0, v: 0.3, rot: 0 };
  const g = frUV(kp.u * 1.05, kp.v);
  const idle = so.phase === 'dive' || so.t < 28;
  const gx = idle ? 500 : g.x, gy = idle ? 560 + dSin(Date.now() / 300) * 4 : g.y;
  const gk = (so.keeper && M.teams[so.keeper.team].gkKit) || { c1: '#3F7A5A', c2: '#2E4A3C', trim: '#F7F5F0' };
  [-1, 1].forEach((sd) => {
    ctx.save(); ctx.translate(gx + sd * (idle ? 110 : 44), gy + (idle ? 40 : 0)); ctx.rotate(sd * 0.25 + kp.rot * 0.4); ctx.scale(0.72, 0.72);
    ctx.fillStyle = gk.c1; roundRect(ctx, -40, 30, 80, 140, 30); ctx.fill();
    ctx.fillStyle = gk.trim || '#F7F5F0'; roundRect(ctx, -46, -46, 92, 96, 30); ctx.fill();
    ctx.fillStyle = gk.c2; roundRect(ctx, -46, 26, 92, 16, 6); ctx.fill();
    ctx.restore();
  });
  if (so.phase === 'dive') timerRing(ctx, so, so.choice ? 'Locked in' : 'Where will you dive? Tap the goal');
  if (so.res === 'saved' && so.t > 50 && so.t < 64) { ctx.fillStyle = 'rgba(241,230,207,' + (64 - so.t) * 0.03 + ')'; ctx.fillRect(0, 0, W, H); }
}
function drawPen(ctx) {
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  const so = M.shootout;
  if (so.turn === (M.you || 0)) drawShooter(ctx, so); else drawKeeper(ctx, so);
  /* scoreboard strip */
  const T = M.teams;
  const SB = H - 80;
  ctx.fillStyle = 'rgba(15,21,34,0.82)'; roundRect(ctx, 16, SB, 250, 62, 12); ctx.fill();
  ctx.textAlign = 'left'; ctx.font = '600 13px Inter, sans-serif';
  [0, 1].forEach((t) => {
    const y = SB + 24 + t * 26; ctx.fillStyle = '#EDEFF3'; ctx.fillText(T[t].short, 30, y);
    const ks = so.kicks[t];
    for (let i = 0; i < Math.max(5, ks.length); i++) { const x = 86 + i * 20; ctx.beginPath(); ctx.arc(x, y - 4, 6.5, 0, Math.PI * 2); if (i < ks.length) { ctx.fillStyle = ks[i] ? '#9CCB9F' : '#E8A07A'; ctx.fill(); } else { ctx.strokeStyle = 'rgba(241,230,207,0.35)'; ctx.lineWidth = 1.5; ctx.stroke(); } }
  });
  ctx.textAlign = 'right'; ctx.font = '500 12px Inter, sans-serif'; ctx.fillStyle = '#A7B0C2';
  ctx.fillStyle = 'rgba(15,21,34,0.8)'; roundRect(ctx, W - 250, SB + 34, 234, 28, 14); ctx.fill(); ctx.fillStyle = '#E2CB95';
  ctx.fillText(so.turn === (M.you || 0) ? 'You are shooting · ' + (so.taker ? so.taker.short : '') : 'You are in goal · ' + (so.keeper ? so.keeper.short : ''), W - 30, SB + 53);
  if (M.flash > 0) { ctx.fillStyle = 'rgba(241,230,207,' + M.flash * 0.02 + ')'; ctx.fillRect(0, 0, W, H); }
  drawParts(ctx);
  if (M.banner) {
    const t = M.banner.t, a = Math.min(1, t / 20);
    ctx.fillStyle = 'rgba(15,21,34,' + 0.6 * a + ')'; ctx.fillRect(0, H / 2 - 56, W, 112);
    ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(241,230,207,' + a + ')';
    ctx.font = '700 52px "Space Grotesk", sans-serif'; ctx.fillText(M.banner.text.toUpperCase(), W / 2, H / 2 + 8);
    if (M.banner.sub) { ctx.font = '500 15px Inter, sans-serif'; ctx.fillStyle = 'rgba(237,239,243,' + 0.8 * a + ')'; ctx.fillText(M.banner.sub, W / 2, H / 2 + 36); }
  }
}
function penClickZone(px, py) {
  const so = M.shootout; if (!so) return null;
  if (so.turn === (M.you || 0)) { for (const [c, r] of ZONES) { const z = zoneRectS(c, r); if (px >= z.x - 6 && px <= z.x + z.w + 6 && py >= z.y - 6 && py <= z.y + z.h + 6) return [c, r]; } return null; }
  if (px < FR.x0 || px > FR.x1 || py < FR.y0 || py > FR.y1) return null;
  const u = ((px - FR.x0) / (FR.x1 - FR.x0)) * 2 - 1, v = (FR.y1 - py) / (FR.y1 - FR.y0);
  return [u < -1 / 3 ? -1 : u > 1 / 3 ? 1 : 0, v > 0.5 ? 1 : 0];
}

