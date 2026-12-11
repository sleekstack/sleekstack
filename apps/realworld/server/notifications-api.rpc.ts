import { Notifications } from '@sleekstack/notifications'
import type { RpcWrap } from '@sleekstack/start'
import { Effect } from 'effect'
import type { Unauthorized } from '../errors'
import type { Viewer } from '../modules/identity'
import { requireViewer } from '../modules/identity/services/identity'
import { asViewer } from '../modules/identity/services/session'

/** Every method runs as the session cookie's viewer, on their own inbox. */
export const wrap: RpcWrap = asViewer

/** One notification as the browser shows it. */
type Item = {
  readonly id: number
  readonly kind: string
  readonly text: string
  readonly url: string | null
  readonly createdAt: string
  readonly read: boolean
}

/** The viewer's newest notifications. */
export const inbox = (): Effect.Effect<ReadonlyArray<Item>, Unauthorized, Notifications | Viewer> =>
  Effect.flatMap(Effect.zip(requireViewer, Notifications), ([viewer, n]) => n.inbox(viewer.id))

/** How many of the viewer's notifications are unread. */
export const unread = (): Effect.Effect<number, Unauthorized, Notifications | Viewer> =>
  Effect.flatMap(Effect.zip(requireViewer, Notifications), ([viewer, n]) => n.unread(viewer.id))

/** Marks every notification of the viewer read. */
export const markAllRead = (): Effect.Effect<void, Unauthorized, Notifications | Viewer> =>
  Effect.flatMap(Effect.zip(requireViewer, Notifications), ([viewer, n]) => n.markAllRead(viewer.id))
