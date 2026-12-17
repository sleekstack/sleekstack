import { accessors } from '@sleekstack/start'
import type { NewComment } from '../modules/comments'
import { Comments } from '../modules/comments/services/comments'

const comments = accessors(Comments)

/** The comments on the article at `slug`, newest first. */
export const list = (input: { readonly slug: string }) => comments.list(input.slug)

/** Adds the viewer's comment to the article at `slug`. */
export const add = (input: { readonly slug: string; readonly comment: NewComment }) =>
  comments.add(input.slug, input.comment)

/** Deletes the viewer's own comment `id` on the article at `slug`. */
const remove = (input: { readonly slug: string; readonly id: number }) => comments.delete(input.slug, input.id)
export { remove as delete }
