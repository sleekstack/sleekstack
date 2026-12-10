import { policy } from '@sleekstack/auth'

/** Who may delete a comment: its author alone. */
export const commentPolicy = policy<{ readonly id: number }, { readonly author_id: number }>()({
  delete: (viewer, comment) => comment.author_id === viewer.id,
})
