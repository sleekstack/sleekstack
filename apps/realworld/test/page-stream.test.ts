import { Cache } from '@sleekstack/cache'
import { start } from '@sleekstack/start'
import { Deferred, Effect } from 'effect'
import { beforeEach, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  process.env.CONDUIT_DB = ':memory:'
})
const { SESSION } = await import('../server')
const { globalArticles, tagArticles } = await import('../app/_home')
const origin = 'http://conduit.test'
const create = () => start({ pageCache: { cache: Cache, sessions: [SESSION], stale: 30 } })
let app: ReturnType<typeof create>
let cookie: string
const call = async (id: string, input: unknown) => {
  const res = await app.fetch(
    new Request(`${origin}/_sleek/fn/${id}`, {
      method: 'POST',
      headers: { origin, cookie, 'content-type': 'application/json' },
      body: JSON.stringify(input),
    }),
  )
  expect((await res.json())._tag).toBe('Success')
  return res.headers.getSetCookie()[0]?.split(';')[0]
}
const publish = (title: string) =>
  call('ArticlesApi.create', { title, description: 'd', body: 'b', tagList: ['travel'] })
const visit = (path: string) => app.fetch(new Request(origin + path))
const feed = (body: string) => {
  const payload = JSON.parse(/data-sleek-hydrate>(.*?)<\/script>/s.exec(body)![1]!)
  return Object.values<{ articles?: { slug: string }[] }>(payload.transfer.loaders).find((v) => v?.articles)?.articles
}

beforeEach(async () => {
  app = create()
  cookie = ''
  cookie = (await call('IdentityApi.register', { username: 'writer', email: 'writer@x.io', password: 'secret12' }))!
})

const hold = (first: typeof tagArticles.first, after = false) => {
  const original = first.load
  const gate = Effect.runSync(Deferred.make<void>())
  const started = Effect.runSync(Deferred.make<void>())
  const calls = vi.fn()
  const wait = Effect.gen(function* () {
    calls()
    if (calls.mock.calls.length > 1) return
    yield* Deferred.succeed(started, undefined)
    yield* Deferred.await(gate)
  })
  Object.assign(first, { load: after ? Effect.tap(original, () => wait) : Effect.andThen(wait, original) })
  const release = () => Effect.runSync(Deferred.succeed(gate, undefined))
  return {
    calls,
    started: Effect.runPromise(Deferred.await(started)),
    release,
    restore: () => {
      release()
      Object.assign(first, { load: original })
    },
  }
}

it.each(['/', '/tag/travel'])('streams %s before River and replays the same list and head', async (path) => {
  await publish('River')
  const held = hold(path === '/' ? globalArticles.first : tagArticles.first)
  try {
    const first = await visit(path)
    const reader = first.body!.pipeThrough(new TextDecoderStream()).getReader()
    let body = ''
    while (!body.includes('article-preview loading')) {
      const part = await reader.read()
      expect(part.done).toBe(false)
      body += part.value
    }
    await held.started
    expect(body).toContain('href="/login"')
    expect(body).not.toContain('River')
    held.release()
    while (true) {
      const part = await reader.read()
      if (part.done) break
      body += part.value
    }
    const warm = await visit(path)
    expect(await warm.text()).toBe(body)
    const head = first.headers.get('x-sleek-head')!
    expect(warm.headers.get('x-sleek-head')).toBe(head)
    expect(decodeURIComponent(head).match(/<title>/g)).toHaveLength(1)
    expect(body.match(/<h1>River<\/h1>/g)).toHaveLength(1)
    expect(feed(body)?.map((a) => a.slug)).toEqual(['river'])
    expect(held.calls).toHaveBeenCalledOnce()
  } finally {
    held.restore()
  }
})

it('prevents a pending travel render from restoring the copy after Lake is published', async () => {
  await publish('River')
  const held = hold(tagArticles.first, true)
  try {
    const old = await visit('/tag/travel')
    await held.started
    await publish('Lake')
    const current = await (await visit('/tag/travel')).text()
    expect(feed(current)?.map((a) => a.slug)).toContain('lake')
    held.release()
    expect(feed(await old.text())?.map((a) => a.slug)).toEqual(['river'])
    expect(await (await visit('/tag/travel')).text()).toBe(current)
    expect(held.calls).toHaveBeenCalledTimes(2)
  } finally {
    held.restore()
  }
})

it.each(['cancel', 'failure', 'empty'])('only reuses complete travel results: %s', async (mode) => {
  const first = tagArticles.first
  const original = first.load
  const held = hold(first)
  try {
    if (mode === 'failure') Object.assign(first, { load: Effect.fail('offline') })
    const res = await visit('/tag/travel')
    if (mode === 'cancel') await res.body!.cancel()
    else {
      held.release()
      const html = await res.text()
      if (mode === 'empty') {
        expect(feed(html)).toEqual([])
        expect(await (await visit('/tag/travel')).text()).toBe(html)
        expect(held.calls).toHaveBeenCalledOnce()
      }
    }
  } finally {
    held.restore()
  }
  const retry = vi.fn()
  Object.assign(first, { load: Effect.tap(original, () => Effect.sync(retry)) })
  try {
    expect(feed(await (await visit('/tag/travel')).text())).toEqual([])
    expect(retry).toHaveBeenCalledTimes(mode === 'empty' ? 0 : 1)
  } finally {
    Object.assign(first, { load: original })
  }
})
