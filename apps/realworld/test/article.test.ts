// The article page, its comments and the editor in a browser: pages are server-rendered by the real `start` app and
// hydrated by `startRouter`; Server Service calls go to the same app through `fetch`, which keeps the session cookie.
// Node environment with a jsdom window installed below, as in auth.test.ts (`node:sqlite`).
import { type AtomStore, makeAtomStore } from '@sleekstack/core'
import { type Navigation, startRouter } from '@sleekstack/router'
import { flush } from '@sleekstack/testing'
import { Store } from '@sleekstack/ui'
import { Effect, Layer, Option } from 'effect'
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
const { ProfileRecord } = await import('../modules/identity')
const { CommentRecord } = await import('../modules/comments')
const { ArticleRecord, pushWritten } = await import('../modules/articles')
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
/** When set, a draft autosave waits for it before reaching the server. */
let saveGate: Promise<void> | undefined
/** Function ids whose next browser call fails as a server error. */
const failing = new Set<string>()

beforeAll(() => {
  window.scrollTo = vi.fn() as never
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const headers = new Headers(init.headers)
    headers.set('origin', location.origin)
    if (cookie) headers.set('cookie', cookie)
    const url = new URL(input, location.href)
    const id = url.pathname.replace('/_sleek/fn/', '')
    calls(id)
    await gate
    if (id === 'DraftsApi.save') await saveGate
    if (failing.delete(id)) return new Response('down', { status: 503 })
    return app.fetch(new Request(url, { ...init, headers }))
  })
})

/** Calls Server Service method `id` as the holder of `session` (another browser), straight on the app; returns its result. */
const call = async (id: string, input: unknown, session = '') => {
  const response = await app.fetch(
    new Request(new URL(`/_sleek/fn/${id}`, location.origin), {
      method: 'POST',
      headers: { origin: location.origin, 'content-type': 'application/json', ...(session && { cookie: session }) },
      body: JSON.stringify(input),
    }),
  )
  return { response, result: await response.json() }
}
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

let nav: Navigation | undefined
let container: HTMLElement
const onError = vi.fn()
afterEach(async () => {
  gate = undefined
  saveGate = undefined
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

const $ = <E extends Element = HTMLElement>(selector: string) => container.querySelector<E>(selector)
const all = (selector: string) => [...container.querySelectorAll(selector)].map((e) => e.textContent!.trim())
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

describe('article page', () => {
  it('anonymous: server-rendered with the markdown body and comments newest first, hydrated with no call', async () => {
    const [writer, reader] = [await user(), await user()]
    const slug = await post(writer.session, 'Read me', '## Part\n\nSome *em* <script>x</script>', ['dragons'])
    await comment(writer.session, slug, 'first')
    await comment(reader.session, slug, 'second')
    await open(`/article/${slug}`)
    expect([all('.banner h1'), all('.article-content h2'), all('.article-content em')]).toEqual([
      ['Read me'],
      ['Part'],
      ['em'],
    ])
    expect([$('.article-content script'), all('.article-content p')[0]]).toEqual([null, 'Some em <script>x</script>'])
    expect(all('.article-content .tag-list li')).toEqual(['dragons'])
    expect(comments()).toEqual(['second', 'first'])
    // Follow and Favorite are sign-in links; no comment form and no delete buttons.
    expect([...container.querySelectorAll('.article-meta a.btn')].map((a) => a.getAttribute('href'))).toEqual([
      '/login',
      '/login',
    ])
    expect([$('.comment-form'), $('.mod-options'), $('.delete-article')]).toEqual([null, null, null])
    expect(all('.col-md-8 p:not(.card-text)')).toEqual(['Sign in or sign up to add comments on this article.'])
    expect(calls).not.toHaveBeenCalled()
  })

  it('a failed load shows the error page in the layout, and Try again loads the article', async () => {
    const writer = await user()
    const slug = await post(writer.session, 'Flaky')
    await open('/')
    failing.add('ArticlesApi.get')
    await click(`a.preview-link[href="/article/${slug}"]`)
    expect([all('.article-error h1'), all('.navbar-brand')]).toEqual([
      ['This article could not be loaded'],
      ['conduit'],
    ])
    await click('.article-error button')
    expect(all('.banner h1')).toEqual(['Flaky'])
  })

  it('another user: Follow and Favorite, a comment posted first, and delete only on their own comment', async () => {
    const [writer, reader] = [await user(), await user()]
    const slug = await post(writer.session, 'Discuss')
    await comment(writer.session, slug, "the writer's")
    cookie = reader.session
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
    expect(container.querySelectorAll('.mod-options').length).toBe(1)
    expect($('.card:first-of-type .mod-options')).not.toBeNull()

    await submit('.mod-options button')
    expect([comments(), $('.mod-options')]).toEqual([["the writer's"], null])
    expect((await fn('CommentsApi.list', { slug })).value.map((c: { body: string }) => c.body)).toEqual([
      "the writer's",
    ])
  })

  it('a blank comment shows the server error and posts nothing', async () => {
    const [writer, reader] = [await user(), await user()]
    const slug = await post(writer.session, 'Quiet')
    cookie = reader.session
    await open(`/article/${slug}`)
    await submit('.comment-form button')
    expect([all('.error-messages li'), comments()]).toEqual([["body can't be blank"], []])
  })

  it('the author: Edit and Delete; Delete lands on / and the article is gone', async () => {
    const writer = await user()
    const slug = await post(writer.session, 'Doomed')
    cookie = writer.session
    await open(`/article/${slug}`)
    expect([$('.article-meta .follow'), $('.article-meta .favorite')]).toEqual([null, null])
    expect($('.article-meta a.btn')!.getAttribute('href')).toBe(`/editor/${slug}`)
    await submit('.delete-article button')
    expect(location.pathname).toBe('/')
    const { result } = await call('ArticlesApi.get', { slug })
    expect(result.error?._tag).toBe('NotFound')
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
    cookie = reader.session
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
      [],
      [`Follow ${writer.name}`],
    ])
  })

  it('a posted comment appears from its record, and a deleted one is evicted and disappears', async () => {
    const [writer, reader] = [await user(), await user()]
    const slug = await post(writer.session, 'Commented')
    const store = makeAtomStore()
    cookie = reader.session
    await open(`/article/${slug}`, store)
    await type('.comment-form textarea', 'mine')
    await submit('.comment-form button')
    const id = String((await fn('CommentsApi.list', { slug })).value[0].id)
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
    const id = String((await comment(reader.session, slug, 'kept')).value.id)
    const store = makeAtomStore()
    cookie = reader.session
    await open(`/article/${slug}`, store)
    const held = (): ReadonlyArray<Option.Option<unknown>> => [
      store.get(ProfileRecord.atom(writer.name)),
      store.get(CommentRecord.atom(id)),
    ]
    const before = held()
    cookie = '' // the session is gone: every write is Unauthorized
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
  /** Waits out the editor's autosave throttle (1 s), so the last edit is saved. */
  const autosaved = async () => {
    await act(() => new Promise((resolve) => setTimeout(resolve, 1100)))
    await flush()
  }
  const draftOf = async (target: string, session: string) => (await fn('DraftsApi.get', { target }, session)).value

  it("autosaves the author's draft: a reload restores it, nobody else reads it, and only Publish publishes", async () => {
    const [writer, other] = [await user(), await user()]
    cookie = writer.session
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
    await act(() => nav?.dispose())
    container.remove()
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
    cookie = writer.session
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
    cookie = writer.session
    await open(`/editor/${slug}`)
    await type('textarea', 'unpublished body')
    await autosaved()
    expect((await fn('ArticlesApi.get', { slug }, writer.session)).value.body).toBe('published body')
    expect((await draftOf(slug, writer.session)).body).toBe('unpublished body')
    expect(await (await serve(`/editor/${slug}`)).text()).toContain('>unpublished body</textarea>')
  })

  it('creates an article with tags added by Enter, and lands on it', async () => {
    const writer = await user()
    cookie = writer.session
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

  it('blank required fields show the server errors and keep the edits', async () => {
    const writer = await user()
    cookie = writer.session
    await open('/editor')
    await type('textarea', 'first edit')
    await type('textarea', 'kept')
    await submit('button[type="submit"]')
    expect(all('.error-messages li')).toEqual(expect.arrayContaining(["title can't be blank"]))
    expect([location.pathname, $<HTMLTextAreaElement>('textarea')!.value]).toEqual(['/editor', 'kept'])
    expect((await draftOf('', writer.session)).body).toBe('kept')
  })

  it("the author edits: the form holds the article's values and a new title lands on the new slug", async () => {
    const writer = await user()
    const slug = await post(writer.session, 'Old title', 'old body', ['keep'])
    cookie = writer.session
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
      cookie = writer.session
      return slug
    }

    it('the Draft is seeded from the Article record, and a refused save writes nothing to the map', async () => {
      const slug = await ownArticle('Seeded', 'loaded body')
      const store = makeAtomStore()
      await open(`/article/${slug}`, store)
      // The edit page is prefetched before the write: its loader's article is older than the pushed answer.
      await hover('.article-meta a.btn')
      const written = Option.getOrThrow(store.get(ArticleRecord.atom(slug)))
      await act(() =>
        Effect.runPromise(Effect.provideService(pushWritten({ ...written, body: 'pushed body' }), Store, store)),
      )
      await click('.article-meta a.btn')
      expect([location.pathname, $<HTMLTextAreaElement>('textarea')!.value]).toEqual([`/editor/${slug}`, 'pushed body'])

      const before = store.get(ArticleRecord.atom(slug))
      await type('input[placeholder="Article Title"]', '')
      await submit('button[type="submit"]')
      expect(all('.error-messages li')).toEqual(["title can't be blank"])
      expect(store.get(ArticleRecord.atom(slug))).toBe(before)
    })

    it('a new title pushes the article under its new slug and evicts the old slug', async () => {
      const slug = await ownArticle('Before rename', 'b')
      const store = makeAtomStore()
      await open(`/editor/${slug}`, store)
      expect(Option.isSome(store.get(ArticleRecord.atom(slug)))).toBe(true)
      await type('input[placeholder="Article Title"]', 'After rename')
      await submit('button[type="submit"]')
      const renamed = decodeURIComponent(location.pathname.replace('/article/', ''))
      expect([
        renamed === slug,
        store.get(ArticleRecord.atom(slug)),
        Option.map(store.get(ArticleRecord.atom(renamed)), (a) => a.title),
      ]).toEqual([false, Option.none(), Option.some('After rename')])
    })
  })

  it("another user's edit page sends them to the article, on the server and in the browser", async () => {
    const [writer, other] = [await user(), await user()]
    const slug = await post(writer.session, 'Not yours')
    cookie = other.session
    const response = await serve(`/editor/${slug}`)
    expect([response.status, response.headers.get('location')]).toEqual([302, `/article/${slug}`])

    await open('/')
    await settle(() => nav!.navigate(`/editor/${slug}`))
    expect([location.pathname, all('.banner h1')]).toEqual([`/article/${slug}`, ['Not yours']])
  })
})

describe('my articles in settings', () => {
  const titles = () => all('.my-articles tbody td:nth-child(2)')

  it('sorts, filters by title, and deletes the selected rows together', async () => {
    const [writer, other] = [await user(), await user()]
    const [bravo, alpha] = [await post(writer.session, 'Bravo'), await post(writer.session, 'Alpha')]
    await post(writer.session, 'Charlie')
    await post(other.session, 'Not mine')
    cookie = writer.session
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
    cookie = writer.session
    await open('/settings')
    expect([titles().length, titles().at(-1)]).toEqual([101, 'Many 1'])
  })
})
