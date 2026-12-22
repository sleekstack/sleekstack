import { Schema } from 'effect'

/** A comment was added to an article. */
export class CommentAdded extends Schema.TaggedClass<CommentAdded>()('CommentAdded', {
  commentId: Schema.Number,
  articleId: Schema.Number,
  authorId: Schema.Number,
}) {}
