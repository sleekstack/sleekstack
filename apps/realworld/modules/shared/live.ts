import { follow } from '@sleekstack/realtime'
import { fragment, useEffect, useLocal, useRef } from '@sleekstack/ui'
import { Effect, Schema, Stream } from 'effect'

/** A new generation retires both the source and its last count, even when a username is reused. */
export function* LiveUnread({
  username,
  loaded,
  label,
}: {
  username: string
  loaded: number
  label: (count: number) => string
}) {
  const current = yield* useRef<{ username: string }>()
  if (current.current?.username !== username) current.current = { username }
  const generation = current.current
  const [live, setLive] = yield* useLocal<{ generation: typeof generation; count: number } | null>(null)
  yield* useEffect(() => {
    return Stream.runForEach(follow('/live/notifications', Schema.Natural), (count) =>
      Effect.sync(() => {
        if (current.current === generation) setLive({ generation, count })
      }),
    )
  }, [generation])
  return Effect.succeed(fragment(label(live?.generation === generation ? live.count : loaded)))
}
