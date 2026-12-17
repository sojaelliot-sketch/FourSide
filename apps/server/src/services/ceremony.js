// The Ballon d'Or night. Rules: game-core rules/ceremony.js.
// Schedule (Dogara): on the 20th the shortlists are drawn up, invitations land in the inbox and voting opens for
// every award; everyone sees a countdown. At 6:00 PM Lagos on the last day of the month the votes close, the
// winners are fixed (performance blended with the vote) and the night goes live for the invited, the same for
// everyone; join midway and you land where the room is. A guest chat sits beside it and is wiped when it ends.
// Winners get their prize and trophy even if they missed it. Afterwards everyone sees the winners: no replay.
const { GameError } = require('@volta/db');
const { newId } = require('@volta/db/src/ids');
const { addCoinsTx } = require('@volta/db/src/coins');
const core = require('@volta/game-core');
const { time } = core;
const fail = (reason, code = 'not_allowed') => { throw new GameError(code, reason); };

function createCeremonyService({ db, live, comps, now = () => Date.now(), log = console, tickMs = 5000 }) {
  const C = core.ceremony, L = core.levels, PL = core.players;
  const iso = (t) => new Date(t).toISOString();
  const monthName = (m) => new Date(`${m}-15T12:00:00Z`).toLocaleString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const titleOf = (m) => `Ballon d'Or · ${monthName(m)}`;
  const note = (tx, accountId, n) => { if (accountId) db.notifications.addTx(tx, accountId, n); };
  const lagosDate = (t) => Number(time.lagosDay(t).slice(8, 10));
  const whenText = (t) => new Date(t).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true });
  const isMgrAward = (n) => !n.playerId;

  /** Everything the awards are worked out from, for the month so far. */
  function inputsTx(tx, month) {
    const clubName = (id) => ((id && tx.get('clubs', id)) || {}).name || '';
    const withPlayer = (l) => { const p = tx.get('players', l.playerId) || {}; return { ...l, pos: p.pos || '', age: p.age || 99, ovr: p.stats ? PL.ovr(p) : 99, clubName: clubName(l.clubId) }; };
    const real = new Set(tx.find('clubs', (c) => c.accountId).map((c) => c.id));   // AI managers too: they play like people
    const lines = tx.find('statLines', (x) => x.scope === `month:${month}` && real.has(x.clubId)).map(withPlayer);
    const pts = new Map();
    for (const m of tx.find('matches', (x) => x.status === 'done' && x.fixtureId && x.endedAt && time.lagosMonth(Date.parse(x.endedAt)) === month)) {
      [[m.clubId, 0], [m.awayClubId, 1]].forEach(([id, s]) => {
        if (!id || !real.has(id) || !m.score) return;
        const r = pts.get(id) || { clubId: id, club: clubName(id), pts: 0, gd: 0, gf: 0, played: 0 };
        const gf = m.score[s], ga = m.score[1 - s];
        r.pts += gf > ga ? 3 : gf === ga ? 1 : 0; r.gd += gf - ga; r.gf += gf; r.played++;
        pts.set(id, r);
      });
    }
    const give = new Map();
    const addGive = (id, n) => { if (!id || !real.has(id) || !(n > 0)) return; const g = give.get(id) || { clubId: id, club: clubName(id), given: 0 }; g.given += Math.round(n); give.set(id, g); };
    for (const g of tx.find('gifts', (x) => (x.day || '').slice(0, 7) === month)) addGive(g.fromClubId, g.kind === 'coins' ? g.amount : g.value || 0);
    for (const l of tx.find('loans', (x) => x.lenderId && x.status !== 'offered' && x.status !== 'declined' && (x.offeredAt || x.startedAt || '').length && time.lagosMonth(Date.parse(x.offeredAt || x.startedAt)) === month)) addGive(l.lenderId, Math.round(l.amount / 2));   // lending counts for half
    const ballon = comps.potmRaceTx(tx, month).filter((l) => real.has(l.clubId)).map(withPlayer);
    return { lines, managers: [...pts.values()], ballon, givers: [...give.values()] };
  }

  /** The 20th: shortlists, invitations, voting opens. */
  function planTx(tx, month) {
    if (tx.get('ceremonies', month)) return null;
    const awards = C.pickAwards(inputsTx(tx, month));
    if (!awards.length) return null;   // nothing to hand out yet: try again later
    const clubs = tx.find('clubs', (c) => c.accountId && (tx.get('accounts', c.accountId) || {}).role !== 'ai').map((c) => ({ clubId: c.id, accountId: c.accountId, mmr: c.mmr || 0, level: L.levelOf(L.managerXp(c, Object.keys(c.achievements || {}).length)).level }));
    const prev = tx.find('ceremonies', (x) => x.status === 'done').sort((a, b) => b.month.localeCompare(a.month))[0];
    const owner = tx.findOne('accounts', (a) => a.role === 'owner');
    const invited = C.invites({ awards, clubs, prevWinners: prev ? prev.awards.map((a) => a.nominees[0].clubId) : [], ownerAccountId: owner ? owner.id : null });
    let start = C.nightAt(month, time.OFFSET_MS);
    if (start < now() + 10 * 60_000) start = now() + 10 * 60_000;   // planned late: give people ten minutes
    const len = C.script(awards).length;
    const doc = tx.insert('ceremonies', month, { month, status: 'voting', startAt: iso(start), endAt: iso(start + len * 1000), awards, invited, length: len, votes: {}, chat: [] });
    for (const i of invited) note(tx, i.accountId, { kind: 'comps', title: `You're invited: ${titleOf(month)}`, body: `${i.why}. ${whenText(start)} (Lagos time). It's live: be there when it starts, or join midway. Voting is open for every award until then.`, link: '/comps/awards' });
    const inv = new Set(invited.map((i) => i.accountId));
    for (const acc of tx.find('accounts', (a) => a.status !== 'deleted' && a.role !== 'ai' && !inv.has(a.id))) note(tx, acc.id, { kind: 'comps', title: `Vote for the ${titleOf(month)}`, body: `Voting is open for all ${awards.length} awards until ${whenText(start)}. One vote per award.`, link: '/comps/awards' });
    return doc;
  }

  /** 6 PM on the last day: votes close, the winners are fixed, the night goes live. */
  function startTx(tx, cer) {
    comps.potmTx(tx, cer.month, { defer: true });   // Player of the Month is fixed now and paid on the night
    const fresh = C.pickAwards(inputsTx(tx, cer.month));
    const awards = C.decide(C.refresh(cer.awards, fresh), cer.votes || {});
    const len = C.script(awards).length, start = Date.parse(cer.startAt);
    tx.update('ceremonies', cer.id, { status: 'live', awards, length: len, endAt: iso(start + len * 1000) });
    return tx.get('ceremonies', cer.id);
  }

  /** Hand everything out once the night is over. The guest chat goes with it. */
  function finishTx(tx, cer) {
    const winners = [];
    for (const a of cer.awards) {
      const w = a.nominees[0];
      winners.push(`${a.name}: ${w.name}${isMgrAward(w) ? '' : ` (${w.club})`}`);
      if (a.key === 'ballon') {
        comps.payPotmTx(tx, cer.month);
        const p = tx.get('players', w.playerId);
        if (p && p.clubId) tx.insert('trophies', newId(), { clubId: p.clubId, kind: 'award', name: `Ballon d'Or ${monthName(cer.month)}: ${w.name}` });
        continue;
      }
      const clubId = isMgrAward(w) ? w.clubId : ((tx.get('players', w.playerId) || {}).clubId || null);
      const c = clubId && tx.get('clubs', clubId);
      if (!c || !c.accountId) continue;
      if (a.prize) addCoinsTx(tx, c.id, a.prize, `award:${a.key}`);
      tx.insert('trophies', newId(), { clubId: c.id, kind: 'award', name: `${a.name} ${monthName(cer.month)}: ${w.name}` });
      note(tx, c.accountId, { kind: 'comps', title: `${a.name}: ${w.name}!`, body: (a.prize ? `+${a.prize.toLocaleString('en')} MW. ` : '') + 'The trophy is in your cabinet.', link: '/comps/honours' });
    }
    tx.update('ceremonies', cer.id, { status: 'done', chat: [] });
    const body = winners.join(' · ');
    for (const acc of tx.find('accounts', (a) => a.status !== 'deleted' && a.role !== 'ai')) note(tx, acc.id, { kind: 'comps', title: `${titleOf(cer.month)}: the winners`, body: body.slice(0, 480), link: '/comps/awards' });
    const b = cer.awards.find((a) => a.key === 'ballon');
    return b ? `${b.nominees[0].name} (${b.nominees[0].club}) wins the ${titleOf(cer.month)}!` : `${titleOf(cer.month)}: the winners are in.`;
  }

  let busy = false, lastTry = 0;
  async function tick() {
    const t = now();
    const out = await db.store.transaction((tx) => {
      const res = { live: [], done: [], planned: null };
      const month = time.lagosMonth(t);
      if (lagosDate(t) >= C.CEREMONY.INVITE_DAY && !tx.get('ceremonies', month) && t - lastTry > 3600_000) { lastTry = t; res.planned = planTx(tx, month); if (res.planned) lastTry = 0; }
      for (const c of tx.find('ceremonies', (x) => x.status === 'voting' && Date.parse(x.startAt) <= t)) res.live.push(startTx(tx, c));
      for (const c of tx.find('ceremonies', (x) => x.status === 'live' && Date.parse(x.endAt) <= t)) res.done.push(finishTx(tx, c));
      return res;
    });
    // at 6 PM the invited are asked to join, wherever they are on the site
    for (const c of out.live) for (const i of c.invited) live.toAccount(i.accountId, { t: 'ceremony.live', month: c.month, title: titleOf(c.month) });
    for (const text of out.done) live.broadcast({ t: 'announce', text });
    return out;
  }
  const timer = setInterval(() => { if (busy) return; busy = true; tick().catch((e) => log.error('[ceremony]', e)).finally(() => { busy = false; }); }, tickMs);
  if (timer.unref) timer.unref();

  const current = () => db.store.find('ceremonies', (x) => x.status !== 'none').sort((a, b) => b.month.localeCompare(a.month));
  const clubOf = (account) => db.store.findOne('clubs', (c) => c.accountId === account.id);

  /**
   * The night as one manager may see it. Everyone: the countdown, and while voting is open every shortlist with
   * their own votes (no tallies until the night). Invited, once live: the running order, winners as each envelope
   * opens, the guest chat. After it ends: the winners (with the vote share) for everyone. No replay.
   */
  function view(account) {
    const t = now(), all = current(), cer = all[0];
    const month = time.lagosMonth(t), nextNight = C.nightAt(month, time.OFFSET_MS);
    const sched = { serverNow: iso(t), inviteDay: C.CEREMONY.INVITE_DAY, nextAt: iso(t < nextNight + 3600_000 ? nextNight : C.nightAt(time.lagosMonth(nextNight + 5 * 86400_000), time.OFFSET_MS)) };
    const myClub = clubOf(account);
    const results = (c) => c.awards.map((a) => ({ key: a.key, name: a.name, how: a.how, prize: a.prize, votes: a.votes || 0, winner: a.nominees[0], runnersUp: a.nominees.slice(1, 3).map((n) => ({ name: n.name, club: n.club, pct: n.pct || 0 })) }));
    if (!cer) return { none: true, ...sched };
    const inv = cer.invited.find((i) => i.accountId === account.id) || null;
    const base = { month: cer.month, title: titleOf(cer.month), status: cer.status, startAt: cer.startAt, endAt: cer.endAt, length: cer.length, ...sched, invited: !!inv, why: inv ? inv.why : null, guests: cer.invited.length, myClubId: myClub ? myClub.id : null };
    if (cer.status === 'done') {
      const done = { ...base, ended: true, results: results(cer) };
      // the next month's night is not drawn up yet: say when
      return done;
    }
    const last = all.find((x) => x.status === 'done');
    const lastResults = last ? { title: titleOf(last.month), results: results(last) } : null;
    if (cer.status === 'voting') {
      const mine = {};
      for (const [k, vs] of Object.entries(cer.votes || {})) if (vs[account.id]) mine[k] = vs[account.id];
      return {
        ...base, voting: true, lastResults, totalVoters: new Set(Object.values(cer.votes || {}).flatMap((v) => Object.keys(v))).size,
        awards: cer.awards.map((a) => ({ key: a.key, name: a.name, how: a.how, prize: a.prize, voteWeight: Math.round((a.vote == null ? 0.25 : a.vote) * 100), myVote: mine[a.key] || null,
          nominees: a.nominees.slice().sort((x, y) => x.name.localeCompare(y.name)).map((n) => ({ id: C.idOf(n), name: n.name, club: n.club, pos: n.pos, stat: n.stat, mine: !!(myClub && n.clubId === myClub.id) })) })),
      };
    }
    // live
    if (!inv) return { ...base, lastResults };
    const sc = C.script(cer.awards);
    const sec = (t - Date.parse(cer.startAt)) / 1000;
    return {
      ...base, script: sc, T: C.T, chat: (cer.chat || []).slice(-60),
      awards: cer.awards.map((a, i) => {
        const order = a.nominees.map((n, k) => ({ ...n, k })).sort((x, y) => x.name.localeCompare(y.name));
        const open = sec >= sc.parts[i].winner - 1;   // a second early, so the reveal lands on time
        return { key: a.key, name: a.name, how: a.how, prize: a.prize, votes: open ? a.votes || 0 : null, nominees: order.map(({ k, votes, pct, score, ...n }) => ({ ...n, ...(open ? { pct: pct || 0 } : {}) })), winner: open ? order.findIndex((n) => n.k === 0) : null };
      }),
    };
  }

  /** One vote per award per manager, changeable until the night starts. Not for your own player or yourself. */
  const vote = async (account, { award, id } = {}) => db.store.transaction((tx) => {
    const cer = tx.find('ceremonies', (x) => x.status === 'voting')[0];
    if (!cer) fail('Voting is closed. It opens on the 20th of each month.');
    const a = cer.awards.find((x) => x.key === award);
    if (!a) fail('No such award.');
    const n = a.nominees.find((x) => C.idOf(x) === id);
    if (!n) fail('Pick one of the nominees.');
    const club = tx.findOne('clubs', (c) => c.accountId === account.id);
    if (club && n.clubId === club.id) fail(isMgrAward(n) ? 'You can\'t vote for yourself.' : 'You can\'t vote for your own player.');
    const votes = { ...(cer.votes || {}) };
    votes[award] = { ...(votes[award] || {}), [account.id]: id };
    tx.update('ceremonies', cer.id, { votes });
    return { ok: true, award, id, name: n.name };
  });

  /** The guest chat beside the live night: invited managers only, short messages, gone when the night ends. */
  const lastChat = new Map();
  const chat = async (account, { text } = {}) => {
    const msg = String(text || '').replace(/\s+/g, ' ').trim().slice(0, C.CEREMONY.CHAT_LEN);
    if (!msg) fail('Write something first.');
    const t = now();
    if (t - (lastChat.get(account.id) || 0) < 2000) fail('Slow down a little.');
    const res = await db.store.transaction((tx) => {
      const cer = tx.find('ceremonies', (x) => x.status === 'live')[0];
      if (!cer) fail('The chat opens when the night starts.');
      if (!cer.invited.some((i) => i.accountId === account.id)) fail('The chat is for guests of the night.');
      const club = tx.findOne('clubs', (c) => c.accountId === account.id);
      const m = { id: newId(), at: iso(t), name: club ? club.name : 'Owner', clubId: club ? club.id : null, text: msg };
      tx.update('ceremonies', cer.id, { chat: [...(cer.chat || []), m].slice(-C.CEREMONY.CHAT_MAX) });
      return { m, to: cer.invited.map((i) => i.accountId) };
    });
    lastChat.set(account.id, t);
    for (const a of res.to) live.toAccount(a, { t: 'ceremony.chat', m: res.m });
    return { ok: true, m: res.m };
  };

  return { planTx, plan: (month) => db.store.transaction((tx) => planTx(tx, month)), tick, view, vote, chat, stop: () => clearInterval(timer) };
}

module.exports = { createCeremonyService };
