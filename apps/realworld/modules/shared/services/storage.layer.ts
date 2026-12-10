import { diskStorage } from '@sleekstack/storage'
import { Effect, Layer } from 'effect'
import { conduitConfig } from './config'

/** The uploaded files, on disk at `CONDUIT_UPLOADS`, served at `/uploads/` (`app/uploads/[...key]/route.ts`). */
export default Layer.unwrapEffect(
  Effect.map(Effect.orDie(conduitConfig.uploads), (root) => diskStorage({ root, publicPath: '/uploads' })),
)
