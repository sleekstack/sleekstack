# Tasks: Runtime Public variables

**Input**: `specs/018-runtime-public-values` on `effect-4`. See [plan](plan.md), [spec](spec.md), [research](research.md), [data model](data-model.md), [contract](contracts/interface.md) and [verification](quickstart.md).

Repository-relative paths. Write the package and realworld tests first. Confirm the new cases fail for the intended reason, then implement and rerun. [P] marks independent work within a group. Model citations use the exact entity and field wording from the linked prose definitions.

## Phase 1: Setup (Shared Infrastructure)

**Dependencies**: 8.1 extends 2.13. No feature prerequisite. Expose the declaration and transfer mechanism to 017. Do not implement domain routing here.

- [X] T001 Prepare one build with isolated process, database and Mail directories and asset hash checks in `apps/realworld/test/build.test.ts`

## Phase 2: Foundational (Blocking Prerequisites)

Complete these tasks before starting any story.

- [X] T002 Test declaration decoding, invalid selection and key-only failures in `packages/start/src/__tests__/start.test.ts` and guard server-only imports in `apps/realworld/test/architecture.test.ts`
- [X] T003 Implement explicit declarations and server-only SLEEK_RUNTIME_PUBLIC selection using Effect Config in `packages/start/src/publicValues.ts` and export via `packages/start/src/index.ts` (`data-model.md` `Declaration.exact public name`) (`data-model.md` `Declaration.explicit Vite build literal`) (`data-model.md` `Declaration.default`) (`data-model.md` `Declaration.decoder`) (`data-model.md` `Selection.server-only comma-separated list`) (`data-model.md` `Selection.declared PUBLIC_ names`)
- [X] T004 Validate the selected origin and resolve an immutable snapshot or a typed sanitized error before service startup in `packages/start/src/publicValues.ts` (`data-model.md` `Public origin.normalized absolute HTTP(S) origin`) (`data-model.md` `Public origin.optional port`) (`data-model.md` `Configuration failure.key`) (`data-model.md` `Configuration failure.reason`) (`data-model.md` `Deployment snapshot.immutable effective values`) (`data-model.md` `Deployment snapshot.selected-only transfer record`)

## Phase 3: User Story 1 - Follow links to the right site (Priority: P1) MVP

**Goal**: Use one deployment origin for Mail, Metadata and navigation (FR-001–002).

**Independent Test**: Run unchanged assets at east.example and west.example. Inspect reset Mail, canonical, og:url, og:image and the browser destination for River on both. Alter Host and verify no change.

### Tests for User Story 1

- [X] T005 [P] [US1] Test startup ordering for the web server and CLI Mail work in `packages/cli/src/__tests__/commands.test.ts`
- [X] T006 [P] [US1] Test both launches and compare asset hashes in `apps/realworld/test/build.test.ts` plus captured recovery links in `apps/realworld/test/mail.test.ts`
- [X] T007 [P] [US1] Test direct head links and browser navigation from the transferred document in `apps/realworld/test/site-files.test.ts` and `apps/realworld/test/article.test.ts`
- [X] T008 [P] [US1] Test inert document transfer and client decoding in `packages/start/src/__tests__/node.test.ts` and `packages/start/src/__tests__/client.test.ts`

### Implementation for User Story 1

- [X] T009 [US1] Declare PUBLIC_CONDUIT_URL and its build fallback in `apps/realworld/modules/shared/site.ts` and bind conduitConfig.url in `apps/realworld/modules/shared/services/config.ts` for `apps/realworld/modules/identity/services/recovery.tsx` (`data-model.md` `Declaration.explicit Vite build literal`) (`data-model.md` `Declaration.default`) (`data-model.md` `Public origin.normalized absolute HTTP(S) origin`)
- [X] T010 [US1] Resolve once before web, Worker and CLI startup in `packages/cli/src/commands.ts` and `apps/realworld/server.ts` and check transport pin agreement. (`data-model.md` `Deployment snapshot.immutable effective values`) (`data-model.md` `Configuration failure.reason`)
- [X] T011 [US1] Expose optional selected data through `packages/start/src/start.ts` and insert escaped inert JSON outside the mount in `packages/start/src/node.ts` and `apps/realworld/dev.ts` after cache lookup. (`data-model.md` `Deployment snapshot.selected-only transfer record`)
- [X] T012 [US1] Decode declared keys before startRouter in `packages/start/src/client.ts` and `apps/realworld/main.tsx` and supply the effective site Layer to `apps/realworld/app/article/[slug]/_metadata.ts` (`data-model.md` `Deployment snapshot.immutable effective values`) (`data-model.md` `Deployment snapshot.selected-only transfer record`)

**Checkpoint**: Run the US1 tests and repeat the independent test without relying on data from another story.

## Phase 4: User Story 2 - Control what readers can see (Priority: P1)

**Goal**: Limit runtime disclosure and preserve default build behavior (FR-001, FR-003–004).

**Independent Test**: Compare default and selected launches. Search all responses and assets for secret and unselected sentinels. Reject private, missing and malformed selections before Mail or listening without exposing values.

### Tests for User Story 2

- [X] T013 [P] [US2] Test empty transfer omission, script delimiters and invalid payloads in `packages/start/src/__tests__/node.test.ts` and `packages/start/src/__tests__/client.test.ts`
- [X] T014 [P] [US2] Test default Mail and links, runtime sentinels, nonzero invalid boots and both output streams in `apps/realworld/test/build.test.ts`
- [X] T015 [P] [US2] Compare Ada, Ben and anonymous HTML and Loader data before and after revalidation in `apps/realworld/test/page-cache.test.ts` including private, no-store and zero Session cache operations
- [X] T016 [P] [US2] Verify browser environment restrictions remain active in `packages/ui-vite/src/__tests__/server-services.test.ts`

### Implementation for User Story 2

- [X] T017 [US2] Reject undeclared or malformed transfer data before hydration in `packages/start/src/client.ts` and omit empty transfers in `packages/start/src/node.ts` (`data-model.md` `Deployment snapshot.selected-only transfer record`)
- [X] T018 [US2] Keep deployment origins separate in `packages/start/src/pageCache.ts` without caching the transfer record. Retain anonymous revalidation and neutral invalidation. (`data-model.md` `Public origin.normalized absolute HTTP(S) origin`)
- [X] T019 [US2] Handle startup failures with sanitized diagnostics and nonzero exit in `packages/cli/src/commands.ts` and document opt-in and transport pin handling in `apps/realworld/Dockerfile` (`data-model.md` `Configuration failure.key`) (`data-model.md` `Configuration failure.reason`) (`data-model.md` `Selection.declared PUBLIC_ names`)

**Checkpoint**: Run the US2 tests and repeat the independent test without relying on data from another story.

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T020 Update `apps/docs/content/docs/config.mdx` and `apps/docs/content/docs/deploy.mdx` with realworld <include> samples only. Document required migrations in `apps/docs/content/docs/upgrading.mdx`
- [X] T021 Update the Public variable definition in `CONTEXT.md` and the tables in `README.md` `apps/realworld/README.md` `packages/start/README.md` `packages/cli/README.md`
- [X] T022 Regenerate API pages with pnpm --filter docs generate:api from `apps/docs/package.json` and let Vite generate declarations. Verify guide includes in `apps/docs/test/guides.test.ts`
- [X] T023 Run all focused, package, realworld, Analyzer and docs checks in `specs/018-runtime-public-values/quickstart.md` and record any failures or skips. Only after all checks pass, update the item and original limitation in `ROADMAP.md`

## Dependencies & Execution Order

Setup → Foundation → US1 → US2 (reuse the built artifact and deployment resolver) → Polish. Serialize edits to shared files. Reuse the same anonymous variant (configured origin, locale, localized pathname and ordered query) for 020 refresh, 021 stream completion and 022 export. Invalidate by locale-neutral path across all variants.

## Parallel Example: User Story 1

After the story prerequisites, run T005 and T006 in parallel. They cover separate files. Finish all story tests before implementation.

## Parallel Example: User Story 2

After the story prerequisites, run T013 and T014 in parallel. They cover separate files. Finish all story tests before implementation.

## Implementation Strategy

**MVP**: Complete phases 1–3 and verify US1 independently. Use one deployment origin for Mail, Metadata and navigation (FR-001–002). This checkpoint is not release approval.

**Incremental delivery**: Follow the dependency order above. Run each independent test and repeat earlier checks after integration. Do not release until all P1 stories and privacy checks pass.
