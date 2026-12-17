// My Club: every action a manager takes on their own club, each one an all-or-nothing save.
// Rules come from @volta/game-core; this file only loads, checks, charges and saves.
const { GameError } = require('@volta/db');
const { addCoinsTx } = require('@volta/db/src/coins');
const { newId } = require('@volta/db/src/ids');
const core = require('@volta/game-core');
const { players: P, club: C, plans, economy, squads: SQ, style: ST, spin: SPIN, time, bot: BOT, moderation, market: MK } = core;

const fail = (reason, code = 'not_allowed') => { throw new GameError(code, reason); };
const must = (r) => { if (!r.ok) fail(r.reason); return r; };

function createClubService({ db, roster, rng = Math.random, now = () => Date.now() }) {
  const today = () => time.lagosDay(now());

  // ─── loading ───
  function clubOf(tx, accountId) {
    const c = tx.findOne('clubs', (x) => x.accountId === accountId);
    if (!c) fail('You don\'t have a club yet.', 'no_club');
    return c;
  }
  const squadOf = (tx, clubId, { academy = false } = {}) => tx.find('players', (p) => p.clubId === clubId && !!p.academy === academy);
  function playerOf(tx, club, playerId, { academy = false } = {}) {
    const p = tx.get('players', String(playerId || ''));
    if (!p || p.clubId !== club.id || !!p.academy !== academy) fail('That player isn\'t in your squad.', 'no_player');
    return p;
  }
  const charge = (tx, club, amount, reason, ref) => (amount > 0 ? addCoinsTx(tx, club.id, -amount, reason, ref) : club.coins);
  const pay = (tx, club, amount, reason, ref) => (amount > 0 ? addCoinsTx(tx, club.id, amount, reason, ref) : club.coins);
  const tried = (club) => club.tried || [];
  const markTried = (tx, club, perk) => tx.update('clubs', club.id, { tried: [...new Set([...tried(club), perk])] });
  const fresh = (tx, club) => tx.get('clubs', club.id);

  /** Run an action for a signed-in manager. fn(tx, club) returns the result. Optional one-time key. */
  function act(account, key, fn) {
    return db.idempotency.once(account.id, key, async (tx) => { const club = clubOf(tx, account.id); ensureSetupTx(tx, club); return fn(tx, fresh(tx, club)); });
  }

  // ─── first visit: starter squad, lineup, plans, ground, kits ───
  function ensureSetupTx(tx, club) {
    if (club.setupDone) return;
    const country = club.country || null;
    const ids = [];
    for (const p of roster.starterTx(tx, club.id, country)) ids.push(p.id);
    const players = squadOf(tx, club.id);
    const lineup = C.autoLineup(players, now());
    if (lineup.captain) tx.update('players', lineup.captain, { captain: true });
    tx.update('clubs', club.id, {
      setupDone: true,
      squads: { slots: 1, active: 0, list: [{ name: SQ.NAMES[0], lineup, plans: { A: C.defaultPlan('A'), B: { ...C.defaultPlan('B'), approach: 'attack' } }, activePlan: 'A' }] },
      ground: { tier: 0, name: `${club.name} Park`.slice(0, 28), decos: [], pitch: 'stripes', seats: '#2F4B8A', ultras: null, upkeepPaidAt: null, dormant: false },
      kits: null, badge: null, owned: {}, tried: club.tried || [], equipped: { ball: 'classic', celebration: 'classic' },
      daily: { streak: { n: 0, last: '', best: 0 }, savers: 0, spinDay: '', spinsUsed: 0, extraSpins: 0 },
      missions: null, academy: { level: 1 }, inventory: { packs: {}, scoutReports: 0, agentPicks: 0 }, nextMatch: {}, marketSlots: 0,
      music: core.music.DEFAULT_SETTINGS, renames: 0, badgeChanges: 0, subTier: club.subTier || 0,
    });
    db.notifications.addTx(tx, club.accountId, { kind: 'club', title: 'Your squad has arrived', body: 'A keeper and five outfield players have signed. Your best four are in the lineup.' });
  }

  const activeSquad = (club) => club.squads.list[club.squads.active];

  function missionsTx(tx, club) {
    const d = today();
    if (club.missions && club.missions.day === d) return club.missions;
    const y = time.lagosDay(now() - 86400_000);
    const streak = club.missions && club.missions.day === y && club.missions.bonusPaid ? club.missions.streak || 0 : 0;
    const m = { day: d, list: C.missionsFor(club.id, d), bonusPaid: false, streak, rerolls: 0 };
    tx.update('clubs', club.id, { missions: m });
    return m;
  }

  /** Count a mission event and pay anything finished. Use inside a transaction. */
  function trackTx(tx, clubId, event, amount = 1) {
    const club = tx.get('clubs', clubId);
    if (!club || !club.setupDone) return { paid: 0, bonus: 0 };
    const r = C.trackMission(missionsTx(tx, club), event, amount);
    tx.update('clubs', clubId, { missions: r.state });
    if (r.paid) pay(tx, club, r.paid, 'mission');
    if (r.bonus) pay(tx, fresh(tx, club), r.bonus, 'mission_bonus');
    if (r.paid || r.bonus) db.notifications.addTx(tx, club.accountId, { kind: 'reward', title: r.bonus ? 'All missions done!' : 'Mission complete', body: `+${(r.paid + r.bonus).toLocaleString('en')} MW` });
    return r;
  }

  // ─── the whole club for the My Club pages ───
  async function view(account) {
    return db.store.transaction(async (tx) => {
      let club = clubOf(tx, account.id);
      ensureSetupTx(tx, club);
      club = fresh(tx, club);
      missionsTx(tx, club);
      club = fresh(tx, club);
      const t = now();
      const td = today();
      const players = squadOf(tx, club.id).map((p) => ({ ...P.view(p, t), trainedToday: p.trainDay === td ? p.trainCount || 0 : 0, nextStat: C.smartStat(p), trainCost: C.smartStat(p) ? C.trainCost(p, C.smartStat(p), false) : 0, eliteCost: C.smartStat(p) ? C.trainCost(p, C.smartStat(p), true) : 0, renewFee: [1, 2, 3].map((n) => P.renewFee(p, n)), wageNext: P.wageFor(p) }));
      const academy = squadOf(tx, club.id, { academy: true }).map((p) => P.view(p, t));
      const sq = activeSquad(club);
      const raw = squadOf(tx, club.id);
      const tier = plans.tierOf(club);
      return {
        club: db.clubs.ownerView(club),
        plan: { tier, name: plans.NAMES[tier], tried: tried(club) }, theme: plans.themeOk(club, club.theme) ? club.theme : 'classic', themes: plans.THEMES.map((x) => ({ ...x, open: tier >= x.tier })),
        players, academy: { level: club.academy.level, slots: C.academySlots(club.academy.level), nextCost: C.academyCost(club.academy.level + 1), scoutCost: C.scoutCost(), prospects: academy },
        squads: { slots: club.squads.slots, active: club.squads.active, usable: SQ.usableSquads(club, club.squads), list: club.squads.list.map((s, i) => ({ index: i, name: s.name, activePlan: s.activePlan })) },
        lineup: sq.lineup, plans: sq.plans, activePlan: sq.activePlan, team: C.teamRating(sq.lineup, raw, t, ((C.FORMATION[((sq.plans || {})[sq.activePlan || 'A'] || {}).formation] || {}).spots || []).map((x) => x[0]), club.bonds || null),
        luxuryPct: core.economyMeter.levers().luxuryPricePct,
        ground: { ...club.ground, upkeep: C.upkeepOf(club), next: C.stadiumUpgrade(club).ok ? C.stadiumUpgrade(club) : null, tiers: C.tiers, decorations: Object.values(C.DECO).map((d) => ({ ...d, price: economy.shopPrice(d.price, club) })), pitches: C.pitchPatterns.map((x) => ({ ...x, price: x.price ? economy.shopPrice(x.price, club) : 0, owned: !x.price || !!club.owned[`pitch:${x.key}`] })) },
        kits: club.kits, badge: club.badge, equipped: club.equipped, owned: club.owned,
        daily: { ...club.daily, canClaim: club.daily.streak.last !== today(), spinsLeft: spinsLeft(club) },
        hustle: { next: hustleNext(club) ? new Date(hustleNext(club)).toISOString() : null },
        missions: club.missions, inventory: club.inventory, nextMatch: club.nextMatch, music: club.music,
        training: { perDay: plans.limit(club, 'trainingPerDay'), minCondition: C.TRAIN.MIN_CONDITION, tire: C.TRAIN.TIRE },
        wages: raw.reduce((s, p) => s + ((p.contract && p.contract.wage) || 0), 0),
        // what 1,000 MW buys today, at live prices (Dogara: 1k MW must feel worth something)
        mw1k: (() => { const pro = economy.shopPrice(core.market.PACKS.pro.cost, club), tc = C.trainCost({ stats: { pace: 60 }, level: 1 }, 'pace', false), sp = economy.shopPrice((core.data.shop.items.find((i) => i.key === 'spin') || { price: 300 }).price, club);
          return [{ t: 'a Pro pack', mw: pro, n: Math.floor(1000 / pro) }, { t: 'training sessions', mw: tc, n: Math.floor(1000 / tc) }, { t: 'extra spins of the daily wheel', mw: sp, n: Math.floor(1000 / sp) }, { t: 'wins in division matches', mw: 80, n: Math.ceil(1000 / 80) }]; })(),
        perks: (() => { const L = core.levels, lv = L.mgrLevel(club); return { level: lv, tier: L.tierOf(lv), tiers: L.TIERS, list: L.PERKS.map((p) => ({ level: p.level, key: p.key, name: p.name, about: p.about, on: lv >= p.level })) }; })(),
        studyExtra: (club.inventory && club.inventory.scoutReports) || 0, studyPerDay: core.plans.limit(club, 'studyPerDay'), chantsLeft: core.match.chantsLeft(club, now()), chantsPerDay: core.plans.limit(club, 'chantsPerDay'),
        levels: { manager: core.levels.levelOf(core.levels.managerXp(club, Object.keys(club.achievements || {}).length), 'manager'), team: core.levels.levelOf(core.levels.teamXp(club, tx.find('trophies', (x) => x.clubId === club.id)), 'team') },
        wageWeek: { ...C.wageBill(raw.filter((p) => !p.academy), earned7Tx(tx, club.id, t), club.coins), next: new Date(wageNextAt(club, t)).toISOString() },
        today: today(),
      };
    });
  }

  // ─── squad and tactics ───
  const saveLineup = (account, { squad, lineup }, key) => act(account, key, (tx, club) => {
    const idx = squad == null ? club.squads.active : Number(squad);
    if (!SQ.usableSquads(club, club.squads).includes(idx)) fail('You can\'t edit that squad right now.');
    const r = must(C.checkLineup(lineup, squadOf(tx, club.id), now(), { saving: true }));
    const list = club.squads.list.map((s, i) => (i === idx ? { ...s, lineup: r.lineup } : s));
    tx.update('clubs', club.id, { squads: { ...club.squads, list } });
    for (const p of squadOf(tx, club.id)) if (!!p.captain !== (p.id === r.lineup.captain)) tx.update('players', p.id, { captain: p.id === r.lineup.captain });
    return { lineup: r.lineup };
  });

  const savePlan = (account, { slot, plan }) => act(account, null, (tx, club) => {
    const r = must(C.checkPlan(club, slot, plan, tried(club)));
    const sq = activeSquad(club);
    if (slot === 'C' && plans.tierOf(club) < plans.TIER.CLUB) markTried(tx, club, 'planC');
    const list = club.squads.list.map((s, i) => (i === club.squads.active ? { ...s, plans: { ...s.plans, [slot]: r.plan } } : s));
    tx.update('clubs', club.id, { squads: { ...club.squads, list } });
    return { plan: r.plan, slot, of: sq.name };
  });

  const usePlan = (account, { slot }) => act(account, null, (tx, club) => {
    const sq = activeSquad(club);
    if (!sq.plans[slot]) fail('Save that plan first.');
    const list = club.squads.list.map((s, i) => (i === club.squads.active ? { ...s, activePlan: slot } : s));
    tx.update('clubs', club.id, { squads: { ...club.squads, list } });
    return { activePlan: slot };
  });

  const switchSquad = (account, { to }) => act(account, null, (tx, club) => {
    must(SQ.canSwitch(club, club.squads, Number(to)));
    tx.update('clubs', club.id, { squads: { ...club.squads, active: Number(to) } });
    return { active: Number(to) };
  });

  const renameSquad = (account, { index, name }) => act(account, null, (tx, club) => {
    const n = String(name || '').trim().slice(0, 24);
    if (n.length < 2 || moderation.checkText(n).level) fail('Pick another squad name.');
    const list = club.squads.list.map((s, i) => (i === Number(index) ? { ...s, name: n } : s));
    tx.update('clubs', club.id, { squads: { ...club.squads, list } });
    return { name: n };
  });

  // ─── training, medical, contracts, morale ───
  const mxpTx = (tx, id, n) => { const c = id && tx.get('clubs', id); if (c && c.accountId && n > 0) tx.update('clubs', id, { mxp: (c.mxp || 0) + n }); };   // manager XP (phase 9)
  const train = (account, { playerId, stat, elite }, key) => act(account, key, (tx, club) => {
    const p = playerOf(tx, club, playerId);
    const extra = p.extraTrainDay === today() ? p.extraTrainCount || 0 : 0;
    const r = must(C.train(club, p, { stat: stat || null, elite: !!elite, today: today(), rng, extra }));
    charge(tx, club, r.cost, 'training', { refType: 'player', refId: p.id });
    mxpTx(tx, club.id, core.levels.MGR.train);
    tx.update('players', p.id, r.player);
    trackTx(tx, club.id, 'train');
    return { stat: r.stat, gain: r.gain, before: r.before, cap: r.cap, cost: r.cost, verdict: r.verdict, ovrBefore: r.ovrBefore, ovrAfter: r.ovrAfter, sessionsLeft: r.sessionsLeft, player: P.view(tx.get('players', p.id), now()) };
  });

  const talk = (account, { playerId, kind }) => act(account, null, (tx, club) => {
    const p = playerOf(tx, club, playerId);
    const r = must(C.talk(p, kind, now()));
    tx.update('players', p.id, { morale: r.morale, lastTalkAt: new Date(now()).toISOString(), ...(r.promise ? { promiseUntil: r.promise } : {}) });
    return { morale: r.morale, mood: P.mood(r.morale) };
  });

  const renew = (account, { playerId, seasons }, key) => act(account, key, (tx, club) => {
    const p = playerOf(tx, club, playerId);
    const r = must(C.renew(p, seasons));
    charge(tx, club, r.fee, 'contract', { refType: 'player', refId: p.id });
    tx.update('players', p.id, { contract: r.contract, morale: r.morale });
    return { fee: r.fee, contract: r.contract };
  });

  const release = (account, { playerId }) => act(account, null, (tx, club) => {
    const p = playerOf(tx, club, playerId);
    if (p.lock) fail('He\'s in a deal on the market. Take him off first.');
    must(MK.canLetGo(squadOf(tx, club.id), [p.id]));
    for (const s of club.squads.list) if ([s.lineup.gk, ...s.lineup.outfield].includes(p.id)) fail('Take him out of your lineups first.');
    roster.moveTx(tx, p.id, null, { via: 'release' });   // he joins the free agents: the same player, never a copy
    return { released: p.name };
  });

  // ─── academy ───
  const academyScout = (account, _b, key) => act(account, key, (tx, club) => {
    const have = squadOf(tx, club.id, { academy: true }).length;
    if (have >= C.academySlots(club.academy.level)) fail('Your academy is full. Promote or release a prospect, or upgrade the academy.');
    charge(tx, club, C.scoutCost(), 'academy_scout');
    const p = roster.prospectTx(tx, club.id, club.academy.level, club.country, { academy: { since: new Date(now()).toISOString(), lastGrowth: new Date(now()).toISOString() } });
    return { prospect: P.view(p, now()), wonderkid: !!p.wonderkid };
  });

  const academyPromote = (account, { playerId }) => act(account, null, (tx, club) => {
    const p = playerOf(tx, club, playerId, { academy: true });
    if (p.age < 16) fail('He can join the first team at 16.');
    if (!MK.roomFor(squadOf(tx, club.id), 1)) fail(`Your first team is full (${MK.MARKET.SQUAD_MAX} players). Sell or release someone first.`);
    tx.update('players', p.id, { academy: null, contract: { seasons: 3, wage: P.wageFor(p) } });
    return { promoted: p.name };
  });

  const academyRelease = (account, { playerId }) => act(account, null, (tx, club) => {
    const p = playerOf(tx, club, playerId, { academy: true });
    tx.remove('players', p.id);
    return { released: p.name };
  });

  const academyUpgrade = (account, _b, key) => act(account, key, (tx, club) => {
    const lvl = club.academy.level;
    if (lvl >= 5) fail('Your academy is already world class (level 5).');
    const cost = C.academyCost(lvl + 1);
    charge(tx, club, cost, 'academy_upgrade');
    tx.update('clubs', club.id, { academy: { ...club.academy, level: lvl + 1 } });
    return { level: lvl + 1, cost, slots: C.academySlots(lvl + 1) };
  });

  // ─── stadium ───
  const stadiumUpgrade = (account, _b, key) => act(account, key, (tx, club) => {
    const r = must(C.stadiumUpgrade(club));
    charge(tx, club, r.cost, 'stadium_upgrade');
    tx.update('clubs', club.id, { ground: { ...club.ground, tier: r.tier, upkeepPaidAt: new Date(now()).toISOString(), dormant: false } });
    return r;
  });

  const buyDeco = (account, { key: deco }, key) => act(account, key, (tx, club) => {
    const r = must(C.canBuyDeco(club, deco));
    const price = economy.luxuryPrice(r.price, club);
    charge(tx, club, price, 'decoration', { refType: 'deco', refId: deco });
    tx.update('clubs', club.id, { ground: { ...club.ground, decos: [...club.ground.decos, deco] } });
    return { deco, price };
  });

  const setPitch = (account, { key: pitch }, key) => act(account, key, (tx, club) => {
    const pp = C.pitchPatterns.find((x) => x.key === pitch);
    if (!pp) fail('No such pitch pattern.');
    const own = `pitch:${pitch}`;
    let price = 0;
    if (pp.price > 0 && !club.owned[own]) { price = economy.luxuryPrice(pp.price, club); charge(tx, club, price, 'pitch_pattern'); }
    tx.update('clubs', club.id, { ground: { ...club.ground, pitch }, owned: { ...club.owned, ...(pp.price > 0 ? { [own]: true } : {}) } });
    return { pitch, price };
  });

  const renameGround = (account, { name }, key) => act(account, key, (tx, club) => {
    const n = String(name || '').trim().replace(/\s+/g, ' ');
    if (n.length < 3 || n.length > 28) fail('Ground names are 3 to 28 letters.');
    const problem = moderation.nameProblem(n);
    if (problem) fail(problem);
    const price = economy.shopPrice(C.SHOP.sRename.price, club);
    charge(tx, club, price, 'ground_rename');
    tx.update('clubs', club.id, { ground: { ...club.ground, name: n } });
    return { name: n, price };
  });

  const setUltras = (account, { name, size, display, colours, tifo }) => act(account, null, (tx, club) => {
    if (!club.ground.decos.includes('ultras')) fail('Buy the ultras section first.');
    const n = String(name || '').trim().slice(0, 24);
    if (n && moderation.nameProblem(n)) fail(moderation.nameProblem(n));
    const cols = (Array.isArray(colours) ? colours : []).filter((c) => /^#[0-9A-Fa-f]{6}$/.test(c)).slice(0, 2);
    const sz = size === 'large' ? 'big' : size;
    const ultras = { name: n || 'The Ultras', size: ['small', 'medium', 'big'].includes(sz) ? sz : 'medium', display: ['scarves', 'flags', 'mosaic', 'smoke'].includes(display) ? display : 'scarves', tifo: ['stripes', 'checks', 'letters'].includes(tifo) ? tifo : 'stripes', colours: cols.length ? cols : ['#F1E6CF', '#1E2738'] };
    if (ultras.display === 'smoke' && !club.ground.decos.includes('flares')) fail('Smoke needs flares and smoke.');
    tx.update('clubs', club.id, { ground: { ...club.ground, ultras } });
    return { ultras };
  });

  // Seats: a colour, or a seat style (standard is free; club colours and stone are bought once)
  const SEAT_STYLES = { standard: 0, club: 700, cream: 500 };
  const setSeats = (account, { colour, style }, key) => act(account, key, (tx, club) => {
    if (style != null) {
      if (!(style in SEAT_STYLES)) fail('No such seats.');
      const own = `seat:${style}`;
      let price = 0;
      if (SEAT_STYLES[style] > 0 && !club.owned[own]) { price = economy.luxuryPrice(SEAT_STYLES[style], club); charge(tx, club, price, 'seats'); }
      const c2 = fresh(tx, club);
      tx.update('clubs', club.id, { ground: { ...c2.ground, seatStyle: style }, owned: { ...c2.owned, ...(SEAT_STYLES[style] > 0 ? { [own]: true } : {}) } });
      return { seatStyle: style, price };
    }
    if (!/^#[0-9A-Fa-f]{6}$/.test(colour || '')) fail('Pick a colour.');
    tx.update('clubs', club.id, { ground: { ...club.ground, seats: colour } });
    return { seats: colour };
  });

  // ─── identity: kits, badge, club name ───
  const saveKits = (account, { kits }) => act(account, null, (tx, club) => {
    const r = must(C.checkKit(club, kits, tried(club)));
    if (r.viaFreeTry) markTried(tx, club, 'advancedBadgeKit');
    tx.update('clubs', club.id, { kits: r.kit });
    return { kits: r.kit, freeTryUsed: !!r.viaFreeTry };
  });

  const saveBadge = (account, { badge }, key) => act(account, key, (tx, club) => {
    const r = must(C.checkBadge(club, badge, tried(club)));
    if (r.viaFreeTry) markTried(tx, club, 'advancedBadgeKit');
    const price = (club.badgeChanges || 0) === 0 ? 0 : economy.BADGE_CHANGE;   // first design free (bot)
    charge(tx, club, price, 'badge_change');
    tx.update('clubs', fresh(tx, club).id, { badge: r.badge, badgeChanges: (club.badgeChanges || 0) + 1 });
    return { badge: r.badge, price, freeTryUsed: !!r.viaFreeTry };
  });

  /** The site theme (by plan). An unknown key or one above your plan is refused. */
  const setTheme = (account, { theme }) => act(account, null, (tx, club) => {
    const t = plans.THEMES.find((x) => x.key === theme);
    if (!t) fail('No such theme.');
    if (!plans.themeOk(club, theme)) fail(`${t.name} comes with the ${plans.NAMES[t.tier]} plan.`, 'plan_needed');
    tx.update('clubs', club.id, { theme: t.key });
    return { theme: t.key };
  });
  const renameClub = (account, { name, short }, key) => act(account, key, (tx, club) => {
    const { cleanClubName } = require('@volta/db/src/clubs');
    const n = cleanClubName(name);
    const problem = moderation.nameProblem(n);
    if (problem) fail(problem, 'bad_club_name');
    if (tx.findOne('clubs', (c) => c.id !== club.id && c.name.toLowerCase() === n.toLowerCase())) fail('Another club already has that name.', 'club_name_taken');
    const s = String(short || n).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
    if (s.length !== 3) fail('The short name is 3 letters.');
    const free = (club.renames || 0) === 0 || club.freeRename;
    const price = free ? 0 : economy.CLUB_RENAME;
    charge(tx, club, price, 'club_rename');
    tx.update('clubs', club.id, { name: n, short: s, renames: (club.renames || 0) + 1, freeRename: false });
    return { name: n, short: s, price };
  });

  // ─── daily reward, spin, missions ───
  function spinsLeft(club) {
    const used = club.daily.spinDay === today() ? club.daily.spinsUsed : 0;
    return Math.max(0, plans.limit(club, 'dailySpins') - used) + (club.daily.extraSpins || 0);   // the plan's spins first, then bought ones
  }

  const claimDaily = (account, _b, key) => act(account, key, (tx, club) => {
    const r = economy.claimDaily(club.daily.streak, today(), { savers: club.daily.savers, club });
    if (!r.ok) fail(r.reason);
    r.coins = economy.scaledReward(r.coins);
    pay(tx, club, r.coins, 'daily');
    mxpTx(tx, club.id, core.levels.MGR.daily);
    const inv = { ...club.inventory, packs: { ...club.inventory.packs } };
    if (r.pack) inv.packs[r.pack] = (inv.packs[r.pack] || 0) + 1;
    tx.update('clubs', club.id, { daily: { ...club.daily, streak: r.streak, savers: club.daily.savers - (r.usedSaver ? 1 : 0) }, inventory: inv });
    trackTx(tx, club.id, 'daily');
    return { coins: r.coins, streak: r.streak, pack: r.pack, usedSaver: r.usedSaver };
  });

  const doSpin = (account, _b, key) => act(account, key, (tx, club) => {
    if (spinsLeft(club) <= 0) fail('No spins left today. More tomorrow, or buy one in the shop.');
    const usedToday = club.daily.spinDay === today() ? club.daily.spinsUsed : 0;
    const base = plans.limit(club, 'dailySpins');
    const prize = SPIN.spin(rng);
    const daily = { ...club.daily, spinDay: today(), spinsUsed: usedToday + 1, extraSpins: usedToday >= base ? Math.max(0, (club.daily.extraSpins || 0) - 1) : club.daily.extraSpins || 0 };
    tx.update('clubs', club.id, { daily });
    if (prize.coins) pay(tx, fresh(tx, club), prize.coins, 'spin');
    else if (/refill/.test(prize.label)) for (const p of squadOf(tx, club.id)) tx.update('players', p.id, { condition: 100 });
    else if (/Starter|Pro/.test(prize.label)) { const k = /Pro/.test(prize.label) ? 'pro' : 'starter'; const c2 = fresh(tx, club); tx.update('clubs', club.id, { inventory: { ...c2.inventory, packs: { ...c2.inventory.packs, [k]: (c2.inventory.packs[k] || 0) + 1 } } }); }
    if (prize.jackpot) db.notifications.addTx(tx, club.accountId, { kind: 'reward', title: 'JACKPOT!', body: '5,000 MW from the daily wheel.' });
    return { index: prize.index, label: prize.label, coins: prize.coins || 0, jackpot: !!prize.jackpot, spinsLeft: spinsLeft(fresh(tx, club)) };
  });

  // Hustle: quick cash every 6 hours (45 to 90 MW, so MW keeps its worth).
  const HUSTLE_EVERY = 6 * 3600_000;
  const hustleNext = (club) => (club.hustleAt ? Date.parse(club.hustleAt) + HUSTLE_EVERY : 0);
  const hustle = (account, _b, key) => act(account, key, (tx, club) => {
    const t = now(), next = hustleNext(club);
    if (next > t) { const m = Math.ceil((next - t) / 60_000); fail(`Your next hustle is ready in ${m >= 60 ? Math.floor(m / 60) + 'h ' : ''}${m % 60}m.`); }
    const coins = Math.round(economy.scaledReward(45 + Math.floor(rng() * 46)) * (1 + core.levels.hustlePct(core.levels.mgrLevel(club)) / 100));
    pay(tx, club, coins, 'hustle');
    tx.update('clubs', club.id, { hustleAt: new Date(t).toISOString() });
    trackTx(tx, club.id, 'hustle');
    return { coins, next: new Date(t + HUSTLE_EVERY).toISOString() };
  });

  // Buy manager XP (the + next to your Metaworks). The price follows the shop (plan discount, perks, the economy thermostat).
  const rerollMission = (account, { index }, key) => act(account, key, (tx, club) => {
    const m = missionsTx(tx, club);
    const i = Number(index);
    if (!m.list[i] || m.list[i].done) fail('Pick a mission that isn\'t done yet.');
    if (!(club.inventory.rerolls > 0)) charge(tx, club, economy.shopPrice(C.SHOP.reroll.price, club), 'shop:reroll');
    else tx.update('clubs', club.id, { inventory: { ...club.inventory, rerolls: club.inventory.rerolls - 1 } });
    const taken = new Set(m.list.map((x) => x.key));
    let pickFrom = C.missionsFor(club.id, m.day, (m.rerolls || 0) + 1 + i * 7).find((x) => !taken.has(x.key));
    if (!pickFrom) pickFrom = Object.keys(C.MISSIONS).map((k) => C.missionsFor(club.id + k, m.day)[0]).find((x) => !taken.has(x.key));
    const list = m.list.map((x, j) => (j === i ? pickFrom : x));
    tx.update('clubs', club.id, { missions: { ...m, list, rerolls: (m.rerolls || 0) + 1 } });
    return { mission: pickFrom };
  });

  // ─── shop ───
  function shopView(account) {
    const club = db.clubs.getClubForAccount(account.id);
    const data = core.data;
    const price = (p) => (club ? economy.shopPrice(p, club) : p);
    const lux = (p) => (club ? economy.luxuryPrice(p, club) : p);
    return {
      luxuryPct: core.economyMeter.levers().luxuryPricePct,
      items: data.shop.items.map((i) => ({ ...i, price: price(i.price), basePrice: i.price })),
      balls: data.shop.balls.map((b) => ({ ...b, owned: club ? ST.owns(club, 'ball', b.k, ownedList(club, 'ball')) : b.price === 0, price: lux(b.price) })),
      celebrations: data.shop.celebrations.map((b) => ({ ...b, owned: club ? ST.owns(club, 'celebration', b.k, ownedList(club, 'celebration')) : b.price === 0, price: lux(b.price) })),
      formations: data.tactics.formations.map((f) => ({ key: f.key, name: f.name, about: f.about, price: price(f.price), owned: club ? C.ownsTactic(club, 'formation', f.key) : f.price === 0 })),
      approaches: data.tactics.approaches.map((f) => ({ key: f.key, name: f.name, about: f.about, price: price(f.price), owned: club ? C.ownsTactic(club, 'approach', f.key) : f.price === 0 })),
      styles: data.tactics.styles.map((f) => ({ key: f.key, name: f.name, about: f.about, price: price(f.price), owned: club ? C.ownsTactic(club, 'style', f.key) : f.price === 0 })),
      coinPacks: data.shop.coinPacks,
      discountPct: club ? plans.limit(club, 'shopDiscountPct') : 0,
    };
  }
  const ownedList = (club, kind) => Object.keys(club.owned || {}).filter((k) => k.startsWith(kind + ':')).map((k) => k.slice(kind.length + 1));

  /** Buy anything from the shop. item: a shop item key, or 'formation:x', 'approach:x', 'style:x', 'ball:x', 'celebration:x'. */
  const buy = (account, { item, playerId, name }, key) => act(account, key, (tx, club) => {
    item = String(item || '');
    const [kind, k] = item.includes(':') ? item.split(':') : [null, item];

    if (['formation', 'approach', 'style'].includes(kind)) {
      const table = { formation: C.FORMATION, approach: C.APPROACH, style: C.STYLE }[kind];
      const it = table[k];
      if (!it) fail('No such item.');
      if (C.ownsTactic(club, kind, k)) fail('Already yours.');
      const price = economy.shopPrice(it.price, club);
      charge(tx, club, price, `shop:${item}`);
      tx.update('clubs', club.id, { owned: { ...club.owned, [item]: true } });
      return { item, price };
    }
    if (kind === 'ball' || kind === 'celebration') {
      const r = must(ST.canBuy(club, kind, k, ownedList(club, kind)));
      const price = economy.luxuryPrice(r.price, club);
      charge(tx, club, price, `shop:${item}`);
      tx.update('clubs', club.id, { owned: { ...club.owned, [item]: true } });
      return { item, price };
    }

    const it = C.SHOP[k];
    if (!it) fail('No such item.');
    let price = economy.shopPrice(it.price, club);
    // level 12 perk "Lungs of the stand": chant packs 20% off
    if (k === 'chants' && core.levels.perksAt(core.levels.mgrLevel(club)).some((x) => x.key === 'chant3')) price = Math.round(price * 0.8);
    const p = it.target ? playerOf(tx, club, playerId) : null;
    const t = new Date(now()).toISOString();
    const pup = (patch) => tx.update('players', p.id, patch);
    const cup = (patch) => tx.update('clubs', club.id, patch);
    const inv = (patch) => cup({ inventory: { ...club.inventory, ...patch } });
    switch (k) {
      case 'form': pup({ form: 'Hot', formPoints: Math.max(p.formPoints || 0, 5), boosts: { ...(p.boosts || {}), formGames: 3 } }); break;
      case 'energy': if (p.condition >= 100) fail(`${p.name} is already fresh.`); pup({ condition: 100 }); break;
      case 'squadEnergy': for (const x of squadOf(tx, club.id)) tx.update('players', x.id, { condition: 100 }); break;
      case 'focus': pup({ boosts: { ...(p.boosts || {}), focus: 6 } }); break;
      case 'chem': cup({ nextMatch: { ...club.nextMatch, chem: (club.nextMatch.chem || 0) + 10 } }); break;
      case 'pep': cup({ nextMatch: { ...club.nextMatch, pep: 2 } }); break;
      case 'xp2': pup({ boosts: { ...(p.boosts || {}), xp2Until: new Date(now() + 86400_000).toISOString() } }); break;
      case 'extraTrain': pup({ extraTrainDay: today(), extraTrainCount: (p.extraTrainDay === today() ? p.extraTrainCount || 0 : 0) + 1 }); break;
      case 'surgery': {
        if (!P.isInjured(p, now())) fail(`${p.name} isn't injured.`);
        const used = club.surgeryDay === today() ? club.surgeries || 0 : 0;
        if (used >= C.SURGERY_PER_DAY) fail(`${C.SURGERY_PER_DAY} surgeries a day at most.`);
        pup({ injuredUntil: null });
        cup({ surgeryDay: today(), surgeries: used + 1 });
        break;
      }
      case 'insurance': if (p.insuredUntil && Date.parse(p.insuredUntil) > now()) fail(`${p.name} is already insured.`); pup({ insuredUntil: new Date(now() + 86400_000).toISOString() }); break;
      case 'seasonIns': pup({ insuredUntil: new Date(now() + 28 * 86400_000).toISOString() }); break;   // a season is 4 weeks until group 6 sets the calendar
      case 'agent': inv({ agentPicks: (club.inventory.agentPicks || 0) + 1 }); break;
      case 'youth': {
        if (squadOf(tx, club.id, { academy: true }).length >= C.academySlots(club.academy.level)) fail('Your academy is full.');
        roster.prospectTx(tx, club.id, club.academy.level, club.country, { academy: { since: t, lastGrowth: t } });
        break;
      }
      case 'morale': if ((p.morale ?? 70) >= 45) fail(`${p.name} is settled already.`); pup({ morale: 55 }); break;
      case 'contract': { const s = (p.contract && p.contract.seasons) || 0; if (s >= P.MAX_SEASONS) fail('Already signed for the most seasons.'); pup({ contract: { ...p.contract, seasons: s + 1 } }); break; }
      case 'pRename': {
        const n = String(name || '').trim().slice(0, 20);
        if (n.length < 2 || moderation.checkText(n).level) fail('Pick another nickname.');
        pup({ nickname: n }); break;
      }
      case 'squadSlot': { const r = must(SQ.canBuySlot(club, club.squads)); const list = [...club.squads.list, { name: SQ.NAMES[club.squads.slots] || `Squad ${club.squads.slots + 1}`, lineup: activeSquad(club).lineup, plans: activeSquad(club).plans, activePlan: 'A' }]; charge(tx, club, economy.shopPrice(r.price, club), 'shop:squadSlot'); cup({ squads: { ...fresh(tx, club).squads, slots: club.squads.slots + 1, list } }); return { item: k, price: economy.shopPrice(r.price, club) }; }
      case 'cRename': fail('Rename your club from Identity.', 'use_identity');
      case 'sRename': fail('Rename your ground from Stadium.', 'use_stadium');
      case 'spin': cup({ daily: { ...club.daily, extraSpins: (club.daily.extraSpins || 0) + 1 } }); break;
      case 'chants': cup({ chants: core.match.chantsLeft(club) + 5 }); break;
      case 'reroll': inv({ rerolls: (club.inventory.rerolls || 0) + 1 }); break;
      case 'streak': cup({ daily: { ...club.daily, savers: (club.daily.savers || 0) + 1 } }); break;
      case 'slot': cup({ marketSlots: (club.marketSlots || 0) + 1 }); break;
      default: fail('That item can\'t be bought yet.');
    }
    charge(tx, fresh(tx, club), price, `shop:${k}`, p ? { refType: 'player', refId: p.id } : undefined);
    return { item: k, price, player: p ? P.view(tx.get('players', p.id), now()) : undefined };
  });

  const equip = (account, { ball, celebration }) => act(account, null, (tx, club) => {
    const e = { ...club.equipped };
    if (ball) { if (!ST.owns(club, 'ball', ball, ownedList(club, 'ball'))) fail('You don\'t own that ball.'); e.ball = ball; }
    if (celebration) { if (!ST.owns(club, 'celebration', celebration, ownedList(club, 'celebration'))) fail('You don\'t own that celebration.'); e.celebration = celebration; }
    tx.update('clubs', club.id, { equipped: e });
    return { equipped: e };
  });

  // ─── finances ───
  function finances(account) {
    const club = db.clubs.getClubForAccount(account.id);
    if (!club) fail('You don\'t have a club yet.', 'no_club');
    const rows = db.store.find('coinLedger', (r) => r.clubId === club.id);
    const since = (days) => new Date(now() - days * 86400_000).toISOString();
    const sum = (from) => {
      const out = { in: 0, out: 0, byReason: {} };
      for (const r of rows) {
        if (r.createdAt < from) continue;
        const k = r.reason.split(':')[0];
        out.byReason[k] = (out.byReason[k] || 0) + r.delta;
        if (r.delta > 0) out.in += r.delta; else out.out -= r.delta;
      }
      return out;
    };
    const daily = {};
    for (const r of rows) { if (r.createdAt < since(30)) continue; const d = time.lagosDay(Date.parse(r.createdAt)); daily[d] = (daily[d] || 0) + r.delta; }
    const players = db.store.find('players', (p) => p.clubId === club.id && !p.academy);
    return {
      coins: club.coins, week: sum(since(7)), month: sum(since(30)), dailyNet: daily,
      wages: players.reduce((s, p) => s + ((p.contract && p.contract.wage) || 0), 0), upkeepPerWeek: club.ground ? C.upkeepOf(club) : 0,
      squadValue: players.reduce((s, p) => s + P.value(p), 0),
      recent: db.coins.history(club.id, 30).map((r) => ({ delta: r.delta, balanceAfter: r.balanceAfter, reason: r.reason, at: r.createdAt })),
    };
  }

  // ─── timed jobs ───
  async function recoverAll() {
    const t = now();
    return db.store.transaction((tx) => {
      let n = 0;
      const regen = new Map(tx.find('clubs').map((c) => [c.id, c.ground && !c.ground.dormant ? (C.tiers[c.ground.tier] || {}).regen || 0 : 0]));
      for (const p of tx.find('players', (x) => x.clubId && x.condition < 100)) {
        const last = Date.parse(p.recoveredAt || p.updatedAt);
        const c = P.recover(p, t - last, regen.get(p.clubId) || 0);
        if (c !== p.condition) { tx.update('players', p.id, { condition: c, recoveredAt: new Date(t).toISOString() }); n++; }
      }
      return n;
    });
  }

  async function growAcademies() {
    const t = now();
    return db.store.transaction((tx) => {
      let n = 0;
      for (const p of tx.find('players', (x) => x.clubId && x.academy)) {
        const g = C.growProspect(p, t, rng);
        if (g) { tx.update('players', p.id, { stats: g.stats, academy: g.academy, pos: P.positionFor(p.role, g.stats) }); n++; }
      }
      return n;
    });
  }

  /** Weekly ground upkeep (bot): pay, or the ground's bonuses go quiet until you can. */
  async function chargeUpkeep() {
    const t = now();
    return db.store.transaction((tx) => {
      let paid = 0, dormant = 0;
      for (const c of tx.find('clubs', (x) => x.ground && x.ground.tier > 0)) {
        const last = c.ground.upkeepPaidAt ? Date.parse(c.ground.upkeepPaidAt) : 0;
        if (t - last < 7 * 86400_000) continue;
        const cost = C.upkeepOf(c);
        if (c.coins >= cost) {
          addCoinsTx(tx, c.id, -cost, 'upkeep');
          tx.update('clubs', c.id, { ground: { ...tx.get('clubs', c.id).ground, upkeepPaidAt: new Date(t).toISOString(), dormant: false } });
          paid++;
        } else if (!c.ground.dormant && t - last > (7 + 2) * 86400_000) {
          tx.update('clubs', c.id, { ground: { ...c.ground, dormant: true } });
          db.notifications.addTx(tx, c.accountId, { kind: 'club', title: 'Ground upkeep unpaid', body: `Your ground's bonuses are paused until you have ${cost.toLocaleString('en')} MW for this week's upkeep.` });
          dormant++;
        }
      }
      return { paid, dormant };
    });
  }

  /** What the club earned in the last 7 days from matches, rewards and prizes (wages are capped by it). */
  function earned7Tx(tx, clubId, t) {
    const from = new Date(t - 7 * 86400_000).toISOString();
    return tx.find('coinLedger', (r) => r.clubId === clubId && r.delta > 0 && r.createdAt >= from && C.WAGES.EARN.test(r.reason)).reduce((s, r) => s + r.delta, 0);
  }
  const wageNextAt = (club, t) => (club.wagesPaidAt ? Date.parse(club.wagesPaidAt) + 7 * 86400_000 : Date.parse(club.createdAt || new Date(t).toISOString()) + 7 * 86400_000);

  /** Weekly wages (bot): the bill, capped at 30% of the week's match/reward income, and at what the club has. */
  async function chargeWages() {
    const t = now();
    return db.store.transaction((tx) => {
      let paid = 0, total = 0;
      for (const c of tx.find('clubs', (x) => x.accountId && !x.ai)) {
        if (wageNextAt(c, t) > t) continue;
        const bill = C.wageBill(tx.find('players', (p) => p.clubId === c.id && !p.academy), earned7Tx(tx, c.id, t), c.coins);
        if (bill.due > 0) {
          addCoinsTx(tx, c.id, -bill.due, 'wages');
          db.notifications.addTx(tx, c.accountId, { kind: 'club', title: 'Wages paid', body: `${bill.due.toLocaleString('en')} MW in wages this week` + (bill.due < bill.full ? ` (your bill is ${bill.full.toLocaleString('en')}, but wages never take more than 30% of what you earned this week).` : '.') });
          total += bill.due; paid++;
        }
        tx.update('clubs', c.id, { wagesPaidAt: new Date(t).toISOString() });
      }
      return { paid, total };
    });
  }

  /** Monthly MW that comes with a plan (Club 1,000, Pro 3,000, Legend 8,000). */
  async function monthlyGrants() {
    const month = time.lagosMonth(now());
    return db.store.transaction((tx) => {
      let n = 0;
      for (const c of tx.find('clubs', (x) => (x.subTier || 0) > 0 && x.grantMonth !== month)) {
        const amt = plans.limit(c, 'monthlyMW');
        if (amt > 0) { addCoinsTx(tx, c.id, amt, 'subscription_grant'); db.notifications.addTx(tx, c.accountId, { kind: 'reward', title: `${plans.NAMES[c.subTier]} plan: monthly MW`, body: `+${amt.toLocaleString('en')} MW` }); }
        tx.update('clubs', c.id, { grantMonth: month });
        n++;
      }
      return n;
    });
  }

  const jobs = [
    { name: 'recovery', everyMinutes: 30, about: 'Players get their energy back (3 points every 30 minutes, more with a bigger ground)', run: recoverAll },
    { name: 'academy-growth', at: '00:10', about: 'Youth prospects grow a little each day', run: growAcademies },
    { name: 'ground-upkeep', at: '00:20', about: 'Weekly ground upkeep; bonuses pause if unpaid', run: chargeUpkeep },
    { name: 'wages', at: '00:25', about: 'Weekly wages, never more than 30% of the week\'s match income', run: chargeWages },
    { name: 'plan-grants', at: '00:30', about: 'Monthly MW for Club, Pro and Legend', run: monthlyGrants },
  ];

  return {
    view, saveLineup, savePlan, usePlan, switchSquad, renameSquad, train, talk, renew, release,
    academyScout, academyPromote, academyRelease, academyUpgrade,
    stadiumUpgrade, buyDeco, setPitch, renameGround, setUltras, setSeats,
    saveKits, saveBadge, setTheme, renameClub, claimDaily, doSpin, hustle, rerollMission, shopView, buy, equip, finances,
    act, clubOf, squadOf, activeSquad, missionsTx,
    trackTx, recoverAll, growAcademies, chargeUpkeep, chargeWages, monthlyGrants, jobs, ensureSetupTx,
  };
}

module.exports = { createClubService };
