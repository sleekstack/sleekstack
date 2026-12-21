# 030: Which result must survive a crash?

**Decided 2026-12-21.** The maintainer approved 9.6 with the comment Notification as the durable task. Previously open: [Roadmap 9.6](../../ROADMAP.md#phase-9-conditional-work) blocks planning and implementation. No task or duplicate rule has been selected.

**Evidence.** `apps/realworld/server/articles-api.rpc.ts` uses `after` for views. In `apps/realworld/modules/comments/services/`, `notify-comment.layer.ts` already dispatches `NotifyComment` by comment ID. `notify-comment.tsx` requests both inbox delivery and Mail for another author’s article. In `packages/jobs/src/jobs.ts`, `unique` prevents conflicting queue inserts, not repeated effects when a Worker retries the same Job.

**Choice:** Keep current behavior unless a requester identifies an unacceptable loss. For a required result, name the triggering event, recipient, success response and duplicate boundary. If comments are selected, consider one inbox entry per comment ID and author ID. Decide separately whether Mail must also survive without duplicates. The [spec](spec.md) measures the inbox, not Mail.

**Next:** Confirm what happens if the event is saved but enqueue fails and the caller retries. Require a queued Job before success. Test refusal, restart after response, interruption before and after delivery, two distinct events and exhausted retries. Use the existing queue and keep view counts best-effort.
