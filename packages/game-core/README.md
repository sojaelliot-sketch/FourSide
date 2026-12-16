# Game core

Fourside's game rules, shared by the server and later the bot. Pure functions, no database.

- `src/rules/plans.js`: plans, perks (with the one free try), per-plan limits
- `src/rules/economy.js`: match rewards, daily streak (`claimDaily`), shop discount, group cost, apply-plan cost
- `src/rules/squads.js`: buying squad slots and switching squads
- `src/rules/style.js`: balls and goal celebrations (Legendary ones come with Legend)
- `src/rules/spin.js`: the daily wheel
- `src/data/*.json`: tactics, stadium, plans, shop, daily, squads. COPIED from the design by
  `tools/extract-from-design.js`: change the design, then run `npm run build:design` from the root.

Still to move over from the bot: training, injuries, contracts, leagues and cups, packs, market.
