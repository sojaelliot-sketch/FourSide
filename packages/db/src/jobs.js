'use strict';
// When each timed job last ran (the clock itself lives in the server).
module.exports = (store) => ({
  lastRun: (name) => { const r = store.get('jobRuns', name); return r ? Date.parse(r.lastRunAt) : 0; },
  record: (name, { ok, ms, error = null, result = null }, at = new Date()) => store.transaction((tx) => {
    const was = tx.get('jobRuns', name) || {};
    const doc = { lastRunAt: at.toISOString(), ok, ms, error: error ? String(error).slice(0, 300) : null, result, runs: (was.runs || 0) + 1 };
    // the last 40 runs, for the owner's bot log
    const brief = result == null ? null : JSON.stringify(result).slice(0, 160);
    doc.history = [{ at: doc.lastRunAt, ok, ms, error: doc.error, brief }, ...(was.history || [])].slice(0, 40);
    return tx.get('jobRuns', name) ? tx.update('jobRuns', name, doc) : tx.insert('jobRuns', name, doc);
  }),
  all: () => store.find('jobRuns'),
});
