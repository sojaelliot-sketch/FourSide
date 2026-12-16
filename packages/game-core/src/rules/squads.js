// Saved squads (bot: !squads / !buysquad / !switchsquad). Everyone has one squad.
// More squads: buy a slot in the shop (2,500 MW), and only on Club or above. Up to 3.
const plans = require('./plans');

const MAX_SQUADS = 3;
const SLOT_PRICE = 2500;
const NAMES = require('../data/squads.json').names;

/** clubSquads = { slots, active } */
function canBuySlot(club, sq) {
  if (!plans.canUse(club, 'extraSquads').ok) return { ok: false, reason: 'Extra squads need Club or above' };
  if (sq.slots >= MAX_SQUADS) return { ok: false, reason: 'You already have ' + MAX_SQUADS + ' squads' };
  return { ok: true, price: SLOT_PRICE };
}

/** Squads you can switch to right now. Dropping below Club keeps your slots but locks all but the first. */
function usableSquads(club, sq) {
  const n = plans.canUse(club, 'extraSquads').ok ? sq.slots : 1;
  return Array.from({ length: n }, (_, i) => i);
}

function canSwitch(club, sq, to) {
  if (!Number.isInteger(to) || to < 0 || to >= MAX_SQUADS) return { ok: false, reason: 'No such squad' };
  if (to >= sq.slots) return { ok: false, reason: 'Buy a squad slot in the shop first' };
  if (!usableSquads(club, sq).includes(to)) return { ok: false, reason: 'Extra squads need Club or above' };
  if (to === sq.active) return { ok: false, reason: 'Already your active squad' };
  return { ok: true };
}

module.exports = { MAX_SQUADS, SLOT_PRICE, NAMES, canBuySlot, usableSquads, canSwitch };
