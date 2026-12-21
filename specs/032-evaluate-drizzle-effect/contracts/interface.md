# Internal comparison contract

No exported API, RPC, driver or Migration. The trial requires the current `Db` service. Keep the two readers independent.

- **Read (FR-001):** supply the same authorized viewer, author and page to `articles.list` and a typed Drizzle select plus total. Use stable aliases and bound values in the dialect's native placeholder order. Check inferred fields at compile time. Decode actual Db values to the ArticleList Schema. Fail on missing fields, decode errors, differences in values, order, count or empty result. Record the first differing path and both values.
- **Write (FR-002):** pass a fixture key, order and outcome. In one `sql.withTransaction` execute one Drizzle-built description update and one tagged SQL link insert. No nested runner, extra client or separate transaction. Verify both effects inside before returning success or yielding `Effect.fail` with trial-only `_tag: 'TrialRollback'` and case id. Inspect the Effect result outside the transaction. Only the specified tag and id count. SQL failures, defects, timeouts and interruption are not expected refusals. Read both tables again outside the transaction, using the same scoped database for in-memory SQLite.

## Decision contract (FR-003, FR-004)

Produce one future `specs/032-evaluate-drizzle-effect/decision.md` using the [case fields](../data-model.md). Require both SQLite and Postgres for every row:

| Case per database                        | Expected result                                         |
| ---------------------------------------- | ------------------------------------------------------- |
| A, C                                     | Exact populated parity, exact empty parity respectively |
| Drizzle first, SQL first: commit         | Both changes persist for each order                     |
| Drizzle first, SQL first: forced failure | Neither persists and typed failure for each order       |

Reject on any mismatch. Otherwise mark incomplete if any evidence is missing, skipped or blocked. Both outcomes retain SQL and close 10.2, 10.3 and 10.4. Only four passing reads, eight passing writes and four confirmed typed failures permit a positive recommendation for the tested path. Name blockers and next gate explicitly. A documented rejection can finish the evaluation. No verdict rolls out Drizzle.
