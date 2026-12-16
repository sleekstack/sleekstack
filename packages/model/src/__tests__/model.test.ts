import { makeAtomStore } from '@sleekstack/core'
import { Store } from '@sleekstack/ui'
import { Context, Deferred, Effect, Exit, Option, Schema } from 'effect'
import { expect, expectTypeOf, it } from 'vitest'
import { defineModel, fieldErrors, type ModelAdapter, useDraft } from '../index'

const Person = defineModel('person', {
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
  expect(() => defineModel('post', { fields, writable: ['missing'] })).toThrow(/writable/)
  // @ts-expect-error An empty Effect Struct would let arbitrary properties through.
  expect(() => defineModel('post', { fields, writable: [] })).toThrow(/writable/)
  // @ts-expect-error An override cannot add id to the allowed writes.
  expect(() => defineModel('post', { fields, writable: ['title'], update: { id: Schema.Number } })).toThrow(/id/)
  // @ts-expect-error A relation cannot replace a declared field.
  expect(() => defineModel('post', { fields, writable: ['title'], relations: { title: Schema.Number } })).toThrow(
    /title/,
  )
  // @ts-expect-error Only known fields can be filterable.
  expect(() => defineModel('post', { fields, writable: ['title'], filterable: ['nope'] })).toThrow(/nope/)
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
  const Post = defineModel('post', {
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

const TaskModel = defineModel('task', {
  id: 'key',
  fields: { key: Schema.Int, title: Schema.NonEmptyString, rank: Schema.NumberFromString.check(Schema.isInt()) },
  writable: ['title', 'rank'],
  filterable: ['rank'],
})
type TaskWire = typeof TaskModel.schema.Encoded
class Tasks extends Context.Service<Tasks, Map<number, TaskWire>>()('test/Tasks') {}
class MissingTask extends Schema.TaggedError<MissingTask>()('MissingTask', {}) {}

const Task = TaskModel.withAdapter({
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
          .map((wire) => Schema.decodeSync(TaskModel.schema)(wire)),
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

it('uses one Model and one Identity Map for reads, pushes and evictions, with the original id field', async () => {
  const store = makeAtomStore()
  const wire = { key: 1, title: 'First', rank: '2' }
  const saved = { ...wire, rank: 2 }
  const tasks = new Map([[wire.key, wire]])
  const run = <A, E>(effect: Effect.Effect<A, E, Store | Tasks>) =>
    Effect.runPromise(effect.pipe(Effect.provideService(Store, store), Effect.provideService(Tasks, tasks)))
  try {
    expect(await run(Task.find(1))).toEqual(saved)
    expect(store.get(Task.atom(1))).toEqual(Option.some(saved))
    expect(Task.atom(1)).toBe(TaskModel.atom(1))
    expect(await run(Task.push({ ...wire, rank: '4' }))).toEqual({ ...saved, rank: 4 })
    expect(store.get(Task.atom(1))).toEqual(Option.some({ ...saved, rank: 4 }))
    await run(Task.evict(1))
    expect(store.get(Task.atom(1))).toEqual(Option.none())
    expect(await run(Effect.flip(Task.find(2)))).toEqual(new MissingTask())
  } finally {
    await store.dispose()
  }
})

it('validates Model operations, preserves page metadata and lets the caller publish accepted changes', async () => {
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

it('only exposes operations the Model and adapter declare', () => {
  const Reader = TaskModel.withAdapter({ find: () => Effect.fail(new MissingTask()) })
  expect(Object.keys(Person)).not.toContain('atom')
  expect(Object.keys(TaskModel)).not.toContain('find')
  expect(Object.keys(Reader)).not.toContain('update')
  expectTypeOf<TaskId>().toEqualTypeOf<number>()
  expectTypeOf<Effect.Services<ReturnType<typeof Task.find>>>().toEqualTypeOf<Store | Tasks>()
  expectTypeOf<Effect.Error<ReturnType<typeof Reader.find>>>().toEqualTypeOf<MissingTask | Schema.SchemaError>()
  // @ts-expect-error A read-only adapter does not expose writes.
  void Reader.update
  void (() => {
    // @ts-expect-error The identity field must decode to a required string or number.
    defineModel('invalid', { id: 'live', fields: { live: Schema.Boolean, name: Schema.String }, writable: ['name'] })
  })
})

type TaskId = Parameters<typeof Task.atom>[0]

it('preserves an adapter method receiver and only adds all for queries that allow no filters', async () => {
  const Scoped = defineModel('scoped', {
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
  // @ts-expect-error This Model requires an owner for every query.
  void Bound.all
})

it('forwards operations to the service of an adapter Tag', async () => {
  class TaskReader extends Context.Service<
    TaskReader,
    { readonly find: (key: number) => Effect.Effect<TaskWire, MissingTask> }
  >()('test/TaskReader') {}
  const Reader = TaskModel.withAdapter(TaskReader)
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
  expectTypeOf<Effect.Services<ReturnType<typeof Reader.find>>>().toEqualTypeOf<Store | TaskReader>()
  // @ts-expect-error The Tag's service supplies only find.
  void Reader.update
  const missing = (Reader as unknown as { update: typeof Task.update }).update(1, { title: 'x' })
  expect(Exit.hasDies(await run(missing as never))).toBe(true)
  store.dispose()
})

it('does not require callers to assume optional identity or adapter operations are present', () => {
  type Adapter = ModelAdapter<
    number,
    TaskWire,
    typeof Task.createSchema.Type,
    typeof Task.updateSchema.Type,
    typeof Task.querySchema.Type
  >
  const reader = (adapter: Adapter) => TaskModel.withAdapter(adapter)
  const none = reader({})
  expect('find' in none).toBe(false)
  expectTypeOf<typeof none.find>().toExtend<undefined | ((key: number) => unknown)>()
  // @ts-expect-error A dynamically supplied adapter can omit find.
  void (() => none.find(1))
  const local = (id: 'key' | undefined) =>
    defineModel('optional', {
      id,
      fields: { key: Schema.Int, title: Schema.String },
      writable: ['title'],
    })
  expect('atom' in local(undefined)).toBe(false)
  // @ts-expect-error A Model without an id has no atom.
  void (() => local(undefined).atom(1))
})

it('does not share a pending find between different adapter bindings of the same Model', async ({ onTestFinished }) => {
  const store = makeAtomStore()
  onTestFinished(() => store.dispose())
  const run = <A, E>(effect: Effect.Effect<A, E, Store>) =>
    Effect.runPromiseExit(Effect.provideService(effect, Store, store))
  const firstStarted = Deferred.makeUnsafe<void>()
  const firstWire = Deferred.makeUnsafe<TaskWire>()
  const first = TaskModel.withAdapter({
    find: () => Effect.andThen(Deferred.succeed(firstStarted, undefined), Deferred.await(firstWire)),
  })
  const second = TaskModel.withAdapter({ find: () => Effect.succeed({ key: 1, title: 'second', rank: '1' }) })
  const a = run(first.find(1))
  await Effect.runPromise(Deferred.await(firstStarted))
  const b = run(second.find(1))
  const secondExit = await Promise.race([b, new Promise((resolve) => setTimeout(resolve, 50))])
  await Effect.runPromise(Deferred.succeed(firstWire, { key: 1, title: 'first', rank: '1' }))
  expect(secondExit).toEqual(Exit.succeed({ key: 1, title: 'second', rank: 1 }))
  expect(Exit.hasInterrupts(await a)).toBe(true)
})
