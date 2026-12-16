# Postgres version (set aside for later)

`schema.prisma` is the full PostgreSQL table design from the database plan
(https://claude.ai/artifact/K5ZoZ3wLMmWEjUqjWYfQE4). It is not used yet: for now
Fourside web saves to local JSON files (see `packages/db`). When the game outgrows
JSON files, this is the starting point for the move.
