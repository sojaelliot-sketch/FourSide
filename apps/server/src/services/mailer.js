// Sending email (password reset links). Uses Resend's HTTP API when RESEND_API_KEY is set
// (any provider with an HTTP API can be swapped in here). Without a key, nothing is sent and the
// email is written to the server log, which is enough on a laptop.
function createMailer({ apiKey = null, from = 'Fourside <no-reply@volta.example>', fetchImpl = globalThis.fetch, log = console } = {}) {
  const sent = [];   // the last few, for tests and the owner's check
  async function send({ to, subject, text }) {
    sent.push({ to, subject, text, at: new Date().toISOString() });
    if (sent.length > 20) sent.shift();
    if (!apiKey) { log.log(`[mail] (no RESEND_API_KEY, not sent) to ${to}: ${subject}\n${text}`); return { sent: false }; }
    const r = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, text }),
    });
    if (!r.ok) { log.error('[mail] send failed', r.status); return { sent: false }; }
    return { sent: true };
  }
  return { send, sent, configured: !!apiKey };
}
module.exports = { createMailer };
