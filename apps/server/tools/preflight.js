// Fourside launch check. Run on the server before opening the doors: `npm run preflight`.
// Reads .env and the data folder, prints what is ready and what still needs doing. Changes nothing.
const fs = require('node:fs');
const path = require('node:path');
const { loadEnvFile } = require('../src/http');

const root = path.resolve(__dirname, '../../..');
const envFile = path.join(root, '.env');
const hasEnv = fs.existsSync(envFile);
if (hasEnv) loadEnvFile(envFile);
const E = process.env;

const rows = [];
const ok = (what) => rows.push(['ok', what]);
const todo = (what) => rows.push(['TODO', what]);
const note = (what) => rows.push(['note', what]);

if (hasEnv) ok('.env found'); else todo('.env is missing: copy .env.example to .env and fill it in (docs/LAUNCH.md section 4)');

const url = (E.PUBLIC_URL || '').trim();
if (!url) todo('PUBLIC_URL is empty: your https address, e.g. https://fourside.ng');
else if (!/^https:\/\/[^/\s]+$/.test(url)) todo(`PUBLIC_URL "${url}" must start with https:// and have no slash at the end`);
else ok('PUBLIC_URL ' + url);

const owner = (E.OWNER_EMAIL || '').trim();
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(owner)) todo('OWNER_EMAIL is empty or not an email: the account that gets the owner area');
else ok('OWNER_EMAIL is set');

if (E.COOKIE_SECURE === '1') ok('COOKIE_SECURE=1 (sign-in cookies only over https)');
else todo('COOKIE_SECURE should be 1 on the live https site');
if (E.TRUST_PROXY === '1') ok('TRUST_PROXY=1 (real visitor IPs behind nginx/Cloudflare)');
else todo('TRUST_PROXY should be 1 behind nginx and Cloudflare, or rate limits and suspicious-activity checks see one IP for everybody');

if (E.RESEND_API_KEY && E.MAIL_FROM) ok('Password reset emails set (Resend)');
else todo('RESEND_API_KEY and MAIL_FROM are empty: "Forgot password" emails will not be sent');

const ps = (E.PAYSTACK_SECRET_KEY || '').trim();
if (!ps) note('Payments are off (PAYSTACK_SECRET_KEY empty). The game works; buying MW, plans, XP and Studies answers "Payments aren\x27t switched on yet.".');
else if (/^sk_test_/.test(ps)) note('Paystack is in TEST mode (sk_test_). Switch to the live key before taking real money.');
else if (/^sk_live_/.test(ps)) ok('Paystack live key set');
else todo('PAYSTACK_SECRET_KEY does not look like a Paystack key (sk_test_… or sk_live_…)');

if (E.ROSTER === 'off') todo('ROSTER=off: the 1,000 players will not load. Leave ROSTER empty for the live game');
const ai = E.AI_MANAGERS == null || E.AI_MANAGERS === '' ? 10 : Number(E.AI_MANAGERS);
ok(`AI managers: ${ai}`);
if (E.AI_DEBUG) todo('AI_DEBUG is set: remove it on the live site');

const dataDir = E.DATA_DIR ? path.resolve(root, E.DATA_DIR) : path.join(root, 'data');
if (fs.existsSync(dataDir)) note(`Data folder ${dataDir} already exists. For an empty game: stop the server, then npm run reset`);
else ok('Fresh data folder (the game starts empty)');

const [major] = process.versions.node.split('.').map(Number);
if (major >= 20) ok('Node.js ' + process.versions.node); else todo('Node.js 20 or newer is needed (you have ' + process.versions.node + ')');

try { require.resolve('ws', { paths: [root] }); ok('Packages installed'); } catch { todo('Run npm install --omit=dev'); }

const w = Math.max(...rows.map((r) => r[0].length));
for (const [k, v] of rows) console.log(k.padEnd(w) + '  ' + v);
const left = rows.filter((r) => r[0] === 'TODO').length;
console.log(left ? `\n${left} thing${left > 1 ? 's' : ''} to do before launch.` : '\nReady to launch.');
process.exitCode = left ? 1 : 0;
