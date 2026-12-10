// The shell and the auth pages in a browser: each page is server-rendered by the real `start` app, hydrated by
// `startRouter`, and its Server Service calls go to the same app through `fetch`, which keeps the HttpOnly session
// cookie the way a browser does. The file runs in Node (the server needs `node:sqlite`, which a jsdom-environment
// file cannot import) with a jsdom window installed below.
import { type AtomStore, makeAtomStore } from '@sleekstack/core'
import { type Navigation, startRouter } from '@sleekstack/router'
import { flush } from '@sleekstack/testing'
import { Store } from '@sleekstack/ui'
import { Effect, Layer, Option } from 'effect'
const act = async <T>(f: () => T | Promise<T>): Promise<T> => await f()
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { builtinEnvironments } from 'vitest/environments'

// One in-memory database for this file, set before `server/app` reads it.
vi.hoisted(() => {
  process.env.CONDUIT_DB = ':memory:'
})

const { app, SESSION } = await import('../server/app')
const { pages } = await import('../src/app')
const { QueriesLive } = await import('../src/layers')
const { AccountRecord, ProfileRecord, pushAccount } = await import('../src/modules/identity')
const { ArticleRecord } = await import('../src/modules/articles')
const { CommentRecord } = await import('../src/modules/comments')
const { default: ServerServicesLive } = await import('virtual:sleek/server')

/** The browser's cookie jar: the session cookie the app set, sent back on every request. */
let cookie = ''
const keepCookies = (response: Response) => {
  for (const line of response.headers.getSetCookie()) cookie = line.includes('Max-Age=0') ? '' : line.split(';')[0]!
  return response
}

const browser = await builtinEnvironments.jsdom.setup(globalThis, { jsdom: { url: 'http://conduit.test/' } })
afterAll(() => browser.teardown(globalThis))

const calls = vi.fn<(id: string) => void>()
beforeAll(() => {
  window.scrollTo = vi.fn() as never // a navigation scrolls; jsdom has no layout
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const headers = new Headers(init.headers)
    headers.set('origin', location.origin)
    if (cookie) headers.set('cookie', cookie)
    calls(new URL(input, location.href).pathname)
    return keepCookies(await app.fetch(new Request(new URL(input, location.href), { ...init, headers })))
  })
})

/** The page at `path` as the server answers a navigation to it. */
const serve = (path: string) =>
  app.fetch(new Request(new URL(path, location.origin), { headers: cookie ? { cookie } : {} }))

let nav: Navigation | undefined
let container: HTMLElement
const onError = vi.fn()
afterEach(async () => {
  await act(() => nav?.dispose())
  nav = undefined
  container?.remove()
  cookie = ''
  calls.mockClear()
  onError.mockClear()
})

/**
 * Loads `path` as a browser does: the server's page, hydrated by the router (into `store`, as `main.tsx` gives one).
 * Returns the page and its header element.
 */
const open = async (path: string, store?: AtomStore) => {
  const response = await serve(path)
  expect(response.status).toBe(200)
  history.replaceState(null, '', path)
  container = document.body.appendChild(document.createElement('div'))
  const html = await response.text()
  container.innerHTML = html
  const header = container.querySelector('nav')
  nav = await act(() =>
    startRouter(pages, {
      container,
      layer: Layer.mergeAll(QueriesLive, ServerServicesLive),
      onError,
      ...(store && { store }),
    }),
  )
  await flush()
  return { html, header }
}

/** Registers `name` from this browser, which then holds their session cookie. */
const signUp = async (name: string) => {
  const body = JSON.stringify({ username: name, email: `${name}@x.io`, password: 'secret1' })
  await fetch('/_sleek/fn/IdentityApi.register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  })
  calls.mockClear()
}

const $ = <E extends Element = HTMLInputElement>(selector: string) => container.querySelector<E>(selector)!
const nav_ = () => [...container.querySelectorAll('nav .nav-link')].map((a) => a.textContent!.trim())
const errors = () => [...container.querySelectorAll('.error-messages li')].map((li) => li.textContent)
const type = (placeholder: string, value: string) => {
  const input = $<HTMLInputElement | HTMLTextAreaElement>(`[placeholder="${placeholder}"]`)
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
/** Submits the form holding `button` and waits until the router or the form settles. */
const submit = async (button: string) => {
  await act(async () => $<HTMLButtonElement>(button).closest('form')!.requestSubmit())
  await flush()
}
const click = async (href: string) => {
  await act(async () => $<HTMLAnchorElement>(`a[href="${href}"]`).click())
  await flush()
}

const ANONYMOUS = ['Home', 'Sign in', 'Sign up']
const signedInAs = (name: string) => ['Home', 'New Article', 'Settings', name]

describe('auth pages', () => {
  it('register, update settings, log out and log in; server errors show inline and the Draft keeps its edits', async () => {
    await open('/register')
    expect(nav_()).toEqual(ANONYMOUS)
    type('Username', 'ann')
    type('Email', 'ann@x.io')
    type('Password', 'secret1')
    await submit('button[type=submit]')
    expect([location.pathname, nav_()]).toEqual(['/', signedInAs('ann')])
    expect(cookie).toMatch(new RegExp(`^${SESSION}=`))

    await click('/settings')
    expect(location.pathname).toBe('/settings')
    expect($('[placeholder="Email"]').value).toBe('ann@x.io')
    type('Short bio about you', 'I write.')
    type('Your Name', 'ann2')
    await submit('.settings-page form button[type=submit]')
    expect([location.pathname, nav_()]).toEqual(['/', signedInAs('ann2')])
    await click('/settings')
    expect($<HTMLTextAreaElement>('textarea').value).toBe('I write.')
    expect(await (await serve('/settings')).text()).toMatch(/<textarea(?![^>]*\bvalue=)[^>]*>I write\.<\/textarea>/)

    await submit('.btn-outline-danger')
    expect([location.pathname, nav_(), cookie]).toEqual(['/', ANONYMOUS, ''])

    await click('/login')
    type('Email', 'ann@x.io')
    type('Password', 'wrong')
    await submit('button[type=submit]')
    expect([location.pathname, errors()]).toEqual(['/login', ['email or password is invalid']])
    expect($('[placeholder="Email"]').value).toBe('ann@x.io') // the Draft survived the failed submit
    type('Password', 'secret1')
    await submit('button[type=submit]')
    expect([location.pathname, nav_(), errors()]).toEqual(['/', signedInAs('ann2'), []])
    expect(onError).not.toHaveBeenCalled()
  })

  it('a taken username and email come back as one inline list; the fields keep their values', async () => {
    const taken = { username: 'bob', email: 'bob@x.io', password: 'secret1' }
    keepCookies(
      await app.fetch(
        new Request(new URL('/_sleek/fn/IdentityApi.register', location.origin), {
          method: 'POST',
          headers: { origin: location.origin, 'content-type': 'application/json' },
          body: JSON.stringify(taken),
        }),
      ),
    )
    cookie = '' // registered elsewhere: this browser stays signed out
    await open('/register')
    type('Username', 'bob')
    type('Email', 'bob@x.io')
    type('Password', 'other1')
    await submit('button[type=submit]')
    expect(location.pathname).toBe('/register')
    expect(errors().sort()).toEqual(['email has already been taken', 'username has already been taken'])
    expect([$('[placeholder="Username"]').value, $('[placeholder="Password"]').value]).toEqual(['bob', 'other1'])
    expect(onError).not.toHaveBeenCalled()
  })
})

// As main.tsx runs the app: one Store, so the Account record outlives a page.
describe('the Account record, with the app Store', () => {
  const account = (store: AtomStore, name: string) => store.get(AccountRecord.atom(name))

  it('register, login and the settings page push the Account through accountWire: no pushed wire carries a token', async () => {
    const push = vi.spyOn(AccountRecord, 'push')
    const store = makeAtomStore()
    await open('/register', store)
    type('Username', 'eve')
    type('Email', 'eve@x.io')
    type('Password', 'secret1')
    await submit('button[type=submit]')
    // The server renders the page in process, where `IdentityApi.current` answers the full User, token included.
    expect((await serve('/settings')).status).toBe(200)
    await act(() => nav!.navigate('/login'))
    await flush()
    type('Email', 'eve@x.io')
    type('Password', 'secret1')
    await submit('button[type=submit]')
    expect(push.mock.calls.map(([wire]) => [wire.username, 'token' in wire])).toEqual([
      ['eve', false],
      ['eve', false],
      ['eve', false],
    ])
    expect(Option.isSome(account(store, 'eve'))).toBe(true)
    push.mockRestore()
  })

  it('the settings Draft is seeded from the Account record, and a refused save writes nothing to the map', async () => {
    await signUp('fay')
    const store = makeAtomStore()
    await open('/settings', store)
    const loaded = Option.getOrThrow(account(store, 'fay'))
    await act(() => Effect.runPromise(Effect.provideService(pushAccount({ ...loaded, bio: 'pushed' }), Store, store)))
    await flush()
    expect($<HTMLTextAreaElement>('textarea').value).toBe('pushed')

    const before = account(store, 'fay')
    type('Email', 'ann@x.io') // ann registered in the first test
    await submit('.settings-page form button[type=submit]')
    expect(errors()).toEqual(['email has already been taken'])
    expect(account(store, 'fay')).toBe(before)
  })

  it('a new username pushes the Account under it and evicts the old one; settings reopen seeded from it', async () => {
    await signUp('gus')
    const store = makeAtomStore()
    await open('/settings', store)
    expect(Option.isSome(account(store, 'gus'))).toBe(true)
    type('Your Name', 'gus2')
    await submit('.settings-page form button[type=submit]')
    expect([location.pathname, account(store, 'gus'), Option.map(account(store, 'gus2'), (a) => a.username)]).toEqual([
      '/',
      Option.none(),
      Option.some('gus2'),
    ])
    await click('/settings')
    expect($('[placeholder="Your Name"]').value).toBe('gus2')
  })
})

// The records hold one viewer's flags: the page after a viewer change finds every record evicted, then fills them anew.
describe('every record is evicted when the viewer changes, with the app Store', () => {
  /** Calls Server Service method `id` as `session`'s holder (another browser), straight on the app. */
  const call = async (id: string, input: unknown, session = '') => {
    const response = await app.fetch(
      new Request(new URL(`/_sleek/fn/${id}`, location.origin), {
        method: 'POST',
        headers: { origin: location.origin, 'content-type': 'application/json', ...(session && { cookie: session }) },
        body: JSON.stringify(input),
      }),
    )
    const { value } = await response.json()
    return { value, session: response.headers.getSetCookie()[0]?.split(';')[0] ?? session }
  }
  const register = (name: string) =>
    call('IdentityApi.register', { username: name, email: `${name}@x.io`, password: 'secret1' })
  let n = 0

  /**
   * A writer's article with one comment, opened in the app Store by a new signed-in reader, who favorites it and follows
   * the writer on its page.
   */
  const favoritedByReader = async () => {
    const writer = `w${++n}`
    const { session } = await register(writer)
    const slug: string = (
      await call('ArticlesApi.create', { title: `Flags ${n}`, description: 'd', body: 'b', tagList: [] }, session)
    ).value.slug
    const comment: number = (await call('CommentsApi.add', { slug, comment: { body: 'hi' } }, session)).value.id
    const reader = `reader${n}`
    await signUp(reader)
    const store = makeAtomStore()
    await open(`/article/${slug}`, store)
    await submit('.article-meta .favorite button')
    await submit('.article-meta .follow button')
    expect(flags()).toEqual([`Unfollow ${writer}`, true])
    return { slug, writer, reader, comment, store }
  }
  /** The article page's follow label and whether its heart shows favorited. */
  const flags = () => [
    $<HTMLElement>('.article-meta .action-btn').textContent!.trim(),
    $('.article-meta .ion-heart').parentElement!.classList.contains('btn-primary'),
  ]
  /** Whether the home list's preview of `slug` shows its heart favorited. */
  const listed = (slug: string) =>
    [...container.querySelectorAll('.article-preview')]
      .find((p) => p.querySelector(`a[href="/article/${slug}"]`))!
      .querySelector('.ion-heart')!
      .parentElement!.classList.contains('btn-primary')
  const comments = () => [...container.querySelectorAll('.card .card-text')].map((p) => p.textContent!.trim())
  const go = async (path: string) => {
    await act(() => nav!.navigate(path))
    await flush()
  }
  // Pushed again after the evict, not skipped by the old viewer's write ticks: the evict forgot them.
  const favorited = (store: AtomStore, slug: string) =>
    Option.map(store.get(ArticleRecord.atom(slug)), (a) => a.favorited)
  const following = (store: AtomStore, name: string) =>
    Option.map(store.get(ProfileRecord.atom(name)), (p) => p.following)

  it('after sign-out the same article renders favorited: false and following: false, in the list and on its page', async () => {
    const { slug, writer, reader, comment, store } = await favoritedByReader()
    await click('/settings')
    await submit('.btn-outline-danger')
    expect([location.pathname, nav_(), listed(slug), favorited(store, slug), following(store, writer)]).toEqual([
      '/',
      ANONYMOUS,
      false,
      Option.some(false),
      Option.none(),
    ])
    // Neither is pushed again on `/`: the article page's comment and the settings page's Account.
    expect([store.get(CommentRecord.atom(String(comment))), store.get(AccountRecord.atom(reader))]).toEqual([
      Option.none(),
      Option.none(),
    ])
    await go(`/article/${slug}`)
    expect([flags(), comments(), following(store, writer)]).toEqual([
      [`Follow ${writer}`, false],
      ['hi'],
      Option.some(false),
    ])
  })

  it("after sign-in the previous viewer's flags are gone", async () => {
    const { slug, writer, store } = await favoritedByReader()
    const other = `other${n}`
    await register(other) // elsewhere: this browser keeps the reader's session
    await go('/login')
    type('Email', `${other}@x.io`)
    type('Password', 'secret1')
    await submit('button[type=submit]')
    expect([location.pathname, nav_(), listed(slug), favorited(store, slug), following(store, writer)]).toEqual([
      '/',
      signedInAs(other),
      false,
      Option.some(false),
      Option.none(),
    ])
    await go(`/article/${slug}`)
    expect([flags(), following(store, writer)]).toEqual([[`Follow ${writer}`, false], Option.some(false)])
  })

  it('a viewer change found on the article page evicts before the page renders: its comments still show', async () => {
    const { slug, writer } = await favoritedByReader()
    cookie = '' // the session ended elsewhere
    await go(`/article/${slug}`)
    expect([nav_(), flags(), comments()]).toEqual([ANONYMOUS, [`Follow ${writer}`, false], ['hi']])
  })

  it('a failed login leaves the map unchanged', async () => {
    const { slug, writer, store } = await favoritedByReader()
    const held = (): Array<Option.Option<unknown>> => [
      store.get(ArticleRecord.atom(slug)),
      store.get(ProfileRecord.atom(writer)),
    ]
    const before = held()
    await go('/login')
    type('Email', `${writer}@x.io`)
    type('Password', 'wrong')
    await submit('button[type=submit]')
    expect([location.pathname, errors(), before.map(Option.isSome), held()]).toEqual([
      '/login',
      ['email or password is invalid'],
      [true, true],
      before,
    ])
  })

  it("a new username evicts the viewer's Profile record under the old one", async () => {
    const name = `kim${++n}`
    await signUp(name)
    const store = makeAtomStore()
    await open(`/profile/${name}`, store)
    const pushed = following(store, name)
    await click('/settings')
    type('Your Name', `${name}x`)
    await submit('.settings-page form button[type=submit]')
    const account = Option.isSome(store.get(AccountRecord.atom(`${name}x`)))
    expect([pushed, location.pathname, following(store, name), account]).toEqual([
      Option.some(false),
      '/',
      Option.none(),
      true,
    ])
  })
})

describe('shell', () => {
  it.each([
    ['anonymous', '', ANONYMOUS],
    ['signed-in', 'cat', signedInAs('cat')],
  ])('the %s header renders on the server and hydrates as it is, with no viewer call', async (_, name, links) => {
    if (name) await signUp(name)
    const token = cookie.split('=')[1]
    const { html, header } = await open('/')
    expect(container.querySelector('nav')).toBe(header) // the server's DOM was adopted, not replaced
    expect(nav_()).toEqual(links)
    expect(calls).not.toHaveBeenCalled() // the viewer came with the page
    if (token) expect(html).not.toContain(token) // the session stays in its HttpOnly cookie
    expect(onError).not.toHaveBeenCalled()
  })

  it.each(['/feed', '/settings', '/editor', '/editor/a-slug'])(
    '%s sends an anonymous visitor to /login',
    async (path) => {
      const response = await serve(path)
      expect([response.status, response.headers.get('location')]).toEqual([302, '/login'])
    },
  )

  it('in the browser, /settings sends a signed-out viewer to /login and lets a signed-in one in', async () => {
    await open('/')
    await act(() => nav!.navigate('/settings'))
    await flush()
    expect(location.pathname).toBe('/login')
    await act(() => nav!.dispose())
    container.remove()

    await signUp('dan')
    await open('/')
    await act(() => nav!.navigate('/settings'))
    await flush()
    expect([location.pathname, $('[placeholder="Your Name"]').value]).toEqual(['/settings', 'dan'])
  })

  it('a path no route matches is a 404 page', async () => {
    const response = await serve('/nowhere')
    expect([response.status, (await response.text()).includes('Page not found')]).toEqual([404, true])
  })
})
