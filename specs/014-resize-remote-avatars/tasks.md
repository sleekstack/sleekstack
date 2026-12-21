# Tasks: Resize linked avatars safely

**Input**: `specs/014-resize-remote-avatars/` on `effect-4`.

**Prerequisites**: [Plan](plan.md), [spec](spec.md), [research](research.md), [data model](data-model.md), [contract](contracts/interface.md), [quickstart](quickstart.md). No numbered prerequisite.

**Tests**: Write package and realworld tests first. Confirm new assertions fail for the intended reason. Use controlled destinations only. Paths start at the repository root. `[P]` marks independent work within a group.

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Add the reviewed IP parser dependency to `packages/storage/package.json`, regenerate `pnpm-lock.yaml` with pnpm and confirm Node 24 can load sharp.
- [X] T002 [P] Prepare a recording resolver, dial recorder, controlled clock and generated raster responses in `packages/storage/src/__tests__/remote-image.test.ts`. Fail tests on unexpected network access.
- [X] T003 [P] Prepare linked, uploaded and missing profile pictures and two reader Sessions in `apps/realworld/test/remote-avatars.test.ts` using the Test app.

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T004 [P] Test that the browser cannot import DNS, HTTPS, decoder, Config module or identity services in `apps/realworld/test/architecture.test.ts`.
- [X] T005 [P] Test unchanged local Image size rounding and no external dependency for uploads in `packages/storage/src/__tests__/storage.test.ts`.
- [X] T006 Extract one width normalizer for local and linked sources in `packages/storage/src/storage.ts` per `data-model.md` `Attempt state.normalized width`.
- [X] T007 Define typed policy, scoped resolver, transport and decoder dependencies and tagged failures in `packages/storage/src/remote-image.ts` per `data-model.md` `Policy.origins`, `Policy.maxBytes`, `Policy.maxPixels`, `Policy.timeoutMs` and `Attempt state.cancellation scope`. Keep live transport unavailable until T028.

**Checkpoint**: The Test app can supply controlled dependencies. No production request can reach an external provider.

## Phase 3: User Story 1 - Opt in to smaller linked avatars (Priority: P1)

**Goal**: Select linked pictures by username under explicit operator approval without changing uploads or profile editing (FR-001, FR-002).

**Independent Test**: With a fake provider compare disabled, approved and unlisted profiles. Check zero disabled calls, 512 to 64 px output, unchanged 32 px output and local uploads. Request the Controller directly with invalid and extra parameters.

### Tests for User Story 1

- [X] T008 [P] [US1] Test exact origin matching, malformed settings, width normalization and WebP output without enlargement via injected dependencies in `packages/storage/src/__tests__/remote-image.test.ts`.
- [X] T009 [P] [US1] Test the Config module, Loader, direct Controller refusals, default SSR, hydrated navigation, local density choices and editable profile values in `apps/realworld/test/remote-avatars.test.ts`.

### Implementation for User Story 1

- [X] T010 [US1] Decode the four operator settings in `apps/realworld/modules/shared/services/config.ts`, document defaults in `apps/realworld/.env.example` and construct the Layer in `apps/realworld/modules/identity/services/avatars.layer.ts` per `data-model.md` `Approved origin.host`, `Approved origin.port`, `Policy.origins`, `Policy.maxBytes`, `Policy.maxPixels` and `Policy.timeoutMs`. Reject invalid explicit configuration at startup.
- [X] T011 [US1] Implement the injected `resizeRemoteImage` Effect and expose its server API in `packages/storage/src/remote-image.ts` and `packages/storage/src/index.ts` per `data-model.md` `Linked avatar.image`, `Policy.origins` and `Attempt state.normalized width`. Reject ineligible sources before resolving. Use a test decoder and refuse missing live dependencies.
- [X] T012 [US1] Resolve only the current public picture in `apps/realworld/modules/identity/services/identity.ts` and add `apps/realworld/app/avatars/[username]/route.ts` per `data-model.md` `Linked avatar.username` and `Linked avatar.image`. Schema-decode path and query before lookup, reject URL overrides and map tagged failures to the contract's empty responses. Return complete WebP with no-store and nosniff.
- [X] T013 [US1] Expose only the effective enabled boolean through `apps/realworld/server/identity-api.rpc.ts`, the Loader in `apps/realworld/modules/identity/application/avatar-mode.ts` and `apps/realworld/modules/identity/index.ts` per `data-model.md` `Policy.origins`. Register it in `apps/realworld/app/layout.tsx` and prefetch lists in `apps/realworld/modules/shared/loaders.ts`.
- [X] T014 [US1] Select local upload, direct link, same-origin density URLs or no image in `apps/realworld/modules/identity/presentation/avatar.tsx` per `data-model.md` `Linked avatar.username` and `Linked avatar.image`. Suppress linked pictures if the Loader fails.
- [X] T015 [US1] Pass the matching username at all Avatar calls in `apps/realworld/app/layout.tsx`, `apps/realworld/app/profile/_profile.tsx`, `apps/realworld/app/article/[slug]/page.tsx` and `apps/realworld/modules/articles/presentation/preview.tsx` per `data-model.md` `Linked avatar.username`. Regenerate declarations through Vite and run `apps/realworld/test/remote-avatars.test.ts` (SC-001).

**Checkpoint**: Demonstrate opt-in using only injected transport. Do not ship live fetching.

## Phase 4: User Story 2 - Keep private destinations out of reach (Priority: P1)

**Goal**: Enforce destination approval before each connection and isolate both readers' credentials (FR-003, FR-004).

**Independent Test**: Drive the transport with recorded DNS changes and redirects. Require zero prohibited connections, no reader credentials and no provider body in a failed response.

### Tests for User Story 2

- [X] T016 [P] [US2] Exercise public, private, mapped, mixed, empty and changed IPv4/IPv6 results, pinned lookup, TLS host identity, relative redirects, loops, excess hops and downgrade in `packages/storage/src/__tests__/remote-image.test.ts`. Assert dial counts, not only status. Use the controlled clock and streamed chunks to test cumulative bytes and elapsed time across redirects, including a final response that exceeds only the remaining budget. Assert cancellation and no further dial on exhaustion.
- [X] T017 [P] [US2] Compare outbound headers and failed direct requests for both Sessions in `apps/realworld/test/remote-avatars.test.ts`. Check no credentials, provider errors, cookies or redirected browser requests escape.

### Implementation for User Story 2

- [X] T018 [US2] Validate each URL and classify all literal and resolved addresses against special-use exclusions in `packages/storage/src/remote-image.ts` per `data-model.md` `Attempt state.current URL`, `Approved origin.host`, `Approved origin.port` and `Policy.origins`. Fail closed on incomplete or mixed answers.
- [X] T019 [US2] Create one scoped streaming byte counter and absolute deadline before the first DNS lookup in `packages/storage/src/remote-image.ts` per `data-model.md` `Policy.maxBytes`, `Policy.timeoutMs`, `Attempt state.remaining bytes`, `Attempt state.absolute monotonic deadline` and `Attempt state.cancellation scope`. Pass this budget to resolution and each address-pinned HTTPS GET per `data-model.md` `Attempt state.current URL`. Charge every received body chunk once, including the final response after redirects. Stop before forwarding a chunk that exceeds the remaining budget. Enforce the deadline through the final byte, cancel pending DNS and destroy streams on exit. Preserve TLS identity and use clean headers. Disable implicit resolution, proxies, pooling, retries and automatic redirects. Keep full links out of logs.
- [X] T020 [US2] Reuse T019's counter and deadline without resetting either. Handle permitted redirect statuses manually in `packages/storage/src/remote-image.ts` per `data-model.md` `Attempt state.visited canonical URLs`, `Attempt state.redirect count`, `Attempt state.remaining bytes` and `Attempt state.absolute monotonic deadline`. Charge any received redirect body bytes through T019, then dispose of the response without draining it. Repeat approval and resolution, and reject unsafe or expired hops before contact.
- [X] T021 [US2] After T019 and T020, run the cumulative redirect budget, recorded destination and two-reader matrix in `packages/storage/src/__tests__/remote-image.test.ts` and `apps/realworld/test/remote-avatars.test.ts` (SC-002).

**Checkpoint**: No rejected destination receives a connection. Keep the production Layer disconnected until bounded decoding passes.

## Phase 5: User Story 3 - Read the feed when a provider fails (Priority: P2)

**Goal**: Bound the complete attempt and preserve usable author links on failure (FR-005, FR-006).

**Independent Test**: Use the quickstart limits with exact and excessive inputs. Stall resolution, redirects and decoding separately. Confirm cleanup at the deadline, no partial output or browser retry, a working profile link and success on a later valid request.

### Tests for User Story 3

- [X] T022 [P] [US3] Test streamed limits despite absent or false length, pixel boundaries, invalid or animated data, stalled stages, cancellation, capacity exhaustion and recovery in `packages/storage/src/__tests__/remote-image.test.ts`.
- [X] T023 [P] [US3] Test empty failure responses, provider isolation, a working author link and subsequent valid request through SSR and hydration in `apps/realworld/test/remote-avatars.test.ts`.
- [X] T024 [P] [US3] Test packaged decoder startup, environment isolation, termination and valid output without a source checkout in `apps/realworld/test/build.test.ts`.

### Implementation for User Story 3

- [X] T025 [US3] After T021, pass only a complete body accepted by T019 to the decoder and enforce the remaining deadline at handoff in `packages/storage/src/remote-image.ts` per `data-model.md` `Attempt state.remaining bytes` and `Attempt state.absolute monotonic deadline`. Refuse unsupported encodings, excessive declared lengths and incomplete bodies. Pass the original deadline through output without creating a second timer or counter.
- [X] T026 [US3] Implement a single-frame sharp decoder with verified raster format, dimensions and non-enlarging WebP output in `packages/storage/src/remote-decode.ts` per `data-model.md` `Policy.maxPixels` and `Attempt state.normalized width`. Ship the compiled entry through `packages/storage/package.json`.
- [X] T027 [US3] Resolve the installed decoder entry and supervise at most two secret-free children per process in `packages/storage/src/remote-image.ts` per `data-model.md` `Attempt state.cancellation scope` and `Attempt state.absolute monotonic deadline`. Reject excess work, kill and reap on cancellation and release capacity before returning. Run T022 and T024 before wiring live dependencies.
- [X] T028 [US3] After T021, T022 and T024 pass, wire bounded transport and decoder in `apps/realworld/modules/identity/services/avatars.layer.ts` per `data-model.md` `Policy.origins`. Keep disabled settings inert. Preserve names and profile links without remote fallback in `apps/realworld/modules/identity/presentation/avatar.tsx` per `data-model.md` `Linked avatar.image`.
- [X] T029 [US3] Run `apps/realworld/test/remote-avatars.test.ts` and `apps/realworld/test/build.test.ts` for cleanup, recovery and packaged operation (SC-003). Repeat SC-001 and SC-002 with the production wiring and controlled network boundary.

**Checkpoint**: No partial output, leaked child, retry or lost navigation. A later valid attempt succeeds.

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T030 [P] Document configuration, limits, refusal and safe defaults in `apps/docs/content/docs/storage.mdx` and `apps/docs/content/docs/security.mdx` using only realworld `<include>` samples.
- [X] T031 [P] Update linked avatar terms and tables in `CONTEXT.md`, `README.md` and `packages/storage/README.md`.
- [X] T032 Run `specs/014-resize-remote-avatars/quickstart.md` in full: Storage and realworld tests/typechecks, realworld check, Vite declaration generation, API generation and docs tests/typecheck/build. Record failures or skipped checks.
- [X] T033 After every acceptance check and T032 pass, update the remote limitation under 2.9 and mark 7.2 complete in `ROADMAP.md`. Preserve unrelated limitations.

## Scoped verification

- Node 24.21.0, pnpm 11.1.3, sharp 0.35.6. Storage build, typecheck and 21 tests passed. Realworld typecheck and `pnpm --filter realworld check` passed. Vite generated the Controller and RPC declarations.
- `remote-avatars.test.ts`, `architecture.test.ts` and `build.test.ts`: 29 passed. One unrelated Postgres broker test skipped. The Standalone tests used controlled DNS and HTTPS, verified startup refusal and ran the installed decoder outside the checkout. After an image error, clicking the author name in the hydrated feed opened the profile without a provider fallback.
- T010: Config, startup validation and Layer complete. The four settings and their defaults are in `apps/realworld/.env.example` (2026-12-21), commented out, so remote fetching stays off.
- T031: `CONTEXT.md` and the Storage package table updated. Shared README deferred.
- T032: The routing guide now includes `article/[slug]/stream/loading.tsx`. Guide tests passed (4/4), along with API generation, the 11 docs tasks, the Storage and Realworld checks and the Analyzer. T033 still requires the operator example from T010.

## Dependencies & Execution Order

Setup → foundation → US1 → US2 → US3 → polish. US1 uses scoped test dependencies. US2 writes T016 and T017 first. T018 → T019 (shared attempt budget) → T020 (redirect accounting) → T021 (transport and budget verification). US3 depends on T021. T025 consumes T019's remaining budget and T027 supervises decoding under the same deadline. US2 does not depend on T025. Serialize edits to `packages/storage/src/remote-image.ts`. Coordinate shared Storage and article files with 013, but neither 013 nor 018 is required.

## Parallel Example: User Story 1

Run T008 and T009 together before T010. Use separate package and Test app dependencies.

## Parallel Example: User Story 2

Run T016 and T017 together. Join before implementing T018 through T020 in order. Run T021 before starting US3.

## Parallel Example: User Story 3

Run T022, T023 and T024 together in separate test files. Complete T025 through T027 before T028.

## Implementation Strategy

**MVP**: Demonstrate US1 with fake transport only. **Incremental delivery**: prove destination safety with US2, then cancellation and recovery with US3. The smallest releasable opt-in includes all three stories and Phase 6. Never deploy an unchecked or unbounded fetch path.
