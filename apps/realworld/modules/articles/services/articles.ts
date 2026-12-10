import { Service } from '@sleekstack/start'
import type { Fragment, SqlError } from '@sleekstack/db'
import { Clock, Effect, Option } from 'effect'
import { Forbidden, NotFound, requireFields, ValidationError } from '../../../errors'
import type { Article, ArticleList, ArticleQuery, NewArticle, Page, UpdateArticle } from '..'
import { Viewer } from '../../identity'
import { Db } from '../../shared/services/db'
import { requireViewer } from '../../identity/services/identity'

interface Row {
  readonly id: number
  readonly slug: string
  readonly title: string
  readonly description: string
  readonly body: string
  readonly created_at: string
  readonly updated_at: string
  readonly tags: string
  readonly favorited: number
  readonly favorites_count: number
  readonly username: string
  readonly bio: string | null
  readonly image: string | null
  readonly following: number
}

/** The viewer's id for SQL, or null (which matches no favorite or follow) when anonymous. */
export const viewerId = Effect.map(Viewer, (viewer) => Option.getOrNull(Option.map(viewer, (v) => v.id)))

// Every article read: tags, the COUNT-derived favorites, and the `viewer`-relative flags.
const select = (sql: Db, viewer: number | null) => sql`
SELECT a.*, u.username, u.bio, u.image,
  (SELECT json_group_array(t.name) FROM article_tags at JOIN tags t ON t.id = at.tag_id
    WHERE at.article_id = a.id) AS tags,
  (SELECT COUNT(*) FROM favorites f WHERE f.article_id = a.id) AS favorites_count,
  EXISTS (SELECT 1 FROM favorites f WHERE f.article_id = a.id AND f.user_id = ${viewer}) AS favorited,
  EXISTS (SELECT 1 FROM follows w WHERE w.followed_id = a.author_id AND w.follower_id = ${viewer}) AS following
FROM articles a JOIN users u ON u.id = a.author_id`

const toArticle = (row: Row): Article => ({
  slug: row.slug,
  title: row.title,
  description: row.description,
  body: row.body,
  tagList: (JSON.parse(row.tags) as string[]).sort(),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  favorited: row.favorited === 1,
  favoritesCount: row.favorites_count,
  author: { username: row.username, bio: row.bio, image: row.image, following: row.following === 1 },
})

const param = (name: 'limit' | 'offset', value: string | number | undefined, fallback: number) =>
  Effect.gen(function* () {
    if (value === undefined || value === '') return fallback
    const n = typeof value === 'number' ? value : value.trim() === '' ? Number.NaN : Number(value)
    if (!Number.isFinite(n)) return yield* new ValidationError({ errors: { [name]: ['must be a number'] } })
    return Math.floor(n)
  })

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

const slugTaken = (error: SqlError) => /UNIQUE constraint failed: articles\.slug/.test(String(error.cause))

/**
 * Runs `write` with the first free slug for `title` (`x`, `x-2`, `x-3`, ...); the UNIQUE index decides "free", and a
 * reserved slug is never free.
 */
const withSlug = <A>(title: string, write: (slug: string) => Effect.Effect<A, SqlError>) => {
  const base = slugify(title)
  const attempt = (n: number): Effect.Effect<readonly [string, A], SqlError> => {
    const slug = n === 1 ? base : `${base}-${n}`
    return write(slug).pipe(
      Effect.map((a) => [slug, a] as const),
      Effect.catchIf(slugTaken, () => attempt(n + 1)),
    )
  }
  return attempt(RESERVED_SLUGS.has(base) ? 2 : 1)
}

/** Trimmed, deduped, sorted; blank tags dropped. */
const cleanTags = (tagList: ReadonlyArray<string>) => [...new Set(tagList.map((t) => t.trim()).filter(Boolean))].sort()

const setTags = (sql: Db, articleId: number, tagList: ReadonlyArray<string>) =>
  Effect.zipRight(
    sql`DELETE FROM article_tags WHERE article_id = ${articleId}`,
    Effect.forEach(
      cleanTags(tagList),
      (name) =>
        Effect.zipRight(
          sql`INSERT OR IGNORE INTO tags (name) VALUES (${name})`,
          sql`INSERT INTO article_tags (article_id, tag_id) SELECT ${articleId}, id FROM tags WHERE name = ${name}`,
        ),
      { discard: true },
    ),
  )

/** The current time from the Effect `Clock`, as the ISO string the columns hold. */
export const now = Effect.map(Clock.currentTimeMillis, (ms) => new Date(ms).toISOString())

/**
 * The articles of the Conduit database: what a Controller or an RPC File calls. It is built over `Db` once, so a method
 * needs only the viewer; `Articles.Default` is the Layer.
 */
export class Articles extends Service<Articles>()('realworld/server/Articles', { sql: Db }) {
  /** The article at `slug` as the viewer sees it, or `NotFound`. */
  *get(slug: string) {
    const [row] = yield* this.sql<Row>`${select(this.sql, yield* viewerId)} WHERE a.slug = ${slug}`.pipe(Effect.orDie)
    return row ? toArticle(row) : yield* new NotFound({ resource: 'article' })
  }

  /** The id and author of the article at `slug`, or `NotFound`. */
  *at(slug: string) {
    const [row] = yield* this.sql<{ id: number; author_id: number }>`
      SELECT id, author_id FROM articles WHERE slug = ${slug}`.pipe(Effect.orDie)
    return row ?? (yield* new NotFound({ resource: 'article' }))
  }

  /** The article at `slug`, if the viewer wrote it: `Forbidden` otherwise. */
  *owned(slug: string) {
    const viewer = yield* requireViewer
    const row = yield* this.at(slug)
    if (row.author_id !== viewer.id) return yield* new Forbidden({ errors: { article: ['is not yours'] } })
    return row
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
      SELECT COUNT(*) AS n FROM articles a JOIN users u ON u.id = a.author_id ${clause}`.pipe(Effect.orDie)
    return { articles: rows.map(toArticle), articlesCount: total!.n } satisfies ArticleList
  }

  /** Articles filtered by tag, author and favoriting user (combined), newest first. */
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

  /** Every tag in use, sorted. */
  *tags() {
    const rows = yield* this.sql<{ name: string }>`
      SELECT DISTINCT t.name FROM tags t JOIN article_tags at ON at.tag_id = t.id ORDER BY t.name`.pipe(Effect.orDie)
    return rows.map((r) => r.name)
  }

  /** Publishes an article by the signed-in viewer, under a slug made unique from its title. */
  *create(input: NewArticle) {
    const viewer = yield* requireViewer
    yield* requireFields({ title: input.title, description: input.description, body: input.body })
    const at = yield* now
    const sql = this.sql
    const slug = yield* Effect.gen(function* () {
      const [slug, [inserted]] = yield* withSlug(
        input.title,
        (slug) =>
          sql<{ id: number }>`INSERT INTO articles ${sql.insert({
            slug,
            title: input.title.trim(),
            description: input.description,
            body: input.body,
            author_id: viewer.id,
            created_at: at,
            updated_at: at,
          })} RETURNING id`,
      )
      yield* setTags(sql, inserted!.id, input.tagList ?? [])
      return slug
    }).pipe(sql.withTransaction, Effect.orDie)
    return yield* this.get(slug)
  }

  /** Updates the given fields of the viewer's own article; a new title gives a new slug, returned in the article. */
  *update(slug: string, input: UpdateArticle) {
    const { id } = yield* this.owned(slug)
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
    const next = yield* Effect.gen(function* () {
      // The title before this write, read in its transaction: a new title is what gives a new slug.
      const [current] = yield* sql<{ title: string }>`SELECT title FROM articles WHERE id = ${id}`
      yield* sql`UPDATE articles SET ${sql.update(changes)} WHERE id = ${id}`
      if (input.tagList !== undefined) yield* setTags(sql, id, input.tagList)
      if (changes.title === undefined || changes.title === current!.title) return slug
      const [next] = yield* withSlug(changes.title, (s) => sql`UPDATE articles SET slug = ${s} WHERE id = ${id}`)
      return next
    }).pipe(sql.withTransaction, Effect.orDie)
    return yield* this.get(next)
  }

  /** Deletes the viewer's own article with its tags links, favorites and comments. */
  *delete(slug: string) {
    const { id } = yield* this.owned(slug)
    yield* this.sql`DELETE FROM articles WHERE id = ${id}`.pipe(Effect.orDie)
  }

  /** Favorites the article at `slug`; favoriting twice is a no-op. */
  *favorite(slug: string) {
    const viewer = yield* requireViewer
    const { id } = yield* this.at(slug)
    yield* this.sql`INSERT OR IGNORE INTO favorites (user_id, article_id) VALUES (${viewer.id}, ${id})`.pipe(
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
