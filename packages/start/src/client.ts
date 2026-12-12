import { type Context, Data, Effect, Layer, Schema } from 'effect'
import type { ServerServiceEntry, ServerServiceMethodSchemas } from './service'
import { DecodeError, decodeError, decodeResult, formPrefix, prefix } from './wire'

export { DecodeError } from './wire'
export { taggedError } from './service'
export type { ServerServiceEntry, ServerServiceEntryOf, ServerServiceMethodSchemas } from './service'

/** The call got no result: `fetch` failed (`cause`), or the server answered `status` with no envelope. */
export class NetworkError extends Data.TaggedError('NetworkError')<{
  readonly status?: number
  readonly cause?: unknown
}> {}

/**
 * One method's browser stub: posts the encoded input to `/_sleek/fn/<id>` and reads the result back as an Effect. It
 * fails with the declared error, the router's `Redirect` / `NotFound`, `NetworkError`, or `DecodeError` for input or a
 * response that does not match its Schema.
 */
const stub =
  (id: string, schemas: ServerServiceMethodSchemas) =>
  (input: unknown): Effect.Effect<unknown, unknown> =>
    Effect.gen(function* () {
      const encoded = yield* Effect.mapError(Schema.encodeEffect(schemas.input)(input), decodeError)
      const response = yield* Effect.tryPromise({
        try: async (signal) => {
          const res = await fetch(prefix + id, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            // A `Schema.Void` input has no JSON form; the server reads an empty body as `undefined`.
            body: encoded === undefined ? undefined : JSON.stringify(encoded),
            signal,
          })
          return { status: res.status, ok: res.ok, text: await res.text() }
        },
        catch: (cause) => new NetworkError({ cause }),
      })
      let body: unknown
      try {
        body = JSON.parse(response.text)
      } catch {
        return yield* response.ok
          ? new DecodeError({ issues: [{ path: [], message: 'Malformed JSON' }] })
          : new NetworkError({ status: response.status })
      }
      return yield* decodeResult(schemas, body)
    })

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
export const formPost = <S>(service: Context.Service<any, S>, method: keyof S & string) => ({
  formaction: `${formPrefix}${service.key}.${method}`,
  formmethod: 'post',
})
