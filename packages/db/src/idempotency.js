'use strict';
// One-time keys. The page sends a random key with every buy, bet or transfer.
// If the same key arrives again (a double tap, a retry after a bad connection),
// the first answer is returned and nothing happens twice.
const { GameError } = require('./errors');

const KEEP_HOURS = 24;

module.exports = (store) => {
  const idOf = (accountId, key) => `${accountId}:${key}`;

  /**
   * Run fn(tx) once per (account, key), as one all-or-nothing change with the key itself.
   * Without a key it simply runs. Returns fn's result (or the saved result of the first run).
   */
  function once(accountId, key, fn) {
    if (key != null && (typeof key !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(key))) {
      return Promise.reject(new GameError('bad_key', 'That request had a broken one-time key. Refresh and try again.'));
    }
    return store.transaction(async (tx) => {
      if (key == null) return fn(tx);
      const prior = tx.get('idempotencyKeys', idOf(accountId, key));
      if (prior && Date.parse(prior.expiresAt) > Date.now()) return { ...prior.result, repeated: true };
      if (prior) tx.remove('idempotencyKeys', prior.id);
      const result = await fn(tx);
      tx.insert('idempotencyKeys', idOf(accountId, key), {
        accountId, key, result: result === undefined ? null : result,
        expiresAt: new Date(Date.now() + KEEP_HOURS * 3600_000).toISOString(),
      });
      return result;
    });
  }

  function sweep(now = Date.now()) {
    return store.transaction((tx) => {
      const old = tx.find('idempotencyKeys', (k) => Date.parse(k.expiresAt) <= now);
      for (const k of old) tx.remove('idempotencyKeys', k.id);
      return old.length;
    });
  }

  return { once, sweep };
};
