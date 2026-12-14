# 024 research: shared Notification delivery

## Broker choice (FR-001, FR-004)

**Decision:** Propose PostgreSQL LISTEN/NOTIFY through `@effect/sql-pg` 4.2.1, behind a server-only `@sleekstack/realtime/postgres` export. Opt in with `CONDUIT_REALTIME_POSTGRES_URL` on both processes. This is a design choice, not a deployment. Leave the inbox Db independent. A Postgres app can reuse its database URL explicitly, with a separate session-capable pool. SQLite remains supported.

**Rationale and evidence:** `packages/realtime/src/realtime.ts` already names Postgres and Redis. `packages/db/package.json` and `pnpm-lock.yaml` establish the driver version. The installed `@effect/sql-pg` `src/PgClient.ts` documents `listen` returning a scoped queue after confirmation, failed with SqlError on loss, and `notify` using parameterized `pg_notify`. One reserved connection per listening process plus publishing capacity avoids one connection per browser. Use the driver's Layer with Reactivity, not a cast from Db. Declare the dependency directly in realtime. Keep it off the browser import graph. See PostgreSQL [LISTEN](https://www.postgresql.org/docs/current/sql-listen.html) and [NOTIFY](https://www.postgresql.org/docs/current/sql-notify.html) for session lifetime, startup race, payload limits and visibility to database users. Require a trusted, app-isolated broker database and session affinity, not transaction pooling.

**Alternatives considered:** Redis Pub/Sub also loses offline updates and adds another client and service. Durable queues compete for Jobs rather than broadcast to all web processes. Polling alone does not demonstrate Worker publication. TanStack client libraries do not provide cross-process broadcast. No WebSocket or replay service is needed.

## Recovery (FR-003)

**Decision:** Keep numeric publications compatible. Treat them as wake-ups for the bell, not values to install. Subscribe before the first unread query. Repeat that query serially on wake-up, on confirmed re-LISTEN and periodically as a safety check. Emit distinct snapshots including zero. Keep the stream live during broker failure.

**Rationale and evidence:** `packages/notifications/src/notifications.ts` already counts unread rows and publishes after insert or markAllRead. `packages/realtime/src/realtime.ts` only follows future JSON. Browser EventSource reconnect alone cannot fix loss on a still-open SSE connection. A failed publisher can miss a change without disconnecting the listener. Bound publish time, log a sanitized failure and continue. Never retry a successful inbox insert because the broker failed.

**Alternatives considered:** Applying deltas or the largest count breaks read transitions. Replaying a late numeric payload can undo recovery. A per-recipient revision table adds writes that a serialized read of committed state avoids. Periodic checks cost one query per open bell per interval; verify prompt delivery with that clock frozen.

## Access (FR-002)

**Decision:** Keep the fixed Controller and validate the Session on every HTTP open. Tie the browser subscription to the current sign-in lifetime, not only the username.

**Rationale and evidence:** `apps/realworld/app/live/notifications/route.ts` uses `asViewer` and `requireViewer`; `apps/realworld/modules/identity/services/session.ts` clears stale Sessions. `apps/realworld/modules/shared/live.ts` keys an Atom by username. `apps/realworld/app/layout.tsx` prefers its result to loaded data. Reusing an old Atom can show stale data before the next snapshot.

**Alternatives considered:** Never accept a recipient from a query or rely on browser filtering. Do not expose broker credentials, Notification text or Session tokens in the stream. Cancel the previous source and discard late callbacks before binding a new viewer.
