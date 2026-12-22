import type { NotFound, Redirect } from '@sleekstack/router'
import type { Effect } from 'effect'
import type { Limited } from '../compiled'
import type { Gone, Invalid, Missing, NameTaken } from '../errors'

interface Named { readonly name: string }
type Tagged = Named & { readonly tags: readonly string[] }

export declare function primitives(input: { s: string; n: number; b: boolean; z: null; u: undefined }): Effect.Effect<void>
export declare function literals(input: 'a' | 1 | true): Effect.Effect<undefined>
export declare function unions(input: string | number | boolean | null): Effect.Effect<void>
export declare function arrays(input: readonly number[]): Effect.Effect<string[]>
export declare function optional(input: { readonly name?: string }): Effect.Effect<void>
export declare function nested(input: Tagged): Effect.Effect<{ readonly owner: Named }>
export declare function voidInput(): Effect.Effect<void>
export declare function errors(): Effect.Effect<void, NameTaken | Missing | Redirect | NotFound>
export declare function schemaErrors(): Effect.Effect<void, Invalid | Gone>
export declare function compiledErrors(): Effect.Effect<void, Limited>
export declare function records(input: Record<string, ReadonlyArray<string>>): Effect.Effect<{ [key: string]: number }>
