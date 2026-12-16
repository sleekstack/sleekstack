// @vitest-environment jsdom
import { Effect, Layer, Option, Schema } from 'effect'
const act = async <T>(f: () => T | Promise<T>): Promise<T> => await f()
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { el, hydrateMount, mount, type Mounted, renderToString } from '@sleekstack/ui'
import { jsx as rawJsx } from '@sleekstack/ui/jsx-runtime'
import { Link, type Loader, loader, Loaders, match, routeLayer, router, routes, startRouter, useLoader } from '../index'

const jsx = (type: any, props: any) => rawJsx(type, props)
const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))))
const table = routes({ user: '/users/:id' })

let handles: Array<Mounted> = []
beforeAll(() => {})
afterEach(async () => {
  await act(async () => {
    for (const h of handles) await h.dispose()
  })
  handles = []
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

const render = async (node: unknown, all = new Map(), onError = vi.fn()) => {
  const container = document.createElement('div')
  document.body.append(container)
  const layer = Layer.succeed(Loaders, all)
  await act(async () => void handles.push(await mount(node as never, { layer, container, onError })))
  return { a: container.querySelector('a')!, all, onError, container }
}
const read = (all: Map<string, any>, l: Loader<string, string>) =>
  Effect.runPromise(
    useLoader(l).pipe(
      Effect.provide(Layer.merge(Layer.succeed(Loaders, all), routeLayer(Option.getOrThrow(match(table, '/users/7'))))),
    ) as Effect.Effect<unknown>,
  )

describe('Link', () => {
  const counted = () => {
    const state = { calls: 0, imports: 0 }
    const l = loader(
      'user',
      Schema.String,
      Effect.sync(() => `u${++state.calls}`),
    )
    const code = () => (state.imports++, Promise.resolve({}))
    return { state, l, code }
  }

  it('prefetches code and loader once on hover and focus; the page reads the prefetched result', async () => {
    const { state, l, code } = counted()
    const { a, all } = await render(jsx(Link, { href: '/users/7', table, code, loaders: [l], children: 'Ada' }))
    expect(a.getAttribute('href')).toBe('/users/7')
    a.dispatchEvent(new MouseEvent('mouseenter'))
    a.dispatchEvent(new FocusEvent('focus'))
    await flush()
    expect(state.calls).toBe(1)
    expect(state.imports).toBe(2) // the module system dedupes the import itself
    expect(await read(all, l)).toBe('u1')
    expect(state.calls).toBe(1)
  })

  const attrs = { class: 'nav-link', 'aria-current': 'page', rel: 'noopener', 'data-x': '1' }
  const anchorAttrs = (a: Element) => Object.fromEntries([...a.attributes].map((at) => [at.name, at.value]))

  it('passes anchor attributes to the <a>, never its own props, and still prefetches on hover', async () => {
    const { state, l, code } = counted()
    const { a } = await render(jsx(Link, { href: '/users/7', table, code, loaders: [l], ...attrs, children: 'Ada' }))
    expect(anchorAttrs(a)).toEqual({ href: '/users/7', ...attrs })
    a.dispatchEvent(new MouseEvent('mouseenter'))
    await flush()
    expect(state).toEqual({ calls: 1, imports: 1 })
  })

  it('server-renders and hydrates with the attributes; the hydrated link prefetches', async () => {
    const { state, l } = counted()
    const node = () => jsx(Link, { href: '/users/7', table, loaders: [l], ...attrs, children: 'Ada' })
    const layer = Layer.succeed(Loaders, new Map())
    const html = await renderToString(node() as never, { layer })
    const container = document.createElement('div')
    document.body.append(container)
    container.innerHTML = html
    const onError = vi.fn()
    await act(async () => void handles.push(await hydrateMount(node() as never, { layer, container, onError })))
    const a = container.querySelector('a')!
    expect(anchorAttrs(a)).toEqual({ href: '/users/7', ...attrs })
    a.dispatchEvent(new FocusEvent('focus'))
    await flush()
    expect(state.calls).toBe(1)
    expect(onError).not.toHaveBeenCalled()
  })

  it('prefetch={false} keeps the attributes and does nothing on hover or focus', async () => {
    const { state, l, code } = counted()
    const { a } = await render(jsx(Link, { href: '/users/7', table, code, loaders: [l], prefetch: false, ...attrs }))
    expect(anchorAttrs(a)).toEqual({ href: '/users/7', ...attrs })
    a.dispatchEvent(new MouseEvent('mouseenter'))
    a.dispatchEvent(new FocusEvent('focus'))
    await flush()
    expect(state).toEqual({ calls: 0, imports: 0 })
  })

  it.each([
    ['cross-origin', 'https://elsewhere.example/users/7'],
    ['unmatched', '/nowhere'],
  ])('a %s href prefetches nothing and keeps the attributes', async (_, href) => {
    const { state, l, code } = counted()
    const { a, all } = await render(jsx(Link, { href, table, code, loaders: [l], ...attrs }))
    expect(anchorAttrs(a)).toEqual({ href, ...attrs })
    a.dispatchEvent(new MouseEvent('mouseenter'))
    await flush()
    expect(state).toEqual({ calls: 0, imports: 0 })
    expect(all.size).toBe(0)
  })

  it('an unread prefetched result expires; the page then loads again', async () => {
    const { l } = counted()
    const { a, all } = await render(jsx(Link, { href: '/users/7', table, loaders: [l] }))
    a.dispatchEvent(new MouseEvent('mouseenter'))
    await flush()
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 60_000)
    expect(await read(all, l)).toBe('u2')
  })

  it('a page that joins a prefetch in flight keeps the result past the time limit', async () => {
    let open!: () => void
    const gate = new Promise<void>((r) => (open = r))
    let calls = 0
    const l = loader(
      'slow',
      Schema.String,
      Effect.promise(() => gate.then(() => `s${++calls}`)),
    )
    const { a, all } = await render(jsx(Link, { href: '/users/7?tab=1#top', table, loaders: [l] }))
    a.dispatchEvent(new MouseEvent('mouseenter'))
    const first = read(all, l)
    open()
    expect(await first).toBe('s1')
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 60_000)
    expect(await read(all, l)).toBe('s1')
    expect(calls).toBe(1) // the query and fragment did not split the prefetch from the page's read
  })

  it('a stalled prefetch is stopped once its time is up', async () => {
    let stopped = 0
    const l = loader('stuck', Schema.String, Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(() => stopped++))))
    const { a, all } = await render(jsx(Link, { href: '/users/7', table, loaders: [l] }))
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      a.dispatchEvent(new MouseEvent('mouseenter'))
      await vi.advanceTimersByTimeAsync(30_001)
    } finally {
      vi.useRealTimers()
    }
    expect(stopped).toBe(1)
    expect(all.size).toBe(0)
  })

  it('a prefetch error is silent', async () => {
    const failing = loader('bad', Schema.String, Effect.fail('boom'))
    const { a, all, onError } = await render(
      jsx(Link, { href: '/users/7', table, code: () => Promise.reject(new Error('x')), loaders: [failing] }),
    )
    a.dispatchEvent(new MouseEvent('mouseenter'))
    await flush()
    expect(onError).not.toHaveBeenCalled()
    expect(all.size).toBe(0)
  })

  it('without table, loads the hovered page from the running router and prefetches its loaders', async () => {
    const { state, l } = counted()
    const r = router({
      table: routes({ ...table, home: '/' }),
      pages: {
        home: { render: () => Link({ href: '/users/7', children: 'Ada' }) },
        user: {
          load: async () => (
            state.imports++,
            { loaders: [l], render: () => Effect.map(useLoader(l), (v) => el('p', {}, v)) }
          ),
        },
      },
      notFound: () => Effect.succeed(el('p', {})),
    })
    history.replaceState(null, '', '/')
    const container = document.createElement('div')
    document.body.append(container)
    const nav = await startRouter(r, { container })
    try {
      container.querySelector('a')!.dispatchEvent(new MouseEvent('mouseenter'))
      await flush()
      expect(state).toEqual({ calls: 1, imports: 1 })
      await nav.navigate('/users/7')
      expect([state.calls, container.textContent]).toEqual([1, 'u1'])
    } finally {
      await nav.dispose()
    }
  })

  it("warms a loader's prefetch in its place, and skips one with prefetch false", async () => {
    const runs: string[] = []
    const cheap = loader(
      'cheap',
      Schema.String,
      Effect.sync(() => (runs.push('cheap'), 'c')),
    )
    const viewed = loader(
      'viewed',
      Schema.String,
      Effect.sync(() => (runs.push('viewed'), 'v')),
      { prefetch: cheap },
    )
    const counted = loader(
      'counted',
      Schema.String,
      Effect.sync(() => (runs.push('counted'), 'n')),
      {
        prefetch: false,
      },
    )
    const r = router({
      table: routes({ ...table, home: '/' }),
      pages: {
        home: { render: () => Link({ href: '/users/7', children: 'Ada' }) },
        user: { loaders: [viewed, counted], render: () => Effect.succeed(el('p', {})) },
      },
      notFound: () => Effect.succeed(el('p', {})),
    })
    history.replaceState(null, '', '/')
    const container = document.createElement('div')
    document.body.append(container)
    const nav = await startRouter(r, { container })
    try {
      container.querySelector('a')!.dispatchEvent(new MouseEvent('mouseenter'))
      await flush()
      expect(runs).toEqual(['cheap'])
    } finally {
      await nav.dispose()
    }
  })
})
