# 032 research: can Drizzle share Db?

## Execution boundary

**Decision:** Trial `drizzle-orm@0.45.4` as a typed statement builder only. Use dialect-specific tables and builders for select, count and update. Compile with `toSQL()` and pass SQL and bound parameters unchanged to the current `Db` inside the calling Effect. Decode the returned rows explicitly. Test the compiled statement and inferred result type before counting any parity case. A pass would cover this path only, not a native Effect driver.

**Rationale and evidence:** `packages/db/src/sqlite.ts` aliases `Db` to `effect/sql`'s `SqlClient` and holds a single permit throughout a transaction. `packages/db/src/postgres.ts` supplies the same service over Postgres. A separate connection could commit independently; another Effect runtime could lose the transaction context. [Release metadata](https://registry.npmjs.org/drizzle-orm/0.45.4) exports dialect builders, not a declared Effect 4 integration. The [SQLite](https://unpkg.com/drizzle-orm@0.45.4/sqlite-proxy/driver.d.ts) and [Postgres](https://unpkg.com/drizzle-orm@0.45.4/pg-proxy/driver.d.ts) proxy declarations provide candidate builder entry points. Supply a fail-fast callback so accidental proxy execution fails the test. Neither declarations nor the workspace lockfile establish that bindings, aliases or returned types work through Db. Require a compile and execution probe for each dialect. Bypassing Drizzle execution also bypasses driver row mapping.

**Alternatives considered:** Reject proxy callbacks that launch independent Promises or pools. Reject interpolated SQL, a reimplemented dialect compiler and casts that hide result drift. Keep tagged SQL if a real typed Drizzle write cannot run through Db.

## Comparison and decision

**Decision:** Use `articles.list` as the independent oracle on each database. Compare whole `ArticleList` values within the same fixture, not serialized rows across databases. Run an article update and an independent tag-link insert in both orders. Fail deliberately after observing both changes inside the transaction.

**Rationale and evidence:** `apps/realworld/modules/articles/services/articles.ts` sorts tags, converts flags, computes a separate total and breaks time ties by descending id. Its service reads use `Effect.orDie` for SQL faults. A typed trial failure must therefore originate inside the trial transaction and be inspected outside it. `apps/realworld/test/postgres.test.ts` uses `testAppOn` and skips without `CONDUIT_TEST_POSTGRES_URL`. `.github/workflows/ci.yml` supplies separate package and Conduit databases.

**Alternatives considered:** A new article insert makes reversed order depend on a missing foreign key. Use a pre-existing article and tag instead. A SQLite-only pass, a mocked transaction or a green suite with skipped cases cannot open 10.2 to 10.4. `TANSTACK.md` limits TanStack DB to client collections. It is not a server ORM alternative.
