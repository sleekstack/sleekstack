# 023 data model

No Migration. Both roles use the same persistent Db and the same Layer Files. Memory databases are process-local.

| State | Fields and invariants |
| --- | --- |
| Process | `Process.role` is fixed at startup: combined, web only or Worker only. This describes the entry and Config selection in [the operator contract](contracts/interface.md), not a new setting. One runtime per process. Only combined and Worker start the scoped loops. |
| Job | `sleek_jobs.id` identifies the row. `sleek_jobs.tag` and Schema-encoded `sleek_jobs.payload` are required text. Only a registered tag is eligible. `sleek_jobs.unique_key` is nullable unique text. `sleek_jobs.attempts` is a required integer starting at zero. `sleek_jobs.run_at` is required and `sleek_jobs.reserved_until` is nullable, both in epoch milliseconds. |
| Welcome Mail | `SendWelcome.userId` is a Schema.Number referring to the registered user. Resolve recipient and name through that user on execution. No address from another Job or Session. |
| Schedule tick | `sleek_schedule_ticks.name` (required text, here `PruneTags@0 3 * * *`) and `sleek_schedule_ticks.tick` (required scheduled UTC instant in epoch milliseconds) form the primary key. Keep past claims. One winning insert and Job enqueue in one transaction. |
| Failed Job | `sleek_failed_jobs.id` identifies a separate row. `sleek_failed_jobs.tag`, `sleek_failed_jobs.payload` and `sleek_failed_jobs.error` are required text. `sleek_failed_jobs.failed_at` is required epoch milliseconds. Not a source of pending Jobs. |

## Transitions

- Registration publishes UserRegistered. Its Listener dispatches SendWelcome. Web only stores the row even while all Workers are stopped.
- Due, unreserved or expired row → atomic reservation, attempts +1 → decode and run. The same id and attempt must still own settlement. Default lease: five minutes. Success deletes the row. There is no completed flag to reset.
- Failure before the third attempt clears the lease and sets `run_at` to now plus 10 then 20 seconds by default. Final failure moves the row transactionally. A restart preserves due times. An interrupted reservation can expire; no guarantee covers an external send before settlement.
- An active Schedule waits for the next instant. Losing claims do nothing. Rollback leaves neither claim nor Job. Cleanup deletes only unused tags. A restart computes the next future tick, never a catch-up run. Count scheduled inserts separately from Jobs dispatched on article changes.
