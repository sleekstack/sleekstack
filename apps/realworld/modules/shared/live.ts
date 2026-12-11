import { Atom, type Result } from '@sleekstack/core'
import { follow } from '@sleekstack/realtime'
import { Schema } from 'effect'

/**
 * The signed-in viewer's unread count as the server publishes it (`app/live/notifications`): one stream per viewer, so
 * signing in as someone else opens a new one. Initial until the first change, and on the server.
 */
export const liveUnread: (username: string) => Atom.Atom<Result.Result<number, unknown>> = Atom.family(
  (_username: string) => Atom.make(follow('/live/notifications', Schema.Number)),
)
