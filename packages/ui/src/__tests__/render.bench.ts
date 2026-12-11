// @vitest-environment jsdom
// What rendering costs: a 1000-row list rendered to a string (a server render), mounted into a container (a client
// render), and one row of it changed through an atom (an update). Run with `pnpm --filter @sleekstack/ui bench`.
import { Atom, makeAtomStore } from '@sleekstack/core'
import { Effect, Layer } from 'effect'
import { bench, describe } from 'vitest'
import { el, mount, type Node, renderToString, useAtomValue } from '../index'
import { jsx } from '../jsx-runtime'

const ROWS = Array.from({ length: 1000 }, (_, i) => i)
const labels = ROWS.map((i) => Atom.make(`row ${i}`))

const Row = ({ i }: { i: number }) => Effect.map(useAtomValue(labels[i]!), (label) => el('li', {}, label))
const List = () => jsx('ul', { children: ROWS.map((i) => jsx(Row, { i })) }) as Effect.Effect<Node, never, never>

describe('rendering 1000 rows', () => {
  bench('to a string (server)', async () => {
    await renderToString(List(), { layer: Layer.empty })
  })

  bench('mounted into a container (client)', async () => {
    const container = document.createElement('div')
    const mounted = await mount(List(), { layer: Layer.empty, container, store: makeAtomStore() })
    await mounted.dispose()
  })

  const store = makeAtomStore()
  const container = document.createElement('div')
  const ready = mount(List(), { layer: Layer.empty, container, store })
  let n = 0
  bench('one row changed through its atom', async () => {
    await ready
    store.set(labels[500]!, `changed ${++n}`)
    await new Promise((r) => setTimeout(r, 0))
  })
})
