import { database } from '@sleekstack/db'
import { Cause, Effect, Exit } from 'effect'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { wrap } from '../app/api/_defaults'
import CommentsController from '../app/api/articles/[slug]/comments/route'
import type { NotFound } from '../errors'
import { Articles } from '../modules/articles/services/articles'
import { DraftRepository } from '../modules/articles/services/draft-repository'
import { CommentRepository } from '../modules/comments/services/comment-repository'
import type { Viewer } from '../modules/identity'
import { UserRepository } from '../modules/identity/services/user-repository'
import { Db, DbLive, migrations } from '../modules/shared/services/db'
import { testAppOn } from './support'

const postgresUrl = process.env.CONDUIT_FIELD_TEST_POSTGRES_URL
const legacy = Object.fromEntries(Object.entries(migrations).filter(([key]) => Number(key.split('_')[0]) <= 7))

const runOn =
  (url: string) =>
  <A, E>(effect: Effect.Effect<A, E, Db>) =>
    Effect.runPromise(effect.pipe(Effect.provide(database({ url }))))

const isolatedDatabase = async <A>(url: string | undefined, scenario: (url: string) => Promise<A>): Promise<A> => {
  if (url === undefined) {
    const dir = await mkdtemp(join(tmpdir(), 'conduit-model-fields-'))
    try {
      return await scenario(join(dir, 'conduit.db'))
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }

  const scoped = new URL(url)
  if (!['postgres:', 'postgresql:'].includes(scoped.protocol))
    throw new Error('CONDUIT_FIELD_TEST_POSTGRES_URL must point to a disposable Postgres database')
  const schema = `model_fields_${randomUUID().replaceAll('-', '')}`
  scoped.searchParams.set('options', `-c search_path=${schema} -c timezone=America/Los_Angeles`)
  const admin = runOn(url)
  await admin(Effect.flatMap(Db, (db) => db`CREATE SCHEMA ${db(schema)}`))
  try {
    return await scenario(scoped.href)
  } finally {
    await admin(Effect.flatMap(Db, (db) => db`DROP SCHEMA ${db(schema)} CASCADE`))
  }
}

const earlier = '2024-02-29T00:00:00.001Z'
const later = '2024-02-29T00:00:00.002Z'
const edited = '2024-02-29T01:02:03.456Z'
const tags = ['"quoted"', "it's a tag", '🪴', '"quoted"']
const legacyTags = JSON.stringify(tags, null, 2)
const legacyTitle = 'x'.repeat(300)

const seedLegacy = Effect.gen(function* () {
  const db = yield* Db
  yield* db`INSERT INTO users (id, username, email, password_hash) VALUES
    (11, 'writer', 'writer@conduit.test', 'unused'), (12, 'reader', 'reader@conduit.test', 'unused')`
  yield* db`INSERT INTO articles (id, slug, author_id, title, description, body, created_at, updated_at)
    VALUES (21, 'legacy', 11, ${legacyTitle}, 'd', 'b', ${earlier}, ${earlier})`
  yield* db`INSERT INTO comments (id, article_id, author_id, body, created_at, updated_at) VALUES
    (32, 21, 12, 'earlier', ${earlier}, ${edited}), (31, 21, 11, 'later', ${later}, ${later})`
  yield* db`INSERT INTO drafts (author_id, target, article_id, title, description, body, tag_list, updated_at, revision)
    VALUES (11, 'legacy', 21, 'edit', 'd', 'b', ${legacyTags}, ${earlier}, 'edit-1'),
           (11, '', NULL, 'new', 'd', 'b', '[]', ${later}, 'new-1')`
})

const history = Effect.flatMap(
  Db,
  (db) => db<{ migration_id: number; name: string; applied_at: string }>`
  SELECT migration_id, name, CAST(created_at AS TEXT) AS applied_at
  FROM effect_sql_migrations ORDER BY migration_id`,
)

const fieldColumns = Effect.gen(function* () {
  const db = yield* Db
  const columns = []
  for (const [table, fields] of [
    ['comments', ['created_at', 'updated_at']],
    ['drafts', ['tag_list']],
    ['users', ['weekly_digest']],
  ] as const) {
    const rows = yield* db.onDialectOrElse({
      pg: () => db<{ name: string; type: string; required: boolean; default_value: string | null }>`
        SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS required,
               pg_get_expr(d.adbin, d.adrelid) AS default_value
        FROM pg_attribute a LEFT JOIN pg_attrdef d ON (d.adrelid, d.adnum) = (a.attrelid, a.attnum)
        WHERE a.attrelid = to_regclass(${table}) ORDER BY a.attnum`,
      orElse: () => db<{ name: string; type: string; required: number; default_value: string | null }>`
        SELECT name, lower(type) AS type, "notnull" AS required, dflt_value AS default_value
        FROM pragma_table_info(${table}) ORDER BY cid`,
    })
    for (const row of rows) {
      if (fields.some((name) => name === row.name)) columns.push({ table, ...row, required: Boolean(row.required) })
    }
  }
  return columns
})

const commentKeys = Effect.flatMap(Db, (db) => db`SELECT id, article_id, author_id FROM comments ORDER BY id`)
const legacyComments = Effect.flatMap(Db, (db) =>
  db<{
    id: number
    body: string
    createdAt: string
    updatedAt: string
    username: string
    bio: string | null
    image: string | null
  }>`
  SELECT c.id, c.body, c.created_at AS "createdAt", c.updated_at AS "updatedAt", u.username, u.bio, u.image
  FROM comments c JOIN users u ON u.id = c.author_id WHERE c.article_id = 21
  ORDER BY c.created_at DESC, c.id DESC`.pipe(
    Effect.map((rows) => ({
      comments: rows.map(({ username, bio, image, ...comment }) => ({
        ...comment,
        author: { username, bio, image, following: false },
      })),
    })),
  ),
)
const draftKeys = Effect.flatMap(
  Db,
  (db) => db`SELECT author_id, target, article_id, revision FROM drafts ORDER BY target`,
)

const legacyState = Effect.gen(function* () {
  const db = yield* Db
  return {
    history: yield* history,
    columns: yield* fieldColumns,
    comments: yield* db`SELECT * FROM comments ORDER BY id`,
    drafts: yield* db`SELECT * FROM drafts ORDER BY target`,
    users: yield* db`SELECT * FROM users ORDER BY id`,
  }
})

const bootLegacy = (url: string) =>
  Effect.runPromise(seedLegacy.pipe(Effect.provide(database({ url, migrations: legacy }))))

for (const [dialect, url] of [
  ['SQLite', undefined],
  ['Postgres', postgresUrl],
] as const) {
  describe.skipIf(dialect === 'Postgres' && !url)(dialect, () => {
    it('upgrades populated 0007, preserving REST strings, keys, tags and the enabled digest default', async () => {
      const upgraded = await isolatedDatabase(url, async (url) => {
        await bootLegacy(url)
        const run = runOn(url)
        const before = await run(Effect.all({ history, commentKeys, legacyComments, draftKeys }))
        expect(before.history.map(({ migration_id }) => migration_id)).toEqual([1, 2, 3, 4, 5, 6, 7])

        const columns = await Effect.runPromise(
          Effect.gen(function* () {
            const db = yield* Db
            const get = CommentsController.run('GET')({ params: { slug: 'legacy' } }) as Effect.Effect<
              unknown,
              NotFound,
              Articles | CommentRepository | Viewer
            >
            const response = yield* wrap(
              get.pipe(
                Effect.provideService(Articles, yield* Articles),
                Effect.provideService(CommentRepository, yield* CommentRepository),
                Effect.map((body) => Response.json(body)),
              ),
              new Request('http://conduit.test/api/articles/legacy/comments'),
            )
            expect(response.status).toBe(200)
            expect(yield* Effect.promise(() => response.json())).toEqual(before.legacyComments)
            expect(before.legacyComments.comments.map(({ id }) => id)).toEqual([31, 32])
            expect(yield* commentKeys).toEqual(before.commentKeys)
            expect(yield* draftKeys).toEqual(before.draftKeys)
            const drafts = yield* DraftRepository
            expect((yield* drafts.get({ authorId: 11, target: 'legacy' }))?.tagList).toEqual(tags)
            expect((yield* drafts.get({ authorId: 11, target: '' }))?.tagList).toEqual([])
            if (dialect === 'SQLite')
              expect(yield* db`SELECT tag_list FROM drafts WHERE target = 'legacy'`).toEqual([
                { tag_list: JSON.stringify(tags) },
              ])
            expect(yield* db`SELECT title FROM articles WHERE id = 21`).toEqual([{ title: legacyTitle }])

            const users = yield* UserRepository
            expect((yield* users.get({ id: 11 }))?.weeklyDigest).toBe(true)
            yield* db`INSERT INTO users (id, username, email, password_hash)
            VALUES (13, 'new', 'new@conduit.test', 'unused')`
            expect((yield* users.get({ id: 13 }))?.weeklyDigest).toBe(true)
            return yield* fieldColumns
          }).pipe(Effect.provide(testAppOn(url))),
        )
        const pg = dialect === 'Postgres'
        expect(columns).toEqual([
          {
            table: 'comments',
            name: 'created_at',
            type: pg ? 'timestamp(3) with time zone' : 'text',
            required: true,
            default_value: null,
          },
          {
            table: 'comments',
            name: 'updated_at',
            type: pg ? 'timestamp(3) with time zone' : 'text',
            required: true,
            default_value: null,
          },
          { table: 'drafts', name: 'tag_list', type: pg ? 'jsonb' : 'text', required: true, default_value: null },
          {
            table: 'users',
            name: 'weekly_digest',
            type: pg ? 'boolean' : 'integer',
            required: true,
            default_value: pg ? 'true' : '1',
          },
        ])
        const applied = await run(history)
        expect(applied).toHaveLength(8)
        expect(applied.slice(0, 7)).toEqual(before.history)
        expect(applied[7]).toMatchObject({ migration_id: 8, name: 'model_fields' })
        expect(await Effect.runPromise(history.pipe(Effect.provide(DbLive(url))))).toEqual(applied)
        return columns
      })
      await isolatedDatabase(url, async (freshUrl) => {
        expect(await Effect.runPromise(fieldColumns.pipe(Effect.provide(DbLive(freshUrl))))).toEqual(upgraded)
      })
    })

    it.each([
      ['an invalid date', 'updated_at', '2023-02-29T01:02:03.456Z', /comments\.updated_at.*id=32/],
      ['a noncanonical date', 'created_at', '2024-02-28T19:00:00.001-05:00', /comments\.created_at.*id=32/],
      ['a bad tag shape', 'tag_list', '["private", 7]', /drafts\.tag_list.*author_id=11.*target="legacy"/],
      ['malformed tag JSON', 'tag_list', '["private",', /drafts\.tag_list.*author_id=11.*target="legacy"/],
      ['a nonportable tag', 'tag_list', '["private\\u0000"]', /drafts\.tag_list.*author_id=11.*target="legacy"/],
    ] as const)('refuses %s without changing legacy data, columns or history', async (_, field, value, error) => {
      await isolatedDatabase(url, async (url) => {
        await bootLegacy(url)
        const run = runOn(url)
        await run(
          Effect.flatMap(Db, (db) =>
            field === 'tag_list'
              ? db`UPDATE drafts SET tag_list = ${value} WHERE author_id = 11 AND target = 'legacy'`
              : db`UPDATE comments SET ${db(field)} = ${value} WHERE id = 32`,
          ),
        )
        const before = await run(legacyState)
        const result = await Effect.runPromiseExit(Effect.provide(Effect.void, DbLive(url)))
        expect(Exit.isFailure(result)).toBe(true)
        if (Exit.isFailure(result)) {
          const message = Cause.pretty(result.cause)
          expect(message).toMatch(error)
          expect(message).not.toContain(value)
          expect(message).not.toContain('private')
        }
        expect(await run(legacyState)).toEqual(before)
      })
    })
  })
}
