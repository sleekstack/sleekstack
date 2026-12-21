import { diskStorage } from '@sleekstack/storage'
import { Effect, Layer, Option } from 'effect'
import { conduitConfig } from './config'

/**
 * The uploaded files, served at `/uploads/` (`app/uploads/[...key]/route.ts`): on disk at `CONDUIT_UPLOADS`, or in
 * the S3 bucket `CONDUIT_S3_BUCKET` names. Only the S3 branch loads the SDK.
 */
export default Layer.unwrap(
  Effect.gen(function* () {
    const s3 = yield* Effect.orDie(conduitConfig.s3)
    if (Option.isNone(s3.bucket))
      return diskStorage({ root: yield* Effect.orDie(conduitConfig.uploads), publicPath: '/uploads' })
    const { s3Storage } = yield* Effect.promise(() => import('@sleekstack/storage/s3'))
    return s3Storage({ bucket: s3.bucket.value, publicPath: '/uploads', client: { forcePathStyle: s3.pathStyle } })
  }),
)
