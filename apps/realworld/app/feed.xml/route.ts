import { absoluteUrl, atomFeed, Controller, type Gen } from '@sleekstack/start'
import { Effect, Option } from 'effect'
import { Article, type ArticleAdapter } from '../../modules/articles'
import { Viewer } from '../../modules/identity'

type Newest = ReturnType<typeof Article.where>

export default class extends Controller() {
  /** An Atom feed of the 20 newest articles, or of one author's with `author`, as anyone sees them. */
  *GET(input: { readonly query: { readonly author?: string } }): Gen<Response, Effect.Error<Newest>, ArticleAdapter> {
    const { author } = input.query
    const { articles } = yield* Effect.provideService(
      Article.where({ limit: 20, ...(author !== undefined && { author }) }),
      Viewer,
      Option.none(),
    )
    const named = author === undefined ? '' : encodeURIComponent(author)
    const entries = yield* Effect.forEach(articles, (a) =>
      Effect.map(absoluteUrl(`/article/${encodeURIComponent(a.slug)}`), (url) => ({
        url,
        title: a.title,
        updated: a.updatedAt,
        published: a.createdAt,
        author: a.author.username,
        summary: a.description,
      })),
    )
    return atomFeed({
      url: yield* absoluteUrl(author === undefined ? '/feed.xml' : `/feed.xml?author=${named}`),
      title: author === undefined ? 'Conduit' : `Conduit: ${author}`,
      page: yield* absoluteUrl(author === undefined ? '/' : `/profile/${named}`),
      entries,
    })
  }
}
