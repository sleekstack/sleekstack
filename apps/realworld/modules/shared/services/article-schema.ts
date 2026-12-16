import { relations, sql } from 'drizzle-orm'
import * as pg from 'drizzle-orm/pg-core'
import * as sqlite from 'drizzle-orm/sqlite-core'

const nocase = sqlite.customType<{ data: string }>({ dataType: () => 'text COLLATE NOCASE' })
const citext = pg.customType<{ data: string }>({ dataType: () => 'citext' })

function sqliteTables() {
  const users = sqlite.sqliteTable('users', {
    id: sqlite.integer().primaryKey(),
    username: nocase().notNull().unique(),
    bio: sqlite.text(),
    image: sqlite.text(),
    email: nocase().notNull().unique(),
    password_hash: sqlite.text().notNull(),
    email_verified_at: sqlite.text(),
    session_epoch: sqlite.integer().notNull().default(0),
  })
  const articles = sqlite.sqliteTable(
    'articles',
    {
      id: sqlite.integer().primaryKey(),
      slug: sqlite.text().notNull().unique(),
      title: sqlite.text().notNull(),
      description: sqlite.text().notNull(),
      body: sqlite.text().notNull(),
      author_id: sqlite
        .integer()
        .notNull()
        .references(() => users.id, { onDelete: 'cascade' }),
      created_at: sqlite.text().notNull(),
      updated_at: sqlite.text().notNull(),
      views: sqlite.integer().notNull().default(0),
      cover_key: sqlite.text(),
      editor_id: sqlite.text(),
      cover_width: sqlite.integer(),
      cover_height: sqlite.integer(),
    },
    (a) => [
      // SQLite index expressions must not qualify column names with the table name.
      sqlite
        .index('articles_feed')
        .on(sql`${sql.identifier(a.created_at.name)} DESC`, sql`${sql.identifier(a.id.name)} DESC`),
      sqlite.index('articles_author').on(a.author_id),
      sqlite.uniqueIndex('article_cover').on(a.cover_key),
      sqlite.uniqueIndex('article_editor').on(a.editor_id),
    ],
  )
  const tags = sqlite.sqliteTable('tags', { id: sqlite.integer().primaryKey(), name: sqlite.text().notNull().unique() })
  const articleTags = sqlite.sqliteTable(
    'article_tags',
    {
      article_id: sqlite
        .integer()
        .notNull()
        .references(() => articles.id, { onDelete: 'cascade' }),
      tag_id: sqlite
        .integer()
        .notNull()
        .references(() => tags.id, { onDelete: 'cascade' }),
    },
    (t) => [sqlite.primaryKey({ columns: [t.article_id, t.tag_id] })],
  )
  const favorites = sqlite.sqliteTable(
    'favorites',
    {
      user_id: sqlite
        .integer()
        .notNull()
        .references(() => users.id, { onDelete: 'cascade' }),
      article_id: sqlite
        .integer()
        .notNull()
        .references(() => articles.id, { onDelete: 'cascade' }),
    },
    (t) => [sqlite.primaryKey({ columns: [t.user_id, t.article_id] })],
  )
  const follows = sqlite.sqliteTable(
    'follows',
    {
      follower_id: sqlite
        .integer()
        .notNull()
        .references(() => users.id, { onDelete: 'cascade' }),
      followed_id: sqlite
        .integer()
        .notNull()
        .references(() => users.id, { onDelete: 'cascade' }),
    },
    (t) => [
      sqlite.primaryKey({ columns: [t.follower_id, t.followed_id] }),
      sqlite.check('follows_check', sql`${t.follower_id} <> ${t.followed_id}`),
    ],
  )
  return { articles, users, tags, articleTags, favorites, follows }
}

function pgTables() {
  const users = pg.pgTable('users', {
    id: pg.integer().generatedByDefaultAsIdentity().primaryKey(),
    username: citext().notNull().unique(),
    bio: pg.text(),
    image: pg.text(),
    email: citext().notNull().unique(),
    password_hash: pg.text().notNull(),
    email_verified_at: pg.text(),
    session_epoch: pg.integer().notNull().default(0),
  })
  const articles = pg.pgTable(
    'articles',
    {
      id: pg.integer().generatedByDefaultAsIdentity().primaryKey(),
      slug: pg.text().notNull().unique(),
      title: pg.text().notNull(),
      description: pg.text().notNull(),
      body: pg.text().notNull(),
      author_id: pg
        .integer()
        .notNull()
        .references(() => users.id, { onDelete: 'cascade' }),
      created_at: pg.text().notNull(),
      updated_at: pg.text().notNull(),
      views: pg.integer().notNull().default(0),
      cover_key: pg.text(),
      editor_id: pg.text(),
      cover_width: pg.integer(),
      cover_height: pg.integer(),
    },
    (a) => [
      pg.index('articles_feed').on(a.created_at.desc().nullsFirst(), a.id.desc().nullsFirst()),
      pg.index('articles_author').on(a.author_id),
      pg.uniqueIndex('article_cover').on(a.cover_key),
      pg.uniqueIndex('article_editor').on(a.editor_id),
    ],
  )
  const tags = pg.pgTable('tags', {
    id: pg.integer().generatedByDefaultAsIdentity().primaryKey(),
    name: pg.text().notNull().unique(),
  })
  const articleTags = pg.pgTable(
    'article_tags',
    {
      article_id: pg
        .integer()
        .notNull()
        .references(() => articles.id, { onDelete: 'cascade' }),
      tag_id: pg
        .integer()
        .notNull()
        .references(() => tags.id, { onDelete: 'cascade' }),
    },
    (t) => [pg.primaryKey({ columns: [t.article_id, t.tag_id] })],
  )
  const favorites = pg.pgTable(
    'favorites',
    {
      user_id: pg
        .integer()
        .notNull()
        .references(() => users.id, { onDelete: 'cascade' }),
      article_id: pg
        .integer()
        .notNull()
        .references(() => articles.id, { onDelete: 'cascade' }),
    },
    (t) => [pg.primaryKey({ columns: [t.user_id, t.article_id] })],
  )
  const follows = pg.pgTable(
    'follows',
    {
      follower_id: pg
        .integer()
        .notNull()
        .references(() => users.id, { onDelete: 'cascade' }),
      followed_id: pg
        .integer()
        .notNull()
        .references(() => users.id, { onDelete: 'cascade' }),
    },
    (t) => [
      pg.primaryKey({ columns: [t.follower_id, t.followed_id] }),
      pg.check('follows_check', sql`${t.follower_id} <> ${t.followed_id}`),
    ],
  )
  return { articles, users, tags, articleTags, favorites, follows }
}

export const sqliteSchema = sqliteTables()
export const pgSchema = pgTables()

function articleRelations({ articles, users, tags, articleTags }: typeof sqliteSchema | typeof pgSchema) {
  return {
    articlesRelations: relations(articles, ({ one, many }) => ({
      author: one(users, { fields: [articles.author_id], references: [users.id] }),
      links: many(articleTags),
    })),
    linksRelations: relations(articleTags, ({ one }) => ({
      article: one(articles, { fields: [articleTags.article_id], references: [articles.id] }),
      tag: one(tags, { fields: [articleTags.tag_id], references: [tags.id] }),
    })),
  }
}
export const sqliteRelations = articleRelations(sqliteSchema)
export const pgRelations = articleRelations(pgSchema)
