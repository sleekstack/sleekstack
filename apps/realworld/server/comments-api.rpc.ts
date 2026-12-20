import type { NewComment } from '../modules/comments'
import { Comments } from '../modules/comments/services/comments'

/** The comments on the article at `slug`, newest first. */
export const list = (input: { readonly slug: string }) => Comments.actions().list({ params: input })

/** Adds the viewer's comment to the article at `slug`. */
export const add = (input: { readonly slug: string; readonly comment: NewComment }) =>
  Comments.actions().create({ params: { slug: input.slug }, body: input.comment })

/** Deletes the viewer's own comment `id` on the article at `slug`. */
const remove = (input: { readonly slug: string; readonly id: number }) =>
  Comments.actions().destroy({ params: input })
export { remove as delete }
