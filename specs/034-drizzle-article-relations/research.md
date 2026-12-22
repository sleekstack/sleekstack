# Decision and alternatives

Use Drizzle relations metadata and explicit author join plus correlated name aggregation as in 032. A flat tag join pages links, not articles. Per-row reads scale with page size. A separate total preserves counts on empty pages. Do not rely on proxy result mapping.

Evidence: [032 probes and rollback matrix](../032-evaluate-drizzle-effect/decision.md). Both Dialects require explicit result column names.
