// Timed jobs on Lagos time. Each job's last run is saved, so if the server was off when
// a job was due, it runs once as soon as the server is back (never twice for one slot).
//
//   { name: 'economy-meter', at: '00:05', run }        daily at 00:05 Lagos time
//   { name: 'mod-expire', everyMinutes: 5, run }        every 5 minutes
const { time } = require('@volta/game-core');

function dueSince(job, lastRun, now) {
  if (job.everyMinutes) return now - lastRun >= job.everyMinutes * 60_000;
  const [hh, mm] = job.at.split(':').map(Number);
  let slot = time.lagosAt(now, hh, mm);
  if (slot > now) slot -= 86400_000;   // today's slot hasn't come yet: the latest is yesterday's
  return lastRun < slot;
}

function createJobs({ db, jobs, log = console, tickMs = 30_000, now = () => Date.now() }) {
  const running = new Set();
  let timer = null;

  async function runJob(job, { force = false } = {}) {
    if (running.has(job.name)) return { skipped: 'already running' };
    if (!force && !dueSince(job, db.jobs.lastRun(job.name), now())) return { skipped: 'not due' };
    running.add(job.name);
    const t0 = Date.now();
    try {
      const result = await job.run();
      await db.jobs.record(job.name, { ok: true, ms: Date.now() - t0, result: summarise(result) }, new Date(now()));
      return { ok: true, result };
    } catch (err) {
      log.error(`[jobs] ${job.name} failed:`, err);
      await db.jobs.record(job.name, { ok: false, ms: Date.now() - t0, error: err.message }, new Date(now())).catch(() => {});
      return { ok: false, error: err.message };
    } finally {
      running.delete(job.name);
    }
  }

  async function tick() {
    for (const job of jobs) await runJob(job);   // one at a time, in order
  }

  return {
    jobs,
    tick,
    start() { timer = setInterval(() => tick().catch((e) => log.error('[jobs]', e)), tickMs); timer.unref(); return tick(); },
    stop() { clearInterval(timer); },
    run: (name) => { const j = jobs.find((x) => x.name === name); if (!j) throw new Error('No job ' + name); return runJob(j, { force: true }); },
    list: () => jobs.map((j) => ({ name: j.name, when: j.at ? `daily ${j.at} Lagos` : `every ${j.everyMinutes} min`, about: j.about, lastRun: db.jobs.lastRun(j.name) || null })),
  };
}

const summarise = (r) => (r == null || typeof r === 'number' || typeof r === 'string' ? r : JSON.parse(JSON.stringify(r, (k, v) => (Array.isArray(v) && v.length > 20 ? `${v.length} items` : v))));

module.exports = { createJobs, dueSince };
