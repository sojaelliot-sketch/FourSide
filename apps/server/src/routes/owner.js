// The owner area's data (only the account named in OWNER_EMAIL can reach these; others get "Not found").
// The full analytics page with charts is built in the final group; this is what it reads from.
const { GameError } = require('@volta/db');
const { economyMeter, time } = require('@volta/game-core');

module.exports = ({ db, live, jobs, bots, music, analytics, balance, ai }) => {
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

    'GET /api/owner/feedback': owner(() => ({ items: db.reports.feedbackList().slice(0, 300).map((f) => ({ ...f, club: nameOf(f.accountId) })) })),
    'POST /api/owner/feedback/status': owner(async ({ body }) => {
      if (!['new', 'planned', 'done', 'wont_do'].includes(body.status)) throw new GameError('bad_status', 'Pick new, planned, done or wont_do.');
      const f = await db.reports.setFeedbackStatus(String(body.id), body.status);
      if (body.status === 'done') await db.notifications.add(f.accountId, { kind: 'system', title: 'Your feedback is done', body: `Thanks for this: "${f.text.slice(0, 80)}${f.text.length > 80 ? '…' : ''}"` });
      return f;
    }),

    'GET /api/owner/modlog': owner(() => ({ items: db.moderation.log(() => true, 300).map((m) => ({ ...m, club: nameOf(m.accountId) })) })),
    'GET /api/owner/economy': owner(() => ({ snapshots: db.economy.snapshots(), levers: economyMeter.LEVERS, target: economyMeter.TARGET_WEEKLY_PCT })),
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
    'GET /api/owner/balance': owner(() => balance.status()),
    'POST /api/owner/balance/run': owner(() => balance.run()),
    // AI managers: who they are, what they did today, switch one (id, on) or all (all: true/false) on or off
    'GET /api/owner/ai': owner(() => ai.status()),
    'POST /api/owner/ai': owner(({ body }) => ai.setOn(body || {})),
    'POST /api/owner/announce': owner(async ({ body }) => {
      const text = String(body.text || '').trim().slice(0, 300);
      if (!text) throw new GameError('empty', 'Write the announcement first.');
      live.broadcast({ t: 'announce', text });
      return { sentTo: live.onlineCount() };
    }),
  };
};
