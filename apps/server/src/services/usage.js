// What people use (owner analysis): every signed-in request counts toward a part of the game, per Lagos day.
// Counted in memory and written every 30 seconds as one row a day, so it costs nothing per tap.
const { time: { lagosDay } } = require('@volta/game-core');

// first path part after /api/ (or a longer prefix) -> the part of the game it belongs to
const AREAS = [
  [/^\/api\/(match|online|challenge|shootout|play|matches|live-matches|watch|replays)\b/, 'Matches'],
  [/^\/api\/(shop|playstyles)\b/, 'Stadium, kits and shop'],
  [/^\/api\/(managers|profile|leaderboard)\b/, 'Managers and leaderboard'],
  [/^\/api\/club\/(life|chant|hustle)\b/, 'Club life and hustles'],
  [/^\/api\/(invites|feedback|reports)\b/, 'Lounge, news and friends'],
  [/^\/api\/(market|auctions|offers|packs|agent)\b/, 'Transfers and packs'],
  [/^\/api\/club\/(train|talk|academy|insure|medical|contracts?)\b/, 'Training and squad care'],
  [/^\/api\/club\/(lineup|plan|squads|tactics|formation|setpieces)/, 'Tactics and lineup'],
  [/^\/api\/club\/(stadium|kits|badge|identity|theme|shop|buy|equip)/, 'Stadium, kits and shop'],
  [/^\/api\/club\/(savings|loans|lend)/, 'Bank and loans'],
  [/^\/api\/club\/(daily|spin|missions|claim)/, 'Daily rewards and spin'],
  [/^\/api\/(study|club\/study|match\/study)/, 'Study opponent'],
  [/^\/api\/comps\/(bets|predict)/, 'Bets and predictions'],
  [/^\/api\/comps\b/, 'Leagues, cup and tournaments'],
  [/^\/api\/modes\b/, 'Play modes'],
  [/^\/api\/ceremony\b/, 'Ballon d\'Or'],
  [/^\/api\/(lounge|news|groups|friends|gifts|battles|community|events)\b/, 'Lounge, news and friends'],
  [/^\/api\/(pay|redeem|plans)\b/, 'Plans and payments'],
  [/^\/api\/share\b/, 'Sharing'],
  [/^\/api\/(inbox|notifications)\b/, 'Inbox'],
  [/^\/api\/music\b/, 'Music'],
  [/^\/api\/club\b/, 'My Club'],
];
const areaOf = (p) => { for (const [re, name] of AREAS) if (re.test(p)) return name; return null; };

function createUsage({ db, now = () => Date.now(), log = console, flushMs = 30_000 } = {}) {
  let counts = {}, people = {};
  function hit(pathname, account) {
    if (!account || account.role === 'ai' || account.role === 'owner') return;
    const a = areaOf(pathname); if (!a) return;
    counts[a] = (counts[a] || 0) + 1;
    (people[a] || (people[a] = new Set())).add(account.id);
  }
  async function flush() {
    if (!Object.keys(counts).length) return;
    const c = counts, p = people; counts = {}; people = {};
    const day = lagosDay(now()), id = 'u_' + day;
    try {
      await db.store.transaction((tx) => {
        const cur = tx.get('usageDays', id) || { counts: {}, people: {} };
        const nc = { ...cur.counts }, np = { ...cur.people };
        for (const [k, v] of Object.entries(c)) nc[k] = (nc[k] || 0) + v;
        for (const [k, set] of Object.entries(p)) np[k] = [...new Set([...(np[k] || []), ...set])].slice(0, 5000);
        const doc = { day, at: new Date(now()).toISOString(), counts: nc, people: np };
        if (tx.get('usageDays', id)) tx.update('usageDays', id, doc); else tx.insert('usageDays', id, doc);
      });
    } catch (e) { log.error('[usage] flush', e.message); }
  }
  const timer = flushMs > 0 ? setInterval(() => { flush(); }, flushMs) : null;
  if (timer && timer.unref) timer.unref();
  return { hit, flush, areaOf, stop: () => timer && clearInterval(timer) };
}

module.exports = { createUsage, areaOf };
