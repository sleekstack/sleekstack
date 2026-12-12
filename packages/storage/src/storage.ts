import { createHmac, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { Clock, Context, Data, Duration, Effect, Layer, Option, Redacted, Semaphore } from 'effect'
import sharp from 'sharp'

/** A stored file's key: `/`-separated segments of letters, digits, `.`, `_` and `-`, such as `avatars/1f3a.png`. */
export type Key = string

/** A file in storage. */
export interface StoredFile {
  readonly key: Key
  readonly data: Uint8Array
  readonly contentType: string
}

/** A key with an empty, `.`/`..` or unsafe segment: it never reaches the disk. */
export class InvalidKey extends Data.TaggedError('InvalidKey')<{ readonly key: string }> {}

/** The app's files. */
export interface StorageService {
  /** Stores `data` at `key`, replacing what was there. */
  readonly put: (key: Key, data: Uint8Array) => Effect.Effect<void, InvalidKey>
  /** The file at `key`. */
  readonly get: (key: Key) => Effect.Effect<Option.Option<StoredFile>, InvalidKey>
  /** Removes the file at `key`; a missing one is no error. */
  readonly delete: (key: Key) => Effect.Effect<void, InvalidKey>
  /** Where the file at `key` is served: `<publicPath>/<key>`. */
  readonly url: (key: Key) => string
  /** A URL to the file at `key` that works for `ttl` only, for a private storage. */
  readonly signedUrl: (key: Key, ttl: Duration.Input) => Effect.Effect<string>
  /**
   * The answer to a `GET` of the file at `key`: the file, else 404. A private storage answers 404 unless `request`
   * carries a valid signature from `signedUrl`. Files are sandboxed (no script runs from one) and cached. A PNG, JPEG,
   * WebP or GIF requested with `?w=<width>` is served as a WebP at most that wide, its width rounded up to one of
   * `imageWidths`; each size is made once and kept beside the file.
   */
  readonly serve: (request: Request, key: Key) => Effect.Effect<Response>
}

/** The app's storage: provided by `diskStorage`. */
export class Storage extends Context.Service<Storage, StorageService>()('@sleekstack/storage/Storage') {}

const SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/

/** The widths `serve` resizes an image to: a requested `?w=` is rounded up to the next one, so few sizes are kept. */
export const imageWidths = [16, 32, 48, 64, 96, 128, 256, 384, 640, 750, 828, 1080, 1200, 1920] as const

// Where a resized image is kept: a key no `put` may take.
const SIZED = '_sized'
const sizedKey = (key: Key, width: number) => `${SIZED}/${width}/${key}.webp`
const RESIZABLE = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
// A larger source is refused by `sharp` (a decompression bomb), and the original is served instead.
const MAX_PIXELS = 40_000_000

/** `data` as a WebP at most `width` wide, else `undefined` when it does not decode. */
const resize = (data: Uint8Array, width: number) =>
  sharp(data, { limitInputPixels: MAX_PIXELS })
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 75 })
    .toBuffer()
    .then((b) => new Uint8Array(b))
    .catch(() => undefined)

/** `key`'s segments, when every one is safe. */
const segmentsOf = (key: string): Effect.Effect<ReadonlyArray<string>, InvalidKey> => {
  const segments = key.split('/')
  return segments.every((s) => SEGMENT.test(s) && s !== '.' && s !== '..')
    ? Effect.succeed(segments)
    : Effect.fail(new InvalidKey({ key }))
}

const TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  txt: 'text/plain; charset=utf-8',
  json: 'application/json',
}

/** The content type of `key`, from its extension. */
export const contentTypeOf = (key: Key) =>
  TYPES[key.slice(key.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream'

/** The options of a `Storage`. */
export interface StorageOptions {
  /** The path the app serves the files at (a `[...key]` Controller), such as `/uploads`. */
  readonly publicPath: string
  /** Whether a file is served only with a signed URL. Default false. */
  readonly private?: boolean
  /** The key that signs URLs: required by `signedUrl` and a private storage. */
  readonly secret?: Redacted.Redacted<string>
}

/** The options of `diskStorage`. */
export interface DiskStorageOptions extends StorageOptions {
  /** The folder the files are kept in, created when missing. */
  readonly root: string
}

const signature = (secret: Redacted.Redacted<string>, key: Key, expires: number) =>
  createHmac('sha256', Redacted.value(secret)).update(`${key}:${expires}`).digest('base64url')

/** Where a driver keeps the bytes, by a key's checked segments. */
interface Driver {
  readonly read: (segments: ReadonlyArray<string>) => Promise<Uint8Array | undefined>
  readonly write: (segments: ReadonlyArray<string>, data: Uint8Array) => Promise<void>
  readonly remove: (segments: ReadonlyArray<string>) => Promise<void>
}

/** A `StorageService` over `driver`: the key checks, URLs, signatures and serving every driver shares. */
const makeStorage = (options: StorageOptions, driver: Driver): StorageService => {
  const locks = new Map<Key, { semaphore: Semaphore.Semaphore; users: number }>()
  const withKey = <A, E>(key: Key, effect: Effect.Effect<A, E>) =>
    Effect.acquireUseRelease(
      Effect.sync(() => {
        let lock = locks.get(key)
        if (!lock) {
          lock = { semaphore: Semaphore.makeUnsafe(1), users: 0 }
          locks.set(key, lock)
        }
        lock.users++
        return lock
      }),
      (lock) => lock.semaphore.withPermit(effect),
      (lock) =>
        Effect.sync(() => {
          if (--lock.users === 0) locks.delete(key)
        }),
    )
  // Driver writes and removals can keep running after an interruption.
  const mutate = (run: () => Promise<void>) => Effect.uninterruptible(Effect.promise(run))
  const secret = () => {
    if (!options.secret) throw new Error('Storage: signing a URL needs the `secret` option')
    return options.secret
  }
  const get: StorageService['get'] = (key) =>
    Effect.flatMap(segmentsOf(key), (segments) =>
      Effect.promise(() =>
        driver
          .read(segments)
          .then((data) =>
            data ? Option.some<StoredFile>({ key, data, contentType: contentTypeOf(key) }) : Option.none<StoredFile>(),
          ),
      ),
    )
  const validSignature = (request: Request, key: Key) =>
    Effect.map(Clock.currentTimeMillis, (now) => {
      const params = new URL(request.url).searchParams
      const expires = Number(params.get('expires'))
      const given = Buffer.from(params.get('signature') ?? '')
      const wanted = Buffer.from(signature(secret(), key, expires))
      return expires * 1000 > now && given.length === wanted.length && timingSafeEqual(given, wanted)
    })
  const answer = (data: Uint8Array, contentType: string) =>
    new Response(new Uint8Array(data), {
      headers: {
        'content-type': contentType,
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        'cache-control': options.private ? 'private, no-store' : 'public, max-age=31536000, immutable',
      },
    })
  /**
   * The image at `key` at most `width` wide: the kept size, else made from the file and kept. A file that does not
   * decode as an image is served as it is.
   */
  const sized = (key: Key, width: number) =>
    Effect.gen(function* () {
      const segments = yield* segmentsOf(sizedKey(key, width))
      const kept = yield* Effect.promise(() => driver.read(segments))
      if (kept) return Option.some(answer(kept, 'image/webp'))
      const file = yield* get(key)
      if (Option.isNone(file)) return Option.none()
      const made = yield* Effect.promise(() => resize(file.value.data, width))
      if (!made) return Option.some(answer(file.value.data, file.value.contentType))
      yield* mutate(() => driver.write(segments, made))
      return Option.some(answer(made, 'image/webp'))
    })
  // A replaced or deleted image's sizes go with it.
  const dropSizes = (key: Key) =>
    Promise.all(imageWidths.map((w) => driver.remove(sizedKey(key, w).split('/')))).then(() => undefined)
  return {
    put: (key, data) =>
      key.startsWith(`${SIZED}/`)
        ? Effect.fail(new InvalidKey({ key }))
        : Effect.flatMap(segmentsOf(key), (segments) =>
            withKey(
              key,
              mutate(() => dropSizes(key).then(() => driver.write(segments, data))),
            ),
          ),
    get,
    delete: (key) =>
      Effect.flatMap(segmentsOf(key), (segments) =>
        withKey(
          key,
          mutate(() => Promise.all([driver.remove(segments), dropSizes(key)]).then(() => undefined)),
        ),
      ),
    url: (key) => `${options.publicPath}/${key}`,
    signedUrl: (key, ttl) =>
      Effect.map(Clock.currentTimeMillis, (now) => {
        const expires = Math.floor((now + Duration.toMillis(ttl)) / 1000)
        return `${options.publicPath}/${key}?expires=${expires}&signature=${signature(secret(), key, expires)}`
      }),
    serve: (request, key) =>
      Effect.gen(function* () {
        if (options.private && !(yield* validSignature(request, key))) return new Response(null, { status: 404 })
        const asked = Number(new URL(request.url).searchParams.get('w'))
        if (asked > 0 && RESIZABLE.has(contentTypeOf(key))) {
          const width = imageWidths.find((w) => w >= asked) ?? imageWidths[imageWidths.length - 1]
          const image = yield* withKey(key, sized(key, width)).pipe(Effect.orElseSucceed(() => Option.none<Response>()))
          return Option.getOrElse(image, () => new Response(null, { status: 404 }))
        }
        const file = yield* get(key).pipe(Effect.orElseSucceed(() => Option.none<StoredFile>()))
        if (Option.isNone(file)) return new Response(null, { status: 404 })
        return answer(file.value.data, file.value.contentType)
      }),
  }
}

/** `Storage` on the local disk under `root`. */
export const diskStorage = (options: DiskStorageOptions): Layer.Layer<Storage> =>
  Layer.sync(Storage, () => {
    const fileOf = (segments: ReadonlyArray<string>) => path.join(path.resolve(options.root), ...segments)
    return makeStorage(options, {
      read: (segments) => readFile(fileOf(segments)).catch(() => undefined),
      write: async (segments, data) => {
        const file = fileOf(segments)
        await mkdir(path.dirname(file), { recursive: true })
        await writeFile(file, data)
      },
      remove: (segments) => rm(fileOf(segments), { force: true }),
    })
  })

/** `Storage` in this process's memory, empty when built: the fake storage for tests. */
export const memoryStorage = (options: StorageOptions = { publicPath: '/uploads' }): Layer.Layer<Storage> =>
  Layer.sync(Storage, () => {
    const files = new Map<string, Uint8Array>()
    return makeStorage(options, {
      read: async (segments) => files.get(segments.join('/')),
      write: async (segments, data) => void files.set(segments.join('/'), data),
      remove: async (segments) => void files.delete(segments.join('/')),
    })
  })
