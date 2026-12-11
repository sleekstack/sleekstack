import { Effect, Layer } from 'effect'
import { conduitConfig } from './config'
import { DbLive } from './db'

/** SQLite at the configured file, read when the Layer is built: a test sets `CONDUIT_DB` before it runs the app. */
export default Layer.unwrapEffect(Effect.map(Effect.orDie(conduitConfig.database), DbLive))
