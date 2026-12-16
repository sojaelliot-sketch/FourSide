// The daily wheel (bot !spin odds). rng returns [0,1); pass a seeded one in tests.
const SPIN = require('../data/daily.json').spin;
const TOTAL = SPIN.reduce((a, z) => a + z.weight, 0);

function spin(rng = Math.random) {
  let r = rng() * TOTAL;
  for (let i = 0; i < SPIN.length; i++) { r -= SPIN[i].weight; if (r < 0) return { index: i, ...SPIN[i] }; }
  return { index: SPIN.length - 1, ...SPIN[SPIN.length - 1] };
}

module.exports = { SPIN, TOTAL, spin };
