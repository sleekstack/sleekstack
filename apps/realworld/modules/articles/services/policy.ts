import { authorize, policy } from '@sleekstack/auth'
import { type Context, Effect } from 'effect'
import { Forbidden, NotFound } from '../../../errors'
import type { ArticleRepository } from './article-repository'

/** The articles' Repository as a Service holds it. */
type Articles = Context.Service.Shape<typeof ArticleRepository>

/** Who may change an article: its author alone. */
export const articlePolicy = policy<{ readonly id: number }, { readonly authorId: number }>()({
  update: (viewer, article) => article.authorId === viewer.id,
  delete: (viewer, article) => article.authorId === viewer.id,
})

// Lock even when no draft exists yet. The same first write serializes SQLite and Postgres transactions.
export const lockAuthor = (articles: Articles, id: number) => articles.lockAuthor(id)

export const ownedArticle = (articles: Articles, viewer: { id: number }, slug: string, action: 'update' | 'delete') =>
  Effect.gen(function* () {
    const [article] = yield* articles.selectOwnerTarget(slug)
    if (!article) return yield* new NotFound({ resource: 'article' })
    yield* Effect.mapError(
      authorize(articlePolicy, viewer, action, article),
      () => new Forbidden({ errors: { article: ['is not yours'] } }),
    )
    return article
  })
