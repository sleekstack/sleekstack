import type { SqlError } from '@sleekstack/db'
import { type Context, Effect } from 'effect'
import type { Forbidden, NotFound } from '../../../errors'
import type { Db } from '../../shared/services/db'
import type { ArticleRepository } from './article-repository'
import { ownedArticle } from './policy'

/** What an author write needs: the database and the articles' Repository, as `Articles` and `Drafts` hold them. */
interface Writer {
  readonly sql: Db
  readonly articles: Context.Service.Shape<typeof ArticleRepository>
}

/** The article an author write is about, as `ownedArticle` reads it. */
type Owned = Effect.Success<ReturnType<typeof ownedArticle>>

/**
 * Runs `body` in one transaction holding the author's lock, with the article at `slug` once the Policy allows `action`
 * (`null` for a new article). Every write by an author starts here, so concurrent saves and publications by one author
 * run one at a time. A `SqlError` is left to the caller.
 */
export function authorWrite<A, E, R>(
  writer: Writer,
  author: { readonly id: number },
  slug: null,
  action: 'update' | 'delete',
  body: (article: null) => Effect.Effect<A, E, R>,
): Effect.Effect<A, E | SqlError, R>
export function authorWrite<A, E, R>(
  writer: Writer,
  author: { readonly id: number },
  slug: string | null,
  action: 'update' | 'delete',
  body: (article: Owned | null) => Effect.Effect<A, E, R>,
): Effect.Effect<A, E | SqlError | NotFound | Forbidden, R>
export function authorWrite<A, E, R>(
  writer: Writer,
  author: { readonly id: number },
  slug: string | null,
  action: 'update' | 'delete',
  // The overloads type `article` by `slug`.
  body: (article: any) => Effect.Effect<A, E, R>,
) {
  return writer.sql.withTransaction(
    Effect.gen(function* () {
      // Lock even when no draft exists yet. The same first write serializes SQLite and Postgres transactions.
      yield* writer.articles.lockAuthor(author.id)
      return yield* body(slug === null ? null : yield* ownedArticle(writer.articles, author, slug, action))
    }),
  )
}
