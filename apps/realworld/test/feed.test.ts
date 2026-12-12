// The home feeds, the tag tab, pagination, favorites and the profile pages in a browser: pages are server-rendered by the
// real `start` app and hydrated by `startRouter`; Server Service calls go to the same app through `fetch`, which keeps
// the session cookie. Node environment with a jsdom window installed below, as in auth.test.ts (`node:sqlite`).
import { type AtomStore, makeAtomStore } from '@sleekstack/core'
import { type Navigation, startRouter } from '@sleekstack/router'
import { flush } from '@sleekstack/testing'
import { Layer, Option } from 'effect'
const act = async <T>(f: () => T | Promise<T>): Promise<T> => await f()
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { builtinEnvironments } from 'vitest/environments'
import { layOutRows } from './layout'

vi.hoisted(() => {
  process.env.CONDUIT_DB = ':memory:'
})

const { app } = await import('../server')
const { pages } = await import('../app')
const { QueriesLive } = await import('../layers')
const { ArticleRecord } = await import('../modules/articles')
const { default: ServerServicesLive } = await import('virtual:sleek/server')

const browser = await builtinEnvironments.jsdom.setup(globalThis, { jsdom: { url: 'http://conduit.test/' } })
layOutRows()
afterAll(() => browser.teardown(globalThis))

/** This browser's session cookie. */
let cookie = ''
/** Every function the browser calls, by id. */
const calls = vi.fn<(id: string) => void>()
/** When set, a browser call waits for it before reaching the server. */
let gate: Promise<void> | undefined
/** A Server Service method the server is down for: its browser calls answer 503. */
let down: string | undefined

beforeAll(() => {
  window.scrollTo = vi.fn() as never
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const headers = new Headers(init.headers)
    headers.set('origin', location.origin)
    if (cookie) headers.set('cookie', cookie)
    const url = new URL(input, location.href)
    calls(url.pathname.replace('/_sleek/fn/', ''))
    await gate
    if (url.pathname.endsWith(`/${down}`)) return new Response('down', { status: 503 })
    return app.fetch(new Request(url, { ...init, headers }))
  })
})

/** Calls Server Service method `id` as the holder of `session` (another browser), straight on the app. */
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
/** Registers a fresh user; returns their name and session cookie. */
const user = async () => {
  const name = `u${++n}`
  const { session } = await fn('IdentityApi.register', { username: name, email: `${name}@x.io`, password: 'secret1' })
  return { name, session }
}
const post = (session: string, title: string, tagList: string[] = []) =>
  fn('ArticlesApi.create', { title, description: `about ${title}`, body: 'b', tagList }, session)

let nav: Navigation | undefined
let container: HTMLElement
const onError = vi.fn()
afterEach(async () => {
  gate = undefined
  down = undefined
  await act(() => nav?.dispose())
  nav = undefined
  container?.remove()
  cookie = ''
  calls.mockClear()
  expect(onError).not.toHaveBeenCalled()
})

const serve = (path: string) =>
  app.fetch(new Request(new URL(path, location.origin), { headers: cookie ? { cookie } : {} }))

/** Loads `path` as a browser does: the server's page, hydrated by the router (into `store`, as `main.tsx` gives one). */
const open = async (path: string, store?: AtomStore) => {
  const response = await serve(path)
  expect(response.status).toBe(200)
  history.replaceState(null, '', path)
  container = document.body.appendChild(document.createElement('div'))
  container.innerHTML = await response.text()
  nav = await act(() =>
    startRouter(pages, {
      container,
      layer: Layer.mergeAll(QueriesLive, ServerServicesLive),
      onError,
      ...(store && { store }),
    }),
  )
  await flush()
}

const all = (selector: string) => [...container.querySelectorAll(selector)].map((e) => e.textContent!.trim())
const titles = () => all('.article-preview h1')
const tabs = () => all('.feed-toggle .nav-link')
const activeTab = () => all('.nav-pills .nav-link.active')
const hearts = () => all('.article-preview .favorite button, .article-preview a.btn')
const act_ = async (run: () => unknown) => {
  await act(async () => void run())
  await flush()
}
const hover = (selector: string) =>
  act_(() => container.querySelector(selector)!.dispatchEvent(new MouseEvent('mouseenter')))
const click = (selector: string) => act_(() => container.querySelector<HTMLElement>(selector)!.click())
const submit = (selector: string) =>
  act_(() => container.querySelector<HTMLElement>(selector)!.closest('form')!.requestSubmit())

describe('home feeds', () => {
  it('the tag search filters the sidebar once typing pauses, not on every key', async () => {
    const a = await user()
    await post(a.session, 'Searched', ['dragons', 'drakes', 'wyrms'])
    await open('/')
    const search = container.querySelector<HTMLInputElement>('.sidebar .tag-search')!
    const tags = () => all('.sidebar .tag-list a').filter((t) => ['dragons', 'drakes', 'wyrms'].includes(t))
    await act_(() => {
      search.value = 'DR'
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(tags()).toEqual(['dragons', 'drakes', 'wyrms'])
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)))
    await flush()
    expect(tags()).toEqual(['dragons', 'drakes'])
  })

  it('anonymous: the Global Feed, server-rendered with the tags and hydrated with no call; Home is /', async () => {
    const a = await user()
    await post(a.session, 'Anon one', ['dragons'])
    await open('/')
    expect([tabs(), activeTab()]).toEqual([['Global Feed'], ['Global Feed']])
    expect(titles()).toContain('Anon one')
    expect(all('.sidebar .tag-list a')).toContain('dragons')
    expect(container.querySelector('.navbar-brand')!.getAttribute('href')).toBe('/')
    expect(hearts()[0]).toBe('0')
    expect(container.querySelector('.article-preview a.btn')!.getAttribute('href')).toBe('/login')
    expect(calls).not.toHaveBeenCalled()
  })

  it('signed in: Home is Your Feed, listing followed authors only, or the empty state', async () => {
    const [writer, reader] = [await user(), await user()]
    await post(writer.session, 'Followed post')
    cookie = reader.session
    await open('/feed')
    expect([tabs(), activeTab()]).toEqual([['Your Feed', 'Global Feed'], ['Your Feed']])
    expect(container.querySelector('.navbar-brand')!.getAttribute('href')).toBe('/feed')
    expect(all('.article-preview')).toEqual(['No articles are here... yet.'])

    await fn('IdentityApi.follow', { username: writer.name }, reader.session)
    await act_(() => nav!.navigate('/'))
    await act_(() => nav!.navigate('/feed'))
    expect(titles()).toEqual(['Followed post'])
  })

  it('an article opened from Your Feed shows over it; Back closes it; a reload shows the full page', async () => {
    const [writer, reader] = [await user(), await user()]
    const slug = (await post(writer.session, 'Over the feed')).value.slug as string
    await fn('IdentityApi.follow', { username: writer.name }, reader.session)
    cookie = reader.session
    await open('/feed')
    await click(`.article-preview a.preview-link[href="/article/${slug}"]`)
    await vi.waitFor(() => expect(all('.article-modal h1')).toEqual(['Over the feed']))
    expect([location.pathname, all('.article-modal h1'), titles(), all('.article-page')]).toEqual([
      `/article/${slug}`,
      ['Over the feed'],
      ['Over the feed'],
      [],
    ])
    // The full page is a full load: the router leaves a `target` link to the browser.
    expect(container.querySelector('.article-modal a[target="_top"]')!.getAttribute('href')).toBe(`/article/${slug}`)
    history.back()
    await vi.waitFor(() => expect([location.pathname, all('.article-modal')]).toEqual(['/feed', []]))
    await act(() => nav!.dispose())
    container.remove()
    await open(`/article/${slug}`)
    expect([all('.article-modal'), all('.article-page .banner h1')]).toEqual([[], ['Over the feed']])
  })

  it('the tag tab lists only articles with the tag', async () => {
    const a = await user()
    await post(a.session, 'Tagged', ['wyverns'])
    await post(a.session, 'Untagged')
    await open('/tag/wyverns')
    expect([tabs(), activeTab()]).toEqual([['Global Feed', '#wyverns'], ['#wyverns']])
    expect(titles()).toEqual(['Tagged'])
    await click('.sidebar a[href="/tag/wyverns"]')
    expect(location.pathname).toBe('/tag/wyverns')
  })

  it.each([
    ['a tag', '.sidebar a[href="/tag/hover"]', ['ArticlesApi.list']],
    ['an article preview', '.preview-link', ['ArticlesApi.get', 'CommentsApi.list']],
    ['a preview author', '.article-preview .author', ['IdentityApi.profile', 'ArticlesApi.list']],
  ])("hovering %s link prefetches its route's loaders; following it then makes no call", async (_, link, ids) => {
    const a = await user()
    await post(a.session, 'Hovered', ['hover'])
    await open('/')
    const href = container.querySelector(link)!.getAttribute('href')
    await act_(() => container.querySelector(link)!.dispatchEvent(new MouseEvent('mouseenter')))
    for (const id of ids) expect(calls).toHaveBeenCalledWith(id)
    calls.mockClear()
    await click(link)
    expect([location.pathname, calls.mock.calls]).toEqual([href, []])
  })

  it('picking a page fetches it; a route change resets to the first page', async () => {
    const a = await user()
    for (let i = 1; i <= 12; i++) await post(a.session, `Paged ${i}`, ['paged'])
    await open('/tag/paged')
    expect([titles().length, titles()[0], all('.pagination .page-link')]).toEqual([10, 'Paged 12', ['1', '2']])

    await click('.pagination li:nth-child(2) .page-link')
    expect(calls).toHaveBeenCalledWith('ArticlesApi.list')
    expect([titles(), all('.pagination .active')]).toEqual([['Paged 2', 'Paged 1'], ['2']])

    await act_(() => nav!.navigate('/'))
    await act_(() => nav!.navigate('/tag/paged'))
    expect([titles().length, all('.pagination .active')]).toEqual([10, ['1']])
  })

  it('a favorite made on page 1 still shows after a round trip to page 2', async () => {
    const [writer, fan] = [await user(), await user()]
    let last = ''
    for (let i = 1; i <= 11; i++) last = (await post(writer.session, `Trip ${i}`, ['trip'])).value.slug
    cookie = fan.session
    await open('/tag/trip')
    await submit('.favorite button')
    await click('.pagination li:nth-child(2) .page-link')
    await click('.pagination li:nth-child(1) .page-link')
    expect([titles()[0], hearts()[0]]).toEqual(['Trip 11', '1'])
    await submit('.favorite button') // unfavorites: the button knows it is favorited
    expect((await fn('ArticlesApi.get', { slug: last }, fan.session)).value.favorited).toBe(false)
  })

  it('favoriting shows the new count at once and keeps the server answer', async () => {
    const [writer, fan] = [await user(), await user()]
    await post(writer.session, 'Liked', ['liked'])
    cookie = fan.session
    await open('/tag/liked')
    await submit('.favorite button')
    expect(hearts()).toEqual(['1'])
    expect(container.querySelector('.favorite button')!.className).toContain('btn-primary')
    await submit('.favorite button')
    expect(hearts()).toEqual(['0'])
  })

  it('a favorite the server refuses rolls back', async () => {
    const [writer, fan] = [await user(), await user()]
    const { value } = await post(writer.session, 'Doomed', ['doomed'])
    cookie = fan.session
    await open('/tag/doomed')
    await fn('ArticlesApi.delete', { slug: value.slug }, writer.session) // the favorite will be a NotFound
    let release!: () => void
    gate = new Promise((r) => (release = r))
    await act(async () => container.querySelector<HTMLFormElement>('form.favorite')!.requestSubmit()) // no flush: the call waits
    expect(hearts()).toEqual(['1'])
    await act_(release)
    expect(hearts()).toEqual(['0'])
    expect(container.querySelector('.favorite button')!.className).toContain('btn-outline-primary')
  })
})

// As main.tsx runs the app: one Store, so the Article records outlive a page.
describe('one Article record behind every list and page, with the app Store', () => {
  const heart = () => container.querySelector('.article-meta .favorite button')!

  it('favoriting in a list shows on the article page with no call, and on the favorites tab', async () => {
    const [writer, fan] = [await user(), await user()]
    const { value } = await post(writer.session, 'Shared', ['shared'])
    cookie = fan.session
    await open('/tag/shared', makeAtomStore())
    // Prefetched before the favorite: the article page's loader result is older than the favorite's answer.
    await hover('.preview-link')
    await submit('.favorite button')
    calls.mockClear()
    await click('.preview-link')
    expect([location.pathname, calls.mock.calls, heart().textContent!.trim(), heart().className]).toEqual([
      `/article/${value.slug}`,
      [],
      '1',
      expect.stringContaining('btn-primary'),
    ])

    await act_(() => nav!.navigate(`/profile/${fan.name}/favorites`))
    expect([titles(), hearts(), container.querySelector('.article-preview .favorite button')!.className]).toEqual([
      ['Shared'],
      ['1'],
      expect.stringContaining('btn-primary'),
    ])
  })

  it('a favorite the server refuses changes no view: the Article record keeps its value', async () => {
    const [writer, fan] = [await user(), await user()]
    const { value } = await post(writer.session, 'Refused', ['refused'])
    cookie = fan.session
    const store = makeAtomStore()
    await open('/tag/refused', store)
    const before = store.get(ArticleRecord.atom(value.slug))
    await fn('ArticlesApi.delete', { slug: value.slug }, writer.session) // the favorite will be a NotFound
    await submit('.favorite button')
    expect([Option.map(before, (a) => a.favorited), store.get(ArticleRecord.atom(value.slug)), hearts()]).toEqual([
      Option.some(false),
      before,
      ['0'],
    ])
  })

  it('an older list response does not overwrite a newer pushed article: a tag list prefetched before the favorite shows it', async () => {
    const [writer, fan] = [await user(), await user()]
    await post(writer.session, 'Raced', ['raced'])
    cookie = fan.session
    await open('/', makeAtomStore())
    expect(titles()[0]).toBe('Raced')
    await hover('.sidebar a[href="/tag/raced"]')
    await submit('.favorite button')
    calls.mockClear()
    await click('.sidebar a[href="/tag/raced"]')
    expect([location.pathname, calls.mock.calls, hearts()]).toEqual(['/tag/raced', [], ['1']])
  })

  it('a tag page starts at page zero after a navigation', async () => {
    const a = await user()
    for (let i = 1; i <= 11; i++) await post(a.session, `Zero ${i}`, ['zero'])
    await open('/tag/zero', makeAtomStore())
    await click('.pagination li:nth-child(2) .page-link')
    await act_(() => nav!.navigate('/'))
    await act_(() => nav!.navigate('/tag/zero'))
    expect(all('.pagination .active')).toEqual(['1'])
  })

  it('the published range narrows the global feed; opened again, it shows every article', async () => {
    const a = await user()
    await post(a.session, 'Ranged today')
    await open('/')
    expect(all('.published-label')).toEqual(['Published any time to today'])
    const press = (keyCode: number) =>
      act_(() =>
        container
          .querySelector('.published-range [aria-label="Published until"]')!
          .dispatchEvent(new KeyboardEvent('keydown', { keyCode, bubbles: true })),
      )
    const settled = async () => {
      await act(() => new Promise((r) => setTimeout(r, 100)))
      await flush()
    }
    const yesterday = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' }).format(
      Date.now() - 86_400_000,
    )
    calls.mockClear()
    await press(37) // ArrowLeft: until yesterday, before every article here
    await settled()
    expect([titles(), all('.article-preview'), all('.published-label')]).toEqual([
      [],
      ['No articles are here... yet.'],
      [`Published any time to ${yesterday}`],
    ])
    expect(calls).toHaveBeenCalledWith('ArticlesApi.list')
    // The range is in the URL: a reload shows it again.
    const until = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
    expect(location.search).toBe(`?until=${until}`)
    await act(() => nav!.dispose())
    container.remove()
    await open(`/?until=${until}`)
    await settled()
    expect([titles(), all('.published-label')]).toEqual([[], [`Published any time to ${yesterday}`]])
    await press(39) // ArrowRight: open again, the server-rendered first page and the pages after it
    await settled()
    expect([titles()[0], all('.published-label')]).toEqual(['Ranged today', ['Published any time to today']])

    const bad = await app.fetch(
      new Request(new URL('/_sleek/fn/ArticlesApi.list', location.origin), {
        method: 'POST',
        headers: { origin: location.origin, 'content-type': 'application/json' },
        body: JSON.stringify({ since: 'yesterday' }),
      }),
    )
    expect((await bad.json())._tag).not.toBe('Success') // a day is YYYY-MM-DD
  })

  it('retries a published range when its first page fails', async () => {
    const a = await user()
    await post(a.session, 'Retry range')
    const since = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
    down = 'ArticlesApi.list'
    await open(`/?since=${since}`)
    await vi.waitFor(() => expect(all('.article-preview button')).toEqual(['Try again']))
    expect(calls.mock.calls.filter(([id]) => id === 'ArticlesApi.list')).toHaveLength(1)

    down = undefined
    await click('.article-preview button')
    await vi.waitFor(() => expect(titles()).toContain('Retry range'))
    expect(all('.article-preview button')).not.toContain('Try again')
  })

  it('the global feed has no page links: it loads the next page as its end comes into view', async () => {
    const a = await user()
    for (let i = 1; i <= 23; i++) await post(a.session, `Endless ${i}`)
    const { articlesCount } = (await fn('ArticlesApi.list', { limit: 1, offset: 0 }, a.session)).value
    calls.mockClear()
    await open('/', makeAtomStore())
    // jsdom lays nothing out, so every preview is in view: the pages load one after another, each once.
    await act(() => new Promise((r) => setTimeout(r, 300)))
    await flush()
    const listed = calls.mock.calls.filter(([id]) => id === 'ArticlesApi.list')
    expect([titles().length, titles()[0], all('.pagination'), listed.length]).toEqual([
      articlesCount,
      'Endless 23',
      [],
      Math.ceil(articlesCount / 10) - 1,
    ])
    // Back from an article finds the pages loaded: only the first, the route's loader, is fetched again.
    const slug = container.querySelector('.article-preview a.preview-link')!.getAttribute('href')!
    await click(`.article-preview a.preview-link[href="${slug}"]`)
    await vi.waitFor(() => expect(location.pathname).toBe(slug))
    calls.mockClear()
    history.back()
    await vi.waitFor(() => expect(location.pathname).toBe('/'))
    await act(() => new Promise((r) => setTimeout(r, 300)))
    await flush()
    expect([titles().length, calls.mock.calls.filter(([id]) => id === 'ArticlesApi.list').length]).toEqual([
      articlesCount,
      1,
    ])
  })

  it('a next page that fails waits for Try again, then the feed goes on', async () => {
    const a = await user()
    for (let i = 1; i <= 11; i++) await post(a.session, `Flaky ${i}`)
    const { articlesCount } = (await fn('ArticlesApi.list', { limit: 1, offset: 0 }, a.session)).value
    down = 'ArticlesApi.list'
    await open('/')
    await act(() => new Promise((r) => setTimeout(r, 100)))
    await flush()
    expect([titles().length, all('.infinite-feed ~ .article-preview button')]).toEqual([10, ['Try again']])
    down = undefined
    await act(async () =>
      container.querySelector<HTMLButtonElement>('.infinite-feed ~ .article-preview button')!.click(),
    )
    await act(() => new Promise((r) => setTimeout(r, 300)))
    await flush()
    expect([titles().length, all('.infinite-feed ~ .article-preview button')]).toEqual([articlesCount, []])
  })
})

describe('profile pages', () => {
  it("another user's profile: their articles, their favorites, and a follow button that toggles", async () => {
    const [writer, reader] = [await user(), await user()]
    const { value } = await post(reader.session, 'Reader post')
    await post(writer.session, 'Writer post')
    await fn('ArticlesApi.favorite', { slug: value.slug }, writer.session)
    cookie = reader.session
    await open(`/profile/${writer.name}`)
    expect([all('.user-info h4'), titles(), activeTab()]).toEqual([[writer.name], ['Writer post'], ['My Articles']])

    await submit('.follow button')
    expect(all('.follow button')).toEqual([`Unfollow ${writer.name}`])
    expect((await fn('IdentityApi.profile', { username: writer.name }, reader.session)).value.following).toBe(true)
    await submit('.follow button')
    expect(all('.follow button')).toEqual([`Follow ${writer.name}`])

    await click(`a[href="/profile/${writer.name}/favorites"]`)
    expect([location.pathname, titles(), activeTab()]).toEqual([
      `/profile/${writer.name}/favorites`,
      ['Reader post'],
      ['Favorited Articles'],
    ])
  })

  it('your own profile links to the settings instead of a follow button', async () => {
    const me = await user()
    cookie = me.session
    await open(`/profile/${me.name}`)
    expect([all('.user-info .action-btn'), container.querySelector('.follow')]).toEqual([
      ['Edit Profile Settings'],
      null,
    ])
  })

  it('an unknown user is the 404 page', async () => {
    const response = await serve('/profile/nobody-here')
    expect([response.status, (await response.text()).includes('Page not found')]).toEqual([404, true])
  })
})
