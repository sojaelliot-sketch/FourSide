# Plans and prices

Source of truth for code: `packages/game-core` (`src/rules/*.js`, `src/data/*.json`).
Prices marked (suggested) are Claude's suggestions that Dogara has not confirmed yet.

## Rules
- Normal gameplay stays free. Plans should feel worth wanting.
- Every paid feature gets ONE free try first (except extra squads, extra groups and Legendary styles).
- The server checks every perk (`plans.canUse`). Never trust the page.

## Plans (suggested naira prices)
| | Free | Club | Pro | Legend |
|---|---|---|---|---|
| Month | ₦0 | ₦1,500 | ₦3,500 | ₦7,500 |
| Year | | ₦15,000 | ₦35,000 | ₦75,000 |
| Study opponent a day | 3 | 5 | 8 | Unlimited |
| Apply a Study plan | 150 MW | 150 MW | 150 MW | Free |
| Plan C, full badge and kit | Try once | Yes | Yes | Yes |
| Extra squads (buy 2,500 MW, up to 3) | No | Yes | Yes | Yes |
| Auctions | Try once | Try once | Yes | Yes |
| Pitch and ball-trail look | No | No | Yes | Yes |
| Balls and celebrations | Shop | Shop | Shop | Shop + all Legendary free |
| Shop discount | | | 5% | 10% |
| Daily reward bonus | | +10% | +20% | +30% |
| Create a group | 6,000 MW | 6,000 MW | 3,000 MW | First free |
| More than one group | No | No | No | Yes |
| Host custom tournaments | Try once | Try once | Try once | Yes |
Full table: `packages/game-core/src/data/plans.json`.

## Metaworks (MW) bundles (suggested)
1,000 = ₦500 · 2,500 = ₦1,150 · 6,000 = ₦2,450 · 15,000 = ₦5,500

Checked against Paystack's Nigerian fees (15 Dec 2026: local cards 1.5% + ₦100, the ₦100 waived under ₦2,500, capped at ₦2,000; international cards 3.9% + ₦100):

| Bundle | Price | Paystack fee | You keep | ₦ per 1,000 MW |
|---|---|---|---|---|
| 1,000 | ₦500 | ₦7.50 | ₦492.50 | 500 |
| 2,500 | ₦1,150 | ₦17.25 | ₦1,132.75 | 460 |
| 6,000 | ₦2,450 (was ₦2,500) | ₦36.75 | ₦2,413.25 | 408 |
| 15,000 | ₦5,500 | ₦182.50 | ₦5,317.50 | 367 |

- The 6,000 bundle moved to ₦2,450 so it stays under ₦2,500, where Paystack adds ₦100. At ₦2,500 you kept ₦2,362.50; now you keep more by charging less.
- International cards: the ₦500 bundle loses about a quarter to fees (₦119.50). When dollar prices arrive, make the smallest dollar bundle bigger.
- Plans: Club ₦1,500 (fee ₦22.50), Pro ₦3,500 (₦152.50), Legend ₦7,500 (₦212.50). Fine.
- No loophole: bigger bundles are cheaper per MW, and a plan's monthly MW is worth less than the plan costs (Legend's 8,000 MW is about ₦2,900 at the best bundle rate), so nobody can buy cheap MW through a plan.
- If Fourside has to charge VAT (7.5%), prices include it: about ₦35 on a ₦500 bundle. Still no loss, since MW costs nothing to make; the real costs are the server and fees.

## Coins in play (bot values)
- Match: entry 10, win 80, draw 40, loss 20, man of the match +50. Shootout pays double the stake.
- Daily: 30 MW × (1 + (streak − 1) × 0.15), max 150, then the plan bonus. Day 7 adds a Starter pack.
  Miss one day with a streak saver (300 MW) and keep the streak.
- Spin: 100 MW 34%, 200 22%, 350 12%, refill 12%, Starter pack 10%, 1,000 6%, Pro pack 3%, 5,000 jackpot 1%.

## Shop
24 items in `shop.json` (bot prices where the bot has them: form 350, energy 250, focus 150,
surgery 500, insurance 200, rename token 100, squad slot 2,500). Style tab:
- Balls: Classic free, Retro leather 300, Gold 800, Ice 800, Night glow 1,500, Comet and Galaxy (Legendary).
- Celebrations: Confetti free, Streamers 300, Fireworks 900, Gold rain 1,500, Lightning strike and Crown burst (Legendary).

## Open issue
Once MW is sold for naira, betting may need a Nigerian gaming licence.
