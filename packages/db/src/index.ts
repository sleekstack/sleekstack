/**
 * @sleekstack/db: the app's SQL database, on `@effect/sql`. `sqlite(options)` is the Layer of `Db` over Node's built-in
 * `node:sqlite`, with migrations; a service declares `Db` and writes SQL as tagged templates.
 */
export { Db, type Fragment, makeSqlite, type Migration, type SqlError, type SqliteOptions, sqlite } from './sqlite.js'
