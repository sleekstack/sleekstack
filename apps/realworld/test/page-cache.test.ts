import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Cache, type CacheStore, databaseStore, memoryStore } from '@sleekstack/cache'
import { sqlite } from '@sleekstack/db'
import { Request as Incoming, start } from '@sleekstack/start'
import { Effect, ManagedRuntime } from 'effect'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

// Each app runtime opens a fresh database. Set the filename before importing server.ts.
vi.hoisted(() => {
  process.env.CONDUIT_DB = ':memory:'
})

const { SESSION } = await import('../server')
const { globalArticles, tagArticles } = await import('../app/_home')

const resolved = vi.fn()
const access = vi.fn()
const completed = vi.fn()
const gate = () => {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
const pauseFeed = (afterLoad = false) => {
  const first = globalArticles.first
  const original = first.load
  const started = gate()
  const resume = gate()
  const delay = Effect.promise(() => {
    Object.assign(first, { load: original })
    started.resolve()
    return resume.promise
  })
  Object.assign(first, { load: afterLoad ? Effect.tap(original, () => delay) : Effect.andThen(delay, original) })
  return {
    started: started.promise,
    release: () => {
      Object.assign(first, { load: original })
      resume.resolve()
    },
  }
}
const domains = { en: 'https://en.conduit.test', de: 'https://de.conduit.test' }
const makeApp = (origin?: string, mapped = false, pages?: CacheStore) =>
  start({
    ...(mapped && {
      localeDomains: domains,
      publicValues: { values: { PUBLIC_CONDUIT_URL: domains.en, PUBLIC_CONDUIT_DE_URL: domains.de }, transfer: {} },
    }),
    headers: [{ source: '/', requestHeaders: { 'X-Edition': 'partner' }, headers: { 'X-Conduit-Edition': 'partner' } }],
    bases: ['/de'],
    pageCache: {
      ...(origin && { origin }),
      ...(!mapped && { prerenderLocales: { en: '', de: '/de' } }),
      stale: 30,
      sessions: [SESSION],
      cache: Effect.map(
        Effect.tap(pages ? Effect.succeed(pages) : Cache, () => Effect.sync(resolved)),
        (store) => ({
          pageVersions: {
            read: (key, tags) => {
              access('read', key)
              return store.pageVersions!.read(key, tags)
            },
            commit: (key, revision, copy, owner) => {
              access('commit', key)
              return store
                .pageVersions!.commit(key, revision, copy, owner)
                .pipe(Effect.tap((stored) => Effect.sync(() => completed(key, stored))))
            },
            claim: (key, revision) =>
              store.pageVersions!.claim!(key, revision).pipe(
                Effect.tap((claim) => Effect.sync(() => access(claim.status, key))),
              ),
            renew: (owner) => store.pageVersions!.renew!(owner),
            release: (owner) => store.pageVersions!.release!(owner),
          },
          get: (key) => {
            access('get', key)
            return store.get(key)
          },
          set: (key, value, ttl, tags) => {
            access('set', key)
            return store.set(key, value, ttl, tags)
          },
        }),
      ),
    },
  })

let app: ReturnType<typeof makeApp>
beforeEach(() => {
  app = makeApp()
})
afterEach(() => {
  vi.useRealTimers()
})

const ORIGIN = 'http://conduit.test'

/** Calls Server Service method `id` from the app's own origin, as the viewer `cookie` holds. */
const call = async (id: string, input: unknown, cookie?: string, origin = ORIGIN) => {
  const response = await app.fetch(
    new Request(`${origin}/_sleek/fn/${id}`, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', ...(cookie && { cookie }) },
      body: JSON.stringify(input),
    }),
  )
  return response.headers.getSetCookie()[0]?.split(';')[0]
}

/** Registers `name`: their session cookie, as the browser sends it back. */
const register = async (name: string) =>
  (await call('IdentityApi.register', { username: name, email: `${name}@x.io`, password: 'secret1' }))!

const publish = (title: string, author: string) =>
  call('ArticlesApi.create', { title, description: 'd', body: 'b', tagList: ['travel'] }, author)

describe('page cache', () => {
  /** Each preview's favorite button (a login link when signed out): whether it shows favorited, and its count. */
  const previews = (body: string) =>
    Object.fromEntries(
      [
        ...body.matchAll(
          /<(?:button|a)[^>]*class="btn btn-sm pull-xs-right btn-(primary|outline-primary)"[^>]*><i class="ion-heart"><\/i> <!--sleek-t-->(\d+)<\/(?:button|a)>.*?<a href="(?:\/de)?\/article\/([\w-]+)"/g,
        ),
      ].map(([, style, count, slug]) => [slug!, { favorited: style === 'primary', count }]),
    )
  /** What a visitor sees on `path`: who the header names, the `viewer` loader and each article's favorited flag. */
  const visit = async (path: string, cookie?: string, partner = false, origin = ORIGIN) => {
    // The server's QueryClient drops a list a macrotask after its render (`gcTime: 0`); the in-memory database never
    // yields one between two requests.
    await new Promise((resolve) => setTimeout(resolve))
    access.mockClear()
    resolved.mockClear()
    const response = await app.fetch(
      new Request(`${origin}${path}`, {
        headers: { accept: 'text/html', ...(partner && { 'x-edition': 'partner' }), ...(cookie && { cookie }) },
      }),
    )
    expect(response.headers.get('x-conduit-edition')).toBe(partner && path === '/' ? 'partner' : null)
    const body = await response.text()
    if (cookie) {
      expect(resolved).not.toHaveBeenCalled()
      expect(access).not.toHaveBeenCalled()
    } else expect(access).toHaveBeenCalledWith('read', expect.any(String))
    const payload = JSON.parse(/data-sleek-hydrate[^>]*>(.*?)<\/script>/s.exec(body)![1]!)
    const loaders: Record<string, any> = payload.transfer.loaders
    const list = Object.values(loaders).find((v) => Array.isArray(v?.articles))
    const shown = previews(body)
    const neutral = new URL(path, origin).pathname.replace(/^\/de(?=\/|$)/, '') || '/'
    if (!cookie) {
      expect(body).toMatch(/class="nav-link" href="(?:\/de)?\/login"/)
      expect(body).not.toContain('ada@x.io')
      expect(body).not.toContain('ben@x.io')
    }
    return {
      cacheControl: response.headers.get('cache-control'),
      header: /<a class="nav-link" href="(?:\/de)?\/profile\/(\w+)">/.exec(body)?.[1] ?? null,
      viewer: loaders[JSON.stringify(['viewer', neutral])]?.username ?? null,
      favorited: Object.fromEntries(list.articles.map((a: any) => [a.slug, a.favorited])),
      shownFavorited: Object.fromEntries(Object.entries(shown).map(([slug, p]) => [slug, p.favorited])),
      shownCount: (slug: string) => shown[slug]?.count,
      body,
    }
  }
  const only = (favorited: Record<string, boolean>, slugs: ReadonlyArray<string>) =>
    Object.fromEntries(slugs.map((s) => [s, favorited[s]]))

  it.each(['en', 'de'] as const)('isolates mapped feeds before and after publication, %s first', async (first) => {
    app = makeApp(domains.en, true)
    const order = [first, first === 'en' ? 'de' : 'en'] as const
    const sessions = new Map<string, string>()
    for (const name of ['writer', 'ada', 'ben']) {
      const credentials = { email: `${name}@x.io`, password: 'secret1' }
      await call('IdentityApi.register', { username: name, ...credentials }, undefined, domains.en)
      for (const origin of Object.values(domains)) {
        const cookie = await call('IdentityApi.login', credentials, undefined, origin)
        expect(cookie).toBeTruthy()
        sessions.set(origin + name, cookie!)
      }
    }
    const post = (title: string) =>
      call(
        'ArticlesApi.create',
        { title, description: 'd', body: 'b', tagList: ['travel'] },
        sessions.get(domains.en + 'writer'),
        domains.en,
      )
    await post('River')
    await call('ArticlesApi.favorite', { slug: 'river' }, sessions.get(domains.de + 'ada'), domains.de)
    for (const published of [false, true]) {
      if (published) await post('Lake')
      for (const locale of order) {
        const origin = domains[locale]
        for (const name of [null, 'ada', 'ben']) {
          const cookie = name ? sessions.get(origin + name) : undefined
          const seen = await visit('/', cookie, false, origin)
          expect(seen.body).toContain(locale === 'de' ? 'Startseite' : 'Global Feed')
          expect(seen.body).toContain('href="/article/river"')
          expect([seen.header, seen.viewer]).toEqual([name, name])
          expect([seen.favorited.river, seen.shownFavorited.river]).toEqual([name === 'ada', name === 'ada'])
          expect([Object.hasOwn(seen.favorited, 'lake'), Object.hasOwn(seen.shownFavorited, 'lake')]).toEqual([
            published,
            published,
          ])
          if (cookie) expect(seen.cacheControl).toBe('private, no-store')
          else {
            for (const secret of sessions.values())
              expect(seen.body).not.toContain(secret.slice(secret.indexOf('=') + 1))
            expect(seen.body).not.toMatch(/\/profile\/(ada|ben)/)
            expect((await visit('/', undefined, false, origin)).body).toBe(seen.body)
            expect(access).not.toHaveBeenCalledWith('commit', expect.anything())
          }
        }
        for (const path of ['/?a=1&a=2', '/?a=2&a=1', '/tag/travel?tag=a&tag=b']) {
          const { body, favorited } = await visit(path, undefined, false, origin)
          expect(body).toContain(locale === 'de' ? 'Startseite' : 'Home')
          expect(body.includes('href="/article/lake"')).toBe(published)
          expect(Object.hasOwn(favorited, 'lake')).toBe(published)
          expect(body).toContain(`${path.replaceAll('&', '&amp;')}"`)
        }
      }
    }
  })

  it.each(['en', 'de'] as const)('never commits a cancelled %s stream or blocks the other host', async (locale) => {
    app = makeApp(undefined, true)
    const origin = domains[locale]
    const other = locale === 'de' ? domains.en : domains.de
    const held = pauseFeed()
    completed.mockClear()
    try {
      const reader = (await app.fetch(new Request(origin))).body!.getReader()
      const shell = new TextDecoder().decode((await reader.read()).value)
      expect(shell).toContain(locale === 'de' ? 'Startseite' : 'Home')
      await held.started
      const independent = await visit('/', undefined, false, other)
      expect(independent.body).toContain(locale === 'de' ? 'Global Feed' : 'Alle Artikel')
      await reader.cancel()
    } finally {
      held.release()
    }
    expect(completed).toHaveBeenCalledTimes(1)
    expect(completed).toHaveBeenCalledWith(expect.stringContaining(other), true)
    await visit('/', undefined, false, origin)
    expect(completed).toHaveBeenCalledWith(expect.stringContaining(origin), true)
  })

  it('varies only the outgoing Home response and shares German tag bytes across choices', async () => {
    const author = await register('languagewriter')
    await publish('River', author)
    const read = async (path: string, locale: string) => {
      access.mockClear()
      const response = await app.fetch(new Request(ORIGIN + path, { headers: { cookie: `conduit_lang=${locale}` } }))
      expect(response.headers.has('set-cookie')).toBe(false)
      if (path.startsWith('/?')) {
        expect(response.headers.get('cache-control')).toBe('private, no-store')
        expect(response.headers.get('vary')?.toLowerCase().split(/, */)).toEqual(
          expect.arrayContaining(['cookie', 'accept-language', 'sec-fetch-site']),
        )
      }
      if (response.status === 302) expect(access).not.toHaveBeenCalled()
      else expect(access).toHaveBeenCalledWith('read', expect.any(String))
      return response.text()
    }
    await read('/?a=1', 'de')
    await read('/?a=1', 'en')
    await read('/?a=1&__sleek_lang=en', 'de')
    expect(access).not.toHaveBeenCalledWith('commit', expect.anything())
    for (const [first, second] of [
      ['en', 'de'],
      ['de', 'en'],
    ] as const) {
      if (first === 'de') await publish('Changed', author)
      const german = await read('/de/tag/travel', first)
      const again = await read('/de/tag/travel', second)
      expect(access).not.toHaveBeenCalledWith('commit', expect.anything())
      const loaders = (body: string) =>
        JSON.parse(/data-sleek-hydrate[^>]*>(.*?)<\/script>/s.exec(body)![1]!).transfer.loaders
      expect(loaders(again)).toEqual(loaders(german))
      expect(again).toBe(german)
      expect(german.includes('Changed')).toBe(first === 'de')
      expect(german).not.toContain('conduit_lang')
    }
  })

  it('replaces warm article links on rename across both language paths', async () => {
    const writer = await register('writer')
    const reader = await register('reader')
    await publish('Original', writer)
    const paths = ['/', '/tag/travel', '/de', '/de/tag/travel']
    for (const path of paths) expect((await visit(path)).shownFavorited).toHaveProperty('original')
    await call('ArticlesApi.update', { slug: 'original', article: { title: 'Renamed' } }, writer)
    for (const path of paths)
      for (const session of [undefined, writer, reader]) {
        const page = await visit(path, session)
        expect(page.shownFavorited).toEqual({ renamed: false })
        expect(page.favorited).toEqual({ renamed: false })
        if (session) expect(page.cacheControl).toBe('private, no-store')
      }
  })

  it('signed-out visitors share the home and a tag page until revalidated; each signed-in viewer gets their own', async () => {
    const amy = await register('amy')
    const bob = await register('bob')
    const post = (title: string) =>
      call('ArticlesApi.create', { title, description: 'd', body: 'b', tagList: ['cached'] }, amy)
    await post('Cached one')
    await post('Cached two')
    await call('ArticlesApi.favorite', { slug: 'cached-one' }, amy)
    await call('ArticlesApi.favorite', { slug: 'cached-two' }, bob)

    // A signed-in viewer comes first each time: their render must never become the shared one.
    const expectVisitors = async (path: string, slugs: ReadonlyArray<string>, bobLikes: ReadonlyArray<string>) => {
      const as = async (
        cookie: string | undefined,
        who: string | null,
        liked: ReadonlyArray<string>,
        partner = false,
      ) => {
        const seen = await visit(path, cookie, partner)
        expect(seen.body.match(/class="sidebar"/g)).toHaveLength(1)
        expect(seen.body.includes('class="selected-tag"')).toBe(path === '/tag/cached')
        if (path === '/tag/cached') expect(seen.body).toContain('#cached</p>')
        const want = Object.fromEntries(slugs.map((s) => [s, liked.includes(s)]))
        const { shownCount: _, body: _body, ...rest } = seen
        expect({
          ...rest,
          favorited: only(seen.favorited, slugs),
          shownFavorited: only(seen.shownFavorited, slugs),
        }).toEqual({
          cacheControl: cookie || path === '/' ? 'private, no-store' : null,
          header: who,
          viewer: who,
          favorited: want,
          shownFavorited: want,
        })
      }
      await as(amy, 'amy', ['cached-one'], true)
      await as(undefined, null, [], true)
      await as(bob, 'bob', bobLikes)
      await as(undefined, null, [])
      await as(undefined, null, [], true)
      await as(undefined, null, [])
    }
    for (const path of ['/', '/tag/cached']) await expectVisitors(path, ['cached-one', 'cached-two'], ['cached-two'])

    // A favorite: signed-in viewers see the new count at once; signed-out visitors keep the shared page.
    await call('ArticlesApi.favorite', { slug: 'cached-one' }, bob)
    const countOn = async (path: string, cookie?: string) => (await visit(path, cookie)).shownCount('cached-one')
    for (const path of ['/', '/tag/cached']) expect([await countOn(path, amy), await countOn(path)]).toEqual(['2', '1'])

    // Publishing revalidates the home page and the article's tag pages: the next signed-out render is fresh.
    await post('Cached three')
    for (const path of ['/', '/tag/cached']) {
      expect(await countOn(path)).toBe('2')
      await expectVisitors(path, ['cached-one', 'cached-two', 'cached-three'], ['cached-one', 'cached-two'])
    }
  })

  it('serves ten old River responses during one refresh, then replaces markup and Loader data together', async () => {
    const author = await register('riverwriter')
    await publish('River', author)
    vi.useFakeTimers({ toFake: ['Date'] })
    const start = Date.now()
    const read = async (path = '/') => (await app.fetch(new Request(ORIGIN + path))).text()
    const count = (body: string) => {
      const payload = JSON.parse(/data-sleek-hydrate[^>]*>(.*?)<\/script>/s.exec(body)![1]!)
      const list = Object.values<any>(payload.transfer.loaders).find((v) => v?.articles)
      return [previews(body).river?.count, list.articles.find((a: any) => a.slug === 'river').favoritesCount]
    }
    const home = await read()
    expect(count(home)).toEqual(['0', 0])
    await read('/tag/travel')
    access.mockClear()
    completed.mockClear()
    vi.setSystemTime(start + 59_000)
    expect(await read()).toBe(home)
    expect(access).not.toHaveBeenCalledWith('owned', expect.anything())
    const held = pauseFeed()
    try {
      vi.setSystemTime(start + 60_000)
      const results = await Promise.all(Array.from({ length: 10 }, () => read()))
      expect(results.every((result) => result === home)).toBe(true)
      await held.started
      expect(access.mock.calls.filter(([op]) => op === 'owned')).toHaveLength(1)
      await read('/tag/travel')
      await vi.waitFor(() => expect(completed).toHaveBeenCalledTimes(1))
      await call('ArticlesApi.favorite', { slug: 'river' }, author)
      held.release()
      await vi.waitFor(() => expect(completed).toHaveBeenCalledTimes(2))
      expect(count(await read())).toEqual(['1', 1])
    } finally {
      held.release()
      vi.useRealTimers()
    }
  })

  it('publishing Lake invalidates all Home and travel variants before a paused result returns', async () => {
    const author = await register('publisher')
    await publish('River', author)
    vi.useFakeTimers({ toFake: ['Date'] })
    const start = Date.now()
    const variants = [ORIGIN, 'https://other.test'].flatMap((origin) =>
      ['', '/de'].flatMap((base) =>
        ['/', '/tag/travel'].flatMap((path) =>
          ['', '?ref=x&tag=a&tag=b'].map((search) => origin + base + path + search),
        ),
      ),
    )
    const read = async (url: string) => {
      await new Promise((resolve) => setTimeout(resolve))
      return (await app.fetch(new Request(url))).text()
    }
    for (const url of variants) expect(await read(url)).toContain('/article/river')
    const held = pauseFeed(true)
    try {
      vi.setSystemTime(start + 60_000)
      expect(await read(variants[0]!)).not.toContain('/article/lake')
      await held.started

      vi.setSystemTime(start + 70_000)
      await publish('Lake', author)
      for (const url of variants) expect(await read(url)).toContain('/article/lake')
      completed.mockClear()
      held.release()
      await vi.waitFor(() => expect(completed).toHaveBeenCalledWith(expect.any(String), false))
      for (const url of variants) expect(await read(url)).toContain('/article/lake')
    } finally {
      held.release()
    }
  })

  it.each(['https://east.example', 'https://west.example'])(
    'uses %s instead of the incoming Host in the shared variant',
    async (origin) => {
      app = makeApp(origin)
      access.mockClear()
      for (const host of ['one.test', 'two.test']) {
        const page = await app.fetch(new Request(`https://${host}/de?x=b&x=a`))
        expect(await page.text()).not.toContain('data-sleek-public')
      }
      const key = JSON.stringify(['page:1', origin, 'de', '/de', '?x=b&x=a'])
      expect(access.mock.calls).toEqual([
        ['read', key],
        ['commit', key],
        ['read', key],
      ])
    },
  )

  it('bypasses shared reads and writes even for an unmatched attempt before and after revalidation', async () => {
    const ada = await register('ada')
    const ben = await register('ben')
    for (const stage of ['before', 'after']) {
      if (stage === 'after') await publish('Changed', ada)
      expect((await visit('/')).viewer).toBeNull()
      for (const [cookie, name] of [
        [ada, 'ada'],
        [ben, 'ben'],
        ['', null],
      ] as const) {
        access.mockClear()
        const response = await app.fetch(new Request(`${ORIGIN}/?attempt=forged`, { headers: { cookie } }))
        expect(response.headers.get('cache-control')).toBe('private, no-store')
        const html = await response.text()
        expect(access).not.toHaveBeenCalled()
        expect(/class="nav-link" href="\/profile\/(\w+)"/.exec(html)?.[1] ?? null).toBe(name)
        expect(html).not.toContain('password-error')
      }
      expect((await visit('/')).viewer).toBeNull()
    }
  })

  it.each(['public first', 'Session first'])(
    'isolates Ada, Ben and public reads in both languages: %s',
    async (order) => {
      app = makeApp('https://east.example')
      const author = await register('writer')
      const ada = await register('ada')
      const ben = await register('ben')
      await publish('River', author)
      await call('ArticlesApi.favorite', { slug: 'river' }, ada)
      const visitors = [
        [ada, 'ada'],
        [ben, 'ben'],
        [undefined, null],
      ] as const
      for (const base of ['', '/de']) {
        for (const stage of [0, 1]) {
          if (stage) await publish(base ? 'German update' : 'English update', author)
          for (const path of ['/', '/tag/travel']) {
            for (const [cookie, name] of order === 'Session first' ? visitors : [...visitors].reverse()) {
              const seen = await visit(base + path, cookie)
              expect([seen.header, seen.viewer]).toEqual([name, name])
              if (!cookie) expect(access).toHaveBeenCalledWith('read', expect.stringContaining('https://east.example'))
              expect(seen.cacheControl).toBe(cookie || base + path === '/' ? 'private, no-store' : null)
              expect([seen.favorited.river, seen.shownFavorited.river]).toEqual([name === 'ada', name === 'ada'])
              if (!cookie) {
                for (const secret of [
                  ada,
                  ben,
                  ada.slice(ada.indexOf('=') + 1),
                  ben.slice(ben.indexOf('=') + 1),
                  '/profile/ada',
                  '/profile/ben',
                ])
                  expect(seen.body).not.toContain(secret)
              }
            }
          }
        }
      }
    },
  )

  const feeds = ['/', '/de', '/tag/travel', '/de/tag/travel']
  it.each(['prepared', 'live'])('releases the SQLite read before a %s render', async (mode) => {
    const dir = mkdtempSync(join(tmpdir(), 'conduit-prerender-'))
    const filename = join(dir, 'cache.db')
    const runtime = ManagedRuntime.make(sqlite({ filename }))
    onTestFinished(async () => {
      await runtime.dispose()
      rmSync(dir, { recursive: true, force: true })
    })
    const store = await runtime.runPromise(databaseStore)
    app = makeApp(ORIGIN, false, store)
    await visit('/?warm=1')
    const held = pauseFeed(true)
    completed.mockClear()
    const pending =
      mode === 'prepared'
        ? app.prerenderReport(ORIGIN)
        : app.fetch(new Request(ORIGIN)).then((response) => response.text())
    try {
      await held.started
      await Effect.runPromise(
        Effect.gen(function* () {
          const other = yield* databaseStore
          const key = JSON.stringify(['page:1', ORIGIN, 'en', '/', '?warm=1'])
          expect((yield* other.get(key))._tag).toBe('Some')
          yield* other.invalidate('page:/')
        }).pipe(Effect.provide(sqlite({ filename })), Effect.timeout('2 seconds')),
      )
    } finally {
      held.release()
    }
    await pending
    const key = JSON.stringify(['page:1', ORIGIN, 'en', '/', ''])
    expect(completed).toHaveBeenCalledWith(key, false)
    expect((await runtime.runPromise(store.get(key)))._tag).toBe('None')
  })

  it.each(['prepared', 'live'])('publication beats a delayed %s German tag render', async (mode) => {
    completed.mockClear()
    const writer = await register('writer')
    await publish('River', writer)
    const path = '/de/tag/travel'
    const queries = ['?a=1&a=2', '?a=2&a=1'].map((query) => path + query)
    for (const url of [...queries, '/de/tag/other']) await visit(url)
    const loaded = gate()
    const resume = gate()
    const first = tagArticles.first
    const original = first.load
    Object.assign(first, {
      load: Effect.tap(original, () =>
        Effect.gen(function* () {
          const request = yield* Incoming
          if (request.url !== ORIGIN + path) return
          Object.assign(first, { load: original })
          loaded.resolve()
          yield* Effect.promise(() => resume.promise)
        }),
      ),
    })
    const pending =
      mode === 'prepared'
        ? app.prerenderReport(ORIGIN)
        : app.fetch(new Request(ORIGIN + path)).then((response) => response.text())
    const check = async () => {
      for (const url of [...feeds, ...queries]) {
        const seen = await visit(url)
        expect(seen.shownFavorited).toHaveProperty('lake')
        expect(seen.favorited).toHaveProperty('lake')
      }
      await visit('/de/tag/other')
      expect(access).not.toHaveBeenCalledWith('commit', expect.anything())
    }
    try {
      await loaded.promise

      await publish('Lake', writer)
      await check()
    } finally {
      Object.assign(first, { load: original })
      resume.resolve()
    }
    const report = await pending
    if (mode === 'prepared') expect(report).toContainEqual({ path, status: 'failed', reason: 'invalidated' })
    expect(completed).toHaveBeenCalledWith(JSON.stringify(['page:1', ORIGIN, 'de', path, '']), false)
    await check()
  })

  it('does not replace a newer in-memory feed after invalidation', async () => {
    const store = memoryStore()
    app = makeApp(ORIGIN, false, store)
    const held = pauseFeed(true)
    const pending = app.prerenderReport(ORIGIN)
    try {
      await held.started
      await Effect.runPromise(store.invalidate('page:/'))
      await visit('/')
    } finally {
      held.release()
    }
    expect(await pending).toContainEqual({ path: '/', status: 'failed', reason: 'invalidated' })
    await visit('/')
    expect(access).not.toHaveBeenCalledWith('commit', expect.anything())
  })

  it.each([true, false])('reuses four prepared feeds with correct reader state, anonymous first: %s', async (first) => {
    const writer = await register('writer')
    const ada = await register('ada')
    const ben = await register('ben')
    await publish('River', writer)
    await call('ArticlesApi.favorite', { slug: 'river' }, ada)
    const visitors = [
      [undefined, null],
      [ada, 'ada'],
      [ben, 'ben'],
    ] as const
    for (const changed of [false, true]) {
      if (changed) await publish('Lake', writer)
      completed.mockClear()
      expect(await app.prerenderReport(ORIGIN)).toEqual(
        expect.arrayContaining(feeds.map((path) => ({ path, status: 'stored' }))),
      )
      expect(completed).toHaveBeenCalledTimes(4)
      for (const path of first ? feeds : [...feeds].reverse()) {
        for (const [cookie, name] of first ? visitors : [...visitors].reverse()) {
          const seen = await visit(path, cookie)
          expect([seen.header, seen.viewer]).toEqual([name, name])
          expect([seen.shownFavorited.river, seen.favorited.river]).toEqual([name === 'ada', name === 'ada'])
          expect(seen.body).toContain(`href="${path.startsWith('/de') ? '/de' : ''}/article/river"`)
          expect(Object.hasOwn(seen.favorited, 'lake')).toBe(changed)
          if (cookie) expect(seen.cacheControl).toBe('private, no-store')
          else for (const secret of [ada, ben]) expect(seen.body).not.toContain(secret.split('=')[1])
        }
      }
      expect(completed).toHaveBeenCalledTimes(4)
    }
  })

  it("prerender renders the popular tags' pages signed out into the cache", async () => {
    const author = await register('pre')
    await call('ArticlesApi.create', { title: 'Prerendered', description: 'd', body: 'b', tagList: ['early'] }, author)
    const paths = await app.prerender(ORIGIN)
    expect(paths).toContain('/tag/early')
    // The page is served as prerendered: a favorite since then is not on it yet.
    await call('ArticlesApi.favorite', { slug: 'prerendered' }, author)
    expect([
      (await visit('/tag/early')).shownCount('prerendered'),
      (await visit('/tag/early', author)).shownCount('prerendered'),
    ]).toEqual(['0', '1'])
  })
})
