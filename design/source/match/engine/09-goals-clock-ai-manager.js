/* ═══ goals, clock, AI manager ═══ */
function goalScored(side) {
  const b = M.ball;
  M.score[side]++; M.sot[side]++; M.state = 'goal'; M.hold = 160;
  if (b.shot && b.shot.dbg) b.shot.dbg.res = 'goal';
  b.vx *= 0.2; b.vy *= 0.2; b.spin = 0;
  const scorer = b.lastTouch && b.lastTouch.team === side ? b.lastTouch : nearest(M.players.filter((p) => p.team === side && p.role !== 'GK'), b.x, b.y);
  M.lastScorer = scorer;
  if (scorer) { scorer.goals++; scorer.rat += 1.2; }
  const ass = M.lastPasser && M.lastPasser !== scorer && M.lastPasser.team === side ? M.lastPasser : null;
  if (ass) ass.rat += 0.5;
  M.kickoffTeam = 1 - side;
  // a log for study reports and stats: minute, way in, lane (0 left, 1 middle, 2 right, seen from the attacking side), set piece or open play
  const lane = scorer ? (() => { const r = (scorer.y - P.y) / P.h; const l = r < 0.34 ? 0 : r > 0.66 ? 2 : 1; return side === 0 ? l : 2 - l; })() : 1;
  (M.goalLog || (M.goalLog = [])).push({ side, min: Math.floor(M.min), way: b.shot ? b.shot.type : 'scramble', cross: !!b.cross, lane, sp: !!(M.lastRestart && M.min - M.lastRestart.min < 1 && M.lastRestart.team === side && M.lastRestart.type !== 'kickoff') ? M.lastRestart.type : null, by: scorer ? scorer.id || scorer.name : null, ass: ass ? ass.id || ass.name : null });
  const how = b.shot ? { finesse: 'A finesse finish', power: 'A power shot', header: 'A header', placed: 'Placed', pen: 'From the spot' }[b.shot.type] || '' : 'Scrambled in';
  M.banner = { text: 'Goal', sub: (scorer ? scorer.short : '') + ' · ' + M.teams[side].short, t: 150, team: side };
  celebrate(side); sfx('net', 0.9); sfx('roar', side === 0 ? 1 : 0.5);
  feed('GOAL! ' + M.teams[side].name + '. ' + (scorer ? scorer.short : 'Scrambled in') + (ass ? ', assisted by ' + ass.short : '') + '. ' + how + '. ' + M.score[0] + ' – ' + M.score[1], 'goal');
  b.shot = null;
}
function handleHold() {
  if (M.state === 'goal' && M.hold <= 0) { M.state = 'kickoff'; M.hold = 64; resetPositions(M.kickoffTeam); }
  else if (M.state === 'half' && M.hold <= 0) {
    M.half = 2; M.min = 45; M.state = 'kickoff'; M.hold = 70; M.kickoffTeam = 1 - M.kickoffTeam;
    M.players.forEach((p) => { p.stam = clamp(p.stam + 16, 20, 100); });
    refreshTac(0); refreshTac(1);
    resetPositions(M.kickoffTeam); feed('Second half under way.');
  } else if (M.state === 'goal') {
    M.players.forEach((p) => { if (p === M.lastScorer) { seek(p, p.x + p.fx * 40, p.y + p.fy * 40, 1.1); integrate(p); } });
    M.ball.x += M.ball.vx; M.ball.y += M.ball.vy; M.ball.vx *= 0.9; M.ball.vy *= 0.9;
  }
}
function clockCheck() {
  if (M.half === 1 && M.min >= 45) { M.min = 45; M.state = 'half'; M.hold = 120; M.htWait = !M.cfg.spectate; M.htMs = 15000; aiHalfTime(); M.banner = { text: 'Half-time', sub: M.score[0] + ' – ' + M.score[1], t: 115 }; feed('Half-time. ' + M.score[0] + ' – ' + M.score[1], 'big'); }
  else if (M.half === 2 && M.min >= 90 + M.stoppage) {
    if (!M.stoppage) { M.stoppage = Math.min(4, 1 + Math.floor((M.fouls[0] + M.fouls[1] + M.cards[0] + M.cards[1]) / 3)); feed(M.stoppage + ' added minutes.'); return; }
    if (M.cfg.pensIfDraw && M.score[0] === M.score[1] && !M.reg) { startMatchShootout(); return; }
    M.min = 90 + M.stoppage; M.state = 'end'; M.hold = 1e9; M.ended = true; feed('Full time. ' + M.score[0] + ' – ' + M.score[1], 'big');
  }
}
