import type { Effect, Schema } from 'effect'
import type * as Schemas from '../schemas'
import type { Declared, Hidden, NotSchema, User } from '../schemas'
import type { Secret } from '../secret.rpc'

type Wrap<T> = { readonly value: T }
type Body = Schema.Schema.Type<typeof User>
type Box<T> = { readonly value: Body; readonly extra: T }
interface Boxed<T> {
  readonly value: Body // @error RpcMethodShape
  readonly extra: T
}

export declare function typeOnly(input: Schema.Schema.Type<typeof Hidden>): Effect.Effect<void> // @error RpcMethodShape
export declare function serverOnly(input: Schema.Schema.Type<typeof Secret>): Effect.Effect<void> // @error ServerFileInClientGraph
export declare function declared(input: Schema.Schema.Type<typeof Declared>): Effect.Effect<void> // @error RpcMethodShape
export declare function notSchema(): Effect.Effect<Schema.Schema.Type<typeof NotSchema>> // @error RpcMethodShape
export declare function qualified(input: Schema.Schema.Type<typeof Schemas.User>): Effect.Effect<void> // @error RpcMethodShape
export declare function generic(input: Wrap<Schema.Schema.Type<typeof User>>): Effect.Effect<void> // @error RpcMethodShape
export declare function boxed(input: Box<string>): Effect.Effect<void> // @error RpcMethodShape
export declare function interfaced(input: Boxed<string>): Effect.Effect<void>
export declare function twice(input: { readonly direct: Body; readonly wrapped: Wrap<Body> }): Effect.Effect<void> // @error RpcMethodShape
