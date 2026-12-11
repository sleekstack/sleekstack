import { policy } from '@sleekstack/auth'

/** Who may change an article: its author alone. */
export const articlePolicy = policy<{ readonly id: number }, { readonly author_id: number }>()({
  update: (viewer, article) => article.author_id === viewer.id,
  delete: (viewer, article) => article.author_id === viewer.id,
})
