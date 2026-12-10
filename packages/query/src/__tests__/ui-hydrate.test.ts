// @vitest-environment jsdom
import { Effect } from 'effect'
const act = async <T>(f: () => T | Promise<T>): Promise<T> => await f()
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { el, hydrateMount, type Mounted, renderToString } from '@sleekstack/ui'
import { jsx as rawJsx } from '@sleekstack/ui/jsx-runtime'
import { useQuery } from '../ui'
import { QueryClient } from '@tanstack/query-core'
import { withTransfer } from './helpers/transfer'

const jsx = (type: any, props: any) => rawJsx(type, props)
const tick = () => new Promise((r) => setTimeout(r, 0))

let handles: Array<Mounted> = []
beforeAll(() => {})
afterEach(async () => {
  await act(async () => {
    for (const h of handles) await h.dispose()
  })
  handles = []
})

describe('hydrateMount with queries', () => {
  it('server query state is the client initial value with no refetch', async () => {
    let calls = 0
    const queryFn = async () => (calls++, 'srv')
    const Q = () =>
      Effect.map(useQuery({ queryKey: ['q'], queryFn, staleTime: 60_000 }), (r) =>
        el('b', {}, `${r.status}:${r.data ?? ''}`),
      )
    const server = new QueryClient()
    await server.prefetchQuery({ queryKey: ['q'], queryFn })
    const container = document.createElement('div')
    container.innerHTML = await renderToString(jsx(Q, {}), { layer: withTransfer(server) })
    expect(calls).toBe(1)
    const onError = vi.fn()
    await act(
      async () =>
        void handles.push(
          await hydrateMount(jsx(Q, {}), {
            layer: withTransfer(new QueryClient()),
            container,
            onError,
          }),
        ),
    )
    await act(tick)
    expect(onError).not.toHaveBeenCalled()
    expect(container.querySelector('b')!.textContent).toBe('success:srv')
    expect(calls).toBe(1)
  })
})
