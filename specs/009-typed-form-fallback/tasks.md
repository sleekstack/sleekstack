# Tasks: Typed Form fallback and field errors

**Input**: `specs/009-typed-form-fallback/` on `effect-4`. **Prerequisites**: [plan](plan.md), [spec](spec.md), [research](research.md), [model](data-model.md), [contract](contracts/interface.md) and [quickstart](quickstart.md).

**Tests**: The constitution requires package and realworld coverage. Write each pair first. Confirm the new assertions fail for the intended reason before implementation. Rerun both suites at each checkpoint.

## Format: ID, parallel marker, story, action

`[P]` marks independent work within a phase. `[USn]` maps to the numbered story. Paths start at the repository root. Model citations use the exact field or descriptive label in the local `data-model.md`; a space in a label is not a proposed identifier.

## Phase 1: Setup (Shared Infrastructure)

No prior feature required. Supply ordered field decoding and private feedback to 010.

- [x] T001 Run the existing Form fallback and registration baselines and capture legacy redirect expectations in `packages/start/src/__tests__/rpc.test.ts`, `apps/realworld/test/no-script.test.ts`.

## Phase 2: Foundational (Blocking Prerequisites)

Complete these shared changes before starting any story.

- [x] T002 Add regression cases for origin, verb, method lookup, body cap, nested strings and void methods. Assert full paths, distinct reasons and zero calls for malformed or prototype paths, repeated leaves, both collision orders and multiple Schema errors in `packages/start/src/__tests__/rpc.test.ts`.
- [x] T003 Extract ordered pairs and reserved controls from the bounded URL-encoded POST after existing checks; preserve legacy routing. Build a null-prototype tree, reject unsafe paths, duplicates and collisions in either order, then decode once with the registered Schema. Preserve omissions, collect all distinct path/reason pairs without parsing messages and block invalid calls in `packages/start/src/wire.ts`. Apply `data-model.md` `Issue.path`; `data-model.md` `Issue.reason`; `data-model.md` `Submission.registered method id`; `data-model.md` `Submission.ordered name/string pairs`; `data-model.md` `Submission._next`.
- [x] T004 Define request-scoped typed feedback with an empty browser default and expose only browser-safe access in `packages/start/src/services.ts`, `packages/start/src/client.ts`, `packages/start/src/index.ts`. Apply `data-model.md` `Issue.path`; `data-model.md` `Issue.reason`; `data-model.md` `Attempt.allowed issues`; `data-model.md` `Attempt.optional form reason`.

**Checkpoint**: Build and pass T001–T002 before US1. Both feedback stories use the checked decoder from T003.

## Phase 3: User Story 1 - Correct a rejected registration (Priority: P1)

**Goal**: Show the exact rejected registration fields and accept one corrected submission (FR-001–005).

**Independent Test**: Start with an existing account. Disable JavaScript, submit its username and email with a distinct test password at `/register`, then retry with unused details. Expect two errors or only username, no write on failure, a blank password and one signed-in Home redirect on retry.

### Tests for User Story 1

- [x] T005 [P] [US1] Test method-scoped feedback projection, opaque local redirects, no entered values and unchanged legacy tags in `packages/start/src/__tests__/start.test.ts`.
- [x] T006 [P] [US1] Run both taken fields and username alone independently. For each, check exact errors, no encoded entries or writes, then one corrected retry with one account, a signed-in Home redirect and no stale feedback in `apps/realworld/test/no-script.test.ts`, `apps/realworld/test/identity.test.ts`.

### Implementation for User Story 1

- [x] T007 [US1] Add optional structured reasons at blank, taken and unique-conflict checks without changing REST messages or parsing strings in `apps/realworld/errors.ts`, `apps/realworld/modules/identity/services/identity.ts`, `apps/realworld/server/identity-api.rpc.ts`. Apply `data-model.md` `Issue.path`; `data-model.md` `Issue.reason`.
- [x] T008 [US1] Implement bounded single-use storage and issue an independent path-scoped HttpOnly SameSite proof with HTTPS protection; atomically match and consume before rendering, bypass shared reads and writes, set private, no-store for attempt and Session responses and clear proof on consumption or success in `packages/start/src/start.ts`, `packages/start/src/services.ts`, `packages/start/src/pageCache.ts`. Apply `data-model.md` `Attempt.random id`; `data-model.md` `Attempt.independent random browser proof digest`; `data-model.md` `Attempt.method`; `data-model.md` `Attempt.exact local destination path`; `data-model.md` `Attempt.expiry`.
- [x] T009 [US1] Bind formFeedback by method id, project only configured issues and restrict registration failure and success destinations without copying Referer queries in `packages/start/src/wire.ts`, `apps/realworld/server.ts`. Apply `data-model.md` `Submission._next`; `data-model.md` `Attempt.allowed issues`; `data-model.md` `Attempt.optional form reason`.
- [x] T010 [US1] Associate local messages with named fields using aria-describedby, clear transient markup on hydration and preserve the scripted action in `apps/realworld/modules/shared/field.tsx`, `apps/realworld/modules/shared/form.tsx`, `apps/realworld/app/_auth.tsx`. Apply `data-model.md` `Issue.path`; `data-model.md` `Issue.reason`.

**Checkpoint**: Run US1 independently with fresh data. Expect two errors or only username, no write on failure, a blank password and one signed-in Home redirect on retry.

## Phase 4: User Story 2 - Keep feedback private (Priority: P1)

**Goal**: Keep each failed attempt private, including before sign-in (FR-003–005).

**Independent Test**: Use two signed-out browsers. Submit a blank password in one and open the returned address in the other. Only the matching first return shows a password error. A copied URL, reload or fresh form is clean. Throttling produces only a form refusal.

### Tests for User Story 2

- [x] T011 [P] [US2] Test wrong proof and path, parallel consumption, expiry, eviction, supersession, hostile redirects and forged labels in `packages/start/src/__tests__/start.test.ts`.
- [x] T012 [P] [US2] For a blank password assert only a password error, no write and no raw or encoded entries in addresses. Retry once with valid details and assert one new account, a signed-in Home redirect and no old feedback (SC-001). Test copied links, fresh forms and Rate limit separately; compare two accounts and an anonymous reader before and after anonymous revalidation in `apps/realworld/test/no-script.test.ts`, `apps/realworld/test/page-cache.test.ts`.

### Implementation for User Story 2

- [x] T013 [US2] Enforce mismatch without consumption, replay rejection, oldest-first eviction, expiry and supersession; retain T008 cache and cookie protections on mismatch and replay in `packages/start/src/services.ts`, `packages/start/src/start.ts`, `packages/start/src/pageCache.ts`. Apply `data-model.md` `Attempt.expiry`; `data-model.md` `Attempt.method`; `data-model.md` `Attempt.exact local destination path`; `data-model.md` `Attempt.independent random browser proof digest`.
- [x] T014 [US2] Reject external explicit redirects, ignore forged registration tags and handle unknown paths and Rate limit without attributing them to inputs in `packages/start/src/wire.ts`, `apps/realworld/modules/shared/form.tsx`, `apps/realworld/app/_auth.tsx`. Apply `data-model.md` `Attempt.optional form reason`; `data-model.md` `Issue.path`.

**Checkpoint**: Run US2 independently with fresh data. Only the matching first return shows a password error. A copied URL, reload or fresh form is clean. Throttling produces only a form refusal.

## Phase 5: User Story 3 - Submit numbers and choices as intended (Priority: P2)

**Goal**: Make non-text conversions explicit and reject ambiguous input before dispatch (FR-001, FR-002, FR-005).

**Independent Test**: In Conduit, register the available username `007` and check its spelling. In package tests, submit a form with a declared count and checkbox alongside that text. Both valid choices deliver the expected number and boolean. All five invalid submissions invoke zero actions. Text stays unchanged.

### Tests for User Story 3

- [x] T015 [P] [US3] Specify expected inputs, results and call counts for a test method covering both valid choices, missing, blank, malformed, duplicate and unknown input, nested conflicts and unsafe keys in `packages/start/src/__tests__/rpc.test.ts`.
- [x] T016 [P] [US3] Verify 007, legacy login, comment and follow plus exactly one scripted registration and no server imports in browser code in `apps/realworld/test/no-script.test.ts`, `apps/realworld/test/auth.test.ts`, `apps/realworld/test/architecture.test.ts`.

### Implementation for User Story 3

- [x] T017 [US3] Define the fixture Schema with unchanged text, full decimal safe integers and an explicit on/omitted checkbox default in `packages/start/src/__tests__/rpc.test.ts`. Apply `data-model.md` `Submission.ordered name/string pairs`; `data-model.md` `Issue.path`; `data-model.md` `Issue.reason`.
- [x] T018 [US3] Register the fixture through the ordinary T003 path and capture typed arguments, invocation counts and structured errors without adding conversion rules to the transport in `packages/start/src/__tests__/rpc.test.ts`. Apply `data-model.md` `Issue.path`; `data-model.md` `Issue.reason`.

**Checkpoint**: Run US3 independently with fresh data. Both valid choices deliver the expected number and boolean. All five invalid submissions invoke zero actions. Text stays unchanged.

## Phase 6: Polish & Cross-Cutting Concerns

Complete after all three story checkpoints.

- [x] T019 Document explicit codecs and private registration feedback with realworld <include> samples only in `apps/docs/content/docs/forms.mdx`.
- [x] T020 Update terminology, README tables and any required app migration notes; regenerate API pages with `pnpm --filter docs generate:api` using the script and guidance in `CONTEXT.md`, `README.md`, `apps/docs/package.json`, `apps/docs/content/docs/upgrading.mdx`, `packages/start/README.md`.
- [x] T021 Run all scoped package, realworld, Analyzer check and docs commands plus every acceptance case; record failures and skips separately as specified in `AGENTS.md`, `specs/009-typed-form-fallback/quickstart.md`.
- [x] T022 Only after all checks pass, close 6.1 (2.8) and correct the original limitations in `ROADMAP.md`.

## Dependencies & Execution Order

**Phase dependencies**: Setup → Foundation → story checkpoints → Polish. No prior feature required. Supply ordered field decoding and private feedback to 010.

**User story dependencies**: Foundation → US1 → US2. US3 depends only on Foundation; run after US2 to avoid concurrent edits to no-script tests.

**Within each story**: Run the marked test-writing tasks together, then implement in ID order. Serialize edits to shared files. Rebuild upstream packages before downstream tests.

## Parallel Example: User Story 1

After the prerequisites for US1, write the package tests in T005 and the Conduit tests in T006 concurrently. Join before T007.

## Parallel Example: User Story 2

After the prerequisites for US2, write the package tests in T011 and the Conduit tests in T012 concurrently. Join before T013.

## Parallel Example: User Story 3

After the prerequisites for US3, write the package tests in T015 and the Conduit tests in T016 concurrently. Join before T017.

## Implementation Strategy

### MVP First (User Story 1)

Complete Phases 1–3 and stop for an isolated demonstration. Demonstrate both taken fields and a successful retry without exposing submitted values.

### Incremental Delivery

Validate US2 and US3 separately, then repeat earlier checks. Do not release the MVP before privacy, regression and documentation checks pass.
