# 5.4 research: guarded paths

## Match at the existing request boundary

**Decision:** Extend `middleware(run, { paths })` with optional router patterns. Pass the selected Locale segment from `start` to the callable Middleware as an optional second argument. Match once against the base-stripped routed pathname. Keep the original routed Request for the handler.

**Rationale and evidence:** `packages/start/src/start.ts` already computes `based`, returns on redirects, applies the first rewrite and calls the discovered or explicit Middleware. `packages/start/src/middleware.ts` currently returns the typed function unchanged. `packages/start/src/rules.ts` uses `match` from the existing router for `:slug` and `*rest`. This is the same grammar, not a second router. ROADMAP.md keeps routing and `start` in SleekStack.

**Alternatives considered:** Prefix checks accept `/settings-old`. Matching before rewrites misses guarded targets. A second parser or TanStack router introduces divergent semantics. A new named file export requires discovery changes for no benefit.

## Keep language independent

**Decision:** Compose the unrestricted language decision with one restricted login check in the existing default export. Derive paths from values of the generated table whose names start with `/(guarded)/`. Forward the base to the restricted function. If an earlier app decision rewrites, pass its effective Request and corresponding base to the guard last.

**Rationale and evidence:** `apps/realworld/middleware.ts` currently negotiates German, strips `/de`, matches the generated subset, then calls `asViewer`. `apps/realworld/server.ts` already sets `bases` and a Session-aware page cache. `apps/realworld/app/(guarded)/layout.tsx` covers browser navigation. `apps/realworld/test/server.test.ts` and `apps/realworld/test/auth.test.ts` cover different entry paths.

**Alternatives considered:** Restricting the entire root function drops German public headers and the direct Home redirect. Hard-coded paths can drift from the App Directory. Running all Middleware again after its own rewrite can repeat side effects. Keep the login check last and retain independent server authorization.
