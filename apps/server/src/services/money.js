// Money and launch (group 8): buying MW and plans with Paystack, prices in the visitor's currency,
// redeem codes, plan endings and reminders, retiring a club. Rules: game-core rules/money.js.
//
// How a payment works:
//   1. POST /api/pay/start { product }  -> we make a pending payment and ask Paystack for a checkout
//      page in the shown currency; the page goes there.
//   2. Paystack sends a signed webhook (POST /api/pay/webhook) when the charge succeeds. Only then
//      are MW or the plan given, once, and only if the amount and currency match what we asked for.
//   3. Paystack sends the buyer back to /pay/done, which asks /api/pay/status. If a webhook went
//      missing, the server asks Paystack itself (verify) before crediting. A page can never credit.
const crypto = require('node:crypto');
const { GameError } = require('@volta/db');
const { addCoinsTx } = require('@volta/db/src/coins');
const { newId } = require('@volta/db/src/ids');
const core = require('@volta/game-core');
const { money: K, plans } = core;

const fail = (reason, code = 'not_allowed', status = code === 'not_found' ? 404 : 400) => { throw new GameError(code, reason, status); };
const DAY = 86400_000;
const iso = (t) => new Date(t).toISOString();

/** The few Paystack calls we need. fetchImpl is swapped in tests. */
function createPaystack({ secretKey, fetchImpl = globalThis.fetch, base = 'https://api.paystack.co' }) {
  const call = async (method, p, body) => {
    const r = await fetchImpl(base + p, { method, headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.status) throw new GameError('pay_failed', 'The payment page couldn\'t be opened. Try again in a minute.', 502);
    return j.data;
  };
  return {
    initialize: (o) => call('POST', '/transaction/initialize', o),
    verify: (reference) => call('GET', `/transaction/verify/${encodeURIComponent(reference)}`),
    signatureOk: (raw, sig) => {
      if (!raw || !sig) return false;
      const want = crypto.createHmac('sha512', secretKey).update(raw).digest('hex');
      const a = Buffer.from(want), b = Buffer.from(String(sig));
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    },
  };
}

function createMoneyService({ db, live, club: CS, roster, mailer, paystack = null, currencies = ['NGN'], publicUrl = null, now = () => Date.now(), log = console, tickMs = 60_000 }) {
  const act = (account, key, fn) => CS.act(account, key, fn);
  const enabled = currencies.filter((c) => K.CURRENCIES[c]);
  const note = (tx, accountId, n) => accountId && db.notifications.addTx(tx, accountId, n);
  const tellOwner = (tx, title, body) => { for (const o of tx.find('accounts', (a) => a.role === 'owner')) db.notifications.addTx(tx, o.id, { kind: 'owner', title, body, link: '/owner#payments' }); };

  const currencyOf = (account, country) => K.currencyFor({ country, choice: (db.store.get('accounts', account.id) || {}).currency, enabled });

  // ─── the shop ───
  const shop = (account, { country } = {}) => act(account, null, (tx, club) => {
    const cur = currencyOf(account, country);
    return {
      ...K.catalogue(cur), choices: enabled.map((c) => ({ code: c, name: K.CURRENCIES[c].name, symbol: K.CURRENCIES[c].symbol })),
      open: !!paystack, plan: { tier: plans.tierOf(club), name: plans.NAMES[plans.tierOf(club)], until: club.subUntil || null },
      coins: club.coins, bought: club.boughtUnspent || 0,
    };
  });
  const setCurrency = (account, { currency } = {}) => {
    if (!enabled.includes(currency)) fail('That currency isn\'t available.');
    return db.store.transaction((tx) => { tx.update('accounts', account.id, { currency }); return { currency }; });
  };

  async function start(account, { product: id } = {}, { country, host } = {}) {
    if (!paystack) fail('Payments aren\'t switched on yet.', 'pay_off', 503);
    const cur = currencyOf(account, country);
    const p = K.product(id, cur);
    if (!p) fail('Pick something to buy.');
    const acc = db.store.get('accounts', account.id);
    const reference = `VLT-${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}`.toUpperCase();
    const pay = await act(account, null, (tx, club) => {
      if (p.kind === 'plan') { const r = K.planAfter({ tier: plans.tierOf(club), until: club.subUntil }, p, now()); if (!r.ok) fail(r.reason); }
      const recent = tx.find('payments', (x) => x.accountId === account.id && x.status === 'pending' && now() - Date.parse(x.createdAt) < 3600_000);
      if (recent.length >= 5) fail('You have several payments waiting. Finish one or try again in an hour.');
      return tx.insert('payments', newId(), { accountId: account.id, clubId: club.id, product: p.id, label: p.label, currency: cur, amount: p.minor, reference, status: 'pending', mw: p.mw || null, studies: p.studies || null, xp: p.xp || null, tier: p.tier || null, days: p.days || null });
    });
    // The address Paystack sends the player back to. Set PUBLIC_URL in production; the Host header
    // is only a fallback and must look like a plain host name (no tricks in it).
    if (!publicUrl && !/^[a-z0-9.-]+(:\d{1,5})?$/i.test(String(host || ''))) fail('Payments aren\'t set up right. Tell the owner.', 'pay_off', 503);
    const base = publicUrl || `https://${host}`;
    const data = await paystack.initialize({ email: acc.email, amount: p.minor, currency: cur, reference, callback_url: `${base}/pay/done`, metadata: { product: p.id, clubId: pay.clubId } });
    return { url: data.authorization_url, reference, label: p.label, price: K.format(p.price, cur) };
  }

  /** Give what was paid for. Runs once per payment, inside a transaction. */
  function creditTx(tx, pay, { amount, currency, via }) {
    const p = tx.get('payments', pay.id);
    if (p.status !== 'pending') return p.status;
    if (Number(amount) !== p.amount || String(currency).toUpperCase() !== p.currency) {
      tx.update('payments', p.id, { status: 'mismatch', got: { amount: Number(amount), currency }, via });
      tellOwner(tx, 'A payment didn\'t match', `${p.reference}: asked ${p.amount} ${p.currency}, Paystack says ${amount} ${currency}. Nothing was given.`);
      return 'mismatch';
    }
    const club = tx.get('clubs', p.clubId);
    if (!club) { tx.update('payments', p.id, { status: 'paid', paidAt: iso(now()), via, note: 'club gone' }); tellOwner(tx, 'Paid for a retired club', p.reference); return 'paid'; }
    if (p.mw) {
      addCoinsTx(tx, club.id, p.mw, 'purchase', { refType: 'payment', refId: p.id });
      note(tx, club.accountId, { kind: 'reward', title: `+${p.mw.toLocaleString('en')} MW`, body: 'Thanks for your purchase. Your Metaworks are in.' });
    } else if (p.xp) {
      tx.update('clubs', club.id, { mxp: (club.mxp || 0) + p.xp });
      note(tx, club.accountId, { kind: 'reward', title: `+${p.xp.toLocaleString('en')} manager XP`, body: 'Thanks for your purchase. Your level and perks are updated.' });
    } else if (p.studies) {
      const inv = club.inventory || {};
      tx.update('clubs', club.id, { inventory: { ...inv, scoutReports: (inv.scoutReports || 0) + p.studies } });
      note(tx, club.accountId, { kind: 'reward', title: `+${p.studies} Study opponent ${p.studies === 1 ? 'report' : 'reports'}`, body: 'Thanks for your purchase. They are used once your daily Studies run out, and never expire.' });
    } else {
      const r = K.planAfter({ tier: plans.tierOf(club), until: club.subUntil }, { tier: p.tier, days: p.days }, now());
      const until = r.ok ? r.until : new Date(Math.max(now(), Date.parse(club.subUntil || 0)) + p.days * DAY).toISOString();
      const tier = r.ok ? p.tier : plans.tierOf(club);
      const month = core.time.lagosMonth(now());
      const grant = club.grantMonth === month && plans.tierOf(club) >= tier ? 0 : plans.LIMITS.monthlyMW[tier] - (club.grantMonth === month ? plans.LIMITS.monthlyMW[plans.tierOf(club)] : 0);
      tx.update('clubs', club.id, { subTier: tier, subUntil: until, grantMonth: month, subReminded: null });
      if (grant > 0) addCoinsTx(tx, club.id, grant, 'subscription_grant');
      note(tx, club.accountId, { kind: 'reward', title: `${plans.NAMES[tier]} plan is on`, body: `Until ${new Date(until).toLocaleDateString('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', year: 'numeric' })}.${grant > 0 ? ` +${grant.toLocaleString('en')} MW for this month.` : ''}` });
    }
    tx.update('payments', p.id, { status: 'paid', paidAt: iso(now()), via });
    return 'paid';
  }

  /** Paystack's webhook. raw = the exact bytes they sent (the signature covers them). */
  async function webhook(raw, signature, body) {
    if (!paystack) fail('Not found.', 'not_found');
    if (!paystack.signatureOk(raw, signature)) fail('Bad signature.', 'forbidden', 401);
    const ev = body && body.event, d = (body && body.data) || {};
    const out = await db.store.transaction((tx) => {
      if (ev === 'charge.success') {
        const pay = tx.findOne('payments', (x) => x.reference === d.reference);
        if (!pay) return { ignored: true };
        return { status: creditTx(tx, pay, { amount: d.amount, currency: d.currency, via: 'webhook' }), accountId: pay.accountId };
      }
      if (ev === 'refund.processed') {
        const ref = d.transaction_reference || (d.transaction && d.transaction.reference);
        const pay = ref && tx.findOne('payments', (x) => x.reference === ref);
        if (!pay || pay.status !== 'paid') return { ignored: true };
        const club = tx.get('clubs', pay.clubId);
        let took = 0;
        if (club && pay.mw) { took = Math.min(pay.mw, club.coins); if (took) addCoinsTx(tx, club.id, -took, 'refund_reversal', { refType: 'payment', refId: pay.id }); }
        if (club && pay.studies) { const inv = club.inventory || {}; took = Math.min(pay.studies, inv.scoutReports || 0); if (took) tx.update('clubs', club.id, { inventory: { ...inv, scoutReports: inv.scoutReports - took } }); }
        if (club && pay.tier && plans.tierOf(club) === pay.tier) tx.update('clubs', club.id, { subTier: 0, subUntil: null });
        tx.update('payments', pay.id, { status: 'refunded', refundedAt: iso(now()), tookBack: took });
        tellOwner(tx, 'A payment was refunded', `${pay.reference} (${pay.label}). ${pay.mw ? `Took back ${took} of ${pay.mw} MW.` : pay.studies ? `Took back ${took} of ${pay.studies} Studies.` : pay.xp ? 'XP stays (levels never go down).' : 'Plan ended.'}`);
        return { status: 'refunded' };
      }
      return { ignored: true };
    });
    if (out.accountId && out.status === 'paid') live.toAccount(out.accountId, { t: 'pay.done' });
    return { ok: true };
  }

  /** The /pay/done page asks this. A pending payment older than a minute is checked with Paystack. */
  async function status(account, { reference } = {}) {
    const pay = db.store.findOne('payments', (x) => x.reference === String(reference || '') && x.accountId === account.id);
    if (!pay) fail('No such payment.', 'not_found');
    if (pay.status === 'pending' && paystack) await recheck(pay).catch((e) => log.error('[pay] verify', e.message));
    const p = db.store.get('payments', pay.id);
    return { reference: p.reference, status: p.status, label: p.label, coins: (db.store.get('clubs', p.clubId) || {}).coins };
  }
  async function recheck(pay) {
    const d = await paystack.verify(pay.reference);
    if (d && d.status === 'success') return db.store.transaction((tx) => creditTx(tx, pay, { amount: d.amount, currency: d.currency, via: 'verify' }));
    if (d && ['failed', 'abandoned', 'reversed'].includes(d.status) && now() - Date.parse(pay.createdAt) > 3600_000) await db.store.transaction((tx) => tx.update('payments', pay.id, { status: 'failed' }));
    return null;
  }

  const myPayments = (account) => ({ items: db.store.find('payments', (x) => x.accountId === account.id && x.status !== 'pending').sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30).map((p) => ({ at: p.paidAt || p.createdAt, label: p.label, price: K.format(p.amount / K.CURRENCIES[p.currency].minor, p.currency), status: p.status, reference: p.reference })) });

  // ─── redeem codes ───
  const redeem = (account, { code } = {}, key) => act(account, key, (tx, club) => {
    const c = String(code || '').trim().toUpperCase();
    const row = c && tx.findOne('redeemCodes', (x) => x.code === c);
    if (!row || !row.active || (row.expiresAt && Date.parse(row.expiresAt) <= now())) fail('That code doesn\'t work. Check it and try again.', 'bad_code');
    if (row.uses >= row.maxUses) fail('That code has been used up.', 'bad_code');
    if (tx.get('redemptions', `${row.code}:${club.id}`)) fail('You\'ve used this code already.');
    tx.insert('redemptions', `${row.code}:${club.id}`, { code: row.code, clubId: club.id });
    tx.update('redeemCodes', row.id, { uses: row.uses + 1 });
    if (row.kind === 'mw') { addCoinsTx(tx, club.id, row.mw, 'redeem', { refType: 'code', refId: row.code }); return { gave: `${row.mw.toLocaleString('en')} MW`, coins: tx.get('clubs', club.id).coins }; }
    const cur = plans.tierOf(club);
    if (cur > row.tier && club.subUntil && Date.parse(club.subUntil) > now()) fail(`You're on ${plans.NAMES[cur]} already. Use this code when it ends.`);
    const r = K.planAfter({ tier: cur, until: club.subUntil }, { tier: row.tier, days: row.days }, now());
    tx.update('clubs', club.id, { subTier: row.tier, subUntil: r.until, subReminded: null });
    return { gave: `${plans.NAMES[row.tier]} plan for ${row.days} days`, until: r.until };
  });
  const codeCreate = (body = {}) => {
    const r = K.checkCodeSpec({ ...body, mw: Number(body.mw) || undefined, tier: Number(body.tier) || undefined, days: Number(body.days) || undefined, maxUses: Number(body.maxUses || 1) });
    if (!r.ok) fail(r.reason);
    return db.store.transaction((tx) => {
      if (tx.findOne('redeemCodes', (x) => x.code === r.spec.code)) fail('That code exists already.');
      return tx.insert('redeemCodes', newId(), { ...r.spec, uses: 0, active: true });
    });
  };
  const codeList = () => ({ codes: db.store.find('redeemCodes').sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
  const codeOff = ({ code } = {}) => db.store.transaction((tx) => { const r = tx.findOne('redeemCodes', (x) => x.code === String(code || '').toUpperCase()); if (!r) fail('No such code.', 'not_found'); return tx.update('redeemCodes', r.id, { active: false }); });

  // ─── owner: payments ───
  function ownerPayments({ month } = {}) {
    const rows = db.store.find('payments', (x) => !month || (x.paidAt || x.createdAt).startsWith(month)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const totals = {};
    for (const p of rows) if (p.status === 'paid') { const t = totals[p.currency] = totals[p.currency] || { amount: 0, count: 0 }; t.amount += p.amount / K.CURRENCIES[p.currency].minor; t.count++; }
    return { totals, byStatus: rows.reduce((o, p) => ({ ...o, [p.status]: (o[p.status] || 0) + 1 }), {}), items: rows.slice(0, 200).map((p) => ({ at: p.paidAt || p.createdAt, reference: p.reference, label: p.label, amount: p.amount / K.CURRENCIES[p.currency].minor, currency: p.currency, status: p.status, club: (db.store.get('clubs', p.clubId) || {}).name || null })) };
  }

  // ─── retiring a club ───
  async function retire(account, { password, clubName } = {}) {
    if (account.role === 'owner') fail('The owner account can\'t be retired.');
    if (!(await db.accounts.verifyPassword(account.id, password))) fail('Your password isn\'t right.', 'wrong_password', 403);
    return db.store.transaction((tx) => {
      const club = tx.findOne('clubs', (c) => c.accountId === account.id);
      if (!club) fail('No club to retire.', 'not_found');
      if (String(clubName || '').trim().toLowerCase() !== club.name.toLowerCase()) fail('Type your club\'s name exactly to confirm.');
      // Only a match you are playing yourself, or a live auction where coins are held, has to finish first.
      // Everything else is tidied up here, so the button just works (Dogara, 2026-12-17).
      if (tx.findOne('matches', (m) => m.status === 'live' && (m.accountId === account.id || m.awayAccountId === account.id) && m.assistOf !== club.id)) fail('Finish the match you are playing first, then retire.');
      if (tx.findOne('auctions', (a) => a.status === 'live' && (a.sellerClubId === club.id || a.bidderClubId === club.id))) fail('One of your auctions is live with bids on it. Wait for it to end (a few minutes), then retire.');
      const free = (pid) => { const p = tx.get('players', pid); if (p && p.lock) tx.update('players', p.id, { lock: null }); };
      for (const l of tx.find('listings', (x) => x.status === 'active' && x.sellerClubId === club.id)) { tx.update('listings', l.id, { status: 'cancelled' }); free(l.playerId); }
      for (const a of tx.find('auctions', (x) => x.status === 'gathering' && x.sellerClubId === club.id)) { tx.update('auctions', a.id, { status: 'cancelled' }); free(a.playerId); }
      for (const o of tx.find('offers', (x) => ['open', 'countered'].includes(x.status) && (x.fromClubId === club.id || x.toClubId === club.id))) {
        tx.update('offers', o.id, { status: o.fromClubId === club.id ? 'cancelled' : 'declined', closedAt: iso(now()) });
        for (const pid of [...(o.give || []), ...(o.want || []), ...(o.playerIds || [])]) { const p = tx.get('players', pid); if (p && p.lock && p.lock.kind === 'offer') free(pid); }
      }
      // a group they lead passes to the longest-standing member
      for (const g of tx.find('groups', (x) => x.status === 'active' && x.ownerClubId === club.id && x.members.length > 1)) {
        const next = g.members.find((m) => m.clubId !== club.id);
        tx.update('groups', g.id, { ownerClubId: next.clubId });
      }
      // players go back to the free-agent pool (each player exists once in the game)
      for (const p of tx.find('players', (x) => x.clubId === club.id)) roster.moveTx(tx, p.id, null, { via: 'release', price: 0 });
      for (const g of tx.find('groups', (x) => x.status === 'active' && x.members.some((m) => m.clubId === club.id))) {
        const rest = g.members.filter((m) => m.clubId !== club.id);
        tx.update('groups', g.id, rest.length ? { members: rest } : { members: [], status: 'closed', name: `${g.name}~${g.id.slice(0, 6)}`, tag: `~${g.id.slice(0, 6)}` });
      }
      for (const f of tx.find('friends', (x) => x.from === club.id || x.to === club.id)) tx.remove('friends', f.id);
      for (const s of tx.find('sessions', (x) => x.accountId === account.id)) tx.remove('sessions', s.id);
      tx.update('clubs', club.id, { accountId: null, retired: true, retiredAt: iso(now()), name: `${club.name.slice(0, 13)} (retired ${club.id.slice(0, 4)})`.slice(0, 24) });
      // the email is freed so the person can start again later
      tx.update('accounts', account.id, { status: 'deleted', email: `retired+${account.id}@volta.invalid`, clubId: null, deletedAt: iso(now()) });
      return { retired: true };
    });
  }

  // ─── the clock: plans ending, reminders, missed webhooks ───
  async function tick() {
    const t = now();
    const out = await db.store.transaction((tx) => {
      let ended = 0, reminded = 0;
      for (const c of tx.find('clubs', (x) => (x.subTier || 0) > 0 && x.subUntil)) {
        const until = Date.parse(c.subUntil);
        if (until <= t) {
          tx.update('clubs', c.id, { subTier: 0, subUntil: null, subReminded: null });
          note(tx, c.accountId, { kind: 'system', title: `Your ${plans.NAMES[c.subTier]} plan has ended`, body: 'You\'re on Free now. Everything you own stays yours. Renew any time from Plans.', link: '/plans' });
          ended++;
        } else if (until - t <= K.RENEW_REMINDER_DAYS * DAY && c.subReminded !== c.subUntil) {
          tx.update('clubs', c.id, { subReminded: c.subUntil });
          note(tx, c.accountId, { kind: 'system', title: `${plans.NAMES[c.subTier]} plan ends soon`, body: `It ends on ${new Date(until).toLocaleDateString('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short' })}. Renew from Plans to keep your perks.`, link: '/plans' });
          reminded++;
        }
      }
      return { ended, reminded };
    });
    if (paystack) {
      for (const p of db.store.find('payments', (x) => x.status === 'pending' && t - Date.parse(x.createdAt) > 5 * 60_000 && t - Date.parse(x.createdAt) < DAY)) {
        await recheck(p).catch(() => {});
      }
    }
    return out;
  }
  let busy = false;
  const timer = setInterval(() => { if (busy) return; busy = true; tick().catch((e) => log.error('[money]', e)).finally(() => { busy = false; }); }, tickMs);
  timer.unref();

  return { shop, setCurrency, start, webhook, status, myPayments, redeem, codeCreate, codeList, codeOff, ownerPayments, retire, tick, stop: () => clearInterval(timer), jobs: [] };
}

module.exports = { createMoneyService, createPaystack };
