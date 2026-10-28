---
satisfies: [R1, R10]
---
# fn-72-realworld-on-record-types.8 router: optional app Store for startRouter

Touches: [packages/router/src/history.ts, packages/router/src/__tests__/**, packages/router/README.md, docs/adr/0058-router-app-store.md, docs/adr/README.md, CONTEXT.md]

## Description
Found by task 1: `startRouter` calls `mount` and `hydrateMount` without a store, so every page gets a new Store and every Identity Map and page atom is dropped on navigation. Add an opt-in `store` option so an app can keep one Store for its lifetime. Default behavior stays as it is.

**Size:** M
**Files:** `packages/router/src/history.ts`, `packages/router/src/__tests__/` (new `store.test.ts` or the existing history tests), `packages/router/README.md`, `docs/adr/0058-router-app-store.md` (new), `docs/adr/README.md`, `CONTEXT.md` (one line if a term is needed)

### Approach
- `StartOptions` (`history.ts:8`) gains `readonly store?: AtomStore` (type from `@sleekstack/ui`). Pass it to `mount` in `show` (`history.ts:56`) and to `hydrateMount` (`history.ts:129`); both already accept `store` (`packages/ui/src/dom.ts:1018`, `packages/ui/src/hydrate.ts:343`) and a store they are given is not disposed by them. Without the option nothing changes.
- The router does not dispose a given store, even in `dispose()`: the app owns it. Document that.
- Check that a hydrated first page seeds the given store from the state script (`hydrateMount` seeds a given `opts.store`, per its doc comment) and that a later page's `mount` reuses it with its own atoms added.
- ADR 0058 (Proposed, draft like 0053/0054 until finalized by the work's docs step): decision, the page-atom lifetime consequence (module-level atoms now outlive their page when a store is given), rejected alternatives (always one store: changes every app; a `store` factory per page: no use).
- Behavior pin: with no `store`, the existing router tests pass unchanged and a navigation still gets a fresh Store.

### Investigation targets
**Required**:
- `packages/router/src/history.ts:1-140` - `startRouter`, `show`, the hydrate branch
- `packages/ui/src/dom.ts:1005-1060`, `packages/ui/src/hydrate.ts:325-360` - the `store` option of `mount` and `hydrateMount`
- `packages/router/src/__tests__/` - how navigation tests mount pages
- `docs/adr/0053-file-routed-controllers.md` - ADR shape

### Acceptance
- [ ] With `store` given, a value written to an atom on page A is still read on page B and back on A (named test)
- [ ] A given store is not disposed by navigation or by `dispose()`; with no `store`, a navigation still creates a new one (named tests)
- [ ] A hydrated first page with a given store seeds it from the server state
- [ ] `pnpm turbo run test typecheck --filter=@sleekstack/router...` passes; fixture graph check unchanged

## Acceptance
- [ ] TBD

## Done summary
TBD

## Evidence
- Commits:
- Tests:
- PRs:
