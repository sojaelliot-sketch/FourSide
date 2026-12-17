// The three new play modes (phase 9): Daily Comeback, Gauntlet, Draft Clash. Rules: game-core rules/modes.js.
// Matches go through the match service (kinds 'comeback' | 'gauntlet' | 'draft'); this service sets them
// up (opponent, start minute and score, drafted teams) and settles their prizes and runs.
const { GameError } = require('@volta/db');
const { addCoinsTx } = require('@volta/db/src/coins');
const core = require('@volta/game-core');
const { players: P, match: M, club: C, plans, time } = core;
const D = core.modes;

function createModesService({ db, club: CS, match: MS, rng = Math.random, now = () => Date.now() }) {
  const fail = (msg, code = 'not_allowed') => { throw new GameError(code, msg); };
  const today = () => time.lagosDay(now());
  const st = (c) => ({ comeback: {}, gauntlet: { status: 'idle', best: 0 }, draft: {}, ...(c.modes || {}) });
  const save = (tx, c, key, val) => tx.update('clubs', c.id, { modes: { ...st(tx.get('clubs', c.id)), [key]: val } });
  const tier = (c) => Math.max(0, Math.min(3, c.subTier || 0));
  const pick = (arr, k) => arr[k % arr.length];

  // ─── Daily Comeback ───
  const triesLeft = (c) => { const cb = st(c).comeback; return D.COMEBACK.TRIES[tier(c)] - (cb.day === today() ? cb.tries || 0 : 0); };

  // ─── Draft Clash ───
  const view1 = (p) => ({ id: p.id, name: p.name, pos: p.pos, ovr: P.ovr(p), rarity: p.rarity, playstyles: (p.playstyles || []).slice(0, 3).map((k) => { const base = String(k).replace(/\+$/, ''), d = core.playstyles.PLAYSTYLES.find((x) => x.key === base); return (d ? d.name : base) + (String(k).endsWith('+') ? '+' : ''); }), gk: p.role === 'goalkeeper' });
  function draftNewTx(tx, c) {
    const dr = st(c).draft;
    if (dr.day === today() && (dr.n || 0) >= D.DRAFT.PER_DAY) fail(`That's ${D.DRAFT.PER_DAY} drafts today. More tomorrow.`);
    const all = tx.find('players', (p) => !p.academy && p.stats);
    const take = (list, n, seen) => { const out = []; for (let i = 0; i < 400 && out.length < n && list.length; i++) { const p = list[Math.floor(rng() * list.length)]; if (!seen.has(p.id)) { seen.add(p.id); out.push(p); } } return out; };
    const seen = new Set();
    const gks = take(all.filter((p) => p.role === 'goalkeeper'), D.DRAFT.KEEPERS, seen);
    const stars = take(all.filter((p) => p.role !== 'goalkeeper' && (p.rarity === 'Legendary' || p.rarity === 'Elite')), 2 + Math.floor(rng() * 2), seen);
    const rest = take(all.filter((p) => p.role !== 'goalkeeper'), D.DRAFT.POOL - gks.length - stars.length, seen);
    const pool = [...gks, ...stars, ...rest].map((p) => p.id).sort();
    if (pool.length < 8) fail('Not enough players for a draft right now.');
    const cur = { status: 'drafting', pool, you: [], ai: [], step: 0, at: new Date(now()).toISOString() };
    save(tx, c, 'draft', { ...dr, day: dr.day === today() ? dr.day : today(), n: dr.day === today() ? dr.n || 0 : 0, cur });
    return cur;
  }
  function draftAdvanceTx(tx, c, cur) {
    // the AI picks while it's its turn
    while (cur.step < D.DRAFT.ORDER.length && D.DRAFT.ORDER[cur.step] === 'ai') {
      const pool = cur.pool.map((id) => tx.get('players', id)).filter(Boolean).map((p) => ({ ...view1(p), taken: cur.you.some((x) => x.id === p.id) || cur.ai.some((x) => x.id === p.id) }));
      const p = D.aiPick(cur, pool, rng);
      if (!p) break;
      cur = { ...cur, ai: [...cur.ai, { id: p.id, gk: p.gk, pos: p.pos }], step: cur.step + 1 };
    }
    if (cur.step >= D.DRAFT.ORDER.length) cur = { ...cur, status: 'ready' };
    return cur;
  }
  /** A drafted side as an engine team: in the club's active formation, each player in his best spot. */
  function draftTeam(tx, picks, { club, name, short, kit }) {
    const docs = picks.map((x) => tx.get('players', x.id)).filter(Boolean).map((p) => ({ ...p, condition: 100, injuredUntil: null, injury: null, suspended: 0, morale: 75, form: 0 }));
    const gk = docs.find((p) => p.role === 'goalkeeper');
    const out = docs.filter((p) => p !== gk);
    const sq = club ? CS.activeSquad(club) : null;
    const plan = sq ? sq.plans[sq.activePlan || 'A'] || C.defaultPlan() : C.defaultPlan();
    const spots = ((plan.shape && plan.shape.length === 3 ? plan.shape : (C.FORMATION[plan.formation] || C.FORMATION['1-1-1']).spots)).map((s) => s[0]);
    const order = [];
    const left = out.slice();
    for (const role of spots) { let k = left.findIndex((p) => p.pos === role); if (k < 0) k = 0; order.push(left.splice(k, 1)[0]); }
    const lineup = { gk: gk.id, outfield: order.map((p) => p.id), bench: [], captain: order.slice().sort((a, b) => P.ovr(b) - P.ovr(a))[0].id };
    const fake = { ...(club || {}), name, short, kits: club ? club.kits : { home: kit }, ground: club ? club.ground : null };
    const r = M.teamCfg({ club: fake, squad: { plans: { A: plan }, activePlan: 'A', lineup }, planSlot: 'A', players: docs, now: now() });
    if (!r.ok) fail(r.reason);
    return r.team;
  }

  // ─── the match service calls these ───
  MS.setModes({
    setup(tx, club, kind, body, mine) {
      const c = tx.get('clubs', club.id), s = st(c);
      const opp = (salt, level) => { const [name, short, c1, c2] = pick(M.OPPONENTS, Math.abs(Math.floor(salt))); return M.aiTeam({ name, short, c1, c2, level }); };
      if (kind === 'comeback') {
        if (triesLeft(c) <= 0) fail('You\'ve had today\'s comeback. A new one tomorrow.');
        const sc = D.comebackOf(today());
        const cb = s.comeback.day === today() ? s.comeback : { ...s.comeback, day: today(), tries: 0 };
        save(tx, c, 'comeback', { ...cb, tries: (cb.tries || 0) + 1 });
        return { away: { ...opp(sc.startMin * 7 + sc.level, mine.rating.ovr + sc.level), ...sc.opp }, cfg: { startMin: sc.startMin, startScore: sc.score }, entry: 0, meta: { day: sc.day, title: sc.title, score: sc.score, min: sc.startMin, hard: sc.hard, twist: sc.twist.key, bonus: sc.bonus } };
      }
      if (kind === 'gauntlet') {
        const g = s.gauntlet;
        if (g.status !== 'ready') fail(g.status === 'playing' ? 'Your Gauntlet match is on.' : 'Enter the Gauntlet first (50 MW).');
        const r = D.gauntletRound(g.round);
        save(tx, c, 'gauntlet', { ...g, status: 'playing' });
        return { away: opp(g.round * 13 + (g.seed || 0), mine.rating.ovr + r.level), entry: 0, meta: { round: g.round, pot: r.pot } };
      }
      if (kind === 'draft') {
        const dr = s.draft, cur = dr.cur;
        if (!cur || cur.status !== 'ready') fail('Finish your draft first.');
        save(tx, c, 'draft', { ...dr, n: (dr.day === today() ? dr.n || 0 : 0) + 1, day: today(), cur: { ...cur, status: 'playing' } });
        const [name, short, c1, c2] = pick(M.OPPONENTS, cur.pool.length + cur.ai.length * 7 + (dr.n || 0));
        const home = draftTeam(tx, cur.you, { club: c, name: c.name, short: c.short || c.name.slice(0, 3).toUpperCase() });
        const away = draftTeam(tx, cur.ai, { club: null, name: name + ' Draft', short, kit: { c1, c2, trim: c2 } });
        return { home, away, entry: D.DRAFT.ENTRY, meta: { you: cur.you.map((x) => x.id), ai: cur.ai.map((x) => x.id) } };
      }
      fail('No such mode.');
    },
    reward(tx, m, club, result, goals = [0, 0]) {
      const c = tx.get('clubs', club.id), s = st(c);
      const rw = (total, note) => ({ result: total, motm: 0, total, factor: 1, note });
      if (m.kind === 'comeback') {
        const cb = s.comeback;
        if (result === 'win') { save(tx, c, 'comeback', { ...cb, wins: (cb.wins || 0) + 1, lastWin: today() }); const md = m.mode || {}; const big = md.bonus && (goals[0] - goals[1]) >= md.bonus.by; return rw((md.hard ? D.COMEBACK.WIN_HARD : D.COMEBACK.WIN) + (big ? md.bonus.mw : 0), big ? 'You turned it around, and won big: bonus paid!' : 'You turned it around! Comeback complete.'); }
        if (result === 'draw') return rw(D.COMEBACK.DRAW, 'Not the full comeback, but you rescued a point.');
        return rw(0, 'No comeback today. A new scenario tomorrow.');
      }
      if (m.kind === 'gauntlet') {
        const g = s.gauntlet;
        if (result !== 'win') { save(tx, c, 'gauntlet', { ...g, status: 'idle', pot: 0, lastEnd: { round: g.round, lost: g.pot || 0 } }); return rw(0, g.pot ? `The Gauntlet ends in round ${g.round}. The ${g.pot.toLocaleString('en')} MW pot is gone.` : `The Gauntlet ends in round ${g.round}.`); }
        const r = D.gauntletRound(g.round);
        const best = Math.max(g.best || 0, g.round);
        if (r.last) { save(tx, c, 'gauntlet', { ...g, status: 'idle', pot: 0, best, lastEnd: { round: g.round, won: r.pot } }); return rw(r.pot, `You beat the whole Gauntlet! ${r.pot.toLocaleString('en')} MW.`); }
        save(tx, c, 'gauntlet', { ...g, status: 'ready', round: g.round + 1, pot: r.pot, best });
        return rw(0, `Round ${g.round} won: the pot is ${r.pot.toLocaleString('en')} MW. Cash out, or risk it in round ${g.round + 1}.`);
      }
      if (m.kind === 'draft') {
        save(tx, c, 'draft', { ...s.draft, cur: null, wins: (s.draft.wins || 0) + (result === 'win' ? 1 : 0) });
        return rw(result === 'win' ? D.DRAFT.WIN : result === 'draw' ? D.DRAFT.DRAW : 0, result === 'win' ? 'Your draft won it.' : result === 'draw' ? 'Honours even.' : 'The AI drafted better this time.');
      }
      return rw(0, null);
    },
  });

  // ─── what the Play page shows ───
  const view = (account) => CS.act(account, null, (tx, c) => {
    c = tx.get('clubs', c.id);
    const s = st(c), sc = D.comebackOf(today());
    const g = s.gauntlet, gr = g.status !== 'idle' ? D.gauntletRound(g.round) : null;
    const cur = s.draft.cur;
    const pl = (ids) => ids.map((x) => tx.get('players', x.id || x)).filter(Boolean).map(view1);
    return {
      comeback: { ...sc, triesLeft: triesLeft(c), wins: s.comeback.wins || 0, doneToday: s.comeback.lastWin === today(), prize: { win: sc.hard ? D.COMEBACK.WIN_HARD : D.COMEBACK.WIN, draw: D.COMEBACK.DRAW } },
      gauntlet: { status: g.status, round: g.round || 0, pot: g.pot || 0, next: gr, best: g.best || 0, entry: D.GAUNTLET.ENTRY, pots: D.GAUNTLET.POTS, lastEnd: g.lastEnd || null },
      draft: {
        entry: D.DRAFT.ENTRY, prize: { win: D.DRAFT.WIN, draw: D.DRAFT.DRAW }, left: D.DRAFT.PER_DAY - (s.draft.day === today() ? s.draft.n || 0 : 0), wins: s.draft.wins || 0,
        cur: cur ? { status: cur.status, order: D.DRAFT.ORDER, step: cur.step, pool: pl(cur.pool).map((p) => ({ ...p, by: cur.you.some((x) => x.id === p.id) ? 'you' : cur.ai.some((x) => x.id === p.id) ? 'ai' : null, canPick: cur.status === 'drafting' && D.DRAFT.ORDER[cur.step] === 'you' && !cur.you.some((x) => x.id === p.id) && !cur.ai.some((x) => x.id === p.id) && D.canPick(cur, 'you', p, p.gk) })), you: pl(cur.you), ai: pl(cur.ai) } : null,
      },
    };
  });
  const gauntletEnter = (account, _b, key) => CS.act(account, key, (tx, c) => {
    const g = st(c).gauntlet;
    if (g.status !== 'idle') fail('You\'re already in the Gauntlet.');
    addCoinsTx(tx, c.id, -D.GAUNTLET.ENTRY, 'mode:gauntlet:entry');
    save(tx, c, 'gauntlet', { ...g, status: 'ready', round: 1, pot: 0, seed: Math.floor(rng() * 1000), lastEnd: null });
    return { ok: true };
  });
  const gauntletCashout = (account, _b, key) => CS.act(account, key, (tx, c) => {
    const g = st(c).gauntlet;
    if (g.status !== 'ready' || !g.pot) fail('Nothing to cash out yet: win a round first.');
    addCoinsTx(tx, c.id, g.pot, 'mode:gauntlet');
    save(tx, c, 'gauntlet', { ...g, status: 'idle', pot: 0, lastEnd: { round: g.round - 1, won: g.pot } });
    return { won: g.pot };
  });
  const draftNew = (account, _b, key) => CS.act(account, key, (tx, c) => {
    const cur = st(c).draft.cur;
    if (cur && cur.status === 'playing') fail('Your draft match is on.');
    return { status: draftNewTx(tx, c).status };
  });
  const draftPick = (account, { playerId } = {}, key) => CS.act(account, key, (tx, c) => {
    const dr = st(c).draft;
    let cur = dr.cur;
    if (!cur || cur.status !== 'drafting') fail('Start a draft first.');
    if (D.DRAFT.ORDER[cur.step] !== 'you') fail('Wait for the AI to pick.');
    const id = String(playerId || '');
    if (!cur.pool.includes(id) || cur.you.some((x) => x.id === id) || cur.ai.some((x) => x.id === id)) fail('That player isn\'t available.');
    const p = tx.get('players', id);
    if (!p) fail('That player is gone.');
    const v = view1(p);
    if (!D.canPick(cur, 'you', v, v.gk)) fail(v.gk ? 'You already have a keeper.' : 'Your last pick must be a keeper.');
    cur = draftAdvanceTx(tx, c, { ...cur, you: [...cur.you, { id, gk: v.gk, pos: v.pos }], step: cur.step + 1 });
    save(tx, c, 'draft', { ...dr, cur });
    return { status: cur.status, step: cur.step };
  });

  return { view, gauntletEnter, gauntletCashout, draftNew, draftPick };
}

module.exports = { createModesService };
