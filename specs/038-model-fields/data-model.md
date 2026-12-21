# Data model: Model fields and field rules

## Field types

| Field    | App value                                     | SQLite                      | Postgres         | Invariant                                                                                                                                                                                                                                                                                              |
| -------- | --------------------------------------------- | --------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Datetime | UTC ISO 8601 string                           | `TEXT` with binary ordering | `TIMESTAMPTZ(3)` | A real instant, formatted as `YYYY-MM-DDTHH:mm:ss.sssZ`. Accept a valid zoned timestamp with up to three fractional digits and normalize it. Reject invalid calendar dates, missing zones, excess precision, and instants outside the four-digit CE year range. Equality and ordering use the instant. |
| Boolean  | `boolean`                                     | Integer `0` or `1`          | `BOOLEAN`        | No truthiness conversion. A default is applied when an insert omits the field, not when it supplies `false`.                                                                                                                                                                                           |
| JSON     | Value of the declared driver-free JSON Schema | Canonical JSON `TEXT`       | `JSONB`          | Validate that data belongs to the declared shape. Preserve nested structure, arrays, and order within arrays. Object key order is not significant. Serialize object keys in stable order for SQLite equality. Reject values that cannot round-trip on both Dialects.                                   |

- A nullable field represents absence with SQL `NULL` and app `null`. JSON may contain nested nulls; top-level `null` is reserved for a nullable field. An outer join may return null for a missing related row even when the source column is required.
- An omitted key is distinct from `null`, `false`, or `[]`. An omitted update leaves the value untouched. A JSON default is a JSON literal conforming to the shape, including `[]`; SQLite and Postgres must return the same app value after applying it.
- JSON shape validation is a read invariant; field rules are not. A corrupt stored JSON value fails with the source table and field and does not include the stored payload in its defect message.

## Field rule

A field rule belongs to one Model field and checks one supplied app value. It has a predicate and a message. The built-ins cover nonblank text, inclusive lengths and numeric bounds, and patterns. A custom check is a pure synchronous predicate. Text length counts UTF-16 code units, as HTML `maxlength` does. Nullable values skip rules when null. Configuration validates a declared default against its type and rules; only the default value, not its checks or message, is DDL metadata.

| State or operation                       | What is checked                                                                                                                                                                                                                 |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Read, list, filter input, or `serialize` | Field type and JSON shape, not write rules. A row stored before a rule was added remains readable and filterable.                                                                                                               |
| Serializer create and partial update     | Default Model rules for the operation's writable fields. Report every invalid field before invoking a write.                                                                                                                    |
| Record Type create and update            | Inherit the corresponding Serializer defaults unless an operation overrides a field. Do not copy insert default/optional semantics into an existing Record Type.                                                                |
| Service mapping to a Model               | Recheck Model persistence rules where a projection, override, or mapping can differ. Combine failures from independently checkable fields before writing; if both checks reject the same field, prefer the Record Type message. |
| Default Repository insert or update      | Check the supplied Model write values before SQL. A violation is a defect. Update checks only supplied fields.                                                                                                                  |
| Own Kysely query                         | Convert bound values and selected fields. Do not apply write rules.                                                                                                                                                             |
| Saved draft autosave                     | Check the Draft shape, not publication rules. Publish runs create checks or checks a patch against the published article loaded into the editor.                                                                                |

## Conduit rows

| Model and field                                                  | Before                                    | After                                                                                                                                                                                          |
| ---------------------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ArticleModel.title`, `description`, `body`; `CommentModel.body` | Existing nonblank checks on Record Types  | Same checks on Model fields. Title alone also has a 200-code-unit maximum. Old rows are not changed.                                                                                           |
| `CommentModel.createdAt`, `updatedAt`                            | UTC strings in text columns               | Datetime fields; exact REST timestamp strings and comment order stay the same. Foreign keys to the article and author do not change.                                                           |
| `DraftModel.tagList`                                             | JSON array encoded as text by the Service | JSON field shaped as an array of strings. Keep the saved tag order and the Saved draft key `(authorId, target)`.                                                                               |
| `UserModel.weeklyDigest`                                         | No stored setting                         | Non-null boolean default `true`. Existing and new Accounts start enabled. The authenticated reader can store `false` or turn it back on. No Account or public REST projection gains the field. |

## Migration states

1. Before: an upgraded copy has Migrations `0001` through `0007` and legacy comment and draft values.
2. Preflight: validate every legacy date and tag list against its target codec before changing tables. A legacy date must already be canonical, so its REST string cannot change. On failure, identify the affected key without logging the data and stop the Migration.
3. Upgrade: preserve keys, relationships, exact timestamps, and tag values. Add the enabled preference. Keep SQLite text storage and use native types for the Postgres conversions. Record the new Migration and align the snapshot with the new declarations.
4. Verify: rerunning boot records no second upgrade. A fresh database and a populated upgrade have the same column metadata. Compare exact API values as well as schema and Migration history; verify an invalid legacy row leaves the old schema and data intact.
