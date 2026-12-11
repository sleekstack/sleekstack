// @vitest-environment jsdom
/** @jsxImportSource @sleekstack/ui */
import { Atom, makeAtomStore } from '@sleekstack/core'
import { mount, renderToString, useAtomValue } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import {
  createColumnHelper,
  createSortedRowModel,
  rowSelectionFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  tableFeatures,
} from '@tanstack/table-core'
import { Layer } from 'effect'
import { expect, it } from 'vitest'
import { useTable } from '../index'

interface Person {
  readonly id: string
  readonly name: string
}
const features = tableFeatures({
  rowSortingFeature,
  rowSelectionFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric },
})
const helper = createColumnHelper<typeof features, Person>()
const columns = helper.columns([helper.accessor('name', { sortFn: 'alphanumeric' })])
const people = Atom.make<ReadonlyArray<Person>>([
  { id: '1', name: 'Bea' },
  { id: '2', name: 'Ada' },
])

const People = function* () {
  const data = yield* useAtomValue(people)
  const table = yield* useTable({ features, columns, data: data as Person[], getRowId: (p) => p.id })
  const name = table.getColumn('name')!
  return (
    <div>
      <button type="button" onClick={() => name.toggleSorting()}>
        sort
      </button>
      <ul>
        {table.getRowModel().rows.map((row) => (
          <li key={row.id} class={row.getIsSelected() ? 'selected' : undefined} onClick={() => row.toggleSelected()}>
            {row.original.name}
          </li>
        ))}
      </ul>
    </div>
  )
}

it('renders on the server, then re-runs on its own state changes and shows new data', async () => {
  expect(await renderToString(jsx(People, {}) as never, { layer: Layer.empty })).toContain('<li>Bea</li><li>Ada</li>')
  const container = document.createElement('div')
  const store = makeAtomStore()
  const mounted = await mount(jsx(People, {}) as never, { layer: Layer.empty, container, store })
  const names = () => [...container.querySelectorAll('li')].map((li) => li.textContent + (li.className ? '*' : ''))
  const settle = () => new Promise((r) => setTimeout(r, 0))

  container.querySelector('button')!.click()
  await settle()
  expect(names()).toEqual(['Ada', 'Bea'])
  container.querySelector('li')!.click()
  await settle()
  expect(names()).toEqual(['Ada*', 'Bea'])

  store.set(people, [...store.get(people), { id: '3', name: 'Cy' }])
  await settle()
  expect(names()).toEqual(['Ada*', 'Bea', 'Cy'])
  await mounted.dispose()
})
