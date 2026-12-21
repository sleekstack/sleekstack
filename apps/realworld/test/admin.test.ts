// The admin at /admin: a moderator finds, edits and removes articles and comments; anyone else gets the not-found page.
import { DatabaseSync } from 'node:sqlite'
import { expect, it, vi } from 'vitest'

// A database file of its own, set before `server.ts` reads it, so the test can grant a role directly.
const file = vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  process.env.CONDUIT_DB = join(mkdtempSync(join(tmpdir(), 'conduit-admin-')), 'conduit.db')
  return process.env.CONDUIT_DB
})

const dbFile = await file
const { app } = await import('../server')

const ORIGIN = 'http://conduit.test'
const call = (id: string, input: unknown, cookie = '') =>
  app.fetch(
    new Request(`${ORIGIN}/_sleek/fn/${id}`, {
      method: 'POST',
      headers: { origin: ORIGIN, 'content-type': 'application/json', cookie },
      body: JSON.stringify(input),
    }),
  )
const register = async (username: string) => {
  const res = await call('IdentityApi.register', { username, email: `${username}@x.io`, password: 'secret1' })
  return res.headers.getSetCookie()[0]!.split(';')[0]!
}
const get = (path: string, cookie = '') => app.fetch(new Request(`${ORIGIN}${path}`, { headers: { cookie } }))
const post = (path: string, form: Record<string, string>, cookie: string) =>
  app.fetch(
    new Request(`${ORIGIN}${path}`, {
      method: 'POST',
      headers: { origin: ORIGIN, cookie, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form),
    }),
  )

it('lets a moderator find, edit and remove articles and comments, and is a missing page to anyone else', async () => {
  const writer = await register('writer')
  const reader = await register('reader')
  const moderator = await register('moderator')
  await call('ArticlesApi.create', { title: 'Needs review', description: 'd', body: 'b', tagList: [] }, writer)
  await call('CommentsApi.add', { slug: 'needs-review', comment: { body: 'rude words' } }, reader)
  const db = new DatabaseSync(dbFile)
  db.prepare(`UPDATE users SET roles = '["moderator"]' WHERE username = 'moderator'`).run()
  db.close()

  // Anyone else, signed in or not, gets exactly the answer of a path without a page.
  const missing = await get('/no-such-page')
  const missingText = await missing.text()
  for (const cookie of ['', reader])
    for (const path of ['/admin', '/admin/articles', '/admin/articles/1']) {
      const res = await get(path, cookie)
      expect([res.status, await res.text()], `${path} ${cookie}`).toEqual([missing.status, missingText])
    }
  expect((await post('/admin/comments/delete', { ids: '1' }, reader)).status).toBe(404)

  const list = await get('/admin/articles?q=review', moderator)
  expect([list.status, list.headers.get('cache-control')]).toEqual([200, 'private, no-store'])
  expect(await list.text()).toContain('<p>1 found</p>')
  const saved = await post('/admin/articles/1', { title: 'Reviewed', description: 'd', body: 'b' }, moderator)
  expect([saved.status, saved.headers.get('location')]).toEqual([303, '/admin/articles'])
  expect(await (await get('/admin/articles', moderator)).text()).toContain('>Reviewed</a>')
  const comments = await (await get('/admin/comments?q=rude', moderator)).text()
  expect(comments).toContain('<p>1 found</p>')
  expect((await post('/admin/comments/delete', { ids: '1' }, moderator)).status).toBe(303)
  expect(await (await get('/admin/comments', moderator)).text()).toContain('<p>0 found</p>')
})
