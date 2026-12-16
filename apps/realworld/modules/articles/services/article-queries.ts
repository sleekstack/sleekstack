import { type Db, drizzleStatement, isPostgres, pgBuilder, sqliteBuilder } from '@sleekstack/db'
import { and, asc, desc, eq, getTableColumns, gte, lt, sql } from 'drizzle-orm'
import { type Effect, Struct } from 'effect'
import { pgSchema, sqliteSchema } from '../../shared/services/article-schema'
import type { ArticleQuery } from '..'

type ArticleInsert = typeof sqliteSchema.articles.$inferInsert
type Selection = Pick<ArticleQuery, 'author' | 'tag' | 'favorited' | 'since'> & {
  before?: string
  follower?: number
  slug?: string
  order?: 'asc' | 'desc'
  limit: number
  offset: number
}

export function selectArticles(db: Db, viewer: number | null, query: Selection) {
  const pg = isPostgres(db)
  const { articles: a, users: u, articleTags: links, tags, favorites: f, follows: w } = pg ? pgSchema : sqliteSchema
  const fromTags = sql`from ${links} join ${tags} on ${eq(tags.id, links.tag_id)} where ${eq(links.article_id, a.id)}`
  const fromFavorites = sql`from ${f} where ${eq(f.article_id, a.id)}`
  const names = pg ? sql`coalesce(json_agg(${tags.name}),'[]')::text` : sql`json_group_array(${tags.name})`
  // Db returns driver rows directly, so computed fields need explicit SQL aliases.
  const computed = {
    tags: sql<string>`(select ${names} ${fromTags})`.as('tags'),
    favorites_count: sql<number>`(select cast(count(*) as integer) ${fromFavorites})`.as('favorites_count'),
    favorited: sql<boolean | number>`exists(select 1 ${fromFavorites} and ${f.user_id}=${viewer})`.as('favorited'),
    following: sql<
      boolean | number
    >`exists(select 1 from ${w} where ${eq(w.followed_id, a.author_id)} and ${w.follower_id}=${viewer})`.as(
      'following',
    ),
  }
  const join = eq(a.author_id, u.id)
  const filter = and(
    query.slug === undefined ? undefined : eq(a.slug, query.slug),
    query.author === undefined ? undefined : eq(u.username, query.author),
    query.since === undefined ? undefined : gte(a.created_at, query.since),
    query.before === undefined ? undefined : lt(a.created_at, query.before),
    query.tag === undefined ? undefined : sql`exists(select 1 ${fromTags} and ${eq(tags.name, query.tag)})`,
    query.favorited === undefined
      ? undefined
      : sql`exists(select 1 ${fromFavorites} and ${f.user_id} in (select ${u.id} from ${u} where ${eq(u.username, query.favorited)}))`,
    query.follower === undefined
      ? undefined
      : sql`${a.author_id} in (select ${w.followed_id} from ${w} where ${eq(w.follower_id, query.follower)})`,
  )
  const sort = query.order === 'asc' ? asc : desc
  const count = { n: sql<number>`cast(count(*) as integer)`.as('n') }
  const rows = pg
    ? pgBuilder
        .select({
          ...getTableColumns(pgSchema.articles),
          username: pgSchema.users.username,
          bio: pgSchema.users.bio,
          image: pgSchema.users.image,
          ...computed,
        })
        .from(pgSchema.articles)
        .innerJoin(pgSchema.users, join)
        .where(filter)
        .orderBy(sort(a.created_at), sort(a.id))
    : sqliteBuilder
        .select({
          ...getTableColumns(sqliteSchema.articles),
          username: sqliteSchema.users.username,
          bio: sqliteSchema.users.bio,
          image: sqliteSchema.users.image,
          ...computed,
        })
        .from(sqliteSchema.articles)
        .innerJoin(sqliteSchema.users, join)
        .where(filter)
        .orderBy(sort(a.created_at), sort(a.id))
  const total = pg
    ? pgBuilder.select(count).from(pgSchema.articles).innerJoin(pgSchema.users, join)
    : sqliteBuilder.select(count).from(sqliteSchema.articles).innerJoin(sqliteSchema.users, join)
  return {
    rows: drizzleStatement<Awaited<typeof rows>[number]>(db, rows.limit(query.limit).offset(query.offset)),
    total: drizzleStatement<{ n: number }>(db, total.where(filter)),
  }
}

export type ArticleRow = Effect.Success<ReturnType<typeof selectArticles>['rows']>[number]

export function selectArticleTarget(db: Db, slug: string) {
  const pg = isPostgres(db)
  const fields = ['id', 'author_id'] as const
  const query = pg
    ? pgBuilder.select(Struct.pick(pgSchema.articles, fields)).from(pgSchema.articles)
    : sqliteBuilder.select(Struct.pick(sqliteSchema.articles, fields)).from(sqliteSchema.articles)
  const articles = pg ? pgSchema.articles : sqliteSchema.articles
  return drizzleStatement<Awaited<typeof query>[number]>(db, query.where(eq(articles.slug, slug)))
}

export function selectTags(db: Db) {
  const pg = isPostgres(db)
  const { tags, articleTags } = pg ? pgSchema : sqliteSchema
  const join = eq(articleTags.tag_id, tags.id)
  const query = pg
    ? pgBuilder
        .selectDistinct({ name: pgSchema.tags.name })
        .from(pgSchema.tags)
        .innerJoin(pgSchema.articleTags, join)
        .orderBy(pgSchema.tags.name)
    : sqliteBuilder
        .selectDistinct({ name: sqliteSchema.tags.name })
        .from(sqliteSchema.tags)
        .innerJoin(sqliteSchema.articleTags, join)
        .orderBy(sqliteSchema.tags.name)
  return drizzleStatement<Awaited<typeof query>[number]>(db, query)
}

type Favorite = typeof sqliteSchema.favorites.$inferInsert

export function insertFavorite(db: Db, values: Favorite) {
  return drizzleStatement(
    db,
    isPostgres(db)
      ? pgBuilder.insert(pgSchema.favorites).values(values).onConflictDoNothing()
      : sqliteBuilder.insert(sqliteSchema.favorites).values(values).onConflictDoNothing(),
  )
}

export function deleteFavorite(db: Db, values: Favorite) {
  const pg = isPostgres(db)
  const f = pg ? pgSchema.favorites : sqliteSchema.favorites
  const query = pg ? pgBuilder.delete(pgSchema.favorites) : sqliteBuilder.delete(sqliteSchema.favorites)
  return drizzleStatement(db, query.where(and(eq(f.user_id, values.user_id), eq(f.article_id, values.article_id))))
}

export function insertArticle(db: Db, values: ArticleInsert) {
  return drizzleStatement<{ id: number }>(
    db,
    isPostgres(db)
      ? pgBuilder.insert(pgSchema.articles).values(values).returning({ id: pgSchema.articles.id })
      : sqliteBuilder.insert(sqliteSchema.articles).values(values).returning({ id: sqliteSchema.articles.id }),
  )
}

export function updateArticle(db: Db, id: number, values: Partial<ArticleInsert>) {
  return drizzleStatement(
    db,
    isPostgres(db)
      ? pgBuilder.update(pgSchema.articles).set(values).where(eq(pgSchema.articles.id, id))
      : sqliteBuilder.update(sqliteSchema.articles).set(values).where(eq(sqliteSchema.articles.id, id)),
  )
}

export function deleteArticle(db: Db, id: number) {
  return drizzleStatement(
    db,
    isPostgres(db)
      ? pgBuilder.delete(pgSchema.articles).where(eq(pgSchema.articles.id, id))
      : sqliteBuilder.delete(sqliteSchema.articles).where(eq(sqliteSchema.articles.id, id)),
  )
}
