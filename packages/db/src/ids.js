'use strict';
const crypto = require('node:crypto');

/** A random id, e.g. for accounts and clubs. */
function newId() { return crypto.randomUUID(); }

function normalizeEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  return e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

// WhatsApp ids, cleaned the same way the bot does (models/User.js normalizeJid).
function normalizeJid(jid) {
  if (!jid) return jid;
  let s = String(jid).split(':')[0];
  if (s.endsWith('@lid')) s = s.slice(0, -4) + '@s.whatsapp.net';
  return s;
}

module.exports = { newId, normalizeEmail, normalizeJid };
