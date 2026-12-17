// Ballon d'Or night (phase 9, schedule and awards by Dogara before phase 10): a monthly awards ceremony, watched
// live in first person by the people a smart system invites. Everyone else gets only the list of winners afterwards.
//
// When: invitations and voting open on the 20th; the night starts at 6:00 PM Lagos on the last day of the month,
// live and the same for everyone (join midway and you land where the room is). A guest chat sits beside it and goes
// when it ends. Winners get their trophy even if they missed it.
// Awards, in the order they're handed out: every award of the real Ballon d'Or night that fits a men's game
// (Kopa, Yashin, Gerd Müller, Johan Cruyff, Club of the Year, Sócrates), Fourside's own (Playmaker, Defender,
// Breakout, Fans' Favourite) and last the Ballon d'Or itself.
// Every award has a public vote: one vote per manager per award, from the 20th until the night starts.
// The winner = performance (scaled to the best nominee) blended with the vote share; the weight of the vote differs.
const CEREMONY = { INVITE_DAY: 20, HOUR: 18, MIN_APPS: 3, YOUNG_AGE: 21, BREAKOUT_OVR: 72, MAX_INVITES: 60, TOP_RATING: 5, TOP_LEVEL: 3, CHAT_MAX: 200, CHAT_LEN: 160 };
const AWARDS = [
  { key: 'kopa', name: 'Kopa Trophy', how: 'Best young player, 21 or under', prize: 1000, nominees: 4, vote: 0.25 },
  { key: 'yashin', name: 'Yashin Trophy', how: 'Best goalkeeper: clean sheets and ratings', prize: 1200, nominees: 4, vote: 0.25 },
  { key: 'defender', name: 'Defender of the Month', how: 'Best average rating at the back, and wins', prize: 1000, nominees: 4, vote: 0.25 },
  { key: 'playmaker', name: 'Best Playmaker', how: 'Best average rating in midfield', prize: 1000, nominees: 4, vote: 0.25 },
  { key: 'breakout', name: 'Breakout Player', how: 'The best month from a player rated under 72', prize: 800, nominees: 4, vote: 0.3 },
  { key: 'gerd', name: 'Gerd Müller Trophy', how: 'Top scorer of the month', prize: 1500, nominees: 4, vote: 0.15 },
  { key: 'socrates', name: 'Sócrates Award', how: 'The most generous manager: gifts and loans to other managers', prize: 1000, nominees: 3, vote: 0.4 },
  { key: 'club', name: 'Club of the Month', how: 'Most points and goals in competition matches', prize: 1500, nominees: 4, vote: 0.2 },
  { key: 'cruyff', name: 'Johan Cruyff Trophy', how: 'Manager of the month: points per game', prize: 2000, nominees: 4, vote: 0.25 },
  { key: 'fans', name: "Fans' Favourite", how: 'Decided by the managers\' vote alone', prize: 600, nominees: 5, vote: 1 },
  { key: 'ballon', name: "Ballon d'Or", how: 'The best player of the month: ratings, goals, wins, awards and the vote', prize: 0, nominees: 7, vote: 0.3 },   // prize = Player of the Month's
];
// Seconds: how long each part of the night lasts on screen (the same for everyone, timed from startAt). Longer than phase 9's.
const T = { INTRO: 30, TITLE: 8, NOMINEE: 4.5, ENVELOPE: 7, WINNER: 12, OUTRO: 25 };

const avg = (l) => (l.apps ? l.ratingSum / l.apps : 0);
const top = (list, score, n, tie = () => 0) => list.filter((x) => score(x) > 0).sort((a, b) => score(b) - score(a) || tie(a, b)).slice(0, n).map((x) => ({ x, score: score(x) }));
const idOf = (n) => n.playerId || n.clubId;

/**
 * The shortlists (on the 20th) or the refreshed nominees (when the night starts). lines = the month's statLines
 * (with pos, age, ovr, clubName); managers = [{clubId, club, pts, gd, gf, played}]; ballon = [{...line, pts}] ranked
 * (Player of the Month race); givers = [{clubId, club, given}]. Each nominee carries `score` (performance).
 * Returns the awards that have at least one nominee, best performance first (before votes).
 */
function pickAwards({ lines = [], managers = [], ballon = [], givers = [] }) {
  const P = ({ x: l, score }, stat) => ({ playerId: l.playerId, clubId: l.clubId, name: l.name, club: l.clubName || '', pos: l.pos || '', stat, score });
  const M = ({ x: m, score }, stat) => ({ clubId: m.clubId, name: m.club, club: m.club, stat, score });
  const enough = lines.filter((l) => l.apps >= CEREMONY.MIN_APPS);
  const mgr = managers.filter((m) => m.played >= CEREMONY.MIN_APPS);
  const pick = {
    kopa: top(enough.filter((l) => (l.age || 99) <= CEREMONY.YOUNG_AGE), (l) => Math.round(avg(l) * 10) + l.goals * 3 + l.motm * 4, 4).map((r) => P(r, `${avg(r.x).toFixed(1)} avg · ${r.x.goals} goals`)),
    yashin: top(lines.filter((l) => l.pos === 'GK'), (l) => (l.cs || 0) * 10 + Math.round(avg(l) * 3), 4, (a, b) => avg(b) - avg(a)).map((r) => P(r, `${r.x.cs || 0} clean sheets · ${avg(r.x).toFixed(1)} avg`)),
    defender: top(enough.filter((l) => l.pos === 'DEF'), (l) => Math.round(avg(l) * 10) + l.wins * 2 + l.motm * 3, 4).map((r) => P(r, `${avg(r.x).toFixed(2)} avg · ${r.x.wins} wins`)),
    playmaker: top(enough.filter((l) => l.pos === 'MID'), (l) => Math.round(avg(l) * 100), 4).map((r) => P(r, `${avg(r.x).toFixed(2)} average rating`)),
    breakout: top(enough.filter((l) => (l.ovr || 99) < CEREMONY.BREAKOUT_OVR), (l) => Math.round(avg(l) * 10) + l.goals * 2 + l.motm * 3, 4).map((r) => P(r, `Rated ${r.x.ovr} · ${avg(r.x).toFixed(1)} avg`)),
    gerd: top(lines, (l) => l.goals * 100 - l.apps, 4).map((r) => P(r, `${r.x.goals} goals in ${r.x.apps}`)),
    socrates: top(givers, (g) => g.given, 3).map((r) => M(r, `Gave ${r.x.given.toLocaleString('en')} MW to other managers`)),
    club: top(mgr, (m) => m.pts * 10 + (m.gf || 0) + 1, 4).map((r) => M(r, `${r.x.pts} pts · ${r.x.gf || 0} goals in ${r.x.played}`)),
    cruyff: top(mgr, (m) => Math.round((m.pts / m.played) * 1000) + m.gd + 500, 4).map((r) => M(r, `${(r.x.pts / r.x.played).toFixed(2)} pts a game · GD ${r.x.gd >= 0 ? '+' : ''}${r.x.gd}`)),
    fans: top(ballon, (l) => l.pts, 5).map((r) => P(r, `${r.x.goals} goals · ${r.x.motm} player of the match`)),
    ballon: top(ballon, (l) => l.pts, 7).map((r) => P(r, `${r.x.pts} points · ${r.x.goals} goals`)),
  };
  return AWARDS.filter((a) => pick[a.key].length).map((a) => ({ key: a.key, name: a.name, how: a.how, prize: a.prize, vote: a.vote, nominees: pick[a.key].slice(0, a.nominees) }));
}

/** Keep the shortlist from the 20th, refresh each nominee's performance from `fresh` (same award keys). */
function refresh(shortlist, fresh) {
  return shortlist.map((a) => {
    const f = (fresh.find((x) => x.key === a.key) || { nominees: [] }).nominees;
    return { ...a, nominees: a.nominees.map((n) => { const g = f.find((y) => idOf(y) === idOf(n)); return g ? { ...n, stat: g.stat, score: g.score } : n; }) };
  });
}

/**
 * Votes decide with performance: votes = { awardKey: { accountId: nomineeId } }. Each award's nominees are
 * re-ordered so the winner is nominees[0]; each nominee gets `votes` and `pct` (share of the vote).
 */
function decide(awards, votes = {}) {
  return awards.map((a) => {
    const cast = Object.values(votes[a.key] || {}), total = cast.length;
    const best = Math.max(1, ...a.nominees.map((n) => n.score || 0));
    const w = a.vote == null ? 0.25 : a.vote;
    const scored = a.nominees.map((n, i) => {
      const v = cast.filter((id) => id === idOf(n)).length, share = total ? v / total : 0;
      return { ...n, votes: v, pct: Math.round(share * 100), final: (1 - w) * ((n.score || 0) / best) + w * share - i * 1e-6 };
    });
    // the vote alone (Fans' Favourite) with no votes at all: performance decides
    if (w >= 1 && !total) scored.forEach((n) => { n.final = (n.score || 0) / best; });
    scored.sort((x, y) => y.final - x.final);
    return { ...a, votes: total, nominees: scored.map(({ final, ...n }) => n) };
  });
}

/** The night's date: 6 PM Lagos on the last day of `month` (YYYY-MM), as ms. offsetMs = Lagos offset. */
function nightAt(month, offsetMs) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Date.UTC(y, m - 1, last, CEREMONY.HOUR) - offsetMs;
}

/** The running order with times (seconds from the start). The winner is always nominees[0]. */
function script(awards) {
  let t = T.INTRO;
  const parts = awards.map((a, i) => {
    const at = t, noms = at + T.TITLE, envelope = noms + a.nominees.length * T.NOMINEE, winner = envelope + T.ENVELOPE, end = winner + T.WINNER;
    t = end;
    return { i, key: a.key, at, noms, envelope, winner, end };
  });
  return { parts, length: Math.ceil(t + T.OUTRO) };
}

/** Where the night is at `sec` seconds in: intro / title / nominees (which one) / envelope / winner / outro. */
function stageAt(sc, sec) {
  if (sec < 0) return { phase: 'before', award: -1 };
  if (sec < T.INTRO) return { phase: 'intro', award: -1 };
  for (const p of sc.parts) {
    if (sec >= p.end) continue;
    if (sec < p.noms) return { phase: 'title', award: p.i };
    if (sec < p.envelope) return { phase: 'nominees', award: p.i, shown: Math.floor((sec - p.noms) / T.NOMINEE) + 1 };
    if (sec < p.winner) return { phase: 'envelope', award: p.i };
    return { phase: 'winner', award: p.i };
  }
  return sec < sc.length ? { phase: 'outro', award: -1 } : { phase: 'done', award: -1 };
}

/**
 * Who gets an invitation, and why. clubs = [{clubId, accountId, mmr, level}], prevWinners = clubIds.
 * Returns [{accountId, clubId, why}] (one per account), nominees first.
 */
function invites({ awards = [], clubs = [], prevWinners = [], ownerAccountId = null }) {
  const out = new Map();
  const add = (c, why) => { if (c && c.accountId && !out.has(c.accountId) && out.size < CEREMONY.MAX_INVITES) out.set(c.accountId, { accountId: c.accountId, clubId: c.clubId, why }); };
  const byId = new Map(clubs.map((c) => [c.clubId, c]));
  for (const a of awards) for (const n of a.nominees) add(byId.get(n.clubId), !n.playerId ? `You're nominated for the ${a.name}` : `${n.name} is nominated for the ${a.name}`);
  for (const id of prevWinners) add(byId.get(id), 'Last month\'s winner');
  clubs.slice().sort((a, b) => (b.mmr || 0) - (a.mmr || 0)).slice(0, CEREMONY.TOP_RATING).forEach((c) => add(c, 'One of the top 5 managers'));
  clubs.slice().sort((a, b) => (b.level || 0) - (a.level || 0)).slice(0, CEREMONY.TOP_LEVEL).forEach((c) => add(c, 'One of the most experienced managers'));
  if (ownerAccountId && !out.has(ownerAccountId)) out.set(ownerAccountId, { accountId: ownerAccountId, clubId: null, why: 'Owner' });
  return [...out.values()];
}

module.exports = { CEREMONY, AWARDS, T, pickAwards, refresh, decide, nightAt, idOf, script, stageAt, invites };
