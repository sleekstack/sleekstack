# 024 data model

## Saved state

`packages/notifications/src/notifications.ts` owns `sleek_notifications`. `sleek_notifications.id` is the numeric row identifier. `sleek_notifications.recipient` (string form of the account ID), `sleek_notifications.kind`, `sleek_notifications.text` and `sleek_notifications.created_at` are required text. `sleek_notifications.url` and `sleek_notifications.read_at` are nullable text. The unread count is the number of that recipient's rows with `read_at IS NULL`, not the size of the limited inbox query. Insert adds one unread row. Marking rows read removes them from the count. No Migration, broker history or new read API.

## Transient state

These names describe logical state, not new public types or storage. Only the broker envelope has fixed wire keys.

- Channel: `viewer.id` is the numeric account ID from the authenticated Session, required on every open. `notificationsChannel(viewer.id)` yields `notifications:<id>` for exactly one recipient per HTTP connection. No account data enters a Shared page or a broker credential.
- Broker envelope: `BrokerEnvelope.v` must be the number 1, `BrokerEnvelope.channel` the exact Channel string and `BrokerEnvelope.json` a string containing valid JSON. All three are required. Validate both JSON levels before routing and reject envelopes of 8000 UTF-8 bytes or more, per the [wire contract](contracts/interface.md#realtime). Conduit's inner value is a nonnegative safe integer. It signals a possible change, never supplies the synchronized count. Recovery is an internal control event, not a user payload.
- Listener: `Listener.state` follows disconnected → connecting → confirmed LISTEN → active. On failure release the connection, retry with capped backoff and signal all local snapshot subscriptions after each confirmation. No listener is required in a publish-only Worker. Scope closure stops retries and releases the pool.
- Browser: `Bell.generation` distinguishes each sign-in, even for the same username. `Bell.source` is at most one active EventSource for that generation, none after sign-out or unmount. `Bell.count` is absent until synchronization, then a nonnegative safe integer.
- Server: `Bell.readInFlight` and `Bell.refreshPending` are per-stream booleans, initially false. Allow at most one active read and one pending refresh. Subscribe locally before reading. Coalesce invalidations during a read into a trailing read. Emit the initial value even at zero, then changed values only. A failed read is not zero. End the response so reconnect can retry with a new Session check.
- Browser reconnect resets the server subscription and initial snapshot. Broker reconnect retains the HTTP stream and refreshes it. A periodic read covers a publisher-only failure. On sign-out or viewer change, retire the generation, close the source and clear the live value. Ignore events from retired generations, even for the same username.

## Recovery example

Start with one unread row, add two and mark only the original read: the next snapshot is two. Use a scoped test Db update for the single row because the public operation marks all read. Repeat with `markAllRead` to obtain zero. A delayed publication of three triggers a fresh read, never a transition back to three.
