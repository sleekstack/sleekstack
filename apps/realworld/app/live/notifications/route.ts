import { Notifications, notificationsChannel } from '@sleekstack/notifications'
import { sse } from '@sleekstack/realtime'
import { Effect } from 'effect'
import { requireViewer } from '../../../modules/identity/services/identity'
import { asViewer } from '../../../modules/identity/services/session'

/**
 * The session cookie viewer's unread count, live: a Server-Sent Events stream of each new count, open until the
 * browser leaves. 401 when signed out, which stops the browser from reconnecting.
 */
export const GET = () =>
  asViewer(
    Effect.gen(function* () {
      const viewer = yield* requireViewer
      const inbox = yield* Notifications
      return yield* sse(notificationsChannel(viewer.id), { snapshot: inbox.unread(viewer.id) })
    }),
  ).pipe(Effect.catchTag('Unauthorized', () => Effect.succeed(new Response(null, { status: 401 }))))
