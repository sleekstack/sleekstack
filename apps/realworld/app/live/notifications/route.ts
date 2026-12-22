import { Notifications, notificationsChannel } from '@sleekstack/notifications'
import { type Realtime, sse } from '@sleekstack/realtime'
import type { AuthSecret } from '@sleekstack/auth'
import { Controller, type Cookies, type Gen } from '@sleekstack/start'
import type { Effect } from 'effect'
import { requireViewer } from '../../../modules/identity/services/identity'
import { asViewer } from '../../../modules/identity/services/session'
import type { UserRepository } from '../../../modules/identity/services/user-repository'

export default class extends Controller({ inbox: Notifications }) {
  /**
   * The session cookie viewer's unread count, live: a Server-Sent Events stream of each new count, open until the
   * browser leaves. 401 (Unauthorized's status) when signed out, which stops the browser from reconnecting.
   */
  *GET(): Gen<Response, Effect.Error<typeof requireViewer>, AuthSecret | Cookies | Realtime | UserRepository> {
    const viewer = yield* asViewer(requireViewer)
    return yield* sse(notificationsChannel(viewer.id), { snapshot: this.inbox.unread(viewer.id) })
  }
}
