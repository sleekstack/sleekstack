import { memoryRealtime } from '@sleekstack/realtime'
import { Effect, Layer, Option } from 'effect'
import { conduitConfig } from './config'

export default Layer.unwrap(
  Effect.gen(function* () {
    const url = yield* conduitConfig.realtime
    if (Option.isNone(url)) return memoryRealtime
    const { postgresRealtime } = yield* Effect.promise(() => import('@sleekstack/realtime/postgres'))
    return postgresRealtime({ url: url.value })
  }),
)
