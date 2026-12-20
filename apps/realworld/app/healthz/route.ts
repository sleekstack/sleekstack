import { health } from '@sleekstack/observability'
import { Controller, type Gen } from '@sleekstack/start'
import { Effect } from 'effect'
import { Db } from '../../modules/shared/services/db'

export default class extends Controller() {
  /** The health check for a load balancer: 200 while the database answers a query, else 503. */
  *GET(): Gen<Response, never, Db> {
    // Resolve Db inside the check so a missing service also gives a 503.
    return yield* health({ database: Effect.flatMap(Db, (sql) => sql`SELECT 1`) })
  }
}
