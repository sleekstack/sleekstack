import { policy } from '@sleekstack/auth'

/** Who may delete a comment: its author alone. */
export const commentPolicy = policy<{ readonly id: number }, { readonly authorId: number }>()({
  delete: (viewer, comment) => comment.authorId === viewer.id,
})
