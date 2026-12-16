/* VOLTA match simulation: 4-a-side agents with steering, ball physics and a simple brain. */
var P = { x: 0, y: 0, w: 800, h: 456 }; P.cx = 400; P.cy = 228; P.r = 800;
var GH = 120, BR = 7, PR = 12, BOX = 120, BOXH = 190;
var MINPF = 90 / (240 * 60);
var rnd = function (a, b) { a = a == null ? 1 : a; b = b || 0; return b + Math.random() * (a - b); };
var rint = function (a, b) { return Math.floor(a + Math.random() * (b - a + 1)); };
var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
var lerp = function (a, b, t) { return a + (b - a) * t; };
var pick = function (a) { return a[Math.floor(Math.random() * a.length)]; };
var goalX = function (t) { return t === 0 ? P.r : P.x; };
var ownX = function (t) { return t === 0 ? P.x : P.r; };
var inBox = function (x, y, side) { return Math.abs(x - ownX(side)) < BOX && Math.abs(y - P.cy) < BOXH / 2; };

var SHAPES = {
  '1-1-1': { name: 'The Diamond', slots: [['DEF', 0.22, 0.5], ['MID', 0.42, 0.32], ['FWD', 0.63, 0.64]] },
  '2-1': { name: 'The Wall', slots: [['DEF', 0.22, 0.3], ['DEF', 0.22, 0.7], ['FWD', 0.6, 0.5]] },
  '1-2': { name: 'Twin Strikers', slots: [['DEF', 0.24, 0.5], ['FWD', 0.58, 0.3], ['FWD', 0.58, 0.7]] },
  '0-3-0': { name: 'Midfield Triangle', slots: [['MID', 0.34, 0.24], ['MID', 0.46, 0.5], ['MID', 0.34, 0.76]] },
  '3-0': { name: 'Fortress', slots: [['DEF', 0.2, 0.22], ['DEF', 0.17, 0.5], ['DEF', 0.2, 0.78]] },
  '0-3': { name: 'Blitz', slots: [['FWD', 0.54, 0.22], ['FWD', 0.6, 0.5], ['FWD', 0.54, 0.78]] }
};
var TACTIC_DIALS = {
  attack: { line: 0.72, press: 0.72, tempo: 0.62, width: 0.55, direct: 0.5, shoot: 0.66, risk: 0.62, aggression: 0.55, counter: 0.45, sweeper: 0.55 },
  balanced: { line: 0.5, press: 0.5, tempo: 0.5, width: 0.5, direct: 0.5, shoot: 0.5, risk: 0.5, aggression: 0.5, counter: 0.5, sweeper: 0.4 },
  park: { line: 0.26, press: 0.32, tempo: 0.42, width: 0.38, direct: 0.62, shoot: 0.42, risk: 0.35, aggression: 0.5, counter: 0.78, sweeper: 0.25 }
};
var TEAMS = [
  { name: 'Lagos Lightning', short: 'Lagos', color: '#FF7A3D', roster: [
    { name: 'Okafor', num: 1, pace: 58, skill: 56, shooting: 30, composure: 76, stamina: 80, reflex: 82, positioning: 79 },
    { name: 'Bello', num: 4, pace: 70, skill: 64, shooting: 52, composure: 80, stamina: 84 },
    { name: 'Adeyemi', num: 8, pace: 76, skill: 82, shooting: 68, composure: 74, stamina: 80 },
    { name: 'Flash', num: 9, pace: 90, skill: 80, shooting: 84, composure: 70, stamina: 76 }] },
  { name: 'Abuja Arrows', short: 'Abuja', color: '#4FB3FF', roster: [
    { name: 'Danjuma', num: 1, pace: 56, skill: 52, shooting: 28, composure: 74, stamina: 80, reflex: 80, positioning: 77 },
    { name: 'Iron Wall', num: 5, pace: 66, skill: 60, shooting: 48, composure: 84, stamina: 86 },
    { name: 'Kalu', num: 10, pace: 74, skill: 80, shooting: 70, composure: 72, stamina: 78 },
    { name: 'Musa', num: 11, pace: 88, skill: 78, shooting: 84, composure: 68, stamina: 76 }] }
];
var WEATHER = { clear: { drag: 1, slip: 1 }, rain: { drag: 0.992, slip: 0.9 } };

var M = null;
var LINES = {
  pass: ['{a} finds {b}.', '{a} slides it to {b}.', 'Neat from {a}, into {b}.', '{a} plays it into {b}\'s feet.'],
  loft: ['{a} chips it over the top for {b}.', 'Long ball from {a}, looking for {b}.'],
  shot: ['{a} lets fly!', '{a} shapes to shoot...', 'Sight of goal for {a}. Shoots!', '{a} goes for the far corner!'],
  tackle: ['{a} wins it back with a strong challenge.', '{a} nips in and takes it.', 'Great recovery from {a}.'],
  save: ['{a} gathers it. Safe hands.', 'Big save from {a}!', '{a} gets down well to stop it.'],
  parry: ['{a} parries it away!', 'Fingertips from {a}!'],
  dribble: ['{a} drops a shoulder and goes past.', '{a} skips away from the challenge.', 'Lovely footwork from {a}.']
};
function say(text, kind) {
  M.feed.unshift({ min: Math.floor(M.min) + "'", text: text, kind: kind || 'info' });
  if (M.feed.length > 8) M.feed.length = 8;
}
function line(k, a, b) { return pick(LINES[k]).replace('{a}', a ? a.name : '').replace('{b}', b ? b.name : ''); }
function teamOf(t) { return TEAMS[t]; }

function mkPlayers(t, shapeKey) {
  var T = TEAMS[t], shape = SHAPES[shapeKey], list = [];
  T.roster.forEach(function (r, i) {
    var gk = i === 0, slot = gk ? ['GK', 0.05, 0.5] : shape.slots[i - 1];
    list.push({
      team: t, name: r.name, num: r.num, role: slot[0], hx: slot[1], hy: slot[2],
      pace: r.pace, tech: r.skill, shoot: r.shooting, pass: r.skill * 0.6 + r.composure * 0.4,
      def: r.composure * 0.7 + r.stamina * 0.3, gk: gk ? r.reflex * 0.6 + r.positioning * 0.4 : 18, fit: r.stamina,
      stam: 100, x: 0, y: 0, vx: 0, vy: 0, fx: t ? -1 : 1, fy: 0, cd: 0, think: rint(1, 20), hold: 0, dive: 0,
      wind: null, card: 0, off: false, boost: 0, tgt: null, marked: false
    });
  });
  return list;
}
function setShape(t, shapeKey) {
  var shape = SHAPES[shapeKey];
  M.shape[t] = shapeKey;
  M.players.filter(function (p) { return p.team === t && p.role !== 'GK'; }).forEach(function (p, i) {
    p.role = shape.slots[i][0]; p.hx = shape.slots[i][1]; p.hy = shape.slots[i][2];
  });
}
function newMatch(opts) {
  M = {
    score: [0, 0], min: 0, half: 1, state: 'kickoff', hold: 70, stoppage: 0,
    ball: { x: P.cx, y: P.cy, vx: 0, vy: 0, z: 0, vz: 0, owner: null, last: null, trail: [] },
    players: mkPlayers(0, opts.shape0 || '1-1-1').concat(mkPlayers(1, opts.shape1 || '1-1-1')),
    shape: [opts.shape0 || '1-1-1', opts.shape1 || '1-1-1'],
    tac: [TACTIC_DIALS[opts.tactic || 'balanced'], TACTIC_DIALS.balanced],
    weather: WEATHER.clear, homeBoost: 0,
    poss: [0, 0], shots: [0, 0], sot: [0, 0], saves: [0, 0], tack: [0, 0], fouls: [0, 0], corners: [0, 0], cards: [0, 0],
    mom: 0, counter: null, kickoffTeam: 0, set: null, pen: null, decision: null, lastDecision: -20,
    fx: [], banner: null, shake: 0, goalT: 0, lastPasser: null, lastScorer: null, ended: false,
    feed: [{ min: "0'", text: 'Kick-off. Lagos Lightning get us started.', kind: 'info' }]
  };
  resetPositions(0);
  return M;
}
var live = function (p) { return !p.off; };
var mates = function (p) { return M.players.filter(function (q) { return q.team === p.team && q !== p && live(q); }); };

function homeSpot(p) {
  var b = M.ball, T = M.tac[p.team];
  var sx = clamp((b.x - P.cx) / (P.w / 2), -1, 1), sy = clamp((b.y - P.cy) / (P.h / 2), -1, 1);
  var gkF = p.role === 'GK' ? 0.2 : 1;
  var fx = p.team === 0 ? p.hx : 1 - p.hx;
  var lineShift = (T.line - 0.5) * 0.14 * (p.team === 0 ? 1 : -1) * (p.role === 'GK' ? 0.25 : 1);
  var widthF = 0.8 + T.width * 0.45;
  var x = P.x + (fx + lineShift) * P.w + sx * P.w * 0.17 * gkF;
  var y = P.cy + (p.hy - 0.5) * P.h * widthF + sy * P.h * 0.28 * gkF;
  return { x: clamp(x, P.x + 10, P.r - 10), y: clamp(y, P.y + 12, P.y + P.h - 12) };
}
function resetPositions(kick) {
  M.players.forEach(function (p) {
    var fx = p.team === 0 ? p.hx * 0.9 : 1 - p.hx * 0.9;
    p.x = P.x + fx * P.w; p.y = P.y + p.hy * P.h;
    p.vx = p.vy = 0; p.cd = 0; p.hold = 0; p.dive = 0; p.wind = null; p.tgt = null;
    if (p.team !== kick) p.x = p.team === 0 ? Math.min(p.x, P.cx - 50) : Math.max(p.x, P.cx + 50);
  });
  var taker = M.players.filter(function (p) { return p.team === kick && p.role !== 'GK' && live(p); }).sort(function (a, c) { return Math.abs(a.hx - 0.6) - Math.abs(c.hx - 0.6); })[0];
  taker.x = P.cx + (kick === 0 ? -15 : 15); taker.y = P.cy;
  var b = M.ball; b.x = P.cx; b.y = P.cy; b.vx = b.vy = b.z = b.vz = 0; b.owner = null; b.trail.length = 0;
  M.kicker = taker; M.set = null; M.pen = null;
}

/* steering: accelerate toward a target, limited by pace and legs */
function seek(p, tx, ty, boost) {
  var T = M.tac[p.team];
  var dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1;
  var stam = 0.86 + 0.14 * (p.stam / 100);
  var counter = M.counter && M.counter.team === p.team && M.counter.t > 0 ? 1.07 + T.counter * 0.12 : 1;
  var home = p.team === 0 ? 1 + M.homeBoost : 1;
  var max = (1.7 + p.pace / 99 * 1.7) * (boost || 1) * stam * counter * home * M.weather.slip * (p.boost > 0 ? 1.1 : 1);
  var acc = 0.085 + p.pace / 99 * 0.085;
  var want = Math.min(max, d * 0.28);
  p.vx += (dx / d * want - p.vx) * acc * 2.2; p.vy += (dy / d * want - p.vy) * acc * 2.2;
  var sp = Math.hypot(p.vx, p.vy);
  if (sp > max) { p.vx *= max / sp; p.vy *= max / sp; }
  var drain = (sp > 2.4 ? 0.010 : 0.0035) * (1 + T.press * 0.35);
  p.stam = clamp(p.stam - drain * (1 - p.fit / 240) + 0.003, 25, 100);
}
function nearest(list, x, y) {
  var best = null, bd = 1e9;
  list.forEach(function (p) { var d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y); if (d < bd) { bd = d; best = p; } });
  return best;
}
function pressureAt(x, y, team) {
  var n = 0;
  M.players.forEach(function (p) { if (p.team === team || !live(p)) return; var d = Math.hypot(p.x - x, p.y - y); if (d < 60) n += 1 - d / 60; });
  return n;
}
function laneBlocked(ax, ay, bx, by, team, tol) {
  var d = Math.hypot(bx - ax, by - ay), n = Math.max(2, Math.floor(d / 22));
  for (var i = 1; i < n; i++) {
    var t = i / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
    for (var k = 0; k < M.players.length; k++) { var q = M.players[k]; if (q.team !== team && live(q) && Math.hypot(q.x - x, q.y - y) < (tol || 15)) return true; }
  }
  return false;
}
function ring(x, y, r, color, life) { if (M.fx.length < 40) M.fx.push({ x: x, y: y, r0: 4, r1: r, life: life || 18, max: life || 18, color: color || '#FFFFFF' }); }

/* actions */
function kick(p, vx, vy, vz) {
  var b = M.ball; b.owner = null; b.last = p; b.vx = vx; b.vy = vy; b.vz = vz || 0; b.shot = null;
  p.cd = 18; ring(b.x, b.y, 14 + Math.hypot(vx, vy) * 1.6, '#FFFFFF', 16);
}
function beginShot(p, extra) {
  var T = M.tac[p.team];
  var power = clamp(0.55 + p.shoot / 160 + T.shoot * 0.2 + (extra || 0) + rnd(0.15, -0.05), 0.4, 1.3);
  p.wind = { t: 0, max: Math.max(5, Math.round(13 - p.shoot / 16 - T.tempo * 3)), power: power, bar: 0, focus: extra ? 0.6 : 1 };
}
function releaseShot(p) {
  var b = M.ball, gx = goalX(p.team), w = p.wind || { power: 1, focus: 1 };
  var aimY = P.cy + rnd(GH * 0.36, -GH * 0.36);
  var a = Math.atan2(aimY - b.y, gx - b.x);
  var dist = Math.hypot(gx - b.x, aimY - b.y);
  var err = (1 - p.shoot / 99) * 0.21 * (0.6 + dist / 500) * (1.25 - w.power * 0.25) * w.focus;
  a += rnd(err, -err);
  var pw = (8.4 + p.shoot / 99 * 4.6) * (0.82 + w.power * 0.26);
  kick(p, Math.cos(a) * pw, Math.sin(a) * pw, dist > 280 ? rnd(2.2, 0.6) : rnd(0.6, 0));
  p.wind = null; M.shots[p.team]++; b.shot = p.team;
  M.mom = clamp(M.mom + (p.team === 0 ? 0.08 : -0.08), -1, 1);
  M.shake = Math.max(M.shake, 2.5);
  ring(b.x, b.y, 34, TEAMS[p.team].color, 22);
  if (Math.random() < 0.6) say(line('shot', p));
}
function passTo(p, q, loft) {
  var b = M.ball, T = M.tac[p.team];
  var d = Math.hypot(q.x - b.x, q.y - b.y);
  var lead = Math.min(26, d * 0.11) * (1 + T.tempo * 0.3);
  var tx = q.x + q.vx * lead * 0.5, ty = q.y + q.vy * lead * 0.5;
  var a = Math.atan2(ty - b.y, tx - b.x);
  var err = (1 - p.pass / 99) * 0.15 * (1 + T.risk * 0.25) * (M.weather.slip < 1 ? 1.2 : 1);
  a += rnd(err, -err);
  var sp = clamp(d * 0.088, 3.4, 8.4) * (loft ? 1.08 : 1) * (0.94 + T.tempo * 0.12);
  kick(p, Math.cos(a) * sp, Math.sin(a) * sp, loft ? rnd(3.6, 2.4) : 0);
  M.lastPasser = p;
  if (Math.random() < (loft ? 0.5 : 0.12)) say(line(loft ? 'loft' : 'pass', p, q));
}
function clearIt(p) {
  var dir = p.team === 0 ? 1 : -1;
  var a = Math.atan2(rnd(1, -1) * P.h * 0.35 + P.cy - p.y, dir * 380);
  kick(p, Math.cos(a) * 8.4, Math.sin(a) * 8.4, rnd(4.2, 3));
  if (Math.random() < 0.3) say(p.name + ' clears it long.');
}
function bestOut(p) {
  var best = null, bs = -9;
  mates(p).forEach(function (q) {
    var d = Math.hypot(q.x - p.x, q.y - p.y); if (d < 50) return;
    var prog = p.team === 0 ? (q.x - P.x) / P.w : (P.r - q.x) / P.w;
    var s = prog - pressureAt(q.x, q.y, p.team) * 0.8 - d / 900;
    if (s > bs) { bs = s; best = q; }
  });
  return best;
}
function dribbleTarget(p, pressW) {
  var gx = goalX(p.team), bd = null, bv = -9;
  for (var k = -2; k <= 2; k++) {
    var a = Math.atan2(P.cy - p.y, gx - p.x) + k * 0.42;
    var tx = p.x + Math.cos(a) * 90, ty = p.y + Math.sin(a) * 90;
    if (tx < P.x + 16 || tx > P.r - 16 || ty < P.y + 16 || ty > P.y + P.h - 16) continue;
    var v = (p.team === 0 ? tx : -tx) / 300 - pressureAt(tx, ty, p.team) * (pressW || 0.85) - Math.abs(k) * 0.06;
    if (v > bv) { bv = v; bd = { x: tx, y: ty }; }
  }
  return bd || { x: gx, y: P.cy };
}

/* the brain of the player on the ball */
function decideCarrier(p) {
  var T = M.tac[p.team], gx = goalX(p.team);
  var dg = Math.hypot(gx - p.x, P.cy - p.y);
  var press = pressureAt(p.x, p.y, p.team);
  var ang = 1 - clamp(Math.abs(p.y - P.cy) / (GH * 2.4), 0, 1);
  var blocked = laneBlocked(p.x, p.y, gx, P.cy, p.team, 13) ? 0.45 : 1;
  var shotQ = clamp(1 - dg / 420, 0, 1) * (0.45 + 0.55 * ang) * blocked;
  var thr = 0.58 - p.shoot / 99 * 0.13 - T.shoot * 0.1;
  var panic = press > 1.9 + T.risk * 0.8;

  if (p.team === 0 && M.userCalls && !panic && shotQ > thr - 0.1 && dg < 330 && M.min - M.lastDecision > 8 && Math.random() < 0.7) {
    M.decision = { p: p, left: 6, auto: shotQ > thr ? 'shoot' : 'pass' };
    M.lastDecision = M.min;
    say(p.name + ' has a sight of goal. Your call.', 'you');
    return;
  }
  if (!panic && shotQ > thr && dg < 340) { beginShot(p); return; }

  var prog = function (q) { return p.team === 0 ? (q.x - P.x) / P.w : (P.r - q.x) / P.w; };
  var myScore = prog(p) * 1.15 - press * 0.55;
  var best = null, bs = -9, bLoft = false;
  mates(p).forEach(function (q) {
    if (q.role === 'GK' && prog(q) > 0.35) return;
    var d = Math.hypot(q.x - p.x, q.y - p.y); if (d < 40 || d > 460) return;
    var loft = d > 230 || (T.direct > 0.6 && d > 180);
    var bl = laneBlocked(p.x, p.y, q.x, q.y, p.team, loft ? 9 : 15);
    if (bl && !loft && !panic && T.risk < 0.75) return;
    var s = prog(q) * (1.15 + T.direct * 0.5) - pressureAt(q.x, q.y, p.team) * 0.7 - d / 720 * (1.4 - T.direct) + p.pass / 99 * 0.25;
    if (bl) s -= 0.35;
    if (q.role === 'GK') s -= 0.55;
    if (panic) s += 0.5 - pressureAt(q.x, q.y, p.team) * 0.3;
    if (s > bs) { bs = s; best = q; bLoft = loft; }
  });
  if (best && (panic || bs > myScore + 0.06 - press * 0.12)) { passTo(p, best, bLoft); return; }
  if (press > 1.5 && prog(p) < 0.34) { clearIt(p); return; }
  p.tgt = dribbleTarget(p);
}
function gkSpot(p) {
  var b = M.ball, T = M.tac[p.team], ln = ownX(p.team), inn = p.team === 0 ? 1 : -1;
  var threat = !b.owner || b.owner.team !== p.team;
  var rush = threat && Math.abs(b.x - ln) < 180 + T.sweeper * 110;
  var depth = rush ? Math.min(64 + T.sweeper * 56, Math.abs(b.x - ln) * (0.34 + T.sweeper * 0.22)) : 15;
  var aim = P.cy + (b.y - P.cy) * (rush ? 0.8 : 0.62);
  return { x: ln + inn * depth, y: clamp(aim, P.cy - GH / 2 + 6, P.cy + GH / 2 - 6) };
}
function think(p) {
  var b = M.ball, T = M.tac[p.team], mine = b.owner && b.owner.team === p.team;
  if (p.role === 'GK') { p.tgt = gkSpot(p); return; }
  if (b.owner === p) { decideCarrier(p); return; }
  if (mine) {
    var h = homeSpot(p), gx = goalX(p.team);
    var push = (p.role === 'FWD' ? 0.3 : p.role === 'MID' ? 0.18 : 0.07) * (0.7 + T.line * 0.7);
    var x = h.x + (gx - h.x) * push + rnd(20, -20), y = h.y + rnd(30, -30);
    if (p.role !== 'DEF' && pressureAt(x, y, p.team) > 1.1) y += (y < P.cy ? -1 : 1) * 46;
    p.tgt = { x: clamp(x, P.x + 12, P.r - 12), y: clamp(y, P.y + 14, P.y + P.h - 14) };
  } else {
    var pack = M.players.filter(function (q) { return q.team === p.team && q.role !== 'GK' && live(q); })
      .sort(function (a, c) { return Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y); });
    var pressers = 1 + Math.round(T.press * 1.4);
    var rank = pack.indexOf(p);
    var inZone = p.team === 0 ? b.x < P.x + P.w * (0.35 + T.line * 0.55) : b.x > P.r - P.w * (0.35 + T.line * 0.55);
    if (rank === 0) p.tgt = { x: b.x + b.vx * 4, y: b.y + b.vy * 4 };
    else if (rank < pressers && inZone && Math.hypot(p.x - b.x, p.y - b.y) < 110 + T.press * 150) {
      p.tgt = b.owner ? { x: b.owner.x + (ownX(p.team) - b.owner.x) * 0.18, y: b.owner.y + (P.cy - b.owner.y) * 0.1 } : { x: b.x, y: b.y };
    } else {
      var hs = homeSpot(p);
      var foes = M.players.filter(function (q) { return q.team !== p.team && q.role !== 'GK' && live(q) && !q.marked; });
      var foe = nearest(foes, hs.x, hs.y);
      if (foe && Math.hypot(foe.x - hs.x, foe.y - hs.y) < 150 && p.role !== 'FWD') {
        foe.marked = true;
        var og = ownX(p.team);
        p.tgt = { x: foe.x + (og - foe.x) * 0.16, y: foe.y + (P.cy - foe.y) * 0.06 };
      } else p.tgt = { x: hs.x - (goalX(p.team) - hs.x) * 0.06, y: hs.y };
    }
  }
}

/* one physics step: 1/60 of a second at 1x */
function step() {
  if (M.decision) return;
  if (M.state === 'goal' || M.state === 'half' || M.state === 'end') { M.hold--; handleHold(); return; }
  if (M.state === 'kickoff') {
    M.hold--;
    if (M.hold <= 0) {
      M.state = 'play'; var t = M.kicker;
      var mate = M.players.filter(function (q) { return q.team === t.team && q.role !== 'GK' && q !== t && live(q); })[0];
      M.ball.owner = t; if (mate) passTo(t, mate, false);
    } else {
      M.players.forEach(function (p) { if (p !== M.kicker) { var h = homeSpot(p); seek(p, h.x, h.y, 0.5); } integrate(p); });
      return;
    }
  }
  if (M.state === 'set') { setPieceStep(); return; }
  if (M.state === 'pen') { penaltyStep(); return; }

  M.min += MINPF;
  var b = M.ball;
  M.players.forEach(function (p) { p.marked = false; });
  M.players.forEach(function (p) {
    if (!live(p)) return;
    if (p.cd > 0) p.cd--;
    if (p.boost > 0) p.boost--;
    if (p.hold > 0) { p.hold--; if (p.hold === 0 && b.owner === p) { var o = bestOut(p); if (o) passTo(p, o, Math.hypot(o.x - p.x, o.y - p.y) > 230); else clearIt(p); } }
    if (p.wind) {
      p.wind.t++; p.wind.bar = Math.min(1, p.wind.t / p.wind.max);
      var closed = M.players.some(function (q) { return q.team !== p.team && live(q) && Math.hypot(q.x - p.x, q.y - p.y) < 17; });
      if (closed && Math.random() < 0.3) { p.wind = null; var o2 = bestOut(p); if (o2) passTo(p, o2, false); else clearIt(p); }
      else if (p.wind && p.wind.t >= p.wind.max && b.owner === p) releaseShot(p);
    }
    if (--p.think <= 0) { think(p); p.think = Math.max(3, rint(5, 13) - Math.round(p.def / 30) - Math.round(M.tac[p.team].tempo * 3)); }
    if (b.owner === p && p.role !== 'GK') {
      p.tgt = p.tgt || { x: goalX(p.team), y: P.cy };
      seek(p, p.tgt.x, p.tgt.y, p.wind ? 0.45 : 1);
    } else if (p.tgt) {
      var boost = 1;
      if (p.role === 'GK' && p.dive > 0) { boost = 1.55 + p.gk / 99 * 0.25; p.dive--; }
      if (!b.owner && Math.hypot(b.x - p.x, b.y - p.y) < 130) boost = 1.08;
      seek(p, p.tgt.x, p.tgt.y, boost);
    }
    integrate(p);
  });
  separate();
  ballStep();
  contest();
  if (M.counter && M.counter.t > 0) M.counter.t--;
  if (b.owner) M.poss[b.owner.team]++; else if (b.last) M.poss[b.last.team]++;
  M.mom *= 0.9985;
  clockCheck();
}
function integrate(p) {
  p.x = clamp(p.x + p.vx, P.x - 6, P.r + 6); p.y = clamp(p.y + p.vy, P.y - 4, P.y + P.h + 4);
  var sp = Math.hypot(p.vx, p.vy);
  if (sp > 0.35) { p.fx = lerp(p.fx, p.vx / sp, 0.25); p.fy = lerp(p.fy, p.vy / sp, 0.25); }
}
function separate() {
  var L = M.players.filter(live);
  for (var i = 0; i < L.length; i++) for (var j = i + 1; j < L.length; j++) {
    var a = L[i], c = L[j], dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy);
    if (d < PR * 1.9 && d > 0.01) { var push = (PR * 1.9 - d) / 2 / d; a.x -= dx * push; a.y -= dy * push; c.x += dx * push; c.y += dy * push; }
  }
}
function ballStep() {
  var b = M.ball, W = M.weather;
  if (b.owner) {
    var p = b.owner, tx = p.x + p.fx * 13, ty = p.y + p.fy * 13;
    b.vx = tx - b.x; b.vy = ty - b.y;
    b.x = lerp(b.x, tx, 0.5 * W.slip); b.y = lerp(b.y, ty, 0.5 * W.slip); b.z = 0; b.vz = 0;
    if (p.role === 'GK' && p.hold === 0) p.hold = rint(24, 46);
  } else {
    b.x += b.vx; b.y += b.vy; b.vx *= 0.9845 * W.drag; b.vy *= 0.9845 * W.drag;
    b.z += b.vz; b.vz -= 0.3;
    if (b.z <= 0) { b.z = 0; if (b.vz < -0.9) { b.vz = -b.vz * 0.44; ring(b.x, b.y, 10, '#FFFFFF', 12); } else b.vz = 0; }
    bounds();
  }
  b.trail.push({ x: b.x, y: b.y - b.z * 0.5 });
  if (b.trail.length > 16) b.trail.shift();
}
function bounds() {
  var b = M.ball, top = P.y + BR, bot = P.y + P.h - BR, lt = b.last;
  if (b.y < top - 6 || b.y > bot + 6) {
    return restart('throw', lt ? 1 - lt.team : 0, clamp(b.x, P.x + 24, P.r - 24), b.y < P.cy ? P.y + 4 : P.y + P.h - 4);
  }
  var mouth = Math.abs(b.y - P.cy) < GH / 2 - 2;
  var post = Math.abs(Math.abs(b.y - P.cy) - GH / 2) < 7;
  if (b.x > P.r - BR) {
    if (mouth && b.z < 24) { if (b.x > P.r + 6) { goalScored(0); return; } }
    else if (post && Math.abs(b.vx) > 3) { b.vx = -Math.abs(b.vx) * 0.7; b.vy += rnd(2, -2); say('Off the post!'); M.shake = Math.max(M.shake, 4); ring(b.x, b.y, 20, '#FFFFFF', 18); }
    else if (lt && lt.team === 0) { M.corners[0]++; return restart('corner', 0, P.r - 10, b.y < P.cy ? P.y + 10 : P.y + P.h - 10); }
    else return restart('goalkick', 1, P.r - 64, P.cy + rnd(40, -40));
  }
  if (b.x < P.x + BR) {
    if (mouth && b.z < 24) { if (b.x < P.x - 6) { goalScored(1); return; } }
    else if (post && Math.abs(b.vx) > 3) { b.vx = Math.abs(b.vx) * 0.7; b.vy += rnd(2, -2); say('Off the post!'); M.shake = Math.max(M.shake, 4); ring(b.x, b.y, 20, '#FFFFFF', 18); }
    else if (lt && lt.team === 1) { M.corners[1]++; return restart('corner', 1, P.x + 10, b.y < P.cy ? P.y + 10 : P.y + P.h - 10); }
    else return restart('goalkick', 0, P.x + 64, P.cy + rnd(40, -40));
  }
}
function restart(type, team, x, y, foulBy) {
  var b = M.ball;
  b.x = clamp(x, P.x + 6, P.r - 6); b.y = clamp(y, P.y + 6, P.y + P.h - 6);
  b.vx = b.vy = b.vz = b.z = 0; b.owner = null;
  var taker = type === 'goalkick' ? M.players.filter(function (p) { return p.team === team && p.role === 'GK'; })[0]
    : nearest(M.players.filter(function (p) { return p.team === team && p.role !== 'GK' && live(p); }), b.x, b.y);
  M.set = { type: type, team: team, taker: taker, hold: type === 'corner' ? 70 : 46 };
  M.state = 'set';
  var label = { throw: 'Throw-in', corner: 'Corner', goalkick: 'Goal kick', free: 'Free kick' }[type];
  M.banner = { text: label.toUpperCase(), life: 50, max: 50, big: false };
  if (type === 'corner') say('Corner to ' + TEAMS[team].name + '.');
  if (type === 'free') say('Free kick to ' + TEAMS[team].short + (foulBy ? '. ' + foulBy.name + ' gave it away.' : '.'));
}
function setPieceStep() {
  var s = M.set, b = M.ball;
  s.hold--;
  M.players.forEach(function (p) {
    if (!live(p)) return;
    if (p === s.taker) seek(p, b.x - (p.team === 0 ? 14 : -14), b.y, 0.9);
    else {
      var t;
      if (s.type === 'corner') {
        var gx = goalX(s.team);
        t = p.team === s.team ? { x: gx - (s.team === 0 ? 60 : -60) + rnd(30, -30), y: P.cy + rnd(56, -56) }
          : { x: ownX(p.team) + (p.team === 0 ? 50 : -50) + rnd(20, -20), y: P.cy + rnd(50, -50) };
        if (p.role === 'GK') t = gkSpot(p);
      } else t = p.role === 'GK' ? gkSpot(p) : homeSpot(p);
      seek(p, t.x, t.y, 0.7);
    }
    integrate(p);
  });
  separate();
  if (s.hold <= 0) {
    M.state = 'play'; b.owner = s.taker; s.taker.cd = 0;
    if (s.type === 'corner') {
      var box = mates(s.taker).filter(function (q) { return q.role !== 'GK'; });
      var tg = box.length ? box[rint(0, box.length - 1)] : null;
      if (tg) passTo(s.taker, tg, true); else clearIt(s.taker);
    } else if (s.type === 'free') {
      var d = Math.hypot(goalX(s.team) - b.x, P.cy - b.y);
      if (d < 290 && Math.abs(b.y - P.cy) < 150) beginShot(s.taker);
    } else if (s.type === 'goalkick') { s.taker.hold = 10; }
    M.set = null;
  }
}
function awardFoul(victim, offender) {
  M.fouls[offender.team]++;
  var T = M.tac[offender.team];
  var pen = inBox(M.ball.x, M.ball.y, offender.team);
  if (Math.random() < 0.16 + T.aggression * 0.2) {
    offender.card++; M.cards[offender.team]++;
    if (offender.card >= 2) { offender.off = true; say('RED CARD. ' + offender.name + ' is off. ' + TEAMS[offender.team].short + ' are down to three.', 'card'); }
    else say('Yellow card for ' + offender.name + '.', 'card');
  }
  if (pen) { startPenalty(victim.team); return; }
  restart('free', victim.team, M.ball.x, M.ball.y, offender);
}
function startPenalty(team) {
  var b = M.ball, gx = goalX(team);
  b.x = gx - (team === 0 ? 90 : -90); b.y = P.cy; b.z = b.vz = b.vx = b.vy = 0; b.owner = null;
  var taker = M.players.filter(function (p) { return p.team === team && p.role !== 'GK' && live(p); }).sort(function (a, c) { return c.shoot - a.shoot; })[0];
  M.pen = { team: team, taker: taker, t: 0, taken: false };
  M.state = 'pen';
  M.banner = { text: 'PENALTY', life: 70, max: 70, big: true };
  say('PENALTY to ' + TEAMS[team].name + '! ' + taker.name + ' steps up.', 'goal');
}
function penaltyStep() {
  var pn = M.pen, b = M.ball, gx = goalX(pn.team);
  pn.t++;
  M.players.forEach(function (p) {
    if (!live(p)) return;
    if (p === pn.taker && !pn.taken) seek(p, b.x - (pn.team === 0 ? 20 : -20), b.y, 0.6);
    else if (p.role === 'GK' && p.team !== pn.team) { if (!pn.taken) seek(p, ownX(p.team) + (p.team === 0 ? 10 : -10), P.cy, 1.1); else if (p.tgt) seek(p, p.tgt.x, p.tgt.y, 1.6); }
    else { var h = homeSpot(p); seek(p, h.x, h.y * 0.5 + P.cy * 0.5, 0.5); }
    integrate(p);
  });
  if (pn.t === 54 && !pn.taken) {
    pn.taken = true;
    var gk = M.players.filter(function (p) { return p.role === 'GK' && p.team !== pn.team; })[0];
    var side = Math.random() < 0.5 ? -1 : 1;
    var aim = P.cy + side * rnd(GH * 0.42, GH * 0.12);
    var err = (1 - pn.taker.shoot / 99) * 0.09;
    var a = Math.atan2(aim - b.y + rnd(err * 40, -err * 40), gx - b.x);
    kick(pn.taker, Math.cos(a) * 11.5, Math.sin(a) * 11.5, 0);
    M.shots[pn.team]++;
    if (gk) { var guess = Math.random() < 0.5 ? side : -side; gk.tgt = { x: ownX(gk.team) + (gk.team === 0 ? 12 : -12), y: P.cy + guess * GH * 0.34 }; gk.dive = 30; gk.think = 10; }
  }
  if (pn.taken) { ballStep(); contest(); }
  if (pn.t > 64 && M.state === 'pen') { M.state = 'play'; M.pen = null; }
}
/* who gets the ball: first touches, saves, tackles, fouls */
function contest() {
  var b = M.ball;
  if (!b.owner) {
    if (b.z < 9) {
      var best = null, bd = 17;
      M.players.forEach(function (p) {
        if (p.cd > 0 || !live(p)) return;
        var d = Math.hypot(p.x - b.x, p.y - b.y);
        var reach = p.role === 'GK' && inBox(p.x, p.y, p.team) ? 15 + p.gk / 99 * 9 : 16;
        if (d < reach && d < bd + (p.role === 'GK' ? 9 : 0)) { bd = d; best = p; }
      });
      if (best) {
        var sp = Math.hypot(b.vx, b.vy), isGK = best.role === 'GK' && inBox(best.x, best.y, best.team);
        var ctrl = isGK ? 0.46 + best.gk / 99 * 0.52 : (0.62 + best.tech / 99 * 0.45) * M.weather.slip;
        if (sp < 11 * ctrl) {
          if (isGK && b.shot === 1 - best.team) { M.saves[best.team]++; M.sot[1 - best.team]++; say(line('save', best)); ring(b.x, b.y, 26, '#43E0C8', 20); }
          if (b.last && b.last.team !== best.team) M.counter = { team: best.team, t: 110 };
          b.owner = best; b.last = best; b.z = 0; best.tgt = null; b.shot = null;
          if (best.role === 'GK') best.hold = rint(24, 44);
        } else {
          b.vx = -b.vx * 0.42 + rnd(2, -2); b.vy = -b.vy * 0.42 + rnd(2, -2); best.cd = 14; b.last = best;
          if (isGK && b.shot === 1 - best.team) {
            b.shot = null; M.saves[best.team]++; M.sot[1 - best.team]++; say(line('parry', best)); ring(b.x, b.y, 26, '#43E0C8', 20); M.shake = Math.max(M.shake, 3);
            if (Math.random() < 0.45) { var atk = 1 - best.team; M.corners[atk]++; return restart('corner', atk, ownX(best.team) + (best.team === 0 ? 10 : -10), b.y < P.cy ? P.y + 10 : P.y + P.h - 10); }
          }
        }
      }
    }
    M.players.forEach(function (p) {
      if (p.role !== 'GK' || p.dive > 0 || !live(p)) return;
      var ln = ownX(p.team), toward = (p.team === 0 && b.vx < -2) || (p.team === 1 && b.vx > 2);
      if (toward && Math.abs(b.x - ln) < 175 && Math.abs(b.y - P.cy) < GH * 0.95) {
        var t = Math.abs((b.x - ln) / (b.vx || 1)), iy = b.y + b.vy * t, readErr = (1 - p.gk / 99) * 40 + 6;
        p.tgt = { x: ln + (p.team === 0 ? 14 : -14), y: clamp(iy + rnd(readErr, -readErr), P.cy - GH / 2 - 10, P.cy + GH / 2 + 10) };
        p.dive = 26; p.think = 8;
      }
    });
  } else {
    var o = b.owner;
    M.players.forEach(function (p) {
      if (p.team === o.team || p.cd > 0 || !live(p) || M.ball.owner !== o) return;
      var T = M.tac[p.team], d = Math.hypot(p.x - o.x, p.y - o.y);
      if (d >= 26) return;
      var skill = o.tech + (o.boost > 0 ? 15 : 0);
      var ch = (0.034 + (p.def - skill) / 99 * 0.034 + (p.role === 'GK' ? 0.05 : 0)) * (0.75 + T.aggression * 0.7);
      if (Math.random() >= clamp(ch, 0.008, 0.14)) {
        if (d < 21 && Math.random() < 0.012 + T.aggression * 0.01) awardFoul(o, p);
        return;
      }
      if (Math.random() < 0.08 + T.aggression * 0.12 - p.def / 99 * 0.06) { awardFoul(o, p); return; }
      b.owner = null; b.last = p;
      var a = Math.atan2(p.vy || rnd(1, -1), p.vx || rnd(1, -1));
      b.vx = Math.cos(a) * rnd(4.4, 2); b.vy = Math.sin(a) * rnd(4.4, 2);
      o.cd = 22; p.cd = 7; M.tack[p.team]++; o.wind = null;
      M.counter = { team: p.team, t: 120 };
      M.shake = Math.max(M.shake, 1.8); ring(o.x, o.y, 22, '#FFD166', 16);
      if (Math.random() < 0.3) say(line('tackle', p));
    });
  }
}
function goalScored(side) {
  var b = M.ball;
  M.score[side]++; M.sot[side]++; M.state = 'goal'; M.hold = 150; M.goalT = 0;
  b.vx *= 0.2; b.vy *= 0.2;
  var scorer = b.last && b.last.team === side ? b.last : nearest(M.players.filter(function (p) { return p.team === side && p.role !== 'GK'; }), b.x, b.y);
  M.lastScorer = scorer;
  var ass = M.lastPasser;
  M.kickoffTeam = 1 - side;
  M.mom = side === 0 ? 1 : -1;
  M.shake = 12; M.flash = 0.45;
  M.banner = { text: 'GOAL!', life: 140, max: 140, big: true };
  ring(b.x, b.y, 70, TEAMS[side].color, 40); ring(b.x, b.y, 110, '#C6F432', 50);
  say('GOAL! ' + (scorer ? scorer.name : 'Scrambled in') + ' for ' + TEAMS[side].name + (ass && ass !== scorer && ass.team === side ? ', set up by ' + ass.name : '') + '. ' + M.score[0] + '–' + M.score[1], 'goal');
}
function handleHold() {
  if (M.state === 'goal' && M.hold <= 0) { M.state = 'kickoff'; M.hold = 64; resetPositions(M.kickoffTeam); }
  else if (M.state === 'half' && M.hold <= 0) {
    M.half = 2; M.min = 45; M.state = 'kickoff'; M.hold = 70; M.kickoffTeam = 1;
    M.players.forEach(function (p) { p.stam = clamp(p.stam + 16, 25, 100); });
    resetPositions(1); say('Second half under way.');
  } else if (M.state === 'goal') {
    M.goalT++;
    var s = M.lastScorer;
    if (s) { seek(s, s.x + s.fx * 40, s.y + s.fy * 40, 1.2); integrate(s); }
    M.players.forEach(function (p) { if (s && p.team === s.team && p !== s) { seek(p, s.x - s.fx * 20, s.y, 1); integrate(p); } });
    separate();
  }
}
function clockCheck() {
  if (M.half === 1 && M.min >= 45) { M.min = 45; M.state = 'half'; M.hold = 110; M.banner = { text: 'HALF-TIME', life: 110, max: 110, big: true }; say('Half-time. Lagos ' + M.score[0] + ', Abuja ' + M.score[1] + '.', 'goal'); }
  else if (M.half === 2 && M.min >= 90 + M.stoppage) {
    if (!M.stoppage) { M.stoppage = Math.min(4, 1 + Math.floor((M.fouls[0] + M.fouls[1] + M.cards[0] + M.cards[1]) / 3)); say('There will be ' + M.stoppage + ' added minutes.'); return; }
    M.min = 90 + M.stoppage; M.state = 'end'; M.hold = 1e9; M.ended = true;
    M.banner = { text: 'FULL TIME', life: 1e9, max: 1e9, big: true };
    say('Full time: Lagos Lightning ' + M.score[0] + ', Abuja Arrows ' + M.score[1] + '.', 'goal');
  }
}
function choose(opt) {
  var d = M.decision; if (!d) return;
  M.decision = null;
  var p = d.p;
  say('You chose: ' + (opt === 'shoot' ? 'shoot' : opt === 'pass' ? 'pass' : 'take on the defender') + '.', 'you');
  if (M.ball.owner !== p) return;
  if (opt === 'shoot') beginShot(p, 0.15);
  else if (opt === 'pass') { var o = bestOut(p); if (o) passTo(p, o, Math.hypot(o.x - p.x, o.y - p.y) > 230); }
  else { p.boost = 90; p.tgt = dribbleTarget(p, 0.4); say(line('dribble', p)); }
  p.think = 20;
}
/* effects tick (runs every frame, even when paused for a decision) */
function fxTick() {
  M.fx.forEach(function (f) { f.life--; });
  M.fx = M.fx.filter(function (f) { return f.life > 0; });
  M.shake *= 0.88; if (M.shake < 0.1) M.shake = 0;
  M.flash = Math.max(0, (M.flash || 0) - 0.012);
  if (M.banner && M.banner.life < 1e8) { M.banner.life--; if (M.banner.life <= 0) M.banner = null; }
}
