# Fourside Web

The website version of Fourside, a 4-a-side football management game (a keeper and three outfield players per club). It is the public home of the game that started as a WhatsApp bot.

## Folder layout

```
volta-web/
├── apps/
│   ├── web/            Website people visit (front page, sign in, club screens)
│   │   ├── public/     Static files served as they are (index.html is the front page)
│   │   └── src/        Website code, added as screens are built
│   └── server/         Backend (see docs/BACKEND.md)
│       ├── src/        index.js starts it; app.js builds it; http, live, jobs, bots; routes/ per area
│       └── test/
├── packages/
│   ├── db/             Local JSON database (accounts, sessions, clubs, coins, inbox, reports, moderation, economy)
│   ├── game-core/      Game rules and data: plans, perks, prices, rewards, squads, styles, daily streak, spin
│   └── match-sim/      Match engine (built from design/source/match; runs headless for the server)
├── design/             Page designs: source/ (edit), prototype/ (built), legacy/ (old). See design/README.md
├── docs/               FEATURES, PLANS-AND-PRICES, PLAY-RULES, ROADMAP (docs/postgres-later: the bigger database for later)
└── data/               Created on first start: the saved game data (never commit it)
```

## Run it locally

Needs Node.js 20 or newer. Nothing else to install.

```
npm install
npm start
```

Then open http://localhost:1984, press Sign up, make a club, and you're signed in.
(To use another port: `PORT=5050 npm start`, or on Windows `set PORT=5050 && npm start`.)
Saved data goes in `data/`. Backups are made automatically (on start and every 6 hours, in `data/backups/`). To make one by hand, stop the server and run `npm run backup`.

`npm test` checks that the built design files, the match engine and the game data all match `design/source`, then runs the tests of the database, the game rules, the match engine and the server.

To get the owner area, put your email in `.env` as `OWNER_EMAIL=` before you sign up (or restart the server after). After editing the design, run `npm run build:design`.

## Status

- Front page: done (design approved).
- Sign up and Log in pages (/signup, /login) on a faded moving pitch background: working, saved in the local JSON database (`packages/db`).
- Game menu (/game): where log in and sign up land. Real data (club, today's league match, league place, squad, market), fits phone and PC. Each tile opens a full page in the same tab (`#/play`, `#/club/squad`, `#/market/buy` ...): `apps/web/public/fs.js` is the router and toolkit, the pages are in `apps/web/public/pages/`. Signed-in visitors to / go straight there.
- Game pages: all connected to the server. Play (league, quick matches, tutorial, Study opponent, the live match with tactics, half-time talks and subs), My Club (squad, tactics, daily, academy, stadium, identity, finances, player card), Transfers (buy, sell, packs, shop, offers, watchlist), Competitions (league, cup, tournaments, awards, honours), News, Lounge, Leaderboard, manager profiles, Friends and challenges, Groups, Plans, Settings. The original design prototype stays in `design/source`.
- Security: strict Content-Security-Policy (no inline scripts), one-time keys on spending, rate limits per route plus a ceiling per person, HttpOnly SameSite cookies, connection timeouts, a new password signs out other devices.
- Match engine: `packages/match-sim`, run by the server and drawn live in the page.
- Game core: plans, prices, rewards, squads, styles, daily streak and spin in `packages/game-core`, with tests. Training, leagues, market etc. still to move from the bot.
- Backend group 7 (Community): done. News, polls, live events, Lounge chat with the chat bot, groups with bank, battles, Group League, Group Cup and Derby Day, leaderboards, profiles, gifts, invite codes.
- Backend group 2 (My Club): done. Squad, tactics, training, academy, contracts, stadium, identity, daily, missions, shop, finances, music.
- Backend group 1 (Core): done. Live channel, inbox, coin ledger with one-time keys, timed jobs, moderation bots, report and feedback, economy meter, owner API. See `docs/BACKEND.md`.
- Backend group 8 (Money and launch): done. Paystack checkout with signed webhooks, prices by currency, plans by the month or year, redeem codes, password reset, retiring a club, Terms and Privacy drafts. Going live: `docs/LAUNCH.md`.
- Last touches: 1,000 players with PlayStyles, owner page with analytics and money in circulation, market balance bot, first-time tour, 10 AI managers, sharing (squad, score, goal clips at /s/<id> with a Join button), Terms and Privacy.
- Payments: built, off until PAYSTACK_SECRET_KEY is set (steps: `docs/PAYSTACK.md`). Linking WhatsApp bot players to web accounts: dropped (Dogara, 2026-12-15). See `docs/ROADMAP.md`.

## Start an empty game

`npm run reset` (stop the server first) empties the game: no managers, clubs, news, chat or payments, so nothing shows it was used before. The old data is moved to `data-old/` (add `-- --delete` to delete it instead). At the next `npm start` the 1,000 players go into the market pool and the 10 AI managers join and start playing (`AI_MANAGERS` in `.env`; 0 turns them off). The owner page has an AI managers tab to watch them and switch them off.

## Put it on GitHub

Everything private is already blocked by `.gitignore` (`.env`, the `data/` folder, sessions, logs). Empty folders the game needs are kept with `.gitkeep`. From this folder:

```
git add -A
git commit -m "Fourside web"
git remote add origin https://github.com/YOUR-NAME/volta-web.git
git push -u origin main
```

Make the GitHub repository **private** first (github.com → New repository → Private, and don't add a README there). If `git remote add` says origin exists, use `git remote set-url origin ...` instead.

## Keep secrets out

Never commit `.env` files, the `data/` folder, WhatsApp session folders or message logs. `.gitignore` blocks them. Use `.env.example` as the template.
