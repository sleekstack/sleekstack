import { Data, Effect, Predicate } from 'effect'
import { isSqlErrorReason } from 'effect/sql/SqlError'
import type { Db, SqlError } from './sqlite.js'

/** A write a unique index refused, on either Dialect: the table and the column (`a, b` for a composite index). */
export class UniqueViolation extends Data.TaggedError('UniqueViolation')<{
  readonly table: string
  readonly column: string
}> {}

const text = (u: unknown, key: string) =>
  Predicate.hasProperty(u, key) && typeof u[key] === 'string' ? u[key] : undefined

/** The violation `error` reports, or `undefined` for any other SQL failure. */
export const uniqueViolation = (error: SqlError): UniqueViolation | undefined => {
  const reason = error.reason
  if (!isSqlErrorReason(reason) || reason._tag !== 'UniqueViolation') return undefined
  // Postgres sends the table, and the columns in its detail: `Key (email)=(a@b.c) already exists.`
  const table = text(reason.cause, 'table')
  const key = /^Key \(([^)]+)\)=/.exec(text(reason.cause, 'detail') ?? '')?.[1]
  if (table && key) return new UniqueViolation({ table, column: key })
  // SQLite names them as `users.email` or `t.a, t.b`.
  const columns = reason.constraint.split(',').map((c) => c.trim().split('.'))
  const first = columns[0]
  if (first?.length !== 2) return new UniqueViolation({ table: 'unknown', column: reason.constraint })
  return new UniqueViolation({ table: first[0]!, column: columns.map((c) => c[1]).join(', ') })
}

/** `effect` with its SQL failures as defects, except a unique violation, which fails as `UniqueViolation`. */
export const unique = <A, E, R>(
  effect: Effect.Effect<A, E | SqlError, R>,
): Effect.Effect<A, Exclude<E, SqlError> | UniqueViolation, R> =>
  Effect.catchIf(
    effect,
    (e): e is SqlError => Predicate.isTagged(e, 'SqlError'),
    (error) => {
      const violation = uniqueViolation(error)
      return violation ? Effect.fail(violation) : Effect.die(error)
    },
  ) as Effect.Effect<A, Exclude<E, SqlError> | UniqueViolation, R>

/**
 * `effect` in a transaction of `db`, every SQL failure a defect: a write that may hit a unique index runs inside it
 * through `unique`, which turns that one failure into `UniqueViolation`.
 */
export const transaction =
  (db: Db) =>
  <A, E, R>(effect: Effect.Effect<A, E | SqlError, R>): Effect.Effect<A, Exclude<E, SqlError>, R> =>
    Effect.catchIf(
      db.withTransaction(effect),
      (e): e is SqlError => Predicate.isTagged(e, 'SqlError'),
      Effect.die,
    ) as Effect.Effect<A, Exclude<E, SqlError>, R>

/**
 * `write` with the first free slug from `base` (`x`, `x-2`, `x-3`, ...): the unique index on `column` decides free, and
 * a `reserved` slug never is. Any other SQL failure is a defect. Each attempt is a savepoint, so a refused one leaves a
 * Postgres transaction usable.
 */
export const uniqueSlug = <A, E, R>(
  db: Db,
  base: string,
  write: (slug: string) => Effect.Effect<A, E | SqlError, R>,
  options: { readonly column?: string; readonly reserved?: ReadonlySet<string> } = {},
): Effect.Effect<readonly [string, A], Exclude<E, SqlError>, R> => {
  const column = options.column ?? 'slug'
  const attempt = (n: number): Effect.Effect<readonly [string, A], Exclude<E, SqlError>, R> => {
    const slug = n === 1 ? base : `${base}-${n}`
    return unique(db.withTransaction(write(slug))).pipe(
      Effect.map((a) => [slug, a] as const),
      Effect.catch((e) =>
        e instanceof UniqueViolation ? (e.column === column ? attempt(n + 1) : Effect.die(e)) : Effect.fail(e),
      ),
    )
  }
  return attempt(options.reserved?.has(base) ? 2 : 1)
}

/** `title` as a URL slug: lower case ASCII words joined by `-`, accents dropped; `fallback` when nothing is left. */
export const slugify = (title: string, fallback = 'item') =>
  title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || fallback
