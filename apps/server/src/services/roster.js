// The roster: the ONE place players are made and the ONE place a player changes hands.
// Dogara's rule: no duplicate players. Every player is a single record; he belongs to one club
// or to nobody (a free agent in the pool). Packs, the house, the agent and AI clubs all take from
// or give back to that pool. Nothing copies a player.
//
//   newPlayerTx   makes a brand-new player with a name nobody has (only while making is allowed)
//   drawTx        takes a free agent from the pool (or makes one if the pool has nobody fitting)
//   moveTx        moves a player to another club or to the pool, and tidies both sides' lineups
//   audit         the roster bot: checks no name is used twice and every player has one home
const { GameError } = require('@volta/db');
const { newId } = require('@volta/db/src/ids');
const core = require('@volta/game-core');
const { players: P, market: MK, club: C } = core;

const ROSTER = require('@volta/game-core/src/data/roster.json');

function createRosterService({ db, rng = Math.random, now = () => Date.now(), allowNewPlayers = true, log = console }) {
  // Switched off once the hand-made roster of ~1,000 players is loaded (last touches).
  let making = allowNewPlayers;

  /** A name checker for one transaction: knows every name, including ones made earlier in it. */
  function namesTx(tx) {
    const set = new Set(tx.find('players').map((p) => String(p.name).toLowerCase()));
    return { isTaken: (n) => set.has(String(n).toLowerCase()), add: (n) => set.add(String(n).toLowerCase()) };
  }

  function insertTx(tx, p, fields, names) {
    names.add(p.name);
    const id = newId();
    return tx.insert('players', id, { ...p, chemistry: 0, lock: null, history: [], ...fields });
  }

  /** A brand-new player (starter squads, academy, an empty pool). opts go to P.generate. */
  function newPlayerTx(tx, opts = {}, fields = {}, names = namesTx(tx)) {
    if (!making && !fields.academy) throw new GameError('roster_full', 'No new players can be made: the roster is fixed.');
    return insertTx(tx, P.generate(rng, { ...opts, isTaken: names.isTaken }), fields, names);
  }
  /**
   * A brand-new free agent made by the market balance bot (allowed even with making off).
   * Unique name (checked against every player, and the database refuses a copy), straight into the pool.
   */
  function freeAgentTx(tx, { rarity, role, pos = null, focus = null, favour = null }, names = namesTx(tx)) {
    const p = P.generate(rng, { rarity, role, pos: pos || undefined, isTaken: names.isTaken, age: [17, 33] });
    // the balance bot's scarcity design: stats tuned to his position and the stat the market lacks
    if (pos && role !== 'goalkeeper') p.stats = core.balance.shapeStats(p.stats, pos, focus, rng);
    const extra = core.playstyles.roll(rng, { rarity, pos: p.pos, favour });
    return insertTx(tx, { ...p, ...extra }, { clubId: null, madeBy: 'balance' }, names);
  }
  function starterTx(tx, clubId, country) {
    const names = namesTx(tx);
    return P.starterSquad(rng, country, names.isTaken).map((p) => insertTx(tx, p, { clubId }, names));
  }
  function prospectTx(tx, clubId, level, country, fields) {
    const names = namesTx(tx);
    const p = C.prospect(level, rng, country, names.isTaken);
    return insertTx(tx, p, { clubId, ...fields }, names);
  }

  /** Free agents nobody has locked: the pool. */
  const poolTx = (tx, test = () => true) => tx.find('players', (p) => p.clubId == null && !p.academy && !p.lock && test(p));

  /**
   * One player from the pool: the rarity asked for (or the nearest one), keepers when asked.
   * Makes a new one only if the pool has nobody fitting and making is allowed. Returns null if neither.
   */
  /** Today's Legendary release: how many reached managers, and the day's cap (scarce by supply). */
  function legendTx(tx) {
    const day = core.time.lagosDay(now());
    const doc = tx.findOne('legendReleases', (d) => d.day === day);
    const managers = tx.find('clubs', (c) => !c.ai && c.accountId).length;
    return { day, doc, released: doc ? doc.released : 0, cap: core.balance.legendRelease(managers) };
  }
  function countLegendTx(tx, L) {
    if (L.doc) tx.update('legendReleases', L.doc.id, { released: L.released + 1 });
    else tx.insert('legendReleases', L.day, { day: L.day, released: 1 });
  }

  function drawTx(tx, { rarity = 'Common', role = null, exclude = new Set() } = {}, names = null) {
    if (rarity === 'Legendary') {
      const L = legendTx(tx);
      if (L.released >= L.cap) return drawTx(tx, { rarity: 'Elite', role, exclude }, names);
      const p = drawPlainTx(tx, { rarity, role, exclude }, names);
      if (p && p.rarity === 'Legendary') countLegendTx(tx, L);
      return p;
    }
    const p = drawPlainTx(tx, { rarity, role, exclude }, names);
    if (p && p.rarity === 'Legendary') {   // an Elite roll fell through to Legendary: counts too, unless the day is spent
      const L = legendTx(tx);
      if (L.released >= L.cap) return drawPlainTx(tx, { rarity: 'Rare', role, exclude }, names);
      countLegendTx(tx, L);
    }
    return p;
  }
  function drawPlainTx(tx, { rarity = 'Common', role = null, exclude = new Set() } = {}, names = null) {
    const order = { Common: ['Common', 'Rare'], Rare: ['Rare', 'Common', 'Elite'], Elite: ['Elite', 'Rare', 'Legendary'], Legendary: ['Legendary', 'Elite'] }[rarity] || ['Common'];
    const tryRarity = (r) => poolTx(tx, (p) => p.rarity === r && !exclude.has(p.id) && (!role || p.role === role));
    let pick = tryRarity(rarity);
    if (!pick.length && making) return newPlayerTx(tx, { rarity, ...(role ? { role } : {}) }, { clubId: null }, names || namesTx(tx));
    for (const r of order.slice(1)) { if (pick.length) break; pick = tryRarity(r); }
    if (!pick.length) return null;
    return pick[Math.floor(rng() * pick.length)];
  }

  /**
   * Move one player. toClubId null = into the pool. The only way a player changes hands.
   * Clears his lock, captaincy and chemistry, keeps his story (history), and takes him out of the
   * old club's lineups, putting the best fit in his place.
   */
  const mxpTx = (tx, id, n) => { const c = id && tx.get('clubs', id); if (c && c.accountId && n > 0) tx.update('clubs', id, { mxp: (c.mxp || 0) + n }); };   // manager XP (phase 9)
  function moveTx(tx, playerId, toClubId, { via, price = 0 } = {}) {
    const p = tx.get('players', playerId);
    if (!p) throw new GameError('no_player', 'That player is gone.');
    const from = p.clubId || null;
    if (from === (toClubId || null)) throw new GameError('not_allowed', 'He\'s already there.');
    const t = new Date(now()).toISOString();
    const history = [...(p.history || []), { from, to: toClubId || null, via, price, at: t }].slice(-12);
    tx.update('players', p.id, {
      clubId: toClubId || null, lock: null, captain: false, chemistry: 0, academy: null, joinedAt: t, history,
      ...(toClubId ? { releasedFrom: null } : { releasedFrom: from }),
    });
    if (from) dropFromSquadsTx(tx, from, p.id);
    if (toClubId && ['house', 'listing', 'agent', 'auction', 'offer'].includes(via)) mxpTx(tx, toClubId, core.levels.MGR.sign);
    if (from && price > 0 && ['listing', 'offer', 'auction', 'quick_sell'].includes(via)) mxpTx(tx, from, core.levels.MGR.sell);
    tx.insert('sales', newId(), { playerId: p.id, fromClubId: from, toClubId: toClubId || null, price, via, name: p.name, rarity: p.rarity, pos: p.pos, ovr: P.ovr(p), value: P.value(p) });
    return tx.get('players', p.id);
  }

  function dropFromSquadsTx(tx, clubId, playerId) {
    const club = tx.get('clubs', clubId);
    if (!club || !club.squads) return;
    const remaining = tx.find('players', (x) => x.clubId === clubId && !x.academy && x.id !== playerId);
    const list = club.squads.list.map((s) => ({ ...s, lineup: MK.coverDeparture(s.lineup, playerId, remaining, now()) }));
    tx.update('clubs', clubId, { squads: { ...club.squads, list } });
    const captainId = list[club.squads.active].lineup.captain;
    for (const x of remaining) if (!!x.captain !== (x.id === captainId)) tx.update('players', x.id, { captain: x.id === captainId });
  }

  /**
   * Load the hand-made roster (game-core data/roster.json, ~1,000 players) into the free-agent pool.
   * Safe to run at every start: a player already loaded (same rosterId) is skipped, so nobody is ever
   * added twice. If a made player (starter squad, academy) already has a roster name, the roster
   * player gets a middle initial. Once loaded, making new players for packs and the market stops.
   */
  async function load(list = ROSTER.players) {
    const r = await db.store.transaction((tx) => {
      const have = new Set(tx.find('players', (p) => p.rosterId).map((p) => p.rosterId));
      const names = namesTx(tx);
      let added = 0, renamed = 0;
      for (const r of list) {
        if (have.has(r.rosterId)) continue;
        let name = r.name;
        if (names.isTaken(name)) {
          const [first, ...rest] = r.name.split(' ');
          name = null;
          for (const L of 'ABCDEFGHJKLMNOPRSTUVWY') { const n2 = `${first} ${L}. ${rest.join(' ')}`; if (!names.isTaken(n2)) { name = n2; break; } }
          if (!name) continue;
          renamed++;
        }
        const p = {
          rosterId: r.rosterId, name, short: r.short, country: r.country, role: r.role, pos: r.pos, type: r.type, foot: r.foot,
          rarity: r.rarity, potential: r.potential, age: r.age, stats: { ...r.stats }, level: 1, xp: 0,
          condition: 100, form: 'Normal', formPoints: 0, morale: 70, injuredUntil: null, suspended: 0, nickname: null, captain: false,
          playstyles: [...r.playstyles], traits: [...r.traits],
        };
        p.contract = { seasons: 1 + (Number(r.rosterId.slice(1)) % 3), wage: P.wageFor(p) };
        insertTx(tx, p, { clubId: null }, names);
        added++;
      }
      return { added, renamed, total: have.size + added };
    });
    if (r.total) making = false;   // the roster is the game's players now: packs and the market draw only from the pool
    if (r.added) log.log(`[roster] loaded ${r.added} roster players${r.renamed ? ` (${r.renamed} given a middle initial)` : ''}; ${r.total} in all. Making new market players is off.`);
    return r;
  }

  /** The roster bot: every name once, every player with one home, no lock left behind. Fixes what it safely can. */
  async function audit() {
    return db.store.transaction((tx) => {
      const players = tx.find('players');
      const clubs = new Set(tx.find('clubs').map((c) => c.id));
      const seen = new Map();
      let dupes = 0, orphans = 0, staleLocks = 0;
      for (const p of players) {
        const k = String(p.name).toLowerCase();
        if (seen.has(k)) dupes++; else seen.set(k, p.id);
        if (p.clubId && !clubs.has(p.clubId)) { tx.update('players', p.id, { clubId: null, lock: null, captain: false }); orphans++; }
        if (p.lock) {
          const coll = { listing: 'listings', auction: 'auctions', agent: 'clubs', loan: 'loans' }[p.lock.kind];
          const rec = tx.get(coll, p.lock.id);
          const live = rec && (p.lock.kind === 'listing' ? rec.status === 'active' : p.lock.kind === 'auction' ? ['gathering', 'live'].includes(rec.status) : p.lock.kind === 'loan' ? ['active', 'overdue'].includes(rec.status) : rec.agent && rec.agent.playerId === p.id && rec.agent.status === 'open');
          if (!live) { tx.update('players', p.id, { lock: null }); staleLocks++; }
        }
      }
      if (dupes) log.error(`[roster] ${dupes} duplicate player name(s) found. This should never happen.`);
      return { players: players.length, freeAgents: players.filter((p) => !p.clubId && !p.academy).length, dupes, orphans, staleLocks };
    });
  }

  return {
    namesTx, legendTx, newPlayerTx, freeAgentTx, starterTx, prospectTx, poolTx, drawTx, moveTx, dropFromSquadsTx, audit, load,
    setMaking: (on) => { making = !!on; }, making: () => making,
    jobs: [{ name: 'roster-audit', everyMinutes: 60, about: 'Roster bot: no player twice, every player has one home', run: () => audit() }],
  };
}

module.exports = { createRosterService };
