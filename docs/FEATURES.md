# What the website does (design so far)

Everything here is in the clickable prototype: https://claude.ai/artifact/9TGDMcEFPRDu3tZmg3LPdF
Source: `design/source/main` (pages) and `design/source/match` (the match). Built files: `design/prototype`.
Style: navy `#0F1522` and cream `#F1E6CF`, no neon, clean and simple. Small animations only
(numbers count up, rings fill around OVRs, bars grow, cards fade in one after another).

## Top menu
My Club · Play · Transfers · Competitions · News · Lounge · Leaderboard. The Inbox sits top right
(challenges, friend requests, offers, club notes; tabs and an unread badge). On phones the top menu
and the My Club menu become scrolling pill rows.

## My Club
| Section | What is there |
|---|---|
| Overview | Club hero, balance with **+** to buy Metaworks (MW), daily spin wheel (bot odds), 3 daily missions, **daily streak** (7-day strip, day 7 adds a Starter pack, streak saver) |
| Squad | Player list with OVR rings, player card; **squad switcher** (First team, Rotation, Youth: buy extra slots in the shop, Club plan or above, up to 3) |
| Tactics | Plan A/B/C (C needs Club), drag players on the pitch, 6 sliders, 6 approaches, 15 formations, 15 play styles (bot ones free, the rest bought; locked ones blurred) |
| Training and medical, Youth academy, Contracts and morale | As in the bot |
| Stadium | Top-down ground per tier (5 tiers), rename, viewer day/night, decorations, pitch mowing, seats, ultras |
| Finances | Income and spending |
| Identity and honours | Club name and badge editor, kit editor (home/away/keeper), squad switcher |
| Plans | Free / Club / Pro / Legend table, match look (ball and celebration you own; pitch and trail need Pro) |

## Play
Next division fixture (once a day) with odds, **Study opponent** (analysis, "how to beat them" plan;
applying it costs 150 MW, free on Legend), Preview. Modes: Quick match (easy/medium/hard), Challenge a
friend, Cup tie, Penalty shootout (stake 50/100/250), Tutorial. Challenges, live matches, replays,
derby predictions, rivalries. Match setup: lineup, plan, approach, pre-match words, Kick off (10 MW).

## The match (`design/source/match`, engine also in `packages/match-sim`)
In-page canvas match, about 1 min 40 s at 1x. Real AI (steering, passing lanes, pressing, keeper reads),
set pieces, cards and the referee, half-time team talks and subs, Game plan button, 3 subs. Shots follow
each player's type. Commentary strip, sounds (Sound on/off), confetti or your bought celebration on every
goal, ultras and flares on home goals. Your stadium and dugouts are drawn. 2.5D first-person penalty shootout.

## Transfers
Market (agent pick, search, filters, watchlist), Packs (Starter 350, Pro 800, Elite 2,000), Sell,
Deadline day, **Shop** (boosts, training, medical, scouting, club items, daily items, and the **Style**
tab: balls and goal celebrations).

## Competitions
Division (4 divisions, 8 clubs, promotion and relegation), Fourside Cup, Tournaments (host your own:
Legend, one free try), Awards, Honours, Bets (daily limit).

## News, Lounge, Leaderboard
News: posts, polls, hype, replies, the wire, live events. Lounge: auctions (Pro), offers, chat rooms,
managers, Friends (search by name, club or Fourside ID), Groups (create 6,000 MW; battles, group
competitions, bank; owner can hand over ownership). Leaderboard: managers and players with profile cards.

## Not built yet
Everything above is design only: no server, real accounts beyond sign up and log in, or payments.
See `docs/ROADMAP.md`.
