// Balls and goal celebrations. Bought in the shop; Legendary ones come free with Legend
// (a taste of the top plan) and cannot be bought.
const plans = require('./plans');
const shop = require('../data/shop.json');

const find = (kind, key) => (kind === 'ball' ? shop.balls : shop.celebrations).find((x) => x.k === key);

function owns(club, kind, key, owned = []) {
  const it = find(kind, key);
  if (!it) return false;
  if (it.price === 0 && !it.legend) return true;
  if (it.legend) return plans.canUse(club, 'legendaryStyles').ok;
  return owned.includes(key);
}

function canBuy(club, kind, key, owned = []) {
  const it = find(kind, key);
  if (!it) return { ok: false, reason: 'No such item' };
  if (it.legend) return { ok: false, reason: 'Legendary: comes with the Legend plan' };
  if (owns(club, kind, key, owned)) return { ok: false, reason: 'Already yours' };
  return { ok: true, price: it.price };
}

module.exports = { find, owns, canBuy };
