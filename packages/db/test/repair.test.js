// Old saves: players that share a name get a middle initial when the database opens.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb } = require('../src');

test('opening old data with two players of the same name renames the later one', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'volta-repair-'));
  const p = (id, at) => ({ id, name: 'Tunde Bello', clubId: null, role: 'outfield', pos: 'MID', rarity: 'Common', stats: { pace: 50 }, level: 1, condition: 100, morale: 70, createdAt: at });
  fs.writeFileSync(path.join(dir, 'players.json'), JSON.stringify({ format: 1, records: { a: p('a', '2026-12-01T00:00:00Z'), b: p('b', '2026-12-02T00:00:00Z') } }));
  const db = openDb({ dir, backupEveryHours: 0 });
  assert.equal(db.store.get('players', 'a').name, 'Tunde Bello');
  assert.equal(db.store.get('players', 'b').name, 'Tunde A. Bello');
  await db.close();
  const again = openDb({ dir, backupEveryHours: 0 });
  assert.equal(again.store.get('players', 'b').name, 'Tunde A. Bello', 'the fix was saved');
  await again.close();
});
