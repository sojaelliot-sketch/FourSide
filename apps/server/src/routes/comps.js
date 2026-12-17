// Competitions (group 6): divisions, the Fourside Cup, tournaments, predictions, bets, awards, honours.
module.exports = ({ comps }) => {
  const post = (fn, max = 60, key = 'comps') => ({ limit: { key, max, windowMs: 60_000 }, handler: ({ account, body, idemKey }) => fn(account, body || {}, idemKey) });
  return {
    'GET /api/comps/play': { handler: ({ account }) => comps.playCards(account) },
    'GET /api/comps': { handler: ({ account, url }) => comps.overview(account, Object.fromEntries(url.searchParams)) },
    'POST /api/comps/ready': post(comps.ready, 30, 'comps-ready'),
    'POST /api/comps/simulate': post(comps.simulateNow, 20, 'comps-sim'),
    'POST /api/comps/remind': post(comps.remind, 20, 'comps-remind'),
    'POST /api/comps/predict': post(comps.predict),
    'GET /api/comps/cup': { handler: ({ account }) => comps.cupView(account) },
    'POST /api/comps/cup/enter': post(comps.cupEnter, 10, 'cup'),
    'GET /api/comps/tournaments': { handler: ({ account }) => comps.tournaments(account) },
    'POST /api/comps/tournaments': post(comps.tournCreate, 10, 'tourn-create'),
    'POST /api/comps/tournaments/join': post(comps.tournJoin, 20, 'tourn'),
    'POST /api/comps/tournaments/leave': post(comps.tournLeave, 20, 'tourn'),
    'GET /api/comps/bets': { handler: ({ account }) => comps.betsView(account) },
    'POST /api/comps/bets': post(comps.placeBet, 30, 'bets-place'),
    'POST /api/comps/bets/limit': post(comps.setLimit, 10, 'bets-limit'),
    'GET /api/comps/awards': { handler: ({ account }) => comps.awards(account) },
    'POST /api/comps/vote': post(comps.vote, 10, 'vote'),
    'GET /api/comps/honours': { handler: ({ account }) => comps.honours(account) },
  };
};
