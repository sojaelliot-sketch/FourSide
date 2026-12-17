'use strict';
// store.js: Fourside's local JSON database.
//
// Each collection (accounts, sessions, clubs, ...) is one file in the data folder:
//   data/accounts.json  ->  { "format": 1, "savedAt": "...", "records": { "<id>": { ... } } }
//
// What keeps it safe:
//   1. One writer at a time. Every change goes through a queue, so two sign-ups at the
//      same moment can't overwrite each other.
//   2. All-or-nothing changes. A change that touches several files (new account + new
//      club + coin ledger) is first written to a journal file. If the computer dies
//      half-way, the journal is replayed on the next start, so you never get an
//      account without its club.
//   3. Safe file writes. A file is written to a temporary copy, flushed to disk, then
//      swapped in with one rename. A crash leaves either the old file or the new one,
//      never half a file. The previous version is kept as <name>.json.prev.
//   4. One server per data folder. A lock file stops a second copy of the server from
//      writing to the same files.
//   5. Checks before saving. Every record is checked against its collection's rules,
//      and unique fields (like email) are enforced, before anything touches the disk.
//   6. Backups. A full copy is made on start and every few hours into data/backups/,
//      keeping the newest 28.
//
// Limits (fine for thousands of players, not millions): everything is held in memory,
// and a change rewrites that collection's whole file.

const fs = require('node:fs');
const path = require('node:path');

const FORMAT = 1;

class StoreError extends Error {
  constructor(code, message) { super(message); this.code = code; this.name = 'StoreError'; }
}

class JsonStore {
  /**
   * @param {object} opts
   * @param {string} opts.dir                    data folder
   * @param {object} opts.collections            { name: { validate?(doc) -> string|null, unique?: ['field'] } }
   * @param {number} [opts.backupEveryHours=6]
   * @param {number} [opts.keepBackups=28]
   */
  constructor({ dir, collections, backupEveryHours = 6, keepBackups = 28 }) {
    this.dir = path.resolve(dir);
    this.specs = collections;
    this.backupEveryMs = backupEveryHours * 3600_000;
    this.keepBackups = keepBackups;
    this.data = {};              // name -> Map(id -> doc)
    this.queue = Promise.resolve();
    this.clock = () => Date.now();   // the server may set its game clock here, so stamps follow it
    this.opened = false;
    this.lockFile = path.join(this.dir, '.lock');
    this.journalFile = path.join(this.dir, 'journal.json');
    this.backupTimer = null;
    this.broken = null;
    this.commitListeners = [];   // told about every saved change (the live channel uses this)
  }

  /**
   * Call fn(changes) after every saved change. changes = { collection: [doc or { id, removed: true }] }.
   * Listeners run after the change is safe; an error in one is logged and never undoes the change.
   */
  onCommit(fn) { this.commitListeners.push(fn); return () => { this.commitListeners = this.commitListeners.filter((f) => f !== fn); }; }

  _notify(staged) {
    if (!this.commitListeners.length) return;
    const changes = {};
    for (const [name, docs] of staged) changes[name] = [...docs].map(([id, d]) => (d ? structuredClone(d) : { id, removed: true }));
    for (const fn of this.commitListeners) {
      try { fn(changes); } catch (err) { console.error('[db] commit listener failed:', err); }
    }
  }

  // ─── opening and closing ──────────────────────────────────────────────────

  open() {
    if (this.opened) return this;
    fs.mkdirSync(this.dir, { recursive: true });
    this._takeLock();
    try {
      for (const name of Object.keys(this.specs)) this.data[name] = this._loadCollection(name);
      this._replayJournal();
      this._repair();
      this._checkUnique();
      this.opened = true;
      this.backup('start');
      if (this.backupEveryMs > 0) {
        this.backupTimer = setInterval(() => { this.queue = this.queue.then(() => this.backup('timer')).catch(() => {}); }, this.backupEveryMs);
        this.backupTimer.unref();
      }
    } catch (err) {
      this._releaseLock();
      throw err;
    }
    return this;
  }

  /** Waits for pending writes, then lets go of the lock. */
  async close() {
    if (!this.opened) return;
    await this.queue.catch(() => {});
    if (this.backupTimer) clearInterval(this.backupTimer);
    this._releaseLock();
    this.opened = false;
  }

  // ─── reading (instant, from memory; you get a copy, so editing it changes nothing) ───

  get(name, id) {
    const doc = this._col(name).get(String(id));
    return doc ? structuredClone(doc) : null;
  }

  find(name, test = () => true) {
    const out = [];
    for (const doc of this._col(name).values()) if (test(doc)) out.push(structuredClone(doc));
    return out;
  }

  findOne(name, test) {
    for (const doc of this._col(name).values()) if (test(doc)) return structuredClone(doc);
    return null;
  }

  count(name, test = () => true) {
    let n = 0;
    for (const doc of this._col(name).values()) if (test(doc)) n++;
    return n;
  }

  // ─── writing: always inside a transaction ────────────────────────────────

  /**
   * Run `fn(tx)` as one all-or-nothing change. Changes wait their turn in a queue.
   *   await store.transaction((tx) => {
   *     tx.insert('accounts', id, { ... });
   *     tx.update('clubs', clubId, { coins: 10 });
   *   });
   * If fn throws, nothing is saved. Returns whatever fn returns.
   */
  transaction(fn) {
    const run = this.queue.then(() => this._runTransaction(fn));
    this.queue = run.catch(() => {});   // one failed change doesn't block the next
    return run;
  }

  async _runTransaction(fn) {
    if (!this.opened) throw new StoreError('closed', 'The database is not open.');
    if (this.broken) throw new StoreError('disk_trouble', 'Saving is paused because the data files could not be written. Restart the server.');
    const staged = new Map();   // name -> Map(id -> doc | null)
    const tx = this._makeTx(staged);
    const result = await fn(tx);
    tx._done = true;
    if (staged.size === 0) return result;

    // Check every changed record before touching the disk.
    for (const [name, changes] of staged) {
      const spec = this.specs[name];
      for (const [id, doc] of changes) {
        if (doc && spec.validate) {
          const problem = spec.validate(doc);
          if (problem) throw new StoreError('invalid', `${name}/${id}: ${problem}`);
        }
      }
      this._checkUniqueAfter(name, changes);
    }

    // 1. Journal first: if we crash after this, the change is replayed on start.
    const journal = { format: FORMAT, at: new Date().toISOString(), changes: {} };
    for (const [name, changes] of staged) journal.changes[name] = Object.fromEntries(changes);
    writeFileAtomic(this.journalFile, JSON.stringify(journal));

    // The journal is the moment the change counts as saved. 2. Apply in memory,
    // 3. write each changed file, 4. remove the journal.
    this._apply(staged);
    try {
      for (const name of staged.keys()) this._saveCollection(name);
      fs.rmSync(this.journalFile, { force: true });
    } catch (err) {
      // The change is safe in the journal, but the disk is in trouble (full? removed?).
      // Stop taking new changes; restarting the server replays the journal.
      this.broken = err;
      console.error(`[db] Could not write data files (${err.message}). New changes are paused until the server restarts.`);
    }
    this._notify(staged);
    return result;
  }

  _makeTx(staged) {
    const store = this;
    const stage = (name) => { store._col(name); if (!staged.has(name)) staged.set(name, new Map()); return staged.get(name); };
    const current = (name, id) => {
      const s = staged.get(name);
      if (s && s.has(id)) return s.get(id);
      return store._col(name).get(id) || null;
    };
    const guard = (t) => { if (t._done) throw new StoreError('tx_finished', 'This transaction has already finished.'); };
    return {
      _done: false,
      get(name, id) { const d = current(name, String(id)); return d ? structuredClone(d) : null; },
      find(name, test = () => true) {
        const seen = new Map(store._col(name));
        const s = staged.get(name);
        if (s) for (const [id, d] of s) { if (d) seen.set(id, d); else seen.delete(id); }
        return [...seen.values()].filter(test).map((d) => structuredClone(d));
      },
      findOne(name, test) { return this.find(name, test)[0] || null; },
      insert(name, id, doc) {
        guard(this);
        id = String(id);
        if (current(name, id)) throw new StoreError('exists', `${name}/${id} already exists.`);
        const now = new Date(store.clock()).toISOString();
        const full = { ...structuredClone(doc), id, createdAt: doc.createdAt || now, updatedAt: now };
        stage(name).set(id, full);
        return structuredClone(full);
      },
      update(name, id, patch) {
        guard(this);
        id = String(id);
        const cur = current(name, id);
        if (!cur) throw new StoreError('missing', `${name}/${id} does not exist.`);
        const next = { ...cur, ...structuredClone(patch), id, createdAt: cur.createdAt, updatedAt: new Date(store.clock()).toISOString() };
        stage(name).set(id, next);
        return structuredClone(next);
      },
      remove(name, id) {
        guard(this);
        id = String(id);
        if (!current(name, id)) return false;
        stage(name).set(id, null);
        return true;
      },
    };
  }

  _apply(staged) {
    for (const [name, changes] of staged) {
      const col = this._col(name);
      for (const [id, doc] of changes) {
        if (doc) col.set(id, doc); else col.delete(id);
      }
    }
  }

  // ─── unique fields ───────────────────────────────────────────────────────

  _checkUniqueAfter(name, changes) {
    const fields = this.specs[name].unique || [];
    if (!fields.length) return;
    const col = this._col(name);
    for (const field of fields) {
      const seen = new Map();
      for (const [id, doc] of col) {
        if (changes.has(id)) continue;
        const v = uniqueKey(doc[field]);
        if (v != null) seen.set(v, id);
      }
      for (const [id, doc] of changes) {
        if (!doc) continue;
        const v = uniqueKey(doc[field]);
        if (v == null) continue;
        if (seen.has(v) && seen.get(v) !== id) throw new StoreError('duplicate', `${name}: ${field} is already taken.`);
        seen.set(v, id);
      }
    }
  }

  /** A collection can fix old records before the unique check (e.g. players saved before names had to be unique). */
  _repair() {
    for (const [name, spec] of Object.entries(this.specs)) {
      if (!spec.repair) continue;
      const fixed = spec.repair(this._col(name));
      if (fixed > 0) { this._saveCollection(name); console.warn(`[db] Fixed ${fixed} old record(s) in ${name}.`); }
    }
  }

  _checkUnique() {
    for (const name of Object.keys(this.specs)) this._checkUniqueAfter(name, new Map());
  }

  // ─── files ───────────────────────────────────────────────────────────────

  _file(name) { return path.join(this.dir, `${name}.json`); }

  _loadCollection(name) {
    const file = this._file(name);
    const tryRead = (f) => {
      if (!fs.existsSync(f)) return undefined;
      const obj = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (!obj || obj.format !== FORMAT || typeof obj.records !== 'object') throw new Error('not a Fourside data file');
      return new Map(Object.entries(obj.records));
    };
    try {
      const m = tryRead(file);
      if (m) return m;
    } catch (err) {
      // The main file is damaged: fall back to the copy kept from the previous save.
      try {
        const prev = tryRead(file + '.prev');
        if (prev) {
          console.warn(`[db] ${name}.json was unreadable (${err.message}); loaded ${name}.json.prev instead.`);
          fs.copyFileSync(file, `${file}.damaged-${Date.now()}`);
          return prev;
        }
      } catch { /* both bad: fall through */ }
      // Never start with an empty collection by accident: that would look like everyone's data vanished.
      throw new StoreError('corrupt', `${name}.json and its .prev copy are both unreadable. Restore it from ${path.join(this.dir, 'backups')} and start again.`);
    }
    if (fs.existsSync(file + '.prev')) {
      // Main file missing but the previous copy exists: something removed it. Don't guess.
      throw new StoreError('missing_file', `${name}.json is missing but ${name}.json.prev exists. Restore it from backups before starting.`);
    }
    return new Map();   // a brand new collection
  }

  _saveCollection(name) {
    const file = this._file(name);
    const body = JSON.stringify({ format: FORMAT, savedAt: new Date().toISOString(), records: Object.fromEntries(this._col(name)) });
    if (fs.existsSync(file)) fs.copyFileSync(file, file + '.prev');
    writeFileAtomic(file, body);
  }

  _replayJournal() {
    if (!fs.existsSync(this.journalFile)) return;
    let journal;
    try { journal = JSON.parse(fs.readFileSync(this.journalFile, 'utf8')); } catch {
      // The journal itself was cut off mid-write, so its change never started. Drop it.
      fs.rmSync(this.journalFile, { force: true });
      return;
    }
    const staged = new Map();
    for (const [name, changes] of Object.entries(journal.changes || {})) {
      if (!this.specs[name]) continue;
      staged.set(name, new Map(Object.entries(changes)));
    }
    this._apply(staged);
    for (const name of staged.keys()) this._saveCollection(name);
    fs.rmSync(this.journalFile, { force: true });
    console.warn(`[db] Finished a change that was interrupted at ${journal.at}.`);
  }

  // ─── backups ─────────────────────────────────────────────────────────────

  /** Copy every collection file into data/backups/<time>/. Returns the folder. */
  backup(reason = 'manual') {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const root = path.join(this.dir, 'backups');
    const dest = path.join(root, `${stamp}-${reason}`);
    const files = Object.keys(this.specs).map((n) => this._file(n)).filter((f) => fs.existsSync(f));
    if (!files.length) return null;
    fs.mkdirSync(dest, { recursive: true });
    for (const f of files) fs.copyFileSync(f, path.join(dest, path.basename(f)));
    const all = fs.readdirSync(root).filter((d) => fs.statSync(path.join(root, d)).isDirectory()).sort();
    for (const old of all.slice(0, Math.max(0, all.length - this.keepBackups))) fs.rmSync(path.join(root, old), { recursive: true, force: true });
    return dest;
  }

  // ─── lock ────────────────────────────────────────────────────────────────

  _takeLock() {
    try {
      fs.writeFileSync(this.lockFile, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }), { flag: 'wx' });
      return;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
    let holder = null;
    try { holder = JSON.parse(fs.readFileSync(this.lockFile, 'utf8')); } catch { /* unreadable lock */ }
    if (holder && holder.pid && holder.pid !== process.pid && pidAlive(holder.pid)) {
      throw new StoreError('locked', `Another Fourside server (process ${holder.pid}) is already using ${this.dir}. Stop it first.`);
    }
    // Left over from a server that crashed: take it over.
    fs.writeFileSync(this.lockFile, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
  }

  _releaseLock() {
    try {
      const holder = JSON.parse(fs.readFileSync(this.lockFile, 'utf8'));
      if (holder.pid === process.pid) fs.rmSync(this.lockFile, { force: true });
    } catch { /* already gone */ }
  }

  _col(name) {
    const c = this.data[name];
    if (!c) {
      if (!this.specs[name]) throw new StoreError('unknown_collection', `No collection called "${name}".`);
      throw new StoreError('closed', 'The database is not open.');
    }
    return c;
  }
}

// Write to a temporary file, flush it to the disk, then swap it in with one rename.
function writeFileAtomic(file, body) {
  const tmp = `${file}.tmp-${process.pid}`;
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, body);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
  try {   // make the rename itself survive a power cut (not supported on Windows; harmless there)
    const dfd = fs.openSync(path.dirname(file), 'r');
    try { fs.fsyncSync(dfd); } finally { fs.closeSync(dfd); }
  } catch { /* ignore */ }
}

function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (err) { return err.code === 'EPERM'; }
}

function uniqueKey(v) {
  if (v == null || v === '') return null;
  return typeof v === 'string' ? v.toLowerCase() : JSON.stringify(v);
}

module.exports = { JsonStore, StoreError, writeFileAtomic };
