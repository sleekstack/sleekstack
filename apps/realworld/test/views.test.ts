import * as fs from 'node:fs'
import * as path from 'node:path'
import { DatabaseSync, StatementSync } from 'node:sqlite'
import { Effect } from 'effect'
import { afterAll, afterEach, expect, it, vi } from 'vitest'

// Observe committed totals independently, without making another reading request.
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
const db = new DatabaseSync(path.join(dir, 'conduit.db'))
afterAll(() => db.close())
afterEach(() => vi.restoreAllMocks())
const views = (id: number) => db.prepare('SELECT views FROM articles WHERE id = ?').get(id)?.views
const idOf = (slug: string) => Number(db.prepare('SELECT id FROM articles WHERE slug = ?').get(slug)!.id)
const gate = () => {
  let release!: () => void
  const wait = new Promise<void>((resolve) => (release = resolve))
  return { release, blocked: Effect.promise(() => wait) }
}
let sequence = 0
const pair = async (initial = 12) => {
  const slug = `seen-${++sequence}`
  const username = `vi${sequence}`
  const registered = await call('IdentityApi.register', { username, email: `${slug}@x.io`, password: 'secret1' })
  const owner = registered.headers.getSetCookie()[0]!.split(';')[0]!
  for (const suffix of ['', '-control']) {
    const title = slug + suffix
    await call(
      'ArticlesApi.create',
      { title, description: 'd', body: suffix ? 'Control body' : 'Original body' },
      owner,
    )
    db.prepare('UPDATE articles SET views = ? WHERE slug = ?').run(suffix ? 40 : initial, title)
  }
  const a = idOf(slug)
  const b = idOf(`${slug}-control`)
  return { slug, owner, username, a, b, totals: () => [views(a), views(b)] }
}
const trace = () => vi.spyOn(StatementSync.prototype, 'all')

const { Articles } = await import('../modules/articles/services/articles')

it.each(['success', 'failure', 'deleted'])('answers before the single write: %s', async (mode) => {
  const { slug, a, b, totals } = await pair()
  const hold = gate()
  const original = Articles.prototype.recordView
  const attempted = vi.fn()
  const finished = vi.fn()
  const writes = vi.spyOn(Articles.prototype, 'recordView').mockImplementation(function (
    this: InstanceType<typeof Articles>,
    id,
  ) {
    return Effect.gen({ self: this }, function* () {
      attempted()
      yield* hold.blocked
      if (mode === 'failure') return yield* Effect.die('failed write')
      yield* original.call(this, id)
    }).pipe(Effect.ensuring(Effect.sync(finished)))
  })
  const response = await page(`/article/${slug}`)
  expect(response.status).toBe(200)
  const html = await response.text()
  expect(html).toContain('Views: 12')
  expect(html).toContain('Original body')
  await vi.waitFor(() => expect(attempted).toHaveBeenCalledOnce())
  expect(totals()).toEqual([12, 40])
  if (mode === 'deleted') {
    db.prepare('DELETE FROM articles WHERE id = ?').run(a)
    db.prepare('UPDATE articles SET slug = ? WHERE id = ?').run(slug, b)
  }
  hold.release()
  await vi.waitFor(() => expect(finished).toHaveBeenCalledOnce())
  expect(writes.mock.calls).toEqual([[a]])
  expect(totals()).toEqual([mode === 'deleted' ? undefined : mode === 'failure' ? 12 : 13, 40])
})

it.each([false, true])(
  'binds content and count in one statement before slug reassignment (delete %s)',
  async (remove) => {
    const { slug, a, b, totals } = await pair()
    const hold = gate()
    const selected = vi.fn()
    const read = Articles.prototype.readArticle
    vi.spyOn(Articles.prototype, 'readArticle').mockImplementationOnce(function (
      this: InstanceType<typeof Articles>,
      name,
    ) {
      return Effect.tap(read.call(this, name), (row) => {
        selected(row)
        return hold.blocked
      })
    })
    const sql = trace()
    const pending = page(`/article/${slug}`)
    await vi.waitFor(() => expect(selected).toHaveBeenCalledOnce())
    const reads = sql.mock.contexts.filter(
      (s): s is StatementSync =>
        s instanceof StatementSync && /from "articles" as "a" inner join "users"/i.test(s.sourceSQL),
    )
    expect(reads).toHaveLength(1)
    expect(reads[0]!.columns().map((column) => column.name)).toEqual(expect.arrayContaining(['body', 'id', 'views']))
    db.prepare('UPDATE articles SET slug = ? WHERE id = ?').run(`${slug}-old`, a)
    db.prepare('UPDATE articles SET slug = ? WHERE id = ?').run(slug, b)
    if (remove) db.prepare('DELETE FROM articles WHERE id = ?').run(a)
    hold.release()
    const html = await (await pending).text()
    expect(html).toContain('Original body')
    expect(html).toContain('Views: 12')
    await vi.waitFor(() => expect(totals()).toEqual([remove ? undefined : 13, 40]))
    const next = await (await page(`/article/${slug}`)).text()
    expect(next).toContain('Control body')
    expect(next).toContain('Views: 40')
    await vi.waitFor(() => expect(totals()).toEqual([remove ? undefined : 13, 41]))
  },
)

it('counts a direct opening then a Your Feed modal from 12 to 13 to 14', async () => {
  const { slug, username, totals } = await pair()
  expect(await (await page(`/article/${slug}`)).text()).toContain('Views: 12')
  await vi.waitFor(() => expect(totals()).toEqual([13, 40]))
  const registered = await call('IdentityApi.register', { username: 'modal', email: 'modal@x.io', password: 'secret1' })
  const cookie = registered.headers.getSetCookie()[0]!.split(';')[0]!
  await call('IdentityApi.follow', { username }, cookie)
  const { builtinEnvironments } = await import('vitest/environments')
  const browser = await builtinEnvironments.jsdom.setup(globalThis, { jsdom: { url: `${ORIGIN}/feed` } })
  const { startRouter } = await import('@sleekstack/router')
  const { pages } = await import('../app')
  const { QueriesLive } = await import('../layers')
  const { default: services } = await import('virtual:sleek/server')
  const { Layer } = await import('effect')
  window.scrollTo = vi.fn() as never
  vi.stubGlobal('fetch', (input: string, init: RequestInit) => {
    const headers = new Headers(init.headers)
    headers.set('origin', ORIGIN)
    headers.set('cookie', cookie)
    return app.fetch(new Request(new URL(input, ORIGIN), { ...init, headers }))
  })
  const container = document.body.appendChild(document.createElement('div'))
  container.innerHTML = await (await page('/feed', cookie)).text()
  const nav = await startRouter(pages, { container, layer: Layer.merge(QueriesLive, services) })
  try {
    await nav.navigate(`/article/${slug}`)
    expect(container.querySelector('.article-modal .article-views')?.textContent).toBe('Views: 13')
    await vi.waitFor(() => expect(totals()).toEqual([14, 40]))
  } finally {
    await nav.dispose()
    vi.unstubAllGlobals()
    await browser.teardown(globalThis)
  }
})

it('opens the editor directly and renames a published article without counting', async () => {
  const { slug, owner, a, totals } = await pair()
  const writes = vi.spyOn(Articles.prototype, 'recordView')
  const reads = vi.spyOn(Articles.prototype, 'readArticle')
  const editor = await page(`/editor/${slug}`, owner)
  expect(editor.status).toBe(200)
  expect(await editor.text()).toContain('Original body')
  const changed = await call('ArticlesApi.update', { slug, article: { title: 'Edited title' } }, owner)
  const { value } = await changed.json()
  expect(value.slug).toBe('edited-title')
  expect(value).not.toHaveProperty('views')
  expect(value).not.toHaveProperty('id')
  expect(idOf(value.slug)).toBe(a)
  expect(totals()).toEqual([12, 40])
  expect(reads).not.toHaveBeenCalled()
  expect(writes).not.toHaveBeenCalled()
})

it('counts two simultaneous opens with the same Session independently', async () => {
  const { slug, owner, totals } = await pair(0)
  const open = () => page(`/article/${slug}`, owner)
  const responses = await Promise.all([open(), open()])
  expect(responses.map((r) => r.status)).toEqual([200, 200])
  expect(await responses[0]!.text()).toContain('Views: 0')
  await vi.waitFor(() => expect(totals()).toEqual([2, 40]))
})

it('rejects malformed calls before scheduling but independent valid calls each add one', async () => {
  const { slug, a, totals } = await pair()
  const writes = vi.spyOn(Articles.prototype, 'recordView')
  for (const input of [
    { id: -1 },
    { id: 0 },
    { id: 0.5 },
    { id: a, amount: 2 },
    { id: a, total: 0 },
    { id: a, reader: 1 },
  ])
    expect((await call('ArticlesApi.recordView', input)).status).toBe(400)
  expect((await call('ArticlesApi.readArticle', { slug: '' })).status).toBe(400)
  expect((await page('/article/unknown')).status).toBe(404)
  await call('ArticlesApi.get', { slug, view: true })
  expect(writes).not.toHaveBeenCalled()
  for (const id of [999999, a, a]) expect((await call('ArticlesApi.recordView', { id })).status).toBe(200)
  await vi.waitFor(() => expect(totals()).toEqual([14, 40]))
  expect(writes.mock.calls).toEqual([[999999], [a], [a]])
})
