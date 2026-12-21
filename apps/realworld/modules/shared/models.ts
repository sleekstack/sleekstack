import { type Database, field, Model } from '@sleekstack/model'
import { Schema } from 'effect'
import { articleTitleLengthMessage, articleTitleLimit } from '../../errors'

/**
 * Conduit's Models, one class per table, for SQLite and Postgres: each is the `Schema.Class` of its row, named `*Model`
 * apart from the Record Type of the same name. Fields are camelCase; each column is its snake_case name.
 * The hand-written Migrations made these tables; `sleekstack make:migration` writes the next ones from changes here
 * (`services/migrations/models.json` is the snapshot). `test/models.test.ts` checks every field against the migrated
 * database.
 */
export class UserModel extends Model<UserModel>()('users', {
  id: field.id(),
  email: field.text({ unique: true, nocase: true }),
  username: field.text({ unique: true, nocase: true }),
  passwordHash: field.text(),
  bio: field.text({ null: true }),
  image: field.text({ null: true }),
  emailVerifiedAt: field.text({ null: true }),
  sessionEpoch: field.integer({ default: 0 }),
  weeklyDigest: field.boolean({ default: true }),
  // The roles an account holds; `access` in the identity module says what each may do.
  roles: field.json(Schema.Array(Schema.Literals(['moderator'])), { default: [] }),
}) {}

export class FollowModel extends Model<FollowModel>()(
  'follows',
  {
    followerId: field.foreignKey(UserModel, { onDelete: 'cascade' }),
    followedId: field.foreignKey(UserModel, { onDelete: 'cascade' }),
  },
  { primaryKey: ['followerId', 'followedId'], checks: { follows_check: 'follower_id <> followed_id' } },
) {}

/** The storage key of the cover image `id`. */
export const coverKey = (id: string) => `article-images/${id}`
/** The URL a stored cover is served from, or a draft's staged cover with `preview`. */
export const coverUrl = (key: string, preview = false) =>
  `/${preview ? 'draft-covers' : 'covers'}/${key.slice(coverKey('').length)}`

const pixels = Schema.Int.check(Schema.isGreaterThan(0))
const coverDimensions = Schema.Struct({ width: pixels, height: pixels }).check(
  Schema.makeFilter(({ width, height }) => width * height <= 40_000_000),
)

export class ArticleModel extends Model<ArticleModel>()(
  'articles',
  {
    id: field.id(),
    slug: field.text({ unique: true }),
    title: field.text({
      required: "can't be blank",
      max: { value: articleTitleLimit, message: articleTitleLengthMessage },
    }),
    description: field.text({ required: "can't be blank" }),
    body: field.text({ required: "can't be blank" }),
    authorId: field.foreignKey(UserModel, { onDelete: 'cascade' }),
    createdAt: field.datetime(),
    updatedAt: field.datetime(),
    views: field.integer({ default: 0 }),
    coverKey: field.text({ null: true, unique: true }),
    editorId: field.text({ null: true, unique: true }),
    coverWidth: field.integer({ null: true }),
    coverHeight: field.integer({ null: true }),
  },
  {
    computed: { coverUrl: Schema.optional(Schema.String), coverDimensions: Schema.optional(coverDimensions) },
    // The home feed pages newest first; an author's page filters by author.
    indexes: {
      articles_feed: {
        fields: [
          ['createdAt', 'desc'],
          ['id', 'desc'],
        ],
      },
      articles_author: { fields: ['authorId'] },
    },
  },
) {
  /** The cover's size, once it is known: a page reserves its box before the image loads. */
  get coverDimensions() {
    return this.coverKey && this.coverWidth && this.coverHeight
      ? { width: this.coverWidth, height: this.coverHeight }
      : undefined
  }

  /** The cover's URL, with its size only: a cover that could not be measured is not shown. */
  get coverUrl() {
    return this.coverKey && this.coverDimensions ? coverUrl(this.coverKey) : undefined
  }
}

export class TagModel extends Model<TagModel>()('tags', {
  id: field.id(),
  name: field.text({ unique: true, max: { value: 100, message: 'must be at most 100 characters' } }),
}) {}

export class ArticleTagModel extends Model<ArticleTagModel>()(
  'article_tags',
  {
    articleId: field.foreignKey(ArticleModel, { onDelete: 'cascade' }),
    tagId: field.foreignKey(TagModel, { onDelete: 'cascade' }),
  },
  { primaryKey: ['articleId', 'tagId'] },
) {}

export class FavoriteModel extends Model<FavoriteModel>()(
  'favorites',
  {
    userId: field.foreignKey(UserModel, { onDelete: 'cascade' }),
    articleId: field.foreignKey(ArticleModel, { onDelete: 'cascade' }),
  },
  { primaryKey: ['userId', 'articleId'] },
) {}

export class CommentModel extends Model<CommentModel>()('comments', {
  id: field.id(),
  articleId: field.foreignKey(ArticleModel, { onDelete: 'cascade' }),
  authorId: field.foreignKey(UserModel, { onDelete: 'cascade' }),
  body: field.text({ required: "can't be blank" }),
  createdAt: field.datetime(),
  updatedAt: field.datetime(),
}) {}

/** Each author's unpublished editor text, one row per editor: `target` is the edited article's slug, `''` for a new one. */
export class DraftModel extends Model<DraftModel>()(
  'drafts',
  {
    authorId: field.foreignKey(UserModel, { onDelete: 'cascade' }),
    target: field.text(),
    articleId: field.foreignKey(ArticleModel, { null: true, onDelete: 'cascade' }),
    title: field.text(),
    description: field.text(),
    body: field.text(),
    tagList: field.json(Schema.Array(Schema.String)),
    updatedAt: field.text(),
    revision: field.text(),
    coverAction: field.choice(['keep', 'remove', 'replace'], { default: 'keep' }),
    coverKey: field.text({ null: true, unique: true }),
  },
  { primaryKey: ['authorId', 'target'] },
) {}

export class RetiredCoverModel extends Model<RetiredCoverModel>()(
  'retired_covers',
  { coverKey: field.text() },
  { primaryKey: ['coverKey'] },
) {}

/** Every Model, in the order their tables can be created: `make:migration` reads this export. */
export const models = {
  UserModel,
  FollowModel,
  ArticleModel,
  TagModel,
  ArticleTagModel,
  FavoriteModel,
  CommentModel,
  DraftModel,
  RetiredCoverModel,
}

/** The Kysely database interface the Repositories are typed by. */
export type Tables = Database<typeof models>
