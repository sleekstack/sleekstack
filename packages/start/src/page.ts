import { Effect, Schema, SchemaIssue } from 'effect'

/** How a list pages its rows: `size` rows unless the request asks for fewer or more, and never more than `max`. */
export interface PageOptions {
  readonly size: number
  readonly max: number
}

/** A page of a list: at most `limit` rows after skipping `offset`. */
export interface Page {
  readonly limit: number
  readonly offset: number
}

/** Twenty rows a page, a hundred at most: a Collection Controller's default list pages this way. */
export const defaultPage: PageOptions = { size: 20, max: 100 }

const toNumber = (value: string | number) =>
  typeof value === 'number' ? value : value.trim() === '' ? Number.NaN : Number(value)

/** A page number as a query sends it: a number, a numeric string, or blank for the default. */
const PageNumber = Schema.Union([Schema.String, Schema.Number]).check(
  Schema.makeFilter((value) => value === '' || Number.isFinite(toNumber(value)), { message: 'must be a number' }),
)

/** The `limit` and `offset` fields of a list's query, each failing alone when it is not a number. */
export const pageFields = { limit: Schema.optional(PageNumber), offset: Schema.optional(PageNumber) }

/** The largest offset a number holds exactly. */
const MAX_OFFSET = Number.MAX_SAFE_INTEGER

/**
 * The page `query` asks for, from its decoded `limit` and `offset`: blank or missing takes the default, a number is
 * floored and clamped to `[1, max]` and `[0, MAX_SAFE_INTEGER]`.
 */
export const pageOf = (
  query: { readonly limit?: string | number | undefined; readonly offset?: string | number | undefined },
  options: PageOptions = defaultPage,
): Page => {
  const read = (value: string | number | undefined, fallback: number, min: number, max: number) =>
    value === undefined || value === '' ? fallback : Math.min(max, Math.max(min, Math.floor(toNumber(value))))
  return { limit: read(query.limit, options.size, 1, options.max), offset: read(query.offset, 0, 0, MAX_OFFSET) }
}

const decodePage = Schema.decodeUnknownEffect(Schema.Struct(pageFields), { errors: 'all' })

/**
 * The page a request's `query` asks for, or a `SchemaError` at `query.limit` or `query.offset`, as a Controller's own
 * query decode reports one.
 */
export const readPage = (
  query: unknown,
  options: PageOptions = defaultPage,
): Effect.Effect<Page, Schema.SchemaError> => {
  const given = (query ?? {}) as Record<string, unknown>
  return decodePage({ limit: given['limit'], offset: given['offset'] }).pipe(
    Effect.map((q) => pageOf(q, options)),
    Effect.mapError((e) => new Schema.SchemaError(new SchemaIssue.Pointer(['query'], e.issue))),
  )
}
