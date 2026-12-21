# Tasks: Author-only Saved draft preview

Paths below are relative to `apps/realworld` unless specified.

## Phase 1: Setup

- [x] T001 Confirm approval in `specs/029-preview-drafts/spec.md` and 022 export availability in `test/export.test.ts`.

## Phase 2: Foundation

- [x] T002 Verify the Session and ownership checks in `modules/articles/services/drafts.ts` and guarded layout `app/(guarded)/layout.tsx`.

## Phase 3: US1 (P1, MVP) Read the last save

Independent check: new and revision previews show saved Markdown, preserve revision and leave the public article unchanged.

- [x] T003 [US1] Write failing page, editor, absent save and return checks in `test/draft-preview.test.ts`.
- [x] T004 [P] [US1] Link both editors to a fresh tab in `app/(guarded)/editor/_editor.tsx` using data-model.md `SavedDraft.target`.
- [x] T005 [P] [US1] Render only data-model.md `SavedDraft.draft` under `app/(guarded)/preview/page.tsx` and `app/(guarded)/preview/[slug]/page.tsx` without changing data-model.md `SavedDraft.revision`.

## Phase 4: US2 (P1) Keep saves private

Independent check: two accounts and a visitor before and after revalidation, logout and publication. Require actual Home and tag exports.

- [x] T006 [P] [US2] Test direct reads, Session isolation and invalidation in `test/draft-preview.test.ts` before exposing the routes.
- [x] T007 [P] [US2] Test positive exports and guarded refusals in `test/draft-preview-export.test.ts` before exposing the routes.
- [x] T008 [US2] Bind both pages in `app/(guarded)/preview` to `modules/shared/loaders.ts` savedDraft for data-model.md `SavedDraft.author`. Verify no public Metadata or cache exposure.

## Phase 5: Documentation and verification

- [x] T009 Document the preview in `apps/docs/content/docs/forms.mdx`.
- [x] T010 Run both tests from `specs/029-preview-drafts/quickstart.md` and record evidence and gaps.

## Dependencies and implementation strategy

T001 then T002. Run T003 and T006 together in one file, alongside T007. Require red tests before T004 and T005 (independent editor and reading view). Integrate T008 before testing the MVP or releasing either story. Finish with T009 and T010.
