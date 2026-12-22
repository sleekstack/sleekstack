import { Context, type Duration, Effect, Layer, PubSub, Queue, type Scope, Schema, Stream } from 'effect'

import { traceRealtime } from './trace.js'

/** Lets a subscriber refresh its snapshot after the broker confirms a subscription. */
export interface SubscribeOptions {
  /** Runs after the broker confirms LISTEN. Never sent to raw followers. */
  readonly onReady?: Effect.Effect<void>
}

/** The app's live channels: what is published on a channel reaches every open stream that follows it. */
export interface RealtimeService {
  /** Sends `data`, as JSON, to every follower of `channel`. */
  readonly publish: (channel: string, data: unknown) => Effect.Effect<void>
  /** The JSON messages published on `channel` from now on, until the Scope closes. */
  readonly subscribe: (
    channel: string,
    options?: SubscribeOptions,
  ) => Effect.Effect<Stream.Stream<string>, never, Scope.Scope>
}

/** The app's live channels: provided by `memoryRealtime`. */
export class Realtime extends Context.Service<Realtime, RealtimeService>()('@sleekstack/realtime/Realtime') {}

/**
 * `Realtime` in this process's memory.
 *
 * shortcut: one process only; a publish on one server never reaches a stream open on another. Several processes need a
 * shared broker (Postgres `LISTEN`/`NOTIFY`, Redis) behind the same service.
 */
export const memoryRealtime: Layer.Layer<Realtime> = Layer.effect(
  Realtime,
  Effect.map(PubSub.unbounded<{ readonly channel: string; readonly json: string }>(), (pubsub) => ({
    publish: (channel, data) => Effect.asVoid(PubSub.publish(pubsub, { channel, json: JSON.stringify(data) })),
    subscribe: (channel) =>
      Effect.map(PubSub.subscribe(pubsub), (queue) =>
        Stream.fromSubscription(queue).pipe(
          Stream.filter((m) => m.channel === channel),
          Stream.map((m) => m.json),
        ),
      ),
  })),
)

/** Publishes `data` on `channel` with the app's `Realtime`. */
export const publish = (channel: string, data: unknown): Effect.Effect<void, never, Realtime> =>
  Effect.flatMap(Realtime, (r) => r.publish(channel, data))

/** The options of `sse`. */
export interface SseOptions {
  /** How often a comment line keeps an idle stream open through proxies. Default 15 seconds. */
  readonly heartbeat?: Duration.Input
  /** Read authoritative state instead of forwarding publication payloads. */
  readonly snapshot?: Effect.Effect<number>
  readonly refreshInterval?: Duration.Input
}

const encoder = new TextEncoder()

const snapshots = (
  realtime: RealtimeService,
  channel: string,
  snapshot: Effect.Effect<number>,
  interval: Duration.Input,
) =>
  Effect.gen(function* () {
    const trace = (event: string) => traceRealtime(channel, event)
    const pending = yield* Queue.dropping<void>(1)
    const refresh = (reason: string) =>
      Effect.sync(() => {
        trace(reason)
        Queue.offerUnsafe(pending, undefined)
      })
    trace('initial')
    const messages = yield* realtime.subscribe(channel, { onReady: refresh('ready') })
    yield* Effect.forkScoped(Stream.runForEach(messages, () => refresh('publication')))
    yield* Effect.forkScoped(Effect.forever(Effect.andThen(Effect.sleep(interval), refresh('safety'))))
    // A single consumer serializes reads. One queued signal covers all changes during a read.
    const read = Effect.tap(snapshot, (count) =>
      Effect.sync(() => {
        trace(`read:${count}`)
        if (!Queue.sizeUnsafe(pending)) trace('idle')
      }),
    )
    return Stream.concat(
      Stream.fromEffect(read),
      Stream.fromEffectRepeat(Effect.andThen(Queue.take(pending), read)),
    ).pipe(
      // End the response so EventSource reconnects through the Session check. A failed read is not zero.
      Stream.catchDefect(() => Stream.empty),
      Stream.changes,
      Stream.map(String),
    )
  })

/**
 * A Server-Sent Events answer that follows `channel`: each message published on it is one `data:` event, until the
 * client goes away. It subscribes before it answers, so nothing published after this call is missed. A Controller
 * returns it, after checking that the caller may follow `channel`.
 */
export const sse = (channel: string, options: SseOptions = {}): Effect.Effect<Response, never, Realtime> =>
  Effect.gen(function* () {
    const realtime = yield* Realtime
    const runtime = yield* Effect.context<never>()
    // The subscription outlives this Effect: the body's Stream owns it and closes it when the client goes away.
    const events = Stream.unwrap(
      Effect.map(
        options.snapshot
          ? snapshots(realtime, channel, options.snapshot, options.refreshInterval ?? '30 seconds')
          : realtime.subscribe(channel),
        (messages) =>
          Stream.merge(
            Stream.concat(
              Stream.make(': open\n\n'),
              Stream.map(messages, (json) => `data: ${json}\n\n`),
            ),
            Stream.map(Stream.tick(options.heartbeat ?? '15 seconds'), () => ': ping\n\n').pipe(Stream.drop(1)),
            { haltStrategy: 'left' },
          ),
      ),
    )
    const body = Stream.toReadableStreamWith(
      Stream.map(events, (s) => encoder.encode(s)),
      runtime,
    )
    return new Response(body, {
      headers: {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store',
        // Tells nginx not to buffer the stream.
        'x-accel-buffering': 'no',
      },
    })
  })

/**
 * The messages of the Server-Sent Events stream at `url` (an `sse` answer), decoded with `schema`: a Stream for
 * `Atom.make`, so a component reads the latest one. The browser reconnects when the connection drops. Empty where
 * there is no `EventSource` (on the server), so a server render shows what the page loaded.
 */
export const follow = <A, I>(url: string, schema: Schema.Codec<A, I>): Stream.Stream<A> => {
  if (typeof EventSource === 'undefined') return Stream.empty
  const decode = Schema.decodeUnknownOption(Schema.fromJsonString(schema))
  return Stream.callback<A>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const source = new EventSource(url)
        source.onmessage = (event) => {
          // A message that does not decode is dropped: an older server may still be sending the old shape.
          const value = decode(event.data)
          if (value._tag === 'Some') Queue.offerUnsafe(queue, value.value)
        }
        return source
      }),
      (source) => Effect.sync(() => source.close()),
    ),
  )
}
