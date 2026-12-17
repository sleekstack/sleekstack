import { defineSerializer } from '@sleekstack/record'
import { NotFound as RouteNotFound } from '@sleekstack/router'
import { Context, Data, Effect, Exit, Layer, Schema } from 'effect'
import { expect, expectTypeOf, it } from 'vitest'
import { CollectionView, type ControllerMethodsOf, DetailView, ResponseStatus, viewSet } from '../index'

class NotFound extends Data.TaggedError('NotFound')<{}> {}
class Forbidden extends Data.TaggedError('Forbidden')<{}> {}
class Unauthorized extends Data.TaggedError('Unauthorized')<{}> {}
class Invalid extends Data.TaggedError('Invalid')<{ readonly field: string }> {}

type Row = { readonly id: number; readonly author_id: number; readonly body: string }
const rows = new Map<number, Row>([[1, { id: 1, author_id: 7, body: 'first' }]])
const viewer = 7
let signedOut = false

const notes = viewSet({
  name: ['note', 'notes'],
  serialize: (row: Row) => ({ id: row.id, body: row.body }),
  object: ({ params }: { readonly params: { readonly id: number } }) =>
    Effect.fromNullishOr(rows.get(params.id)).pipe(Effect.mapError(() => new NotFound())),
  permission: (action) => (action === 'create' && signedOut ? Effect.fail(new Unauthorized()) : Effect.void),
  objectPermission: (_action, row: Row) => (row.author_id === viewer ? Effect.void : Effect.fail(new Forbidden())),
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
  retrieve: ({ object }: { readonly object: Row }) => Effect.succeed(object),
  /** Deletes a note. */
  destroy: ({ object }: { readonly object: Row }) => Effect.sync(() => void rows.delete(object.id)),
})

let status: number | undefined
const provided = <A, E>(effect: Effect.Effect<A, E, unknown>) =>
  effect.pipe(
    Effect.provideService(ResponseStatus, { set: (s: number) => Effect.sync(() => void (status = s)) }),
  ) as Effect.Effect<A, E>
const respond = <A, E>(effect: Effect.Effect<A, E, unknown>) => Effect.runPromiseExit(provided(effect))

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

it('fails before the hook: a missing object, a refused viewer, an invalid body', async () => {
  rows.set(9, { id: 9, author_id: 8, body: 'theirs' })
  const failure = (effect: Effect.Effect<unknown, unknown, unknown>) => Effect.runPromise(provided(Effect.flip(effect)))
  expect(await failure(notes.actions.retrieve({ params: { id: 404 } }))).toBeInstanceOf(NotFound)
  expect(await failure(notes.actions.destroy({ params: { id: 9 } }))).toBeInstanceOf(Forbidden)
  expect(rows.has(9)).toBe(true)
  expect(await failure(notes.actions.create({ body: { body: '  ' } }))).toEqual(new Invalid({ field: 'body' }))
  // The view's permission comes first: a signed-out create is refused before its body is checked.
  signedOut = true
  expect(await failure(notes.actions.create({ body: { body: '  ' } }))).toBeInstanceOf(Unauthorized)
  signedOut = false
  rows.delete(9)
})

it('answers a page with its count, and types each route from the definition', async () => {
  const paged = viewSet({
    name: ['note', 'notes'],
    serialize: (row: Row) => Effect.succeed(row.body),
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

// What a Model class gives a Serializer: its fields, the Schemas an insert takes, and the key's column.
const Snippet = Object.assign(
  Schema.Struct({ id: Schema.Number, title: Schema.String.check(Schema.isMinLength(1)), code: Schema.String }),
  { table: 'snippets', columns: { id: { column: { identity: true as const } } } },
)
const SnippetSerializer = defineSerializer(Snippet, { fields: ['id', 'title', 'code'] })
type SnippetRow = typeof Snippet.Type

class Store extends Data.TaggedError('Store')<{}> {}
// A Repository's default methods over a Map, as `@sleekstack/model/server` gives them.
const snippetRows = new Map<number, SnippetRow>()
class Snippets extends Context.Service<
  Snippets,
  {
    all(): Effect.Effect<ReadonlyArray<SnippetRow>, Store>
    get(where: { readonly id: number }): Effect.Effect<SnippetRow | undefined, Store>
    create(values: Omit<SnippetRow, 'id'>): Effect.Effect<SnippetRow, Store>
    update(where: { readonly id: number }, values: Partial<SnippetRow>): Effect.Effect<void, Store>
    delete(where: { readonly id: number }): Effect.Effect<void, Store>
  }
>()('test/Snippets') {}
const SnippetsLive = Layer.succeed(Snippets, {
  all: () => Effect.sync(() => [...snippetRows.values()]),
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

it('serves a Repository through a Serializer alone', async () => {
  const options = { name: ['snippet', 'snippets'], repository: Snippets, serializer: SnippetSerializer } as const
  const SnippetList = class extends CollectionView(options) {}
  const SnippetDetail = class extends DetailView(options) {}
  const run = <A, E>(effect: Effect.Effect<A, E, unknown>) =>
    respond(Effect.provide(effect as Effect.Effect<A, E, Snippets>, SnippetsLive))

  // A body cannot set the key: the database numbers the row.
  expect(await run(SnippetList.run('POST')({ body: { snippet: { id: 40, title: 'Hi', code: 'print()' } } }))).toEqual(
    Exit.succeed({ snippet: { id: 1, title: 'Hi', code: 'print()' } }),
  )
  expect(await run(SnippetDetail.run('PUT')({ params: { id: 1 }, body: { snippet: { code: 'pass' } } }))).toEqual(
    Exit.succeed({ snippet: { id: 1, title: 'Hi', code: 'pass' } }),
  )
  expect(await run(SnippetList.run('GET')({}))).toEqual(
    Exit.succeed({ snippets: [{ id: 1, title: 'Hi', code: 'pass' }] }),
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
  expectTypeOf<keyof Detail>().toEqualTypeOf<'GET' | 'PUT' | 'DELETE'>()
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

it('keeps the Serializer validating an update when the definition replaces only the create validation', async () => {
  const views = viewSet({
    name: ['snippet', 'snippets'],
    repository: Snippets,
    serializer: defineSerializer(Snippet, { fields: ['id', 'title', 'code'], readOnly: ['code'] }),
    validate: { create: (body: { readonly title: string }) => Effect.succeed({ ...body, code: 'new' }) },
  })
  snippetRows.set(1, { id: 1, title: 'Hi', code: 'kept' })
  const body = { title: 'Yo', code: 'overwritten' }
  expect(
    await Effect.runPromise(Effect.provide(views.actions.update({ params: { id: 1 }, body }), SnippetsLive)),
  ).toEqual({ id: 1, title: 'Yo', code: 'kept' })
  snippetRows.clear()
  expectTypeOf<Parameters<typeof views.actions.update>[0]['body']>().toEqualTypeOf<{ readonly title?: string }>()
  expectTypeOf<Parameters<typeof views.actions.create>[0]['body']>().toEqualTypeOf<{ readonly title: string }>()
})
