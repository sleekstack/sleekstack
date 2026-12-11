// @vitest-environment jsdom
/** @jsxImportSource @sleekstack/ui */
import { makeAtomStore } from '@sleekstack/core'
import { mount, renderToString, useRef } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Effect, Layer } from 'effect'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useWindowVirtualizer } from '../index'

// jsdom lays nothing out: a row is 50px tall, the list starts 100px down the page.
beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return { top: 100 - window.scrollY } as DOMRect
  })
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.hasAttribute('data-index') ? 50 : 0
  })
  Object.assign(window, { innerHeight: 500, scrollY: 0 })
  Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 50_000 })
})
afterEach(() => void vi.restoreAllMocks())

const List = function* () {
  const list = yield* useRef<HTMLUListElement>(null)
  const v = yield* useWindowVirtualizer(
    { count: 1000, estimateSize: () => 80, overscan: 0, initialRect: { width: 0, height: 200 } },
    list,
  )
  return (
    <ul ref={list}>
      {v.getVirtualItems().map((item) => (
        <li key={String(item.key)} data-index={String(item.index)}>{`row ${item.index}`}</li>
      ))}
    </ul>
  )
}

const rows = (container: Element) => [...container.querySelectorAll('li')].map((li) => li.textContent)

it('renders the initial rect on the server, then the rows the window shows, measured', async () => {
  const html = await renderToString(jsx(List, {}) as never, { layer: Layer.empty })
  expect(html.match(/row \d+/g)).toEqual(['row 0', 'row 1', 'row 2']) // 200px of 80px estimates
  const container = document.createElement('div')
  document.body.append(container)
  const mounted = await mount(jsx(List, {}) as never, { layer: Layer.empty, container, store: makeAtomStore() })
  await vi.waitFor(() => expect(rows(container)).toHaveLength(8)) // 100px down, 500px tall: rows 0..7 at 50px
  expect(rows(container)[0]).toBe('row 0')

  Object.assign(window, { scrollY: 1100 })
  window.dispatchEvent(new Event('scroll'))
  await vi.waitFor(() => expect(rows(container)[0]).toBe('row 15')) // 8 measured 50px rows, then 80px estimates: 1000px in is row 15
  await mounted.dispose()
  container.remove()
})
