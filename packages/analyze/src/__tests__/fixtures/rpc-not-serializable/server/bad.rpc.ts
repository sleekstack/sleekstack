import type { Effect } from 'effect'
import type { Oops, Plain, Point } from '../types'

type Loose = { readonly v: any }
type Tree = { readonly children: readonly Tree[] }

export declare function date(input: { readonly when: Date }): Effect.Effect<void>
export declare function map(): Effect.Effect<Map<string, number>>
export declare function set(input: { readonly ids: Set<string> }): Effect.Effect<void>
export declare function instance(input: Point): Effect.Effect<void>
export declare function fn(input: { readonly cb: () => void }): Effect.Effect<void>
export declare function big(input: bigint): Effect.Effect<void>
export declare function sym(): Effect.Effect<{ readonly s: symbol }>
export declare function unknown(input: unknown): Effect.Effect<void>
export declare function any(input: Loose): Effect.Effect<void>
export declare function recursive(input: Tree): Effect.Effect<void>
export declare function plainError(): Effect.Effect<void, Plain>
export declare function taggedSuccess(): Effect.Effect<Oops>
export declare function holes(input: ReadonlyArray<string | undefined>): Effect.Effect<void>
export declare function brand(input: string & { readonly brand: 'Id' }): Effect.Effect<void>
export declare function numberKey(input: { readonly [n: number]: string }): Effect.Effect<void>
export declare function templateKey(input: Record<`x-${string}`, string>): Effect.Effect<void>
export declare function twoIndexes(input: { readonly [k: string]: string; readonly [n: number]: string }): Effect.Effect<void>
export declare function recordValue(): Effect.Effect<{ readonly at: Record<string, Date> }>
