/** @jsxImportSource @sleekstack/ui */
import { Link } from '@sleekstack/router'
import { useTable } from '@sleekstack/table'
import { useAction, useAtomValue, useFormStatus, useLocal } from '@sleekstack/ui'
import {
  type Column,
  columnFilteringFeature,
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  filterFn_includesString,
  rowSelectionFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  tableFeatures,
} from '@tanstack/table-core'
import { Effect } from 'effect'
import { ArticlesApi } from 'virtual:sleek/rpc'
import { table as routes } from 'virtual:sleekstack/routes'
import { type Article, formatDate, useStaleArticleLists } from '../../../modules/articles'
import { ErrorList, errorsOf } from '../../../modules/shared/form'
import { articleLoaders } from '../../../modules/shared/loaders'

// Sorting, a title filter and row selection, each with its row model; nothing else is bundled.
const features = tableFeatures({
  rowSortingFeature,
  columnFilteringFeature,
  rowSelectionFeature,
  sortedRowModel: createSortedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic },
  filterFns: { includesString: filterFn_includesString },
})
const column = createColumnHelper<typeof features, Article>()
// `createdAt` is ISO 8601, so comparing the strings orders by date.
const columns = column.columns([
  column.accessor('title', { header: 'Title', sortFn: 'alphanumeric', filterFn: 'includesString' }),
  column.accessor('createdAt', { header: 'Published', sortFn: 'basic', sortDescFirst: true }),
  column.accessor('favoritesCount', { header: 'Favorites', sortFn: 'basic', sortDescFirst: true }),
])

const ARROWS = { asc: ' ▲', desc: ' ▼' } as const

/**
 * A column's header: a button that sorts by it, its direction shown. Called, not a component: a component's host
 * element is not allowed between `<tr>` and `<th>`, so the parsed page would not match.
 */
const sortHeader = (col: Column<typeof features, Article>) => {
  const sorted = col.getIsSorted()
  return (
    <th key={col.id} aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : 'none'}>
      <button type="button" class="btn btn-link btn-sm sort" onClick={() => col.toggleSorting()}>
        {`${col.columnDef.header as string}${sorted ? ARROWS[sorted] : ''}`}
      </button>
    </th>
  )
}

const ArticleTable = function* ({ loaded }: { loaded: ReadonlyArray<Article> }) {
  const api = yield* ArticlesApi
  const stale = yield* useStaleArticleLists()
  const [articles, setArticles] = yield* useLocal(loaded)
  const table = yield* useTable({
    features,
    columns,
    data: articles as Article[],
    getRowId: (a) => a.slug,
  })
  const title = table.getColumn('title')!
  const selected = table.getSelectedRowIds()
  const [deleted, remove] = yield* useAction(function* () {
    const [gone, refused] = yield* Effect.partition(selected, (slug) => Effect.as(api.delete({ slug }), slug))
    setArticles((all) => all.filter((a) => !gone.includes(a.slug)))
    table.setRowSelection(Object.fromEntries(selected.filter((s) => !gone.includes(s)).map((s) => [s, true])))
    if (gone.length > 0) stale()
    if (refused.length > 0) return yield* Effect.fail(refused[0]!)
  })
  const { pending } = yield* useFormStatus(deleted)
  const errors = errorsOf(yield* useAtomValue(deleted))
  const rows = table.getRowModel().rows
  return (
    <section class="my-articles">
      <h2>My Articles</h2>
      <ErrorList errors={errors} />
      <div class="form-inline">
        <input
          class="form-control form-control-sm title-filter"
          type="search"
          aria-label="Filter by title"
          placeholder="Filter by title"
          value={(title.getFilterValue() as string | undefined) ?? ''}
          onInput={(e) => title.setFilterValue(e.currentTarget.value)}
        />
        <form action={remove} style="display: inline">
          <button class="btn btn-sm btn-outline-danger" type="submit" disabled={pending || selected.length === 0}>
            {`Delete selected (${selected.length})`}
          </button>
        </form>
      </div>
      <table class="table">
        <thead>
          <tr>
            <th>
              <input
                type="checkbox"
                aria-label="Select all"
                checked={table.getIsAllRowsSelected()}
                onChange={() => table.toggleAllRowsSelected()}
              />
            </th>
            {table.getAllLeafColumns().map(sortHeader)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>
                <input
                  type="checkbox"
                  aria-label={`Select ${row.original.title}`}
                  checked={row.getIsSelected()}
                  onChange={() => row.toggleSelected()}
                />
              </td>
              <td>
                <Link table={routes} loaders={articleLoaders} href={`/article/${encodeURIComponent(row.id)}`}>
                  {row.original.title}
                </Link>
              </td>
              <td>{formatDate(row.original.createdAt)}</td>
              <td>{String(row.original.favoritesCount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p>{articles.length === 0 ? 'No articles yet.' : 'No article matches.'}</p>}
    </section>
  )
}

/**
 * The viewer's own articles as a table: sort by any column, filter by title, select rows and delete them together.
 * A deleted row leaves the table; one the server refused stays selected, with its error shown.
 */
export const MyArticles = (props: { loaded: ReadonlyArray<Article> }) => <ArticleTable {...props} />
