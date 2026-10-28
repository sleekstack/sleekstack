// Where the Identity Map lives under the router (fn-72 R1). Without a `store`, `startRouter` mounts every page in a new
// Store and disposes the old one with its records. With the app's one (`main.tsx`, ADR 0058) the Article record that
// the hydrated article page fills from its loader's data, with no call, stays across pages.
// Node environment with a jsdom window installed below, as in article.test.ts (`node:sqlite`).
import { type AtomStore, makeAtomStore } from '@sleekstack/core'
import { defineRecord } from '@sleekstack/model'
import { handle, loader, type Navigation, router, routes, startRouter, useLoader } from '@sleekstack/router'
import { flush } from '@sleekstack/testing'
import { el, Store } from '@sleekstack/ui'
import { Effect, Either, Layer, Option, Schema } from 'effect'
import { act } from 'react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { builtinEnvironments } from 'vitest/environments'

vi.hoisted(() => {
  process.env.CONDUIT_DB = ':memory:'
})

const { app } = await import('../server/app')
const { pages: realworld } = await import('../src/app')
const { AppLive, QueriesLive } = await import('../src/layers')
const { ArticleRecord } = await import('../src/modules/articles')
const { default: ServerServicesLive } = await import('virtual:sleek/server')
/** The browser's layer, as `main.tsx` composes it. */
const layer = Layer.provideMerge(Layer.mergeAll(AppLive, QueriesLive), ServerServicesLive)

const browser = await builtinEnvironments.jsdom.setup(globalThis, { jsdom: { url: 'http://conduit.test/' } })
afterAll(() => browser.teardown(globalThis))

/** Every function the browser calls, by id. */
const calls = vi.fn<(id: string) => void>()
const onError = vi.fn()
beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  window.scrollTo = vi.fn() as never
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input, location.href)
    calls(url.pathname.replace('/_sleek/fn/', ''))
    const headers = new Headers(init.headers)
    headers.set('origin', location.origin)
    return app.fetch(new Request(url, { ...init, headers }))
  })
})

let nav: Navigation | undefined
afterEach(async () => {
  await act(async () => void (await nav?.dispose()))
  nav = undefined
  calls.mockClear()
  expect(onError).not.toHaveBeenCalled()
})

/** Calls Server Service method `id` straight on the app, as `session`'s holder; returns its value. */
const fn = async (id: string, input: unknown, session = '') => {
  const response = await app.fetch(
    new Request(new URL(`/_sleek/fn/${id}`, location.origin), {
      method: 'POST',
      headers: { origin: location.origin, 'content-type': 'application/json', ...(session && { cookie: session }) },
      body: JSON.stringify(input),
    }),
  )
  const result = await response.json()
  expect([response.status, result._tag]).toEqual([200, 'Success'])
  return { session: response.headers.getSetCookie()[0]?.split(';')[0] ?? session, value: result.value }
}
let n = 0
/** A new article by a new user; returns its slug. */
const post = async (title: string) => {
  const name = `r${++n}`
  const { session } = await fn('IdentityApi.register', { username: name, email: `${name}@x.io`, password: 'secret1' })
  return (await fn('ArticlesApi.create', { title, description: 'd', body: 'b', tagList: [] }, session)).value
    .slug as string
}

const Probe = defineRecord('probe', { fields: { id: Schema.String, title: Schema.String } })
let loads = 0
const title = loader(
  'title',
  Schema.String,
  Effect.sync(() => `title ${++loads}`),
)
/** The Store each page render ran in, and what the map held for `x` there. */
const seen: Array<{ store: AtomStore; held: Option.Option<{ title: string }> }> = []
const pages = router({
  table: routes({ a: '/a', b: '/b' }),
  pages: {
    // Fills the map from its loader's data, as the article page would.
    a: {
      loaders: [title],
      render: () =>
        Effect.gen(function* () {
          yield* Probe.push({ id: 'x', title: yield* useLoader(title) })
          const store = yield* Store
          seen.push({ store, held: store.get(Probe.atom('x')) })
          return el('p', {}, 'a')
        }),
    },
    b: {
      render: () =>
        Effect.gen(function* () {
          const store = yield* Store
          seen.push({ store, held: store.get(Probe.atom('x')) })
          return el('p', {}, 'b')
        }),
    },
  },
  notFound: () => Effect.succeed(el('p', {}, 'not found')),
})

describe('the Identity Map under the router', () => {
  it('without a store, lives for one page: hydration fills it from loader data with no call, a navigation starts an empty one', async () => {
    history.replaceState(null, '', '/a')
    const html = await (await handle(pages, new Request(new URL('/a', location.origin)))).text()
    expect(loads).toBe(1)
    seen.length = 0
    document.body.innerHTML = `<div>${html}</div>`
    await act(async () => void (nav = await startRouter(pages, { container: document.body.firstElementChild! })))
    // Hydrated: the server's loader result reaches the client map through the transfer payload, without a call.
    expect([loads, seen[0]?.held]).toEqual([1, Option.some({ id: 'x', title: 'title 1' })])

    await act(() => nav!.navigate('/b'))
    expect(seen[1]?.held).toEqual(Option.none())
    await act(() => nav!.navigate('/a'))
    expect(loads).toBe(2)

    const stores = new Set(seen.map((s) => s.store))
    expect([seen.length, stores.size]).toEqual([3, 3])
  })
})

describe('the Article record with the app Store', () => {
  const heart = () => document.querySelector('.article-meta .ion-heart')!.parentElement!.textContent!.trim()

  it('the hydrated article page fills it from loader data with no call; /article -> / -> /article keeps it, and the page reads the map, not the reloaded loader', async () => {
    const slug = await post('Kept')
    const path = `/article/${slug}`
    const html = await (await app.fetch(new Request(new URL(path, location.origin)))).text()
    history.replaceState(null, '', path)
    document.body.innerHTML = `<div>${html}</div>`
    const store = makeAtomStore()
    const container = document.body.firstElementChild!
    await act(async () => void (nav = await startRouter(realworld, { container, layer, store, onError })))
    await flush()
    const filled = store.get(ArticleRecord.atom(slug))
    expect([calls.mock.calls, Option.map(filled, (a) => [a.id, a.title])]).toEqual([[], Option.some([slug, 'Kept'])])

    await act(() => nav!.navigate('/'))
    await flush()
    expect(store.get(ArticleRecord.atom(slug))).toEqual(filled)
    // A newer value, as a favorite on another page would push; the loader's reload on the way back must not replace it.
    const pushed = { ...Option.getOrThrow(filled), favoritesCount: 9 }
    await Effect.runPromise(Effect.provideService(ArticleRecord.push(pushed), Store, store))
    calls.mockClear()
    await act(() => nav!.navigate(path))
    await flush()
    // The router reloads the route's loaders (the layout's `viewer` too) on every navigation; the record is not fetched.
    expect(calls.mock.calls).toEqual([['IdentityApi.current'], ['ArticlesApi.get'], ['CommentsApi.list']])
    expect([store.get(ArticleRecord.atom(slug)), heart()]).toEqual([Option.some(pushed), '9'])
  })

  it('find goes through the adapter over ArticlesApi: id is the slug, and an unknown slug fails typed NotFound', async () => {
    const slug = await post('Found')
    const store = makeAtomStore()
    const find = (id: string) =>
      Effect.runPromise(
        Effect.either(ArticleRecord.find(id)).pipe(
          Effect.provide(Layer.provide(AppLive, ServerServicesLive)),
          Effect.provideService(Store, store),
        ),
      )
    expect(Either.map(await find(slug), (a) => [a.id, a.title])).toEqual(Either.right([slug, 'Found']))
    expect(Either.mapLeft(await find('nope'), (e) => e._tag)).toEqual(Either.left('NotFound'))
  })
})
