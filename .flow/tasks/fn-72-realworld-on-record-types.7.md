---
satisfies: [R9]
---
# fn-72-realworld-on-record-types.7 realworld: README for the records

Touches: [apps/realworld/README.md]

## Description
Document the records, where adapters live, what is deliberately not records, and what task 1 found about the Store.

**Size:** S
**Files:** `apps/realworld/README.md`

### Approach
- Fold task 1's `## Findings` note into the README's architecture section; keep it factual and short.
- State: login and register are actions that push an Account; lists use loaders; writes are service calls, because `commit` needs the id to stay; the Conduit wire is why `records(...)` is not used here (link ADR 0057).

### Investigation targets
**Required**:
- `apps/realworld/README.md` - existing structure

### Acceptance
- [ ] The README names the four records, the adapters' location and the exclusions above
- [ ] `prettier --check apps/realworld/README.md` passes

## Acceptance
- [ ] TBD

## Done summary
The realworld README has a new `## Records` section. It describes only what the code does, checked against the record, adapter, application and layout files.

- **The four Record Types:** a table gives each one's id, the domain file that defines it and its adapter's `find`. The adapters are Layers in each module's `infrastructure/index.ts`, over the Server Service Tags. Only `AppLive` composes them, and the architecture test checks that placement.
- **One Store for the app:** this states task 1's finding. Without the `store` option, the map lasts one page, which `test/records.test.ts` pins. `main.tsx` passes an app Store (ADR 0058). Loader data reaches the map on the first render with no call, and loaders still reload on every navigation.
- **How records are filled:** a page's loader result is pushed the first time the Store sees it and replaces what the map holds, except for a write made since the previous entry. `useArticleList` skips any article written after its fetch started. Writes push their answer, and renames and comment deletes evict. The Drafts are seeded from records. When the viewer changes, `_layout.tsx` evicts every record.
- **What is not a record:** login and register are `useAction` forms. Article lists keep their loaders. Writes are service calls, because `commit` needs the saved record to keep its id. `records(...)` is not used here, because the Conduit wire is fixed (ADR 0057, linked).
- **Model gaps:** `push` carries no fetch time, `evict` takes only one id, and `defineRecord` refuses an adapter whose error type is `never`.

Placement: a new section after "Two server surfaces". ADRs 0041, 0057 and 0058 are linked. No route changed.

Gates:
- `gate classify` returned FULL (the README path is unmatched), so the full gates ran.
- `pnpm turbo run test typecheck --filter=realworld` passed: 13 files and 187 tests, with test and typecheck both cache misses.
- `pnpm --filter realworld check` is clean.
- `prettier --check apps/realworld/README.md` passes. `prettier --write` ran on the README only, to align the table.
- `pnpm-lock.yaml` is untouched.

Baseline: `GATE_SKIPPED:unittest:green-receipt 6a7d393c - baseline reused from prior post-gate pass`. Prettier was green on the README before the edit.

stage: impl-review - skipped(config: REVIEW_MODE=none)
Tier: implementer (actual: claude-opus-5-5)
## Evidence
- Commits: 3a367626fb8015f297c766337a0844a1480f2bcc
- Tests: pnpm turbo run test typecheck --filter=realworld, pnpm --filter realworld check, prettier --check apps/realworld/README.md, GATE_SKIPPED:unittest:green-receipt 6a7d393c - baseline reused from prior post-gate pass
- PRs: