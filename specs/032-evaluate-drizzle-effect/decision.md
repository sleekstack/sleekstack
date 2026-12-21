# 032: Drizzle with Effect 4

**Consider the tested statement builder for 10.2, 10.3 and 10.4. Keep the current SQL.** Both drivers passed 4/4 reads and 8/8 mixed writes in total, including 4/4 exact typed rollbacks. This opens discussion only. It does not approve adoption, a native Effect driver, another pool, or changes to Migrations. The [contract](contracts/interface.md) covers this fixture, not arbitrary queries, performance or production rollout.

## Run and isolation

2026-12-15, clean archive of `1e39ff7062cf5a22056e71facfc995a55837d572`. This run supersedes the incomplete 2026-12-13 SQLite-only attempt at `87d8aeab30b7c17bc6d448addd4e7de40eeb32d8`. No previous probe counts here. [Plan](plan.md), [fixtures](data-model.md), [commands](quickstart.md). Node 22.20.0, pnpm 11.1.3, TypeScript 5.9.3, Vitest 4.1.12, `@sleekstack/db` 0.0.1, `effect` and `@effect/sql-pg` 4.2.1, `node:sqlite` 3.50.4 in memory, PostgreSQL 17.12. Drizzle ORM 0.45.4 was an exact dev pin in both scratch manifests only.

- No inherited database settings or active env files. No listener or Docker publication on 5432 before launch. Fresh `--rm` container `e16fb5fe25fa`, local `postgres:17-alpine` image `69bacad2d537`, tmpfs data, no reused volume. Docker owned only `127.0.0.1:5432` for this service. Used IPv4 first for localhost.
- Before approval, Docker inspection and in-container `pg_control_system()` identified cluster `7719280518393454627`. Only non-template databases: `postgres` and `conduit`, both owned by postgres. The loopback Effect driver returned the same ID, version 170012, expected database and user, zero public tables in each. Only then enabled disposable confirmation. Before each Postgres test command rechecked container port, both identities and the quickstart URL guard. SQLite commands cleared both URLs. Ran commands serially. No existing service was used.
- Frozen offline provisioning stopped at the CLI `postcss` specifier (8.5.28 vs `>=8.5.23`). Used `pnpm install --offline --no-frozen-lockfile` in scratch before baseline. This also pruned stale lock entries including `apps/sleek-codes`. The [diff](#scratch-trial-diff) starts **after** provisioning. T003: `pnpm --filter realworld --filter @sleekstack/db add -D -E drizzle-orm@0.45.4 --ignore-scripts`. `pnpm list` confirmed both pins. The package uses `@effect/sql-pg`, not a separate `pg` module; an auxiliary lookup of `pg` failed. No extra driver installed.

## Compatibility gate

T001 and T021 used both [baseline blocks](quickstart.md#baselines-t001-and-t021). Before and after: build 24/24 (0 then 19 cached); fresh db SQLite 3/3, Conduit SQLite 6 passed with 6 Postgres cases intentionally skipped; db Postgres 1/1, Conduit with both URLs 12/12. No cached test evidence.

T004 rejected both forbidden import samples and found no production import. T005 first failed on each driver with the helper absent. T006 compiled proxy builders with `toSQL()` and passed SQL and parameters unchanged to the supplied `Db.unsafe`. No proxy execution. Scratch db type checking widened `rootDir` for the app helper and initial Migration, without changing the production build config. T007 started both gates blocked. `sqlite_run pnpm turbo run typecheck --filter=@sleekstack/db... --filter=realworld --force` passed 25/25. Each [probe](quickstart.md#t007-compatibility-before-either-story) passed individually, not counted as a story. Enabled only these two labels in both files after review.

```text
Tasks:    25 successful, 25 total
Cached:    0 cached, 25 total
sql: 'select "author_id" as "authorId", "description" from "articles" where "articles"."author_id" = ? limit ?',
params: [ 7, 1 ]
sql: 'update "articles" set "description" = ? where "articles"."id" = ?',
params: [ 'D1', 42 ]
inside [ [Object: null prototype] { description: 'D1' } ]
{ _tag: 'TrialRollback', id: 'probe' } after [ [Object: null prototype] { description: 'D0' } ] proxy calls 0
✓ src/__tests__/drizzle-trial.test.ts > SQLite Drizzle probe 18ms
sql: 'select "author_id" as "authorId", "description" from "articles" where "articles"."author_id" = $1 limit $2',
params: [ 7, 1 ]
sql: 'update "articles" set "description" = $1 where "articles"."id" = $2',
params: [ 'D1', 42 ]
inside [ { description: 'D1' } ]
{ _tag: 'TrialRollback', id: 'probe' } after [ { description: 'D0' } ] proxy calls 0
✓ src/__tests__/drizzle-trial.test.ts > Postgres Drizzle probe 154ms
```

Both selects asserted `[{authorId:7,description:'D0'}]`. Both updates targeted article 42. The raw read inside and fresh read outside used one scoped Db. The probe failure ID is not a matrix ID.

## Case register

Key = dialect / read author or dialect / first writer / outcome. **Blockers: none for the 12 cases.** See [verification](#verification) for other test failures. Evidence links select the dialect log below; match the author or exact write ID. All comparisons used [the service](../../apps/realworld/modules/articles/services/articles.ts) and [ArticleList](../../apps/realworld/modules/articles/domain/model.ts) without a production change.

- Reads: authorized B follows A and favorites article 42. A's 42 and 41 tie at `t`; 42 has tags z and a, 41 has none. Exclude B's 43. C exists without articles. Same author, viewer, limit 2 and offset 0 per pair. Compared every decoded field in database order, including nulls, viewer flags and total. No first difference. Package page 1/1 (limit/offset) independently returned `one` with total 2. Rejected missing fields, null body, invalid flag, non-string tag and string count.
- Writes: fresh article 42, existing unlinked tag 20 (T). Trace = initial → after first → after both inside → fresh outside. Each pair is description/link count. Control article 43 stayed `control` with tag 21. One fixture runner after any Postgres reset. Each commit returned its ID. Each rollback required the exact typed failure outside `withTransaction`; a duplicate-link SQL failure did not qualify. Defects, interruption and timeout cannot satisfy the result assertion.

| Case key                  | Expected                  | Observed                  | Failure tag and ID                      | Status | Evidence              |
| ------------------------- | ------------------------- | ------------------------- | --------------------------------------- | ------ | --------------------- |
| SQLite/A                  | two, one / 2              | exact two, one / 2        | none                                    | pass   | [SQLite](#sqlite)     |
| SQLite/C                  | [] / 0                    | exact [] / 0              | none                                    | pass   | [SQLite](#sqlite)     |
| SQLite/Drizzle/commit     | D0/0 → D1/0 → D1/1 → D1/1 | D0/0 → D1/0 → D1/1 → D1/1 | none                                    | pass   | [SQLite](#sqlite)     |
| SQLite/Drizzle/rollback   | D0/0 → D1/0 → D1/1 → D0/0 | D0/0 → D1/0 → D1/1 → D0/0 | TrialRollback SQLite/Drizzle/rollback   | pass   | [SQLite](#sqlite)     |
| SQLite/SQL/commit         | D0/0 → D0/1 → D1/1 → D1/1 | D0/0 → D0/1 → D1/1 → D1/1 | none                                    | pass   | [SQLite](#sqlite)     |
| SQLite/SQL/rollback       | D0/0 → D0/1 → D1/1 → D0/0 | D0/0 → D0/1 → D1/1 → D0/0 | TrialRollback SQLite/SQL/rollback       | pass   | [SQLite](#sqlite)     |
| Postgres/A                | two, one / 2              | exact two, one / 2        | none                                    | pass   | [Postgres](#postgres) |
| Postgres/C                | [] / 0                    | exact [] / 0              | none                                    | pass   | [Postgres](#postgres) |
| Postgres/Drizzle/commit   | D0/0 → D1/0 → D1/1 → D1/1 | D0/0 → D1/0 → D1/1 → D1/1 | none                                    | pass   | [Postgres](#postgres) |
| Postgres/Drizzle/rollback | D0/0 → D1/0 → D1/1 → D0/0 | D0/0 → D1/0 → D1/1 → D0/0 | TrialRollback Postgres/Drizzle/rollback | pass   | [Postgres](#postgres) |
| Postgres/SQL/commit       | D0/0 → D0/1 → D1/1 → D1/1 | D0/0 → D0/1 → D1/1 → D1/1 | none                                    | pass   | [Postgres](#postgres) |
| Postgres/SQL/rollback     | D0/0 → D0/1 → D1/1 → D0/0 | D0/0 → D0/1 → D1/1 → D0/0 | TrialRollback Postgres/SQL/rollback     | pass   | [Postgres](#postgres) |

T019: audited the 12 unique keys against the contract. In-memory negative checks: missing case → incomplete, duplicate → invalid, wrong state, tag or ID → reject even with a missing case. Only the complete original qualified for consideration. Incomplete or rejected evidence keeps 10.2 to 10.4 closed.

## SQLite

```text
A exact {"articles":[{"slug":"two","title":"Second","description":"d2","body":"b2","tagList":["a","z"],"createdAt":"t","updatedAt":"v","favorited":true,"favoritesCount":1,"author":{"username":"A","bio":null,"image":null,"following":true}},{"slug":"one","title":"First","description":"d1","body":"b1","tagList":[],"createdAt":"t","updatedAt":"u","favorited":false,"favoritesCount":0,"author":{"username":"A","bio":null,"image":null,"following":true}}],"articlesCount":2}
C exact {"articles":[],"articlesCount":0}
SQLite/Drizzle/commit D0/0 D1/0 D1/1 D1/1 SQLite/Drizzle/commit
SQLite/Drizzle/rollback D0/0 D1/0 D1/1 D0/0 { _tag: 'TrialRollback', id: 'SQLite/Drizzle/rollback' }
SQLite/SQL/commit D0/0 D0/1 D1/1 D1/1 SQLite/SQL/commit
SQLite/SQL/rollback D0/0 D0/1 D1/1 D0/0 { _tag: 'TrialRollback', id: 'SQLite/SQL/rollback' }
✓ src/__tests__/drizzle-trial.test.ts > SQLite Drizzle trial read page 24ms
✓ test/postgres.test.ts > SQLite Drizzle trial read A 87ms
✓ test/postgres.test.ts > SQLite Drizzle trial read C 48ms
✓ src/__tests__/drizzle-trial.test.ts > SQLite Drizzle trial write refusal 18ms
✓ test/postgres.test.ts > SQLite Drizzle trial write Drizzle commit 38ms
✓ test/postgres.test.ts > SQLite Drizzle trial write Drizzle rollback 7ms
✓ test/postgres.test.ts > SQLite Drizzle trial write SQL commit 5ms
✓ test/postgres.test.ts > SQLite Drizzle trial write SQL rollback 5ms
```

## Postgres

```text
A exact {"articles":[{"slug":"two","title":"Second","description":"d2","body":"b2","tagList":["a","z"],"createdAt":"t","updatedAt":"v","favorited":true,"favoritesCount":1,"author":{"username":"A","bio":null,"image":null,"following":true}},{"slug":"one","title":"First","description":"d1","body":"b1","tagList":[],"createdAt":"t","updatedAt":"u","favorited":false,"favoritesCount":0,"author":{"username":"A","bio":null,"image":null,"following":true}}],"articlesCount":2}
C exact {"articles":[],"articlesCount":0}
Postgres/Drizzle/commit D0/0 D1/0 D1/1 D1/1 Postgres/Drizzle/commit
Postgres/Drizzle/rollback D0/0 D1/0 D1/1 D0/0 { _tag: 'TrialRollback', id: 'Postgres/Drizzle/rollback' }
Postgres/SQL/commit D0/0 D0/1 D1/1 D1/1 Postgres/SQL/commit
Postgres/SQL/rollback D0/0 D0/1 D1/1 D0/0 { _tag: 'TrialRollback', id: 'Postgres/SQL/rollback' }
✓ src/__tests__/drizzle-trial.test.ts > Postgres Drizzle trial read page 148ms
✓ test/postgres.test.ts > Postgres Drizzle trial read A 271ms
✓ test/postgres.test.ts > Postgres Drizzle trial read C 197ms
✓ src/__tests__/drizzle-trial.test.ts > Postgres Drizzle trial write refusal 146ms
✓ test/postgres.test.ts > Postgres Drizzle trial write Drizzle commit 200ms
✓ test/postgres.test.ts > Postgres Drizzle trial write Drizzle rollback 123ms
✓ test/postgres.test.ts > Postgres Drizzle trial write SQL commit 120ms
✓ test/postgres.test.ts > Postgres Drizzle trial write SQL rollback 113ms
```

## Verification

T008/T009 red: both package pages failed without `selectPage`; all four app reads failed at missing `seedRead`. For the red runs only, ran each guarded half even when the package failed. The first helper imported a virtual RPC dependency unavailable in db tests and mixed incompatible dialect columns. Moved final Schema decoding to the app test and used driver-specific projections. Both malformed-flag checks then caught the `fav`/`favorited` alias mismatch. Corrected the builder and decoder, not the test. T013: `focused read SQLite`, `focused read Postgres` passed 2 package and 4 Conduit cases.

T014/T015 red: both package and eight app cases failed at missing `seedWrite`. T018: `focused write SQLite`, `focused write Postgres` passed 2 package and 8 app cases. Corrected TypeScript references to `Effect.Success` and `Effect.Error`; both direct type checks passed. T020 repeated all four [focused commands](quickstart.md#t013-t018-and-t020-focused-cases) with 16 passes. Other test names were filtered out, not counted. Logs above are from that repeat; checked matching outputs against T013/T018 and final full execution.

[Full commands](quickstart.md#t020-full-verification): `pg_run pnpm turbo run test typecheck --filter=@sleekstack/db... --force`, then `pg_run pnpm turbo run test typecheck --filter=realworld --force`. Package files ran serially to prevent concurrent table drops. Each attempt passed db 14/14. Each ran `sqlite_run pnpm --filter realworld check` successfully. No assertions removed or timeouts extended.

1. Conduit 522 passed, 5 failed, 4 skipped. Copied fixtures could not resolve the relative pnpm CLI shim: two build cases (icons, GET references) and standalone overlay. Overlay replay expected one snapshot, got zero. Existing Postgres tagged-article case expected six jobs and mails, got one each. Forced fallback typecheck 25/25.
2. Replaced only the scratch `.bin/sleekstack` shim with an absolute symlink to the same scratch CLI. Conduit 526 passed, 1 failed, 4 skipped. Tagged-article jobs and mails were four each instead of six. Forced fallback typecheck 25/25.
3. Serialized Conduit test files too. Both forced suites passed. Four optional skips: font layout and two font weights (assets absent), realtime broker (separate URL unset; not authorized). The existing tagged-article case still logged a worker error for missing `sleek_jobs` during table resets. This is a residual test isolation risk; the cause of the variable job counts was not proven. It was not a trial rollback or a failed matrix assertion. Investigate worker lifetime before relying on parallel runs.

Sanitized final Turbo excerpts:

```text
@sleekstack/db:test:  Test Files  4 passed (4)
@sleekstack/db:test:       Tests  14 passed (14)
 Tasks:    2 successful, 2 total
Cached:    0 cached, 2 total
realworld:test:     [cause]: Error: relation "sleek_jobs" does not exist
realworld:test:  Test Files  31 passed | 1 skipped (32)
realworld:test:       Tests  527 passed | 4 skipped (531)
 Tasks:    25 successful, 25 total
Cached:    0 cached, 25 total
$ sleekstack check
```

## Cleanup

Cleared both gates, removed trial files and pins, restored the CLI shim, test configs and original lockfile. Reinstalled offline from the pretrial provisioned lock before restoring the checked-in lock. Confirmed neither package had a Drizzle link. Repeated the baselines above. All tracked files under `apps/realworld`, `packages/db` and the root lockfile matched the original bytes, including SQL, Migrations and local defaults. Removed the container by full ID and verified no matching container remained. Discarded the scratch archive, temporary dependencies, password, fixtures, logs and caches. No production change or commit.

## Scratch trial diff

Evidence only. Relative to the provisioned archive, excluding generated outputs, the local CLI link and the external preflight runner. The allowlists below capture the two T007 passes for this run only. Do not reuse them without fresh probes and service checks.

```diff
--- a/packages/db/package.json
+++ b/packages/db/package.json
@@ -29,4 +29,5 @@
   "devDependencies": {
     "@types/node": "^22.20.1",
+    "drizzle-orm": "0.45.4",
     "effect": "^4.2.1",
     "vitest": "^4.1.12"
--- a/apps/realworld/package.json
+++ b/apps/realworld/package.json
@@ -46,4 +46,5 @@
     "@types/fontkit": "^2.0.9",
     "@types/node": "^22.20.1",
+    "drizzle-orm": "0.45.4",
     "fontkit": "^3.0.0",
     "jsdom": "^29.1.1",
--- a/pnpm-lock.yaml
+++ b/pnpm-lock.yaml
@@ -171,4 +171,7 @@
         specifier: ^22.20.1
         version: 22.20.1
+      drizzle-orm:
+        specifier: 0.45.4
+        version: 0.45.4
       fontkit:
         specifier: ^3.0.0
@@ -291,4 +294,7 @@
         specifier: ^22.20.1
         version: 22.20.1
+      drizzle-orm:
+        specifier: 0.45.4
+        version: 0.45.4
       effect:
         specifier: ^4.2.1
@@ -1593,4 +1599,99 @@
     resolution: {integrity: sha512-X7BJ2yElsnOJ30pZF4uIIDfBEVgF4XEBxL9Bxhy6dnrm5hkzqmsWHGTiHqRiITNhMyFLyAiWndIJP7Z1NTteDg==}

+  drizzle-orm@0.45.4:
+    resolution: {integrity: sha512-NiM1YZpJ2UxyeE67DpDDZ+Tsw4YLX3trSlkNT7Tm9eKoUNb1LvaAaQzXgYQsWs+AQ9TUmmwMmBOCXuqqxUWKKQ==}
+    peerDependencies:
+      '@aws-sdk/client-rds-data': '>=3'
+      '@cloudflare/workers-types': '>=4'
+      '@electric-sql/pglite': '>=0.2.0'
+      '@libsql/client': '>=0.10.0'
+      '@libsql/client-wasm': '>=0.10.0'
+      '@neondatabase/serverless': '>=0.10.0'
+      '@netlify/db': '>=0.4.0'
+      '@op-engineering/op-sqlite': '>=2'
+      '@opentelemetry/api': ^1.4.1
+      '@planetscale/database': '>=1.13'
+      '@prisma/client': '*'
+      '@tidbcloud/serverless': '*'
+      '@types/better-sqlite3': '*'
+      '@types/pg': '*'
+      '@types/sql.js': '*'
+      '@upstash/redis': '>=1.34.7'
+      '@vercel/postgres': '>=0.8.0'
+      '@xata.io/client': '*'
+      better-sqlite3: '>=7'
+      bun-types: '*'
+      expo-sqlite: '>=14.0.0'
+      gel: '>=2'
+      knex: '*'
+      kysely: '*'
+      mysql2: '>=2'
+      pg: '>=8'
+      postgres: '>=3'
+      prisma: '*'
+      sql.js: '>=1'
+      sqlite3: '>=5'
+    peerDependenciesMeta:
+      '@aws-sdk/client-rds-data':
+        optional: true
+      '@cloudflare/workers-types':
+        optional: true
+      '@electric-sql/pglite':
+        optional: true
+      '@libsql/client':
+        optional: true
+      '@libsql/client-wasm':
+        optional: true
+      '@neondatabase/serverless':
+        optional: true
+      '@netlify/db':
+        optional: true
+      '@op-engineering/op-sqlite':
+        optional: true
+      '@opentelemetry/api':
+        optional: true
+      '@planetscale/database':
+        optional: true
+      '@prisma/client':
+        optional: true
+      '@tidbcloud/serverless':
+        optional: true
+      '@types/better-sqlite3':
+        optional: true
+      '@types/pg':
+        optional: true
+      '@types/sql.js':
+        optional: true
+      '@upstash/redis':
+        optional: true
+      '@vercel/postgres':
+        optional: true
+      '@xata.io/client':
+        optional: true
+      better-sqlite3:
+        optional: true
+      bun-types:
+        optional: true
+      expo-sqlite:
+        optional: true
+      gel:
+        optional: true
+      knex:
+        optional: true
+      kysely:
+        optional: true
+      mysql2:
+        optional: true
+      pg:
+        optional: true
+      postgres:
+        optional: true
+      prisma:
+        optional: true
+      sql.js:
+        optional: true
+      sqlite3:
+        optional: true
+
   effect@4.2.1:
     resolution: {integrity: sha512-8iAVVp7ERkoZ/UnvdLryTMv84qJZTdcBHDJgKuPWsfZNrIvcE+otuWtFeEXvobvCmJqoJ++V18Va7ZjNbF2+xw==}
@@ -3169,4 +3270,6 @@

   dom-accessibility-api@0.5.16: {}
+
+  drizzle-orm@0.45.4: {}

   effect@4.2.1: {}
--- a/packages/db/tsconfig.json
+++ b/packages/db/tsconfig.json
@@ -3,5 +3,5 @@
   "compilerOptions": {
     "outDir": "./dist",
-    "rootDir": "./src"
+    "rootDir": "../.."
   },
   "include": ["src"]
--- a/packages/db/vitest.config.ts
+++ b/packages/db/vitest.config.ts
@@ -2,6 +2,4 @@

 export default defineConfig({
-  test: {
-    environment: 'node',
-  },
+  test: { fileParallelism: false, environment: 'node' },
 })
--- a/apps/realworld/vite.config.ts
+++ b/apps/realworld/vite.config.ts
@@ -106,4 +106,5 @@
   ],
   test: {
+    fileParallelism: false,
     // The page tests drive real SSR, hydration, scrypt and SQLite end to end (~0.5 s for the auth flow here); a CI
     // runner shared with the other turbo test tasks runs them ~10x slower, past the 5 s default.
--- a/apps/realworld/test/architecture.test.ts
+++ b/apps/realworld/test/architecture.test.ts
@@ -462,2 +462,22 @@
   for (const marker of serverOnly) expect(code, marker).not.toContain(marker)
 })
+
+import { readdirSync, readFileSync } from 'node:fs'
+import { join } from 'node:path'
+
+it('excludes Drizzle and trial helpers from production', () => {
+  const forbidden = /['"](?:drizzle-orm(?:\/[^'"]*)?|(?:[^'"]*\/)?drizzle-trial(?:\.[^'"]*)?)['"]/u
+  expect("import { eq } from 'drizzle-orm'").toMatch(forbidden)
+  expect("import('../test/drizzle-trial.js')").toMatch(forbidden)
+  for (const root of ['.', '../../packages/db/src']) {
+    function check(dir: string) {
+      for (const entry of readdirSync(dir, { withFileTypes: true })) {
+        const path = join(dir, entry.name)
+        if (entry.isDirectory()) {
+          if (!['node_modules', 'test', '__tests__', 'dist'].includes(entry.name)) check(path)
+        } else if (/\.[cm]?[jt]sx?$/.test(path)) expect(readFileSync(path, 'utf8'), path).not.toMatch(forbidden)
+      }
+    }
+    check(root)
+  }
+})
--- a/apps/realworld/test/postgres.test.ts
+++ b/apps/realworld/test/postgres.test.ts
@@ -489,2 +489,87 @@
   })
 })
+import { Schema } from 'effect'
+import { ArticleList } from '../modules/articles/domain/model'
+import * as trial from './drizzle-trial'
+import { isDeepStrictEqual } from 'node:util'
+const passed = new Set(['SQLite', 'Postgres'])
+const targets = [
+  ['SQLite', ':memory:'],
+  ['Postgres', postgres],
+] as const
+function compare(a: unknown, b: unknown, path = 'list'): void {
+  if (isDeepStrictEqual(a, b)) return
+  if (a && b && typeof a === 'object' && typeof b === 'object') {
+    for (const key of new Set([...Object.keys(a), ...Object.keys(b)]))
+      compare(Reflect.get(a, key), Reflect.get(b, key), path + '.' + key)
+  }
+  expect(b, path + ' SQL=' + JSON.stringify(a) + ' Drizzle=' + JSON.stringify(b)).toStrictEqual(a)
+}
+for (const [dialect, url] of targets)
+  for (const author of ['A', 'C'])
+    it.skipIf(!url || !passed.has(dialect))(dialect + ' Drizzle trial read ' + author, async () => {
+      const run = testRunner(testAppOn(url!))
+      if (dialect === 'Postgres') await run(dropAllTables)
+      await run(
+        Effect.gen(function* () {
+          const db = yield* Db
+          const viewer = yield* userFactory.create({ username: 'B' })
+          const [{ id }] = yield* db<{ id: number }>`select id from users where username='B'`
+          yield* trial.seedRead(db, id)
+          const query = { author, limit: 2, offset: 0 }
+          const reference = yield* actingAs(viewer.token)(articles.list(query))
+          const page = trial.selectPage(dialect === 'Postgres', id, query)
+          const actual = Schema.decodeUnknownSync(ArticleList)(
+            trial.decode(yield* trial.execute(db, page.rows), yield* trial.execute(db, page.total)),
+          )
+          compare(reference, actual)
+          expect(actual.articles.map((x) => x.slug)).toEqual(author === 'A' ? ['two', 'one'] : [])
+          expect(actual.articlesCount).toBe(author === 'A' ? 2 : 0)
+          if (author === 'A')
+            expect(actual.articles).toMatchObject([
+              { tagList: ['a', 'z'], favorited: true, favoritesCount: 1, author: { username: 'A', following: true } },
+              { tagList: [], favorited: false, favoritesCount: 0 },
+            ])
+          console.log('exact', JSON.stringify(actual))
+        }),
+      )
+    })
+for (const [dialect, url] of targets)
+  for (const first of ['Drizzle', 'SQL'] as const)
+    for (const outcome of ['commit', 'rollback'] as const) {
+      const id = [dialect, first, outcome].join('/')
+      it.skipIf(!url || !passed.has(dialect))(
+        dialect + ' Drizzle trial write ' + first + ' ' + outcome,
+        async () => {
+          const run = testRunner(testAppOn(url!))
+          if (dialect === 'Postgres') await run(dropAllTables)
+          await run(
+            Effect.gen(function* () {
+              const db = yield* Db
+              yield* trial.seedWrite(db)
+              const before = yield* trial.inspect(db)
+              expect(before.pair).toBe('D0/0')
+              expect(before.controls).toEqual([{ id: 43, description: 'control', tag_id: 21 }])
+              const trace = [before.pair]
+              const result = yield* Effect.result(
+                trial.mixed(db, dialect === 'Postgres', first, outcome, id, (state) => {
+                  expect(state.controls).toEqual(before.controls)
+                  expect(state.pair).toBe(trace.length === 1 ? (first === 'Drizzle' ? 'D1/0' : 'D0/1') : 'D1/1')
+                  trace.push(state.pair)
+                }),
+              )
+              const after = yield* trial.inspect(db)
+              console.log(id, ...trace, after.pair, result._tag === 'Failure' ? result.failure : result.success)
+              expect(trace).toHaveLength(3)
+              expect(after.controls).toEqual(before.controls)
+              expect(after.pair).toBe(outcome === 'commit' ? 'D1/1' : 'D0/0')
+              if (outcome === 'rollback') {
+                expect(result._tag).toBe('Failure')
+                expect(result._tag === 'Failure' && result.failure).toStrictEqual({ _tag: 'TrialRollback', id })
+              } else expect(result._tag === 'Success' && result.success).toBe(id)
+            }),
+          )
+        },
+        5000,
+      )
+    }
--- /dev/null
+++ b/packages/db/src/__tests__/drizzle-trial.test.ts
@@ -0,0 +1,115 @@
+import { Effect } from 'effect'
+import { it, expect, expectTypeOf } from 'vitest'
+import { Db, database, dropAllTables } from '../index'
+import init from '../../../../apps/realworld/modules/shared/services/migrations/0001_init'
+import { candidate, execute } from '../../../../apps/realworld/test/drizzle-trial'
+
+const targets = [
+  ['SQLite', ':memory:'],
+  ['Postgres', process.env.TEST_POSTGRES_URL],
+] as const
+async function run<A, E>(url: string, task: Effect.Effect<A, E, Db>) {
+  const layer = database({ url })
+  const clear = () => Effect.runPromise(dropAllTables.pipe(Effect.provide(layer)))
+  if (url !== ':memory:') await clear()
+  try {
+    return await Effect.runPromise(task.pipe(Effect.provide(database({ url, migrations: { '0001_init': init } }))))
+  } finally {
+    if (url !== ':memory:') await clear()
+  }
+}
+for (const [dialect, url] of targets)
+  it.skipIf(!url)(
+    dialect + ' Drizzle probe',
+    async () => {
+      const pg = dialect === 'Postgres'
+      const { read, write, calls } = candidate(pg)
+      expectTypeOf<Awaited<typeof read>>().toEqualTypeOf<{ authorId: number; description: string }[]>()
+      expect(read.toSQL().sql).toContain('as "authorId"')
+      for (const q of [read, write]) expect(q.toSQL().sql.match(/\?|\$\d+/g)).toEqual(pg ? ['$1', '$2'] : ['?', '?'])
+      expect(read.toSQL().params).toEqual([7, 1])
+
+      expect(write.toSQL().params).toEqual(['D1', 42])
+      console.log(read.toSQL(), write.toSQL())
+      await run(
+        url!,
+        Effect.gen(function* () {
+          const db = yield* Db
+          yield* db`INSERT INTO users (id,email,username,password_hash) VALUES (7,'fixture','A','fixture')`
+          yield* db`INSERT INTO articles (id,author_id,slug,title,description,body,created_at,updated_at) VALUES (42,7,'a','A','D0','b','t','t')`
+          const raw = () => db`SELECT description FROM articles WHERE id = 42`
+          expect(yield* execute(db, read)).toEqual([{ authorId: 7, description: 'D0' }])
+          const error = yield* Effect.flip(
+            db.withTransaction(
+              Effect.gen(function* () {
+                yield* execute(db, write)
+                const inside = yield* raw()
+                expect(inside).toEqual([{ description: 'D1' }])
+                console.log('inside', inside)
+                return yield* Effect.fail({ _tag: 'TrialRollback', id: 'probe' } as const)
+              }),
+            ),
+          )
+          expect(error).toEqual({ _tag: 'TrialRollback', id: 'probe' })
+          const after = yield* raw()
+          expect(after).toEqual([{ description: 'D0' }])
+          console.log(error, 'after', after, 'proxy calls', calls())
+          expect(calls()).toBe(0)
+        }),
+      )
+    },
+    5000,
+  )
+import * as trial from '../../../../apps/realworld/test/drizzle-trial'
+const passed = new Set(['SQLite', 'Postgres'])
+for (const [dialect, url] of targets)
+  it.skipIf(!url || !passed.has(dialect))(dialect + ' Drizzle trial read page', async () => {
+    const pg = dialect === 'Postgres'
+    const page = trial.selectPage(pg, 7, { author: 'A', limit: 1, offset: 1 })
+    expectTypeOf<Awaited<typeof page.rows>[number]>().toEqualTypeOf<trial.Row>()
+    expectTypeOf<Awaited<typeof page.total>>().toEqualTypeOf<{ n: number }[]>()
+    expect(page.rows.toSQL().params).toEqual([7, 7, 'A', 1, 1])
+    expect(page.rows.toSQL().sql.match(/\?|\$\d+/g)).toEqual(
+      pg ? ['$1', '$2', '$3', '$4', '$5'] : ['?', '?', '?', '?', '?'],
+    )
+    expect(page.total.toSQL().params).toEqual(['A'])
+    await run(
+      url!,
+      Effect.gen(function* () {
+        const db = yield* Db
+        yield* db`insert into users(id,email,username,password_hash) values(7,'b','B','h')`
+        yield* trial.seedRead(db, 7)
+        const rows = yield* execute(db, page.rows),
+          counts = yield* execute(db, page.total)
+        const result = trial.decode(rows, counts)
+        expect(result.articlesCount).toBe(2)
+        expect(result.articles).toMatchObject([{ slug: 'one', author: { image: null, bio: null, following: true } }])
+        for (const bad of [{}, { ...rows[0], body: null }, { ...rows[0], favorited: 2 }, { ...rows[0], tags: '[1]' }])
+          expect(() => trial.decode([bad], counts)).toThrow()
+        expect(() => trial.decode(rows, [{ n: '2' }])).toThrow()
+      }),
+    )
+  })
+for (const [dialect, url] of targets)
+  it.skipIf(!url || !passed.has(dialect))(dialect + ' Drizzle trial write refusal', async () => {
+    await run(
+      url!,
+      Effect.gen(function* () {
+        const db = yield* Db
+        yield* trial.seedWrite(db)
+        const id = dialect + '/package'
+        const seen: string[] = []
+        const tx = trial.mixed(db, dialect === 'Postgres', 'SQL', 'rollback', id, (state) => seen.push(state.pair))
+        expectTypeOf<Extract<Effect.Error<typeof tx>, { _tag: 'TrialRollback' }>>().toEqualTypeOf<{
+          _tag: 'TrialRollback'
+          id: string
+        }>()
+        const failure = yield* Effect.flip(tx)
+        expect(failure).toStrictEqual({ _tag: 'TrialRollback', id })
+        expect(seen).toEqual(['D0/1', 'D1/1'])
+        expect((yield* trial.inspect(db)).pair).toBe('D0/0')
+        const duplicate = db`insert into article_tags values(43,21)`
+        expect((yield* Effect.flip(db.withTransaction(duplicate)))._tag).not.toBe('TrialRollback')
+      }),
+    )
+  })
--- /dev/null
+++ b/apps/realworld/test/drizzle-trial.ts
@@ -0,0 +1,256 @@
+import type { Db } from '@sleekstack/db'
+import { eq, sql } from 'drizzle-orm'
+import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
+import { drizzle } from 'drizzle-orm/sqlite-proxy'
+import * as pg from 'drizzle-orm/pg-core'
+
+const articles = sqliteTable('articles', {
+  id: integer('id').primaryKey(),
+  authorId: integer('author_id').notNull(),
+  description: text('description').notNull(),
+  slug: text('slug').notNull(),
+  title: text('title').notNull(),
+  body: text('body').notNull(),
+  created_at: text('created_at').notNull(),
+  updated_at: text('updated_at').notNull(),
+})
+export const tags = sqliteTable('tags', { id: integer('id').primaryKey() })
+export const links = sqliteTable('article_tags', {
+  articleId: integer('article_id').notNull(),
+  tagId: integer('tag_id').notNull(),
+})
+export const pgArticles = pg.pgTable('articles', {
+  id: pg.integer('id').primaryKey(),
+  authorId: pg.integer('author_id').notNull(),
+  description: pg.text('description').notNull(),
+  slug: pg.text('slug').notNull(),
+  title: pg.text('title').notNull(),
+  body: pg.text('body').notNull(),
+  created_at: pg.text('created_at').notNull(),
+  updated_at: pg.text('updated_at').notNull(),
+})
+export const pgTags = pg.pgTable('tags', { id: pg.integer('id').primaryKey() })
+export const pgLinks = pg.pgTable('article_tags', {
+  articleId: pg.integer('article_id').notNull(),
+  tagId: pg.integer('tag_id').notNull(),
+})
+
+import { drizzle as pgDrizzle } from 'drizzle-orm/pg-proxy'
+export function candidate(postgres: boolean) {
+  let count = 0
+  if (postgres) {
+    const builder = pgDrizzle(async () => {
+      count++
+      throw Error('proxy execution')
+    })
+    const read = builder
+      .select({
+        authorId: sql`${pgArticles.authorId}`.mapWith(pgArticles.authorId).as('authorId'),
+        description: pgArticles.description,
+      })
+      .from(pgArticles)
+      .where(eq(pgArticles.authorId, 7))
+      .limit(1)
+    const write = builder.update(pgArticles).set({ description: 'D1' }).where(eq(pgArticles.id, 42))
+    return { read, write, calls: () => count }
+  }
+  const builder = drizzle(async () => {
+    count++
+    throw Error('proxy execution')
+  })
+  const read = builder
+    .select({
+      authorId: sql`${articles.authorId}`.mapWith(articles.authorId).as('authorId'),
+      description: articles.description,
+    })
+    .from(articles)
+    .where(eq(articles.authorId, 7))
+    .limit(1)
+  const write = builder.update(articles).set({ description: 'D1' }).where(eq(articles.id, 42))
+  return { read, write, calls: () => count }
+}
+
+export function execute(db: Db, statement: { toSQL(): { sql: string; params: unknown[] } }) {
+  const { sql, params } = statement.toSQL()
+  return db.unsafe(sql, params)
+}
+import { Effect, Schema } from 'effect'
+import { desc } from 'drizzle-orm'
+
+export function seedRead(db: Db, b: number) {
+  return Effect.gen(function* () {
+    yield* db`insert into users(id,email,username,password_hash) values(10,'a','A','h'),(11,'c','C','h')`
+    yield* db`insert into articles(id,author_id,slug,title,description,body,created_at,updated_at) values (41,10,'one','First','d1','b1','t','u'),(42,10,'two','Second','d2','b2','t','v'),(43,${b},'control','Other','d3','b3','t','w')`
+    yield* db`insert into tags(id,name) values(20,'z'),(21,'a')`
+    yield* db`insert into article_tags values(42,20),(42,21)`
+    yield* db`insert into follows values(${b},10)`
+    yield* db`insert into favorites values(${b},42)`
+  })
+}
+const flag = Schema.Union([Schema.Boolean, Schema.Literals([0, 1])])
+const nullable = Schema.NullOr(Schema.String)
+const row = Schema.Struct({
+  slug: Schema.String,
+  title: Schema.String,
+  body: Schema.String,
+  description: Schema.String,
+  created_at: Schema.String,
+  updated_at: Schema.String,
+  tags: Schema.String,
+  n: Schema.Int,
+  favorited: flag,
+  following: flag,
+  username: Schema.String,
+  image: nullable,
+  bio: nullable,
+})
+export type Row = { -readonly [K in keyof typeof row.Type]: (typeof row.Type)[K] }
+export function decode(rows: readonly unknown[], counts: unknown) {
+  const [{ n: articlesCount }] = Schema.decodeUnknownSync(Schema.Tuple([Schema.Struct({ n: Schema.Int })]))(counts)
+  const articles = rows.map((value) => {
+    const { created_at, updated_at, tags, n, favorited, following, username, image, bio, ...article } =
+      Schema.decodeUnknownSync(row)(value)
+    const tagList = [...Schema.decodeUnknownSync(Schema.Array(Schema.String))(JSON.parse(tags))].sort()
+    return {
+      ...article,
+      createdAt: created_at,
+      updatedAt: updated_at,
+      tagList,
+      favoritesCount: n,
+      favorited: Boolean(favorited),
+      author: { username, image, bio, following: Boolean(following) },
+    }
+  })
+  return { articles, articlesCount }
+}
+const users = sqliteTable('users', {
+  id: integer('id').primaryKey(),
+  username: text('username').notNull(),
+  image: text('image'),
+  bio: text('bio'),
+})
+const pgUsers = pg.pgTable('users', {
+  id: pg.integer('id').primaryKey(),
+  username: pg.text('username').notNull(),
+  image: pg.text('image'),
+  bio: pg.text('bio'),
+})
+const deny = async (): Promise<never> => {
+  throw Error('proxy execution')
+}
+export function selectPage(
+  postgres: boolean,
+  viewer: number,
+  { author, limit, offset }: { author: string; limit: number; offset: number },
+) {
+  const a = postgres ? pgArticles : articles
+  const u = postgres ? pgUsers : users
+  const agg = postgres ? sql`coalesce(json_agg(t.name),'[]')::text` : sql`json_group_array(t.name)`
+  const fields = {
+    tags: sql<string>`(select ${agg} from tags t join article_tags l on t.id=l.tag_id where l.article_id=${a.id})`.as(
+      'tags',
+    ),
+    n: sql<number>`(select cast(count(*) as integer) from favorites f where f.article_id=${a.id})`.as('n'),
+    favorited: sql<
+      boolean | 0 | 1
+    >`exists(select 1 from favorites f where f.article_id=${a.id} and f.user_id=${viewer})`.as('favorited'),
+    following: sql<
+      boolean | 0 | 1
+    >`exists(select 1 from follows w where w.followed_id=${a.authorId} and w.follower_id=${viewer})`.as('following'),
+  }
+  const count = { n: sql<number>`cast(count(*) as integer)`.as('n') }
+  const join = eq(a.authorId, u.id),
+    filter = eq(u.username, author)
+  if (postgres) {
+    const builder = pgDrizzle(deny)
+    return {
+      rows: builder
+        .select({
+          slug: pgArticles.slug,
+          title: pgArticles.title,
+          body: pgArticles.body,
+          description: pgArticles.description,
+          created_at: pgArticles.created_at,
+          updated_at: pgArticles.updated_at,
+          username: pgUsers.username,
+          image: pgUsers.image,
+          bio: pgUsers.bio,
+          ...fields,
+        })
+        .from(pgArticles)
+        .innerJoin(pgUsers, join)
+        .where(filter)
+        .orderBy(desc(a.created_at), desc(a.id))
+        .limit(limit)
+        .offset(offset),
+      total: builder.select(count).from(pgArticles).innerJoin(pgUsers, join).where(filter),
+    }
+  }
+  const builder = drizzle(deny)
+  return {
+    rows: builder
+      .select({
+        slug: articles.slug,
+        title: articles.title,
+        body: articles.body,
+        description: articles.description,
+        created_at: articles.created_at,
+        updated_at: articles.updated_at,
+        username: users.username,
+        image: users.image,
+        bio: users.bio,
+        ...fields,
+      })
+      .from(articles)
+      .innerJoin(users, join)
+      .where(filter)
+      .orderBy(desc(a.created_at), desc(a.id))
+      .limit(limit)
+      .offset(offset),
+    total: builder.select(count).from(articles).innerJoin(users, join).where(filter),
+  }
+}
+export function seedWrite(db: Db) {
+  return Effect.gen(function* () {
+    yield* db`insert into users(id,email,username,password_hash) values(10,'a','A','h')`
+    yield* db`insert into articles(id,author_id,slug,title,description,body,created_at,updated_at) values(42,10,'target','A','D0','b','t','u'),(43,10,'other','B','control','b','t','u')`
+    yield* db`insert into tags(id,name) values(20,'T'),(21,'other')`
+    yield* db`insert into article_tags values(43,21)`
+  })
+}
+export function inspect(db: Db) {
+  return Effect.gen(function* () {
+    const [{ description, n }] = yield* db<{
+      description: string
+      n: number
+    }>`select description,(select cast(count(*) as integer) from article_tags where article_id=42 and tag_id=20) as n from articles where id=42`
+    const controls =
+      yield* db`select a.id,a.description,l.tag_id from articles a left join article_tags l on a.id=l.article_id where a.id<>42 or l.tag_id<>20 order by a.id,l.tag_id`
+    return { pair: description + '/' + n, controls }
+  })
+}
+export function mixed(
+  db: Db,
+  postgres: boolean,
+  first: 'Drizzle' | 'SQL',
+  outcome: 'commit' | 'rollback',
+  id: string,
+  check: (state: Effect.Success<ReturnType<typeof inspect>>) => void,
+) {
+  const update = postgres
+    ? pgDrizzle(deny).update(pgArticles).set({ description: 'D1' }).where(eq(pgArticles.id, 42))
+    : drizzle(deny).update(articles).set({ description: 'D1' }).where(eq(articles.id, 42))
+  const change = execute(db, update),
+    link = db`insert into article_tags(article_id,tag_id) values(${42},${20})`
+  return db.withTransaction(
+    Effect.gen(function* () {
+      for (const operation of first === 'Drizzle' ? [change, link] : [link, change]) {
+        yield* operation
+        check(yield* inspect(db))
+      }
+      if (outcome === 'rollback')
+        return yield* Effect.fail<{ _tag: 'TrialRollback'; id: string }>({ _tag: 'TrialRollback', id })
+      return id
+    }),
+  )
+}
```
