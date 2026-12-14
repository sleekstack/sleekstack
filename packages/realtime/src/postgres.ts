import { PgClient } from '@effect/sql-pg'
import { Config, ConfigProvider, Context, Effect, Layer, Redacted } from 'effect'
import { ConnectionError, SqlError } from 'effect/sql/SqlError'
import { makeBroker } from './broker.js'
import { Realtime } from './realtime.js'

/** A session-capable Postgres pool shared by the process's Realtime followers. */
export const postgresRealtime = ({
  url,
}: {
  url: Redacted.Redacted<string>
}): Layer.Layer<Realtime, Config.ConfigError | SqlError> =>
  Layer.effect(
    Realtime,
    Effect.gen(function* () {
      const parsed = URL.parse(Redacted.value(url))
      if (!parsed?.hostname || !['postgres:', 'postgresql:'].includes(parsed.protocol)) {
        return yield* Effect.fail(
          new Config.ConfigError(new ConfigProvider.SourceError({ message: 'Invalid realtime Postgres URL' })),
        )
      }
      const pg = yield* Effect.gen(function* () {
        const client = Context.get(yield* Layer.build(PgClient.layer({ url })), PgClient.PgClient)
        // Probe the lazy pool at startup without reserving a listener in a publisher-only Worker.
        yield* client`SELECT 1`
        return client
      }).pipe(
        Effect.mapError(
          () => new SqlError({ reason: new ConnectionError({ cause: 'Realtime Postgres startup failed' }) }),
        ),
      )
      return yield* makeBroker(pg)
    }),
  )
