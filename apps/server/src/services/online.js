// Online play (group 4): friends, challenges and the 5-minute lobby, penalty shootouts between
// two managers, and watching live matches. Online matches themselves run in services/match.js.
const { GameError } = require('@volta/db');
const { addCoinsTx } = require('@volta/db/src/coins');
const { newId } = require('@volta/db/src/ids');
const core = require('@volta/game-core');
const { online: ON, players: P, time } = core;

const fail = (reason, code = 'not_allowed') => { throw new GameError(code, reason); };

function createOnlineService({ db, live, club: CS, match: MS, now = () => Date.now(), rng = Math.random, log = console, tickMs = 250 }) {
  const shootouts = new Map();     // matchId -> live shootout
  const leftAt = new Map();        // accountId -> when their last page closed (lobby grace)

  // ─── helpers ───
  const myClub = (tx, account) => { const c = tx.findOne('clubs', (x) => x.accountId === account.id); if (!c) fail('You don\'t have a club yet.', 'no_club'); return c; };
  const pairOf = (tx, a, b) => tx.findOne('friends', (f) => (f.from === a && f.to === b) || (f.from === b && f.to === a));
  const areFriends = (tx, a, b) => { const f = pairOf(tx, a, b); return !!f && f.status === 'accepted'; };
  const isOnline = (accountId) => live.isOnline(accountId);
  function card(c) {
    return { clubId: c.id, name: c.name, voltaId: ON.voltaId(c), rank: c.rank, mmr: c.mmr, online: c.accountId ? isOnline(c.accountId) : false, badge: c.badge || null, record: { wins: c.wins, draws: c.draws, losses: c.losses } };
  }
  const waitingFor = (tx, clubId) => tx.find('challenges', (c) => c.status === 'waiting' && (c.fromClubId === clubId || c.toClubId === clubId));

  // ─── friends ───
  async function friends(account) {
    const me = myClub(db.store, account);
    const rows = db.store.find('friends', (f) => f.from === me.id || f.to === me.id);
    const other = (f) => db.store.get('clubs', f.from === me.id ? f.to : f.from);
    const list = rows.filter((f) => f.status === 'accepted').map((f) => other(f)).filter(Boolean).map(card).sort((a, b) => (b.online - a.online) || a.name.localeCompare(b.name));
    return {
      me: { voltaId: ON.voltaId(me), name: me.name },
      friends: list,
      incoming: rows.filter((f) => f.status === 'pending' && f.to === me.id).map((f) => ({ id: f.id, club: card(other(f)), at: f.createdAt })),
      outgoing: rows.filter((f) => f.status === 'pending' && f.from === me.id).map((f) => ({ id: f.id, club: card(other(f)), at: f.createdAt })),
    };
  }

  /** Find managers by club name or Fourside ID (#HAR-1412). */
  async function search(account, q) {
    const me = myClub(db.store, account);
    const text = String(q || '').trim();
    if (text.length < 2) return { results: [] };
    const id = ON.normalId(text);
    const low = text.toLowerCase();
    const hits = db.store.find('clubs', (c) => c.id !== me.id && c.accountId && (ON.voltaId(c) === id || c.name.toLowerCase().includes(low))).slice(0, 10);
    return {
      results: hits.map((c) => {
        const f = pairOf(db.store, me.id, c.id);
        return { ...card(c), relation: !f ? 'none' : f.status === 'accepted' ? 'friends' : f.from === me.id ? 'requested' : 'asked_you' };
      }),
    };
  }

  /** body: { clubId } */
  async function request(account, body = {}) {
    return db.store.transaction((tx) => {
      const me = myClub(tx, account);
      const them = tx.get('clubs', String(body.clubId || ''));
      if (!them || !them.accountId || them.id === me.id) fail('No such manager.', 'not_found');
      const f = pairOf(tx, me.id, them.id);
      if (f && f.status === 'accepted') fail('You\'re already friends.');
      if (f && f.from === me.id) fail('You\'ve already asked. Waiting for them to accept.');
      if (f && f.to === me.id) return acceptTx(tx, f, me);           // they asked first: this accepts
      if (tx.find('friends', (x) => (x.from === me.id || x.to === me.id)).length >= ON.FRIENDS_MAX) fail(`You can have up to ${ON.FRIENDS_MAX} friends and requests.`);
      const row = tx.insert('friends', newId(), { from: me.id, to: them.id, status: 'pending' });
      db.notifications.addTx(tx, them.accountId, { kind: 'friend', title: 'Friend request', body: `${me.name} (${ON.voltaId(me)}) wants to be friends.`, link: '/lounge?tab=friends' });
      live.toAccount(them.accountId, { t: 'friend.request', id: row.id, club: card(me) });
      return { ok: true, status: 'requested' };
    });
  }

  function acceptTx(tx, f, me) {
    tx.update('friends', f.id, { status: 'accepted', acceptedAt: new Date(now()).toISOString() });
    const them = tx.get('clubs', f.from === me.id ? f.to : f.from);
    db.notifications.addTx(tx, them.accountId, { kind: 'friend', title: 'New friend', body: `${me.name} accepted your friend request. You can challenge them now.`, link: '/lounge?tab=friends' });
    live.toAccount(them.accountId, { t: 'friend.accepted', club: card(me) });
    return { ok: true, status: 'friends' };
  }

  /** body: { id, accept } */
  async function respond(account, body = {}) {
    return db.store.transaction((tx) => {
      const me = myClub(tx, account);
      const f = tx.get('friends', String(body.id || ''));
      if (!f || f.to !== me.id || f.status !== 'pending') fail('No such request.', 'not_found');
      if (body.accept) return acceptTx(tx, f, me);
      tx.remove('friends', f.id);
      return { ok: true, status: 'declined' };
    });
  }

  /** body: { clubId } */
  async function unfriend(account, body = {}) {
    return db.store.transaction((tx) => {
      const me = myClub(tx, account);
      const f = pairOf(tx, me.id, String(body.clubId || ''));
      if (!f) fail('You aren\'t friends.', 'not_found');
      tx.remove('friends', f.id);
      return { ok: true };
    });
  }

  // ─── challenges and the lobby ───
  const chView = (c) => ({ id: c.id, mode: c.mode, stake: c.stake, status: c.status, expiresAt: c.expiresAt, from: card(db.store.get('clubs', c.fromClubId)), to: card(db.store.get('clubs', c.toClubId)), matchId: c.matchId || null });

  /** body: { clubId, mode: 'match'|'shootout', stake } */
  async function challenge(account, body = {}, key = null) {
    const mode = body.mode === 'shootout' ? 'shootout' : 'match';
    const out = await db.idempotency.once(account.id, key, (tx) => {
      const me = myClub(tx, account);
      const them = tx.get('clubs', String(body.clubId || ''));
      if (!them || !them.accountId || them.id === me.id) fail('No such manager.', 'not_found');
      if (!areFriends(tx, me.id, them.id)) fail('You can only challenge friends. Add them first.', 'not_friends');
      if (!isOnline(them.accountId)) fail(`${them.name} isn't online right now.`, 'offline');
      if (MS.liveMatchOf(tx, me.id) || shootoutOf(me.id)) fail('Finish your match first.', 'busy');
      if (MS.liveMatchOf(tx, them.id) || shootoutOf(them.id)) fail(`${them.name} is in a match. Try again soon.`, 'busy');
      if (waitingFor(tx, me.id).length) fail('You already have a challenge waiting. Cancel it first.', 'busy');
      if (waitingFor(tx, them.id).length) fail(`${them.name} already has a challenge waiting.`, 'busy');
      const hourAgo = new Date(now() - 3600_000).toISOString();
      if (tx.find('challenges', (c) => c.fromClubId === me.id && c.createdAt > hourAgo).length >= ON.CHALLENGES_PER_HOUR) fail('That\'s a lot of challenges this hour. Take a breather.', 'limit');
      let stake = 0;
      if (mode === 'shootout') {
        stake = Number(body.stake);
        if (!ON.SHOOTOUT_STAKES.includes(stake)) fail('Pick a stake of 50, 100 or 250 MW.');
      }
      const need = mode === 'shootout' ? stake : ON.ENTRY;
      if (me.coins < need) fail(`You need ${need} MW to play this.`, 'not_enough_coins');
      const row = tx.insert('challenges', newId(), {
        fromClubId: me.id, toClubId: them.id, fromAccountId: account.id, toAccountId: them.accountId, mode, stake, status: 'waiting',
        expiresAt: new Date(now() + ON.LOBBY_MS).toISOString(),
      });
      db.notifications.addTx(tx, them.accountId, { kind: 'challenge', title: `${me.name} challenged you`, body: mode === 'shootout' ? `Penalty shootout, ${stake} MW each. Winner takes ${ON.pot(stake)} MW.` : 'A live match. 10 MW each to play.', link: '/play?challenge=' + row.id });
      return { id: row.id };
    });
    const c = db.store.get('challenges', out.id);
    live.toAccount(c.toAccountId, { t: 'challenge.incoming', challenge: chView(c) });
    return { challenge: chView(c), lobby: true };
  }

  async function challenges(account) {
    const me = myClub(db.store, account);
    const rows = db.store.find('challenges', (c) => c.status === 'waiting' && (c.fromClubId === me.id || c.toClubId === me.id));
    return { incoming: rows.filter((c) => c.toClubId === me.id).map(chView), outgoing: rows.filter((c) => c.fromClubId === me.id).map(chView) };
  }

  /** Close a waiting challenge: cancel (challenger leaves the lobby), decline (the other side), expired (time or someone left). */
  async function close(id, status, why) {
    const c = await db.store.transaction((tx) => {
      const ch = tx.get('challenges', id);
      if (!ch || ch.status !== 'waiting') return null;
      return tx.update('challenges', id, { status, closedAt: new Date(now()).toISOString(), why: why || null });
    });
    if (c) for (const a of [c.fromAccountId, c.toAccountId]) live.toAccount(a, { t: 'challenge.closed', id: c.id, status, why: why || null });
    return c;
  }

  async function cancel(account, body = {}) {
    const c = db.store.get('challenges', String(body.id || ''));
    if (!c || c.fromAccountId !== account.id) fail('No such challenge.', 'not_found');
    if (c.status !== 'waiting') fail('That challenge is already closed.');
    await close(c.id, 'cancelled', 'The challenger left the lobby.');
    return { ok: true };
  }

  async function decline(account, body = {}) {
    const c = db.store.get('challenges', String(body.id || ''));
    if (!c || c.toAccountId !== account.id) fail('No such challenge.', 'not_found');
    if (c.status !== 'waiting') fail('That challenge is already closed.');
    await close(c.id, 'declined', 'They said not now.');
    return { ok: true };
  }

  /** Accept: both pay (entry or stake) and the match or shootout starts for both pages at once. */
  async function accept(account, body = {}, key = null) {
    const res = await db.idempotency.once(account.id, key, (tx) => {
      const c = tx.get('challenges', String(body.id || ''));
      if (!c || c.toAccountId !== account.id) fail('No such challenge.', 'not_found');
      if (c.status !== 'waiting') fail('That challenge is already closed.', 'closed');
      if (Date.parse(c.expiresAt) <= now()) fail('That challenge has expired.', 'closed');
      if (!isOnline(c.fromAccountId)) fail('They\'ve left the lobby.', 'offline');
      let matchId;
      if (c.mode === 'match') matchId = MS.startOnlineTx(tx, c);
      else matchId = startShootoutTx(tx, c);
      tx.update('challenges', c.id, { status: 'accepted', matchId, closedAt: new Date(now()).toISOString() });
      return { matchId, mode: c.mode };
    });
    const c = db.store.get('challenges', String(body.id));
    if (res.mode === 'match') MS.bootOnline(res.matchId); else bootShootout(res.matchId);
    for (const a of [c.fromAccountId, c.toAccountId]) live.toAccount(a, { t: 'challenge.accepted', id: c.id, matchId: res.matchId, mode: res.mode, kickoffInMs: 5000 });
    return { ok: true, matchId: res.matchId, mode: res.mode };
  }

  // ─── penalty shootouts between friends ───
  const shootoutOf = (clubId) => [...shootouts.values()].find((s) => !s.done && s.clubs.includes(clubId));

  function takersOf(tx, club) {
    const sq = CS.activeSquad(club);
    const players = CS.squadOf(tx, club.id);
    const byId = new Map(players.map((p) => [p.id, p]));
    const on = [sq.lineup.gk, ...sq.lineup.outfield].map((id) => byId.get(id)).filter(Boolean);
    const gk = on.find((p) => p.role === 'goalkeeper') || on[0];
    const shooters = on.filter((p) => p !== gk).sort((a, b) => (b.stats.shooting || 0) - (a.stats.shooting || 0));
    const keepRating = gk ? Math.round(((gk.stats.reflex || 50) + (gk.stats.positioning || 50) + (gk.stats.anticipation || 50)) / 3) : 50;
    return { shooters: shooters.map((p) => ({ id: p.id, name: p.nickname || p.name, shooting: Math.round((p.stats.shooting || 50) * P.conditionMult(p.condition)) })), keeper: { id: gk && gk.id, name: gk ? gk.nickname || gk.name : 'Keeper', keeping: keepRating } };
  }

  function startShootoutTx(tx, c) {
    const home = tx.get('clubs', c.fromClubId), away = tx.get('clubs', c.toClubId);
    for (const cl of [home, away]) { CS.ensureSetupTx(tx, cl); if (MS.liveMatchOf(tx, cl.id)) fail(`${cl.name} is already in a match.`, 'busy'); }
    const h = tx.get('clubs', home.id), a = tx.get('clubs', away.id);
    for (const cl of [h, a]) if (c.stake) addCoinsTx(tx, cl.id, -c.stake, 'shootout_stake');
    const seed = Math.floor(rng() * 2 ** 31);
    const id = newId();
    tx.insert('matches', id, {
      clubId: h.id, accountId: c.fromAccountId, awayClubId: a.id, awayAccountId: c.toAccountId, kind: 'shootout', status: 'live', seed,
      day: time.lagosDay(now()), startedAt: new Date(now()).toISOString(), home: h.name, away: a.name, stake: c.stake,
      teams: [takersOf(tx, h), takersOf(tx, a)], picks: [], challengeId: c.id,
      ...(c.fixtureId ? { fixtureId: c.fixtureId } : {}),
    });
    return id;
  }

  function bootShootout(matchId) {
    const m = db.store.get('matches', matchId);
    if (!m || m.status !== 'live' || shootouts.has(matchId)) return;
    const so = { id: m.id, clubs: [m.clubId, m.awayClubId], accounts: [m.accountId, m.awayAccountId], teams: m.teams, stake: m.stake, names: [m.home, m.away], rng: ON.dice(m.seed), kicks: [[], []], log: [], aim: null, dive: null, phase: 'countdown', until: now() + 5000, done: false, away: [null, null] };
    shootouts.set(m.id, so);
  }

  const turnOf = (so) => ON.nextTurn(so.kicks);
  function soView(so, accountId = null) {
    const t = turnOf(so);
    const n = so.kicks[t].length;
    const shooters = so.teams[t].shooters;
    return {
      id: so.id, side: accountId ? so.accounts.indexOf(accountId) : -1, names: so.names, stake: so.stake, pot: ON.pot(so.stake), phase: so.phase,
      turn: t, taker: shooters.length ? shooters[n % shooters.length].name : 'Taker', keeper: so.teams[1 - t].keeper.name,
      leftMs: Math.max(0, so.until - now()), kicks: so.kicks, score: so.kicks.map((k) => k.filter(Boolean).length), log: so.log, zones: ON.ZONE_NAMES,
    };
  }
  const soSend = (so, ev) => { for (const a of so.accounts) if (a) live.send(a, ev); };

  /** body: { id, spot: 0..5 } — the shooter picks where to shoot, the other side where to dive. */
  async function pick(account, body = {}) {
    const so = shootouts.get(String(body.id || ''));
    if (!so || so.done) fail('That shootout is over.', 'not_live');
    const side = so.accounts.indexOf(account.id);
    if (side < 0) fail('That isn\'t your shootout.', 'not_yours');
    if (so.phase !== 'pick') fail('Wait for the next kick.');
    const spot = Number(body.spot);
    if (!Number.isInteger(spot) || spot < 0 || spot > 5) fail('Pick one of the 6 spots.');
    const shooting = turnOf(so) === side;
    if (shooting) { if (so.aim != null) fail('You\'ve picked.'); so.aim = spot; } else { if (so.dive != null) fail('You\'ve picked.'); so.dive = spot; }
    soSend(so, { t: 'shootout.picked', id: so.id, side });   // only that a pick is in, never where
    if (so.aim != null && so.dive != null) resolveKick(so);
    return { ok: true };
  }

  function resolveKick(so) {
    const t = turnOf(so);
    const n = so.kicks[t].length;
    const shooter = so.teams[t].shooters[n % Math.max(1, so.teams[t].shooters.length)] || { name: 'Taker', shooting: 50 };
    const keeper = so.teams[1 - t].keeper;
    const k = ON.kick({ aim: so.aim, dive: so.dive, shooting: shooter.shooting, keeping: keeper.keeping, rng: so.rng });
    so.kicks[t].push(k.res === 'goal');
    const line = { side: t, taker: shooter.name, keeper: keeper.name, ...k, timedOut: { aim: so.aim == null, dive: so.dive == null } };
    so.log.push(line);
    so.aim = null; so.dive = null;
    so.phase = 'show'; so.until = now() + 2500;
    soSend(so, { t: 'shootout.kick', id: so.id, kick: line, score: so.kicks.map((x) => x.filter(Boolean).length) });
    if (ON.shootoutOver(so.kicks)) { so.done = true; settleShootout(so, null).catch((e) => log.error('[shootout] settle', e)); }
  }

  /** Winner takes both stakes. quit = the side that left (they lose). */
  async function settleShootout(so, quit) {
    so.done = true;
    const g = so.kicks.map((k) => k.filter(Boolean).length);
    const winner = quit != null ? 1 - quit : g[0] > g[1] ? 0 : 1;
    const result = await db.store.transaction((tx) => {
      const m = tx.get('matches', so.id);
      if (!m || m.status !== 'live') return null;
      const pot = ON.pot(so.stake);
      if (pot && so.clubs[winner]) addCoinsTx(tx, so.clubs[winner], pot, 'shootout_win', { refType: 'match', refId: so.id });
      for (const s of [0, 1]) {
        if (!so.accounts[s]) continue;
        CS.trackTx(tx, so.clubs[s], 'online');
        const won = s === winner;
        db.notifications.addTx(tx, so.accounts[s], { kind: 'match', title: `${won ? 'Won' : 'Lost'} the shootout ${g[s]}–${g[1 - s]} vs ${so.names[1 - s]}`, body: won ? `+${pot} MW.` : quit === s ? 'You left, so it counts as a loss.' : `Your ${so.stake} MW stake went to them.` });
      }
      tx.update('matches', so.id, { status: 'done', endedAt: new Date(now()).toISOString(), score: g, result: winner === 0 ? 'win' : 'loss', winner, forfeit: quit, log: so.log, pot });
      if (m.fixtureId) for (const fn of settledHooks) fn(tx, tx.get('matches', so.id), g, null);
      return { score: g, winner, pot, forfeit: quit };
    });
    shootouts.delete(so.id);
    so.accounts.forEach((a, s) => a && live.toAccount(a, { t: 'shootout.end', id: so.id, won: result ? result.winner === s : null, score: g, pot: ON.pot(so.stake), forfeit: quit }));
    return result;
  }

  async function shootoutView(account, id) {
    const so = shootouts.get(String(id || ''));
    if (so && so.accounts.includes(account.id)) return { status: 'live', ...soView(so, account.id) };
    const m = db.store.get('matches', String(id || ''));
    if (!m || m.kind !== 'shootout' || (m.accountId !== account.id && m.awayAccountId !== account.id)) fail('No such shootout.', 'not_found');
    return { status: m.status, score: m.score, winner: m.winner, log: m.log || [], names: [m.home, m.away], pot: m.pot || null, forfeit: m.forfeit ?? null };
  }

  async function leaveShootout(account, body = {}) {
    const so = shootouts.get(String(body.id || ''));
    if (!so || so.done) fail('That shootout is over.', 'not_live');
    const side = so.accounts.indexOf(account.id);
    if (side < 0) fail('That isn\'t your shootout.', 'not_yours');
    return { ok: true, result: await settleShootout(so, side) };
  }

  // ─── a shootout against the AI keeper (Play page): your stake, win double ───
  async function aiShootout(account, body = {}, key = null) {
    const stake = Number(body.stake);
    if (!ON.SHOOTOUT_STAKES.includes(stake)) fail('Pick a stake of 50, 100 or 250 MW.');
    const out = await db.idempotency.once(account.id, key, (tx) => {
      const me = myClub(tx, account);
      CS.ensureSetupTx(tx, me);
      if (MS.liveMatchOf(tx, me.id) || shootoutOf(me.id)) fail('Finish your match first.', 'busy');
      const c = tx.get('clubs', me.id);
      if (c.coins < stake) fail(`You need ${stake} MW to play this.`, 'not_enough_coins');
      addCoinsTx(tx, c.id, -stake, 'shootout_stake');
      const mine = takersOf(tx, c), lvl = Math.max(40, Math.min(90, Math.round(mine.shooters.reduce((a, p) => a + p.shooting, 0) / Math.max(1, mine.shooters.length))));
      const ai = { shooters: ['Bello', 'Okoro', 'Danjuma'].map((n, i) => ({ id: null, name: n, shooting: lvl - i * 3 })), keeper: { id: null, name: 'AI keeper', keeping: lvl } };
      const id = newId();
      tx.insert('matches', id, {
        clubId: c.id, accountId: account.id, awayClubId: null, awayAccountId: null, kind: 'shootout', vsAi: true, status: 'live', seed: Math.floor(rng() * 2 ** 31),
        day: time.lagosDay(now()), startedAt: new Date(now()).toISOString(), home: c.name, away: 'Fourside AI', stake, teams: [mine, ai], picks: [],
      });
      return { matchId: id };
    });
    bootShootout(out.matchId);
    return { ok: true, matchId: out.matchId, ...soView(shootouts.get(out.matchId), account.id) };
  }
  /* the AI side picks at once: shooters favour the corners, the keeper stays home a fifth of the time */
  function aiPicks(so) {
    const t = turnOf(so);
    for (const s of [0, 1]) {
      if (so.accounts[s]) continue;
      if (t === s && so.aim == null) so.aim = [0, 2, 3, 5, 3, 5, 4, 1][Math.floor(so.rng() * 8)];
      if (t !== s && so.dive == null) so.dive = so.rng() < 0.2 ? 4 : Math.floor(so.rng() * 6);
    }
  }

  // ─── the clock: lobby expiry, shootout turns, dropped managers ───
  function tick() {
    const t = now();
    for (const c of db.store.find('challenges', (x) => x.status === 'waiting')) {
      if (Date.parse(c.expiresAt) <= t) close(c.id, 'expired', 'Nobody answered in 5 minutes.').catch(() => {});
      else for (const a of [c.fromAccountId, c.toAccountId]) {
        const gone = leftAt.get(a);
        if (gone && t - gone > ON.RECONNECT_GRACE_MS) close(c.id, 'expired', a === c.fromAccountId ? 'The challenger left the lobby.' : 'They went offline.').catch(() => {});
      }
    }
    for (const so of [...shootouts.values()]) {
      if (so.done) continue;
      for (const s of [0, 1]) if (so.away[s] && t - so.away[s] > ON.RECONNECT_GRACE_MS) { settleShootout(so, s).catch((e) => log.error('[shootout]', e)); break; }
      if (so.done) continue;
      if (t < so.until) continue;
      if (so.phase === 'countdown' || so.phase === 'show') {
        so.phase = 'pick'; so.until = t + ON.SHOOTOUT_PICK_MS;
        aiPicks(so);
        soSend(so, { t: 'shootout.turn', id: so.id, ...soView(so) });
      } else if (so.phase === 'pick') resolveKick(so);   // time's up: rushed shot / keeper stays in the middle
    }
  }
  const timer = setInterval(() => { try { tick(); } catch (e) { log.error('[online] tick', e); } }, tickMs);
  timer.unref?.();

  live.onPresence?.((accountId, isOn) => {
    if (isOn) leftAt.delete(accountId); else leftAt.set(accountId, now());
    for (const so of shootouts.values()) { const s = so.accounts.indexOf(accountId); if (s >= 0) { so.away[s] = isOn ? null : now(); soSend(so, { t: isOn ? 'shootout.back' : 'shootout.opponent_away', id: so.id, side: s, graceMs: ON.RECONNECT_GRACE_MS }); } }
  });

  /** After a restart: shootouts that were cut off are called off and both stakes go back. */
  async function recover() {
    const cut = db.store.find('matches', (m) => m.kind === 'shootout' && m.status === 'live');
    for (const m of cut) {
      await db.store.transaction((tx) => {
        for (const c of [m.clubId, m.awayClubId]) if (c) addCoinsTx(tx, c, m.stake, 'shootout_refund', { refType: 'match', refId: m.id });
        tx.update('matches', m.id, { status: 'done', result: 'void', endedAt: new Date(now()).toISOString() });
        for (const a of [m.accountId, m.awayAccountId]) if (a) db.notifications.addTx(tx, a, { kind: 'match', title: 'Shootout called off', body: `The server restarted mid-shootout, so your ${m.stake} MW stake is back.` });
      });
    }
    return cut.length;
  }

  /** Match watch bot, online part: the same two clubs playing over and over with one side always winning. */
  async function winTradingWatch() {
    const d = time.lagosDay(now());
    const games = db.store.find('matches', (m) => m.kind === 'online' && m.status === 'done' && m.day === d)
      .map((m) => ({ homeId: m.clubId, awayId: m.awayClubId, homeGoals: m.score[0], awayGoals: m.score[1] }));
    let n = 0;
    for (const a of core.moderation.matchAnomalies(games)) {
      for (const clubId of a.clubs) {
        const c = db.store.get('clubs', clubId);
        if (c && await db.moderation.flag({ actor: 'bot:match-watch', kind: 'match', accountId: c.accountId, summary: a.summary, data: { type: a.kind, clubs: a.clubs, day: d }, dayKey: d })) n++;
      }
    }
    return n;
  }
  const jobs = [{ name: 'win-trading-watch', everyMinutes: 60, about: 'Flags two clubs that keep playing each other with one side always winning', run: winTradingWatch }];

  function stop() { clearInterval(timer); }

  // ─── competitions (group 6): a fixture between two managers who are both ready kicks off here ───
  const settledHooks = [];
  /** Inside a transaction: start the live match or shootout for a fixture. Call bootFixture(result) after it saves. */
  function startFixtureTx(tx, { fixtureId, mode = 'match', homeClubId, awayClubId, knockout = false, final = null }) {
    const h = tx.get('clubs', homeClubId), a = tx.get('clubs', awayClubId);
    if (shootoutOf(h.id) || shootoutOf(a.id)) fail('One of you is in a shootout.', 'busy');
    const c = { id: 'fixture:' + fixtureId, fixtureId, fromClubId: h.id, toClubId: a.id, fromAccountId: h.accountId, toAccountId: a.accountId, stake: 0, mode, knockout, final };
    const matchId = mode === 'shootout' ? startShootoutTx(tx, c) : MS.startOnlineTx(tx, c);
    return { matchId, mode, accounts: [h.accountId, a.accountId] };
  }
  function bootFixture(r) {
    const lead = r.mode === 'match' ? MS.bootOnline(r.matchId) || 5000 : (bootShootout(r.matchId), 5000);
    r.kickoffInMs = lead;
    for (const a of r.accounts) live.toAccount(a, { t: 'challenge.accepted', id: 'fixture', matchId: r.matchId, mode: r.mode, kickoffInMs: lead });
  }

  return { startFixtureTx, bootFixture, onShootoutSettledTx: (fn) => settledHooks.push(fn), jobs, winTradingWatch, friends, search, request, respond, unfriend, challenge, challenges, cancel, decline, accept, pick, shootoutView, leaveShootout, aiShootout, recover, stop, tick, shootouts };
}

module.exports = { createOnlineService };
