// @vitest-environment jsdom
import { Atom, type AtomStore, makeAtomStore } from '@sleekstack/core'
import { el, Store, useAtomValue } from '@sleekstack/ui'
import { Effect } from 'effect'
const act = async <T>(f: () => T | Promise<T>): Promise<T> => await f()
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { StartOptions } from '../history'
import { type Navigation, router, routes, startRouter } from '../index'

// Kept alive, so it holds its value while no page reads it.
const count = Atom.keepAlive(Atom.make(0))
/** The Store each page render ran in. */
const stores: Array<AtomStore> = []
const page = (name: string) => () =>
  Effect.gen(function* () {
    const store = yield* Store
    stores.push(store)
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
})
