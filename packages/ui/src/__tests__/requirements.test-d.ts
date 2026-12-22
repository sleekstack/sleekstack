import { Context, Effect, Layer } from 'effect'
import { expectTypeOf } from 'vitest'
import { type Component, el, renderToString, type Store, useLocal } from '../index'

class A extends Context.Service<A, { readonly a: string }>()('A') {}
class B extends Context.Service<B, { readonly b: string }>()('B') {}
class C extends Context.Service<C, { readonly c: string }>()('C') {}

const layerA = Layer.succeed(A, { a: 'a' })
const layerB = Layer.succeed(B, { b: 'b' })
const layerAB = Layer.merge(layerA, layerB)
const layerABC = Layer.mergeAll(layerA, layerB, Layer.succeed(C, { c: 'c' }))

const NeedsAB: Component<{}, never, A | B> = () => Effect.map(Effect.zip(A, B), ([a, b]) => el('p', {}, a.a + b.b))

// @ts-expect-error B missing at the root (layerA covers only A)
void renderToString(NeedsAB({}), { layer: layerA })
void renderToString(NeedsAB({}), { layer: layerAB })
// a layer providing more than needed compiles
void renderToString(NeedsAB({}), { layer: layerABC })

expectTypeOf(useLocal(0)).toEqualTypeOf<
  Effect.Effect<readonly [number, (next: number | ((previous: number) => number)) => void], never, Store>
>()
