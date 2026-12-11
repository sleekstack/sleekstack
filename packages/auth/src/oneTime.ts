import { createHmac } from 'node:crypto'
import { Clock, Duration, Effect, Option, Redacted, Schema } from 'effect'
import { timingSafeEqualBuffers } from './password.js'
import { AuthSecret, InvalidToken } from './token.js'

/** The options of `signOneTime`. */
export interface OneTimeOptions {
  /** What the token is for, such as `reset-password`: a token for one purpose never passes for another. */
  readonly purpose: string
  /**
   * The subject's state the token is bound to, such as its password hash: once the state changes the token is spent,
   * so taking the action it allows spends it.
   */
  readonly state: string
  /** How long the token is valid. Default 1 hour. */
  readonly ttl?: Duration.DurationInput
}

/** The options of `verifyOneTime`. */
export interface VerifyOneTimeOptions<E, R> {
  /** The purpose the token must be for. */
  readonly purpose: string
  /** The subject's state now; `None` when the subject is gone. */
  readonly state: (subject: number | string) => Effect.Effect<Option.Option<string>, E, R>
}

const Payload = Schema.fromJsonString(
  Schema.Struct({ p: Schema.String, sub: Schema.Union([Schema.Number, Schema.String]), exp: Schema.Number }),
)

const mac = (secret: Redacted.Redacted<string>, payload: string, state: string) =>
  createHmac('sha256', Redacted.value(secret)).update(`${payload}.${state}`).digest('base64url')

/**
 * A one-time token for `subject`, for a link in a mail: signed with `AuthSecret`, valid for `ttl` and spent once
 * `state` changes. URL-safe.
 */
export const signOneTime = (
  subject: number | string,
  options: OneTimeOptions,
): Effect.Effect<string, never, AuthSecret> =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis
    const exp = Math.floor(now / 1000) + Math.floor(Duration.toSeconds(options.ttl ?? Duration.hours(1)))
    const payload = Buffer.from(JSON.stringify({ p: options.purpose, sub: subject, exp })).toString('base64url')
    return `${payload}.${mac(yield* AuthSecret, payload, options.state)}`
  })

/**
 * The subject a `signOneTime` token names, when it is for `purpose`, unexpired, and its subject's state is still the
 * one it was signed with. Else `InvalidToken`: `expired`, or `malformed` (tampered, another purpose, spent, or the
 * subject gone).
 */
export const verifyOneTime = <E, R>(
  token: string,
  options: VerifyOneTimeOptions<E, R>,
): Effect.Effect<number | string, InvalidToken | E, AuthSecret | R> =>
  Effect.gen(function* () {
    const malformed = new InvalidToken({ reason: 'malformed' })
    const [payload, sig, ...rest] = token.split('.')
    if (payload === undefined || sig === undefined || rest.length) return yield* malformed
    const claims = Schema.decodeUnknownOption(Payload)(Buffer.from(payload, 'base64url').toString())
    if (Option.isNone(claims) || claims.value.p !== options.purpose) return yield* malformed
    if (claims.value.exp * 1000 <= (yield* Clock.currentTimeMillis))
      return yield* new InvalidToken({ reason: 'expired' })
    const state = yield* options.state(claims.value.sub)
    if (Option.isNone(state)) return yield* malformed
    if (!timingSafeEqualBuffers(Buffer.from(sig), Buffer.from(mac(yield* AuthSecret, payload, state.value))))
      return yield* malformed
    return claims.value.sub
  })
