// The article page, its comments and the editor in a browser: pages are server-rendered by the real `start` app and
// hydrated by `startRouter`; Server Service calls go to the same app through `fetch`, which keeps the session cookie.
// Node environment with a jsdom window installed below, as in auth.test.ts (`node:sqlite`).
import { type AtomStore, makeAtomStore } from '@sleekstack/core'
import { type Navigation, startRouter } from '@sleekstack/router'
import { flush } from '@sleekstack/testing'
import sharp from 'sharp'
import { DatabaseSync } from 'node:sqlite'
import { coverAuthors, run, drafts } from './support'
import { articles } from './articles-effects'
import { Db } from '../modules/shared/services/db'
import { PublicValues, readPublicValues } from '@sleekstack/start/client'
import { inDocument } from '@sleekstack/start/node'
import { pageLanguage, publicDeclarations } from '../modules/shared/site'
import { Store } from '@sleekstack/ui'
import { Effect, Layer, Option } from 'effect'
const act = async <T>(f: () => T | Promise<T>): Promise<T> => await f()
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { browser } from '@sleekstack/testing/browser'
import { layOutRows } from './layout'

const savedDraft = drafts.saved
const saveDraft = drafts.save

const { counter, holdResponse } = await import('./view-fixture')
let held: ReturnType<typeof holdResponse> | undefined

const { app } = await import('../server')
const { pages } = await import('../app')
const { AppLive, QueriesLive } = await import('../layers')
const { ProfileRecord } = await import('../modules/identity')
const { CommentRecord } = await import('../modules/comments')
const { Article } = await import('../modules/articles')
const { default: ServerServicesLive } = await import('virtual:sleek/server')

/** Every function the browser calls, by id. */
const calls = vi.fn<(id: string) => void>()
/** When set, a browser call waits for it before reaching the server. */
let gate: Promise<void> | undefined
/** When set, a draft autosave waits for it before reaching the server. */
let saveGate: Promise<void> | undefined
/** Function ids whose next browser call fails as a server error. */
const failing = new Set<string>()

const onError = vi.fn()
const web = await browser({
  url: 'http://conduit.test/',
  app,
  hydrate: (container, _, store) => {
    const values = readPublicValues(
      publicDeclarations,
      document.querySelector('[data-sleek-public]')?.textContent ?? null,
    )
    return startRouter(pages, {
      ...pageLanguage(values, location),
      container,
      layer: Layer.provideMerge(
        Layer.mergeAll(AppLive, QueriesLive, Layer.succeed(PublicValues, values)),
        ServerServicesLive,
      ),
      onError,
      ...(store ? { store: store as AtomStore } : {}),
    })
  },
  intercept: async (id) => {
    calls(id)
    await gate
    if (id === 'DraftsApi.save') await saveGate
    if (failing.delete(id)) return new Response('down', { status: 503 })
  },
  answered: async (id) => {
    if (held?.method === id) await held.pause()
  },
})
layOutRows()
window.scrollTo = vi.fn() as never

/** Calls Server Service method `id` as the holder of `session` (another browser), straight on the app; returns its result. */
const call = (id: string, input: unknown, session = '') => web.call(id, input, session)
const fn = async (id: string, input: unknown, session = '') => {
  const { response, result } = await call(id, input, session)
  expect([response.status, result._tag]).toEqual([200, 'Success'])
  return { session: response.headers.getSetCookie()[0]?.split(';')[0] ?? session, value: result.value }
}

let n = 0
/** Registers a fresh user; returns their name and session cookie. */
const user = async () => {
  const name = `a${++n}`
  const { session } = await fn('IdentityApi.register', { username: name, email: `${name}@x.io`, password: 'secret1' })
  return { name, session }
}
const post = async (session: string, title: string, body = 'b', tagList: string[] = []) =>
  (await fn('ArticlesApi.create', { title, description: `about ${title}`, body, tagList }, session)).value
    .slug as string
const comment = (session: string, slug: string, body: string) =>
  fn('CommentsApi.add', { slug, comment: { body } }, session)

afterEach(() => {
  held?.release()
  held = undefined
  gate = undefined
  saveGate = undefined
  calls.mockClear()
  expect(onError).not.toHaveBeenCalled()
})

const serve = (path: string) => web.serve(path)

/** Loads `path` as a browser does: the server's page, hydrated by the router (into `store`, as `main.tsx` gives one). */
const open = async (path: string, store?: AtomStore, response = serve(path)) => {
  await act(() => web.open(path, { store, response }))
  await flush()
}

const $ = <E extends Element = HTMLElement>(selector: string) => web.container.querySelector<E>(selector)
const all = (selector: string) => [...web.container.querySelectorAll(selector)].map((e) => e.textContent!.trim())
const comments = () => all('.card .card-text')
const settle = async (run: () => unknown) => {
  await act(async () => void run())
  await flush()
}
const submit = (selector: string) => settle(() => $(selector)!.closest('form')!.requestSubmit())
const click = (selector: string) => settle(() => $(selector)!.click())
const hover = (selector: string) => settle(() => $(selector)!.dispatchEvent(new MouseEvent('mouseenter')))
const type = (selector: string, value: string) =>
  settle(() => {
    const field = $<HTMLInputElement | HTMLTextAreaElement>(selector)!
    field.value = value
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
const enter = (selector: string) =>
  settle(() => $(selector)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))

const readingCalls = () =>
  calls.mock.calls.flat().filter((id) => /^ArticlesApi\.(get|readArticle|recordView)$/.test(id))

describe('full article openings', () => {
  it('hydrates the server count without a second read or increment', async () => {
    const slug = await post((await user()).session, 'Hydrated count')
    const row = counter(slug, 12)
    await open(`/article/${slug}`)
    expect(all('.article-views')).toEqual(['Views: 12'])
    await vi.waitFor(() => expect(row.views()).toBe(13))
    expect(readingCalls()).toEqual([])
  })

  it.each(['prepared', 'late', 'missing'])('reads the current owner of a slug: %s', async (mode) => {
    const { session, name } = await user()
    const slug = await post(session, `Original ${name}`, 'First body')
    const other = await post(session, `Replacement ${name}`, 'Second body')
    const a = counter(slug, 12)
    const b = counter(other, 40)
    web.cookie = (await user()).session
    await open('/', makeAtomStore())
    const link = `.preview-link[href="/article/${slug}"]`
    if (mode === 'late') held = holdResponse('ArticlesApi.get')
    await hover(link)
    await held?.received
    expect(readingCalls()).toEqual(['ArticlesApi.get'])
    a.rename(`${slug}-old`)
    if (mode !== 'missing') b.rename(slug)
    calls.mockClear()
    await click(link)
    held?.release()
    await flush()
    if (mode === 'missing') {
      expect(all('h1')).toEqual(['Page not found'])
      expect(readingCalls()).toEqual(['ArticlesApi.readArticle'])
      expect([a.views(), b.views()]).toEqual([12, 40])
      return
    }
    expect(all('.article-content p')).toEqual(['Second body'])
    expect(all('.article-views')).toEqual(['Views: 40'])
    expect(document.title).toContain(`Replacement ${name}`)
    await submit('.article-meta .favorite button')
    expect(readingCalls()).toEqual(['ArticlesApi.readArticle', 'ArticlesApi.recordView'])
    await vi.waitFor(() => expect([a.views(), b.views()]).toEqual([12, 41]))
  })

  it.each(['abandoned', 'rejected'])('unprepared opening: %s', async (mode) => {
    const slug = await post((await user()).session, `Open ${mode}`)
    const row = counter(slug, 0)
    await open('/')
    if (mode === 'abandoned') held = holdResponse('ArticlesApi.readArticle')
    else failing.add('ArticlesApi.recordView')
    const opening = web.nav!.navigate(`/article/${slug}`)
    if (held) {
      await held.received
      await web.nav!.navigate('/login')
      held.release()
    }
    await opening
    await flush()
    expect(all('.article-views')).toEqual(mode === 'abandoned' ? [] : ['Views: 0'])
    expect(readingCalls()).toEqual(
      mode === 'abandoned' ? ['ArticlesApi.readArticle'] : ['ArticlesApi.readArticle', 'ArticlesApi.recordView'],
    )
    expect(row.views()).toBe(0)
  })
})

describe('article language', () => {
  const switchDestination = () => {
    const form = $<HTMLFormElement>('footer form')!
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    return new FormData(form).get('returnTo')
  }
  it('switches the current German Page after a navigation that retains the layout', async () => {
    const writer = await user()
    await post(writer.session, 'Switch tag', 'content', ['switch'])
    await open('/de')
    await click('.sidebar a[href="/de/tag/switch"]')
    expect(location.pathname).toBe('/de/tag/switch')
    expect(switchDestination()).toBe('/tag/switch')
  })
  it.each(['', '/de'])('keeps the article readable when comments fail under %s', async (base) => {
    const writer = await user()
    const slug = await post(writer.session, `Discussion ${writer.name}`, 'Article Title')
    await open(base || '/')
    failing.add('CommentsApi.list')
    await click(`a.preview-link[href="${base}/article/${slug}"]`)
    expect(all('.article-content p')).toEqual(['Article Title'])
    expect(all('.article-page .col-md-8')).toEqual([
      base
        ? 'Die Kommentare konnten nicht geladen werden. Versuche es erneut.'
        : 'The comments could not be loaded: try again.',
    ])
  })
  it.each(['', '/de'])('preserves authored labels and translates actions under %s', async (base) => {
    const writer = await user()
    const reader = await user()
    const slug = await post(writer.session, `Title ${writer.name}`, 'Post Comment', ['Settings'])
    const added = await comment(reader.session, slug, 'Delete Article')
    const article = (await fn('ArticlesApi.get', { slug })).value
    web.cookie = reader.session
    const row = counter(slug, base ? 1234 : 0)
    await open(`${base}/article/${slug}`)
    expect(all('.article-views')).toEqual([base ? 'Aufrufe: 1.234' : 'Views: 0'])
    await vi.waitFor(() => expect(row.views()).toBe(base ? 1235 : 1))
    expect([all('.banner h1'), all('.article-content p'), all('.tag-list li'), comments()]).toEqual([
      [`Title ${writer.name}`],
      ['Post Comment'],
      ['Settings'],
      ['Delete Article'],
    ])
    const date = new Intl.DateTimeFormat(base ? 'de' : 'en', { dateStyle: 'long', timeZone: 'UTC' })
    expect(all('.date')).toEqual([date.format(new Date(article.createdAt))])
    expect(all('.date-posted')).toEqual([date.format(new Date(added.value.createdAt))])
    expect(all('.article-meta .author')).toEqual([writer.name])
    expect($('.comment-form textarea')?.getAttribute('aria-label')).toBe(
      base ? 'Schreibe einen Kommentar...' : 'Write a comment...',
    )
    expect(all('.follow button')).toEqual([base ? `${writer.name} folgen` : `Follow ${writer.name}`])
    expect(all('.comment-form button')).toEqual([base ? 'Kommentar senden' : 'Post Comment'])
    expect($('.mod-options button')?.getAttribute('aria-label')).toBe(base ? 'Kommentar löschen' : 'Delete comment')
    expect($('.favorite button')?.getAttribute('aria-label')).toBe(
      base ? 'Favorisieren (0 Favoriten)' : 'Favorite (0 favorites)',
    )
    await submit('.favorite button')
    expect($('.favorite button')?.getAttribute('aria-label')).toBe(
      base ? 'Aus Favoriten entfernen (1 Favorit)' : 'Unfavorite (1 favorite)',
    )
    await submit('.follow button')
    expect(all('.follow button')).toEqual([base ? `${writer.name} nicht mehr folgen` : `Unfollow ${writer.name}`])
    await submit('.comment-form button')
    expect(all('.error-messages li')).toEqual([base ? 'Gib einen Kommentar ein.' : "body can't be blank"])
    await click(`a[href="${base}/feed"]`)
    await click(`a[href="${base}/article/${slug}"]`)
    await vi.waitFor(() => expect(all('.article-modal h1')).toEqual([`Title ${writer.name}`]))
    expect(all('.article-modal .article-views')).toEqual([base ? 'Aufrufe: 1.235' : 'Views: 1'])
    expect(all('.article-modal a[target]')).toEqual([base ? 'Ganzen Artikel öffnen' : 'Open the full page'])
    expect($('.article-modal a[target]')?.getAttribute('href')).toBe(`${base}/article/${slug}`)
    expect(all('.article-modal button')).toContain(base ? 'Schließen' : 'Close')
    expect(switchDestination()).toBe(`/article/${slug}`)
  })
})

describe('article page', () => {
  it('updates the German canonical URL and language link after browser navigation', async () => {
    const writer = await user()
    const slug = await post(writer.session, `Lake ${writer.name}`)
    const dom: { reconfigure(options: { url: string }): void } = Reflect.get(globalThis, 'jsdom')
    const original = location.href
    const data = document.head.appendChild(document.createElement('script'))
    data.type = 'application/json'
    data.dataset.sleekPublic = ''
    data.textContent = JSON.stringify({
      PUBLIC_CONDUIT_URL: 'https://en.test',
      PUBLIC_CONDUIT_DE_URL: 'https://de.test',
    })
    try {
      dom.reconfigure({ url: 'https://de.test/' })
      await open('/', undefined, Promise.resolve(new Response('')))
      await click(`a[href="/article/${slug}"]`)
      const href = `https://de.test/article/${slug}`
      await vi.waitFor(() => expect(document.querySelector('link[rel=canonical]')?.getAttribute('href')).toBe(href))
      expect(document.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(href)
      expect(web.container.textContent).toContain('Startseite')
      expect($<HTMLAnchorElement>('a[hreflang=en]')?.href).toBe(`https://en.test/article/${slug}`)
    } finally {
      data.remove()
      dom.reconfigure({ url: original })
    }
  })
  it.each(['https://east.example', 'https://west.example'])('keeps %s after navigating from Home', async (origin) => {
    const writer = await user()
    const slug = await post(writer.session, `River ${writer.name}`)
    const dom: { reconfigure(options: { url: string }): void } = Reflect.get(globalThis, 'jsdom')
    const original = location.href
    const html = await inDocument(await serve('/'), '<head></head><div id="app"></div>', {
      PUBLIC_CONDUIT_URL: origin,
    }).text()
    const parsed = new DOMParser().parseFromString(html, 'text/html')
    const data = document.head.appendChild(parsed.querySelector('[data-sleek-public]')!)
    try {
      dom.reconfigure({ url: origin })
      await open('/', undefined, Promise.resolve(new Response(parsed.querySelector('#app')!.innerHTML)))
      await click(`a[href="/article/${slug}"]`)
      const href = `${origin}/article/${slug}`
      await vi.waitFor(() => expect(location.href).toBe(href))
      expect(document.querySelector('link[rel=canonical]')?.getAttribute('href')).toBe(href)
      expect(document.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(href)
      expect(document.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe(
        `${href}/opengraph-image.png`,
      )
    } finally {
      data.remove()
      dom.reconfigure({ url: original })
    }
  })
  it('hydrates the routed page without replacing the alias or its repeated query', async () => {
    const writer = await user()
    await post(writer.session, 'Sample')
    const dom: { reconfigure(options: { url: string }): void } = Reflect.get(globalThis, 'jsdom')
    const original = location.href
    const path = '/read/sample?ref=mail&tag=a&tag=b'
    try {
      for (const host of ['read.example', 'conduit.test']) {
        for (const partner of [true, false]) {
          const url = `http://${host}${path}`
          dom.reconfigure({ url })
          await open(
            path,
            undefined,
            app.fetch(new Request(url, { headers: partner ? { 'x-edition': 'partner' } : {} })),
          )
          expect(location.href).toBe(url)
          if (host === 'read.example' && partner) expect(all('.article-page h1')).toEqual(['Sample'])
          else expect(web.container.textContent).toContain('Global Feed')
          await web.close()
        }
      }
    } finally {
      dom.reconfigure({ url: original })
    }
  })

  it('anonymous: server-rendered with the markdown body and comments newest first, hydrated with no call', async () => {
    const [writer, reader] = [await user(), await user()]
    const slug = await post(writer.session, 'Read me', '## Part\n\nSome *em* <script>x</script>', ['dragons'])
    await comment(writer.session, slug, 'first')
    await comment(reader.session, slug, 'second')
    await open(`/article/${slug}`)
    expect(document.title).toContain('Read me')
    for (const selector of [
      'title',
      'meta[name=description]',
      'link[rel=canonical]',
      ...['title', 'type', 'url', 'image'].map((k) => `meta[property="og:${k}"]`),
    ])
      expect(document.head.querySelectorAll(selector)).toHaveLength(1)
    expect([all('.banner h1'), all('.article-content h2'), all('.article-content em')]).toEqual([
      ['Read me'],
      ['Part'],
      ['em'],
    ])
    expect([$('.article-content script'), all('.article-content p')[0]]).toEqual([null, 'Some em <script>x</script>'])
    expect(all('.article-content .tag-list li')).toEqual(['dragons'])
    expect(comments()).toEqual(['second', 'first'])
    // Follow and Favorite are sign-in links; no comment form and no delete buttons.
    expect([...web.container.querySelectorAll('.article-meta a.btn')].map((a) => a.getAttribute('href'))).toEqual([
      '/login',
      '/login',
    ])
    expect([$('.comment-form'), $('.mod-options'), $('.delete-article')]).toEqual([null, null, null])
    expect(all('.col-md-8 p:not(.card-text)')).toEqual(['Sign in or sign up to add comments on this article.'])
    expect(calls).not.toHaveBeenCalled()
  })

  it.each(['', '/de'])('a failed load shows the error page under %s and retry loads the article', async (base) => {
    const writer = await user()
    const title = `Flaky ${writer.name}`
    const slug = await post(writer.session, title)
    await open(base || '/')
    failing.add('ArticlesApi.readArticle')
    await click(`a.preview-link[href="${base}/article/${slug}"]`)
    expect([all('.article-error h1'), all('.navbar-brand')]).toEqual([
      [base ? 'Dieser Artikel konnte nicht geladen werden' : 'This article could not be loaded'],
      ['conduit'],
    ])
    expect(readingCalls()).toEqual(['ArticlesApi.readArticle'])
    expect(all('.article-error button')).toEqual([base ? 'Noch einmal versuchen' : 'Try again'])
    await click('.article-error button')
    expect(all('.banner h1')).toEqual([title])
    expect(all('.col-md-8 p')).toEqual(
      base
        ? ['Anmelden oder registrieren, um diesen Artikel zu kommentieren.', 'Noch keine Kommentare.']
        : ['Sign in or sign up to add comments on this article.', 'No comments yet.'],
    )
  })

  it('another user: Follow and Favorite, a comment posted first, and delete only on their own comment', async () => {
    const [writer, reader] = [await user(), await user()]
    const slug = await post(writer.session, 'Discuss')
    await comment(writer.session, slug, "the writer's")
    web.cookie = reader.session
    await open(`/article/${slug}`)
    expect([$('.delete-article'), all('.article-meta .follow button')]).toEqual([null, [`Follow ${writer.name}`]])
    await submit('.article-meta .favorite button')
    expect(all('.article-meta .favorite button')).toEqual(['1'])

    await type('.comment-form textarea', 'my reply')
    let release!: () => void
    gate = new Promise((r) => (release = r))
    await act(async () => $<HTMLFormElement>('form.comment-form')!.requestSubmit()) // no flush: the call waits
    // Text typed while posting would be dropped when the success clears the Draft: the field is read-only meanwhile.
    expect($<HTMLTextAreaElement>('.comment-form textarea')!.matches(':disabled')).toBe(true)
    await settle(release)
    expect(comments()).toEqual(['my reply', "the writer's"])
    expect($<HTMLTextAreaElement>('.comment-form textarea')!.value).toBe('')
    // Only the reader's own comment has a delete button.
    expect(web.container.querySelectorAll('.mod-options').length).toBe(1)
    expect($('.card:first-of-type .mod-options')).not.toBeNull()

    await submit('.mod-options button')
    expect([comments(), $('.mod-options')]).toEqual([["the writer's"], null])
    expect((await fn('CommentsApi.list', { slug })).value.map((c: { body: string }) => c.body)).toEqual([
      "the writer's",
    ])
  })

  it('a blank comment shows the Model error without calling the server', async () => {
    const [writer, reader] = [await user(), await user()]
    const slug = await post(writer.session, 'Quiet')
    web.cookie = reader.session
    await open(`/article/${slug}`)
    await submit('.comment-form button')
    expect([all('.error-messages li'), comments()]).toEqual([["body can't be blank"], []])
    expect(calls).not.toHaveBeenCalledWith('CommentsApi.add')
  })

  it('the author: Edit and Delete; Delete lands on / and the article is gone', async () => {
    const writer = await user()
    const slug = await post(writer.session, 'Doomed')
    web.cookie = writer.session
    await open(`/article/${slug}`)
    expect([$('.article-meta .follow'), $('.article-meta .favorite')]).toEqual([null, null])
    expect($('.article-meta a.btn')!.getAttribute('href')).toBe(`/editor/${slug}`)
    await submit('.delete-article button')
    expect(location.pathname).toBe('/')
    const { result } = await call('ArticlesApi.get', { slug })
    expect(result.error?._tag).toBe('NotFound')
  })

  it('hydrates the streamed article with its canonical URL and no second lookup', async () => {
    const writer = await user()
    const slug = await post(writer.session, 'Streaming')
    const path = `/article/${slug}`
    await open(`${path}/stream`)
    expect(all('.banner h1')).toEqual(['Streaming'])
    expect(document.title).toContain('Streaming')
    expect(document.head.querySelector('meta[name=description]')?.getAttribute('content')).toBe('about Streaming')
    expect(document.head.querySelector('link[rel=canonical]')?.getAttribute('href')).toBe(
      `http://localhost:5173${path}`,
    )
    expect(document.head.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(
      `http://localhost:5173${path}`,
    )
    expect(calls).not.toHaveBeenCalled()
  })

  it('hydrates a late missing article without another request and follows the Home link', async () => {
    const { reading: article } = await import('../modules/shared/loaders')
    const original = article.load
    let release!: () => void
    const hold = new Promise<void>((resolve) => (release = resolve))
    Object.assign(article, {
      load: Effect.andThen(
        Effect.promise(() => hold),
        original,
      ),
    })
    const path = '/article/no-such-article/stream'
    const response = await serve(path).finally(() => {
      Object.assign(article, { load: original })
      release()
    })
    await open(path, undefined, Promise.resolve(response))
    expect(all('h1')).toEqual(['Page not found'])
    expect(calls).not.toHaveBeenCalled()
    await click('h1 + a')
    expect(location.pathname).toBe('/')
    expect(web.container.textContent).toContain('Global Feed')
  })

  it('an unknown article is the 404 page', async () => {
    const response = await serve('/article/no-such-article')
    expect([response.status, (await response.text()).includes('Page not found')]).toEqual([404, true])
  })
})

// As main.tsx runs the app: one Store, so the Profile and Comment records outlive a page.
describe('the byline, the profile header and the comments from the map, with the app Store', () => {
  it('following on the byline shows on the profile header with no call, and unfollowing there shows on the byline', async () => {
    const [writer, reader] = [await user(), await user()]
    const slug = await post(writer.session, 'Followed')
    web.cookie = reader.session
    await open(`/article/${slug}`, makeAtomStore())
    // Each page is prefetched before the write: its loader's author is older than the follow's answer.
    await hover('.article-meta a.author')
    await submit('.article-meta .follow button')
    calls.mockClear()
    await click('.article-meta a.author')
    expect([location.pathname, calls.mock.calls, all('.user-info .follow button')]).toEqual([
      `/profile/${writer.name}`,
      [],
      [`Unfollow ${writer.name}`],
    ])

    await hover('.preview-link')
    await submit('.user-info .follow button')
    calls.mockClear()
    await click('.preview-link')
    expect([location.pathname, calls.mock.calls, all('.article-meta .follow button')]).toEqual([
      `/article/${slug}`,
      [['ArticlesApi.readArticle'], ['ArticlesApi.recordView']],
      [`Follow ${writer.name}`],
    ])
  })

  it('a posted comment appears from its record, and a deleted one is evicted and disappears', async () => {
    const [writer, reader] = [await user(), await user()]
    const slug = await post(writer.session, 'Commented')
    const store = makeAtomStore()
    web.cookie = reader.session
    await open(`/article/${slug}`, store)
    await type('.comment-form textarea', 'mine')
    await submit('.comment-form button')
    const id = (await fn('CommentsApi.list', { slug })).value[0].id as number
    expect([comments(), Option.map(store.get(CommentRecord.atom(id)), (c) => c.body)]).toEqual([
      ['mine'],
      Option.some('mine'),
    ])
    await submit('.mod-options button')
    expect([comments(), store.get(CommentRecord.atom(id))]).toEqual([[], Option.none()])
  })

  it('a write the server refuses changes nothing: a follow, a comment and a delete leave the map and the page', async () => {
    const [writer, reader] = [await user(), await user()]
    const slug = await post(writer.session, 'Refused')
    const id = (await comment(reader.session, slug, 'kept')).value.id as number
    const store = makeAtomStore()
    web.cookie = reader.session
    await open(`/article/${slug}`, store)
    const held = (): ReadonlyArray<Option.Option<unknown>> => [
      store.get(ProfileRecord.atom(writer.name)),
      store.get(CommentRecord.atom(id)),
    ]
    const before = held()
    web.cookie = '' // the session is gone: every write is Unauthorized
    await submit('.article-meta .follow button')
    await type('.comment-form textarea', 'lost')
    await submit('.comment-form button')
    await submit('.mod-options button')
    expect([before.map((o) => Option.isSome(o)), held(), comments(), all('.article-meta .follow button')]).toEqual([
      [true, true],
      before,
      ['kept'],
      [`Follow ${writer.name}`],
    ])
  })
})

describe('editor', () => {
  it('prepares and opens Edit Article without another reading or increment', async () => {
    web.cookie = (await user()).session
    const slug = await post(web.cookie, 'Edit without a visit', 'Existing text')
    const row = counter(slug, 12)
    await open(`/article/${slug}`, makeAtomStore())
    await vi.waitFor(() => expect(row.views()).toBe(13))
    await hover('.article-meta a.btn')
    await click('.article-meta a.btn')
    expect(location.pathname).toBe(`/editor/${slug}`)
    expect($<HTMLTextAreaElement>('textarea')!.value).toBe('Existing text')
    await type('input[placeholder="Article Title"]', 'Changed title')
    expect(readingCalls()).toContain('ArticlesApi.get')
    expect(readingCalls().filter((id) => id !== 'ArticlesApi.get')).toEqual([])
    expect(row.views()).toBe(13)
  })
  /** Waits out the editor's autosave throttle (1 s), so the last edit is saved. */
  const autosaved = async () => {
    await act(() => new Promise((resolve) => setTimeout(resolve, 1100)))
    await flush()
  }
  const draftOf = async (target: string, session: string) =>
    (await fn('DraftsApi.get', { target }, session)).value.draft

  it('keeps a rejected cover visible after a text save until the author chooses no cover', async () => {
    web.cookie = (await user()).session
    await open('/editor')
    const input = $<HTMLInputElement>('#cover')!
    Object.defineProperty(input, 'files', { value: [new window.File(['text'], 'invalid.png')] })
    await settle(() => input.dispatchEvent(new Event('change', { bubbles: true })))
    await vi.waitFor(() => expect(web.container.textContent).toContain('Could not save the cover'))
    await type('input[placeholder="Article Title"]', 'No picture')
    await type(`input[placeholder="What's this article about?"]`, 'intro')
    await type('textarea', 'body')
    await submit('button[type="submit"]')
    expect(calls).not.toHaveBeenCalledWith('ArticlesApi.create')
    expect(web.container.textContent).toContain('Could not save the cover')
    await click('.editor-page button.btn-outline-secondary')
    await submit('button[type="submit"]')
    await vi.waitFor(() => expect(location.pathname).toBe('/article/no-picture'))
  })

  it('explains rejected covers and failed draft saves in German', async () => {
    web.cookie = (await user()).session
    await open('/de/editor')
    expect(all('label[for="cover"]')).toEqual(['Titelbild (optional)'])
    failing.add('DraftsApi.save')
    await type('input[placeholder="Artikeltitel"]', 'Ein Artikel')
    await vi.waitFor(() => expect(web.container.textContent).toContain('Der Entwurf konnte nicht gespeichert werden.'))
    const input = $<HTMLInputElement>('#cover')!
    Object.defineProperty(input, 'files', { value: [new window.File(['text'], 'bild.png')] })
    let release!: () => void
    gate = new Promise((resolve) => (release = resolve))
    input.dispatchEvent(new Event('change', { bubbles: true }))
    try {
      await vi.waitFor(() => expect(all('.editor-page [role="status"]')).toEqual(['Titelbild wird gespeichert…']))
    } finally {
      await settle(release)
    }
    await vi.waitFor(() =>
      expect(web.container.textContent).toContain('Wähle ein PNG-, JPEG-, GIF- oder WebP-Bild mit höchstens 1 MiB.'),
    )
    await submit('button[type="submit"]')
    expect(all('.editor-page .error-messages li')).toEqual([])
    expect(all('.editor-page button.btn-outline-secondary')).toEqual(['Kein Titelbild verwenden'])
    failing.add('DraftsApi.keepCover')
    await click('.editor-page button.btn-outline-secondary')
    await vi.waitFor(() =>
      expect(web.container.textContent).toContain('Das Titelbild konnte nicht gespeichert werden.'),
    )
  })

  it.each(['', '/de'])('reports a conflicting publish and leaves the newer draft alone under %s', async (base) => {
    web.cookie = (await user()).session
    const slug = await post(web.cookie, base ? 'Konflikt' : 'Editor conflict')
    const ref = (await fn('DraftsApi.get', { target: slug }, web.cookie)).value
    const saved = (
      await fn(
        'DraftsApi.save',
        { ...ref, draft: { title: 'Title', description: 'd', body: 'before', tagList: [] } },
        web.cookie,
      )
    ).value
    await open(`${base}/editor/${slug}`)
    await fn('DraftsApi.removeCover', saved, web.cookie)
    await submit('button[type="submit"]')
    await vi.waitFor(() =>
      expect(web.container.textContent).toContain(base ? 'Der Entwurf wurde geändert.' : 'This draft changed'),
    )
    expect(all('.editor-page .error-messages li')).toEqual([])
    expect((await fn('DraftsApi.get', { target: slug }, web.cookie)).value.cover.action).toBe('remove')
  })

  it('pairs dimensions with the publication through 40 MP, including legacy reads', async () => {
    await run(function* () {
      const { author, visitor } = yield* coverAuthors()
      const text = { title: 'Boundary', description: 'd', body: 'b', tagList: [] }
      const { slug } = yield* author(articles.create(text))
      const read = () => visitor(articles.get(slug))
      expect(yield* read()).not.toHaveProperty('coverDimensions')
      let previous: string | undefined
      for (const height of [4999, 5000, 5001]) {
        const data = yield* Effect.promise(() =>
          sharp({ create: { width: 8000, height, channels: 3, background: 'blue' } })
            .png()
            .toBuffer(),
        )
        const staged = yield* author(
          saveDraft(yield* author(savedDraft(slug)), text, {
            data,
            name: 'a.png',
            type: 'image/png',
            extension: 'png',
          }),
        )
        expect((yield* read()).coverUrl).toBe(previous)
        const publish = author(articles.update(slug, text, staged))
        if (height > 5000) {
          expect((yield* Effect.flip(publish))._tag).toBe('ValidationError')
          expect(yield* read()).toMatchObject({ coverUrl: previous, coverDimensions: { width: 8000, height: 5000 } })
        } else {
          const published = yield* publish
          expect(published.coverDimensions).toEqual({ width: 8000, height })
          previous = published.coverUrl
          const sql = yield* Db
          yield* sql`UPDATE articles SET cover_width=NULL, cover_height=NULL WHERE slug=${slug}`
          expect(yield* read()).toMatchObject({ coverUrl: previous, coverDimensions: { width: 8000, height } })
        }
      }
    })
  }, 30000)

  it.each(['', '/de'])('previews, publishes and removes a cover under %s', async (base) => {
    web.cookie = (await user()).session
    const slug = await post(web.cookie, base ? 'Titelbild' : 'Cover controls')
    const removal = base ? 'Das Titelbild wird beim Veröffentlichen entfernt.' : 'Cover will be removed'
    const reopen = async () => {
      await act(() => web.close())
      await open(`${base}/editor/${slug}`)
    }
    await reopen()
    const input = $<HTMLInputElement>('#cover')!
    const png = await sharp({ create: { width: 350, height: 175, channels: 3, background: 'blue' } })
      .png()
      .toBuffer()
    Object.defineProperty(input, 'files', { value: [new window.File([new Uint8Array(png)], 'cover.png')] })
    await settle(() => input.dispatchEvent(new Event('change', { bubbles: true })))
    await vi.waitFor(() =>
      expect($('.editor-page img')?.getAttribute('alt')).toBe(base ? 'Titelbild des Entwurfs' : 'Draft cover'),
    )
    if (base) expect(all('figcaption')).toEqual(['Titelbild des Entwurfs (nur für dich sichtbar)'])
    await reopen()
    expect($<HTMLTextAreaElement>('textarea')!.value).toBe('b')
    await submit('button[type="submit"]')
    await vi.waitFor(() => expect($('.article-page picture img')).toBeTruthy())
    await act(() => web.close())
    const store = makeAtomStore()
    await open(`/article/${slug}`, store)
    expect(Option.getOrThrow(store.get(Article.atom(slug))).coverDimensions).toEqual({ width: 350, height: 175 })
    expect($('picture source')?.getAttribute('srcset')).toMatch(/format=avif 350w$/)
    await reopen()
    expect($('.editor-page img')?.getAttribute('alt')).toBe(base ? 'Veröffentlichtes Titelbild' : 'Published cover')
    if (base) expect(all('.editor-page .btn-outline-danger')).toEqual(['Titelbild entfernen'])
    await click('.editor-page .btn-outline-danger')
    await vi.waitFor(() => expect(web.container.textContent).toContain(removal))
    if (base) expect(all('.editor-page button.btn-outline-secondary')).toEqual(['Veröffentlichtes Titelbild behalten'])
    await click('.editor-page button.btn-outline-secondary')
    await vi.waitFor(() => expect(web.container.textContent).not.toContain(removal))
    await click('.editor-page .btn-outline-danger')
    await submit('button[type="submit"]')
    await vi.waitFor(() => expect(location.pathname).toBe(`${base}/article/${slug}`))
    expect($('.article-page picture')).toBeNull()
  })

  it('renders no cover placeholder and offers a cover only in the editor', async () => {
    web.cookie = (await user()).session
    const slug = await post(web.cookie, 'Without pictures')
    expect(await (await serve(`/article/${slug}`)).text()).not.toContain('/covers/')
    await open(`/editor/${slug}`)
    expect($('input[type="file"][name="cover"]')).toBeTruthy()
    expect($('.editor-page img')).toBeFalsy()
  })

  it("autosaves the author's draft: a reload restores it, nobody else reads it, and only Publish publishes", async () => {
    const [writer, other] = [await user(), await user()]
    web.cookie = writer.session
    await open('/editor')
    await type('input[placeholder="Article Title"]', 'Half done')
    await type('textarea', 'draft body')
    await type('.tag-input', 'wip')
    await enter('.tag-input')
    await autosaved()
    const draft = { title: 'Half done', description: '', body: 'draft body', tagList: ['wip'] }
    expect(await draftOf('', writer.session)).toEqual(draft)
    expect(await draftOf('', other.session)).toBeNull()
    const published = await fn('ArticlesApi.list', { author: writer.name }, writer.session)
    expect(published.value.articlesCount).toBe(0)

    // A reload: the server renders the draft, and the editor hydrates on it.
    await act(() => web.close())
    await open('/editor')
    expect([
      $<HTMLInputElement>('input[placeholder="Article Title"]')!.value,
      $<HTMLTextAreaElement>('textarea')!.value,
      all('.tag-list .tag-pill'),
    ]).toEqual(['Half done', 'draft body', ['wip']])

    await type(`input[placeholder="What's this article about?"]`, 'soon')
    await submit('button[type="submit"]')
    expect(location.pathname).toBe('/article/half-done')
    expect(await draftOf('', writer.session)).toBeNull()
  })

  it('serializes autosaves and waits for them before Publish drops the draft', async () => {
    const writer = await user()
    web.cookie = writer.session
    await open('/editor')
    let release!: () => void
    saveGate = new Promise((r) => (release = r))
    await type('input[placeholder="Article Title"]', 'Racing') // the first edit is saved at once: held on its way
    await type(`input[placeholder="What's this article about?"]`, 'd')
    await type('textarea', 'b')
    try {
      await autosaved()
      expect(calls.mock.calls.filter(([id]) => id === 'DraftsApi.save')).toHaveLength(1)
      await act(() => $<HTMLFormElement>('.editor-page form')!.requestSubmit())
      await vi.waitFor(() => expect($<HTMLFieldSetElement>('.editor-page form > fieldset')!.disabled).toBe(true))
      expect(calls).not.toHaveBeenCalledWith('ArticlesApi.create')
    } finally {
      await settle(release)
    }
    await vi.waitFor(() => expect(location.pathname).toBe('/article/racing'))
    expect(
      calls.mock.calls.map(([id]) => id).filter((id) => id === 'DraftsApi.save' || id === 'ArticlesApi.create'),
    ).toEqual(['DraftsApi.save', 'DraftsApi.save', 'ArticlesApi.create'])
    expect(await draftOf('', writer.session)).toBeNull()
  })

  it("an edit's autosave never changes the published article", async () => {
    const writer = await user()
    const slug = await post(writer.session, 'Kept', 'published body')
    web.cookie = writer.session
    await open(`/editor/${slug}`)
    await type('textarea', 'unpublished body')
    await autosaved()
    expect((await fn('ArticlesApi.get', { slug }, writer.session)).value.body).toBe('published body')
    expect((await draftOf(slug, writer.session)).body).toBe('unpublished body')
    expect(await (await serve(`/editor/${slug}`)).text()).toContain('>unpublished body</textarea>')
  })

  it('creates an article with tags added by Enter, and lands on it', async () => {
    const writer = await user()
    web.cookie = writer.session
    await open('/editor')
    await type('input[placeholder="Article Title"]', 'Fresh ink')
    await type(`input[placeholder="What's this article about?"]`, 'news')
    await type('textarea', '# Hello')
    for (const tag of ['one', 'two', 'one']) {
      await type('.tag-input', tag)
      await enter('.tag-input')
    }
    expect([all('.tag-list .tag-pill'), $<HTMLInputElement>('.tag-input')!.value, location.pathname]).toEqual([
      ['one', 'two'],
      '',
      '/editor',
    ])
    await settle(() => $('[aria-label="Remove one"]')!.click())
    expect(all('.tag-list .tag-pill')).toEqual(['two'])

    await submit('button[type="submit"]')
    expect(location.pathname).toBe('/article/fresh-ink')
    expect([all('.banner h1'), all('.article-content h1'), all('.article-content .tag-list li')]).toEqual([
      ['Fresh ink'],
      ['Hello'],
      ['two'],
    ])
  })

  it('validates direct publish requests even when the editor is bypassed', async () => {
    const { session } = await user()
    const { result } = await call('ArticlesApi.create', { title: '  ', description: 'd', body: '' }, session)
    expect(result.error).toMatchObject({
      _tag: 'ValidationError',
      errors: { title: ["can't be blank"], body: ["can't be blank"] },
      reasons: { title: 'blank', body: 'blank' },
    })
  })

  it('blank fields show publish errors locally and still autosave the edits', async () => {
    const writer = await user()
    web.cookie = writer.session
    await open('/editor')
    await type('textarea', 'first edit')
    await type('textarea', 'kept')
    await submit('button[type="submit"]')
    expect(all('#title-error')).toEqual(['Enter a title.'])
    expect(all('.error-messages li')).toEqual(["description can't be blank"])
    expect(calls).not.toHaveBeenCalledWith('ArticlesApi.create')
    expect([location.pathname, $<HTMLTextAreaElement>('textarea')!.value]).toEqual(['/editor', 'kept'])
    expect((await draftOf('', writer.session)).body).toBe('kept')
  })

  it.each([
    ['', 'Article Title', 'Enter a title.', 'Use at most 200 characters.'],
    ['/de', 'Artikeltitel', 'Gib einen Titel ein.', 'Verwende höchstens 200 Zeichen.'],
  ])(
    'associates blank and overlong title errors and keeps the Saved draft under %s',
    async (base, label, blank, long) => {
      const writer = await user()
      web.cookie = writer.session
      await open(`${base}/editor`)
      const title = `input[placeholder="${label}"]`
      await type('textarea', 'unfinished body')
      await submit('button[type="submit"]')
      expect($(title)?.getAttribute('aria-invalid')).toBe('true')
      expect($(title)?.getAttribute('aria-describedby')).toBe('title-error')
      expect(all('#title-error')).toEqual([blank])

      const overlong = '😀'.repeat(100) + 'x'
      await type(title, overlong)
      await submit('button[type="submit"]')
      expect(all('#title-error')).toEqual([long])
      expect(all('.error-messages li')).toEqual([base ? 'Gib eine Beschreibung ein.' : "description can't be blank"])
      expect(calls).not.toHaveBeenCalledWith('ArticlesApi.create')
      expect((await fn('ArticlesApi.list', { author: writer.name }, writer.session)).value.articlesCount).toBe(0)
      expect(await draftOf('', writer.session)).toEqual({
        title: overlong,
        description: '',
        body: 'unfinished body',
        tagList: [],
      })
      await act(() => web.close())
      await open(`${base}/editor`)
      expect($<HTMLInputElement>(title)?.value).toBe(overlong)
    },
  )

  it.each(['X', '😀'.repeat(100)])('publishes valid title %s', async (title) => {
    const writer = await user()
    web.cookie = writer.session
    await open('/editor')
    await type('input[placeholder="Article Title"]', title)
    await type(`input[placeholder="What's this article about?"]`, 'summary')
    await type('textarea', 'body')
    await submit('button[type="submit"]')
    await vi.waitFor(() => expect(all('.banner h1')).toEqual([title]))
    expect(await draftOf('', writer.session)).toBeNull()
  })

  it('publishes a body-only edit without resubmitting the legacy title', async () => {
    const writer = await user()
    web.cookie = writer.session
    const slug = await post(writer.session, 'Legacy title', 'old body')
    const title = 'x'.repeat(201)
    const db = new DatabaseSync(process.env.CONDUIT_DB!)
    try {
      db.prepare('UPDATE articles SET title = ? WHERE slug = ?').run(title, slug)
    } finally {
      db.close()
    }
    expect((await fn('ArticlesApi.list', { author: writer.name }, writer.session)).value.articles[0].title).toBe(title)
    await open(`/editor/${slug}`)
    expect($<HTMLInputElement>('input[placeholder="Article Title"]')?.value).toBe(title)
    await fn('ArticlesApi.update', { slug, article: { description: 'newer description' } }, writer.session)
    await type('textarea', 'updated body')
    await submit('button[type="submit"]')
    await vi.waitFor(() => expect(location.pathname).toBe(`/article/${slug}`))
    expect((await fn('ArticlesApi.get', { slug }, writer.session)).value).toMatchObject({
      title,
      body: 'updated body',
      description: 'newer description',
    })
    const explicit = await call('ArticlesApi.update', { slug, article: { title } }, writer.session)
    expect(explicit.result.error).toMatchObject({
      _tag: 'ValidationError',
      errors: { title: ['must be at most 200 characters'] },
      reasons: { title: 'invalid' },
    })
  })

  it("the author edits: the form holds the article's values and a new title lands on the new slug", async () => {
    const writer = await user()
    const slug = await post(writer.session, 'Old title', 'old body', ['keep'])
    web.cookie = writer.session
    expect(await (await serve(`/editor/${slug}`)).text()).toMatch(
      /<textarea(?![^>]*\bvalue=)[^>]*>old body<\/textarea>/,
    )
    await open(`/editor/${slug}`)
    expect([
      $<HTMLInputElement>('input[placeholder="Article Title"]')!.value,
      $<HTMLTextAreaElement>('textarea')!.value,
      all('.tag-list .tag-pill'),
    ]).toEqual(['Old title', 'old body', ['keep']])
    await type('input[placeholder="Article Title"]', 'New title')
    await submit('button[type="submit"]')
    expect([location.pathname, all('.banner h1')]).toEqual(['/article/new-title', ['New title']])
  })

  describe('with the app Store', () => {
    /** A new user's article, with this browser signed in as them; returns its slug. */
    const ownArticle = async (title: string, body: string) => {
      const writer = await user()
      const slug = await post(writer.session, title, body)
      web.cookie = writer.session
      return slug
    }

    it('the Draft is seeded from the Article record, and a refused save writes nothing to the map', async () => {
      const slug = await ownArticle('Seeded', 'loaded body')
      const store = makeAtomStore()
      await open(`/article/${slug}`, store)
      // The edit page is prefetched before the write: its loader's article is older than the pushed answer.
      await hover('.article-meta a.btn')
      const written = Option.getOrThrow(store.get(Article.atom(slug)))
      await act(() =>
        Effect.runPromise(
          Effect.provideService(Article.acknowledge({ ...written, body: 'pushed body' }), Store, store),
        ),
      )
      await click('.article-meta a.btn')
      expect([location.pathname, $<HTMLTextAreaElement>('textarea')!.value]).toEqual([`/editor/${slug}`, 'pushed body'])

      const before = store.get(Article.atom(slug))
      await type('input[placeholder="Article Title"]', '')
      await submit('button[type="submit"]')
      expect(all('#title-error')).toEqual(['Enter a title.'])
      expect(calls).not.toHaveBeenCalledWith('ArticlesApi.update')
      expect(store.get(Article.atom(slug))).toBe(before)
    })

    it('a new title pushes the article under its new slug and evicts the old slug', async () => {
      const slug = await ownArticle('Before rename', 'b')
      const store = makeAtomStore()
      await open(`/editor/${slug}`, store)
      expect(Option.isSome(store.get(Article.atom(slug)))).toBe(true)
      await type('input[placeholder="Article Title"]', 'After rename')
      await submit('button[type="submit"]')
      const renamed = decodeURIComponent(location.pathname.replace('/article/', ''))
      expect([
        renamed === slug,
        store.get(Article.atom(slug)),
        Option.map(store.get(Article.atom(renamed)), (a) => a.title),
      ]).toEqual([false, Option.none(), Option.some('After rename')])
    })
  })

  it("another user's edit page sends them to the article, on the server and in the browser", async () => {
    const [writer, other] = [await user(), await user()]
    const slug = await post(writer.session, 'Not yours')
    web.cookie = other.session
    const response = await serve(`/editor/${slug}`)
    expect([response.status, response.headers.get('location')]).toEqual([302, `/article/${slug}`])

    await open('/')
    await settle(() => web.nav!.navigate(`/editor/${slug}`))
    expect([location.pathname, all('.banner h1')]).toEqual([`/article/${slug}`, ['Not yours']])
  })
})

describe('my articles in settings', () => {
  const titles = () => all('.my-articles tbody td:nth-child(2)')

  it('hydrates a separate article list for each owner', async () => {
    const owners = [await user(), await user()]
    for (const owner of owners) await post(owner.session, `By ${owner.name}`)
    for (const owner of owners) {
      web.cookie = owner.session
      await open('/settings')
      expect(titles()).toEqual([`By ${owner.name}`])
      await web.close()
    }
  })

  it('sorts, filters by title, and deletes the selected rows together', async () => {
    const [writer, other] = [await user(), await user()]
    const [bravo, alpha] = [await post(writer.session, 'Bravo'), await post(writer.session, 'Alpha')]
    await post(writer.session, 'Charlie')
    await post(other.session, 'Not mine')
    web.cookie = writer.session
    await open('/settings')
    expect(titles()).toEqual(['Charlie', 'Alpha', 'Bravo']) // server-rendered, newest first
    expect(calls).not.toHaveBeenCalled()

    await click('.my-articles th:nth-child(2) .sort')
    expect([titles(), all('.my-articles th[aria-sort=ascending]')]).toEqual([
      ['Alpha', 'Bravo', 'Charlie'],
      ['Title ▲'],
    ])
    await type('.title-filter', 'r')
    expect(titles()).toEqual(['Bravo', 'Charlie'])

    await click('.my-articles thead input[type=checkbox]') // selects the rows shown, not the filtered-out one
    expect(all('.my-articles form button')).toEqual(['Delete selected (2)'])
    // jsdom does not simulate implicit submission on Enter; the filter must have no form to submit.
    expect($<HTMLInputElement>('.title-filter')!.form).toBeNull()
    await enter('.title-filter')
    expect(calls).not.toHaveBeenCalledWith('ArticlesApi.delete')
    await click('.my-articles input[aria-label="Select Charlie"]')
    await submit('.my-articles form button')
    expect([titles(), all('.my-articles form button')]).toEqual([['Charlie'], ['Delete selected (0)']])
    await type('.title-filter', '')
    expect(titles()).toEqual(['Alpha', 'Charlie'])
    expect([
      (await call('ArticlesApi.get', { slug: bravo }, writer.session)).result._tag,
      (await call('ArticlesApi.get', { slug: alpha }, writer.session)).result._tag,
    ]).toEqual(['Failure', 'Success'])
  })

  it('lists every article past the first hundred', async () => {
    const writer = await user()
    for (let i = 1; i <= 101; i++) await post(writer.session, `Many ${i}`)
    web.cookie = writer.session
    await open('/settings')
    expect([titles().length, titles().at(-1)]).toEqual([101, 'Many 1'])
  })
})
