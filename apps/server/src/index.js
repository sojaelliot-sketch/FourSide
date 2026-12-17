// Fourside web server. Start with `npm start` from the project folder.
// Settings come from .env (see .env.example).
const path = require('node:path');
const { openDb } = require('@volta/db');
const { loadEnvFile } = require('./http');
const { createApp } = require('./app');

loadEnvFile(path.resolve(__dirname, '../../../.env'));

const db = openDb({ dir: process.env.DATA_DIR || path.resolve(__dirname, '../../../data') });
const app = createApp({
  db,
  config: {
    publicDir: path.resolve(__dirname, '../../web/public'),
    aiManagers: process.env.AI_MANAGERS == null || process.env.AI_MANAGERS === '' ? 10 : Number(process.env.AI_MANAGERS) || 0,   // made-up managers that play like people (0 = none)
    roster: process.env.ROSTER !== 'off',             // load the 1,000 hand-made players into the free-agent pool
    cookieSecure: process.env.COOKIE_SECURE === '1',   // set to 1 once the site is on https
    trustProxy: process.env.TRUST_PROXY === '1',       // set to 1 behind Cloudflare or nginx
    liveShow: true,                                    // server-worked matches play out live over 10 minutes; bets settle after
    seedSongs: true,                                   // add the songs in public/music/songs.json
    ownerEmail: process.env.OWNER_EMAIL || null,       // this account gets the owner area
    publicUrl: process.env.PUBLIC_URL || null,         // e.g. https://volta.ng (links in emails, Paystack return page)
    paystackSecret: process.env.PAYSTACK_SECRET_KEY || null,   // payments stay off until this is set
    currencies: (process.env.PAYSTACK_CURRENCIES || 'NGN').split(',').map((c) => c.trim().toUpperCase()).filter(Boolean),
    resendKey: process.env.RESEND_API_KEY || null,     // password reset emails (logged to the console without it)
    mailFrom: process.env.MAIL_FROM || undefined,
  },
});

// Port 1984 by default (Dogara's choice). Works on Windows, Mac and Linux without admin.
const PORT = process.env.PORT ? Number(process.env.PORT) : 1984;
app.start(PORT)
  .then((port) => console.log(`Fourside web on http://localhost:${port}  (data in ${db.store.dir})`))
  .catch(async (e) => {
    if (e.code === 'EACCES') console.error(`Port ${PORT} needs admin on this computer. Run it as admin, or start with another port, e.g. PORT=5050 npm start (Windows: set PORT=5050 && npm start).`);
    else if (e.code === 'EADDRINUSE') console.error(`Port ${PORT} is already in use. Close the other program, or start with another port, e.g. PORT=5050 npm start.`);
    else console.error(e);
    await db.close();
    process.exit(1);
  });

// Finish pending saves before stopping (Ctrl+C or a server restart).
async function shutdown() {
  await app.stop();
  await db.close();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
