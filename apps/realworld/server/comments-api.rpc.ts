import type { NewComment } from '../modules/comments'
import { addComment, deleteComment, listComments } from '../modules/comments/services/comments'

/** The comments on the article at `slug`, newest first. */
export const list = (input: { readonly slug: string }) => listComments(input.slug)

/** Adds the viewer's comment to the article at `slug`. */
export const add = (input: { readonly slug: string; readonly comment: NewComment }) =>
  addComment(input.slug, input.comment)

/** Deletes the viewer's own comment `id` on the article at `slug`. */
const remove = (input: { readonly slug: string; readonly id: number }) => deleteComment(input.slug, input.id)
export { remove as delete }
