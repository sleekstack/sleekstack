import type { Effect, Schema } from 'effect'
import type Choice from '../choice'
import type { Anything, Name, Nothing, User, UserType } from '../schemas'

type Body = Schema.Schema.Type<typeof User>
type Owned = { readonly owner: Body }

export declare function inline(input: Schema.Schema.Type<typeof User>): Effect.Effect<Schema.Schema.Type<typeof Name>>
export declare function alias(input: Body): Effect.Effect<Owned>
export declare function nested(input: {
      readonly names: ReadonlyArray<Schema.Schema.Type<typeof Name>>
      readonly tags?: readonly Schema.Schema.Type<typeof Name>[]
      readonly pick: Schema.Schema.Type<typeof Choice> | null
    }): Effect.Effect<void>
export declare function anything(input: Schema.Schema.Type<typeof Anything>): Effect.Effect<Schema.Schema.Type<typeof Nothing>>
export declare function typed(input: UserType): Effect.Effect<ReadonlyArray<typeof Name.Type>>
