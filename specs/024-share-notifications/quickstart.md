# Verify 024

Run from the repository root after 023 and 024 are implemented. Use Node 24 and pnpm 11.1.3. See the [interface](contracts/interface.md) and [recovery example](data-model.md). These are planned assertions, not a report of test results.

## Local baseline (SC-003)

```sh
pnpm install --frozen-lockfile
pnpm turbo run build --filter=realworld
pnpm --filter realworld exec vitest run test/server.test.ts test/live.test.ts
pnpm --filter @sleekstack/realtime exec vitest run src/__tests__/realtime.test.ts
```

Leave `CONDUIT_REALTIME_POSTGRES_URL` unset. Expect memory delivery with no network broker. Open both Sessions, notify Ben, verify only his count rises by one and reconnect him without publishing. Parse blank-line SSE frames across arbitrary HTTP chunks, ignoring comments. Verify stream cancellation releases subscriptions.

## Shared delivery (SC-001 and SC-002)

Supply `CONDUIT_TEST_REALTIME_POSTGRES_URL` securely in the test shell. Use an existing disposable, app-isolated Postgres database with LISTEN/NOTIFY and permission to disconnect its own test listener. Do not use production or the database reset by `test/postgres.test.ts`. Run directly under pnpm so Turbo caching or environment filtering cannot hide the broker run. Missing configuration is not a pass.

```sh
test -n "$(printenv CONDUIT_TEST_REALTIME_POSTGRES_URL)" && pnpm --filter @sleekstack/realtime exec vitest run src/__tests__/postgres.test.ts
test -n "$(printenv CONDUIT_TEST_REALTIME_POSTGRES_URL)" && pnpm --filter realworld exec vitest run test/build.test.ts test/live.test.ts
```

- The build suite passes the test URL as `CONDUIT_REALTIME_POSTGRES_URL` to both 023 children. Use the same temporary SQLite file, secret and build. Disable web Jobs. Wait for web health and Worker readiness. Seed Ada at 1 and Ben at 3. Start the test trace before opening both streams. Verify their initial counts.
- Wait for the web child's [SC-001 test barrier](contracts/interface.md#sc-001-test-barrier). Require an out-of-band acknowledgement of confirmed LISTEN and completed initial and confirmation refreshes for both streams, including trailing reads. No read may remain pending or active. Fail on timeout. Do not infer completion from the first frames or a sleep.
- Only then queue the Worker follow for Ada. Verify the trace shows the Worker publication triggered the read that produced Ada's live 2. Fail if a safety read, reconnect or renewed LISTEN confirmation occurs between stream opening and that frame. Assert no reload, Ben still at 3 with no Ada frame, and 401 for a visitor. Check the inbox independently. Stop both children and remove temporary data even on failure.
- Request a forged Ada selector as Ben. Expect only Ben's 3. Reconnect with an expired cookie and expect 401. In the browser test switch Ada to Ben, inject a delayed callback from Ada and notify Ada again. Expect Ben's 3 throughout, no previous source still open.
- Reset to 1 for each run. Disconnect the browser, insert two items and mark the original read. Reopen without publishing: first data must be 2. Repeat ending at zero. Repeat both cases with SSE still open and only the broker listener unavailable. Use a test barrier to hold re-LISTEN, disconnect only the identified test backend and restore before periodic refresh. Expect 2 or 0 on confirmation without another write. Inject old and duplicate broker values. Assert no regression.
- Block only the publisher, verify one saved row and no repeated Mail, then advance the safety clock. Test malformed payloads, a write during the first read, multi-stream fan-out, cancellation and reconnection without leaked listeners. Run shared driver cases against memory too where applicable.

## Release checks

```sh
pnpm turbo run test typecheck --filter=@sleekstack/realtime... --filter=@sleekstack/notifications...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
```
