import { NotFound } from '@sleekstack/router'
import { type Context, Effect, Schema, SchemaIssue } from 'effect'
import { Controller, type ControllerMethodShape, type Gen } from './class.js'
import type { Method } from './controller.js'
import { asEffect, type AsEffect } from './gen.js'
import { defaultPage, type Ordering, type Page, type PageOptions, readOrdering, readPage } from './page.js'
import { ResponseStatus } from './services.js'

type Deps = NonNullable<Parameters<typeof Controller>[0]>
type Provided<D extends Deps> = InstanceType<ReturnType<typeof Controller<D>>>
type Fx = Effect.Effect<any, any, any>
type Ret<F> = F extends (...args: any) => infer X ? X : never
type Arg<F> = F extends (ctx: infer X, ...rest: any) => any ? X : never
type ActionResult<A = unknown> = Effect.Effect<A, any, any> | Gen<A, any, any>
type A<T> = T extends ActionResult ? Effect.Success<AsEffect<T>> : T
type E<T> = Effect.Error<AsEffect<T>>
type R<T> = Effect.Services<AsEffect<T>>
type Flat<T> = { readonly [K in keyof T]: T[K] }

/** The rows of a page and the count of every match: `list` answers `{ articles, articlesCount }` for it. */
export interface ActionListPage<Row> {
  readonly rows: ReadonlyArray<Row>
  readonly count: number
}

/**
 * What a definition's `repository` is: a Repository of `@sleekstack/model/server`, or any Service with its default methods.
 * The Controller lists with `all`, looks up with `get`, and writes with `create`, `update` and `delete`.
 */
export interface ActionRepository {
  all(options?: {
    readonly limit?: number
    readonly offset?: number
    readonly orderBy?: ReadonlyArray<readonly [string, 'asc' | 'desc']>
  }): Effect.Effect<ReadonlyArray<any>, any, any>
  count(): Effect.Effect<number, any, any>
  get(where: any): Effect.Effect<any, any, any>
  create(values: any): Effect.Effect<any, any, any>
  update(where: any, values: any): Effect.Effect<any, any, any>
  delete(where: any): Effect.Effect<any, any, any>
}

/** What a definition's `serializer` is: a Serializer of `@sleekstack/record`, which serializes rows and validates bodies. */
export interface ActionSerializer {
  readonly serialize: (row: any) => unknown
  readonly input: Schema.Top
  readonly partial: Schema.Top
  readonly validate: (body: unknown) => Effect.Effect<any, Schema.SchemaError>
  readonly validatePartial: (body: unknown) => Effect.Effect<any, Schema.SchemaError>
}

/** An Action Set Policy succeeds with void or fails with the app's error. */
export interface ActionPolicy {
  authorize?(action: ActionName): ActionResult<void>
  authorizeRecord?(action: 'retrieve' | 'update' | 'destroy', record: any): ActionResult<void>
}

/**
 * An Action Set's definition: each action present is served. Every hook takes
 * one object, written with its types: `params` and `query` as the request reads them, `body` as `validate` returns it,
 * and `record` as `record` returns it. Hooks can be generators or return Effects. A hook's JSDoc is its operation's
 * OpenAPI summary.
 */
export interface ActionSetOptions {
  /** The envelope keys of one record and of many: `['comment', 'comments']` answers `{ comment }` and `{ comments }`. */
  readonly name: readonly [one: string, many: string]

  /** A row callback, or a Serializer that also validates create and update bodies. */
  readonly serializer: ActionSerializer | ((row: any) => unknown)
  /** Run these checks in order for each action. Record checks require a record lookup. */
  readonly policies?: readonly (new () => ActionPolicy)[]
  /**
   * On an Action Set class, supplies `this.repository` without adding actions. For an object definition or
   * standalone Controller, supplies default hooks: `list` is `all()`, `create` is `create(body)`, `record` is
   * `get({ [lookup]: params[lookup] })` or `NotFound`, `update` saves the body's fields and reads the row back, and
   * `destroy` deletes it. A hook the definition has replaces its default.
   */
  readonly repository?: Context.Key<any, ActionRepository>
  /** The field `record` looks a row up by, and the detail route's param naming it: `id` by default. */
  readonly lookup?: string
  /** The row `retrieve`, `update` and `destroy` act on, failing when there is none. */
  readonly record?: (ctx: { readonly params: any }) => ActionResult
  /** Whether the request may run the action at all, before anything else: fail to refuse. */
  readonly authorize?: (action: ActionName) => ActionResult
  /** Whether the request may act on the record: fail to refuse. */
  readonly authorizeRecord?: (action: 'retrieve' | 'update' | 'destroy', record: any) => ActionResult
  /** A create or update body as the hook takes it: fail with the field errors to refuse it. */
  readonly validate?: { readonly create?: (body: any) => ActionResult; readonly update?: (body: any) => ActionResult }
  /**
   * How `list` pages: `size` rows unless the query's `limit` asks otherwise, at most `max` (20 and 100 by default). With
   * it, the list hook gets `page`, read from the query's `limit` and `offset`; a value that is not a number is a decode
   * failure at `query.limit` or `query.offset`. The default list of a `repository` always pages.
   */
  readonly page?: Partial<PageOptions>
  /**
   * The fields `list` may be ordered by. With it, the list hook gets `orderBy`, read from the query's `ordering`
   * (`createdAt`, `-createdAt`, or several separated by commas); any other field is a decode failure at
   * `query.ordering`. The default list of a `repository` orders its page by it.
   */
  readonly ordering?: ReadonlyArray<string>
  /** The rows of the collection, or a page of them with the count. */
  readonly list?: (ctx: any) => ActionResult<ReadonlyArray<any> | ActionListPage<any>>
  /** Saves a new row and returns it: the answer is 201. */
  readonly create?: (ctx: any) => ActionResult
  /** The row to answer with. */
  readonly retrieve?: (ctx: any) => ActionResult
  /** Saves the changes and returns the row. */
  readonly update?: (ctx: any) => ActionResult
  /** Deletes the row: the answer is 204. */
  readonly destroy?: (ctx: any) => ActionResult<void>
}

/** An action an Action Set can serve. */
export type ActionName = 'list' | 'create' | 'retrieve' | 'update' | 'destroy'

type One<C extends Def> = C['name'][0]
type Many<C extends Def> = C['name'][1]
/** What the method types read of a definition: its envelope names, and its hooks by name. */
type Def = { readonly name: readonly [one: string, many: string] }
type Out<C extends Def> = A<Of<C, 'serialize'>>
type SE<C extends Def> = E<Of<C, 'serialize'>>
type SR<C extends Def> = R<Of<C, 'serialize'>>

type RowOf<S> = S extends { all(): Effect.Effect<ReadonlyArray<infer Row>, any, any> } ? Row : never
type ErrorOf<S, K extends keyof ActionRepository> = K extends keyof S ? E<Ret<S[K]>> : never
type LookupOf<C> = C extends { readonly lookup: infer L extends string } ? L : 'id'
type Encoded<Z extends ActionSerializer, K extends 'input' | 'partial'> = Z[K]['Encoded']
/** The hooks a `repository` gives: each runs one of its default methods. */
type RepositoryHooks<C, I, S> = {
  readonly list: (ctx: {
    readonly page: Page
    readonly orderBy?: Ordering
  }) => Effect.Effect<ActionListPage<RowOf<S>>, ErrorOf<S, 'all'> | ErrorOf<S, 'count'>, I>
  readonly create: (ctx: { readonly body: unknown }) => Effect.Effect<RowOf<S>, ErrorOf<S, 'create'>, I>
  readonly record: (ctx: {
    readonly params: { readonly [P in LookupOf<C>]: P extends keyof RowOf<S> ? RowOf<S>[P] : string }
  }) => Effect.Effect<RowOf<S>, ErrorOf<S, 'get'> | NotFound, I>
  readonly retrieve: (ctx: { readonly record: RowOf<S> }) => Effect.Effect<RowOf<S>>
  readonly update: (ctx: {
    readonly record: RowOf<S>
    readonly body: unknown
  }) => Effect.Effect<RowOf<S>, ErrorOf<S, 'update'> | ErrorOf<S, 'get'> | NotFound, I>
  readonly destroy: (ctx: { readonly record: RowOf<S> }) => Effect.Effect<void, ErrorOf<S, 'delete'>, I>
}
/** The hooks a `serializer` gives: `serialize`, and `validate` of each body. */
type SerializerHooks<Z extends ActionSerializer> = {
  readonly serialize: Z['serialize']
  readonly validate: {
    readonly create: (body: Encoded<Z, 'input'>) => Effect.Effect<Z['input']['Type'], Schema.SchemaError>
    readonly update: (body: Encoded<Z, 'partial'>) => Effect.Effect<Z['partial']['Type'], Schema.SchemaError>
  }
}
type Defaults<C extends ActionSetOptions> = (C extends { readonly repository: Context.Key<infer I, infer S> }
  ? RepositoryHooks<C, I, S>
  : {}) &
  (C['serializer'] extends ActionSerializer
    ? SerializerHooks<C['serializer']>
    : { readonly serialize: C['serializer'] })
/** A definition with the hooks its `repository` and `serializer` give, less the ones it writes itself. */
export type ResolvedActionSet<C extends ActionSetOptions> = Flat<Omit<Defaults<C>, keyof C> & C & Validators<C>>
/** A definition's own `validate` with the `serializer`'s for the body it leaves out. */
type Validators<C> = C extends { readonly validate: infer V; readonly serializer: infer Z extends ActionSerializer }
  ? { readonly validate: Flat<Omit<SerializerHooks<Z>['validate'], keyof V> & V> }
  : {}
/** The `params` and `query` a hook declares: what the request carries besides the body. */
type Request<X> = Flat<Pick<X, Extract<keyof X, 'params' | 'query'>>>
type Hook<C, K extends keyof ActionSetOptions> = C extends { readonly [P in K]: infer F } ? F : never
type DetailRequest<C extends Def, F> = C extends { readonly record: infer O } ? Request<Arg<O>> : Request<Arg<F>>
type Of<C, K extends string> = C extends { readonly [P in K]: infer F } ? Ret<F> : never
type Check<C, K extends keyof ActionPolicy> = C extends {
  readonly policies: readonly (new () => infer P)[]
}
  ? Of<P, K>
  : never
type PE<C> = E<Of<C, 'authorize'> | Check<C, 'authorize'>>
type PR<C> = R<Of<C, 'authorize'> | Check<C, 'authorize'>>
type RecordChecks<C> = C extends { readonly record: any }
  ? Of<C, 'record'> | Of<C, 'authorizeRecord'> | Check<C, 'authorizeRecord'>
  : never
type RecordE<C> = PE<C> | E<RecordChecks<C>>
type RecordR<C> = PR<C> | R<RecordChecks<C>>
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
type Listed<C extends Def, F> = A<Ret<F>> extends ActionListPage<any> ? ActionListPage<Out<C>> : ReadonlyArray<Out<C>>
type ListAnswer<C extends Def, F> = Flat<
  { readonly [P in Many<C>]: ReadonlyArray<Out<C>> } & (A<Ret<F>> extends ActionListPage<any>
    ? { readonly [P in `${Many<C>}Count`]: number }
    : {})
>
type OneAnswer<C extends Def> = { readonly [P in One<C>]: Out<C> }
type VE<C, K extends 'create' | 'update'> = E<Ret<Validate<C, K>>>
type VR<C, K extends 'create' | 'update'> = R<Ret<Validate<C, K>>>

/** The Action Set's actions without HTTP: an RPC File or a test calls them, with the body as the hook's `validate` takes it. */
export type ActionHandlers<C extends Def> = (C extends { readonly list: infer F }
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
        ) => Effect.Effect<Out<C>, E<Ret<F>> | SE<C> | RecordE<C>, R<Ret<F>> | SR<C> | RecordR<C>>
      }
    : {}) &
  (C extends { readonly update: infer F }
    ? {
        readonly update: (
          ctx: Flat<DetailRequest<C, F> & { readonly body: Body<C, 'update'> }>,
        ) => Effect.Effect<
          Out<C>,
          E<Ret<F>> | SE<C> | RecordE<C> | VE<C, 'update'>,
          R<Ret<F>> | SR<C> | RecordR<C> | VR<C, 'update'>
        >
      }
    : {}) &
  (C extends { readonly destroy: infer F }
    ? {
        readonly destroy: (
          ctx: DetailRequest<C, F>,
        ) => Effect.Effect<void, E<Ret<F>> | RecordE<C>, R<Ret<F>> | RecordR<C>>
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
      GET(input: DetailRequest<C, F>): Gen<OneAnswer<C>, E<Ret<F>> | SE<C> | RecordE<C>, R<Ret<F>> | SR<C> | RecordR<C>>
    }
  : {}) &
  (C extends { readonly update: infer F }
    ? {
        PUT(
          input: Flat<DetailRequest<C, F> & Enveloped<C, 'update'>>,
        ): Gen<
          OneAnswer<C>,
          E<Ret<F>> | SE<C> | RecordE<C> | VE<C, 'update'>,
          R<Ret<F>> | SR<C> | RecordR<C> | VR<C, 'update'>
        >
        /** The same partial update as `PUT`: only the given fields change. */
        PATCH(
          input: Flat<DetailRequest<C, F> & Enveloped<C, 'update'>>,
        ): Gen<
          OneAnswer<C>,
          E<Ret<F>> | SE<C> | RecordE<C> | VE<C, 'update'>,
          R<Ret<F>> | SR<C> | RecordR<C> | VR<C, 'update'>
        >
      }
    : {}) &
  (C extends { readonly destroy: infer F }
    ? { DELETE(input: DetailRequest<C, F>): Gen<void, E<Ret<F>> | RecordE<C>, R<Ret<F>> | RecordR<C>> }
    : {})

const collectionActions = { GET: 'list', POST: 'create' } as const
const detailActions = { GET: 'retrieve', PUT: 'update', PATCH: 'update', DELETE: 'destroy' } as const
type Scope = 'collection' | 'detail'
type HttpMethods<C extends Def, S extends Scope> = S extends 'collection' ? CollectionMethods<C> : DetailMethods<C>
type Declared<C> = C extends { readonly dependencies: infer D extends Deps } ? D : {}
type WithMethods<C extends Def, T, S extends Scope> = Pick<C, 'name'> &
  Omit<C, keyof PickActions<Omit<T, keyof Declared<C>>, S>> &
  PickActions<Omit<T, keyof Declared<C>>, S>
type PickActions<T, S extends Scope> = Pick<
  T,
  Extract<keyof T, S extends 'collection' ? 'list' | 'create' : 'retrieve' | 'update' | 'destroy'>
>

interface ActionControllerInstance<M, C extends Def, S extends Scope> {
  /** Use polymorphic `this` to read action methods from the route class without asking it for a self type. */
  readonly '~sleekstack/action-controller': ActionControllerMetadata<
    S,
    [S] extends [never] ? M : HttpMethods<WithMethods<C, this, S>, S>,
    Declared<C>
  >
}

type ActionControllerMetadata<S, M, D> = { readonly scope: S; readonly methods: M; readonly dependencies: D }

/** A Controller class whose HTTP methods come from an Action Set and its subclass's action methods. */
export interface ActionControllerClass<M, C extends Def = Def, S extends Scope = never> {
  new (provided: Provided<Declared<C>>): M & Provided<Declared<C>> & ActionControllerInstance<M, C, S>
  /** As `Controller(...)`'s: the generated entry runs a method through it. */
  readonly run: <T extends abstract new (...args: any) => any>(
    this: T,
    method: Extract<keyof ControllerMethodShape<InstanceType<T>>, Method>,
  ) => (input: any) => Effect.Effect<unknown, unknown, unknown>
}

/** An Action Set: its collection and detail Controllers, one per route file, and its actions. */
export interface ActionSet<C extends Def> {
  /** The collection route's base: `export default class extends comments.collection {}`. */
  readonly collection: ActionControllerClass<CollectionMethods<C>, C, 'collection'>
  /** The detail route's base, whose path names the `record`'s params. */
  readonly detail: ActionControllerClass<DetailMethods<C>, C, 'detail'>
  readonly actions: ActionHandlers<C>
}

type RepositoryOf<C> = C extends { readonly repository: Context.Key<any, infer S> } ? { readonly repository: S } : {}
type RepositoryId<C> = C extends { readonly repository: Context.Key<infer I, any> } ? I : never
type ClassSet<T extends SharedClass> = ActionSet<ResolvedActionSet<ClassOptions<T['options'], InstanceType<T>>>>
/** The base returned by `ActionSet`, with accessors typed from the subclass's methods. */
export interface ActionClass<C extends ActionSetOptions> {
  readonly options: C
  actions<T extends SharedClass>(this: T): ClassSet<T>['actions']
  collection<T extends SharedClass>(this: T): ClassSet<T>['collection']
  detail<T extends SharedClass>(this: T): ClassSet<T>['detail']
  /**
   * A Controller for an extra action at a route of its own, such as `/articles/:slug/favorite`: each HTTP method runs
   * the named method of the subclass, after the `authorize` checks with that method's name, and answers its result
   * serialized in the one-record envelope (`{ article }`).
   */
  route<T extends SharedClass, const M extends Partial<Record<Method, keyof InstanceType<T> & string>>>(
    this: T,
    methods: M,
  ): ActionRouteClass<RouteMethods<T, M>, M>
  new (provided: RepositoryOf<C>): RepositoryOf<C>
}

/** The Controller class `route(methods)` returns: its metadata names the action each HTTP method runs. */
export interface ActionRouteClass<M, Actions> {
  new (): M & {
    readonly '~sleekstack/action-controller': {
      readonly scope: 'route'
      readonly methods: M
      readonly dependencies: {}
      readonly actions: Actions
    }
  }
  /** As `Controller(...)`'s: the generated entry runs a method through it. */
  readonly run: <T extends abstract new (...args: any) => any>(
    this: T,
    method: Extract<keyof ControllerMethodShape<InstanceType<T>>, Method>,
  ) => (input: any) => Effect.Effect<unknown, unknown, unknown>
}

type ClassResolved<T extends SharedClass> = ResolvedActionSet<ClassOptions<T['options'], InstanceType<T>>>
/** The HTTP methods `route(methods)` serves: each takes its action method's input and answers its record. */
type RouteMethods<T extends SharedClass, M> = {
  readonly [H in keyof M]: M[H] extends keyof InstanceType<T>
    ? InstanceType<T>[M[H]] extends (input: infer I) => infer G
      ? (
          input: I,
        ) => Gen<
          OneAnswer<ClassResolved<T>>,
          E<G> | SE<ClassResolved<T>> | PE<ClassResolved<T>>,
          R<G> | SR<ClassResolved<T>> | PR<ClassResolved<T>> | RepositoryId<T['options']>
        >
      : never
    : never
}

/** Extend this base and call `collection()`, `detail()` or `actions()` on the subclass. */
export const ActionSet = <const C extends ActionSetOptions>(
  options: C & { readonly dependencies?: never },
): ActionClass<C> =>
  class {
    static readonly options = options
    static actions() {
      return sharedSet(this).actions
    }
    static collection() {
      return sharedSet(this).collection
    }
    static detail() {
      return sharedSet(this).detail
    }
    static route(this: SharedClass, methods: Partial<Record<Method, string>>) {
      const Class = this
      const resolved = resolve(classOptions(Class))
      const { repository } = Class.options
      const serialize = (row: unknown): Fx =>
        resolved.serialize.constructor === GeneratorFunction
          ? asEffect(() => resolved.serialize(row) as Gen<unknown, any, any>)
          : Effect.suspend(() => {
              const value = resolved.serialize(row)
              return Effect.isEffect(value) ? value : Effect.succeed(value)
            })
      const authorize = (action: string) =>
        Effect.gen(function* () {
          for (const Policy of resolved.policies ?? []) {
            const check = new Policy()
            if (check.authorize) yield* asEffect(() => check.authorize!(action as ActionName))
          }
          if (resolved.authorize) yield* asEffect(() => resolved.authorize!(action as ActionName))
        })
      class ActionRoute extends Controller() {}
      for (const [http, name] of Object.entries(methods)) {
        const action = Class.prototype[name as keyof object] as unknown
        if (typeof action !== 'function') throw new Error(`The Action Set has no method "${name}" for ${http}`)
        Object.defineProperty(ActionRoute.prototype, http, {
          configurable: true,
          writable: true,
          value: function* (input: unknown) {
            yield* authorize(name)
            const services = repository ? { repository: yield* repository } : {}
            const result = yield* asEffect(() => (action as Function).call(new Class(services), input))
            return { [resolved.name[0]]: yield* serialize(result) }
          },
        })
      }
      return ActionRoute
    }
    constructor(provided: RepositoryOf<C>) {
      Object.assign(this, provided)
    }
  } as ActionClass<C>

type SharedClass = { readonly options: ActionSetOptions; new (provided: any): object }

type BoundActions<C extends ActionSetOptions, T> = {
  [K in Extract<keyof T, ActionName | 'record'>]: T[K] extends (...args: infer P) => infer G
    ? (...args: P) => Effect.Effect<A<G>, E<G>, R<G> | RepositoryId<C>>
    : never
}
type ClassOptions<C extends ActionSetOptions, T> = Pick<C, 'name' | 'serializer'> &
  Omit<C, 'repository' | keyof BoundActions<C, T>> &
  BoundActions<C, T>

const classOptions = (Class: SharedClass): ActionSetOptions => {
  if ('object' in Class.prototype) throw new Error('Rename the Action Set lookup from object to record')
  // Only explicit methods and hooks become endpoints. Do not pass the class Repository to the CRUD defaults.
  const { repository, ...options } = Class.options
  const provided = repository ? Effect.map(repository, (service) => ({ repository: service })) : Effect.succeed({})
  for (const action of ['record', ...Object.values(collectionActions), ...Object.values(detailActions)]) {
    const method = Class.prototype[action]
    if (typeof method !== 'function') continue
    const run = (input: unknown) =>
      Effect.flatMap(provided, (services) => asEffect(() => method.call(new Class(services), input)))
    Object.assign(options, { [action]: run })
  }
  return options
}

const GeneratorFunction = Object.getPrototypeOf(function* () {}).constructor

type ControllerOptions = ActionSetOptions & { readonly dependencies?: Deps }

/** `options` with the hooks its `repository` and `serializer` give, where it has none of its own. */
const resolve = (options: ControllerOptions) => {
  for (const key of ['permission_classes', 'permission', 'objectPermission', 'object', 'authorizeObject']) {
    if (key in options)
      throw new Error(`Removed Action Set option "${key}". Use policies, authorize, record or authorizeRecord.`)
  }
  const { serializer, repository, name } = options
  const key = options.lookup ?? 'id'
  const serialize = typeof serializer === 'function' ? serializer : serializer?.serialize
  if (!serialize) throw new Error(`The Action Set for "${name[1]}" needs a \`serializer\``)
  // A body's issues sit at `body.<name>.<field>`, where a decode of the request would put them.
  const at = (validate: (body: unknown) => Effect.Effect<unknown, Schema.SchemaError>) => (body: unknown) =>
    Effect.mapError(validate(body), (e) => new Schema.SchemaError(new SchemaIssue.Pointer(['body', name[0]], e.issue)))
  const defaults: Partial<ActionSetOptions> =
    typeof serializer !== 'function'
      ? { validate: { create: at(serializer.validate), update: at(serializer.validatePartial) } }
      : {}
  if (repository) {
    const found = (where: object) =>
      Effect.flatMap(repository, (r) =>
        Effect.flatMap(r.get(where), (row) => (row === undefined ? Effect.fail(new NotFound()) : Effect.succeed(row))),
      )
    Object.assign(defaults, {
      // A collection's default list is bounded: a page of it, ordered by its key, with the count of every row.
      list: ({ page, orderBy = [] }: { readonly page: Page; readonly orderBy?: Ordering }) =>
        Effect.flatMap(repository, (r) =>
          Effect.all({ rows: r.all({ limit: page.limit, offset: page.offset, orderBy }), count: r.count() }),
        ),
      create: ({ body }: { readonly body: object }) => Effect.flatMap(repository, (r) => r.create(body)),
      record: ({ params }: { readonly params: Record<string, unknown> }) => found({ [key]: params[key] }),
      retrieve: ({ record }: { readonly record: unknown }) => Effect.succeed(record),
      update: ({
        record,
        body,
      }: {
        readonly record: Record<string, unknown>
        readonly body: Record<string, unknown>
      }) =>
        Object.keys(body).length === 0
          ? Effect.succeed(record)
          : Effect.flatMap(repository, (r) =>
              // The body may change the lookup field itself, so the row is read back by its new value.
              Effect.andThen(r.update({ [key]: record[key] }, body), found({ [key]: body[key] ?? record[key] })),
            ),
      destroy: ({ record }: { readonly record: Record<string, unknown> }) =>
        Effect.flatMap(repository, (r) => r.delete({ [key]: record[key] })),
    })
  }
  // A repository's default list always pages, so it is bounded.
  const paged = options.page !== undefined || (repository !== undefined && options.list === undefined)
  return { ...defaults, ...options, serialize, paged, validate: { ...defaults.validate, ...options.validate } }
}

type ResolvedOptions = ReturnType<typeof resolve>

const actionsOf = (c: ResolvedOptions) => {
  const serialize = (row: unknown): Fx =>
    c.serialize.constructor === GeneratorFunction
      ? asEffect(() => c.serialize(row) as Gen<unknown, any, any>)
      : Effect.suspend(() => {
          const value = c.serialize(row)
          return Effect.isEffect(value) ? value : Effect.succeed(value)
        })
  const valid = (action: 'create' | 'update', body: unknown) => {
    const validate = c.validate?.[action]
    return validate ? asEffect(() => validate(body)) : Effect.succeed(body)
  }
  const authorize = (action: ActionName) =>
    Effect.gen(function* () {
      const checks: ActionPolicy[] = []
      for (const Policy of c.policies ?? []) {
        const check = new Policy()
        if ('hasPermission' in check || 'hasObjectPermission' in check || 'authorizeObject' in check)
          throw new Error(`${Policy.name} must use authorize or authorizeRecord instead of the old Policy hooks`)
        if (!check.authorize && !check.authorizeRecord) throw new Error(`${Policy.name} has no authorization hook`)
        if (check.authorize) yield* asEffect(() => check.authorize!(action))
        if (check.authorizeRecord) checks.push(check)
      }
      if (c.authorize) yield* asEffect(() => c.authorize!(action))
      return checks
    })
  const record = (action: 'retrieve' | 'update' | 'destroy', ctx: { readonly params?: unknown }) =>
    Effect.gen(function* () {
      const checks = yield* authorize(action)
      if (!c.record) {
        if (checks.length || c.authorizeRecord)
          throw new Error(`The ${action} action needs a record lookup for record authorization`)
        return
      }
      const found = yield* asEffect(() => c.record!(ctx as { readonly params: unknown }))
      for (const check of checks) yield* asEffect(() => check.authorizeRecord!(action, found))
      if (c.authorizeRecord) yield* asEffect(() => c.authorizeRecord!(action, found))
      return found
    })
  const actions: Partial<Record<ActionName, (ctx: any) => Fx>> = {}
  const { list, create, retrieve, update, destroy } = c
  const pageOptions = { ...defaultPage, ...c.page }
  if (list)
    actions['list'] = (ctx) =>
      Effect.flatMap(
        Effect.andThen(
          authorize('list'),
          Effect.flatMap(
            Effect.all({
              page: c.paged ? readPage(ctx.query, pageOptions) : Effect.succeed(undefined),
              orderBy: c.ordering ? readOrdering(ctx.query, c.ordering) : Effect.succeed(undefined),
            }),
            ({ page, orderBy }) => asEffect(() => list({ ...ctx, ...(page && { page }), ...(orderBy && { orderBy }) })),
          ),
        ),
        (found): Fx =>
          'rows' in found
            ? Effect.map(Effect.forEach(found.rows, serialize), (rows) => ({ rows, count: found.count }))
            : Effect.forEach(found, serialize),
      )
  if (create)
    actions['create'] = (ctx) =>
      Effect.andThen(authorize('create'), valid('create', ctx.body)).pipe(
        Effect.flatMap((body) => asEffect(() => create({ ...ctx, body }))),
        Effect.flatMap(serialize),
      )
  if (retrieve)
    actions['retrieve'] = (ctx) =>
      record('retrieve', ctx).pipe(
        Effect.flatMap((found) => asEffect(() => retrieve({ ...ctx, record: found }))),
        Effect.flatMap(serialize),
      )
  if (update)
    actions['update'] = (ctx) =>
      record('update', ctx).pipe(
        Effect.flatMap((found) =>
          Effect.flatMap(valid('update', ctx.body), (body) => asEffect(() => update({ ...ctx, body, record: found }))),
        ),
        Effect.flatMap(serialize),
      )
  if (destroy)
    actions['destroy'] = (ctx) =>
      record('destroy', ctx).pipe(Effect.flatMap((found) => asEffect(() => destroy({ ...ctx, record: found }))))
  return actions
}

const controllerOf = (options: ResolvedOptions, endpoints: Partial<Record<Method, ActionName>>) => {
  const [one, many] = options.name
  const base = Controller(options.dependencies)
  const actions = actionsOf(options)
  const hasAction = (proto: object, action: ActionName) =>
    typeof (proto as Record<string, unknown>)[action] === 'function'

  class ActionController extends base {
    static override run: typeof base.run = function (method) {
      const action = endpoints[method]
      if (
        action &&
        this.prototype[method] === ActionController.prototype[method] &&
        !actions[action] &&
        !hasAction(this.prototype, action)
      )
        throw new Error(`The Controller "${this.name}" has no generator method ${method}`)
      return base.run.call(this, method as never)
    }
  }

  for (const [method, action] of Object.entries(endpoints)) {
    Object.defineProperty(ActionController.prototype, method, {
      configurable: true,
      writable: true,
      value: function* (this: Record<string, any>, input: any) {
        const hook = hasAction(Object.getPrototypeOf(this), action) ? this[action].bind(this) : undefined
        const run = (hook ? actionsOf({ ...options, [action]: hook }) : actions)[action]!
        switch (action) {
          case 'list': {
            const found = yield* run(input)
            return Array.isArray(found) ? { [many]: found } : { [many]: found.rows, [`${many}Count`]: found.count }
          }
          case 'create': {
            const created = yield* run({ ...input, body: input.body[one] })
            yield* ResponseStatus.set(201)
            return { [one]: created }
          }
          case 'retrieve':
            return { [one]: yield* run(input) }
          case 'update':
            return { [one]: yield* run({ ...input, body: input.body[one] }) }
          case 'destroy':
            yield* run(input)
        }
      },
    })
  }
  return ActionController as never
}

/**
 * An Action Set: the actions a definition names, served by a Collection Controller and a Detail Controller. Each answers
 * through the envelope `name` gives, decodes the body under it, serializes rows with `serializer`, looks up and
 * authorizes the `record` before a detail action, validates the body before `create` and `update`, answers 201 for a
 * create and 204 for a destroy. The route file extends one of these Controllers and inherits its methods.
 *
 * @example
 * ```ts
 * import { defineActionSet } from '@sleekstack/start'
 * import { Effect } from 'effect'
 *
 * const noteActions = defineActionSet({
 *   name: ['note', 'notes'],
 *   serializer: (row: { readonly id: number; readonly body: string }) => row,
 *   // A JSDoc description here is the operation's OpenAPI summary.
 *   list: () => Effect.succeed([{ id: 1, body: 'hi' }]),
 * })
 *
 * // app/api/notes/route.ts answers `GET /api/notes` with `{ notes: [...] }`.
 * export default class extends noteActions.collection {}
 * ```
 */
export function defineActionSet<const C extends ActionSetOptions>(
  options: C & { readonly dependencies?: never },
): ActionSet<ResolvedActionSet<C>> {
  if ('dependencies' in options) throw new Error('Use yield* to read Services in an Action Set instead of dependencies')
  const resolved = resolve(options)
  return {
    collection: controllerOf(resolved, collectionActions),
    detail: controllerOf(resolved, detailActions),
    actions: actionsOf(resolved) as never,
  }
}

// Inherited static methods must cache by subclass, not by the base options.
const sets = new WeakMap<SharedClass, ActionSet<ResolvedActionSet<ActionSetOptions>>>()
const sharedSet = (Class: SharedClass) => {
  let set = sets.get(Class)
  if (!set) {
    set = defineActionSet(classOptions(Class))
    sets.set(Class, set)
  }
  return set
}

/**
 * The Collection Controller of `options` alone: `GET` lists, `POST` creates.
 * Write `list` and `create` as class methods that yield Effects or return one. They replace actions in `options`.
 * With a `repository` and a `serializer`, it needs no hook.
 *
 * @example
 * ```ts
 * import { type Database, field, Model } from '@sleekstack/model'
 * import { Repository } from '@sleekstack/model/server'
 * import { defineSerializer } from '@sleekstack/record'
 * import { CollectionController } from '@sleekstack/start'
 *
 * class Snippet extends Model<Snippet>()('snippets', { id: field.id(), title: field.text(), code: field.text() }) {}
 * class SnippetRepository extends Repository<SnippetRepository, Database<{ Snippet: typeof Snippet }>>()(Snippet) {}
 * const SnippetSerializer = defineSerializer(Snippet, { fields: ['id', 'title', 'code'] })
 *
 * // app/api/snippets/route.ts. `app/api/snippets/[id]/route.ts` extends a `DetailController` of the same options.
 * export default class extends CollectionController({
 *   name: ['snippet', 'snippets'],
 *   repository: SnippetRepository,
 *   serializer: SnippetSerializer,
 * }) {}
 * ```
 */
export const CollectionController = <const C extends ControllerOptions>(
  options: C,
): ActionSet<ResolvedActionSet<C>>['collection'] => controllerOf(resolve(options), collectionActions)

/**
 * `GET`, `PUT` and `DELETE` act on one record. Write `retrieve`, `update` and `destroy` as class methods that yield
 * Effects or return one. They replace actions in `options`.
 */
export const DetailController = <const C extends ControllerOptions>(
  options: C,
): ActionSet<ResolvedActionSet<C>>['detail'] => controllerOf(resolve(options), detailActions)
