// The moderation bots' rules. There are no human moderators: these decide, the owner
// can see and undo every decision. Pure functions, so they are easy to test and tune.

// ─── reading text ────────────────────────────────────────────────────────────
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };

/** Lower case, undo leetspeak, squash repeated letters and spacing tricks ("f u c k", "fuuuck"). */
function normalize(text) {
  let s = String(text || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  s = s.replace(/[013457@$!]/g, (c) => LEET[c]);
  s = s.replace(/(.)\1{2,}/g, '$1$1');
  return s;
}
const squash = (s) => s.replace(/[^a-z]/g, '');

// Kept short on purpose: this is a first filter, the owner sees everything it does.
const RULES = [
  // severe: hate, sexual content involving anyone, threats of harm
  { cat: 'hate', level: 3, re: /\b(nigg(a|er)s?|fag(got)?s?|retard(ed)?|tribalist|kill all)\b/ },
  { cat: 'sexual', level: 3, re: /\b(porn|nudes?|send nudes|rape|child ?porn|underage)\b/ },
  { cat: 'threat', level: 3, re: /\b(i('?ll| will) (kill|find|hurt) (you|u)|kill (yourself|urself|ur ?self)|kys)\b/ },
  // serious: scams, real-money trading, account selling, doxxing
  { cat: 'scam', level: 2, re: /\b(send (me )?(naira|money|cash)|pay ?(me|first)|bank (details|account)|account for sale|sell(ing)? (my )?account|buy (mw|metaworks|coins) (for|with) (naira|cash|money)|whatsapp me on|dm me for (coins|mw))\b/ },
  { cat: 'personal', level: 2, re: /\b(\+?234\d{10}|0[789][01]\d{8}|home address|i know where you live)\b/ },
  // mild: swearing and insults
  { cat: 'swearing', level: 1, re: /\b(fuck(ing|er|ed)?|shit|bitch(es)?|bastard|asshole|dickhead|pussy|motherfucker|mumu|werey|olodo)\b/ },
];
const SQUASHED = [
  { cat: 'hate', level: 3, re: /nigger|faggot/ },
  { cat: 'swearing', level: 1, re: /fuck|motherfucker/ },
];

const LEVEL_NAME = ['none', 'mild', 'serious', 'severe'];

/**
 * Check a message, post, note or name. Returns
 *   { ok, level: 0-3, severity: 'none'|'mild'|'serious'|'severe', categories, clean }
 * `clean` has swear words starred out, for places that show mild text instead of blocking it.
 */
function checkText(text) {
  const raw = String(text || '');
  const n = normalize(raw);
  const s = squash(n);
  const cats = new Set();
  let level = 0;
  for (const r of RULES) if (r.re.test(n)) { cats.add(r.cat); level = Math.max(level, r.level); }
  for (const r of SQUASHED) if (r.re.test(s)) { cats.add(r.cat); level = Math.max(level, r.level); }
  const spam = spamScore(raw);
  if (spam >= 2) { cats.add('spam'); level = Math.max(level, 1); }
  const clean = level === 1 ? raw.replace(/\b(\w)(\w*)\b/g, (w, a, b) => (RULES[5].re.test(normalize(w)) ? a + '*'.repeat(b.length) : w)) : raw;
  return { ok: level === 0, level, severity: LEVEL_NAME[level], categories: [...cats], clean };
}

/** Links, shouting, character floods. 0 = fine, 2+ = spam. */
function spamScore(raw) {
  let score = 0;
  if (/(https?:\/\/|www\.|\.com\b|\.ng\b|bit\.ly|wa\.me|t\.me)/i.test(raw)) score += 2;
  const letters = raw.replace(/[^a-z]/gi, '');
  if (letters.length >= 12 && letters === letters.toUpperCase()) score += 1;
  if (/(.)\1{9,}/.test(raw)) score += 1;
  if (/(\b\w+\b)(\s+\1\b){4,}/i.test(raw)) score += 1;
  return score;
}

/** Same message again and again? recent = this player's last few messages (strings). */
function isRepeat(text, recent = []) {
  const n = squash(normalize(text));
  return n.length > 0 && recent.filter((r) => squash(normalize(r)) === n).length >= 2;
}

const RESERVED = /\b(volta|fourside|admin|owner|moderator|mod team|staff|official|support|system)\b/;

/** Club, group or stadium names: no swearing at all, and nothing that pretends to be Fourside staff. */
function nameProblem(name) {
  const n = normalize(name);
  if (checkText(name).level > 0) return 'That name isn\'t allowed. Pick something else.';
  if (RESERVED.test(n)) return 'Names can\'t look like Fourside staff or the game itself.';
  return null;
}

// ─── the referee bot: deciding a report ─────────────────────────────────────
/**
 * The ladder for a player's record: more warnings, stricter outcome.
 * Returns { kind: 'warn'|'mute'|'suspend', minutes }.
 */
function ladder(priorWarnings, level) {
  if (level >= 3) return { kind: 'suspend', minutes: priorWarnings >= 2 ? 7 * 1440 : 1440 };
  if (level === 2) return priorWarnings >= 2 ? { kind: 'suspend', minutes: 1440 } : { kind: 'mute', minutes: 1440 };
  if (priorWarnings >= 4) return { kind: 'suspend', minutes: 1440 };
  if (priorWarnings >= 2) return { kind: 'mute', minutes: 60 };
  return { kind: 'warn', minutes: 0 };
}

/**
 * Decide a report the moment it's filed.
 * ctx: { text, priorWarnings, reporters (distinct people reporting this thing, this one included),
 *        reporterTrust (0..1), targetIsOwner, targetIsAi }
 * Returns { decision: 'act'|'dismiss'|'escalate'|'watch', action?, minutes?, hide, reason, flag? }
 */
function triage(report, ctx = {}) {
  const { text = '', priorWarnings = 0, reporters = 1, reporterTrust = 0.5, targetIsOwner = false, targetIsAi = false } = ctx;
  const check = checkText(text);
  const hide = (lvl) => lvl >= 1 && ['post', 'reply', 'message', 'badge', 'club', 'group'].includes(report.targetType);

  if (targetIsOwner) return { decision: 'escalate', hide: false, reason: 'Reports about the owner go straight to the owner\'s inbox.' };
  if (targetIsAi) return { decision: 'escalate', hide: false, reason: 'An AI manager was reported; the owner checks its settings.' };

  if (report.reason === 'cheating') {
    // A bot can't see cheating in a sentence. The match watch bot checks the games; the owner decides.
    return { decision: 'escalate', hide: false, reason: 'Cheating reports are checked against match records and sent to the owner.', flag: 'match' };
  }

  if (report.reason === 'offensive_name' && report.targetType === 'club') {
    const problem = nameProblem(text);
    if (problem) {
      const step = ladder(priorWarnings, Math.max(1, check.level));
      return { decision: 'act', action: step.kind, minutes: step.minutes, hide: true, reason: 'Offensive club name', resetName: true };
    }
  }

  if (check.level >= 1) {
    const step = ladder(priorWarnings, check.level);
    return {
      decision: 'act', action: step.kind, minutes: step.minutes, hide: hide(check.level),
      reason: `Broke the rules: ${check.categories.join(', ')}`, flag: check.level >= 3 ? 'report' : null,
    };
  }

  // Nothing in the words themselves. Several trusted people reporting the same thing still counts.
  const weight = reporters * (0.5 + reporterTrust);
  if (weight >= 3) {
    const step = ladder(priorWarnings, 1);
    return { decision: 'act', action: step.kind, minutes: step.minutes, hide: hide(1), reason: `Reported by ${reporters} players` };
  }
  if (report.reason === 'other' || reporters > 1) return { decision: 'watch', hide: false, reason: 'Not enough to act on yet. It will be acted on if more players report it.' };
  return { decision: 'dismiss', hide: false, reason: 'No rule break found. Thanks for looking out for the game.' };
}

/** How much to trust a reporter, from their past reports (0..1). New reporters start at 0.5. */
function reporterTrust(past) {
  const done = past.filter((r) => r.status === 'actioned' || r.status === 'dismissed');
  if (done.length < 3) return 0.5;
  return Math.max(0.1, Math.min(1, done.filter((r) => r.status === 'actioned').length / done.length + 0.2));
}

// ─── the economy watch bot ──────────────────────────────────────────────────
/** Coins earned in 24h (not counting bought MW) above this look odd. */
const COIN_JUMP_24H = 20000;
function coinJump(gained) { return gained >= COIN_JUMP_24H; }

// ─── the alt watch bot ──────────────────────────────────────────────────────
const ALT_SIGNUPS_PER_PLACE_24H = 3;

// ─── the match watch bot (used once matches move to the server, group 3) ───
/**
 * matches: [{ homeId, awayId, homeGoals, awayGoals, playedAt (ms) }] in the last day.
 * Spots win trading (the same two clubs again and again, one always winning) and impossible scores.
 */
function matchAnomalies(matches, { pairLimit = 6, maxGoals = 20 } = {}) {
  const out = [];
  const pairs = new Map();
  for (const m of matches) {
    if (m.homeGoals > maxGoals || m.awayGoals > maxGoals) out.push({ kind: 'score', clubs: [m.homeId, m.awayId], summary: `Odd score ${m.homeGoals}-${m.awayGoals}` });
    const key = [m.homeId, m.awayId].sort().join('|');
    const p = pairs.get(key) || { n: 0, wins: {} };
    p.n++;
    const w = m.homeGoals > m.awayGoals ? m.homeId : m.awayGoals > m.homeGoals ? m.awayId : null;
    if (w) p.wins[w] = (p.wins[w] || 0) + 1;
    pairs.set(key, p);
  }
  for (const [key, p] of pairs) {
    const top = Math.max(0, ...Object.values(p.wins));
    if (p.n >= pairLimit && top / p.n >= 0.85) out.push({ kind: 'win_trading', clubs: key.split('|'), summary: `Played each other ${p.n} times in a day; one side won ${top}` });
  }
  return out;
}

module.exports = { normalize, checkText, spamScore, isRepeat, nameProblem, ladder, triage, reporterTrust, COIN_JUMP_24H, coinJump, ALT_SIGNUPS_PER_PLACE_24H, matchAnomalies };
