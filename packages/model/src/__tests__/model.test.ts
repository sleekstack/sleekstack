import { Effect, Schema, SchemaIssue } from 'effect'
import type { Generated, Insertable, Selectable, Updateable } from 'kysely'
import { expect, expectTypeOf, it } from 'vitest'
import { canonicalJson, type Database, field, type HasFieldCodec, Model, normalizeDatetime } from '../index'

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

it('keeps the existing read, insert, and update semantics', () => {
  const values = { id: 1, authorId: 2, views: 0, state: 'draft' }
  expect(() => Schema.decodeUnknownSync(Note)(values)).toThrow(/body/)
  expect(Schema.decodeUnknownSync(Note.insert)({ authorId: 2, body: null, views: 0 })).toEqual({
    authorId: 2,
    body: null,
    views: 0,
  })
  expect(Schema.decodeUnknownSync(Note.update)({})).toEqual({})
  expect(() => Schema.decodeUnknownSync(Note.update)({ body: undefined })).toThrow(/body/)
  expectTypeOf(Note.update.Type).toEqualTypeOf<
    Partial<{
      readonly id: number
      readonly authorId: number
      readonly body: string | null
      readonly views: number
      readonly state: 'draft' | 'live'
    }>
  >()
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

class Entry extends Model<Entry>()('entries', {
  title: field.text({ required: "can't be blank", max: { value: 4, message: 'Title is too long' } }),
  code: field.text({ min: 2, pattern: { value: /^[A-Z]+$/g, message: 'Use capitals' }, null: true }),
  rank: field.integer({ min: { value: 0, message: 'Rank cannot be negative' }, max: 10, default: 0 }),
  state: field.choice(['draft', 'live'], {
    check: {
      predicate: (value) => {
        expectTypeOf(value).toEqualTypeOf<'draft' | 'live'>()
        return value === 'live'
      },
      message: 'Only live entries can be saved',
    },
    default: 'live',
  }),
}) {}

it('applies inclusive bounds, counts UTF-16 units, and skips absent or null values', () => {
  const insert = Schema.decodeUnknownSync(Entry.insert)
  const update = Schema.decodeUnknownSync(Entry.update)
  expect(insert({ title: '👋👋', code: 'AB', rank: 0 })).toEqual({ title: '👋👋', code: 'AB', rank: 0 })
  expect(insert({ title: 'OK' })).toEqual({ title: 'OK' })
  expect(update({ code: 'AB', rank: 10 })).toEqual({ code: 'AB', rank: 10 })
  expect(update({ code: null })).toEqual({ code: null })
  expect(() => update({ title: '👋👋x' })).toThrow('Title is too long')
  expect(() => update({ code: 'A' })).toThrow(/length of at least 2/)
  expect(() => update({ rank: 11 })).toThrow(/10/)
  expect(() => update({ code: undefined })).toThrow(/code/)
})

it('reports write rules at each invalid field with the declared messages', () => {
  const decode = Schema.decodeUnknownSync(Entry.insert, { errors: 'all' })
  try {
    decode({ title: ' \t', code: 'no', rank: -1, state: 'draft' })
    expect.unreachable('Expected the insert to fail')
  } catch (error) {
    if (!Schema.isSchemaError(error)) throw error
    expect(SchemaIssue.makeFormatterStandardSchemaV1()(error.issue).issues).toEqual([
      { path: ['title'], message: "can't be blank" },
      { path: ['code'], message: 'Use capitals' },
      { path: ['rank'], message: 'Rank cannot be negative' },
      { path: ['state'], message: 'Only live entries can be saved' },
    ])
  }
})

it('leaves legacy rows and individual read Schemas free of write rules', () => {
  const values = { title: 'legacy title', code: 'legacy', rank: -1, state: 'draft' }
  expect({ ...Schema.decodeUnknownSync(Entry)(values) }).toEqual(values)
  expect(Schema.decodeUnknownSync(Entry.fields.title)(values.title)).toBe(values.title)
  expect(Schema.decodeUnknownSync(Entry.columns.title.schema)(values.title)).toBe(values.title)
  expect(Schema.decodeUnknownSync(Entry.update)({ rank: 3 })).toEqual({ rank: 3 })
})

it('validates declared defaults against field types and rules', () => {
  expect(() => field.text({ default: '', required: 'Enter text' })).toThrow('Enter text')
  expect(() => field.integer({ default: 0, min: 1 })).toThrow(/default/i)
  expect(() => field.choice(['draft', 'live'], { default: 'invalid' as 'live' })).toThrow(/default/i)
  expect(() => field.boolean({ default: 0 as unknown as boolean })).toThrow(/default/i)
  expect(() => field.json(Schema.Array(Schema.String), { default: [1 as unknown as string] })).toThrow(/default/i)
})

class Event extends Model<Event>()('events', {
  id: field.id(),
  happenedAt: field.datetime(),
  seenAt: field.datetime({ null: true }),
  digest: field.boolean({ default: false }),
  tags: field.json(Schema.Array(Schema.String), { default: [] }),
  details: field.json(Schema.Struct({ priority: Schema.Number, label: Schema.NullOr(Schema.String) }), { null: true }),
}) {}

it('normalizes datetime app values and preserves false, empty JSON and SQL null', () => {
  const insert = Schema.decodeUnknownSync(Event.insert)
  const happenedAt = '2024-02-29T01:02:03.4+01:00'
  const utc = '2024-02-29T00:02:03.400Z'
  expect(insert({ happenedAt })).toEqual({ happenedAt: utc })
  expect(insert({ happenedAt, seenAt: null, digest: false, tags: [], details: null })).toEqual({
    happenedAt: utc,
    seenAt: null,
    digest: false,
    tags: [],
    details: null,
  })
  expect({
    ...Schema.decodeUnknownSync(Event)({
      id: 1,
      happenedAt,
      seenAt: null,
      digest: false,
      tags: ['😀'],
      details: { priority: 1, label: null },
    }),
  }).toEqual({
    id: 1,
    happenedAt: utc,
    seenAt: null,
    digest: false,
    tags: ['😀'],
    details: { priority: 1, label: null },
  })
  expect(() => insert({ happenedAt, digest: 0 })).toThrow(/digest/)
  expect(() => insert({ happenedAt, tags: null })).toThrow(/tags/)
  expect(() => insert({ happenedAt, tags: '["tag"]' })).toThrow(/tags/)
  expect(() => insert({ happenedAt, details: { priority: '1', label: null } })).toThrow(/details/)
})

it.each([
  '2023-02-29T00:00:00Z',
  '2024-04-31T00:00:00Z',
  '2024-01-01T24:00:00Z',
  '2024-01-01T00:00:60Z',
  '2024-01-01T00:00:00',
  '2024-01-01T00:00:00.0001Z',
  '2024-01-01T00:00:00+01:60',
  '2024-01-01T00:00:00+24:00',
  '2024-01-01T00:00:00Z\n',
  '0000-01-01T00:00:00Z',
  '0001-01-01T00:00:00+01:00',
  '9999-12-31T23:59:59-01:00',
])('rejects invalid or out-of-range datetime %j', (value) => {
  expect(normalizeDatetime(value)).toBeUndefined()
  expect(() => Schema.decodeUnknownSync(Event.update)({ happenedAt: value })).toThrow(/happenedAt/)
})

it('normalizes valid CE dates and pads milliseconds without losing precision', () => {
  expect(normalizeDatetime('0001-01-01T00:00:00Z')).toBe('0001-01-01T00:00:00.000Z')
  expect(normalizeDatetime('2000-02-29T23:59:59.01-00:01')).toBe('2000-03-01T00:00:59.010Z')
  expect(normalizeDatetime('9999-12-31T23:59:59.999Z')).toBe('9999-12-31T23:59:59.999Z')
})

it('validates JSON scalar values as app data without coercion', () => {
  const payload = field.json(Schema.Literals(['false', false]), { default: false })
  const decode = Schema.decodeUnknownSync(payload.schema)
  expect(payload.column.default).toBe('false')
  expect(decode(false)).toBe(false)
  expect(decode('false')).toBe('false')
  expect(() => decode(0)).toThrow()
})

it('canonicalizes JSON keys at each level without changing array order or shared values', () => {
  const item = { z: 1, a: ['😀', null, false] }
  expect(canonicalJson({ z: [item, item], a: "it's a tag" })).toBe(
    `{"a":"it's a tag","z":[{"a":["😀",null,false],"z":1},{"a":["😀",null,false],"z":1}]}`,
  )
  expect(canonicalJson(JSON.parse('{"__proto__":{"safe":1}}'))).toBe('{"__proto__":{"safe":1}}')
})

it('rejects values JSON would lose or Postgres JSONB cannot store', () => {
  const cyclic: Record<string, unknown> = {}
  cyclic.self = cyclic
  for (const value of [
    undefined,
    NaN,
    Infinity,
    1n,
    () => 1,
    Symbol(),
    new Date(),
    new Map(),
    cyclic,
    [undefined],
    Array(1),
    { bad: undefined },
    { bad: '\u0000' },
    { '\ud800': 'bad' },
    '\udc00',
  ]) {
    expect(() => canonicalJson(value)).toThrow()
  }
  expect(() => Schema.decodeUnknownSync(Event.fields.tags)(['\u0000'])).toThrow()
  expect(() => Schema.decodeUnknownSync(Event.fields.details)({ priority: 1, label: null, bad: undefined })).toThrow()
  expect(() => Schema.decodeUnknownSync(field.json(Schema.Json).schema)(null)).toThrow()
})

it('keeps app types for selects and writes and marks only codec columns in Database', () => {
  type Events = Database<{ Event: typeof Event }>['events']
  expectTypeOf<Events['id']>().toEqualTypeOf<Generated<number>>()
  expectTypeOf<Events['happenedAt']>().toExtend<HasFieldCodec>()
  expectTypeOf<Events['seenAt']>().toExtend<HasFieldCodec>()
  expectTypeOf<Events['digest']>().toExtend<HasFieldCodec>()
  expectTypeOf<Events['tags']>().toExtend<HasFieldCodec>()
  expectTypeOf(Event.columns.happenedAt.column.type).toEqualTypeOf<'datetime'>()
  expectTypeOf(Event.columns.digest.column.type).toEqualTypeOf<'boolean'>()
  expectTypeOf(Event.columns.tags.column.type).toEqualTypeOf<'json'>()
  expectTypeOf<Selectable<Events>>().toEqualTypeOf<{
    id: number
    happenedAt: string
    seenAt: string | null
    digest: boolean
    tags: ReadonlyArray<string>
    details: { readonly priority: number; readonly label: string | null } | null
  }>()
  expectTypeOf<Insertable<Events>>().toExtend<{ happenedAt: string; digest?: boolean; tags?: ReadonlyArray<string> }>()
  expectTypeOf<{ happenedAt: string }>().toExtend<Insertable<Events>>()
  expectTypeOf<Updateable<Events>['seenAt']>().toEqualTypeOf<string | null | undefined>()
  expectTypeOf(Event.insert.Type).toMatchTypeOf<{ readonly happenedAt: string; readonly digest?: boolean }>()
  expectTypeOf<{ readonly happenedAt: string }>().toExtend<typeof Event.insert.Type>()
})
