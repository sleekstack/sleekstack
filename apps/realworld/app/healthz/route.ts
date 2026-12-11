import { health } from '@sleekstack/observability'
import { Effect } from 'effect'
import { Db } from '../../modules/shared/services/db'

/** The health check for a load balancer: 200 while the database answers a query, else 503. */
export const GET = () => health({ database: Effect.flatMap(Db, (sql) => sql`SELECT 1`) })
