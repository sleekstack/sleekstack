import { Service } from '@sleekstack/start'
import { readMultipart, Storage, type StorageService, type Upload } from '@sleekstack/storage'
import sharp from 'sharp'
import { Effect, Option } from 'effect'
import { coverKey } from '..'
import { ValidationError } from '../../../errors'
import { AVATAR } from '../../identity/services/avatar'
import { requireViewer } from '../../identity/services/identity'
import { CoverRepository } from './cover-repository'

/** The editor's multipart cover: the RPC File's `replaceCover` reads it before the method runs. */
export const readCover = (request: Request) =>
  Effect.andThen(
    requireViewer,
    readMultipart(request, {
      ...AVATAR,
      field: 'cover',
      required: true,
      fields: ['target', 'articleId', 'revision'],
    }),
  )

const measure = (storage: StorageService, key: string, prepare: boolean) =>
  Effect.gen(function* () {
    const file = yield* storage.get(key)
    if (Option.isNone(file)) return yield* Effect.fail('missing')
    return yield* Effect.tryPromise(async () => {
      const image = sharp(file.value.data, { limitInputPixels: 40_000_000 })
      const { width, height } = (await image.metadata()).autoOrient
      if (
        !Number.isSafeInteger(width) ||
        !Number.isSafeInteger(height) ||
        width <= 0 ||
        height <= 0 ||
        width * height > 40_000_000
      )
        throw new Error('Invalid dimensions')
      if (prepare) {
        // A browser that selects AVIF will not retry WebP after a failed download.
        const sample = image.rotate().resize({ width: 800, withoutEnlargement: true })
        await sample.clone().avif().toBuffer()
        await sample.webp({ quality: 75 }).toBuffer()
      }
      return { width, height }
    })
  }).pipe(Effect.mapError(() => new ValidationError({ errors: { cover: ['could not be processed'] } })))

/** Who may fetch a cover: anyone while an article publishes it, or the author of the draft that stages it. */
export type CoverAccess = 'published' | { readonly author: number | undefined }

interface Sizable {
  readonly coverKey: string | null
  readonly coverWidth: number | null
  readonly coverHeight: number | null
}

/**
 * The Article cover's life: staged by a Saved draft, published with an article, retired when nothing names it, then
 * deleted from Storage by `sweep`. A key is never reused, and never deleted while an article or a draft names it.
 * Each method uses the `Storage` of its caller; `Covers.Default` is the Layer.
 */
export class Covers extends Service<Covers>()('realworld/server/Covers', { covers: CoverRepository }) {
  /** The cover columns of an article that publishes `key`: measured, and both encoders checked, or `ValidationError`. */
  publish(key: string | null) {
    const size = key ? Effect.flatMap(Storage, (storage) => measure(storage, key, true)) : Effect.succeed(null)
    return Effect.map(size, (size) => ({
      coverKey: key,
      coverWidth: size?.width ?? null,
      coverHeight: size?.height ?? null,
    }))
  }

  /** `row` with its cover's size, measured when a cover was stored without one; an unreadable cover has none. */
  sized<R extends Sizable>(row: R) {
    if (!row.coverKey || (row.coverWidth && row.coverHeight)) return Effect.succeed(row)
    return Effect.flatMap(Storage, (storage) => measure(storage, row.coverKey!, false)).pipe(
      Effect.orElseSucceed(() => null),
      Effect.map((size) => ({ ...row, coverWidth: size?.width ?? null, coverHeight: size?.height ?? null })),
    )
  }

  /** No article or draft will name `key` once the caller's transaction commits; `null` is no cover. */
  retire(key: string | null) {
    return key ? this.covers.retire(key) : Effect.void
  }

  /** Retires the cover of article `articleId` (`null` is none) and its drafts' covers, before it is deleted. */
  retireArticle(coverKey: string | null, articleId: number) {
    const covers = this.covers
    return Effect.gen(function* () {
      const keys = new Set(yield* covers.draftCovers(articleId))
      if (coverKey) keys.add(coverKey)
      yield* covers.createMany(
        [...keys].map((key) => ({ coverKey: key })),
        { onConflict: 'ignore' },
      )
    })
  }

  /** Deletes the retired files nothing names. A failed deletion stays retired for the next sweep. */
  get sweep() {
    const covers = this.covers
    return Effect.gen(function* () {
      const storage = yield* Storage
      for (const key of yield* covers.unused()) {
        yield* Effect.suspend(() => storage.delete(key)).pipe(
          Effect.andThen(covers.forget(key)),
          Effect.catchCause(() => Effect.logWarning('Cover deletion deferred')),
        )
      }
    }).pipe(Effect.catchCause(() => Effect.logWarning('Cover cleanup deferred')))
  }

  /**
   * Stores `file` under a new key and runs `write` with it (`null` without a file). When `write` fails or is
   * interrupted the key is retired, or deleted if retiring fails. A sweep follows either way.
   */
  staged<A, E, R>(file: Upload | undefined, write: (key: string | null) => Effect.Effect<A, E, R>) {
    const covers = this
    return Effect.gen(function* () {
      const storage = yield* Storage
      const key = file ? coverKey(`${crypto.randomUUID()}.${file.extension}`) : null
      const compensate = (key: string) =>
        covers
          .retire(key)
          .pipe(
            Effect.catchCause(() =>
              storage.delete(key).pipe(Effect.catchCause(() => Effect.logError('Cover rollback failed'))),
            ),
          )
      return yield* Effect.uninterruptibleMask((restore) =>
        Effect.gen(function* () {
          if (file && key)
            yield* restore(storage.put(key, file.data)).pipe(
              Effect.catchCause(() => Effect.fail(new ValidationError({ errors: { cover: ['could not be stored'] } }))),
            )
          return yield* write(key)
        }).pipe(
          Effect.onError(() => (key ? compensate(key) : Effect.void)),
          Effect.ensuring(covers.sweep),
        ),
      )
    })
  }

  /** `GET` of cover `id`: the file while `access` holds, else 404. Neither answer may be cached. */
  *serve(request: Request, id: string, access: CoverAccess) {
    const storage = yield* Storage
    const key = coverKey(id)
    const allowed =
      access === 'published'
        ? () => this.covers.isPublished(key).pipe(Effect.orDie)
        : () =>
            (access.author === undefined ? Effect.succeed(false) : this.covers.isPrivate(access.author, key)).pipe(
              Effect.orDie,
            )
    const cacheControl = access === 'published' ? 'no-store' : 'private, no-store'
    const missing = () => new Response(null, { status: 404, headers: { 'cache-control': cacheControl } })
    if (!(yield* allowed())) return missing()
    const response = yield* storage.serve(request, key)
    // Publication can change while Storage waits for the encoder.
    if (access === 'published' && !(yield* allowed())) return missing()
    response.headers.set('cache-control', cacheControl)
    return response
  }
}
