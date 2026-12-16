// Money (group 8): what can be bought with real money, prices in each currency, which currency a
// visitor sees, redeem codes. Pure rules: the server does the paying (Paystack) and the saving.
//
// Prices are set by hand as round numbers per currency (never converted live), so a price never
// shows as ₵19.73. A Paystack account only charges the currencies its business country allows
// (a Nigerian business: NGN, plus USD once Paystack approves it). The server is told which ones
// are switched on (PAYSTACK_CURRENCIES); visitors whose own currency isn't on see the first one.
const { NAMES: PLAN_NAMES } = require('./plans');

const CURRENCIES = {
  NGN: { symbol: '₦', name: 'Nigerian naira', minor: 100, countries: ['NG'] },
  GHS: { symbol: 'GH₵', name: 'Ghanaian cedi', minor: 100, countries: ['GH'] },
  ZAR: { symbol: 'R', name: 'South African rand', minor: 100, countries: ['ZA'] },
  KES: { symbol: 'KSh', name: 'Kenyan shilling', minor: 100, countries: ['KE'] },
  USD: { symbol: '$', name: 'US dollar', minor: 100, countries: [] },
};

// MW bundles. NGN prices are the agreed ones (6,000 at ₦2,450 stays under Paystack's ₦2,500 flat-fee line).
// Others: my suggested round prices at about the same value (check before switching a currency on).
const BUNDLES = [
  { mw: 1000, price: { NGN: 500, GHS: 4, ZAR: 6, KES: 45, USD: 0.5 } },
  { mw: 2500, price: { NGN: 1150, GHS: 9, ZAR: 14, KES: 105, USD: 1 } },
  { mw: 6000, price: { NGN: 2450, GHS: 20, ZAR: 30, KES: 220, USD: 2 } },
  { mw: 15000, price: { NGN: 5500, GHS: 45, ZAR: 68, KES: 500, USD: 4.5 } },
];

// Plans: paid for a month or a year at a time (no automatic renewal; a reminder 3 days before the end).
const PLAN_PRICES = {
  1: { month: { NGN: 1500, GHS: 12, ZAR: 18, KES: 130, USD: 1.5 }, year: { NGN: 15000, GHS: 120, ZAR: 180, KES: 1300, USD: 15 } },
  2: { month: { NGN: 3500, GHS: 28, ZAR: 42, KES: 300, USD: 3 }, year: { NGN: 35000, GHS: 280, ZAR: 420, KES: 3000, USD: 30 } },
  3: { month: { NGN: 7500, GHS: 60, ZAR: 90, KES: 650, USD: 6 }, year: { NGN: 75000, GHS: 600, ZAR: 900, KES: 6500, USD: 60 } },
};
const PERIOD_DAYS = { month: 30, year: 365 };
const RENEW_REMINDER_DAYS = 3;

/** The currency to show: the visitor's choice, else their country's if it's switched on, else the first switched-on one. */
function currencyFor({ country = null, choice = null, enabled = ['NGN'] } = {}) {
  const on = enabled.filter((c) => CURRENCIES[c]);
  if (!on.length) return 'NGN';
  if (choice && on.includes(choice)) return choice;
  const local = Object.keys(CURRENCIES).find((c) => CURRENCIES[c].countries.includes(String(country || '').toUpperCase()));
  return local && on.includes(local) ? local : on[0];
}

/** 'mw:6000' or 'plan:2:month' -> { kind, mw | tier+period, price, minor, label } in a currency, or null. */
function product(id, currency) {
  const cur = CURRENCIES[currency];
  if (!cur) return null;
  const [kind, a, b] = String(id || '').split(':');
  if (kind === 'mw') {
    const bundle = BUNDLES.find((x) => x.mw === Number(a));
    if (!bundle || bundle.price[currency] == null) return null;
    return { id: `mw:${bundle.mw}`, kind: 'mw', mw: bundle.mw, currency, price: bundle.price[currency], minor: Math.round(bundle.price[currency] * cur.minor), label: `${bundle.mw.toLocaleString('en')} MW` };
  }
  if (kind === 'plan') {
    const tier = Number(a), period = b;
    const p = PLAN_PRICES[tier] && PLAN_PRICES[tier][period];
    if (!p || p[currency] == null) return null;
    return { id: `plan:${tier}:${period}`, kind: 'plan', tier, period, days: PERIOD_DAYS[period], currency, price: p[currency], minor: Math.round(p[currency] * cur.minor), label: `${PLAN_NAMES[tier]} plan, 1 ${period}` };
  }
  return null;
}

function format(amount, currency) {
  const c = CURRENCIES[currency];
  return `${c ? c.symbol : ''}${Number(amount).toLocaleString('en', { maximumFractionDigits: 2 })}`;
}

/** Everything for sale in one currency, for the shop page. */
function catalogue(currency) {
  return {
    currency, symbol: CURRENCIES[currency].symbol,
    bundles: BUNDLES.map((b) => product(`mw:${b.mw}`, currency)).filter(Boolean).map((p) => ({ ...p, text: format(p.price, currency), per1000: Math.round(p.price / (p.mw / 1000) * 100) / 100 })),
    plans: [1, 2, 3].map((t) => ({ tier: t, name: PLAN_NAMES[t], month: product(`plan:${t}:month`, currency), year: product(`plan:${t}:year`, currency) }))
      .map((x) => ({ ...x, monthText: x.month && format(x.month.price, currency), yearText: x.year && format(x.year.price, currency) })),
  };
}

/** A plan bought while another is running: same tier adds days; a higher tier starts now (unused days carry over at their value); a lower tier is refused until the current one ends. */
function planAfter({ tier: curTier = 0, until = null }, { tier, days }, now = Date.now()) {
  const left = until && Date.parse(until) > now ? Date.parse(until) : now;
  if (curTier && left > now && tier < curTier) return { ok: false, reason: `Your ${PLAN_NAMES[curTier]} plan is still running. You can switch to a lower plan once it ends.` };
  if (tier === curTier && left > now) return { ok: true, tier, until: new Date(left + days * 86400_000).toISOString() };
  // moving up: the unused time of the old plan carries over at its value in the new plan's price
  const carry = curTier && left > now ? Math.floor((left - now) * PLAN_PRICES[curTier].month.NGN / PLAN_PRICES[tier].month.NGN) : 0;
  return { ok: true, tier, until: new Date(now + days * 86400_000 + carry).toISOString() };
}

// ─── redeem codes (made by the owner) ───
const REDEEM = { CODE_MIN: 6, CODE_MAX: 20, MW_MAX: 50000, PLAN_DAYS_MAX: 365, USES_MAX: 100000, TRIES_PER_HOUR: 10 };
function checkCodeSpec({ code, kind, mw, tier, days, maxUses = 1, expiresAt = null } = {}) {
  code = String(code || '').trim().toUpperCase();
  if (!/^[A-Z0-9-]+$/.test(code) || code.length < REDEEM.CODE_MIN || code.length > REDEEM.CODE_MAX) return { ok: false, reason: `Codes are ${REDEEM.CODE_MIN} to ${REDEEM.CODE_MAX} letters, numbers or dashes.` };
  if (kind === 'mw') { if (!Number.isInteger(mw) || mw < 1 || mw > REDEEM.MW_MAX) return { ok: false, reason: `MW codes give 1 to ${REDEEM.MW_MAX.toLocaleString('en')} MW.` }; }
  else if (kind === 'plan') { if (![1, 2, 3].includes(tier) || !Number.isInteger(days) || days < 1 || days > REDEEM.PLAN_DAYS_MAX) return { ok: false, reason: 'Plan codes need a plan and 1 to 365 days.' }; }
  else return { ok: false, reason: 'Pick MW or a plan.' };
  if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > REDEEM.USES_MAX) return { ok: false, reason: 'Pick how many people can use it.' };
  if (expiresAt && Number.isNaN(Date.parse(expiresAt))) return { ok: false, reason: 'Bad end date.' };
  return { ok: true, spec: { code, kind, mw: kind === 'mw' ? mw : null, tier: kind === 'plan' ? tier : null, days: kind === 'plan' ? days : null, maxUses, expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null } };
}

module.exports = { CURRENCIES, BUNDLES, PLAN_PRICES, PERIOD_DAYS, RENEW_REMINDER_DAYS, REDEEM, currencyFor, product, format, catalogue, planAfter, checkCodeSpec };
