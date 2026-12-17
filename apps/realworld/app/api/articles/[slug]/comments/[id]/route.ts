import { accessors, DetailView } from '@sleekstack/start'
import type { Comment } from '../../../../../../modules/comments'
import { Comments } from '../../../../../../modules/comments/services/comments'

/** `/api/articles/:slug/comments/:id`. */
export default class extends DetailView({
  name: ['comment', 'comments'],
  serialize: (comment: Comment) => comment,
  /** Deletes the viewer's own comment `id`: 204. A non-numeric `id` fails to decode, which `wrap` answers with the JSON 404. */
  destroy: ({ params }: { readonly params: { readonly slug: string; readonly id: number } }) =>
    accessors(Comments).delete(params.slug, params.id),
}) {}
