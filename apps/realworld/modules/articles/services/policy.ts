import { authorize, policy } from '@sleekstack/auth'
import { Effect } from 'effect'
import { Forbidden, NotFound } from '../../../errors'
import type { Db } from '../../shared/services/db'

/** Who may change an article: its author alone. */
export const articlePolicy = policy<{ readonly id: number }, { readonly author_id: number }>()({
  update: (viewer, article) => article.author_id === viewer.id,
  delete: (viewer, article) => article.author_id === viewer.id,
})

// Lock even when no draft exists yet. The same first write serializes SQLite and Postgres transactions.
export const lockAuthor = (sql: Db, id: number) => sql`UPDATE users SET id = id WHERE id = ${id}`

export const ownedArticle = (sql: Db, viewer: { id: number }, slug: string, action: 'update' | 'delete') =>
  Effect.gen(function* () {
    const [article] = yield* sql<{
      id: number
      author_id: number
      editor_id: string
      title: string
      description: string
      body: string
      cover_key: string | null
    }>`
      SELECT id, author_id, editor_id, title, description, body, cover_key FROM articles WHERE slug = ${slug}`
    if (!article) return yield* new NotFound({ resource: 'article' })
    yield* Effect.mapError(
      authorize(articlePolicy, viewer, action, article),
      () => new Forbidden({ errors: { article: ['is not yours'] } }),
    )
    return article
  })
