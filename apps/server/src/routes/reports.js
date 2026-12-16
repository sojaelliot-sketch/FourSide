// The Report button and the Feedback button.
const { moderation } = require('@volta/game-core');

module.exports = ({ db, bots, log }) => ({
  'POST /api/reports': {
    limit: { key: 'report', max: 10, windowMs: 3600_000, message: 'You\'ve sent a lot of reports. Try again in an hour.' },
    async handler({ account, body }) {
      const report = await db.reports.file(account.id, {
        targetType: body.targetType, targetId: body.targetId, reason: body.reason,
        note: body.note ? moderation.checkText(body.note).clean : null, shown: body.shown,
      });
      // The referee bot decides straight away.
      let verdict = null;
      try { verdict = await bots.onReport(report); } catch (err) { log.error('[referee]', err); }
      return { $status: 201, body: { id: report.id, status: verdict ? verdict.status : 'open', message: 'Thanks. Your report was received.' } };
    },
  },

  'GET /api/reports/mine': {
    handler: ({ account }) => ({ items: db.reports.byReporter(account.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30).map((r) => ({ id: r.id, targetType: r.targetType, reason: r.reason, status: r.status, createdAt: r.createdAt })) }),
  },

  'POST /api/feedback': {
    limit: { key: 'feedback', max: 10, windowMs: 3600_000, message: 'Thanks for all the feedback! Try again in an hour.' },
    async handler({ account, body }) {
      const f = await db.reports.sendFeedback(account.id, { kind: body.kind, text: body.text, page: body.page });
      await db.notifications.add(account.id, { kind: 'system', title: 'Feedback received', body: 'Thanks! We read every message. You\'ll get a note here when it\'s done.' });
      return { $status: 201, body: { id: f.id } };
    },
  },
});
