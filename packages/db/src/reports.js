'use strict';
// The Report button and the Feedback button.
const { newId } = require('./ids');
const { GameError } = require('./errors');

const REASONS = ['abuse', 'cheating', 'spam', 'offensive_name', 'other'];
const TARGETS = ['club', 'account', 'post', 'reply', 'message', 'group', 'badge'];

module.exports = (store) => {
  /** Who owns a reported thing, and a copy of it as it is now (only for things the server holds). */
  function resolveTarget(tx, targetType, targetId) {
    if (targetType === 'club') {
      const c = tx.get('clubs', targetId);
      if (!c) return null;
      return { targetAccountId: c.accountId, snapshot: { name: c.name, badge: c.badge || null } };
    }
    if (targetType === 'account') {
      const a = tx.get('accounts', targetId);
      if (!a) return null;
      return { targetAccountId: a.id, snapshot: { clubId: a.clubId } };
    }
    // Posts, replies, chat messages and groups: the server's own copy is what gets judged.
    const col = { post: 'posts', reply: 'replies', message: 'chat', group: 'groups' }[targetType];
    if (col) {
      const d = tx.get(col, targetId);
      if (!d) return null;
      if (col === 'groups') {
        const owner = tx.get('clubs', d.ownerClubId);
        return { targetAccountId: owner ? owner.accountId : null, snapshot: { text: `${d.name} [${d.tag}] ${d.about || ''}`.trim(), name: d.name } };
      }
      return { targetAccountId: d.accountId, snapshot: { text: d.text } };
    }
    // Anything else is kept with whatever the page says it showed.
    return { targetAccountId: null, snapshot: null };
  }

  async function file(reporterId, { targetType, targetId, reason, note = null, shown = null }) {
    if (!TARGETS.includes(targetType)) throw new GameError('bad_target', 'You can\'t report that.');
    if (!REASONS.includes(reason)) throw new GameError('bad_reason', 'Pick a reason for the report.');
    targetId = String(targetId || '').slice(0, 80);
    if (!targetId) throw new GameError('bad_target', 'You can\'t report that.');
    note = note == null || note === '' ? null : String(note).trim().slice(0, 500);
    return store.transaction((tx) => {
      const t = resolveTarget(tx, targetType, targetId);
      if (!t) throw new GameError('not_found', 'That no longer exists.', 404);
      if (t.targetAccountId && t.targetAccountId === reporterId) throw new GameError('self_report', 'You can\'t report yourself.');
      const dupe = tx.findOne('reports', (r) => r.reporterId === reporterId && r.targetType === targetType && r.targetId === targetId && r.status === 'open');
      if (dupe) throw new GameError('already_reported', 'You\'ve already reported this. It\'s being looked at.', 409);
      return tx.insert('reports', newId(), {
        reporterId, targetType, targetId, targetAccountId: t.targetAccountId, reason, note,
        snapshot: t.snapshot || (shown ? { shown: String(shown).slice(0, 500) } : null),
        status: 'open', outcome: null, handledBy: null, handledAt: null,
      });
    });
  }

  async function sendFeedback(accountId, { kind, text, page = null }) {
    if (!['bug', 'idea', 'other'].includes(kind)) throw new GameError('bad_kind', 'Pick bug, idea or other.');
    text = String(text || '').trim();
    if (text.length < 5) throw new GameError('too_short', 'Tell us a little more (at least 5 characters).');
    if (text.length > 2000) throw new GameError('too_long', 'Keep it under 2,000 characters.');
    page = page == null ? null : String(page).slice(0, 120);
    return store.transaction((tx) => tx.insert('feedback', newId(), { accountId, kind, text, page, status: 'new' }));
  }

  return {
    REASONS, TARGETS, file, sendFeedback,
    get: (id) => store.get('reports', id),
    list: (test = () => true) => store.find('reports', test).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    /** Open reports from different people about the same thing. */
    othersOnTarget: (r) => store.find('reports', (x) => x.targetType === r.targetType && x.targetId === r.targetId && x.id !== r.id && (x.status === 'open' || x.status === 'actioned')),
    byReporter: (accountId) => store.find('reports', (r) => r.reporterId === accountId),
    feedbackList: (test = () => true) => store.find('feedback', test).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    setFeedbackStatus: (id, status) => store.transaction((tx) => {
      if (!tx.get('feedback', id)) throw new GameError('not_found', 'No such feedback.', 404);
      return tx.update('feedback', id, { status });
    }),
  };
};
