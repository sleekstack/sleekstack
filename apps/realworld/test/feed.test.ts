// The home feeds, the tag tab, pagination, favorites and the profile pages in a browser: pages are server-rendered by the
// real `start` app and hydrated by `startRouter`; Server Service calls go to the same app through `fetch`, which keeps
// the session cookie. Node environment with a jsdom window installed below, as in auth.test.ts (`node:sqlite`).
import { type AtomStore, makeAtomStore } from '@sleekstack/core'
import { type Navigation, startRouter } from '@sleekstack/router'
import { flush } from '@sleekstack/testing'
import { Effect, Layer, Option } from 'effect'
const act = async <T>(f: () => T | Promise<T>): Promise<T> => await f()
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { builtinEnvironments } from 'vitest/environments'
import { layOutRows } from './layout'

const { counter, holdResponse } = await import('./view-fixture')
let held: ReturnType<typeof holdResponse> | undefined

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
const queued: Promise<boolean>[] = []
const holds = new Set<(failed: boolean) => void>()
const holdList = () => {
  let finish!: (failed: boolean) => void
  queued.push(new Promise((resolve) => (finish = resolve)))
  holds.add(finish)
  return (failed = false) => {
    holds.delete(finish)
    finish(failed)
  }
}

beforeAll(() => {
  window.scrollTo = vi.fn() as never
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const headers = new Headers(init.headers)
    headers.set('origin', location.origin)
    if (cookie) headers.set('cookie', cookie)
    const url = new URL(input, location.href)
    calls(url.pathname.replace('/_sleek/fn/', ''))
    if (url.pathname.endsWith('/ArticlesApi.list') && (await queued.shift()))
      return new Response('down', { status: 503 })
    await gate
    if (url.pathname.endsWith(`/${down}`)) return new Response('down', { status: 503 })
    const response = await app.fetch(new Request(url, { ...init, headers }))
    if (held && url.pathname.endsWith(`/${held.method}`)) await held.pause()
    return response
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
  held?.release()
  held = undefined
  queued.length = 0
  for (const release of holds) release(false)
  holds.clear()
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
      base: path.startsWith('/de/') ? '/de' : '',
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
  it.each(['travel', 'food'])('matches the %s sidebar on direct load, hydration and a Home click', async (tag) => {
    await post((await user()).session, `Guide ${tag}`, [tag])
    const path = `/tag/${tag}`
    const html = await (await serve(path)).text()
    expect(html.match(/class="sidebar"/g)).toHaveLength(1)
    expect(html).toContain(`class="selected-tag">#${tag}</p>`)
    expect(html).toContain(`<h1>Guide ${tag}</h1>`)
    const check = () => expect([all('.sidebar .selected-tag'), titles()]).toEqual([[`#${tag}`], [`Guide ${tag}`]])
    await open(path)
    check()
    await click('.feed-toggle a[href="/"]')
    await vi.waitFor(() => expect(activeTab()).toEqual(['Global Feed']))
    expect(all('.sidebar input[type="search"]')).toHaveLength(1)
    expect(all('.sidebar .selected-tag')).toEqual([])
    await click(`.sidebar a[href="${path}"]`)
    await vi.waitFor(check)
    expect(all('.sidebar')).toHaveLength(1)
  })

  it('keeps an empty tag selected under a Locale segment and leaves a missing Page alone', async () => {
    await open('/de/tag/empty?view=list')
    expect([all('.sidebar .selected-tag'), titles(), location.search]).toEqual([['#empty'], [], '?view=list'])
    const missing = await serve('/tag/empty/missing')
    expect(missing.status).toBe(404)
    expect(await missing.text()).not.toContain('class="sidebar"')
  })
  it('restores the feed and Slot together on Back, Back, Forward and query changes', async () => {
    const author = await user()
    await post(author.session, 'Travel notes', ['travel'])
    await post(author.session, 'Food notes', ['food'])
    await open('/')
    const check = (tag?: string) =>
      vi.waitFor(() => {
        expect(activeTab()).toEqual([tag ? `#${tag}` : 'Global Feed'])
        expect(all('.sidebar .selected-tag')).toEqual(tag ? [`#${tag}`] : [])
        expect(all('.sidebar')).toHaveLength(1)
        if (tag) expect(titles()).toContain(tag === 'travel' ? 'Travel notes' : 'Food notes')
      })
    await click('.sidebar a[href="/tag/travel"]')
    await check('travel')
    await click('.sidebar a[href="/tag/food"]')
    await check('food')
    history.back()
    await check('travel')
    history.back()
    await check()
    history.forward()
    await check('travel')
    await nav!.navigate('/tag/travel?view=short')
    await check('travel')
    expect(location.search).toBe('?view=short')
  })

  it('does not replace Home or its default Slot after an abandoned tag finishes', async () => {
    await open('/')
    const before = titles()
    const release = holdList()
    const late = nav!.navigate('/tag/late')
    await vi.waitFor(() => expect(all('.article-preview.loading')).toHaveLength(1))
    history.back()
    await vi.waitFor(() => expect(activeTab()).toEqual(['Global Feed']))
    release()
    await late
    await flush()
    expect([location.pathname, titles(), all('.sidebar .selected-tag')]).toEqual(['/', before, []])
    expect(all('.sidebar input[type="search"]')).toHaveLength(1)
  })

  it('keeps the header while Home, tag, Back and Forward wait for their own list', async () => {
    const { value } = await post((await user()).session, 'Delayed', ['delay'])
    await open(`/article/${value.slug}`)
    const header = container.querySelector('nav')!
    const visit = async (go: () => void, tab: string) => {
      const release = holdList()
      calls.mockClear()
      go()
      await vi.waitFor(() => expect(all('.article-preview.loading')).toEqual(['Loading…']))
      expect(all('.article-page')).toEqual([])
      expect(container.querySelector('nav')).toBe(header)
      const login = header.querySelector<HTMLAnchorElement>('a[href="/login"]')!
      login.focus()
      expect(document.activeElement).toBe(login)
      vi.useFakeTimers({ toFake: ['Date'] })
      try {
        vi.advanceTimersByTime(2000)
        expect(all('.article-preview.loading')).toEqual(['Loading…'])
      } finally {
        vi.useRealTimers()
      }
      release()
      await vi.waitFor(() => expect(activeTab()).toEqual([tab]))
      expect(titles()).toContain('Delayed')
      expect(all('.article-preview.loading')).toEqual([])
      expect(container.querySelector('nav')).toBe(header)
      expect(calls.mock.calls.filter(([id]) => id === 'ArticlesApi.list')).toHaveLength(1)
    }
    await visit(() => header.querySelector<HTMLAnchorElement>('a[href="/"]')!.click(), 'Global Feed')
    await visit(() => container.querySelector<HTMLAnchorElement>('a[href="/tag/delay"]')!.click(), '#delay')
    await visit(() => history.back(), 'Global Feed')
    await visit(() => history.forward(), '#delay')
  })
  let winnerArticle: string | undefined
  for (const sequence of ['Back', 'link', 'A/B/A']) {
    it.each([
      [false, false],
      [false, true],
      [true, false],
      [true, true],
    ])(`${sequence} interrupted list: failure %s, late completion %s`, async (fail, late) => {
      // Keep the database below the first pagination threshold for the hydration tests.
      const article =
        (winnerArticle ??= `/article/${(await post((await user()).session, 'Winner', ['winner'])).value.slug}`)
      await open(article)
      const old = holdList()
      const abandoned = nav!.navigate('/')
      const loading = () => expect(all('.article-preview.loading')).toEqual(['Loading…'])
      await vi.waitFor(loading)
      const snapshot = () => [
        location.href,
        history.state,
        history.length,
        document.title,
        container.innerHTML,
        vi.mocked(window.scrollTo).mock.calls.length,
        onError.mock.calls.length,
      ]
      if (sequence === 'Back') {
        let resume!: () => void
        gate = new Promise<void>((done) => (resume = done))
        const pop = new Promise((done) => addEventListener('popstate', done, { once: true }))
        history.back()
        await pop
        if (!late) {
          old(fail)
          await flush()
          expect(location.pathname).toBe(article)
        }
        resume()
        await vi.waitFor(() =>
          expect([location.pathname, all('.article-page .banner h1')]).toEqual([article, ['Winner']]),
        )
      } else {
        if (sequence === 'A/B/A') {
          const middle = holdList()
          void nav!.navigate('/tag/winner')
          await vi.waitFor(() => expect(location.pathname).toBe('/tag/winner'))
          middle(true)
        }
        const finish = holdList()
        const target = sequence === 'link' ? '/tag/winner' : '/'
        const winner = nav!.navigate(target)
        await vi.waitFor(() => {
          expect(location.pathname).toBe(target)
          loading()
        })
        if (!late) {
          const pending = snapshot()
          old(fail)
          await flush()
          expect(snapshot()).toEqual(pending)
        }
        finish()
        await winner
        await vi.waitFor(() => expect(titles()).toContain('Winner'))
      }
      const settled = snapshot()
      if (late) old(fail)
      await abandoned
      await flush()
      expect(snapshot()).toEqual(settled)
    })
  }

  it.each([
    ['/', 'Global Feed'],
    ['/tag/recover', '#recover'],
  ] as const)('replays only the first list failure for %s and retries the same visit', async (path, tab) => {
    const { value } = await post((await user()).session, 'Recovered', ['recover'])
    await open(`/article/${value.slug}`)
    const fail = async () => {
      const release = holdList()
      const visit = nav!.navigate(path)
      await vi.waitFor(() => expect(all('.article-preview.loading')).toEqual(['Loading…']))
      release(true)
      await visit
      await vi.waitFor(() => expect(all('.feed-error button')).toEqual(['Try again']))
      expect(all('.feed-error [role="alert"]')).toEqual(['Articles could not be loaded: try again.'])
      expect(all('.article-preview.loading')).toEqual([])
    }
    await fail()
    expect(calls.mock.calls.filter(([id]) => id === 'ArticlesApi.list')).toHaveLength(1)
    await click('nav a[href="/login"]')
    expect(location.pathname).toBe('/login')
    await fail()
    const before = [location.href, history.length, history.state.key]
    calls.mockClear()
    down = 'ArticlesApi.tags'
    await click('.feed-error button')
    await vi.waitFor(() => expect(activeTab()).toEqual([tab]))
    expect(titles()).toContain('Recovered')
    expect(container.textContent).toContain('Tags could not be loaded.')
    expect([location.href, history.length, history.state.key]).toEqual(before)
    expect(calls.mock.calls.filter(([id]) => id === 'ArticlesApi.list')).toHaveLength(1)
  })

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

  it.each(['prepared', 'late', 'missing', 'back'])('opens a modal from the current row: %s', async (mode) => {
    const [writer, reader] = [await user(), await user()]
    const slug = (await post(writer.session, `First ${writer.name}`)).value.slug
    const other = (
      await fn(
        'ArticlesApi.create',
        { title: `Next ${writer.name}`, description: 'd', body: 'Second body' },
        writer.session,
      )
    ).value.slug
    const a = counter(slug, 12)
    const b = counter(other, 40)
    await fn('IdentityApi.follow', { username: writer.name }, reader.session)
    cookie = reader.session
    await open('/', makeAtomStore())
    await nav!.navigate('/feed')
    const link = `.preview-link[href="/article/${slug}"]`
    if (mode === 'late') held = holdResponse('ArticlesApi.get')
    await hover(link)
    await held?.received
    a.rename(`${slug}-old`)
    if (mode !== 'missing') b.rename(slug)
    if (mode === 'back') held = holdResponse('ArticlesApi.readArticle')
    calls.mockClear()
    const opening = nav!.navigate(`/article/${slug}`)
    if (mode === 'back') {
      await held!.received
      history.back()
      await vi.waitFor(() => expect(location.pathname).toBe('/'))
      held!.release()
    }
    await opening
    held?.release()
    await flush()
    const reading = calls.mock.calls.flat().filter((id) => /^ArticlesApi\.(get|readArticle|recordView)$/.test(id))
    if (mode === 'missing' || mode === 'back') {
      if (mode === 'missing') expect(all('h1')).toEqual(['Page not found'])
      expect(all('.article-modal')).toEqual([])
      expect(reading).toEqual(['ArticlesApi.readArticle'])
      expect([a.views(), b.views()]).toEqual([12, 40])
      return
    }
    expect(all('.article-modal .article-content p')).toEqual(['Second body'])
    expect(all('.article-views')).toEqual(['Views: 40'])
    expect(reading).toEqual(['ArticlesApi.readArticle', 'ArticlesApi.recordView'])
    await vi.waitFor(() => expect([a.views(), b.views()]).toEqual([12, 41]))
  })

  it('keeps the modal readable when the counting RPC is rejected', async () => {
    const [writer, reader] = [await user(), await user()]
    const slug = (await post(writer.session, 'Rejected count')).value.slug
    const row = counter(slug, 12)
    await fn('IdentityApi.follow', { username: writer.name }, reader.session)
    cookie = reader.session
    await open('/feed')
    down = 'ArticlesApi.recordView'
    await click('.preview-link')
    expect(all('.article-modal h1')).toEqual(['Rejected count'])
    expect(all('.article-views')).toEqual(['Views: 12'])
    expect(calls.mock.calls.filter(([id]) => id === down)).toHaveLength(1)
    expect(row.views()).toBe(12)
  })

  it.each([false, true])('shows zero while the modal write waits (failure %s)', async (fail) => {
    const [writer, reader] = [await user(), await user()]
    const slug = (await post(writer.session, `Waiting ${writer.name}`)).value.slug
    const row = counter(slug, 0)
    await fn('IdentityApi.follow', { username: writer.name }, reader.session)
    cookie = reader.session
    await open('/feed')
    const { Articles } = await import('../modules/articles/services/articles')
    const original = Articles.prototype.recordView
    let release!: () => void
    const wait = new Promise<void>((resolve) => (release = resolve))
    const finished = vi.fn()
    const write = vi.spyOn(Articles.prototype, 'recordView').mockImplementation(function (
      this: InstanceType<typeof Articles>,
      id,
    ) {
      return Effect.andThen(
        Effect.promise(() => wait),
        fail ? Effect.die('failed write') : original.call(this, id),
      ).pipe(Effect.ensuring(Effect.sync(finished)))
    })
    try {
      await nav!.navigate(`/article/${slug}`)
      await vi.waitFor(() => expect(write).toHaveBeenCalledOnce())
      expect(all('.article-modal .article-views')).toEqual(['Views: 0'])
      expect(row.views()).toBe(0)
      release()
      await vi.waitFor(() => expect(finished).toHaveBeenCalledOnce())
      expect(row.views()).toBe(fail ? 0 : 1)
      expect(write).toHaveBeenCalledOnce()
    } finally {
      release()
      write.mockRestore()
    }
  })

  it('an article opened from Your Feed shows over it; Back closes it; a reload shows the full page', async () => {
    const [writer, reader] = [await user(), await user()]
    const slug = (await post(writer.session, 'Over the feed')).value.slug as string
    const other = (await post(writer.session, 'Control post')).value.slug
    const target = counter(slug, 13)
    const control = counter(other, 40)
    const totals = () => [target.views(), control.views()]
    await fn('IdentityApi.follow', { username: writer.name }, reader.session)
    cookie = reader.session
    await open('/feed')
    for (let i = 0; i < 10; i++) await hover(`.preview-link[href="/article/${i % 2 ? slug : other}"]`)
    expect(calls).not.toHaveBeenCalledWith('ArticlesApi.readArticle')
    expect(calls).not.toHaveBeenCalledWith('ArticlesApi.recordView')
    expect(totals()).toEqual([13, 40])
    await click(`.article-preview a.preview-link[href="/article/${slug}"]`)
    await vi.waitFor(() => expect(all('.article-modal h1')).toEqual(['Over the feed']))
    expect([location.pathname, all('.article-modal h1'), titles(), all('.article-page')]).toEqual([
      `/article/${slug}`,
      ['Over the feed'],
      ['Control post', 'Over the feed'],
      [],
    ])
    expect(all('.article-views')).toEqual(['Views: 13'])
    await vi.waitFor(() => expect(totals()).toEqual([14, 40]))
    // The full page is a full load: the router leaves a `target` link to the browser.
    expect(container.querySelector('.article-modal a[target="_top"]')!.getAttribute('href')).toBe(`/article/${slug}`)
    history.back()
    await vi.waitFor(() => expect([location.pathname, all('.article-modal')]).toEqual(['/feed', []]))
    expect(totals()).toEqual([14, 40])
    await click(`.article-preview a.preview-link[href="/article/${slug}"]`)
    await vi.waitFor(() => expect(all('.article-modal')).toHaveLength(1))
    expect(all('.article-views')).toEqual(['Views: 14'])
    await vi.waitFor(() => expect(totals()).toEqual([15, 40]))
    for (const id of ['ArticlesApi.readArticle', 'ArticlesApi.recordView'])
      expect(calls.mock.calls.filter(([name]) => id === name)).toHaveLength(2)
    expect(all('.sidebar .selected-tag')).toEqual([])
    await act(() => nav!.dispose())
    container.remove()
    await open(`/article/${slug}`)
    expect(all('.article-views')).toEqual(['Views: 15'])
    await vi.waitFor(() => expect(totals()).toEqual([16, 40]))
    expect([all('.article-modal'), all('.article-page .banner h1'), all('.sidebar')]).toEqual([
      [],
      ['Over the feed'],
      [],
    ])
    const direct = await (await serve(`/article/${slug}`)).text()
    expect(direct).toContain('<h1>Over the feed</h1>')
    expect(direct).not.toMatch(/class="(?:article-modal|sidebar)"/)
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
  ])('hovering %s prepares its loaders but not a reading snapshot', async (_, link, ids) => {
    const a = await user()
    await post(a.session, 'Hovered', ['hover'])
    await open('/')
    const href = container.querySelector(link)!.getAttribute('href')
    await act_(() => container.querySelector(link)!.dispatchEvent(new MouseEvent('mouseenter')))
    for (const id of ids) expect(calls).toHaveBeenCalledWith(id)
    calls.mockClear()
    await click(link)
    expect(location.pathname).toBe(href)
    expect(calls.mock.calls.flat()).toEqual(
      link === '.preview-link' ? ['ArticlesApi.readArticle', 'ArticlesApi.recordView'] : [],
    )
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

  it('favoriting in a list shows on a fresh opening and on the favorites tab', async () => {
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
      [['ArticlesApi.readArticle'], ['ArticlesApi.recordView']],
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
