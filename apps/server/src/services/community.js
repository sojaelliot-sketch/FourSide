// Community (group 7): News (posts, polls, hypes, replies, the wire, live events, today in numbers),
// Lounge chat rooms with the chat bot, managers and profile cards, leaderboards, groups (bank,
// battles, Group League, Group Cup, Derby Day), sending coins and gifting players to friends,
// and invite codes. Rules: game-core rules/community.js.
//
// Moderation: no human moderators. Everything a player writes goes through the chat bot first:
// mild swearing is starred out, worse is blocked and the player is warned, muted or suspended on
// the same ladder as reports. Reports on posts, replies and messages are judged on the server's
// own copy, and the referee bot hides what breaks the rules.
const { GameError } = require('@volta/db');
const { addCoinsTx } = require('@volta/db/src/coins');
const { newId } = require('@volta/db/src/ids');
const core = require('@volta/game-core');
const { community: K, competitions: CK, moderation: MOD, market: MK, online: OL, plans, players: P, time } = core;

const fail = (reason, code = 'not_allowed', status = code === 'not_found' ? 404 : 400) => { throw new GameError(code, reason, status); };
const must = (r) => { if (!r.ok) fail(r.reason); return r; };
const DAY = 86400_000, HOUR = 3600_000, MIN = 60_000;
const iso = (t) => new Date(t).toISOString();

function seeded(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function createCommunityService({ db, live, club: CS, match: MS, comps, market, roster, rng = Math.random, now = () => Date.now(), log = console, tickMs = 10_000 }) {
  const act = (account, key, fn) => CS.act(account, key, fn);
  const note = (tx, clubId, n) => { const c = clubId && tx.get('clubs', clubId); if (c && c.accountId) db.notifications.addTx(tx, c.accountId, n); };
  const today = () => time.lagosDay(now());
  const clubName = (tx, id) => (tx.get('clubs', id) || {}).name || 'A club';
  const earned = (c) => Math.max(0, c.coins - (c.boughtUnspent || 0));

  // ─── the chat bot: every word a player writes passes here first ───
  const said = new Map();   // accountId -> [{ at, text }] (last minute, for flood and repeat checks)
  async function screen(account, raw, { max, min = 1, where }) {
    if (db.moderation.isMuted(account, now())) fail(`You can't post or chat until ${new Date(account.mutedUntil).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' })}.`, 'muted', 403);
    const mine = (said.get(account.id) || []).filter((x) => now() - x.at < MIN);
    if (where === 'chat') {
      if (mine.length && now() - mine[mine.length - 1].at < K.CHAT.GAP_MS) fail('Slow down a little.', 'slow_down', 429);
      if (mine.length >= K.CHAT.PER_MINUTE) fail('You\'re sending a lot. Wait a minute.', 'slow_down', 429);
    }
    const r = K.checkSay(raw, { max, min, recent: mine.map((x) => x.text) });
    if (!r.ok) {
      if (r.level >= 2) {
        const acc = db.store.get('accounts', account.id);
        const step = MOD.ladder(acc ? acc.warnings || 0 : 0, r.level);
        try { await db.moderation.act({ actor: 'bot:chat', kind: step.kind, accountId: account.id, reason: `Chat bot: ${r.categories.join(', ')} in ${where}`, minutes: step.minutes }); } catch (e) { log.error('[chat bot]', e.message); }
        if (r.level >= 3) await db.moderation.flag({ actor: 'bot:chat', kind: 'report', accountId: account.id, summary: `Blocked a severe message in ${where} (${r.categories.join(', ')})`, data: { where } }).catch(() => {});
      }
      fail(r.reason, r.spam ? 'spam' : 'blocked');
    }
    mine.push({ at: now(), text: r.text });
    said.set(account.id, mine.slice(-10));
    return r.text;
  }

  // ─── live events ───
  const EV = { golden_hour: K.EVENTS.GOLDEN_HOUR, flash_sale: K.EVENTS.FLASH_SALE, quiz: K.EVENTS.QUIZ, mystery_drop: K.EVENTS.MYSTERY_DROP };
  function ensureEventsTx(tx, t = now()) {
    const d = time.lagosDay(t);
    if (tx.get('events', `${d}:quiz`)) return;
    for (const e of K.dayEvents(d, seeded('events:' + d))) {
      const startsAt = time.lagosAt(t, e.startHour);
      tx.insert('events', `${d}:${e.kind}`, { kind: e.kind, day: d, startsAt: iso(startsAt), endsAt: iso(startsAt + e.minutes * MIN), announced: false, claims: 0, winnerClubId: null });
    }
  }
  const activeTx = (tx, kind, t = now()) => { const e = tx.get('events', `${time.lagosDay(t)}:${kind}`); return e && Date.parse(e.startsAt) <= t && t < Date.parse(e.endsAt) ? e : null; };
  MS.setRewardBoost && MS.setRewardBoost((tx) => (activeTx(tx, 'golden_hour') ? K.EVENTS.GOLDEN_HOUR.boost : 1));
  market && market.setHouseCut && market.setHouseCut((tx) => (activeTx(tx, 'flash_sale') ? K.EVENTS.FLASH_SALE.cutPct : 0));

  function eventsView(tx, club) {
    const t = now();
    return tx.find('events', (e) => e.day === time.lagosDay(t)).sort((a, b) => a.startsAt.localeCompare(b.startsAt)).map((e) => {
      const on = Date.parse(e.startsAt) <= t && t < Date.parse(e.endsAt);
      const mine = club ? tx.get('eventClaims', `${e.id}:${club.id}`) : null;
      const v = { id: e.id, kind: e.kind, name: EV[e.kind].name, about: EV[e.kind].about, startsAt: e.startsAt, endsAt: e.endsAt, state: on ? 'on' : t < Date.parse(e.startsAt) ? 'later' : 'over' };
      if (e.kind === 'mystery_drop') Object.assign(v, { left: Math.max(0, K.EVENTS.MYSTERY_DROP.claims - e.claims), claimed: mine ? mine.reward : null });
      if (e.kind === 'quiz') {
        const q = K.quizFor(e.day);
        Object.assign(v, { winner: e.winnerClubId ? clubName(tx, e.winnerClubId) : null, answered: !!mine, ...(on || v.state === 'over' ? { question: q.q, options: q.options } : {}), ...(v.state === 'over' ? { answer: q.answer } : {}) });
      }
      return v;
    });
  }

  const claimDrop = (account, _b, key) => act(account, key, (tx, club) => {
    const e = activeTx(tx, 'mystery_drop');
    if (!e) fail('There\'s no Mystery Drop right now.');
    if (e.claims >= K.EVENTS.MYSTERY_DROP.claims) fail('All the drops have been claimed. Next time!');
    if (tx.get('eventClaims', `${e.id}:${club.id}`)) fail('You\'ve claimed this one.');
    const reward = K.dropReward(rng);
    tx.insert('eventClaims', `${e.id}:${club.id}`, { eventId: e.id, clubId: club.id, reward });
    tx.update('events', e.id, { claims: e.claims + 1 });
    addCoinsTx(tx, club.id, reward, 'event:mystery_drop', { refType: 'event', refId: e.id });
    return { reward, coins: tx.get('clubs', club.id).coins };
  });

  const answerQuiz = (account, { option } = {}, key) => act(account, key, (tx, club) => {
    const e = activeTx(tx, 'quiz');
    if (!e) fail('The quiz isn\'t on right now. It starts at 9 PM.');
    if (tx.get('eventClaims', `${e.id}:${club.id}`)) fail('You\'ve answered already.');
    const q = K.quizFor(e.day);
    const right = Number(option) === q.answer;
    tx.insert('eventClaims', `${e.id}:${club.id}`, { eventId: e.id, clubId: club.id, option: Number(option), right });
    if (right && !e.winnerClubId) {
      tx.update('events', e.id, { winnerClubId: club.id });
      addCoinsTx(tx, club.id, K.EVENTS.QUIZ.prize, 'event:quiz', { refType: 'event', refId: e.id });
      return { right: true, won: K.EVENTS.QUIZ.prize, coins: tx.get('clubs', club.id).coins, $announce: `${club.name} won tonight's quiz.` };
    }
    return { right, won: 0, note: right ? 'Right! Someone got there first this time.' : 'Not this time.' };
  }).then((r) => { if (r.$announce) { live.broadcast({ t: 'announce', text: r.$announce }); delete r.$announce; } return r; });

  // ─── News ───
  const hidden = (x) => x.hidden;
  function postView(tx, p, club) {
    const c = tx.get('clubs', p.clubId);
    const counts = p.poll ? p.poll.map((_, i) => Object.values(p.votes || {}).filter((v) => v === i).length) : null;
    const total = counts ? counts.reduce((s, n) => s + n, 0) : 0;
    return {
      id: p.id, text: p.text, at: p.createdAt, club: c ? c.name : 'Former club', clubId: p.clubId, voltaId: c ? OL.voltaId(c) : null,
      hypes: p.hypes.length, hyped: !!club && p.hypes.includes(club.id), front: p.hypes.length >= K.NEWS.FRONT_PAGE_HYPES, mine: !!club && p.clubId === club.id,
      replies: tx.find('replies', (r) => r.postId === p.id && !r.hidden).length,
      poll: p.poll ? { options: p.poll.map((o, i) => ({ text: o, votes: counts[i], pct: total ? Math.round(counts[i] / total * 100) : 0 })), total, myVote: club && p.votes && club.id in p.votes ? p.votes[club.id] : null } : null,
    };
  }

  let numbers = { at: 0, v: null };
  function todayNumbers(tx) {
    if (numbers.v && now() - numbers.at < MIN) return numbers.v;
    const d = today(), dayStart = time.lagosAt(now(), 0);
    const ms = tx.find('matches', (m) => m.status === 'done' && m.day === d && m.kind !== 'shootout');
    let packs = 0, won = 0;
    for (const l of tx.find('coinLedger', (x) => Date.parse(x.createdAt) >= dayStart)) {
      if (l.reason === 'market:pack' || l.reason === 'pack') packs++;
      if (l.delta > 0 && /^(match_reward|event:|news:|comps:|cup:|tourn|group:)/.test(l.reason)) won += l.delta;
    }
    numbers = { at: now(), v: [
      { k: 'Matches played', v: ms.length },
      { k: 'Goals', v: ms.reduce((s, m) => s + (m.score ? m.score[0] + m.score[1] : 0), 0) },
      { k: 'Packs opened', v: packs },
      { k: 'MW won', v: won },
    ] };
    return numbers.v;
  }

  function wireTx(tx) {
    const since = now() - 2 * DAY;
    const out = [];
    for (const s of tx.find('sales', (x) => Date.parse(x.createdAt) >= since && x.toClubId)) {
      const to = clubName(tx, s.toClubId);
      if (s.via === 'pack' && ['Epic', 'Legendary'].includes(s.rarity)) out.push({ at: s.createdAt, k: 'Pull', x: `${to} pulled ${s.rarity} ${s.name} (${s.ovr}) from a pack.`, w: s.rarity === 'Legendary' ? 9 : 6 });
      else if (['listing', 'auction', 'offer'].includes(s.via) && s.price >= 500) out.push({ at: s.createdAt, k: 'Transfer', x: `${s.name} joins ${to}${s.fromClubId ? ` from ${clubName(tx, s.fromClubId)}` : ''} for ${s.price.toLocaleString('en')} MW.`, w: 5 + Math.min(4, s.price / 2000) });
      else if (s.via === 'gift') out.push({ at: s.createdAt, k: 'Gift', x: `${s.fromClubId ? clubName(tx, s.fromClubId) : 'A club'} gave ${s.name} to ${to}.`, w: 3 });
    }
    for (const t of tx.find('trophies', (x) => Date.parse(x.createdAt) >= since)) out.push({ at: t.createdAt, k: 'Trophy', x: `${clubName(tx, t.clubId)} won the ${t.name}.`, w: 8 });
    for (const b of tx.find('battles', (x) => x.status === 'done' && Date.parse(x.doneAt || x.createdAt) >= since && x.winnerGroupId)) {
      const [w, l] = b.winnerGroupId === b.fromGroupId ? [b.fromGroupId, b.toGroupId] : [b.toGroupId, b.fromGroupId];
      out.push({ at: b.doneAt, k: b.kind === 'derby' ? 'Derby' : 'Battle', x: `${(tx.get('groups', w) || {}).name} beat ${(tx.get('groups', l) || {}).name} ${b.result.join('–')}${b.stake ? ` and took ${(b.stake * 2).toLocaleString('en')} MW` : ''}.`, w: 6 });
    }
    for (const e of tx.find('events', (x) => x.kind === 'quiz' && x.winnerClubId && Date.parse(x.startsAt) >= since)) out.push({ at: e.startsAt, k: 'Quiz', x: `${clubName(tx, e.winnerClubId)} won the ${e.day.slice(5)} quiz.`, w: 2 });
    return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20).map(({ at, k, x }) => ({ at, k, x }));
  }

  const news = (account, { tab = 'top' } = {}) => act(account, null, (tx, club) => {
    ensureEventsTx(tx);
    const since = now() - K.NEWS.KEEP_DAYS * DAY;
    let list = tx.find('posts', (p) => !hidden(p) && Date.parse(p.createdAt) >= since);
    if (tab === 'mine') list = list.filter((p) => p.clubId === club.id);
    if (tab === 'top') list = list.filter((p) => Date.parse(p.createdAt) >= now() - 2 * DAY).sort((a, b) => b.hypes.length - a.hypes.length || b.createdAt.localeCompare(a.createdAt));
    else list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const lead = tx.find('posts', (p) => !hidden(p) && p.hypes.length >= K.NEWS.FRONT_PAGE_HYPES && Date.parse(p.createdAt) >= now() - DAY).sort((a, b) => b.hypes.length - a.hypes.length)[0];
    return {
      tab, front: lead ? postView(tx, lead, club) : null, posts: list.slice(0, 40).map((p) => postView(tx, p, club)),
      wire: wireTx(tx), events: eventsView(tx, club), today: todayNumbers(tx),
      rules: { frontPageHypes: K.NEWS.FRONT_PAGE_HYPES, frontPagePay: K.NEWS.FRONT_PAGE_PAY, max: K.NEWS.POST_MAX },
    };
  });

  async function post(account, { text, poll } = {}, key) {
    const clean = await screen(account, text, { max: K.NEWS.POST_MAX, min: K.NEWS.POST_MIN, where: 'news' });
    let options = null;
    if (Array.isArray(poll) && poll.some((o) => String(o || '').trim())) {
      options = poll.map((o) => String(o || '').trim()).filter(Boolean);
      if (options.length < K.NEWS.POLL_MIN || options.length > K.NEWS.POLL_MAX) fail(`A poll needs ${K.NEWS.POLL_MIN} to ${K.NEWS.POLL_MAX} options.`);
      for (const o of options) { if (o.length > K.NEWS.OPTION_MAX) fail(`Keep each option under ${K.NEWS.OPTION_MAX} characters.`); if (MOD.checkText(o).level) fail('One of the poll options isn\'t allowed.'); }
    }
    return act(account, key, (tx, club) => {
      const d = today();
      if (tx.find('posts', (p) => p.clubId === club.id && time.lagosDay(Date.parse(p.createdAt)) === d).length >= K.NEWS.POSTS_PER_DAY) fail(`You can post ${K.NEWS.POSTS_PER_DAY} times a day.`);
      const p = tx.insert('posts', newId(), { clubId: club.id, accountId: account.id, text: clean, poll: options, votes: {}, hypes: [], hidden: false, paidFront: false });
      return { post: postView(tx, p, club) };
    });
  }

  const hype = (account, { postId } = {}) => act(account, null, (tx, club) => {
    const p = tx.get('posts', String(postId || ''));
    if (!p || p.hidden) fail('That post is gone.', 'not_found');
    if (p.clubId === club.id) fail('You can\'t hype your own post.');
    if (p.hypes.includes(club.id)) return { hypes: p.hypes.length, hyped: true };
    const hypes = [...p.hypes, club.id];
    tx.update('posts', p.id, { hypes });
    if (hypes.length >= K.NEWS.FRONT_PAGE_HYPES && !p.paidFront) {
      tx.update('posts', p.id, { paidFront: true });
      if (tx.get('clubs', p.clubId)) {
        addCoinsTx(tx, p.clubId, K.NEWS.FRONT_PAGE_PAY, 'news:front_page', { refType: 'post', refId: p.id });
        note(tx, p.clubId, { kind: 'reward', title: 'Your post made the front page', body: `${K.NEWS.FRONT_PAGE_HYPES} managers hyped it. +${K.NEWS.FRONT_PAGE_PAY} MW.`, link: '/news' });
      }
    }
    return { hypes: hypes.length, hyped: true };
  });

  const vote = (account, { postId, option } = {}) => act(account, null, (tx, club) => {
    const p = tx.get('posts', String(postId || ''));
    if (!p || p.hidden || !p.poll) fail('That poll is gone.', 'not_found');
    const i = Number(option);
    if (!Number.isInteger(i) || i < 0 || i >= p.poll.length) fail('Pick an option.');
    if (p.votes && club.id in p.votes) fail('You\'ve voted on this one.');
    tx.update('posts', p.id, { votes: { ...(p.votes || {}), [club.id]: i } });
    return postView(tx, tx.get('posts', p.id), club).poll;
  });

  const replies = (account, { postId } = {}) => act(account, null, (tx, club) => {
    const p = tx.get('posts', String(postId || ''));
    if (!p || p.hidden) fail('That post is gone.', 'not_found');
    return { post: postView(tx, p, club), replies: tx.find('replies', (r) => r.postId === p.id && !r.hidden).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((r) => ({ id: r.id, text: r.text, at: r.createdAt, club: clubName(tx, r.clubId), clubId: r.clubId, mine: r.clubId === club.id })) };
  });

  async function reply(account, { postId, text } = {}, key) {
    const clean = await screen(account, text, { max: K.NEWS.REPLY_MAX, where: 'news replies' });
    return act(account, key, (tx, club) => {
      const p = tx.get('posts', String(postId || ''));
      if (!p || p.hidden) fail('That post is gone.', 'not_found');
      const d = today();
      if (tx.find('replies', (r) => r.clubId === club.id && time.lagosDay(Date.parse(r.createdAt)) === d).length >= K.NEWS.REPLIES_PER_DAY) fail('That\'s a lot of replies today. Come back tomorrow.');
      const r = tx.insert('replies', newId(), { postId: p.id, clubId: club.id, accountId: account.id, text: clean, hidden: false });
      if (p.clubId !== club.id) note(tx, p.clubId, { kind: 'news', title: `${club.name} replied to your post`, body: clean.slice(0, 140), link: '/news' });
      return { id: r.id, text: r.text, at: r.createdAt, club: club.name, clubId: club.id, mine: true };
    });
  }

  const removePost = (account, { postId, replyId } = {}) => act(account, null, (tx, club) => {
    const [col, id] = replyId ? ['replies', replyId] : ['posts', postId];
    const x = tx.get(col, String(id || ''));
    if (!x || x.clubId !== club.id) fail('You can only delete your own posts.', 'not_found');
    tx.update(col, x.id, { hidden: true, hiddenBy: 'writer' });
    return { removed: true };
  });

  // ─── Lounge chat ───
  const seen = new Map();   // room -> Map(accountId -> last time they had it open)
  const inRoom = (room) => { const m = seen.get(room); if (!m) return 0; let n = 0; for (const [id, t] of m) { if (now() - t < 5 * MIN && live.isOnline(id)) n++; else if (now() - t >= 5 * MIN) m.delete(id); } return n; };
  const touch = (room, accountId) => { if (!seen.has(room)) seen.set(room, new Map()); seen.get(room).set(accountId, now()); };
  function roomAccess(tx, club, room) {
    if (K.CHAT.ROOMS.some((r) => r.id === room)) return { name: K.CHAT.ROOMS.find((r) => r.id === room).name, members: null };
    const m = /^group:(.+)$/.exec(room);
    const g = m && tx.get('groups', m[1]);
    if (!g || g.status !== 'active' || !g.members.some((x) => x.clubId === club.id)) fail('You can\'t see that room.', 'not_found');
    return { name: `${g.name} [${g.tag}]`, members: g.members.map((x) => x.clubId) };
  }
  const msgView = (tx, x, club) => ({ id: x.id, text: x.hidden ? null : x.text, removed: !!x.hidden, at: x.createdAt, club: clubName(tx, x.clubId), clubId: x.clubId, mine: x.clubId === club.id });

  const rooms = (account) => act(account, null, (tx, club) => ({
    rooms: [
      ...K.CHAT.ROOMS.map((r) => ({ id: r.id, name: r.name, here: inRoom(r.id) })),
      ...tx.find('groups', (g) => g.status === 'active' && g.members.some((x) => x.clubId === club.id)).map((g) => ({ id: `group:${g.id}`, name: `${g.name} [${g.tag}]`, here: inRoom(`group:${g.id}`), group: true })),
    ],
  }));

  const chatRead = (account, { room = 'general', before } = {}) => act(account, null, (tx, club) => {
    const r = roomAccess(tx, club, room);
    touch(room, account.id);
    let list = tx.find('chat', (x) => x.room === room).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    if (before) list = list.filter((x) => x.createdAt < before);
    const here = [...(seen.get(room) || new Map()).keys()].filter((id) => live.isOnline(id)).slice(0, 30)
      .map((id) => tx.findOne('clubs', (c) => c.accountId === id)).filter(Boolean).map((c) => ({ clubId: c.id, club: c.name, rank: c.rank }));
    return { room, name: r.name, here: here.length, people: here, messages: list.slice(-K.CHAT.SHOW).map((x) => msgView(tx, x, club)) };
  });

  async function chatSend(account, { room = 'general', text } = {}) {
    const clean = await screen(account, text, { max: K.CHAT.MAX, where: 'chat' });
    let push = null;
    const out = await act(account, null, (tx, club) => {
      const r = roomAccess(tx, club, room);
      touch(room, account.id);
      const x = tx.insert('chat', newId(), { room, clubId: club.id, accountId: account.id, text: clean, hidden: false });
      const all = tx.find('chat', (m) => m.room === room);
      if (all.length > K.CHAT.KEEP) for (const old of all.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(0, all.length - K.CHAT.KEEP)) tx.remove('chat', old.id);
      push = { members: r.members && r.members.map((id) => (tx.get('clubs', id) || {}).accountId).filter(Boolean), msg: { ...msgView(tx, x, club), mine: false } };
      return { message: msgView(tx, x, club) };
    });
    const ev = { t: 'chat', room, message: push.msg };
    if (push.members) for (const id of push.members) { if (id !== account.id) live.toAccount(id, ev); } else live.broadcast(ev);
    return out;
  }

  // ─── managers, profile cards, leaderboards ───
  function statusOf(tx, c) {
    if (!c.accountId) return 'AI';
    if (MS.liveMatchOf && MS.liveMatchOf(tx, c.id)) return 'In a match';
    return live.isOnline(c.accountId) ? 'Online' : 'Offline';
  }
  const groupOf = (tx, clubId) => tx.findOne('groups', (g) => g.status === 'active' && g.members.some((m) => m.clubId === clubId));
  /** Manager and team levels (phase 9): shown on profiles and manager cards. */
  function levelsTx(tx, c) {
    const L = core.levels, trophies = tx.find('trophies', (x) => x.clubId === c.id);
    return { manager: L.levelOf(L.managerXp(c, Object.keys(c.achievements || {}).length), 'manager'), team: L.levelOf(L.teamXp(c, trophies), 'team') };
  }
  function managerCard(tx, c) {
    const g = groupOf(tx, c.id);
    return { clubId: c.id, club: c.name, voltaId: OL.voltaId(c), rank: c.rank, rating: c.mmr, status: statusOf(tx, c), tier: (c.league && c.league.tier) || 4, group: g ? { id: g.id, tag: g.tag, name: g.name } : null, badge: c.badge || null, levels: levelsTx(tx, c) };
  }

  const managers = (account, { q = '', filter = 'all' } = {}) => act(account, null, (tx, club) => {
    const low = String(q).trim().toLowerCase();
    let list = tx.find('clubs', (c) => c.accountId && c.id !== club.id);
    if (low) list = list.filter((c) => c.name.toLowerCase().includes(low) || OL.voltaId(c).toLowerCase() === low.replace(/^#?/, '#'));
    const cards = list.map((c) => managerCard(tx, c));
    const order = { 'In a match': 0, Online: 1, Offline: 2 };
    const out = (filter === 'online' ? cards.filter((x) => x.status !== 'Offline') : cards).sort((a, b) => order[a.status] - order[b.status] || b.rating - a.rating);
    return { managers: out.slice(0, 50), online: cards.filter((x) => x.status !== 'Offline').length };
  });

  const profile = (account, { clubId } = {}) => act(account, null, (tx, me) => {
    const c = tx.get('clubs', String(clubId || ''));
    if (!c || !c.accountId) fail('No such manager.', 'not_found');
    const ms = tx.find('matches', (m) => m.status === 'done' && (m.clubId === c.id || m.awayClubId === c.id) && m.kind !== 'shootout').sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    const side = (m, id) => (m.awayClubId === id ? 1 : 0);
    const h2h = ms.filter((m) => (m.clubId === me.id || m.awayClubId === me.id)).reduce((o, m) => { const s = side(m, me.id), a = m.score[s], b = m.score[1 - s]; o[a > b ? 'won' : a < b ? 'lost' : 'drawn']++; return o; }, { won: 0, drawn: 0, lost: 0 });
    const f = tx.findOne('friends', (x) => (x.from === me.id && x.to === c.id) || (x.from === c.id && x.to === me.id));
    return {
      ...managerCard(tx, c), you: c.id === me.id,
      record: { wins: c.wins, draws: c.draws, losses: c.losses }, goals: c.goalsFor || 0, goalsAgainst: c.goalsAgainst || 0, since: c.createdAt,
      friend: !f ? 'none' : f.status === 'accepted' ? 'friends' : f.from === me.id ? 'requested' : 'asked_you',
      headToHead: c.id === me.id ? null : h2h,
      history: ms.slice(0, 10).map((m) => { const s = side(m, c.id); return { id: m.id, at: m.endedAt, opponent: s ? m.home : m.away, score: [m.score[s], m.score[1 - s]], kind: m.kind, final: m.broadcast ? m.broadcast.title : null, replay: !!tx.findOne('replays', (r) => r.matchId === m.id && r.log) }; }),
      squad: tx.find('players', (p) => p.clubId === c.id && !p.academy).map((p) => ({ id: p.id, name: p.name, pos: p.pos, ovr: P.ovr(p), rarity: p.rarity, value: P.value(p), goals: p.goals || 0, captain: !!p.captain, stats: p.stats || null })).sort((a, b) => b.ovr - a.ovr),
      trophies: tx.find('trophies', (x) => x.clubId === c.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((x) => ({ name: x.name, kind: x.kind, at: x.createdAt })),
    };
  });

  let boardCache = new Map();
  const board = (account, { kind = 'managers', by } = {}) => act(account, null, (tx, club) => {
    const keys = K.BOARDS[kind];
    if (!keys) fail('Pick managers or players.');
    by = keys[by] ? by : Object.keys(keys)[0];
    const ck = `${kind}:${by}`;
    let rows = boardCache.get(ck);
    if (!rows || now() - rows.at > 30_000) {
      let list;
      if (kind === 'managers') {
        list = tx.find('clubs', (c) => c.accountId).map((c) => { const vals = Object.fromEntries(Object.entries(keys).map(([k, f]) => [k, c[f] || 0])); return { clubId: c.id, club: c.name, rank: c.rank, status: statusOf(tx, c), badge: c.badge || null, tier: (c.league && c.league.tier) || 4, vals, v: vals[by] }; });
      } else {
        const real = new Set(tx.find('clubs', (c) => c.accountId).map((c) => c.id));
        list = tx.find('players', (p) => p.clubId && real.has(p.clubId) && !p.academy).map((p) => ({ playerId: p.id, name: p.name, pos: p.pos, rarity: p.rarity, clubId: p.clubId, club: clubName(tx, p.clubId), vals: { ovr: P.ovr(p), goals: p.goals || 0, motm: p.motms || 0, value: P.value(p) } })).map((r) => ({ ...r, v: r.vals[by] }));
      }
      list.sort((a, b) => b.v - a.v || String(a.club).localeCompare(String(b.club)));
      rows = { at: now(), list };
      boardCache.set(ck, rows);
    }
    const mineAt = rows.list.findIndex((r) => r.clubId === club.id);
    return { kind, by, sorts: Object.keys(keys), rows: rows.list.slice(0, K.BOARDS.SIZE).map((r, i) => ({ pos: i + 1, ...r, you: r.clubId === club.id })), you: mineAt >= 0 ? { pos: mineAt + 1, ...rows.list[mineAt] } : null, total: rows.list.length };
  });

  // ─── groups ───
  const groupGet = (tx, id) => { const g = tx.get('groups', String(id || '')); if (!g || g.status !== 'active') fail('That group is gone.', 'not_found'); return g; };
  const memberOf = (g, clubId) => g.members.find((m) => m.clubId === clubId);
  const isOwner = (g, clubId) => g.ownerClubId === clubId;
  const myGroups = (tx, clubId) => tx.find('groups', (g) => g.status === 'active' && g.members.some((m) => m.clubId === clubId));
  const maxGroups = (club) => (plans.tierOf(club) >= plans.TIER.LEGEND ? 3 : 1);
  const bankLog = (g, x, v) => [{ x, v, at: iso(now()) }, ...(g.log || [])].slice(0, 30);
  const leagueKey = () => `league:${CK.seasonKey(now())}`;
  const cupKey = (t = now()) => `cup:${time.lagosMonth(t)}`;

  function groupView(tx, g, club) {
    const mem = memberOf(g, club.id);
    const lg = tx.get('groupComps', leagueKey());
    const row = lg && lg.entries.find((e) => e.groupId === g.id);
    return {
      id: g.id, name: g.name, tag: g.tag, about: g.about, color: g.color, emblem: g.emblem, open: g.open, level: K.groupLevel(g.xp), xp: g.xp,
      bank: g.bank, owner: clubName(tx, g.ownerClubId), ownerClubId: g.ownerClubId, role: !mem ? null : isOwner(g, club.id) ? 'Owner' : 'Member',
      rating: Math.round(g.members.reduce((s, m) => s + ((tx.get('clubs', m.clubId) || {}).mmr || 0), 0) / Math.max(1, g.members.length)),
      count: g.members.length, max: K.GROUPS.MAX_MEMBERS,
      members: mem ? g.members.map((m) => { const c = tx.get('clubs', m.clubId) || {}; return { clubId: m.clubId, club: c.name, rank: c.rank, rating: c.mmr, status: c.accountId ? statusOf(tx, c) : 'Offline', owner: isOwner(g, m.clubId), since: m.at }; }) : undefined,
      log: mem ? g.log || [] : undefined,
      invited: mem ? (g.invites || []).map((id) => ({ clubId: id, club: clubName(tx, id) })) : undefined,
      league: row ? { pts: row.pts, entered: true } : { entered: false },
      cup: (tx.get('groupComps', `cup:${nextMonth()}`) || { entries: [] }).entries.includes(g.id),
      battles: mem ? tx.find('battles', (b) => (b.fromGroupId === g.id || b.toGroupId === g.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 10).map((b) => battleView(tx, b, g.id, club)) : undefined,
    };
  }
  function nextMonth() { const [y, m] = time.lagosMonth(now()).split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; }

  function battleView(tx, b, groupId, club) {
    const us = b.fromGroupId === groupId ? 0 : 1;
    const other = tx.get('groups', us ? b.fromGroupId : b.toGroupId) || {};
    const fx = (b.fixtureIds || []).map((id) => tx.get('fixtures', id)).filter(Boolean);
    const res = b.result ? (us ? [b.result[1], b.result[0]] : b.result) : null;
    return {
      id: b.id, kind: b.kind, size: b.size, stake: b.stake, status: b.status, vs: other.name, vsTag: other.tag, asked: us === 0, result: res,
      won: b.status === 'done' ? (b.winnerGroupId ? b.winnerGroupId === groupId : null) : null,
      expiresAt: b.status === 'asked' ? b.expiresAt : null,
      games: fx.map((f) => comps.fixtureView(tx, f, club)),
    };
  }

  const groups = (account) => act(account, null, (tx, club) => {
    const mine = myGroups(tx, club.id);
    const ownedFree = plans.tierOf(club) >= plans.TIER.LEGEND && !club.freeGroupUsed;
    const cost = ownedFree ? 0 : K.GROUPS.COST[plans.tierOf(club)];
    const lg = tx.get('groupComps', leagueKey());
    return {
      mine: mine.map((g) => groupView(tx, g, club)),
      browse: tx.find('groups', (g) => g.status === 'active' && !memberOf(g, club.id)).sort((a, b) => b.xp - a.xp || b.members.length - a.members.length).slice(0, 30)
        .map((g) => ({ ...groupView(tx, g, club), invitedYou: (g.invites || []).includes(club.id), requested: (g.requests || []).includes(club.id) })),
      invites: tx.find('groups', (g) => g.status === 'active' && (g.invites || []).includes(club.id)).map((g) => ({ id: g.id, name: g.name, tag: g.tag })),
      create: { cost, canCreate: tx.find('groups', (g) => g.status === 'active' && g.ownerClubId === club.id).length < (plans.canUse(club, 'moreThanOneGroup', club.tried || []).ok ? 3 : 1), maxMembers: K.GROUPS.MAX_MEMBERS, emblems: K.GROUPS.EMBLEMS },
      league: lg ? { key: lg.key, table: lg.entries.slice().sort((a, b) => b.pts - a.pts).map((e, i) => ({ pos: i + 1, name: (tx.get('groups', e.groupId) || {}).name, tag: (tx.get('groups', e.groupId) || {}).tag, pts: e.pts })) } : { table: [] },
      comps: [
        { n: 'Group League', when: 'Weekly', about: 'Every member win scores a point for the group. Top 3 groups get paid on Sunday.', prize: K.GROUPS.LEAGUE_PRIZES },
        { n: 'Group Cup', when: 'Monthly', about: 'Knockout battles between groups, 4 v 4. Draw on the 1st of the month.', prize: [K.GROUPS.CUP_PRIZE] },
        { n: 'Derby Day', when: 'Saturdays', about: 'Your group against its rival group. Winning group gets a bonus.', prize: [K.GROUPS.DERBY_PRIZE] },
      ],
    };
  });

  const groupCreate = (account, body = {}, key) => act(account, key, (tx, club) => {
    const { spec } = must(K.checkGroupSpec(body));
    if (tx.findOne('groups', (g) => g.status === 'active' && g.name.toLowerCase() === spec.name.toLowerCase())) fail('That group name is taken.', 'name_taken');
    if (tx.findOne('groups', (g) => g.status === 'active' && g.tag === spec.tag)) fail('That tag is taken.', 'tag_taken');
    const owned = tx.find('groups', (g) => g.status === 'active' && g.ownerClubId === club.id).length;
    if (owned >= 1 && !plans.canUse(club, 'moreThanOneGroup', club.tried || []).ok) fail('Owning more than one group needs Legend.', 'needs_plan');
    if (myGroups(tx, club.id).length >= maxGroups(club)) fail(maxGroups(club) > 1 ? 'You\'re in 3 groups already.' : 'You\'re in a group already. Leave it first.');
    const free = plans.tierOf(club) >= plans.TIER.LEGEND && !club.freeGroupUsed;
    const cost = free ? 0 : K.GROUPS.COST[plans.tierOf(club)];
    if (cost) addCoinsTx(tx, club.id, -cost, 'group:create');
    if (free) tx.update('clubs', club.id, { freeGroupUsed: true });
    // a closed group's name/tag can be used again: closed groups give theirs up
    const g = tx.insert('groups', newId(), { ...spec, ownerClubId: club.id, members: [{ clubId: club.id, at: iso(now()) }], invites: [], requests: [], bank: 0, xp: 0, status: 'active', log: [] });
    return { group: groupView(tx, g, club), paid: cost };
  });

  const joinTx = (tx, g, club) => {
    if (g.members.length >= K.GROUPS.MAX_MEMBERS) fail('That group is full.');
    if (myGroups(tx, club.id).length >= maxGroups(club)) fail(maxGroups(club) > 1 ? 'You\'re in 3 groups already.' : 'You\'re in a group already. Leave it first.');
    tx.update('groups', g.id, { members: [...g.members, { clubId: club.id, at: iso(now()) }], invites: (g.invites || []).filter((x) => x !== club.id), requests: (g.requests || []).filter((x) => x !== club.id) });
    for (const m of g.members) note(tx, m.clubId, { kind: 'group', title: `${club.name} joined ${g.name}`, body: null, link: '/lounge?tab=groups' });
  };
  const groupJoin = (account, { groupId } = {}) => act(account, null, (tx, club) => {
    const g = groupGet(tx, groupId);
    if (memberOf(g, club.id)) fail('You\'re in this group.');
    if (!g.open && !(g.invites || []).includes(club.id)) {
      if ((g.requests || []).includes(club.id)) fail('You\'ve asked to join. The owner decides.');
      tx.update('groups', g.id, { requests: [...(g.requests || []), club.id].slice(-30) });
      note(tx, g.ownerClubId, { kind: 'group', title: `${club.name} wants to join ${g.name}`, body: 'Invite them from Members to let them in.', link: '/lounge?tab=groups' });
      return { requested: true };
    }
    joinTx(tx, g, club);
    return { joined: true, group: groupView(tx, tx.get('groups', g.id), club) };
  });

  const groupInvite = (account, { groupId, clubId } = {}) => act(account, null, (tx, club) => {
    const g = groupGet(tx, groupId);
    if (!memberOf(g, club.id)) fail('You\'re not in this group.');
    const them = tx.get('clubs', String(clubId || ''));
    if (!them || !them.accountId) fail('No such manager.', 'not_found');
    if (memberOf(g, them.id)) fail('They\'re in already.');
    const friends = tx.findOne('friends', (f) => f.status === 'accepted' && ((f.from === club.id && f.to === them.id) || (f.to === club.id && f.from === them.id)));
    if (!friends && !isOwner(g, club.id)) fail('Members can invite their friends. The owner can invite anyone.');
    if ((g.invites || []).includes(them.id)) return { invited: true };
    tx.update('groups', g.id, { invites: [...(g.invites || []), them.id].slice(-50) });
    note(tx, them.id, { kind: 'group', title: `Invite to ${g.name} [${g.tag}]`, body: `${club.name} invited you to their group.`, link: '/lounge?tab=groups' });
    return { invited: true };
  });

  const groupLeave = (account, { groupId } = {}) => act(account, null, (tx, club) => {
    const g = groupGet(tx, groupId);
    if (!memberOf(g, club.id)) fail('You\'re not in this group.');
    if (tx.findOne('battles', (b) => b.status === 'playing' && (b.fromGroupId === g.id || b.toGroupId === g.id) && (b.pairs || []).some((p) => p.includes(club.id)))) fail('Finish your battle game first.');
    const rest = g.members.filter((m) => m.clubId !== club.id);
    if (isOwner(g, club.id) && rest.length) fail('Hand the group to another member first (Make owner).');
    if (!rest.length) {
      // the last one out: the group closes and the bank goes to them
      if (g.bank) addCoinsTx(tx, club.id, g.bank, 'group:closed', { refType: 'group', refId: g.id });
      for (const b of tx.find('battles', (x) => x.status === 'asked' && (x.fromGroupId === g.id || x.toGroupId === g.id))) cancelBattleTx(tx, b, 'cancelled');
      tx.update('groups', g.id, { status: 'closed', members: [], bank: 0, name: `${g.name}~${g.id.slice(0, 6)}`, tag: `~${g.id.slice(0, 6)}` });
      return { left: true, closed: true };
    }
    tx.update('groups', g.id, { members: rest });
    return { left: true };
  });

  const groupKick = (account, { groupId, clubId } = {}) => act(account, null, (tx, club) => {
    const g = groupGet(tx, groupId);
    if (!isOwner(g, club.id)) fail('Only the owner can remove members.');
    if (clubId === club.id || !memberOf(g, clubId)) fail('Pick a member.');
    tx.update('groups', g.id, { members: g.members.filter((m) => m.clubId !== clubId) });
    note(tx, clubId, { kind: 'group', title: `You left ${g.name}`, body: 'The owner removed you from the group.' });
    return { removed: true };
  });

  const groupTransfer = (account, { groupId, clubId } = {}) => act(account, null, (tx, club) => {
    const g = groupGet(tx, groupId);
    if (!isOwner(g, club.id)) fail('Only the owner can hand the group over.');
    const to = memberOf(g, String(clubId || ''));
    if (!to || to.clubId === club.id) fail('Pick a member.');
    const them = tx.get('clubs', to.clubId);
    const theirsOwned = tx.find('groups', (x) => x.status === 'active' && x.ownerClubId === them.id).length;
    if (theirsOwned >= 1 && !plans.canUse(them, 'moreThanOneGroup', them.tried || []).ok) fail('They own a group already. Owning two needs Legend.');
    tx.update('groups', g.id, { ownerClubId: them.id });
    note(tx, them.id, { kind: 'group', title: `You own ${g.name} now`, body: `${club.name} handed you the group: the bank, battles and invites are yours.`, link: '/lounge?tab=groups' });
    return { owner: them.name };
  });

  const groupEdit = (account, body = {}) => act(account, null, (tx, club) => {
    const g = groupGet(tx, body.groupId);
    if (!isOwner(g, club.id)) fail('Only the owner can change the group.');
    const { spec } = must(K.checkGroupSpec({ name: g.name, tag: g.tag, about: body.about ?? g.about, color: body.color ?? g.color, emblem: body.emblem ?? g.emblem, open: body.open ?? g.open }));
    tx.update('groups', g.id, { about: spec.about, color: spec.color, emblem: spec.emblem, open: spec.open });
    return { group: groupView(tx, tx.get('groups', g.id), club) };
  });

  const groupDeposit = (account, { groupId, amount } = {}, key) => act(account, key, (tx, club) => {
    const g = groupGet(tx, groupId);
    if (!memberOf(g, club.id)) fail('You\'re not in this group.');
    const n = Math.floor(Number(amount));
    if (!Number.isInteger(n) || n < K.GROUPS.DEPOSIT_MIN || n > K.GROUPS.DEPOSIT_MAX) fail(`Put in ${K.GROUPS.DEPOSIT_MIN} to ${K.GROUPS.DEPOSIT_MAX.toLocaleString('en')} MW.`);
    const d = today();
    const done = tx.find('coinLedger', (x) => x.clubId === club.id && x.reason === 'group:deposit' && time.lagosDay(Date.parse(x.createdAt)) === d).reduce((s, x) => s - x.delta, 0);
    if (done + n > K.GROUPS.DEPOSITS_PER_DAY) fail(`You can put in up to ${K.GROUPS.DEPOSITS_PER_DAY.toLocaleString('en')} MW a day.`);
    if (n > earned(club)) fail('Group banks take earned Metaworks only, not bought ones.', 'not_enough_coins');
    addCoinsTx(tx, club.id, -n, 'group:deposit', { refType: 'group', refId: g.id });
    tx.update('groups', g.id, { bank: g.bank + n, log: bankLog(g, `${club.name} put in`, n) });
    return { bank: g.bank + n, coins: tx.get('clubs', club.id).coins };
  });

  const groupShare = (account, { groupId, amount } = {}, key) => act(account, key, (tx, club) => {
    const g = groupGet(tx, groupId);
    if (!isOwner(g, club.id)) fail('Only the owner can share out the bank.');
    // members who joined in the last 3 days don't get a share (stops join-and-cash-out)
    const who = g.members.filter((m) => now() - Date.parse(m.at) >= 3 * DAY || m.clubId === g.ownerClubId);
    const n = Math.floor(Number(amount));
    if (!Number.isInteger(n) || n < who.length * 10) fail('Share out at least 10 MW a member.');
    if (n > g.bank) fail('The bank doesn\'t have that much.');
    const each = Math.floor(n / who.length);
    for (const m of who) {
      addCoinsTx(tx, m.clubId, each, 'group:share', { refType: 'group', refId: g.id });
      if (m.clubId !== club.id) note(tx, m.clubId, { kind: 'group', title: `${g.name} shared out the bank`, body: `+${each.toLocaleString('en')} MW.` });
    }
    const spent = each * who.length;
    tx.update('groups', g.id, { bank: g.bank - spent, log: bankLog(g, `Shared out to ${who.length} members`, -spent) });
    return { each, members: who.length, bank: g.bank - spent, skipped: g.members.length - who.length };
  });

  // ─── group battles (challenge, cup, derby): one fixture per pair, run by the competitions clock ───
  function startBattleTx(tx, b) {
    const ga = tx.get('groups', b.fromGroupId), gb = tx.get('groups', b.toGroupId);
    const clubsOf = (g) => g.members.map((m) => tx.get('clubs', m.clubId)).filter((c) => c && c.accountId);
    const pairs = K.battlePairs(clubsOf(ga), clubsOf(gb), b.size);
    if (pairs.length < b.size) return cancelBattleTx(tx, b, 'cancelled', 'Not enough members to play.');
    const ids = [];
    const t = now();
    for (const [x, y] of pairs) {
      const id = newId();
      tx.insert('fixtures', id, { comp: 'battle', compId: b.id, round: 1, name: `${ga.tag} v ${gb.tag}`, sides: [{ clubId: x }, { clubId: y }], opensAt: iso(t), deadlineAt: iso(t + K.GROUPS.BATTLE_PLAY_HOURS * HOUR), status: 'open', score: null, ready: {} });
      ids.push(id);
      for (const c of [x, y]) note(tx, c, { kind: 'group', title: `Battle: ${ga.name} v ${gb.name}`, body: `You play ${clubName(tx, c === x ? y : x)}. Play it live, or it's simulated in ${K.GROUPS.BATTLE_PLAY_HOURS} hours.`, link: '/comps' });
    }
    tx.update('battles', b.id, { status: 'playing', pairs, fixtureIds: ids, startedAt: iso(t) });
  }
  function cancelBattleTx(tx, b, status, why = null) {
    if (b.stake) {
      for (const [gid, paid] of [[b.fromGroupId, b.paid && b.paid[0]], [b.toGroupId, b.paid && b.paid[1]]]) {
        const g = tx.get('groups', gid);
        if (g && paid) tx.update('groups', g.id, { bank: g.bank + b.stake, log: bankLog(g, `Battle stake back (${status})`, b.stake) });
      }
    }
    tx.update('battles', b.id, { status, why });
  }
  comps.onFixtureDoneTx((tx, f) => {
    if (f.comp !== 'battle') return;
    const b = tx.get('battles', f.compId);
    if (!b || b.status !== 'playing') return;
    const fx = b.fixtureIds.map((id) => tx.get('fixtures', id));
    if (fx.some((x) => !x || x.status !== 'done')) return;
    const res = [0, 0];
    for (const x of fx) res[x.winner]++;
    const winner = res[0] > res[1] ? b.fromGroupId : res[1] > res[0] ? b.toGroupId : null;
    tx.update('battles', b.id, { status: 'done', result: res, winnerGroupId: winner, doneAt: iso(now()) });
    const ga = tx.get('groups', b.fromGroupId), gb = tx.get('groups', b.toGroupId);
    if (b.kind === 'cup') { advanceGroupCupTx(tx, b); }
    if (winner) {
      const w = tx.get('groups', winner);
      const pot = b.stake * 2 + (b.kind === 'derby' ? K.GROUPS.DERBY_PRIZE : 0);
      tx.update('groups', w.id, { xp: w.xp + 1, ...(pot ? { bank: w.bank + pot, log: bankLog(w, `${b.kind === 'derby' ? 'Derby' : 'Battle'} won vs ${(w.id === ga.id ? gb : ga).name}`, pot) } : {}) });
      const l = w.id === ga.id ? gb : ga;
      if (b.stake) tx.update('groups', l.id, { log: bankLog(l, `Battle lost vs ${w.name}`, -b.stake) });
    } else if (b.stake) {
      for (const g of [ga, gb]) tx.update('groups', g.id, { bank: tx.get('groups', g.id).bank + b.stake, log: bankLog(tx.get('groups', g.id), 'Battle drawn: stake back', b.stake) });
    }
    for (const g of [ga, gb]) for (const m of g.members) note(tx, m.clubId, { kind: 'group', title: `${ga.name} ${res[0]}–${res[1]} ${gb.name}`, body: winner ? `${tx.get('groups', winner).name} won the ${b.kind === 'derby' ? 'derby' : 'battle'}.` : 'A draw. Stakes go back to both banks.', link: '/lounge?tab=groups' });
  });

  const battleChallenge = (account, { groupId, opponentGroupId, size, stake } = {}, key) => act(account, key, (tx, club) => {
    const g = groupGet(tx, groupId);
    if (!isOwner(g, club.id)) fail('Only the owner can send battle challenges.');
    const o = groupGet(tx, opponentGroupId);
    if (o.id === g.id) fail('Pick another group.');
    size = Number(size); stake = Number(stake);
    if (!K.GROUPS.BATTLE_SIZES.includes(size)) fail('Pick 3 v 3, 4 v 4 or 5 v 5.');
    if (!K.GROUPS.BATTLE_STAKES.includes(stake)) fail('Pick a stake.');
    if (g.members.length < size) fail(`You need ${size} members for ${size} v ${size}. Invite more in Members.`);
    if (o.members.length < size) fail(`${o.name} doesn't have ${size} members.`);
    if (stake > g.bank) fail('Your group bank doesn\'t have that much.');
    if (tx.findOne('battles', (b) => ['asked', 'playing'].includes(b.status) && [b.fromGroupId, b.toGroupId].sort().join() === [g.id, o.id].sort().join())) fail('You already have a battle with them.');
    tx.update('groups', g.id, { bank: g.bank - stake, log: bankLog(g, `Battle stake vs ${o.name}`, -stake) });
    const b = tx.insert('battles', newId(), { fromGroupId: g.id, toGroupId: o.id, size, stake, kind: 'challenge', status: 'asked', paid: [true, false], expiresAt: iso(now() + K.GROUPS.BATTLE_ANSWER_HOURS * HOUR) });
    note(tx, o.ownerClubId, { kind: 'group', title: `${g.name} challenged ${o.name}`, body: `${size} v ${size}, ${stake.toLocaleString('en')} MW from each bank. Answer within ${K.GROUPS.BATTLE_ANSWER_HOURS} hours.`, link: '/lounge?tab=groups' });
    return { battle: battleView(tx, b, g.id, club) };
  });

  const battleAnswer = (account, { battleId, accept } = {}, key) => act(account, key, (tx, club) => {
    const b = tx.get('battles', String(battleId || ''));
    if (!b || b.status !== 'asked') fail('That challenge has ended.', 'not_found');
    const o = groupGet(tx, b.toGroupId);
    const g = tx.get('groups', b.fromGroupId);
    if (o.ownerClubId === club.id && accept === false) { cancelBattleTx(tx, b, 'declined'); note(tx, g.ownerClubId, { kind: 'group', title: `${o.name} turned down your battle`, body: 'Your stake is back in the bank.' }); return { declined: true }; }
    if (g.ownerClubId === club.id && accept === false) { cancelBattleTx(tx, b, 'cancelled'); return { cancelled: true }; }
    if (o.ownerClubId !== club.id) fail('Only their owner can answer.');
    if (o.members.length < b.size) fail(`You need ${b.size} members.`);
    if (b.stake > o.bank) fail('Your group bank doesn\'t have enough for the stake.');
    tx.update('groups', o.id, { bank: o.bank - b.stake, log: bankLog(o, `Battle stake vs ${g.name}`, -b.stake) });
    tx.update('battles', b.id, { paid: [true, true] });
    startBattleTx(tx, tx.get('battles', b.id));
    return { battle: battleView(tx, tx.get('battles', b.id), o.id, club) };
  });

  // Group League: every member win while the group is entered scores a point.
  const leagueEnter = (account, { groupId } = {}) => act(account, null, (tx, club) => {
    const g = groupGet(tx, groupId);
    if (!isOwner(g, club.id)) fail('Only the owner can enter competitions.');
    const k = leagueKey();
    let lg = tx.get('groupComps', k) || tx.insert('groupComps', k, { kind: 'league', key: k, status: 'open', entries: [], ai: {} });
    if (lg.entries.some((e) => e.groupId === g.id)) fail('You\'re in this week\'s Group League.');
    tx.update('groupComps', k, { entries: [...lg.entries, { groupId: g.id, pts: 0 }] });
    return { entered: true };
  });
  const cupEnter = (account, { groupId } = {}) => act(account, null, (tx, club) => {
    const g = groupGet(tx, groupId);
    if (!isOwner(g, club.id)) fail('Only the owner can enter competitions.');
    if (g.members.length < K.GROUPS.CUP_SIZE) fail(`The Group Cup is ${K.GROUPS.CUP_SIZE} v ${K.GROUPS.CUP_SIZE}: you need ${K.GROUPS.CUP_SIZE} members.`);
    const k = `cup:${nextMonth()}`;
    const cup = tx.get('groupComps', k) || tx.insert('groupComps', k, { kind: 'cup', key: k, status: 'open', entries: [], round: 0 });
    if (cup.entries.includes(g.id)) fail('You\'re in next month\'s Group Cup.');
    tx.update('groupComps', k, { entries: [...cup.entries, g.id] });
    return { entered: true, month: nextMonth() };
  });

  function scoreWinTx(tx, clubId, { ai = false } = {}) {
    const k = leagueKey();
    const lg = tx.get('groupComps', k);
    if (!lg || lg.status !== 'open') return;
    const gs = myGroups(tx, clubId).filter((g) => lg.entries.some((e) => e.groupId === g.id));
    if (!gs.length) return;
    const aiKey = `${clubId}:${today()}`;
    const aiMap = { ...(lg.ai || {}) };
    if (ai) { if ((aiMap[aiKey] || 0) >= K.GROUPS.AI_POINTS_PER_DAY) return; aiMap[aiKey] = (aiMap[aiKey] || 0) + 1; }
    tx.update('groupComps', k, { ai: aiMap, entries: lg.entries.map((e) => (gs.some((g) => g.id === e.groupId) ? { ...e, pts: e.pts + 1 } : e)) });
  }

  // ─── Group Cup: knockout battles, no stake ───
  function cupDrawTx(tx, cup) {
    const live = cup.entries.filter((id) => { const g = tx.get('groups', id); return g && g.status === 'active' && g.members.length >= K.GROUPS.CUP_SIZE; });
    if (live.length < K.GROUPS.CUP_MIN) {
      tx.update('groupComps', cup.id, { status: 'cancelled' });
      for (const id of live) note(tx, tx.get('groups', id).ownerClubId, { kind: 'group', title: 'Group Cup called off', body: `Fewer than ${K.GROUPS.CUP_MIN} groups entered this month.` });
      return;
    }
    const order = live.slice().sort(() => rng() - 0.5);
    cupRoundTx(tx, cup, order, 1);
  }
  function cupRoundTx(tx, cup, ids, round) {
    const battles = [];
    let bye = null;
    for (let i = 0; i < ids.length; i += 2) {
      if (!ids[i + 1]) { bye = ids[i]; break; }
      const b = tx.insert('battles', newId(), { fromGroupId: ids[i], toGroupId: ids[i + 1], size: K.GROUPS.CUP_SIZE, stake: 0, kind: 'cup', status: 'asked', cupId: cup.id, round });
      battles.push(b.id);
      startBattleTx(tx, b);
    }
    tx.update('groupComps', cup.id, { status: 'running', round, bye, battles });
  }
  function advanceGroupCupTx(tx, b) {
    const cup = tx.get('groupComps', b.cupId);
    if (!cup || cup.status !== 'running' || cup.round !== b.round) return;
    const bs = cup.battles.map((id) => tx.get('battles', id));
    if (bs.some((x) => x.status !== 'done' && x.status !== 'cancelled')) return;
    // a drawn battle: the group with the better average rating goes through
    const avg = (gid) => { const g = tx.get('groups', gid); return g ? g.members.reduce((s, m) => s + ((tx.get('clubs', m.clubId) || {}).mmr || 0), 0) / Math.max(1, g.members.length) : 0; };
    const through = bs.map((x) => x.winnerGroupId || (avg(x.fromGroupId) >= avg(x.toGroupId) ? x.fromGroupId : x.toGroupId));
    if (cup.bye) through.push(cup.bye);
    if (through.length === 1) {
      const w = tx.get('groups', through[0]);
      tx.update('groups', w.id, { bank: w.bank + K.GROUPS.CUP_PRIZE, xp: w.xp + 3, cupWins: (w.cupWins || 0) + 1, log: bankLog(w, `Group Cup winners (${cup.key.slice(4)})`, K.GROUPS.CUP_PRIZE) });
      tx.update('groupComps', cup.id, { status: 'done', winner: w.id });
      for (const m of w.members) { note(tx, m.clubId, { kind: 'group', title: `${w.name} won the Group Cup`, body: `+${K.GROUPS.CUP_PRIZE.toLocaleString('en')} MW in the group bank.` }); tx.insert('trophies', newId(), { clubId: m.clubId, kind: 'group_cup', name: `Group Cup ${cup.key.slice(4)} (${w.tag})` }); }
      return;
    }
    cupRoundTx(tx, cup, through, cup.round + 1);
  }

  // ─── Derby Day (Saturdays): each group against its rival, every member plays (up to 4) ───
  function derbyTx(tx) {
    const gs = tx.find('groups', (g) => g.status === 'active' && g.members.length >= 3).sort((a, b) => b.xp - a.xp || a.id.localeCompare(b.id));
    const used = new Set();
    for (const g of gs) {
      if (used.has(g.id)) continue;
      // the rival: the group they've battled most; otherwise the nearest on level
      const met = new Map();
      for (const b of tx.find('battles', (x) => x.status === 'done' && (x.fromGroupId === g.id || x.toGroupId === g.id))) { const o = b.fromGroupId === g.id ? b.toGroupId : b.fromGroupId; met.set(o, (met.get(o) || 0) + 1); }
      const pool = gs.filter((o) => o.id !== g.id && !used.has(o.id));
      if (!pool.length) break;
      const rival = pool.sort((a, b) => (met.get(b.id) || 0) - (met.get(a.id) || 0) || Math.abs(a.xp - g.xp) - Math.abs(b.xp - g.xp))[0];
      used.add(g.id); used.add(rival.id);
      const size = Math.min(K.GROUPS.DERBY_SIZE, g.members.length, rival.members.length);
      const b = tx.insert('battles', newId(), { fromGroupId: g.id, toGroupId: rival.id, size, stake: 0, kind: 'derby', status: 'asked' });
      startBattleTx(tx, b);
    }
  }

  // ─── sending coins and gifting players ───
  function friendsLongEnough(tx, a, b) {
    const f = tx.findOne('friends', (x) => x.status === 'accepted' && ((x.from === a && x.to === b) || (x.from === b && x.to === a)));
    if (!f) fail('You can only send to friends.');
    if (now() - Date.parse(f.acceptedAt || f.createdAt) < K.GIFTS.FRIENDS_FOR_DAYS * DAY) fail(`You need to be friends for ${K.GIFTS.FRIENDS_FOR_DAYS} days first.`);
  }
  function oldEnough(tx, club) {
    const acc = club.accountId && tx.get('accounts', club.accountId);
    return acc && now() - Date.parse(acc.createdAt) >= K.GIFTS.ACCOUNT_DAYS * DAY;
  }
  const giftsView = (account) => act(account, null, (tx, club) => {
    const d = today();
    const sent = tx.find('gifts', (g) => g.fromClubId === club.id && g.kind === 'coins' && g.day === d).reduce((s, g) => s + g.amount, 0);
    return {
      rules: { ...K.GIFTS }, sentToday: sent, leftToday: Math.max(0, K.GIFTS.COINS_MAX_DAY - sent), earned: earned(club),
      playersLeft: Math.max(0, K.GIFTS.PLAYERS_PER_DAY - tx.find('gifts', (g) => g.fromClubId === club.id && g.kind === 'player' && g.day === d).length),
      history: tx.find('gifts', (g) => g.fromClubId === club.id || g.toClubId === club.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 20)
        .map((g) => ({ at: g.createdAt, kind: g.kind, out: g.fromClubId === club.id, club: clubName(tx, g.fromClubId === club.id ? g.toClubId : g.fromClubId), amount: g.amount || null, player: g.playerName || null })),
    };
  });

  const sendCoins = (account, { clubId, amount } = {}, key) => act(account, key, (tx, club) => {
    const them = tx.get('clubs', String(clubId || ''));
    if (!them || !them.accountId || them.id === club.id) fail('Pick a friend.', 'not_found');
    friendsLongEnough(tx, club.id, them.id);
    if (!oldEnough(tx, club) || !oldEnough(tx, them)) fail(`Both clubs need to be at least ${K.GIFTS.ACCOUNT_DAYS} days old.`);
    const n = Math.floor(Number(amount));
    if (!Number.isInteger(n) || n < K.GIFTS.COINS_MIN) fail(`Send at least ${K.GIFTS.COINS_MIN} MW.`);
    const d = today();
    const sent = tx.find('gifts', (g) => g.fromClubId === club.id && g.kind === 'coins' && g.day === d).reduce((s, g) => s + g.amount, 0);
    if (sent + n > K.GIFTS.COINS_MAX_DAY) fail(`You can send up to ${K.GIFTS.COINS_MAX_DAY.toLocaleString('en')} MW a day (${Math.max(0, K.GIFTS.COINS_MAX_DAY - sent).toLocaleString('en')} left today).`);
    const got = tx.find('gifts', (g) => g.toClubId === them.id && g.kind === 'coins' && g.day === d).reduce((s, g) => s + g.amount, 0);
    if (got + n > K.GIFTS.RECEIVE_MAX_DAY) fail(`${them.name} can't take more coins today.`);
    const fee = K.giftFee(n);
    if (n + fee > earned(club)) fail('You can send earned Metaworks only, not bought ones.', 'not_enough_coins');
    addCoinsTx(tx, club.id, -n, 'gift:sent', { refType: 'club', refId: them.id });
    addCoinsTx(tx, club.id, -fee, 'gift:fee', { refType: 'club', refId: them.id });
    addCoinsTx(tx, them.id, n, 'gift:received', { refType: 'club', refId: club.id });
    tx.insert('gifts', newId(), { fromClubId: club.id, toClubId: them.id, kind: 'coins', amount: n, fee, day: d });
    note(tx, them.id, { kind: 'reward', title: `${club.name} sent you ${n.toLocaleString('en')} MW`, body: null, link: '/club/finances' });
    return { sent: n, fee, coins: tx.get('clubs', club.id).coins, $flag: sameplace(tx, club, them) ? { a: club, b: them, n } : null };
  }).then(async (r) => { if (r.$flag) await db.moderation.flag({ actor: 'bot:coin-watch', kind: 'coins', accountId: r.$flag.a.accountId, summary: `${r.$flag.a.name} sent ${r.$flag.n} MW to ${r.$flag.b.name}; both signed up from the same place`, data: { type: 'gift_same_place' }, dayKey: `gift:${r.$flag.a.id}:${today()}` }).catch(() => {}); delete r.$flag; return r; });
  function sameplace(tx, a, b) { const x = tx.get('accounts', a.accountId), y = tx.get('accounts', b.accountId); return !!(x && y && x.signupIp && x.signupIp === y.signupIp); }

  const giftPlayer = (account, { clubId, playerId } = {}, key) => act(account, key, (tx, club) => {
    const them = tx.get('clubs', String(clubId || ''));
    if (!them || !them.accountId || them.id === club.id) fail('Pick a friend.', 'not_found');
    friendsLongEnough(tx, club.id, them.id);
    if (!oldEnough(tx, club) || !oldEnough(tx, them)) fail(`Both clubs need to be at least ${K.GIFTS.ACCOUNT_DAYS} days old.`);
    if (!MK.windowState(now()).open) fail('The transfer window is shut. Gifts open again on Monday at 9 AM.');
    const d = today();
    if (tx.find('gifts', (g) => g.fromClubId === club.id && g.kind === 'player' && g.day === d).length >= K.GIFTS.PLAYERS_PER_DAY) fail(`You can gift ${K.GIFTS.PLAYERS_PER_DAY} players a day.`);
    const p = tx.get('players', String(playerId || ''));
    if (!p || p.clubId !== club.id || p.academy) fail('Pick one of your first-team players.', 'not_found');
    if (MK.locked(p)) fail('He\'s in a deal right now.');
    const mine = tx.find('players', (x) => x.clubId === club.id && !x.academy);
    must(MK.canLetGo(mine, [p.id]));
    if (!MK.roomFor(tx.find('players', (x) => x.clubId === them.id && !x.academy), 1)) fail(`${them.name}'s squad is full.`);
    roster.moveTx(tx, p.id, them.id, { via: 'gift', price: 0 });
    tx.insert('gifts', newId(), { fromClubId: club.id, toClubId: them.id, kind: 'player', playerId: p.id, playerName: p.name, value: P.value(p), day: d });
    note(tx, them.id, { kind: 'reward', title: `${club.name} gave you ${p.name}`, body: `${p.pos}, ${P.ovr(p)} OVR. He's in your squad.`, link: '/club/squad' });
    return { gifted: p.name, $flag: P.value(p) >= 5000 ? { a: club, b: them, p, v: P.value(p) } : null };
  }).then(async (r) => { if (r.$flag) await db.moderation.flag({ actor: 'bot:market', kind: 'coins', accountId: r.$flag.a.accountId, summary: `${r.$flag.a.name} gave ${r.$flag.p.name} (value ${r.$flag.v}) to ${r.$flag.b.name}`, data: { type: 'gift_player' }, dayKey: `giftp:${r.$flag.p.id}` }).catch(() => {}); delete r.$flag; return r; });

  // ─── invite codes ───
  const invites = (account) => act(account, null, (tx, club) => {
    const joined = tx.find('clubs', (c) => c.referredBy === club.id);
    return {
      code: club.refCode, link: `/signup?ref=${club.refCode}`, rules: { ...K.INVITES },
      joined: joined.length, paid: joined.filter((c) => c.invitePaid).length,
      list: joined.slice(-20).map((c) => ({ club: c.name, matches: c.wins + c.draws + c.losses, paid: !!c.invitePaid })),
    };
  });
  /** Called at sign-up with ?ref=CODE. */
  function attachInvite(newClubId, code) {
    code = String(code || '').trim().toUpperCase();
    if (!code) return Promise.resolve(null);
    return db.store.transaction((tx) => {
      const inv = tx.findOne('clubs', (c) => c.refCode === code);
      const c = tx.get('clubs', newClubId);
      if (!inv || !c || inv.id === c.id || c.referredBy) return null;
      tx.update('clubs', c.id, { referredBy: inv.id });
      return inv.name;
    });
  }
  function invitePayTx(tx, clubId) {
    const c = tx.get('clubs', clubId);
    if (!c || !c.referredBy || c.invitePaid) return;
    if (c.wins + c.draws + c.losses < K.INVITES.MATCHES_NEEDED) return;
    const inv = tx.get('clubs', c.referredBy);
    tx.update('clubs', c.id, { invitePaid: true });
    addCoinsTx(tx, c.id, K.INVITES.NEW_CLUB_PAY, 'invite:joined', { refType: 'club', refId: c.referredBy });
    note(tx, c.id, { kind: 'reward', title: 'Invite bonus', body: `+${K.INVITES.NEW_CLUB_PAY} MW for playing your first ${K.INVITES.MATCHES_NEEDED} matches.` });
    if (inv && (inv.invitesPaid || 0) < K.INVITES.MAX_PAID) {
      // same place sign-ups don't pay the inviter (alt accounts)
      if (sameplace(tx, inv, c)) return;
      tx.update('clubs', inv.id, { invitesPaid: (inv.invitesPaid || 0) + 1 });
      addCoinsTx(tx, inv.id, K.INVITES.INVITER_PAY, 'invite:reward', { refType: 'club', refId: c.id });
      note(tx, inv.id, { kind: 'reward', title: `${c.name} joined with your code`, body: `They've played ${K.INVITES.MATCHES_NEEDED} matches. +${K.INVITES.INVITER_PAY} MW.` });
    }
  }

  // wins and matches from anywhere: Group League points and invite bonuses
  const isWin = (score, side) => score[side] > score[1 - side];
  MS.onAnySettledTx((tx, m, score) => {
    if (!m || m.kind === 'tutorial') return;
    const sides = [m.clubId, m.awayClubId];
    sides.forEach((id, i) => { if (!id) return; if (isWin(score, i)) scoreWinTx(tx, id, { ai: m.kind === 'quick' }); invitePayTx(tx, id); });
  });
  comps.onFixtureDoneTx((tx, f) => {
    if (f.how === 'live' || f.winner == null) return;   // live games were counted when the match settled
    const s = comps.sideOf(tx, f, f.winner);
    if (s && s.clubId && f.how !== 'bye' && f.how !== 'walkover') scoreWinTx(tx, s.clubId);
  });

  // ─── the clock: events, battles, Group League, Group Cup, Derby Day ───
  async function tick() {
    const announce = [];
    const out = await db.store.transaction((tx) => {
      const t = now();
      ensureEventsTx(tx, t);
      for (const e of tx.find('events', (x) => !x.announced && Date.parse(x.startsAt) <= t && t < Date.parse(x.endsAt))) {
        tx.update('events', e.id, { announced: true });
        announce.push(`${EV[e.kind].name}: ${EV[e.kind].about}${e.kind === 'quiz' ? '' : ` for ${Math.round((Date.parse(e.endsAt) - t) / MIN)} minutes`}. Open News.`);
      }
      for (const b of tx.find('battles', (x) => x.status === 'asked' && x.kind === 'challenge' && Date.parse(x.expiresAt) <= t)) {
        cancelBattleTx(tx, b, 'expired');
        note(tx, tx.get('groups', b.fromGroupId).ownerClubId, { kind: 'group', title: 'Battle challenge ran out', body: 'They didn\'t answer. Your stake is back in the bank.' });
      }
      // Group League: pay the week that just ended
      for (const lg of tx.find('groupComps', (x) => x.kind === 'league' && x.status === 'open' && x.key !== leagueKey())) {
        const table = lg.entries.slice().sort((a, b) => b.pts - a.pts);
        if (table.length < K.GROUPS.LEAGUE_MIN_GROUPS || !table[0].pts) { tx.update('groupComps', lg.id, { status: 'cancelled' }); continue; }
        table.slice(0, 3).forEach((e, i) => {
          const g = tx.get('groups', e.groupId);
          if (!g || g.status !== 'active') return;
          const prize = K.GROUPS.LEAGUE_PRIZES[i];
          tx.update('groups', g.id, { bank: g.bank + prize, xp: g.xp + (3 - i), log: bankLog(g, `Group League prize · ${['1st', '2nd', '3rd'][i]} place`, prize) });
          for (const m of g.members) note(tx, m.clubId, { kind: 'group', title: `${g.name} finished ${['1st', '2nd', '3rd'][i]} in the Group League`, body: `+${prize.toLocaleString('en')} MW in the group bank.` });
        });
        tx.update('groupComps', lg.id, { status: 'done', final: table });
      }
      // Group Cup: draw on the 1st of the month (from 10 AM)
      const ck = cupKey(t);
      const cup = tx.get('groupComps', ck);
      if (cup && cup.status === 'open' && t >= time.lagosAt(t, 10)) cupDrawTx(tx, cup);
      // Derby Day: Saturdays from 10 AM
      const wd = CK.weekday(t);
      if (wd === 6 && t >= time.lagosAt(t, 10) && !tx.get('awards', `derby:${time.lagosDay(t)}`)) {
        tx.insert('awards', `derby:${time.lagosDay(t)}`, { kind: 'derby', key: time.lagosDay(t) });
        derbyTx(tx);
      }
      return { announced: announce.length };
    });
    for (const text of announce) live.broadcast({ t: 'announce', text });
    return out;
  }
  let busy = false;
  const timer = setInterval(() => { if (busy) return; busy = true; tick().catch((e) => log.error('[community]', e)).finally(() => { busy = false; }); }, tickMs);
  timer.unref();

  return {
    news, post, hype, vote, replies, reply, removePost, claimDrop, answerQuiz,
    rooms, chatRead, chatSend, managers, profile, board,
    groups, groupCreate, groupJoin, groupInvite, groupLeave, groupKick, groupTransfer, groupEdit, groupDeposit, groupShare,
    battleChallenge, battleAnswer, leagueEnter, cupEnter,
    giftsView, sendCoins, giftPlayer, invites, attachInvite,
    tick, stop: () => clearInterval(timer), jobs: [],
  };
}

module.exports = { createCommunityService };
