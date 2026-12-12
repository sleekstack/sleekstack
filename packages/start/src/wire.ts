import { NotFound, Redirect } from '@sleekstack/router'
import { Effect, Schema, SchemaIssue } from 'effect'
import { allowedOrigin } from './origin'
import type { AnySchema, ServerFn } from './serverFn'

/** Server Service methods are served at this prefix plus `<Tag id>.<method>`. */
export const prefix = '/_sleek/fn/'

/** A form posted without JavaScript calls a Server Service method at this prefix plus `<Tag id>.<method>`. */
export const formPrefix = '/_sleek/form/'

/** The largest request body, in bytes, of a Controller or a Server Service call; larger is 413. */
export const BODY_LIMIT = 1024 * 1024

/** Input or a response that does not match its Schema (or is not JSON), with one issue per field. */
export class DecodeError extends Schema.TaggedError<DecodeError>()('DecodeError', {
  issues: Schema.Array(
    Schema.Struct({ path: Schema.Array(Schema.Union([Schema.String, Schema.Number])), message: Schema.String }),
  ),
}) {}

const issuesOf = SchemaIssue.makeFormatterStandardSchemaV1()

/** A `SchemaError` as a `DecodeError`, one issue per field. */
export const decodeError = (error: Schema.SchemaError): DecodeError =>
  new DecodeError({
    issues: issuesOf(error.issue).issues.map((i) => ({
      path: (i.path ?? []).map((p) => {
        const key = typeof p === 'object' ? p.key : p
        return typeof key === 'number' ? key : String(key)
      }),
      message: i.message,
    })),
  })

const issue = (message: string): DecodeError => new DecodeError({ issues: [{ path: [], message }] })

/**
 * A response body: `Success` / `Failure` (status 200), `Redirect` (302, no `Location`, so `fetch` hands it to the
 * caller instead of following it) and `NotFound` (404). A 400 body is an encoded `DecodeError`.
 */
const Envelope = Schema.Union([
  // JSON drops an `undefined` value (a `Schema.Void` success), so the key may be absent.
  Schema.Struct({ _tag: Schema.Literal('Success'), value: Schema.optional(Schema.Unknown) }),
  Schema.Struct({ _tag: Schema.Literal('Failure'), error: Schema.Unknown }),
  Schema.Struct({ _tag: Schema.Literal('Redirect'), to: Schema.String }),
  Schema.Struct({ _tag: Schema.Literal('NotFound') }),
  DecodeError,
])

const json = (status: number, body: unknown) => Response.json(body, { status })
const empty = (status: number, headers?: HeadersInit) => new Response(null, { status, headers })

/** Reads the body as text, or `undefined` once it passes `limit` bytes. */
export const readBody = async (request: Request, limit: number): Promise<string | undefined> => {
  if (Number(request.headers.get('content-length')) > limit) return undefined
  if (!request.body) return ''
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      return undefined
    }
    text += decoder.decode(value, { stream: true })
  }
  return text + decoder.decode()
}

type Fn<R> = ServerFn<string, AnySchema, AnySchema, AnySchema | undefined, R>

const run = <R>(fn: Fn<R>, input: unknown) =>
  Effect.gen(function* () {
    const result = yield* Effect.result(fn(input))
    if (result._tag === 'Success') {
      const value = yield* Effect.orDie(Schema.encodeEffect(fn.success)(result.success))
      return json(200, { _tag: 'Success', value })
    }
    const e = result.failure
    if (e instanceof Redirect) return json(302, { _tag: 'Redirect', to: e.to })
    if (e instanceof NotFound) return json(404, { _tag: 'NotFound' })
    if (fn.error && Schema.is(fn.error)(e))
      return json(200, { _tag: 'Failure', error: yield* Effect.orDie(Schema.encodeEffect(fn.error)(e)) })
    // Undeclared: the error sink gets it and the caller an opaque 500.
    return yield* Effect.fail(e)
  })

/**
 * The Server Service stage: `undefined` outside `prefix`, else the call's response. Checks run in order: `POST` (405),
 * same origin (403), registered id (404, naming none), body size (413), JSON (400) and the input Schema (400 with the
 * issues), all before the method runs.
 */
export const endpoint =
  <R>(functions: ReadonlyMap<string, Fn<R>>, bodyLimit = BODY_LIMIT) =>
  (request: Request): Effect.Effect<Response | undefined, unknown, R> =>
    Effect.gen(function* () {
      const pathname = new URL(request.url).pathname
      if (!pathname.startsWith(prefix)) return undefined
      if (request.method.toUpperCase() !== 'POST') return empty(405, { allow: 'POST' })
      if (!allowedOrigin(request)) return empty(403)
      const id = pathname.slice(prefix.length)
      const fn = functions.get(id)
      if (!fn) return empty(404)
      const text = yield* Effect.promise(() => readBody(request, bodyLimit))
      if (text === undefined) return empty(413)
      let body: unknown
      try {
        // An empty body is `undefined` input, which JSON cannot write (a `Schema.Void` input).
        body = text === '' ? undefined : JSON.parse(text)
      } catch {
        return json(400, Schema.encodeSync(DecodeError)(issue('Malformed JSON')))
      }
      const input = yield* Effect.result(Schema.decodeUnknownEffect(fn.input, { errors: 'all' })(body))
      if (input._tag === 'Failure') return json(400, Schema.encodeSync(DecodeError)(decodeError(input.failure)))
      return yield* run(fn, input.success)
    })

/**
 * A response body read back as the method's result: its success value, or a failure with its declared error, the
 * router's own `Redirect` / `NotFound`, or a `DecodeError` (a 400 body, or a body or envelope that does not decode).
 */
export const decodeResult = (
  fn: { readonly success: AnySchema; readonly error?: AnySchema | undefined },
  body: unknown,
): Effect.Effect<unknown, unknown> =>
  Effect.gen(function* () {
    const envelope = yield* Schema.decodeUnknownEffect(Envelope)(body)
    switch (envelope._tag) {
      case 'Success':
        return yield* Schema.decodeUnknownEffect(fn.success)(envelope.value)
      case 'Failure':
        if (!fn.error) return yield* issue('A failure the function does not declare')
        return yield* Effect.flatMap(Schema.decodeUnknownEffect(fn.error)(envelope.error), Effect.fail)
      case 'Redirect':
        return yield* new Redirect({ to: envelope.to })
      case 'NotFound':
        return yield* new NotFound()
      case 'DecodeError':
        return yield* envelope
    }
  }).pipe(Effect.catchIf(Schema.isSchemaError, (e) => Effect.fail(decodeError(e))))

/** `value`'s path and query when it is a URL on `origin`; never one starting `//`, which a browser reads as a host. */
const localPath = (value: string | null | undefined, origin: string): string | undefined => {
  if (!value || !URL.canParse(value, origin)) return undefined
  const url = new URL(value, origin)
  return url.origin === origin && !url.pathname.startsWith('//') ? url.pathname + url.search : undefined
}

/** A form's fields as a method's input: `a[b]` nests, `_next` is left out, and no field at all is `undefined`. */
const fieldsOf = (form: URLSearchParams): unknown => {
  const input: Record<string, unknown> = {}
  let any = false
  for (const [name, value] of form) {
    if (name === '_next') continue
    any = true
    const path = name.split(/\[|\]\[?/).filter(Boolean)
    let at = input
    for (const key of path.slice(0, -1)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') break
      at = (Object.hasOwn(at, key) ? at[key] : (at[key] = {})) as Record<string, unknown>
    }
    const last = path[path.length - 1]!
    if (last !== '__proto__' && last !== 'constructor' && last !== 'prototype') at[last] = value
  }
  return any ? input : undefined
}

const seeOther = (location: string) => empty(303, { location })

/** `back` with `error` as its `error` query parameter. */
const withError = (back: string, error: string) => {
  const url = new URL(back, 'http://x')
  url.searchParams.set('error', error)
  return url.pathname + url.search
}

/**
 * The form stage: `undefined` outside `formPrefix`, else the answer to a form posted without JavaScript. Its fields
 * (`application/x-www-form-urlencoded`) are the method's input, with the same checks as a call (405, 403, 404, 413).
 * A success is a 303 to the form's `_next` field (a local path), else back; a declared failure or input that does not
 * decode is a 303 back with the failure's tag as `?error=`. Back is the `Referer`'s path on this origin, else `/`.
 */
export const formEndpoint =
  <R>(functions: ReadonlyMap<string, Fn<R>>, bodyLimit = BODY_LIMIT) =>
  (request: Request): Effect.Effect<Response | undefined, unknown, R> =>
    Effect.gen(function* () {
      const url = new URL(request.url)
      if (!url.pathname.startsWith(formPrefix)) return undefined
      if (request.method.toUpperCase() !== 'POST') return empty(405, { allow: 'POST' })
      if (!allowedOrigin(request)) return empty(403)
      const fn = functions.get(url.pathname.slice(formPrefix.length))
      if (!fn) return empty(404)
      // shortcut: urlencoded fields only; a multipart form (a file input) needs JavaScript until a form needs files.
      const text = yield* Effect.promise(() => readBody(request, bodyLimit))
      if (text === undefined) return empty(413)
      const form = new URLSearchParams(text)
      const back = localPath(request.headers.get('referer'), url.origin) ?? '/'
      const next = localPath(form.get('_next'), url.origin) ?? back
      const input = yield* Effect.result(Schema.decodeUnknownEffect(fn.input)(fieldsOf(form)))
      if (input._tag === 'Failure') return seeOther(withError(back, 'DecodeError'))
      const result = yield* Effect.result(fn(input.success))
      if (result._tag === 'Success') return seeOther(next)
      const e = result.failure
      if (e instanceof Redirect) return seeOther(e.to)
      if (e instanceof NotFound) return empty(404)
      if (fn.error && Schema.is(fn.error)(e)) return seeOther(withError(back, (e as { _tag?: string })._tag ?? 'Error'))
      return yield* Effect.fail(e)
    })
