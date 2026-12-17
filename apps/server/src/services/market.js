// Transfers (group 5): the market, selling, packs, the agent's pick, offers between managers,
// auctions and deadline day. Rules are in @volta/game-core rules/market.js.
//
// No duplicate players: every deal moves the one player record with roster.moveTx. The house
// lists free agents, packs and the agent take free agents, quick-sells and AI-club buys give
// players back to the free agents. New players are only made when nobody fitting is free.
//
// Live pushes (to the people involved): market.sold, offer.new, offer.update, auction.live,
// auction.bid, auction.end. Inbox notes go out for anything that needs the manager.
const { GameError } = require('@volta/db');
const { addCoinsTx } = require('@volta/db/src/coins');
const { newId } = require('@volta/db/src/ids');
const core = require('@volta/game-core');
const { economy } = core;
// PlayStyle names for listings and auctions: 'Curler', 'Rocket+' (Plus is the stronger version)
const psNames = (keys) => (keys || []).map((k) => { const b = String(k).replace(/\+$/, ''); const d = require('@volta/game-core').playstyles.BY_KEY.get(b); return (d ? d.name : b) + (String(k).endsWith('+') ? '+' : ''); });
const { players: P, market: MK, plans, match: M } = core;

const fail = (reason, code = 'not_allowed') => { throw new GameError(code, reason); };
const must = (r) => { if (!r.ok) fail(r.reason); return r; };
const HOUR = 3600_000;
const iso = (t) => new Date(t).toISOString();

function createMarketService({ db, live, club: CS, roster, rng = Math.random, now = () => Date.now(), log = console, tickMs = 1000 }) {
  const views = new Map();   // listing id -> times opened (kept in memory: no disk write per look)
  const act = (account, key, fn) => CS.act(account, key, fn);
  const squad = (tx, clubId) => CS.squadOf(tx, clubId);
  const clubName = (tx, id) => { if (!id) return 'Fourside market'; const c = tx.get('clubs', id); return c ? c.name : 'A club'; };
  const push = (accountId, event) => { if (accountId) live.toAccount(accountId, event); };
  const note = (tx, clubId, n) => { const c = tx.get('clubs', clubId); if (c && c.accountId) db.notifications.addTx(tx, c.accountId, n); };
  const aiClub = (seed) => M.OPPONENTS[Math.abs([...String(seed)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7)) % M.OPPONENTS.length][0];

  function windowOpen() { const w = MK.windowState(now()); if (!w.open) fail(`The transfer window is shut until ${new Date(w.opensAt).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', weekday: 'long', hour: 'numeric', minute: '2-digit' })}.`, 'window_shut'); return w; }
  function liveMatch(tx, clubId) { return tx.findOne('matches', (m) => m.status === 'live' && (m.clubId === clubId || m.awayClubId === clubId)); }
  function mine(tx, club, playerId) {
    const p = tx.get('players', String(playerId || ''));
    if (!p || p.clubId !== club.id || p.academy) fail('That player isn\'t in your first team.', 'no_player');
    return p;
  }
  const room = (tx, club, coming) => { if (!MK.roomFor(squad(tx, club.id), coming)) fail(`Your first team is full (${MK.MARKET.SQUAD_MAX} players). Sell or release someone first.`, 'squad_full'); };
  const lock = (tx, p, kind, id) => tx.update('players', p.id, { lock: { kind, id } });
  const unlock = (tx, playerId) => { const p = tx.get('players', playerId); if (p && p.lock) tx.update('players', p.id, { lock: null }); };

  // ─── cards ───
  function card(tx, l, club) {
    const p = tx.get('players', l.playerId);
    if (!p) return null;
    const v = P.view(p, now());
    return {
      id: l.id, playerId: p.id, name: v.name, pos: v.pos, role: v.role, ovr: v.ovr, rarity: v.rarity, age: v.age, country: v.country, stats: v.stats,
      potential: v.potential, level: v.level, playstyles: v.playstyles, psNames: psNames(v.playstyles), price: priceOf(tx, l), was: priceOf(tx, l) !== l.price ? l.price : null, value: v.value, deal: Math.round((1 - priceOf(tx, l) / v.value) * 100),
      seller: l.sellerClubId ? clubName(tx, l.sellerClubId) : 'Fourside market', house: !l.sellerClubId, mine: club && l.sellerClubId === club.id,
      expiresAt: l.expiresAt, leftMs: Math.max(0, Date.parse(l.expiresAt) - now()), watched: !!(club && (club.watch || []).includes(l.id)),
      views: views.get(l.id) || 0, createdAt: l.createdAt,
    };
  }

  // ─── the market list ───
  const market = (account, q = {}) => act(account, null, (tx, club) => {
    const qs = String(q.q || '').trim().toLowerCase();
    const max = Number(q.max) || 0;
    let list = tx.find('listings', (l) => l.status === 'active').map((l) => card(tx, l, club)).filter(Boolean)
      .filter((x) => (!q.pos || q.pos === 'all' || x.pos === q.pos) && (!q.rarity || q.rarity === 'all' || x.rarity === q.rarity) && (!max || x.price < max) && (!qs || x.name.toLowerCase().includes(qs)));
    const sorts = { new: (a, b) => b.createdAt.localeCompare(a.createdAt), cheap: (a, b) => a.price - b.price, ovr: (a, b) => b.ovr - a.ovr, deals: (a, b) => a.price / a.value - b.price / b.value, ending: (a, b) => a.leftMs - b.leftMs };
    list.sort(sorts[q.sort] || sorts.new);
    const count = list.length;
    list = list.slice(0, 60);
    // Search also shows players other managers own: not for sale, but you can make an offer.
    const owned = qs.length > 1 ? tx.find('players', (p) => p.clubId && p.clubId !== club.id && !p.academy && String(p.nickname || p.name).toLowerCase().includes(qs))
      .filter((p) => { const c = tx.get('clubs', p.clubId); return c && c.accountId; }).slice(0, 12)
      .map((p) => ({ playerId: p.id, name: p.nickname || p.name, pos: p.pos, ovr: P.ovr(p), rarity: p.rarity, ownerClubId: p.clubId, owner: clubName(tx, p.clubId), listed: !!p.lock })) : [];
    return { window: MK.windowState(now()), count, listings: list, owned, coins: club.coins, myListings: tx.find('listings', (l) => l.status === 'active' && l.sellerClubId === club.id).length, listingLimit: MK.listingLimit(club) };
  });

  const listing = (account, id) => act(account, null, (tx, club) => {
    const l = tx.get('listings', String(id || ''));
    if (!l) fail('That listing is gone.', 'not_found');
    if (l.status === 'active') views.set(l.id, (views.get(l.id) || 0) + 1);
    return { listing: { ...card(tx, l, club), status: l.status }, bounds: MK.bounds(tx.get('players', l.playerId)), tax: MK.taxRate() };
  });

  // ─── buying ───
  // a Flash Sale (group 7 live events) cuts house prices for a while
  let houseCut = () => 0;
  const priceOf = (tx, l) => (l.sellerClubId ? l.price : Math.round(l.price * (1 - houseCut(tx) / 100)));

  const buy = (account, { listingId } = {}, key) => act(account, key, (tx, club) => {
    windowOpen();
    const l = tx.get('listings', String(listingId || ''));
    if (!l || l.status !== 'active' || Date.parse(l.expiresAt) <= now()) fail('Someone got there first, or the listing ended.', 'gone');
    if (l.sellerClubId === club.id) fail('That\'s your own listing.');
    room(tx, club, 1);
    const p = tx.get('players', l.playerId);
    const price = priceOf(tx, l);
    addCoinsTx(tx, club.id, -price, l.sellerClubId ? 'market:buy' : 'market:house', { refType: 'listing', refId: l.id });
    if (l.sellerClubId) {
      addCoinsTx(tx, l.sellerClubId, MK.sellerGets(l.price), 'market:sale', { refType: 'listing', refId: l.id });
      note(tx, l.sellerClubId, { kind: 'market', title: `${p.name} sold`, body: `${club.name} paid ${l.price.toLocaleString('en')} MW. You get ${MK.sellerGets(l.price).toLocaleString('en')} MW after the 5% tax.` });
    }
    roster.moveTx(tx, p.id, club.id, { via: l.sellerClubId ? 'listing' : 'house', price });
    tx.update('listings', l.id, { status: 'sold', buyerClubId: club.id, soldAt: iso(now()) });
    CS.trackTx(tx, club.id, 'market_buy');
    const seller = l.sellerClubId && tx.get('clubs', l.sellerClubId);
    return { bought: p.name, price, playerId: p.id, coins: tx.get('clubs', club.id).coins, $sellerAccount: seller && seller.accountId };
  }).then((r) => { if (r.$sellerAccount) push(r.$sellerAccount, { t: 'market.sold', name: r.bought, price: r.price }); delete r.$sellerAccount; return r; });

  const watch = (account, { listingId, on = true } = {}) => act(account, null, (tx, club) => {
    const l = tx.get('listings', String(listingId || ''));
    if (!l) fail('That listing is gone.', 'not_found');
    let list = (club.watch || []).filter((id) => id !== l.id);
    if (on) { if (list.length >= MK.MARKET.WATCH_MAX) fail(`Up to ${MK.MARKET.WATCH_MAX} on your watchlist.`); list = [...list, l.id]; }
    tx.update('clubs', club.id, { watch: list });
    return { watching: list.length };
  });
  const watchlist = (account) => act(account, null, (tx, club) => {
    const list = (club.watch || []).map((id) => tx.get('listings', id)).filter((l) => l && l.status === 'active');
    if (list.length !== (club.watch || []).length) tx.update('clubs', club.id, { watch: list.map((l) => l.id) });
    return { watchlist: list.map((l) => card(tx, l, club)).filter(Boolean) };
  });

  // ─── selling ───
  const sellView = (account) => act(account, null, (tx, club) => {
    const lineup = CS.activeSquad(club).lineup;
    const starters = new Set([lineup.gk, ...lineup.outfield]);
    const players = squad(tx, club.id).map((p) => ({ ...P.view(p, now()), ...MK.bounds(p), quickSell: MK.quickSell(p), starter: starters.has(p.id), inDeal: p.lock ? p.lock.kind : null }));
    const mineL = tx.find('listings', (l) => l.sellerClubId === club.id && l.status === 'active').map((l) => card(tx, l, club)).filter(Boolean);
    return { players, listings: mineL, listingLimit: MK.listingLimit(club), fee: MK.MARKET.LISTING_FEE, tax: MK.taxRate(), hours: MK.MARKET.LISTING_HOURS, window: MK.windowState(now()) };
  });

  const list = (account, { playerId, price } = {}, key) => act(account, key, (tx, club) => {
    const p = mine(tx, club, playerId);
    if (p.lock) fail('He\'s already listed or in another deal. Take him off first.');
    if (liveMatch(tx, club.id)) fail('Finish your match first.');
    must(MK.checkPrice(p, Number(price)));
    if (tx.find('listings', (l) => l.sellerClubId === club.id && l.status === 'active').length >= MK.listingLimit(club)) fail(`You have ${MK.listingLimit(club)} listings up, your most. Unlist one, or get more with a plan or the shop.`);
    must(MK.canLetGo(squad(tx, club.id), [p.id]));
    addCoinsTx(tx, club.id, -MK.MARKET.LISTING_FEE, 'market:fee', { refType: 'player', refId: p.id });
    const id = newId();
    tx.insert('listings', id, { playerId: p.id, sellerClubId: club.id, price: Number(price), status: 'active', expiresAt: iso(now() + MK.MARKET.LISTING_HOURS * HOUR), buyerClubId: null, value: P.value(p) });
    lock(tx, p, 'listing', id);
    CS.trackTx(tx, club.id, 'market_sell');
    return { listingId: id, price: Number(price), fee: MK.MARKET.LISTING_FEE, youGet: MK.sellerGets(Number(price)) };
  });

  const unlist = (account, { listingId } = {}) => act(account, null, (tx, club) => {
    const l = tx.get('listings', String(listingId || ''));
    if (!l || l.sellerClubId !== club.id || l.status !== 'active') fail('That listing isn\'t yours or has ended.');
    tx.update('listings', l.id, { status: 'cancelled' });
    unlock(tx, l.playerId);
    return { unlisted: true };
  });

  /** Sell to the house now for 35% of value. He joins the free agents (and may turn up in the house or a pack). */
  const quickSell = (account, { playerId } = {}, key) => act(account, key, (tx, club) => {
    const p = mine(tx, club, playerId);
    if (p.lock) fail('He\'s listed or in another deal. Take him off first.');
    if (liveMatch(tx, club.id)) fail('Finish your match first.');
    must(MK.canLetGo(squad(tx, club.id), [p.id]));
    const amount = MK.quickSell(p);
    addCoinsTx(tx, club.id, amount, 'market:quick_sell', { refType: 'player', refId: p.id });
    roster.moveTx(tx, p.id, null, { via: 'quick_sell', price: amount });
    return { sold: p.name, amount, coins: tx.get('clubs', club.id).coins };
  });

  // ─── packs ───
  const packsView = (account) => act(account, null, (tx, club) => ({
    packs: Object.entries(MK.PACKS).map(([k, pk]) => ({ kind: k, name: pk.name, cost: economy.shopPrice(pk.cost, club), count: pk.count, odds: pk.weights, free: (club.inventory.packs || {})[k] || 0 })),
    room: MK.MARKET.SQUAD_MAX - squad(tx, club.id).length,
    legend: (({ released, cap }) => ({ left: Math.max(0, cap - released), cap }))(roster.legendTx(tx)),
  }));

  const openPack = (account, { kind, free = false } = {}, key) => act(account, key, (tx, club) => {
    const pk = MK.PACKS[kind];
    if (!pk) fail('No such pack.');
    room(tx, club, pk.count);
    const inv = club.inventory.packs || {};
    if (free) {
      if (!inv[kind]) fail(`You don't have a free ${pk.name}.`);
      tx.update('clubs', club.id, { inventory: { ...club.inventory, packs: { ...inv, [kind]: inv[kind] - 1 } } });
    } else {
      addCoinsTx(tx, club.id, -economy.shopPrice(pk.cost, club), `pack:${kind}`);
    }
    const names = roster.namesTx(tx);
    const got = [];
    const exclude = new Set();
    for (let i = 0; i < pk.count; i++) {
      const p = roster.drawTx(tx, { rarity: MK.rollRarity(pk.weights, rng), exclude }, names);
      if (!p) break;
      exclude.add(p.id);
      got.push(roster.moveTx(tx, p.id, club.id, { via: 'pack' }));
    }
    if (got.length < pk.count) {
      // The pool ran dry (only possible once making new players is off): refund the missing share.
      const back = free ? 0 : Math.round(economy.shopPrice(pk.cost, club) * (pk.count - got.length) / pk.count);
      if (back) addCoinsTx(tx, club.id, back, 'market:refund');
      if (!got.length && free) fail('No free agents are left right now. Your pack is safe: try again later.');
    }
    return { kind, cards: got.map((p) => ({ ...P.view(p, now()), quickSell: MK.quickSell(p) })).sort((a, b) => a.ovr - b.ovr), coins: tx.get('clubs', club.id).coins };
  });

  // ─── the agent's daily pick: a free agent held for you for the day ───
  function agentTx(tx, club, { fresh = false } = {}) {
    const day = core.time.lagosDay(now());
    const a = club.agent;
    if (a && a.day === day && !fresh) return a;
    if (a && a.status === 'open') unlock(tx, a.playerId);
    const p = roster.drawTx(tx, { rarity: MK.rollRarity(MK.MARKET.AGENT_MIX, rng) });
    const next = p ? { day, playerId: p.id, price: MK.agentPrice(p), status: 'open' } : { day, playerId: null, price: 0, status: 'none' };
    if (p) lock(tx, p, 'agent', club.id);
    tx.update('clubs', club.id, { agent: next });
    return next;
  }
  function agentOut(tx, a) {
    const p = a.playerId && tx.get('players', a.playerId);
    return { status: a.status, price: a.price, player: p ? P.view(p, now()) : null, value: p ? P.value(p) : 0 };
  }
  const agent = (account) => act(account, null, (tx, club) => agentOut(tx, agentTx(tx, club)));
  const agentAct = (account, { action } = {}, key) => act(account, key, (tx, club) => {
    if (action === 'new') {
      const left = (club.inventory && club.inventory.agentPicks) || 0;
      if (!left) fail('Buy a new agent tip in the shop first.');
      tx.update('clubs', club.id, { inventory: { ...club.inventory, agentPicks: left - 1 } });
      return agentOut(tx, agentTx(tx, tx.get('clubs', club.id), { fresh: true }));
    }
    const a = agentTx(tx, club);
    if (a.status !== 'open') fail('Your agent has nobody for you right now. A new report comes tomorrow.');
    if (action === 'pass') {
      unlock(tx, a.playerId);
      tx.update('clubs', club.id, { agent: { ...a, status: 'passed' } });
      return { status: 'passed' };
    }
    if (action !== 'sign') fail('Sign or pass.');
    room(tx, club, 1);
    addCoinsTx(tx, club.id, -a.price, 'market:agent', { refType: 'player', refId: a.playerId });
    const p = roster.moveTx(tx, a.playerId, club.id, { via: 'agent', price: a.price });
    tx.update('clubs', club.id, { agent: { ...a, status: 'signed' } });
    CS.trackTx(tx, club.id, 'market_buy');
    return { status: 'signed', player: P.view(p, now()), price: a.price };
  });

  // ─── offers between managers ───
  function offerOut(tx, o, club) {
    const pv = (id) => { const p = tx.get('players', id); return p ? { id, name: p.nickname || p.name, pos: p.pos, ovr: P.ovr(p), rarity: p.rarity, value: P.value(p) } : { id, gone: true }; };
    return { id: o.id, from: clubName(tx, o.fromClubId), to: clubName(tx, o.toClubId), fromClubId: o.fromClubId, toClubId: o.toClubId, mine: o.fromClubId === club.id, give: o.give.map(pv), want: o.want.map(pv), coins: o.coins, ask: o.ask || 0, status: o.status, expiresAt: o.expiresAt, counterOf: o.counterOf || null, createdAt: o.createdAt };
  }
  const offers = (account) => act(account, null, (tx, club) => {
    const all = tx.find('offers', (o) => o.fromClubId === club.id || o.toClubId === club.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 40);
    return { incoming: all.filter((o) => o.toClubId === club.id).map((o) => offerOut(tx, o, club)), sent: all.filter((o) => o.fromClubId === club.id).map((o) => offerOut(tx, o, club)) };
  });

  function checkOfferTx(tx, fromClub, toClub, give, want, coins) {
    if (!toClub || !toClub.accountId) fail('Offers go to other managers only.');
    if (toClub.id === fromClub.id) fail('That\'s your own club.');
    give = [...new Set((give || []).map(String))]; want = [...new Set((want || []).map(String))];
    const gp = give.map((id) => mine(tx, fromClub, id));
    const wp = want.map((id) => { const p = tx.get('players', id); if (!p || p.clubId !== toClub.id || p.academy) fail('One of those players isn\'t at their club any more.'); return p; });
    for (const p of [...gp, ...wp]) if (p.lock) fail(`${p.name} is in another deal right now.`);
    const value = (xs) => xs.reduce((t, p) => t + P.value(p), 0);
    must(MK.checkOffer({ give, want, coins, giveValue: value(gp), wantValue: value(wp) }));
    return { give, want, gp, wp };
  }

  // A counter that asks for coins: you hand over your players and they pay. Same bounds as a listing.
  function checkAskTx(tx, fromClub, toClub, give, ask) {
    if (!toClub || !toClub.accountId) fail('Offers go to other managers only.');
    give = [...new Set((give || []).map(String))];
    if (!give.length || give.length > MK.MARKET.OFFER_MAX_PLAYERS) fail('Pick your players for the counter-offer.');
    const gp = give.map((id) => mine(tx, fromClub, id));
    for (const p of gp) if (p.lock) fail(`${p.name} is in another deal right now.`);
    const value = gp.reduce((t, p) => t + P.value(p), 0);
    if (!Number.isInteger(ask) || ask <= 0) fail('Coins must be a whole number.');
    if (ask > value * MK.MARKET.MAX_RATIO) fail('That\'s far more than they\'re worth. Ask for less.');
    if (ask < value * MK.MARKET.MIN_RATIO) fail(`Ask for at least ${Math.ceil(value * MK.MARKET.MIN_RATIO)} MW.`);
    return { give, want: [], gp, wp: [] };
  }

  const offer = (account, { toClubId, give = [], want = [], coins = 0 } = {}, key) => act(account, key, (tx, club) => {
    const to = tx.get('clubs', String(toClubId || ''));
    const c = checkOfferTx(tx, club, to, give, want, Number(coins));
    if (club.coins < Number(coins)) fail('You don\'t have that many coins.', 'not_enough_coins');
    if (tx.find('offers', (o) => o.fromClubId === club.id && o.status === 'open').length >= MK.MARKET.OFFERS_OPEN_MAX) fail(`You have ${MK.MARKET.OFFERS_OPEN_MAX} offers waiting. Cancel one first.`);
    const id = newId();
    const o = tx.insert('offers', id, { fromClubId: club.id, toClubId: to.id, give: c.give, want: c.want, coins: Number(coins), status: 'open', expiresAt: iso(now() + MK.MARKET.OFFER_HOURS * HOUR) });
    db.notifications.addTx(tx, to.accountId, { kind: 'offer', title: `${club.name} made an offer`, body: `For ${c.wp.map((p) => p.name).join(', ')}${Number(coins) ? `: ${Number(coins).toLocaleString('en')} MW` : ''}${c.gp.length ? `${Number(coins) ? ' and' : ':'} ${c.gp.map((p) => p.name).join(', ')}` : ''}.`, link: '/lounge?tab=offers' });
    return { offer: offerOut(tx, o, club), $to: to.accountId };
  }).then((r) => { push(r.$to, { t: 'offer.new', offerId: r.offer.id }); delete r.$to; return r; });

  function openOfferTx(tx, club, offerId, side) {
    const o = tx.get('offers', String(offerId || ''));
    if (!o || o[side] !== club.id) fail('No such offer.', 'not_found');
    if (o.status !== 'open') fail('That offer is closed.');
    if (Date.parse(o.expiresAt) <= now()) { tx.update('offers', o.id, { status: 'expired' }); fail('That offer has run out.'); }
    return o;
  }

  const accept = (account, { offerId } = {}, key) => act(account, key, (tx, club) => {
    windowOpen();
    const o = openOfferTx(tx, club, offerId, 'toClubId');
    const from = tx.get('clubs', o.fromClubId);
    const c = o.ask ? checkAskTx(tx, from, club, o.give, o.ask) : checkOfferTx(tx, from, club, o.give, o.want, o.coins);
    must(MK.canLetGo(squad(tx, club.id), c.want));
    if (c.give.length) must(MK.canLetGo(squad(tx, from.id), c.give));
    if (!MK.roomFor(squad(tx, club.id), c.give.length, c.want.length)) fail(`Your first team would go over ${MK.MARKET.SQUAD_MAX}.`, 'squad_full');
    if (!MK.roomFor(squad(tx, from.id), c.want.length, c.give.length)) fail(`${from.name}'s first team would go over ${MK.MARKET.SQUAD_MAX}.`, 'squad_full');
    if (liveMatch(tx, club.id) || liveMatch(tx, from.id)) fail('One of you is in a match. Try again after it.');
    if (o.coins) {
      if (tx.get('clubs', from.id).coins < o.coins) { tx.update('offers', o.id, { status: 'failed' }); fail(`${from.name} doesn't have the coins any more. The offer is off.`, 'not_enough_coins'); }
      addCoinsTx(tx, from.id, -o.coins, 'market:offer_paid', { refType: 'offer', refId: o.id });
      addCoinsTx(tx, club.id, MK.sellerGets(o.coins), 'market:offer_sale', { refType: 'offer', refId: o.id });
    }
    if (o.ask) {
      if (club.coins < o.ask) fail('You don\'t have that many coins.', 'not_enough_coins');
      addCoinsTx(tx, club.id, -o.ask, 'market:offer_paid', { refType: 'offer', refId: o.id });
      addCoinsTx(tx, from.id, MK.sellerGets(o.ask), 'market:offer_sale', { refType: 'offer', refId: o.id });
    }
    const wantValue = c.wp.reduce((t, p) => t + P.value(p), 0) || 1, giveValue = c.gp.reduce((t, p) => t + P.value(p), 0) || 1;
    for (const p of c.wp) roster.moveTx(tx, p.id, from.id, { via: 'offer', price: Math.round(o.coins * P.value(p) / wantValue) });
    for (const p of c.gp) roster.moveTx(tx, p.id, club.id, { via: 'offer', price: Math.round((o.ask || 0) * P.value(p) / giveValue) });
    tx.update('offers', o.id, { status: 'accepted', closedAt: iso(now()) });
    // Other open offers that named any of these players can't happen now.
    const moved = new Set([...c.give, ...c.want]);
    for (const x of tx.find('offers', (x) => x.status === 'open' && x.id !== o.id && [...x.give, ...x.want].some((id) => moved.has(id)))) tx.update('offers', x.id, { status: 'failed' });
    db.notifications.addTx(tx, from.accountId, { kind: 'offer', title: `${club.name} accepted your offer`, body: o.ask ? `You get ${MK.sellerGets(o.ask).toLocaleString('en')} MW for ${c.gp.map((p) => p.name).join(', ')}.` : `${c.wp.map((p) => p.name).join(', ')} ${c.wp.length > 1 ? 'have' : 'has'} joined you.` });
    return { accepted: true, coins: tx.get('clubs', club.id).coins, $from: from.accountId };
  }).then((r) => { push(r.$from, { t: 'offer.update', offerId, status: 'accepted' }); delete r.$from; return r; });

  const decline = (account, { offerId } = {}) => act(account, null, (tx, club) => {
    const o = openOfferTx(tx, club, offerId, 'toClubId');
    tx.update('offers', o.id, { status: 'declined', closedAt: iso(now()) });
    note(tx, o.fromClubId, { kind: 'offer', title: `${club.name} turned down your offer`, body: null });
    return { declined: true };
  });
  const cancel = (account, { offerId } = {}) => act(account, null, (tx, club) => {
    const o = openOfferTx(tx, club, offerId, 'fromClubId');
    tx.update('offers', o.id, { status: 'cancelled', closedAt: iso(now()) });
    return { cancelled: true };
  });
  /** Answer with your own terms: the old offer closes as countered and a new one goes back the other way. */
  const counter = (account, { offerId, give = [], want = [], coins = 0, ask = 0 } = {}, key) => act(account, key, (tx, club) => {
    const o = openOfferTx(tx, club, offerId, 'toClubId');
    const back = tx.get('clubs', o.fromClubId);
    ask = Number(ask) || 0;
    const c = ask ? checkAskTx(tx, club, back, give, ask) : checkOfferTx(tx, club, back, give, want, Number(coins));
    if (!ask && club.coins < Number(coins)) fail('You don\'t have that many coins.', 'not_enough_coins');
    tx.update('offers', o.id, { status: 'countered', closedAt: iso(now()) });
    const id = newId();
    const n = tx.insert('offers', id, { fromClubId: club.id, toClubId: back.id, give: c.give, want: c.want, coins: ask ? 0 : Number(coins), ...(ask ? { ask } : {}), status: 'open', expiresAt: iso(now() + MK.MARKET.OFFER_HOURS * HOUR), counterOf: o.id });
    db.notifications.addTx(tx, back.accountId, { kind: 'offer', title: `${club.name} came back with a counter-offer`, body: null, link: '/lounge?tab=offers' });
    return { offer: offerOut(tx, n, club) };
  });

  // ─── auctions (daily host/join limits by plan) ───
  function auctionOut(tx, a, club) {
    const p = tx.get('players', a.playerId);
    return {
      id: a.id, status: a.status, need: a.need, joinedCount: a.joined.length, joined: club ? a.joined.includes(club.id) : false, mine: club ? a.sellerClubId === club.id : false,
      seller: clubName(tx, a.sellerClubId), minutes: a.minutes, start: a.start, bid: a.bid, nextBid: MK.nextBid(a), leading: club ? a.bidderClubId === club.id : false,
      leader: a.bidderClubId ? clubName(tx, a.bidderClubId) : null, endsAt: a.endsAt, leftMs: a.endsAt ? Math.max(0, Date.parse(a.endsAt) - now()) : null,
      player: p ? { id: p.id, name: p.nickname || p.name, pos: p.pos, ovr: P.ovr(p), rarity: p.rarity, age: p.age, value: P.value(p), stats: p.stats, playstyles: p.playstyles || [], psNames: psNames(p.playstyles) } : null,
    };
  }
  const auctions = (account) => act(account, null, (tx, club) => ({
    auctions: tx.find('auctions', (a) => ['gathering', 'live'].includes(a.status) || (a.sellerClubId === club.id && Date.parse(a.updatedAt) > now() - 86400_000)).map((a) => auctionOut(tx, a, club)),
    perk: (() => { const k = quota(club); return { ok: k.host > 0, viaFreeTry: false, host: k.host === Infinity ? null : k.host, join: k.join === Infinity ? null : k.join, hostLeft: k.hostLeft, joinLeft: k.joinLeft }; })(), options: { need: MK.AUCTION.NEED, minutes: MK.AUCTION.MINUTES, step: MK.AUCTION.MIN_STEP },
  }));
  // Daily auction limits by plan: Free can't host and joins one a day; Club 3, Pro 10, Legend unlimited.
  function quota(club) {
    const day = core.time.lagosDay(now()), q = club.auctionDay && club.auctionDay.day === day ? club.auctionDay : { day, hosted: 0, joined: 0 };
    const host = plans.limit(club, 'auctionHostsPerDay'), join = plans.limit(club, 'auctionJoinsPerDay');
    const left = (lim, used) => (lim === Infinity ? null : Math.max(0, lim - used));
    return { q, host, join, hostLeft: left(host, q.hosted), joinLeft: left(join, q.joined) };
  }
  function usePerkTx(tx, club, kind) {
    const k = quota(club);
    if (kind === 'host') {
      if (!k.host) fail('Hosting auctions comes with Club and above.', 'plan_needed');
      if (k.hostLeft === 0) fail(`You've hosted ${k.host} auctions today, the most on your plan. More tomorrow.`, 'limit');
    } else if (k.joinLeft === 0) fail(k.join === 1 ? 'Free managers join one auction a day. Club and above join more.' : `You've joined ${k.join} auctions today, the most on your plan. More tomorrow.`, 'limit');
    tx.update('clubs', club.id, { auctionDay: { ...k.q, [kind === 'host' ? 'hosted' : 'joined']: k.q[kind === 'host' ? 'hosted' : 'joined'] + 1 } });
    return { viaFreeTry: false };
  }
  const audience = (tx, a) => [a.sellerClubId, ...a.joined].map((id) => tx.get('clubs', id)).filter((c) => c && c.accountId).map((c) => c.accountId);

  const auctionStart = (account, { playerId, need, minutes, start } = {}, key) => act(account, key, (tx, club) => {
    windowOpen();
    const p = mine(tx, club, playerId);
    if (p.lock) fail('He\'s listed or in another deal. Take him off first.');
    if (liveMatch(tx, club.id)) fail('Finish your match first.');
    const s = start == null ? Math.round(P.value(p) * MK.AUCTION.START_DEFAULT / 10) * 10 : Number(start);
    must(MK.checkAuction({ need: Number(need), minutes: Number(minutes), start: s }, p));
    if (tx.find('auctions', (a) => a.sellerClubId === club.id && ['gathering', 'live'].includes(a.status)).length >= MK.AUCTION.MAX_LIVE_PER_CLUB) fail(`Up to ${MK.AUCTION.MAX_LIVE_PER_CLUB} auctions at once.`);
    must(MK.canLetGo(squad(tx, club.id), [p.id]));
    const r = usePerkTx(tx, club, 'host');
    const id = newId();
    const a = tx.insert('auctions', id, { playerId: p.id, sellerClubId: club.id, need: Number(need), minutes: Number(minutes), start: s, status: 'gathering', joined: [], bid: 0, bidderClubId: null, endsAt: null, gatherUntil: iso(now() + MK.AUCTION.GATHER_HOURS * HOUR) });
    lock(tx, p, 'auction', id);
    return { auction: auctionOut(tx, a, club), freeTry: r.viaFreeTry };
  });

  const auctionJoin = (account, { auctionId } = {}) => act(account, null, (tx, club) => {
    const a = tx.get('auctions', String(auctionId || ''));
    if (!a || !['gathering', 'live'].includes(a.status)) fail('That auction has ended.', 'gone');
    if (a.sellerClubId === club.id) fail('It\'s your auction.');
    if (a.joined.includes(club.id)) return { auction: auctionOut(tx, a, club) };
    if (a.status === 'live') fail('Bidding has started: it\'s too late to join.');
    const r = usePerkTx(tx, club, 'join');
    const joined = [...a.joined, club.id];
    const goes = joined.length >= a.need;
    tx.update('auctions', a.id, { joined, ...(goes ? { status: 'live', endsAt: iso(now() + a.minutes * 60_000) } : {}) });
    const b = tx.get('auctions', a.id);
    return { auction: auctionOut(tx, b, club), freeTry: r.viaFreeTry, $live: goes ? audience(tx, b) : null };
  }).then((r) => { if (r.$live) for (const acc of r.$live) push(acc, { t: 'auction.live', auctionId: r.auction.id, endsAt: r.auction.endsAt }); delete r.$live; return r; });

  const auctionLeave = (account, { auctionId } = {}) => act(account, null, (tx, club) => {
    const a = tx.get('auctions', String(auctionId || ''));
    if (!a || a.status !== 'gathering' || !a.joined.includes(club.id)) fail('You can only leave before bidding starts.');
    tx.update('auctions', a.id, { joined: a.joined.filter((id) => id !== club.id) });
    return { left: true };
  });

  const auctionCancel = (account, { auctionId } = {}) => act(account, null, (tx, club) => {
    const a = tx.get('auctions', String(auctionId || ''));
    if (!a || a.sellerClubId !== club.id || a.status !== 'gathering') fail('You can only call it off before bidding starts.');
    tx.update('auctions', a.id, { status: 'cancelled' });
    unlock(tx, a.playerId);
    return { cancelled: true };
  });

  /** A bid holds your coins until someone outbids you (then they come straight back). */
  const bid = (account, { auctionId, amount } = {}, key) => act(account, key, (tx, club) => {
    const a = tx.get('auctions', String(auctionId || ''));
    if (!a || a.status !== 'live' || Date.parse(a.endsAt) <= now()) fail('Bidding has closed.', 'gone');
    if (a.sellerClubId === club.id) fail('You can\'t bid on your own auction.');
    if (!a.joined.includes(club.id)) fail('Join the auction first.');
    const amt = Number(amount);
    if (!Number.isInteger(amt) || amt < MK.nextBid(a)) fail(`Bid at least ${MK.nextBid(a).toLocaleString('en')} MW.`);
    if (a.bidderClubId !== club.id) room(tx, club, 1);
    if (a.bidderClubId) addCoinsTx(tx, a.bidderClubId, a.bid, 'market:refund', { refType: 'auction', refId: a.id });
    addCoinsTx(tx, club.id, -amt, 'market:auction_hold', { refType: 'auction', refId: a.id });
    const endsAt = iso(MK.afterBidEnds(Date.parse(a.endsAt), now()));
    if (a.bidderClubId && a.bidderClubId !== club.id) note(tx, a.bidderClubId, { kind: 'market', title: 'You were outbid', body: `${clubName(tx, club.id)} bid ${amt.toLocaleString('en')} MW. Your coins are back.` });
    tx.update('auctions', a.id, { bid: amt, bidderClubId: club.id, endsAt, bids: (a.bids || 0) + 1 });
    const b = tx.get('auctions', a.id);
    return { auction: auctionOut(tx, b, club), coins: tx.get('clubs', club.id).coins, $aud: audience(tx, b) };
  }).then((r) => { for (const acc of r.$aud) push(acc, { t: 'auction.bid', auctionId: r.auction.id, bid: r.auction.bid, leader: r.auction.leader, endsAt: r.auction.endsAt }); delete r.$aud; return r; });

  function endAuctionTx(tx, a) {
    const p = tx.get('players', a.playerId);
    if (a.bidderClubId) {
      addCoinsTx(tx, a.sellerClubId, MK.sellerGets(a.bid), 'market:auction_sale', { refType: 'auction', refId: a.id });
      roster.moveTx(tx, a.playerId, a.bidderClubId, { via: 'auction', price: a.bid });
      tx.update('auctions', a.id, { status: 'sold' });
      CS.trackTx(tx, a.bidderClubId, 'market_buy');
      note(tx, a.sellerClubId, { kind: 'market', title: `${p.name} sold at auction`, body: `${clubName(tx, a.bidderClubId)} won with ${a.bid.toLocaleString('en')} MW. You get ${MK.sellerGets(a.bid).toLocaleString('en')} MW after tax.` });
      note(tx, a.bidderClubId, { kind: 'market', title: `You won ${p.name}`, body: `${a.bid.toLocaleString('en')} MW. He's in your squad.` });
    } else {
      unlock(tx, a.playerId);
      tx.update('auctions', a.id, { status: 'unsold' });
      note(tx, a.sellerClubId, { kind: 'market', title: `No bids for ${p.name}`, body: 'He stays with you.' });
    }
    return audience(tx, tx.get('auctions', a.id));
  }

  // ─── the market tick: endings every second, the house and AI clubs every 5 minutes ───
  let lastSlow = 0;
  async function tick() {
    const t = now();
    const due = db.store.find('auctions', (a) => (a.status === 'live' && Date.parse(a.endsAt) <= t) || (a.status === 'gathering' && a.gatherUntil && Date.parse(a.gatherUntil) <= t));
    for (const a0 of due) {
      const r = await db.store.transaction((tx) => {
        const a = tx.get('auctions', a0.id);
        if (a.status === 'gathering') { tx.update('auctions', a.id, { status: 'cancelled' }); unlock(tx, a.playerId); note(tx, a.sellerClubId, { kind: 'market', title: 'Auction called off', body: `Not enough managers joined in ${MK.AUCTION.GATHER_HOURS} hours.` }); return null; }
        if (a.status !== 'live' || Date.parse(a.endsAt) > now()) return null;
        return { aud: endAuctionTx(tx, a), a: tx.get('auctions', a.id) };
      }).catch((e) => { log.error('[market] auction end failed:', e); return null; });
      if (r) for (const acc of r.aud) push(acc, { t: 'auction.end', auctionId: r.a.id, status: r.a.status, bid: r.a.bid });
    }
    if (t - lastSlow >= 5 * 60_000) { lastSlow = t; await slowTick().catch((e) => log.error('[market] tick failed:', e)); }
  }

  /** Expire listings and offers, AI clubs buy bargains, watchlist alerts, the house restocks. */
  async function slowTick() {
    const t = now();
    const w = MK.windowState(t);
    return db.store.transaction((tx) => {
      const out = { expired: 0, aiBought: 0, stocked: 0, offersExpired: 0, alerts: 0 };
      for (const l of tx.find('listings', (x) => x.status === 'active')) {
        const p = tx.get('players', l.playerId);
        if (Date.parse(l.expiresAt) <= t || !p) {
          tx.update('listings', l.id, { status: 'expired' }); unlock(tx, l.playerId); out.expired++;
          if (l.sellerClubId && p) note(tx, l.sellerClubId, { kind: 'market', title: `${p.name} didn't sell`, body: 'The listing ended. List him again at a new price, or quick-sell.' });
          continue;
        }
        if (w.open && MK.aiBuys(l, P.value(p), t, rng, w.deadlineDay)) {
          addCoinsTx(tx, l.sellerClubId, MK.sellerGets(l.price), 'market:sale', { refType: 'listing', refId: l.id });
          const who = aiClub(l.id);
          roster.moveTx(tx, p.id, null, { via: 'ai_club', price: l.price });   // AI clubs aren't real yet: he goes back to the free agents
          tx.update('listings', l.id, { status: 'sold', buyerClubId: null, buyerName: who, soldAt: iso(t) });
          note(tx, l.sellerClubId, { kind: 'market', title: `${p.name} sold`, body: `${who} (AI club) paid ${l.price.toLocaleString('en')} MW. You get ${MK.sellerGets(l.price).toLocaleString('en')} MW after tax.` });
          out.aiBought++;
          continue;
        }
        if (!l.alerted && Date.parse(l.expiresAt) - t <= HOUR) {
          for (const c of tx.find('clubs', (c) => (c.watch || []).includes(l.id))) { db.notifications.addTx(tx, c.accountId, { kind: 'market', title: `${p.name}: under an hour left`, body: `${l.price.toLocaleString('en')} MW on the market.` }); out.alerts++; }
          tx.update('listings', l.id, { alerted: true });
        }
      }
      for (const o of tx.find('offers', (o) => o.status === 'open' && Date.parse(o.expiresAt) <= t)) { tx.update('offers', o.id, { status: 'expired' }); out.offersExpired++; }
      // The house: keep the market stocked from the free agents (making new players only if none fit).
      const target = w.deadlineDay ? MK.MARKET.DEADLINE_HOUSE_TARGET : MK.MARKET.HOUSE_TARGET;
      const have = tx.find('listings', (l) => l.status === 'active' && !l.sellerClubId).length;
      const names = roster.namesTx(tx);
      for (let i = have; i < target; i++) {
        const p = roster.drawTx(tx, { rarity: MK.rollRarity(MK.MARKET.HOUSE_MIX, rng) }, names);
        if (!p) break;
        const id = newId();
        tx.insert('listings', id, { playerId: p.id, sellerClubId: null, price: MK.housePrice(p, rng), status: 'active', expiresAt: iso(t + MK.houseHours(rng) * HOUR), buyerClubId: null, value: P.value(p) });
        lock(tx, p, 'listing', id);
        out.stocked++;
      }
      return out;
    });
  }

  // ─── deadline day page: the clock, numbers, rumours, deals done ───
  const deadline = (account) => act(account, null, (tx) => {
    const t = now();
    const recent = tx.find('sales', (s) => Date.parse(s.createdAt) > t - 7 * 86400_000 && ['listing', 'house', 'offer', 'auction', 'ai_club'].includes(s.via)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const name = (id, fallback) => (id ? clubName(tx, id) : fallback);
    const deals = recent.slice(0, 12).map((s) => ({ player: s.name, from: name(s.fromClubId, 'Fourside market'), to: s.via === 'ai_club' ? 'AI club' : name(s.toClubId, 'Free agents'), price: s.price, via: s.via, at: s.createdAt }));
    const big = tx.find('listings', (l) => l.status === 'active').map((l) => ({ l, p: tx.get('players', l.playerId) })).filter((x) => x.p).sort((a, b) => b.l.price - a.l.price).slice(0, 3);
    const rumours = [
      ...big.map(({ l, p }) => ({ who: 'Market', text: `${p.name} (${p.rarity}, ${p.pos}) is up for ${l.price.toLocaleString('en')} MW. ${MK.windowState(t).deadlineDay ? 'Clubs are circling before the deadline.' : 'Scouts are watching.'}` })),
      ...recent.filter((s) => s.price >= 1000).slice(0, 3).map((s) => ({ who: 'Agents', text: `${s.name} moved for ${s.price.toLocaleString('en')} MW. Expect more deals at that level.` })),
    ];
    return {
      window: MK.windowState(t),
      counts: { listed: tx.find('listings', (l) => l.status === 'active').length, dealsToday: recent.filter((s) => core.time.lagosDay(Date.parse(s.createdAt)) === core.time.lagosDay(t)).length, dealsWeek: recent.length, biggest: recent.reduce((m, s) => Math.max(m, s.price), 0) },
      rumours, deals,
    };
  });

  // ─── market watch bot: deals that look like passing coins between accounts ───
  async function marketWatch() {
    const t = now();
    const day = core.time.lagosDay(t);
    const sales = db.store.find('sales', (s) => Date.parse(s.createdAt) > t - 86400_000 && s.fromClubId && s.toClubId && ['listing', 'offer', 'auction'].includes(s.via));
    let raised = 0;
    const pairs = new Map();
    for (const s of sales) {
      const k = [s.fromClubId, s.toClubId].sort().join(':');
      pairs.set(k, (pairs.get(k) || 0) + 1);
      if (s.value && s.price >= s.value * MK.MARKET.PUSH_RATIO) {
        const c = db.store.get('clubs', s.toClubId);
        await db.moderation.flag({ actor: 'bot:market', kind: 'coins', accountId: c && c.accountId, summary: `${s.name} sold for ${s.price} MW, ${Math.round(s.price / s.value * 10) / 10}x his value`, data: { type: 'market_push', saleId: s.id }, dayKey: `market_push:${s.id}` }).catch(() => {});
        raised++;
      }
    }
    for (const [k, n] of pairs) if (n >= 3) {
      const [a, b] = k.split(':');
      const ca = db.store.get('clubs', a);
      await db.moderation.flag({ actor: 'bot:market', kind: 'coins', accountId: ca && ca.accountId, summary: `${n} deals in a day between the same two clubs`, data: { type: 'market_pair', clubs: [a, b] }, dayKey: `market_pair:${k}:${day}` }).catch(() => {});
      raised++;
    }
    return { checked: sales.length, raised };
  }

  const timer = setInterval(() => { tick().catch((e) => log.error('[market]', e)); }, tickMs);
  timer.unref();

  return {
    market, listing, buy, watch, watchlist, sellView, list, unlist, quickSell, packsView, openPack, agent, agentAct,
    offers, offer, accept, decline, cancel, counter, auctions, auctionStart, auctionJoin, auctionLeave, auctionCancel, bid, deadline,
    tick, slowTick, marketWatch,
    setHouseCut: (fn) => { houseCut = fn; },
    stop: () => clearInterval(timer),
    jobs: [{ name: 'market-watch', everyMinutes: 60, about: 'Market watch bot: deals that pass coins between accounts', run: () => marketWatch() }],
  };
}

module.exports = { createMarketService };
