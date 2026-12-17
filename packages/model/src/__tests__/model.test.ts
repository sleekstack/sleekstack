import { Effect, Schema } from 'effect'
import type { Generated } from 'kysely'
import { expect, expectTypeOf, it } from 'vitest'
import { type Database, field, Model } from '../index'

class User extends Model<User>()('users', { id: field.id(), email: field.text({ unique: true, nocase: true }) }) {}
class Note extends Model<Note>()(
  'notes',
  {
    id: field.id(),
    authorId: field.foreignKey(User, { onDelete: 'cascade' }),
    body: field.text({ null: true }),
    views: field.integer({ default: 0 }),
    state: field.choice(['draft', 'live'], { default: 'draft' }),
  },
  { computed: { published: Schema.Boolean } },
) {
  // A computed field: a Serializer may pick it, with the Schema `computed` gives it.
  get published() {
    return this.state === 'live'
  }
  // A generator method runs as an Effect, as a Service's does.
  *title() {
    return `${this.id}: ${yield* Effect.succeed(this.body ?? 'untitled')}`
  }
}

it('is the Schema.Class of its row, field by field', async () => {
  expect(Object.keys(Note.fields)).toEqual(['id', 'authorId', 'body', 'views', 'state'])
  const note = await Effect.runPromise(
    Schema.decodeUnknownEffect(Note)({ id: 1, authorId: 2, body: null, views: 0, state: 'live' }),
  )
  expect(note).toBeInstanceOf(Note)
  expect({ ...note }).toEqual({ id: 1, authorId: 2, body: null, views: 0, state: 'live' })
  expect(note.published).toBe(true)
  expect(Effect.isEffect(note.title())).toBe(true)
  expect(
    await Effect.runPromise(
      Effect.gen(function* () {
        return yield* note.title()
      }),
    ),
  ).toBe('1: untitled')
  expect(new Note({ id: 2, authorId: 2, body: 'hi', views: 0, state: 'draft' }).title()).toSatisfy(Effect.isEffect)
  expect(() => Schema.decodeUnknownSync(Note)({ id: 1, authorId: 2, body: null, views: 0, state: 'x' })).toThrow()
  expectTypeOf(note.body).toEqualTypeOf<string | null>()
  expectTypeOf(note.state).toEqualTypeOf<'draft' | 'live'>()
  expect(Note.table).toBe('notes')
  expect(Note.primaryKey).toEqual(['id'])
  expect(Note.computed.published).toBe(Schema.Boolean)
})

it('checks an insert, which may leave out a filled or nullable field, and an update of any fields', () => {
  expect(Schema.decodeUnknownSync(Note.insert)({ authorId: 2, extra: 1 })).toEqual({ authorId: 2 })
  expect(() => Schema.decodeUnknownSync(Note.insert)({ body: 'x' })).toThrow(/authorId/)
  expect(() => Schema.decodeUnknownSync(Note.insert)({ authorId: 2, state: 'x' })).toThrow()
  expect(Schema.decodeUnknownSync(Note.update)({ views: 3 })).toEqual({ views: 3 })
  expectTypeOf(Note.insert.Type).toEqualTypeOf<{
    readonly id?: number
    readonly authorId: number
    readonly body?: string | null
    readonly views?: number
    readonly state?: 'draft' | 'live'
  }>()
})

it('types each table for Kysely by its SQL name, a field the database fills as Generated', () => {
  type Tables = Database<{ User: typeof User; Note: typeof Note }>
  expectTypeOf<Tables['notes']>().toEqualTypeOf<{
    id: Generated<number>
    authorId: number
    body: string | null
    views: Generated<number>
    state: Generated<'draft' | 'live'>
  }>()
  expectTypeOf<keyof Tables>().toEqualTypeOf<'users' | 'notes'>()
})

it('points a foreign key at the primary key column of its Model', () => {
  expect(Note.columns.authorId.column).toEqual({
    type: 'integer',
    references: { table: 'users', column: 'id', onDelete: 'cascade' },
  })
  const Link = Model()('links', { a: field.integer(), b: field.integer() }, { primaryKey: ['a', 'b'] })
  expect(() => field.foreignKey(Link)).toThrow(/one primary key field on "links"/)
})

it('refuses a field name Kysely could not name back from its column', () => {
  expect(() => Model()('x', { created_at: field.text() })).toThrow(/camelCase/)
  expect(() => Model()('x', { coverURL: field.text() })).toThrow(/camelCase/)
  expect(() => Model()('x', { body: field.text() }, { computed: { body: Schema.String } })).toThrow(/shadows/)
})
