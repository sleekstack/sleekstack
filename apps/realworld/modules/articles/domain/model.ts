import { Schema, Struct } from 'effect'
import { Profile } from '../../identity'

const pixels = Schema.Int.check(Schema.isGreaterThan(0))
const coverDimensions = Schema.Struct({ width: pixels, height: pixels }).check(
  Schema.makeFilter(({ width, height }) => width * height <= 40_000_000),
)

/** An article as the viewer sees it: `favorited` and `author.following` are false for an anonymous viewer. */
export const Article = Schema.Struct({
  slug: Schema.String,
  coverUrl: Schema.optional(Schema.String),
  coverDimensions: Schema.optional(coverDimensions),
  title: Schema.String,
  description: Schema.String,
  body: Schema.String,
  tagList: Schema.Array(Schema.String),
  createdAt: Schema.String,
  updatedAt: Schema.String,
  favorited: Schema.Boolean,
  favoritesCount: Schema.Number,
  author: Profile,
})
export type Article = typeof Article.Type

const articleId = Schema.Int.check(Schema.isGreaterThan(0))
export const ReadingRequest = Schema.Struct({ slug: Schema.NonEmptyString })
export const ReadingSnapshot = Schema.Struct({
  article: Article,
  id: articleId,
  views: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
})
export type ReadingSnapshot = typeof ReadingSnapshot.Type

// A Struct alone strips excess fields before its checks run.
const target = Schema.Struct({ id: articleId })
export const ViewIncrement = Schema.declare(
  (input): input is typeof target.Type => Schema.is(target)(input) && Object.keys(input).length === 1,
)

/** One page of articles; `articlesCount` is the total match, not the page size. */
export const ArticleList = Schema.Struct({ articles: Schema.Array(Article), articlesCount: Schema.Number })
export type ArticleList = typeof ArticleList.Type

// Blank fields pass the Schemas: the service reports them as a `ValidationError` keyed by field.
export const NewArticle = Schema.Struct({
  title: Schema.String,
  description: Schema.String,
  body: Schema.String,
  tagList: Schema.optional(Schema.Array(Schema.String)),
})
export type NewArticle = typeof NewArticle.Type

/**
 * An author's unpublished text for one editor: the new article's, or an edit's of a published one. Only its author
 * reads it, and publishing never reads it: the editor sends its fields to `create` or `update`.
 */
export const ArticleDraft = Schema.Struct({
  title: Schema.String,
  description: Schema.String,
  body: Schema.String,
  tagList: Schema.Array(Schema.String),
})
export type ArticleDraft = typeof ArticleDraft.Type

// Empty identity means new article. Empty revision means no save has been acknowledged yet.
export const DraftRef = Schema.Struct({ target: Schema.String, articleId: Schema.String, revision: Schema.String })
export type DraftRef = typeof DraftRef.Type
export const EditorState = Schema.Struct({
  ...DraftRef.fields,
  draft: Schema.NullOr(ArticleDraft),
  cover: Schema.Union([
    Schema.Struct({ action: Schema.Literals(['keep', 'remove']) }),
    Schema.Struct({ action: Schema.Literal('replace'), previewUrl: Schema.NonEmptyString }),
  ]),
})
export type EditorState = typeof EditorState.Type
export const PublishArticle = Schema.Struct({ ...NewArticle.fields, editor: Schema.optional(DraftRef) })
export class DraftConflict extends Schema.TaggedError<DraftConflict>()('DraftConflict', {}) {}

/** A partial update: an absent field stays as it is; a new title gives a new slug. */
export const UpdateArticle = NewArticle.mapFields(Struct.map(Schema.optional))
export type UpdateArticle = typeof UpdateArticle.Type

/** `limit` and `offset` arrive as query strings on REST; a non-numeric one is a `ValidationError`. */
const PageParam = Schema.optional(Schema.Union([Schema.String, Schema.Number]))

/** Paging for a list or the feed: `limit` defaults to 20 and clamps to [1, 100], `offset` to 0 and at least 0. */
export const Page = Schema.Struct({ limit: PageParam, offset: PageParam })
export type Page = typeof Page.Type

/** A UTC calendar day, `2026-01-31`. */
const Day = Schema.String.pipe(Schema.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/)))

/**
 * List filters, combined with AND: a tag, an author's username, the username of someone who favorited it, and the
 * days it was published between (`since` and `until`, both included).
 */
export const ArticleQuery = Schema.Struct({
  ...Page.fields,
  tag: Schema.optional(Schema.String),
  author: Schema.optional(Schema.String),
  favorited: Schema.optional(Schema.String),
  since: Schema.optional(Day),
  until: Schema.optional(Day),
})
export type ArticleQuery = typeof ArticleQuery.Type
