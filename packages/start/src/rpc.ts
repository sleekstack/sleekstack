import { Context, Effect, Layer, Scope } from 'effect'
import type { RpcWrap } from './app.js'
import type { Gen } from './class.js'
import { type AsEffect, asEffect } from './gen.js'
import type { NetworkError } from './client.js'
import { Request, type RequestServices } from './services.js'
import type { DecodeError } from './wire.js'

/** The methods of a generated Server Service as written: at most one input, any services, an Effect or a `function*`. */
export type GeneratedMethods = {
  readonly [name: string]: (input: any) => Effect.Effect<any, any, any> | Gen<any, any, any>
}

/** A generated Tag's service type: each method with its services erased and `NetworkError | DecodeError` added. */
export type GeneratedServiceShape<Methods> = {
  readonly [K in keyof Methods]: Methods[K] extends (...input: infer In) => infer T
    ? AsEffect<T> extends Effect.Effect<infer A, infer E, any>
      ? (...input: In) => Effect.Effect<A, E | NetworkError | DecodeError>
      : never
    : never
}

type RequirementsOf<Methods> = {
  [K in keyof Methods]: Methods[K] extends (...input: any) => infer T ? Effect.Services<AsEffect<T>> : never
}[keyof Methods]

/**
 * The implementation Layer of a generated Server Service. The build-time services are captured once, when the Layer
 * is built. The request services come from the fiber of each call: the endpoint's Request Scope on the wire, or the
 * request fiber when a page's loader calls the Tag in process. With a `wrap`, every call runs inside it, on the wire
 * and in process alike. A service that the `wrap` provides is not a requirement of the Layer, so with a `wrap` its
 * requirements are untyped.
 *
 * @example
 * ```ts
 * import { type GeneratedServiceShape, serviceLayer } from '@sleekstack/start'
 * import { Context, Effect } from 'effect'
 *
 * const methods = { ping: (): Effect.Effect<string> => Effect.succeed('pong') }
 * class Pinger extends Context.Service<Pinger, GeneratedServiceShape<typeof methods>>()('Pinger') {}
 *
 * export const PingerLive = serviceLayer(Pinger, methods)
 * ```
 */
export function serviceLayer<Id, Methods extends GeneratedMethods>(
  tag: Context.Service<Id, GeneratedServiceShape<NoInfer<Methods>>>,
  methods: Methods,
): Layer.Layer<Id, never, Exclude<RequirementsOf<Methods>, RequestServices>>
export function serviceLayer<Id, Methods extends GeneratedMethods>(
  tag: Context.Service<Id, GeneratedServiceShape<NoInfer<Methods>>>,
  methods: Methods,
  wrap: RpcWrap | undefined,
): Layer.Layer<Id, never, any>
export function serviceLayer(
  tag: Context.Service<any, any>,
  methods: GeneratedMethods,
  wrap?: RpcWrap,
): Layer.Layer<unknown, never, any> {
  return Layer.effect(
    tag,
    Effect.map(Effect.context<never>(), (context) => {
      // Not the Layer's build Scope: a method's finalizers belong to its call, not to the app.
      const build = Context.omit(Scope.Scope)(context) as Context.Context<never>
      const run = (method: GeneratedMethods[string]) => (input: unknown) =>
        wrap
          ? Effect.flatMap(Request, (request) =>
              Effect.provide(
                wrap(
                  asEffect(() => method(input)),
                  request,
                ),
                build,
              ),
            )
          : Effect.provide(
              asEffect(() => method(input)),
              build,
            )
      return Object.fromEntries(Object.entries(methods).map(([name, method]) => [name, run(method)]))
    }),
  )
}
