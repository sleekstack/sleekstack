import { ActionSet } from '@sleekstack/start'
import type { Article } from '..'
import { Articles } from './articles'

type Params = { readonly slug: string }

/** The article actions with routes of their own: favoriting, at `/api/articles/:slug/favorite`. */
export class ArticleActions extends ActionSet({
  name: ['article', 'articles'],
  serializer: (article: Article) => article,
}) {
  /** The viewer favorites the article at `slug`. */
  *favorite({ params }: { readonly params: Params }) {
    return yield* (yield* Articles).favorite(params.slug)
  }

  /** The viewer unfavorites the article at `slug`. */
  *unfavorite({ params }: { readonly params: Params }) {
    return yield* (yield* Articles).unfavorite(params.slug)
  }
}
