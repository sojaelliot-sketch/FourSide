#!/usr/bin/env node
// Fresh start: empties the game so nothing shows it was used before (no managers, clubs, news,
// chat, matches, payments, owner logins). The next `npm start` builds a brand-new game:
// the 1,000 players go back into the free-agent pool and the AI managers sign up and start playing.
//
//   npm run reset            asks first, then moves the old data to data-old/<time>/ (nothing is lost)
//   npm run reset -- --yes   same, without asking
//   npm run reset -- --delete --yes   deletes the old data for good instead of keeping a copy
//
// Stop the server before you run it.
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');

const root = path.resolve(__dirname, '../../..');
const dir = path.resolve(process.env.DATA_DIR || path.join(root, 'data'));
const args = new Set(process.argv.slice(2));
const del = args.has('--delete');

function pidAlive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }

async function main() {
  if (!fs.existsSync(dir) || !fs.readdirSync(dir).some((f) => f !== '.gitkeep')) {
    console.log(`Nothing to reset: ${dir} is already empty. Run npm start for a fresh game.`);
    return;
  }
  try {
    const holder = JSON.parse(fs.readFileSync(path.join(dir, '.lock'), 'utf8'));
    if (holder.pid && pidAlive(holder.pid)) { console.error(`The server is still running (process ${holder.pid}). Stop it first, then run this again.`); process.exit(1); }
  } catch { /* no lock: the server is stopped */ }

  if (!args.has('--yes')) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await new Promise((r) => rl.question(`This empties the game: every manager, club, match, news post, chat and payment record goes.\n${del ? 'The old data will be DELETED for good.' : 'A copy is kept in data-old/.'} Type RESET to go on: `, r));
    rl.close();
    if (answer.trim() !== 'RESET') { console.log('Stopped. Nothing changed.'); return; }
  }

  if (del) {
    for (const f of fs.readdirSync(dir)) if (f !== '.gitkeep') fs.rmSync(path.join(dir, f), { recursive: true, force: true });
    console.log(`Deleted everything in ${dir}.`);
  } else {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const to = path.join(path.dirname(dir), 'data-old', stamp);
    fs.mkdirSync(to, { recursive: true });
    for (const f of fs.readdirSync(dir)) if (f !== '.gitkeep') fs.renameSync(path.join(dir, f), path.join(to, f));
    console.log(`Moved the old game to ${to}.`);
  }
  console.log('Done. Run npm start: the game starts empty, the players go into the market pool and the AI managers start playing.');
  console.log('Sign up again with your OWNER_EMAIL address to get the owner page back.');
}
main().catch((e) => { console.error(e); process.exit(1); });
