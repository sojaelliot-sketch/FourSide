'use strict';
// Raw numbers for the economy meter. The sums are worked out here; what they mean
// (inflation, which lever to move) is decided by @volta/game-core's economy meter.
module.exports = (store) => {
  /** Totals for coin ledger rows between two times (ms). */
  function flows(fromMs, toMs) {
    const from = new Date(fromMs).toISOString();
    const to = new Date(toMs).toISOString();
    const byReason = {};
    let made = 0, spent = 0;
    const clubs = new Set();
    for (const r of store.find('coinLedger', (x) => x.createdAt >= from && x.createdAt < to)) {
      const k = r.reason;
      byReason[k] = byReason[k] || { made: 0, spent: 0, count: 0 };
      if (r.delta >= 0) { made += r.delta; byReason[k].made += r.delta; } else { spent -= r.delta; byReason[k].spent -= r.delta; }
      byReason[k].count++;
      clubs.add(r.clubId);
    }
    return { made, spent, byReason, activeClubs: clubs.size };
  }

  /** Every club's coins earned in a window (for the economy watch bot). */
  function gainsByClub(fromMs, toMs, { ignoreReasons = [] } = {}) {
    const from = new Date(fromMs).toISOString();
    const to = new Date(toMs).toISOString();
    const out = new Map();
    for (const r of store.find('coinLedger', (x) => x.createdAt >= from && x.createdAt < to && x.delta > 0 && !ignoreReasons.includes(x.reason))) {
      out.set(r.clubId, (out.get(r.clubId) || 0) + r.delta);
    }
    return out;
  }

  function totals() {
    let totalMW = 0, clubs = 0, top = 0;
    const balances = [];
    for (const c of store.find('clubs')) { totalMW += c.coins; clubs++; balances.push(c.coins); top = Math.max(top, c.coins); }
    balances.sort((a, b) => a - b);
    const median = balances.length ? balances[Math.floor(balances.length / 2)] : 0;
    return { totalMW, clubs, median, top };
  }

  return {
    flows, gainsByClub, totals,
    saveSnapshot: (snap) => store.transaction((tx) => {
      const prior = tx.findOne('economySnapshots', (s) => s.day === snap.day);
      return prior ? tx.update('economySnapshots', prior.id, snap) : tx.insert('economySnapshots', snap.day, snap);
    }),
    snapshots: (take = 400) => store.find('economySnapshots').sort((a, b) => a.day.localeCompare(b.day)).slice(-take),
  };
};
