# Backend

One Node.js server (`apps/server`) runs the whole game. The page only asks; the server decides.

## How it's put together

| File | What it does |
|---|---|
| `src/index.js` | Starts the server with settings from `.env` |
| `src/app.js` | Builds everything: API routes, live channel, timed jobs, moderation bots, static files (gzip) |
| `src/http.js` | Small helpers: JSON bodies, cookies, same-site check, visitor address and country, rate limiter |
| `src/live.js` | The live channel (WebSocket at `/live`) |
| `src/jobs.js` | Timed jobs on Lagos time, with catch-up after downtime |
| `src/bots.js` | The moderation bots and the economy meter job |
| `src/routes/*.js` | One file per area: auth, inbox, reports, owner |

Game rules live in `packages/game-core` (pure functions, no saving). Saving lives in `packages/db`.

## Group 1: Core (done)

**Live channel.** Each signed-in page keeps one WebSocket open. The server pushes coin balance changes and new inbox items the moment they're saved (it listens to every saved change through `store.onCommit`), so no page needs refreshing. Every event to a player is numbered; a page that reconnects says the last number it saw and gets what it missed, or is told to reload if it was away too long. Pages from other sites and signed-out pages are refused. A suspended player's connections are closed. The page side is `apps/web/public/live.js`.

**Coin ledger and one-time keys.** Coins only move through the ledger (`db.coins`). `db.idempotency.once(accountId, key, fn)` runs a buy or bet once per key, in the same all-or-nothing save, so a double tap or retry can't charge twice. Pages send the key in an `Idempotency-Key` header (used from group 2, when buying starts).

**Game rules from the bot.** `game-core/src/rules/bot.js` holds the bot's numbers (economy, packs, rarity, training, MMR, stadium, market, squads, tournaments, penalties). Gambling games are left out.

**Plan checks.** `game-core` `plans.canUse` / `plans.limit` (already there) are what every gated route calls from group 2 on.

**Timed jobs.** Each job's last run is saved. Daily jobs run once per Lagos day; if the server was off at the time, they run once when it's back.

| Job | When | What |
|---|---|---|
| timekeeper | every 5 min | lift mutes and suspensions whose time is up |
| coin-watch | hourly | flag clubs that earned 20,000+ MW in 24 h (not counting bought MW) |
| alt-watch | hourly | flag more than 3 new clubs from one address in 24 h |
| economy-meter | 00:05 | record yesterday's MW made, spent, totals and inflation status |
| housekeeping | 03:00 | clear expired sessions, one-time keys and old read notifications |

**Inbox.** `GET /api/inbox`, `POST /api/inbox/read`. Pushed live.

**Report and feedback.** `POST /api/reports` (club, account, post, reply, message, group, badge; reasons abuse, cheating, spam, offensive name, other), `POST /api/feedback` (bug, idea, other). The page side is `apps/web/public/widgets.js`: `VoltaUI.report({...})` and `VoltaUI.feedback()`, plus the top bar with MW and Inbox.

**Moderation bots (no human moderators).** Rules in `game-core/src/rules/moderation.js`:
- Text filter: swearing (incl. common Nigerian insults), hate, sexual content, threats, scams and real-money trading, phone numbers, spam and links. Leetspeak and spacing tricks are undone first.
- Name check: no swearing, nothing that looks like Fourside staff. Used at sign-up.
- Referee: decides each report straight away. Warn, then mute, then suspend as warnings grow; severe words suspend at once. Cheating goes to the owner with a flag. It only judges words the server itself holds; text a page claims it showed never punishes anyone. A bad club name is reset to "Club XXXX" with a free rename.
- Coin, alt and match watch: raise flags for the owner (match watch is ready for group 3).
- The owner account can't be actioned by a bot. Every bot action is in the moderation log, and the owner can overrule any of it.

**Economy meter.** `game-core/src/rules/economyMeter.js`. Watches MW per active club week over week against a target of about 2% growth a week, and suggests lever moves (luxury prices 80–150%, market tax 3–10%, rewards 85–115%). Watching only: nothing is changed by itself until group 8.

**Owner API** (only the `OWNER_EMAIL` account; everyone else gets "Not found"): `/api/owner/overview`, `reports` + `reports/decide`, `flags` + `flags/status`, `feedback` + `feedback/status`, `modlog`, `economy`, `jobs` + `jobs/run`, `announce`. The analytics page with charts is built in the last touches and reads from these.

**Health.** `GET /api/health`.

## Group 2: My Club (done)

Rules: `game-core/src/rules/players.js` (made-up players from 24 countries, OVR, value, ceiling, XP and levels, condition, form, morale; the bot's formulas), `club.js` (lineups, game plans, training, academy, contracts, team talks, stadium, kits, badge, missions, shop items), `music.js`. Names: `game-core/src/data/names.json`. Actions: `apps/server/src/services/club.js`, routes in `routes/club.js`.

- **First visit:** a keeper and five outfield players (Common, as in the bot), the best four in the lineup, a captain, plans A and B, a ground named after the club.
- **Squad and tactics:** save lineups (keeper in goal, no keepers outfield, injured or suspended players can't start, bench of 4), plans A/B/C (C needs Club, one free try), switch and rename squads (extra squads need Club and a slot from the shop).
- **Training:** the bot's smart pick and costs, 3 to 6 sessions a day by plan, tires the player, bigger grounds train better, double XP boost.
- **Medical:** surgery (3 a day), insurance (24 h or a season).
- **Academy:** scout (200 MW), 2 slots plus one per level, daily growth by potential, wonderkids from level 3, promote at 16, upgrade costs 1,500 / 4,000 / 9,000 / 18,000.
- **Contracts and morale:** renew (1 to 3 seasons, fee from wage), team talks (praise, calm, demand, promise; one a day per player), release (keeps a keeper and three outfield).
- **Stadium:** 5 tiers, decorations (flares and drums need ultras), pitch patterns, ground name (300), seat colour, ultras setup; weekly upkeep, bonuses pause if unpaid after 2 days.
- **Identity:** kits (full designer: Club, one free try), badge (first free, then 200; full designer: Club, one free try), club name (first free, then 1,500; name check).
- **Daily:** reward and streak (bot formula + plan bonus, day 7 Starter pack, streak savers), the wheel (1 to 4 spins by plan, plus bought spins), 3 missions a day (same for the whole day, reroll for 100, bonus for clearing all).
- **Shop:** all 24 items, formations, approaches, play styles, balls and celebrations (Legendary ones come with Legend), plan discount 5% / 10%, one-time keys on every buy.
- **Finances:** week and month in and out by reason, daily net for 30 days, wages, upkeep, squad value.
- **Music:** song list, music on/off and volume, play counts per song per month; the owner adds songs with the artist's permission noted (`/api/owner/songs`). Page: `apps/web/public/music.js` (the "Now playing" bubble). Audio files go in `apps/web/public/music/`; `test-silence.mp3` is a silent test track.
- **Jobs:** recovery every 30 min, academy growth 00:10, ground upkeep 00:20, monthly plan MW 00:30.

## Group 3: Matches (done)

The server plays every match, with the same engine the page draws (`packages/match-sim`). A match is fully described by its config, a seed and the manager's inputs (`packages/match-sim/src/runner.js` swaps `Math.random` for a seeded dice while the engine runs). So a replay is those three things played again, and a match cut off by a restart is finished from what was saved. Rules: `game-core/src/rules/match.js`. Service: `apps/server/src/services/match.js`, routes in `routes/match.js`.

- **Start** (`POST /api/match/start`): quick match (Easy / Medium / Hard, opponent around your team rating), today's division match (once a day, a made-up AI club until real fixtures come in group 6), tutorial (free, +300 MW once). 10 MW entry. One match at a time. An injured or banned starter is covered by the best fit available for that match, as the bot does (the reply lists the swaps); if nobody fit is left, the match doesn't start and nothing is charged.
- **Live:** about 10 small frames a second over the live channel (`match.frame`: positions, ball, score, clock, commentary lines), `match.halftime`, `match.end`. Opening the match again (`GET /api/match/live?id=`) gives the names, the current frame and the full commentary so far.
- **Changes** (`POST /api/match/control`): approach, the 6 sliders, team talk and subs at half-time (15 s, or Resume), 3 subs, speed 1x/2x/4x and Skip (offline only). There is no shooting control: each player shoots his own way (Dogara's rule). Every change is saved with the step it happened at.
- **Cards:** the engine's referee (yellows, second yellow, straight reds). A red = banned for the next match; 5 yellows over time = a one-match ban (bot rules). A banned player who sits a match out has served it.
- **After the whistle:** coins (win 80, draw 40, loss 20, man of the match +50; bigger grounds add their coin bonus; AI matches pay in full for the first 20 a day, then 40%, then 10% after 40, as the bot does; division matches always in full), manager rating (+25 / +5 / -15, scaled by difficulty) and rank, wins/draws/losses, goals, form, win streak. Players: tiredness (9 a watched match, less for keepers and fit players), form points, morale (bot morale.js, stars left out sulk), chemistry +2, goals, XP and levels, a small injury chance (insurance protects). Missions count matches, wins, goals and the division match. A note in the Inbox.
- **Lists and replays:** `GET /api/matches` (newest 20), `GET /api/matches/one?id=` (result, stats, the FULL commentary), `GET /api/matches/replay?id=` (config, seed, inputs: the page plays it again with the same engine). Each club keeps its last 30 matches and the last 10 replays, so the JSON files stay small.
- **Study opponent:** `GET /api/study/preview` is free (name, shape, approach, level, rough chances). `POST /api/study` is the full report: strengths, weaknesses, how to beat them, a suggested plan, and win % before and after from 10 matches played behind the scenes. Limits by plan 3 / 5 / 8 / unlimited a day; a scout report from the shop gives one more; the same opponent again on the same day is free. `POST /api/study/apply` puts the plan in a slot (150 MW, free on Legend); styles or approaches you don't own are left as yours.
- **Match watch bot:** results can't be faked (the server plays them); it still flags odd scores for the owner. Win trading between real clubs is checked when online play arrives (group 4).
- **Restarts:** on start-up, any match still marked live is finished from its saved inputs and paid out.

Not done yet: joining the design pages (Play, the match screen) to these endpoints; that comes with the page wiring.

## Group 4: Online play (done)

Rules: `game-core/src/rules/online.js` (Fourside IDs, lobby and reconnect times, stakes, the shootout kick). Service: `apps/server/src/services/online.js` (friends, challenges, shootouts, the win-trading watch); online matches run in `services/match.js`. Routes: `routes/online.js`.

- **Friends:** search by club name or Fourside ID (`#HAR-1412`), send a request (asking someone who already asked you accepts it), accept or decline, remove; the list shows who is online. Up to 200.
- **Challenges** (`POST /api/challenge`, mode `match` or `shootout`): only accepted friends who are online, one waiting challenge per club, 20 an hour. The other side gets a live pop-up and an Inbox note. The challenger waits in a 5-minute lobby; it closes with nothing taken if time runs out, either side declines or cancels, or someone's page is gone for 20 seconds.
- **Online matches:** on accept both pay the 10 MW entry and both pages count down 5 seconds. Each manager controls their own side (tactics, half-time talk and subs; the second half starts when both press Resume or after 15 s). No speed change, no skip, no AI manager for either side. Leaving counts as a loss (at least 3-0) and pays the leaver nothing; a manager whose page drops has 20 seconds to come back. Results, player effects, rating and missions ("play a friend") are saved for both clubs; replays work the same as single-player matches.
- **Stopping win trading:** the same two clubs are paid for their first 5 matches a day, then nothing until tomorrow. The match watch bot flags pairs who play 6+ times in a day with one side winning almost every time (for the owner to look at; it never punishes on its own).
- **Penalty shootouts:** stake 50, 100 or 250 MW each; the winner takes both (double the stake). Five kicks each then sudden death, the best shooters first. Each kick, the shooter picks one of 6 spots and the keeper picks where to dive, within 5 s; the server only says that a pick is in, never where, and reveals both at once. Running out of time = a rushed shot down the middle / the keeper stays put. The kick uses the same sums as the match screen (shooter's shooting, keeper's rating). Leaving or dropping for 20 s loses. A shootout cut off by a restart is called off and both stakes go back.
- **Watching:** `GET /api/live-matches` lists online matches on now; `POST /api/watch` gets the match and its frames (up to 200 watchers a match).

## Group 5: Market (done)

Rules: `game-core/src/rules/market.js` (price bounds, fees and tax, the house, packs, the agent, offers, auctions, the window). Services: `apps/server/src/services/roster.js` (making and moving players) and `services/market.js`. Routes: `routes/market.js`.

- **No duplicate players (Dogara's rule).** Every player is one record and exists once in the game: he belongs to one club, or to nobody (a free agent). `roster.moveTx` is the only way a player changes hands, and it moves that record; nothing copies a player. Names are unique (the database refuses a second player with the same name, and old saves are fixed on start with a middle initial); `rosterId` is unique too, for the hand-made roster later. A player in a deal carries a `lock` (listing, auction or agent) so he can't be in two deals at once. The roster bot runs hourly: no name twice, every player has one home, no lock left behind.
- **The free-agent pool.** Released, quick-sold and AI-bought players become free agents. The house, packs and the agent take from the pool first and only make a new player when nobody fitting is free. `roster.setMaking(false)` (or `allowNewPlayers: false`) stops making players: that's the switch for when the ~1,000-player roster arrives, and from then on the pool is all there is (a pack that can't be filled refunds the missing share).
- **Market** (`GET /api/market`): filters (position, rarity, max price, name), sorts (newest, cheapest, best OVR, best deals, ending soon). Name search also shows players other managers own, marked not for sale, to make an offer. Watchlist with an alert when a listing has under an hour left. The house keeps 24 listings up (36 on deadline day) at 1.05-1.35x value for 10-36 hours, rarity mix 30/36/24/10 (bot).
- **Selling:** list for 24 h at 0.35x-4x value, 10 MW fee, listing limit by plan (8/12/16/24) plus shop slots; 5% tax off every sale between managers. Quick-sell to the house for 35% of value at once. AI clubs buy listings priced at 65% of value or less once they've been up 2 hours (twice as keen on deadline day); the player goes back to the free agents. Every club keeps at least a keeper and three outfield players who aren't in a deal. A starter who leaves is replaced in every squad's lineup by the best fit.
- **First team limit:** 20 players (web rule), so nobody hoards the one-of-a-kind players.
- **Packs:** Starter 350 (4), Pro 800 (4), Elite 2,000 (5) with the bot's odds; free packs from the spin and streak open here too.
- **Agent's pick:** one free agent a day held for you (rarity 55/30/12/3, bot), sign at 85% of value or pass; the shop's agent tip gets a fresh one.
- **Offers** between managers: coins and/or up to 3 players a side, 48 hours to answer, accept, decline, cancel or counter (a counter closes the old offer and sends new terms back). Coins are capped like listings (no passing coins to another account). When a deal goes through, other open offers naming those players fail.
- **Auctions** (Pro and Legend; everyone else gets one free try, used by hosting or joining): pick 3/5/8/10 managers and 5/15/30 minutes; bidding starts once enough managers join (called off after 24 h). Bids are at least 50 MW more, coins are held and handed back when outbid, a bid in the last 30 s puts 30 s back. Winner gets the player; seller gets the bid less 5%.
- **Window and deadline day:** open all week; deadline Sunday 9 PM Lagos, shut until Monday 9 AM (listings stay up, no deals go through). `GET /api/market/deadline` has the clock, counts, rumours and deals done.
- **Market watch bot** (hourly): flags deals between managers at 3x value or more, and the same two clubs dealing 3+ times in a day (for the owner; it never punishes on its own).

## Group 6: Competitions (done)

Rules: `game-core/src/rules/competitions.js`. Service: `apps/server/src/services/competitions.js`. Routes: `routes/comps.js`. Hooks into the match service (the Play page's division match, `simulateTx`, results after a match) and the online service (live fixtures and shootouts between managers).

- **Seasons are weekly** (Lagos time): Monday to Sunday, one matchday a day, 7 matchdays. Season 4 is the week of 14 December 2026.
- **Divisions 1-4**, leagues of 8: everyone plays everyone once. Managers are grouped by division, and made-up AI clubs fill the empty places. A manager who arrives mid-week takes over an AI club's place, and its results so far stay. Only clubs active in the last 14 days are placed when a season starts. Top 2 go up, bottom 2 go down. Prizes 1st/2nd/3rd from the design (Division 1: 25,000 / 12,000 / 6,000 ... Division 4: 3,000 / 1,500 / 800). Golden Boot per league: 2,500 / 1,800 / 1,300 / 1,000 (Division 1's is from the design; I scaled the rest). Paid Monday just after midnight, with trophies and inbox notes.
- **Playing a fixture:**
  - Against an AI club: it's the Play page's division match, any time that day.
  - Against a real manager: both press Play (`POST /api/comps/ready`) within 3 minutes of each other while online, and it kicks off live. Either one can press Simulate now. Remind sends them an inbox note.
  - Missed games are simulated at the deadline (midnight), with the side that missed it 5% weaker.
  - AI-v-AI games are worked out at 6 PM.
- **Fourside Cup (weekly):**
  - Entry is 250 MW. The pool is 3,000 from Fourside plus every entry.
  - Entries close Thursday 6 PM, then the draw. Top seeds get byes when the field isn't a power of 2.
  - One round every 12 hours. A draw goes to penalties.
  - Prizes: half the pool to the winner, a quarter to the runner-up, an eighth to each semi-finalist. At least 4 entries, or it's called off and the entries are refunded.
- **Tournaments:**
  - Two daily ones (Quick Classic at 7 PM with matches, Spot-kick Showdown at 8 PM with shootouts). Up to 16 managers, joining opens 30 minutes before. Prizes 1,500 / 600 / 250 (bot).
  - Custom tournaments are Legend only, with one free try (4/8/16 managers, matches or shootouts, entry free to 500 MW). Players join with a code. The prize pool is the entries split 60/25/7.5/7.5, capped at 10,000.
  - In every round you have 3 minutes to kick off. If only one side pressed Play, they go through; if nobody did, it's worked out.
- **Predictions:** today's games in your league. 3 points for the right result and 2 more for the exact score. The week's top 3 win 1,000 / 600 / 300 MW.
- **Bets** (decided: earned MW only):
  - Match bets on league and cup games with home/draw/away odds from team ratings (8% margin). Combos of up to 5 picks are allowed.
  - Stakes are 20-5,000, with a daily limit you pick (1,000 / 2,500 / 5,000 / 10,000). Lowering the limit works at once; raising it works from tomorrow.
  - You can never bet on your own games. AI games close at 6 PM.
  - Not built: bets on who wins the season or cup.
- **Awards:**
  - Player of the Month comes from ratings, goals, wins and man of the match, plus manager votes from the 20th (not your own players). 2,000 MW to his club and a trophy.
  - Season leaders: Golden Boot, best attack, best defence.
- **Honours:** your trophy cabinet, past division champions and past cup winners.

## Group 7: Community (done)

Rules: `packages/game-core/src/rules/community.js`. Server: `services/community.js` (own 10 s clock, `communityTickMs`), routes `routes/community.js`.

- **News** (`/api/news`, `/api/news/hype|vote|reply|replies|delete`): posts up to 500 characters, 10 a day, optional poll (2 to 4 options). 5 hypes from other clubs put a post on the front page and pay its writer 50 MW once. The wire is written by the server from real events: transfers, Epic and Legendary pack pulls, gifts, trophies, group battles, quiz winners. "Today in Fourside" counts matches, goals, packs and MW won.
- **Live events** (9 AM to 10 PM Lagos, times fixed per day from a seed): Golden Hour (match rewards ×1.5 for an hour), Flash Sale (house players 20% off for 2 hours), Quiz at 9 PM (first right answer wins 300 MW), Mystery Drop (150 free rewards, 50 to 500 MW). Each start is pushed to everyone online.
- **Chat bot** (no human moderators): every post, reply and chat line is checked before it's saved. Mild swearing is starred out; worse is blocked and the writer gets the same warn, mute or suspend ladder as reports; severe goes to the owner. Also blocks links, shouting, floods (1.5 s gap, 12 a minute) and the same line three times. Muted players can't post or chat.
- **Reports** on posts, replies, chat messages and groups are judged on the server's own copy (never on what a page says it showed), and the referee bot hides what breaks the rules.
- **Lounge** (`/api/lounge/rooms|chat`): rooms General, Transfer talk, Matchday, Banter, plus a private room for each group. Last 200 messages a room. New lines are pushed live (`t: 'chat'`).
- **Managers and profiles** (`/api/managers`, `/api/profile`): online / in a match / offline, rank, rating, division, group tag; profile card with history, squad, trophies, head-to-head and friend status.
- **Leaderboard** (`/api/leaderboard?kind=managers|players&by=`): managers by rating, wins, goals, money; players by OVR, goals, MOTM, value. Top 50 plus your place.
- **Groups** (`/api/groups*`): 6,000 MW to start (Pro and Legend 3,000; Legend's first free), up to 10 members, open or invite-only (requests go to the owner), one group per club (Legend 3). Bank: members put in earned MW only (5,000 a day); the owner shares out equally to members who've been in 3+ days. Ownership can be handed over; the last one out closes the group and takes the bank.
- **Battles**: the owner challenges another group (3, 4 or 5 a side, 500 to 5,000 MW from each bank). Members are paired best against best; each pair gets a normal competition fixture (`comp: 'battle'`), played live (both press Play) or simulated after 24 hours. Most wins takes the pot; a draw gives stakes back.
- **Group League** (weekly): every win by a member of an entered group scores a point (wins against AI sides: at most 3 a member a day). Top 3 get 20,000 / 10,000 / 5,000 MW in the bank on Monday, if 4+ groups entered.
- **Group Cup** (monthly): enter during the month before; drawn on the 1st at 10 AM; 4 v 4 knockout battles, one round a day; winner 30,000 MW and a trophy for every member.
- **Derby Day** (Saturdays 10 AM): each group with 3+ members plays its rival (the group it has met most, else the nearest level); winner 5,000 MW.
- **Gifts** (`/api/gifts*`): send coins or a player to a friend. Both clubs 7+ days old, friends 3+ days. Coins: 50 to 2,000 a day sent, 3,000 received, 5% fee (burnt), earned MW only. Players: 2 a day, window open, the one record moves (`sales.via = 'gift'`). Same-place gifts and players worth 5,000+ are flagged to the owner.
- **Invites** (`/api/invites`, sign-up with `?ref=CODE`): when the new club has played 5 matches it gets 250 MW and the inviter 500 MW (up to 20 paid invites; sign-ups from the same place don't pay the inviter).

## Group 8: Money and launch (done)

Rules: `packages/game-core/src/rules/money.js`. Server: `services/money.js` (own 1-minute clock, `moneyTickMs`), `services/mailer.js`, routes `routes/money.js`. Launch steps: `docs/LAUNCH.md`, files in `deploy/`.

- **Prices** are set by hand per currency (NGN agreed; GHS, ZAR, KES, USD my suggestions). The shown currency: the player's own choice, else their country (Cloudflare `CF-IPCountry`) if that currency is switched on, else the first one in `PAYSTACK_CURRENCIES`. A Nigerian Paystack account takes NGN (USD after approval).
- **Checkout** (`POST /api/pay/start`): a pending payment, then Paystack's checkout page. **Only the signed webhook** (`POST /api/pay/webhook`, HMAC-SHA512 over the raw body) or the server's own `verify` call to Paystack gives MW or a plan, once, and only if amount and currency match (else `mismatch`, sent to the owner). The return page `/pay/done` asks `/api/pay/status`. Pending payments are re-checked with Paystack every minute for a day. Refunds take back the MW still there (or end the plan) and tell the owner.
- **Bought MW**: `club.boughtUnspent` goes up on `purchase` and is kept by `addCoinsTx` (spending uses earned MW first). Bets, gifts and group banks take earned MW only.
- **Plans** are paid a month (30 days) or a year (365) at a time, no auto-renew. Same plan adds days; a higher plan starts now with the old plan's unused time carried over at its value; a lower plan waits until the current one ends. The monthly MW is given at once (not twice in a month). Reminder 3 days before the end; then back to Free.
- **Redeem codes**: the owner makes them (`/api/owner/codes`: MW or a plan for N days, uses, end date); a club uses each once (`POST /api/redeem`, 10 tries an hour).
- **Password reset**: `/forgot` -> `POST /api/password/forgot` (same answer for any email) -> one-hour link by email (Resend; logged to the console without a key) -> `/reset` -> `POST /api/password/reset` signs out every session. `POST /api/password/change` for signed-in players.
- **Retire a club** (`POST /api/club/retire`, password + club name): refused while a match, listing, auction, offer or owned group with members is open. Players go back to the free-agent pool, the club is kept (renamed, no owner) for history, friends and sessions are removed, and the email is freed for a fresh start.
- **Pages**: `/pay/done`, `/forgot`, `/reset`, `/terms`, `/privacy` (drafts), a 404 page, `robots.txt`; the game menu's Plans sheet buys plans and MW and redeems codes.
- **Headers**: HSTS when `COOKIE_SECURE=1`, Permissions-Policy, plus the earlier nosniff, frame and referrer headers.

## Last touches 1: the players (done)

- **The roster:** `packages/game-core/src/data/roster.json`, 1,000 made-up players from 46 countries, made by `node packages/game-core/tools/make-roster.js` (seeded: running it again gives the same players; `--check` is part of the tests). Legendary 40, Elite 140, Rare 300, Common 520; 140 keepers; 11 player types (stopper, winger, poacher, playmaker...). Names are ordinary first and last names from each country, with known real footballers' names blocked.
- **Loading:** the server loads the roster into the free-agent pool at start (`ROSTER=off` in `.env` skips it). A player already loaded (same `rosterId`) is never added again. Once loaded, packs, the house market and the agent only draw from the pool, and making new market players stops. Starter squads and academy prospects are still made fresh (with names nobody has) so the game never runs out of players for new clubs.
- **PlayStyles** (`packages/game-core/src/rules/playstyles.js`): 32 of our own (Curler, Rocket, Dead-ball Ace, Key Passer, Escape Artist, Shadow, Cat Reflexes...), each with a Plus version 1.7x as strong. 370 roster players have them (every Legendary and Elite, 130 Rare, 60 Common); 119 have a Plus. `GET /api/playstyles` lists what each does.
- **Behaviours:** 13 (Leader, Hot-head, Ice-cold, Big Moment, Workhorse, Walker, Selfish, Team Player, Entertainer, Iron Man, Glass Ankles, Loyal, Big Ego). About three in four roster players have one.
- **In the match engine:** each player carries `pf`, the sum of his PlayStyle and behaviour effects. They change shot accuracy and power by shot type, pass, cross and through-ball accuracy, which pass he picks, top speed and acceleration, tiring, pressing distance, tackles and fouls, interceptions and blocks, headers, keeper reach, reflexes, rushing out and claiming crosses, free-kick and penalty takers, and shootouts. In 200 test matches, 9 PlayStyles on a 75-rated team were worth about +3 OVR.
- **Chemistry** (0-100): half of what the starters earned playing together, plus links (same country +5 a pair, same region +2, both settled 2+ weeks +2), position fit (natural line +5, two lines away -4) and behaviours. In a match it scales every player's stats from x0.94 (0) to x1.06 (100). Loyal players earn it twice as fast.
- **Captaincy:** the captain's leadership (composure, Leader +, Hot-head -) lifts the others by up to 3% and +4 composure, on top of his own +2 OVR.
- **Team strength:** `teamRating` now returns `{ ovr, chemistry, captain, strength }`; strength counts chemistry, the captain and PlayStyles.
- OVR now stops at 99. Iron Man and Glass Ankles change injury odds after matches.

## Last touches 2: the owner page and the market balance bot (done)

- **Owner page** at `/owner` (apps/web/public/owner.html/js/css). Only the OWNER_EMAIL account gets it; everyone else gets "page not found". The game menu shows an "Owner area" link to the owner. Tabs: Overview (key numbers, this month against the same days of last month, managers over 30 days, matches and sign-ups by month, plans, countries, match types, Lounge and News), Money (revenue by month, what people pay for, economy meter, MW earned and spent, where MW comes from and goes, latest payments), Players & market (the balance bot, free agents and club players by rarity, how players move, transfers), Redeem codes, Safety (reports, flags, feedback, what the bots did) and Bots & jobs (run any job, announce to everyone online). Charts are plain SVG with hover tooltips and a table view; colours are checked for colour-blind safety on the navy background.
- **Analytics API:** `GET /api/owner/analytics` (services/analytics.js) works everything out from the records: 30 days, 6 months, month comparison and pie data.
- **Redeem codes** can only be made by the owner (`/api/owner/codes`, owner-only), now from the owner page.
- **Market balance bot** (services/balance.js, rules in game-core rules/balance.js): every hour it counts managers and players. The free-agent pool should hold at least 250 players, or 3 per manager active this week. When it falls under 60% of that, the bot makes brand-new free agents (at most 100 an hour, split by rarity shares, Legendary kept scarce: 40 plus one per 25 managers). New players get PlayStyles and behaviours with the roster's odds and a name nobody has. It never gives players to clubs. `GET /api/owner/balance`, `POST /api/owner/balance/run`.
- **Demo data:** `node apps/server/tools/demo-data.js /tmp/volta-demo` fills a new, empty folder with six months of made-up activity (refuses a folder with data). Then `DATA_DIR=/tmp/volta-demo OWNER_EMAIL=owner@volta.demo npm start` and log in as owner@volta.demo / owner-demo-2026.

## Last touches 3: the first-time tour (done)

- On the game menu (apps/web/public/tour.js and tour.css). It starts by itself the first time a manager reaches the game menu, after sign-up. In 12 short steps a spotlight glides between places (club, today's match, each tile, MW, Inbox) while the rest of the page fades back. Each step's text types fast (about 70 letters a second; a tap shows it all). There are Back, Next and Skip buttons, plus arrow keys and Esc.
- Finishing or skipping it is saved on the account (`POST /api/me/tour`; `GET /api/me` gives `account.tourDone`), so it shows once on any device. "Take the tour" in the menu footer shows it again. With reduced motion switched on, it has no typing or gliding.

## Tests

`npm test -w @volta/server` starts the real server on a spare port with a throwaway data folder (56 tests; group 6: leagues and the Play page fixture, live/simulated games between managers, season end, the cup, tournaments, predictions and bets, awards; group 5: unique players, the house, selling and the cover rule, quick-sell, AI clubs and expiry, packs from the pool, the agent, offers and counters, auctions, the window; group 4: friends, the lobby, online matches with forfeits and reconnects, shootouts, win-trading limits; group 3: quick and division matches, live changes and replays, limits, restarts, Study opponent; group 1: sign-up, owner access, feedback, the referee bot, overrule and suspension, the live channel with catch-up, the watch bots, the economy meter, job catch-up, limits, compression).
