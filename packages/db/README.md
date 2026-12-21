# @sleekstack/db

The app's SQL database, on [`@effect/sql`](https://github.com/Effect-TS/effect/tree/main/packages/sql). A guide is at [`/docs/database`](../../apps/docs/content/docs/database.mdx); `apps/realworld/modules/shared/services/db.ts` is the example.

| Export                                                        | What it does                                                                                        |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `Db`                                                          | The database's service Tag: `@effect/sql`'s `SqlClient`. Write SQL as tagged templates              |
| `sqlite({ filename, migrations })`                            | The Layer of `Db` over Node's built-in `node:sqlite`: foreign keys on, `migrations` run in id order |
| `makeSqlite(filename)`                                        | The client alone, in a scope                                                                        |
| `Migration`                                                   | A migration: an Effect over `Db`, or a `function*` that yields them, keyed `<id>_<name>`            |
| `postgres({ url, migrations })`                               | The same `Db` over a Postgres pool (`@effect/sql-pg`)                                               |
| `database({ url, migrations })`                               | Postgres for a `postgres://` URL, else SQLite                                                       |
| `isPostgres(sql)`, `idColumn(sql)`                            | The dialect, and an auto-numbered key's column definition in it                                     |
| `factory({ schema, defaults, create })`                       | Records for tests and seeds: `make`, `create`, `createMany`, numbered defaults with overrides       |
| `migrationsFrom(modules)`                                     | Migrations from `import.meta.glob` of one file each, keyed by file name                             |
| `transaction(db)(effect)`                                     | Commits when `effect` succeeds, rolls back when it fails; an unhandled `SqlError` is a defect       |
| `unique(effect)`, `UniqueViolation`                           | A write a unique index refuses fails with its `table` and `column`, on both Dialects                |
| `slugify(title)`, `uniqueSlug(db, slug, write, { reserved })` | A title's slug, and `write` retried with `-2`, `-3` until the slug is free                          |
| `dropAllTables`                                               | Drops every table, the migrations table included: `sleekstack db:fresh`                             |
| `seed(seeders)`, `Seeder`                                     | Runs the seeders not yet run on this database, in id order, each in a transaction (`sleek_seeds`)   |
| `SqlError`, `Fragment`                                        | A failed query, and a piece of SQL to put inside another                                            |

`sqlite` needs Node 22.16 or later (`node:sqlite` with `StatementSync.columns()`). One query runs at a time on its one connection; a transaction holds it until it ends.

## Models

Typed queries run through `Db` from [`@sleekstack/model`](../model/README.md): a Model declares a table's fields, and its Repository runs Kysely queries through `Db` and its current transaction. Migrations stay `Db` Effects; `sleekstack make:migration` writes them from the Models' changes.
