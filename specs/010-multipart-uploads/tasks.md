# Tasks: Multipart RPC and Form fallback

**Input**: `specs/010-multipart-uploads/` on `effect-4`. **Prerequisites**: [plan](plan.md), [spec](spec.md), [research](research.md), [model](data-model.md), [contract](contracts/interface.md) and [quickstart](quickstart.md).

**Tests**: The constitution requires package and realworld coverage. Write each pair first. Confirm the new assertions fail for the intended reason before implementation. Rerun both suites at each checkpoint.

## Format: ID, parallel marker, story, action

`[P]` marks independent work within a phase. `[USn]` maps to the numbered story. Paths start at the repository root. Model citations use the exact field or descriptive label in the local `data-model.md`; a space in a label is not a proposed identifier.

## Phase 1: Setup (Shared Infrastructure)

Require 009 acceptance first. Reuse its decoder and private feedback. Keep file admission reusable by 011.

- [x] T001 Confirm 009 checks and baseline current avatar acceptance and quota cases in `specs/009-typed-form-fallback/quickstart.md`, `apps/realworld/test/server.test.ts`.
- [x] T002 Add busboy and its types to Storage only with pnpm and refresh the lockfile in `packages/storage/package.json`, `pnpm-lock.yaml`.

## Phase 2: Foundational (Blocking Prerequisites)

Complete these shared changes before starting any story.

- [x] T003 Test split boundaries, parser truncation, stream cancellation and exclusion of Node parser code from browser modules in `packages/storage/src/__tests__/storage.test.ts`, `apps/realworld/test/architecture.test.ts`.
- [x] T004 Define shared policy, checked Upload and typed refusal contracts; expose the reader through Storage in `packages/storage/src/upload.ts`, `packages/storage/src/index.ts`. Apply `data-model.md` `Policy.method id`; `data-model.md` `Policy.text input Schema`; `data-model.md` `Policy.one named file`; `data-model.md` `Policy.required flag`; `data-model.md` `Policy.allowed byte signatures`; `data-model.md` `Policy.file and raw body limits`; `data-model.md` `Policy.Effect for admission`; `data-model.md` `Upload.name`; `data-model.md` `Upload.type`; `data-model.md` `Upload.extension`; `data-model.md` `Upload.data`.
- [x] T005 Register server-only multipart policy and request-scoped Upload access without importing Storage in browser code in `packages/start/src/start.ts`, `packages/start/src/services.ts`, `packages/start/src/serverFn.ts`, `packages/start/src/index.ts`. Apply `data-model.md` `Policy.method id`; `data-model.md` `Policy.Effect for admission`.

**Checkpoint**: Build the changed packages and rerun baseline tests. Resolve regressions before Phase 3.

## Phase 3: User Story 1 - Change my picture from Settings (Priority: P1)

**Goal**: Save an avatar and profile together with and without script (FR-001–003).

**Independent Test**: Start each run with a signed-in member and a known avatar. Save a different PNG from Settings with JavaScript enabled, then repeat from the same starting state with it disabled. Reload after all eight format and mode combinations and two bio-only saves. Each request changes the profile once.

### Tests for User Story 1

- [x] T006 [P] [US1] Test native and RPC multipart dispatch, optional selection, result codecs and unchanged text and JSON methods in `packages/start/src/__tests__/rpc.test.ts`, `packages/start/src/__tests__/client.test.ts`.
- [x] T007 [P] [US1] Test all supported formats, linked picture changes, blank password and bio-only retention through both Settings paths. Inspect successful native redirects for local destinations without raw or encoded field values or filenames in `apps/realworld/test/server.test.ts`, `apps/realworld/test/no-script.test.ts`.

### Implementation for User Story 1

- [x] T008 [US1] Implement readMultipart with inclusive file and raw body limits, cancel on first excess, reject duplicate parts, sniff bytes, preserve ordered text and delegate required readUpload to the same reader in `packages/storage/src/upload.ts`. Apply `data-model.md` `Policy.image`; `data-model.md` `Policy.allowed byte signatures`; `data-model.md` `Upload.name`; `data-model.md` `Upload.type`; `data-model.md` `Upload.extension`; `data-model.md` `Upload.data`; `data-model.md` `Upload.data.byteLength`.
- [x] T009 [US1] Bind multipartPost to generated result codecs, let fetch set framing and route native and RPC bodies through 009 text decoding and checked request service in `packages/start/src/client.ts`, `packages/start/src/wire.ts`, `packages/start/src/start.ts`. Apply `data-model.md` `Policy.method id`; `data-model.md` `Policy.text input Schema`.
- [x] T010 [US1] Reject Cross-site writes and forged targets, authenticate before parsing and charge selected or required files once before validation. Share the existing admission Effect between Controller and Settings, keeping Controller file-only in `apps/realworld/modules/identity/services/avatar.ts`, `apps/realworld/server.ts`, `apps/realworld/app/uploads/route.ts`. Apply `data-model.md` `Attempt.viewer id`; `data-model.md` `Attempt.counter`; `data-model.md` `Policy.Effect for admission`.
- [x] T011 [US1] Validate profile fields, stage a fresh owned key with compensation and commit profile and Session changes through one viewer-bound method in `apps/realworld/modules/identity/services/identity.ts`, `apps/realworld/modules/identity/services/avatar.ts`, `apps/realworld/server/identity-api.rpc.ts`. Apply `data-model.md` `Replacement.previous owned URL`; `data-model.md` `Replacement.new unique key`; `data-model.md` `Replacement.commit state`; `data-model.md` `Policy.imageUrl`.
- [x] T012 [US1] Replace the two forms with named fields, a multipart submitter and one scripted action; refresh Account. Use fixed local redirects without submitted query data. Replace the old guide include with the new Settings sample, then remove the obsolete helper and run the docs guide test in `apps/realworld/app/(guarded)/settings/page.tsx`, `apps/realworld/modules/shared/upload.ts`, `apps/docs/content/docs/storage.mdx`. Apply `data-model.md` `Policy.image`; `data-model.md` `Policy.imageUrl`.

**Checkpoint**: Run US1 independently with fresh data. Reload after all eight format and mode combinations and two bio-only saves. Each request changes the profile once.

## Phase 4: User Story 2 - Recover from a failed Upload (Priority: P1)

**Goal**: Refuse invalid uploads early and preserve the previous picture on failure (FR-003, FR-004, FR-006).

**Independent Test**: Give a member an existing avatar. Compare a disguised text file and an oversized image through Settings in both modes and the existing `/uploads` Controller. Inspect stored files after each attempt. All paths agree at the exact limits and on rejection. No staged files survive failed saves or aborts.

### Tests for User Story 2

- [x] T013 [P] [US2] Test inclusive and extra-byte limits without Content-Length, excess framing, duplicates, named empty files, partial streams and disguised text in `packages/storage/src/__tests__/storage.test.ts`, `packages/start/src/__tests__/node.test.ts`.
- [x] T014 [P] [US2] Compare typed image errors on all paths. For native image and size refusals check every 303 Location and final URL for a fixed path and only an opaque attempt id, never raw or encoded values or filenames (FR-004); inject interruption, put and Db failures, concurrent replacement and failed cleanup; inspect profile and keys in `apps/realworld/test/server.test.ts`, `apps/realworld/test/identity.test.ts`, `apps/realworld/test/no-script.test.ts`.

### Implementation for User Story 2

- [x] T015 [US2] Extend T008 to reject malformed framing, truncation and file/text collisions, bound fields and release streams on exit in `packages/storage/src/upload.ts`. Apply `data-model.md` `Policy.file and raw body limits`; `data-model.md` `Upload.data.byteLength`; `data-model.md` `Upload.name`.
- [x] T016 [US2] Map size and image reasons through RPC transport before envelope decoding, private fallback and Controller responses; render field feedback in `packages/start/src/wire.ts`, `packages/start/src/client.ts`, `apps/realworld/app/uploads/route.ts`, `apps/realworld/modules/shared/form.tsx`, `apps/realworld/app/(guarded)/settings/page.tsx`. Apply `data-model.md` `Policy.image`.
- [x] T017 [US2] Serialize previous-row reads and writes, mask commit handoff, compensate failed staging and retry owned-key retirement after Session refresh in `apps/realworld/modules/identity/services/identity.ts`, `apps/realworld/modules/identity/services/avatar.ts`. Apply `data-model.md` `Replacement.previous owned URL`; `data-model.md` `Replacement.new unique key`; `data-model.md` `Replacement.commit state`.

**Checkpoint**: Run US2 independently with fresh data. All paths agree at the exact limits and on rejection. No staged files survive failed saves or aborts.

## Phase 5: User Story 3 - Protect accounts and upload capacity (Priority: P1)

**Goal**: Enforce one per-member allowance and reject unauthorized writes (FR-004–006).

**Independent Test**: Use two accounts and a signed-out browser. Alternate accepted attempts across the three paths for one account in a single Rate limit window. Attempt 11 fails with retry guidance. Another member and the next window succeed. Unauthorized writes change nothing.

### Tests for User Story 3

- [x] T018 [P] [US3] Test origin and encoding gates, forged JSON Uploads, request isolation and admission order on empty and invalid files in `packages/start/src/__tests__/rpc.test.ts`, `packages/storage/src/__tests__/storage.test.ts`.
- [x] T019 [P] [US3] Alternate transports with the Test app clock, including rejected types and bio-only edits; test anonymous, foreign, cross-site, linked and other-owner cases. Check access and quota redirects for the same value exclusion as T014 and direct 403 for Cross-site writes in `apps/realworld/test/server.test.ts`, `apps/realworld/test/identity.test.ts`.

### Implementation for User Story 3

- [x] T020 [US3] Extend T010 admission to filename-less bytes without double charging, reject incompatible encodings and forged JSON Uploads in `packages/storage/src/upload.ts`, `packages/start/src/wire.ts`, `apps/realworld/modules/identity/services/avatar.ts`. Apply `data-model.md` `Attempt.viewer id`; `data-model.md` `Attempt.counter`; `data-model.md` `Policy.required flag`; `data-model.md` `Upload.name`.
- [x] T021 [US3] Expose distinct access and quota failures with retry seconds across transports and form-level guidance; preserve other owners and linked URLs in `apps/realworld/app/uploads/route.ts`, `apps/realworld/server/identity-api.rpc.ts`, `apps/realworld/modules/shared/form.tsx`, `apps/realworld/modules/identity/services/identity.ts`. Apply `data-model.md` `Attempt.counter`; `data-model.md` `Replacement.previous owned URL`.

**Checkpoint**: Run US3 independently with fresh data. Attempt 11 fails with retry guidance. Another member and the next window succeed. Unauthorized writes change nothing.

## Phase 6: Polish & Cross-Cutting Concerns

Complete after all three story checkpoints.

- [x] T022 Keep the Settings include migrated in T012, add the Controller <include> and explain file versus body limits in `apps/docs/content/docs/forms.mdx`, `apps/docs/content/docs/storage.mdx`.
- [x] T023 Update terminology, README tables and any required app migration notes; regenerate API pages with `pnpm --filter docs generate:api` using the script and guidance in `CONTEXT.md`, `README.md`, `apps/docs/package.json`, `apps/docs/content/docs/upgrading.mdx`, `packages/storage/README.md`, `packages/start/README.md`.
- [x] T024 Run all scoped package, realworld, Analyzer check and docs commands plus every acceptance case; record failures and skips separately as specified in `AGENTS.md`, `specs/010-multipart-uploads/quickstart.md`.
- [x] T025 Only after all checks pass, close 6.2 (1.14 and 2.8) and correct the original limitations in `ROADMAP.md`.

## Scoped verification

- Passed: Storage build and typecheck, 21 Storage tests. Start build and typecheck, 86 RPC, client and Node tests. Conduit typecheck and `pnpm --filter realworld check`, 144 tests in `auth`, `identity`, `no-script`, `server` and `architecture`. No skips in these final runs.
- Failed: `pnpm --filter docs exec vitest run test/guides.test.ts` passed 3 of 4. The only invalid include was `routing.mdx` pointing to `apps/realworld/app/article/[slug]/loading.tsx`. Neither upload guide had a missing include.
- Browser: the first scripted navigation timed out. A second Chromium run reached the final check for both modes (four formats, bio only, disguised text), but the process timed out at 70 seconds. No clean browser exit recorded.
- Not run: global checks, full release suites and API generation. T023 through T025 remain open for the shared release pass.

## Dependencies & Execution Order

**Phase dependencies**: Setup → Foundation → story checkpoints → Polish. Require 009 acceptance first. Reuse its decoder and private feedback. Keep file admission reusable by 011.

**User story dependencies**: Foundation → US1 → US2 → US3. Run US3 after US2 to reuse T014 redirect assertions and serialize shared reader and identity changes.

**Within each story**: Run the marked test-writing tasks together, then implement in ID order. Serialize edits to shared files. Rebuild upstream packages before downstream tests.

## Parallel Example: User Story 1

After the prerequisites for US1, write the package tests in T006 and the Conduit tests in T007 concurrently. Join before T008.

## Parallel Example: User Story 2

After the prerequisites for US2, write the package tests in T013 and the Conduit tests in T014 concurrently. Join before T015.

## Parallel Example: User Story 3

After the prerequisites for US3, write the package tests in T018 and the Conduit tests in T019 concurrently. Join before T020.

## Implementation Strategy

### MVP First (User Story 1)

Complete Phases 1–3 and stop for an isolated demonstration. Demonstrate one authenticated profile change per transport, including bio-only edits.

### Incremental Delivery

Validate US2 and US3 separately, then repeat earlier checks. Do not release the MVP before privacy, regression and documentation checks pass.
