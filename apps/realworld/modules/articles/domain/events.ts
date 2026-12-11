import { Schema } from 'effect'

/** An article was published. */
export class ArticlePublished extends Schema.TaggedClass<ArticlePublished>()('ArticlePublished', {
  articleId: Schema.Number,
  slug: Schema.String,
  authorId: Schema.Number,
}) {}
