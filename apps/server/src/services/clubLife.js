// Club life (rebuild phase 4): savings with daily interest, bank and friend loans, the club chant,
// achievements (paid once, automatically), the trophy cabinet and the Hall of Fame.
// Rules and numbers: @volta/game-core rules/clubLife.js.
const { GameError } = require('@volta/db');
const { addCoinsTx } = require('@volta/db/src/coins');
const { newId } = require('@volta/db/src/ids');
const { clubLife: L, players: P, community: K, moderation, time, club: C } = require('@volta/game-core');

const fail = (reason, code = 'not_allowed') => { throw new GameError(code, reason); };
const DAY = 86_400_000;
const fmt = (n) => Number(n).toLocaleString('en');

function createClubLifeService({ db, act, roster = null, now = () => Date.now() }) {
  const today = () => time.lagosDay(now());
  const iso = (t = now()) => new Date(t).toISOString();
  const note = (tx, club, n) => club && club.accountId && db.notifications.addTx(tx, club.accountId, n);
  const amountOf = (v, min, max) => {
    const n = Math.floor(Number(v));
    if (!Number.isInteger(n) || n < min) fail(`At least ${fmt(min)} MW.`);
    if (n > max) fail(`At most ${fmt(max)} MW.`);
    return n;
  };
  const squadValue = (tx, club) => tx.find('players', (p) => p.clubId === club.id && !p.academy).reduce((s, p) => s + P.value(p), 0);
  const friends = (tx, a, b) => !!tx.findOne('friends', (x) => x.status === 'accepted' && ((x.from === a && x.to === b) || (x.from === b && x.to === a)));
  const nameOf = (tx, id) => (tx.get('clubs', id) || {}).name || 'A club';

  // ─── savings ───
  const savingsOf = (club) => ({ amount: 0, earned: 0, lastPaid: null, ...(club.savings || {}) });
  const deposit = (account, { amount }, key) => act(account, key, (tx, club) => {
    const sv = savingsOf(club);
    const n = amountOf(amount, 1, L.SAVINGS.MAX - sv.amount);
    addCoinsTx(tx, club.id, -n, 'savings:in');
    tx.update('clubs', club.id, { savings: { ...sv, amount: sv.amount + n } });
    return { savings: sv.amount + n };
  });
  const withdraw = (account, { amount }, key) => act(account, key, (tx, club) => {
    const sv = savingsOf(club);
    const n = amountOf(amount, 1, sv.amount);
    tx.update('clubs', club.id, { savings: { ...sv, amount: sv.amount - n } });
    addCoinsTx(tx, club.id, n, 'savings:out');
    return { savings: sv.amount - n };
  });
  async function payInterest() {
    const d = today();
    return db.store.transaction((tx) => {
      let n = 0;
      for (const c of tx.find('clubs', (x) => x.savings && x.savings.amount > 0 && x.savings.lastPaid !== d)) {
        const sv = savingsOf(c), i = L.interestFor(sv.amount);
        tx.update('clubs', c.id, { savings: { ...sv, amount: sv.amount + i, earned: sv.earned + i, lastPaid: d, lastInterest: i } });
        if (i) n++;
      }
      return { paid: n };
    });
  }

  // ─── loans ───
  const openLoans = (tx, clubId) => tx.find('loans', (l) => (l.borrowerId === clubId || l.lenderId === clubId) && ['offered', 'active', 'overdue'].includes(l.status));
  // ─── collateral (loans over 1,000) ───
  const CO = L.COLLATERAL;
  const stadiumPledged = (tx, clubId) => !!tx.findOne('loans', (l) => l.borrowerId === clubId && ['offered', 'active', 'overdue'].includes(l.status) && l.collateral && l.collateral.stadium);
  const stadiumWorth = (c) => { const t = (c.ground && c.ground.tier) || 0; return t ? Math.round(((C.tiers[t] || {}).cost || 0) * CO.STADIUM_SHARE) : 0; };
  const playerWorth = (p) => Math.round(P.value(p) * CO.PLAYER_SHARE);
  function collateralOptions(tx, c) {
    const t = (c.ground && c.ground.tier) || 0;
    return {
      over: CO.OVER, graceDays: CO.GRACE_DAYS,
      stadium: t && !stadiumPledged(tx, c.id) ? { name: (c.ground && c.ground.name) || (C.tiers[t] || {}).name, tier: t, value: stadiumWorth(c) } : null,
      players: tx.find('players', (p) => p.clubId === c.id && !p.academy && !p.lock).map((p) => ({ id: p.id, name: p.nickname || p.name, pos: p.pos, ovr: P.ovr(p), value: playerWorth(p) })).sort((a, b) => b.value - a.value),
    };
  }
  /** Lock what the borrower pledges for a loan of `owed`; fails unless it covers it. */
  function pledgeTx(tx, c, body, owed, loanId) {
    const want = body && typeof body === 'object' ? body : {};
    const ids = [...new Set((Array.isArray(want.players) ? want.players : []).map(String))].slice(0, 6);
    let total = 0;
    const players = [];
    for (const id of ids) {
      const p = tx.get('players', id);
      if (!p || p.clubId !== c.id || p.academy) fail('Pick your own first-team players.');
      if (p.lock) fail(`${p.nickname || p.name} is in another deal.`);
      players.push({ id: p.id, name: p.nickname || p.name, value: playerWorth(p) }); total += playerWorth(p);
    }
    let stadium = false, stadiumValue = 0;
    if (want.stadium) {
      if (!stadiumWorth(c)) fail('Your Sunday Pitch can\'t be pledged. Build a stadium first.');
      if (stadiumPledged(tx, c.id)) fail('Your stadium is already pledged on another loan.');
      stadium = true; stadiumValue = stadiumWorth(c); total += stadiumValue;
    }
    if (!stadium && !players.length) fail(`Loans over ${fmt(CO.OVER)} MW need collateral: pledge players or your stadium.`, 'collateral');
    if (total < owed) fail(`Your collateral is worth ${fmt(total)} MW. Pledge at least ${fmt(owed)} MW (what you'd owe).`, 'collateral');
    for (const p of players) tx.update('players', p.id, { lock: { kind: 'loan', id: loanId } });
    return { stadium, stadiumValue, players, total };
  }
  function releaseTx(tx, l) {
    for (const x of (l.collateral && l.collateral.players) || []) { const p = tx.get('players', x.id); if (p && p.lock && p.lock.kind === 'loan' && p.lock.id === l.id) tx.update('players', p.id, { lock: null }); }
  }
  /** Unpaid past the grace days: ALL the collateral is sold and the lender keeps every coin of the sale, even past the debt
   *  (Dogara). Players are sold at their full value into the free-agent pool; a pledged stadium drops a tier, sold at what it counts for. */
  function seizeTx(tx, l) {
    const c = tx.get('clubs', l.borrowerId), lender = l.lenderId ? tx.get('clubs', l.lenderId) : null;
    let got = 0;
    const taken = [];
    for (const x of (l.collateral && l.collateral.players) || []) {
      const p = tx.get('players', x.id);
      if (!p || p.clubId !== c.id) continue;
      const price = P.value(p);
      if (roster) roster.moveTx(tx, p.id, null, { via: 'seized', price });
      else tx.update('players', p.id, { clubId: null, lock: null });
      got += price; taken.push(x.name);
    }
    if (l.collateral && l.collateral.stadium && c.ground && c.ground.tier > 0) {
      const v = stadiumWorth(c);
      tx.update('clubs', c.id, { ground: { ...c.ground, tier: c.ground.tier - 1 } });
      got += v; taken.push('a stadium tier');
    }
    if (lender && got) addCoinsTx(tx, lender.id, got, 'loan:seized', { refType: 'loan', refId: l.id });
    tx.update('loans', l.id, { paid: l.owed, status: 'seized', seizedAt: iso(), seized: taken, soldFor: got });
    const sold = `${taken.join(', ')} ${taken.length > 1 ? 'were' : 'was'} sold for ${fmt(got)} MW`;
    note(tx, c, { kind: 'club', title: 'Your collateral was sold', body: `You didn't pay back your loan, so ${sold}. ${lender ? lender.name : 'The Fourside Bank'} keeps all of it.`, link: '/club/finances' });
    if (lender) note(tx, lender, { kind: 'club', title: `${c.name}'s collateral was sold`, body: `They didn't pay you back: ${sold}, and it's all yours.`, link: '/club/finances' });
  }

  const bankBorrow = (account, { amount, collateral }, key) => act(account, key, (tx, club) => {
    if (tx.findOne('loans', (l) => l.borrowerId === club.id && !l.lenderId && ['active', 'overdue'].includes(l.status))) fail('Pay back your bank loan first.');
    // without collateral: up to 1,000 (and 30% of your squad value); with collateral that covers it: up to the bank's maximum
    const lim = Math.min(CO.OVER, L.bankLimit(squadValue(tx, club)));
    const n = amountOf(amount, 100, Number(amount) > CO.OVER ? L.BANK.MAX : lim);
    const owed = L.bankOwed(n);
    const id = newId();
    const pledge = n > CO.OVER ? pledgeTx(tx, club, collateral, owed, id) : null;
    const l = tx.insert('loans', id, { borrowerId: club.id, lenderId: null, amount: n, owed, paid: 0, pct: L.BANK.FEE_PCT, status: 'active', startedAt: iso(), dueAt: iso(now() + L.BANK.DAYS * DAY), ...(pledge ? { collateral: pledge } : {}) });
    addCoinsTx(tx, club.id, n, 'loan:bank', { refType: 'loan', refId: l.id });
    return { loanId: l.id, amount: n, owed, dueAt: l.dueAt };
  });
  const lendOffer = (account, { clubId, amount, pct, days }, key) => act(account, key, (tx, club) => {
    const them = tx.get('clubs', String(clubId || ''));
    if (!them || !them.accountId || them.id === club.id) fail('Pick a friend.', 'not_found');
    if (!friends(tx, club.id, them.id)) fail('You can only lend to friends.');
    const R = L.FRIEND_LOAN;
    const n = amountOf(amount, R.MIN, R.MAX);
    const p = Math.max(0, Math.min(R.MAX_INTEREST_PCT, Math.round(Number(pct) || 0)));
    const dd = Math.max(R.MIN_DAYS, Math.min(R.MAX_DAYS, Math.round(Number(days) || 7)));
    if (openLoans(tx, club.id).some((l) => (l.lenderId === club.id && l.borrowerId === them.id) || (l.lenderId === them.id && l.borrowerId === club.id))) fail(`You already have a loan open with ${them.name}.`);
    if (club.coins < n) fail('Not enough coins to lend that.', 'not_enough_coins');
    const l = tx.insert('loans', newId(), { borrowerId: them.id, lenderId: club.id, amount: n, owed: L.friendOwed(n, p), paid: 0, pct: p, days: dd, status: 'offered', offeredAt: iso(), expiresAt: iso(now() + R.OFFER_HOURS * 3600_000) });
    note(tx, them, { kind: 'club', title: `${club.name} offers you a loan`, body: `${fmt(n)} MW, pay back ${fmt(l.owed)} MW within ${dd} days.`, link: '/club/finances' });
    return { loanId: l.id };
  });
  const answer = (account, { loanId, accept, collateral }, key) => act(account, key, (tx, club) => {
    const l = tx.get('loans', String(loanId || ''));
    if (!l || l.borrowerId !== club.id || l.status !== 'offered') fail('That offer is gone.', 'not_found');
    const lender = tx.get('clubs', l.lenderId);
    if (!accept || Date.parse(l.expiresAt) < now()) { tx.update('loans', l.id, { status: 'declined' }); note(tx, lender, { kind: 'club', title: `${club.name} said no to your loan`, body: null, link: '/club/finances' }); return { declined: true }; }
    if (lender.coins < l.amount) fail(`${lender.name} doesn't have the coins for this loan any more.`);
    const pledge = l.amount > CO.OVER ? pledgeTx(tx, club, collateral, l.owed, l.id) : null;
    addCoinsTx(tx, lender.id, -l.amount, 'loan:lent', { refType: 'loan', refId: l.id });
    addCoinsTx(tx, club.id, l.amount, 'loan:friend', { refType: 'loan', refId: l.id });
    tx.update('loans', l.id, { status: 'active', startedAt: iso(), dueAt: iso(now() + l.days * DAY), ...(pledge ? { collateral: pledge } : {}) });
    note(tx, lender, { kind: 'club', title: `${club.name} took your loan`, body: `They owe you ${fmt(l.owed)} MW.`, link: '/club/finances' });
    return { accepted: true };
  });
  function repayTx(tx, l, n, reason = 'loan:repay') {
    addCoinsTx(tx, l.borrowerId, -n, reason, { refType: 'loan', refId: l.id });
    if (l.lenderId) addCoinsTx(tx, l.lenderId, n, 'loan:repaid', { refType: 'loan', refId: l.id });
    const paid = l.paid + n, done = paid >= l.owed;
    tx.update('loans', l.id, { paid, status: done ? 'paid' : l.status, ...(done ? { paidAt: iso() } : {}) });
    if (done) releaseTx(tx, l);
    return done;
  }
  const repay = (account, { loanId, amount }, key) => act(account, key, (tx, club) => {
    const l = tx.get('loans', String(loanId || ''));
    if (!l || l.borrowerId !== club.id || !['active', 'overdue'].includes(l.status)) fail('No such loan.', 'not_found');
    const left = l.owed - l.paid;
    const n = amountOf(amount == null ? left : amount, 1, left);
    const done = repayTx(tx, l, n);
    if (done && l.lenderId) note(tx, tx.get('clubs', l.lenderId), { kind: 'club', title: `${club.name} paid back your loan`, body: `${fmt(l.owed)} MW in all.`, link: '/club/finances' });
    return { paid: n, left: left - n, done };
  });
  async function collectDue() {
    return db.store.transaction((tx) => {
      let n = 0;
      for (const l of tx.find('loans', (x) => ['active', 'overdue'].includes(x.status) && Date.parse(x.dueAt) <= now())) {
        const c = tx.get('clubs', l.borrowerId); if (!c) continue;
        const take = Math.min(c.coins, l.owed - l.paid);
        if (take > 0) repayTx(tx, l, take, 'loan:collected');
        const fresh = tx.get('loans', l.id);
        if (fresh.status !== 'paid' && fresh.status !== 'overdue') { tx.update('loans', l.id, { status: 'overdue' }); note(tx, c, { kind: 'club', title: 'A loan is overdue', body: `You still owe ${fmt(fresh.owed - fresh.paid)} MW. It's taken from your coins each day until paid.`, link: '/club/finances' }); }
        n++;
      }
      for (const l of tx.find('loans', (x) => x.status === 'overdue' && x.collateral && !x.seizedAt && Date.parse(x.dueAt) + CO.GRACE_DAYS * DAY <= now())) seizeTx(tx, l);
      for (const l of tx.find('loans', (x) => x.status === 'offered' && Date.parse(x.expiresAt) < now())) tx.update('loans', l.id, { status: 'expired' });
      return { loans: n };
    });
  }

  // ─── chant ───
  const setChant = (account, { chant }) => act(account, null, (tx, club) => {
    const t = String(chant || '').trim().replace(/\s+/g, ' ').slice(0, L.CHANT_MAX);
    if (t.length < 3) fail('Write a chant of 3 letters or more.');
    const chk = moderation.checkText(t);
    if (!chk.ok) fail('That chant breaks the rules. Try another.');
    tx.update('clubs', club.id, { chant: t });
    return { chant: t };
  });

  // ─── achievements, honours, the whole view ───
  function factsTx(tx, club) {
    return {
      wins: club.wins || 0, bestWinStreak: club.bestWinStreak || club.winStreak || 0, goalsFor: club.goalsFor || 0,
      bestStreak: (club.daily && club.daily.streak && club.daily.streak.best) || 0, groundTier: (club.ground && club.ground.tier) || 0,
      decos: (club.ground && club.ground.decos || []).length, academyLevel: (club.academy && club.academy.level) || 1,
      squadSize: tx.find('players', (p) => p.clubId === club.id && !p.academy).length, mmr: club.mmr || 1000,
      trophies: tx.find('trophies', (t) => t.clubId === club.id).length, friends: tx.find('friends', (x) => x.status === 'accepted' && (x.from === club.id || x.to === club.id)).length,
      savings: savingsOf(club).amount, chant: club.chant ? 1 : 0,
    };
  }
  function payAchievementsTx(tx, club) {
    const paid = { ...(club.achievements || {}) };
    const r = L.achievements(factsTx(tx, club), paid);
    for (const key of r.fresh) {
      const a = L.ACHIEVEMENTS.find((x) => x.key === key);
      paid[key] = iso();
      addCoinsTx(tx, club.id, a.reward, 'achievement', { refType: 'achievement', refId: key });
      note(tx, club, { kind: 'reward', title: `Achievement: ${a.name}`, body: `+${fmt(a.reward)} MW`, link: '/club/identity' });
    }
    if (r.fresh.length) tx.update('clubs', club.id, { achievements: paid });
    return L.achievements(factsTx(tx, tx.get('clubs', club.id)), paid).list;
  }
  const loanOut = (tx, l, me) => ({ id: l.id, mine: l.borrowerId === me ? 'borrowed' : 'lent', who: l.lenderId ? nameOf(tx, l.lenderId === me ? l.borrowerId : l.lenderId) : 'Fourside Bank', amount: l.amount, owed: l.owed, paid: l.paid, left: l.owed - l.paid, pct: l.pct, days: l.days || L.BANK.DAYS, status: l.status, dueAt: l.dueAt || null, expiresAt: l.expiresAt || null, needsCollateral: l.amount > CO.OVER, collateral: l.collateral ? { stadium: !!l.collateral.stadium, players: l.collateral.players.map((x) => x.name), total: l.collateral.total } : null, seized: l.seized || null });
  const view = (account) => act(account, null, (tx, club) => {
    const list = payAchievementsTx(tx, club);
    const c = tx.get('clubs', club.id);
    const sv = savingsOf(c);
    const loans = tx.find('loans', (l) => l.borrowerId === c.id || l.lenderId === c.id).sort((a, b) => (b.startedAt || b.offeredAt).localeCompare(a.startedAt || a.offeredAt)).slice(0, 20).map((l) => loanOut(tx, l, c.id));
    const careers = tx.find('careers', (r) => r.clubId === c.id).sort((a, b) => b.goals - a.goals || b.apps - a.apps).slice(0, 5)
      .map((r) => { const p = tx.get('players', r.playerId); return { name: r.name, pos: r.pos, apps: r.apps, goals: r.goals, motm: r.motm, here: !!(p && p.clubId === c.id) }; });
    const done = list.filter((a) => a.done).length;
    const next = list.filter((a) => !a.done).sort((a, b) => b.progress / b.target - a.progress / a.target)[0] || null;
    return {
      savings: { amount: sv.amount, earned: sv.earned, todayInterest: L.interestFor(sv.amount), rules: L.SAVINGS },
      bank: { limit: Math.min(CO.OVER, L.bankLimit(squadValue(tx, c))), max: L.BANK.MAX, feePct: L.BANK.FEE_PCT, days: L.BANK.DAYS }, friendLoan: L.FRIEND_LOAN, collateral: collateralOptions(tx, c),
      loans, owe: loans.filter((l) => l.mine === 'borrowed' && ['active', 'overdue'].includes(l.status)).reduce((s, l) => s + l.left, 0),
      chant: c.chant || null,
      achievements: { list, done, total: list.length, next },
      trophies: tx.find('trophies', (t) => t.clubId === c.id).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).map((t) => ({ name: t.name, kind: t.kind, season: t.season || null, at: t.createdAt || null })),
      hallOfFame: careers,
    };
  });

  const jobs = [
    { name: 'savings-interest', at: '00:40', about: 'Savings earn 1% a day (up to 200 MW)', run: payInterest },
    { name: 'loans-due', at: '00:45', about: 'Loans past their date are taken from coins', run: collectDue },
  ];
  return { view, deposit, withdraw, bankBorrow, lendOffer, answer, repay, setChant, payInterest, collectDue, jobs };
}

module.exports = { createClubLifeService };
