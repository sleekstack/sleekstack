// @vitest-environment jsdom
import { Atom, makeAtomStore } from '@sleekstack/core'
import { el, mount, useAtomValue } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Effect, Layer } from 'effect'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useDebouncer, useThrottler } from '../index'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

const run = async (app: unknown) => {
  const container = document.createElement('div')
  const store = makeAtomStore()
  const mounted = await mount(app as never, { layer: Layer.empty, container, store })
  return { container, store, mounted }
}

it('debounces calls into the latest run, keeping one instance across runs', async () => {
  const label = Atom.make('a')
  const seen: string[] = []
  let debounced: { maybeExecute: (s: string) => void } | undefined
  const Search = () =>
    Effect.gen(function* () {
      const l = yield* useAtomValue(label)
      const d = yield* useDebouncer((q: string) => void seen.push(`${l}:${q}`), { wait: 300 })
      debounced ??= d
      expect(d).toBe(debounced)
      return el('p', {}, l)
    })
  const { store, mounted } = await run(jsx(Search, {}))
  debounced!.maybeExecute('x')
  debounced!.maybeExecute('xy')
  store.set(label, 'b')
  await vi.advanceTimersByTimeAsync(299)
  expect(seen).toEqual([])
  await vi.advanceTimersByTimeAsync(1)
  expect(seen).toEqual(['b:xy'])
  await mounted.dispose()
})

it('throttles, and runs a pending call when the component is removed', async () => {
  const saved: number[] = []
  let save: ((n: number) => void) | undefined
  const Editor = () =>
    Effect.map(
      useThrottler((n: number) => void saved.push(n), { wait: 1000 }),
      (t) => {
        save = t.maybeExecute
        return el('p', {}, 'editor')
      },
    )
  const { mounted } = await run(jsx(Editor, {}))
  save!(1)
  save!(2)
  save!(3)
  expect(saved).toEqual([1])
  await mounted.dispose()
  expect(saved).toEqual([1, 3])
})
