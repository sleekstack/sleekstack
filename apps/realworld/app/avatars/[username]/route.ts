import { Controller, type Gen, Request } from '@sleekstack/start'
import { resizeRemoteImage } from '@sleekstack/storage'
import { Effect, Schema } from 'effect'
import { Avatars } from '../../../modules/identity/services/avatars.layer'
import { Identity } from '../../../modules/identity/services/identity'

const decode = Schema.decodeUnknownOption(
  Schema.Struct({
    username: Schema.NonEmptyString,
    query: Schema.Tuple([Schema.Tuple([Schema.Literal('w'), Schema.String.check(Schema.isPattern(/^[1-9][0-9]*$/))])]),
  }),
)
const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
const empty = (status: number) => new Response(null, { status, headers })

export default class extends Controller({ request: Request, avatars: Avatars, identity: Identity }) {
  *GET(input: { readonly params: { readonly username: string } }): Gen<Response, never, never> {
    const request = this.request
    const parsed = decode({ username: input.params.username, query: [...new URL(request.url).searchParams] })
    if (parsed._tag === 'None') return empty(400)
    const width = Number(parsed.value.query[0][1])
    if (!Number.isSafeInteger(width)) return empty(400)
    const { policy, io } = this.avatars
    if (!policy.enabled) return empty(404)
    const source = yield* this.identity.publicPicture(parsed.value.username)
    if (!source || source.startsWith('/uploads/')) return empty(404)
    return yield* resizeRemoteImage(source, width, policy, io, request.signal).pipe(
      Effect.map(
        (bytes) => new Response(new Uint8Array(bytes), { headers: { ...headers, 'content-type': 'image/webp' } }),
      ),
      Effect.catchTags({
        RemoteDenied: () => Effect.succeed(empty(404)),
        RemoteLimit: (error) => Effect.succeed(empty(error.deadline ? 504 : 422)),
        RemoteInvalid: () => Effect.succeed(empty(422)),
        RemoteUnavailable: () => Effect.succeed(empty(502)),
      }),
    )
  }
}
