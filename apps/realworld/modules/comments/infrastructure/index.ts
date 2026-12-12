import { Effect, Layer } from 'effect'
import { CommentAdapter } from '../domain/record'

/** The Comment record's adapter: `CommentsApi` has no single-comment read and writes stay service calls, so it calls nothing. */
export const CommentAdapterLive = Layer.succeed(CommentAdapter, {
  find: () => Effect.die(new Error('a comment has no single read; comments are filled by push')),
})
