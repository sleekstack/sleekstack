import type { Middleware } from './middleware.js'
import type { Router } from '@sleekstack/router'
import type { Effect, Layer, Schema } from 'effect'
import type { Gen } from './class.js'
import type { Method } from './controller.js'
import type { FormFeedback } from './client.js'
import type { MultipartMethod } from './serverFn.js'
import type { ServerServiceEntry } from './service.js'

type AnySchema = Schema.Codec<any, any, never>

/**
 * One Controller Method as the discovered app carries it: the exported function and the Schemas read from its
 * written-out signature, which is erased at run time. A part the signature does not declare has no Schema; with no
 * `success` the answer is serialized as it is.
 */
export interface ControllerMethodEntry {
  readonly summary?: string
  /** Server-only identities of declared Schema failures, without their fields. */
  readonly declaredErrors?: readonly { readonly identity: string; readonly tag: string }[]
  /** The Controller Method: decoded `{ params?, query?, body? }` in, the answer's Effect (or `function*` generator) out. */
  readonly run: (input: any) => Effect.Effect<unknown, unknown, unknown> | Gen<unknown, unknown, unknown>
  /** Decodes `params` from the path's strings. */
  readonly params?: AnySchema
  /** Decodes `query` from the URL's strings. */
  readonly query?: AnySchema
  /** Decodes `body` from its JSON. */
  readonly body?: AnySchema
  /** Encodes the answer's value. */
  readonly success?: AnySchema
}

/**
 * The type of a `wrap` export of a Controller or Directory Defaults (`_defaults.ts`) file: `next` is the Controller's
 * HTTP face (decode, method, encode), and `wrap` provides services such as the viewer and maps failures, the routing
 * failures (`InvalidPathEncoding`, `MethodNotAllowed`, `BodyTooLarge`, `UnsupportedMediaType`) and decode failures
 * included, to answers. Wraps compose outer first. A `Redirect` or `NotFound` it lets through answers 302 or 404.
 *
 * `sleekstack check` reads the services a `wrap` provides from its written signature: those in `next`'s requirements
 * that its result leaves out. A `wrap: Wrap` annotation is untyped there and provides nothing, so a `wrap` that
 * provides a service writes its signature out:
 *
 * @example
 * ```ts
 * import { Context, Effect } from 'effect'
 *
 * class Viewer extends Context.Service<Viewer, { readonly id: string }>()('Viewer') {}
 * declare const viewerFrom: (request: Request) => { readonly id: string }
 *
 * export const wrap = (
 *   next: Effect.Effect<Response, unknown, Viewer>,
 *   request: Request,
 * ): Effect.Effect<Response, unknown> => Effect.provideService(next, Viewer, viewerFrom(request))
 * ```
 */
export type Wrap = (next: Effect.Effect<Response, any, any>, request: Request) => Effect.Effect<Response, any, any>

/**
 * The type of an RPC File's `wrap` export: it runs inside each method of the generated Server Service and
 * keeps the method's value and error types, providing services or recovering within them.
 */
export type RpcWrap = <A, E, R>(next: Effect.Effect<A, E, R>, request: Request) => Effect.Effect<A, E, any>

/** The `wrap` export of one Controller or Directory Defaults (`_defaults.ts`) file. */
export interface ControllerOptions {
  /** The file the option comes from. */
  readonly file: string
  /** Runs around decode, method and encode: provides services and maps failures to answers. */
  readonly wrap?: Wrap
}

/** One discovered Controller: where it is served, its methods and the options that apply to it. */
export interface ControllerEntry {
  /** The route name: its folder from the app directory, such as `/articles/[slug]`. */
  readonly route: string
  /** The URL pattern in route table syntax, such as `/articles/:slug`. */
  readonly pattern: string
  /** The exported Controller Methods. */
  readonly methods: { readonly [M in Method]?: ControllerMethodEntry }
  /** The option chain, outermost first: each `_defaults.ts` from the app directory down, then the Controller's own. */
  readonly options: ReadonlyArray<ControllerOptions>
}

/** One method's Form fallback: where a failed post returns with its Form feedback, and where a success goes. */
export interface FormFeedbackRule {
  readonly path: string
  readonly next: string
  /** The field paths feedback may name. Default each top-level field of the method's input, and its multipart file field. */
  readonly fields?: readonly (readonly string[])[]
  /** The feedback a failure shows. */
  readonly project: (failure: unknown) => FormFeedback
}

/** One method's entry in an RPC File's `options` export. */
export interface RpcMethodOptions {
  /** The method takes a multipart form, read by `read`. The file's `wrap` runs around `read` too. */
  readonly multipart?: MultipartMethod
  /** The method's Form fallback with JavaScript off. */
  readonly formFeedback?: FormFeedbackRule
}

/** The type of an RPC File's `options` export: each method's options, by method name. */
export type RpcOptions = Readonly<Record<string, RpcMethodOptions>>

/** One generated Server Service (an RPC File) as the discovered app carries it. */
export interface DiscoveredService {
  /** The registry entry: its Tag and one set of Schemas per method. */
  readonly entry: ServerServiceEntry
  /** The implementation Layer, built over the app's Layer. */
  readonly layer: Layer.Layer<any, unknown, any>
  /** The RPC File's `wrap` export. */
  readonly wrap?: RpcWrap
  /** The RPC File's `options` export. */
  readonly options?: RpcOptions
}

/**
 * The app the Vite plugin discovers, served as the default export of `virtual:sleek/server-app` and read by `start()`
 * on its first request.
 */
export interface DiscoveredApp {
  /** The Controllers, in match order. */
  readonly controllers: ReadonlyArray<ControllerEntry>
  /** The page router built from file routes, when the app has them. */
  readonly router?: Router
  /** The Layer Files composed by requirement. */
  readonly layer?: Layer.Layer<any, unknown>
  /** The generated Server Services. */
  readonly services?: ReadonlyArray<DiscoveredService>
  /** The root `middleware.ts`'s default export. */
  readonly middleware?: Middleware
}
