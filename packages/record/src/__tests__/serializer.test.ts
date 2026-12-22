import { Effect, Schema } from 'effect'
import { expect, expectTypeOf, it } from 'vitest'
import { defineRecord, defineSerializer, fieldErrors, nested } from '../index'

// What a Model class of `@sleekstack/model` has: its table and its Schema.Class fields.
const posts = Object.assign(
  Schema.Struct({
    id: Schema.Number,
    title: Schema.String,
    createdAt: Schema.String,
    authorId: Schema.Number,
    secretNote: Schema.NullOr(Schema.String),
  }),
  { table: 'posts' },
)
const PostSerializer = defineSerializer(posts, {
  fields: ['id', 'title', 'createdAt'],
  extra: { authorName: Schema.String, tags: Schema.optional(Schema.Array(Schema.String)) },
})

it('inherits the picked fields of the Model, then the extra fields', () => {
  expect(Object.keys(PostSerializer.fields)).toEqual(['id', 'title', 'createdAt', 'authorName', 'tags'])
  expect(PostSerializer.fields.createdAt).toBe(posts.fields.createdAt)
  expectTypeOf(PostSerializer.schema.Type).toEqualTypeOf<{
    readonly id: number
    readonly title: string
    readonly createdAt: string
    readonly authorName: string
    readonly tags?: ReadonlyArray<string>
  }>()
})

it('serializes a row with its extra values and drops the fields it does not pick', () => {
  const row = { id: 1, title: 'T', createdAt: '2026-01-01', authorId: 7, secretNote: 'no', joined: 'x' }
  expect(PostSerializer.serialize(row, { authorName: 'ann' })).toEqual({
    id: 1,
    title: 'T',
    createdAt: '2026-01-01',
    authorName: 'ann',
  })
  // @ts-expect-error A row must hold every picked field.
  PostSerializer.serialize({ id: 1, title: 'T' }, { authorName: 'ann' })
  // @ts-expect-error The extra values are required when the Serializer declares extra fields.
  PostSerializer.serialize(row)
  expect(defineSerializer(posts, { fields: ['id'] }).serialize(row)).toEqual({ id: 1 })
})

it('gives a Record Type its fields, so writes and validation follow the Model', () => {
  const PostRecord = defineRecord('post', { id: 'id', fields: PostSerializer.fields, writable: ['title'] })
  expect(Schema.decodeUnknownSync(PostRecord.createSchema)({ title: 'Hi', id: 9 })).toEqual({ title: 'Hi' })
  expect(() =>
    Schema.decodeUnknownSync(PostRecord.schema)({ id: 1, title: 'T', createdAt: 3, authorName: 'a' }),
  ).toThrow()
})

it('rejects an unknown field and an extra field that shadows one', () => {
  // @ts-expect-error Only the Model's fields can be picked.
  expect(() => defineSerializer(posts, { fields: ['missing'] })).toThrow(/no field or computed field "missing"/)
  expect(() => defineSerializer(posts, { fields: ['title'], extra: { title: Schema.Number } })).toThrow(/shadows/)
})

// A Model class with computed fields: getters of the class, each with its Schema in `computed`.
class Post {
  static readonly table = 'posts'
  static readonly fields = posts.fields
  static readonly computed = { excerpt: Schema.String, day: Schema.optional(Schema.String) }
  declare readonly title: string
  declare readonly createdAt: string
  get excerpt() {
    return this.title.slice(0, 2)
  }
  get day() {
    return this.createdAt.slice(0, 10) || undefined
  }
}

it('picks a computed field, which runs its getter on the row, and drops an undefined value', () => {
  const PostView = defineSerializer(Post, { fields: ['id', 'excerpt', 'day'] })
  expect(PostView.fields.excerpt).toBe(Post.computed.excerpt)
  expectTypeOf(PostView.schema.Type).toEqualTypeOf<{
    readonly id: number
    readonly excerpt: string
    readonly day?: string
  }>()
  const row = { id: 1, title: 'Title', createdAt: '2026-01-01T09:00', authorId: 7, secretNote: null, joined: 'x' }
  expect(PostView.serialize(row)).toEqual({ id: 1, excerpt: 'Ti', day: '2026-01-01' })
  expect(PostView.serialize({ ...row, createdAt: '' })).not.toHaveProperty('day')
  // @ts-expect-error A getter may read any field, so the row holds every field of the Model.
  expect(() => PostView.serialize({ id: 1, title: 'T' })).toThrow()
  class Missing {
    static readonly table = 'posts'
    static readonly fields = posts.fields
    static readonly computed = { excerpt: Schema.String }
  }
  // @ts-expect-error A computed field needs its getter.
  expect(() => defineSerializer(Missing, { fields: ['excerpt'] })).toThrow(/computed field "excerpt"/)
})

it('validates a body of the Model fields a body may set', async () => {
  // What a Model adds: the Schemas an insert takes (a nullable field may be left out) and the key's column.
  const model = {
    ...posts,
    insert: Schema.Struct({ ...posts.fields, secretNote: Schema.optionalKey(posts.fields.secretNote) }),
    columns: { id: { column: { identity: true as const } } },
  }
  const Writable = defineSerializer(model, {
    fields: ['id', 'title', 'createdAt', 'secretNote'],
    readOnly: ['createdAt'],
  })
  expect(Object.keys(Writable.input.fields)).toEqual(['title', 'secretNote'])
  expectTypeOf(Writable.input.Type).toEqualTypeOf<{ readonly title: string; readonly secretNote?: string | null }>()
  expectTypeOf(Writable.partial.Type).toEqualTypeOf<{ readonly title?: string; readonly secretNote?: string | null }>()

  // The key, a read-only field and an unknown one are dropped: a body cannot set them.
  expect(await Effect.runPromise(Writable.validate({ id: 9, title: 'T', createdAt: 'x', other: 1 }))).toEqual({
    title: 'T',
  })
  expect(await Effect.runPromise(Writable.validatePartial({ secretNote: null }))).toEqual({ secretNote: null })
  const failure = await Effect.runPromise(Effect.flip(Writable.validate({ secretNote: 3 })))
  expect(failure._tag).toBe('SchemaError')
  // Every issue, not the first: the missing title and the wrong note.
  expect(String(failure)).toMatch(/title[\s\S]*secretNote|secretNote[\s\S]*title/)
})

it('checks supplied Model write values without tightening reads or adding non-writable fields', () => {
  const nonblank = Schema.String.check(Schema.isPattern(/\S/, { message: 'Title cannot be blank' }))
  const shortTitle = nonblank.check(Schema.isMaxLength(5, { message: 'Title is too long' }))
  const tags = Schema.Array(Schema.String.check(Schema.isMinLength(2, { message: 'Tag is too short' })))
  class PostModel {
    static readonly table = 'posts'
    static readonly fields = {
      id: Schema.Int,
      title: Schema.String,
      tags: Schema.Array(Schema.String),
      private: Schema.String,
    }
    static readonly columns = { id: { column: { identity: true as const } } }
    static readonly computed = { excerpt: Schema.String }
    static readonly insert = Schema.Struct({ ...this.fields, title: shortTitle, tags: Schema.optionalKey(tags) })
    static readonly update = Schema.Struct({
      id: Schema.optionalKey(Schema.Int),
      title: Schema.optionalKey(shortTitle),
      tags: Schema.optionalKey(tags),
      private: Schema.optionalKey(Schema.String),
    })
    get excerpt() {
      return 'Summary'
    }
  }
  const serializer = defineSerializer(PostModel, {
    fields: ['id', 'title', 'tags', 'private', 'excerpt'],
    readOnly: ['private'],
    extra: { author: Schema.String },
  })
  const row = { id: 1, title: 'Legacy title', tags: ['x'], private: 'keep' }
  const read = { ...row, excerpt: 'Summary', author: 'Jo' }
  expect(serializer.serialize(row, { author: 'Jo' })).toEqual(read)
  expect(Schema.decodeUnknownSync(serializer.schema)(read)).toEqual(read)
  expect(Effect.runSync(serializer.validate({ ...read, title: 'Hello', tags: ['ts'] }))).toEqual({
    title: 'Hello',
    tags: ['ts'],
  })
  expect(Effect.runSync(serializer.validatePartial({ ...read, title: 'Hello', tags: ['ts'] }))).toEqual({
    title: 'Hello',
    tags: ['ts'],
  })
  expect(Effect.runSync(serializer.validate({ title: 'Hello' }))).toEqual({ title: 'Hello' })
  expect(Effect.runSync(serializer.validatePartial({ tags: [] }))).toEqual({ tags: [] })
  const invalid = (body: { title: string; tags: string[] }) => Effect.runSync(Effect.flip(serializer.validate(body)))
  expect(fieldErrors(invalid({ title: ' ', tags: ['x'] }))).toEqual({
    title: ['Title cannot be blank'],
    'tags.0': ['Tag is too short'],
  })
  const invalidPatch = Effect.runSync(Effect.flip(serializer.validatePartial({ title: row.title, tags: ['x'] })))
  expect(fieldErrors(invalidPatch)).toEqual({ title: ['Title is too long'], 'tags.0': ['Tag is too short'] })
  expectTypeOf(serializer.partial.fields.title).toEqualTypeOf(PostModel.update.fields.title)
  expectTypeOf(serializer.partial.Type).toEqualTypeOf<{ readonly title?: string; readonly tags?: readonly string[] }>()
  expect(() => Schema.decodeUnknownSync(serializer.partial)({ title: undefined })).toThrow()
})

it('reads and validates nested related rows by one field of their Model', async () => {
  const tags = Object.assign(Schema.Struct({ id: Schema.Number, name: Schema.String }), {
    table: 'tags',
    insert: { fields: { name: Schema.String.check(Schema.isMaxLength(5, { message: 'too long' })) } },
  })
  const Serializer = defineSerializer(posts, { fields: ['title'], nested: { tagList: nested(tags, 'name') } })
  expect(Serializer.serialize({ title: 'T' }, { tagList: ['a', 'b'] })).toEqual({ title: 'T', tagList: ['a', 'b'] })
  expect(await Effect.runPromise(Serializer.validate({ title: 'T', tagList: ['ok'] }))).toEqual({
    title: 'T',
    tagList: ['ok'],
  })
  const refused = await Effect.runPromise(
    Effect.flip(Serializer.validate({ title: 'T', tagList: ['ok', 'far too long'] })),
  )
  expect(fieldErrors(refused)).toEqual({ 'tagList.1': ['too long'] })
  expect(await Effect.runPromise(Serializer.validatePartial({ tagList: [] }))).toEqual({ tagList: [] })
  expectTypeOf<typeof Serializer.input.Type>().toEqualTypeOf<{
    readonly title: string
    readonly tagList?: readonly string[]
  }>()
})
