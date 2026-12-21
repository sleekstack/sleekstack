# Research: Migration changes

## R1. Text and datetime

**Decision:** For a column whose only change is `text` ↔ `datetime`: Postgres `ALTER TABLE t ALTER COLUMN c TYPE TIMESTAMPTZ(3) USING c::TIMESTAMPTZ(3)`, and back `TYPE TEXT USING to_char(c AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`. SQLite keeps `TEXT`; to datetime it runs `UPDATE t SET c = strftime('%Y-%m-%dT%H:%M:%fZ', c)`, which answers `NULL` for a value that is no date, so a `NOT NULL` column fails the Migration; a nullable one gets `WHERE c IS NOT NULL` and a check that no non-null value became null. Back to text needs no statement.

**Rationale:** These are the canonical forms feature 038 reads and writes. Both Dialects run a Migration in a transaction, so a failure leaves the database as it was.

## R2. Renames are named

**Decision:** `migrationOf(before, after, { renames })` with `renames` a map `'table.old' → 'new'` or `'old_table' → 'new_table'`. The `before` snapshot is rewritten by them first (indexes follow their columns), so the rest of the diff sees no add or drop, and `ALTER TABLE … RENAME COLUMN|TO` statements go first. Both Dialects support them (SQLite 3.25+).

## R3. `down` is the reverse diff

**Decision:** `make:migration` writes `down` from `migrationOf(after, before, { renames: reversed })`. Its by-hand list makes `down` throw. A dropped table or column comes back empty.

## R4. Status and rollback in `@sleekstack/db`

**Decision:** `migrationStatus(migrations)` reads `effect_sql_migrations` (empty when the table is missing) and answers `{ id, applied }` per Migration in id order. `rollback(migrations, downs)` takes the highest applied id, finds its key, runs its `down` and deletes its row in one transaction, and answers the key, or `undefined` with nothing applied; a missing `down` is a failure. `downsFrom(glob)` keys `down` exports like `migrationsFrom`.

## R5. Building `Db` without running Migrations

**Decision:** `sqlite()` and `postgres()` skip their Migrations when `SLEEK_DB_MIGRATE` is `false`. The CLI sets it for `db:status` and `db:rollback`, then loads `modules/shared/services/db.ts` (`--db` to change it) for `migrations` and `downs`, and runs the effect in the app's runtime.

## R6. The drift check

**Decision:** `make:migration --check` compares `snapshotOf(models)` with `models.json` and exits 1 naming the differing tables, writing nothing. It needs no Migration name.
