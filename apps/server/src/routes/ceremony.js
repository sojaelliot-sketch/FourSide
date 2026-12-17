// The Ballon d'Or night: the countdown and voting for everyone, live for the invited, the winners after.
module.exports = ({ ceremony }) => ({
  'GET /api/ceremony': { handler: ({ account }) => ceremony.view(account) },
  'POST /api/ceremony/vote': { limit: { key: 'cer-vote', max: 60, windowMs: 60_000 }, handler: ({ account, body }) => ceremony.vote(account, body || {}) },
  'POST /api/ceremony/chat': { limit: { key: 'cer-chat', max: 30, windowMs: 60_000 }, handler: ({ account, body }) => ceremony.chat(account, body || {}) },
});
