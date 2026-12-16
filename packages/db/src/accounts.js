'use strict';
// Sign up and log in.
const { newId, normalizeEmail } = require('./ids');
const { hashPassword, checkPassword, passwordProblem, sha256 } = require('./passwords');
const { GameError } = require('./errors');
const { cleanClubName, newClubRecord, freeRefCode } = require('./clubs');
const { STARTING_COINS } = require('./coins');

module.exports = (store) => {
  /**
   * New player: makes the account, their club and the club's starting coins in one
   * all-or-nothing change. Returns { account, club }.
   */
  async function signUp({ email, password, clubName, ip = null }) {
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail) throw new GameError('bad_email', 'That email address doesn\'t look right.');
    const problem = passwordProblem(password);
    if (problem) throw new GameError('weak_password', problem);
    const name = cleanClubName(clubName);
    const secret = await hashPassword(password);   // slow on purpose, so done before taking a turn in the queue

    return store.transaction((tx) => {
      if (tx.findOne('accounts', (a) => a.email === cleanEmail)) {
        throw new GameError('email_taken', 'There\'s already an account with that email. Try logging in.', 409);
      }
      if (tx.findOne('clubs', (c) => c.name.toLowerCase() === name.toLowerCase())) {
        throw new GameError('club_name_taken', 'Another club already has that name. Pick a different one.', 409);
      }
      const accountId = newId();
      const clubId = newId();
      const club = tx.insert('clubs', clubId, newClubRecord({ name, accountId, refCode: freeRefCode(tx), coins: STARTING_COINS }));
      tx.insert('coinLedger', newId(), { clubId, delta: STARTING_COINS, balanceAfter: STARTING_COINS, reason: 'starting_coins' });
      const account = tx.insert('accounts', accountId, {
        email: cleanEmail, ...secret, status: 'active', clubId, whatsappId: null, lastLoginAt: new Date().toISOString(),
        role: 'player', warnings: 0, mutedUntil: null, suspendedUntil: null,
        // Scrambled sign-up address, only so the alt-account bot can spot many clubs from one place.
        signupIp: ip ? sha256('volta-ip:' + ip) : null,
      });
      return { account: publicAccount(account), club };
    });
  }

  /** Returns the account if the email and password match, otherwise null. */
  async function logIn({ email, password }) {
    const cleanEmail = normalizeEmail(email);
    const acc = cleanEmail ? store.findOne('accounts', (a) => a.email === cleanEmail) : null;
    // Check a password even when the email is unknown, so the reply time doesn't
    // reveal which emails have accounts.
    const ok = await checkPassword(String(password || ''), acc ? acc.passwordHash : DUMMY.hash, acc ? acc.passwordSalt : DUMMY.salt);
    if (!acc || !ok) return null;
    const timeServed = acc.status === 'suspended' && acc.suspendedUntil && Date.parse(acc.suspendedUntil) <= Date.now();
    if (acc.status !== 'active' && !timeServed) {
      const until = acc.suspendedUntil ? ` until ${new Date(acc.suspendedUntil).toUTCString().slice(5, 22)} GMT` : '';
      throw new GameError('account_locked', `This account is suspended${until}.`, 403);
    }
    const patch = { lastLoginAt: new Date().toISOString() };
    if (timeServed) Object.assign(patch, { status: 'active', suspendedUntil: null });
    const updated = await store.transaction((tx) => tx.update('accounts', acc.id, patch));
    return publicAccount(updated);
  }

  async function changePassword(accountId, oldPassword, newPassword) {
    const acc = store.get('accounts', accountId);
    if (!acc || !(await checkPassword(oldPassword, acc.passwordHash, acc.passwordSalt))) {
      throw new GameError('wrong_password', 'Your current password isn\'t right.', 403);
    }
    const problem = passwordProblem(newPassword);
    if (problem) throw new GameError('weak_password', problem);
    const secret = await hashPassword(newPassword);
    await store.transaction((tx) => tx.update('accounts', accountId, secret));
  }

  /**
   * "Forgot password": makes a one-hour reset token. Returns { token, email } for the mailer, or null
   * when no live account has that email (the page says the same thing either way).
   */
  function requestReset(email, { minutes = 60, now = Date.now() } = {}) {
    const cleanEmail = normalizeEmail(email);
    const acc = cleanEmail ? store.findOne('accounts', (a) => a.email === cleanEmail && a.status !== 'deleted') : null;
    if (!acc) return Promise.resolve(null);
    const token = require('node:crypto').randomBytes(24).toString('base64url');
    return store.transaction((tx) => {
      for (const r of tx.find('passwordResets', (x) => x.accountId === acc.id)) tx.remove('passwordResets', r.id);
      tx.insert('passwordResets', newId(), { accountId: acc.id, tokenHash: sha256('reset:' + token), expiresAt: new Date(now + minutes * 60_000).toISOString() });
      return { token, email: acc.email };
    });
  }

  /** Use a reset token: new password, every session signed out. */
  async function resetPassword(token, newPassword, { now = Date.now() } = {}) {
    const problem = passwordProblem(newPassword);
    if (problem) throw new GameError('weak_password', problem);
    const secret = await hashPassword(newPassword);
    return store.transaction((tx) => {
      const r = tx.findOne('passwordResets', (x) => x.tokenHash === sha256('reset:' + String(token || '')));
      if (!r || Date.parse(r.expiresAt) <= now) throw new GameError('bad_token', 'That link has run out or was already used. Ask for a new one.', 400);
      tx.remove('passwordResets', r.id);
      tx.update('accounts', r.accountId, secret);
      for (const sess of tx.find('sessions', (x) => x.accountId === r.accountId)) tx.remove('sessions', sess.id);
      return { ok: true };
    });
  }

  /** True if this is the account's password (for steps that need it again, like retiring a club). */
  async function verifyPassword(accountId, password) {
    const acc = store.get('accounts', accountId);
    return !!acc && checkPassword(String(password || ''), acc.passwordHash, acc.passwordSalt);
  }

  function getAccount(accountId) {
    const a = store.get('accounts', accountId);
    return a ? publicAccount(a) : null;
  }

  /** Give an account a role ('owner' for Dogara, set from OWNER_EMAIL when the server starts). */
  async function setRoleByEmail(email, role) {
    const e = normalizeEmail(email);
    const acc = e && store.findOne('accounts', (a) => a.email === e);
    if (!acc) return null;
    // The owner always has Legend, with no end date (Dogara).
    const legend = (tx) => { if (role !== 'owner') return; const c = tx.findOne('clubs', (x) => x.accountId === acc.id); if (c && (c.subTier !== 3 || c.subUntil)) tx.update('clubs', c.id, { subTier: 3, subUntil: null }); };
    return publicAccount(await store.transaction((tx) => { legend(tx); return acc.role === role ? tx.get('accounts', acc.id) : tx.update('accounts', acc.id, { role }); }));
  }

  return { signUp, logIn, changePassword, requestReset, resetPassword, verifyPassword, getAccount, setRoleByEmail };
};

/** An account without the password fields, safe to pass around. */
function publicAccount(a) {
  const { passwordHash, passwordSalt, ...rest } = a;
  return rest;
}

// A fixed fake password record for the "unknown email" case above.
const DUMMY = { hash: '0'.repeat(128), salt: '0'.repeat(32) };

module.exports.publicAccount = publicAccount;
