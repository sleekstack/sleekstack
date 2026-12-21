import { database, Db } from '@sleekstack/db'
import { randomUUID } from 'node:crypto'
import { Effect, Exit, Layer, Schema } from 'effect'
import { Statement } from 'effect/sql'
import { describe, expect, it } from 'vitest'
import { type Database, field, Model } from '../index'
import { migrationOf, snapshotOf } from '../migrations'
import { many, one, Repository, through } from '../server'

class OpsUser extends Model<OpsUser>()('ops_users', {
  id: field.id(),
  name: field.text({ unique: true, nocase: true }),
  score: field.integer({ default: 0 }),
  bonus: field.integer({ null: true }),
  active: field.boolean({ default: true }),
  seenAt: field.datetime({ null: true }),
  meta: field.json(Schema.Struct({ in: Schema.Array(Schema.String) }), { null: true }),
}) {}
class OpsLink extends Model<OpsLink>()(
  'ops_links',
  {
    userId: field.foreignKey(OpsUser, { onDelete: 'cascade' }),
    label: field.text(),
    note: field.text({ default: '' }),
    rank: field.integer({ null: true }),
  },
  {
    primaryKey: ['userId', 'label'],
    indexes: { ops_links_rank: { fields: ['userId', ['rank', 'desc']], unique: true } },
    checks: { ops_links_rank_check: 'rank >= 0' },
  },
) {}
class OpsTag extends Model<OpsTag>()('ops_tags', { id: field.id(), name: field.text({ unique: true, max: 10 }) }) {}
class OpsUserTag extends Model<OpsUserTag>()(
  'ops_user_tags',
  { userId: field.foreignKey(OpsUser, { onDelete: 'cascade' }), tagId: field.foreignKey(OpsTag) },
  { primaryKey: ['userId', 'tagId'] },
) {}
const models = { OpsUser, OpsLink, OpsTag, OpsUserTag }
type Tables = Database<typeof models>

class Users extends Repository<Users, Tables>()(OpsUser, undefined, {
  models,
  // The targets are functions, so a relation may name a Model declared after this one.
  relations: {
    links: many(() => OpsLink, 'userId'),
    tags: through(
      () => OpsUserTag,
      'userId',
      'tagId',
      () => OpsTag,
    ),
  },
}) {}
class Tags extends Repository<Tags, Tables>()(OpsTag, undefined, { models }) {}
class UserTags extends Repository<UserTags, Tables>()(OpsUserTag, undefined, { models }) {}
class Links extends Repository<Links, Tables>()(OpsLink, undefined, {
  models,
  relations: { user: one(() => OpsUser, 'userId') },
}) {}

const dies = (effect: Effect.Effect<unknown, unknown>) => Effect.map(Effect.exit(effect), Exit.hasDies)
const ids = (rows: ReadonlyArray<{ readonly id: number }>) => rows.map((row) => row.id).sort((a, b) => a - b)

const databases = [
  ['SQLite', ':memory:'],
  ['Postgres', process.env.TEST_POSTGRES_URL],
] as const

// The tables are committed, so a write outside a transaction can be checked. On Postgres they live in a schema of
// their own, dropped after each case, since other packages' tests share the database.
const verify = async (url: string, scenario: Effect.Effect<void, unknown, Db | Users | Links | Tags | UserTags>) => {
  const schema = `ops_${randomUUID().replaceAll('-', '')}`
  const admin = (sql: string) =>
    Effect.runPromise(
      Effect.provide(
        Effect.flatMap(Db, (db) => db.unsafe(sql)),
        database({ url }),
      ),
    )
  let scoped = url
  if (url !== ':memory:') {
    await admin(`CREATE SCHEMA ${schema}`)
    const withPath = new URL(url)
    withPath.searchParams.set('options', `-c search_path=${schema},public`)
    scoped = withPath.href
  }
  try {
    await Effect.runPromise(
      Effect.gen(function* () {
        const db = yield* Db
        const users = yield* Users
        for (const statement of migrationOf({}, snapshotOf(models))![users.dialect]) yield* db.unsafe(statement)
        yield* scenario
      }).pipe(
        Effect.provide(
          Layer.mergeAll(Users.Default, Links.Default, Tags.Default, UserTags.Default).pipe(
            Layer.provideMerge(database({ url: scoped })),
          ),
        ),
      ),
    )
  } finally {
    if (url !== ':memory:') await admin(`DROP SCHEMA ${schema} CASCADE`)
  }
}

const seed = Effect.gen(function* () {
  const users = yield* Users
  const ann = yield* users.create({ name: 'ann', score: 1, seenAt: '2026-01-01T00:00:00.000Z', meta: { in: ['x'] } })
  const bob = yield* users.create({ name: 'Bob', score: 2, seenAt: '2026-01-02T03:00:00+03:00' })
  const cy = yield* users.create({ name: 'cy', score: 3, active: false })
  return { ann: ann.id, bob: bob.id, cy: cy.id }
})

describe.each(databases)('%s', (_, url) => {
  it.skipIf(!url)('filters by comparisons and counts', async () => {
    await verify(
      url!,
      Effect.gen(function* () {
        const users = yield* Users
        const { ann, bob, cy } = yield* seed
        const match = (where: Parameters<typeof users.filter>[0]) => Effect.map(users.filter(where), ids)
        expect(yield* match({ score: { gt: 1 } })).toEqual([bob, cy])
        expect(yield* match({ score: { gte: 2, lt: 3 } })).toEqual([bob])
        expect(yield* match({ score: { lte: 1 } })).toEqual([ann])
        expect(yield* match({ score: { ne: 2 } })).toEqual([ann, cy])
        expect(yield* match({ score: { eq: 2 } })).toEqual([bob])
        expect(yield* match({ score: { in: [1, 3, 3] } })).toEqual([ann, cy])
        expect(yield* match({ score: { notIn: [1] } })).toEqual([bob, cy])
        expect(yield* match({ score: { in: [] } })).toEqual([])
        expect(yield* match({ score: { notIn: [] } })).toEqual([ann, bob, cy])
        expect(yield* match({ bonus: null })).toEqual([ann, bob, cy])
        expect(yield* match({ seenAt: { ne: null } })).toEqual([ann, bob])
        expect(yield* match({ seenAt: { eq: null } })).toEqual([cy])
        // Datetimes compare by time: both bounds name midnight UTC on 2 January.
        expect(yield* match({ seenAt: { gte: '2026-01-02T02:00:00+02:00' } })).toEqual([bob])
        expect(yield* match({ seenAt: { lt: '2026-01-02T00:00:00.000Z' } })).toEqual([ann])
        expect(yield* match({ name: { in: ['ANN', 'bob'] } })).toEqual([ann, bob])
        expect(yield* match({ name: { gt: 'B' } })).toEqual([bob, cy])
        expect(yield* match({ active: { ne: true } })).toEqual([cy])
        // Text anywhere in a text field, without case; a pattern character is the character itself.
        expect(yield* match({ name: { contains: 'O' } })).toEqual([bob])
        expect(yield* match({ name: { contains: 'n' } })).toEqual([ann])
        expect(yield* match({ name: { contains: '%' } })).toEqual([])
        expect(yield* match({ name: { contains: '_' } })).toEqual([])
        // A JSON field takes an equal value, even one shaped like a condition.
        expect(yield* match({ meta: { in: ['x'] } })).toEqual([ann])
        expect(yield* users.get({ score: { gt: 2 } })).toMatchObject({ id: cy })

        expect(yield* users.count()).toBe(3)
        expect(yield* users.count({ score: { gt: 1 } })).toBe(2)
        expect(yield* users.count({ score: { in: [] } })).toBe(0)

        expect(yield* dies(users.filter({ score: {} }))).toBe(true)
        expect(yield* dies(users.filter({ score: undefined }))).toBe(true)
        expect(yield* dies(users.filter({ score: { lt: null as never } }))).toBe(true)
        expect(yield* dies(users.filter({ nope: 1 } as never))).toBe(true)
        expect(yield* dies(users.delete({ score: { in: [] } }).pipe(Effect.andThen(users.delete({}))))).toBe(true)
        expect(yield* users.count()).toBe(3)

        // @ts-expect-error a JSON field has no comparisons
        users.filter({ meta: { lt: { in: [] } } })
        // @ts-expect-error contains is for text fields
        users.filter({ score: { contains: '1' } })
        // @ts-expect-error a boolean field has no order
        users.filter({ active: { lt: true } })
        // @ts-expect-error null is only equal or not equal
        users.filter({ bonus: { lt: null } })
        // @ts-expect-error a field the Model lacks
        users.filter({ nope: 1 })
      }),
    )
  })

  it.skipIf(!url)('splits an `in` list over the parameter limit', async () => {
    await verify(
      url!,
      Effect.gen(function* () {
        const users = yield* Users
        const { ann, bob, cy } = yield* seed
        const length = url === ':memory:' ? 40_000 : 70_000
        const many = Array.from({ length }, (_, i) => i + 1)
        expect(ids(yield* users.filter({ id: { in: many } }))).toEqual([ann, bob, cy])
        expect(yield* users.count({ id: { in: many }, score: { gt: 1 } })).toBe(2)
        expect(yield* dies(users.filter({ id: { in: many } }, { limit: 10 }))).toBe(true)
        expect(yield* dies(users.filter({ id: { notIn: many } }))).toBe(true)
      }),
    )
  })

  it.skipIf(!url)('orders and pages, ending with the primary key', async () => {
    await verify(
      url!,
      Effect.gen(function* () {
        const users = yield* Users
        for (const [name, score] of [
          ['a', 2],
          ['b', 1],
          ['c', 2],
          ['d', 1],
          ['e', 2],
        ] as const)
          yield* users.create({ name, score })
        const names = (rows: ReadonlyArray<OpsUser>) => rows.map((row) => row.name)
        expect(names(yield* users.all({ orderBy: [['score', 'asc']] }))).toEqual(['b', 'd', 'a', 'c', 'e'])
        expect(names(yield* users.all({ orderBy: [['score', 'desc']] }))).toEqual(['e', 'c', 'a', 'd', 'b'])
        const page = (offset: number) =>
          users.filter({ score: { gte: 1 } }, { orderBy: [['score', 'desc']], limit: 2, offset })
        expect([...names(yield* page(0)), ...names(yield* page(2)), ...names(yield* page(4))]).toEqual(
          names(yield* users.all({ orderBy: [['score', 'desc']] })),
        )
        expect(names(yield* users.all({ limit: 2 }))).toEqual(['a', 'b'])
        expect(names(yield* users.all({ offset: 3 }))).toEqual(['d', 'e'])
        expect(names(yield* users.all({ orderBy: [['name', 'desc']], limit: 1 }))).toEqual(['e'])
        for (const options of [{ limit: 0 }, { limit: 1.5 }, { offset: -1 }])
          expect(yield* dies(users.all(options))).toBe(true)
        // @ts-expect-error a JSON field has no order
        users.all({ orderBy: [['meta', 'asc']] })
      }),
    )
  })

  it.skipIf(!url)('inserts or ignores, and upserts', async () => {
    await verify(
      url!,
      Effect.gen(function* () {
        const users = yield* Users
        const links = yield* Links
        const ann = yield* users.create({ name: 'ann' }, { onConflict: 'ignore' })
        expect(ann).toBeInstanceOf(OpsUser)
        // A unique field compared without case conflicts, and so does a primary key.
        expect(yield* users.create({ name: 'ANN' }, { onConflict: 'ignore' })).toBeUndefined()
        expect(yield* links.create({ userId: ann!.id, label: 'a' }, { onConflict: 'ignore' })).toMatchObject({
          note: '',
        })
        expect(
          yield* links.create({ userId: ann!.id, label: 'a', note: 'x' }, { onConflict: 'ignore' }),
        ).toBeUndefined()
        expect(yield* dies(users.create({ name: 5 as never }, { onConflict: 'ignore' }))).toBe(true)

        const first = yield* links.upsert(
          { userId: ann!.id, label: 'b', note: 'one' },
          { conflict: ['label', 'userId'] },
        )
        const second = yield* links.upsert(
          { userId: ann!.id, label: 'b', note: 'two' },
          { conflict: ['userId', 'label'] },
        )
        expect([first.note, second.note]).toEqual(['one', 'two'])
        expect(yield* links.count({ userId: ann!.id })).toBe(2)

        const upserted = yield* users.upsert(
          { name: 'Ann', score: 9, bonus: 4 },
          { conflict: ['name'], update: ['score'] },
        )
        expect(upserted).toMatchObject({ id: ann!.id, name: 'ann', score: 9, bonus: null })
        expect(yield* dies(users.upsert({ name: 'x', score: 1 }, { conflict: ['score'] }))).toBe(true)
        // A unique index is a conflict target too, and the database enforces the declared check.
        const ranked = yield* links.upsert({ userId: ann!.id, label: 'c', rank: 1 }, { conflict: ['rank', 'userId'] })
        const moved = yield* links.upsert({ userId: ann!.id, label: 'd', rank: 1 }, { conflict: ['userId', 'rank'] })
        expect([ranked.label, moved.label]).toEqual(['c', 'd'])
        expect(Exit.isFailure(yield* Effect.exit(links.create({ userId: ann!.id, label: 'e', rank: -1 })))).toBe(true)
        expect(yield* dies(links.upsert({ userId: ann!.id, label: 'c' }, { conflict: ['userId', 'label'] }))).toBe(true)
        expect(yield* dies(users.upsert({ name: 5 as never }, { conflict: ['name'] }))).toBe(true)
        // @ts-expect-error a field the Model lacks
        users.upsert({ name: 'x' }, { conflict: ['nope'] })
      }),
    )
  })

  it.skipIf(!url)('inserts many rows in chunks, all or none', async () => {
    await verify(
      url!,
      Effect.gen(function* () {
        const db = yield* Db
        const users = yield* Users
        expect(yield* users.createMany([])).toEqual([])
        // Two columns a row: more rows than one statement may bind.
        const length = Math.floor((url === ':memory:' ? 32_766 : 65_535) / 2) + 5
        const rows = Array.from({ length }, (_, i) => ({ name: `user ${i}`, score: i % 3 }))
        expect(yield* users.createMany(rows)).toHaveLength(length)
        const again = yield* users.createMany([...rows.slice(0, 3), { name: 'new' }], { onConflict: 'ignore' })
        expect(again.map((row) => row.name)).toEqual(['new'])

        const failing = [...rows.map((row) => ({ ...row, name: `${row.name}!` })), { name: 'USER 0' }]
        expect(Exit.isFailure(yield* Effect.exit(users.createMany(failing)))).toBe(true)
        expect(yield* users.count()).toBe(length + 1)
        // Inside a caller's transaction the chunks roll back to their savepoint, and the transaction goes on.
        yield* db.withTransaction(
          Effect.gen(function* () {
            expect(Exit.isFailure(yield* Effect.exit(users.createMany(failing)))).toBe(true)
            yield* users.create({ name: 'after' })
          }),
        )
        expect(yield* users.count()).toBe(length + 2)
        expect(yield* dies(users.createMany([{ name: 5 as never }]))).toBe(true)
      }),
    )
  })

  it.skipIf(!url)('increments in one statement', async () => {
    await verify(
      url!,
      Effect.gen(function* () {
        const users = yield* Users
        const { ann, bob } = yield* seed
        yield* users.increment({ id: ann }, { score: 1 })
        yield* users.increment({ id: { in: [ann, bob] } }, { score: -1, bonus: 1 })
        yield* users.increment({ id: 999 }, { score: 1 })
        expect(yield* users.get({ id: ann })).toMatchObject({ score: 1, bonus: null })
        expect(yield* users.get({ id: bob })).toMatchObject({ score: 1 })
        yield* Effect.forEach(Array.from({ length: 100 }), () => users.increment({ id: bob }, { score: 1 }), {
          concurrency: 'unbounded',
        })
        expect(yield* users.get({ id: bob })).toMatchObject({ score: 101 })
        expect(yield* dies(users.increment({}, { score: 1 }))).toBe(true)
        expect(yield* dies(users.increment({ id: ann }, { score: 1.5 }))).toBe(true)
        expect(yield* dies(users.increment({ id: ann }, {}))).toBe(true)
        const links = yield* Links
        // @ts-expect-error a text field
        users.increment({ id: ann }, { name: 1 })
        // @ts-expect-error the identity key
        users.increment({ id: ann }, { id: 1 })
        // @ts-expect-error a foreign key
        links.increment({ label: 'a' }, { userId: 1 })
      }),
    )
  })

  it.skipIf(!url)('loads relations in one query each, whatever the number of rows', async () => {
    await verify(
      url!,
      Effect.gen(function* () {
        const users = yield* Users
        const links = yield* Links
        const tags = yield* Tags
        const { ann, bob, cy } = yield* seed
        yield* links.createMany([
          { userId: ann, label: 'b' },
          { userId: ann, label: 'a' },
          { userId: bob, label: 'c' },
        ])
        const [red, blue] = yield* tags.createMany([{ name: 'red' }, { name: 'blue' }])
        yield* (yield* UserTags).createMany([
          { userId: ann, tagId: blue!.id },
          { userId: ann, tagId: red!.id },
          { userId: bob, tagId: red!.id },
        ])

        let statements = 0
        const counted = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
          effect.pipe(
            Effect.provideService(Statement.CurrentTransformer, (statement) => {
              statements++
              return Effect.succeed(statement)
            }),
          )
        const all = yield* counted(users.all({ orderBy: [['id', 'asc']], with: ['links', 'tags'] }))
        expect(statements).toBe(3)
        expect(all.map((user) => [user.name, user.links.map((l) => l.label), user.tags.map((t) => t.name)])).toEqual([
          ['ann', ['a', 'b'], ['red', 'blue']],
          ['Bob', ['c'], ['red']],
          ['cy', [], []],
        ])
        expect(all[0]).toBeInstanceOf(OpsUser)
        expect(all[0]!.links[0]).toBeInstanceOf(OpsLink)

        // An own query's rows load the same way, and keep what they had.
        const own = yield* links.run(links.selectFrom().select(['userId', 'label']).orderBy('label'))
        const withUser = yield* links.load(own, ['user'])
        expect(withUser.map((row) => [row.label, row.user?.name])).toEqual([
          ['a', 'ann'],
          ['b', 'ann'],
          ['c', 'Bob'],
        ])
        statements = 0
        expect(yield* counted(users.load([], ['links', 'tags']))).toEqual([])
        expect(statements).toBe(0)
        expect((yield* users.get({ id: cy }, { with: ['links'] }))?.links).toEqual([])
        expect(yield* dies(users.load(all, ['nope' as never]))).toBe(true)
        // @ts-expect-error a relation the Repository does not declare
        users.load(all, ['nope'])
      }),
    )
  })

  it.skipIf(!url)('saves a through relation by a unique field, all or none', async () => {
    await verify(
      url!,
      Effect.gen(function* () {
        const users = yield* Users
        const tags = yield* Tags
        const { ann, bob } = yield* seed
        const names = (id: number) =>
          Effect.map(users.get({ id }, { with: ['tags'] }), (user) => user!.tags.map((tag) => tag.name).sort())
        yield* users.relate({ id: ann }, 'tags', ['red', 'blue', 'red'], { by: 'name' })
        yield* users.relate({ id: bob }, 'tags', ['blue'], { by: 'name' })
        expect([yield* names(ann), yield* names(bob)]).toEqual([['blue', 'red'], ['blue']])
        yield* users.relate({ id: ann }, 'tags', ['blue', 'green'], { by: 'name' })
        expect(yield* names(ann)).toEqual(['blue', 'green'])
        // An existing target is reused: one 'blue' row.
        expect(yield* tags.count({ name: 'blue' })).toBe(1)
        yield* users.relate({ id: ann }, 'tags', [], { by: 'name' })
        expect(yield* names(ann)).toEqual([])
        // A value the target refuses is a defect before SQL, and the links stay.
        expect(yield* dies(users.relate({ id: bob }, 'tags', ['far too long a tag'], { by: 'name' }))).toBe(true)
        expect(yield* names(bob)).toEqual(['blue'])
        expect(yield* dies(users.relate({ id: bob }, 'links' as never, [], { by: 'label' }))).toBe(true)
        expect(yield* dies(users.relate({ id: bob }, 'tags', ['x'], { by: 'id' }))).toBe(true)
      }),
    )
  })
})
