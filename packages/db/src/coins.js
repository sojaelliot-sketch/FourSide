'use strict';
// Coins. Every coin in or out goes through addCoins(): it changes the balance and
// writes a ledger row in the same all-or-nothing change, so coins can't appear or vanish.
const { newId } = require('./ids');
const { GameError } = require('./errors');

const STARTING_COINS = 300;   // same as the bot's ECONOMY.STARTING_CURRENCY

/** Use inside a store transaction. Returns the new balance. */
function addCoinsTx(tx, clubId, delta, reason, { refType = null, refId = null } = {}) {
  if (!Number.isInteger(delta)) throw new GameError('bad_amount', 'Coins must be a whole number.');
  if (!Number.isSafeInteger(delta)) throw new GameError('bad_amount', 'That amount is too big.');
  const club = tx.get('clubs', clubId);
  if (!club) throw new Error(`No club ${clubId}`);
  const balance = club.coins + delta;
  if (balance < 0) throw new GameError('not_enough_coins', `Not enough MW: this needs ${-delta} MW and you have ${club.coins} MW.`);
  // boughtUnspent: how much of the balance came from real money and is still there. Bets, gifts and
  // group banks take earned MW only (balance - boughtUnspent). Spending uses earned MW first.
  const bought = club.boughtUnspent || 0;
  const boughtUnspent = reason === 'purchase' && delta > 0 ? bought + delta : Math.min(bought, balance);
  tx.update('clubs', clubId, boughtUnspent !== bought ? { coins: balance, boughtUnspent } : { coins: balance });
  tx.insert('coinLedger', newId(), { clubId, delta, balanceAfter: balance, reason, refType, refId: refId == null ? null : String(refId) });
  return balance;
}

module.exports = (store) => ({
  addCoins: (clubId, delta, reason, ref) => store.transaction((tx) => addCoinsTx(tx, clubId, delta, reason, ref)),
  transferCoins: (fromId, toId, amount, reason, ref) => store.transaction((tx) => {
    if (!(amount > 0)) throw new GameError('bad_amount', 'Amount must be more than zero.');
    addCoinsTx(tx, fromId, -amount, reason, ref);
    return addCoinsTx(tx, toId, amount, reason, ref);
  }),
  history: (clubId, take = 50) => store.find('coinLedger', (r) => r.clubId === clubId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, take),
});
Object.assign(module.exports, { addCoinsTx, STARTING_COINS });
