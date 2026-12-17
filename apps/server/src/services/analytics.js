// The owner's analytics: everything about the site and its bots, by day (last 30 days) and by month
// (last 6), with this month against last month. Worked out from the records on each request: fine
// for thousands of managers; past that, keep a nightly summary instead.
const { time, money: K } = require('@volta/game-core');

const DAY = 86_400_000;
const PLAN = ['Free', 'Club', 'Pro', 'Legend'];
const COUNTRY = { NG: 'Nigeria', GH: 'Ghana', KE: 'Kenya', ZA: 'South Africa', US: 'USA', GB: 'UK', CM: 'Cameroon', SN: 'Senegal', CI: "Cote d'Ivoire", EG: 'Egypt', MA: 'Morocco' };
const KIND = { quick: 'Quick match', division: 'League', online: 'Online', tutorial: 'Tutorial', shootout: 'Shootout' };
const PLAN_OF = { 1: 'Club plan', 2: 'Pro plan', 3: 'Legend plan' };
const BOT = { 'bot:referee': 'Referee', 'bot:coins': 'Coin watch', 'bot:alts': 'Alt watch', 'bot:chat': 'Chat bot', 'bot:market': 'Market watch', owner: 'You' };

function createAnalytics({ db, live, now = () => Date.now() }) {
  function build({ months = 6 } = {}) {
    const t = now();
    const today = time.lagosDay(t), month = time.lagosMonth(t);
    const days = [...Array(30).keys()].map((i) => time.lagosDay(t - (29 - i) * DAY));
    const monthList = [];
    { let d = new Date(month + '-15T12:00:00Z'); for (let i = 0; i < months; i++) { monthList.unshift(d.toISOString().slice(0, 7)); d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 15)); } }
    const lastMonth = monthList[monthList.length - 2];
    const dayOf = (iso) => (iso ? time.lagosDay(Date.parse(iso)) : null);

    // per-day and per-month counters
    const series = {};
    const bump = (metric, iso, n = 1) => {
      const d = dayOf(iso); if (!d) return;
      const s = series[metric] = series[metric] || { day: {}, month: {} };
      s.day[d] = (s.day[d] || 0) + n; s.month[d.slice(0, 7)] = (s.month[d.slice(0, 7)] || 0) + n;
    };
    const activeDay = {}, activeMonth = {};
    const seen = (accountId, iso) => {
      const d = dayOf(iso); if (!accountId || !d) return;
      (activeDay[d] = activeDay[d] || new Set()).add(accountId);
      (activeMonth[d.slice(0, 7)] = activeMonth[d.slice(0, 7)] || new Set()).add(accountId);
    };

    // AI managers are left out of every number here (the owner page shows them on their own tab)
    const aiAcc = new Set(db.store.find('accounts', (a) => a.role === 'ai').map((a) => a.id));
    const aiClub = new Set(db.store.find('clubs', (c) => aiAcc.has(c.accountId)).map((c) => c.id));
    const accounts = db.store.find('accounts', (a) => a.role !== 'ai');
    const managers = accounts.filter((a) => a.role !== 'owner');
    for (const a of managers) { bump('signups', a.createdAt); seen(a.id, a.createdAt); }
    for (const s of db.store.find('sessions', (x) => !aiAcc.has(x.accountId))) seen(s.accountId, s.createdAt);
    const clubs = db.store.find('clubs', (c) => !aiClub.has(c.id));
    const clubAcc = new Map(clubs.map((c) => [c.id, c.accountId]));

    const kinds = {};
    let goals = 0, played = 0;
    const mCount = {}, hours = Array(24).fill(0), weekdays = Array(7).fill(0), from30 = t - 30 * DAY;
    // a match counts when a person played in it, home or away (an AI manager hosting a person counts too)
    const human = (id) => id && !aiAcc.has(id);
    const humanMatch = (x) => human(x.accountId) || human(x.awayAccountId);
    for (const m of db.store.find('matches', humanMatch)) {
      bump('matches', m.startedAt || m.createdAt);
      if (human(m.accountId)) seen(m.accountId, m.startedAt || m.createdAt); if (human(m.awayAccountId)) seen(m.awayAccountId, m.startedAt || m.createdAt);
      const k = KIND[m.kind] || 'Other'; kinds[k] = (kinds[k] || 0) + 1;
      if (human(m.accountId)) mCount[m.accountId] = (mCount[m.accountId] || 0) + 1; if (human(m.awayAccountId)) mCount[m.awayAccountId] = (mCount[m.awayAccountId] || 0) + 1;
      const at = Date.parse(m.startedAt || m.createdAt);
      if (at >= from30) { const lag = new Date(at + time.OFFSET_MS); hours[lag.getUTCHours()]++; weekdays[(lag.getUTCDay() + 6) % 7]++; }
      if (m.status === 'done' && Array.isArray(m.score)) { goals += m.score[0] + m.score[1]; played++; bump('goals', m.endedAt || m.startedAt, m.score[0] + m.score[1]); }
    }

    const made = {}, spent = {};
    for (const r of db.store.find('coinLedger', (x) => !aiClub.has(x.clubId))) {
      seen(clubAcc.get(r.clubId), r.createdAt);
      const group = String(r.reason || 'other').split(':')[0];
      if (r.delta > 0) { bump('mwMade', r.createdAt, r.delta); made[group] = (made[group] || 0) + r.delta; }
      else if (r.delta < 0) { bump('mwSpent', r.createdAt, -r.delta); spent[group] = (spent[group] || 0) - r.delta; }
    }

    const revenue = {};   // currency -> { month -> amount }
    const products = {};
    let paidCount = 0;
    for (const p of db.store.find('payments')) {
      if (p.status !== 'paid') continue;
      const cur = K.CURRENCIES[p.currency]; if (!cur) continue;
      const amt = p.amount / cur.minor, mo = (dayOf(p.paidAt || p.createdAt) || '').slice(0, 7);
      (revenue[p.currency] = revenue[p.currency] || {})[mo] = (revenue[p.currency][mo] || 0) + amt;
      if (p.currency === 'NGN') bump('revenueNGN', p.paidAt || p.createdAt, amt);
      const pr = String(p.product || '');
      const kind = pr.startsWith('plan') ? (PLAN_OF[p.tier] || 'Plans') : pr.startsWith('xp') ? 'XP packs' : pr.startsWith('study') ? 'Study packs' : 'MW bundles';
      products[kind] = (products[kind] || 0) + 1; paidCount++;
    }

    const via = {};
    for (const s of db.store.find('sales')) { bump('sales', s.createdAt); const k = s.via || 'other'; via[k] = (via[k] || 0) + 1; }
    for (const p of db.store.find('posts', (x) => !aiAcc.has(x.accountId))) bump('posts', p.createdAt);
    for (const c of db.store.find('chat', (x) => !aiAcc.has(x.accountId))) bump('chat', c.createdAt);
    for (const r of db.store.find('reports')) bump('reports', r.createdAt);
    const botActions = {};
    for (const m of db.store.find('modActions')) { const k = BOT[m.actor] || (String(m.actor || '').startsWith('bot:') ? 'Other bots' : 'Other'); botActions[k] = (botActions[k] || 0) + 1; bump('botActions', m.createdAt); }
    for (const f of db.store.find('flags')) { const k = BOT[f.actor] || 'Other bots'; botActions[k] = (botActions[k] || 0) + 1; bump('botActions', f.createdAt); }

    for (const [d, set] of Object.entries(activeDay)) (series.active = series.active || { day: {}, month: {} }).day[d] = set.size;
    for (const [mo, set] of Object.entries(activeMonth)) (series.active = series.active || { day: {}, month: {} }).month[mo] = set.size;

    const daily = (k) => days.map((d) => ((series[k] || {}).day || {})[d] || 0);
    const monthly = (k) => monthList.map((mo) => ((series[k] || {}).month || {})[mo] || 0);
    const METRICS = [
      ['signups', 'New managers'], ['active', 'Active managers'], ['matches', 'Matches played'], ['goals', 'Goals'],
      ['revenueNGN', 'Revenue (NGN)'], ['mwMade', 'MW earned'], ['mwSpent', 'MW spent'], ['sales', 'Transfers'],
      ['posts', 'News posts'], ['chat', 'Lounge messages'], ['reports', 'Reports'], ['botActions', 'Bot actions'],
    ];
    // this month so far against the same days of last month, and against all of last month
    const dom = Number(today.slice(8, 10));
    const sameDays = (k) => Object.entries(((series[k] || {}).day) || {}).filter(([d]) => d.startsWith(lastMonth) && Number(d.slice(8, 10)) <= dom).reduce((t, [, v]) => t + v, 0);
    const compare = METRICS.map(([key, label]) => ({
      key, label, thisMonth: ((series[key] || {}).month || {})[month] || 0, lastMonthSameDays: key === 'active' ? null : sameDays(key), lastMonth: ((series[key] || {}).month || {})[lastMonth] || 0,
    }));

    const pie = (o, top = 6) => {
      const rows = Object.entries(o).map(([label, value]) => ({ label, value })).filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
      if (rows.length <= top) return rows;
      const rest = rows.slice(top - 1).reduce((t, r) => t + r.value, 0);
      return [...rows.slice(0, top - 1), { label: 'Other', value: rest }];
    };
    const plans = {}, countries = {};
    const managerIds = new Set(managers.map((a) => a.id));
    for (const c of clubs) {
      if (!managerIds.has(c.accountId)) continue;
      plans[PLAN[c.subTier || 0]] = (plans[PLAN[c.subTier || 0]] || 0) + 1;
      const k = COUNTRY[c.country] || c.country || 'Unknown'; countries[k] = (countries[k] || 0) + 1;
    }
    const players = db.store.find('players');
    const owned = {}, pool = {};
    for (const p of players) { if (p.clubId) owned[p.rarity] = (owned[p.rarity] || 0) + 1; else if (!p.academy) pool[p.rarity] = (pool[p.rarity] || 0) + 1; }
    const nice = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, ' '), v]));

    // ─── money in circulation (every club's MW, AI clubs too, since their coins move to people in trades) ───
    // The total now is exact (the clubs' balances); earlier days are worked back from the coin ledger.
    const allClubs = db.store.find('clubs');
    const supplyNow = allClubs.reduce((a, c) => a + (c.coins || 0), 0);
    const netDay = {}, netMonth = {};
    for (const r of db.store.find('coinLedger')) {
      const d = dayOf(r.createdAt); if (!d || !r.delta) continue;
      netDay[d] = (netDay[d] || 0) + r.delta; netMonth[d.slice(0, 7)] = (netMonth[d.slice(0, 7)] || 0) + r.delta;
    }
    const after = (keys, from) => keys.filter((k) => k > from).reduce((a, k) => a + (netDay[k] || 0), 0);
    const dayKeys = Object.keys(netDay);
    const supplyDay = days.map((d) => supplyNow - after(dayKeys, d));             // MW in the game at the end of each day
    const supplyMonth = monthList.map((mo) => supplyNow - dayKeys.filter((k) => k.slice(0, 7) > mo).reduce((a, k) => a + netDay[k], 0));
    const pct = (now2, before) => (before > 0 ? Math.round(((now2 - before) / before) * 1000) / 10 : null);
    const growthDay = days.map((d, i) => pct(supplyDay[i], i ? supplyDay[i - 1] : supplyDay[0] - (netDay[d] || 0)));
    const growthMonth = monthList.map((mo, i) => pct(supplyMonth[i], i ? supplyMonth[i - 1] : supplyMonth[0] - (netMonth[mo] || 0)));
    const weekAgo = supplyDay[supplyDay.length - 8];
    const week = pct(supplyNow, weekAgo);
    const perDay = week == null ? null : Math.round((Math.pow(1 + week / 100, 1 / 7) - 1) * 1000) / 10;
    const humansActive = new Set(days.slice(-7).flatMap((d) => [...(activeDay[d] || [])])).size;
    const verdict = perDay == null ? { level: 'new', text: 'Not enough history yet. Give it a week.' }
      : perDay > 3 ? { level: 'hot', text: `Growing fast: about ${perDay}% a day this week. Prices will feel cheaper soon; think about raising costs or cutting rewards.` }
      : perDay > 0.5 ? { level: 'growing', text: `Growing steadily: about ${perDay}% a day this week. Normal while new managers join.` }
      : perDay >= -0.5 ? { level: 'steady', text: `Steady: about ${perDay}% a day this week. Coins coming in and going out are close.` }
      : { level: 'shrinking', text: `Shrinking: about ${perDay}% a day this week. Managers are spending more than they earn; rewards may feel too small.` };
    const economy = {
      inCirculation: supplyNow,
      people: clubs.reduce((a, c) => a + (c.coins || 0), 0),
      ai: allClubs.filter((c) => aiClub.has(c.id)).reduce((a, c) => a + (c.coins || 0), 0),
      bought: allClubs.reduce((a, c) => a + (c.boughtUnspent || 0), 0),
      perActiveManager: humansActive ? Math.round(clubs.reduce((a, c) => a + (c.coins || 0), 0) / humansActive) : null,
      weekGrowthPct: week, dayGrowthPct: perDay, monthGrowthPct: growthMonth[growthMonth.length - 1], verdict,
      daily: { supply: supplyDay, growthPct: growthDay, net: days.map((d) => netDay[d] || 0) },
      monthly: { supply: supplyMonth, growthPct: growthMonth },
    };

    // ─── insights: do people come back, how far they get, when they play, on what, and what they use ───
    const accDays = {};
    for (const [d, set] of Object.entries(activeDay)) for (const id of set) (accDays[id] = accDays[id] || []).push(d);
    const retention = [1, 7, 30].map((n) => {
      const cohort = managers.filter((a) => Date.parse(a.createdAt) <= t - n * DAY);
      const back = cohort.filter((a) => { const sd = dayOf(a.createdAt); const target = time.lagosDay(Date.parse(a.createdAt) + n * DAY); return (accDays[a.id] || []).some((d) => d >= target && d > sd); }).length;
      return { days: n, cohort: cohort.length, back, pct: cohort.length ? Math.round((back / cohort.length) * 100) : null };
    });
    const paidAcc = new Set(db.store.find('payments', (x) => x.status === 'paid').map((x) => x.accountId));
    const funnel = [
      ['Signed up', managers.length],
      ['Played a match', managers.filter((a) => (mCount[a.id] || 0) >= 1).length],
      ['Played 5 matches', managers.filter((a) => (mCount[a.id] || 0) >= 5).length],
      ['Played 20 matches', managers.filter((a) => (mCount[a.id] || 0) >= 20).length],
      ['Paid for something', managers.filter((a) => paidAcc.has(a.id)).length],
    ].map(([label, value]) => ({ label, value, pct: managers.length ? Math.round((value / managers.length) * 100) : 0 }));
    const latestUa = {};
    for (const x of db.store.find('sessions', (y) => !aiAcc.has(y.accountId))) { const c = latestUa[x.accountId]; if (!c || (x.lastSeenAt || '') > (c.lastSeenAt || '')) latestUa[x.accountId] = x; }
    const devices = { Phone: 0, Computer: 0, Tablet: 0 };
    for (const x of Object.values(latestUa)) { const ua = String(x.userAgent || ''); devices[/iPad|Tablet/i.test(ua) ? 'Tablet' : /Mobi|Android|iPhone/i.test(ua) ? 'Phone' : 'Computer']++; }
    const usageRows = db.store.find('usageDays', (u) => u.day >= days[days.length - 7]);
    const useCount = {}, usePeople = {};
    for (const u of usageRows) { for (const [k, v] of Object.entries(u.counts || {})) useCount[k] = (useCount[k] || 0) + v; for (const [k, ids] of Object.entries(u.people || {})) for (const id of ids) (usePeople[k] = usePeople[k] || new Set()).add(id); }
    const usage = Object.keys(useCount).map((k) => ({ area: k, taps: useCount[k], people: (usePeople[k] || new Set()).size })).sort((a, b) => b.people - a.people || b.taps - a.taps);
    const weekActive = new Set(days.slice(-7).flatMap((d) => [...(activeDay[d] || [])]));
    const weekMatches = days.slice(-7).reduce((a, d) => a + (((series.matches || {}).day || {})[d] || 0), 0);
    const newToday = managers.filter((a) => dayOf(a.createdAt) === today).length;
    const peak = hours.indexOf(Math.max(...hours));
    const insights = {
      retention, funnel, hours, weekdays, devices: Object.entries(devices).map(([label, value]) => ({ label, value })).filter((r) => r.value > 0), usage,
      matchesPerActive: weekActive.size ? Math.round((weekMatches / weekActive.size) * 10) / 10 : null,
      newToday, returningToday: Math.max(0, (activeDay[today] || new Set()).size - newToday),
      peakHour: hours.some((h) => h > 0) ? peak : null,
    };

    return {
      generatedAt: new Date(t).toISOString(), today, economy, insights, month, lastMonth, days, months: monthList,
      totals: {
        managers: managers.length, aiManagers: aiAcc.size, online: live ? live.onlineCount() : 0, clubs: clubs.length, players: players.length,
        freeAgents: players.filter((p) => !p.clubId && !p.academy).length, matches: db.store.count('matches', humanMatch), avgGoals: played ? Math.round((goals / played) * 10) / 10 : 0,
        paidPayments: paidCount, coinsInGame: clubs.reduce((s, c) => s + (c.coins || 0), 0),
        activeToday: (activeDay[today] || new Set()).size, activeWeek: new Set(days.slice(-7).flatMap((d) => [...(activeDay[d] || [])])).size,
      },
      daily: Object.fromEntries(METRICS.map(([k]) => [k, daily(k)])),
      monthly: Object.fromEntries(METRICS.map(([k]) => [k, monthly(k)])),
      labels: Object.fromEntries(METRICS),
      compare,
      revenue: Object.fromEntries(Object.entries(revenue).map(([cur, m]) => [cur, monthList.map((mo) => Math.round(m[mo] || 0))])),
      pies: {
        plans: pie(plans), countries: pie(countries), matchKinds: pie(kinds), coinSources: pie(nice(made)), coinSinks: pie(nice(spent)),
        botActions: pie(botActions), transfers: pie(nice(via)), playersOwned: pie(owned), freeAgents: pie(pool), payments: pie(products),
      },
    };
  }
  return { build };
}

module.exports = { createAnalytics };
