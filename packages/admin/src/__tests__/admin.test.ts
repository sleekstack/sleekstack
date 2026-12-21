import { database, Db } from '@sleekstack/db'
import { field, Model } from '@sleekstack/model'
import { migrationOf, snapshotOf } from '@sleekstack/model/migrations'
import { Repository } from '@sleekstack/model/server'
import { NotFoundPage, Request } from '@sleekstack/start'
import { Effect, Layer, ManagedRuntime } from 'effect'
import { expect, it } from 'vitest'
import { admin, section } from '../index'

class Note extends Model<Note>()('admin_notes', {
  id: field.id(),
  title: field.text({ required: "can't be blank", max: 20 }),
  pinned: field.boolean({ default: false }),
  rank: field.integer({ null: true }),
}) {}
class Notes extends Repository<Notes>()(Note) {}

let allowed = true
const notes = admin({
  path: '/admin',
  title: 'Admin',
  allow: Effect.sync(() => allowed),
  sections: {
    notes: section(Notes, {
      title: 'Notes',
      list: ['title', 'pinned'],
      search: 'title',
      edit: ['title', 'pinned', 'rank'],
    }),
  },
})

const runtime = ManagedRuntime.make(Notes.Default.pipe(Layer.provideMerge(database({ url: ':memory:' }))))
const call = (path: string, init: RequestInit & { readonly query?: string } = {}) =>
  runtime.runPromise(
    notes.serve(path).pipe(
      Effect.provideService(Request, new globalThis.Request(`http://x.test/admin/${path}${init.query ?? ''}`, init)),
      Effect.catchIf(
        (e) => e instanceof NotFoundPage,
        () => Effect.succeed('not found' as const),
      ),
    ),
  )
const form = (values: Record<string, string | ReadonlyArray<string>>) => {
  const body = new URLSearchParams()
  for (const [k, v] of Object.entries(values)) for (const item of typeof v === 'string' ? [v] : v) body.append(k, item)
  return { method: 'POST', body }
}

it('lists, searches, edits and deletes rows, and is a missing page to anyone else', async () => {
  await runtime.runPromise(
    Effect.gen(function* () {
      const db = yield* Db
      for (const statement of migrationOf({}, snapshotOf({ Note }))!.sqlite) yield* db.unsafe(statement)
      const repo = yield* Notes
      yield* repo.createMany(Array.from({ length: 25 }, (_, i) => ({ title: `note ${i}` })))
      yield* repo.create({ title: 'Shopping <list>' })
    }),
  )
  const text = async (path: string, init?: RequestInit & { readonly query?: string }) => {
    const res = await call(path, init)
    return res === 'not found' ? res : ([res.status, await res.text()] as const)
  }
  const [, index] = (await text('')) as readonly [number, string]
  expect(index).toContain('<a href="/admin/notes">Notes</a>')
  const [, list] = (await text('notes')) as readonly [number, string]
  expect(list).toContain('<p>26 found</p>')
  expect(list).toContain('Shopping &lt;list&gt;')
  expect(list).toContain('offset=20">Next</a>')
  expect(list.match(/name="ids"/g)).toHaveLength(20)
  const [, found] = (await text('notes', { query: '?q=SHOP' })) as readonly [number, string]
  expect(found).toContain('<p>1 found</p>')

  const [, edit] = (await text('notes/26')) as readonly [number, string]
  expect(edit).toContain('value="Shopping &lt;list&gt;"')
  const refused = (await text('notes/26', form({ title: ' ', rank: 'x' }))) as readonly [number, string]
  expect(refused[0]).toBe(422)
  expect(refused[1]).toContain('<strong>can&#39;t be blank</strong>')
  expect(refused[1]).toContain('value="x"')
  const saved = await call('notes/26', form({ title: 'Groceries', pinned: 'on', rank: '' }))
  expect(saved !== 'not found' && [saved.status, saved.headers.get('location')]).toEqual([303, '/admin/notes'])
  const repo = {
    get: (where: object) => Effect.flatMap(Notes, (r) => r.get(where as never)),
    count: () => Effect.flatMap(Notes, (r) => r.count()),
  }
  expect(await runtime.runPromise(repo.get({ id: 26 }))).toMatchObject({ title: 'Groceries', pinned: true, rank: null })

  await call('notes/26/delete', { method: 'POST' })
  await call('notes/delete', form({ ids: ['1', '2'] }))
  expect(await runtime.runPromise(repo.count())).toBe(23)

  expect(await text('missing')).toBe('not found')
  expect(await text('notes/999')).toBe('not found')
  allowed = false
  expect(await text('')).toBe('not found')
  expect(await text('notes')).toBe('not found')
  await call('notes/delete', form({ ids: ['3'] }))
  expect(await runtime.runPromise(repo.count())).toBe(23)
})
