import { DetailController } from '@sleekstack/start'
import type { Article, UpdateArticle } from '../../../../modules/articles'
import { Articles } from '../../../../modules/articles/services/articles'

type Params = { readonly slug: string }

/** `/api/articles/:slug`. */
export default class extends DetailController({
  name: ['article', 'articles'],
  dependencies: { articles: Articles },
  serializer: (article: Article) => article,
}) {
  /** The article at `slug` as the viewer sees it. */
  *retrieve({ params }: { readonly params: Params }) {
    return yield* this.articles.get(params.slug)
  }

  /** Updates the viewer's own article; a new title gives a new slug, carried in the answer. */
  *update({ params, body }: { readonly params: Params; readonly body: UpdateArticle }) {
    return yield* this.articles.update(params.slug, body)
  }

  /** Deletes the viewer's own article: 204. */
  *destroy({ params }: { readonly params: Params }) {
    return yield* this.articles.delete(params.slug)
  }
}
