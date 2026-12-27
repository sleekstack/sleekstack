import { Cause, Context, Deferred, Effect, Layer } from 'effect'
import { describe, expect, it } from 'vitest'
import { appRuntime, configureRuntime, onStop, runEffect } from '../index'

class Mailer extends Context.Service<Mailer, { readonly send: (to: string) => Effect.Effect<void> }>()('Mailer') {}

/** What happened, in order, and a Mailer whose opening and closing it holds. */
const recorded = () => {
  const events: string[] = []
  const note = (event: string) => Effect.sync(() => void events.push(event))
  const mailer = Layer.effect(
    Mailer,
    Effect.acquireRelease(Effect.as(note('mailer opened'), { send: (to: string) => note(`sent to ${to}`) }), () =>
      note('mailer closed'),
    ),
  )
  return { events, note, mailer }
}

describe('build', () => {
  it('builds the Layers without a call, once', async () => {
    const { events, mailer } = recorded()
    const app = appRuntime({ layer: mailer })
    await app.build()
    await app.build()
    await app.run(Effect.void)
    expect(events).toEqual(['mailer opened'])
    await app.stop(0)
  })

  it('rejects with why a Layer failed, closes the others, and builds again on the next use', async () => {
    const { events, mailer } = recorded()
    const reported: unknown[] = []
    let broken = true
    const app = appRuntime({
      layer: Layer.provideMerge(
        Layer.effectDiscard(Effect.suspend(() => (broken ? Effect.fail('no database') : Effect.void))),
        mailer,
      ),
      onError: (cause) => void reported.push(cause),
    })
    await expect(app.build()).rejects.toBe('no database')
    expect(events).toEqual(['mailer opened', 'mailer closed'])
    // The caller has the failure: reporting it as well would log it twice.
    expect(reported).toEqual([])
    broken = false
    await app.run(Effect.void)
    expect(events).toEqual(['mailer opened', 'mailer closed', 'mailer opened'])
    await app.stop(0)
  })
})

describe('stop', () => {
  it('waits for a running call and the calls it starts, then closes the Layers', async () => {
    const { events, note, mailer } = recorded()
    const app = appRuntime({ layer: mailer })
    const started = Deferred.makeUnsafe<void>()
    const finish = Deferred.makeUnsafe<void>()
    const send = (to: string) => Effect.flatMap(Mailer, (m) => m.send(to))
    const call = app.run(
      Effect.gen(function* () {
        yield* Deferred.succeed(started, undefined)
        yield* Deferred.await(finish)
        void app.run(Effect.andThen(Effect.sleep(20), send('ben')))
        yield* send('ada')
      }),
    )
    await Effect.runPromise(Deferred.await(started))
    const stopped = app.stop('5 seconds')
    // Late enough that stopping already waits, for the first call only.
    await Effect.runPromise(
      note('stopping').pipe(Effect.andThen(Effect.sleep(20)), Effect.andThen(Deferred.succeed(finish, undefined))),
    )
    expect(await stopped).toBe(0)
    await call
    expect(events).toEqual(['mailer opened', 'stopping', 'sent to ada', 'sent to ben', 'mailer closed'])
  })

  it('runs what the Layers registered with onStop before any of them closes', async () => {
    const { events, note, mailer } = recorded()
    const worker = Layer.effectDiscard(
      onStop(
        Effect.andThen(
          Effect.sleep(20),
          Effect.flatMap(Mailer, (m) => m.send('the last job')),
        ),
      ),
    )
    const app = appRuntime({ layer: Layer.provideMerge(worker, mailer) })
    await app.build()
    await Effect.runPromise(note('stopping'))
    expect(await app.stop('5 seconds')).toBe(0)
    expect(events).toEqual(['mailer opened', 'stopping', 'sent to the last job', 'mailer closed'])
  })

  it('interrupts at the limit what still runs, counts it, and only then closes the Layers', async () => {
    const { events, note, mailer } = recorded()
    const hangs = (name: string) => Effect.onInterrupt(Effect.never, () => note(`${name} interrupted`))
    const app = appRuntime({ layer: Layer.provideMerge(Layer.effectDiscard(onStop(hangs('worker'))), mailer) })
    await app.build()
    const call = app.run(hangs('call')).catch(() => 'rejected')
    expect(await app.stop(50)).toBe(2)
    expect(await call).toBe('rejected')
    expect(events[0]).toBe('mailer opened')
    expect(events.slice(1, 3).sort()).toEqual(['call interrupted', 'worker interrupted'])
    expect(events.slice(3)).toEqual(['mailer closed'])
  })

  it('gives a finalizer that hangs one second past the limit, and reports it', async () => {
    const reported: string[] = []
    const app = appRuntime({
      layer: Layer.effectDiscard(Effect.addFinalizer(() => Effect.never)),
      onError: (cause, info) => void reported.push(`${info.phase}: ${Cause.pretty(cause)}`),
    })
    await app.build()
    const before = performance.now()
    expect(await app.stop(100)).toBe(1)
    const took = performance.now() - before
    expect(took).toBeGreaterThan(1000)
    expect(took).toBeLessThan(2000)
    expect(reported).toEqual([expect.stringMatching(/^finalizer: .*did not close/)])
  })

  it('reports a finalizer or an onStop Effect that fails, and still stops', async () => {
    const reported: string[] = []
    const app = appRuntime({
      layer: Layer.effectDiscard(
        Effect.andThen(
          onStop(Effect.die(new Error('worker broke'))),
          Effect.addFinalizer(() => Effect.die(new Error('mailer broke'))),
        ),
      ),
      onError: (cause, info) => void reported.push(`${info.phase}: ${(Cause.squash(cause) as Error).message}`),
    })
    await app.build()
    expect(await app.stop('5 seconds')).toBe(0)
    expect(reported).toEqual(['finalizer: worker broke', 'finalizer: mailer broke'])
  })

  it('cancels a build under way and closes the Layers already built', async () => {
    const { events, mailer } = recorded()
    const connecting = Deferred.makeUnsafe<void>()
    const app = appRuntime({
      layer: Layer.provideMerge(
        Layer.effectDiscard(Effect.andThen(Deferred.succeed(connecting, undefined), Effect.never)),
        mailer,
      ),
    })
    const built = app.build().then(
      () => 'built',
      () => 'cancelled',
    )
    await Effect.runPromise(Deferred.await(connecting))
    expect(await app.stop(0)).toBe(0)
    expect(await built).toBe('cancelled')
    expect(events).toEqual(['mailer opened', 'mailer closed'])
  })

  it('stops once, and refuses calls after it', async () => {
    const { events, mailer } = recorded()
    const app = appRuntime({ layer: mailer })
    await app.build()
    expect(await Promise.all([app.stop('5 seconds'), app.stop('5 seconds')])).toEqual([0, 0])
    await expect(app.run(Effect.void)).rejects.toThrow('stopped')
    await expect(app.build()).rejects.toThrow('stopped')
    expect(events).toEqual(['mailer opened', 'mailer closed'])
  })
})

it('onStop does nothing in a Layer built outside an app runtime', async () => {
  await Effect.runPromise(Effect.scoped(Layer.build(Layer.effectDiscard(onStop(Effect.die('never runs'))))))
})

it('an app runtime leaves the one runEffect uses alone', async () => {
  const { events, mailer } = recorded()
  configureRuntime({ layer: mailer })
  const own = appRuntime({ layer: Layer.empty })
  await own.build()
  await own.stop(0)
  await runEffect(Effect.flatMap(Mailer, (m) => m.send('ada')))
  expect(events).toEqual(['mailer opened', 'sent to ada'])
})
