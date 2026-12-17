import { Context, Effect, Layer, Logger, Schema } from 'effect'
import { describe, expect, it } from 'vitest'
import { type Events, eventsLayer, listen, publish } from '../index'

class Registered extends Schema.TaggedClass<Registered>()('Registered', { name: Schema.String }) {}
class Followed extends Schema.TaggedClass<Followed>()('Followed', { name: Schema.String }) {}
class Log extends Context.Service<Log, string[]>()('Log') {}

const run = (listeners: Layer.Layer<never, never, any>, effect: Effect.Effect<void, never, any>) => {
  const log: string[] = []
  const layer = listeners.pipe(Layer.provideMerge(eventsLayer), Layer.provideMerge(Layer.succeed(Log, log)))
  const logger = Logger.layer([Logger.make(({ message }) => log.push(`logged ${message}`))])
  return Effect.runPromise(Effect.provide(effect, Layer.merge(layer, logger)) as Effect.Effect<void>).then(() => log)
}

const record = (line: string) => Effect.flatMap(Log, (log) => Effect.sync(() => log.push(line)))

// A `function*` listener: its services are read from what it yields.
const audit: Layer.Layer<never, never, Events | Log> = listen(Registered, function* (e) {
  yield* record(`audit ${e.name}`)
})

describe('events', () => {
  it("publish runs each listener of the event's class, in order, with the Layer's services", async () => {
    const listeners = Layer.mergeAll(
      listen(Registered, (e) => record(`welcome ${e.name}`)),
      audit,
      listen(Followed, (e) => record(`followed ${e.name}`)),
    )
    expect(await run(listeners, publish(new Registered({ name: 'ann' })))).toEqual(['welcome ann', 'audit ann'])
  })

  it('a failing listener is logged; the others and the publisher go on', async () => {
    const listeners = Layer.mergeAll(
      listen(Registered, () => Effect.die('boom')),
      listen(Registered, (e) => record(`audit ${e.name}`)),
    )
    const log = await run(listeners, publish(new Registered({ name: 'ann' })))
    expect(log).toEqual([expect.stringContaining('a listener of Registered failed'), 'audit ann'])
  })

  it('an event with no listener is a no-op', async () => {
    expect(await run(Layer.empty, publish(new Followed({ name: 'bob' })))).toEqual([])
  })
})
