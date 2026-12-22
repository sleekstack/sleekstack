import { testRunner } from '@sleekstack/testing'
import { Effect } from 'effect'
import { Db } from '../modules/shared/services/db'
import { testAppOn } from './support'

// The existing Postgres suite drops all tables. Use a different disposable database for these files.
export const articleDatabases = [
  ['SQLite', ':memory:'],
  ['Postgres', process.env.CONDUIT_ARTICLE_TEST_POSTGRES_URL],
] as const

export const runArticles = (url: string) => {
  const run = testRunner(testAppOn(url))
  return (scenario: Effect.Effect<void, unknown, Effect.Services<Parameters<typeof run>[0]>>) =>
    run(
      Effect.gen(function* () {
        const db = yield* Db
        const rollback = Symbol()
        yield* db
          .withTransaction(scenario.pipe(Effect.andThen(Effect.fail(rollback))))
          .pipe(Effect.catch((error) => (error === rollback ? Effect.void : Effect.fail(error))))
      }),
    )
}
