'use strict';
// The inbox: challenges, rewards, moderation notices, replies to reports and feedback.
// The live channel pushes each new one to the player's open pages as soon as it's saved.
const { newId } = require('./ids');

const KEEP_DAYS = 60;          // read notifications older than this are cleared out
const MAX_LIST = 100;

module.exports = (store) => {
  /** Use inside a transaction, so the notice is saved with the change it's about. */
  function addTx(tx, accountId, { kind = 'system', title, body = null, link = null, data = null }) {
    return tx.insert('notifications', newId(), {
      accountId, kind, title: String(title).slice(0, 120), body: body == null ? null : String(body).slice(0, 600), link, data, readAt: null,
    });
  }

  return {
    addTx,
    add: (accountId, n) => store.transaction((tx) => addTx(tx, accountId, n)),
    list(accountId, { take = 50 } = {}) {
      return store.find('notifications', (n) => n.accountId === accountId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, Math.min(take, MAX_LIST));
    },
    unreadCount: (accountId) => store.count('notifications', (n) => n.accountId === accountId && !n.readAt),
    /** ids = array, or 'all'. Returns how many were marked. */
    markRead(accountId, ids) {
      const now = new Date().toISOString();
      return store.transaction((tx) => {
        const mine = tx.find('notifications', (n) => n.accountId === accountId && !n.readAt && (ids === 'all' || ids.includes(n.id)));
        for (const n of mine) tx.update('notifications', n.id, { readAt: now });
        return mine.length;
      });
    },
    /** Daily clean-up. */
    sweepOld(now = Date.now()) {
      const cut = new Date(now - KEEP_DAYS * 86400_000).toISOString();
      return store.transaction((tx) => {
        const old = tx.find('notifications', (n) => n.readAt && n.createdAt < cut);
        for (const n of old) tx.remove('notifications', n.id);
        return old.length;
      });
    },
  };
};
