import { database, Db, type SqlError } from '@sleekstack/db'
import { Cause, Context, Effect, Exit, Layer } from 'effect'
import { sql } from 'kysely'
import { expect, expectTypeOf, it } from 'vitest'
import { type Database, field, Model } from '../index'
import { migrationOf, snapshotOf } from '../migrations'
import { Repository, type Where } from '../server'

class ModelUser extends Model<ModelUser>()('model_users', {
  id: field.id(),
  userName: field.text({ unique: true, nocase: true }),
}) {}
class ModelNote extends Model<ModelNote>()('model_notes', {
  id: field.id(),
  authorId: field.foreignKey(ModelUser, { onDelete: 'cascade' }),
  noteBody: field.text({ null: true }),
  viewCount: field.integer({ default: 0 }),
}) {}
class RuledNote extends Model<RuledNote>()('ruled_notes', {
  id: field.id(),
  title: field.text({ max: 5 }),
  body: field.text({ required: 'Body cannot be blank' }),
}) {}
class RuledNotes extends Repository<RuledNotes>()(RuledNote) {}

const models = { ModelUser, ModelNote }
type Tables = Database<typeof models>

class Deleted extends Context.Service<Deleted, Array<number>>()('test/Deleted') {}

class Users extends Repository<Users, Tables>()(ModelUser) {}
class Notes extends Repository<Notes, Tables>()(ModelNote, { deleted: Deleted }) {
  byAuthor() {
    return this.run(
      this.query
        .selectFrom('model_notes as n')
        .innerJoin('model_users as u', 'u.id', 'n.authorId')
        .select(['u.userName', 'n.noteBody'])
        .select(sql<number>`cast(count(*) over () as integer)`.as('rowCount'))
        .orderBy('n.id'),
    )
  }
  // A generator method runs as an Effect, as a Service's does.
  *bodies() {
    return (yield* this.all()).map((note) => note.noteBody)
  }
  // Overrides the default, a generator method, which `super` runs as an Effect.
  override delete(where: Where<typeof ModelNote>) {
    return Effect.tap(super.delete(where), () =>
      Effect.sync(() => typeof where.id === 'number' && this.deleted.push(where.id)),
    )
  }
  // An own query of the Model's table: it needs no table name.
  *view(id: number) {
    yield* this.run(
      this.updateTable()
        .set((eb) => ({ viewCount: eb('viewCount', '+', 1) }))
        .where('id', '=', id),
    )
    return (yield* this.run(this.selectFrom().select('viewCount').where('id', '=', id)))[0]?.viewCount
  }
  unrun() {
    return Effect.promise(() => this.selectFrom().selectAll().execute())
  }
}

it('checks rules on default writes only, and only on supplied fields', async () => {
  await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Db
      const notes = yield* RuledNotes
      const invalid = { title: 'legacy title', body: 'before' }
      // Neither operation can reach SQL: the table does not exist yet.
      const invalidFields = { ...invalid, body: ' ' }
      for (const operation of [notes.create(invalidFields), notes.update({ id: 1 }, invalidFields)]) {
        const exit = yield* Effect.exit(operation)
        expect(Exit.hasDies(exit)).toBe(true)
        const message = Exit.isFailure(exit) ? Cause.pretty(exit.cause) : ''
        expect(message).toContain('["title"]')
        expect(message).toContain('Body cannot be blank')
      }

      yield* db.unsafe('CREATE TABLE ruled_notes (id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL)')
      yield* notes.run(notes.insertInto().values(invalid))
      expect(yield* notes.get({ title: invalid.title })).toMatchObject(invalid)
      expect(yield* notes.filter({ title: invalid.title })).toHaveLength(1)
      expect(yield* notes.all()).toHaveLength(1)

      yield* notes.update({ title: invalid.title }, { body: 'after' })
      expect(yield* notes.get({ id: 1 })).toMatchObject({ title: invalid.title, body: 'after' })
      yield* notes.run(notes.updateTable().set({ title: 'another legacy title' }).where('id', '=', 1))
      expect(yield* notes.get({ id: 1 })).toMatchObject({ title: 'another legacy title' })
    }).pipe(Effect.provide(RuledNotes.Default.pipe(Layer.provideMerge(database({ url: ':memory:' }))))),
  )
})

for (const url of [':memory:', process.env.TEST_POSTGRES_URL]) {
  it.skipIf(!url)(
    `${url === ':memory:' ? 'SQLite' : 'Postgres'} runs the default and own queries by camelCase names in the Db transaction`,
    async () => {
      const deleted: Array<number> = []
      await Effect.runPromise(
        Effect.gen(function* () {
          const db = yield* Db
          const users = yield* Users
          const notes = yield* Notes
          expect(notes.dialect).toBe(url === ':memory:' ? 'sqlite' : 'pg')
          const failure = yield* db
            .withTransaction(
              Effect.gen(function* () {
                // A schema of its own, rolled back with the rest: other packages' tests use the same Postgres database.
                if (notes.dialect === 'pg')
                  for (const statement of [
                    'CREATE SCHEMA model_repository_review',
                    'SET LOCAL search_path TO model_repository_review, public',
                  ])
                    yield* db.unsafe(statement)
                // The generated DDL makes the tables, so it is checked on each Dialect too.
                for (const statement of migrationOf({}, snapshotOf(models))![notes.dialect]) yield* db.unsafe(statement)

                const ann = yield* users.create({ userName: 'Ann' })
                expectTypeOf(ann).toEqualTypeOf<ModelUser>()
                expect(ann).toBeInstanceOf(ModelUser)
                expect({ ...ann }).toEqual({ id: 1, userName: 'Ann' })
                expect(yield* users.get({ userName: 'ANN' })).toEqual(ann)

                const note = yield* notes.create({ authorId: ann.id, noteBody: "it's ? $1" })
                expect({ ...note }).toEqual({ id: 1, authorId: 1, noteBody: "it's ? $1", viewCount: 0 })
                yield* notes.create({ authorId: ann.id, noteBody: null })
                expect((yield* notes.filter({ noteBody: null })).map((n) => n.id)).toEqual([2])
                yield* notes.update({ id: 2 }, { noteBody: 'second', viewCount: 3 })
                expect(yield* notes.get({ viewCount: 3 })).toMatchObject({ id: 2, noteBody: 'second' })
                expect(yield* notes.view(2)).toBe(4)
                yield* notes.update({ id: 2 }, { viewCount: 3 })
                expect(yield* notes.byAuthor()).toEqual([
                  { userName: 'Ann', noteBody: "it's ? $1", rowCount: 2 },
                  { userName: 'Ann', noteBody: 'second', rowCount: 2 },
                ])
                expect(yield* notes.bodies()).toEqual(["it's ? $1", 'second'])
                if (notes.dialect === 'pg') {
                  const oldJson = sql`select '{"some_items":[{"item_id":1}]}'::jsonb as old_json`
                  expect(yield* notes.run({ compile: () => oldJson.compile(notes.query) })).toEqual([
                    { oldJson: { someItems: [{ itemId: 1 }] } },
                  ])
                }
                // `yield* Notes` types it as the Effect it runs, so a caller may pipe it.
                expectTypeOf(notes.bodies()).toEqualTypeOf<Effect.Effect<Array<string | null>, SqlError>>()
                expect(yield* notes.bodies().pipe(Effect.map((bodies) => bodies.length))).toBe(2)
                yield* notes.delete({ id: 1 })
                expect(deleted).toEqual([1])
                expect((yield* notes.all()).map((row) => row.id)).toEqual([2])

                // A filter that would match every row, or holds undefined, is refused, as is a value its Schema rejects.
                expect(Exit.hasDies(yield* Effect.exit(users.delete({})))).toBe(true)
                expect(Exit.hasDies(yield* Effect.exit(users.filter({ userName: undefined })))).toBe(true)
                expect(Exit.hasDies(yield* Effect.exit(notes.unrun()))).toBe(true)
                expect(Exit.hasDies(yield* Effect.exit(notes.update({ id: 2 }, { viewCount: 'x' as never })))).toBe(
                  true,
                )
                const batch = notes.insertInto().values([{ authorId: ann.id, viewCount: 6 }, { authorId: ann.id }])
                expect(yield* notes.run(batch.returning('viewCount'))).toEqual([{ viewCount: 6 }, { viewCount: 0 }])
                yield* users.delete({ id: ann.id })
                expect(yield* notes.all()).toEqual([])
                return yield* Effect.fail({ _tag: 'Rollback' } as const)
              }),
            )
            .pipe(Effect.flip)
          expect(failure).toEqual({ _tag: 'Rollback' })
        }).pipe(
          Effect.provide(
            Layer.mergeAll(Users.Default, Notes.Default).pipe(
              Layer.provide(Layer.succeed(Deleted, deleted)),
              Layer.provideMerge(database({ url: url! })),
            ),
          ),
        ),
      )
    },
  )
}
