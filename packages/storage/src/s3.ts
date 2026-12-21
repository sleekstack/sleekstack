import {
  DeleteObjectsCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3'
import { Effect, Layer } from 'effect'
import { makeStorage, Storage, type StorageOptions } from './storage.js'

/** The options of `s3Storage`. */
export interface S3StorageOptions extends StorageOptions {
  /** The bucket the files are kept in: private, made beforehand. Keys are stored as they are. */
  readonly bucket: string
  /**
   * The SDK client's settings, such as `region`, `endpoint` and `forcePathStyle` for an S3-compatible service.
   * Unset ones come from the SDK's own environment: `AWS_REGION`, `AWS_ENDPOINT_URL_S3` and the credentials chain.
   */
  readonly client?: S3ClientConfig
}

/** `Storage` in an S3 bucket: the same keys, sizes, signed URLs and `serve` as `diskStorage`. */
export const s3Storage = (options: S3StorageOptions): Layer.Layer<Storage> =>
  Layer.effect(
    Storage,
    Effect.map(
      Effect.acquireRelease(
        Effect.sync(() => new S3Client({ requestChecksumCalculation: 'WHEN_REQUIRED', ...options.client })),
        (client) => Effect.sync(() => client.destroy()),
      ),
      (client) => {
        const Bucket = options.bucket
        return makeStorage(options, {
          read: (segments) =>
            client.send(new GetObjectCommand({ Bucket, Key: segments.join('/') })).then(
              (object) => object.Body!.transformToByteArray(),
              (error: { name?: string }) => {
                // Only a confirmed absence is a missing file: a denied or failed read stays a failure.
                if (error.name === 'NoSuchKey') return undefined
                throw error
              },
            ),
          write: (segments, data) =>
            client.send(new PutObjectCommand({ Bucket, Key: segments.join('/'), Body: data })).then(() => undefined),
          remove: async (files) => {
            // One request deletes up to 1000 keys; a key that is not there counts as deleted.
            const { Errors } = await client.send(
              new DeleteObjectsCommand({
                Bucket,
                Delete: { Objects: files.map((f) => ({ Key: f.join('/') })), Quiet: true },
              }),
            )
            if (Errors?.length) throw new Error(`S3 could not delete ${Errors.map((e) => e.Key).join(', ')}`)
          },
        })
      },
    ),
  )
