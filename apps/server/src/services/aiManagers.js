// AI managers: a set number of made-up managers (Dogara: ten) who make the game feel alive.
// Each has a character: when they're usually on, how often they play, trade, train, chat and post.
// They come online in sessions like a person (a few times a day, 10-40 minutes), do one thing at a
// time with pauses in between, and go offline again. They use the same game actions as everyone,
// so they follow every rule (coins, the market window, no duplicate players).
// The owner page shows each one, what it did, and can switch them on or off.
const { GameError } = require('@volta/db');
const { newId } = require('@volta/db/src/ids');
const { newClubRecord, freeRefCode } = require('@volta/db/src/clubs');
const { time, club: CL, players: P } = require('@volta/game-core');

const MIN = 60_000;
// Ten characters. hours = Lagos hours they're usually on; the numbers are how likely each action is.
const PEOPLE = [
  { key: 'tunde', manager: 'Tunde', club: 'Surulere Strikers', country: 'NG', hours: [[6, 8], [12, 14], [19, 23]], play: 5, trade: 2, train: 3, chat: 3, post: 1, difficulty: 'Medium', voice: 'hype' },
  { key: 'amaka', manager: 'Amaka', club: 'Enugu Coal City', country: 'NG', hours: [[7, 9], [17, 22]], play: 4, trade: 3, train: 4, chat: 2, post: 2, difficulty: 'Hard', voice: 'calm' },
  { key: 'kwesi', manager: 'Kwesi', club: 'Kumasi Kings', country: 'GH', hours: [[10, 13], [20, 24]], play: 4, trade: 4, train: 2, chat: 3, post: 1, difficulty: 'Medium', voice: 'banter' },
  { key: 'bisi', manager: 'Bisi', club: 'Ibadan Ravens', country: 'NG', hours: [[5, 7], [13, 15], [21, 24]], play: 3, trade: 1, train: 5, chat: 1, post: 1, difficulty: 'Easy', voice: 'calm' },
  { key: 'musa', manager: 'Musa', club: 'Kano Sahara FC', country: 'NG', hours: [[8, 11], [16, 19]], play: 6, trade: 1, train: 2, chat: 2, post: 1, difficulty: 'Medium', voice: 'short' },
  { key: 'zanele', manager: 'Zanele', club: 'Soweto Sparks', country: 'ZA', hours: [[9, 12], [18, 22]], play: 4, trade: 3, train: 3, chat: 4, post: 2, difficulty: 'Hard', voice: 'hype' },
  { key: 'chidi', manager: 'Chidi', club: 'Onitsha Bridge FC', country: 'NG', hours: [[11, 14], [22, 25]], play: 3, trade: 5, train: 1, chat: 2, post: 1, difficulty: 'Medium', voice: 'banter' },
  { key: 'wanjiru', manager: 'Wanjiru', club: 'Nairobi Thunder', country: 'KE', hours: [[6, 9], [19, 22]], play: 4, trade: 2, train: 4, chat: 2, post: 1, difficulty: 'Medium', voice: 'calm' },
  { key: 'femi', manager: 'Femi', club: 'Lekki Lagoon FC', country: 'NG', hours: [[12, 16], [20, 23]], play: 5, trade: 3, train: 2, chat: 5, post: 3, difficulty: 'Hard', voice: 'hype' },
  { key: 'aisha', manager: 'Aisha', club: 'Abuja Capital Stars', country: 'NG', hours: [[7, 10], [15, 17], [20, 22]], play: 4, trade: 2, train: 3, chat: 2, post: 1, difficulty: 'Medium', voice: 'short' },
];


function createAiManagers({ db, live = null, club: CS, match, comps, market, community, online, rng = Math.random, now = () => Date.now(), count = 10, log = console }) {
  const roll = (p) => rng() < p;
  const pick = (xs) => xs[Math.floor(rng() * xs.length)];
  const state = new Map();   // aiKey -> { online, sessionEnds, nextAt }
  let enabled = true, timer = null;

  const lagosHour = (t) => (new Date(t + time.OFFSET_MS).getUTCHours() + new Date(t + time.OFFSET_MS).getUTCMinutes() / 60);
  const usuallyOn = (p, t) => { const h = lagosHour(t); return p.hours.some(([a, b]) => (h >= a && h < b) || (b > 24 && h < b - 24)); };

  /** Make sure the AI managers exist (only once each: same key, same club). */
  async function ensure() {
    const list = PEOPLE.slice(0, count);
    await db.store.transaction((tx) => {
      for (const p of list) {
        if (tx.findOne('accounts', (a) => a.role === 'ai' && a.aiKey === p.key)) continue;
        let name = p.club;
        for (let k = 2; tx.findOne('clubs', (c) => c.name.toLowerCase() === name.toLowerCase()); k++) name = `${p.club} ${k}`;
        const accountId = newId(), clubId = newId();
        tx.insert('clubs', clubId, { ...newClubRecord({ name, accountId, refCode: freeRefCode(tx), coins: 300 }), country: p.country, managerName: p.manager });
        tx.insert('coinLedger', newId(), { clubId, delta: 300, balanceAfter: 300, reason: 'starting_coins' });
        tx.insert('accounts', accountId, { email: null, passwordHash: null, passwordSalt: null, status: 'active', clubId, whatsappId: null, lastLoginAt: null, role: 'ai', aiKey: p.key, aiOn: true, warnings: 0, mutedUntil: null, suspendedUntil: null });
      }
    });
    for (const a of accounts()) await CS.view(a).catch((e) => log.error('[ai] setup', a.aiKey, e.message));
  }
  const accounts = () => db.store.find('accounts', (a) => a.role === 'ai' && PEOPLE.slice(0, count).some((p) => p.key === a.aiKey));
  const personOf = (a) => PEOPLE.find((p) => p.key === a.aiKey);

  async function note(a, kind, text) {
    await db.store.transaction((tx) => tx.insert('aiActions', newId(), { accountId: a.id, aiKey: a.aiKey, kind, text, at: new Date(now()).toISOString() }));
  }

  // ─── what they do ───
  async function playMatch(a, p) {
    const ov = await comps.overview(a).catch(() => null);
    const f = ov && (ov.today || []).find((x) => x.mine && x.status === 'open');
    if (f && f.vsManager) {
      if (!f.studied && roll(0.7)) { f.studied = true; await prepare(a).catch(() => null); }
      if (f.waiting || roll(0.5)) { await comps.ready(a, { fixtureId: f.id }); return note(a, 'league', `Pressed ready for the league match ${f.home} v ${f.away}`); }
    } else if (f) {
      const r = await match.start(a, { kind: 'division' }).catch(() => null);
      if (r) return note(a, 'league', `Started the league match ${f.home} v ${f.away}`);
    }
    await match.start(a, { kind: 'quick', difficulty: p.difficulty });
    return note(a, 'match', `Started a quick match (${p.difficulty})`);
  }
  async function train(a) {
    const c = await CS.view(a);
    if ((c.club.coins || 0) < 150) return null;   // keeps money back for the market, like a careful manager
    const ps = (c.players || []).filter((x) => !x.injuredUntil);
    if (!ps.length) return null;
    const sq = CS.activeSquad(db.store.get('clubs', a.clubId)), start = new Set([sq.lineup && sq.lineup.gk, ...((sq.lineup && sq.lineup.outfield) || [])]);
    const inXI = ps.filter((x) => start.has(x.id) && !x.trainedToday).sort((x, y) => (x.ovr || 0) - (y.ovr || 0));
    // research first: what did the last matches show we lack? Train the starter who can fix it most
    const recent = db.store.find('matches', (m) => m.status === 'done' && m.stats && (m.clubId === a.clubId || m.awayClubId === a.clubId)).sort((x, y) => (y.endedAt || '').localeCompare(x.endedAt || '')).slice(0, 6).map((m) => {
      const me = m.clubId === a.clubId ? 0 : 1, st = m.stats, at = (k, i, d = 0) => (Array.isArray(st[k]) && st[k][i] != null ? st[k][i] : d), side = (i) => ({ goals: ((m.playedScore || m.score) || [0, 0])[i] || 0, shots: at('shots', i), sot: at('sot', i), xg: at('xg', i), drib: at('drib', i), dribOk: at('dribOk', i), possPct: at('possPct', i, 50) });   // a simulated or forfeited match may carry fewer stats
      return { mine: side(me), theirs: side(1 - me) };
    });
    const rs = CL.research(recent, ps.filter((x) => !x.trainedToday).map((x) => db.store.get('players', x.id)).filter(Boolean), [...start]);
    const pl = rs ? ps.find((x) => x.id === rs.playerId) : inXI.length && roll(0.8) ? inXI[0] : pick(ps);
    await CS.train(a, { playerId: pl.id, stat: rs ? rs.stat : CL.smartStat(db.store.get('players', pl.id)) });
    return note(a, 'train', rs ? `Research: ${rs.why}, so ${pl.name} works on ${rs.stat}` : `Trained ${pl.name}`);
  }
  async function trade(a, { need = null } = {}) {
    const c = await CS.view(a);
    const squad = (c.players || []).length;
    const keepers = (c.players || []).filter((x) => x.role === 'goalkeeper' && !x.injuredUntil).length;
    const want = need || (keepers < 2 ? 'goalkeeper' : null);
    if (want || (squad < 10 && roll(0.7))) {
      const m = await market.market(a, {});
      const affordable = (m.listings || []).filter((l) => l.price <= m.coins * (want ? 0.9 : 0.5) && !l.mine && (!want || l.role === want))
        .sort((x, y) => (y.ovr || 0) - (x.ovr || 0));
      if (affordable.length) {
        const l = affordable[Math.min(affordable.length - 1, Math.floor(rng() * 3))];
        await market.buy(a, { listingId: l.id }, 'ai-' + newId());
        return note(a, 'buy', `Bought ${l.name} (${l.pos}) for ${l.price} MW`);
      }
      if (want) return null;
    }
    // put a spare bench player up for sale
    const lu = c.lineup || {};
    const lineup = new Set([lu.gk, ...(lu.outfield || [])]);
    const raw = db.store.find('players', (x) => x.clubId === a.clubId && !x.academy && !x.lock);
    const spare = raw.filter((x) => !lineup.has(x.id) && !x.captain).sort((x, y) => P.ovr(x) - P.ovr(y))[0];
    if (spare && raw.length > 6) {
      const price = Math.max(10, Math.round(P.value(spare) * (1 + rng() * 0.3) / 5) * 5);
      await market.list(a, { playerId: spare.id, price }, 'ai-' + newId());
      return note(a, 'sell', `Listed ${spare.name} for ${price} MW`);
    }
    return null;
  }
  async function chat(a, p) { return smallTalk(a, p); }
  async function post(a, p) {
    if (p && roll(0.3)) return browseNews(a, p);
    const last = db.store.find('matches', (m) => m.accountId === a.id && m.status === 'done' && m.result !== 'draw').sort((x, y) => (y.endedAt || '').localeCompare(x.endedAt || ''))[0];
    const club = db.store.get('clubs', a.clubId), v = B.voice(p || { voice: 'calm', country: 'NG' }, rng);
    if (!last || now() - Date.parse(last.endedAt) > 3 * 3600_000 || last.posted) {
      if (!roll(0.15)) return browseNews(a, p || {});
      const q = v.say('pollQ'), others = db.store.find('clubs', (c) => c.accountId && c.id !== club.id).sort(() => rng() - 0.5).slice(0, 2).map((c) => c.name);
      if (others.length < 2) return null;
      await community.post(a, { text: q, poll: [club.name, ...others] }, 'ai-' + newId());
      return note(a, 'post', `Posted a poll: "${q}"`);
    }
    const opp = typeof last.away === 'string' ? last.away : (last.away && last.away.name) || 'them';
    const text = v.say(last.result === 'win' ? 'postWin' : 'postLoss', { club: club.name, score: (last.score || []).join('-'), opp });
    await community.post(a, { text }, 'ai-' + newId());
    await db.store.transaction((tx) => tx.update('matches', last.id, { posted: true }));
    return note(a, 'post', `Posted on News: "${text}"`);
  }
  async function daily(a) {
    await CS.claimDaily(a, {}, 'ai-' + newId());
    return note(a, 'daily', 'Claimed the daily reward');
  }

  // ─── like a person: answering people, reading the room, managing properly ───
  const B = require('@volta/game-core').aiBrain;
  const clubOf = (a) => db.store.get('clubs', a.clubId);
  const resultsOf = (a) => db.store.find('matches', (m) => m.accountId === a.id && m.status === 'done').sort((x, y) => (y.endedAt || '').localeCompare(x.endedAt || '')).slice(0, 5).map((m) => (m.result === 'win' ? 'W' : m.result === 'loss' ? 'L' : 'D'));
  const isFriend = (a, clubId) => !!db.store.findOne('friends', (f) => f.status === 'accepted' && ((f.from === a.clubId && f.to === clubId) || (f.to === a.clubId && f.from === clubId)));
  const aiClubIds = () => new Set(accounts().map((x) => x.clubId));
  const later = (s, ms, fn) => { (s.todo || (s.todo = [])).push({ at: now() + ms, fn }); };

  /** Chat they'd answer: a human's recent message that names them or asks the room something. One AI answers a message at most. */
  async function readRoom(a, p, s) {
    const t = now(), mine = clubOf(a), ais = aiClubIds();
    const recent = db.store.find('chat', (x) => x.room === 'general' && !x.hidden && !ais.has(x.clubId) && t - Date.parse(x.createdAt) < 4 * MIN)
      .sort((x, y) => x.createdAt.localeCompare(y.createdAt));
    for (const m of recent) {
      if (answered.has(m.id)) continue;
      const from = db.store.get('clubs', m.clubId) || {};
      const r = B.replyTo(p, { text: m.text, club: from.name }, { club: mine.name, friends: isFriend(a, m.clubId), busy: !!db.store.findOne('matches', (x) => x.accountId === a.id && x.status === 'live') }, rng);
      if (!r) continue;
      if (!r.me && !roll(0.18 + p.chat * 0.06)) { answered.add(m.id); continue; }
      answered.add(m.id);
      // typing takes a moment, like a person
      later(s, (12 + rng() * 50) * 1000 + r.text.length * 250, async () => { await community.chatSend(a, { room: 'general', text: r.text }); await note(a, 'chat', `Answered ${from.name || 'someone'}: "${r.text}"`); });
      return true;
    }
    return false;
  }
  const answered = new Set();

  /** Friend requests, challenges and offers waiting for them. */
  async function inbox(a, p, s) {
    const fr = await online.friends(a).catch(() => null);
    for (const x of (fr && fr.incoming) || []) {
      if (s.seen.has('fr' + x.id)) continue; s.seen.add('fr' + x.id);
      const yes = roll(0.85);
      later(s, (1 + rng() * 6) * MIN, async () => { await online.respond(a, { id: x.id, accept: yes }); await note(a, 'friend', `${yes ? 'Accepted' : 'Ignored'} a friend request from ${x.club.name}`); });
    }
    const ch = await online.challenges(a).catch(() => null);
    for (const c of (ch && ch.incoming) || []) {
      if (s.seen.has('ch' + c.id)) continue; s.seen.add('ch' + c.id);
      if (c.mode !== 'match' || db.store.findOne('matches', (m) => m.accountId === a.id && m.status === 'live')) continue;
      if (!roll(0.35 + p.play * 0.07)) { later(s, (20 + rng() * 60) * 1000, () => online.decline(a, { id: c.id }).catch(() => null)); continue; }
      later(s, (8 + rng() * 25) * 1000, async () => { await online.accept(a, { id: c.id }, 'ai-' + newId()); await note(a, 'challenge', `Accepted a challenge from ${c.from.name}`); });
    }
    const of = await market.offers(a).catch(() => null);
    const club = clubOf(a), mood = B.moodOf(resultsOf(a));
    const sq = CS.activeSquad(club), starters = new Set([sq.lineup && sq.lineup.gk, ...((sq.lineup && sq.lineup.outfield) || [])]);
    for (const o of ((of && of.incoming) || []).filter((x) => x.status === 'open')) {
      if (s.seen.has('of' + o.id)) continue; s.seen.add('of' + o.id);
      const getValue = (o.coins || 0) + o.give.reduce((t, x) => t + (x.value || 0), 0);
      const loseValue = o.want.reduce((t, x) => t + (x.value || 0), 0) + (o.ask || 0);
      const v = B.judgeOffer({ getValue, loseValue, losesStarter: o.want.some((x) => starters.has(x.id)), mood });
      const go = v === 'accept' || (v === 'think' && roll(0.35));
      later(s, (2 + rng() * 10) * MIN, async () => {
        if (go) { await market.accept(a, { offerId: o.id }, 'ai-' + newId()); await note(a, 'offer', `Accepted ${o.from}'s offer (${getValue} for ${loseValue})`); }
        else { await market.decline(a, { offerId: o.id }); await note(a, 'offer', `Turned down ${o.from}'s offer (${getValue} for ${loseValue})`); }
      });
    }
  }

  /** News: hype posts they like, vote in polls, sometimes answer a post. */
  async function browseNews(a, p) {
    const nw = await community.news(a, { tab: 'new' }).catch(() => null);
    const ais = aiClubIds();
    const posts = ((nw && nw.posts) || []).filter((x) => !x.mine && now() - Date.parse(x.at) < 12 * 3600_000);
    if (!posts.length) return null;
    const x = pick(posts);
    if (x.poll && x.poll.myVote == null) { const i = Math.floor(rng() * x.poll.options.length); await community.vote(a, { postId: x.id, option: i }); return note(a, 'news', `Voted "${x.poll.options[i].text}" in a poll`); }
    if (!x.hyped && roll(0.6)) { await community.hype(a, { postId: x.id }); return note(a, 'news', `Hyped a post by ${x.club}`); }
    if (!ais.has(x.clubId) && roll(0.3)) { const text = B.voice(p, rng).say(/win|won|beat/i.test(x.text) ? 'agree' : 'banterBack'); await community.reply(a, { postId: x.id, text }, 'ai-' + newId()); return note(a, 'news', `Replied "${text}" to ${x.club}`); }
    return null;
  }

  /** Before a league game against a real manager: study them and use the plan if it helps. */
  async function prepare(a) {
    const r = await match.study(a, {}, 'ai-' + newId()).catch(() => null);
    if (r && r.id && !r.keep && (r.after || {}).win > (r.before || {}).win + 3) {
      await match.studyApply(a, { reportId: r.id, slot: 'A' }, 'ai-' + newId()).catch(() => null);
      return note(a, 'study', `Studied ${r.opponent ? r.opponent.name : 'the opponent'} and changed the plan (${r.before.win}% → ${r.after.win}%)`);
    }
    return r ? note(a, 'study', `Studied ${r.opponent ? r.opponent.name : 'the opponent'} and kept the plan`) : null;
  }

  /** Talk about how it's going: their last result, or something about the game. */
  async function smallTalk(a, p) {
    const last = db.store.find('matches', (m) => m.accountId === a.id && m.status === 'done').sort((x, y) => (y.endedAt || '').localeCompare(x.endedAt || ''))[0];
    const v = B.voice(p, rng);
    let text;
    if (last && now() - Date.parse(last.endedAt) < 40 * MIN && !last.talked) {
      const opp = typeof last.away === 'string' ? last.away : (last.away && last.away.name) || 'them';
      text = v.say(last.result === 'win' ? 'win' : last.result === 'loss' ? 'loss' : 'draw', { score: (last.score || []).join('-'), opp });
      await db.store.transaction((tx) => tx.update('matches', last.id, { talked: true }));
    } else text = v.say(roll(0.3) ? 'greet' : 'idle');
    await community.chatSend(a, { room: 'general', text });
    return note(a, 'chat', `Said "${text}" in the Lounge`);
  }

  const shown = (a, on) => { if (live && live.setVirtual) live.setVirtual(a.id, on); };
  async function comeOn(a, s, why) {
    if (s.online) { s.sessionEnds = Math.max(s.sessionEnds, now() + 15 * MIN); return; }
    const t = now();
    s.online = true; s.sessionEnds = t + (15 + rng() * 20) * MIN; s.nextAt = t + 2 * MIN; shown(a, true);
    await db.store.transaction((tx) => tx.update('accounts', a.id, { lastLoginAt: new Date(t).toISOString() }));
    await note(a, 'online', why);
  }
  /** Their tie (division match today, a cup or tournament round) is against a manager who is on now:
   *  they come online and ask to play it, a few times at most, like a person who saw the fixture. */
  async function ties(a, p, s) {
    if (!comps || !comps.openTiesOf || !live) return;
    const t = now();
    s.asked = s.asked || {};
    for (const tie of comps.openTiesOf(a.clubId)) {
      const oc = db.store.get('clubs', tie.oppClubId);
      const oa = oc && db.store.get('accounts', oc.accountId);
      if (!oa || oa.role === 'ai' || !live.hasSocket(oa.id) || tie.iReady) continue;
      const k = s.asked[tie.fixtureId] || { n: 0, at: 0 };
      if (k.n >= 3 || t - k.at < 4 * MIN) continue;
      s.asked[tie.fixtureId] = { n: k.n + 1, at: t };
      await comeOn(a, s, `Came online: ${oc.name} is on and they have a ${tie.comp === 'league' ? 'division match' : tie.comp === 'cup' ? 'cup tie' : 'tournament game'} today`);
      await comps.ready(a, { fixtureId: tie.fixtureId });
      await note(a, 'tie', `Asked ${oc.name} to play their ${tie.comp === 'league' ? 'division match' : 'tie'} now`);
    }
  }
  /** A manager pressed Kick off against an AI manager: it comes online and kicks off within a few seconds. */
  if (comps && comps.onWaiting) comps.onWaiting((accountId, fixtureId) => {
    if (!enabled) return false;
    const a = accounts().find((x) => x.id === accountId);
    if (!a || !a.aiOn || a.status !== 'active') return false;
    let s = state.get(a.aiKey);
    if (!s) { s = { online: false, nextAt: 0, sessionEnds: 0, didDaily: null }; state.set(a.aiKey, s); }
    comeOn(a, s, 'Came online to play their tie').catch(() => null);
    const tm = setTimeout(() => comps.ready(a, { fixtureId }).then(() => note(a, 'tie', 'Kicked off their tie')).catch((e) => { if (!(e instanceof GameError)) log.error('[ai] ready', a.aiKey, e); }), 2000 + rng() * 3000);
    if (tm.unref) tm.unref();
    return true;
  });

  /** One step for one AI manager: come online, do one thing, or go offline, like a person would. */
  async function stepFor(a) {
    const p = personOf(a); if (!p) return;
    const t = now();
    let s = state.get(a.aiKey);
    if (!s) {   // after a restart, pick up where they were: still in a session that began under 40 minutes ago
      s = { online: false, nextAt: 0, sessionEnds: 0, didDaily: null };
      const mine = db.store.find('aiActions', (x) => x.accountId === a.id).sort((x, y) => y.at.localeCompare(x.at));
      const lastOn = mine.find((x) => x.kind === 'online');
      if (mine[0] && mine[0].kind !== 'offline' && lastOn && t - Date.parse(lastOn.at) < 40 * MIN) { s.online = true; s.sessionEnds = Date.parse(lastOn.at) + 40 * MIN; }
      if (mine.some((x) => x.kind === 'daily' && time.lagosDay(Date.parse(x.at)) === time.lagosDay(t))) s.didDaily = time.lagosDay(t);
    }
    state.set(a.aiKey, s);
    if (!a.aiOn || a.status !== 'active') { if (s.online) shown(a, false); s.online = false; return; }
    if (s.online) shown(a, true);
    await ties(a, p, s).catch((e) => { if (!(e instanceof GameError)) log.error('[ai] ties', a.aiKey, e); });
    // someone is waiting for them to kick off a league match: answer within a few minutes if they're around
    if (!s.online) {
      const chance = usuallyOn(p, t) ? 0.12 : 0.004;   // a few sessions a day in their hours, rarely at other times
      if (!roll(chance)) return;
      s.online = true; s.sessionEnds = t + (10 + rng() * 30) * MIN; s.nextAt = t + rng() * 2 * MIN; shown(a, true);
      await db.store.transaction((tx) => tx.update('accounts', a.id, { lastLoginAt: new Date(t).toISOString() }));
      await db.store.transaction((tx) => tx.insert('sessions', 'ai-' + newId(), { accountId: a.id, expiresAt: new Date(s.sessionEnds).toISOString(), lastSeenAt: new Date(t).toISOString(), userAgent: 'Fourside AI manager' }));
      await note(a, 'online', 'Came online');
      return;
    }
    // things they said they'd do (answer a message, accept a request): a person finishes those even while doing something else
    if (s.todo && s.todo.length) {
      const due = s.todo.filter((x) => x.at <= t); s.todo = s.todo.filter((x) => x.at > t);
      for (const x of due) await x.fn().catch((e) => { if (!(e instanceof GameError)) log.error('[ai] todo', a.aiKey, e); });
    }
    if (t >= s.sessionEnds) { if (s.todo && s.todo.length) { s.sessionEnds = t + 2 * MIN; } else { s.online = false; shown(a, false); await note(a, 'offline', roll(0.3) ? 'Went offline (said bye)' : 'Went offline'); if (roll(0.25)) await community.chatSend(a, { room: 'general', text: B.voice(p, rng).pick(['gn all', 'off for now', 'brb', 'later guys', 'na im sleep be this']) }).catch(() => null); return; } }
    if (!s.seen) s.seen = new Set();
    if (t - (s.lastInbox || 0) > 45_000) { s.lastInbox = t; await inbox(a, p, s).catch((e) => { if (!(e instanceof GameError)) log.error('[ai] inbox', a.aiKey, e); }); await readRoom(a, p, s).catch(() => null); }
    if (t < s.nextAt) return;
    s.nextAt = t + (1 + rng() * 5) * MIN;   // a pause before the next thing, like a person reading the page
    const day = time.lagosDay(t);
    try {
      if (s.didDaily !== day) { s.didDaily = day; await daily(a).catch(() => null); return; }
      if (db.store.findOne('matches', (m) => m.accountId === a.id && m.status === 'live')) return;   // watching their match
      const w = { play: p.play, trade: p.trade, train: p.train, chat: p.chat, post: p.post };
      const tot = Object.values(w).reduce((x, y) => x + y, 0);
      let r = rng() * tot, what = 'play';
      for (const [k, v] of Object.entries(w)) { r -= v; if (r < 0) { what = k; break; } }
      if (what === 'play') await playMatch(a, p).catch((e) => { if (e instanceof GameError && /can't play/.test(e.message)) return trade(a, { need: /keeper/i.test(e.message) ? 'goalkeeper' : null }); throw e; });
      else if (what === 'trade') await trade(a);
      else if (what === 'train') await train(a);
      else if (what === 'chat') await chat(a, p);
      else await post(a, p);
    } catch (e) {
      if (!(e instanceof GameError)) log.error('[ai]', a.aiKey, e); else if (process.env.AI_DEBUG) log.error('[ai rule]', a.aiKey, e.code, e.message);   // a rule said no (no coins, window shut): a person would just move on
    }
  }

  async function tick() {
    if (!enabled) return;
    for (const a of accounts()) await stepFor(a);
  }

  function status() {
    const t = now();
    const since = new Date(time.lagosAt(t, 0)).toISOString();
    return {
      enabled, count: accounts().length,
      managers: accounts().map((a) => {
        const p = personOf(a) || {}, c = db.store.get('clubs', a.clubId) || {}, s = state.get(a.aiKey) || {};
        const acts = db.store.find('aiActions', (x) => x.accountId === a.id && x.at >= since);
        return {
          id: a.id, key: a.aiKey, manager: p.manager, club: c.name, country: c.country, on: !!a.aiOn, online: s.online != null ? !!s.online : (() => { const last = db.store.find('aiActions', (x) => x.accountId === a.id).sort((x, y) => y.at.localeCompare(x.at))[0]; return !!(last && last.kind !== 'offline' && t - Date.parse(last.at) < 40 * MIN); })(),
          usualHours: (p.hours || []).map(([x, y]) => `${x % 24}:00-${y % 24}:00`).join(', '), style: p.voice,
          lastSeen: a.lastLoginAt, coins: c.coins, record: `${c.wins || 0}-${c.draws || 0}-${c.losses || 0}`, rank: c.rank, mmr: c.mmr,
          matchesToday: db.store.count('matches', (m) => m.accountId === a.id && m.startedAt >= since), actionsToday: acts.length,
        };
      }),
      recent: db.store.find('aiActions').sort((x, y) => y.at.localeCompare(x.at)).slice(0, 60).map((x) => ({ ...x, club: (db.store.get('clubs', (db.store.get('accounts', x.accountId) || {}).clubId) || {}).name })),
    };
  }
  async function setOn({ id, on, all } = {}) {
    if (all != null) { enabled = !!all; return status(); }
    await db.store.transaction((tx) => { const a = tx.get('accounts', String(id)); if (!a || a.role !== 'ai') throw new GameError('not_found', 'No such AI manager.', 404); tx.update('accounts', a.id, { aiOn: !!on }); });
    return status();
  }

  function startTimer(ms) { if (ms < 1e8) timer = setInterval(() => tick().catch((e) => log.error('[ai] tick', e)), ms); }
  return { PEOPLE, ensure, tick, stepFor, status, setOn, startTimer, stop: () => clearInterval(timer), actions: { playMatch, train, trade, chat, post, daily }, accounts };
}

module.exports = { createAiManagers, PEOPLE };
