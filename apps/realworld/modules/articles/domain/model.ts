import { defineModel } from '@sleekstack/model'
import type { DecodeError, NetworkError } from '@sleekstack/start/client'
import { Context, Effect, Schema, Struct } from 'effect'
import {
  type Forbidden,
  type NotFound,
  requiredText,
  type Unauthorized,
  validateFields,
  type ValidationError,
} from '../../../errors'
import { Profile } from '../../identity'

const pixels = Schema.Int.check(Schema.isGreaterThan(0))
const coverDimensions = Schema.Struct({ width: pixels, height: pixels }).check(
  Schema.makeFilter(({ width, height }) => width * height <= 40_000_000),
)

/** REST sends strings. The service checks numeric values and clamps the page size. */
const PageParam = Schema.optional(Schema.Union([Schema.String, Schema.Number]))
export const Page = Schema.Struct({ limit: PageParam, offset: PageParam })
export type Page = typeof Page.Type

const Day = Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/))

const tags = Schema.Array(Schema.String)

/** Drafts can be incomplete. Publishing requires text in each supplied field. */
const model = defineModel('article', {
  id: 'slug',
  fields: {
    slug: Schema.String,
    coverUrl: Schema.optional(Schema.String),
    coverDimensions: Schema.optional(coverDimensions),
    title: Schema.String,
    description: Schema.String,
    body: Schema.String,
    tagList: tags,
    createdAt: Schema.String,
    updatedAt: Schema.String,
    favorited: Schema.Boolean,
    favoritesCount: Schema.Number,
  },
  relations: { author: Profile },
  writable: ['title', 'description', 'body', 'tagList'],
  create: { title: requiredText, description: requiredText, body: requiredText, tagList: Schema.optional(tags) },
  query: {
    ...Page.fields,
    tag: Schema.optional(Schema.String),
    author: Schema.optional(Schema.String),
    favorited: Schema.optional(Schema.String),
    since: Schema.optional(Day),
    until: Schema.optional(Day),
  },
})

/** An article as the viewer sees it: `favorited` and `author.following` are false for an anonymous viewer. */
export const ArticleSchema = model.schema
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
export const ArticleList = Schema.Struct({ articles: model.listSchema, articlesCount: Schema.Number })
export type ArticleList = typeof ArticleList.Type

export const ArticleDraft = model.draftSchema
export type ArticleDraft = typeof ArticleDraft.Type

// Keep blank strings in the wire Schemas. The service returns field errors, not a transport decode failure.
export const NewArticle = Schema.Struct({ ...ArticleDraft.fields, tagList: model.createSchema.fields.tagList })
export type NewArticle = typeof NewArticle.Type
export const UpdateArticle = NewArticle.mapFields(Struct.map(Schema.optional))
export type UpdateArticle = typeof UpdateArticle.Type

export const validateNewArticle = validateFields(model.createSchema)
export const validateUpdateArticle = validateFields(model.updateSchema)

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
export const ArticleQuery = model.querySchema
export type ArticleQuery = typeof ArticleQuery.Type

type TransportError = Unauthorized | NetworkError | DecodeError

export class ArticleAdapter extends Context.Service<
  ArticleAdapter,
  {
    readonly find: (slug: string) => Effect.Effect<typeof ArticleSchema.Encoded, TransportError | NotFound>
    readonly where: (query: ArticleQuery) => Effect.Effect<ArticleList, TransportError | ValidationError>
    readonly create: (
      input: typeof model.createSchema.Type,
    ) => Effect.Effect<typeof ArticleSchema.Encoded, TransportError | ValidationError | DraftConflict | NotFound>
    readonly update: (
      slug: string,
      input: typeof model.updateSchema.Type,
    ) => Effect.Effect<
      typeof ArticleSchema.Encoded,
      TransportError | ValidationError | Forbidden | DraftConflict | NotFound
    >
    readonly delete: (slug: string) => Effect.Effect<void, TransportError | Forbidden | NotFound>
  }
>()('realworld/articles/ArticleAdapter') {}

export const Article = model.withAdapter({
  find: (slug) => Effect.flatMap(ArticleAdapter, (api) => api.find(slug)),
  where: (query) => Effect.flatMap(ArticleAdapter, (api) => api.where(query)),
  create: (input) => Effect.flatMap(ArticleAdapter, (api) => api.create(input)),
  update: (slug, input) => Effect.flatMap(ArticleAdapter, (api) => api.update(slug, input)),
  delete: (slug) => Effect.flatMap(ArticleAdapter, (api) => api.delete(slug)),
})
