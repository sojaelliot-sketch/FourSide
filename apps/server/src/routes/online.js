// Online play: friends, challenges and the lobby, penalty shootouts, watching live matches.
// Pushes over the live channel: friend.request, friend.accepted, challenge.incoming, challenge.closed,
// challenge.accepted, match.* (see routes/match.js), shootout.turn, shootout.picked, shootout.kick, shootout.end.
module.exports = ({ online, match }) => {
  const post = (fn, max = 60, key = 'online') => ({ limit: { key, max, windowMs: 60_000 }, handler: ({ account, body, idemKey }) => fn(account, body, idemKey) });
  const q = (url, k) => url.searchParams.get(k);
  return {
    'GET /api/friends': { handler: ({ account }) => online.friends(account) },
    'GET /api/friends/search': { limit: { key: 'friend-search', max: 30, windowMs: 60_000 }, handler: ({ account, url }) => online.search(account, q(url, 'q')) },
    'POST /api/friends/request': post(online.request, 30, 'friend-req'),
    'POST /api/friends/respond': post(online.respond),
    'POST /api/friends/remove': post(online.unfriend),
    'GET /api/challenges': { handler: ({ account }) => online.challenges(account) },
    'POST /api/challenge': post(online.challenge, 10, 'challenge'),
    'POST /api/challenge/cancel': post(online.cancel),
    'POST /api/challenge/decline': post(online.decline),
    'POST /api/challenge/accept': post(online.accept),
    'GET /api/shootout': { handler: ({ account, url }) => online.shootoutView(account, q(url, 'id')) },
    'POST /api/shootout/pick': post(online.pick, 120, 'shootout'),
    'POST /api/shootout/leave': post(online.leaveShootout),
    'POST /api/shootout/ai': post(online.aiShootout, 20, 'shootout-ai'),
    'GET /api/live-matches': { handler: () => ({ matches: match.liveNow() }) },
    'POST /api/watch': post((a, b) => match.watchStart(a, b)),
    'POST /api/watch/stop': post((a, b) => match.watchStop(a, b)),
  };
};
