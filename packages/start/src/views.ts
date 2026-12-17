import { NotFound } from '@sleekstack/router'
import { type Context, Effect, Schema, SchemaIssue } from 'effect'
import { Controller, type Gen } from './class'
import type { Method } from './controller'
import { ResponseStatus } from './services'

type Fx = Effect.Effect<any, any, any>
type Ret<F> = F extends (...args: any) => infer X ? X : never
type Arg<F> = F extends (ctx: infer X, ...rest: any) => any ? X : never
type A<T> = [T] extends [Effect.Effect<infer X, any, any>] ? X : T
// `never` (an absent hook) has no error and needs no service.
type E<T> = [T] extends [never] ? never : [T] extends [Effect.Effect<any, infer X, any>] ? X : never
type R<T> = [T] extends [never] ? never : [T] extends [Effect.Effect<any, any, infer X>] ? X : never
type Flat<T> = { readonly [K in keyof T]: T[K] }

/** The rows of a page and the count of every match: `list` answers `{ articles, articlesCount }` for it. */
export interface ViewPage<Row> {
  readonly rows: ReadonlyArray<Row>
  readonly count: number
}

/**
 * What a view's `repository` is: a Repository of `@sleekstack/model/server`, or any Service with its default methods.
 * The view lists with `all`, looks up with `get`, and writes with `create`, `update` and `delete`.
 */
export interface ViewRepository {
  all(): Effect.Effect<ReadonlyArray<any>, any, any>
  get(where: any): Effect.Effect<any, any, any>
  create(values: any): Effect.Effect<any, any, any>
  update(where: any, values: any): Effect.Effect<any, any, any>
  delete(where: any): Effect.Effect<any, any, any>
}

/** What a view's `serializer` is: a Serializer of `@sleekstack/record`, which serializes rows and validates bodies. */
export interface ViewSerializer {
  readonly serialize: (row: any) => unknown
  readonly input: Schema.Top
  readonly partial: Schema.Top
  readonly validate: (body: unknown) => Effect.Effect<any, Schema.SchemaError>
  readonly validatePartial: (body: unknown) => Effect.Effect<any, Schema.SchemaError>
}

/**
 * A ViewSet's definition: each action present is served. Every hook takes
 * one object, written with its types: `params` and `query` as the request reads them, `body` as `validate` returns it,
 * and `object` as `object` returns it. A hook's JSDoc is its operation's OpenAPI summary.
 */
export interface ViewSetOptions {
  /** The envelope keys of one record and of many: `['comment', 'comments']` answers `{ comment }` and `{ comments }`. */
  readonly name: readonly [one: string, many: string]
  /** A row as the record a response holds: a value, or an Effect of one. */
  readonly serialize?: (row: any) => unknown
  /**
   * A Serializer: its `serialize` is the default `serialize`, and its `validate` and
   * `validatePartial` the default `validate` of a create and an update body, each replaced on its own.
   */
  readonly serializer?: ViewSerializer
  /**
   * The Repository the default hooks run: `list` is `all()`, `create` is `create(body)`, `object` is
   * `get({ [lookup]: params[lookup] })` or `NotFound`, `update` saves the body's fields and reads the row back, and
   * `destroy` deletes it. A hook the definition has replaces its default.
   */
  readonly repository?: Context.Key<any, ViewRepository>
  /** The field `object` looks a row up by, and the detail route's param naming it: `id` by default. */
  readonly lookup?: string
  /** The row `retrieve`, `update` and `destroy` act on, failing when there is none. */
  readonly object?: (ctx: { readonly params: any }) => Fx
  /** Whether the request may run the action at all, before anything else: fail to refuse. */
  readonly permission?: (action: ViewAction) => Fx
  /** Whether the request may act on the object: fail to refuse. */
  readonly objectPermission?: (action: 'retrieve' | 'update' | 'destroy', object: any) => Fx
  /** A create or update body as the hook takes it: fail with the field errors to refuse it. */
  readonly validate?: { readonly create?: (body: any) => Fx; readonly update?: (body: any) => Fx }
  /** The rows of the collection, or a page of them with the count. */
  readonly list?: (ctx: any) => Effect.Effect<ReadonlyArray<any> | ViewPage<any>, any, any>
  /** Saves a new row and returns it: the answer is 201. */
  readonly create?: (ctx: any) => Fx
  /** The row to answer with. */
  readonly retrieve?: (ctx: any) => Fx
  /** Saves the changes and returns the row. */
  readonly update?: (ctx: any) => Fx
  /** Deletes the row: the answer is 204. */
  readonly destroy?: (ctx: any) => Effect.Effect<void, any, any>
}

/** An action a ViewSet can serve. */
export type ViewAction = 'list' | 'create' | 'retrieve' | 'update' | 'destroy'

type One<C extends Def> = C['name'][0]
type Many<C extends Def> = C['name'][1]
/** What the method types read of a definition: its envelope names, and its hooks by name. */
type Def = { readonly name: readonly [one: string, many: string] }
type Out<C extends Def> = A<Of<C, 'serialize'>>
type SE<C extends Def> = E<Of<C, 'serialize'>>
type SR<C extends Def> = R<Of<C, 'serialize'>>

type RowOf<S> = S extends { all(): Effect.Effect<ReadonlyArray<infer Row>, any, any> } ? Row : never
type ErrorOf<S, K extends keyof ViewRepository> = K extends keyof S ? E<Ret<S[K]>> : never
type LookupOf<C> = C extends { readonly lookup: infer L extends string } ? L : 'id'
type Encoded<Z extends ViewSerializer, K extends 'input' | 'partial'> = Z[K]['Encoded']
/** The hooks a `repository` gives: each runs one of its default methods. */
type RepositoryHooks<C, I, S> = {
  readonly list: () => Effect.Effect<ReadonlyArray<RowOf<S>>, ErrorOf<S, 'all'>, I>
  readonly create: (ctx: { readonly body: unknown }) => Effect.Effect<RowOf<S>, ErrorOf<S, 'create'>, I>
  readonly object: (ctx: {
    readonly params: { readonly [P in LookupOf<C>]: P extends keyof RowOf<S> ? RowOf<S>[P] : string }
  }) => Effect.Effect<RowOf<S>, ErrorOf<S, 'get'> | NotFound, I>
  readonly retrieve: (ctx: { readonly object: RowOf<S> }) => Effect.Effect<RowOf<S>>
  readonly update: (ctx: {
    readonly object: RowOf<S>
    readonly body: unknown
  }) => Effect.Effect<RowOf<S>, ErrorOf<S, 'update'> | ErrorOf<S, 'get'> | NotFound, I>
  readonly destroy: (ctx: { readonly object: RowOf<S> }) => Effect.Effect<void, ErrorOf<S, 'delete'>, I>
}
/** The hooks a `serializer` gives: `serialize`, and `validate` of each body. */
type SerializerHooks<Z extends ViewSerializer> = {
  readonly serialize: Z['serialize']
  readonly validate: {
    readonly create: (body: Encoded<Z, 'input'>) => Effect.Effect<Z['input']['Type'], Schema.SchemaError>
    readonly update: (body: Encoded<Z, 'partial'>) => Effect.Effect<Z['partial']['Type'], Schema.SchemaError>
  }
}
type Defaults<C> = (C extends { readonly repository: Context.Key<infer I, infer S> } ? RepositoryHooks<C, I, S> : {}) &
  (C extends { readonly serializer: infer Z extends ViewSerializer } ? SerializerHooks<Z> : {})
/** A definition with the hooks its `repository` and `serializer` give, less the ones it writes itself. */
export type ResolvedView<C extends ViewSetOptions> = Flat<Omit<Defaults<C>, keyof C> & C & Validators<C>>
/** A definition's own `validate` with the `serializer`'s for the body it leaves out. */
type Validators<C> = C extends { readonly validate: infer V; readonly serializer: infer Z extends ViewSerializer }
  ? { readonly validate: Flat<Omit<SerializerHooks<Z>['validate'], keyof V> & V> }
  : {}
/** The `params` and `query` a hook declares: what the request carries besides the body. */
type Request<X> = Flat<Pick<X, Extract<keyof X, 'params' | 'query'>>>
type Hook<C, K extends keyof ViewSetOptions> = C extends { readonly [P in K]: infer F } ? F : never
type DetailRequest<C extends Def, F> = C extends { readonly object: infer O } ? Request<Arg<O>> : Request<Arg<F>>
type Of<C, K extends string> = C extends { readonly [P in K]: infer F } ? Ret<F> : never
type ObjectE<C> =
  | E<Of<C, 'permission'>>
  | (C extends { readonly object: any } ? E<Of<C, 'object'>> | E<Of<C, 'objectPermission'>> : never)
type ObjectR<C> =
  | R<Of<C, 'permission'>>
  | (C extends { readonly object: any } ? R<Of<C, 'object'>> | R<Of<C, 'objectPermission'>> : never)
type PE<C> = E<Of<C, 'permission'>>
type PR<C> = R<Of<C, 'permission'>>
type Validate<C, K extends 'create' | 'update'> = C extends { readonly validate: { readonly [P in K]: infer V } }
  ? V
  : never
/** The body the request carries for `K`: what `validate` takes, else what the hook takes. */
type Body<C extends Def, K extends 'create' | 'update'> = [Validate<C, K>] extends [never]
  ? Arg<Hook<C, K>> extends { readonly body: infer B }
    ? B
    : never
  : Arg<Validate<C, K>>
type Enveloped<C extends Def, K extends 'create' | 'update'> = {
  readonly body: { readonly [P in One<C>]: Body<C, K> }
}
type Listed<C extends Def, F> = A<Ret<F>> extends ViewPage<any> ? ViewPage<Out<C>> : ReadonlyArray<Out<C>>
type ListAnswer<C extends Def, F> = Flat<
  { readonly [P in Many<C>]: ReadonlyArray<Out<C>> } & (A<Ret<F>> extends ViewPage<any>
    ? { readonly [P in `${Many<C>}Count`]: number }
    : {})
>
type OneAnswer<C extends Def> = { readonly [P in One<C>]: Out<C> }
type VE<C, K extends 'create' | 'update'> = E<Ret<Validate<C, K>>>
type VR<C, K extends 'create' | 'update'> = R<Ret<Validate<C, K>>>

/** The ViewSet's actions without HTTP: an RPC File or a test calls them, with the body as the hook's `validate` takes it. */
export type ViewActions<C extends Def> = (C extends { readonly list: infer F }
  ? {
      readonly list: (
        ctx: Request<Arg<F>>,
      ) => Effect.Effect<Listed<C, F>, E<Ret<F>> | SE<C> | PE<C>, R<Ret<F>> | SR<C> | PR<C>>
    }
  : {}) &
  (C extends { readonly create: infer F }
    ? {
        readonly create: (
          ctx: Flat<Request<Arg<F>> & { readonly body: Body<C, 'create'> }>,
        ) => Effect.Effect<
          Out<C>,
          E<Ret<F>> | SE<C> | VE<C, 'create'> | PE<C>,
          R<Ret<F>> | SR<C> | VR<C, 'create'> | PR<C>
        >
      }
    : {}) &
  (C extends { readonly retrieve: infer F }
    ? {
        readonly retrieve: (
          ctx: DetailRequest<C, F>,
        ) => Effect.Effect<Out<C>, E<Ret<F>> | SE<C> | ObjectE<C>, R<Ret<F>> | SR<C> | ObjectR<C>>
      }
    : {}) &
  (C extends { readonly update: infer F }
    ? {
        readonly update: (
          ctx: Flat<DetailRequest<C, F> & { readonly body: Body<C, 'update'> }>,
        ) => Effect.Effect<
          Out<C>,
          E<Ret<F>> | SE<C> | ObjectE<C> | VE<C, 'update'>,
          R<Ret<F>> | SR<C> | ObjectR<C> | VR<C, 'update'>
        >
      }
    : {}) &
  (C extends { readonly destroy: infer F }
    ? {
        readonly destroy: (
          ctx: DetailRequest<C, F>,
        ) => Effect.Effect<void, E<Ret<F>> | ObjectE<C>, R<Ret<F>> | ObjectR<C>>
      }
    : {})

/** The collection route's Controller Methods: `GET` lists, `POST` creates. */
export type CollectionMethods<C extends Def> = (C extends { readonly list: infer F }
  ? { GET(input: Request<Arg<F>>): Gen<ListAnswer<C, F>, E<Ret<F>> | SE<C> | PE<C>, R<Ret<F>> | SR<C> | PR<C>> }
  : {}) &
  (C extends { readonly create: infer F }
    ? {
        POST(
          input: Flat<Request<Arg<F>> & Enveloped<C, 'create'>>,
        ): Gen<
          OneAnswer<C>,
          E<Ret<F>> | SE<C> | VE<C, 'create'> | PE<C>,
          R<Ret<F>> | SR<C> | VR<C, 'create'> | PR<C> | ResponseStatus
        >
      }
    : {})

/** The detail route's Controller Methods: `GET` retrieves, `PUT` updates, `DELETE` destroys. */
export type DetailMethods<C extends Def> = (C extends { readonly retrieve: infer F }
  ? {
      GET(input: DetailRequest<C, F>): Gen<OneAnswer<C>, E<Ret<F>> | SE<C> | ObjectE<C>, R<Ret<F>> | SR<C> | ObjectR<C>>
    }
  : {}) &
  (C extends { readonly update: infer F }
    ? {
        PUT(
          input: Flat<DetailRequest<C, F> & Enveloped<C, 'update'>>,
        ): Gen<
          OneAnswer<C>,
          E<Ret<F>> | SE<C> | ObjectE<C> | VE<C, 'update'>,
          R<Ret<F>> | SR<C> | ObjectR<C> | VR<C, 'update'>
        >
      }
    : {}) &
  (C extends { readonly destroy: infer F }
    ? { DELETE(input: DetailRequest<C, F>): Gen<void, E<Ret<F>> | ObjectE<C>, R<Ret<F>> | ObjectR<C>> }
    : {})

/** The brand the analyzer reads a generic view by: its Controller Methods are inherited, not written. */
export const VIEW = '~sleekstack/view'

/** A generic view: a class Controller base whose Controller Methods come from a ViewSet definition. */
export interface ViewClass<M> {
  new (provided: {}): M & { readonly [VIEW]: true }
  /** As `Controller(...)`'s: the generated entry runs a method through it. */
  readonly run: <C extends abstract new (...args: any) => any>(
    this: C,
    method: Extract<keyof InstanceType<C>, Method>,
  ) => (input: any) => Effect.Effect<unknown, unknown, unknown>
}

/** A ViewSet: its two generic views, one per route file, and its actions. */
export interface ViewSet<C extends Def> {
  /** The collection route's base: `export default class extends comments.collection {}`. */
  readonly collection: ViewClass<CollectionMethods<C>>
  /** The detail route's base, whose path names the `object`'s params. */
  readonly detail: ViewClass<DetailMethods<C>>
  readonly actions: ViewActions<C>
}

const lift = (value: unknown): Fx => (Effect.isEffect(value) ? value : Effect.succeed(value))

/** `options` with the hooks its `repository` and `serializer` give, where it has none of its own. */
const resolve = (options: ViewSetOptions): ViewSetOptions & Pick<Required<ViewSetOptions>, 'serialize'> => {
  const { serializer, repository, name } = options
  const key = options.lookup ?? 'id'
  const serialize = options.serialize ?? serializer?.serialize
  if (!serialize) throw new Error(`The view of "${name[1]}" needs \`serialize\` or a \`serializer\``)
  // A body's issues sit at `body.<name>.<field>`, where a decode of the request would put them.
  const at = (validate: (body: unknown) => Effect.Effect<unknown, Schema.SchemaError>) => (body: unknown) =>
    Effect.mapError(validate(body), (e) => new Schema.SchemaError(new SchemaIssue.Pointer(['body', name[0]], e.issue)))
  const defaults: Partial<ViewSetOptions> = serializer
    ? { validate: { create: at(serializer.validate), update: at(serializer.validatePartial) } }
    : {}
  if (repository) {
    const found = (where: object) =>
      Effect.flatMap(repository, (r) =>
        Effect.flatMap(r.get(where), (row) => (row === undefined ? Effect.fail(new NotFound()) : Effect.succeed(row))),
      )
    Object.assign(defaults, {
      list: () => Effect.flatMap(repository, (r) => r.all()),
      create: ({ body }: { readonly body: object }) => Effect.flatMap(repository, (r) => r.create(body)),
      object: ({ params }: { readonly params: Record<string, unknown> }) => found({ [key]: params[key] }),
      retrieve: ({ object }: { readonly object: unknown }) => Effect.succeed(object),
      update: ({
        object,
        body,
      }: {
        readonly object: Record<string, unknown>
        readonly body: Record<string, unknown>
      }) =>
        Object.keys(body).length === 0
          ? Effect.succeed(object)
          : Effect.flatMap(repository, (r) =>
              // The body may change the lookup field itself, so the row is read back by its new value.
              Effect.andThen(r.update({ [key]: object[key] }, body), found({ [key]: body[key] ?? object[key] })),
            ),
      destroy: ({ object }: { readonly object: Record<string, unknown> }) =>
        Effect.flatMap(repository, (r) => r.delete({ [key]: object[key] })),
    })
  }
  return { ...defaults, ...options, serialize, validate: { ...defaults.validate, ...options.validate } }
}

const actionsOf = (options: ViewSetOptions) => {
  const c = resolve(options)
  const serialize = (row: unknown) => lift(c.serialize(row))
  const valid = (action: 'create' | 'update', body: unknown) => c.validate?.[action]?.(body) ?? Effect.succeed(body)
  const permitted = (action: ViewAction) => c.permission?.(action) ?? Effect.void
  const object = (action: 'retrieve' | 'update' | 'destroy', ctx: { readonly params?: unknown }) =>
    Effect.andThen(
      permitted(action),
      c.object
        ? Effect.tap(
            c.object(ctx as { readonly params: unknown }),
            (found) => c.objectPermission?.(action, found) ?? Effect.void,
          )
        : Effect.void,
    )
  const actions: Record<string, (ctx: any) => Fx> = {}
  const { list, create, retrieve, update, destroy } = c
  if (list)
    actions['list'] = (ctx) =>
      Effect.flatMap(Effect.andThen(permitted('list'), list(ctx)), (found): Fx =>
        'rows' in found
          ? Effect.map(Effect.forEach(found.rows, serialize), (rows) => ({ rows, count: found.count }))
          : Effect.forEach(found, serialize),
      )
  if (create)
    actions['create'] = (ctx) =>
      Effect.andThen(permitted('create'), valid('create', ctx.body)).pipe(
        Effect.flatMap((body) => create({ ...ctx, body })),
        Effect.flatMap(serialize),
      )
  if (retrieve)
    actions['retrieve'] = (ctx) =>
      object('retrieve', ctx).pipe(
        Effect.flatMap((found) => retrieve({ ...ctx, object: found })),
        Effect.flatMap(serialize),
      )
  if (update)
    actions['update'] = (ctx) =>
      object('update', ctx).pipe(
        Effect.flatMap((found) =>
          Effect.flatMap(valid('update', ctx.body), (body) => update({ ...ctx, body, object: found })),
        ),
        Effect.flatMap(serialize),
      )
  if (destroy)
    actions['destroy'] = (ctx) =>
      object('destroy', ctx).pipe(Effect.flatMap((found) => destroy({ ...ctx, object: found })))
  return actions
}

/** A class Controller base with `methods` as its generator methods. */
const viewOf = (methods: Record<string, (input: any) => Generator<any, unknown, any>>) => {
  const View = class extends Controller() {}
  for (const [name, method] of Object.entries(methods))
    Object.defineProperty(View.prototype, name, { value: method, writable: true, configurable: true })
  return View as never
}

/**
 * A ViewSet: the actions a definition names, served by two generic views. Each answers
 * through the envelope `name` gives, decodes the body under it, serializes rows with `serialize`, looks up and
 * authorizes the `object` before a detail action, validates the body before `create` and `update`, answers 201 for a
 * create and 204 for a destroy. A route file default-exports a class extending one view; its Controller Methods are
 * inherited, so the class body stays empty.
 *
 * @example
 * ```ts
 * import { viewSet } from '@sleekstack/start'
 * import { Effect } from 'effect'
 *
 * const noteViews = viewSet({
 *   name: ['note', 'notes'],
 *   serialize: (row: { readonly id: number; readonly body: string }) => row,
 *   // A JSDoc description here is the operation's OpenAPI summary.
 *   list: () => Effect.succeed([{ id: 1, body: 'hi' }]),
 * })
 *
 * // app/api/notes/route.ts answers `GET /api/notes` with `{ notes: [...] }`.
 * export default class extends noteViews.collection {}
 * ```
 */
export const viewSet = <const C extends ViewSetOptions>(options: C): ViewSet<ResolvedView<C>> => {
  const [one, many] = options.name
  const actions = actionsOf(options)
  const collection: Record<string, (input: any) => Generator<any, unknown, any>> = {}
  const detail: Record<string, (input: any) => Generator<any, unknown, any>> = {}
  const { list, create, retrieve, update, destroy } = actions
  if (list)
    collection['GET'] = function* (input) {
      const found = yield* list(input)
      return Array.isArray(found) ? { [many]: found } : { [many]: found.rows, [`${many}Count`]: found.count }
    }
  if (create)
    collection['POST'] = function* (input) {
      const created = yield* create({ ...input, body: input.body[one] })
      yield* ResponseStatus.set(201)
      return { [one]: created }
    }
  if (retrieve)
    detail['GET'] = function* (input) {
      return { [one]: yield* retrieve(input) }
    }
  if (update)
    detail['PUT'] = function* (input) {
      return { [one]: yield* update({ ...input, body: input.body[one] }) }
    }
  if (destroy)
    detail['DELETE'] = function* (input) {
      yield* destroy(input)
    }
  return { collection: viewOf(collection), detail: viewOf(detail), actions: actions as never }
}

/**
 * The collection view of `options` alone: `GET` lists, `POST` creates.
 * With a `repository` and a `serializer`, it needs no hook.
 *
 * @example
 * ```ts
 * import { type Database, field, Model } from '@sleekstack/model'
 * import { Repository } from '@sleekstack/model/server'
 * import { defineSerializer } from '@sleekstack/record'
 * import { CollectionView } from '@sleekstack/start'
 *
 * class Snippet extends Model<Snippet>()('snippets', { id: field.id(), title: field.text(), code: field.text() }) {}
 * class SnippetRepository extends Repository<SnippetRepository, Database<{ Snippet: typeof Snippet }>>()(Snippet) {}
 * const SnippetSerializer = defineSerializer(Snippet, { fields: ['id', 'title', 'code'] })
 *
 * // app/api/snippets/route.ts. `app/api/snippets/[id]/route.ts` extends a `DetailView` of the same options.
 * export default class extends CollectionView({
 *   name: ['snippet', 'snippets'],
 *   repository: SnippetRepository,
 *   serializer: SnippetSerializer,
 * }) {}
 * ```
 */
export const CollectionView = <const C extends ViewSetOptions>(
  options: C,
): ViewClass<CollectionMethods<ResolvedView<C>>> => viewSet(options).collection

/** The detail view of `options` alone: `GET`, `PUT` and `DELETE` act on one record. */
export const DetailView = <const C extends ViewSetOptions>(options: C): ViewClass<DetailMethods<ResolvedView<C>>> =>
  viewSet(options).detail
