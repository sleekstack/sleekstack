import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { database, Db, type Migration, migrationsFrom } from '@sleekstack/db'
import { generateDrizzleJson, generateSQLiteDrizzleJson } from 'drizzle-kit/api'
import { Effect } from 'effect'
import { afterEach, expect, it } from 'vitest'
import { pgSchema, sqliteSchema } from '../modules/shared/services/article-schema'
import { migrations } from '../modules/shared/services/db'

it('models the migrated user, follow and article constraints through 0007 in both Kit snapshots', async () => {
  const sqlite = (await generateSQLiteDrizzleJson(sqliteSchema)).tables
  const pg = generateDrizzleJson(pgSchema).tables
  for (const column of ['username', 'email']) {
    expect(sqlite.users.columns[column].type.toLowerCase()).toBe('text collate nocase')
    expect(pg['public.users'].columns[column].type).toBe('citext')
  }
  for (const follows of [sqlite.follows, pg['public.follows']]) {
    const check = follows.checkConstraints.follows_check.value.replaceAll('"', '')
    expect(check).toMatch(/follower_id <> (?:follows\.)?followed_id/)
  }
  for (const articles of [sqlite.articles, pg['public.articles']]) {
    for (const column of ['cover_width', 'cover_height']) {
      expect(articles.columns[column]).toMatchObject({ type: 'integer', notNull: false })
    }
  }
  expect(sqlite.articles.indexes.articles_feed.columns).toEqual(['"created_at" DESC', '"id" DESC'])
  expect(pg['public.articles'].indexes.articles_feed.columns).toMatchObject([
    { expression: 'created_at', asc: false, nulls: 'first' },
    { expression: 'id', asc: false, nulls: 'first' },
  ])
})

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function fixture() {
  // Keep Node package resolution, but never stage a test Migration in the application's glob.
  const root = mkdtempSync(join(process.cwd(), '.migration-'))
  roots.push(root)
  const services = 'modules/shared/services'
  const history = join(root, services, 'migrations')
  const schema = join(root, services, 'article-schema.ts')
  const pending = join(root, 'drizzle/pending')
  cpSync(join(services, 'migrations'), history, { recursive: true })
  cpSync(join(services, 'article-schema.ts'), schema)
  for (const file of ['baseline.json', 'generate.ts']) {
    cpSync(join('drizzle', file), join(root, 'drizzle', file))
  }
  const original = readFileSync(schema, 'utf8')
  const edit = (change: (source: string) => string) => writeFileSync(schema, change(original))
  const add = () =>
    edit((s) => s.replaceAll(/cover_height: (sqlite|pg)\.integer\(\),/g, '$&\n      review_note: $1.text(),'))
  const run = () =>
    spawnSync(process.execPath, ['--experimental-strip-types', 'drizzle/generate.ts'], { cwd: root, encoding: 'utf8' })
  const generate = () => {
    const result = run()
    expect(result.status, result.stderr).toBe(0)
    return result.stdout
  }
  return { root, history, pending, edit, add, run, generate }
}

const nextId = Math.max(...Object.keys(migrations).map((key) => Number(key.split('_')[0]))) + 1
const file = `${String(nextId).padStart(4, '0')}_add_review_note.ts`
it('stages only the requested Kit statements after the existing history and refuses overwrite', () => {
  const f = fixture()
  expect(f.generate()).toMatch(/no change/i)
  expect(existsSync(f.pending)).toBe(false)
  const before = readdirSync(f.history).map((name) => readFileSync(join(f.history, name), 'utf8'))
  f.add()
  expect(f.generate()).toContain(file)
  expect(readdirSync(f.pending).sort()).toEqual([file, 'baseline.json'])
  const path = join(f.pending, file)
  const proposal = readFileSync(path, 'utf8')
  expect(proposal.match(/ALTER TABLE/g)).toHaveLength(2)
  expect(proposal).toContain('ALTER TABLE `articles` ADD `review_note` text;')
  expect(proposal).toContain('ALTER TABLE "articles" ADD COLUMN "review_note" text;')
  expect(proposal).not.toMatch(/DROP|CREATE|DELETE|drizzle-kit/i)
  writeFileSync(path, 'under review')
  expect(f.run().status).not.toBe(0)
  expect(readFileSync(path, 'utf8')).toBe('under review')
  expect(readdirSync(f.history).map((name) => readFileSync(join(f.history, name), 'utf8'))).toEqual(before)
})

it('numbers after the largest Migration id even when the history has gaps', () => {
  const f = fixture()
  writeFileSync(join(f.history, `${nextId + 1000}_later.ts`), '')
  f.add()
  expect(f.generate()).toContain(`${nextId + 1001}_add_review_note.ts`)
})

it('requires manual review for removals, required fields and mismatched definitions', () => {
  const f = fixture()
  for (const change of [
    (s: string) => s.replaceAll(/cover_height: .*?,/g, ''),
    (s: string) => s.replaceAll(/cover_height: (sqlite|pg)\.integer\(\),/g, '$& review_note: $1.text().notNull(),'),
    (s: string) => s.replace('cover_height: sqlite.integer(),', '$& review_note: sqlite.text(),'),
  ]) {
    f.edit(change)
    const result = f.run()
    expect(result.status).not.toBe(0)
    expect(result.stderr).toMatch(/manual review/i)
    expect(existsSync(f.pending)).toBe(false)
  }
})

const pg = process.env.CONDUIT_MIGRATION_TEST_POSTGRES_URL
for (const driver of ['SQLite', 'Postgres']) {
  it.skipIf(driver === 'Postgres' && !pg)(
    driver + ' upgrades populated articles once through the generated Migration',
    async () => {
      const f = fixture()
      const url = driver === 'SQLite' ? join(f.root, 'test.db') : pg!
      if (driver === 'Postgres') expect(url).toMatch(/^postgres:\/\/postgres@127\.0\.0\.1:\d+\/conduit035$/)
      const history = { ...migrations }
      const boot = <A, E>(task: Effect.Effect<A, E, Db>) =>
        Effect.runPromise(Effect.provide(task, database({ url, migrations: history })))
      await boot(
        Effect.gen(function* () {
          const sql = yield* Db
          yield* sql`INSERT INTO users (email,username,password_hash) VALUES ('a@x.io','a','x'),('b@x.io','b','y')`
          yield* sql`INSERT INTO articles (slug,title,description,body,author_id,created_at,updated_at,views,cover_key,editor_id,cover_width,cover_height) VALUES
        ('first','A','one','alpha',1,'2025','2026',9,'cover','editor',400,300),
        ('second','B','two','beta',2,'2024','2025',2,NULL,'other',NULL,NULL)`
          yield* sql`INSERT INTO tags (name) VALUES ('red'),('blue')`
          yield* sql`INSERT INTO article_tags VALUES (1,1),(1,2)`
        }),
      )
      const read = Effect.gen(function* () {
        const sql = yield* Db
        return {
          articles: yield* sql`SELECT * FROM articles ORDER BY id`,
          authors: yield* sql`SELECT * FROM users ORDER BY id`,
          tags: yield* sql`SELECT * FROM tags ORDER BY id`,
          links: yield* sql`SELECT * FROM article_tags ORDER BY article_id,tag_id`,
          log: yield* sql`SELECT migration_id,name FROM effect_sql_migrations ORDER BY migration_id`,
        }
      })
      const before = await boot(read)
      await boot(
        Effect.gen(function* () {
          const sql = yield* Db
          expect(yield* sql`SELECT id FROM users WHERE email = 'A@X.IO' AND username = 'A'`).toEqual([{ id: 1 }])
          yield* sql`INSERT INTO follows (follower_id, followed_id) VALUES (1, 1)`.pipe(Effect.flip)
          const [feed] = yield* sql.onDialectOrElse({
            pg: () =>
              sql<{
                ddl: string
              }>`SELECT indexdef AS ddl FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'articles_feed'`,
            orElse: () =>
              sql<{
                ddl: string
              }>`SELECT sql AS ddl FROM sqlite_schema WHERE type = 'index' AND name = 'articles_feed'`,
          })
          expect(feed.ddl).toMatch(/\(created_at DESC, id DESC\)/i)
        }),
      )
      expect(f.generate()).toMatch(/no change/i)
      expect(existsSync(f.pending)).toBe(false)
      f.add()
      f.generate()
      expect(await boot(read)).toEqual(before)
      const target = join(f.history, file)
      renameSync(join(f.pending, file), target)
      renameSync(join(f.pending, 'baseline.json'), join(f.root, 'drizzle/baseline.json'))
      rmSync(f.pending, { recursive: true })
      const change: Migration = (await import(/* @vite-ignore */ target)).default
      Object.assign(history, migrationsFrom({ [target]: change }))
      const upgraded = await boot(read)
      expect(upgraded).toEqual({
        ...before,
        articles: before.articles.map((a) => ({ ...a, review_note: null })),
        log: [...before.log, { migration_id: nextId, name: 'add_review_note' }],
      })
      expect(f.generate()).toMatch(/no change/i)
      expect(existsSync(f.pending)).toBe(false)
      await boot(
        Effect.gen(function* () {
          const sql = yield* Db
          yield* sql`INSERT INTO articles (slug,title,description,body,author_id,created_at,updated_at,review_note) VALUES ('third','C','three','gamma',2,'2026','2026','approved')`
        }),
      )
      const replay = await boot(read)
      expect(replay.log).toEqual(upgraded.log)
      expect(replay.articles.slice(0, 2)).toEqual(upgraded.articles)
      expect(replay.articles[2]).toMatchObject({ id: 3, review_note: 'approved' })
    },
  )
}
