import { makeAtomStore } from '@sleekstack/core'
import { Store } from '@sleekstack/ui'
import { Context, Deferred, Effect, Exit, Option, Schema } from 'effect'
import { expect, expectTypeOf, it } from 'vitest'
import { defineRecord, defineSerializer, fieldErrors, type RecordAdapter, useDraft } from '../index'

const Person = defineRecord('person', {
  id: 'id',
  fields: {
    id: Schema.Number,
    name: Schema.NonEmptyString,
    age: Schema.NumberFromString.check(Schema.isInt()),
    admin: Schema.Boolean,
  },
  writable: ['name', 'age'],
  filterable: ['name'],
  relations: { teams: Schema.Array(Schema.Struct({ name: Schema.String })) },
})

it('keeps relation and server fields on reads only, and preserves both sides of a codec', () => {
  const fields = { name: 'Jo', age: '27' }
  const wire = { ...fields, id: 8, admin: true, teams: [{ name: 'Design' }] }
  const person = Schema.decodeUnknownSync(Person.schema)(wire)
  expect(person.age).toBe(27)
  expect(Schema.encodeSync(Person.listSchema)([person])).toEqual([wire])
  const error = Effect.runSync(Effect.flip(Schema.decodeUnknownEffect(Person.schema)({ ...wire, teams: [{}] })))
  expect(Object.keys(fieldErrors(error))).toEqual(['teams.0.name'])
  expect(Person.draft.create(wire)).toEqual(fields)
  expect(Schema.decodeUnknownSync(Person.createSchema)(wire)).toEqual({ name: 'Jo', age: 27 })
  expect(Schema.decodeUnknownSync(Person.updateSchema)({ age: '28', id: 5 })).toEqual({ age: 28 })
  expect(() => Schema.decodeUnknownSync(Person.createSchema)({ name: 'Jo' })).toThrow()
  expect(() => Schema.decodeUnknownSync(Person.updateSchema)({ name: '' })).toThrow()
  expectTypeOf<typeof Person.createSchema.Type>().toEqualTypeOf<{ readonly name: string; readonly age: number }>()
  expectTypeOf<typeof Person.createSchema.Encoded>().toEqualTypeOf<{ readonly name: string; readonly age: string }>()
  expectTypeOf<typeof Person.updateSchema.Type>().toEqualTypeOf<{
    readonly name?: string | undefined
    readonly age?: number | undefined
  }>()
})

it('keeps Draft fields encoded until toDto and validates the conversion', () => {
  const seed = { name: 'Jo', age: '27' }
  const form = Person.draft.create(seed)
  expect(Schema.decodeUnknownSync(Person.draftSchema)(form)).toEqual(seed)
  expect(Effect.runSync(Person.draft.toDto(form))).toEqual({ name: 'Jo', age: 27 })
  const error = Effect.runSync(Effect.flip(Person.draft.toDto({ name: '', age: 'bad' })))
  expect(Object.keys(fieldErrors(error)).sort()).toEqual(['age', 'name'])
  expectTypeOf<typeof Person.draftSchema.Type>().toEqualTypeOf<typeof Person.createSchema.Encoded>()
  const store = makeAtomStore()
  const draft = Effect.runSync(Effect.provideService(useDraft(Person.draft, seed), Store, store))
  store.set(draft.field('age'), '30')
  expect(Effect.runSync(Effect.provideService(draft.toDto(), Store, store))).toEqual({ name: 'Jo', age: 30 })
  store.dispose()
})

it('refuses invalid allowlists and attempts to add server fields with overrides', () => {
  const fields = { id: Schema.Number, title: Schema.String }
  // @ts-expect-error Only declared fields can be writable.
  expect(() => defineRecord('post', { id: 'id', fields, writable: ['missing'] })).toThrow(/writable/)
  // @ts-expect-error An empty Effect Struct would let arbitrary properties through.
  expect(() => defineRecord('post', { id: 'id', fields, writable: [] })).toThrow(/writable/)
  // @ts-expect-error An override cannot add id to the allowed writes.
  expect(() => defineRecord('post', { id: 'id', fields, writable: ['title'], update: { id: Schema.Number } })).toThrow(
    /id/,
  )
  expect(() =>
    // @ts-expect-error A relation cannot replace a declared field.
    defineRecord('post', { id: 'id', fields, writable: ['title'], relations: { title: Schema.Number } }),
  ).toThrow(/title/)
  // @ts-expect-error Only known fields can be filterable.
  expect(() => defineRecord('post', { id: 'id', fields, writable: ['title'], filterable: ['nope'] })).toThrow(/nope/)
  // @ts-expect-error The id must name a field.
  expect(() => defineRecord('post', { id: 'key', fields })).toThrow(/key/)
  // @ts-expect-error A read-only Record Type has no write overrides.
  expect(() => defineRecord('post', { id: 'id', fields, create: { title: Schema.String } })).toThrow(/title/)
})

it('allows only selected filters and validates pagination', () => {
  const query = Schema.decodeUnknownSync(Person.querySchema)
  expect(query({ name: 'Jo', admin: true, age: '3', limit: 5, offset: 0 })).toEqual({ name: 'Jo', limit: 5, offset: 0 })
  expect(query({})).toEqual({})
  expect(() => query({ limit: 0 })).toThrow()
  expect(() => query({ offset: -1 })).toThrow()
  expect(() => query({ name: 7 })).toThrow()
})

it('lets each operation refine writable fields without widening other operations', () => {
  const Post = defineRecord('post', {
    id: 'slug',
    fields: { slug: Schema.String, title: Schema.String, body: Schema.String },
    writable: ['title', 'body'],
    create: { title: Schema.NonEmptyString },
    update: { body: Schema.optional(Schema.NonEmptyString) },
    draft: { body: Schema.optional(Schema.String) },
    query: { tag: Schema.optional(Schema.String), limit: Schema.optional(Schema.NumberFromString) },
  })
  expect(Schema.decodeUnknownSync(Post.draftSchema)({ title: '' })).toEqual({ title: '' })
  expect(() => Schema.decodeUnknownSync(Post.createSchema)({ title: '', body: '' })).toThrow()
  expect(() => Schema.decodeUnknownSync(Post.updateSchema)({ title: '' })).toThrow()
  expect(() => Schema.decodeUnknownSync(Post.updateSchema)({ body: '' })).toThrow()
  expect(Schema.decodeUnknownSync(Post.querySchema)({ tag: 'news', limit: '2' })).toEqual({ tag: 'news', limit: 2 })
})

const postFields = {
  id: Schema.Int,
  title: Schema.String,
  summary: Schema.NullOr(Schema.String),
  pinned: Schema.Boolean,
  rank: Schema.Int,
}
const createTitle = Schema.String.check(Schema.isMinLength(1, { message: 'Title is required' }))
const updateTitle = Schema.String.check(Schema.isMaxLength(5, { message: 'Title is too long' }))
const summary = Schema.NullOr(Schema.String.check(Schema.isMinLength(2, { message: 'Summary is too short' })))
const rank = Schema.Int.check(Schema.isGreaterThan(0, { message: 'Rank must be positive' }))
const PostSerializer = defineSerializer(
  {
    table: 'posts',
    fields: postFields,
    insert: Schema.Struct({
      ...postFields,
      title: createTitle,
      summary: Schema.optionalKey(summary),
      pinned: Schema.optionalKey(Schema.Boolean),
      rank,
    }),
    update: Schema.Struct({
      id: Schema.optionalKey(Schema.Int),
      title: Schema.optionalKey(updateTitle),
      summary: Schema.optionalKey(summary),
      pinned: Schema.optionalKey(Schema.Boolean),
      rank: Schema.optionalKey(rank),
    }),
  },
  { fields: ['id', 'title', 'summary', 'pinned', 'rank'], extra: { tags: Schema.Array(Schema.String) } },
)

it('inherits the write checks without changing read fields, Drafts, or Record Type optionality', () => {
  const Post = defineRecord('post', {
    id: 'id',
    fields: { ...PostSerializer.fields, pinned: Schema.optionalKey(Schema.Boolean), rank: Schema.NumberFromString },
    serializer: PostSerializer,
    writable: ['title', 'summary', 'pinned', 'tags', 'rank'],
    filterable: ['title'],
    draft: { tags: Schema.optionalKey(Schema.Array(Schema.String)) },
  })
  const legacy = { id: 1, title: 'Legacy title', summary: 'x', tags: [], rank: '1' }
  expect(Schema.decodeUnknownSync(Post.schema)(legacy)).toEqual({ ...legacy, rank: 1 })
  expect(Schema.decodeUnknownSync(Post.querySchema)({ title: legacy.title })).toEqual({ title: legacy.title })
  const draft = Post.draft.create({ ...legacy, title: '' })
  expect(Schema.decodeUnknownSync(Post.draftSchema)(draft)).toEqual({ title: '', summary: 'x', tags: [], rank: '1' })
  expect(Schema.decodeUnknownSync(Post.draftSchema)({ title: '', summary: null, rank: '1' })).toEqual({
    title: '',
    summary: null,
    rank: '1',
  })
  expect(fieldErrors(Effect.runSync(Effect.flip(Post.draft.toDto(draft))))).toEqual({
    title: ['Title is required'],
    summary: ['Summary is too short'],
  })
  const create = Schema.decodeUnknownSync(Post.createSchema)
  expect(create({ ...legacy, summary: null })).toEqual({ title: legacy.title, summary: null, tags: [], rank: 1 })
  expect(() => create({ title: 'Title', tags: [], rank: '1' })).toThrow(/summary/)
  expect(() => create({ ...legacy, summary: null, pinned: undefined })).toThrow(/pinned/)
  const update = Schema.decodeUnknownSync(Post.updateSchema)
  expect(update({ rank: '2', summary: null, title: undefined })).toEqual({ rank: 2, summary: null, title: undefined })
  expect(() => update({ title: legacy.title })).toThrow(/Title is too long/)
  expect(() => update({ rank: '0' })).toThrow(/Rank must be positive/)
  expectTypeOf(Post.createSchema.Encoded).toEqualTypeOf<{
    readonly title: string
    readonly summary: string | null
    readonly pinned?: boolean
    readonly tags: readonly string[]
    readonly rank: string
  }>()
  expectTypeOf(Post.updateSchema.Type).toEqualTypeOf<{
    readonly title?: string | undefined
    readonly summary?: string | null | undefined
    readonly pinned?: boolean | undefined
    readonly tags?: readonly string[] | undefined
    readonly rank?: number | undefined
  }>()
})

it('keeps explicit create and update replacements and the Record Type writable list', () => {
  const Post = defineRecord('post', {
    id: 'id',
    fields: PostSerializer.fields,
    serializer: PostSerializer,
    writable: ['title', 'summary'],
    create: { title: Schema.String },
    update: { summary: Schema.NullOr(Schema.String) },
  })
  const create = Schema.decodeUnknownSync(Post.createSchema)
  expect(create({ id: 1, title: '', summary: null, pinned: true })).toEqual({ title: '', summary: null })
  expect(() => create({ title: 'Title', summary: 'x' })).toThrow(/Summary is too short/)
  const update = Schema.decodeUnknownSync(Post.updateSchema)
  expect(update({ title: 'Legacy title', summary: 'x', pinned: true })).toEqual({ title: 'Legacy title', summary: 'x' })
  expect(() => update({ title: '' })).toThrow(/summary/)
})

const TaskRecord = defineRecord('task', {
  id: 'key',
  fields: { key: Schema.Int, title: Schema.NonEmptyString, rank: Schema.NumberFromString.check(Schema.isInt()) },
  writable: ['title', 'rank'],
  filterable: ['rank'],
})
type TaskWire = typeof TaskRecord.schema.Encoded
class Tasks extends Context.Service<Tasks, Map<number, TaskWire>>()('test/Tasks') {}
class MissingTask extends Schema.TaggedError<MissingTask>()('MissingTask', {}) {}

const Task = TaskRecord.withAdapter({
  find: (key) =>
    Effect.flatMap(Tasks, (tasks) =>
      Effect.fromNullishOr(tasks.get(key)).pipe(Effect.mapError(() => new MissingTask())),
    ),
  where: ({ rank, limit, offset = 0 }) =>
    Effect.map(Tasks, (tasks) => {
      const matching = [...tasks.values()].filter((task) => rank === undefined || Number(task.rank) === rank)
      return {
        items: matching
          .slice(offset, limit === undefined ? undefined : offset + limit)
          .map((wire) => Schema.decodeSync(TaskRecord.schema)(wire)),
        total: matching.length,
      }
    }),
  create: ({ title, rank }) =>
    Effect.map(Tasks, (tasks) => {
      const saved = { key: tasks.size + 1, title, rank: String(rank) }
      tasks.set(saved.key, saved)
      return saved
    }),
  update: (key, patch) =>
    Effect.flatMap(Tasks, (tasks) => {
      const old = tasks.get(key)
      if (!old) return Effect.fail(new MissingTask())
      const saved = {
        ...old,
        title: patch.title ?? old.title,
        rank: patch.rank === undefined ? old.rank : String(patch.rank),
      }
      tasks.set(key, saved)
      return Effect.succeed(saved)
    }),
  delete: (key) =>
    Effect.map(Tasks, (tasks) => {
      tasks.delete(key)
    }),
})

it('uses one Record Type and one Identity Map for reads, pushes and evictions, with the original id field', async () => {
  const store = makeAtomStore()
  const wire = { key: 1, title: 'First', rank: '2' }
  const saved = { ...wire, rank: 2 }
  const tasks = new Map([[wire.key, wire]])
  const run = <A, E>(effect: Effect.Effect<A, E, Store | Tasks>) =>
    Effect.runPromise(effect.pipe(Effect.provideService(Store, store), Effect.provideService(Tasks, tasks)))
  try {
    expect(await run(Task.find(1))).toEqual(saved)
    expect(store.get(Task.atom(1))).toEqual(Option.some(saved))
    expect(Task.atom(1)).toBe(TaskRecord.atom(1))
    expect(await run(Task.push({ ...wire, rank: '4' }))).toEqual({ ...saved, rank: 4 })
    expect(store.get(Task.atom(1))).toEqual(Option.some({ ...saved, rank: 4 }))
    await run(Task.evict(1))
    expect(store.get(Task.atom(1))).toEqual(Option.none())
    expect(await run(Effect.flip(Task.find(2)))).toEqual(new MissingTask())
  } finally {
    await store.dispose()
  }
})

it('validates Record Type operations, preserves page metadata and lets the caller publish accepted changes', async () => {
  const tasks = new Map<number, TaskWire>()
  const run = <A, E>(effect: Effect.Effect<A, E, Tasks>) =>
    Effect.runPromise(Effect.provideService(effect, Tasks, tasks))
  expect(await run(Effect.flip(Task.create({ title: '', rank: 2 })))).toBeInstanceOf(Schema.SchemaError)
  expect(tasks.size).toBe(0)
  expect(await run(Task.create({ title: 'First', rank: 2 }))).toEqual({ key: 1, title: 'First', rank: 2 })
  expect(await run(Task.update(1, { rank: 3 }))).toEqual({ key: 1, title: 'First', rank: 3 })
  expect(await run(Task.all())).toEqual({ items: [{ key: 1, title: 'First', rank: 3 }], total: 1 })
  expect(await run(Task.where({ rank: 2 }))).toEqual({ items: [], total: 0 })
  expect(await run(Effect.flip(Task.where({ limit: 0 })))).toBeInstanceOf(Schema.SchemaError)
  await run(Task.delete(1))
  expect(await run(Task.all())).toEqual({ items: [], total: 0 })
})

it('only exposes operations the Record Type and adapter declare', () => {
  const Reader = TaskRecord.withAdapter({ find: () => Effect.fail(new MissingTask()) })
  const ReadOnly = defineRecord('read-only', { id: 'key', fields: TaskRecord.schema.fields }).withAdapter({
    create: () => Effect.succeed({ key: 1, title: 'x', rank: '1' }),
  })
  expect(Object.keys(ReadOnly)).not.toContain('create')
  expect(Object.keys(ReadOnly)).not.toContain('createSchema')
  // @ts-expect-error Without writable, create has no input Schema to validate with.
  void ReadOnly.create
  expect(Object.keys(TaskRecord)).not.toContain('find')
  expect(Object.keys(Reader)).not.toContain('update')
  expectTypeOf<TaskId>().toEqualTypeOf<number>()
  expectTypeOf<Effect.Services<ReturnType<typeof Task.find>>>().toEqualTypeOf<Tasks>()
  expectTypeOf<Effect.Error<ReturnType<typeof Reader.find>>>().toEqualTypeOf<MissingTask | Schema.SchemaError>()
  // @ts-expect-error A read-only adapter does not expose writes.
  void Reader.update
  void (() => {
    // @ts-expect-error The identity field must decode to a required string or number.
    defineRecord('invalid', { id: 'live', fields: { live: Schema.Boolean, name: Schema.String }, writable: ['name'] })
  })
})

type TaskId = Parameters<typeof Task.atom>[0]

it('preserves an adapter method receiver and only adds all for queries that allow no filters', async () => {
  const Scoped = defineRecord('scoped', {
    id: 'key',
    fields: { key: Schema.Int, title: Schema.String },
    writable: ['title'],
    query: { owner: Schema.String },
  })
  const adapter = {
    expected: 'ada',
    where(query: typeof Scoped.querySchema.Type) {
      return Effect.succeed(query.owner === this.expected ? ['ada'] : [])
    },
  }
  const Bound = Scoped.withAdapter(adapter)
  expect(await Effect.runPromise(Bound.where({ owner: 'ada' }))).toEqual(['ada'])
  expect('all' in Bound).toBe(false)
  // @ts-expect-error This Record Type requires an owner for every query.
  void Bound.all
})

it('forwards operations to the service of an adapter Tag', async () => {
  class TaskReader extends Context.Service<
    TaskReader,
    { readonly find: (key: number) => Effect.Effect<TaskWire, MissingTask> }
  >()('test/TaskReader') {}
  const Reader = TaskRecord.withAdapter(TaskReader)
  const store = makeAtomStore()
  const run = <A, E>(effect: Effect.Effect<A, E, TaskReader | Store>) =>
    Effect.runPromiseExit(
      effect.pipe(
        Effect.provideService(Store, store),
        Effect.provideService(TaskReader, {
          find: (key) =>
            key === 1 ? Effect.succeed({ key, title: 'one', rank: '2' }) : Effect.fail(new MissingTask()),
        }),
      ),
    )
  expect(await run(Reader.find(1))).toEqual(Exit.succeed({ key: 1, title: 'one', rank: 2 }))
  expect(await run(Reader.find(2))).toEqual(Exit.fail(new MissingTask()))
  expectTypeOf<Effect.Error<ReturnType<typeof Reader.find>>>().toEqualTypeOf<MissingTask | Schema.SchemaError>()
  expectTypeOf<Effect.Services<ReturnType<typeof Reader.find>>>().toEqualTypeOf<TaskReader>()
  // @ts-expect-error The Tag's service supplies only find.
  void Reader.update
  const missing = (Reader as unknown as { update: typeof Task.update }).update(1, { title: 'x' })
  expect(Exit.hasDies(await run(missing as never))).toBe(true)
  store.dispose()
})

it('does not require callers to assume optional adapter operations are present', () => {
  type Adapter = RecordAdapter<
    number,
    TaskWire,
    typeof Task.createSchema.Type,
    typeof Task.updateSchema.Type,
    typeof Task.querySchema.Type
  >
  const reader = (adapter: Adapter) => TaskRecord.withAdapter(adapter)
  const none = reader({})
  expect('find' in none).toBe(false)
  expectTypeOf<typeof none.find>().toExtend<undefined | ((key: number) => unknown)>()
  // @ts-expect-error A dynamically supplied adapter can omit find.
  void (() => none.find(1))
})

it('does not share a pending find between different adapter bindings of the same Record Type', async ({
  onTestFinished,
}) => {
  const store = makeAtomStore()
  onTestFinished(() => store.dispose())
  const run = <A, E>(effect: Effect.Effect<A, E, Store>) =>
    Effect.runPromiseExit(Effect.provideService(effect, Store, store))
  const firstStarted = Deferred.makeUnsafe<void>()
  const firstWire = Deferred.makeUnsafe<TaskWire>()
  const first = TaskRecord.withAdapter({
    find: () => Effect.andThen(Deferred.succeed(firstStarted, undefined), Deferred.await(firstWire)),
  })
  const second = TaskRecord.withAdapter({ find: () => Effect.succeed({ key: 1, title: 'second', rank: '1' }) })
  const a = run(first.find(1))
  await Effect.runPromise(Deferred.await(firstStarted))
  const b = run(second.find(1))
  const secondExit = await Promise.race([b, new Promise((resolve) => setTimeout(resolve, 50))])
  await Effect.runPromise(Deferred.succeed(firstWire, { key: 1, title: 'first', rank: '1' }))
  expect(secondExit).toEqual(Exit.succeed({ key: 1, title: 'second', rank: 1 }))
  expect(Exit.hasInterrupts(await a)).toBe(true)
})
