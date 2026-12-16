# @sleekstack/db

The app's SQL database, on [`@effect/sql`](https://github.com/Effect-TS/effect/tree/main/packages/sql). A guide is at [`/docs/database`](../../apps/docs/content/docs/database.mdx); `apps/realworld/modules/shared/services/db.ts` is the example.

| Export                          | What it does                                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `Db`                            | The database's service Tag: `@effect/sql`'s `SqlClient`. Write SQL as tagged templates                  |
| `sqlite({ filename, migrations })` | The Layer of `Db` over Node's built-in `node:sqlite`: foreign keys on, `migrations` run in id order   |
| `makeSqlite(filename)`          | The client alone, in a scope                                                                            |
| `Migration`                     | A migration: an Effect over `Db`, keyed `<id>_<name>`                                                   |
| `postgres({ url, migrations })`  | The same `Db` over a Postgres pool (`@effect/sql-pg`)                                                   |
| `database({ url, migrations })`  | Postgres for a `postgres://` URL, else SQLite                                                           |
| `isPostgres(sql)`, `idColumn(sql)` | The dialect, and an auto-numbered key's column definition in it                                      |
| `factory({ schema, defaults, create })` | Records for tests and seeds: `make`, `create`, `createMany`, numbered defaults with overrides     |
| `migrationsFrom(modules)`       | Migrations from `import.meta.glob` of one file each, keyed by file name                                 |
| `dropAllTables`                 | Drops every table, the migrations table included: `sleekstack db:fresh`                                 |
| `seed(seeders)`, `Seeder`       | Runs the seeders not yet run on this database, in id order, each in a transaction (`sleek_seeds`)       |
| `sqliteBuilder`, `pgBuilder` | Build Drizzle statements for the matching Dialect without opening a connection |
| `drizzleStatement<Row>(db, statement)` | Compile the statement and run its SQL with bound parameters through the current `Db` |
| `SqlError`, `Fragment`          | A failed query, and a piece of SQL to put inside another                                                |

`sqlite` needs Node 22.16 or later (`node:sqlite` with `StatementSync.columns()`). One query runs at a time on its one connection; a transaction holds it until it ends.

## Drizzle statements

Use `isPostgres(db)` to choose the matching builder and table definitions. Do not await the builder's query or call its execution methods. Pass it to `drizzleStatement` instead. This calls `toSQL()` and uses `db.unsafe(sql, params)` in the current transaction. `Row` describes the driver's result. Keys are SQL column names, not Drizzle projection keys. Alias computed columns explicitly. Drizzle result decoders do not run.

Conduit's [article queries](../../apps/realworld/modules/articles/services/article-queries.ts) share filters between paged rows and the total count. The [article service](../../apps/realworld/modules/articles/services/articles.ts) combines Drizzle writes and tagged SQL for tag links in one transaction.

Drizzle Kit is a [development tool for Migration review](../../apps/docs/content/docs/database.mdx#review-an-article-migration-with-drizzle-kit) in Conduit. It does not apply changes. Only approved files in the app's Migrations folder run through `Db`.
