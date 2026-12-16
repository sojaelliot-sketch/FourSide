// Sharing: make a link for a squad, a score or a goal; list a match's goals that can be shared.
'use strict';
module.exports = ({ share }) => ({
  'POST /api/share': { limit: { key: 'share', max: 20, windowMs: 60_000 }, handler: ({ account, body, req }) => share.create(account, body || {}, req) },
  'GET /api/share/goals': { handler: ({ account, url }) => share.goalsFor(account, url.searchParams.get('id')) },
});
