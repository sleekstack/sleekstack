import { Db, database, type Migration, migrationsFrom } from '@sleekstack/db'

/** The SQL database: `@sleekstack/db`'s `Db`, a server-only service absent from every client layer. */
export { Db }

/**
 * The migrations, by id (the file name under `migrations/`, made with `sleekstack make:migration`): each runs once per
 * database file.
 */
export const migrations: Record<string, Migration> = migrationsFrom(
  import.meta.glob<Migration>('./migrations/*.ts', { eager: true, import: 'default' }),
)

/**
 * The database at `url`, with the migrations run: Postgres for a `postgres://` URL, else the SQLite file (`:memory:` in
 * tests), its directory created if missing. The connection closes with the Layer's scope.
 */
export const DbLive = (url: string) => database({ url, migrations })
