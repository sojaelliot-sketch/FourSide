// Small helpers for requests and replies (no framework needed).
const fs = require('node:fs');

const MAX_BODY = 10 * 1024;

function send(res, status, obj) {
  if (res.headersSent) return;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

function readJson(req, max = MAX_BODY) {
  return new Promise((resolve, reject) => {
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) {
      return reject(Object.assign(new Error('Send the form as JSON.'), { status: 400 }));
    }
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      // answer "too big" first, then the connection closes (destroying it straight away left the caller with no answer)
      if (size > max) { reject(Object.assign(new Error('That request is too big.'), { status: 413 })); req.removeAllListeners('data'); req.pause(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        req.rawBody = Buffer.concat(chunks);   // kept for signed webhooks (Paystack)
        const v = JSON.parse(req.rawBody.toString('utf8') || '{}');
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error();
        resolve(v);
      } catch { reject(Object.assign(new Error('That request could not be read.'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function readCookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return null; }
    }
  }
  return null;
}

function cookieHeader(name, value, maxAge, secure) {
  const bits = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (secure) bits.push('Secure');
  return bits.join('; ');
}

/** Only accept changes sent by our own pages (blocks other sites acting for a signed-in player). */
function sameOrigin(req) {
  // Browsers say where a request comes from; a page on another site is refused even before the Origin check.
  if (req.headers['sec-fetch-site'] === 'cross-site') return false;
  const origin = req.headers.origin;
  if (!origin) return true;   // same-origin form posts and non-browser tools
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

function clientIp(req, trustProxy) {
  // Behind Cloudflare or nginx, the real address is in a header (only trust it when told to).
  if (trustProxy) {
    const fwd = req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (fwd) return fwd;
  }
  return req.socket.remoteAddress || 'unknown';
}

/** Visitor's country from Cloudflare (two letters), used later for local prices. */
const clientCountry = (req) => { const c = String(req.headers['cf-ipcountry'] || '').toUpperCase(); return /^[A-Z]{2}$/.test(c) && c !== 'XX' ? c : null; };

// Tiny .env reader so no extra package is needed. Values already set in the environment win.
function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

/**
 * Sliding-window limits kept in memory: limiter.hit('chat:abc', 20, 60_000) -> true if allowed.
 * Only counts what you record, so "failed tries only" limits work too.
 */
function makeLimiter() {
  const hits = new Map();
  const recent = (key, windowMs) => { const now = Date.now(); const l = (hits.get(key) || []).filter((t) => now - t < windowMs); hits.set(key, l); return l; };
  const timer = setInterval(() => { const now = Date.now(); for (const [k, l] of hits) if (!l.length || now - l[l.length - 1] > 3600_000) hits.delete(k); }, 600_000);
  timer.unref();
  return {
    over: (key, max, windowMs) => recent(key, windowMs).length >= max,
    record: (key) => { const l = hits.get(key) || []; l.push(Date.now()); hits.set(key, l); },
    hit(key, max, windowMs) { if (this.over(key, max, windowMs)) return false; this.record(key); return true; },
    stop: () => clearInterval(timer),
  };
}

module.exports = { send, readJson, readCookie, cookieHeader, sameOrigin, clientIp, clientCountry, loadEnvFile, makeLimiter, MAX_BODY };
