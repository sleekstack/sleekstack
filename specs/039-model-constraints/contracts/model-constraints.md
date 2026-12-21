# Model constraints contract

- `Model<Self>()(table, fields, { primaryKey?, computed?, indexes?, checks? })`. `indexes` and `checks` are typed by the Model's field names; an unknown field, an empty field list, or one name used twice across indexes and checks is a defect when the class is declared.
- The class exposes `indexes` and `checks` as given (empty objects when omitted). Row, `insert` and `update` Schemas are unchanged.
- `snapshotOf(models)` adds `indexes` (declared, then foreign key indexes) and `checks` to a table only when it has some.
- `migrationOf(before, after)`:
  - new table: `CREATE TABLE` with `CONSTRAINT "<name>" CHECK (<expr>)` lines, then `CREATE [UNIQUE] INDEX "<name>" ON "<table>" ("<col>" [DESC], …)` per index;
  - existing table: `DROP INDEX "<name>"` for removed or changed indexes, before column drops; `CREATE [UNIQUE] INDEX` for added or changed ones, after column adds;
  - by hand: an added or removed check, and a removed column an old index uses.
- `Repository.upsert(values, { conflict })`: `conflict` may also be the fields of a unique index.
- `sleekstack make:migration` is unchanged; it writes these statements as it writes the others.
