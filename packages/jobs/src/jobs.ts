import { Db, idColumn, isPostgres } from '@sleekstack/db'
import {
  Cause,
  Clock,
  Config,
  Context,
  Cron,
  Duration,
  Effect,
  Layer,
  Option,
  Result,
  Schema,
  type Scope,
} from 'effect'

/** A job: an instance of a `Schema.TaggedClass`, its fields the job's input. */
export interface Job {
  readonly _tag: string
}

/**
 * A job's class: a `Schema.TaggedClass`, such as `class PruneTags extends Schema.TaggedClass<...>()(...)`. Its
 * `identifier` is its tag, so give it no other identifier.
 */
export interface JobClass<A extends Job> extends Schema.Codec<A, any> {
  readonly identifier: string
}

/** The options of `dispatch`. */
export interface DispatchOptions {
  /** How long to wait before the job may run. Default none. */
  readonly delay?: Duration.Input
  /** Queue it only when no job with the same tag and input is waiting yet. Default false. */
  readonly unique?: boolean
}

/** The options of `handle`. */
export interface HandleOptions {
  /** How many times the job runs before it is failed. Default 3. */
  readonly attempts?: number
  /** The wait before the first retry, doubled for each one after. Default 10 seconds. */
  readonly backoff?: Duration.Input
}

interface Handler {
  readonly decode: (payload: string) => Effect.Effect<Job, unknown>
  readonly run: (job: Job) => Effect.Effect<void, unknown>
  readonly attempts: number
  readonly backoff: Duration.Duration
}

/** The queue. */
export interface JobQueue {
  /** Queues `job`; it runs on a worker once due. */
  readonly dispatch: (job: Job, options?: DispatchOptions) => Effect.Effect<void>
  /** Handles the jobs of `tag` until the scope closes. */
  readonly register: (tag: string, handler: Handler) => Effect.Effect<void, never, Scope.Scope>
  /** Runs every due job now, one at a time; the count run. For tests and the CLI. */
  readonly runPending: Effect.Effect<number>
  /**
   * Queues `job` at every tick of `cron` until the scope closes, when this process runs a worker. Of the workers
   * sharing the database, one queues each tick: the first to claim it under `name`.
   */
  readonly schedule: (name: string, cron: Cron.Cron, job: Job) => Effect.Effect<void, never, Scope.Scope>
  /** The schedules registered, whether or not this process runs a worker: for `sleekstack schedule:list`. */
  readonly schedules: Effect.Effect<ReadonlyArray<ScheduledJob>>
}

/** A registered schedule: its name (`<tag>@<expression>`), its cron, and the job it queues. */
export interface ScheduledJob {
  readonly name: string
  readonly cron: Cron.Cron
  readonly job: Job
}

/** The app's queue: provided by `jobsLayer`. */
export class Jobs extends Context.Service<Jobs, JobQueue>()('@sleekstack/jobs/Jobs') {}

const tables = (id: string) => [
  `CREATE TABLE IF NOT EXISTS sleek_jobs (
    id ${id},
    tag TEXT NOT NULL,
    payload TEXT NOT NULL,
    unique_key TEXT UNIQUE,
    attempts INTEGER NOT NULL DEFAULT 0,
    run_at BIGINT NOT NULL,
    reserved_until BIGINT
  )`,
  `CREATE TABLE IF NOT EXISTS sleek_failed_jobs (
    id ${id},
    tag TEXT NOT NULL,
    payload TEXT NOT NULL,
    error TEXT NOT NULL,
    failed_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sleek_schedule_ticks (name TEXT NOT NULL, tick BIGINT NOT NULL, PRIMARY KEY (name, tick))`,
]

interface Row {
  readonly id: number
  readonly tag: string
  readonly payload: string
  readonly attempts: number
}

/** The options of `jobsLayer`. */
export interface JobsOptions {
  /** Whether this process runs a worker. Default `SLEEK_JOBS_WORKER`, else true. */
  readonly worker?: boolean
  /** How often an idle worker looks for due jobs. Default 1 second. */
  readonly pollInterval?: Duration.Input
  /** How long a job may run before another worker may take it again (its worker is presumed dead). Default 5 minutes. */
  readonly timeout?: Duration.Input
}

/**
 * `Jobs` over the app's database (tables `sleek_jobs` and `sleek_failed_jobs`, created when missing). A worker runs in
 * the Layer's scope: it takes one due job at a time, deletes it when its handler succeeds, retries it with backoff when
 * it fails, and moves it to `sleek_failed_jobs` after its last attempt. A job with no handler waits.
 */
export const jobsLayer = (options: JobsOptions = {}): Layer.Layer<Jobs, never, Db> =>
  Layer.effect(
    Jobs,
    Effect.gen(function* () {
      const sql = yield* Db
      yield* Effect.orDie(Effect.forEach(tables(idColumn(sql)), (table) => sql.unsafe(table), { discard: true }))
      const handlers = new Map<string, Handler>()
      const timeout = Duration.toMillis(options.timeout ?? Duration.minutes(5))

      // PostgreSQL locks candidates before updating them. SQLite serializes writes.
      const claimLock = sql.literal(isPostgres(sql) ? 'FOR UPDATE SKIP LOCKED' : '')
      const claim = Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis
        const tags = [...handlers.keys()]
        if (!tags.length) return Option.none<Row>()
        const [row] = yield* sql<Row>`
          UPDATE sleek_jobs SET attempts = attempts + 1, reserved_until = ${now + timeout}
          WHERE id = (
            SELECT id FROM sleek_jobs
            WHERE run_at <= ${now} AND (reserved_until IS NULL OR reserved_until <= ${now}) AND ${sql.in('tag', tags)}
            ORDER BY run_at, id LIMIT 1 ${claimLock}
          )
          RETURNING id, tag, payload, attempts`
        return Option.fromNullishOr(row)
      })

      const settle = (row: Row, handler: Handler, cause: Cause.Cause<unknown> | undefined) =>
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis
          const currentClaim = sql`id = ${row.id} AND attempts = ${row.attempts} AND reserved_until IS NOT NULL`
          if (!cause) {
            yield* sql`DELETE FROM sleek_jobs WHERE ${currentClaim}`
            return
          }
          yield* Effect.logWarning(`job ${row.tag} #${row.id} failed (attempt ${row.attempts})`, cause)
          if (row.attempts < handler.attempts) {
            const wait = Duration.toMillis(handler.backoff) * 2 ** (row.attempts - 1)
            yield* sql`UPDATE sleek_jobs SET run_at = ${now + wait}, reserved_until = NULL WHERE ${currentClaim}`
            return
          }
          yield* sql.withTransaction(
            Effect.gen(function* () {
              const [deleted] = yield* sql`DELETE FROM sleek_jobs WHERE ${currentClaim} RETURNING id`
              if (!deleted) return
              yield* sql`INSERT INTO sleek_failed_jobs ${sql.insert({
                tag: row.tag,
                payload: row.payload,
                error: Cause.pretty(cause),
                failed_at: now,
              })}`
            }),
          )
        })

      /** Runs the next due job: whether there was one. */
      const runNext = Effect.gen(function* () {
        const row = yield* claim
        if (Option.isNone(row)) return false
        const handler = handlers.get(row.value.tag)!
        const exit = yield* Effect.exit(Effect.flatMap(handler.decode(row.value.payload), handler.run))
        yield* settle(row.value, handler, exit._tag === 'Failure' ? exit.cause : undefined)
        return true
      }).pipe(Effect.orDie)

      const runPending = Effect.gen(function* () {
        let ran = 0
        while (yield* runNext) ran++
        return ran
      })

      // Web-only processes still need dispatch and handler registration, but neither background loop.
      const worker =
        options.worker ?? (yield* Config.Boolean('SLEEK_JOBS_WORKER').pipe(Config.withDefault(true), Effect.orDie))
      const scheduled: ScheduledJob[] = []
      if (worker) {
        const poll = Duration.fromInputUnsafe(options.pollInterval ?? Duration.seconds(1))
        yield* Effect.forkScoped(
          Effect.forever(
            Effect.flatMap(runPending, (ran) => (ran ? Effect.void : Effect.sleep(poll))).pipe(
              Effect.catchCause((cause) =>
                Effect.andThen(Effect.logError('the job worker failed', cause), Effect.sleep(poll)),
              ),
            ),
          ),
        )
      }

      const dispatchJob = (job: Job, { delay, unique = false }: DispatchOptions = {}) =>
        Effect.gen(function* () {
          const schema = Schema.fromJsonString(job.constructor as unknown as Schema.Codec<Job, any>)
          const payload = yield* Schema.encodeEffect(schema)(job)
          const runAt = (yield* Clock.currentTimeMillis) + (delay ? Duration.toMillis(delay) : 0)
          const row = { tag: job._tag, payload, run_at: runAt, unique_key: unique ? `${job._tag}:${payload}` : null }
          yield* sql`INSERT INTO sleek_jobs ${sql.insert(row)} ON CONFLICT (unique_key) DO NOTHING`
        })

      const tick = (name: string, cron: Cron.Cron, job: Job) =>
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis
          const next = Cron.next(cron, new Date(now)).getTime()
          yield* Effect.sleep(Duration.millis(next - now))
          yield* sql.withTransaction(
            Effect.gen(function* () {
              // Keep old claims so a delayed worker cannot queue the same tick again.
              const [claimed] = yield* sql`
                INSERT INTO sleek_schedule_ticks (name, tick) VALUES (${name}, ${next})
                ON CONFLICT (name, tick) DO NOTHING RETURNING tick`
              if (claimed) yield* dispatchJob(job)
            }),
          )
        })

      const queue: JobQueue = {
        dispatch: (job, options) => dispatchJob(job, options).pipe(Effect.orDie),
        register: (tag, handler) =>
          Effect.acquireRelease(
            Effect.sync(() => handlers.set(tag, handler)),
            () => Effect.sync(() => handlers.delete(tag)),
          ),
        runPending,
        schedules: Effect.sync(() => [...scheduled]),
        schedule: (name, cron, job) =>
          Effect.andThen(
            Effect.acquireRelease(
              Effect.sync(() => scheduled.push({ name, cron, job })),
              () =>
                Effect.sync(() =>
                  scheduled.splice(
                    scheduled.findIndex((s) => s.name === name),
                    1,
                  ),
                ),
            ),
            worker
              ? Effect.asVoid(
                  Effect.forkScoped(
                    Effect.forever(
                      Effect.catchCause(tick(name, cron, job), (cause) =>
                        Effect.logError(`the schedule ${name} failed`, cause),
                      ),
                    ),
                  ),
                )
              : Effect.void,
          ),
      }
      return queue
    }),
  )

/** Queues `job` on the app's `Jobs`. */
export const dispatch = (job: Job, options?: DispatchOptions): Effect.Effect<void, never, Jobs> =>
  Effect.flatMap(Jobs, (jobs) => jobs.dispatch(job, options))

/**
 * The jobs of `job`'s class waiting in the queue (due or not), oldest first: for a test that checks what was
 * dispatched without running it.
 */
export const queued = <A extends Job>(job: JobClass<A>): Effect.Effect<ReadonlyArray<A>, never, Db> =>
  Effect.flatMap(Db, (sql) =>
    sql<{ payload: string }>`SELECT payload FROM sleek_jobs WHERE tag = ${job.identifier} ORDER BY id`.pipe(
      Effect.flatMap(Effect.forEach((row) => Schema.decodeUnknownEffect(Schema.fromJsonString(job))(row.payload))),
      Effect.orDie,
    ),
  )

/** Runs every due job now on the app's `Jobs`: the count run. */
export const runPending: Effect.Effect<number, never, Jobs> = Effect.flatMap(Jobs, (jobs) => jobs.runPending)

/** The services an Effect, or a `function*`'s generator of Effects, requires. */
type ServicesOf<T> =
  T extends Effect.Effect<any, any, infer R>
    ? R
    : T extends Generator<infer Y, any, any>
      ? Y extends Effect.Effect<any, any, infer R>
        ? R
        : never
      : never

/**
 * `f()` as an Effect, called on every run so a retry gets a fresh generator: a generator runs as `Effect.gen` runs it.
 * An Effect is itself iterable, so it is asked first.
 */
const effectOf = (f: () => Effect.Effect<void, unknown, any> | Effect.fn.Return<void, unknown, any>) =>
  Effect.suspend(() => {
    const r = f()
    return Effect.isEffect(r) ? r : Effect.gen(() => r as Effect.fn.Return<void, unknown, any>)
  })

/**
 * A job handler as a Layer, for a Layer File's default export: `handler` (returning an Effect, or a `function*`) runs
 * each queued `job`, with the services the Layer was built with. A failure retries it, `attempts` times in all,
 * waiting `backoff` doubled each time.
 */
export const handle = <
  A extends Job,
  F extends (job: A) => Effect.Effect<void, unknown, any> | Effect.fn.Return<void, unknown, any>,
>(
  job: JobClass<A>,
  handler: F,
  options: HandleOptions = {},
): Layer.Layer<never, never, Jobs | ServicesOf<ReturnType<F>>> =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const jobs = yield* Jobs
      const context = yield* Effect.context<any>()
      yield* jobs.register(job.identifier, {
        decode: Schema.decodeUnknownEffect(Schema.fromJsonString(job)),
        run: (j) =>
          Effect.provide(
            effectOf(() => handler(j as A)),
            context,
          ),
        attempts: options.attempts ?? 3,
        backoff: Duration.fromInputUnsafe(options.backoff ?? Duration.seconds(10)),
      })
    }),
  )

/** The options of `schedule`. */
export interface ScheduleOptions {
  /** The time zone the expression is read in. Default `UTC`. */
  readonly tz?: string
}

/**
 * A schedule as a Layer, for a Layer File's default export: queues `job` at every tick of the cron `expression`
 * (`'0 3 * * *'` is 03:00 every day). Every worker runs the schedule, and one of them queues each tick. A malformed
 * expression fails the Layer.
 */
export const schedule = (
  expression: string,
  job: Job,
  options: ScheduleOptions = {},
): Layer.Layer<never, never, Jobs> =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const cron = Cron.parse(expression, options.tz ?? 'UTC')
      if (Result.isFailure(cron))
        return yield* Effect.die(new Error(`schedule: "${expression}" is not a cron expression`))
      yield* (yield* Jobs).schedule(`${job._tag}@${expression}`, cron.success, job)
    }),
  )
