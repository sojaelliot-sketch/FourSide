'use strict';
// Passwords are never saved as typed. They're scrambled one way with scrypt and a
// random salt, the same settings as the bot (utils/password.js), so a password set
// with the bot's !password command will also work on the website later.
const crypto = require('node:crypto');
const { promisify } = require('node:util');

const scrypt = promisify(crypto.scrypt);
const MIN_LEN = 8;
const COMMON = new Set(['password', 'password1', '12345678', '123456789', '1234567890', 'qwertyui', 'qwerty123', 'iloveyou', '11111111', '00000000', 'football', 'volta123', 'abcd1234', 'password123']);

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = await scrypt(password, Buffer.from(salt, 'hex'), 64);
  return { passwordHash: key.toString('hex'), passwordSalt: salt };
}

async function checkPassword(password, hashHex, saltHex) {
  if (typeof password !== 'string' || !hashHex || !saltHex) return false;
  try {
    const a = await scrypt(password, Buffer.from(saltHex, 'hex'), 64);
    const b = Buffer.from(hashHex, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch { return false; }
}

/** A sentence telling the player what's wrong with their password, or null if it's fine. */
function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < MIN_LEN) return `Use at least ${MIN_LEN} characters.`;
  if (password.length > 200) return 'That password is too long.';
  if (COMMON.has(password.toLowerCase())) return 'That password is too easy to guess. Try another.';
  return null;
}

/** A random secret for sessions, plus the scrambled copy we store. */
function newSecret(bytes = 32) {
  const token = crypto.randomBytes(bytes).toString('base64url');
  return { token, hash: sha256(token) };
}
function sha256(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }

module.exports = { hashPassword, checkPassword, passwordProblem, newSecret, sha256, MIN_LEN };
