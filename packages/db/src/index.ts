/**
 * @sleekstack/db: the app's SQL database, on `@effect/sql`. `sqlite(options)` is the Layer of `Db` over Node's built-in
 * `node:sqlite`, with migrations; `postgres(options)` is the same over Postgres, and `database` picks one by URL. A
 * service declares `Db`, and a Repository of `@sleekstack/model/server` runs typed Kysely queries through it. `factory`
 * builds records for tests and seeds; `seed` runs seeders once per database.
 */
export {
  Db,
  dropAllTables,
  type Fragment,
  makeSqlite,
  type Migration,
  migrationsFrom,
  type SqlError,
  type SqliteOptions,
  sqlite,
} from './sqlite.js'
export { downsFrom, migrationStatus, rollback } from './migrations.js'
export { type DatabaseOptions, database, idColumn, isPostgres, type PostgresOptions, postgres } from './postgres.js'
export { type Factory, type FactoryOptions, factory, type Seeder, seed } from './factory.js'
export { slugify, transaction, unique, UniqueViolation, uniqueSlug, uniqueViolation } from './unique.js'
