# Migration changes contract

## `@sleekstack/model/migrations`

- `migrationOf(before, after, options?: { renames?: Readonly<Record<string, string>> })`. A rename key naming a missing table or column throws.
- Column changes `text` ↔ `datetime` with nothing else changed are written; other changes stay by hand.

## `@sleekstack/db`

- `downsFrom(glob)`: the `down` exports by Migration key.
- `migrationStatus(migrations): Effect<ReadonlyArray<{ id: string; applied: boolean }>, SqlError, Db>`.
- `rollback(migrations, downs): Effect<string | undefined, SqlError | Error, Db>`.
- `SLEEK_DB_MIGRATE=false` builds `Db` without running Migrations.

## CLI

- `make:migration <name> [--rename a=b]...`: writes `export default` and `export function* down()`.
- `make:migration --check [--dir d] [--models f]`: exit 0 when Models match `models.json`, else 1.
- `db:status [--db f]`, `db:rollback [--db f]`: `f` defaults to `modules/shared/services/db.ts`, which exports `migrations` and `downs`.
