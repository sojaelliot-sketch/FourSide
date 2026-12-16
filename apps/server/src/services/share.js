// Sharing (Dogara: "share squad, share match goal, share score, and from there people can join the game").
// A share is a frozen snapshot, so the link keeps working after the squad changes or the replay is
// pruned. Each link opens a public page (/s/<id>) with the card and a "Join Fourside" button that
// carries the sharer's invite code, so a friend who signs up from it counts as their invite.
//   squad: the starting four and the bench, team rating, record
//   score: the final score, scorers, man of the match
//   goal:  a short clip of the goal (positions of the ball and players, ~10 frames a second),
//          made by playing the stored match again from its seed and inputs: no video is stored.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { GameError } = require('@volta/db');
const { newId } = require('@volta/db/src/ids');
const R = require('@volta/match-sim/src/runner');
const { players: P, club: C, time } = require('@volta/game-core');

const fail = (msg, code = 'not_allowed', status = 400) => { throw new GameError(code, msg, status); };
const PER_DAY = 40;                 // shares a club can make in a day
const CLIP_BEFORE = 7 * 60, CLIP_AFTER = 100, CLIP_EVERY = 5;   // steps (60 a second)
const r1 = (x) => Math.round(x * 10) / 10;

function createShareService({ db, club: CS, publicDir, publicUrl = null, now = () => Date.now() }) {
  const idOk = (id) => /^[A-Za-z0-9_-]{6,40}$/.test(String(id || ''));
  const shortId = () => newId().replace(/-/g, '').slice(0, 10);
  const base = (req) => (publicUrl || `https://${(req && req.headers && req.headers.host) || 'localhost'}`).replace(/\/$/, '');

  /** The goals of a finished match, from its stored commentary. */
  function goalsOf(m, rp) {
    if (!rp || !Array.isArray(rp.log)) return [];
    const names = [m.home, m.away];
    return rp.log.filter((e) => e.kind === 'goal').map((e, i) => {
      const side = String(e.text).startsWith(`GOAL! ${names[1]}.`) ? 1 : 0;
      const who = (String(e.text).match(/^GOAL! .+?\. (.+?)(?:, assisted by (.+?))?\. /) || []);
      return { n: i + 1, step: e.step, min: Number(String(e.min).replace(/[^0-9]/g, '')) || 0, side, scorer: who[1] || null, assist: who[2] || null, text: e.text };
    });
  }

  function myMatch(tx, account, id) {
    const m = tx.get('matches', String(id || ''));
    if (!m || (m.accountId !== account.id && m.awayAccountId !== account.id && m.clubId !== account.clubId && m.awayClubId !== account.clubId)) fail('No such match.', 'not_found', 404);
    if (m.status !== 'done') fail('Share it once the match is over.');
    return m;
  }

  /** Play the match again up to just after the goal, keeping ~10 frames a second for the last few seconds. */
  function clipOf(rp, goalStep) {
    const run = R.start(rp.cfg, rp.seed);
    const queue = (rp.inputs || []).slice();
    const head = R.header(run);
    const frames = [];
    const from = Math.max(0, goalStep - CLIP_BEFORE), to = goalStep + CLIP_AFTER;
    while (!run.m.ended && run.step < to && run.step < 40000) {
      while (queue.length && queue[0].at <= run.step) { const i = queue.shift(); R.apply(run, i.side, i); }
      const s = R.advance(run, 1);
      if (s === 'halftime' && !(queue.length && queue[0].at <= run.step)) R.apply(run, 0, { t: 'resume' });
      if (run.step >= from && run.step % CLIP_EVERY === 0) {
        const f = R.frame(run);
        frames.push({ b: f.ball, p: f.p.map((x) => [x[0], x[1], x[2] & 8 ? 1 : 0]), s: f.score, m: f.min });
      }
    }
    return { teams: head.teams.map((t) => ({ name: t.name, short: t.short, kit: t.kit, gkKit: t.gkKit })), players: head.players.map((p) => ({ team: p.team, short: p.short, num: p.num, role: p.role })), frames, fps: 60 / CLIP_EVERY };
  }

  async function create(account, body = {}, req = null) {
    const kind = String(body.kind || '');
    if (!['squad', 'score', 'goal'].includes(kind)) fail('Share a squad, a score or a goal.');
    const out = await db.store.transaction((tx) => {
      const club = CS.clubOf(tx, account.id);
      const today = time.lagosDay(now());
      if (tx.find('shares', (s) => s.clubId === club.id && s.day === today).length >= PER_DAY) fail('That\'s a lot of sharing for one day. Try again tomorrow.');
      let data, key;
      if (kind === 'squad') {
        const sq = CS.activeSquad(club);
        const raw = tx.find('players', (p) => p.clubId === club.id && !p.academy);
        const byId = new Map(raw.map((p) => [p.id, p]));
        const card = (p, slot) => { const v = P.view(p, now()); return { name: v.name, pos: v.pos, role: v.role, ovr: v.ovr, rarity: v.rarity, country: v.country, playstyles: (v.playstyles || []).length, captain: sq.lineup.captain === p.id, slot }; };
        const starters = [sq.lineup.gk, ...(sq.lineup.outfield || [])].map((id, i) => byId.get(id) && card(byId.get(id), i === 0 ? 'GK' : 'OUT')).filter(Boolean);
        const bench = raw.filter((p) => ![sq.lineup.gk, ...(sq.lineup.outfield || [])].includes(p.id)).sort((a, b) => P.ovr(b) - P.ovr(a)).slice(0, 8).map((p) => card(p, 'BENCH'));
        const rating = C.teamRating(sq.lineup, raw, now());
        data = { club: club.name, kit: club.kits && club.kits.home ? { c1: club.kits.home.c1, c2: club.kits.home.c2, trim: club.kits.home.trim } : null, squad: sq.name, starters, bench, ovr: rating.ovr, chemistry: rating.chemistry, record: [club.wins || 0, club.draws || 0, club.losses || 0], rank: club.rank || null };
        key = null;   // a squad changes: every share is a new snapshot
      } else {
        const m = myMatch(tx, account, body.matchId);
        const rp = tx.findOne('replays', (r) => r.matchId === m.id);
        const goals = goalsOf(m, rp);
        const base0 = { matchId: m.id, kind: m.kind, home: m.home, away: m.away, score: m.score, mySide: m.awayClubId === club.id ? 1 : 0, motm: m.motm ? m.motm.name : null, at: m.endedAt, goals: goals.map(({ n, min, side, scorer, assist }) => ({ n, min, side, scorer, assist })) };
        if (kind === 'score') { data = base0; key = `score:${m.id}`; }
        else {
          const n = Number(body.goal);
          const g = goals.find((x) => x.n === n);
          if (!g) fail('No such goal in that match.', 'not_found', 404);
          if (!rp || !rp.cfg) fail('That replay isn\'t kept any more, so the goal can\'t be shared. The score still can.', 'not_found', 404);
          key = `goal:${m.id}:${n}`;
          const had = tx.findOne('shares', (s) => s.clubId === club.id && s.key === key);
          if (had) return { id: had.id, kind, data: had.data, again: true };
          data = { ...base0, goal: { n, min: g.min, side: g.side, scorer: g.scorer, assist: g.assist }, clip: clipOf(rp, g.step) };
        }
        const had = key && tx.findOne('shares', (s) => s.clubId === club.id && s.key === key);
        if (had) return { id: had.id, kind, data: had.data, again: true };
      }
      const id = shortId();
      tx.insert('shares', id, { kind, key, clubId: club.id, accountId: account.id, refCode: club.refCode || null, day: today, data, views: 0, joins: 0 });
      return { id, kind, data };
    });
    const url = `${base(req)}/s/${out.id}`;
    return { id: out.id, url, title: titleOf(out.kind, out.data), text: `${textOf(out.kind, out.data)} ${url}` };
  }

  function titleOf(kind, d) {
    if (kind === 'squad') return `${d.club} on Fourside`;
    const sc = `${d.home} ${d.score[0]}–${d.score[1]} ${d.away}`;
    if (kind === 'goal') return `GOAL! ${d.goal.scorer || d[d.goal.side ? 'away' : 'home']} ${d.goal.min}' · ${sc}`;
    return sc;
  }
  function textOf(kind, d) {
    if (kind === 'squad') return `My Fourside squad: ${d.starters.map((p) => p.name).join(', ')}. Rating ${d.ovr}. Think you can beat us?`;
    if (kind === 'goal') return `Watch this goal: ${d.goal.scorer || 'what a finish'} in the ${d.goal.min}th minute.`;
    const me = d.mySide, won = d.score[me] > d.score[1 - me], drew = d.score[0] === d.score[1];
    return `${won ? 'Won' : drew ? 'Drew' : 'Lost'} ${d.score[me]}–${d.score[1 - me]} on Fourside.`;
  }

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  /** The public page for /s/<id>, or null. Counts a view. */
  async function page(id, req) {
    if (!idOk(id)) return null;
    const s = db.store.get('shares', id);
    if (!s) return null;
    db.store.transaction((tx) => { const x = tx.get('shares', id); if (x) tx.update('shares', id, { views: (x.views || 0) + 1 }); }).catch(() => {});
    const clubName = (db.store.get('clubs', s.clubId) || {}).name || s.data.club || 'A Fourside club';
    const tpl = fs.readFileSync(path.join(publicDir, 'share.html'), 'utf8');
    const url = `${base(req)}/s/${id}`;
    const payload = { id, kind: s.kind, from: clubName, ref: s.refCode, data: s.data };
    return tpl
      .replace(/\{\{TITLE\}\}/g, () => esc(titleOf(s.kind, s.data)))
      .replace(/\{\{DESC\}\}/g, () => esc(`${textOf(s.kind, s.data)} Shared by ${clubName}. Free 4-a-side football management: build your club and play.`))
      .replace(/\{\{URL\}\}/g, () => esc(url))
      .replace('{{DATA}}', () => JSON.stringify(payload).replace(/</g, '\\u003c'));
  }

  /** What a manager can share from their recent matches: the score, and each of their goals with a replay. */
  function goalsFor(account, matchId) {
    const m = myMatch(db.store, account, matchId);
    const rp = db.store.findOne('replays', (r) => r.matchId === m.id);
    const mine = m.awayClubId === account.clubId ? 1 : 0;
    return { matchId: m.id, replay: !!(rp && rp.cfg), goals: goalsOf(m, rp).map(({ n, min, side, scorer }) => ({ n, min, scorer, mine: side === mine })) };
  }

  return { create, page, goalsFor, titleOf, textOf };
}

module.exports = { createShareService };
