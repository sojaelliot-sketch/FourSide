/* ═══ match state ═══ */
let M = null;
const tacOf = (t) => M.tac[t];
function refreshTac(t) { M.tac[t] = dials(M.teams[t].tc, M.min, M.score); }

function mkPlayers(team, side) {
  return team.players.map((pl, i) => ({ ...pl, team: side, idx: i, x: 0, y: 0, vx: 0, vy: 0, fx: side ? -1 : 1, fy: 0, cd: 0, think: rint(1, 18), hold: 0, dive: 0, wind: null, card: 0, fouls: 0, off: false, stam: 100, rat: 6, goals: 0, tgt: null, marked: false, wall: false, run: 0 }));
}

function newMatch(cfg) {
  const home = teamFrom(cfg.home.auto ? aiTeam(cfg.home) : cfg.home, 0);
  const away = teamFrom(cfg.away.auto ? aiTeam(cfg.away) : cfg.away, 1);
  M = {
    cfg, teams: [home, away], score: [0, 0], min: 0, half: 1, state: cfg.online ? 'countdown' : 'kickoff', cdMs: cfg.online ? 5000 : 0, hold: 70, stoppage: 0,
    ball: { x: P.cx, y: P.cy, vx: 0, vy: 0, z: 0, vz: 0, spin: 0, owner: null, lastTouch: null, trail: [], cross: false, shot: null },
    players: mkPlayers(home, 0).concat(mkPlayers(away, 1)),
    tac: [null, null], poss: [0, 0], shots: [0, 0], sot: [0, 0], xg: [0, 0], corners: [0, 0], fouls: [0, 0], cards: [0, 0], yel: [0, 0], red: [0, 0], booked: [], ref: { x: P.cx, y: P.y + 70, fx: 1, fy: 0 }, cardEv: null, pendingRestart: null, subsLeft: [3, 3], subbed: [[], []], htWait: false, htMs: 0, talk: [null, null], mgr: [{ x: P.cx - 120, y: P.b + 30 }, { x: P.cx + 120, y: P.b + 30 }], bg: null, saves: [0, 0],
    feed: [], kickoffTeam: Math.random() < 0.5 ? 0 : 1, set: null, pen: null, counter: null, lastPasser: null, banner: null, label: null, over: false, ended: false, aiCheck: 5, flash: 0, ripples: [],
    shootout: cfg.mode === 'shootout' ? { round: 0, kicks: [[], []], turn: cfg.firstTurn || 0, phase: 'aim', choice: null, t: 0, done: false } : null,
  };
  if (cfg.startMin) { M.min = cfg.startMin; M.half = cfg.startMin >= 45 ? 2 : 1; M.score = (cfg.startScore || [0, 0]).slice(); M.aiCheck = Math.ceil(cfg.startMin / 5) * 5; M.state = 'kickoff'; M.hold = 30; }
  refreshTac(0); refreshTac(1);
  if (M.shootout) { M.state = 'shootout'; setupShootKick(); feed('Penalty shootout. Five kicks each, then sudden death.', 'big'); return M; }
  resetPositions(M.kickoffTeam);
  feed(home.name + ' vs ' + away.name + '. ' + (cfg.kind || 'Match') + '.', 'big');
  feed(away.short + ' line up ' + (away.form || 'their usual shape') + ' · ' + (AP_NAMES[away.tc.tactic] || '') + ', ' + (ST_NAMES[away.tc.style] || '') + '.');
  if (cfg.tutorial) feed('Tip: change Mentality and Pressing below at any time. Your players react within seconds.', 'tip');
  return M;
}

function feed(text, kind) {
  if (!M.shootout) M.cc = { text: (Math.min(Math.floor(M.min) + 1, 90 + M.stoppage) + "'  ") + text, n: 0, age: 0, kind: kind || (/card/i.test(text) ? 'card' : '') };
  if (/save|saved|post|bar|wide|just over|blocked/i.test(text) && kind !== 'goal') sfx('ooh', 0.8);
  M.feed.unshift({ min: M.shootout ? '' : Math.min(Math.floor(M.min) + 1, 90 + M.stoppage) + "'", text, kind: kind || '' });
  if (M.feed.length > 40) M.feed.length = 40;
}

function homeSpot(p) {
  const b = M.ball, T = tacOf(p.team);
  const sx = clamp((b.x - P.cx) / (P.w / 2), -1, 1), sy = clamp((b.y - P.cy) / (P.h / 2), -1, 1);
  const gkF = p.role === 'GK' ? 0.2 : 1;
  const fx = p.team === 0 ? p.hx : 1 - p.hx;
  const lineShift = (T.line - 0.5) * 0.2 * dirOf(p.team) * (p.role === 'GK' ? 0.3 : 1);
  const widthF = 0.8 + T.width * 0.55;
  const x = P.x + (fx + lineShift) * P.w + sx * P.w * 0.17 * gkF;
  const y = P.cy + (p.hy - 0.5) * P.h * widthF + sy * P.h * 0.24 * gkF;
  return { x: clamp(x, P.x + 12, P.r - 12), y: clamp(y, P.y + 16, P.b - 16) };
}

function resetPositions(kickTeam) {
  M.players.forEach((p) => {
    const fx = p.team === 0 ? p.hx * 0.9 : 1 - p.hx * 0.9;
    p.x = P.x + fx * P.w; p.y = P.y + p.hy * P.h;
    p.vx = p.vy = 0; p.cd = 0; p.hold = 0; p.dive = 0; p.wind = null; p.tgt = null; p.wall = false;
    if (p.team !== kickTeam) p.x = p.team === 0 ? Math.min(p.x, P.cx - 66) : Math.max(p.x, P.cx + 66);
    else p.x = p.team === 0 ? Math.min(p.x, P.cx - 8) : Math.max(p.x, P.cx + 8);
  });
  const taker = M.players.filter((p) => p.team === kickTeam && p.role !== 'GK' && live(p)).sort((a, c) => c.hx - a.hx)[0] || M.players.find((p) => p.team === kickTeam && live(p));
  taker.x = P.cx + (kickTeam === 0 ? -14 : 14); taker.y = P.cy;
  const b = M.ball; b.x = P.cx; b.y = P.cy; b.vx = b.vy = b.z = b.vz = b.spin = 0; b.owner = null; b.trail.length = 0; b.cross = false; b.shot = null;
  M.kicker = taker; M.set = null; M.pen = null; M.label = null;
}

