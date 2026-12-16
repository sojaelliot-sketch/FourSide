'use strict';
// Sign-in sessions. The browser keeps a random token in a cookie; the database keeps
// only a scrambled copy (as the record's id), so a copied data file can't log anyone in.
const { newSecret, sha256 } = require('./passwords');

const SESSION_DAYS = 30;          // signed out after 30 days without a visit
const TOUCH_EVERY_MS = 3600_000;  // note a visit at most once an hour (saves disk writes)

module.exports = (store) => {
  async function createSession(accountId, { userAgent = null } = {}) {
    const { token, hash } = newSecret();
    const now = new Date();
    await store.transaction((tx) => {
      tx.insert('sessions', hash, { accountId, expiresAt: addDays(now, SESSION_DAYS), lastSeenAt: now.toISOString(), userAgent: userAgent ? String(userAgent).slice(0, 200) : null });
    });
    return { token, maxAgeSeconds: SESSION_DAYS * 86400 };
  }

  /** Cookie token -> the signed-in account (without password fields), or null. */
  async function authenticate(token) {
    if (!token || typeof token !== 'string' || token.length > 100) return null;
    const id = sha256(token);
    const s = store.get('sessions', id);
    if (!s) return null;
    const acc = store.get('accounts', s.accountId);
    if (Date.parse(s.expiresAt) < Date.now() || !acc || acc.status !== 'active') {
      await store.transaction((tx) => tx.remove('sessions', id));
      return null;
    }
    if (Date.now() - Date.parse(s.lastSeenAt) > TOUCH_EVERY_MS) {
      const now = new Date();
      await store.transaction((tx) => { if (tx.get('sessions', id)) tx.update('sessions', id, { lastSeenAt: now.toISOString(), expiresAt: addDays(now, SESSION_DAYS) }); });
    }
    const { passwordHash, passwordSalt, ...safe } = acc;
    return safe;
  }

  async function signOut(token) {
    if (!token || typeof token !== 'string') return;
    const id = sha256(token);
    await store.transaction((tx) => tx.remove('sessions', id));
  }

  async function signOutEverywhere(accountId) {
    await store.transaction((tx) => { for (const s of tx.find('sessions', (x) => x.accountId === accountId)) tx.remove('sessions', s.id); });
  }

  /** Clears out sessions that have run out. Run once a day. */
  async function sweepExpired() {
    const now = Date.now();
    return store.transaction((tx) => {
      const old = tx.find('sessions', (s) => Date.parse(s.expiresAt) < now);
      for (const s of old) tx.remove('sessions', s.id);
      return old.length;
    });
  }

  return { createSession, authenticate, signOut, signOutEverywhere, sweepExpired, SESSION_DAYS };
};

function addDays(d, n) { return new Date(d.getTime() + n * 86400_000).toISOString(); }
