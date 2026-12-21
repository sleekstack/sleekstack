import { defineRecord, defineSerializer, nested } from '@sleekstack/record'
import type { DecodeError, NetworkError } from '@sleekstack/start/client'
import { Context, Effect, Schema, Struct } from 'effect'
import { type Forbidden, type NotFound, type Unauthorized, validateFields, type ValidationError } from '../../../errors'
import { Profile } from '../../identity'
import { ArticleModel, TagModel } from '../../shared/models'

/** Where covers are stored and served: the Article Model computes its `coverUrl` with them. */
export { coverKey, coverUrl } from '../../shared/models'

/** REST sends strings. The service checks numeric values and clamps the page size. */
const PageParam = Schema.optional(Schema.Union([Schema.String, Schema.Number]))
export const Page = Schema.Struct({ limit: PageParam, offset: PageParam })
export type Page = typeof Page.Type

/** A real calendar day as `YYYY-MM-DD` (not `2026-02-30`). The service checks it, so the wire Schema keeps a string. */
export const Day = Schema.String.check(
  Schema.makeFilter(
    (value) => {
      const ms = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(value) : Number.NaN
      return !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(value)
    },
    { message: 'must be a day, YYYY-MM-DD' },
  ),
)

const tags = Schema.Array(Schema.String)

/** An article row's public columns, its Model's cover, and what the article query computes: tags, favorites and author. */
export const ArticleSerializer = defineSerializer(ArticleModel, {
  fields: ['slug', 'title', 'description', 'body', 'createdAt', 'updatedAt', 'coverUrl', 'coverDimensions'],
  // The tags are read as names, and a write checks each with the Tag Model's rules.
  nested: { tagList: nested(TagModel, 'name') },
  extra: {
    favorited: Schema.Boolean,
    favoritesCount: Schema.Number,
    author: Profile,
  },
})

/** Drafts can be incomplete. Publishing requires text in each supplied field. */
const record = defineRecord('article', {
  id: 'slug',
  fields: ArticleSerializer.fields,
  serializer: ArticleSerializer,
  writable: ['title', 'description', 'body', 'tagList'],
  create: { tagList: Schema.optional(tags) },
  query: {
    ...Page.fields,
    tag: Schema.optional(Schema.String),
    author: Schema.optional(Schema.String),
    favorited: Schema.optional(Schema.String),
    since: Schema.optional(Schema.String),
    until: Schema.optional(Schema.String),
  },
})

/** An article as the viewer sees it: `favorited` and `author.following` are false for an anonymous viewer. */
export const ArticleSchema = record.schema
export type Article = typeof ArticleSchema.Type

const articleId = Schema.Int.check(Schema.isGreaterThan(0))
export const ReadingRequest = Schema.Struct({ slug: Schema.NonEmptyString })
export const ReadingSnapshot = Schema.Struct({
  article: ArticleSchema,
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
export const ArticleList = Schema.Struct({ articles: record.listSchema, articlesCount: Schema.Number })
export type ArticleList = typeof ArticleList.Type

export const ArticleDraft = record.draftSchema
export type ArticleDraft = typeof ArticleDraft.Type

// Keep blank strings in the wire Schemas. The service returns field errors, not a transport decode failure.
export const NewArticle = Schema.Struct({ ...ArticleDraft.fields, tagList: record.createSchema.fields.tagList })
export type NewArticle = typeof NewArticle.Type
export const UpdateArticle = NewArticle.mapFields(Struct.map(Schema.optional))
export type UpdateArticle = typeof UpdateArticle.Type

export { record as ArticleRecord }
export const validateNewArticle = validateFields(record.createSchema)
export const validateUpdateArticle = validateFields(record.updateSchema)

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

/**
 * List filters, combined with AND: a tag, an author's username, the username of someone who favorited it, and the
 * days it was published between (`since` and `until`, both included).
 */
export const ArticleQuery = record.querySchema
export type ArticleQuery = typeof ArticleQuery.Type

type TransportError = Unauthorized | NetworkError | DecodeError

export class ArticleAdapter extends Context.Service<
  ArticleAdapter,
  {
    readonly find: (slug: string) => Effect.Effect<typeof ArticleSchema.Encoded, TransportError | NotFound>
    readonly where: (query: ArticleQuery) => Effect.Effect<ArticleList, TransportError | ValidationError>
    readonly create: (
      input: typeof record.createSchema.Type,
    ) => Effect.Effect<typeof ArticleSchema.Encoded, TransportError | ValidationError | DraftConflict | NotFound>
    readonly update: (
      slug: string,
      input: typeof record.updateSchema.Type,
    ) => Effect.Effect<
      typeof ArticleSchema.Encoded,
      TransportError | ValidationError | Forbidden | DraftConflict | NotFound
    >
    readonly delete: (slug: string) => Effect.Effect<void, TransportError | Forbidden | NotFound>
  }
>()('realworld/articles/ArticleAdapter') {}

export const Article = record.withAdapter(ArticleAdapter)
