import { Cache, revalidatePath } from '@sleekstack/cache'
import { Events } from '@sleekstack/events'
import { Jobs } from '@sleekstack/jobs'
import { type Gen, Service } from '@sleekstack/start'
import { Storage } from '@sleekstack/storage'
import { slugify, type SqlError, uniqueSlug } from '@sleekstack/db'
import { Clock, Effect, Option, Schema, Struct } from 'effect'
import {
  type Forbidden,
  NotFound,
  type Unauthorized,
  type ValidationError,
  validateFields,
  validateMappedFields,
} from '../../../errors'
import {
  type Article,
  type ArticleList,
  ArticleQuery,
  ArticlePublished,
  ArticleSerializer,
  type NewArticle,
  type DraftConflict,
  type DraftRef,
  type Page,
  type UpdateArticle,
} from '..'
import { ArticleRecord, Day } from '../domain/record'
import { ProfileSerializer, Viewer } from '../../identity'

import { Db } from '../../shared/services/db'
import { requireViewer } from '../../identity/services/identity'
import { ArticleRepository, type ArticleRow as Row, type LoadedArticle as Loaded } from './article-repository'
import { ArticleTagRepository } from './article-tag-repository'
import { FavoriteRepository } from './favorite-repository'
import { TagRepository } from './tag-repository'
import { DraftRepository } from './draft-repository'
import { Covers } from './covers'
import { consumeDraft } from './drafts'
import { authorWrite } from './author-write'
import { PruneTags } from './prune-tags'

/** The viewer's id for SQL, or null (which matches no favorite or follow) when anonymous. */
export const viewerId = Effect.map(Viewer, (viewer) => Option.getOrNull(Option.map(viewer, (v) => v.id)))

const serialize = (row: Loaded) =>
  ArticleSerializer.serialize(row, {
    tagList: row.tags.map((tag) => tag.name).sort(),
    favorited: Boolean(row.favorited),
    favoritesCount: row.favoritesCount,
    author: ProfileSerializer.serialize(row.author!, { following: Boolean(row.following) }),
  }) satisfies Article

const toNumber = (value: string | number) =>
  typeof value === 'number' ? value : value.trim() === '' ? Number.NaN : Number(value)
const PageNumber = Schema.Union([Schema.String, Schema.Number]).check(
  Schema.makeFilter((value) => value === '' || Number.isFinite(toNumber(value)), { message: 'must be a number' }),
)

/** The list query as the service reads it: page numbers and published days checked, each failing for its own field. */
const readListQuery = validateFields(
  Schema.Struct({
    ...ArticleQuery.fields,
    limit: Schema.optional(PageNumber),
    offset: Schema.optional(PageNumber),
    since: Schema.optional(Day),
    until: Schema.optional(Day),
  }),
)

/** Unset or blank takes `fallback`; otherwise floored and clamped to [`min`, `max`]. */
const pageNumber = (value: string | number | undefined, fallback: number, min: number, max: number) =>
  value === undefined || value === '' ? fallback : Math.min(max, Math.max(min, Math.floor(toNumber(value))))

/** The UTC day after `day` (`2026-01-31` gives `2026-02-01`). */
const nextDay = (day: string) => new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10)

/**
 * The Repository's selection for `query`: `limit` defaults to 20 within [1, 100], `offset` to 0 within [0, a SQLite
 * integer], and `until` includes its whole day.
 */
const listSelection = (query: ArticleQuery) =>
  Effect.map(readListQuery(query), (q) => ({
    author: q.author,
    tag: q.tag,
    favorited: q.favorited,
    // Datetimes compare by time, so each day bound is its first instant in UTC.
    since: q.since && `${q.since}T00:00:00.000Z`,
    before: q.until && `${nextDay(q.until)}T00:00:00.000Z`,
    limit: pageNumber(q.limit, 20, 1, 100),
    offset: pageNumber(q.offset, 0, 0, Number.MAX_SAFE_INTEGER),
  }))

// `/api/articles/feed` is the feed, so no article may take that slug.
const RESERVED_SLUGS = new Set(['feed'])

const withSlug = <A>(sql: Db, title: string, write: (slug: string) => Effect.Effect<A, SqlError>) =>
  uniqueSlug(sql, slugify(title, 'article'), write, { reserved: RESERVED_SLUGS })

/** Trimmed, deduped, sorted; blank tags dropped. */
const cleanTags = (tagList: ReadonlyArray<string>) => [...new Set(tagList.map((t) => t.trim()).filter(Boolean))].sort()

const writeFields = ['title', 'description', 'body'] as const
const articleColumns = ({ title, description, body }: UpdateArticle) => ({
  ...(title !== undefined && { title: title.trim() }),
  ...(description !== undefined && { description }),
  ...(body !== undefined && { body }),
})
const validateNewArticle = validateMappedFields(
  ArticleRecord.createSchema,
  ArticleSerializer.input.mapFields((fields) => Struct.pick(fields, writeFields)),
  articleColumns,
)
const validateUpdateArticle = validateMappedFields(
  ArticleRecord.updateSchema,
  ArticleSerializer.partial.mapFields((fields) => Struct.pick(fields, writeFields)),
  articleColumns,
)

/** The cache tag of what depends on the tags in use. */
const TAGS = 'tags'

/** The current time from the Effect `Clock`, as the ISO string the columns hold. */
export const now = Effect.map(Clock.currentTimeMillis, (ms) => new Date(ms).toISOString())

/**
 * The articles of the Conduit database: what a Controller or an RPC File calls. It is built over `Db` and the
 * Repositories once, so a method needs only the viewer; `Articles.Default` is the Layer.
 */
export class Articles extends Service<Articles>()('realworld/server/Articles', {
  sql: Db,
  articles: ArticleRepository,
  favorites: FavoriteRepository,
  tagRows: TagRepository,
  articleTags: ArticleTagRepository,
  drafts: DraftRepository,
  covers: Covers,
  cache: Cache,
  events: Events,
  jobs: Jobs,
  storage: Storage,
}) {
  /** `rows` with each article's author and tags: two queries, whatever the number of rows. */
  private loaded(rows: ReadonlyArray<Row>) {
    return this.articles.load(rows, ['author', 'tags']).pipe(Effect.orDie)
  }

  private *published(slug: string) {
    const rows = yield* this.articles
      .selectArticles(yield* viewerId, { slug, limit: 1, offset: 0 })
      .rows.pipe(Effect.orDie)
    const [row] = yield* this.loaded(rows)
    return row ?? (yield* new NotFound({ resource: 'article' }))
  }

  /** Links article `articleId` to exactly the tags `names`, storing the new ones. The caller holds the transaction. */
  private *saveTags(articleId: number, names: ReadonlyArray<string>) {
    yield* this.articleTags.delete({ articleId })
    yield* this.tagRows.createMany(
      names.map((name) => ({ name })),
      { onConflict: 'ignore' },
    )
    const stored = yield* this.tagRows.filter({ name: { in: names } })
    yield* this.articleTags.createMany(stored.map((tag) => ({ articleId, tagId: tag.id })))
  }

  /** A cover operation over this service's `Storage`. */
  private cover<A, E>(effect: Effect.Effect<A, E, Storage>) {
    return Effect.provideService(effect, Storage, this.storage)
  }

  /** The Model computes the cover fields from the size, so a cover stored without one is measured first. */
  private toArticle(row: Loaded) {
    return Effect.map(this.cover(this.covers.sized(row)), serialize)
  }

  /** The article at `slug` as the viewer sees it, or `NotFound`. */
  *get(slug: string) {
    return yield* this.toArticle(yield* this.published(slug))
  }

  /** Read the content and its target together: a title edit can transfer the slug to another article. */
  readArticle(slug: string) {
    return Effect.gen({ self: this }, function* () {
      const row = yield* this.published(slug)
      return { article: yield* this.toArticle(row), id: row.id, views: row.views }
    })
  }

  recordView(id: number) {
    return this.articles.increment({ id }, { views: 1 }).pipe(Effect.orDie)
  }

  /** The id and author of the article at `slug`, or `NotFound`. */
  *at(slug: string) {
    const [row] = yield* this.articles.selectTarget(slug).pipe(Effect.orDie)
    return row ?? (yield* new NotFound({ resource: 'article' }))
  }

  private refresh(...articles: Article[]) {
    const paths = new Set(['/'])
    for (const article of articles) {
      paths.add(`/article/${article.slug}`)
      for (const tag of article.tagList) paths.add(`/tag/${encodeURIComponent(tag)}`)
    }
    // Shared pages use the same path tag across language segments.
    return Effect.andThen(
      Effect.provideService(revalidatePath(...paths), Cache, this.cache),
      this.cover(this.covers.sweep),
    )
  }

  private *page(query: ArticleQuery, order: 'asc' | 'desc', follower?: number) {
    const selection = this.articles.selectArticles(yield* viewerId, {
      ...(yield* listSelection(query)),
      follower,
      order,
    })
    const rows = yield* selection.rows.pipe(Effect.orDie)
    const [total] = yield* selection.total.pipe(Effect.orDie)
    return {
      articles: yield* Effect.forEach(yield* this.loaded(rows), (row) => this.toArticle(row)),
      articlesCount: total!.n,
    } satisfies ArticleList
  }

  /** Combined filters, newest first unless the service caller requests ascending order. */
  *list(query: ArticleQuery, order: 'asc' | 'desc' = 'desc') {
    return yield* this.page(query, order)
  }

  *feed(query: Page) {
    const viewer = yield* requireViewer
    return yield* this.page({ limit: query.limit, offset: query.offset }, 'desc', viewer.id)
  }

  /** Every tag in use, sorted: cached until an article is written. */
  *tags() {
    return yield* this.articles.selectTags().pipe(
      Effect.orDie,
      Effect.map((rows) => rows.map((r) => r.name)),
      this.cache.cached({ key: 'tags', ttl: '1 hour', schema: Schema.Array(Schema.String), tags: [TAGS] }),
    )
  }

  /** After a write that may leave a tag unused: the cached list dropped, and a prune queued. */
  get tagsChanged() {
    return Effect.andThen(this.cache.invalidate(TAGS), this.jobs.dispatch(new PruneTags(), { unique: true }))
  }

  /**
   * Publishes an article by the signed-in viewer, under a slug made unique from its title. With `editor`, the Saved
   * draft it names is consumed in the same transaction, or `DraftConflict`; without one no draft is read.
   */
  create(input: NewArticle): Gen<Article, Unauthorized | ValidationError | NotFound, Viewer>
  create(
    input: NewArticle,
    editor?: DraftRef,
  ): Gen<Article, Unauthorized | ValidationError | NotFound | DraftConflict, Viewer>
  *create(
    fields: NewArticle,
    editor?: DraftRef,
  ): Gen<Article, Unauthorized | ValidationError | NotFound | DraftConflict, Viewer> {
    const viewer = yield* requireViewer
    const input = yield* validateNewArticle(fields)
    const at = yield* now
    const sql = this.sql
    const [article, id] = yield* authorWrite(this, viewer, null, 'update', () =>
      Effect.gen({ self: this }, function* () {
        const coverKey = yield* consumeDraft(this.drafts, this.covers, viewer.id, '', null, editor)
        const cover = yield* this.cover(this.covers.publish(coverKey))
        const [slug, inserted] = yield* withSlug(sql, input.title, (slug) =>
          this.articles.create({
            slug,
            editorId: crypto.randomUUID(),
            ...cover,
            title: input.title.trim(),
            description: input.description,
            body: input.body,
            authorId: viewer.id,
            createdAt: at,
            updatedAt: at,
          }),
        )
        yield* this.saveTags(inserted.id, cleanTags(input.tagList ?? []))
        return [yield* this.get(slug), inserted.id] as const
      }),
    ).pipe(Effect.catchTag('SqlError', Effect.die))
    yield* this.cache.invalidate(TAGS)
    yield* this.refresh(article)
    yield* this.events.publish(new ArticlePublished({ articleId: id, slug: article.slug, authorId: viewer.id }))
    return article
  }

  /**
   * Updates the given fields of the viewer's own article; a new title gives a new slug, returned in the article. With
   * `editor`, as `create`; without one the published cover stays and private draft changes are not published.
   */
  update(
    slug: string,
    input: UpdateArticle,
  ): Gen<Article, Unauthorized | ValidationError | Forbidden | NotFound, Viewer>
  update(
    slug: string,
    input: UpdateArticle,
    editor?: DraftRef,
  ): Gen<Article, Unauthorized | ValidationError | Forbidden | NotFound | DraftConflict, Viewer>
  *update(
    slug: string,
    fields: UpdateArticle,
    editor?: DraftRef,
  ): Gen<Article, Unauthorized | ValidationError | Forbidden | NotFound | DraftConflict, Viewer> {
    const viewer = yield* requireViewer
    const input = yield* validateUpdateArticle(fields)
    const at = yield* now
    // Only the given columns are written, so a concurrent update to another field is kept.
    const changes = { ...articleColumns(input), updatedAt: at }
    const sql = this.sql
    const [before, after] = yield* authorWrite(this, viewer, slug, 'update', (current) =>
      Effect.gen({ self: this }, function* () {
        const { id } = current!
        const before = yield* this.get(slug)
        const coverKey = yield* consumeDraft(this.drafts, this.covers, viewer.id, slug, current, editor)
        const cover = coverKey === current!.coverKey ? {} : yield* this.cover(this.covers.publish(coverKey))
        yield* this.articles.update({ id }, { ...changes, ...cover })
        if (input.tagList !== undefined) yield* this.saveTags(id, cleanTags(input.tagList))
        let next = slug
        if (changes.title !== undefined && changes.title !== current!.title) {
          const [renamed] = yield* withSlug(sql, changes.title, (s) => this.articles.update({ id }, { slug: s }))
          next = renamed
          yield* this.drafts.renameTarget(id, next)
        }
        return [before, yield* this.get(next)] as const
      }),
    ).pipe(Effect.catchTag('SqlError', Effect.die))
    yield* this.refresh(before, after)
    if (input.tagList !== undefined) yield* this.tagsChanged
    return after
  }

  /** Deletes the viewer's own article with its tags links, favorites and comments. */
  *delete(slug: string) {
    const viewer = yield* requireViewer
    const before = yield* authorWrite(this, viewer, slug, 'delete', (current) =>
      Effect.gen({ self: this }, function* () {
        const { id, coverKey } = current!
        const article = yield* this.get(slug)
        yield* this.covers.retireArticle(coverKey, id)
        yield* this.articles.delete({ id })
        return article
      }),
    ).pipe(Effect.catchTag('SqlError', Effect.die))
    yield* this.refresh(before)
    yield* this.tagsChanged
  }

  /** Favorites the article at `slug`; favoriting twice is a no-op. */
  *favorite(slug: string) {
    const viewer = yield* requireViewer
    const { id } = yield* this.at(slug)
    yield* this.favorites.create({ userId: viewer.id, articleId: id }, { onConflict: 'ignore' }).pipe(Effect.orDie)
    return yield* this.get(slug)
  }

  /** Unfavorites the article at `slug`; unfavoriting twice is a no-op. */
  *unfavorite(slug: string) {
    const viewer = yield* requireViewer
    const { id } = yield* this.at(slug)
    yield* this.favorites.delete({ userId: viewer.id, articleId: id }).pipe(Effect.orDie)
    return yield* this.get(slug)
  }
}
