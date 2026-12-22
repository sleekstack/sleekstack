// @vitest-environment jsdom
import { mount, useLocal } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Layer } from 'effect'
import { afterEach, expect, it, vi } from 'vitest'
import { LiveUnread } from '../modules/shared/live'

afterEach(() => vi.unstubAllGlobals())

it('uses only the current sign-in count, including after signing back in as the same user', async () => {
  const sources: Source[] = []
  class Source {
    closed = false
    onmessage?: (event: { data: string }) => void
    constructor(readonly url: string) {
      sources.push(this)
    }
    close() {
      this.closed = true
    }
  }
  vi.stubGlobal('EventSource', Source)
  const container = document.createElement('div')
  type Page = { name: string | null; loaded: number }
  let visit!: (page: Page) => void
  function* Bell() {
    const [page, set] = yield* useLocal<Page>({ name: 'ada', loaded: 1 })
    visit = set
    return jsx('span', {
      children: page.name ? jsx(LiveUnread, { username: page.name, loaded: page.loaded, label: String }) : '0',
    })
  }
  const mounted = await mount(jsx(Bell, {}), { layer: Layer.empty, container })
  const check = async (count: number, active: number) => {
    await vi.waitFor(() => {
      expect(container.textContent).toBe(String(count))
      expect(sources.filter((s) => !s.closed).map((s) => s.url)).toEqual(active ? ['/live/notifications'] : [])
    })
  }
  try {
    await check(1, 1)
    const ada = sources[0]!.onmessage!
    ada({ data: '2' })
    await check(2, 1)
    visit({ name: 'ben', loaded: 3 })
    await check(3, 1)
    expect(sources[0]!.closed).toBe(true)
    const ben = sources[1]!.onmessage!
    ada({ data: '4' })
    sources[0]!.onmessage?.({ data: '5' })
    for (const data of ['bad', '"2"', '-1', '1.5', '9007199254740992']) ben({ data })
    await new Promise((resolve) => setTimeout(resolve, 0))
    await check(3, 1)
    ben({ data: '0' })
    await check(0, 1)
    visit({ name: null, loaded: 0 })
    await check(0, 0)
    visit({ name: 'ben', loaded: 7 })
    await check(7, 1)
    ben({ data: '8' })
    await new Promise((resolve) => setTimeout(resolve, 0))
    await check(7, 1)
    sources[2]!.onmessage!({ data: '9' })
    await check(9, 1)
  } finally {
    await mounted.dispose()
  }
  expect(sources.every((s) => s.closed)).toBe(true)
})
