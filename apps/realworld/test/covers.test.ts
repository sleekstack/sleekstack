import { Storage } from '@sleekstack/storage'
import { Effect, Exit, Option } from 'effect'
import { describe, expect, it } from 'vitest'
import { coverKey } from '../modules/articles'
import { type CoverAccess, Covers } from '../modules/articles/services/covers'
import { Db } from '../modules/shared/services/db'
import { storageRuns } from './support'

const file = { name: 'c.png', extension: 'png', type: 'image/png', data: new Uint8Array([1, 2, 3]) }
const date = '2026-01-01T00:00:00.000Z'

function* setup() {
  const db = yield* Db
  const storage = yield* Storage
  const [{ id: author } = { id: 0 }] = yield* db<{ id: number }>`INSERT INTO users (username, email, password_hash)
    VALUES ('writer', 'writer@conduit.test', 'unused') RETURNING id`
  const store = (id: string) => storage.put(coverKey(id), new Uint8Array([1]))
  const stored = (id: string) => Effect.map(storage.get(coverKey(id)), Option.isSome)
  const publish = (id: string) => db`INSERT INTO articles (author_id, slug, title, description, body, created_at,
    updated_at, cover_key) VALUES (${author}, ${id}, ${id}, 'd', 'b', ${date}, ${date}, ${coverKey(id)})`
  const stage = (id: string) => db`INSERT INTO drafts (author_id, target, title, description, body, tag_list,
    updated_at, revision, cover_action, cover_key) VALUES (${author}, '', 't', 'd', 'b', '[]', ${date}, 'r', 'replace',
    ${coverKey(id)})`
  return { db, storage, author, store, stored, publish, stage, covers: yield* Covers }
}

describe.each(Object.entries(storageRuns))('covers on %s', (_, run) => {
  it('sweeps only retired keys that no article or draft names, and keeps a failed deletion for the next sweep', async () => {
    await run(function* () {
      const { db, storage, store, stored, publish, stage, covers } = yield* setup()
      for (const id of ['live', 'staged', 'gone', 'stuck']) yield* store(id)
      yield* publish('live')
      yield* stage('staged')
      for (const id of ['live', 'staged', 'gone', 'stuck']) yield* covers.retire(coverKey(id))
      yield* covers.retire(null)
      yield* covers.sweep.pipe(
        Effect.provideService(Storage, {
          ...storage,
          delete: (key) => (key === coverKey('stuck') ? Effect.die('disk offline') : storage.delete(key)),
        }),
      )
      expect([yield* stored('live'), yield* stored('staged'), yield* stored('gone'), yield* stored('stuck')]).toEqual([
        true,
        true,
        false,
        true,
      ])
      expect(yield* db`SELECT cover_key FROM retired_covers ORDER BY cover_key`).toHaveLength(3)
      yield* covers.sweep
      expect(yield* stored('stuck')).toBe(false)
    })
  })

  it('keeps a staged file when its write succeeds, and removes it when the write fails', async () => {
    await run(function* () {
      const { storage, covers } = yield* setup()
      const kept = yield* covers.staged(file, (key) => Effect.succeed(key))
      expect(kept).toMatch(/^article-images\/.+\.png$/)
      expect(Option.isSome(yield* storage.get(kept!))).toBe(true)
      let dropped = ''
      const failed = yield* Effect.exit(
        covers.staged(file, (key) => {
          dropped = key!
          return Effect.fail('refused')
        }),
      )
      expect(Exit.isFailure(failed)).toBe(true)
      expect(Option.isNone(yield* storage.get(dropped))).toBe(true)
      expect(yield* covers.staged(undefined, (key) => Effect.succeed(key))).toBeNull()
    })
  })

  it('serves a published cover to anyone and a staged one only to its author, never cacheable', async () => {
    await run(function* () {
      const { author, store, publish, stage, covers } = yield* setup()
      yield* store('live')
      yield* store('staged')
      yield* publish('live')
      yield* stage('staged')
      const request = new Request('http://conduit.test/covers/x')
      const answer = (id: string, access: CoverAccess) =>
        Effect.gen(function* () {
          const response = yield* covers.serve(request, id, access)
          return [response.status, response.headers.get('cache-control')]
        })
      expect(yield* answer('live', 'published')).toEqual([200, 'no-store'])
      expect(yield* answer('staged', 'published')).toEqual([404, 'no-store'])
      expect(yield* answer('staged', { author })).toEqual([200, 'private, no-store'])
      expect(yield* answer('staged', { author: author + 1 })).toEqual([404, 'private, no-store'])
      expect(yield* answer('staged', { author: undefined })).toEqual([404, 'private, no-store'])
    })
  })
})
