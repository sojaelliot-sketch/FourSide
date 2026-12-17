// Sign up, log in, log out, and "who am I".
const { GameError } = require('@volta/db');
const { moderation } = require('@volta/game-core');
const { cookieHeader } = require('../http');

// a.b***@gmail.com: enough for the owner to recognise, not the whole address
const maskEmail = (e) => { const [u, d] = String(e || '').split('@'); return d ? u.slice(0, 3) + '***@' + d : '(no email)'; };

module.exports = ({ db, limiter, cfg, community, mailer, log, security }) => {
  async function startSession(req, res, accountId) {
    const { token, maxAgeSeconds } = await db.sessions.createSession(accountId, { userAgent: req.headers['user-agent'] });
    res.setHeader('Set-Cookie', cookieHeader(cfg.cookieName, token, maxAgeSeconds, cfg.cookieSecure));
  }

  const view = (account) => {
    const club = db.clubs.getClubForAccount(account.id);
    return {
      account: {
        id: account.id, email: account.email, createdAt: account.createdAt, role: account.role || 'player', tourDone: !!account.tourDoneAt,
        mutedUntil: db.moderation.isMuted(account) ? account.mutedUntil : null,
      },
      club: club ? db.clubs.ownerView(club) : null,
      unread: db.notifications.unreadCount(account.id),
    };
  };

  return {
    'POST /api/signup': {
      auth: false,
      async handler({ req, res, body, ip }) {
        // 20 sign-ups per address in 15 minutes.
        const key = `signup:${ip}`;
        if (limiter.over(key, 20, 15 * 60_000)) { if (security) security.note('signup_burst', { ip }); }
        if (limiter.over(key, 20, 15 * 60_000)) throw new GameError('slow_down', 'Too many sign-ups from here. Wait a few minutes and try again.', 429);
        limiter.record(key);
        const problem = body.clubName && moderation.nameProblem(body.clubName);
        if (problem) throw new GameError('bad_club_name', problem);
        if (body.ref && String(body.ref).trim()) {   // a typed referral code must exist before the club is made
          const code = String(body.ref).trim().toUpperCase().slice(0, 16);
          if (!db.store.findOne('clubs', (c) => c.refCode === code)) throw new GameError('bad_ref', 'That referral code doesn\'t exist. Check it with your friend, or leave it empty.');
        }
        let { account } = await db.accounts.signUp({ email: body.email, password: body.password, clubName: body.clubName, ip });
        if (security && ip && security.sameNetworkCount(ip) >= 3) security.note('many_accounts', { ip, accountId: account.id, detail: security.sameNetworkCount(ip) + ' clubs from this network' });
        if (security) security.signedIn(account, ip, req.headers['user-agent']).catch(() => {});
        if (cfg.ownerEmail && account.email === String(cfg.ownerEmail).trim().toLowerCase()) account = await db.accounts.setRoleByEmail(account.email, 'owner');
        if (body.ref && community) { try { await community.attachInvite(account.clubId, body.ref); } catch (e) { log.error('[invite]', e.message); } }
        if (body.share && /^[A-Za-z0-9_-]{6,40}$/.test(String(body.share))) {   // joined from a shared squad, score or goal
          await db.store.transaction((tx) => { const s = tx.get('shares', String(body.share)); if (s) tx.update('shares', s.id, { joins: (s.joins || 0) + 1 }); }).catch(() => {});
        }
        await db.notifications.add(account.id, { kind: 'system', title: 'Welcome to Fourside', body: 'Your club is ready with 300 MW. Pick your lineup and play your first match.' });
        await startSession(req, res, account.id);
        return { $status: 201, body: view(account) };
      },
    },

    'POST /api/login': {
      auth: false,
      async handler({ req, res, body, ip }) {
        // Only failed tries count: 10 per email and 30 per address in 15 minutes
        // (kept higher per address because many players share one mobile network address).
        const email = String(body.email || '').trim().toLowerCase();
        const ipKey = `login:${ip}`;
        const emailKey = `email:${email}`;
        if (limiter.over(ipKey, 30, 15 * 60_000) || limiter.over(emailKey, 10, 15 * 60_000)) { if (security) security.note('login_locked', { ip, detail: maskEmail(email) }); }
        if (limiter.over(ipKey, 30, 15 * 60_000) || limiter.over(emailKey, 10, 15 * 60_000)) throw new GameError('slow_down', 'Too many wrong tries. Wait 15 minutes and try again.', 429);
        let account;
        try { account = await db.accounts.logIn({ email, password: body.password }); } catch (e) { if (security && e.code === 'account_locked') security.note('suspended_try', { ip, detail: maskEmail(email) }); throw e; }
        if (!account) { limiter.record(ipKey); limiter.record(emailKey); if (security) { const a = db.store.findOne('accounts', (x) => x.email === email); security.note('login_fail', { ip, accountId: a ? a.id : null, detail: maskEmail(email) }); } throw new GameError('wrong_login', 'That email and password don\'t match.', 401); }
        await startSession(req, res, account.id);
        if (security) await security.signedIn(account, ip, req.headers['user-agent']).catch(() => {});
        return view(account);
      },
    },

    'POST /api/logout': {
      auth: false,
      async handler({ req, res }) {
        const { readCookie } = require('../http');
        await db.sessions.signOut(readCookie(req, cfg.cookieName));
        res.setHeader('Set-Cookie', cookieHeader(cfg.cookieName, '', 0, cfg.cookieSecure));
        return { ok: true };
      },
    },

    'GET /api/me': { handler: ({ account }) => view(account) },
    // The first-time tour: finished or skipped, so it doesn't start again (on any device). done:false shows it again.
    'POST /api/me/tour': { handler: async ({ account, body }) => {
      await db.store.transaction((tx) => tx.update('accounts', account.id, { tourDoneAt: body && body.done === false ? null : new Date().toISOString() }));
      return { tourDone: !(body && body.done === false) };
    } },

    // "Forgot password": always the same answer, so nobody can test which emails have accounts.
    'POST /api/password/forgot': {
      auth: false,
      limit: { key: 'forgot', max: 5, windowMs: 15 * 60_000, message: 'Too many tries. Wait 15 minutes.' },
      async handler({ body, req }) {
        const r = await db.accounts.requestReset(body.email);
        if (r && mailer) {
          const base = cfg.publicUrl || `https://${req.headers.host}`;
          await mailer.send({ to: r.email, subject: 'Reset your Fourside password', text: `Someone asked to reset the password for your Fourside club.\n\nSet a new one here (the link works for one hour):\n${base}/reset?token=${r.token}\n\nIf it wasn't you, ignore this email. Your password stays the same.` }).catch((e) => log.error('[mail]', e.message));
        }
        return { ok: true, message: 'If that email has a Fourside account, a reset link is on its way. Check your inbox (and spam).' };
      },
    },
    'POST /api/password/reset': {
      auth: false,
      limit: { key: 'reset', max: 10, windowMs: 15 * 60_000 },
      handler: async ({ body }) => { await db.accounts.resetPassword(body.token, body.password); return { ok: true, message: 'Password changed. Log in with your new password.' }; },
    },
    'POST /api/password/change': {
      limit: { key: 'pw-change', max: 10, windowMs: 15 * 60_000 },
      handler: async ({ account, body, req, res }) => {
        await db.accounts.changePassword(account.id, body.oldPassword, body.newPassword);
        // a new password signs out every other device; this one gets a fresh session
        await db.sessions.signOutEverywhere(account.id);
        await startSession(req, res, account.id);
        return { ok: true };
      },
    },

    'GET /api/coins/history': {
      handler({ account }) {
        const club = db.clubs.getClubForAccount(account.id);
        return { coins: club ? club.coins : 0, history: club ? db.coins.history(club.id, 50).map((r) => ({ delta: r.delta, balanceAfter: r.balanceAfter, reason: r.reason, at: r.createdAt })) : [] };
      },
    },
  };
};
