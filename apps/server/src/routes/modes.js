// The three new play modes: Daily Comeback, Gauntlet, Draft Clash (matches start with /api/match/start).
module.exports = ({ modes }) => {
  const post = (fn) => ({ limit: { key: 'modes', max: 60, windowMs: 60_000 }, handler: ({ account, body, idemKey }) => fn(account, body, idemKey) });
  return {
    'GET /api/modes': { handler: ({ account }) => modes.view(account) },
    'POST /api/modes/gauntlet/enter': post(modes.gauntletEnter),
    'POST /api/modes/gauntlet/cashout': post(modes.gauntletCashout),
    'POST /api/modes/draft/new': post(modes.draftNew),
    'POST /api/modes/draft/pick': post(modes.draftPick),
  };
};
