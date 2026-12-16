import { type Store } from '@sleekstack/ui/internal'
import { Context, Effect, Schema } from 'effect'
import { findOf } from './adapter'
import { type RecordAccess, recordAccess } from './record'
import type { RecordId } from './registry'

type Fields = Schema.Struct.Fields

/** Operations a Model can delegate. Individual reads and writes return the read Schema's wire values.
 * `where` returns the adapter's own result, for example a decoded page with a total count.
 */
export interface ModelAdapter<Id, Wire, Create, Update, Query> {
  readonly find?: (id: Id) => Effect.Effect<Wire, unknown, unknown>
  readonly where?: (query: Query) => Effect.Effect<unknown, unknown, unknown>
  readonly create?: (input: Create) => Effect.Effect<Wire, unknown, unknown>
  readonly update?: (id: Id, input: Update) => Effect.Effect<Wire, unknown, unknown>
  readonly delete?: (id: Id) => Effect.Effect<void, unknown, unknown>
}

type Run<A, Args extends unknown[], Value, Error = never, Services = never> = A extends (
  ...args: never[]
) => Effect.Effect<infer Out, infer E, infer R>
  ? (...args: Args) => Effect.Effect<Value extends AdapterResult ? Out : Value, E | Error, R | Services>
  : never

/** The operations of a service read through its Tag: each also requires the Tag's service. */
type Through<A, I> = {
  readonly [K in keyof A]-?: NonNullable<A[K]> extends (...args: infer P) => Effect.Effect<infer O, infer E, infer R>
    ? (...args: P) => Effect.Effect<O, E, R | I>
    : A[K]
}

const operationNames = ['find', 'where', 'create', 'update', 'delete'] as const

declare const adapterResult: unique symbol
type AdapterResult = typeof adapterResult

type Operations<
  A extends ModelAdapter<Id, any, any, any, any>,
  Id,
  Read extends Fields,
  C extends Fields,
  U extends Fields,
  Q extends Fields,
> = {
  readonly [K in keyof A as K extends 'find' | 'where' | 'create' | 'update' | 'delete' ? K : never]: {
    find: Run<
      A['find'],
      [id: Id],
      Schema.Struct.Type<Read>,
      Schema.SchemaError,
      Store | Schema.Struct.DecodingServices<Read>
    >
    where: Run<A['where'], [query: Schema.Struct.Type<Q>], AdapterResult, Schema.SchemaError>
    create: Run<
      A['create'],
      [input: Schema.Struct.Type<C>],
      Schema.Struct.Type<Read>,
      Schema.SchemaError,
      Schema.Struct.DecodingServices<Read>
    >
    update: Run<
      A['update'],
      [id: Id, input: Schema.Struct.Type<U>],
      Schema.Struct.Type<Read>,
      Schema.SchemaError,
      Schema.Struct.DecodingServices<Read>
    >
    delete: Run<A['delete'], [id: Id], void>
  }[K & ('find' | 'where' | 'create' | 'update' | 'delete')]
} & ({} extends Schema.Struct.Type<Q>
  ? A extends { readonly where: NonNullable<A['where']> }
    ? { readonly all: Run<A['where'], [], AdapterResult, Schema.SchemaError> }
    : {}
  : {})

/** A Model with reactive Records. Its adapter is optional; only supplied operations are exposed. */
export interface ModelRecords<
  Id extends RecordId,
  Read extends Fields,
  Create extends Fields,
  Update extends Fields,
  Query extends Fields,
> extends RecordAccess<Id, Read> {
  /**
   * Add operations without creating another Identity Map. Only `find` inserts a Record. Given a service Tag, each
   * operation forwards to the service the Tag's Layer provides.
   */
  readonly withAdapter: {
    <
      Base extends { readonly withAdapter: unknown },
      I,
      A extends ModelAdapter<
        Id,
        Schema.Struct.Encoded<Read>,
        Schema.Struct.Type<Create>,
        Schema.Struct.Type<Update>,
        Schema.Struct.Type<Query>
      >,
    >(
      this: Base,
      tag: Context.Key<I, A>,
    ): Omit<Base, 'withAdapter'> & Operations<Through<A, I>, Id, Read, Create, Update, Query>
    <
      Base extends { readonly withAdapter: unknown },
      A extends ModelAdapter<
        Id,
        Schema.Struct.Encoded<Read>,
        Schema.Struct.Type<Create>,
        Schema.Struct.Type<Update>,
        Schema.Struct.Type<Query>
      >,
    >(
      this: Base,
      adapter: A,
    ): Omit<Base, 'withAdapter'> & Operations<A, Id, Read, Create, Update, Query>
  }
}

export function modelRecords<
  Id extends RecordId,
  Read extends Fields,
  C extends Fields,
  U extends Fields,
  Q extends Fields,
>(
  name: string,
  model: {
    schema: Schema.Struct<Read>
    createSchema: Schema.Struct<C>
    updateSchema: Schema.Struct<U>
    querySchema: Schema.Struct<Q>
  },
  idOf: (value: Schema.Struct.Type<Read>) => Id,
): ModelRecords<Id, Read, C, U, Q> {
  const decode = Schema.decodeUnknownEffect(model.schema)
  const createInput = Schema.decodeUnknownEffect(Schema.toType(model.createSchema), { errors: 'all' })
  const updateInput = Schema.decodeUnknownEffect(Schema.toType(model.updateSchema), { errors: 'all' })
  const querySchema = Schema.toType(model.querySchema)
  const queryInput = Schema.decodeUnknownEffect(querySchema, { errors: 'all' })
  return {
    ...recordAccess(name, model.schema, idOf),
    withAdapter(this: { readonly withAdapter: unknown }, source: unknown) {
      const { withAdapter: _, ...base } = this
      const adapter = (Context.isKey(source) ? through(name, source) : source) as ModelAdapter<Id, any, any, any, any>
      const { find, where, create, update, delete: remove } = adapter
      const query =
        where && ((input: unknown) => Effect.flatMap(queryInput(input), (data) => where.call(adapter, data)))
      const operations = {
        ...(find && { find: findOf(name, (id: Id) => Effect.flatMap(find.call(adapter, id), decode), idOf) }),
        ...(query && { where: query, ...(Schema.is(querySchema)({}) && { all: () => query({}) }) }),
        ...(create && {
          create: (input: Schema.Struct.Type<C>) =>
            createInput(input).pipe(
              Effect.flatMap((data) => create.call(adapter, data)),
              Effect.flatMap(decode),
            ),
        }),
        ...(update && {
          update: (id: Id, input: Schema.Struct.Type<U>) =>
            updateInput(input).pipe(
              Effect.flatMap((data) => update.call(adapter, id, data)),
              Effect.flatMap(decode),
            ),
        }),
        ...(remove && { delete: (id: Id) => Effect.suspend(() => remove.call(adapter, id)) }),
      }
      // These wrappers only exist for supplied operations and preserve their Effect errors and services.
      return Object.assign(base, operations) as never
    },
  } as ModelRecords<Id, Read, C, U, Q>
}

// shortcut: a Tag has no runtime list of its operations, so all five exist and only the types hide the unsupplied ones.
const through = (name: string, tag: Context.Key<unknown, Record<string, unknown>>) =>
  Object.fromEntries(
    operationNames.map((op) => [
      op,
      (...args: unknown[]) =>
        Effect.flatMap(tag.asEffect(), (service) => {
          const run = service[op]
          return typeof run === 'function'
            ? (run.apply(service, args) as Effect.Effect<unknown, unknown, unknown>)
            : Effect.die(new Error(`${tag.key} does not supply '${op}' for '${name}'`))
        }),
    ]),
  )
