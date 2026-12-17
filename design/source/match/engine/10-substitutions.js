/* ═══ substitutions ═══ */
function doSub(team, outP, benchIdx) {
  const tm = M.teams[team];
  const pl = tm.bench[benchIdx];
  if (!pl || !outP || outP.off || M.subsLeft[team] <= 0) return false;
  const st = statsOf(pl, outP.role === 'GK' ? 'GK' : outP.role);
  const outName = outP.short;
  Object.assign(outP, st, { name: pl.name, short: pl.short || pl.name, num: pl.num || 12, stam: 100, card: 0, fouls: 0, rat: 6, goals: 0, wind: null, tgt: null, sentOff: false });
  tm.bench.splice(benchIdx, 1);
  M.subsLeft[team]--; M.subbed[team].push(outName);
  if (M.state === 'play' || M.state === 'set') { outP.x = clamp(P.cx + (team ? 40 : -40), P.x, P.r); outP.y = P.b + 4; }
  feed('Substitution, ' + tm.short + ': ' + outP.short + ' comes on for ' + outName + '.', team === 0 ? 'tip' : 'opp');
  M.banner = { text: 'Substitution', sub: tm.short + ' · on: ' + outP.short + ' · off: ' + outName, t: 80 };
  return true;
}
function aiSubs(t) {
  const tm = M.teams[t];
  if (!tm.bench.length || M.subsLeft[t] <= 0) return;
  const tired = M.players.filter((p) => p.team === t && live(p) && p.role !== 'GK' && p.stam < 62).sort((a, c) => a.stam - c.stam)[0];
  if (tired && M.min > 55) doSub(t, tired, 0);
}
function aiHalfTime() {
  if (M.cfg.pvp) return; /* two real managers: nobody talks for them */
  const t = 1, tm = M.teams[t], diff = M.score[t] - M.score[0];
  tm.tc.talk = diff < 0 ? 'demand' : diff > 0 ? 'calm' : pick(['fire', 'praise']);
  if (M.cfg.demo) M.teams[0].tc.talk = M.score[0] < M.score[1] ? 'demand' : 'calm';
}
function aiManager() {
  /* the opponent's manager reacts to the score (and the home side too in the demo); in online play both are real */
  const teams = M.cfg.demo ? [0, 1] : M.cfg.pvp ? [] : [1];
  teams.forEach((t) => {
    aiSubs(t);
    const tm = M.teams[t], diff = M.score[t] - M.score[1 - t];
    const who = tm.manager ? tm.manager : 'Their manager';
    let ch = null;
    if (M.min > 60 && diff < 0 && tm.tc.tactic !== 'attack') ch = ['attack', 'goes all-out attack'];
    else if (M.min > 70 && diff > 0 && tm.tc.tactic !== 'bus') ch = ['bus', 'parks the bus to protect the lead'];
    else if (M.min > 30 && M.min < 60 && diff < 0 && (tm.tc.sliders.press || 2) < 3) { tm.tc.sliders.press = 3; feed(tm.short + ': ' + who + ' asks for a higher press.', 'opp'); }
    if (ch) { tm.tc.tactic = ch[0]; feed(tm.short + ': ' + who + ' ' + ch[1] + '.', 'opp'); }
    /* losing the tactical battle: a sharp manager changes style to one that beats yours (twice a match at most) */
    const sk = tm.aiSkill || 0.4;
    if (M.min > 15 && M.aiSwitch && M.aiSwitch[t] < 2 && M.tac[t] && M.tac[t].edge < -0.4 && rnd(1) < sk) { M.aiSwitch[t]++; tm.tc.style = counterStyle(M.teams[1 - t].tc.style); refreshTac(t); refreshTac(1 - t); }
    /* a booked defender on a foul streak comes off before he sees red */
    const risky = M.min > 50 && M.subsLeft[t] > 0 && tm.bench.length ? M.players.find((p) => p.team === t && live(p) && p.role !== 'GK' && p.card === 1 && (p.fouls || 0) >= 2) : null;
    if (risky && rnd(1) < sk) doSub(t, risky, 0);
    /* their end starts the chant when they need it: behind after the hour, level late, or now and then to lift a tight game */
    if (M.chants[t] > 0 && !liftOf(t) && ((diff < 0 && M.min > 55) || (diff === 0 && M.min > 78) || (M.min > 20 && M.min < 45 && rnd(1) < 0.12))) doChant(t);
  });
}

