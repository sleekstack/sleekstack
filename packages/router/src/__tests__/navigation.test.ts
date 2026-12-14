// @vitest-environment jsdom
import { Atom } from '@sleekstack/core'
import { Cause, Data, Effect, Schema } from 'effect'
const act = async <T>(f: () => T | Promise<T>): Promise<T> => await f()
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { el, Head, Pending, useAtomValue, useLocal, useSetAtom } from '@sleekstack/ui'
import { jsx as rawJsx } from '@sleekstack/ui/jsx-runtime'
import {
  Base,
  Locale,
  handle,
  Link,
  loader,
  type Loader,
  type Navigation,
  notFound,
  onPageShown,
  redirect,
  router,
  type Router,
  routes,
  startRouter,
  Slot,
  useLoader,
  withPageRewrite,
} from '../index'
import { RedirectLoop } from '../resolve'
import { type Params as Params_, Route as Route_, type RouteTable as RouteTable_ } from '../index'

// The matched route's params, typed from `table[name]`.
const params = <T extends RouteTable_, K extends keyof T & string>(_table: T, _name: K) =>
  Effect.map(Route_, (m) => m.params as Params_<T[K]>)

const jsx = (type: any, props: any) => rawJsx(type, props)
const table = routes({
  home: '/',
  user: '/users/:id',
  old: '/old',
  loop: '/loop/:n',
  gone: '/gone',
  broken: '/broken',
  slow: '/slow',
  toBroken: '/to-broken',
  hidden: '/hidden',
  lazy: '/lazy',
  hiddenGone: '/hidden-gone',
  titled: '/titled',
})

class Teapot extends Data.TaggedError('Teapot')<{ readonly status: number }> {}
let calls = 0
let stopped = 0
let failures = 0
const user = loader(
  'user',
  Schema.String,
  Effect.flatMap(params(table, 'user'), ({ id }) => Effect.sync(() => (calls++, `user ${id}`))),
)
const old = loader('old', Schema.String, redirect('/users/1'))
const loop = loader(
  'loop',
  Schema.String,
  Effect.flatMap(params(table, 'loop'), ({ n }) => redirect(`/loop/${Number(n) + 1}`)),
)
const gone = loader('gone', Schema.String, notFound())
const broken = loader(
  'broken',
  Schema.String,
  Effect.suspend(() => (failures++, Effect.fail(new Teapot({ status: 418 })))),
)
const toBroken = loader('toBroken', Schema.String, redirect('/broken'))
const slow = loader('slow', Schema.String, Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(() => stopped++))))

const read = (l: Loader<string, string, any, any>) => () =>
  Effect.catch(
    Effect.map(useLoader(l), (s) => el('h1', {}, s)),
    (e) => (e instanceof Teapot ? Effect.succeed(el('p', {}, 'error')) : Effect.fail(e)),
  )
const app = router({
  table,
  pages: {
    home: {
      render: () =>
        jsx('nav', {
          children: [jsx('a', { href: '/users/7', children: 'seven' }), jsx('a', { href: '#top', children: 'top' })],
        }),
    },
    user: { render: read(user), loaders: [user] },
    old: { render: read(old), loaders: [old] },
    loop: { render: read(loop), loaders: [loop] },
    gone: { render: read(gone), loaders: [gone] },
    broken: { render: read(broken), loaders: [broken] },
    slow: { render: read(slow), loaders: [slow], fallback: 'wait' },
    toBroken: { render: read(toBroken), loaders: [toBroken] },
    // Pages reading a loader they do not declare.
    hidden: { render: read(old) },
    // No manual `Pending`: the router wraps the page with its `fallback`.
    lazy: { render: read(slow), fallback: 'wait' },
    hiddenGone: { render: read(gone) },
    titled: { render: () => jsx(Head, { children: jsx('title', { children: 'Titled' }) }) },
  },
  notFound: () => Effect.succeed(el('h1', {}, 'not found')),
})

const get = (path: string, opts = {}) => handle(app, new Request(`http://x.test${path}`), opts)

describe('handle', () => {
  afterEach(() => void ((calls = 0), (failures = 0)))

  it.each([
    ['/users/7', 200, 'user 7'],
    ['/nowhere', 404, 'not found'],
    ['/gone', 404, 'not found'],
    ['/broken', 418, '<p>error</p>'],
  ])('%s responds %i with the page', async (path, status, text) => {
    const res = await get(path)
    expect(res.status).toBe(status)
    expect(await res.text()).toContain(text)
  })

  it('sends loader results so the client need not load them', async () => {
    const html = await (await get('/users/7')).text()
    expect(html).toMatch(/data-sleek-hydrate[\s\S]*user 7/)
    expect(calls).toBe(1)
  })

  it('a loader redirect is a 302 to where the redirects end', async () => {
    const res = await get('/old')
    expect([res.status, res.headers.get('location')]).toEqual([302, '/users/1'])
  })

  it('a redirect to a failing page is a 302 to it', async () => {
    const res = await get('/to-broken')
    expect([res.status, res.headers.get('location')]).toEqual([302, '/broken'])
  })

  it('an undeclared loader redirects a string render', async () => {
    const res = await get('/hidden')
    expect([res.status, res.headers.get('location')]).toEqual([302, '/users/1'])
  })

  it.each([
    ['/broken', 418],
    ['/old', 302],
    ['/gone', 404],
    ['/loop/0', 500],
  ])('streaming %s settles its declared loaders first: %i', async (path, status) => {
    expect((await get(path, { stream: true, onError: () => {} })).status).toBe(status)
  })

  it('a redirect loop past the bound is a 500 with a RedirectLoop', async () => {
    const errors: Array<unknown> = []
    const res = await get('/loop/0', { onError: (c: Cause.Cause<unknown>) => errors.push(Cause.squash(c)) })
    expect(res.status).toBe(500)
    expect(errors[0]).toBeInstanceOf(RedirectLoop)
  })
})

const deferred = <A>() => {
  let release!: (value: A) => void
  const promise = new Promise<A>((resolve) => (release = resolve))
  return { promise, release }
}
const snapshot = () => [location.href, history.state, history.length, vi.mocked(window.scrollTo).mock.calls.length]
const paints = () => {
  const frames = new Map<number, FrameRequestCallback>()
  let id = 0
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++id, cb), id))
  vi.stubGlobal('cancelAnimationFrame', (key: number) => frames.delete(key))
  return async () => {
    await new Promise<void>((resolve) => setImmediate(resolve))
    const pending = [...frames.values()]
    frames.clear()
    for (const cb of pending) cb(2000)
    await new Promise<void>((resolve) => setImmediate(resolve))
  }
}

describe('startRouter', () => {
  let nav: Navigation | undefined
  const container = () => document.body.firstElementChild!
  // Effect 4 resumes fibers on later macrotasks (setImmediate): drain a few of those, then a timer turn.
  const flush = () =>
    act(async () => {
      for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r))
      await new Promise((r) => setTimeout(r, 10))
    })
  beforeAll(() => {
    window.scrollTo = vi.fn() as never
  })
  afterEach(async () => {
    await act(async () => void (await nav?.dispose()))
    nav = undefined
    stopped = 0
    vi.unstubAllGlobals()
  })
  const start = async (path: string, html = '', r: Router<any, any> = app) => {
    history.replaceState(null, '', path)
    document.body.innerHTML = `<div>${html}</div>`
    await act(async () => void (nav = await startRouter(r, { container: container() })))
  }

  it('waits for content, not the mounted fallback, and discards work after Back', async () => {
    const log: string[] = []
    const wait = deferred<void>()
    const abandoned = deferred<void>()
    const delayed = (name: string, hold: Promise<void>) => ({
      fallback: 'loading',
      render: () =>
        Effect.gen(function* () {
          yield* onPageShown(
            name,
            Effect.sync(() => void log.push(name)),
          )
          yield* Effect.promise(() => hold)
          return el('p', {}, name)
        }),
    })
    const home = () => Effect.succeed(el('p', {}, 'home'))
    const r = router({
      table: routes({ home: '/', a: '/a', b: '/b' }),
      pages: {
        home: { render: home },
        a: delayed('a', wait.promise),
        b: delayed('b', abandoned.promise),
      },
      notFound: home,
    })
    await start('/', '', r)
    await nav!.navigate('/a')
    expect([container().textContent, log]).toEqual(['loading', []])
    wait.release()
    await vi.waitFor(() => expect([container().textContent, log]).toEqual(['a', ['a']]))
    await nav!.navigate('/b')
    expect(container().textContent).toBe('loading')
    history.back()
    await vi.waitFor(() => expect(container().textContent).toBe('a'))
    abandoned.release()
    await flush()
    expect(log).toEqual(['a', 'a'])
  })

  it('does not replay the last opening on an unrelated Page', async () => {
    const record = vi.fn()
    const editor = () => Effect.succeed(el('p', {}, 'editor'))
    const r = router({
      table: routes({ article: '/', editor: '/edit' }),
      pages: {
        article: { render: () => Effect.as(onPageShown('article', Effect.sync(record)), el('p', {}, 'article')) },
        editor: { render: editor },
      },
      notFound: editor,
    })
    await start('/', '', r)
    await nav!.navigate('/edit')
    expect(container().textContent).toBe('editor')
    expect(record).toHaveBeenCalledOnce()
  })

  it('dispatches only the last work on the winning mount, never on hydration or rerender', async () => {
    const log: string[] = []
    const pause = deferred<void>()
    const entered = deferred<void>()
    let update!: (n: number) => void
    const article = (name: string) => () =>
      jsx(function* () {
        const [n, set] = yield* useLocal(0)
        update = set
        for (const key of ['old', name])
          yield* onPageShown(
            'article',
            Effect.sync(() => void log.push(key)),
          )
        if (name === 'slow') {
          entered.release()
          yield* Effect.promise(() => pause.promise)
        }
        return el('p', {}, `${name}${n}`)
      }, {})
    const r = router({
      table: routes({ a: '/', slow: '/slow', b: '/b' }),
      pages: {
        a: { render: article('a') },
        slow: { render: article('slow') },
        b: { render: article('b') },
      },
      notFound: article('missing'),
    })
    const html = await (await handle(r, new Request('http://test/'))).text()
    log.length = 0
    await start('/', html, r)
    expect(log).toEqual([])
    const late = nav!.navigate('/slow')
    await entered.promise
    const winner = nav!.navigate('/b')
    pause.release()
    await Promise.all([late, winner])
    update(1)
    await flush()
    expect([container().textContent, log]).toEqual(['b1', ['b']])
  })

  it.each([false, true])(
    'paints only the nearest Loading page for unread declared data (hydrate %s)',
    async (hydrate) => {
      const paint = paints()
      const wait = deferred<string>()
      const load = vi.fn(() => wait.promise)
      const data = loader('unread', Schema.String, Effect.promise(load))
      const layout = {
        kind: 'layout' as const,
        id: {},
        wrap: (children: unknown) => jsx('main', { children: [jsx('nav', { children: 'header' }), children] }),
      }
      const loading = (text: string) => ({
        kind: 'loading' as const,
        id: {},
        fallback: () => jsx('p', { children: text }),
        wrap: <T>(child: T) => child,
      })
      const page = (text: string, loaders: (typeof data)[] = []) => {
        const leaf = () => jsx('article', { children: text })
        return {
          render: () => layout.wrap(leaf()),
          loaders,
          chain: { wraps: [layout, loading('outer'), loading('inner')], leaf },
        }
      }
      const r = router({
        table: routes({ a: '/', b: '/b' }),
        pages: { a: page('ready'), b: page('done', [data]) },
        notFound: app.notFound,
      })
      await start('/', hydrate ? await (await handle(r, new Request('http://x.test/'))).text() : '', r)
      const header = container().querySelector('nav')
      const done = vi.fn()
      const visit = nav!.navigate('/b').then(done)
      await paint()
      expect(container().textContent).toBe('headerinner')
      expect(container().querySelector('nav')).toBe(header)
      expect(done).not.toHaveBeenCalled()
      wait.release('ok')
      await visit
      expect(container().textContent).toBe('headerdone')
      expect(container().querySelector('nav')).toBe(header)
      expect(load).toHaveBeenCalledOnce()
      await nav!.navigate('/')
      await paint()
      expect(container().textContent).toBe('headerready')
    },
  )

  it.each(['Back', 'newer visit'])('discards late Page and Slot results after %s', async (mode) => {
    const paint = paints()
    const old = deferred<string>()
    const fresh = deferred<string>()
    const data = loader(
      'tag',
      Schema.String,
      Effect.flatMap(Route_, (r) => Effect.promise(() => (r.params.tag === 'old' ? old.promise : fresh.promise))),
    )
    const component = () => Effect.map(Route_, (r) => el('aside', {}, r.params.tag!))
    const layout = {
      kind: 'layout' as const,
      id: {},
      slots: [['side', undefined]] as const,
      wrap: (children: unknown) =>
        jsx('main', {
          children: [children, jsx(Slot, { name: 'side', candidates: [{ path: '/tag/:tag', component }] })],
        }),
    }
    const loading = {
      kind: 'loading' as const,
      id: {},
      fallback: () => jsx('p', { children: 'wait' }),
      wrap: <T>(child: T) => child,
    }
    const leaf = read(data)
    const r = router({
      table: routes({ home: '/', tag: '/tag/:tag' }),
      pages: {
        home: { render: () => layout.wrap('home') },
        tag: { render: () => layout.wrap(leaf()), loaders: [data], chain: { wraps: [layout, loading], leaf } },
      },
      notFound: app.notFound,
    })
    await start('/', '', r)
    const abandoned = nav!.navigate('/tag/old')
    await paint()
    expect(container().textContent).toBe('waitold')
    const next = mode === 'Back' ? history.back() : nav!.navigate('/tag/new')
    await paint()
    const expected = mode === 'Back' ? 'home' : 'waitnew'
    await vi.waitFor(() => expect(container().textContent).toBe(expected))
    old.release('late')
    await abandoned
    await paint()
    expect(container().textContent).toBe(expected)
    fresh.release('ready')
    await next
    expect(container().textContent).toBe(mode === 'Back' ? 'home' : 'readynew')
  })

  it('keeps the hydrated layout but not the previous Pending child on a prefetched visit', async () => {
    const layout = {
      kind: 'layout' as const,
      id: {},
      wrap: (children: unknown) => jsx('main', { children: [jsx('nav', { children: 'header' }), children] }),
    }
    const data = loader('preview', Schema.String, Effect.succeed('article'))
    const paths = routes({ feed: '/', article: '/article' })
    const Content = function* () {
      const route = yield* Route_
      const [initial] = yield* useLocal(route.name)
      return jsx(Link, { table: paths, href: '/article', loaders: [data], children: initial })
    }
    const page = (loaders: (typeof data)[]) => {
      const loading = {
        kind: 'loading' as const,
        id: {},
        fallback: () => jsx('p', { children: 'wait' }),
        wrap: (children: unknown) => jsx(Pending, { stream: true, fallback: 'wait', children }),
      }
      const leaf = () => jsx(Content, {})
      return { render: () => layout.wrap(loading.wrap(leaf())), loaders, chain: { wraps: [layout, loading], leaf } }
    }
    const r = router({ table: paths, pages: { feed: page([]), article: page([data]) }, notFound: app.notFound })
    await start('/', await (await handle(r, new Request('http://x.test/'))).text(), r)
    const header = container().querySelector('nav')
    const link = container().querySelector('a')!
    link.dispatchEvent(new MouseEvent('mouseenter'))
    await flush()
    await nav!.navigate('/article')
    await flush()
    expect(container().querySelector('nav')).toBe(header)
    expect(container().querySelector('a')?.textContent).toBe('article')
  })

  it('keeps a shared layout live during its refresh but never enters an unchecked layout', async () => {
    const paint = paints()
    const refresh = deferred<string>()
    const check = deferred<void>()
    const viewer = loader(
      'viewer',
      Schema.String,
      Effect.flatMap(Route_, (m) => (m.pathname === '/' ? Effect.succeed('a') : Effect.promise(() => refresh.promise))),
    )
    const guard = loader(
      'guard',
      Schema.String,
      Effect.andThen(
        Effect.promise(() => check.promise),
        redirect('/'),
      ),
    )
    const root = {
      kind: 'layout' as const,
      id: {},
      loaders: [viewer],
      wrap: (children: unknown) => jsx('main', { children: [jsx('nav', { children: 'public' }), children] }),
    }
    const protectedLayout = {
      ...root,
      id: {},
      loaders: [guard],
      wrap: (child: unknown) => jsx('aside', { children: ['private', child] }),
    }
    const fallback = vi.fn(() => jsx('p', { children: 'wait' }))
    const loading = { kind: 'loading' as const, id: {}, fallback, wrap: <T>(child: T) => child }
    const leaf = () => jsx('p', { children: 'ready' })
    const code = { render: leaf, loaders: [viewer], chain: { wraps: [root, loading], leaf } }
    const guarded = { ...code, loaders: [viewer, guard], chain: { wraps: [root, protectedLayout, loading], leaf } }
    const r = router({
      table: routes({ home: '/', feed: '/feed', settings: '/settings' }),
      pages: { home: code, feed: code, settings: guarded },
      notFound: app.notFound,
    })
    await start('/', '', r)
    const header = container().querySelector('nav')
    const visit = nav!.navigate('/feed')
    await paint()
    expect(container().textContent).toBe('publicwait')
    expect(container().querySelector('nav')).toBe(header)
    refresh.release('a')
    await visit
    const guardedVisit = nav!.navigate('/settings')
    await paint()
    expect(container().textContent).toBe('publicready')
    check.release()
    await guardedVisit
    await paint()
    expect(location.pathname).toBe('/')
    expect(fallback).toHaveBeenCalledOnce()
  })

  it('reserves one entry, cancels a late redirect on same-address Back and ignores disposal', async () => {
    const paint = paints()
    const wait = deferred<void>()
    const late = loader(
      'late',
      Schema.String,
      Effect.uninterruptible(
        Effect.andThen(
          Effect.promise(() => wait.promise),
          redirect('/gone'),
        ),
      ),
    )
    const leaf = () => jsx('p', { children: 'done' })
    const chain = {
      wraps: [
        {
          kind: 'loading' as const,
          id: {},
          wrap: <T>(child: T) => child,
          fallback: () => jsx('p', { children: 'waiting' }),
        },
      ],
      leaf,
    }
    const r = router({ ...app, pages: { ...app.pages, slow: { render: leaf, chain, loaders: [late] } } })

    await start('/', '', r)
    const push = vi.spyOn(history, 'pushState')
    const visit = nav!.navigate('/slow?q=1')
    await paint()
    expect([location.search, container().textContent]).toEqual(['?q=1', 'waiting'])
    expect(push).toHaveBeenCalledOnce()
    history.back()
    await vi.waitFor(() => expect(container().textContent).toBe('seventop'))
    const before = snapshot()
    wait.release()
    await visit
    expect(snapshot()).toEqual(before)
    push.mockRestore()
    const abandoned = nav!.navigate('/slow')
    await nav!.dispose()
    await paint()
    await abandoned
    expect(container().textContent).toBe('')
  })

  it('hydrates server HTML, follows link clicks, and restores scroll on back', async () => {
    const res = await get('/')
    await start('/', await res.text())
    Object.defineProperty(window, 'scrollY', { value: 120, configurable: true })
    await act(async () => void container().querySelector('a')!.click())
    await flush()
    expect([location.pathname, container().textContent]).toEqual(['/users/7', 'user 7'])
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
    await act(async () => history.back())
    await flush()
    await flush()
    expect([location.pathname, container().querySelector('nav')?.textContent]).toEqual(['/', 'seventop'])
    expect(window.scrollTo).toHaveBeenLastCalledWith(0, 120)
    expect(calls).toBe(1) // hydrated from the server's results
    await act(() => nav!.navigate('/users/7'))
    expect(calls).toBe(2) // a navigation loads again
  })

  it('hydrates the rewrite target and restores it on back without changing the address', async () => {
    const r = router({
      ...app,
      pages: {
        ...app.pages,
        user: {
          loaders: [user],
          render: () =>
            Effect.gen(function* () {
              const route = yield* Route_
              return el('h1', {}, `${yield* useLoader(user)} ${route.search} (${yield* Base})`)
            }),
        },
      },
    })
    const address = '/?source=one#top'
    const target = new URL('http://x.test/de/users/9?next=%2Fx&ref=two')
    const response = await handle(r, new Request(target), { base: '/de' })
    const html = await withPageRewrite(response, target, '/de').text()
    const before = calls
    history.replaceState(null, '', address)
    document.body.innerHTML = `<div>${html}</div>`
    const heading = container().querySelector('h1')
    const onError = vi.fn()
    nav = await startRouter(r, { container: container(), onError })
    expect(container().querySelector('h1')).toBe(heading)
    const check = () => expect([location.pathname + location.search + location.hash, container().textContent])
    check().toEqual([address, 'user 9 ?next=%2Fx&ref=two (/de)'])
    expect(calls).toBe(before)
    expect(onError).not.toHaveBeenCalled()

    const fragment = new Promise((resolve) => addEventListener('popstate', resolve, { once: true }))
    location.hash = '#details'
    await fragment
    expect(calls).toBe(before)
    await nav.navigate('/users/7')
    check().toEqual(['/de/users/7', 'user 7  (/de)'])
    history.back()
    await vi.waitFor(() => check().toEqual(['/?source=one#details', 'user 9 ?next=%2Fx&ref=two (/de)']))
    expect(calls).toBe(before + 2)
    history.forward()
    await vi.waitFor(() => check().toEqual(['/de/users/7', 'user 7  (/de)']))
  })

  it('applies a leftover missing swap before selecting the rewritten page and keeps its base', async () => {
    const held = deferred<void>()
    const load = vi.fn(() =>
      Effect.andThen(
        Effect.promise(() => held.promise),
        notFound(),
      ),
    )
    const article = loader('article', Schema.String, Effect.suspend(load))
    const site = router({
      table: routes({ item: '/item' }),
      pages: {
        item: {
          loaders: [article],
          deferred: [article],
          render: () => jsx(Pending, { stream: true, fallback: 'wait', children: useLoader(article) }),
        },
      },
      notFound: () => Effect.map(Base, (base) => el('h1', {}, `missing ${base}`)),
    })
    const target = new URL('http://x.test/de/item')
    const res = await handle(site, new Request(target), { base: '/de' })
    held.release()
    const html = await withPageRewrite(res, target, '/de').text()
    expect(html).toContain('data-sleek-not-found')
    await start('/de/alias', html, site)
    expect([location.pathname, container().innerHTML, load.mock.calls.length]).toEqual([
      '/de/alias',
      '<h1>missing /de</h1>',
      1,
    ])
  })

  it('hydrates not-found markup when the matched rewrite target returns notFound', async () => {
    const target = new URL('http://x.test/gone')
    const response = await get(target.pathname)
    expect(response.status).toBe(404)
    await start('/users/9', await withPageRewrite(response, target, '').text())
    expect([location.pathname, container().innerHTML]).toEqual(['/users/9', '<h1>not found</h1>'])
  })

  it('hydrates a page rendered at /users/9 when opened at /users/9/ without reloading (prerendered, trailing slash)', async () => {
    const before = calls
    const res = await get('/users/9')
    await start('/users/9/', await res.text())
    expect([container().textContent, calls - before]).toEqual(['user 9', 1])
    await act(() => nav!.navigate('/users/9'))
    expect([container().textContent, calls - before]).toEqual(['user 9', 2]) // the hydrated result is not reused
  })

  it("reports a failure it cannot show through the browser's reportError, without an onError", async () => {
    // jsdom has no `reportError`; a browser's logs the error and fires the window's `error` event.
    const reportError = vi.fn()
    vi.stubGlobal('reportError', reportError)
    try {
      await start('/')
      await act(() => nav!.navigate('/loop/0'))
      expect(reportError.mock.calls[0]?.[0]).toBeInstanceOf(RedirectLoop)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('leaves a fragment link of the shown page to the browser', async () => {
    await start('/')
    const a = container().querySelectorAll('a')[1]!
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    vi.mocked(window.scrollTo).mockClear()
    a.dispatchEvent(ev)
    await flush()
    expect(container().querySelector('nav')).not.toBeNull()
    expect([ev.defaultPrevented, location.hash]).toEqual([false, '#top'])
    expect(window.scrollTo).not.toHaveBeenCalled()
  })

  it('a redirect replaces the URL with its target; a not-found shows the not-found page', async () => {
    await start('/old')
    expect([location.pathname, container().textContent]).toEqual(['/users/1', 'user 1'])
    await act(() => nav!.navigate('/gone'))
    expect([location.pathname, container().textContent]).toEqual(['/gone', 'not found'])
  })

  it('the latest navigation wins and the interrupted loads stop', async () => {
    await start('/')
    let first!: Promise<void>
    await act(async () => void (first = nav!.navigate('/slow')))
    // Let the slow load start before the next navigation supersedes it.
    await act(() => new Promise((r) => setTimeout(r, 0)))
    await act(() => nav!.navigate('/users/3'))
    await first
    expect(stopped).toBe(1)
    expect([location.pathname, container().textContent]).toEqual(['/users/3', 'user 3'])
  })

  it("shows the page's fallback while a loader it reads is pending, with no manual Pending", async () => {
    await start('/')
    await act(() => nav!.navigate('/lazy'))
    expect([location.pathname, container().textContent]).toEqual(['/lazy', 'wait'])
  })

  it('an action redirect navigates', async () => {
    const go = { render: () => jsx('form', { action: () => redirect('/users/9'), children: jsx('button', {}) }) }
    const withForm = router({ ...app, table: routes({ ...table, form: '/form' }), pages: { ...app.pages, form: go } })
    history.replaceState(null, '', '/form')
    document.body.innerHTML = '<div></div>'
    await act(async () => void (nav = await startRouter(withForm, { container: container() })))
    await act(async () => void container().querySelector('button')!.click())
    await flush()
    expect([location.pathname, container().textContent]).toEqual(['/users/9', 'user 9'])
  })

  describe('the page being left', () => {
    // Pages that re-render on an atom write and read one loader; `bump` writes the atom of the page last rendered.
    const tick = Atom.make(0)
    let bump: (n: number) => void = () => {}
    let guards = 0
    let out = false
    const guard = loader(
      'guard',
      Schema.String,
      Effect.suspend(() => (guards++, out ? redirect('/') : Effect.succeed('in'))),
    )
    let fresh = 0
    let gate = Promise.resolve()
    const gated = loader(
      'gated',
      Schema.String,
      Effect.promise(() => gate.then(() => `v${++fresh}`)),
    )
    // Reads `gated` too, as a guard reads the loader it checks.
    const derived = loader(
      'derived',
      Schema.String,
      Effect.map(useLoader(gated), (s) => `${s}!`),
    )
    const away = loader('away', Schema.String, Effect.andThen(Effect.yieldNow, redirect('/users/1')))
    const watch = (l: Loader<string, string, any, any>) => () =>
      jsx(
        () =>
          Effect.gen(function* () {
            const n = yield* useAtomValue(tick)
            bump = yield* useSetAtom(tick)
            return el('h1', {}, `${yield* useLoader(l)} ${n}`)
          }),
        {},
      )
    const hop: { render: () => unknown; loaders?: ReadonlyArray<Loader<any, any, any, any>> } = {
      render: read(guard),
      loaders: [guard, away],
    }
    const links = () =>
      jsx('nav', {
        children: ['/users/7', '/users/8'].map((href) => jsx(Link, { href, table, loaders: [user], children: href })),
      })
    const watching = router({
      ...app,
      table: routes({
        ...table,
        guarded: '/guarded',
        same: '/same',
        pair: '/pair',
        peek: '/peek',
        hop: '/hop',
        links: '/links',
      }),
      pages: {
        ...app.pages,
        user: { render: watch(user), loaders: [user] },
        guarded: { render: watch(guard), loaders: [guard] },
        same: { render: watch(gated), loaders: [gated] },
        pair: { render: watch(derived), loaders: [gated, derived] },
        peek: { render: watch(gated) },
        hop: hop as never,
        links: { render: links },
      },
    })

    it.each([
      ['/users/1', () => calls],
      ['/guarded', () => guards],
    ])(
      're-renders at %s from its held results while the next page loads: no loader, no redirect',
      async (path, count) => {
        out = false
        await start(path, '', watching)
        const before = count()
        out = true
        await act(async () => void nav!.navigate('/slow'))
        await act(async () => bump(1))
        await flush()
        expect([count() - before, location.pathname, container().textContent]).toEqual([
          0,
          path,
          expect.stringMatching(/ 1$/),
        ])
      },
    )

    it('a navigation to the shown pathname loads it fresh; the page being left keeps its value until the swap', async () => {
      fresh = 0
      gate = Promise.resolve()
      await start('/same', '', watching)
      let open!: () => void
      gate = new Promise((r) => (open = r))
      let done!: Promise<void>
      await act(async () => void (done = nav!.navigate('/same?tab=2')))
      await act(async () => bump(1))
      await flush()
      expect(container().textContent).toBe('v1 1')
      open()
      await act(() => done)
      expect([location.search, container().textContent, fresh]).toEqual(['?tab=2', 'v2 0', 2])
      await act(async () => history.back())
      await flush()
      await flush()
      expect([location.search, container().textContent, fresh]).toEqual(['', 'v3 0', 3])
    })

    it.each([
      ['/pair', 'v2! 0'],
      ['/peek', 'v2 0'],
    ])(
      '%s loads each loader once more on a navigation to its pathname, shared and undeclared reads included',
      async (path, text) => {
        fresh = 0
        gate = Promise.resolve()
        await start(path, '', watching)
        expect(fresh).toBe(1)
        await act(() => nav!.navigate(`${path}?tab=2`))
        expect([container().textContent, fresh]).toEqual([text, 2])
      },
    )

    it("after a redirect, an intermediate hop's results are dropped: an undeclared read there loads again", async () => {
      out = false
      guards = 0
      hop.loaders = [guard, away]
      await start('/', '', watching)
      await act(() => nav!.navigate('/hop'))
      expect([location.pathname, guards]).toEqual(['/users/1', 1])
      hop.loaders = []
      await act(() => nav!.navigate('/hop'))
      expect([location.pathname, container().textContent, guards]).toEqual(['/hop', 'in', 2])
    })

    it('a prefetch of the next page serves it; an unread prefetch survives other navigations', async () => {
      await start('/links', '', watching)
      const before = calls
      for (const a of container().querySelectorAll('a')) a.dispatchEvent(new MouseEvent('mouseenter'))
      await flush()
      await act(() => nav!.navigate('/users/7'))
      await act(() => nav!.navigate('/users/8'))
      expect([container().textContent, calls - before]).toEqual(['user 8 0', 2])
    })
  })

  describe('a page with load', () => {
    // A fresh router per test: a page's loaded code is cached on the page.
    let loads = 0
    let ran = 0
    let reject: false | 'sync' | 'async' = false
    let gate = Promise.resolve()
    const counted = loader(
      'counted',
      Schema.String,
      Effect.sync(() => `ran ${++ran}`),
    )
    const lazyApp = (render = read(counted)) =>
      router({
        table: routes({ home: '/', code: '/code', other: '/other' }),
        pages: {
          home: { render: () => Effect.succeed(el('p', {}, 'home')) },
          other: { render: () => Effect.succeed(el('p', {}, 'other')) },
          code: {
            load: () => {
              loads++
              if (reject === 'sync') throw new Error('no chunk')
              return gate.then(() => {
                if (reject) throw new Error('chunk failed')
                return { render, loaders: [counted] }
              })
            },
          },
        },
        notFound: () => Effect.succeed(el('h1', {}, 'not found')),
      })
    afterEach(() => void ((loads = 0), (ran = 0), (reject = false), (gate = Promise.resolve())))

    it('handle answers it after awaiting its code; concurrent requests share one load', async () => {
      const r = lazyApp()
      const texts = await Promise.all(
        ['/code', '/code'].map(async (p) => (await handle(r, new Request(`http://x.test${p}`))).text()),
      )
      expect([texts, loads]).toEqual([[expect.stringContaining('ran'), expect.stringContaining('ran')], 1])
    })

    it('a navigation loads its code once, before its loaders run', async () => {
      await start('/', '', lazyApp())
      let open!: () => void
      gate = new Promise((r) => (open = r))
      let done!: Promise<void>
      await act(async () => void (done = nav!.navigate('/code')))
      await flush()
      expect([loads, ran, location.pathname]).toEqual([1, 0, '/'])
      open()
      await act(() => done)
      await act(() => nav!.navigate('/other'))
      await act(() => nav!.navigate('/code'))
      expect([container().textContent, loads, ran]).toEqual(['ran 2', 1, 2])
    })

    it('an interrupted navigation leaves the load running for the next one to share', async () => {
      await start('/', '', lazyApp())
      let open!: () => void
      gate = new Promise((r) => (open = r))
      await act(async () => void nav!.navigate('/code'))
      await act(() => nav!.navigate('/other'))
      let done!: Promise<void>
      await act(async () => void (done = nav!.navigate('/code')))
      open()
      await act(() => done)
      expect([location.pathname, container().textContent, loads]).toEqual(['/code', 'ran 1', 1])
    })

    it.each(['async', 'sync'] as const)(
      'a %s rejected load fails that navigation with a LazyLoadError and a later navigation retries',
      async (mode) => {
        const errors: unknown[] = []
        history.replaceState(null, '', '/')
        document.body.innerHTML = '<div></div>'
        const onError = (c: Cause.Cause<unknown>) => void errors.push(Cause.squash(c))
        await act(async () => void (nav = await startRouter(lazyApp(), { container: container(), onError })))
        reject = mode
        await act(() => nav!.navigate('/code'))
        expect([errors.map((e) => (e as { _tag?: string })._tag), ran]).toEqual([['LazyLoadError'], 0])
        reject = false
        await act(() => nav!.navigate('/code'))
        expect([container().textContent, loads]).toEqual(['ran 1', 2])
      },
    )

    it('the first page loads its code before hydrating the server markup', async () => {
      const html = await (await handle(lazyApp(), new Request('http://x.test/code'))).text()
      await start('/code', html, lazyApp())
      expect([container().textContent, loads, ran]).toEqual(['ran 1', 2, 1])
    })

    it("a link clicked while the first page's code loads is the browser's; hydration still completes", async () => {
      const linked = () => jsx('div', { children: [jsx('a', { href: '/other', children: 'other' }), read(counted)()] })
      const html = await (await handle(lazyApp(linked), new Request('http://x.test/code'))).text()
      let open!: () => void
      gate = new Promise((r) => (open = r))
      history.replaceState(null, '', '/code')
      document.body.innerHTML = `<div>${html}</div>`
      let started!: Promise<Navigation>
      await act(async () => void (started = startRouter(lazyApp(linked), { container: container() })))
      const ev = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
      container().querySelector('a')!.dispatchEvent(ev)
      open()
      await act(async () => void (nav = await started))
      expect([ev.defaultPrevented, location.pathname, container().textContent]).toEqual([false, '/code', 'otherran 1'])
    })
  })
})

it('keeps the domain locale through navigation without adding a Base', async () => {
  const render = () =>
    Effect.gen(function* () {
      return el('p', {}, `${yield* Locale}:${yield* Base}`)
    })
  const site = router({
    table: routes({ home: '/', next: '/next' }),
    pages: { home: { render }, next: { render } },
    notFound: render,
  })
  const html = await (await handle(site, new Request('https://de.test/'), { locale: 'de' })).text()
  expect(html).toContain('de:')
  history.replaceState(null, '', '/')
  document.body.innerHTML = `<div>${html}</div>`
  const container = document.body.firstElementChild!
  window.scrollTo = vi.fn() as never
  const nav = await startRouter(site, { container, locale: 'de' })
  try {
    await nav.navigate('/next')
    expect([location.pathname, container.textContent]).toEqual(['/next', 'de:'])
  } finally {
    await nav.dispose()
  }
})

describe('a base path (a locale segment)', () => {
  const based = router({
    table: routes({ home: '/', user: '/users/:id', old: '/old' }),
    pages: {
      home: {
        render: () =>
          jsx('nav', {
            children: [
              jsx(Link, { table, href: '/users/7', children: 'seven' }),
              jsx('a', { href: '/', hreflang: 'en', children: 'English' }),
            ],
          }),
      },
      user: { render: read(user), loaders: [user] },
      old: { render: read(old), loaders: [old] },
    },
    notFound: () => Effect.succeed(el('h1', {}, 'not found')),
  })
  const at = (path: string) => handle(based, new Request(`http://x.test${path}`), { base: '/de' })

  it('handle matches under the base and redirects back under it', async () => {
    const res = await at('/de/users/7')
    expect([res.status, await res.text()]).toEqual([200, expect.stringContaining('user 7')])
    const moved = await at('/de/old')
    expect([moved.status, moved.headers.get('location')]).toEqual([302, '/de/users/1'])
    expect(await (await at('/de')).text()).toContain('href="/de/users/7"')
  })

  it('startRouter keeps the base in the address bar and leaves hreflang links to the browser', async () => {
    const html = await (await at('/de')).text()
    history.replaceState(null, '', '/de')
    document.body.innerHTML = `<div>${html}</div>`
    const container = document.body.firstElementChild!
    const nav = await startRouter(based, { container, base: '/de' })
    window.scrollTo = vi.fn() as never
    container.querySelector<HTMLAnchorElement>('a[href="/de/users/7"]')!.click()
    await new Promise((r) => setTimeout(r, 0))
    expect([location.pathname, container.textContent]).toEqual(['/de/users/7', 'user 7'])
    await nav.navigate('/old')
    expect(location.pathname).toBe('/de/users/1')
    await nav.navigate('/')
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    container.querySelector('a[hreflang]')!.dispatchEvent(click)
    expect(click.defaultPrevented).toBe(false)
    await nav.dispose()
  })
})
