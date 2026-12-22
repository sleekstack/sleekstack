# Decision and alternatives

Use the approved 032 proxy builders and toSQL. Keep Db.unsafe parameter binding and SqlError in the same fiber. A separate driver would miss transaction context. Use a second service argument rather than extending public input schemas.

Evidence: [032 probes and rollback matrix](../032-evaluate-drizzle-effect/decision.md). Both Dialects require explicit result column names.
