# Research: Query operators on a Repository

## R1. Build every operation on `run` (FR-008, FR-010, FR-012)

**Decision:** Each operation builds a Kysely query with `selectFrom`, `insertInto`, `updateTable` or `deleteFrom` and runs it through the Repository's own `run`. Write values pass `model.insert` or `model.update` first, as `create` and `update` do. Rows come back through the Model's decoder.

**Rationale:** `run` already encodes bound values by field codec (including each item of an `in` list, `repository-query.ts` around `membership`), decodes selected columns, maps camelCase names and runs in the `Db`'s current transaction. A second path would have to repeat all four.

**Alternatives considered:** Raw SQL per Dialect duplicates codec handling. A new Kysely plugin would run outside the Repository's catalog.

## R2. The filter language (FR-001, FR-009, edge cases)

**Decision:** `Where<M>` stays a partial record of fields. A field's value is either a plain value (equality, as today, with `null` meaning `is null`) or a condition object `{ eq, ne, lt, lte, gt, gte, in, notIn }`; several keys all apply. `ne: null` is `is not null`. Ordering comparisons take non-null values only. JSON fields accept only a plain value, so a JSON value shaped like a condition object is never misread; the runtime tells them apart by the field's `column.type`. An `undefined` value stays a defect. `in: []` adds a false condition and `notIn: []` adds none, so no `in ()` reaches SQL.

**Rationale:** Today's calls (`{ id }`, `{ coverKey: null }`) keep their meaning. Comparison names follow common query-builder usage and map one-to-one to Kysely operators. Datetime and `nocase` text compare by their column: datetimes are canonical UTC text on SQLite and `TIMESTAMPTZ` on Postgres (feature 038); `nocase` is `COLLATE NOCASE` on SQLite and `CITEXT` on Postgres. SQLite's `NOCASE` folds ASCII only while `CITEXT` folds by locale, so non-ASCII case-insensitive comparison can differ. The guide states this rather than hiding it.

**Alternatives considered:** Kysely-style tuples (`['createdAt', '>=', day]`) are shorter for one condition but untyped by field without more generics. A separate `where` builder argument duplicates `this.selectFrom()`.

## R3. Lists longer than the parameter limit (FR-006, US3)

**Decision:** Postgres binds at most 65,535 parameters; the `node:sqlite` that Node 22.20 ships binds at most 32,766 (measured: 32,767 fails with "too many SQL variables"). `createMany` splits rows into chunks of `floor(limit / columns per row)` and runs them in `db.withTransaction`, which nests as a savepoint inside a caller's transaction, so a failure leaves no row (FR-006). A `filter` or `count` whose only oversized part is one `in` list runs once per slice of the list and concatenates the rows or adds the counts; slices are disjoint because the list is deduplicated first. An oversized `notIn`, or an oversized `in` combined with ordering, limit or offset, is a defect naming the field: `shortcut: no Conduit query needs it; bind the list as one array parameter if one does`.

**Rationale:** Conduit has no cap on tags per article, and `replaceTags` handles any count today with batches of 500. The tag read by `in` must keep that.

**Alternatives considered:** One parameter per list (Postgres `= any(cast(? as T[]))`, SQLite `in (select value from json_each(?))`) handles any length in one query, but needs raw SQL inside the codec-aware path and a Postgres array type per column type, including `CITEXT`. Capping tags in Conduit changes its REST answers, which needs the maintainer.

## R4. Ordering, limit and offset (FR-002, Q3)

**Decision:** `all(options?)` and `filter(where, options?)` take `{ orderBy?: ReadonlyArray<readonly [field, 'asc' | 'desc']>, limit?, offset? }`. Every ordered read appends the primary key fields not already listed, in the direction of the last listed field, or ascending if none. A read with `limit` or `offset` and no `orderBy` orders by the primary key. A read with no options sends the same SQL as today. JSON fields cannot be ordered by (type check). `limit` must be a positive integer and `offset` a non-negative one; anything else is a defect.

**Rationale:** The appended key gives the stable order offset pages need and the matching direction cursor pages in 043 need. Leaving option-free reads unchanged keeps FR-012.

**Alternatives considered:** An object map `{ createdAt: 'desc' }` depends on key order. Appending the key only when asked leaves 043 to remember it.

## R5. Insert-or-ignore and upsert (FR-004, FR-005)

**Decision:** `create(values, { onConflict: 'ignore' })` returns the stored row, or `undefined` when the row conflicted; it uses `on conflict do nothing returning *` on both Dialects, which returns only inserted rows. `createMany(rows, { onConflict: 'ignore' })` returns the inserted rows. `upsert(values, { conflict, update? })` inserts or updates on `conflict` and returns the stored row; `update` defaults to every given field outside `conflict`. `conflict` is typed as field names of the Model; at runtime it must equal `model.primaryKey` (in any order) or one field whose column is `unique`, otherwise a defect before SQL. Both write shapes check `model.insert`; the update part also checks `model.update`.

**Rationale:** `primaryKey` is not a literal type on `ModelStatics`, so the exact target cannot be checked by the compiler without a new Model generic that every declaration would carry. The defect fires on the first call in any test. SQLite 3.50 supports `on conflict ... do update` and `returning`.

**Alternatives considered:** Separate `createOrIgnore` and `createManyOrIgnore` methods double the surface for one option. Returning the existing row on conflict needs a second query, which the spec rules out as a read before a write.

## R6. Increment (FR-007, US2)

**Decision:** `increment(where, amounts)` takes `{ field: integer }` for fields whose column type is `integer` with neither `identity` nor `references`, and sends `update ... set field = field + ?` with `where` required to name a field, as `update` does. The amount must be an integer (may be negative). Field rules are not checked (spec FR-008).

**Rationale:** One statement is atomic on both Dialects; 100 concurrent increments cannot lose one. SQLite serializes writers; Postgres row-locks the updated row.

**Alternatives considered:** Accepting a Kysely expression per field reopens raw SQL in a typed operation.

## R7. One Repository per table in Conduit (FR-011, decision 3)

**Decision:** Add `FavoriteRepository`, `TagRepository` and `ArticleTagRepository` beside `ArticleRepository` in `modules/articles/services`. `Articles` saves tags in its transaction: `tags.createMany(names, ignore)`, `tags.filter({ name: { in: names } })`, `articleTags.delete({ articleId })`, `articleTags.createMany(...)`. `selectArticles`, `selectTags`, `pruneTags` and the digest stay own queries on `ArticleRepository`, since they join or use subqueries.

**Rationale:** Capability-map decision 3 limits a Repository to one table, and today `ArticleRepository` writes `favorites`, `tags` and `article_tags` through `this.query`. Each Repository's default operations are typed by its own Model.

**Alternatives considered:** Operations that take a table name would let one Repository write any table, which decision 3 rules out.
