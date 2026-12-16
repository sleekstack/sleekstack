import { type Db, drizzleStatement, isPostgres, pgBuilder, sqliteBuilder } from '@sleekstack/db'
import { and, eq, getTableColumns } from 'drizzle-orm'
import { Struct } from 'effect'
import { pgSchema, sqliteSchema } from '../../shared/services/article-schema'

const { users: pgUsers, follows: pgFollows } = pgSchema
const { users: sqliteUsers, follows: sqliteFollows } = sqliteSchema
const userColumns = ['id', 'email', 'username', 'password_hash', 'session_epoch', 'bio', 'image'] as const
const pgUserColumns = Struct.pick(getTableColumns(pgUsers), userColumns)
const sqliteUserColumns = Struct.pick(getTableColumns(sqliteUsers), userColumns)

export type UserRow = Pick<typeof sqliteUsers.$inferSelect, (typeof userColumns)[number]>
export type UserField = 'email' | 'username'
type UserInsert = Pick<typeof sqliteUsers.$inferInsert, UserField | 'password_hash'>
export type UserChanges = Partial<Pick<UserRow, UserField | 'password_hash' | 'session_epoch' | 'bio' | 'image'>>

export function selectUserById(db: Db, id: number, lock?: 'update') {
  if (isPostgres(db)) {
    const query = pgBuilder.select(pgUserColumns).from(pgUsers).where(eq(pgUsers.id, id))
    return drizzleStatement<UserRow>(db, lock ? query.for(lock) : query)
  }
  return drizzleStatement<UserRow>(
    db,
    sqliteBuilder.select(sqliteUserColumns).from(sqliteUsers).where(eq(sqliteUsers.id, id)),
  )
}

export function selectUserByField(db: Db, field: UserField, value: string) {
  return drizzleStatement<UserRow>(
    db,
    isPostgres(db)
      ? pgBuilder.select(pgUserColumns).from(pgUsers).where(eq(pgUsers[field], value))
      : sqliteBuilder.select(sqliteUserColumns).from(sqliteUsers).where(eq(sqliteUsers[field], value)),
  )
}

export function selectPicture(db: Db, username: string) {
  return drizzleStatement<Pick<UserRow, 'image'>>(
    db,
    isPostgres(db)
      ? pgBuilder.select({ image: pgUsers.image }).from(pgUsers).where(eq(pgUsers.username, username))
      : sqliteBuilder.select({ image: sqliteUsers.image }).from(sqliteUsers).where(eq(sqliteUsers.username, username)),
  )
}

export function insertUser(db: Db, values: UserInsert) {
  return drizzleStatement<Pick<UserRow, 'id'>>(
    db,
    isPostgres(db)
      ? pgBuilder.insert(pgUsers).values(values).returning({ id: pgUsers.id })
      : sqliteBuilder.insert(sqliteUsers).values(values).returning({ id: sqliteUsers.id }),
  )
}

export function updateUserRow(db: Db, id: number, values: UserChanges) {
  return drizzleStatement(
    db,
    isPostgres(db)
      ? pgBuilder.update(pgUsers).set(values).where(eq(pgUsers.id, id))
      : sqliteBuilder.update(sqliteUsers).set(values).where(eq(sqliteUsers.id, id)),
  )
}

type Follow = Pick<typeof sqliteFollows.$inferInsert, 'follower_id' | 'followed_id'>

const followFilter = (table: typeof pgFollows | typeof sqliteFollows, values: Follow) =>
  and(eq(table.follower_id, values.follower_id), eq(table.followed_id, values.followed_id))

export function selectFollow(db: Db, values: Follow) {
  const pg = isPostgres(db)
  const filter = followFilter(pg ? pgFollows : sqliteFollows, values)
  const query = pg
    ? pgBuilder.select({ follower_id: pgFollows.follower_id }).from(pgFollows)
    : sqliteBuilder.select({ follower_id: sqliteFollows.follower_id }).from(sqliteFollows)
  return drizzleStatement<Pick<Follow, 'follower_id'>>(db, query.where(filter))
}

export function insertFollow(db: Db, values: Follow) {
  return drizzleStatement<Pick<Follow, 'follower_id'>>(
    db,
    isPostgres(db)
      ? pgBuilder
          .insert(pgFollows)
          .values(values)
          .onConflictDoNothing()
          .returning({ follower_id: pgFollows.follower_id })
      : sqliteBuilder
          .insert(sqliteFollows)
          .values(values)
          .onConflictDoNothing()
          .returning({ follower_id: sqliteFollows.follower_id }),
  )
}

export function deleteFollow(db: Db, values: Follow) {
  return drizzleStatement(
    db,
    isPostgres(db)
      ? pgBuilder.delete(pgFollows).where(followFilter(pgFollows, values))
      : sqliteBuilder.delete(sqliteFollows).where(followFilter(sqliteFollows, values)),
  )
}
