# Validate feature 051

```sh
pnpm turbo run test typecheck --filter=@sleekstack/start...
pnpm turbo run test typecheck --filter=realworld && pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
```

## Verification record

- 2026-12-21, Node 22.20.0, pnpm 11.1.3, SQLite and a disposable Postgres 17.
- Start and dependents: 16 Turbo tasks passed, including `delivery.test.ts` and the Node server's gzip case.
- Conduit: the first full run failed `page-stream-build.test.ts` alone too: `CompressionStream` held the streamed shell back. With `zlib` and a sync flush per chunk it passes alone, and the full suite passed 621 with 5 optional cases skipped; its one failure was the Postgres case `creates and reads a tagged article…`, whose unread notification count is intermittent under load, as the 042 record notes. The built server's 304, gzip and Cache-Control assertions in `build.test.ts` pass. `sleekstack check` passed. Docs: test, typecheck and build with the link check passed.
- Follow-up, 2026-12-21: the guarded realtime broker run found that gzip on a `text/event-stream` answer kept a closed stream's subscription alive. Event streams are now sent plain; `delivery.test.ts` checks it.
