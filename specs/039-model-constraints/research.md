# Research: Model constraints

## R1. Where constraints are declared

**Decision:** The Model's third argument gains `indexes` and `checks`, each an object keyed by name: `indexes: { articles_feed: { fields: [['createdAt', 'desc'], ['id', 'desc']] }, articles_author: { fields: ['authorId'] } }` and `checks: { follows_check: 'follower_id <> followed_id' }`. A field without a direction is ascending. `unique: true` makes a unique index. They are statics on the Model (`indexes`, `checks`) and change none of its Schemas.

**Rationale:** Names keep Conduit's existing index names, which `models.json` must match, and give each constraint a stable key for later drops. Keyed objects make duplicate names impossible within one kind; a name used by both an index and a check is a defect.

**Alternatives considered:** Arrays with generated names would rename Conduit's indexes. Flags on fields cannot express multi-column indexes.

## R2. Checks as SQL text

**Decision:** A check is one SQL boolean expression over snake_case column names, written for both Dialects. It goes into `CREATE TABLE` as `CONSTRAINT "name" CHECK (expr)`.

**Rationale:** Conduit's one check is portable SQL. Postgres names the unnamed check in `0001` `follows_check`, so the baseline uses that name.

**Alternatives considered:** A typed expression builder; rejected for its surface (see clarification).

## R3. Foreign key indexes

**Decision:** `snapshotOf` adds `<table>_<column>_idx` for each foreign key column that does not lead the primary key or a declared index. The Model's statics do not list them; only the snapshot and DDL do.

**Rationale:** The index belongs to the stored schema, not the Model's API. Leading-column coverage is what both databases use for a lookup by that column.

## R4. Diffing

**Decision:** `TableSnapshot` gains optional `indexes` and `checks`, written only when non-empty, so old snapshots and tables without constraints are unchanged. For a new table: checks in `CREATE TABLE`, then `CREATE [UNIQUE] INDEX` per index. For an existing table: an added index is created; a removed one dropped (`DROP INDEX "name"` on both Dialects); a changed one dropped and created. Added or removed checks, and a removed column that an old index uses, are by hand. Index drops come before column drops.

**Rationale:** SQLite cannot add or drop a check without rebuilding the table, and refuses to drop an indexed column.

## R5. Unique indexes as upsert targets

**Decision:** `upsert`'s conflict check also accepts the field set of a unique index, in any order. Postgres and SQLite both accept `ON CONFLICT (cols)` for a unique index.

## R6. Conduit baseline

**Decision:** Declare the two indexes and the check, then record them in `models.json` by hand as made by `0001` (the snapshot is the record of what the Migrations made), and only then run `sleekstack make:migration foreign_key_indexes` for the six new indexes.

**Rationale:** Running the generator first would create `articles_feed` a second time. Editing `0001` needs the maintainer.
