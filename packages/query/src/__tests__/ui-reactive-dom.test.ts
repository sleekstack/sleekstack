// @vitest-environment jsdom
import { Atom, makeAtomStore } from '@sleekstack/core'
import { Effect, Layer } from 'effect'
const act = async <T>(f: () => T | Promise<T>): Promise<T> => await f()
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { el, mount, type Mounted, useAtomValue } from '@sleekstack/ui'
import { jsx as rawJsx } from '@sleekstack/ui/jsx-runtime'
import { QueryClientTag } from '../client'
import { useQuery, UiQueryClientLive } from '../ui'
import type { QueryClient } from '@tanstack/query-core'

const jsx = (type: any, props: any) => rawJsx(type, props)
const tick = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))))

let handles: Array<Mounted> = []
beforeAll(() => {})
afterEach(async () => {
  await act(async () => {
    for (const h of handles) await h.dispose()
  })
  handles = []
})
const go = async (app: any, opts: Partial<Parameters<typeof mount>[1]> = {}) => {
  const container = document.createElement('div')
  const store = opts.store ?? makeAtomStore()
  await act(async () => void handles.push(await mount(app, { layer: Layer.empty, container, store, ...opts } as any)))
  return { container, store, handle: handles[handles.length - 1]! }
}

describe('reactive DOM with queries', () => {
  it('a useQuery observer keeps its retain across an adopt and is released on kill', async () => {
    const outer = Atom.make(0)
    let client: QueryClient | undefined
    const Q = () =>
      Effect.map(useQuery({ queryKey: ['adopt'], queryFn: async () => 'v' }), (q) => el('b', {}, q.status))
    const Outer = () =>
      Effect.flatMap(useAtomValue(outer), (o) =>
        Effect.flatMap(
          QueryClientTag,
          (c) => (
            (client = c),
            o < 2 ? Effect.map(jsx(Q, {}), (q) => el('div', {}, String(o), q)) : Effect.succeed(el('div', {}, 'gone'))
          ),
        ),
      )
    const { container, store } = await go(jsx(Outer, {}), { layer: UiQueryClientLive() as any })
    await tick()
    expect(container.textContent).toBe('0success')
    const observers = () =>
      client!
        .getQueryCache()
        .find({ queryKey: ['adopt'] })!
        .getObserversCount()
    expect(observers()).toBe(1)
    store.set(outer, 1)
    await tick()
    expect(container.textContent).toBe('1success')
    expect(observers()).toBe(1)
    store.set(outer, 2)
    await tick()
    expect(container.textContent).toBe('gone')
    expect(observers()).toBe(0)
  })
})
