// Fourside runs on Lagos time (West Africa Time, UTC+1, no summer time).
const OFFSET_MS = 3600_000;

/** 'YYYY-MM-DD' in Lagos for a moment (ms or Date). */
function lagosDay(t = Date.now()) { return new Date(+t + OFFSET_MS).toISOString().slice(0, 10); }

/** The moment (ms, UTC) of hh:mm Lagos time on the Lagos day that contains t. */
function lagosAt(t, hh, mm = 0) {
  const d = lagosDay(t);
  return Date.parse(`${d}T00:00:00Z`) - OFFSET_MS + (hh * 60 + mm) * 60_000;
}

/** 'YYYY-MM' in Lagos. */
const lagosMonth = (t = Date.now()) => lagosDay(t).slice(0, 7);

module.exports = { OFFSET_MS, lagosDay, lagosAt, lagosMonth };
