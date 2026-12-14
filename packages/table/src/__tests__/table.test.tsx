// @vitest-environment jsdom
/** @jsxImportSource @sleekstack/ui */
import { Atom, makeAtomStore } from '@sleekstack/core'
import { hydrateMount, mount, renderToString, useAtomValue } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import {
  columnFilteringFeature,
  createFilteredRowModel,
  filterFn_includesString,
  sortFn_basic,
  createColumnHelper,
  createSortedRowModel,
  rowSelectionFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  tableFeatures,
} from '@tanstack/table-core'
import { Layer } from 'effect'
import { expect, it, vi } from 'vitest'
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

const articles = [
  { slug: 'beta', title: 'Beta', published: '03', favorites: 1 },
  { slug: 'alpine', title: 'Alpine', published: '02', favorites: 0 },
  { slug: 'alpha', title: 'Alpha', published: '01', favorites: 2 },
]
type Article = (typeof articles)[number]
const articleFeatures = tableFeatures({
  rowSortingFeature,
  rowSelectionFeature,
  columnFilteringFeature,
  sortedRowModel: createSortedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  sortFns: { basic: sortFn_basic, alphanumeric: sortFn_alphanumeric },
  filterFns: { includesString: filterFn_includesString },
})
const column = createColumnHelper<typeof articleFeatures, Article>()
const articleColumns = column.columns([
  column.accessor('title', { sortFn: 'alphanumeric', filterFn: 'includesString' }),
  column.accessor('published', { sortFn: 'basic', sortDescFirst: true }),
  column.accessor('favorites', { sortFn: 'basic', sortDescFirst: true }),
])
const heading = ({
  label,
  direction,
  sort,
}: {
  label: string
  direction: false | 'asc' | 'desc'
  sort: () => void
}) => (
  <button type="button" onClick={sort}>
    {direction ? `${label} ${direction}` : label}
  </button>
)
const link = ({ slug, title }: Article) => <a href={`/article/${slug}`}>{title}</a>

const TitleHeader = heading
const TitleLink = link

const openTable = async (mixed: boolean, data = articles) => {
  const renders = vi.fn()
  const Grid = function* () {
    const table = yield* useTable({ features: articleFeatures, columns: articleColumns, data, getRowId: (a) => a.slug })
    renders(table)
    const title = table.getColumn('title')!
    const rows = table.getRowModel().rows
    return (
      <div>
        <input type="search" onInput={(e) => title.setFilterValue(e.currentTarget.value)} />
        <table>
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  disabled={!rows.length}
                  checked={table.getIsAllRowsSelected()}
                  onChange={() => table.toggleAllRowsSelected()}
                />
              </th>
              {table.getAllLeafColumns().map((col) => {
                const props = { label: col.id, direction: col.getIsSorted(), sort: () => col.toggleSorting() }
                return (
                  <th key={col.id}>
                    {mixed && col.id === 'title' ? <TitleHeader key={col.id} {...props} /> : heading(props)}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <input type="checkbox" checked={row.getIsSelected()} onChange={() => row.toggleSelected()} />
                </td>
                <td>{mixed ? <TitleLink key={row.id} {...row.original} /> : link(row.original)}</td>
                <td>{row.original.published}</td>
                <td>{String(row.original.favorites)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }
  const view = () => jsx(Grid, {}) as never
  const html = await renderToString(view(), { layer: Layer.empty })
  const rows = [...html.matchAll(/<tr\b[^>]*>(.*?)<\/tr>/gs)]
  expect(rows).toHaveLength(data.length + 1)
  rows.forEach(([, body], i) => {
    const cell = i ? 'td' : 'th'
    expect(body.replace(/<(th|td)\b[^>]*>.*?<\/\1>/gs, '$1')).toBe(cell.repeat(4))
  })
  const container = document.body.appendChild(document.createElement('div'))
  container.innerHTML = html
  const nodes = [...container.querySelectorAll('*')]
  renders.mockClear()
  const onError = vi.fn()
  const handle = await hydrateMount(view(), { container, layer: Layer.empty, onError })
  expect(onError).not.toHaveBeenCalled()
  expect(container.querySelectorAll('*')).toHaveLength(nodes.length)
  const hydrated = container.querySelectorAll('*')
  nodes.forEach((node, i) => expect(hydrated[i]).toBe(node))
  return { container, handle, renders, onError }
}

it.each([false, true])('adopts four native cells per row and their controls (mixed: %s)', async (mixed) => {
  const { container, handle } = await openTable(mixed)
  expect(container.querySelectorAll('tr > th > button')).toHaveLength(mixed ? 2 : 3)
  expect(container.querySelectorAll('tr > td > a')).toHaveLength(mixed ? 0 : 3)
  expect(container.querySelectorAll('tr > :first-child > input')).toHaveLength(4)
  expect(container.querySelectorAll('tr > th button')).toHaveLength(3)
  expect(container.querySelectorAll('tr > td a')).toHaveLength(3)
  await handle.dispose()
  container.remove()
})

const trace = async (mixed: boolean, data: Article[]) => {
  const { container, handle, renders, onError } = await openTable(mixed, data)
  const table = renders.mock.calls[0]![0]
  const steps: ReturnType<typeof snapshot>[] = []
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
  const snapshot = () => ({
    headers: [...container.querySelectorAll('th button')].map((button) => button.textContent),
    rows: [...container.querySelectorAll('tbody tr')].map((row) => [
      row.querySelector('a')!.getAttribute('href'),
      ...[...row.children].slice(1).map((cell) => cell.textContent),
      row.querySelector('input')!.checked,
    ]),
    all: container.querySelector<HTMLInputElement>('thead input')!.checked,
  })
  const click = async (selector: string) => {
    container.querySelector<HTMLElement>(selector)!.click()
    await settle()
    steps.push(snapshot())
  }
  const filter = async (value: string) => {
    const input = container.querySelector<HTMLInputElement>('input[type=search]')!
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await settle()
    steps.push(snapshot())
  }
  const toggle = 'tr:has(a[href="/article/alpha"]) input'
  await click(toggle)
  expect(snapshot().rows.filter((row) => row[4])).toHaveLength(1)
  for (const [index, direction] of [
    [2, 'asc'],
    [2, 'desc'],
    [3, 'desc'],
    [3, 'asc'],
    [4, 'desc'],
    [4, 'asc'],
  ] as const) {
    await click(`th:nth-child(${index}) button`)
    const current = snapshot()
    expect(current.headers).toEqual(
      ['title', 'published', 'favorites'].map((name, i) => (i + 2 === index ? `${name} ${direction}` : name)),
    )
    expect(current.rows.filter((row) => row[4]).map((row) => row[0])).toEqual(['/article/alpha'])
  }
  await click(toggle)
  await filter('Al')
  expect(snapshot().rows).toHaveLength(2)
  await click('thead input')
  expect(snapshot().all).toBe(true)
  await filter('')
  const selected = snapshot()
  expect(selected.rows.filter((row) => row[4]).map((row) => row[0])).toEqual(['/article/alpine', '/article/alpha'])
  await filter('missing')
  expect(snapshot().rows).toEqual([])
  await click('thead input')
  await filter('')
  expect(snapshot()).toEqual(selected)
  expect(renders.mock.calls.every(([instance]) => instance === table)).toBe(true)
  await handle.dispose()
  container.remove()
  renders.mockClear()
  table.getColumn('title').toggleSorting()
  await settle()
  expect(renders).not.toHaveBeenCalled()
  expect(onError).not.toHaveBeenCalled()
  return steps
}

it.each(['Alpine', 'Alpha'])('matches every function-only sort and selection with second title %s', async (title) => {
  const data = articles.map((a) => (a.slug === 'alpine' ? { ...a, title } : a))
  const baseline = await trace(false, data)
  expect(await trace(true, data)).toEqual(baseline)
})
