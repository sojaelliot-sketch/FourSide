// The inbox (bell icon).
const { GameError } = require('@volta/db');

module.exports = ({ db }) => ({
  'GET /api/inbox': {
    handler: ({ account }) => ({
      unread: db.notifications.unreadCount(account.id),
      items: db.notifications.list(account.id).map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, link: n.link || null, read: !!n.readAt, createdAt: n.createdAt })),
    }),
  },
  'POST /api/inbox/read': {
    async handler({ account, body }) {
      const ids = body.all === true ? 'all' : Array.isArray(body.ids) ? body.ids.filter((x) => typeof x === 'string').slice(0, 100) : null;
      if (!ids) throw new GameError('bad_ids', 'Say which notifications to mark as read.');
      const marked = await db.notifications.markRead(account.id, ids);
      return { marked, unread: db.notifications.unreadCount(account.id) };
    },
  },
});
