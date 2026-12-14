import { loader, router, routes, useLoader } from '@sleekstack/router'
import { el, Pending } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Deferred, Effect, Option, Schema } from 'effect'
import { expect, it, vi } from 'vitest'
import { Cookies, type PageStore, Request as Incoming, start } from '../index'

vi.mock('../discovered', () => ({ default: { controllers: [] } }))

const fixture = (stale = 0) => {
  const gate = Effect.runSync(Deferred.make<void>())
  const requests: Request[] = []
  const stop = vi.fn()
  const list = loader(
    'feed',
    Schema.String,
    Effect.gen(function* () {
      const n = requests.push(yield* Incoming)
      if (n === 1) {
        yield* Deferred.await(gate).pipe(Effect.onInterrupt(() => Effect.sync(stop)))
        const jar = yield* Cookies
        if (mode === 'cookie') yield* jar.set('late', '1')
        if (mode === 'invalid') yield* Effect.ignore(jar.set('bad cookie', '1'))
        if (mode === 'failed') return yield* Effect.fail('offline')
      }
      return `Rivér ${n}`
    }),
  )
  let mode = ''
  let copy: string | undefined
  const writes = vi.fn((value: string) => {
    copy = value
  })
  const released = vi.fn()
  const cache = vi.fn((): PageStore => ({
    pageVersions: stale
      ? {
          read: (variant) =>
            Effect.succeed({
              copy: Option.fromNullishOr(copy),
              revision: { variant, pathTag: 'page:/', global: 0, path: 0, sequence: writes.mock.calls.length },
            }),
          commit: (_, revision, entry) =>
            Effect.sync(() => {
              if (revision.sequence !== writes.mock.calls.length) return false
              writes(entry.value)
              return true
            }),
          claim: (variant, revision) =>
            Effect.succeed({
              status: 'owned',
              owner: { variant, revision, token: 'one', leaseExpiry: Date.now() + 30000 },
            }),
          renew: () => Effect.succeed(true),
          release: () => Effect.sync(released),
        }
      : undefined,
    get: () => Effect.succeed(Option.fromNullishOr(copy)),
    set: (_, value) => Effect.sync(() => writes(value)),
  }))
  const app = start({
    router: router({
      table: routes({ home: '/' }),
      pages: {
        home: {
          loaders: [list],
          deferred: [list],
          revalidate: 60,
          staticParams: Effect.succeed([{}]),
          render: () =>
            jsx(Pending, {
              stream: true,
              fallback: 'loading',
              children: Effect.map(
                Effect.orElseSucceed(useLoader(list), () => 'recovered'),
                (value) => el('p', {}, value),
              ),
            }),
        },
      },
      notFound: () => Effect.succeed(el('p', {}, 'missing')),
    }),
    headers: [{ source: '/', requestHeaders: { 'x-skip': 'yes' }, headers: { 'cache-control': 'private' } }],
    pageCache: { cache: Effect.sync(cache), sessions: ['sid'], stale },
  })
  const get = (
    headers = { cookie: 'pref=secret', authorization: 'secret' } as Record<string, string>,
    signal?: AbortSignal,
  ) => app.fetch(new Request('https://x.test/', { headers, signal }))
  const release = (result = '') => {
    mode = result
    Effect.runSync(Deferred.succeed(gate, undefined))
  }
  return { app, cache, get, writes, requests, stop, release, released }
}

it('starts freshness at completion and drains a clean refresh while Sessions bypass the stale copy', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const f = fixture(30)
    const first = await f.get()
    vi.setSystemTime(100000)
    f.release()
    const original = await first.text()
    expect(JSON.parse(f.writes.mock.calls[0]![0])).toMatchObject({
      completedAt: 100000,
      freshUntil: 160000,
      hardUntil: 190000,
    })
    vi.setSystemTime(160000)
    f.cache.mockClear()
    const privatePage = await f.get({ cookie: 'sid=ben' })
    expect(privatePage.headers.get('cache-control')).toBe('private, no-store')
    await privatePage.text()
    expect(f.cache).not.toHaveBeenCalled()
    expect(await (await f.get()).text()).toBe(original)
    await vi.waitFor(() => expect(f.released).toHaveBeenCalledOnce())
    expect([...f.requests[2]!.headers]).toEqual([])
    expect(await (await f.get()).text()).toContain('Rivér 3')
  } finally {
    vi.useRealTimers()
  }
})

it('leaves the first successful conditional commit intact when an older stream finishes', async () => {
  const f = fixture(30)
  const old = await f.get()
  const winner = await (await f.get()).text()
  f.release()
  expect(await old.text()).toContain('Rivér 1')
  expect(winner).toContain('Rivér 2')
  expect(await (await f.get()).text()).toBe(winner)
  expect(f.writes).toHaveBeenCalledOnce()
})

it('delivers the shell before release and keeps an independent second visit out of the pending copy', async () => {
  const f = fixture()
  const reader = (await f.get()).body!.getReader()
  expect(new TextDecoder().decode((await reader.read()).value)).toContain('loading')
  expect(f.writes).not.toHaveBeenCalled()
  expect(await (await f.get()).text()).toContain('Rivér 2')
  await reader.cancel()
  await vi.waitFor(() => expect(f.stop).toHaveBeenCalledOnce())
  expect(await (await f.get()).text()).toContain('Rivér 2')
  expect(f.writes).toHaveBeenCalledOnce()
})

it.each(['cookie', 'invalid', 'failed'])('does not store a late %s even after recovery', async (mode) => {
  const f = fixture()
  const first = await f.get()
  f.release(mode)
  expect(await first.text()).toContain(mode === 'failed' ? 'recovered' : 'Rivér 1')
  expect(f.writes).not.toHaveBeenCalled()
  expect(await (await f.get()).text()).toContain('Rivér 2')
  expect(f.writes).toHaveBeenCalledOnce()
})

it.each(['cookie', 'invalid', 'failed'])(
  'reports late %s during preparation without replacing a newer copy',
  async (mode) => {
    const f = fixture(30)
    const pending = f.app.prerenderReport('https://x.test')
    try {
      await vi.waitFor(() => expect(f.requests).toHaveLength(1))
      expect(await (await f.get()).text()).toContain('Rivér 2')
    } finally {
      f.release(mode)
    }
    expect(await pending).toEqual([
      { path: '/', status: 'failed', reason: mode === 'failed' ? 'incomplete' : 'cookie' },
    ])
    expect(await (await f.get()).text()).toContain('Rivér 2')
    expect(f.writes).toHaveBeenCalledOnce()
  },
)

it('discards a pending read on abort even if the source returns done', async () => {
  const f = fixture()
  const abort = new AbortController()
  const reader = (await f.get({}, abort.signal)).body!.getReader()
  await reader.read()
  const pending = reader.read()
  abort.abort()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  await vi.waitFor(() => expect(f.stop).toHaveBeenCalledOnce())
  expect(f.writes).not.toHaveBeenCalled()
})

it('drains clean preparation and bypasses capture for private requests before and after it', async () => {
  const f = fixture()
  f.release()
  for (const stage of ['cold', 'warm']) {
    f.cache.mockClear()
    const session = await f.get({ cookie: 'sid=ada' })
    expect(session.headers.get('cache-control')).toBe('private, no-store')
    await session.text()
    await (await f.get({ 'x-skip': 'yes' })).text()
    expect(f.cache).not.toHaveBeenCalled()
    if (stage === 'cold') await f.app.prerender('https://x.test')
  }
  expect([...f.requests[2]!.headers]).toEqual([])
  expect(await (await f.get()).text()).toContain('Rivér 3')
  expect(f.writes).toHaveBeenCalledOnce()
})
