# 032: Drizzle with Effect 4

**Incomplete. Retain the current SQL. Keep 10.2, 10.3 and 10.4 closed.** No story ran. The SQLite probe shows that one compiled update participated in a `Db` transaction. It does not show article parity, mixed-write safety, Postgres compatibility or native Effect support. No adoption or rollout is authorized.

## Run and controls

2026-12-13, HEAD `87d8aeab30b7c17bc6d448addd4e7de40eeb32d8` plus existing local changes. [Roadmap](../../ROADMAP.md) 1.20 and 4.1 are recorded as done. Only the SQLite baseline was rechecked. Node 22.20.0, pnpm 11.1.3, TypeScript 5.9.3, Vitest 4.1.12, `@sleekstack/db` 0.0.1, `effect` and `@effect/sql-pg` 4.2.1, `node:sqlite` 3.50.4. Postgres 17 required, not observed.

All executable checks used [sqlite_run](quickstart.md#t001-guard-every-command) with both URLs empty. No service approval was supplied. No Postgres command, URL inspection, destructive test or live connection. `dist/` under this spec held disposable source copies, local dependency links, caches and temporary files. Commands below omit the path to installed binaries. They are scoped substitutes, not a clean workspace build.

- Before trial: `vitest run --root packages/db src/__tests__/sqlite.test.ts --reporter=verbose --no-cache` passed 3/3 including file persistence under scratch and two in-memory tests. `vitest run --root apps/realworld test/postgres.test.ts -t '^SQLite ' --reporter=verbose --no-cache` passed the in-memory tagged article round trip, skipped Postgres. Used existing package outputs, no app boot. Skipped Turbo build and both Postgres baselines.
- T003 substitute: verified [0.45.4 metadata](https://registry.npmjs.org/drizzle-orm/0.45.4), `./sqlite-proxy` and `./pg-proxy` exports and archive SHA-512 `NiM1YZpJ2UxyeE67DpDDZ+Tsw4YLX3trSlkNT7Tm9eKoUNb1LvaAaQzXgYQsWs+AQ9TUmmwMmBOCXuqqxUWKKQ==`. Extracted only into scratch `node_modules`. No install scripts, manifest pin or lockfile delta. Exports do not prove execution.
- T004: separate scratch architecture test. Initial config path was incorrect; running from scratch root also caught the staged helper outside test scope. From the app copy, `vitest run --config ../../packages/db/vitest.config.ts test/trial-boundary.test.ts --no-cache --reporter=verbose` passed 1/1 after placing the helper in test scope. It rejected both forbidden samples and found no matching imports in copied production sources.

## SQLite

**S: blocked at T007.** [Turbo typecheck](../../turbo.json) requires dependency builds. The forced workspace run would write outside the permitted area. Direct checks cannot replace it. The isolated package probe also needed a wider TypeScript root to include the copied Conduit Migration and helper. No SQLite story setup, focused runs or retries.

`vitest run --root packages/db src/__tests__/drizzle-trial.test.ts -t 'SQLite Drizzle probe' --no-cache --reporter=verbose` first failed to resolve the absent helper as expected. With the helper, 1/1 passed in 23 ms (5 s limit). The [initial Migration](../../apps/realworld/modules/shared/services/migrations/0001_init.ts) ran on `:memory:`. One scoped [Db](../../packages/db/src/sqlite.ts), user 7, article 42. The proxy built statements only. `db.unsafe` received `toSQL().sql` and `.params` unchanged. Sanitized output:

```text
select "author_id" as "authorId", "description" from "articles" where "articles"."author_id" = ? limit ?
[7, 1] => [{authorId: 7, description: 'D0'}]
update "articles" set "description" = ? where "articles"."id" = ?
['D1', 42] => raw inside D1; TrialRollback id=probe; raw outside D0; proxy calls 0
```

This is one write, not a mixed transaction. No story failure tag is inferred from `probe`.

## Postgres

**P: blocked before preflight.** No explicit approval of a fresh disposable local Postgres 17 service owning both CI databases. No probe, baseline or story ran. Table declarations are not executable evidence. A URL alone is insufficient. A future authorized run must first satisfy all [preflight checks](quickstart.md#t001-guard-every-command), including distinct decoded targets and no overrides.

## Case register

Each key is dialect plus scenario or first writer and outcome. Last column links to the blocker, not to an observed result. `none` means no observation or tag. Planned [fixtures](data-model.md), not seeded:

- Viewer B follows A and favorites one of A's two tied articles. Compare the entire decoded ordered list and pre-page count to [articles.list](../../apps/realworld/modules/articles/services/articles.ts) with the same page (limit 2, offset 0). A: descending id, tagged and untagged, exclude B. C: empty. No first difference can be reported.
- Each fresh article starts at D0 with zero links to T. Drizzle first gives D1/0, SQL first D0/1, then D1/1 inside. Expect D1/1 after commit or D0/0 after failure, controls unchanged. Rollback requires `TrialRollback` with the exact row key outside the transaction.

| Dialect | Read | First | Outcome | Expected outside | Observed | Failure tag/id | Status | Evidence/blocker |
|---|---|---|---|---|---|---|---|---|
| SQLite | A | - | - | exact A/2 | none | none | untested | [S](#sqlite) |
| SQLite | C | - | - | exact []/0 | none | none | untested | [S](#sqlite) |
| SQLite | - | Drizzle | commit | D1/1 | none | none | untested | [S](#sqlite) |
| SQLite | - | Drizzle | rollback | D0/0 + TrialRollback | none | none | untested | [S](#sqlite) |
| SQLite | - | SQL | commit | D1/1 | none | none | untested | [S](#sqlite) |
| SQLite | - | SQL | rollback | D0/0 + TrialRollback | none | none | untested | [S](#sqlite) |
| Postgres | A | - | - | exact A/2 | none | none | untested | [P](#postgres) |
| Postgres | C | - | - | exact []/0 | none | none | untested | [P](#postgres) |
| Postgres | - | Drizzle | commit | D1/1 | none | none | untested | [P](#postgres) |
| Postgres | - | Drizzle | rollback | D0/0 + TrialRollback | none | none | untested | [P](#postgres) |
| Postgres | - | SQL | commit | D1/1 | none | none | untested | [P](#postgres) |
| Postgres | - | SQL | rollback | D0/0 + TrialRollback | none | none | untested | [P](#postgres) |

## Verification

T007 and T020: `tsc --noEmit -p packages/db --rootDir .` and `tsc --noEmit -p apps/realworld` passed in scratch, including the inferred select type. An invalid auxiliary pnpm invocation returned command not found and did not run a check. `pnpm --dir apps/realworld exec node node_modules/sleekstack/bin/cli.js check` passed with Jiti disk caching disabled. No forced Turbo typecheck or full verification. T008 to T018 excluded before setup by [the gate](quickstart.md#t007-compatibility-before-either-story).

[Decision contract](contracts/interface.md): 0/4 exact reads, 0/8 verified writes, 0/4 confirmed story failures. Missing evidence is incomplete, not a mismatch. Reject a mismatch even if other rows are absent. Next: use an authorized disposable workspace for the full type checks and per-driver probes. Enable only passing dialects. Only complete passing evidence permits **consideration** of the tested builder path.

T019: Checked all 12 unique keys and local links. In-memory mutations: missing row remained incomplete; duplicate key invalidated the register; wrong persisted state, tag or case id each triggered rejection. No mutation was saved.

## Scratch trial diff

Evidence only. Paths below refer to the discarded copies. No package or app patch was applied to the workspace.

~~~diff
--- /dev/null
+++ apps/realworld/test/trial-boundary.test.ts
@@ -0,0 +1,20 @@
+import { readdirSync, readFileSync } from 'node:fs'
+import { join } from 'node:path'
+import { expect, it } from 'vitest'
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
+          if (!['node_modules','test','__tests__','dist'].includes(entry.name)) check(path)
+        } else if (/\.[cm]?[jt]sx?$/.test(path)) expect(readFileSync(path, 'utf8'), path).not.toMatch(forbidden)
+      }
+    }
+    check(root)
+  }
+})
--- /dev/null
+++ packages/db/src/__tests__/drizzle-trial.test.ts
@@ -0,0 +1,35 @@
+import { Effect } from 'effect'
+import { it, expect, expectTypeOf } from 'vitest'
+import { Db, sqlite } from '../index'
+import init from '../../../../apps/realworld/modules/shared/services/migrations/0001_init'
+import { candidate, execute } from '../../../../apps/realworld/test/drizzle-trial'
+
+it('SQLite Drizzle probe', async () => {
+  const { read, write, calls } = candidate()
+  expectTypeOf<Awaited<typeof read>>().toEqualTypeOf<{authorId:number; description:string}[]>()
+  expect(read.toSQL().sql).toContain('as "authorId"')
+  expect(read.toSQL().sql.match(/\?/g)).toHaveLength(2)
+  expect(read.toSQL().params).toEqual([7, 1])
+  expect(write.toSQL().sql).toMatch(/set "description" = \? where .*"id" = \?$/)
+  expect(write.toSQL().params).toEqual(['D1', 42])
+  console.log(read.toSQL(), write.toSQL())
+  await Effect.runPromise(Effect.gen(function* () {
+    const db = yield* Db
+    yield* db`INSERT INTO users (id,email,username,password_hash) VALUES (7,'fixture','A','fixture')`
+    yield* db`INSERT INTO articles (id,author_id,slug,title,description,body,created_at,updated_at) VALUES (42,7,'a','A','D0','b','t','t')`
+    const raw = () => db`SELECT description FROM articles WHERE id = 42`
+    expect(yield* execute(db, read)).toEqual([{authorId:7,description:'D0'}])
+    const error = yield* Effect.flip(db.withTransaction(Effect.gen(function* () {
+      yield* execute(db, write)
+      const inside = yield* raw()
+      expect(inside).toEqual([{description:'D1'}])
+      console.log('inside', inside)
+      return yield* Effect.fail({_tag:'TrialRollback',id:'probe'} as const)
+    })))
+    expect(error).toEqual({_tag:'TrialRollback',id:'probe'})
+    const after = yield* raw()
+    expect(after).toEqual([{description:'D0'}])
+    console.log(error, 'after', after, 'proxy calls', calls())
+    expect(calls()).toBe(0)
+  }).pipe(Effect.provide(sqlite({filename:':memory:',migrations:{'0001_init':init}}))))
+}, 5000)
--- /dev/null
+++ apps/realworld/test/drizzle-trial.ts
@@ -0,0 +1,35 @@
+import type { Db } from '@sleekstack/db'
+import { eq, sql } from 'drizzle-orm'
+import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
+import { drizzle } from 'drizzle-orm/sqlite-proxy'
+import * as pg from 'drizzle-orm/pg-core'
+
+const articles = sqliteTable('articles', {
+  id: integer('id').primaryKey(), authorId: integer('author_id').notNull(), description: text('description').notNull(),
+})
+export const tags = sqliteTable('tags', {id: integer('id').primaryKey()})
+export const links = sqliteTable('article_tags', {
+  articleId: integer('article_id').notNull(), tagId: integer('tag_id').notNull(),
+})
+export const pgArticles = pg.pgTable('articles', {
+  id: pg.integer('id').primaryKey(), authorId: pg.integer('author_id').notNull(), description: pg.text('description').notNull(),
+})
+export const pgTags = pg.pgTable('tags', {id: pg.integer('id').primaryKey()})
+export const pgLinks = pg.pgTable('article_tags', {
+  articleId: pg.integer('article_id').notNull(), tagId: pg.integer('tag_id').notNull(),
+})
+
+export function candidate() {
+  let count = 0
+  const builder = drizzle(async () => { count++; throw Error('proxy execution') })
+  const read = builder.select({
+    authorId: sql`${articles.authorId}`.mapWith(articles.authorId).as('authorId'), description: articles.description,
+  }).from(articles).where(eq(articles.authorId,7)).limit(1)
+  const write = builder.update(articles).set({description:'D1'}).where(eq(articles.id,42))
+  return { read, write, calls: () => count }
+}
+
+export function execute(db: Db, statement: {toSQL(): {sql:string; params:unknown[]}}) {
+  const {sql, params} = statement.toSQL()
+  return db.unsafe(sql, params)
+}
~~~

## Cleanup

T021: Removed the scratch helper, tests and extracted dependency. Repeated the same guarded baselines: db 3/3 passed, Conduit SQLite 1/1 passed, Postgres skipped. The same build and service restrictions applied. Removed the entire ignored scratch directory, including temporary SQLite files and caches. No changes to production SQL, Migrations, local defaults, manifests or lockfile from this evaluation. Both gates remain blocked.
