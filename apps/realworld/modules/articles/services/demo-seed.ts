import type { Seeder } from '@sleekstack/db'
import { Effect } from 'effect'
import { follow, ViewerLive } from '../../identity/services/identity'
import { userFactory } from '../../identity/services/factories'
import { articleFactory } from './factories'

/** The demo data, by id like the migrations: three writers with two articles each, and a few follows. */
export const demoSeeders = {
  '0001_demo': Effect.gen(function* () {
    const writers = yield* userFactory.createMany(3, (i) => ({
      username: ['ada', 'grace', 'linus'][i]!,
      email: `${['ada', 'grace', 'linus'][i]}@conduit.test`,
    }))
    for (const writer of writers) {
      const as = <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.provide(effect, ViewerLive(writer.token))
      yield* as(articleFactory.createMany(2, (i) => ({ tagList: ['demo', i === 0 ? 'effect' : 'typescript'] })))
      for (const other of writers) if (other !== writer) yield* as(follow(other.username))
    }
  }),
} satisfies Record<string, Seeder<unknown, any>>
