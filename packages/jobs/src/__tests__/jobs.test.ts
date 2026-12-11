import { Db, sqlite } from '@sleekstack/db'
import { Cause, ConfigProvider, Cron, Effect, Layer, Logger, Schema } from 'effect'
import { TestClock } from 'effect/testing'
import { describe, expect, it } from 'vitest'
import { dispatch, handle, Jobs, jobsLayer, queued, runPending, schedule } from '../index'

class Greet extends Schema.TaggedClass<Greet>()('Greet', { name: Schema.String, at: Schema.DateFromString }) {}
class Flaky extends Schema.TaggedClass<Flaky>()('Flaky', {}) {}

const quiet = Logger.layer([])

/** Runs `body` over an in-memory database, the test clock and a queue with no worker, with `handlers` registered. */
const run = <A>(handlers: Layer.Layer<never, never, any>, body: Effect.Effect<A, unknown, any>) => {
  const queue = jobsLayer({ worker: false }).pipe(Layer.provideMerge(sqlite({ filename: ':memory:' })))
  const layer = handlers.pipe(Layer.provideMerge(queue), Layer.merge(TestClock.layer()), Layer.merge(quiet))
  return Effect.runPromise(Effect.provide(body, layer).pipe(Effect.orDie) as Effect.Effect<A>)
}

const rows = (table: string) =>
  Effect.flatMap(Db, (sql) => sql<{ tag: string }>`SELECT tag FROM ${sql(table)}`).pipe(
    Effect.map((rows) => rows.map((r) => r.tag)),
  )

describe('jobs', () => {
  it('a dispatched job runs once with its decoded input, then leaves the queue', async () => {
    const seen: unknown[] = []
    const greet = handle(Greet, (job) => Effect.sync(() => void seen.push([job.name, job.at])))
    const left = await run(
      greet,
      Effect.gen(function* () {
        yield* dispatch(new Greet({ name: 'ann', at: new Date(0) }))
        return [yield* runPending, yield* runPending, yield* rows('sleek_jobs')]
      }),
    )
    expect([left, seen]).toEqual([[1, 0, []], [['ann', new Date(0)]]])
  })

  it('a delayed job waits until it is due', async () => {
    const ran = await run(
      handle(Greet, () => Effect.void),
      Effect.gen(function* () {
        yield* dispatch(new Greet({ name: 'ann', at: new Date(0) }), { delay: '1 minute' })
        const early = yield* runPending
        yield* TestClock.adjust('1 minute')
        return [early, yield* runPending]
      }),
    )
    expect(ran).toEqual([0, 1])
  })

  it('queued lists the waiting jobs of a class, decoded, until they run', async () => {
    const lists = await run(
      handle(Greet, () => Effect.void),
      Effect.gen(function* () {
        yield* dispatch(new Greet({ name: 'ann', at: new Date(0) }))
        yield* dispatch(new Flaky())
        yield* dispatch(new Greet({ name: 'bob', at: new Date(0) }), { delay: '1 hour' })
        const before = (yield* queued(Greet)).map((g) => [g.name, g instanceof Greet])
        yield* runPending
        return [before, (yield* queued(Greet)).map((g) => g.name)]
      }),
    )
    expect(lists).toEqual([
      [
        ['ann', true],
        ['bob', true],
      ],
      ['bob'],
    ])
  })

  it('a unique job is queued once while it waits', async () => {
    const ran = await run(
      handle(Flaky, () => Effect.void),
      Effect.gen(function* () {
        yield* dispatch(new Flaky(), { unique: true })
        yield* dispatch(new Flaky(), { unique: true })
        const first = yield* runPending
        yield* dispatch(new Flaky(), { unique: true })
        return [first, yield* runPending]
      }),
    )
    expect(ran).toEqual([1, 1])
  })

  it('a failing job retries with doubling backoff, then moves to the failed jobs', async () => {
    let attempts = 0
    const flaky = handle(Flaky, () => Effect.suspend(() => (attempts++, Effect.fail('down'))), {
      attempts: 3,
      backoff: '10 seconds',
    })
    const result = await run(
      flaky,
      Effect.gen(function* () {
        yield* dispatch(new Flaky())
        const ran = [yield* runPending]
        yield* TestClock.adjust('10 seconds')
        ran.push(yield* runPending)
        yield* TestClock.adjust('10 seconds')
        ran.push(yield* runPending)
        yield* TestClock.adjust('10 seconds')
        ran.push(yield* runPending)
        return [ran, yield* rows('sleek_jobs'), yield* rows('sleek_failed_jobs')]
      }),
    )
    expect([attempts, result]).toEqual([3, [[1, 1, 0, 1], [], ['Flaky']]])
  })

  it('a job with no handler waits', async () => {
    const result = await run(
      Layer.empty,
      Effect.gen(function* () {
        yield* dispatch(new Flaky())
        return [yield* runPending, yield* rows('sleek_jobs')]
      }),
    )
    expect(result).toEqual([0, ['Flaky']])
  })

  it('the worker runs due jobs by itself', async () => {
    const seen: string[] = []
    const queue = jobsLayer({ pollInterval: '10 millis' }).pipe(Layer.provideMerge(sqlite({ filename: ':memory:' })))
    const layer = handle(Greet, (job) => Effect.sync(() => void seen.push(job.name))).pipe(Layer.provideMerge(queue))
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          yield* dispatch(new Greet({ name: 'bob', at: new Date(0) }))
          while (!seen.length) yield* Effect.sleep('5 millis')
        }).pipe(Effect.provide(layer), Effect.orDie),
      ),
    )
    expect(seen).toEqual(['bob'])
  })
})

describe('schedule', () => {
  it('queues the job once per tick, even with two runners of the same schedule', async () => {
    const queue = jobsLayer({ pollInterval: '1 hour' }).pipe(Layer.provideMerge(sqlite({ filename: ':memory:' })))
    const nightly = Layer.mergeAll(schedule('0 3 * * *', new Flaky()), schedule('0 3 * * *', new Flaky()))
    const queued = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const counts = []
          for (const hours of [2, 1, 24]) {
            yield* TestClock.adjust(`${hours} hours`)
            counts.push((yield* rows('sleek_jobs')).length)
          }
          return counts
        }).pipe(Effect.provide(nightly.pipe(Layer.provideMerge(queue))), Effect.provide(TestClock.layer())),
      ).pipe(Effect.orDie),
    )
    expect(queued).toEqual([0, 1, 2])
  })

  it('lists the schedules, also with the worker off by SLEEK_JOBS_WORKER', async () => {
    const queue = jobsLayer().pipe(Layer.provideMerge(sqlite({ filename: ':memory:' })))
    const nightly = schedule('0 3 * * *', new Flaky())
    const listed = await Effect.runPromise(
      Effect.gen(function* () {
        const jobs = yield* Jobs
        return (yield* jobs.schedules).map((s) => [s.name, s.job._tag, Cron.next(s.cron, new Date(0)).toISOString()])
      }).pipe(
        Effect.provide(nightly.pipe(Layer.provideMerge(queue))),
        Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromUnknown({ SLEEK_JOBS_WORKER: false })),
        Effect.scoped,
      ),
    )
    expect(listed).toEqual([['Flaky@0 3 * * *', 'Flaky', '1970-01-01T03:00:00.000Z']])
  })

  it('a malformed expression fails the Layer', async () => {
    const queue = jobsLayer({ worker: false }).pipe(Layer.provideMerge(sqlite({ filename: ':memory:' })))
    const exit = await Effect.runPromiseExit(
      Effect.scoped(Layer.build(schedule('every night', new Flaky()).pipe(Layer.provide(queue)))),
    )
    expect(exit._tag === 'Failure' && Cause.pretty(exit.cause)).toContain('"every night" is not a cron expression')
  })
})
