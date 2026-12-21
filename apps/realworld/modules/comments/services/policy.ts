import { policy } from '@sleekstack/auth'
import { access } from '../../identity/services/access'

type Reader = { readonly id: number; readonly roles: ReadonlyArray<string> }

/** Who may delete a comment: its author, or a reader whose role grants `comments.delete`. */
export const commentPolicy = policy<Reader, { readonly authorId: number }>()({
  delete: (viewer, comment) => comment.authorId === viewer.id || access.has(viewer.roles, 'comments.delete'),
})
