import { Cache, revalidatePath } from '@sleekstack/cache'
import { Events } from '@sleekstack/events'
import { Jobs } from '@sleekstack/jobs'
import { Service } from '@sleekstack/start'
import { Storage, type StorageService } from '@sleekstack/storage'
import sharp from 'sharp'
import type { Fragment, SqlError } from '@sleekstack/db'
import { Clock, Effect, Option, Schema } from 'effect'
import { NotFound, requireFields, ValidationError } from '../../../errors'
import {
  type Article,
  type ArticleList,
  type ArticleQuery,
  ArticlePublished,
  type NewArticle,
  type DraftRef,
  type Page,
  type UpdateArticle,
} from '..'
import { Viewer } from '../../identity'
import { Db } from '../../shared/services/db'
import { requireViewer } from '../../identity/services/identity'
import { lockAuthor, ownedArticle } from './policy'
import { cleanCovers, consumeDraft, coverUrl, retire } from './drafts'
import { PruneTags } from './prune-tags'

interface Row {
  readonly id: number
  readonly views: number
  readonly cover_key: string | null
  readonly cover_width: number | null
  readonly cover_height: number | null
  readonly slug: string
  readonly title: string
  readonly description: string
  readonly body: string
  readonly created_at: string
  readonly updated_at: string
  readonly tags: string
  readonly favorited: number | boolean
  readonly favorites_count: number
  readonly username: string
  readonly bio: string | null
  readonly image: string | null
  readonly following: number | boolean
}

/** The viewer's id for SQL, or null (which matches no favorite or follow) when anonymous. */
export const viewerId = Effect.map(Viewer, (viewer) => Option.getOrNull(Option.map(viewer, (v) => v.id)))

// The names in a subquery as one JSON array string: the one aggregate SQLite and Postgres spell differently.
const jsonArray = (sql: Db, column: Fragment) =>
  sql.onDialectOrElse({
    pg: () => sql`COALESCE(json_agg(${column}), '[]'::json)::text`,
    orElse: () => sql`json_group_array(${column})`,
  })

// Every article read: tags, the COUNT-derived favorites, and the `viewer`-relative flags (0/1 in SQLite, booleans in
// Postgres).
const select = (sql: Db, viewer: number | null) => sql`
SELECT a.*, u.username, u.bio, u.image,
  (SELECT ${jsonArray(sql, sql`t.name`)} FROM article_tags at JOIN tags t ON t.id = at.tag_id
    WHERE at.article_id = a.id) AS tags,
  (SELECT CAST(COUNT(*) AS INTEGER) FROM favorites f WHERE f.article_id = a.id) AS favorites_count,
  EXISTS (SELECT 1 FROM favorites f WHERE f.article_id = a.id AND f.user_id = ${viewer}) AS favorited,
  EXISTS (SELECT 1 FROM follows w WHERE w.followed_id = a.author_id AND w.follower_id = ${viewer}) AS following
FROM articles a JOIN users u ON u.id = a.author_id`

const measure = (storage: StorageService, key: string, prepare: boolean) =>
  Effect.gen(function* () {
    const file = yield* storage.get(key)
    if (Option.isNone(file)) return yield* Effect.fail('missing')
    return yield* Effect.tryPromise(async () => {
      const image = sharp(file.value.data, { limitInputPixels: 40_000_000 })
      const { width, height } = (await image.metadata()).autoOrient
      if (
        !Number.isSafeInteger(width) ||
        !Number.isSafeInteger(height) ||
        width <= 0 ||
        height <= 0 ||
        width * height > 40_000_000
      )
        throw new Error('Invalid dimensions')
      if (prepare) {
        // A browser that selects AVIF will not retry WebP after a failed download.
        const sample = image.rotate().resize({ width: 800, withoutEnlargement: true })
        await sample.clone().avif().toBuffer()
        await sample.webp({ quality: 75 }).toBuffer()
      }
      return { width, height }
    })
  }).pipe(Effect.mapError(() => new ValidationError({ errors: { cover: ['could not be processed'] } })))

const publication = (storage: StorageService, cover_key: string | null) =>
  Effect.gen(function* () {
    const size = cover_key ? yield* measure(storage, cover_key, true) : null
    return { cover_key, cover_width: size?.width ?? null, cover_height: size?.height ?? null }
  })

const toArticle = (row: Row, storage: StorageService) =>
  Effect.gen(function* () {
    const size = !row.cover_key
      ? null
      : row.cover_width && row.cover_height
        ? { width: row.cover_width, height: row.cover_height }
        : yield* measure(storage, row.cover_key, false).pipe(Effect.orElseSucceed(() => null))
    return {
      slug: row.slug,
      ...(row.cover_key && size && { coverUrl: coverUrl(row.cover_key), coverDimensions: size }),
      title: row.title,
      description: row.description,
      body: row.body,
      tagList: (JSON.parse(row.tags) as string[]).sort(),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      favorited: Boolean(row.favorited),
      favoritesCount: row.favorites_count,
      author: { username: row.username, bio: row.bio, image: row.image, following: Boolean(row.following) },
    } satisfies Article
  })

const param = (name: 'limit' | 'offset', value: string | number | undefined, fallback: number) =>
  Effect.gen(function* () {
    if (value === undefined || value === '') return fallback
    const n = typeof value === 'number' ? value : value.trim() === '' ? Number.NaN : Number(value)
    if (!Number.isFinite(n)) return yield* new ValidationError({ errors: { [name]: ['must be a number'] } })
    return Math.floor(n)
  })

/** A published-day filter: `YYYY-MM-DD` naming a real day (not `2026-02-30`), else it fails for its field. */
const day = (name: 'since' | 'until', value: string | undefined) => {
  if (value === undefined) return Effect.succeed(undefined)
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(value) : Number.NaN
  return !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(value)
    ? Effect.succeed(value)
    : new ValidationError({ errors: { [name]: ['must be a day, YYYY-MM-DD'] } })
}

/** `limit` (default 20, clamped to [1, 100]) and `offset` (default 0, clamped to [0, a SQLite integer]); non-numeric fails per field. */
const paging = (page: Page) =>
  Effect.all({ limit: param('limit', page.limit, 20), offset: param('offset', page.offset, 0) }).pipe(
    Effect.map(({ limit, offset }) => ({
      limit: Math.min(100, Math.max(1, limit)),
      offset: Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, offset)),
    })),
  )

const slugify = (title: string) =>
  title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'article'

// `/api/articles/feed` is the feed, so no article may take that slug.
const RESERVED_SLUGS = new Set(['feed'])

// SQLite's and Postgres's words for the slug's UNIQUE index refusing a row.
const slugTaken = (error: SqlError) =>
  /UNIQUE constraint failed: articles\.slug|articles_slug_key/.test(String(error.reason.cause))

/**
 * Runs `write` with the first free slug for `title` (`x`, `x-2`, `x-3`, ...); the UNIQUE index decides "free", and a
 * reserved slug is never free. Each attempt is a savepoint, so a refused one leaves a Postgres transaction usable.
 */
const withSlug = <A>(sql: Db, title: string, write: (slug: string) => Effect.Effect<A, SqlError>) => {
  const base = slugify(title)
  const attempt = (n: number): Effect.Effect<readonly [string, A], SqlError> => {
    const slug = n === 1 ? base : `${base}-${n}`
    return sql.withTransaction(write(slug)).pipe(
      Effect.map((a) => [slug, a] as const),
      Effect.catchIf(slugTaken, () => attempt(n + 1)),
    )
  }
  return attempt(RESERVED_SLUGS.has(base) ? 2 : 1)
}

/** Trimmed, deduped, sorted; blank tags dropped. */
const cleanTags = (tagList: ReadonlyArray<string>) => [...new Set(tagList.map((t) => t.trim()).filter(Boolean))].sort()

const setTags = (sql: Db, articleId: number, tagList: ReadonlyArray<string>) =>
  Effect.andThen(
    sql`DELETE FROM article_tags WHERE article_id = ${articleId}`,
    Effect.forEach(
      cleanTags(tagList),
      (name) =>
        Effect.andThen(
          sql`INSERT INTO tags (name) VALUES (${name}) ON CONFLICT DO NOTHING`,
          sql`INSERT INTO article_tags (article_id, tag_id) SELECT ${articleId}, id FROM tags WHERE name = ${name}`,
        ),
      { discard: true },
    ),
  )

/** The current time from the Effect `Clock`, as the ISO string the columns hold. */
/** The cache tag of what depends on the tags in use. */
const TAGS = 'tags'

/** The UTC day after `day` (`2026-01-31` gives `2026-02-01`). */
const nextDay = (day: string) => new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10)

export const now = Effect.map(Clock.currentTimeMillis, (ms) => new Date(ms).toISOString())

/**
 * The articles of the Conduit database: what a Controller or an RPC File calls. It is built over `Db` once, so a method
 * needs only the viewer; `Articles.Default` is the Layer.
 */
export class Articles extends Service<Articles>()('realworld/server/Articles', {
  sql: Db,
  cache: Cache,
  events: Events,
  jobs: Jobs,
  storage: Storage,
}) {
  private *published(slug: string) {
    const [row] = yield* this.sql<Row>`${select(this.sql, yield* viewerId)} WHERE a.slug = ${slug}`.pipe(Effect.orDie)
    return row ?? (yield* new NotFound({ resource: 'article' }))
  }

  /** The article at `slug` as the viewer sees it, or `NotFound`. */
  *get(slug: string) {
    return yield* toArticle(yield* this.published(slug), this.storage)
  }

  /** Read the content and its target together: a title edit can transfer the slug to another article. */
  readArticle(slug: string) {
    return Effect.gen({ self: this }, function* () {
      const row = yield* this.published(slug)
      return { article: yield* toArticle(row, this.storage), id: row.id, views: row.views }
    })
  }

  recordView(id: number) {
    return this.sql`UPDATE articles SET views = views + 1 WHERE id = ${id}`.pipe(Effect.orDie, Effect.asVoid)
  }

  /** The id and author of the article at `slug`, or `NotFound`. */
  *at(slug: string) {
    const [row] = yield* this.sql<{ id: number; author_id: number }>`
      SELECT id, author_id FROM articles WHERE slug = ${slug}`.pipe(Effect.orDie)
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
      cleanCovers(this.sql, this.storage),
    )
  }

  /** The page of articles matching every `where` clause, newest first, with the total match. */
  *page(where: ReadonlyArray<Fragment>, query: Page) {
    const { limit, offset } = yield* paging(query)
    const sql = this.sql
    const clause = where.length ? sql`WHERE ${sql.and(where)}` : sql``
    const rows = yield* sql<Row>`
      ${select(sql, yield* viewerId)} ${clause}
      ORDER BY a.created_at DESC, a.id DESC LIMIT ${limit} OFFSET ${offset}`.pipe(Effect.orDie)
    const [total] = yield* sql<{ n: number }>`
      SELECT CAST(COUNT(*) AS INTEGER) AS n FROM articles a JOIN users u ON u.id = a.author_id ${clause}`.pipe(
      Effect.orDie,
    )
    return {
      articles: yield* Effect.forEach(rows, (row) => toArticle(row, this.storage)),
      articlesCount: total!.n,
    } satisfies ArticleList
  }

  /** Articles filtered by tag, author, favoriting user and published days (combined), newest first. */
  *list(query: ArticleQuery) {
    const sql = this.sql
    const where: Fragment[] = []
    if (query.tag !== undefined)
      where.push(sql`EXISTS (SELECT 1 FROM article_tags at JOIN tags t ON t.id = at.tag_id
        WHERE at.article_id = a.id AND t.name = ${query.tag})`)
    if (query.author !== undefined) where.push(sql`u.username = ${query.author}`)
    if (query.favorited !== undefined)
      where.push(sql`EXISTS (SELECT 1 FROM favorites f JOIN users fu ON fu.id = f.user_id
        WHERE f.article_id = a.id AND fu.username = ${query.favorited})`)
    // `created_at` is an ISO 8601 instant: a day compares below every instant of that day.
    const [since, until] = yield* Effect.all([day('since', query.since), day('until', query.until)])
    if (since !== undefined) where.push(sql`a.created_at >= ${since}`)
    if (until !== undefined) where.push(sql`a.created_at < ${nextDay(until)}`)
    return yield* this.page(where, query)
  }

  /** Articles by the authors the signed-in viewer follows, newest first. */
  *feed(query: Page) {
    const viewer = yield* requireViewer
    return yield* this.page(
      [this.sql`a.author_id IN (SELECT followed_id FROM follows WHERE follower_id = ${viewer.id})`],
      query,
    )
  }

  /** Every tag in use, sorted: cached until an article is written. */
  *tags() {
    const rows = this.sql<{ name: string }>`
      SELECT DISTINCT t.name FROM tags t JOIN article_tags at ON at.tag_id = t.id ORDER BY t.name`.pipe(Effect.orDie)
    return yield* Effect.map(rows, (rows) => rows.map((r) => r.name)).pipe(
      this.cache.cached({ key: 'tags', ttl: '1 hour', schema: Schema.Array(Schema.String), tags: [TAGS] }),
    )
  }

  /** After a write that may leave a tag unused: the cached list dropped, and a prune queued. */
  get tagsChanged() {
    return Effect.andThen(this.cache.invalidate(TAGS), this.jobs.dispatch(new PruneTags(), { unique: true }))
  }

  /** Publishes an article by the signed-in viewer, under a slug made unique from its title. */
  *create(input: NewArticle) {
    return yield* Effect.gen({ self: this }, function* () {
      return yield* this.publishNew(input)
    }).pipe(Effect.catchTag('DraftConflict', Effect.die))
  }

  *publishNew(input: NewArticle, editor?: DraftRef) {
    const viewer = yield* requireViewer
    yield* requireFields({ title: input.title, description: input.description, body: input.body })
    const at = yield* now
    const sql = this.sql
    const [article, id] = yield* Effect.gen({ self: this }, function* () {
      yield* lockAuthor(sql, viewer.id)
      const cover_key = yield* consumeDraft(sql, viewer.id, '', null, editor)
      const cover = yield* publication(this.storage, cover_key)
      const editor_id = crypto.randomUUID()
      const [slug, [inserted]] = yield* withSlug(
        sql,
        input.title,
        (slug) =>
          sql<{ id: number }>`INSERT INTO articles ${sql.insert({
            slug,
            editor_id,
            ...cover,
            title: input.title.trim(),
            description: input.description,
            body: input.body,
            author_id: viewer.id,
            created_at: at,
            updated_at: at,
          })} RETURNING id`,
      )
      yield* setTags(sql, inserted!.id, input.tagList ?? [])
      return [yield* this.get(slug), inserted!.id] as const
    }).pipe(sql.withTransaction, Effect.catchTag('SqlError', Effect.die))
    yield* this.cache.invalidate(TAGS)
    yield* this.refresh(article)
    yield* this.events.publish(new ArticlePublished({ articleId: id, slug: article.slug, authorId: viewer.id }))
    return article
  }

  /** Updates the given fields of the viewer's own article; a new title gives a new slug, returned in the article. */
  *update(slug: string, input: UpdateArticle) {
    return yield* Effect.gen({ self: this }, function* () {
      return yield* this.publishEdit(slug, input)
    }).pipe(Effect.catchTag('DraftConflict', Effect.die))
  }

  *publishEdit(slug: string, input: UpdateArticle, editor?: DraftRef) {
    const viewer = yield* requireViewer
    yield* requireFields({
      ...(input.title !== undefined && { title: input.title }),
      ...(input.description !== undefined && { description: input.description }),
      ...(input.body !== undefined && { body: input.body }),
    })
    const at = yield* now
    // Only the given columns are written, so a concurrent update to another field is kept.
    const changes: Record<string, string> = {
      ...(input.title !== undefined && { title: input.title.trim() }),
      ...(input.description !== undefined && { description: input.description }),
      ...(input.body !== undefined && { body: input.body }),
      updated_at: at,
    }
    const sql = this.sql
    const [before, after] = yield* Effect.gen({ self: this }, function* () {
      yield* lockAuthor(sql, viewer.id)
      const current = yield* ownedArticle(sql, viewer, slug, 'update')
      const { id } = current
      const before = yield* this.get(slug)
      const cover_key = yield* consumeDraft(sql, viewer.id, slug, current, editor)
      const cover = cover_key === current.cover_key ? {} : yield* publication(this.storage, cover_key)
      yield* sql`UPDATE articles SET ${sql.update({ ...changes, ...cover })} WHERE id = ${id}`
      if (input.tagList !== undefined) yield* setTags(sql, id, input.tagList)
      let next = slug
      if (changes.title !== undefined && changes.title !== current.title) {
        const [renamed] = yield* withSlug(
          sql,
          changes.title,
          (s) => sql`UPDATE articles SET slug = ${s} WHERE id = ${id}`,
        )
        next = renamed
        yield* sql`UPDATE drafts SET target = ${next} WHERE article_id = ${id}`
      }
      return [before, yield* this.get(next)] as const
    }).pipe(sql.withTransaction, Effect.catchTag('SqlError', Effect.die))
    yield* this.refresh(before, after)
    if (input.tagList !== undefined) yield* this.tagsChanged
    return after
  }

  /** Deletes the viewer's own article with its tags links, favorites and comments. */
  *delete(slug: string) {
    const viewer = yield* requireViewer
    const sql = this.sql
    const before = yield* Effect.gen({ self: this }, function* () {
      yield* lockAuthor(sql, viewer.id)
      const { id, cover_key } = yield* ownedArticle(sql, viewer, slug, 'delete')
      const article = yield* this.get(slug)
      yield* retire(sql, cover_key)
      yield* sql`INSERT INTO retired_covers (cover_key) SELECT cover_key FROM drafts
        WHERE article_id = ${id} AND cover_key IS NOT NULL ON CONFLICT DO NOTHING`
      yield* sql`DELETE FROM articles WHERE id = ${id}`
      return article
    }).pipe(sql.withTransaction, Effect.catchTag('SqlError', Effect.die))
    yield* this.refresh(before)
    yield* this.tagsChanged
  }

  /** Favorites the article at `slug`; favoriting twice is a no-op. */
  *favorite(slug: string) {
    const viewer = yield* requireViewer
    const { id } = yield* this.at(slug)
    yield* this
      .sql`INSERT INTO favorites (user_id, article_id) VALUES (${viewer.id}, ${id}) ON CONFLICT DO NOTHING`.pipe(
      Effect.orDie,
    )
    return yield* this.get(slug)
  }

  /** Unfavorites the article at `slug`; unfavoriting twice is a no-op. */
  *unfavorite(slug: string) {
    const viewer = yield* requireViewer
    const { id } = yield* this.at(slug)
    yield* this.sql`DELETE FROM favorites WHERE user_id = ${viewer.id} AND article_id = ${id}`.pipe(Effect.orDie)
    return yield* this.get(slug)
  }
}
