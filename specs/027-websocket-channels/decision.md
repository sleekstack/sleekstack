# 027: Which interaction needs one two-way Channel?

**Open.** [Roadmap 9.3](../../ROADMAP.md#phase-9-conditional-work) blocks planning and implementation. The discussion in the [spec](spec.md) is a test example, not a requested feature.

**Evidence.** `apps/realworld/app/live/notifications/route.ts` sends the viewer’s unread count over SSE. `apps/realworld/modules/shared/live.ts` consumes it. The bell needs no return traffic on that connection.

**Choice:** Keep HTTP writes and SSE updates if they meet the need. Otherwise identify the Conduit action, the messages in both directions and what fails with HTTP plus SSE. Name who may join, send and receive, and when access ends. Keep the bell on SSE either way.

**Separate dependency:** `apps/realworld/modules/shared/services/realtime.layer.ts` already selects optional PostgreSQL or default memory. [024](../024-share-notifications/tasks.md) records broker tests but leaves T036 (8.7 closure) open. Confirm that status before cross-process acceptance. Broker delivery does not establish a WebSocket use.

**Next:** Review the proposed exchange and permissions with the requester. If confirmed, test two processes, an excluded reader, invalid messages, revocation and three reconnects without duplicate delivery. Check the bell in both modes.
