import { defineSerializer, fieldErrors } from '@sleekstack/record'
import { NotFound as RouteNotFound } from '@sleekstack/router'
import { Context, Data, Effect, Exit, Layer, Schema } from 'effect'
import { expect, expectTypeOf, it } from 'vitest'
import * as start from '../index'
import {
  type ActionName,
  ActionSet,
  CollectionController,
  type ControllerMethodsOf,
  defineActionSet,
  DetailController,
  ResponseStatus,
} from '../index'

it('does not export the old View factories', () => {
  for (const name of ['viewSet', 'CollectionView', 'DetailView']) expect(start).not.toHaveProperty(name)
})

class NotFound extends Data.TaggedError('NotFound')<{}> {}
class Forbidden extends Data.TaggedError('Forbidden')<{}> {}
class Unauthorized extends Data.TaggedError('Unauthorized')<{}> {}
class Invalid extends Data.TaggedError('Invalid')<{ readonly field: string }> {}

type Row = { readonly id: number; readonly author_id: number; readonly body: string }
const rows = new Map<number, Row>([[1, { id: 1, author_id: 7, body: 'first' }]])
const viewer = 7
let signedOut = false

const notes = defineActionSet({
  name: ['note', 'notes'],
  serializer: (row: Row) => ({ id: row.id, body: row.body }),
  record: ({ params }: { readonly params: { readonly id: number } }) =>
    Effect.fromNullishOr(rows.get(params.id)).pipe(Effect.mapError(() => new NotFound())),
  authorize: (action) => (action === 'create' && signedOut ? Effect.fail(new Unauthorized()) : Effect.void),
  authorizeRecord: (_action, row: Row) => (row.author_id === viewer ? Effect.void : Effect.fail(new Forbidden())),
  validate: {
    create: (body: { readonly body: string }) =>
      body.body.trim() ? Effect.succeed({ body: body.body.trim() }) : Effect.fail(new Invalid({ field: 'body' })),
  },
  /** Every note. */
  list: ({ query }: { readonly query: { readonly q?: string } }) =>
    Effect.succeed([...rows.values()].filter((row) => !query.q || row.body.includes(query.q))),
  /** Adds a note. */
  create: ({ body }: { readonly body: { readonly body: string } }) =>
    Effect.sync(() => {
      const row = { id: rows.size + 1, author_id: viewer, body: body.body }
      rows.set(row.id, row)
      return row
    }),
  /** One note. */
  retrieve: ({ record }: { readonly record: Row }) => Effect.succeed(record),
  /** Deletes a note. */
  destroy: ({ record }: { readonly record: Row }) => Effect.sync(() => void rows.delete(record.id)),
})

let status: number | undefined
const provided = <A, E>(effect: Effect.Effect<A, E, unknown>) =>
  effect.pipe(
    Effect.provideService(ResponseStatus, { set: (s: number) => Effect.sync(() => void (status = s)) }),
  ) as Effect.Effect<A, E>
const respond = <A, E>(effect: Effect.Effect<A, E, unknown>) => Effect.runPromiseExit(provided(effect))

it('runs inherited class actions with yielded Services and keeps HTTP details in the Controller', async () => {
  class Prefix extends Context.Service<Prefix, string>()('test/Prefix') {}
  class Base extends ActionSet({
    name: ['note', 'notes'],
    serializer: (text: string) => ({ text }),
  }) {
    *create({ body }: { body: string }) {
      if (!body) return yield* new Invalid({ field: 'body' })
      const prefix = yield* Prefix
      return prefix + body
    }
  }
  class Notes extends Base {}
  const shared = Notes.actions()
  expectTypeOf(shared.create).toEqualTypeOf<
    (input: { readonly body: string }) => Effect.Effect<{ text: string }, Invalid, Prefix>
  >()
  expect(await respond(Effect.flip(shared.create({ body: '' })))).toEqual(Exit.succeed(new Invalid({ field: 'body' })))
  status = undefined
  const direct = shared.create({ body: 'one' })
  expect(await Effect.runPromise(Effect.provideService(direct, Prefix, 'rpc:'))).toEqual({ text: 'rpc:one' })
  expect(status).toBeUndefined()
  class Collection extends Notes.collection() {}
  const post = Collection.run('POST')({ body: { note: 'one' } })
  expect(await respond(Effect.provideService(post, Prefix, 'rest:'))).toEqual(
    Exit.succeed({ note: { text: 'rest:one' } }),
  )
  expect(status).toBe(201)
})

it('checks Policies before lookup and before writes on both transports', async () => {
  class Viewer extends Context.Service<Viewer, number>()('test/Viewer') {}
  const events: string[] = []
  class SignedIn {
    *authorize() {
      events.push('login')
      if (!(yield* Viewer)) yield* new Unauthorized()
    }
  }
  class Owner {
    *authorizeRecord(_action: string, owner: number) {
      events.push('owner')
      if (owner !== (yield* Viewer)) yield* new Forbidden()
    }
  }
  class Notes extends ActionSet({
    name: ['note', 'notes'],
    serializer: String,
    policies: [SignedIn, Owner],
  }) {
    *record({ params }: { params: { id: number } }) {
      events.push('load')
      return params.id
    }
    *destroy() {
      events.push('delete')
    }
  }
  const input = { params: { id: 7 } }
  const remove = Notes.actions().destroy(input)
  expectTypeOf(remove).toEqualTypeOf<Effect.Effect<void, Unauthorized | Forbidden, Viewer>>()
  expect(await Effect.runPromise(Effect.flip(Effect.provideService(remove, Viewer, 0)))).toEqual(new Unauthorized())
  expect(events.splice(0)).toEqual(['login'])
  class Detail extends Notes.detail() {}
  const denied = Effect.provideService(Detail.run('DELETE')(input), Viewer, 8)
  expect(await Effect.runPromise(provided(Effect.flip(denied)))).toEqual(new Forbidden())
  expect(events.splice(0)).toEqual(['login', 'load', 'owner'])
  await Effect.runPromise(Effect.provideService(remove, Viewer, 7))
  expect(events).toEqual(['login', 'load', 'owner', 'delete'])
})

it.each(['permission_classes', 'permission', 'objectPermission', 'object', 'authorizeObject'])(
  'rejects the removed %s option',
  (key) => {
    expect(() => defineActionSet({ name: ['note', 'notes'], serializer: String, [key]: [] })).toThrow(key)
  },
)

it.each(['hasObjectPermission', 'authorizeObject'])('rejects a Policy with the old %s hook', async (hook) => {
  class Owner {
    authorize() {
      return Effect.void
    }
    [hook]() {
      return Effect.fail(new Forbidden())
    }
  }
  const notes = defineActionSet({
    name: ['note', 'notes'],
    serializer: String,
    policies: [Owner],
    destroy: () => Effect.void,
  })
  await expect(Effect.runPromise(notes.actions.destroy({}))).rejects.toThrow(
    'Owner must use authorize or authorizeRecord',
  )
})

it('does not silently allow an empty Policy', async () => {
  class Empty {}
  const notes = defineActionSet({
    name: ['note', 'notes'],
    serializer: String,
    policies: [Empty],
    list: () => Effect.succeed([]),
  })
  await expect(Effect.runPromise(notes.actions.list({}))).rejects.toThrow('Empty has no authorization hook')
})

it('refuses to run a protected detail action without a lookup', async () => {
  class Owner {
    authorizeRecord() {
      return Effect.void
    }
  }
  class Notes extends ActionSet({ name: ['note', 'notes'], serializer: String, policies: [Owner] }) {
    *destroy() {
      throw new Error('must not run')
    }
  }
  await expect(Effect.runPromise(Notes.actions().destroy({}))).rejects.toThrow('needs a record lookup')
})

it('serves each action under its envelope, with 201 for a create and no body for a destroy', async () => {
  const Collection = class extends notes.collection {}
  const Detail = class extends notes.detail {}
  expect(await respond(Collection.run('GET')({ query: {} }))).toEqual(
    Exit.succeed({ notes: [{ id: 1, body: 'first' }] }),
  )
  status = undefined
  expect(await respond(Collection.run('POST')({ body: { note: { body: ' second ' } } }))).toEqual(
    Exit.succeed({ note: { id: 2, body: 'second' } }),
  )
  expect(status).toBe(201)
  expect(await respond(Detail.run('GET')({ params: { id: 2 } }))).toEqual(
    Exit.succeed({ note: { id: 2, body: 'second' } }),
  )
  expect(await respond(Detail.run('DELETE')({ params: { id: 2 } }))).toEqual(Exit.succeed(undefined))
  expect([...rows.keys()]).toEqual([1])
})

it('fails before the hook: a missing record, a refused viewer, an invalid body', async () => {
  rows.set(9, { id: 9, author_id: 8, body: 'theirs' })
  const failure = (effect: Effect.Effect<unknown, unknown, unknown>) => Effect.runPromise(provided(Effect.flip(effect)))
  expect(await failure(notes.actions.retrieve({ params: { id: 404 } }))).toBeInstanceOf(NotFound)
  expect(await failure(notes.actions.destroy({ params: { id: 9 } }))).toBeInstanceOf(Forbidden)
  expect(rows.has(9)).toBe(true)
  expect(await failure(notes.actions.create({ body: { body: '  ' } }))).toEqual(new Invalid({ field: 'body' }))
  // Authorization comes first: a signed-out create is refused before its body is checked.
  signedOut = true
  expect(await failure(notes.actions.create({ body: { body: '  ' } }))).toBeInstanceOf(Unauthorized)
  signedOut = false
  rows.delete(9)
})

it('answers a page with its count, and types each route from the definition', async () => {
  const paged = defineActionSet({
    name: ['note', 'notes'],
    serializer: (row: Row) => Effect.succeed(row.body),
    list: () => Effect.succeed({ rows: [...rows.values()], count: 40 }),
  })
  const Collection = class extends paged.collection {}
  expect(await respond(Collection.run('GET')({}))).toEqual(Exit.succeed({ notes: ['first'], notesCount: 40 }))

  type Served = ControllerMethodsOf<typeof Collection>
  expectTypeOf<keyof Served>().toEqualTypeOf<'GET'>()
  type Detail = ControllerMethodsOf<ReturnType<() => typeof notes.detail>>
  expectTypeOf<keyof Detail>().toEqualTypeOf<'GET' | 'DELETE'>()
  expectTypeOf<Parameters<Detail['DELETE']>[0]>().toEqualTypeOf<{ readonly params: { readonly id: number } }>()
  expectTypeOf<Effect.Error<ReturnType<Detail['DELETE']>>>().toEqualTypeOf<NotFound | Forbidden | Unauthorized>()
  type Posted = ControllerMethodsOf<typeof notes.collection>['POST']
  expectTypeOf<Effect.Error<ReturnType<Posted>>>().toEqualTypeOf<Invalid | Unauthorized>()
  expectTypeOf<Parameters<Posted>[0]>().toEqualTypeOf<{ readonly body: { readonly note: { readonly body: string } } }>()
  expectTypeOf<Effect.Success<ReturnType<Posted>>>().toEqualTypeOf<{
    readonly note: { id: number; body: string }
  }>()
})

it('runs class action methods with services from the current request', async () => {
  const Prefix = Context.Service<{ readonly text: string }>('test/ActionPrefix')
  class Note extends DetailController({
    name: ['note', 'notes'],
    serializer: (text: string) => text,
    dependencies: { prefix: Prefix },
    retrieve: () => Effect.succeed('fallback'),
  }) {
    *retrieve({ params }: { readonly params: { readonly id: number } }) {
      if (params.id === 0) return yield* new NotFound()
      return `${this.prefix.text}${params.id}`
    }

    *destroy({ params }: { readonly params: { readonly id: number } }) {
      if (params.id === 0) yield* new Forbidden()
    }
  }

  type Methods = ControllerMethodsOf<typeof Note>
  expectTypeOf<keyof Methods>().toEqualTypeOf<'GET' | 'DELETE'>()
  expectTypeOf<Parameters<Methods['GET']>[0]>().toEqualTypeOf<{ readonly params: { readonly id: number } }>()
  expectTypeOf<Effect.Error<ReturnType<Methods['GET']>>>().toEqualTypeOf<NotFound>()

  const get = Note.run('GET')({ params: { id: 2 } }) as Effect.Effect<unknown, unknown, typeof Prefix.Identifier>
  expect(await respond(Effect.provideService(get, Prefix, { text: 'note ' }))).toEqual(Exit.succeed({ note: 'note 2' }))
  expect(await respond(Effect.provideService(get, Prefix, { text: '#' }))).toEqual(Exit.succeed({ note: '#2' }))
  const remove = Note.run('DELETE')({ params: { id: 0 } }) as typeof get
  expect(await Effect.runPromise(Effect.flip(Effect.provideService(remove, Prefix, { text: '#' })))).toEqual(
    new Forbidden(),
  )
})

it('keeps class overrides local to the Controller and runs them after authorization and validation', async () => {
  const actions = defineActionSet({
    name: ['note', 'notes'],
    serializer: (body: string) => body,
    *authorize() {
      if (signedOut) yield* new Unauthorized()
    },
    validate: {
      *create(body: { readonly text: string }) {
        return yield* Effect.succeed(body.text.trim())
      },
    },
    create: ({ body }: { readonly body: string }) => Effect.succeed(body),
  })
  class Notes extends actions.collection {
    create({ body }: { readonly body: string }) {
      return Effect.succeed(body.toUpperCase())
    }
  }

  const body = { text: ' draft ' }
  const post = Notes.run('POST')({ body: { note: body } })
  expect(await respond(post)).toEqual(Exit.succeed({ note: 'DRAFT' }))
  expect(await respond(actions.actions.create({ body }))).toEqual(Exit.succeed('draft'))
  signedOut = true
  try {
    expect(await Effect.runPromise(provided(Effect.flip(post)))).toEqual(new Unauthorized())
  } finally {
    signedOut = false
  }
})

it('runs generator hooks in an Action Set on every run', async () => {
  const set = defineActionSet({
    name: ['note', 'notes'],
    *authorize() {
      yield* Effect.void
    },
    *list() {
      return yield* Effect.succeed(['a'])
    },
    *serializer(row: string) {
      return yield* Effect.succeed(row.toUpperCase())
    },
  })
  const list = set.actions.list({})
  expectTypeOf<Effect.Success<typeof list>>().toEqualTypeOf<ReadonlyArray<string>>()
  expect(await respond(list)).toEqual(Exit.succeed(['A']))
  expect(await respond(list)).toEqual(Exit.succeed(['A']))
})

const checkedTitle = Schema.String.check(Schema.isPattern(/\S/, { message: 'Title cannot be blank' }))
const checkedCode = Schema.String.check(Schema.isPattern(/\S/, { message: 'Code cannot be blank' }))
const Snippet = Object.assign(Schema.Struct({ id: Schema.Number, title: Schema.String, code: Schema.String }), {
  table: 'snippets',
  columns: { id: { column: { identity: true as const } } },
  insert: Schema.Struct({ id: Schema.Number, title: checkedTitle, code: checkedCode }),
  update: Schema.Struct({
    id: Schema.optionalKey(Schema.Number),
    title: Schema.optionalKey(checkedTitle),
    code: Schema.optionalKey(checkedCode),
  }),
})
const SnippetSerializer = defineSerializer(Snippet, { fields: ['id', 'title', 'code'] })
type SnippetRow = typeof Snippet.Type

class Store extends Data.TaggedError('Store')<{}> {}
// A Repository's default methods over a Map, as `@sleekstack/model/server` gives them.
const snippetRows = new Map<number, SnippetRow>()
class Snippets extends Context.Service<
  Snippets,
  {
    all(options?: {
      readonly limit?: number
      readonly offset?: number
      readonly orderBy?: ReadonlyArray<readonly [string, 'asc' | 'desc']>
    }): Effect.Effect<ReadonlyArray<SnippetRow>, Store>
    count(): Effect.Effect<number, Store>
    get(where: { readonly id: number }): Effect.Effect<SnippetRow | undefined, Store>
    create(values: Omit<SnippetRow, 'id'>): Effect.Effect<SnippetRow, Store>
    update(where: { readonly id: number }, values: Partial<SnippetRow>): Effect.Effect<void, Store>
    delete(where: { readonly id: number }): Effect.Effect<void, Store>
  }
>()('test/Snippets') {}
const SnippetsLive = Layer.succeed(Snippets, {
  all: (options) =>
    Effect.sync(() => {
      const offset = options?.offset ?? 0
      const [[field, direction] = ['id', 'asc']] = options?.orderBy ?? []
      const rows = [...snippetRows.values()].sort((a, b) => {
        const [x, y] = [a[field as keyof SnippetRow], b[field as keyof SnippetRow]]
        return (x < y ? -1 : x > y ? 1 : 0) * (direction === 'desc' ? -1 : 1)
      })
      return rows.slice(offset, options?.limit === undefined ? undefined : offset + options.limit)
    }),
  count: () => Effect.sync(() => snippetRows.size),
  get: ({ id }) => Effect.sync(() => snippetRows.get(id)),
  create: (values) =>
    Effect.sync(() => {
      const row = { id: snippetRows.size + 1, ...values }
      snippetRows.set(row.id, row)
      return row
    }),
  update: ({ id }, values) => Effect.sync(() => void snippetRows.set(id, { ...snippetRows.get(id)!, ...values })),
  delete: ({ id }) => Effect.sync(() => void snippetRows.delete(id)),
})

it('provides the class Repository without exposing undeclared actions', async () => {
  class Prefix extends Context.Service<Prefix, string>()('test/SnippetPrefix') {}
  class ReadOnly extends ActionSet({
    name: ['snippet', 'snippets'],
    repository: Snippets,
    serializer: SnippetSerializer,
  }) {
    *list() {
      expectTypeOf(this.repository).toEqualTypeOf<typeof Snippets.Service>()
      return yield* this.repository.all()
    }
    *retrieve({ params }: { params: { id: number } }) {
      const prefix = yield* Prefix
      const row = yield* this.repository.get(params)
      if (!row) return yield* new NotFound()
      return { ...row, title: prefix + row.title }
    }
  }
  const actions = ReadOnly.actions()
  expectTypeOf<keyof typeof actions>().toEqualTypeOf<'list' | 'retrieve'>()
  expectTypeOf<Effect.Services<ReturnType<typeof actions.list>>>().toEqualTypeOf<Snippets>()
  expectTypeOf<Effect.Services<ReturnType<typeof actions.retrieve>>>().toEqualTypeOf<Snippets | Prefix>()
  expect(Object.keys(actions)).toEqual(['list', 'retrieve'])
  class List extends ReadOnly.collection() {}
  class Detail extends ReadOnly.detail() {}
  expectTypeOf<keyof ControllerMethodsOf<typeof List>>().toEqualTypeOf<'GET'>()
  expectTypeOf<keyof ControllerMethodsOf<typeof Detail>>().toEqualTypeOf<'GET'>()
  expect(await Effect.runPromise(Effect.provide(actions.list({}), SnippetsLive))).toEqual([])
  expect(await respond(Effect.provide(List.run('GET')({}), SnippetsLive))).toEqual(Exit.succeed({ snippets: [] }))
  expect(() => Reflect.apply(Detail.run, Detail, ['DELETE'])).toThrow('no generator method DELETE')
})

it('serves a Repository through a Serializer alone', async () => {
  const options = { name: ['snippet', 'snippets'], repository: Snippets, serializer: SnippetSerializer } as const
  const SnippetList = class extends CollectionController(options) {}
  const SnippetDetail = class extends DetailController(options) {}
  const run = <A, E>(effect: Effect.Effect<A, E, unknown>) =>
    respond(Effect.provide(effect as Effect.Effect<A, E, Snippets>, SnippetsLive))

  // A body cannot set the key: the database numbers the row.
  expect(await run(SnippetList.run('POST')({ body: { snippet: { id: 40, title: 'Hi', code: 'print()' } } }))).toEqual(
    Exit.succeed({ snippet: { id: 1, title: 'Hi', code: 'print()' } }),
  )
  expect(await run(SnippetDetail.run('PUT')({ params: { id: 1 }, body: { snippet: { code: 'pass' } } }))).toEqual(
    Exit.succeed({ snippet: { id: 1, title: 'Hi', code: 'pass' } }),
  )
  // PATCH is the same partial update.
  expect(await run(SnippetDetail.run('PATCH')({ params: { id: 1 }, body: { snippet: { title: 'Hey' } } }))).toEqual(
    Exit.succeed({ snippet: { id: 1, title: 'Hey', code: 'pass' } }),
  )
  await run(SnippetDetail.run('PATCH')({ params: { id: 1 }, body: { snippet: { title: 'Hi' } } }))
  // The default list is a page, with the count of every row.
  expect(await run(SnippetList.run('GET')({}))).toEqual(
    Exit.succeed({ snippets: [{ id: 1, title: 'Hi', code: 'pass' }], snippetsCount: 1 }),
  )
  // The Serializer validates each body, and its issues sit under the envelope, as a request decode puts them.
  const invalid = await run(Effect.flip(SnippetList.run('POST')({ body: { snippet: { title: '' } } })))
  expect(invalid).toMatchObject({ _tag: 'Success', value: { _tag: 'SchemaError' } })
  expect(String((invalid as any).value)).toMatch(/\["body"\]\["snippet"\]\["title"\]/)
  expect(await run(SnippetDetail.run('DELETE')({ params: { id: 1 } }))).toEqual(Exit.succeed(undefined))
  expect(await run(Effect.flip(SnippetDetail.run('GET')({ params: { id: 1 } })))).toEqual(
    Exit.succeed(new RouteNotFound()),
  )

  type List = ControllerMethodsOf<typeof SnippetList>
  type Detail = ControllerMethodsOf<typeof SnippetDetail>
  expectTypeOf<keyof List>().toEqualTypeOf<'GET' | 'POST'>()
  expectTypeOf<keyof Detail>().toEqualTypeOf<'GET' | 'PUT' | 'PATCH' | 'DELETE'>()
  expectTypeOf<Parameters<List['POST']>[0]>().toEqualTypeOf<{
    readonly body: { readonly snippet: { readonly title: string; readonly code: string } }
  }>()
  expectTypeOf<Parameters<Detail['PUT']>[0]>().toEqualTypeOf<{
    readonly params: { readonly id: number }
    readonly body: { readonly snippet: { readonly title?: string; readonly code?: string } }
  }>()
  expectTypeOf<Effect.Success<ReturnType<Detail['GET']>>>().toEqualTypeOf<{
    readonly snippet: { readonly id: number; readonly title: string; readonly code: string }
  }>()
  expectTypeOf<Effect.Error<ReturnType<Detail['PUT']>>>().toEqualTypeOf<Store | RouteNotFound | Schema.SchemaError>()
  expectTypeOf<Effect.Services<ReturnType<List['GET']>>>().toEqualTypeOf<Snippets>()
})

it("pages a Repository's default list, and refuses a page that is not a number at its query field", async () => {
  const options = { name: ['snippet', 'snippets'], repository: Snippets, serializer: SnippetSerializer } as const
  const List = class extends CollectionController({ ...options, page: { size: 2, max: 3 }, ordering: ['title'] }) {}
  const run = <A, E>(effect: Effect.Effect<A, E, unknown>) =>
    respond(Effect.provide(effect as Effect.Effect<A, E, Snippets>, SnippetsLive))
  for (const id of [1, 2, 3, 4, 5]) snippetRows.set(id, { id, title: `t${id}`, code: 'c' })
  try {
    const ids = async (query: object) => {
      const exit = await run(List.run('GET')({ query } as never))
      return Exit.isSuccess(exit) ? (exit.value as any).snippets.map((row: SnippetRow) => row.id) : exit
    }
    expect(await ids({})).toEqual([1, 2])
    expect(await ids({ offset: '2' })).toEqual([3, 4])
    expect(await ids({ limit: '50', offset: '1' })).toEqual([2, 3, 4])
    expect(await ids({ limit: '', offset: '4' })).toEqual([5])
    expect(await ids({ limit: '0' })).toEqual([1])
    expect(await ids({ ordering: '-title' })).toEqual([5, 4])
    expect(await ids({ ordering: 'title', offset: '3' })).toEqual([4, 5])
    const refused = await run(Effect.flip(List.run('GET')({ query: { limit: 'x', offset: 'y' } } as never)))
    expect(Exit.isSuccess(refused) && Schema.isSchemaError(refused.value) && fieldErrors(refused.value)).toEqual({
      'query.limit': ['must be a number'],
      'query.offset': ['must be a number'],
    })
    // An undeclared ordering field is refused, as a decode failure at its query field.
    const unordered = await run(Effect.flip(List.run('GET')({ query: { ordering: 'code' } } as never)))
    expect(Exit.isSuccess(unordered) && Schema.isSchemaError(unordered.value) && fieldErrors(unordered.value)).toEqual({
      'query.ordering': ['must be title or -title'],
    })
  } finally {
    snippetRows.clear()
  }
})

it('reports all write issues under the body envelope before a Repository write', async () => {
  const options = { name: ['snippet', 'snippets'], repository: Snippets, serializer: SnippetSerializer } as const
  const Collection = class extends CollectionController(options) {}
  const Detail = class extends DetailController(options) {}
  const run = <A, E>(effect: Effect.Effect<A, E, unknown>) =>
    respond(Effect.provide(effect as Effect.Effect<A, E, Snippets>, SnippetsLive))
  const legacy = { id: 1, title: '', code: 'print()' }
  snippetRows.set(1, legacy)
  try {
    const body = { snippet: { title: ' ', code: '' } }
    const expected = { 'body.snippet.title': ['Title cannot be blank'], 'body.snippet.code': ['Code cannot be blank'] }
    const created = await run(Effect.flip(Collection.run('POST')({ body })))
    const updated = await run(Effect.flip(Detail.run('PUT')({ params: { id: 1 }, body })))
    for (const result of [created, updated]) {
      expect(Exit.isSuccess(result)).toBe(true)
      if (Exit.isSuccess(result)) {
        expect(result.value).toBeInstanceOf(Schema.SchemaError)
        if (Schema.isSchemaError(result.value)) expect(fieldErrors(result.value)).toEqual(expected)
      }
    }
    expect([...snippetRows.values()]).toEqual([legacy])
    expect(await run(Detail.run('PUT')({ params: { id: 1 }, body: { snippet: { code: 'pass' } } }))).toEqual(
      Exit.succeed({ snippet: { ...legacy, code: 'pass' } }),
    )
  } finally {
    snippetRows.clear()
  }
})

it('keeps the Serializer validating an update when the definition replaces only the create validation', async () => {
  const snippets = defineActionSet({
    name: ['snippet', 'snippets'],
    repository: Snippets,
    serializer: defineSerializer(Snippet, { fields: ['id', 'title', 'code'], readOnly: ['code'] }),
    validate: { create: (body: { readonly title: string }) => Effect.succeed({ ...body, code: 'new' }) },
  })
  snippetRows.set(1, { id: 1, title: 'Hi', code: 'kept' })
  const body = { title: 'Yo', code: 'overwritten' }
  expect(
    await Effect.runPromise(Effect.provide(snippets.actions.update({ params: { id: 1 }, body }), SnippetsLive)),
  ).toEqual({ id: 1, title: 'Yo', code: 'kept' })
  snippetRows.clear()
  expectTypeOf<Parameters<typeof snippets.actions.update>[0]['body']>().toEqualTypeOf<{ readonly title?: string }>()
  expectTypeOf<Parameters<typeof snippets.actions.create>[0]['body']>().toEqualTypeOf<{ readonly title: string }>()
})

it('serves an extra action at a route of its own, through the policies and the record envelope', async () => {
  const seen: Array<string> = []
  class Audit {
    authorize(action: ActionName) {
      return Effect.sync(() => void seen.push(action))
    }
  }
  class Stars extends ActionSet({
    name: ['snippet', 'snippets'],
    serializer: (row: SnippetRow) => ({ ...row, starred: true }),
    policies: [Audit],
  }) {
    *star({ params }: { readonly params: { readonly id: number } }) {
      return { id: params.id, title: 't', code: 'c' }
    }
    *unstar({ params }: { readonly params: { readonly id: number } }) {
      return yield* Effect.succeed({ id: params.id, title: 't', code: 'c' })
    }
  }
  const Star = class extends Stars.route({ POST: 'star', DELETE: 'unstar' }) {}
  expect(await respond(Star.run('POST')({ params: { id: 3 } }))).toEqual(
    Exit.succeed({ snippet: { id: 3, title: 't', code: 'c', starred: true } }),
  )
  expect(await respond(Star.run('DELETE')({ params: { id: 3 } }))).toMatchObject({ _tag: 'Success' })
  expect(seen).toEqual(['star', 'unstar'])
  type Methods = ControllerMethodsOf<typeof Star>
  expectTypeOf<keyof Methods>().toEqualTypeOf<'POST' | 'DELETE'>()
  expectTypeOf<Parameters<Methods['POST']>[0]>().toEqualTypeOf<{ readonly params: { readonly id: number } }>()
  expect(() => Stars.route({ POST: 'missing' as never })).toThrow('no method "missing"')
})
