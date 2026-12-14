// @vitest-environment jsdom
import { Effect, Fiber, Layer, Option, Schema } from 'effect'
const act = async <T>(f: () => T | Promise<T>): Promise<T> => await f()
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { el, Transfer, hydrateMount, type Mounted, Pending, renderToString } from '@sleekstack/ui'
import { jsx as rawJsx } from '@sleekstack/ui/jsx-runtime'
import { loader, match, routeLayer, routes, useLoader } from '../index'
import { prefetchLoader, withLoaders } from '../loader'
import { startRouter, router } from '../index'

const LoaderTransferLive = Layer.suspend(() => withLoaders(new Map()))

const jsx = (type: any, props: any) => rawJsx(type, props)
const table = routes({ user: '/users/:id' })
const route = () => routeLayer(Option.getOrThrow(match(table, '/users/7')))
const layer = () => Layer.merge(LoaderTransferLive, route())
const strip = (html: string) =>
  html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '')
    .replace(/<template data-sleek-b="[^"]*"><\/template>/g, '')
    .replace(/<!--\/?sleek-p[^>]*-->/g, '')

let calls = 0
// A Date only survives the transfer through its schema; two Pendings read the one loader.
const user = loader(
  'user',
  Schema.Struct({ name: Schema.String, born: Schema.DateFromString }),
  Effect.promise(async () => (calls++, { name: 'Ada', born: new Date('1815-12-10') })),
)
const Page = () => Effect.map(useLoader(user), (u) => el('b', {}, `${u.name}:${u.born.getUTCFullYear()}`))
const pending = () => jsx(Pending, { fallback: jsx('i', { children: 'wait' }), children: jsx(Page, {}) })
const app = () => jsx('div', { children: [pending(), pending()] })

let handles: Array<Mounted> = []
beforeAll(() => {})
afterEach(async () => {
  await act(async () => {
    for (const h of handles) await h.dispose()
  })
  handles = []
  calls = 0
})

const hydrate = async (html: string) => {
  const container = document.createElement('div')
  document.body.replaceChildren(container)
  container.innerHTML = html
  const errors: Array<unknown> = []
  await act(
    async () =>
      void handles.push(await hydrateMount(app(), { layer: layer(), container, onError: (c) => errors.push(c) })),
  )
  await act(() => new Promise((r) => setTimeout(r, 0)))
  expect(errors).toEqual([])
  return container.innerHTML
}

describe('useLoader', () => {
  it('string and hydrate give the same DOM; the client reads transferred data without reloading', async () => {
    const html = await renderToString(app(), { layer: layer() })
    expect(html).toContain('data-sleek-hydrate')
    expect(calls).toBe(1) // one load per render, shared by both readers
    const dom = strip(html)
    expect(dom).toBe('<div><b>Ada:1815</b><b>Ada:1815</b></div>')
    expect(strip(await hydrate(html))).toBe(dom)
    expect(calls).toBe(1)
  })

  it('carries an outer Transfer beside the loaders', async () => {
    let seeded: unknown
    const inner = Layer.succeed(Transfer, { dehydrate: () => 'q', hydrate: (s) => void (seeded = s) })
    const both = () => Layer.merge(LoaderTransferLive.pipe(Layer.provideMerge(inner)), route())
    const html = await renderToString(app(), { layer: both() })
    const container = document.createElement('div')
    container.innerHTML = html
    await act(async () => void handles.push(await hydrateMount(app(), { layer: both(), container })))
    expect(seeded).toBe('q')
    expect(calls).toBe(1)
  })

  it('adopts unused prefetch once but never adopts an abandoned read of the same path', async () => {
    let release!: () => void
    const gate = new Promise<void>((done) => (release = done))
    let runs = 0
    const data = loader(
      'fresh',
      Schema.String,
      Effect.suspend(() =>
        ++runs === 2
          ? Effect.uninterruptible(Effect.promise(() => gate.then(() => 'abandoned')))
          : Effect.succeed(`value ${runs}`),
      ),
    )
    const m = Option.getOrThrow(match(table, '/users/7'))
    const r = router({
      table: routes({ ...table, home: '/' }),
      pages: {
        home: { render: () => Effect.as(prefetchLoader(data, m), el('p', {}, 'home')) },
        user: { loaders: [data], render: () => Effect.map(useLoader(data), (value) => el('p', {}, value)) },
      },
      notFound: () => Effect.succeed(el('p', {}, 'missing')),
    })
    history.replaceState(null, '', '/')
    const container = document.createElement('div')
    const nav = await startRouter(r, { container })
    try {
      await nav.navigate('/users/7')
      expect([runs, container.textContent]).toEqual([1, 'value 1'])
      const abandoned = nav.navigate('/users/7?a')
      await new Promise<void>((done) => setImmediate(done))
      expect(container.textContent).toBe('value 1')
      const fresh = nav.navigate('/users/7?b')
      await new Promise<void>((done) => setImmediate(done))
      release()
      await Promise.all([fresh, abandoned])
      expect([runs, container.textContent]).toEqual([3, 'value 3'])
    } finally {
      release()
      await nav.dispose()
    }
  })

  it('a shared load survives the interrupt of one reader and stops with the last', async () => {
    let open!: () => void
    let interrupted = 0
    let stopped = 0
    const gate = new Promise<void>((r) => (open = r))
    const shared = loader(
      'shared',
      Schema.String,
      Effect.promise(() => gate.then(() => 'ok')).pipe(Effect.onInterrupt(() => Effect.sync(() => interrupted++))),
    )
    const run = Effect.gen(function* () {
      const first = yield* Effect.forkChild(useLoader(shared))
      const second = yield* Effect.forkChild(useLoader(shared))
      yield* Effect.yieldNow
      yield* Fiber.interrupt(first)
      open()
      const ok = yield* Fiber.join(second)
      const third = yield* Effect.forkChild(
        useLoader(
          loader('stuck', Schema.String, Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(() => stopped++)))),
        ),
      )
      // Its load is forked in turn: let both start before the interrupt.
      yield* Effect.yieldNow
      yield* Effect.yieldNow
      yield* Fiber.interrupt(third)
      return ok
    })
    expect(await Effect.runPromise(Effect.provide(run, layer()))).toBe('ok')
    expect(interrupted).toBe(0)
    expect(stopped).toBe(1)
  })
})
