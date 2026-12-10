import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Effect, Layer, Option, Redacted, TestClock, TestContext } from 'effect'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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
        TestContext.TestContext,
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
