// Club life (rebuild phase 4): savings, loans, chant, achievements, trophies and Hall of Fame.
module.exports = ({ life }) => {
  const post = (fn, max = 60) => ({ limit: { key: 'life', max, windowMs: 60_000 }, handler: ({ account, body, idemKey }) => fn(account, body || {}, idemKey) });
  return {
    'GET /api/club/life': { handler: ({ account }) => life.view(account) },
    'POST /api/club/savings/deposit': post(life.deposit),
    'POST /api/club/savings/withdraw': post(life.withdraw),
    'POST /api/club/loans/bank': post(life.bankBorrow, 10),
    'POST /api/club/loans/offer': post(life.lendOffer, 10),
    'POST /api/club/loans/answer': post(life.answer, 20),
    'POST /api/club/loans/repay': post(life.repay),
    'POST /api/club/chant': post(life.setChant, 10),
  };
};
