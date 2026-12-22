# Verify Drizzle article relations

Use Node 22, pnpm and Docker. Build with `pnpm turbo run build --filter=@sleekstack/db`. Clear TEST_POSTGRES_URL and CONDUIT_ARTICLE_TEST_POSTGRES_URL for SQLite. Run `pnpm --filter @sleekstack/db exec vitest run src/__tests__/drizzle.test.ts` and `pnpm --filter realworld exec vitest run test/article-relations.test.ts --reporter=verbose`. Run `pnpm --filter realworld typecheck` for type assertions.

For both drivers set POSTGRES_PASSWORD to a fresh random value in the shell environment. Start `docker run --rm -d --tmpfs /var/lib/postgresql/data -p 127.0.0.1::5432 -e POSTGRES_PASSWORD -e POSTGRES_DB=conduit postgres:17-alpine` on an isolated development host. Check `docker port` and `pg_isready` for this new ID. Use only its assigned IPv4 loopback port, user postgres, databases postgres (TEST_POSTGRES_URL) and conduit (CONDUIT_ARTICLE_TEST_POSTGRES_URL). Run the commands serially with `--no-file-parallelism`. Use direct Vitest commands: Turbo does not pass the separate article URL through to tests. Do not share this database with the suite that drops all tables. Never use an existing database. Remove the container by ID with `docker rm -f` even after failure. Compare both runs with [expected results](contracts/interface.md).

## Evidence, 2026-12-15

Node 22.20.0, Drizzle 0.45.4, SQLite in memory and Postgres 17 in a fresh tmpfs container on a Docker-assigned loopback port. Package and app suites ran serially. Both runs removed the container by ID (`bffdd33de808`, then `73908f6a8056`) and checked it was gone. The final run found zero remaining articles before removal. The package bridge verified bound values, aliases, mixed writes and the exact rollback marker. The two dedicated app files passed 9/9 together.

Each cell shows executed statements / exact article matches. The Effect SQL transformer counted the complete anonymous list call, excluding fixture writes. The test compared ordered slugs, author usernames, sorted tag lists and total 50. All fields were available on return.

| Dialect  | Authors  | 1     | 10     | 50     | Read count range |
| -------- | -------- | ----- | ------ | ------ | ---------------- |
| SQLite   | Shared   | 2 / 1 | 2 / 10 | 2 / 50 | 0                |
| SQLite   | Distinct | 2 / 1 | 2 / 10 | 2 / 50 | 0                |
| Postgres | Shared   | 2 / 1 | 2 / 10 | 2 / 50 | 0                |
| Postgres | Distinct | 2 / 1 | 2 / 10 | 2 / 50 | 0                |

All four fixtures also matched the first three entries, adjacent pages at offsets 1 and 3, an untagged final page and the exhausted page. A nonexistent author returned zero entries and total zero. Drizzle resolved the author, link and tag keys for both schemas. The previous SQL already met the two-statement target; this is a parity check, not a measured speedup.

## Review verification, 2026-12-15

After the feed and date validation fixes, all five relation cases passed again, including both author distributions on SQLite and Postgres. The two-statement counts and exact results above still hold. The [combined run](../033-drizzle-article-queries/quickstart.md#review-verification-2026-12-15) passed 13/13.
