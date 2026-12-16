// Transfers (group 5): market, selling, packs, the agent's pick, offers and auctions.
// Ids go in the query string for GETs (the router matches exact paths).
module.exports = ({ market }) => {
  const post = (fn, max = 60, key = 'market') => ({ limit: { key, max, windowMs: 60_000 }, handler: ({ account, body, idemKey }) => fn(account, body || {}, idemKey) });
  const q = (url) => Object.fromEntries(url.searchParams);
  return {
    'GET /api/market': { handler: ({ account, url }) => market.market(account, q(url)) },
    'GET /api/market/listing': { handler: ({ account, url }) => market.listing(account, url.searchParams.get('id')) },
    'POST /api/market/buy': post(market.buy, 30, 'market-buy'),
    'POST /api/market/watch': post(market.watch),
    'GET /api/market/watchlist': { handler: ({ account }) => market.watchlist(account) },
    'GET /api/market/sell': { handler: ({ account }) => market.sellView(account) },
    'POST /api/market/list': post(market.list, 30, 'market-list'),
    'POST /api/market/unlist': post(market.unlist),
    'POST /api/market/quick-sell': post(market.quickSell, 30, 'market-qs'),
    'GET /api/market/deadline': { handler: ({ account }) => market.deadline(account) },
    'GET /api/packs': { handler: ({ account }) => market.packsView(account) },
    'POST /api/packs/open': post(market.openPack, 20, 'packs'),
    'GET /api/agent': { handler: ({ account }) => market.agent(account) },
    'POST /api/agent': post(market.agentAct, 20, 'agent'),
    'GET /api/offers': { handler: ({ account }) => market.offers(account) },
    'POST /api/offers': post(market.offer, 20, 'offers'),
    'POST /api/offers/accept': post(market.accept),
    'POST /api/offers/decline': post(market.decline),
    'POST /api/offers/cancel': post(market.cancel),
    'POST /api/offers/counter': post(market.counter, 20, 'offers'),
    'GET /api/auctions': { handler: ({ account }) => market.auctions(account) },
    'POST /api/auctions': post(market.auctionStart, 10, 'auctions'),
    'POST /api/auctions/join': post(market.auctionJoin),
    'POST /api/auctions/leave': post(market.auctionLeave),
    'POST /api/auctions/cancel': post(market.auctionCancel),
    'POST /api/auctions/bid': post(market.bid, 120, 'bids'),
  };
};
