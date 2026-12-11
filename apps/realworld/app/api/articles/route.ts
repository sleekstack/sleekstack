import { Controller, type Gen, ResponseStatus } from '@sleekstack/start'
import type { Schema } from 'effect'
import type { NotFound, Unauthorized, ValidationError } from '../../../errors'
import type { Article, ArticleList, NewArticle } from '../../../modules/articles'
import type { Viewer } from '../../../modules/identity'
import { Articles } from '../../../modules/articles/services/articles'

export default class extends Controller({ articles: Articles }) {
  /**
   * Articles filtered by tag, author, favoriting user and published days (`since`, `until`: `YYYY-MM-DD`, both included),
   * newest first; a non-numeric `limit` or `offset`, or a malformed day, is 422.
   */
  *GET(input: {
    readonly query: {
      readonly limit?: string
      readonly offset?: string
      readonly tag?: string
      readonly author?: string
      readonly favorited?: string
      readonly since?: string
      readonly until?: string
    }
  }): Gen<Schema.Schema.Type<typeof ArticleList>, ValidationError, Viewer> {
    return yield* this.articles.list(input.query)
  }

  /** Publishes an article by the signed-in viewer: 201 with the article. */
  *POST(input: {
    readonly body: { readonly article: Schema.Schema.Type<typeof NewArticle> }
  }): Gen<
    { readonly article: Schema.Schema.Type<typeof Article> },
    Unauthorized | ValidationError | NotFound,
    Viewer | ResponseStatus
  > {
    const article = yield* this.articles.create(input.body.article)
    yield* ResponseStatus.set(201)
    return { article }
  }
}
