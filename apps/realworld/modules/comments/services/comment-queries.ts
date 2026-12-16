import { type Db, drizzleStatement, isPostgres, pgBuilder, sqliteBuilder } from '@sleekstack/db'
import { and, desc, eq, sql } from 'drizzle-orm'
import { type Effect, Struct } from 'effect'
import { pgSchema, sqliteSchema } from '../../shared/services/article-schema'
import { pgComments, sqliteComments } from '../../shared/services/comment-schema'

type CommentInsert = Omit<typeof sqliteComments.$inferInsert, 'id'>
const textFields = ['id', 'body', 'created_at', 'updated_at'] as const
const authorFields = ['username', 'bio', 'image'] as const
const targetFields = ['id', 'article_id', 'author_id'] as const
type CommentTarget = Pick<typeof sqliteComments.$inferSelect, (typeof targetFields)[number]>

export function selectComments(db: Db, viewer: number | null, articleId: number, commentId?: number) {
  const pg = isPostgres(db)
  const c = pg ? pgComments : sqliteComments
  const { users, follows } = pg ? pgSchema : sqliteSchema
  const following = sql<boolean | number>`exists(select 1 from ${follows}
    where ${eq(follows.followed_id, c.author_id)} and ${follows.follower_id} = ${viewer})`.as('following')
  const join = eq(users.id, c.author_id)
  const filter = and(eq(c.article_id, articleId), commentId === undefined ? undefined : eq(c.id, commentId))
  const order = [desc(c.created_at), desc(c.id)]
  const rows = pg
    ? pgBuilder
        .select({ ...Struct.pick(pgComments, textFields), ...Struct.pick(pgSchema.users, authorFields), following })
        .from(pgComments)
        .innerJoin(pgSchema.users, join)
        .where(filter)
        .orderBy(...order)
    : sqliteBuilder
        .select({
          ...Struct.pick(sqliteComments, textFields),
          ...Struct.pick(sqliteSchema.users, authorFields),
          following,
        })
        .from(sqliteComments)
        .innerJoin(sqliteSchema.users, join)
        .where(filter)
        .orderBy(...order)
  return drizzleStatement<Awaited<typeof rows>[number]>(db, rows)
}

export type CommentRow = Effect.Success<ReturnType<typeof selectComments>>[number]

export function insertComment(db: Db, values: CommentInsert) {
  return drizzleStatement<{ id: number }>(
    db,
    isPostgres(db)
      ? pgBuilder.insert(pgComments).values(values).returning({ id: pgComments.id })
      : sqliteBuilder.insert(sqliteComments).values(values).returning({ id: sqliteComments.id }),
  )
}

export function selectCommentOwner(db: Db, articleId: number, commentId: number) {
  const pg = isPostgres(db)
  const c = pg ? pgComments : sqliteComments
  const query = pg
    ? pgBuilder.select(Struct.pick(pgComments, targetFields)).from(pgComments)
    : sqliteBuilder.select(Struct.pick(sqliteComments, targetFields)).from(sqliteComments)
  return drizzleStatement<CommentTarget>(db, query.where(and(eq(c.article_id, articleId), eq(c.id, commentId))))
}

export function deleteCommentRow(db: Db, target: CommentTarget) {
  const pg = isPostgres(db)
  const c = pg ? pgComments : sqliteComments
  const query = pg ? pgBuilder.delete(pgComments) : sqliteBuilder.delete(sqliteComments)
  return drizzleStatement(
    db,
    query.where(and(eq(c.id, target.id), eq(c.article_id, target.article_id), eq(c.author_id, target.author_id))),
  )
}
