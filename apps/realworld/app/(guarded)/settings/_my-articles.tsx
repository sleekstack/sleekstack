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
import { useTask } from '../../_messages'
import { type Article, useStaleArticleLists } from '../../../modules/articles'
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
  column.accessor('title', { sortFn: 'alphanumeric', filterFn: 'includesString' }),
  column.accessor('createdAt', { sortFn: 'basic', sortDescFirst: true }),
  column.accessor('favoritesCount', { sortFn: 'basic', sortDescFirst: true }),
])

const ARROWS = { asc: ' ▲', desc: ' ▼' } as const

type SortProps = {
  label: string
  direction: false | 'asc' | 'desc'
  onSort: () => void
}

const sortButton = ({ label, direction, onSort }: SortProps) => (
  <button type="button" class="btn btn-link btn-sm sort" onClick={onSort}>
    {`${label}${direction ? ARROWS[direction] : ''}`}
  </button>
)

const TitleHeader = (props: SortProps) => sortButton(props)
const TitleLink = ({ slug, title }: Pick<Article, 'slug' | 'title'>) => (
  <Link table={routes} loaders={articleLoaders} href={`/article/${encodeURIComponent(slug)}`}>
    {title}
  </Link>
)

// A Component host belongs inside the cell, never between the row and its cells.
const sortHeader = (col: Column<typeof features, Article>, label: string) => {
  const sorted = col.getIsSorted()
  const props = { label, direction: sorted, onSort: () => col.toggleSorting() }
  return (
    <th key={col.id} scope="col" aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : 'none'}>
      {col.id === 'title' ? <TitleHeader {...props} /> : sortButton(props)}
    </th>
  )
}

const ArticleTable = function* ({ loaded }: { loaded: ReadonlyArray<Article> }) {
  const { t, failure, date, number } = yield* useTask
  const api = yield* ArticlesApi
  const stale = yield* useStaleArticleLists()
  const [articles, setArticles] = yield* useLocal(loaded)
  const table = yield* useTable({
    features,
    columns,
    data: articles as Article[],
    getRowId: (a) => a.slug,
  })
  const headers: Record<string, string> = {
    title: t('settings.title'),
    createdAt: t('settings.published'),
    favoritesCount: t('settings.favorites'),
  }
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
  const errors = errorsOf(yield* useAtomValue(deleted), failure)
  const rows = table.getRowModel().rows
  return (
    <section class="my-articles">
      <h2>{t('settings.mine')}</h2>
      <ErrorList errors={errors} />
      <div class="form-inline">
        <input
          class="form-control form-control-sm title-filter"
          type="search"
          aria-label={t('settings.filter')}
          placeholder={t('settings.filter')}
          value={(title.getFilterValue() as string | undefined) ?? ''}
          onInput={(e) => title.setFilterValue(e.currentTarget.value)}
        />
        <form action={remove} style="display: inline">
          <button class="btn btn-sm btn-outline-danger" type="submit" disabled={pending || selected.length === 0}>
            {t('settings.delete', { count: selected.length })}
          </button>
        </form>
      </div>
      <div style="overflow-x:auto">
        <table class="table">
          <thead>
            <tr>
              <th scope="col">
                <input
                  type="checkbox"
                  aria-label={t('settings.selectAll')}
                  disabled={rows.length === 0}
                  checked={table.getIsAllRowsSelected()}
                  onChange={() => table.toggleAllRowsSelected()}
                />
              </th>
              {table.getAllLeafColumns().map((col) => sortHeader(col, headers[col.id]!))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={t('settings.select', { title: row.original.title })}
                    checked={row.getIsSelected()}
                    onChange={() => row.toggleSelected()}
                  />
                </td>
                <td key="title" style="overflow-wrap:anywhere">
                  <TitleLink slug={row.original.slug} title={row.original.title} />
                </td>
                <td key="createdAt">{date(row.original.createdAt)}</td>
                <td key="favoritesCount">{number(row.original.favoritesCount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && <p>{t(articles.length === 0 ? 'settings.empty' : 'settings.noMatch')}</p>}
    </section>
  )
}

/**
 * The viewer's own articles as a table: sort by any column, filter by title, select rows and delete them together.
 * A deleted row leaves the table; one the server refused stays selected, with its error shown.
 */
export const MyArticles = (props: { loaded: ReadonlyArray<Article> }) => <ArticleTable {...props} />
