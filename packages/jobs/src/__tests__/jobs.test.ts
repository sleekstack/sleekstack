import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ManagedRuntime } from 'effect'
import { Db, postgres, sqlite } from '@sleekstack/db'
import { Cause, ConfigProvider, Cron, Deferred, Effect, Fiber, Layer, Logger, Schema } from 'effect'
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

const fileQueue = (filename: string, handler = handle(Flaky, () => Effect.void), worker = false) => {
  const queue = jobsLayer({ worker, pollInterval: '1 hour' }).pipe(Layer.provideMerge(sqlite({ filename })))
  return ManagedRuntime.make(
    Layer.merge(handler, schedule('0 3 * * *', new Flaky())).pipe(
      Layer.provideMerge(queue),
      Layer.provideMerge(TestClock.layer()),
      Layer.provide(quiet),
    ),
  )
}

const database = () => {
  const dir = mkdtempSync(join(tmpdir(), 'jobs-'))
  return { filename: join(dir, 'jobs.db'), remove: () => rmSync(dir, { recursive: true, force: true }) }
}

describe('jobs', () => {
  it('reopens the queue after the dispatching scope closes', async () => {
    const db = database()
    try {
      const web = fileQueue(db.filename)
      try {
        await web.runPromise(dispatch(new Flaky(), { delay: '1 second' }))
      } finally {
        await web.dispose()
      }
      const next = fileQueue(db.filename)
      try {
        expect(await next.runPromise(runPending)).toBe(0)
        await next.runPromise(TestClock.adjust('1 second'))
        expect(await next.runPromise(runPending)).toBe(1)
      } finally {
        await next.dispose()
      }
    } finally {
      db.remove()
    }
  })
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

  it('retains retries, unknown jobs and terminal failures across restarts', async () => {
    const db = database()
    const fails = handle(Flaky, () => Effect.fail('offline'), { attempts: 2 })
    try {
      const web = fileQueue(db.filename, fails)
      try {
        await web.runPromise(dispatch(new Flaky()))
        await web.runPromise(dispatch(new Greet({ name: 'ada', at: new Date(0) })))
        await web.runPromise(TestClock.adjust('1 hour'))
        expect(await web.runPromise(rows('sleek_jobs'))).toHaveLength(2)
      } finally {
        await web.dispose()
      }
      for (const [seconds, count] of [
        [0, 1],
        [9, 0],
        [10, 1],
        [60, 0],
      ] as const) {
        const next = fileQueue(db.filename, fails)
        try {
          await next.runPromise(TestClock.adjust(`${seconds} seconds`))
          expect(await next.runPromise(runPending)).toBe(count)
          if (seconds >= 10) {
            expect(await next.runPromise(rows('sleek_jobs'))).toEqual(['Greet'])
            expect(await next.runPromise(Effect.flatMap(Db, (sql) => sql`SELECT * FROM sleek_failed_jobs`))).toEqual([
              {
                id: expect.any(Number),
                tag: 'Flaky',
                payload: expect.stringContaining('Flaky'),
                error: expect.stringContaining('offline'),
                failed_at: 10000,
              },
            ])
          }
        } finally {
          await next.dispose()
        }
      }
    } finally {
      db.remove()
    }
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

  it.each([
    { settlement: 'success', fails: false, attempts: 3 },
    { settlement: 'retry', fails: true, attempts: 3 },
    { settlement: 'terminal failure', fails: true, attempts: 1 },
  ])('ignores stale $settlement after another claim', async ({ fails, attempts }) => {
    const firstStarted = Deferred.makeUnsafe<void>()
    const secondStarted = Deferred.makeUnsafe<void>()
    const finishFirst = Deferred.makeUnsafe<void>()
    const finishSecond = Deferred.makeUnsafe<void>()
    let calls = 0
    const handler = handle(
      Flaky,
      () =>
        Effect.suspend(() =>
          ++calls === 1
            ? Deferred.succeed(firstStarted, undefined).pipe(
                Effect.andThen(Deferred.await(finishFirst)),
                Effect.andThen(fails ? Effect.fail('stale failure') : Effect.void),
              )
            : Deferred.succeed(secondStarted, undefined).pipe(Effect.andThen(Deferred.await(finishSecond))),
        ),
      { attempts },
    )
    await run(
      handler,
      Effect.gen(function* () {
        const sql = yield* Db
        yield* dispatch(new Flaky())
        const first = yield* Effect.forkChild(runPending)
        yield* Deferred.await(firstStarted)
        yield* TestClock.adjust('5 minutes')
        const second = yield* Effect.forkChild(runPending)
        yield* Deferred.await(secondStarted)

        const state = sql`SELECT attempts, run_at, reserved_until FROM sleek_jobs`
        const current = yield* state
        expect(current).toMatchObject([{ attempts: 2 }])
        yield* Deferred.succeed(finishFirst, undefined)
        expect(yield* Fiber.join(first)).toBe(1)
        expect(yield* state).toEqual(current)
        expect(yield* rows('sleek_failed_jobs')).toEqual([])

        yield* Deferred.succeed(finishSecond, undefined)
        expect(yield* Fiber.join(second)).toBe(1)
        expect(yield* rows('sleek_jobs')).toEqual([])
        expect(calls).toBe(2)
      }),
    )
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

  it.each([{}, { SLEEK_JOBS_WORKER: true }])('polls and schedules automatically with Config %j', async (config) => {
    let count = 0
    const handlers = Layer.merge(
      handle(Flaky, () =>
        Effect.sync(() => {
          count++
        }),
      ),
      schedule('0 3 * * *', new Flaky()),
    )
    const app = handlers.pipe(
      Layer.provideMerge(jobsLayer({ pollInterval: '1 hour' })),
      Layer.provideMerge(sqlite({ filename: ':memory:' })),
    )
    await Effect.runPromise(
      Effect.gen(function* () {
        yield* dispatch(new Flaky())
        yield* TestClock.adjust('2 hours')
        expect(count).toBe(1)
        yield* TestClock.adjust('2 hours')
        expect(count).toBe(2)
        expect(yield* rows('sleek_jobs')).toEqual([])
      }).pipe(
        Effect.provide(app),
        Effect.provide(TestClock.layer()),
        Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromUnknown(config)),
      ),
    )
  })

  it('the worker runs due jobs by itself', async () => {
    const seen: string[] = []
    const queue = jobsLayer({ pollInterval: '10 millis' }).pipe(Layer.provideMerge(sqlite({ filename: ':memory:' })))
    const greet = handle(Greet, function* (job) {
      seen.push(job.name)
    })
    const layer = greet.pipe(Layer.provideMerge(queue))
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

const postgresUrl = process.env.SLEEK_JOBS_TEST_POSTGRES_URL

it.skipIf(!postgresUrl)('PostgreSQL skips a job locked by another connection', async () => {
  const locked = Deferred.makeUnsafe<void>()
  const unlock = Deferred.makeUnsafe<void>()
  const seen: string[] = []
  const queue = jobsLayer({ worker: false }).pipe(Layer.provideMerge(postgres({ url: postgresUrl! })))
  const layer = handle(Greet, (job) => Effect.sync(() => void seen.push(job.name))).pipe(Layer.provideMerge(queue))
  await Effect.runPromise(
    Effect.gen(function* () {
      const sql = yield* Db
      yield* dispatch(new Greet({ name: 'first', at: new Date(0) }))
      yield* dispatch(new Greet({ name: 'second', at: new Date(0) }))
      const lock = yield* Effect.forkChild(
        sql.withTransaction(
          Effect.gen(function* () {
            yield* sql`SELECT id FROM sleek_jobs WHERE tag = ${Greet.identifier} ORDER BY id LIMIT 1 FOR UPDATE`
            yield* Deferred.succeed(locked, undefined)
            yield* Deferred.await(unlock)
          }),
        ),
      )
      yield* Deferred.await(locked)
      expect(yield* runPending).toBe(1)
      expect(seen).toEqual(['second'])
      yield* Deferred.succeed(unlock, undefined)
      yield* Fiber.join(lock)
      expect(yield* runPending).toBe(1)
      expect(seen).toEqual(['second', 'first'])
    }).pipe(Effect.timeout('3 seconds'), Effect.provide(layer)),
  )
})

describe('schedule', () => {
  it('retains the tick after settlement when another connection reaches it late', async () => {
    const db = database()
    const first = fileQueue(db.filename, undefined, true)
    const late = fileQueue(db.filename, undefined, true)
    try {
      await first.context()
      await late.context()
      await first.runPromise(TestClock.adjust('4 hours'))
      expect(await first.runPromise(rows('sleek_jobs'))).toEqual([])
      await late.runPromise(TestClock.adjust('4 hours'))
      expect(await late.runPromise(Effect.flatMap(Db, (sql) => sql`SELECT tick FROM sleek_schedule_ticks`))).toEqual([
        { tick: 10800000 },
      ])
      expect(await late.runPromise(rows('sleek_jobs'))).toEqual([])
    } finally {
      await Promise.all([first.dispose(), late.dispose()])
      db.remove()
    }
  })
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

  it('rolls back the tick claim when inserting the job fails', async () => {
    const queue = jobsLayer({ pollInterval: '1 hour' }).pipe(Layer.provideMerge(sqlite({ filename: ':memory:' })))
    const nightly = schedule('0 3 * * *', new Flaky()).pipe(Layer.provideMerge(queue))
    await Effect.runPromise(
      Effect.gen(function* () {
        const sql = yield* Db
        const ticks = sql`SELECT name FROM sleek_schedule_ticks`
        yield* TestClock.adjust('3 hours')
        expect(yield* ticks).toHaveLength(1)
        yield* sql`CREATE TRIGGER reject_job BEFORE INSERT ON sleek_jobs
          BEGIN SELECT RAISE(ABORT, 'queue insert failed'); END`
        yield* TestClock.adjust('24 hours')
        expect(yield* ticks).toHaveLength(1)
        expect(yield* rows('sleek_jobs')).toEqual(['Flaky'])
        yield* sql`DROP TRIGGER reject_job`
        yield* TestClock.adjust('24 hours')
        expect(yield* ticks).toHaveLength(2)
        expect(yield* rows('sleek_jobs')).toEqual(['Flaky', 'Flaky'])
      }).pipe(Effect.provide(nightly), Effect.provide(Layer.merge(TestClock.layer(), quiet)), Effect.orDie),
    )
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
