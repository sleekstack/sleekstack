import { Context, Data, Effect, Layer, Schema, SchemaGetter } from 'effect'
import type { ServerServiceEntry, ServerServiceMethodSchemas } from './service.js'
import { DecodeError, decodeError, decodeResult, formPrefix, prefix, UploadRefusal } from './wire.js'

/** Identifies a rejected field by its path and reason, without the submitted value. */
export interface FormIssue {
  readonly path: readonly string[]
  readonly reason: UploadRefusal['reason'] | 'blank' | 'invalid' | 'taken'
}

/** Field issues, a form-level refusal and optional retry delay for one submission. */
export interface FormFeedback {
  readonly issues: readonly FormIssue[]
  readonly reason?: 'TooManyRequests' | 'Unauthorized' | 'Forbidden' | 'Failure'
  readonly retryAfter?: number
}

/** Present only while rendering the matching private return. */
export const FormReturn = Context.Reference<(method: string) => FormFeedback | undefined>(
  '@sleekstack/start/FormReturn',
  {
    defaultValue: () => () => undefined,
  },
)

/**
 * Reads the feedback of `method` of `service` (or a method id, `'IdentityApi.register'`) during its private return
 * render, or undefined otherwise.
 */
export function formFeedback<S>(
  service: Context.Service<any, S>,
  method: keyof S & string,
): Effect.Effect<FormFeedback | undefined>
export function formFeedback(id: string): Effect.Effect<FormFeedback | undefined>
export function formFeedback(service: Context.Service<any, any> | string, method?: string) {
  const id = typeof service === 'string' ? service : `${service.key}.${method}`
  return Effect.map(FormReturn, (read) => read(id))
}

/** Declares each public name, its build-time fallback and the Schema used to validate an override. */
export type PublicDeclarations = Readonly<
  Record<`PUBLIC_${string}`, { readonly build: string | undefined; readonly schema: Schema.Codec<string, string> }>
>

/** A deployment origin, never a request URL. Reject paths before URL can normalize them away. */
export const PublicOrigin = Schema.String.check(
  Schema.makeFilter(
    (value) => /^https?:\/\/[^\s/@?#\\]+\/?$/i.test(value) && !/:\/?$/.test(value) && URL.canParse(value),
  ),
).pipe(
  Schema.decodeTo(Schema.String, {
    decode: SchemaGetter.transform((value) => new URL(value).origin),
    encode: SchemaGetter.passthrough(),
  }),
)

/** Effective values for this render or browser document. */
export const PublicValues = Context.Reference<Readonly<Record<string, string>>>('@sleekstack/start/PublicValues', {
  defaultValue: () => ({}),
})

/** Decode the inert document payload before starting the router. */
export const readPublicValues = (declarations: PublicDeclarations, payload: string | null) => {
  try {
    const overrides = payload === null ? {} : JSON.parse(payload)
    if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) throw new TypeError()
    for (const key of Object.keys(overrides)) {
      if (!key.startsWith('PUBLIC_') || !Object.hasOwn(declarations, key)) throw new TypeError()
    }
    const values: Record<string, string> = {}
    for (const [key, declaration] of Object.entries(declarations)) {
      if (!Object.hasOwn(overrides, key) && declaration.build === undefined) continue
      const raw = Object.hasOwn(overrides, key) ? overrides[key] : declaration.build
      if (typeof raw !== 'string' || !raw.trim()) throw new TypeError()
      values[key] = Schema.decodeUnknownSync(declaration.schema)(raw)
    }
    return Object.freeze(values)
  } catch {
    throw new TypeError('Invalid public values')
  }
}

export { DecodeError, UploadRefusal } from './wire.js'
export { taggedError } from './service.js'
export type { ServerServiceEntry, ServerServiceEntryOf, ServerServiceMethodSchemas } from './service.js'

/** The call got no result: `fetch` failed (`cause`), or the server answered `status` with no envelope. */
export class NetworkError extends Data.TaggedError('NetworkError')<{
  readonly status?: number
  readonly retryAfter?: number
  readonly cause?: unknown
}> {}

/** Transport refusals precede the method's declared result envelope. */
const post = (id: string, schemas: ServerServiceMethodSchemas, init: RequestInit) =>
  Effect.gen(function* () {
    const response = yield* Effect.tryPromise({
      try: async (signal) => {
        const res = await fetch(prefix + id, {
          method: 'POST',
          ...init,
          signal,
        })
        return { status: res.status, ok: res.ok, retry: res.headers.get('retry-after'), text: await res.text() }
      },
      catch: (cause) => new NetworkError({ cause }),
    })
    if (response.status === 401 || response.status === 403) return yield* new NetworkError({ status: response.status })
    if (response.status === 429 && response.retry && /^\d+$/.test(response.retry))
      return yield* new NetworkError({ status: 429, retryAfter: Number(response.retry) })
    let body: unknown
    try {
      body = JSON.parse(response.text)
    } catch {
      return yield* response.ok
        ? new DecodeError({ issues: [{ path: [], message: 'Malformed JSON' }] })
        : new NetworkError({ status: response.status })
    }
    if (response.status === 422 || response.status === 413) {
      const refusal = Schema.decodeUnknownOption(UploadRefusal)(body)
      if (refusal._tag === 'Some') return yield* refusal.value
      return yield* new NetworkError({ status: response.status })
    }
    return yield* decodeResult(schemas, body)
  })

const multipart = Symbol('multipart')
const stub = (id: string, schemas: ServerServiceMethodSchemas) =>
  Object.assign(
    (input: unknown) =>
      Effect.flatMap(Effect.mapError(Schema.encodeEffect(schemas.input)(input), decodeError), (encoded) =>
        post(id, schemas, { headers: { 'content-type': 'application/json' }, body: JSON.stringify(encoded) }),
      ),
    { [multipart]: (body: FormData) => post(id, schemas, { body }) },
  )

type Posted<M, Id> = M extends (...args: any[]) => Effect.Effect<infer A, infer E, any>
  ? Effect.Effect<A, E | NetworkError | DecodeError | UploadRefusal, Id>
  : never

/** Send named fields and a file with the generated method's result codecs. Fetch adds the boundary. */
export const multipartPost = <Id, S, K extends keyof S & string>(
  service: Context.Service<Id, S>,
  method: K,
  data: FormData,
): Posted<S[K], Id> =>
  Effect.flatMap(service, (api) =>
    (api[method] as unknown as { [multipart]: (body: FormData) => Effect.Effect<unknown, unknown> })[multipart](data),
  ) as Posted<S[K], Id>

type TagOf<E> = E extends ServerServiceEntry<infer Id, any> ? Id : never

/**
 * The browser side of the Server Services: one Layer providing every entry's Tag, each method a stub posting to
 * `/_sleek/fn/<Tag id>.<method>`. The generated `virtual:sleek/server` module is this over the registry.
 */
export const serverClients = <const Entries extends ReadonlyArray<ServerServiceEntry>>(
  entries: Entries,
): Layer.Layer<TagOf<Entries[number]>> =>
  entries.reduce(
    (layer, entry) =>
      Layer.merge(
        layer,
        Layer.succeed(
          entry.tag,
          Object.fromEntries(
            Object.entries(entry.methods).map(([name, schemas]) => [
              name,
              stub(`${entry.tag.key}.${name}`, schemas as ServerServiceMethodSchemas),
            ]),
          ),
        ),
      ),
    Layer.empty as Layer.Layer<any>,
  )

/**
 * The no-JavaScript fallback of a form whose `action` calls `method` of `service`. Spread on the form's submit button,
 * it posts the form's named fields to that method when no script has run (`a[b]` names nest); a hidden `_next` field
 * names where a success goes. Once the page's script runs, the form's `action` handles the submit instead.
 */
export const formPost = <S>(service: Context.Service<any, S>, method: keyof S & string, base = '') => ({
  formaction: `${formPrefix}${service.key}.${method}${base ? `?base=${encodeURIComponent(base)}` : ''}`,
  formmethod: 'post',
})
