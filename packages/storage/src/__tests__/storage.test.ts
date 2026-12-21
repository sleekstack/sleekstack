import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { Deferred, Effect, Exit, Layer, Option, Redacted, Scope } from 'effect'
import { TestClock } from 'effect/testing'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import {
  diskStorage,
  memoryStorage,
  readMultipart,
  readUpload,
  Storage,
  type StorageOptions,
  UploadError,
} from '../index'
import { s3Storage } from '../s3'
import { fakeS3Storage } from '../s3-fake'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])

let root = ''
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'sleek-storage-'))
})
afterEach(() => rm(root, { recursive: true, force: true }))

// The fake S3 service lives for the whole test, not only for the Effect that first provides it.
let scope: Scope.Closeable
beforeEach(() => {
  scope = Effect.runSync(Scope.make())
})
afterEach(() => Effect.runPromise(Scope.close(scope, Exit.void)))

const drivers = ['disk', 'memory', 's3'] as const
const layerOf = (driver: (typeof drivers)[number], options: StorageOptions = { publicPath: '/uploads' }) =>
  driver === 'disk'
    ? diskStorage({ ...options, root })
    : driver === 's3'
      ? Layer.effectContext(Layer.buildWithScope(fakeS3Storage(options), scope))
      : memoryStorage(options)

const run = <A, E>(effect: Effect.Effect<A, E, Storage>, options: { private?: boolean } = {}) =>
  Effect.runPromise(
    Effect.provide(
      effect,
      Layer.merge(
        diskStorage({ root, publicPath: '/uploads', secret: Redacted.make('s3cret'), ...options }),
        TestClock.layer(),
      ),
    ),
  )

describe('memoryStorage', () => {
  it('keeps files in memory for one build, behind the same key checks', async () => {
    const run = <A, E>(effect: Effect.Effect<A, E, Storage>) =>
      Effect.runPromise(Effect.provide(effect, memoryStorage()))
    const found = await run(
      Effect.gen(function* () {
        const storage = yield* Storage
        yield* storage.put('a/b.png', PNG)
        const invalid = yield* Effect.flip(storage.put('../b.png', PNG))
        return [Option.map(yield* storage.get('a/b.png'), (f) => f.contentType), invalid._tag, storage.url('a/b.png')]
      }),
    )
    expect(found).toEqual([Option.some('image/png'), 'InvalidKey', '/uploads/a/b.png'])
    expect(await run(Effect.flatMap(Storage, (s) => s.get('a/b.png')))).toEqual(Option.none())
  })
})

describe('diskStorage', () => {
  it('puts, gets, serves and deletes a file', async () => {
    const [found, response, missing, url] = await run(
      Effect.gen(function* () {
        const storage = yield* Storage
        yield* storage.put('avatars/a.png', PNG)
        const found = yield* storage.get('avatars/a.png')
        const response = yield* storage.serve(new Request('http://x/uploads/avatars/a.png'), 'avatars/a.png')
        yield* storage.delete('avatars/a.png')
        return [found, response, yield* storage.get('avatars/a.png'), storage.url('avatars/a.png')] as const
      }),
    )
    expect(Option.map(found, (f) => [f.contentType, [...f.data]])).toEqual(Option.some(['image/png', [...PNG]]))
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(response.headers.get('content-security-policy')).toContain('sandbox')
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG)
    expect(missing).toEqual(Option.none())
    expect(url).toBe('/uploads/avatars/a.png')
  })

  it('refuses keys that leave the root', async () => {
    for (const key of ['../x.png', 'a/../../x.png', '/etc/passwd', 'a//b', '.hidden', ''])
      expect((await run(Effect.flip(Effect.flatMap(Storage, (s) => s.put(key, PNG)))))._tag).toBe('InvalidKey')
  })

  it.each(drivers)('serves a private file on %s only with a valid, unexpired signed URL', async (driver) => {
    const statuses = await Effect.runPromise(
      Effect.gen(function* () {
        const storage = yield* Storage
        yield* storage.put('private/a.pdf', PNG)
        const signed = yield* storage.signedUrl('private/a.pdf', '1 minute')
        const status = (url: string) =>
          Effect.map(storage.serve(new Request(`http://x${url}`), 'private/a.pdf'), (r) => r.status)
        const before = [
          yield* status('/uploads/private/a.pdf'),
          yield* status(signed),
          yield* status(signed.replace(/signature=./, 'signature=X')),
        ]
        yield* TestClock.adjust('2 minutes')
        return [...before, yield* status(signed)]
      }).pipe(
        Effect.provide(
          Layer.merge(
            layerOf(driver, { publicPath: '/uploads', private: true, secret: Redacted.make('s3cret') }),
            TestClock.layer(),
          ),
        ),
      ),
    )
    expect(statuses).toEqual([404, 200, 404, 404])
  })
})

describe('s3Storage', () => {
  it('fails a read it cannot complete instead of calling the file missing', async () => {
    const client = { endpoint: 'http://127.0.0.1:1', region: 'us-east-1', forcePathStyle: true, maxAttempts: 1 }
    const credentials = { accessKeyId: 'test', secretAccessKey: 'test' }
    const exit = await Effect.runPromise(
      Effect.exit(Effect.flatMap(Storage, (s) => s.get('a.png'))).pipe(
        Effect.provide(s3Storage({ publicPath: '/uploads', bucket: 'b', client: { ...client, credentials } })),
      ),
    )
    expect(Exit.hasDies(exit)).toBe(true)
  })
})

const form = (file: Blob, field = 'file') => {
  const body = new FormData()
  body.set(field, file, 'me.png')
  return new Request('http://x/upload', { method: 'POST', body })
}

describe.each(drivers)('%s cover objects', (driver) => {
  const layer = () => layerOf(driver)
  const photo = (color: string) =>
    sharp({ create: { width: 80, height: 40, channels: 3, background: color } })
      .png()
      .toBuffer()
  it.each(['gif', 'webp', 'png', 'jpeg'] as const)('serves decodable 1×1 %s originals and sizes', async (format) => {
    const storage = await Effect.runPromise(Effect.provide(Storage, layer()))
    const key = `tiny.${format}`
    const original = await sharp({ create: { width: 1, height: 1, channels: 3, background: 'blue' } })
      .toFormat(format)
      .toBuffer()
    await Effect.runPromise(storage.put(key, original))
    for (const [query, expected] of [
      ['', format],
      ['?w=1&format=avif', 'avif'],
      ['?w=1&format=webp', 'webp'],
      ['?w=32', 'webp'],
      ['?w=400&format=avif', 'avif'],
      ['?w=800&format=webp', 'webp'],
    ] as const) {
      const response = await Effect.runPromise(storage.serve(new Request(`http://x/${key}${query}`), key))
      expect(response.status, query).toBe(200)
      expect(response.headers.get('content-type'), query).toBe(`image/${expected}`)
      const image = sharp(await response.bytes())
      expect((await image.metadata()).format, query).toBe(expected === 'avif' ? 'heif' : expected)
      const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      expect(info, query).toMatchObject({ width: 1, height: 1 })
      expect(data[2], query).toBeGreaterThan(240)
      expect(data[3], query).toBe(255)
    }
  })
  it('serves oriented, rounded AVIF and WebP and never falls back for explicit requests', async () => {
    const storage = await Effect.runPromise(Effect.provide(Storage, layer()))
    const key = 'rotated.jpg'
    const get = (query: string) => Effect.runPromise(storage.serve(new Request(`http://x/photo?${query}`), key))
    const original = await sharp({ create: { width: 800, height: 1600, channels: 3, background: 'blue' } })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer()
    await Effect.runPromise(storage.put(key, original))
    for (const format of ['avif', 'webp'])
      for (const [w, width] of [
        [399, 400],
        [751, 800],
      ] as const) {
        const res = await get(`w=${w}&format=${format}`)
        expect(res.headers.get('content-type')).toBe(`image/${format}`)
        expect(await sharp(Buffer.from(await res.arrayBuffer())).metadata()).toMatchObject({
          width,
          height: width / 2,
          format: format === 'avif' ? 'heif' : 'webp',
        })
      }
    for (const q of [
      'format=avif',
      'format=gif&w=400',
      'format=&w=1',
      'format=webp&w=0',
      'format=webp&w=-3',
      'format=webp&w=1.5',
      'format=webp&w=1e2',
      'format=avif&w=1&w=2',
      'format=webp&format=avif&w=1',
    ])
      expect((await get(q)).status, q).toBe(400)
    await Effect.runPromise(storage.put(key, PNG))
    for (const format of ['avif', 'webp']) expect((await get(`w=400&format=${format}`)).status).toBe(422)
    expect(await (await get('w=400')).bytes()).toEqual(PNG)
  })
  it('applies the inclusive 40 MP limit before saving either format', async () => {
    const storage = await Effect.runPromise(Effect.provide(Storage, layer()))
    for (const height of [4999, 5000, 5001]) {
      const key = `${height}.png`
      await Effect.runPromise(
        storage.put(
          key,
          await sharp({ create: { width: 8000, height, channels: 3, background: 'blue' } })
            .png()
            .toBuffer(),
        ),
      )
      for (const format of ['avif', 'webp']) {
        const res = await Effect.runPromise(storage.serve(new Request(`http://x/image?w=400&format=${format}`), key))
        if (height <= 5000) {
          expect(res.status).toBe(200)
          expect(await sharp(Buffer.from(await res.arrayBuffer())).metadata()).toMatchObject({
            width: 400,
            height: 250,
          })
        } else {
          expect(res.status).toBe(422)
          expect(await res.text()).toBe('')
          expect(await Effect.runPromise(storage.get(`_sized/400/${key}.${format}`))).toEqual(Option.none())
        }
      }
    }
  }, 30000)
  it('shares concurrent encodes and retires only the changed key in both formats', async () => {
    const storage = await Effect.runPromise(Effect.provide(Storage, layer()))
    const data = await photo('blue')
    const size = (key: string, format: string) =>
      Effect.runPromise(storage.serve(new Request(`http://x/img?w=32&format=${format}`), key))
    const encode = vi.spyOn(sharp.prototype, 'toBuffer')
    try {
      for (const key of ['old.png', 'other.png']) {
        await Effect.runPromise(storage.put(key, data))
        for (const format of ['webp', 'avif']) await Promise.all([size(key, format), size(key, format)])
      }
      expect(encode).toHaveBeenCalledTimes(4)
      await Effect.runPromise(storage.delete('old.png'))
      for (const f of ['webp', 'avif']) {
        expect(await Effect.runPromise(storage.get(`_sized/32/old.png.${f}`))).toEqual(Option.none())
        expect((await size('other.png', f)).status).toBe(200)
        const internal = `_sized/32/other.png.${f}`
        expect((await Effect.runPromise(storage.serve(new Request(`http://x/${internal}`), internal))).status).toBe(404)
      }
      expect(encode).toHaveBeenCalledTimes(4)
      if (driver === 'disk') {
        await rm(path.join(root, 'other.png'))
        for (const f of ['webp', 'avif']) expect((await size('other.png', f)).status).toBe(404)
      }
    } finally {
      encode.mockRestore()
    }
  })
  it('does not recreate a size after concurrent resize and repeated deletion', async () => {
    const data = await photo('red')
    await Effect.runPromise(
      Effect.gen(function* () {
        const storage = yield* Storage
        const key = 'article-images/retired.png'
        yield* storage.put(key, data)
        const size = (width: number) => storage.serve(new Request(`http://x/cover?w=${width}`), key)
        expect((yield* size(32)).status).toBe(200)
        yield* Effect.all([size(48), storage.delete(key)], { concurrency: 'unbounded' })
        for (const path of [key, `_sized/32/${key}.webp`, `_sized/48/${key}.webp`])
          expect(yield* storage.get(path)).toEqual(Option.none())
        yield* storage.delete(key)
        expect((yield* size(32)).status).toBe(404)
      }).pipe(Effect.provide(layer())),
    )
  })
  it('refuses encoded aliases and unsigned private sizes', async () => {
    const data = await photo('green')
    const options = { publicPath: '/uploads', private: true, secret: Redacted.make('test') }
    await Effect.runPromise(
      Effect.gen(function* () {
        const storage = yield* Storage
        const key = 'article-images/private.png'
        yield* storage.put(key, data)
        const url = yield* storage.signedUrl(key, '1 minute')
        expect(
          (yield* storage.serve(new Request(`http://x${url}&w=32&format=avif`), key)).headers.get('content-type'),
        ).toBe('image/avif')
        expect((yield* storage.serve(new Request('http://x/a?w=32&format=avif'), key)).status).toBe(404)
        const response = yield* storage.serve(new Request(`http://x${url}&w=32`), key)
        expect(response.headers.get('cache-control')).toBe('private, no-store')
        for (const alias of [key, encodeURIComponent(key), `_sized/32/${key}.webp`])
          expect((yield* storage.serve(new Request(`http://x/uploads/${alias}?w=32`), alias)).status).toBe(404)
      }).pipe(Effect.provide(layerOf(driver, options))),
    )
  })
  it('serves distinct originals and Image sizes for fresh keys', async () => {
    const files = await Promise.all([photo('red'), photo('blue')])
    const sizes = await Effect.runPromise(
      Effect.gen(function* () {
        const storage = yield* Storage
        const sizes: Buffer[] = []
        for (const data of files) {
          const key = `covers/${crypto.randomUUID()}.png`
          yield* storage.put(key, data)
          const original = yield* storage.serve(new Request('http://x/cover'), key)
          expect(Buffer.from(yield* Effect.promise(() => original.arrayBuffer()))).toEqual(data)
          const size = yield* storage.serve(new Request('http://x/cover?w=31'), key)
          sizes.push(Buffer.from(yield* Effect.promise(() => size.arrayBuffer())))
        }
        return sizes
      }).pipe(Effect.provide(layer())),
    )
    expect(sizes[0]).not.toEqual(sizes[1])
    for (const size of sizes) expect(await sharp(size).metadata()).toMatchObject({ width: 32, format: 'webp' })
  })
})

describe('resized images', () => {
  it('sizes an upload without a provider, including the first pixel above a supported width', async () => {
    const photo = await sharp({ create: { width: 120, height: 80, channels: 3, background: 'red' } })
      .png()
      .toBuffer()
    const response = await run(
      Effect.gen(function* () {
        const storage = yield* Storage
        yield* storage.put('avatar.png', photo)
        return yield* storage.serve(new Request('https://app.test/uploads/avatar.png?w=65'), 'avatar.png')
      }),
    )
    expect((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).width).toBe(96)
  })
  it.each(
    drivers.flatMap((driver) =>
      ['webp', 'avif'].flatMap((format) => ['delete', 'replace'].map((operation) => ({ driver, format, operation }))),
    ),
  )('drops a paused $format resize on $driver after $operation', async ({ driver, format, operation }) => {
    const png = (width: number) =>
      sharp({ create: { width, height: 32, channels: 3, background: '#c00' } })
        .png()
        .toBuffer()
    const [original, replacement] = await Promise.all([png(32), png(8)])
    const storage = await Effect.runPromise(Effect.provide(Storage, layerOf(driver)))
    const key = 'photo.png'
    const request = new Request(`http://x/uploads/${key}?w=16&format=${format}`)
    await Effect.runPromise(storage.put(key, original))

    const started = Effect.runSync(Deferred.make<void>())
    const resume = Effect.runSync(Deferred.make<void>())
    const toBuffer = sharp.prototype.toBuffer
    const resize = vi.spyOn(sharp.prototype, 'toBuffer').mockImplementationOnce(async function (
      this: ReturnType<typeof sharp>,
    ) {
      Effect.runSync(Deferred.succeed(started, undefined))
      await Effect.runPromise(Deferred.await(resume))
      return toBuffer.call(this)
    })
    try {
      const serving = Effect.runPromise(storage.serve(request, key))
      await Effect.runPromise(Deferred.await(started))
      const changing = Effect.runPromise(operation === 'delete' ? storage.delete(key) : storage.put(key, replacement))
      // An unrelated key must finish while the first key is still locked.
      await Effect.runPromise(storage.put('other.png', original))
      Effect.runSync(Deferred.succeed(resume, undefined))
      await Promise.all([serving, changing])

      expect(await Effect.runPromise(storage.get(`_sized/16/${key}.${format}`))).toEqual(Option.none())
      const next = await Effect.runPromise(storage.serve(request, key))
      expect(next.status).toBe(operation === 'delete' ? 404 : 200)
      if (operation === 'replace') {
        const meta = await sharp(new Uint8Array(await next.arrayBuffer())).metadata()
        expect(meta.width).toBe(8)
      }
    } finally {
      resize.mockRestore()
    }
  })

  it('serves ?w= as a WebP rounded up to a kept width, made once; a put or delete drops the sizes', async () => {
    const photo = new Uint8Array(
      await sharp({ create: { width: 300, height: 200, channels: 3, background: '#c00' } })
        .png()
        .toBuffer(),
    )
    const tall = new Uint8Array(
      await sharp({ create: { width: 100, height: 400, channels: 3, background: '#00c' } })
        .png()
        .toBuffer(),
    )
    const sizeOf = async (response: Response) => {
      const meta = await sharp(new Uint8Array(await response.arrayBuffer())).metadata()
      return [response.headers.get('content-type'), meta.format, meta.width, meta.height]
    }
    const get = (query: string) => new Request(`http://x.test/uploads/p.png${query}`)
    const [small, again, large, original, garbled, reserved] = await run(
      Effect.gen(function* () {
        const storage = yield* Storage
        yield* storage.put('p.png', photo)
        yield* storage.put('bad.png', PNG)
        const small = yield* storage.serve(get('?w=50'), 'p.png')
        // A new file at the key: its sizes are made again.
        yield* storage.put('p.png', tall)
        const again = yield* storage.serve(get('?w=64'), 'p.png')
        yield* storage.put('p.png', photo)
        const large = yield* storage.serve(get('?w=5000'), 'p.png')
        const original = yield* storage.serve(get(''), 'p.png')
        const garbled = yield* storage.serve(new Request('http://x.test/uploads/bad.png?w=64'), 'bad.png')
        const reserved = yield* Effect.flip(storage.put('_sized/64/p.png.webp', PNG))
        yield* storage.delete('p.png')
        expect((yield* storage.serve(get('?w=64'), 'p.png')).status).toBe(404)
        return [small, again, large, original, garbled, reserved._tag] as const
      }),
    )
    expect(await sizeOf(small)).toEqual(['image/webp', 'webp', 64, 43])
    expect(await sizeOf(again)).toEqual(['image/webp', 'webp', 64, 256])
    // Never enlarged: 1920 asked of a 300 wide image.
    expect(await sizeOf(large)).toEqual(['image/webp', 'webp', 300, 200])
    expect(original.headers.get('content-type')).toBe('image/png')
    expect([garbled.headers.get('content-type'), new Uint8Array(await garbled.arrayBuffer())]).toEqual([
      'image/png',
      PNG,
    ])
    expect(reserved).toBe('InvalidKey')
  })
})

describe('bounded multipart', () => {
  const policy = { field: 'image', maxSize: 4, types: ['image/gif'], required: false }
  const part = (name: string, data: string) =>
    `--x\r\nContent-Disposition: form-data; name="image"; filename="${name}"\r\nContent-Type: application/octet-stream\r\n\r\n${data}\r\n`
  const end = '--x--\r\n'
  const stream = (text: string, cancel = vi.fn()) => {
    let i = 0
    return new Request('http://x', {
      method: 'POST',
      headers: { 'content-type': 'multipart/form-data; boundary=x' },
      duplex: 'half',
      body: new ReadableStream({
        pull(controller) {
          if (i === text.length) controller.close()
          else controller.enqueue(Uint8Array.of(text.charCodeAt(i++)))
        },
        cancel,
      }),
    } as RequestInit)
  }
  it('accepts split boundaries at both inclusive limits and preserves text order', async () => {
    const text = '--x\r\nContent-Disposition: form-data; name="bio"\r\n\r\n007\r\n' + part('a', 'GIF8') + end
    const result = await Effect.runPromise(readMultipart(stream(text), { ...policy, bodyLimit: text.length }))
    expect([...result.fields]).toEqual([['bio', '007']])
    expect(result.upload).toMatchObject({ name: 'a', type: 'image/gif', extension: 'gif' })
    const refusal = await Effect.runPromise(
      Effect.flip(readMultipart(stream(text), { ...policy, bodyLimit: text.length - 1 })),
    )
    expect(refusal.reason).toBe('body-limit')
  })
  it('charges a selected file even when the first chunk crosses the body limit', async () => {
    const admit = vi.fn()
    const request = new Request('http://x', {
      method: 'POST',
      headers: { 'content-type': 'multipart/form-data; boundary=x' },
      body: part('a', 'GIF8') + end + 'padding',
    })
    const error = await Effect.runPromise(
      Effect.flip(
        readMultipart(request, {
          ...policy,
          bodyLimit: part('a', 'GIF8').length + end.length,
          admit: Effect.sync(admit),
        }),
      ),
    )
    expect(error.reason).toBe('body-limit')
    expect(admit).toHaveBeenCalledOnce()
  })
  it('does not charge an unselected optional file and charges a required attempt even when absent', async () => {
    const admit = vi.fn()
    const options = { ...policy, admit: Effect.sync(admit) }
    expect((await Effect.runPromise(readMultipart(stream(part('', '') + end), options))).upload).toBeUndefined()
    expect(admit).not.toHaveBeenCalled()
    expect(
      (await Effect.runPromise(Effect.flip(readMultipart(stream(end), { ...options, required: true })))).reason,
    ).toBe('missing')
    expect(admit).toHaveBeenCalledOnce()
  })
  it('rejects truncated text, conflicting names and partial file streams', async () => {
    const text = (field: string, value: string) =>
      `--x\r\nContent-Disposition: form-data; name="${field}"\r\n\r\n${value}\r\n`
    for (const body of [
      text('bio', 'a'.repeat(65537)) + end,
      text('image', 'x') + part('a', 'GIF8') + end,
      part('a', 'GIF8').slice(0, -3),
    ]) {
      const request = new Request('http://x', {
        method: 'POST',
        headers: { 'content-type': 'multipart/form-data; boundary=x' },
        body,
      })
      const failure = await Effect.runPromise(Effect.flip(readMultipart(request, { ...policy, bodyLimit: 70000 })))
      expect(failure.reason).toBe('malformed')
      expect(request.body?.locked).toBe(false)
    }
  })
  it('releases a stalled source when the request aborts', async () => {
    const abort = new AbortController()
    const cancel = vi.fn()
    const request = new Request('http://x', {
      method: 'POST',
      headers: { 'content-type': 'multipart/form-data; boundary=x' },
      duplex: 'half',
      signal: abort.signal,
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(part('a', 'GIF8')))
        },
        cancel,
      }),
    } as RequestInit)
    const result = Effect.runPromise(Effect.flip(readMultipart(request, policy)))
    await setImmediate()
    abort.abort()
    await setImmediate()
    expect(cancel).toHaveBeenCalledOnce()
    expect((await result).reason).toBe('malformed')
    expect(request.body?.locked).toBe(false)
  })
  it('stops an in-process multipart request when admission fails before the file arrives', async () => {
    const body = new FormData()
    body.set('image', new File(['GIF89a'], 'photo.gif'))
    body.set('bio', 'after the file')
    const request = new Request('http://x', { method: 'POST', body })
    const result = await Effect.runPromise(
      Effect.flip(readMultipart(request, { ...policy, admit: Effect.fail('quota') })),
    )
    expect(result).toBe('quota')
    expect(request.body?.locked).toBe(false)
    await setImmediate()
  })
  it('cancels an incoming stream even when the sender uses an Undici boundary', async () => {
    const boundary = '----formdata-undici-012345678901'
    const cancel = vi.fn()
    const request = new Request('http://x', {
      method: 'POST',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      duplex: 'half',
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(part('a', 'GIF8xxx').replace('--x', `--${boundary}`)))
        },
        cancel,
      }),
    } as RequestInit)
    expect(await Effect.runPromise(Effect.flip(readMultipart(request, policy)))).toMatchObject({ reason: 'file-limit' })
    expect(cancel).toHaveBeenCalledOnce()
    expect(request.body?.locked).toBe(false)
  })
  it('cancels the source at the first excess file byte', async () => {
    const cancel = vi.fn()
    const request = stream(part('a', 'GIF8xxxxx') + end, cancel)
    expect(await Effect.runPromise(Effect.flip(readMultipart(request, policy)))).toMatchObject({ reason: 'file-limit' })
    expect(cancel).toHaveBeenCalledOnce()
    expect(request.body?.locked).toBe(false)
  })
  it.each([
    [part('a', 'GIF8'), 'malformed'],
    [part('a', '') + end, 'empty'],
    [part('a', 'text') + end, 'wrong-type'],
    [part('', '') + part('a', 'GIF8') + end, 'duplicate'],
    [part('', 'GIF8') + end, 'missing'],
  ])('refuses %s as %s after one admission', async (text, reason) => {
    const admit = vi.fn()
    const failure = await Effect.runPromise(
      Effect.flip(readMultipart(stream(text), { ...policy, admit: Effect.sync(admit) })),
    )
    expect(failure.reason).toBe(reason)
    expect(admit).toHaveBeenCalledOnce()
  })
})

describe('readUpload', () => {
  const options = { maxSize: 64, types: ['image/png'] }
  const reason = (request: Request) =>
    Effect.runPromise(Effect.flip(readUpload(request, options))).then((e: UploadError) => e.reason)

  it('reads the file and its type from its bytes', async () => {
    const upload = await Effect.runPromise(readUpload(form(new Blob([PNG], { type: 'text/plain' })), options))
    expect([upload.name, upload.type, upload.extension, [...upload.data]]).toEqual([
      'me.png',
      'image/png',
      'png',
      [...PNG],
    ])
  })

  it('refuses a missing, large, wrongly typed or non-multipart upload', async () => {
    expect(await reason(form(new Blob([PNG]), 'other'))).toBe('missing')
    expect(await reason(form(new Blob([PNG, new Uint8Array(64)])))).toBe('file-limit')
    expect(await reason(form(new Blob([new TextEncoder().encode('<script>')], { type: 'image/png' })))).toBe(
      'wrong-type',
    )
    expect(await reason(new Request('http://x', { method: 'POST', body: '{}' }))).toBe('not-multipart')
  })
})
