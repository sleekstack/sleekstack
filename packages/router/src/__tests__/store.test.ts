// @vitest-environment jsdom
import { Atom, type AtomStore, makeAtomStore } from '@sleekstack/core'
import { el, Store, useAtomValue } from '@sleekstack/ui'
import { Cause, Effect, Schema } from 'effect'
import { act } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { handle, type Navigation, router, routes, type StartOptions, startRouter } from '../index'

// Kept alive as the Identity Map's slots are, so it holds its value while no page reads it.
const count = Atom.serializable(Atom.keepAlive(Atom.make(0)), { key: 'count', schema: Schema.Number })
let onServer = false
/** The Store each page render ran in. */
const stores: Array<AtomStore> = []
const page = (name: string) => () =>
  Effect.gen(function* () {
    const store = yield* Store
    stores.push(store)
    if (onServer) store.set(count, 7)
    return el('p', {}, `${name} ${yield* useAtomValue(count)}`)
  })
const app = router({
  table: routes({ a: '/a', b: '/b' }),
  pages: { a: { render: page('a') }, b: { render: page('b') } },
  notFound: () => Effect.succeed(el('p', {}, 'not found')),
})

describe('startRouter store', () => {
  let nav: Navigation | undefined
  const container = () => document.body.firstElementChild!
  const start = async (path: string, opts: Omit<StartOptions, 'container'>, html = '') => {
    history.replaceState(null, '', path)
    document.body.innerHTML = `<div>${html}</div>`
    stores.length = 0
    await act(async () => void (nav = await startRouter(app, { container: container(), ...opts })))
  }
  const write = (n: number) => act(async () => stores.at(-1)!.set(count, n))
  beforeAll(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    window.scrollTo = vi.fn() as never
  })
  afterEach(async () => {
    await act(async () => void (await nav?.dispose()))
    nav = undefined
  })

  it('with a store, an atom written on page a is read on page b and back on a', async () => {
    const store = makeAtomStore()
    await start('/a', { store })
    await write(5)
    await act(() => nav!.navigate('/b'))
    expect(container().textContent).toBe('b 5')
    await act(() => nav!.navigate('/a'))
    expect([container().textContent, new Set(stores)]).toEqual(['a 5', new Set([store])])
  })

  it('a given store is not disposed by navigation or by dispose()', async () => {
    const store = makeAtomStore()
    const dispose = vi.spyOn(store, 'dispose')
    await start('/a', { store })
    await act(() => nav!.navigate('/b'))
    await act(async () => void (await nav!.dispose()))
    nav = undefined
    expect([new Set(stores), dispose.mock.calls.length]).toEqual([new Set([store]), 0])
  })

  it('without a store, a navigation mounts the next page in a new Store', async () => {
    await start('/a', {})
    await write(5)
    await act(() => nav!.navigate('/b'))
    expect([container().textContent, new Set(stores).size]).toEqual(['b 0', 2])
  })

  it.each([
    ['the server state seeds it', (html: string) => html, 7, 0],
    [
      'a malformed state script is reported and seeds nothing',
      (html: string) => html.replace(/(data-sleek-hydrate>)[^<]*/, '$1{nope'),
      0,
      1,
    ],
  ])('hydrating with a given store: %s', async (_, edit, value, reports) => {
    onServer = true
    const html = await (await handle(app, new Request('http://x.test/a'))).text()
    onServer = false
    expect(html).toContain('data-sleek-hydrate')
    const store = makeAtomStore()
    const onError = vi.fn()
    await start('/a', { store, onError }, edit(html))
    const tags = onError.mock.calls.map(([c]) => (Cause.failureOption(c) as any).value?._tag)
    expect([store.get(count), tags.filter((t) => t === 'HydratePayloadInvalid').length]).toEqual([value, reports])
    await act(() => nav!.navigate('/b'))
    expect([container().textContent, new Set(stores)]).toEqual([`b ${value}`, new Set([store])])
  })
})
