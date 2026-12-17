// The owner area's data (only the account named in OWNER_EMAIL can reach these; others get "Not found").
// The full analytics page with charts is built in the final group; this is what it reads from.
const { GameError } = require('@volta/db');
const { economyMeter, inflation, time } = require('@volta/game-core');

module.exports = ({ db, live, jobs, bots, music, analytics, balance, ai, security }) => {
  const nameOf = (accountId) => { const c = accountId && db.clubs.getClubForAccount(accountId); return c ? c.name : null; };
  const owner = (handler) => ({ owner: true, handler });

  return {
    'GET /api/owner/overview': owner(() => {
      const now = Date.now();
      const today = db.economy.flows(time.lagosAt(now, 0), now);
      const day = 86400_000;
      const accounts = db.store.find('accounts', () => true);
      return {
        players: { total: accounts.filter((a) => a.role !== 'ai').length, ai: accounts.filter((a) => a.role === 'ai').length, online: live.onlineCount(), newToday: accounts.filter((a) => Date.parse(a.createdAt) >= time.lagosAt(now, 0)).length, activeWeek: accounts.filter((a) => a.lastLoginAt && now - Date.parse(a.lastLoginAt) < 7 * day).length, suspended: accounts.filter((a) => a.status === 'suspended').length, muted: accounts.filter((a) => db.moderation.isMuted(a)).length },
        economy: { ...db.economy.totals(), madeToday: today.made, spentToday: today.spent, meter: (db.economy.snapshots(1)[0] || {}).analysis || economyMeter.analyse([]) },
        moderation: { openReports: db.store.count('reports', (r) => r.status === 'open' || r.status === 'escalated'), openFlags: db.store.count('flags', (f) => f.status === 'open'), botActionsToday: db.store.count('modActions', (m) => Date.parse(m.createdAt) >= time.lagosAt(now, 0)) },
        feedback: { new: db.store.count('feedback', (f) => f.status === 'new') },
        server: { ok: !db.store.broken, connections: live.connectionCount() },
      };
    }),

    'GET /api/owner/reports': owner(({ url }) => {
      const status = url.searchParams.get('status');
      return { items: db.reports.list((r) => !status || r.status === status).slice(0, 200).map((r) => ({ ...r, reporter: nameOf(r.reporterId), target: nameOf(r.targetAccountId) })) };
    }),

    // The owner can overrule a bot: dismiss, or warn / mute / suspend the reported player, or lift a restriction.
    'POST /api/owner/reports/decide': owner(async ({ body }) => {
      const r = db.reports.get(body.id);
      if (!r) throw new GameError('not_found', 'No such report.', 404);
      const decision = body.decision;
      if (!['dismiss', 'warn', 'mute', 'suspend', 'lift'].includes(decision)) throw new GameError('bad_decision', 'Pick dismiss, warn, mute, suspend or lift.');
      if (decision !== 'dismiss') {
        if (!r.targetAccountId) throw new GameError('no_target', 'There\'s no player to act on for this report.');
        await db.moderation.act({ actor: 'owner', kind: decision, accountId: r.targetAccountId, reason: String(body.reason || 'Decided by the Fourside team').slice(0, 200), minutes: Math.min(Math.max(Number(body.minutes) || 0, 0), 60 * 24 * 90), reportId: r.id });
      }
      await db.store.transaction((tx) => {
        tx.update('reports', r.id, { status: decision === 'dismiss' ? 'dismissed' : 'actioned', outcome: `owner: ${decision}`, handledBy: 'owner', handledAt: new Date().toISOString() });
        if (decision === 'dismiss') db.moderation.logTx(tx, { actor: 'owner', action: 'dismiss', accountId: r.targetAccountId, reason: 'Report dismissed by owner' });
      });
      return { ok: true };
    }),

    'GET /api/owner/flags': owner(({ url }) => ({ items: db.moderation.flags((f) => !url.searchParams.get('status') || f.status === url.searchParams.get('status')).slice(0, 200).map((f) => ({ ...f, club: nameOf(f.accountId) })) })),
    'POST /api/owner/flags/status': owner(async ({ body }) => {
      if (!['open', 'cleared', 'actioned'].includes(body.status)) throw new GameError('bad_status', 'Pick open, cleared or actioned.');
      return db.moderation.setFlag(String(body.id), body.status);
    }),

    // Feedback page: search by keywords (all words must appear, in the text, the page or the club), filter by kind and status,
    // and a summary of everything sent (per day, kinds, statuses, pages, most used words).
    'GET /api/owner/feedback': owner(({ url }) => {
      const q = String(url.searchParams.get('q') || '').toLowerCase().trim().slice(0, 100);
      const kind = url.searchParams.get('kind') || '', status = url.searchParams.get('status') || '', order = url.searchParams.get('order') || 'new';
      const all = db.reports.feedbackList().map((f) => ({ ...f, club: nameOf(f.accountId) }));
      const words = q ? q.split(/\s+/).filter(Boolean) : [];
      let items = all.filter((f) => (!kind || f.kind === kind) && (!status || f.status === status)
        && words.every((w) => (f.text + ' ' + (f.page || '') + ' ' + (f.club || '')).toLowerCase().includes(w)));
      if (order === 'old') items = items.slice().reverse();
      const now2 = Date.now(), DAYMS = 86400_000;
      const days = [...Array(30).keys()].map((i) => time.lagosDay(now2 - (29 - i) * DAYMS));
      const perDay = days.map((d) => all.filter((f) => time.lagosDay(Date.parse(f.createdAt)) === d).length);
      const count = (key) => Object.entries(all.reduce((o, f) => { const k = f[key] || 'unknown'; o[k] = (o[k] || 0) + 1; return o; }, {})).map(([label, value]) => ({ label, value })).sort((x, y) => y.value - x.value);
      const STOP = new Set('the a an and or but to of in on at for with is it its this that i im i\'m my me we you your he she they them it\'s was were be been are am not no do does did dont don\'t can cant can\'t will would should could have has had just so when then there here what which who why how all any some more most very too also if as by from up down out over into after before about game play fourside please'.split(' '));
      const wc = {};
      for (const f of all) for (const w of new Set(String(f.text).toLowerCase().match(/[a-z][a-z'-]{2,}/g) || [])) if (!STOP.has(w)) wc[w] = (wc[w] || 0) + 1;
      const topWords = Object.entries(wc).filter(([, n]) => n >= 2).sort((x, y) => y[1] - x[1]).slice(0, 24).map(([word, n]) => ({ word, n }));
      const week = all.filter((f) => now2 - Date.parse(f.createdAt) < 7 * DAYMS).length;
      return { items: items.slice(0, 300), total: all.length, matching: items.length, week, days, perDay, byKind: count('kind'), byStatus: count('status'), byPage: count('page').slice(0, 10), topWords };
    }),
    'POST /api/owner/feedback/status': owner(async ({ body }) => {
      if (!['new', 'planned', 'done', 'wont_do'].includes(body.status)) throw new GameError('bad_status', 'Pick new, planned, done or wont_do.');
      const f = await db.reports.setFeedbackStatus(String(body.id), body.status);
      if (body.status === 'done') await db.notifications.add(f.accountId, { kind: 'system', title: 'Your feedback is done', body: `Thanks for this: "${f.text.slice(0, 80)}${f.text.length > 80 ? '…' : ''}"` });
      return f;
    }),

    'GET /api/owner/modlog': owner(() => ({ items: db.moderation.log(() => true, 300).map((m) => ({ ...m, club: nameOf(m.accountId) })) })),
    // the inflation thermostat: its reading, the levers in force, their history, and the daily numbers behind it
    'GET /api/owner/economy': owner(() => {
      const snaps = db.economy.snapshots().slice().sort((a, b) => a.day.localeCompare(b.day));
      const st = bots.econState();
      const last = snaps[snaps.length - 1];
      return {
        auto: st.auto !== false, levers: economyMeter.levers(), leverSpec: economyMeter.LEVERS, leverText: inflation.LEVER_TEXT, target: inflation.TARGET,
        reading: last && last.analysis && last.analysis.heat != null ? last.analysis : inflation.thermostat(snaps, st.levers, st.mem),
        history: (st.history || []).slice().reverse(),
        totals: db.economy.totals(),
        days: snaps.slice(-30).map((s) => ({ day: s.day, totalMW: s.totalMW, activeClubs: s.activeClubs, perManager: s.activeClubs ? Math.round(s.totalMW / s.activeClubs) : null, made: s.made, spent: s.spent, priceWeeklyPct: s.priceWeeklyPct ?? null, faucets: s.faucets || null, sinks: s.sinks || null, heat: s.analysis && s.analysis.heat != null ? s.analysis.heat : null, status: s.analysis ? s.analysis.status : null })),
      };
    }),
    'POST /api/owner/economy/auto': owner(async ({ body }) => { const st = bots.econState(); await bots.saveEcon({ ...st, auto: !!body.auto }); await db.moderation.log1({ actor: 'owner', action: 'note', reason: `Inflation thermostat ${body.auto ? 'on (automatic)' : 'paused (suggests only)'}` }); return { auto: !!body.auto }; }),
    'POST /api/owner/economy/lever': owner(async ({ body }) => {
      const L = economyMeter.LEVERS[body.lever];
      if (!L) throw new GameError('bad_lever', 'No such lever.', 400);
      const v = Math.round(Number(body.value));
      if (!(v >= L.min && v <= L.max)) throw new GameError('bad_value', `Between ${L.min} and ${L.max}.`, 400);
      const st = bots.econState();
      const from = (st.levers || economyMeter.levers())[body.lever];
      await bots.saveEcon({ ...st, levers: { ...economyMeter.levers(), ...(st.levers || {}), [body.lever]: v }, history: [...(st.history || []), { lever: body.lever, from, to: v, why: 'Set by the owner', day: time.lagosDay(Date.now()) }].slice(-60) });
      await db.moderation.log1({ actor: 'owner', action: 'note', reason: `${inflation.LEVER_TEXT[body.lever].name}: ${from}% → ${v}% (set by the owner)` });
      return { levers: economyMeter.levers() };
    }),
    // AI difficulty dial (Dogara, phase 10): lower it and every AI side, and AI managers' squads, play easier
    'GET /api/owner/ai/dial': owner(() => { const r = db.store.get('gameSettings', 'aiDial'); return { dial: r && r.dial != null ? r.dial : 1, at: r ? r.at : null }; }),
    'POST /api/owner/ai/dial': owner(async ({ body }) => {
      const v = Math.round(Number(body.dial) * 100) / 100;
      if (!(v >= 0.4 && v <= 1)) throw new GameError('bad_value', 'Between 40% and 100%.', 400);
      const prev = db.store.get('gameSettings', 'aiDial');
      await db.store.transaction((tx) => (tx.get('gameSettings', 'aiDial') ? tx.update('gameSettings', 'aiDial', { dial: v, at: new Date().toISOString() }) : tx.insert('gameSettings', 'aiDial', { dial: v, at: new Date().toISOString() })));
      await db.moderation.log1({ actor: 'owner', action: 'note', reason: `AI difficulty: ${Math.round(((prev && prev.dial) || 1) * 100)}% → ${Math.round(v * 100)}%` });
      return { dial: v };
    }),
    'GET /api/owner/jobs': owner(() => ({ items: jobs.list().map((j) => ({ ...j, last: db.store.get('jobRuns', j.name) })) })),
    'POST /api/owner/jobs/run': owner(async ({ body }) => {
      if (!jobs.jobs.some((j) => j.name === body.name)) throw new GameError('not_found', 'No such job.', 404);
      return jobs.run(body.name);
    }),
    // Songs: add only with the artist's written permission (noted in "permission").
    'GET /api/owner/songs': owner(() => ({ items: music.all(), report: music.report() })),
    'POST /api/owner/songs': owner(({ body }) => music.add(body)),
    'POST /api/owner/songs/active': owner(({ body }) => music.setActive(String(body.id), body.active)),

    // Analytics: everything by day and month, pies, this month against last month
    'GET /api/owner/analytics': owner(({ url }) => analytics.build({ months: Math.min(12, Math.max(2, Number(url.searchParams.get('months')) || 6)) })),
    // The market balance bot: counts, its plan, its last runs; and "Check now"
    // Every autonomous bot's log in one feed, newest first: the balance bot (what it made and why),
    // AI managers, the referee/moderation bots, the market and economy bots, and every timed job.
    'GET /api/owner/botlog': owner(({ url }) => {
      const want = url.searchParams.get('bot') || 'all', limit = Math.min(500, Number(url.searchParams.get('limit')) || 200);
      const out = [];
      const add = (bot, at, title, detail = null, ok = true) => { if (at && (want === 'all' || want === bot)) out.push({ bot, at, title, detail, ok }); };
      for (const r of db.store.find('balanceRuns')) {
        add('balance', r.at, r.added ? `Made ${r.added} new player${r.added === 1 ? '' : 's'} (pool ${r.poolSize}, target ${r.target})` : `Checked the market: ${r.poolSize} free agents, nothing needed`,
          { reason: r.reason, byRarity: r.byRarity, poolBefore: r.poolBefore || null, made: (r.made || []).slice(0, 40) });
      }
      const aiName = new Map(db.store.find('accounts', (a) => a.role === 'ai').map((a) => [a.id, nameOf(a.id) || a.aiKey]));
      for (const a of db.store.find('aiActions')) add('ai', a.at, `${aiName.get(a.accountId) || a.aiKey || 'AI manager'}: ${a.text}`, { kind: a.kind });
      for (const m of db.store.find('modActions')) {
        const bot = /^bot:economy/.test(m.actor) ? 'economy' : /^bot:market/.test(m.actor) ? 'market' : /^bot:/.test(m.actor) ? 'referee' : 'owner';
        add(bot, m.createdAt || m.at, `${m.actor.replace(/^bot:/, '')} · ${m.action}${m.accountId ? ' · ' + (nameOf(m.accountId) || 'a manager') : ''}`, { reason: m.reason });
      }
      for (const f of db.store.find('flags')) add(/^bot:market/.test(f.actor || '') ? 'market' : 'referee', f.createdAt, `Flag (${f.kind}): ${f.summary}`, { status: f.status, club: nameOf(f.accountId) });
      for (const e of db.store.find('economySnapshots')) add('economy', e.createdAt || e.day + 'T23:59:00.000Z', `Economy: ${e.totalMW.toLocaleString('en-US')} MW in play, ${e.made.toLocaleString('en-US')} made, ${e.spent.toLocaleString('en-US')} spent, ${e.activeClubs} active clubs`, { lever: e.lever || null, growthPct: e.growthPct ?? null });
      for (const j of db.store.find('jobRuns')) for (const h of j.history || [{ at: j.lastRunAt, ok: j.ok, ms: j.ms, error: j.error }]) add('jobs', h.at, `${j.id}: ${h.ok ? 'ran' : 'FAILED'} in ${h.ms || 0} ms`, { error: h.error || null }, h.ok);
      out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
      const counts = {}; for (const e of out) counts[e.bot] = (counts[e.bot] || 0) + 1;
      return { items: out.slice(0, limit), counts, total: out.length };
    }),
    'GET /api/owner/balance': owner(() => balance.status()),
    'POST /api/owner/balance/run': owner(() => balance.run()),
    // AI managers: who they are, what they did today, switch one (id, on) or all (all: true/false) on or off
    'GET /api/owner/ai': owner(() => ai.status()),
    'POST /api/owner/ai': owner(({ body }) => ai.setOn(body || {})),
    // Suspicious activity (security watch): what was refused or looked wrong, worst addresses and accounts first.
    'GET /api/owner/security': owner(async ({ url }) => { await security.flush(); return security.view({ days: Math.min(60, Math.max(1, Number(url.searchParams.get('days')) || 14)) }); }),
    'POST /api/owner/security/block': owner(async ({ body, ip }) => {
      const r = await security.block({ hash: body.hash, hours: body.hours, reason: body.reason, ownerIp: ip });
      await db.moderation.log1({ actor: 'owner', action: 'note', reason: `Blocked network ${String(body.hash).slice(0, 8)}… ${Number(body.hours) > 0 ? 'for ' + Number(body.hours) + ' h' : 'for good'}${body.reason ? ': ' + String(body.reason).slice(0, 80) : ''}` });
      return r;
    }),
    'POST /api/owner/security/unblock': owner(async ({ body }) => {
      const r = await security.unblock({ hash: body.hash });
      await db.moderation.log1({ actor: 'owner', action: 'note', reason: `Unblocked network ${String(body.hash).slice(0, 8)}…` });
      return r;
    }),
    // signout: end every session of that account; suspend: 7 days (the player is told); lift: undo a suspension
    'POST /api/owner/security/account': owner(async ({ body, account }) => {
      const id = String(body.accountId || ''), what = String(body.action || '');
      const acc = db.store.get('accounts', id);
      if (!acc) throw new GameError('not_found', 'No such account.', 404);
      if (acc.id === account.id) throw new GameError('self', 'That is your own account.');
      if (what === 'signout') { await db.sessions.signOutEverywhere(id); await db.moderation.log1({ actor: 'owner', action: 'note', accountId: id, reason: 'Signed out everywhere (security)' }); return { ok: true, message: 'Signed out on every device.' }; }
      if (what === 'suspend') { await db.moderation.act({ actor: 'owner', kind: 'suspend', accountId: id, reason: 'Suspicious activity', minutes: 7 * 24 * 60 }); await db.sessions.signOutEverywhere(id); return { ok: true, message: 'Suspended for 7 days and signed out.' }; }
      if (what === 'lift') { await db.moderation.act({ actor: 'owner', kind: 'lift', accountId: id, reason: 'Lifted by the owner' }); return { ok: true, message: 'Suspension lifted.' }; }
      throw new GameError('bad_action', 'Pick sign out, suspend or lift.');
    }),

    'POST /api/owner/announce': owner(async ({ body }) => {
      const text = String(body.text || '').trim().slice(0, 300);
      if (!text) throw new GameError('empty', 'Write the announcement first.');
      live.broadcast({ t: 'announce', text });
      return { sentTo: live.onlineCount() };
    }),
  };
};
