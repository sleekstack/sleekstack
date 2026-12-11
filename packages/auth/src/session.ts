import { Cookies, Request } from '@sleekstack/start'
import { Duration, Effect, Option } from 'effect'

/** The options of `session`. */
export interface SessionOptions {
  /** How long the browser keeps the cookie. Default 30 days; match the token's own lifetime. */
  readonly maxAge?: Duration.DurationInput
}

/** A session cookie: the signed-in user's token, out of reach of scripts. */
export interface Session {
  /** The cookie's name. */
  readonly name: string
  /** The token the request's cookie holds. */
  readonly token: Effect.Effect<Option.Option<string>, never, Cookies>
  /**
   * Stores `token` in the cookie: `HttpOnly`, `SameSite=Lax`, on every path, and `Secure` in production or on an https
   * request, so development over http keeps working.
   */
  readonly start: (token: string) => Effect.Effect<void, never, Cookies | Request>
  /** Clears the cookie. */
  readonly end: Effect.Effect<void, never, Cookies>
}

/** The session cookie `name`. */
export const session = (name: string, options: SessionOptions = {}): Session => {
  const maxAge = Math.floor(Duration.toSeconds(options.maxAge ?? Duration.days(30)))
  return {
    name,
    token: Effect.map(Cookies, (cookies) => Option.fromNullishOr(cookies.get(name))),
    start: (token) =>
      Effect.gen(function* () {
        const cookies = yield* Cookies
        const { url } = yield* Request
        const secure = process.env.NODE_ENV === 'production' || url.startsWith('https:')
        yield* cookies.set(name, token, { httpOnly: true, secure, sameSite: 'Lax', path: '/', maxAge })
      }).pipe(Effect.orDie),
    end: Effect.flatMap(Cookies, (cookies) => Effect.orDie(cookies.delete(name, { path: '/' }))),
  }
}
