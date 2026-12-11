import { describe, expect, it, vi } from 'vitest'

// One in-memory database for this file, set before `server.ts` reads it.
vi.hoisted(() => {
  process.env.CONDUIT_DB = ':memory:'
})

const { app } = await import('../server')

const ORIGIN = 'http://conduit.test'

/** Calls Server Service method `id` from the app's own origin, as the viewer `cookie` holds. */
const call = async (id: string, input: unknown, cookie?: string) => {
  const response = await app.fetch(
    new Request(`${ORIGIN}/_sleek/fn/${id}`, {
      method: 'POST',
      headers: { origin: ORIGIN, 'content-type': 'application/json', ...(cookie && { cookie }) },
      body: JSON.stringify(input),
    }),
  )
  return response.headers.getSetCookie()[0]?.split(';')[0]
}

/** Registers `name`: their session cookie, as the browser sends it back. */
const register = async (name: string) =>
  (await call('IdentityApi.register', { username: name, email: `${name}@x.io`, password: 'secret1' }))!

describe('page cache', () => {
  /** Each preview's favorite button (a login link when signed out): whether it shows favorited, and its count. */
  const previews = (body: string) =>
    Object.fromEntries(
      [
        ...body.matchAll(
          /<(?:button|a)[^>]*class="btn btn-sm pull-xs-right btn-(primary|outline-primary)"[^>]*><i class="ion-heart"><\/i> <!--sleek-t-->(\d+)<\/(?:button|a)>.*?<a href="\/article\/([\w-]+)"/g,
        ),
      ].map(([, style, count, slug]) => [slug!, { favorited: style === 'primary', count }]),
    )
  /** What a visitor sees on `path`: who the header names, the `viewer` loader and each article's favorited flag. */
  const visit = async (path: string, cookie?: string) => {
    // The server's QueryClient drops a list a macrotask after its render (`gcTime: 0`); the in-memory database never
    // yields one between two requests.
    await new Promise((resolve) => setTimeout(resolve))
    const response = await app.fetch(
      new Request(`${ORIGIN}${path}`, { headers: { accept: 'text/html', ...(cookie && { cookie }) } }),
    )
    const body = await response.text()
    const payload = JSON.parse(/data-sleek-hydrate[^>]*>(.*?)<\/script>/s.exec(body)![1]!)
    const loaders: Record<string, any> = payload.transfer.loaders
    const list = Object.values(loaders).find((v) => Array.isArray(v?.articles))
    const shown = previews(body)
    return {
      cacheControl: response.headers.get('cache-control'),
      header: /<a class="nav-link" href="\/profile\/(\w+)">/.exec(body)?.[1] ?? null,
      viewer: loaders[JSON.stringify(['viewer', path])]?.username ?? null,
      favorited: Object.fromEntries(list.articles.map((a: any) => [a.slug, a.favorited])),
      shownFavorited: Object.fromEntries(Object.entries(shown).map(([slug, p]) => [slug, p.favorited])),
      shownCount: (slug: string) => shown[slug]?.count,
    }
  }
  const only = (favorited: Record<string, boolean>, slugs: ReadonlyArray<string>) =>
    Object.fromEntries(slugs.map((s) => [s, favorited[s]]))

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
      const as = async (cookie: string | undefined, who: string | null, liked: ReadonlyArray<string>) => {
        const seen = await visit(path, cookie)
        const want = Object.fromEntries(slugs.map((s) => [s, liked.includes(s)]))
        const { shownCount: _, ...rest } = seen
        expect({
          ...rest,
          favorited: only(seen.favorited, slugs),
          shownFavorited: only(seen.shownFavorited, slugs),
        }).toEqual({
          cacheControl: cookie ? 'private, no-store' : null,
          header: who,
          viewer: who,
          favorited: want,
          shownFavorited: want,
        })
      }
      await as(amy, 'amy', ['cached-one'])
      await as(undefined, null, [])
      await as(bob, 'bob', bobLikes)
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
