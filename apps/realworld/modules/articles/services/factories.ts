import { factory } from '@sleekstack/db'
import { Article, NewArticle } from '..'

/** Articles for tests and seeds, published as the current viewer publishes one. */
export const articleFactory = factory({
  schema: NewArticle,
  defaults: (n) => ({
    title: `Article ${n}`,
    description: `What article ${n} is about`,
    body: `The body of article ${n}, in **Markdown**.`,
    tagList: ['demo'],
  }),
  create: Article.create,
})
