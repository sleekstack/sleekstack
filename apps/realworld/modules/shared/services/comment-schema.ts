import * as pg from 'drizzle-orm/pg-core'
import * as sqlite from 'drizzle-orm/sqlite-core'
import { pgSchema, sqliteSchema } from './article-schema'

export const sqliteComments = sqlite.sqliteTable('comments', {
  id: sqlite.integer().primaryKey(),
  article_id: sqlite
    .integer()
    .notNull()
    .references(() => sqliteSchema.articles.id, { onDelete: 'cascade' }),
  author_id: sqlite
    .integer()
    .notNull()
    .references(() => sqliteSchema.users.id, { onDelete: 'cascade' }),
  body: sqlite.text().notNull(),
  created_at: sqlite.text().notNull(),
  updated_at: sqlite.text().notNull(),
})

export const pgComments = pg.pgTable('comments', {
  id: pg.integer().generatedByDefaultAsIdentity().primaryKey(),
  article_id: pg
    .integer()
    .notNull()
    .references(() => pgSchema.articles.id, { onDelete: 'cascade' }),
  author_id: pg
    .integer()
    .notNull()
    .references(() => pgSchema.users.id, { onDelete: 'cascade' }),
  body: pg.text().notNull(),
  created_at: pg.text().notNull(),
  updated_at: pg.text().notNull(),
})
