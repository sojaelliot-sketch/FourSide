'use strict';
// When each timed job last ran (the clock itself lives in the server).
module.exports = (store) => ({
  lastRun: (name) => { const r = store.get('jobRuns', name); return r ? Date.parse(r.lastRunAt) : 0; },
  record: (name, { ok, ms, error = null, result = null }, at = new Date()) => store.transaction((tx) => {
    const doc = { lastRunAt: at.toISOString(), ok, ms, error: error ? String(error).slice(0, 300) : null, result, runs: ((tx.get('jobRuns', name) || {}).runs || 0) + 1 };
    return tx.get('jobRuns', name) ? tx.update('jobRuns', name, doc) : tx.insert('jobRuns', name, doc);
  }),
  all: () => store.find('jobRuns'),
});
