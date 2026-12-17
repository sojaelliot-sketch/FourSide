// The market balance bot. Every hour it counts the managers and the players, and if the free-agent
// pool (what the house market, packs and the agent sell from) is running low for the number of
// managers, it makes brand-new free agents. It never gives anyone players and never copies one:
// every new player has a name nobody else in the game has (and the database refuses a copy anyway).
const { newId } = require('@volta/db/src/ids');
const core = require('@volta/game-core');
const { balance: BR } = core;

function createBalanceService({ db, roster, rng = Math.random, now = () => Date.now(), log = console }) {
  const DAY = 86_400_000;

  function countsTx(tx) {
    const t = now();
    const accounts = tx.find('accounts', (a) => a.role !== 'ai' && a.role !== 'owner' && a.status !== 'retired');
    const managers = accounts.length;
    const activeManagers = accounts.filter((a) => a.lastLoginAt && t - Date.parse(a.lastLoginAt) < 7 * DAY).length;
    const pool = {}, total = {}, owned = {};
    for (const p of tx.find('players')) {
      total[p.rarity] = (total[p.rarity] || 0) + 1;
      if (p.clubId == null && !p.academy && !p.lock) pool[p.rarity] = (pool[p.rarity] || 0) + 1;
      else if (p.clubId) owned[p.rarity] = (owned[p.rarity] || 0) + 1;
    }
    return { managers, activeManagers, pool, total, owned };
  }

  /** One check. force: run the numbers even when it's not due (the owner's "Check now"). */
  async function run() {
    return db.store.transaction((tx) => {
      const counts = countsTx(tx);
      const plan = BR.plan(counts);
      const names = roster.namesTx(tx);
      const made = [];
      // scarcity: what the free-agent pool is short of (positions, best stats, PlayStyles)
      const pool = tx.find('players', (p) => p.clubId == null && !p.academy && !p.lock);
      const psKeys = core.playstyles.PLAYSTYLES.map((x) => x.key);
      let sc = BR.scarcity(pool, psKeys);
      const before = { pos: { ...sc.pos }, size: sc.size };
      for (const [rarity, n] of Object.entries(plan.make)) {
        for (let i = 0; i < n; i++) {
          const d = BR.design(rng, sc);
          const role = d.pos === 'GK' ? 'goalkeeper' : 'outfield';
          const p = roster.freeAgentTx(tx, { rarity, role, pos: d.pos, focus: d.focus, favour: sc.psW }, names);
          const rarePs = (p.playstyles || []).map((k) => String(k).replace(/\+$/, '')).filter((k) => (sc.psW[k] || 1) > 1.3);
          const why = [...d.why, ...(rarePs.length ? [`PlayStyle${rarePs.length > 1 ? 's' : ''} the market lacks: ${rarePs.map((k) => core.playstyles.BY_KEY.get(k) ? core.playstyles.BY_KEY.get(k).name : k).join(', ')}`] : [])];
          made.push({ id: p.id, name: p.name, rarity: p.rarity, pos: p.pos, ovr: core.players.ovr(p), focus: d.focus, playstyles: p.playstyles || [], why: why.length ? why.join('; ') : 'keeps the mix even' });
          pool.push(p); sc = BR.scarcity(pool, psKeys);   // count him before designing the next one
        }
      }
      const rec = tx.insert('balanceRuns', newId(), {
        at: new Date(now()).toISOString(), managers: counts.managers, activeManagers: counts.activeManagers,
        poolSize: plan.poolSize, target: plan.target, low: plan.low, added: made.length, byRarity: plan.make, reason: plan.reason,
        names: made.slice(0, 20).map((m) => m.name),
        made: made.slice(0, 100).map(({ id, ...m }) => m), poolBefore: before,
      });
      if (made.length) log.log(`[balance] ${plan.reason}`);
      return { ...rec, counts };
    });
  }

  /** For the owner page: the numbers now, the plan, and the last runs. */
  function status() {
    const players = db.store.find('players');
    const t = now();
    const accounts = db.store.find('accounts', (a) => a.role !== 'ai' && a.role !== 'owner' && a.status !== 'retired');
    const c = { managers: accounts.length, activeManagers: accounts.filter((a) => a.lastLoginAt && t - Date.parse(a.lastLoginAt) < 7 * DAY).length, pool: {}, total: {}, owned: {} };
    for (const p of players) {
      c.total[p.rarity] = (c.total[p.rarity] || 0) + 1;
      if (p.clubId == null && !p.academy && !p.lock) c.pool[p.rarity] = (c.pool[p.rarity] || 0) + 1;
      else if (p.clubId) c.owned[p.rarity] = (c.owned[p.rarity] || 0) + 1;
    }
    const dupes = players.length - new Set(players.map((p) => String(p.name).toLowerCase())).size;
    return {
      counts: c, plan: BR.plan(c), rules: BR.BAL, duplicates: dupes,
      roster: players.filter((p) => p.rosterId).length, madeByBot: players.filter((p) => p.madeBy === 'balance').length,
      runs: db.store.find('balanceRuns').sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30),
    };
  }

  return { run, status, jobs: [{ name: 'market-balance', everyMinutes: 60, about: 'Balance bot: keeps enough free agents in the market for the number of managers (new unique players only)', run: () => run() }] };
}

module.exports = { createBalanceService };
