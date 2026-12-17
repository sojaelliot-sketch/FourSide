// Study opponent runs hundreds of simulated matches. They are shared out over worker threads
// (one per spare CPU core), so a full Study takes a few seconds instead of ten or more.
// Same engine, same seeds: a match simulated here is identical to one simulated inline.
'use strict';
const os = require('os');
const path = require('path');
const { Worker, isMainThread, parentPort } = require('worker_threads');

function runBatch({ home, away, seeds }) {
  const R = require('@volta/match-sim/src/runner');
  const M = require('@volta/game-core').match;
  return seeds.map((seed) => {
    const run = R.finish(R.start(M.matchCfg({ kind: 'division', home, away }), seed));
    const sum = R.summary(run);
    return { score: sum.score, goals: sum.goals, stats: sum.stats };
  });
}

if (!isMainThread && parentPort) {
  parentPort.on('message', ({ id, job }) => {
    try { parentPort.postMessage({ id, out: runBatch(job) }); } catch (e) { parentPort.postMessage({ id, error: String(e && e.stack || e) }); }
  });
}

function createSimPool({ size = Math.max(1, Math.min(6, (os.cpus() || []).length - 1)) } = {}) {
  const workers = [], queue = [], waiting = new Map();
  let nextId = 1, closed = false;
  const spawn = () => {
    const w = new Worker(path.join(__filename));
    w.unref();
    w.busy = false;
    w.on('message', (m) => { const cb = waiting.get(m.id); waiting.delete(m.id); w.busy = false; if (cb) (m.error ? cb.reject(new Error(m.error)) : cb.resolve(m.out)); pump(); });
    w.on('error', (e) => { for (const [id, cb] of waiting) if (cb.w === w) { waiting.delete(id); cb.reject(e); } const i = workers.indexOf(w); if (i >= 0) workers.splice(i, 1); if (!closed) workers.push(spawn()); pump(); });
    return w;
  };
  function pump() {
    for (const w of workers) {
      if (w.busy || !queue.length) continue;
      const t = queue.shift(); w.busy = true; waiting.set(t.id, { ...t, w }); w.postMessage({ id: t.id, job: t.job });
    }
  }
  let idle = null;
  const ensure = () => { if (idle) { clearTimeout(idle); idle = null; } while (workers.length < size) workers.push(spawn()); };
  // threads are let go after 30 s without work, so an idle server holds no extra memory
  const rest = () => { if (idle) clearTimeout(idle); idle = setTimeout(() => { if (!queue.length && !waiting.size) { for (const w of workers) w.terminate(); workers.length = 0; } }, 30000); idle.unref(); };
  /** Simulate seeds in parallel: returns the summaries in seed order. Falls back to inline if threads fail. */
  async function run(home, away, seeds) {
    if (size <= 1 || closed) return runBatch({ home, away, seeds });
    try {
      ensure();
      const chunk = Math.max(2, Math.ceil(seeds.length / (size * 2)));
      const parts = [];
      for (let i = 0; i < seeds.length; i += chunk) {
        const job = { home, away, seeds: seeds.slice(i, i + chunk) };
        parts.push(new Promise((resolve, reject) => { queue.push({ id: nextId++, job, resolve, reject }); }));
      }
      pump();
      const out = (await Promise.all(parts)).flat();
      rest();
      return out;
    } catch (e) { return runBatch({ home, away, seeds }); }
  }
  function close() { closed = true; if (idle) clearTimeout(idle); for (const w of workers) w.terminate(); workers.length = 0; }
  return { run, close, size };
}

module.exports = { createSimPool, runBatch };
