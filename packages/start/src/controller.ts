import { bind, NotFound, segments } from '@sleekstack/router'
import { Data, Effect, Schema, SchemaAST, SchemaIssue } from 'effect'
import type { ControllerEntry, ControllerMethodEntry } from './app.js'
import { asEffect } from './gen.js'
import { BODY_LIMIT, DecodeError, decodeError, readBody } from './wire.js'

/** The HTTP methods in canonical (`Allow`) order. */
export const methods = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const

/** An HTTP method a Controller can answer. */
export type Method = (typeof methods)[number]

/**
 * A path segment with a malformed percent-escape bound to a Controller's `:param`, `:param?` or `*splat`. It reaches
 * `wrap`; unhandled, it answers 404 with no body. In a static position the segment matches no Controller instead.
 */
export class InvalidPathEncoding extends Data.TaggedError('InvalidPathEncoding')<{}> {}

/**
 * A method the matched Controller does not serve, with the methods it does in `Allow` order, the implicit `HEAD` and
 * `OPTIONS` included. It reaches `wrap`; unhandled, it answers 405 with `Allow`.
 */
export class MethodNotAllowed extends Data.TaggedError('MethodNotAllowed')<{
  readonly allowed: ReadonlyArray<Method>
}> {}

/** A request body over the body limit (`start`'s `bodyLimit`, default 1 MiB). It reaches `wrap`; unhandled, it answers 413. */
export class BodyTooLarge extends Data.TaggedError('BodyTooLarge')<{}> {}

/**
 * A request to a method that declares `body` without `Content-Type: application/json`. It reaches `wrap`; unhandled,
 * it answers 415.
 */
export class UnsupportedMediaType extends Data.TaggedError('UnsupportedMediaType')<{}> {}

// A lone surrogate: no successful decode yields one, so it marks a malformed escape. A static segment never equals it.
const MALFORMED = '\uD800'

const decode = (segment: string) => {
  try {
    return decodeURIComponent(segment)
  } catch {
    return MALFORMED
  }
}

/** A Controller matched to a pathname, with the path's params. */
export interface ControllerMatch {
  readonly entry: ControllerEntry
  readonly params: Readonly<Record<string, string>>
}

/**
 * The first Controller in list order whose pattern matches `pathname`, by the page matcher's rules but one: a
 * segment with a malformed escape binds at a `:param`, `:param?` or `*splat` position, and serving it fails with
 * `InvalidPathEncoding`.
 */
export const matchController = (
  controllers: ReadonlyArray<ControllerEntry>,
  pathname: string,
): ControllerMatch | undefined => {
  const actual = segments(pathname).map(decode)
  for (const entry of controllers) {
    const params = bind(segments(entry.pattern), actual)
    if (params) return { entry, params }
  }
  return undefined
}

type AnySchema = Schema.Codec<any, any, never>

const parts = ['params', 'query', 'body'] as const

const isArray = (ast: SchemaAST.AST): boolean =>
  SchemaAST.isArrays(ast) ||
  (SchemaAST.isUnion(ast) && ast.types.some(isArray)) ||
  (SchemaAST.isSuspend(ast) && isArray(ast.thunk()))

/** Whether `key` of the encoded object `ast` is an array: its property, else an index signature, in any union member. */
const isArrayAt = (ast: SchemaAST.AST, key: string): boolean => {
  switch (ast._tag) {
    case 'Objects': {
      const named = ast.propertySignatures.find((p) => p.name === key)
      return named ? isArray(named.type) : ast.indexSignatures.some((s) => isArray(s.type))
    }
    case 'Union':
      return ast.types.some((member) => isArrayAt(member, key))
    case 'Suspend':
      return isArrayAt(ast.thunk(), key)
    // `toEncoded` leaves no refinement or transformation; a class is its encoded struct.
    default:
      return false
  }
}

/** The URL's query for `schema`: a repeated key gives all its values when its encoded type is an array, else the last. */
const queryOf = (url: URL, schema: AnySchema) => {
  const ast = SchemaAST.toEncoded(schema.ast)
  const query: Record<string, string | string[]> = Object.create(null)
  for (const [key, value] of url.searchParams) query[key] = isArrayAt(ast, key) ? [...(query[key] ?? []), value] : value
  return query
}

const isJson = (contentType: string | null) => contentType?.split(';')[0].trim().toLowerCase() === 'application/json'

const notJson = (text: string) =>
  new Schema.SchemaError(
    new SchemaIssue.Pointer(['body'], new SchemaIssue.InvalidValue({ message: 'is not valid JSON' }, text)),
  )

/** The JSON body, checked in order: content type, size within `limit`, JSON. An empty body is `undefined`. */
const readJson = (request: Request, limit: number) =>
  Effect.gen(function* () {
    if (!isJson(request.headers.get('content-type'))) return yield* new UnsupportedMediaType()
    const text = yield* Effect.promise(() => readBody(request, limit))
    if (text === undefined) return yield* new BodyTooLarge()
    if (text === '') return undefined
    return yield* Effect.try({ try: (): unknown => JSON.parse(text), catch: () => notJson(text) })
  })

/** The method's declared input parts decoded together, every issue reported with its path from the input object. */
const decodeInput = (
  method: ControllerMethodEntry,
  request: Request,
  params: Readonly<Record<string, string>>,
  limit: number,
) =>
  Effect.gen(function* () {
    const raw: Record<string, unknown> = {}
    if (method.params) raw.params = params
    if (method.query) raw.query = queryOf(new URL(request.url), method.query)
    if (method.body) {
      const body = yield* readJson(request, limit)
      if (body !== undefined) raw.body = body
    }
    const fields = Object.fromEntries(parts.flatMap((part) => (method[part] ? [[part, method[part]]] : [])))
    return yield* Schema.decodeUnknownEffect(Schema.Struct(fields), { errors: 'all' })(raw)
  })

// Statuses whose answer has no body.
const NULL_BODY = new Set([204, 205, 304])

/**
 * The method's value as the answer: a `Response` as it is; else at the `ResponseStatus` status (default 200, or 204
 * for `undefined`), encoded through `success` when written, with no body for `undefined` or a null-body status.
 */
const encode = (method: ControllerMethodEntry, value: unknown, set: number | undefined) =>
  Effect.gen(function* () {
    if (value instanceof Response) return value
    const status = set ?? (value === undefined ? 204 : 200)
    const body = method.success ? yield* Effect.orDie(Schema.encodeEffect(method.success)(value)) : value
    return body === undefined || NULL_BODY.has(status)
      ? new Response(null, { status })
      : Response.json(body, { status })
  })

/**
 * The HTTP status an error, or its class, declares: the Schema class's `httpApiStatus` annotation (Effect's HttpApi key, as in
 * `Schema.TaggedError<E>()('E', fields, { httpApiStatus: 404 })`), or `start`'s own routing and body errors, and the
 * router's `NotFound` (a Detail Controller's missing object). `undefined` for anything else.
 */
export const statusOf = (error: unknown): number | undefined => {
  if (error instanceof InvalidPathEncoding || error instanceof NotFound) return 404
  if (error instanceof MethodNotAllowed) return 405
  if (error instanceof BodyTooLarge) return 413
  if (error instanceof UnsupportedMediaType) return 415
  const type = Schema.isSchema(error)
    ? error
    : error !== null && typeof error === 'object'
      ? error.constructor
      : undefined
  if (!Schema.isSchema(type)) return undefined
  const status = Schema.resolveAnnotations(type)?.['httpApiStatus']
  return typeof status === 'number' && status >= 400 && status <= 599 ? status : undefined
}

/** The answer to a failure no `wrap` handled: a decode failure 400, an error with a `statusOf` that status, empty. */
const unhandled = (e: unknown): Effect.Effect<Response, unknown> => {
  if (Schema.isSchemaError(e))
    return Effect.succeed(Response.json(Schema.encodeSync(DecodeError)(decodeError(e)), { status: 400 }))
  if (e instanceof MethodNotAllowed)
    return Effect.succeed(new Response(null, { status: 405, headers: { allow: e.allowed.join(', ') } }))
  const status = statusOf(e)
  return status ? Effect.succeed(new Response(null, { status })) : Effect.fail(e)
}

/** A `HEAD` answer: `response` without its body, a streaming one cancelled. */
const withoutBody = (response: Response) => {
  response.body?.cancel().catch(() => {})
  return new Response(null, { status: response.status, statusText: response.statusText, headers: response.headers })
}

/**
 * A matched Controller's answer. Inside the `wrap` chain (outermost first): the method (`HEAD` runs `GET` unless
 * exported, `OPTIONS` answers 204 with `Allow` unless exported, else `MethodNotAllowed`), the path's escapes
 * (`InvalidPathEncoding`), the input (content type, body size within 1 MiB, JSON, then the
 * decode), the method, then its value encoded. Outside it: the routing and decode failures `wrap` left unhandled,
 * then a `HEAD` answer's body dropped.
 */
export const serveController = (
  { entry, params }: ControllerMatch,
  request: Request,
  status: () => number | undefined,
  bodyLimit = BODY_LIMIT,
): Effect.Effect<Response, unknown, unknown> => {
  const method = request.method.toUpperCase()
  const allowed = methods.filter((m) => entry.methods[m] || m === 'OPTIONS' || (m === 'HEAD' && entry.methods.GET))
  const face = Effect.gen(function* () {
    const served = (method === 'HEAD' && !entry.methods.HEAD ? 'GET' : method) as Method
    const run = methods.includes(served) ? entry.methods[served] : undefined
    if (!run) {
      if (method === 'OPTIONS') return new Response(null, { status: 204, headers: { allow: allowed.join(', ') } })
      return yield* new MethodNotAllowed({ allowed })
    }
    if (Object.values(params).some((v) => v.includes(MALFORMED))) return yield* new InvalidPathEncoding()
    const input = yield* decodeInput(run, request, params, bodyLimit)
    const value = yield* asEffect(() => run.run(input))
    return yield* encode(run, value, status())
  })
  const wrapped = entry.options.reduceRight<Effect.Effect<Response, unknown, unknown>>(
    (next, options) => (options.wrap ? options.wrap(next, request) : next),
    face,
  )
  const answer = Effect.catch(wrapped, unhandled)
  return method === 'HEAD' ? Effect.map(answer, withoutBody) : answer
}

/**
 * A Controller fails with it to answer exactly as a path without a page does: the app's not-found page, 404. A route
 * that only some accounts may see uses it, so everyone else cannot tell it exists.
 */
export class NotFoundPage extends Data.TaggedError('NotFoundPage')<{}> {}
