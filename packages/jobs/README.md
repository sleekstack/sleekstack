# @sleekstack/jobs

A durable job queue in the app's database, with a worker. A guide is at [`/docs/jobs`](../../apps/docs/content/docs/jobs.mdx); `apps/realworld/modules/articles/services/prune-tags.layer.ts` is the example.

| Export                                    | What it does                                                                                          |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `jobsLayer({ worker, pollInterval, timeout })` | `Jobs` in the database (`sleek_jobs`, `sleek_failed_jobs`), with a worker in this process          |
| `Jobs`, `JobQueue`                        | The queue's Tag: `dispatch`, `register` and `runPending`                                               |
| `dispatch(job, { delay, unique })`        | Queues a job; `unique` skips it when the same job is waiting                                           |
| `handle(Job, handler, { attempts, backoff })` | A handler as a Layer, for a Layer File; retried with doubling backoff, then failed                 |
| `schedule(expression, job, { tz })`      | Queues the job at every cron tick, once across workers; a Layer File                                    |
| `runPending`                              | Runs every due job now: the count run                                                                  |
| `queued(Job)`                         | The jobs of a class waiting in the queue, decoded: what a test checks was dispatched |
| `ScheduledJob`                        | A registered schedule, from `Jobs.schedules`: `sleekstack schedule:list` |
| `Job`, `JobClass`, `DispatchOptions`, `HandleOptions`, `JobsOptions` | A job, its class (a `Schema.TaggedClass`) and the options                   |
