# @sleekstack/db

The app's SQL database, on [`@effect/sql`](https://github.com/Effect-TS/effect/tree/main/packages/sql). A guide is at [`/docs/database`](../../apps/docs/content/docs/database.mdx); `apps/realworld/modules/shared/services/db.ts` is the example.

| Export                          | What it does                                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `Db`                            | The database's service Tag: `@effect/sql`'s `SqlClient`. Write SQL as tagged templates                  |
| `sqlite({ filename, migrations })` | The Layer of `Db` over Node's built-in `node:sqlite`: foreign keys on, `migrations` run in id order   |
| `makeSqlite(filename)`          | The client alone, in a scope                                                                            |
| `Migration`                     | A migration: an Effect over `Db`, keyed `<id>_<name>`                                                   |
| `SqlError`, `Fragment`          | A failed query, and a piece of SQL to put inside another                                                |

`sqlite` needs Node 22.16 or later (`node:sqlite` with `StatementSync.columns()`). One query runs at a time on its one connection; a transaction holds it until it ends.
