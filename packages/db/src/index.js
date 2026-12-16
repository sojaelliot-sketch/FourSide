'use strict';
// @volta/db: Fourside's local JSON database and the game data built on it.
//
//   const { openDb } = require('@volta/db');
//   const db = openDb({ dir: './data' });
//   const { account, club } = await db.accounts.signUp({ email, password, clubName });
//   const { token } = await db.sessions.createSession(account.id);
//   ...
//   await db.close();
const path = require('node:path');
const { JsonStore, StoreError } = require('./store');
const { collections } = require('./collections');
const { GameError } = require('./errors');

function openDb({ dir = process.env.DATA_DIR || path.resolve(__dirname, '../../../data'), backupEveryHours = 6, keepBackups = 28 } = {}) {
  const store = new JsonStore({ dir, collections, backupEveryHours, keepBackups }).open();
  const notifications = require('./notifications')(store);
  return {
    store,
    accounts: require('./accounts')(store),
    sessions: require('./sessions')(store),
    clubs: require('./clubs')(store),
    coins: require('./coins')(store),
    notifications,
    idempotency: require('./idempotency')(store),
    reports: require('./reports')(store),
    moderation: require('./moderation')(store, notifications),
    jobs: require('./jobs')(store),
    economy: require('./economy')(store),
    backup: () => store.backup('manual'),
    close: () => store.close(),
  };
}

module.exports = { openDb, JsonStore, StoreError, GameError };
