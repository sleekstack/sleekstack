import { createHmac } from 'node:crypto'
import { Clock, Config, Context, Data, Duration, Effect, Layer, Option, Redacted, Schema } from 'effect'
import { timingSafeEqualBuffers } from './password.js'

/** The secret tokens are signed with: a server-only service. */
export class AuthSecret extends Context.Service<AuthSecret, Redacted.Redacted<string>>()(
  '@sleekstack/auth/AuthSecret',
) {}

const DEV_SECRET = 'sleekstack-dev-secret'

/**
 * `AuthSecret` from `config` (default the environment variable `AUTH_SECRET`). Outside production a missing value
 * falls back to a development secret; a production boot without it fails, naming the variable.
 */
export const authSecret = (
  config: Config.Config<Redacted.Redacted<string>> = Config.Redacted('AUTH_SECRET'),
): Layer.Layer<AuthSecret> =>
  Layer.effect(
    AuthSecret,
    // Suspended so `NODE_ENV` is read when the Layer is built, not when it is declared.
    Effect.suspend(() =>
      process.env.NODE_ENV === 'production'
        ? Effect.orDie(config)
        : Effect.map(
            Effect.orDie(Config.option(config)),
            Option.getOrElse(() => Redacted.make(DEV_SECRET)),
          ),
    ),
  )

/** A token that is malformed, signed with another secret, or expired. */
export class InvalidToken extends Data.TaggedError('InvalidToken')<{ readonly reason: 'malformed' | 'expired' }> {}

/** The options of `signToken`. */
export interface TokenOptions {
  /** How long the token is valid. Default 30 days. */
  readonly ttl?: Duration.Input
}

const HEADER = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
const Claims = Schema.fromJsonString(
  Schema.Struct({ sub: Schema.Union([Schema.Number, Schema.String]), exp: Schema.Number }),
)

const signature = (secret: Redacted.Redacted<string>, data: string) =>
  createHmac('sha256', Redacted.value(secret)).update(data).digest('base64url')

/** A JWT (HS256) naming `subject`, valid for `ttl` from the Effect `Clock`'s now. */
export const signToken = (
  subject: number | string,
  options: TokenOptions = {},
): Effect.Effect<string, never, AuthSecret> =>
  Effect.gen(function* () {
    const secret = yield* AuthSecret
    const iat = Math.floor((yield* Clock.currentTimeMillis) / 1000)
    const exp = iat + Math.floor(Duration.toSeconds(options.ttl ?? Duration.days(30)))
    const payload = Buffer.from(JSON.stringify({ sub: subject, iat, exp })).toString('base64url')
    const data = `${HEADER}.${payload}`
    return `${data}.${signature(secret, data)}`
  })

/** The subject a `signToken` token names; a malformed, tampered or expired token fails with `InvalidToken`. */
export const verifyToken = (token: string): Effect.Effect<number | string, InvalidToken, AuthSecret> =>
  Effect.gen(function* () {
    const malformed = new InvalidToken({ reason: 'malformed' })
    const [header, payload, sig, ...rest] = token.split('.')
    if (header !== HEADER || payload === undefined || sig === undefined || rest.length) return yield* malformed
    if (!timingSafeEqualBuffers(Buffer.from(sig), Buffer.from(signature(yield* AuthSecret, `${header}.${payload}`))))
      return yield* malformed
    const claims = Schema.decodeUnknownOption(Claims)(Buffer.from(payload, 'base64url').toString())
    if (Option.isNone(claims)) return yield* malformed
    if (claims.value.exp * 1000 <= (yield* Clock.currentTimeMillis))
      return yield* new InvalidToken({ reason: 'expired' })
    return claims.value.sub
  })
