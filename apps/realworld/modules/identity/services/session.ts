import { session } from '@sleekstack/auth'
import { Effect, Layer, Option } from 'effect'
import { type User, Viewer } from '..'
import { ViewerLive } from './identity'

/** The session cookie: the viewer's token, for as long as the token itself lasts (30 days). */
export const conduitSession = session('conduit_session')
export const SESSION = conduitSession.name

/**
 * `effect` as the viewer whose token the session cookie holds: anonymous without one. A stale cookie (bad, expired, or
 * naming a deleted user) is cleared and reads as anonymous too, so a method that needs a viewer is `Unauthorized`.
 * The cookie is read per call.
 */
export const asViewer = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.flatMap(conduitSession.token, (token) =>
    Effect.provide(
      effect,
      ViewerLive(Option.getOrUndefined(token)).pipe(
        Layer.catchAll(() => Layer.effect(Viewer, Effect.as(conduitSession.end, Option.none()))),
      ),
    ),
  )

/** Signs `user` in on this browser: the session cookie holds their token. */
export const signIn = (user: User) => Effect.as(conduitSession.start(user.token), user)
