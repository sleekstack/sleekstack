import { accessors, CollectionView } from '@sleekstack/start'
import type { Comment, NewComment } from '../../../../../modules/comments'
import { Comments } from '../../../../../modules/comments/services/comments'

const comments = accessors(Comments)

type Params = { readonly slug: string }

/** `/api/articles/:slug/comments`. */
export default class extends CollectionView({
  name: ['comment', 'comments'],
  serialize: (comment: Comment) => comment,
  /** The comments on the article at `slug`, newest first. */
  list: ({ params }: { readonly params: Params }) => comments.list(params.slug),
  /** Adds the viewer's comment to the article at `slug`: 201 with the comment. */
  create: ({ params, body }: { readonly params: Params; readonly body: NewComment }) => comments.add(params.slug, body),
}) {}
