// @vitest-environment jsdom
// Where the Identity Map lives under the router (fn-72 R1): `startRouter` hydrates the first page and mounts every
// later one with `mount`, which makes a new Store per page and disposes the old one with its records.
import type { AtomStore } from '@sleekstack/core'
import { defineRecord } from '@sleekstack/model'
import { handle, loader, type Navigation, router, routes, startRouter, useLoader } from '@sleekstack/router'
import { el, Store } from '@sleekstack/ui'
import { Effect, Option, Schema } from 'effect'
import { act } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

const Probe = defineRecord('probe', { fields: { id: Schema.String, title: Schema.String } })
const table = routes({ a: '/a', b: '/b' })
let loads = 0
const title = loader(
  'title',
  Schema.String,
  Effect.sync(() => `title ${++loads}`),
)
/** The Store each page render ran in, and what the map held for `x` there. */
const seen: Array<{ store: AtomStore; held: Option.Option<{ title: string }> }> = []
const pages = router({
  table,
  pages: {
    // Fills the map from its loader's data, as the article page would.
    a: {
      loaders: [title],
      render: () =>
        Effect.gen(function* () {
          yield* Probe.push({ id: 'x', title: yield* useLoader(title) })
          const store = yield* Store
          seen.push({ store, held: store.get(Probe.atom('x')) })
          return el('p', {}, 'a')
        }),
    },
    b: {
      render: () =>
        Effect.gen(function* () {
          const store = yield* Store
          seen.push({ store, held: store.get(Probe.atom('x')) })
          return el('p', {}, 'b')
        }),
    },
  },
  notFound: () => Effect.succeed(el('p', {}, 'not found')),
})

let nav: Navigation | undefined
beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  window.scrollTo = vi.fn() as never
})
afterEach(async () => {
  await act(async () => void (await nav?.dispose()))
  nav = undefined
})

describe('the Identity Map under the router', () => {
  it('lives for one page: hydration fills it from loader data with no call, a navigation starts an empty one', async () => {
    history.replaceState(null, '', '/a')
    const html = await (await handle(pages, new Request(new URL('/a', location.origin)))).text()
    expect(loads).toBe(1)
    seen.length = 0
    document.body.innerHTML = `<div>${html}</div>`
    await act(async () => void (nav = await startRouter(pages, { container: document.body.firstElementChild! })))
    // Hydrated: the server's loader result reaches the client map through the transfer payload, without a call.
    expect([loads, seen[0]?.held]).toEqual([1, Option.some({ id: 'x', title: 'title 1' })])

    await act(() => nav!.navigate('/b'))
    expect(seen[1]?.held).toEqual(Option.none())
    await act(() => nav!.navigate('/a'))
    expect(loads).toBe(2)

    const stores = new Set(seen.map((s) => s.store))
    expect([seen.length, stores.size]).toEqual([3, 3])
  })
})
