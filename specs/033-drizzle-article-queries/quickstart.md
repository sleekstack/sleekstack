# Verify Drizzle article queries and editing

Use Node 22, pnpm and Docker. Build with `pnpm turbo run build --filter=@sleekstack/db`. Clear TEST_POSTGRES_URL and CONDUIT_ARTICLE_TEST_POSTGRES_URL for SQLite. Run `pnpm --filter @sleekstack/db exec vitest run src/__tests__/drizzle.test.ts` and `pnpm --filter realworld exec vitest run test/article-queries.test.ts --reporter=verbose`. Run `pnpm --filter realworld typecheck` for type assertions.

For both drivers set POSTGRES_PASSWORD to a fresh random value in the shell environment. Start `docker run --rm -d --tmpfs /var/lib/postgresql/data -p 127.0.0.1::5432 -e POSTGRES_PASSWORD -e POSTGRES_DB=conduit postgres:17-alpine` on an isolated development host. Check `docker port` and `pg_isready` for this new ID. Use only its assigned IPv4 loopback port, user postgres, databases postgres (TEST_POSTGRES_URL) and conduit (CONDUIT_ARTICLE_TEST_POSTGRES_URL). Run the commands serially with `--no-file-parallelism`. Use direct Vitest commands: Turbo does not pass the separate article URL through to tests. Do not share this database with the suite that drops all tables. Never use an existing database. Remove the container by ID with `docker rm -f` even after failure. Compare both runs with [expected results](contracts/interface.md).

## Evidence, 2026-12-15

Node 22.20.0, Drizzle 0.45.4, SQLite in memory and Postgres 17 in a fresh tmpfs container on a Docker-assigned loopback port. Package and app suites ran serially. Both runs removed the container by ID (`bffdd33de808`, then `73908f6a8056`) and checked it was gone. The final run found zero remaining articles before removal. The package bridge verified bound values, aliases, mixed writes and the exact rollback marker. The two dedicated app files passed 9/9 together.

On each driver, ascending pages were `one, four` / `five, two` / `three`; descending pages were `three, two` / `five, four` / `one`. Offset 6 returned no rows and total 5. Before implementation the ascending offset-4 test returned `one` instead of `three`. Both drivers rejected another account's edit and deletion. A unique index forced the second link to fail on create and edit. No new article or tag survived. The original row and links matched the pre-edit read. Rename, clear tags and delete succeeded.

The TypeScript compiler reported zero syntax, semantic or declaration diagnostics for the seven changed app files, including both negative comparisons and the valid comparison. The full app check is separate from this result.

## Review verification, 2026-12-15

Before the fix, SQLite returned zero feed matches instead of three and reported a pagination error before an invalid date. After the fix, all eight query cases passed across SQLite and Postgres. The feed ignored list filters and invalid dates but honored limit 1 and offset 1. Lists reported invalid `since` and `until` before invalid paging values.

An in-memory TypeScript check without the four expected-error directives reported TS2339 for the missing column and TS2769 for a string author key on each Dialect independently. Both numeric comparisons compiled. With the directives in place, the service and query test had zero diagnostics and passed Prettier. The combined query and relation run passed 13/13. The fresh loopback-only Postgres container `78c2e470be4b` was removed and its absence verified.
