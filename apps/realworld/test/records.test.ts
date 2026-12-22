// Where the Identity Map lives under the router. Without a `store`, `startRouter` mounts every page in a new
// Store and disposes the old one with its records. With the app's one (`main.tsx`) the Article record that
// the hydrated article page fills from its loader's data, with no call, stays across pages.
// Node environment with a jsdom window installed below, as in article.test.ts (`node:sqlite`).
import { type AtomStore, makeAtomStore } from '@sleekstack/core'
import { defineRecord } from '@sleekstack/record'
import { handle, loader, type Navigation, router, routes, startRouter, useLoader } from '@sleekstack/router'
import { flush } from '@sleekstack/testing'
import { el, Store } from '@sleekstack/ui'
import { Cause, Effect, Exit, Layer, Option, Result, Schema } from 'effect'
const act = async <T>(f: () => T | Promise<T>): Promise<T> => await f()
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ArticleList } from '../modules/articles'
import { builtinEnvironments } from 'vitest/environments'
import { layOutRows } from './layout'

vi.hoisted(() => {
  process.env.CONDUIT_DB = ':memory:'
})

const { app } = await import('../server')
const { pages: realworld } = await import('../app')
const { AppLive, QueriesLive } = await import('../layers')
const { Article, ArticleAdapter } = await import('../modules/articles')
const { loadArticles } = await import('../modules/articles/application/record')
const { AccountRecord, ProfileRecord } = await import('../modules/identity')
const { stampLoad } = await import('@sleekstack/record')
const { CommentRecord } = await import('../modules/comments')
const { AccountAdapter } = await import('../modules/identity/domain/ports')
const { IdentityApi } = await import('virtual:sleek/rpc')
const { default: ServerServicesLive } = await import('virtual:sleek/server')
/** The browser's layer, as `main.tsx` composes it. */
const layer = Layer.provideMerge(Layer.mergeAll(AppLive, QueriesLive), ServerServicesLive)

const browser = await builtinEnvironments.jsdom.setup(globalThis, { jsdom: { url: 'http://conduit.test/' } })
layOutRows()
afterAll(() => browser.teardown(globalThis))

/** Every function the browser calls, by id. */
const calls = vi.fn<(id: string) => void>()
const onError = vi.fn()
beforeAll(() => {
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

const Probe = defineRecord('probe', { id: 'id', fields: { id: Schema.String, title: Schema.String } })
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

  it('the hydrated article page fills it from loader data with no call; /article -> / keeps it, and a revisit replaces it with the reloaded loader result', async () => {
    const slug = await post('Kept')
    const path = `/article/${slug}`
    const html = await (await app.fetch(new Request(new URL(path, location.origin)))).text()
    history.replaceState(null, '', path)
    document.body.innerHTML = `<div>${html}</div>`
    const store = makeAtomStore()
    const container = document.body.firstElementChild!
    await act(async () => void (nav = await startRouter(realworld, { container, layer, store, onError })))
    await flush()
    const filled = store.get(Article.atom(slug))
    expect([calls.mock.calls, Option.map(filled, (a) => [a.slug, a.title])]).toEqual([[], Option.some([slug, 'Kept'])])

    await act(() => nav!.navigate('/'))
    await flush()
    expect(store.get(Article.atom(slug))).toEqual(filled)
    // Another reader favorites it meanwhile: the record still holds the count the map was filled with.
    const other = await fn('IdentityApi.register', { username: `o${++n}`, email: `o${n}@x.io`, password: 'secret1' })
    await fn('ArticlesApi.favorite', { slug }, other.session)
    calls.mockClear()
    await act(() => nav!.navigate(path))
    await flush()
    expect(calls).toHaveBeenCalledWith('IdentityApi.current')
    expect(calls).toHaveBeenCalledWith('NotificationsApi.unread')
    expect(calls.mock.calls.filter(([id]) => /^(Articles|Comments)Api\./.test(id))).toEqual([
      ['ArticlesApi.readArticle'],
      ['CommentsApi.list'],
      ['ArticlesApi.recordView'],
    ])
    expect([Option.map(store.get(Article.atom(slug)), (a) => a.favoritesCount), heart()]).toEqual([Option.some(1), '1'])
  })

  it('a list fetch that started before a write was acknowledged does not overwrite its answer; a later one does', async () => {
    const author = { username: 'ann', bio: null, image: null, following: false }
    const article = {
      slug: 'raced',
      title: 't',
      description: 'd',
      body: 'b',
      tagList: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      favorited: false,
      favoritesCount: 0,
      author,
    }
    const store = makeAtomStore()
    const run = <A, E>(effect: Effect.Effect<A, E, Store>) =>
      Effect.runPromise(Effect.provideService(effect, Store, store))
    const favorited = () => Option.map(store.get(Article.atom('raced')), (a) => a.favorited)
    let answer!: (list: ArticleList) => void
    const loading = run(loadArticles(Effect.promise(() => new Promise<ArticleList>((r) => (answer = r)))))
    await run(Article.acknowledge({ ...article, favorited: true, favoritesCount: 1 }))
    answer({ articles: [article], articlesCount: 1 })
    await loading
    const older = favorited()
    await run(loadArticles(Effect.succeed({ articles: [article], articlesCount: 1 })))
    expect([older, favorited()]).toEqual([Option.some(true), Option.some(false)])
  })

  it('a loader result stamped before a write, entered late, keeps the write: two prefetches read after one favorite', async () => {
    const author = { username: 'ann', bio: null, image: null, following: false }
    const article = {
      slug: 'prefetched',
      title: 't',
      description: 'd',
      body: 'b',
      tagList: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      favorited: false,
      favoritesCount: 0,
      author,
    }
    const store = makeAtomStore()
    const run = <A, E>(effect: Effect.Effect<A, E, Store>) =>
      Effect.runPromise(Effect.provideService(effect, Store, store))
    const favorited = () => Option.map(store.get(Article.atom('prefetched')), (a) => a.favorited)
    const load = () => run(stampLoad(Effect.succeed({ articles: [article], articlesCount: 1 })))
    const first = await load()
    const second = await load()
    await run(Article.acknowledge({ ...article, favorited: true, favoritesCount: 1 }))
    await run(Article.enter(first, first.articles))
    await run(Article.enter(second, second.articles))
    const kept = favorited()
    const reloaded = await load()
    await run(Article.enter(reloaded, reloaded.articles))
    expect([kept, favorited()]).toEqual([Option.some(true), Option.some(false)])
  })

  it('a prefetch entered after a rename cannot restore the old slug or replace the new one', async () => {
    const store = makeAtomStore()
    const old = {
      slug: 'old',
      title: 'Old',
      description: 'd',
      body: 'b',
      tagList: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      favorited: false,
      favoritesCount: 0,
      author: { username: 'ann', bio: null, image: null, following: false },
    }
    const articles = [old, { ...old, slug: 'new' }, { ...old, slug: 'other' }]
    const loaded = await Effect.runPromise(stampLoad(Effect.succeed({ articles })))
    await Effect.runPromise(
      Effect.andThen(
        Article.acknowledge({ ...old, slug: 'new', title: 'Saved' }, { previous: old.slug }),
        Article.enter(loaded, articles),
      ).pipe(Effect.provideService(Store, store)),
    )
    const title = (slug: string) => Option.getOrUndefined(store.get(Article.atom(slug)))?.title
    expect(articles.map((a) => title(a.slug))).toEqual([undefined, 'Saved', 'Old'])
    await store.dispose()
  })

  it('a profile stamped before a follow, entered late, keeps the follow; one loaded after it replaces it', async () => {
    const ann = { username: 'ann', bio: null, image: null, following: false }
    const store = makeAtomStore()
    const run = <A, E>(effect: Effect.Effect<A, E, Store>) =>
      Effect.runPromise(Effect.provideService(effect, Store, store))
    const following = () => Option.map(store.get(ProfileRecord.atom('ann')), (p) => p.following)
    const load = () => run(stampLoad(Effect.succeed({ ...ann })))
    const first = await load()
    const second = await load()
    await run(ProfileRecord.acknowledge({ ...ann, following: true }))
    await run(ProfileRecord.enter(first, [first]))
    await run(ProfileRecord.enter(second, [second]))
    const kept = following()
    const reloaded = await load()
    await run(ProfileRecord.enter(reloaded, [reloaded]))
    expect([kept, following()]).toEqual([Option.some(true), Option.some(false)])
  })

  it('Settings evicts only accepted deletes and a late loader cannot refill them', async ({ onTestFinished }) => {
    const register = () => fn('IdentityApi.register', { username: `d${++n}`, email: `d${n}@x.io`, password: 'secret1' })
    const { session } = await register()
    const other = await register()
    const create = async (title: string) =>
      (await fn('ArticlesApi.create', { title, description: 'd', body: 'b', tagList: [] }, session)).value
    const gone = await create('Accepted')
    const kept = await create('Refused')
    const store = makeAtomStore()
    const articles = [gone, kept]
    const pending = await Effect.runPromise(stampLoad(Effect.succeed({ articles })))
    await Effect.runPromise(Effect.provideService(Article.enter(articles, articles), Store, store))
    const held = (slug: string) => Option.isSome(store.get(Article.atom(slug)))
    expect(articles.map((a) => held(a.slug))).toEqual([true, true])

    history.replaceState(null, '', '/settings')
    const response = await app.fetch(new Request(location.href, { headers: { cookie: session } }))
    document.body.innerHTML = `<div>${await response.text()}</div>`
    const request = globalThis.fetch
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation((path, init) => {
      const refused = String(path).endsWith('/ArticlesApi.delete') && JSON.parse(String(init?.body)).slug === kept.slug
      const headers = new Headers(init?.headers)
      headers.set('cookie', refused ? other.session : session)
      return request(path, { ...init, headers })
    })
    onTestFinished(() => {
      spy.mockRestore()
    })
    nav = await startRouter(realworld, { container: document.body.firstElementChild!, layer, store, onError })
    await flush()
    document.querySelector<HTMLInputElement>('.my-articles thead input')!.click()
    await flush()
    document.querySelector<HTMLFormElement>('.my-articles form')!.requestSubmit()
    await flush()
    expect(document.querySelector('.my-articles .error-messages li')?.textContent).toBe('article is not yours')
    expect(articles.map((a) => held(a.slug))).toEqual([false, true])
    await Effect.runPromise(Effect.provideService(Article.enter(pending, articles), Store, store))
    expect(articles.map((a) => held(a.slug))).toEqual([false, true])
  })

  it('find goes through the adapter over ArticlesApi: id is the slug, and an unknown slug fails typed NotFound', async () => {
    const slug = await post('Found')
    const store = makeAtomStore()
    const find = (id: string) =>
      Effect.runPromise(
        Effect.result(Article.find(id)).pipe(
          Effect.provide(Layer.provide(AppLive, ServerServicesLive)),
          Effect.provideService(Store, store),
        ),
      )
    expect(Result.map(await find(slug), (a) => [a.slug, a.title])).toEqual(Result.succeed([slug, 'Found']))
    expect(Result.mapError(await find('nope'), (e) => e._tag)).toEqual(Result.fail('NotFound'))
    await store.dispose()
  })

  it('creates, filters, edits and deletes through the Model without bypassing server authorization or changing Records', async ({
    onTestFinished,
  }) => {
    const username = `model${++n}`
    const user = await fn('IdentityApi.register', { username, email: `${username}@x.io`, password: 'secret1' })
    const store = makeAtomStore()
    let session = user.session
    const request = globalThis.fetch
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation((path, init) => {
      const headers = new Headers(init?.headers)
      if (session) headers.set('cookie', session)
      return request(path, { ...init, headers })
    })
    onTestFinished(async () => {
      spy.mockRestore()
      await store.dispose()
    })
    const run = <A, E>(effect: Effect.Effect<A, E, (typeof ArticleAdapter)['Identifier'] | Store>) =>
      Effect.runPromise(effect.pipe(Effect.provide(layer), Effect.provideService(Store, store)))

    const created = await run(Article.create({ title: 'Through the model', description: 'd', body: 'b' }))
    const record = Article.atom(created.slug)
    expect(store.get(record)).toEqual(Option.none())
    expect((await run(Article.where({ author: username, limit: 1 }))).articles).toEqual([created])
    expect((await run(Article.all())).articles).toContainEqual(created)
    expect(await run(Article.find(created.slug))).toEqual(created)

    const saved = await run(Article.update(created.slug, { body: 'edited' }))
    expect(store.get(record)).toEqual(Option.some(created))
    await run(Article.push(saved))
    session = ''
    expect((await run(Effect.flip(Article.delete(created.slug))))._tag).toBe('Unauthorized')
    expect(store.get(record)).toEqual(Option.some(saved))
    session = user.session
    await run(Article.delete(created.slug))
    expect((await run(Article.where({ author: username }))).articles).toEqual([])
    expect(store.get(record)).toEqual(Option.some(saved))
    await run(Article.evict(created.slug))
    expect(store.get(record)).toEqual(Option.none())
  })
})

describe('the Profile, Account and Comment records', () => {
  /** How `effect` ends with the app's adapters over `services`, in a new Store: its value, its failure's tag, or `'defect'`. */
  const outcome = async <A, E>(
    effect: Effect.Effect<A, E, Layer.Success<typeof AppLive> | Store>,
    services = ServerServicesLive,
  ) =>
    Exit.match(
      await Effect.runPromiseExit(
        effect.pipe(Effect.provide(Layer.provide(AppLive, services)), Effect.provideService(Store, makeAtomStore())),
      ),
      {
        onSuccess: (value): A | string => value,
        onFailure: (cause) =>
          Cause.hasDies(cause) ? 'defect' : (Cause.squash(cause) as { readonly _tag: string })._tag,
      },
    )
  const account = { email: 'ann@x.io', username: 'ann', bio: null, image: null }
  /** The Server Services, but `IdentityApi.current` answers ann with her token, as it does in process on the server. */
  const signedIn = Layer.merge(
    ServerServicesLive,
    Layer.succeed(IdentityApi, { current: () => Effect.succeed({ ...account, token: 'ann-token' }) } as never),
  )

  it('Profile find goes through IdentityApi.profile: keyed by username, and an unknown username fails typed NotFound', async () => {
    const name = `p${++n}`
    await fn('IdentityApi.register', { username: name, email: `${name}@x.io`, password: 'secret1' })
    const find = (id: string) => outcome(Effect.map(ProfileRecord.find(id), (p) => [p.username, p.following]))
    expect([await find(name), await find('nobody')]).toEqual([[name, false], 'NotFound'])
  })

  it('Account find answers the signed-in user only: another username fails NotFound, an anonymous viewer the typed Unauthorized', async () => {
    const find = (id: string, services?: typeof signedIn) =>
      outcome(
        Effect.map(AccountRecord.find(id), (a) => a.username),
        services,
      )
    expect([await find('ann', signedIn), await find('bob', signedIn), await find('ann')]).toEqual([
      'ann',
      'NotFound',
      'Unauthorized',
    ])
  })

  it('the token is absent from every Account record: neither the adapter wire nor the record keeps the one current carries', async () => {
    const wire = Effect.flatMap(AccountAdapter, (adapter) => adapter.find('ann'))
    expect(await outcome(Effect.all([wire, AccountRecord.find('ann')]), signedIn)).toEqual([account, account])
  })

  it('a Comment is filled by push, uses its numeric id and has no single read', async () => {
    const author = { username: 'ann', bio: null, image: null, following: false }
    const comment = {
      id: 7,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:01.001Z',
      body: 'b',
      author,
    }
    const store = makeAtomStore()
    await Effect.runPromise(Effect.provideService(CommentRecord.push(comment), Store, store))
    expect(store.get(CommentRecord.atom(7))).toEqual(Option.some(comment))
    expect('find' in CommentRecord).toBe(false)
    await store.dispose()
  })
})
