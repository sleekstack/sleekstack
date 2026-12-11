// @vitest-environment jsdom
/** @jsxImportSource @sleekstack/ui */
import { makeAtomStore } from '@sleekstack/core'
import { mount, renderToString, useLocal, useRef } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Layer } from 'effect'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useRanger } from '../index'

// jsdom lays nothing out: the track is 100px wide from x = 0.
beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 100 } as DOMRect)
})
afterEach(() => void vi.restoreAllMocks())

const changes: Array<ReadonlyArray<number>> = []

const Slider = function* () {
  const [values, setValues] = yield* useLocal<ReadonlyArray<number>>([20, 80])
  const track = yield* useRef<HTMLDivElement>(null)
  const ranger = yield* useRanger<HTMLDivElement>({
    getRangerElement: () => track.current,
    values,
    min: 0,
    max: 100,
    stepSize: 10,
    onChange: (r) => {
      changes.push(r.sortedValues)
      setValues(r.sortedValues)
    },
  })
  return (
    <div ref={track}>
      {ranger.handles().map((h, i) => (
        <button
          key={String(i)}
          type="button"
          class={h.isActive ? 'active' : undefined}
          style={`left: ${ranger.getPercentageForValue(h.value)}%`}
          onKeyDown={h.onKeyDownHandler}
          onMouseDown={h.onMouseDownHandler}
        >
          {String(h.value)}
        </button>
      ))}
    </div>
  )
}

it('renders its handles on the server, moves one by key and by drag, and reports each change', async () => {
  expect(await renderToString(jsx(Slider, {}) as never, { layer: Layer.empty })).toContain('left: 20%')
  const container = document.body.appendChild(document.createElement('div'))
  const mounted = await mount(jsx(Slider, {}) as never, { layer: Layer.empty, container, store: makeAtomStore() })
  const handles = () => [...container.querySelectorAll('button')]
  const settle = () => new Promise((r) => setTimeout(r, 0))

  handles()[0]!.dispatchEvent(new KeyboardEvent('keydown', { keyCode: 39, bubbles: true }))
  await settle()
  expect(handles().map((b) => b.textContent)).toEqual(['30', '80'])

  handles()[1]!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  await settle()
  expect(handles()[1]!.className).toBe('active')
  document.dispatchEvent(new MouseEvent('mousemove', { clientX: 52 }))
  await settle()
  expect(handles().map((b) => b.textContent)).toEqual(['30', '50']) // shown while dragging, rounded to a step
  document.dispatchEvent(new MouseEvent('mouseup'))
  await settle()
  expect([changes, handles()[1]!.className]).toEqual([
    [
      [30, 80],
      [30, 50],
    ],
    '',
  ])
  await mounted.dispose()
  container.remove()
})
