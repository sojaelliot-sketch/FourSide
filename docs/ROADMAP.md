# Roadmap

The full plan (features, architecture, hosting, phases, money): https://claude.ai/artifact/Lobxf5ibCBTJvSPtuVKXeB

Database plan: https://claude.ai/artifact/K5ZoZ3wLMmWEjUqjWYfQE4

Backend work groups (plan: https://claude.ai/artifact/VnvAFHbRjri5PnXEJtRtyW, audit: https://claude.ai/artifact/U7iKRwqjYmPrTi2CDgyi7u):
1. Core: done (docs/BACKEND.md)
2. My Club: done (docs/BACKEND.md)
3. Matches: done (docs/BACKEND.md)
4. Online play: done (docs/BACKEND.md)
5. Market: done (docs/BACKEND.md). Built so every player exists once.
6. Competitions: done (docs/BACKEND.md)
7. Community: done (docs/BACKEND.md). Chat bot instead of moderators.
8. Money and launch: done (docs/BACKEND.md, docs/LAUNCH.md)
Then the last touches (the players are done: see BACKEND.md "Last touches 1"): ~1,000 made-up players (about 370 with PlayStyles in our own Fourside versions), behaviours, chemistry and captaincy; the owner analytics page with charts and month-to-month comparisons; a set number of AI managers watched from the owner area; a Share button (a goal clip, a replay or your squad, posted to News or outside); a first-time tour of the site for new sign-ups (fades and fast typing text). The roster drops into the free-agent pool with making new players switched off.

Earlier short version:
1. Front page (done)
2. Accounts and sign in (sign up and log in done, local JSON database; WhatsApp linking dropped)
3. Move the game rules into `packages/game-core` (started: plans, prices, rewards, squads, styles, streak, spin)
4. Club screens and the live match viewer (all pages designed; backend plan: https://claude.ai/artifact/VnvAFHbRjri5PnXEJtRtyW)
5. Hosting on a server, then open beta
6. Payments (Paystack) and cosmetics
