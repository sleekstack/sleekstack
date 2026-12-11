import * as fs from 'node:fs'
import * as path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, expect, it, vi } from 'vitest'

// A database file of its own, read back directly: a view count is not part of the API.
const { dir } = vi.hoisted(() => {
  const dir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'conduit-views-'))
  process.env.CONDUIT_DB = `${dir}/conduit.db`
  return { dir }
})
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

const { app } = await import('../server')

const ORIGIN = 'http://conduit.test'

const call = (id: string, input: unknown, cookie?: string) =>
  app.fetch(
    new Request(`${ORIGIN}/_sleek/fn/${id}`, {
      method: 'POST',
      headers: { origin: ORIGIN, 'content-type': 'application/json', ...(cookie && { cookie }) },
      body: JSON.stringify(input),
    }),
  )
const page = (pathname: string, cookie?: string) =>
  app.fetch(new Request(`${ORIGIN}${pathname}`, { headers: { accept: 'text/html', ...(cookie && { cookie }) } }))
const views = () =>
  (new DatabaseSync(path.join(dir, 'conduit.db')).prepare('SELECT views FROM articles').get() as { views: number })
    .views
const tick = () => new Promise((resolve) => setTimeout(resolve, 20))

it("counts an article page's views once the page is answered, not the editor's loads", async () => {
  const registered = await call('IdentityApi.register', { username: 'vi', email: 'vi@x.io', password: 'secret1' })
  const owner = registered.headers.getSetCookie()[0]!.split(';')[0]!
  await call('ArticlesApi.create', { title: 'Seen', description: 'd', body: 'b', tagList: [] }, owner)
  expect(views()).toBe(0)

  const answered = await page('/article/seen')
  // The answer is ready before the view is written.
  expect([answered.status, views()]).toEqual([200, 0])
  await tick()
  expect(views()).toBe(1)

  // A browser navigation reads the article through the Server Service, asking for the view.
  await call('ArticlesApi.get', { slug: 'seen', view: true })
  await page('/editor/seen', owner)
  await call('ArticlesApi.get', { slug: 'seen' })
  await tick()
  expect(views()).toBe(2)
})
