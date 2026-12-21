---
description: 'Implementation tasks for Model field types and field rules'
---

# Tasks: Model field types and field rules

**Input**: [Plan](plan.md), [spec](spec.md), [research](research.md), [data model](data-model.md), [contract](contracts/model-fields.md), and [quickstart](quickstart.md).

**Tests**: The spec requires package and Conduit tests. Write each story's tests first and confirm that the new cases fail for the intended reason before implementing. Keep existing tests in place.

## Format: `[ID] [P?] [Story?] Description`

Paths start at the repository root. `[P]` marks independent tasks within the explicit groups below. A story may start its tests before earlier integration finishes only when those tests do not need the earlier story's new API or fixtures. Do not hand-edit generated files.

## Phase 1: Setup

- [x] T001 Build workspace dependencies and run the existing Model, Record, Start, and Conduit release checks in `specs/038-model-fields/quickstart.md`, excluding the not-yet-built upgrade scenario; record baseline failures or skips separately in that file.
- [x] T002 Provision a separate disposable Postgres database for the populated upgrade in `.github/workflows/ci.yml` and pass and hash `CONDUIT_FIELD_TEST_POSTGRES_URL` in `turbo.json`; keep the default local suite runnable on SQLite and keep the upgrade fixture separate from globally migrated test databases.

## Phase 2: Foundational

**Purpose**: Give write checks, app values, and DDL separate places without changing an existing Model's contract.

- [x] T003 Add compatibility fixtures for existing declarations, read/insert/update optionality, and snapshot serialization in `packages/model/src/__tests__/model.test.ts` and `packages/model/src/__tests__/migrations.test.ts`.
- [x] T004 Separate Field app Schema and runtime metadata from DDL-only metadata in `packages/model/src/index.ts` and `packages/model/src/migrations.ts`; derive read and operation-specific write Schemas without changing existing defaults, nullability, types, or snapshots (FR-003, FR-008, FR-010).

**Checkpoint**: Existing Model declarations and generated DDL pass without edits to app code.

## Phase 3: User Story 1 - Refuse a bad title everywhere (P1, MVP)

**Goal**: Declare article and comment rules once, report all invalid fields, and keep old rows and incomplete Saved drafts usable.

**Independent test**: Submit titles of 0, 1, 200, and 201 code units through the hydrated editor, rendered native new-article form, and REST. Compare the verdicts, including German messages and multiple field failures. Open, list, and edit an older article without resubmitting its invalid title; then verify an explicit resubmission fails. Reopen an incomplete Saved draft after a failed publish.

### Tests for User Story 1

- [x] T005 [P] [US1] Test inclusive bounds, nonblank checks, patterns, custom checks, messages, nullable values, and defaults in `packages/model/src/__tests__/model.test.ts`; in `packages/model/src/__tests__/repository.test.ts`, verify reads and filters still accept legacy values, default writes fail as defects before SQL, partial writes skip untouched fields, and own Kysely writes bypass rules.
- [x] T006 [P] [US1] Test Serializer create and partial validation, aggregated field paths, and exclusions in `packages/record/src/__tests__/serializer.test.ts`; cover Record Type inheritance, explicit replacements, old optionality, and independent Draft schemas in `packages/record/src/__tests__/define-record.test.ts`.
- [x] T007 [P] [US1] Test Collection Controller create and Detail Controller update field-error projection and refusal before a Repository write in `packages/start/src/__tests__/action-set.test.ts`, using structural field Schema fixtures without adding a Model package import.
- [x] T008 [P] [US1] Add hydrated editor tests for title boundaries including emoji, field-local messages in English and German, body-only edits of a legacy article, and intact Saved drafts after failed publish in `apps/realworld/test/article.test.ts`.
- [x] T009 [P] [US1] Add REST and rendered native-form parity tests in `apps/realworld/test/server.test.ts`: test title boundaries, mixed Record Type and Model errors, no mutation or Draft consumption on failure, explicit legacy-title refusal, and private localized feedback with revision and tag round-trip on success. Cover unchanged comment blank validation in `apps/realworld/test/comments.test.ts`.

### Implementation for User Story 1

- [x] T010 [US1] Implement field rule options and checked insert/partial update Schemas in `packages/model/src/index.ts` per [Field rule](data-model.md#field-rule); keep read and filter Schemas free of rules. In `packages/model/src/server.ts`, keep default write failures as defects before SQL without applying rules to `run` (FR-002, FR-003, FR-005).
- [x] T011 [US1] Use Model write checks in Serializer input and partial Schemas in `packages/record/src/serializer.ts`; add the structural `serializer` option to `packages/record/src/define-record.ts` without changing allowlists, read projections, explicit overrides, operation optionality, or Draft validation (FR-004, FR-010).
- [x] T012 [US1] Update `apps/realworld/modules/shared/models.ts` and replace duplicated Record Type checks in `apps/realworld/modules/articles/domain/record.ts` and `apps/realworld/modules/comments/domain/record.ts`; apply the [data-model.md row rules](data-model.md#conduit-rows) for `ArticleModel.title`, `ArticleModel.description`, `ArticleModel.body`, and `CommentModel.body` only (FR-009, SC-004).
- [x] T013 [US1] Validate mapped Model fields and merge independent Record Type and Model failures before persistence in `apps/realworld/modules/articles/services/articles.ts`, `apps/realworld/modules/comments/services/comments.ts`, and `apps/realworld/errors.ts`; prefer the Record message for the same invalid field, keep existing REST messages and shapes, and expose the internal title-length reason (FR-005, FR-009).
- [x] T014 [US1] Build the publish edit patch from the published article loaded into the editor in `apps/realworld/app/(guarded)/editor/_editor.tsx`; validate only supplied changes, keep autosave on the complete Draft, and render distinct, associated blank and overlong messages using `apps/realworld/modules/shared/form.tsx` and `apps/realworld/app/_messages.ts` (SC-001, SC-002).
- [x] T015 [US1] Add the native new-article method and private feedback projection in `apps/realworld/server/articles-api.rpc.ts`; decode `tagListJson` and the optional Saved draft reference per [contract](contracts/model-fields.md#cli-and-conduit), then delegate to the same publish Service with its viewer and revision checks.
- [x] T016 [US1] Connect the rendered new-article form in `apps/realworld/app/(guarded)/editor/_editor.tsx` to the native method with the named fields and hidden values in the [contract](contracts/model-fields.md#cli-and-conduit); render its locale-specific feedback without imposing a `maxlength` that would hide the refusal.
- [x] T017 [US1] Run the focused Model, Record, Start, and Conduit story checks from `specs/038-model-fields/quickstart.md`; record the parity, legacy read and edit, Draft, and no-mutation results before starting datatype changes.

## Phase 4: User Story 2 - Keep dates and lists as what they are (P1)

**Goal**: Return app values from queries on both Dialects and migrate populated comments and Saved drafts without changing their public values.

**Independent test**: Apply the new Migration to a disposable database at `0007` on each Dialect. Compare exact REST comment timestamps, chronological order, related IDs, and ordered tag values. Verify that a noncanonical date or corrupt tag list stops the upgrade, and that default and own queries return the same app value types.

### Tests for User Story 2

- [x] T018 [P] [US2] Add Schema and type checks for the three [field types](data-model.md#field-types) in `packages/model/src/__tests__/model.test.ts`, including invalid dates, runtime shape checks, omission vs null, and typed defaults. Extend `apps/realworld/test/architecture.test.ts` to verify the shared field path imports no database driver or server-only Repository code.
- [x] T019 [P] [US2] Add dual-Dialect codec contract tests in `packages/model/src/__tests__/field-codecs.test.ts`, following the transaction-scoped Postgres fixture pattern in `packages/model/src/__tests__/repository.test.ts`; cover native and own queries, catalog requirements, missing metadata, joins/aliases, nulls, equality bindings, upserts, returned columns, millisecond order, and redacted corrupt-row defects.
- [x] T020 [P] [US2] Add Migration generator assertions in `packages/model/src/__tests__/migrations.test.ts` for create/add DDL, the manual type-change path, correctly escaped literal defaults, and no snapshot or DDL changes from rule-only edits (FR-008).
- [x] T021 [P] [US2] Create the shared populated SQLite/Postgres test in `apps/realworld/test/model-fields-migration.test.ts`; seed with the legacy Migrations, check exact REST dates, tag and key preservation, typed columns, repeat boot, and atomic refusal for invalid dates, noncanonical dates, and bad tag shapes (SC-003).
- [x] T022 [P] [US2] Test Conduit comment selections and Saved draft upserts on both Dialects in `apps/realworld/test/article-persistence.test.ts`; use quoted, emoji, and empty tags, and compare selected values with default Repository results. Verify the migrated date and tag column types in `apps/realworld/test/models.test.ts` (FR-006, SC-004).

### Implementation for User Story 2

- [x] T023 [US2] Add driver-free `field.datetime`, `field.boolean`, and `field.json` with typed defaults, nullability, and app Schemas in `packages/model/src/index.ts` per [data-model.md field types](data-model.md#field-types); preserve codec identity in the `Database` column types (FR-001, FR-007, FR-010).
- [x] T024 [US2] Implement server-only Dialect encoding and decoding in `packages/model/src/field-codecs.ts`; use the [field representation and nullable semantics](data-model.md#field-types) and report invalid stored values without exposing their payloads (FR-006, FR-007).
- [x] T025 [US2] Adapt bindings and projection results in `packages/model/src/server.ts` from the Kysely operation tree. Require runtime Models metadata for typed foreign codec columns, fail before SQL if required metadata is missing, and preserve the `Db` transaction, aliases, camelCase keys, and opaque SQL behavior per [contract](contracts/model-fields.md#serializer-record-type-and-repository) (FR-006, FR-010).
- [x] T026 [US2] Emit the new Dialect types and literal defaults in `packages/model/src/migrations.ts`; retain the existing `make:migration` options and manual type-change path and keep rules and shape Schemas out of snapshots (FR-008).
- [x] T027 [US2] In `apps/realworld/modules/shared/models.ts`, convert `CommentModel.createdAt`, `CommentModel.updatedAt`, and `DraftModel.tagList` using their [data-model.md row definitions](data-model.md#conduit-rows); leave other dates and public REST Schemas unchanged.
- [x] T028 [US2] Pass the shared runtime Models catalog to the typed Repositories in `apps/realworld/modules/articles/services/article-repository.ts`, `apps/realworld/modules/articles/services/draft-repository.ts`, `apps/realworld/modules/comments/services/comment-repository.ts`, `apps/realworld/modules/identity/services/user-repository.ts`, and `apps/realworld/modules/identity/services/follow-repository.ts`; keep the comment join and Saved draft conflict update on `run` and remove assumptions about storage representations.
- [x] T029 [US2] Remove Service-level JSON parsing and stringification for `DraftModel.tagList` from `apps/realworld/modules/articles/services/drafts.ts`; use its [data-model.md value](data-model.md#conduit-rows) for reads, empty drafts, and both insert and conflict-update inputs (SC-004).
- [x] T030 [US2] Create `apps/realworld/modules/shared/services/migrations/0008_model_fields.ts` and refresh `apps/realworld/modules/shared/services/migrations/models.json` through the Migration workflow. Apply the [data-model.md migration states](data-model.md#migration-states) to `CommentModel.createdAt`, `CommentModel.updatedAt`, and `DraftModel.tagList`: preflight before changes, preserve REST timestamps and keys, keep SQLite text storage, and cast Postgres columns explicitly. Do not change `0001` through `0007` or deploy `0008` before US3.
- [x] T031 [US2] Run the field codec and populated upgrade checks from `specs/038-model-fields/quickstart.md` on both Dialects and record the results. At this checkpoint, compare comment and draft values independently of the digest assertions added in US3.

## Phase 5: User Story 3 - Stop the weekly digest (P2)

**Goal**: Persist a private viewer preference, honor its default for existing Accounts, and stop queued mail when the viewer opts out before the send decision.

**Independent test**: Use two Accounts following the same author. Clear the first Account's checkbox through both the hydrated and native Settings forms and reload. The first Account stays off, the second keeps its own preference, signed-out access is refused, and public REST user data is unchanged. Check one mail sends, including when a Job for the opted-out Account was queued before the change.

### Tests for User Story 3

- [x] T032 [P] [US3] Test hydrated and native Settings saves in `apps/realworld/test/identity.test.ts` and `apps/realworld/test/server.test.ts`, including two Accounts, signed-out requests, explicit unchecked value vs old-form omission, malformed or duplicate controls, unchanged REST data, and private cache headers on the document and preference RPC.
- [x] T033 [P] [US3] Extend the existing schedule and mail test in `apps/realworld/test/mail.test.ts`: assert one send for two following Accounts, run a Job queued before opt-out, pause it before the final recipient lookup, and verify that re-enabling restores eligibility.
- [x] T034 [P] [US3] Add existing Account default and boolean type checks to `apps/realworld/test/model-fields-migration.test.ts` and `apps/realworld/test/models.test.ts` for both Dialects (SC-005).

### Implementation for User Story 3

- [x] T035 [US3] Declare `UserModel.weeklyDigest` in `apps/realworld/modules/shared/models.ts` per its [data-model.md row definition](data-model.md#conduit-rows), without adding it to the shared Account or public REST projection (FR-001).
- [x] T036 [US3] Finish the unreleased `apps/realworld/modules/shared/services/migrations/0008_model_fields.ts` with the `UserModel.weeklyDigest` addition from [data-model.md](data-model.md#conduit-rows); generate the DDL and final `apps/realworld/modules/shared/services/migrations/models.json` in a disposable copy if needed, fold the generated addition into `0008`, and keep only one release Migration.
- [x] T037 [US3] Implement viewer-only preference read and write in `apps/realworld/modules/identity/services/identity.ts`, `apps/realworld/modules/identity/services/user-repository.ts`, and `apps/realworld/server/identity-api.rpc.ts`; decode the existing multipart Settings form per [contract](contracts/model-fields.md#cli-and-conduit), and mark the Settings and preference responses private in `apps/realworld/middleware.ts`.
- [x] T038 [US3] Use the private preference in `apps/realworld/modules/shared/loaders.ts` and `apps/realworld/app/(guarded)/settings/page.tsx`; use a labeled native checkbox and separate presence marker for both submission modes, keep the preference out of the root viewer Loader, and add English and German labels in `apps/realworld/app/_messages.ts`.
- [x] T039 [US3] Filter dispatch eligibility in `apps/realworld/modules/identity/services/follow-repository.ts`, and read the recipient and current preference together immediately before transport in `apps/realworld/modules/identity/services/user-repository.ts` and `apps/realworld/modules/articles/services/digest.tsx`; keep the current schedule and Job payload (SC-005).
- [x] T040 [US3] Run the Settings, digest, and final populated upgrade scenarios in `specs/038-model-fields/quickstart.md`; record both Dialects and verify the preference never appears in public responses.

## Phase 6: Polish and release checks

- [x] T041 [P] Update `apps/docs/content/docs/database.mdx` and `apps/docs/content/docs/records.mdx` with Model field values, write-rule and override boundaries, and the own-query codec and rule distinction; use realworld `<include>` samples. Add `apps/docs/content/docs/upgrading.mdx` guidance only if an app must change existing code.
- [x] T042 [P] Update the Model and Records tables in `README.md` and define Field rule in `CONTEXT.md` using project terms.
- [x] T043 [P] Regenerate the API under `apps/docs/content/docs/api/` with `pnpm --filter docs generate:api`; verify the new supported surface is present without hand-editing generated content.
- [x] T044 Make the release CI path in `.github/workflows/ci.yml` fail if its dedicated Postgres URL is missing or the populated upgrade skips a Dialect; retain SQLite-only local runs outside the release check.
- [x] T045 Run the release commands and the dual-Dialect gate in `specs/038-model-fields/quickstart.md`, including the guide check in `apps/docs/test/guides.test.ts`; record results and any skips in `specs/038-model-fields/quickstart.md`. Use the CLI gate if files under `packages/cli` change (SC-006).
- [x] T046 Mark 12.1 complete in `ROADMAP.md` only after all acceptance checks and required gates pass. Keep later roadmap modules deferred.

## Dependencies and execution order

| Work                 | Depends on                                                                              | Completion signal                                                                                                              |
| -------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Setup and foundation | T001–T002 before T003–T004                                                              | Existing checks and schema compatibility are known.                                                                            |
| US1                  | Foundation; T005–T009 before T010–T016, then T017                                       | Title rules work across the three entry points; legacy and Draft behavior stays intact. No Migration is needed for this slice. |
| US2                  | US1 checkpoint for shared Model/Repository files; T018–T022 before T023–T030, then T031 | Codecs and the populated date/tag upgrade agree on SQLite and Postgres.                                                        |
| US3                  | US2 codecs and the unreleased `0008`; T032–T034 before T035–T039, then T040             | Forms, privacy, queued mail, and final schema pass together.                                                                   |
| Release              | All story checkpoints; T041–T044 before T045; T045 before T046                          | Docs, API, test, typecheck, and no-skip Migration results are recorded.                                                        |

## Parallel examples

- **US1:** T005 Model/Repository tests, T006 Record tests, T007 Generic view tests, T008 editor tests, and T009 REST/native tests can be written together.
- **US2:** T018 field type tests, T019 codec tests, T020 DDL tests, T021 upgrade fixtures, and T022 Conduit persistence tests can be written together after US1. Do not run destructive upgrade cases against the ordinary Conduit test database.
- **US3:** T032 Settings tests, T033 mail tests, and T034 digest-default Migration tests can be written together after US2. T034 and the US2 upgrade test both use the same test file, so keep those changes sequential across stories.
- **Release:** T041 guide edits, T042 README and glossary edits, and T043 API generation can run together once the public API is stable.

## Implementation strategy

1. **MVP:** Stop after T017. Demonstrate rule parity, legacy partial edits, and permissive autosave. Do not mark the roadmap item complete.
2. **Incremental delivery:** Finish the datetime and tag conversion in an isolated upgrade fixture. Then add the boolean preference to the same unreleased Migration and rerun the upgrade suite on fresh fixtures on both Dialects.
3. **Release:** Do not roll out mixed app versions during the Migration. Proceed only once the final Migration and all release gates pass. Keep all later Model capabilities out of scope.
