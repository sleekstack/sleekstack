import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { Deferred, Effect, Layer, Option, Redacted } from 'effect'
import { TestClock } from 'effect/testing'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import { diskStorage, memoryStorage, readUpload, Storage, UploadError } from '../index'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])

let root = ''
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'sleek-storage-'))
})
afterEach(() => rm(root, { recursive: true, force: true }))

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

  it('serves a private file only with a valid, unexpired signed URL', async () => {
    const statuses = await run(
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
      }),
      { private: true },
    )
    expect(statuses).toEqual([404, 200, 404, 404])
  })
})

const form = (file: Blob, field = 'file') => {
  const body = new FormData()
  body.set(field, file, 'me.png')
  return new Request('http://x/upload', { method: 'POST', body })
}

describe('resized images', () => {
  it.each(['delete', 'replace'])('does not keep an old image size after a concurrent %s', async (operation) => {
    const png = (width: number) =>
      sharp({ create: { width, height: 32, channels: 3, background: '#c00' } })
        .png()
        .toBuffer()
    const [original, replacement] = await Promise.all([png(32), png(8)])
    const storage = await Effect.runPromise(Effect.provide(Storage, memoryStorage()))
    const key = 'photo.png'
    const request = new Request(`http://x/uploads/${key}?w=16`)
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
      let otherKeyWritten = false
      const other = Effect.runPromise(storage.put('other.png', original)).then(() => {
        otherKeyWritten = true
      })
      // Let the mutations reach their locks before resuming the resize.
      await setImmediate()
      const independent = otherKeyWritten
      Effect.runSync(Deferred.succeed(resume, undefined))
      await Promise.all([serving, changing, other])
      expect(independent).toBe(true)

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
    expect(await reason(form(new Blob([PNG, new Uint8Array(64)])))).toBe('too-large')
    expect(await reason(form(new Blob([new TextEncoder().encode('<script>')], { type: 'image/png' })))).toBe(
      'wrong-type',
    )
    expect(await reason(new Request('http://x', { method: 'POST', body: '{}' }))).toBe('not-multipart')
  })
})
