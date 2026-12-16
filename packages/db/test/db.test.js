'use strict';
// Run with: npm test -w @volta/db
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb, JsonStore } = require('../src');
const { collections } = require('../src/collections');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'volta-db-'));
const NEW = { email: 'Ada@Example.com', password: 'kick-off-2026', clubName: 'Lagos Lions' };

test('sign up, then log in with any capitalisation of the email', async () => {
  const db = openDb({ dir: tmp() });
  const { account, club } = await db.accounts.signUp(NEW);
  assert.equal(account.email, 'ada@example.com');
  assert.equal(account.passwordHash, undefined, 'password fields never leave the db module');
  assert.equal(club.coins, 300);
  assert.equal(db.coins.history(club.id).length, 1);
  assert.ok(await db.accounts.logIn({ email: 'ADA@example.com', password: NEW.password }));
  assert.equal(await db.accounts.logIn({ email: 'ada@example.com', password: 'wrong-password' }), null);
  assert.equal(await db.accounts.logIn({ email: 'nobody@example.com', password: NEW.password }), null);
  await db.close();
});

test('the password is stored scrambled, never as typed', async () => {
  const dir = tmp();
  const db = openDb({ dir });
  await db.accounts.signUp(NEW);
  await db.close();
  const raw = fs.readFileSync(path.join(dir, 'accounts.json'), 'utf8');
  assert.ok(!raw.includes(NEW.password));
});

test('refuses bad input and duplicates', async () => {
  const db = openDb({ dir: tmp() });
  await db.accounts.signUp(NEW);
  await assert.rejects(db.accounts.signUp({ ...NEW, clubName: 'Other FC' }), { code: 'email_taken' });
  await assert.rejects(db.accounts.signUp({ ...NEW, email: 'b@example.com', clubName: 'lagos lions' }), { code: 'club_name_taken' });
  await assert.rejects(db.accounts.signUp({ ...NEW, email: 'nope' }), { code: 'bad_email' });
  await assert.rejects(db.accounts.signUp({ ...NEW, email: 'c@example.com', password: 'short' }), { code: 'weak_password' });
  await assert.rejects(db.accounts.signUp({ ...NEW, email: 'd@example.com', password: 'password123' }), { code: 'weak_password' });
  await assert.rejects(db.accounts.signUp({ ...NEW, email: 'e@example.com', clubName: 'x' }), { code: 'bad_club_name' });
  await db.close();
});

test('two sign-ups with the same email at the same moment: exactly one wins', async () => {
  const db = openDb({ dir: tmp() });
  const results = await Promise.allSettled([
    db.accounts.signUp({ ...NEW, clubName: 'Club One' }),
    db.accounts.signUp({ ...NEW, clubName: 'Club Two' }),
    db.accounts.signUp({ ...NEW, clubName: 'Club Three' }),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(db.store.count('accounts'), 1);
  assert.equal(db.store.count('clubs'), 1, 'no orphan clubs left behind by the losers');
  await db.close();
});

test('sessions: sign in, recognise, sign out', async () => {
  const db = openDb({ dir: tmp() });
  const { account } = await db.accounts.signUp(NEW);
  const { token } = await db.sessions.createSession(account.id);
  assert.equal((await db.sessions.authenticate(token)).id, account.id);
  assert.equal(db.store.get('sessions', token), null, 'the raw token is not stored');
  await db.sessions.signOut(token);
  assert.equal(await db.sessions.authenticate(token), null);
  assert.equal(await db.sessions.authenticate('made-up'), null);
  await db.close();
});

test('everything is still there after a restart', async () => {
  const dir = tmp();
  let db = openDb({ dir });
  const { account } = await db.accounts.signUp(NEW);
  const { token } = await db.sessions.createSession(account.id);
  await db.close();
  db = openDb({ dir });
  assert.equal((await db.sessions.authenticate(token)).id, account.id);
  assert.ok(await db.accounts.logIn(NEW));
  await db.close();
});

test('coins never go below zero, and every move is in the ledger', async () => {
  const db = openDb({ dir: tmp() });
  const { club } = await db.accounts.signUp(NEW);
  await db.coins.addCoins(club.id, 200, 'match_win');
  await assert.rejects(db.coins.addCoins(club.id, -10_000, 'transfer_buy'), { code: 'not_enough_coins' });
  assert.equal(db.store.get('clubs', club.id).coins, 500);
  assert.deepEqual(db.coins.history(club.id).map((r) => r.balanceAfter).sort(), [300, 500]);
  await db.close();
});

test('a change that breaks the rules is refused and nothing is saved', async () => {
  const db = openDb({ dir: tmp() });
  const { club } = await db.accounts.signUp(NEW);
  await assert.rejects(db.store.transaction((tx) => {
    tx.insert('coinLedger', 'x1', { clubId: club.id, delta: -999, balanceAfter: 0, reason: 'test' });
    tx.update('clubs', club.id, { coins: -5 });
  }), { code: 'invalid' });
  assert.equal(db.store.get('coinLedger', 'x1'), null, 'the ledger row was not saved either');
  assert.equal(db.store.get('clubs', club.id).coins, 300);
  await db.close();
});

test('a second server on the same data folder is refused', async () => {
  const dir = tmp();
  const db = openDb({ dir });
  fs.writeFileSync(path.join(dir, '.lock'), JSON.stringify({ pid: process.ppid }));   // pretend another live process holds it
  const other = new JsonStore({ dir, collections });
  assert.throws(() => other.open(), { code: 'locked' });
  fs.writeFileSync(path.join(dir, '.lock'), JSON.stringify({ pid: process.pid }));
  await db.close();
});

test('a crash in the middle of a save is finished on the next start', async () => {
  const dir = tmp();
  let db = openDb({ dir });
  const { club } = await db.accounts.signUp(NEW);
  await db.close();
  // Simulate: the journal was written, then the power went before the files were.
  const c = JSON.parse(fs.readFileSync(path.join(dir, 'clubs.json'), 'utf8')).records[club.id];
  fs.writeFileSync(path.join(dir, 'journal.json'), JSON.stringify({ format: 1, at: 'test', changes: {
    clubs: { [club.id]: { ...c, coins: 1300 } },
    coinLedger: { j1: { id: 'j1', clubId: club.id, delta: 1000, balanceAfter: 1300, reason: 'prize', createdAt: c.createdAt, updatedAt: c.createdAt } },
  } }));
  db = openDb({ dir });
  assert.equal(db.store.get('clubs', club.id).coins, 1300);
  assert.ok(db.store.get('coinLedger', 'j1'));
  assert.ok(!fs.existsSync(path.join(dir, 'journal.json')));
  await db.close();
});

test('a damaged data file falls back to the previous copy', async () => {
  const dir = tmp();
  let db = openDb({ dir });
  await db.accounts.signUp(NEW);
  await db.accounts.signUp({ ...NEW, email: 'two@example.com', clubName: 'Second FC' });
  await db.close();
  fs.writeFileSync(path.join(dir, 'accounts.json'), '{"format":1,"recor');   // cut off half-way
  db = openDb({ dir });
  assert.equal(db.store.count('accounts'), 1, 'the copy from before the last save');
  await db.close();
});

test('refuses to start empty when a file and its copy are both damaged', async () => {
  const dir = tmp();
  let db = openDb({ dir });
  await db.accounts.signUp(NEW);
  await db.accounts.signUp({ ...NEW, email: 'two@example.com', clubName: 'Second FC' });
  await db.close();
  fs.writeFileSync(path.join(dir, 'accounts.json'), 'garbage');
  fs.writeFileSync(path.join(dir, 'accounts.json.prev'), 'garbage');
  assert.throws(() => openDb({ dir }), { code: 'corrupt' });
});

test('backups are made and old ones are pruned', async () => {
  const dir = tmp();
  const db = openDb({ dir, keepBackups: 3 });
  await db.accounts.signUp(NEW);
  for (let i = 0; i < 5; i++) { db.backup(); await new Promise((r) => setTimeout(r, 5)); }
  const kept = fs.readdirSync(path.join(dir, 'backups'));
  assert.equal(kept.length, 3);
  assert.ok(fs.existsSync(path.join(dir, 'backups', kept.at(-1), 'accounts.json')));
  await db.close();
});

test('one-time keys: the same buy sent twice is only done once', async () => {
  const db = openDb({ dir: tmp(), backupEveryHours: 0 });
  const { account, club } = await db.accounts.signUp(NEW);
  const { addCoinsTx } = require('../src/coins');
  const buy = () => db.idempotency.once(account.id, 'key-12345678', (tx) => ({ coins: addCoinsTx(tx, club.id, -100, 'shop') }));
  const [a, b] = await Promise.all([buy(), buy()]);
  assert.equal(a.coins, 200);
  assert.equal(b.repeated, true);
  assert.equal(db.store.get('clubs', club.id).coins, 200);
  await assert.rejects(db.idempotency.once(account.id, 'bad key!', () => 1), { code: 'bad_key' });
  await db.close();
});

test('inbox: add, count, mark read; changes are announced to listeners', async () => {
  const db = openDb({ dir: tmp(), backupEveryHours: 0 });
  const { account } = await db.accounts.signUp(NEW);
  const seen = [];
  db.store.onCommit((c) => seen.push(...(c.notifications || [])));
  await db.notifications.add(account.id, { kind: 'reward', title: 'You won 80 MW' });
  assert.equal(db.notifications.unreadCount(account.id), 1);
  assert.equal(seen[0].title, 'You won 80 MW');
  assert.equal(await db.notifications.markRead(account.id, 'all'), 1);
  assert.equal(db.notifications.unreadCount(account.id), 0);
  await db.close();
});

test('moderation: warn, mute and suspend are logged and reach the inbox; the owner is protected from bots', async () => {
  const db = openDb({ dir: tmp(), backupEveryHours: 0 });
  const { account } = await db.accounts.signUp(NEW);
  await db.moderation.act({ actor: 'bot:referee', kind: 'mute', accountId: account.id, reason: 'Spam', minutes: 60 });
  assert.equal(db.moderation.isMuted(db.store.get('accounts', account.id)), true);
  assert.equal(db.moderation.log().length, 1);
  assert.equal(db.notifications.list(account.id)[0].kind, 'moderation');
  await db.accounts.setRoleByEmail(NEW.email, 'owner');
  await assert.rejects(db.moderation.act({ actor: 'bot:referee', kind: 'warn', accountId: account.id, reason: 'x' }), { code: 'protected' });
  await db.close();
});
