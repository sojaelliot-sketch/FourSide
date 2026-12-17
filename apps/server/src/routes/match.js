// Play: starting matches, live changes (tactics, talks, subs, speed, skip), results, replays and Study opponent.
// Frames of a live match arrive over the live channel as { t:'match.frame' }; the end as { t:'match.end' }.
module.exports = ({ match }) => {
  const post = (fn, max = 60) => ({ limit: { key: 'match', max, windowMs: 60_000 }, handler: ({ account, body, idemKey }) => fn(account, body, idemKey) });
  const q = (url, k) => url.searchParams.get(k);
  return {
    'GET /api/play': { handler: ({ account }) => match.playView(account) },
    'POST /api/match/start': post(match.start, 30),
    'POST /api/match/opponent': post(match.opponent, 30),
    'GET /api/match/live': { handler: ({ account, url }) => match.openView(account, q(url, 'id')) },
    'POST /api/match/control': { limit: { key: 'match-control', max: 240, windowMs: 60_000 }, handler: ({ account, body }) => match.control(account, body) },
    'GET /api/matches': { handler: ({ account }) => match.recent(account) },
    'GET /api/matches/one': { handler: ({ account, url }) => match.one(account, q(url, 'id')) },
    'GET /api/replays/featured': { handler: () => match.featured() },
    'GET /api/matches/replay': { handler: ({ account, url }) => match.replayData(account, q(url, 'id')) },
    'GET /api/study/preview': { handler: ({ account }) => match.studyPreview(account) },
    'POST /api/study': post(match.study, 20),
    'GET /api/study/report': { handler: ({ account, url }) => match.studyGet(account, q(url, 'id')) },
    'POST /api/study/apply': post(match.studyApply, 20),
  };
};
