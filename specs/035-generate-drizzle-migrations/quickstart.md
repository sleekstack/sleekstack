# Validate 035

Use Node 22.20, pnpm 11, installed workspace dependencies and built workspace packages. Run from the workspace root.

1. `pnpm --filter realworld db:generate` should report no change. In a scratch copy only, add `review_note: sqlite.text()` and `review_note: pg.text()` to the respective article definitions in `apps/realworld/modules/shared/services/article-schema.ts`. Run again. Inspect `drizzle/pending/<next-id>_add_review_note.ts` (0008 after 0007) under the app and compare the two snapshots with the baseline. Expect only the nullable field. Follow the [contract](contracts/interface.md) in the scratch copy, then regenerate. Expect no change. Discard the scratch copy.
2. `pnpm --filter realworld exec vitest run test/article-migrations.test.ts` uses temporary SQLite storage by default. It tests the [model](data-model.md) without editing the app schema.
3. For both drivers, start `docker run -d --rm --name conduit-035-check -p 127.0.0.1::5432 -e POSTGRES_DB=conduit035 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine` on an isolated development host. Wait for `docker exec conduit-035-check pg_isready -U postgres` and read `docker port conduit-035-check 5432`. Use only that fresh instance. Prefix the test command with `CONDUIT_MIGRATION_TEST_POSTGRES_URL=postgres://postgres@127.0.0.1:PORT/conduit035` replacing PORT. Do not reuse an existing database. Run `docker rm -fv conduit-035-check` even on failure.
4. Expect both drivers to preserve tagged and untagged articles, authors and links, accept a new value, and record one new id after two upgrades. Check `git diff -- apps/realworld/modules/shared/services/migrations` is empty.

## Verification record, 2026-12-15

Node 22.20.0, pnpm 11.1.3, Kit 0.31.11 and ORM 0.45.4. The initial local run failed three cases before the generator existed. Postgres was disabled for that run. Final verification used temporary SQLite files and fresh PostgreSQL 17.12 in Docker, published only on 127.0.0.1. The package suite used a separate empty database on the same instance.

- `pnpm --filter realworld exec vitest run test/article-migrations.test.ts test/db.test.ts` with the dedicated URL: 8/8. No baseline diff, one ADD per dialect, refusal of destructive, required and unmatched changes, no overwrite. The expected id comes from discovered Migrations. A separate fixture with a gap proved numbering uses the maximum, not the count.
- On both drivers generation left articles, users, tags, links and history unchanged. After the real generated Effect ran, both original rows matched in every field plus a null review note. The third row stored `approved`. Repeat generation produced nothing. Repeat boot kept one new history entry. Direct Postgres inspection confirmed id 8, author ids 1/2/2 and links (1,1) and (1,2).
- `pnpm --filter @sleekstack/db exec vitest run` with TEST_POSTGRES_URL: 10/10. `pnpm --filter docs exec vitest run test/guides.test.ts`: 4/4. No skips in these final runs. Type checks passed for realworld, Db, docs and the standalone generator (strict tsc with allowImportingTsExtensions). Realworld check, Prettier on both new TS files, frozen offline realworld install and diff checks passed.
- Initial audit flagged GHSA-67mh-4wv8-2f99 in the legacy loader. Scoped the core-utils 3.3.2 override to esbuild 0.25.12. `pnpm audit --audit-level moderate` passed with the two existing ignored advisories. No new audit exceptions. Two deprecated Kit transitive packages remain.
- Removed the disposable containers and anonymous volumes with `docker rm -fv`. Docker listed zero matches for eeb6a9831200, e46c876250bd and 7a9d9dbd0001. No test directories or pending proposal remained. Applied Migration files had no diff.

## Release gaps

Scoped checks only. Full realworld and docs suites, Turbo build gates, docs build/link checks and release documentation updates remain outside this run. Postgres coverage requires explicit disposable provisioning; it does not run by default. The baseline models query tables only, not live schema drift. Review and promotion are manual. No product column, production rollout or automatic approval.

## Schema review follow-up, 2026-12-15

The new snapshot test first found plain SQLite `text` instead of `text COLLATE NOCASE`. A stricter check caught the Postgres index builder defaulting to nulls last. Compared the separate Kit candidate with the previous baseline: changes were limited to the two SQLite user types, the two follow checks, both feed indexes and SQLite expression metadata. Confirmed both 0007 dimensions were already nullable integers. Checked the old baseline digest before atomic replacement. No applied Migration, manifest or lockfile changed in this follow-up.

`pnpm --filter realworld db:generate` reported no change. With the migration URL from step 3 and `CONDUIT_ARTICLE_TEST_POSTGRES_URL` pointing at a separate fresh database in the same loopback-only container, ran `pnpm --filter realworld exec vitest run test/article-migrations.test.ts test/article-queries.test.ts test/article-relations.test.ts test/db.test.ts --no-file-parallelism`: 22/22 passed, no skips. Both drivers verified case-insensitive lookups, refusal of self-follow, descending feed keys and no initial proposal. The optional field produced only its two ADD statements. Regeneration after promotion wrote nothing.

Postgres catalog inspection confirmed `follows_check`, both descending feed keys, required citext user identifiers and nullable int4 dimensions. Realworld typecheck, check and Prettier passed. Removed container 77841b958090 and its anonymous volumes. Docker reported zero matches. No pending or temporary fixture directories remained. See [snapshot limits](research.md#what-the-snapshots-cannot-prove).
