# @volta/db: Fourside's local JSON database

Everything Fourside web saves lives in the `data/` folder at the top of the project, one
file per collection:

| File | What's in it |
| --- | --- |
| `accounts.json` | Who signs in: email and scrambled password (never the real one) |
| `sessions.json` | Signed-in browsers (only a scrambled copy of each sign-in token) |
| `clubs.json` | The game save: club name, coins, rank, record, stadium |
| `coinLedger.json` | Every coin in or out, with the reason |
| `backups/` | Full copies, made on start and every 6 hours (newest 28 kept) |

## Why it's safe

- **One change at a time.** Every save waits its turn in a queue.
- **All or nothing.** A change that touches several files (new account + club + coins) is
  written to `journal.json` first. If the power goes half-way, it's finished on the next start.
- **No half-written files.** Each file is written to a temporary copy, flushed to disk, then
  swapped in. The previous version is kept as `<name>.json.prev`.
- **Damaged file?** It loads the `.prev` copy and keeps the damaged one aside. If both are
  damaged it refuses to start rather than start empty, and tells you to restore from `backups/`.
- **One server only.** A `.lock` file stops a second server writing to the same folder.
- **Checks before saving.** Each record is checked against the rules in `src/collections.js`;
  emails and club names must be unique (ignoring capital letters); coins can't go below zero.

## Restoring a backup

Stop the server, copy the files from `data/backups/<time>/` into `data/`, start the server.

## Tests

```
npm test
```

## Limits

Everything is held in memory and each save rewrites that collection's file. That's fine for
thousands of players. When Fourside outgrows it, the PostgreSQL design in
`docs/postgres-later/schema.prisma` is the next step.
