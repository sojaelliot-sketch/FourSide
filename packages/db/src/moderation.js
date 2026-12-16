'use strict';
// What the moderation bots can do to an account, and the log of everything they did.
// There are no human moderators: bots act, and the owner can see and undo anything.
const { newId } = require('./ids');
const { GameError } = require('./errors');

module.exports = (store, notifications) => {
  function logTx(tx, { actor, action, accountId = null, reason, data = null }) {
    return tx.insert('modActions', newId(), { actor, action, accountId, reason: String(reason).slice(0, 300), data });
  }

  /**
   * Apply one action to an account. kind: warn | mute | suspend | lift.
   * minutes for mute/suspend. Notifies the player. Returns the updated account (no password fields).
   */
  function act({ actor, kind, accountId, reason, minutes = 0, reportId = null }) {
    return store.transaction((tx) => {
      const acc = tx.get('accounts', accountId);
      if (!acc) throw new GameError('not_found', 'No such account.', 404);
      if (acc.role === 'owner' && actor !== 'owner') throw new GameError('protected', 'The owner account can\'t be actioned by a bot.', 403);
      const until = minutes > 0 ? new Date(Date.now() + minutes * 60_000).toISOString() : null;
      let patch, title, body;
      if (kind === 'warn') {
        patch = { warnings: (acc.warnings || 0) + 1 };
        title = 'Official warning';
        body = `${reason}. Warnings: ${patch.warnings}. More warnings lead to a mute, then a suspension.`;
      } else if (kind === 'mute') {
        patch = { mutedUntil: until };
        title = 'You can\'t post or chat for a while';
        body = `${reason}. Posting and chat open again in ${human(minutes)}.`;
      } else if (kind === 'suspend') {
        patch = { status: 'suspended', suspendedUntil: until };
        title = 'Account suspended';
        body = `${reason}. You can sign in again in ${human(minutes)}.`;
        for (const s of tx.find('sessions', (x) => x.accountId === accountId)) tx.remove('sessions', s.id);
      } else if (kind === 'lift') {
        patch = { status: acc.status === 'suspended' ? 'active' : acc.status, suspendedUntil: null, mutedUntil: null };
        title = 'Restriction lifted';
        body = reason;
      } else throw new Error('Unknown action ' + kind);
      const next = tx.update('accounts', accountId, patch);
      logTx(tx, { actor, action: kind, accountId, reason, data: { minutes, reportId } });
      notifications.addTx(tx, accountId, { kind: 'moderation', title, body });
      const { passwordHash, passwordSalt, ...safe } = next;
      return safe;
    });
  }

  /** A bot noticed something the owner may want to see. Same kind + account + day is raised once. */
  function flag({ actor, kind, accountId = null, summary, data = null, dayKey = null }) {
    return store.transaction((tx) => {
      if (dayKey && tx.findOne('flags', (f) => f.kind === kind && f.accountId === accountId && f.dayKey === dayKey)) return null;
      const f = tx.insert('flags', newId(), { kind, accountId, summary: String(summary).slice(0, 300), data, status: 'open', dayKey, raisedBy: actor });
      logTx(tx, { actor, action: 'flag', accountId, reason: summary });
      return f;
    });
  }

  /** Lift mutes and suspensions whose time is up. Run every few minutes. */
  function expire(now = Date.now()) {
    return store.transaction((tx) => {
      let n = 0;
      for (const a of tx.find('accounts', (x) => (x.mutedUntil && Date.parse(x.mutedUntil) <= now) || (x.status === 'suspended' && x.suspendedUntil && Date.parse(x.suspendedUntil) <= now))) {
        const patch = {};
        if (a.mutedUntil && Date.parse(a.mutedUntil) <= now) patch.mutedUntil = null;
        if (a.status === 'suspended' && a.suspendedUntil && Date.parse(a.suspendedUntil) <= now) { patch.status = 'active'; patch.suspendedUntil = null; }
        tx.update('accounts', a.id, patch);
        logTx(tx, { actor: 'bot:referee', action: 'lift', accountId: a.id, reason: 'Time served' });
        n++;
      }
      return n;
    });
  }

  const isMuted = (acc, now = Date.now()) => !!(acc && acc.mutedUntil && Date.parse(acc.mutedUntil) > now);

  return {
    logTx, act, flag, expire, isMuted,
    log: (test = () => true, take = 200) => store.find('modActions', test).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, take),
    flags: (test = () => true) => store.find('flags', test).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    setFlag: (id, status) => store.transaction((tx) => {
      if (!tx.get('flags', id)) throw new GameError('not_found', 'No such flag.', 404);
      return tx.update('flags', id, { status });
    }),
    log1: (entry) => store.transaction((tx) => logTx(tx, entry)),
  };
};

function human(min) {
  if (min >= 1440) return `${Math.round(min / 1440)} day${min >= 2880 ? 's' : ''}`;
  if (min >= 60) return `${Math.round(min / 60)} hour${min >= 120 ? 's' : ''}`;
  return `${min} minute${min === 1 ? '' : 's'}`;
}
