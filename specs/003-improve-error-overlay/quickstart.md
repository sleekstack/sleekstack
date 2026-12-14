# Verify development reports

Run from the repository root after implementation. Use Node 22.20+, pnpm 11.1.3 and local SQLite. On a fresh checkout run `pnpm install --frozen-lockfile`. Permit local loopback for Vite and the Standalone server. Use test-only faults in isolated copies, never production switches.

```sh
pnpm turbo run build --filter=realworld^...
pnpm --filter @sleekstack/ui-vite exec vitest run src/__tests__/dev-overlay.test.ts src/__tests__/server-services.test.ts
pnpm --filter realworld exec vitest run test/dev-overlay.test.ts
```

1. In the planned realworld test, transform the Favorite control so the generated line differs. Trigger a throw and a rejection. Capture each editor-open request and compare the original file and line to the fault site. Drop the map and verify the message remains without a guessed link.
2. Add independent Settings and editor check failures. Connect another page after each completed check. Fix Settings then the editor. Both clients must show 2, 1, 0 findings with correct locations. Deliver an old result last, then malformed output. Neither restores stale findings. An unrelated runtime report survives.

## Stream and production checks (requires 002 for late reports)

```sh
pnpm --filter @sleekstack/start exec vitest run src/__tests__/start.test.ts
pnpm --filter realworld exec vitest run test/server.test.ts test/build.test.ts test/page-cache.test.ts
```

3. Use a Session to bypass the Home cache. Read the shell, release a held feed defect with a unique marker and observe one report without reload. Test both arrival orders relative to the dev module. Another document receives nothing. Missing article and signed-out Settings must not open a report.
4. Repeat success, initial failure and late failure against the built server. Inspect headers, every body chunk, concatenated bytes, hydration data and referenced client scripts for the fault marker, stack, source path, dev template and Vite controls. Expect none. Compare public recovery with the [contract](contracts/interface.md). Check [snapshot lifetime](data-model.md) after teardown.

## Release checks

```sh
pnpm turbo run test typecheck --filter=@sleekstack/ui-vite... --filter=@sleekstack/start...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
```
