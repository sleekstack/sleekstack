# Verify 023

Run from the repository root after implementation. Use Node 24, pnpm 11.1.3 and Docker for the image check. The new cases below are acceptance targets, not existing results. See the [operator contract](contracts/interface.md) and [state transitions](data-model.md).

```sh
pnpm install --frozen-lockfile
pnpm turbo run build --filter=realworld
pnpm --filter realworld exec vitest run test/build.test.ts test/mail.test.ts test/articles.test.ts
pnpm --filter @sleekstack/jobs exec vitest run src/__tests__/jobs.test.ts
```

1. **SC-001:** The build suite starts the web entry with the flag false, an isolated writable working directory, temporary file Db, test secret and captured log Mail. Wait for `/healthz`. Register Ada, sign in, fetch Home and inspect anonymous HTML and Loader data. Expect no account or Mail leak. Check pending SendWelcome and no welcome output across two idle polls. Start the Worker with the same environment and occupied web port. Wait for Ada's welcome and row deletion. Stop with SIGTERM and await exit. Register Ben and repeat. Assert one correct welcome per account, no repeats, no Worker HTTP listener and the same web PID. Bound waits and clean up children and data in `finally`.
2. **Retry:** Fail the first send with a test Mailer. Rebuild the Worker scope over the same file. Before `run_at` expect no send. Advance to due time and expect one success, then none after restart. Also test idle shutdown and failed initialization.
3. **SC-002:** With web only, advance across 03:00 UTC and assert no claim or cleanup. Seed River with a used tag and insert an unused tag. Start two independent Workers before the next 03:00. Advance together and restart one within that minute. Repeat next night. Use a test-only SQLite insert trigger to count PruneTags even after settlement. Expect two claims, two inserts, both settled, unused tag gone and River's tag intact.

## SC-003: actual default image

Use a disposable local image and container. The literal secret is for this isolated test only. Run the requests after the container is healthy. Repeat the logs check until the next poll completes.

```sh
docker build -f apps/realworld/Dockerfile -t conduit-023 .
docker run -d --name conduit-023 -p 127.0.0.1:31023:3000 -e CONDUIT_SECRET=isolated-test-only conduit-023
docker inspect -f '{{.State.Health.Status}}' conduit-023
curl -fsS -o /dev/null http://127.0.0.1:31023/
curl -fsS -o /dev/null -H 'Content-Type: application/json' -d '{"user":{"username":"ada","email":"ada@example.test","password":"secret12"}}' http://127.0.0.1:31023/api/users
docker logs conduit-023
docker exec conduit-023 ls /data/mail
docker rm -fv conduit-023
```

Expect one welcome for Ada and a writable preview, not an external SMTP delivery. No Worker command or flag. Exclude other Mail subjects.

## Release checks

```sh
pnpm turbo run test typecheck --filter=sleekstack --filter=@sleekstack/jobs...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
```
