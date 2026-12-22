# Tasks: German pages and language choice

**Input**: `specs/016-german-language-choice` on `effect-4`. See [plan](plan.md), [spec](spec.md), [research](research.md), [data model](data-model.md), [contract](contracts/interface.md) and [verification](quickstart.md).

Repository-relative paths. Write the package and realworld tests first. Confirm the new cases fail for the intended reason, then implement and rerun. [P] marks independent work within a group. Model citations use the exact entity and field wording from the linked prose definitions.

## Phase 1: Setup (Shared Infrastructure)

**Dependencies**: 7.4 extends 2.12. No prerequisite feature. Supply segment mode to 017 and 019 without depending on either.

- [X] T001 Prepare distinct authors and exact expected names, titles, article bodies, tags, comments and editable values, including text identical to site labels. Inventory every site message by task, state and control, including accessible names, independently of the rendered output in `apps/realworld/test/i18n.test.ts`

## Phase 2: Foundational (Blocking Prerequisites)

Complete these tasks before starting any story.

- [X] T002 Test duplicate task/message pairs, missing and extra keys, variable and plural mismatches, regional negotiation and zero weights in `packages/i18n/src/__tests__/i18n.test.ts`
- [X] T003 Add typed supported-choice decoding beside negotiate in `packages/i18n/src/i18n.ts` and export it from `packages/i18n/src/index.ts` (`data-model.md` `Language choice.value`)
- [X] T004 Resolve language separately from the guard decision and set Content-Language on both language paths in `apps/realworld/middleware.ts` (`data-model.md` `Resolved Page.locale`) (`data-model.md` `Resolved Page.Base`)
- [X] T005 Enforce Page-to-Module boundaries and server-only Controller imports in `apps/realworld/test/architecture.test.ts`

## Phase 3: User Story 1 - Read and edit in German (Priority: P1) MVP

**Goal**: Read, publish and update Settings in German without altering authored text (FR-001–002).

**Independent Test**: Open the three German Pages directly and through navigation. Correct a missing title and a rejected profile update. Check German destinations and the unchanged second account. Repeat in English. For each language and entry method require every inventory item to match its Catalog output, zero unexpected site strings and zero translation changes to authored values.

### Tests for User Story 1

- [X] T006 [P] [US1] Check every article, comment, follow and favorite message against T001 and the selected Catalog in both languages on direct and intercepted navigation. Include accessible labels, UTC dates, numbers, plural branches, empty, retry and error states. Compare every authored value exactly with its fixture in `apps/realworld/test/article.test.ts`
- [X] T007 [P] [US1] Check every editor and Settings message against T001 and the selected Catalog on direct and browser entry in both languages. Include draft, validation, publication, profile rejection, upload, My articles and success states. Compare all editable and persisted values before and after submission, allowing only deliberate edits in `apps/realworld/test/auth.test.ts`
- [X] T008 [P] [US1] Check every no-script Form error and fallback against T001 in both languages, including unknown validation details, unchanged posted values and localized login guards in `apps/realworld/test/no-script.test.ts`

### Implementation for User Story 1

- [X] T009 [US1] Define checked task messages and use Translator formatting in `apps/realworld/app/_messages.ts` (`data-model.md` `Catalog.task`) (`data-model.md` `Catalog.English source`) (`data-model.md` `Catalog.German translation`) (`data-model.md` `Catalog.variables`) (`data-model.md` `Catalog.plural shapes`) (`data-model.md` `Catalog.counts`) (`data-model.md` `Catalog.UTC dates`)
- [X] T010 [US1] Map typed failures and posted errors to localized messages while retaining English details in `apps/realworld/modules/shared/form.tsx` and `apps/realworld/modules/shared/field.tsx` (`data-model.md` `Display failure.typed failure tag`) (`data-model.md` `Display failure.known field`) (`data-model.md` `Display failure.validation code`)
- [X] T011 [US1] Translate article and comment controls, accessible labels and retry states in `apps/realworld/app/article/[slug]/page.tsx` and `apps/realworld/app/article/[slug]/error.tsx` without translating user values. (`data-model.md` `Catalog.opaque text`)
- [X] T012 [US1] Pass translated follow and favorite labels through `apps/realworld/app/profile/_profile.tsx` and `apps/realworld/modules/articles/presentation/preview.tsx` for direct and intercepted articles. (`data-model.md` `Catalog.message`)
- [X] T013 [US1] Localize Saved draft, validation and publishing controls in `apps/realworld/app/(guarded)/editor/_editor.tsx` and keep task redirects under the selected language. (`data-model.md` `Resolved Page.Base`)
- [X] T014 [US1] Localize profile fields, upload feedback and My articles actions in `apps/realworld/app/(guarded)/settings/page.tsx` and `apps/realworld/app/(guarded)/settings/_my-articles.tsx` (`data-model.md` `Catalog.message`)

**Checkpoint**: Run the US1 tests and repeat the independent test without relying on data from another story.

## Phase 4: User Story 2 - Return in the chosen language (Priority: P1)

**Goal**: Remember a switch without overriding explicit addresses (FR-003–004).

**Independent Test**: Switch both ways on an article with a query. Restart the browser and open Home with opposing preferences. Try expired, duplicate and blocked cookies and unsupported languages. Verify one final Home.

### Tests for User Story 2

- [X] T015 [P] [US2] Test preference order, persistence, explicit deep links and blocked storage in `apps/realworld/test/i18n.test.ts`
- [X] T016 [P] [US2] Test POST validation, cross-site refusal, cookie attributes and fallback redirect termination in `apps/realworld/test/no-script.test.ts`

### Implementation for User Story 2

- [X] T017 [US2] Add a Schema-decoded POST /language Controller in `apps/realworld/app/language/route.ts` validating the return Page, refusing unsafe targets and returning a private 303 with the contracted cookie and English root marker when needed. (`data-model.md` `Language choice.conduit_lang`) (`data-model.md` `Language choice.value`) (`data-model.md` `Language choice.Max-Age`) (`data-model.md` `Resolved Page.route pathname without Base`) (`data-model.md` `Resolved Page.original search`)
- [X] T018 [US2] Implement neutral entry selection, private redirect and marker removal before lookup in `apps/realworld/middleware.ts` without changing preferences on ordinary links. (`data-model.md` `Language choice.value`) (`data-model.md` `Resolved Page.locale`) (`data-model.md` `Resolved Page.original search`)
- [X] T019 [US2] Replace Home-only links with same-origin switch forms using the current neutral route and query in `apps/realworld/app/_footer.tsx` and `apps/realworld/app/_messages.ts` (`data-model.md` `Resolved Page.route pathname without Base`) (`data-model.md` `Resolved Page.original search`)

**Checkpoint**: Run the US2 tests and repeat the independent test without relying on data from another story.

## Phase 5: User Story 3 - Share a feed without sharing preferences (Priority: P1)

**Goal**: Keep public feeds independent of preference and Session data (FR-005–006).

**Independent Test**: Compare German tag HTML and Loader payloads with opposite choices. Repeat as Ada, Ben and anonymous before and after revalidation. Only Ada favorites River. Check no public cookie and no private cache access.

### Tests for User Story 3

- [X] T020 [P] [US3] Instrument store reads, writes and anonymous credentials in `packages/start/src/__tests__/start.test.ts` and assert private, no-store for Sessions
- [X] T021 [P] [US3] Compare public bytes, viewer, header and favorite flags in both visitor orders and inspect root Vary headers in `apps/realworld/test/page-cache.test.ts`

### Implementation for User Story 3

- [X] T022 [US3] Apply root Vary and private negotiation controls outside shared rendering in `apps/realworld/middleware.ts` without partitioning public copies by preference. (`data-model.md` `Language choice.conduit_lang`)
- [X] T023 [US3] Isolate public request services, strip cookies and authorization and bypass reads and writes for Sessions in `packages/start/src/start.ts` and `packages/start/src/pageCache.ts` while retaining complete cookie-free successes only. (`data-model.md` `Resolved Page.locale`) (`data-model.md` `Resolved Page.route pathname without Base`) (`data-model.md` `Resolved Page.original search`)

**Checkpoint**: Run the US3 tests and repeat the independent test without relying on data from another story.

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T024 Update `apps/docs/content/docs/i18n.mdx` with realworld <include> samples only. Document required migrations in `apps/docs/content/docs/upgrading.mdx`
- [X] T025 Update the Language choice definition in `CONTEXT.md` and the tables in `README.md` `apps/realworld/README.md` `packages/i18n/README.md` `packages/start/README.md`
- [X] T026 Regenerate API pages with pnpm --filter docs generate:api from `apps/docs/package.json` and let Vite generate declarations. Verify guide includes in `apps/docs/test/guides.test.ts`
- [X] T027 Run all focused, package, realworld, Analyzer and docs checks in `specs/016-german-language-choice/quickstart.md` and record any failures or skips. Only after all checks pass, update the item and original limitation in `ROADMAP.md`

## Focused verification (2026-12-14)

- Tested before implementation. Initial failures included missing plural checks, English-only German controls and errors, missing switch responses, and a public cache header on negotiated Home.
- Passed: 17 i18n tests, 88 start request tests and 167 realworld tests across `i18n`, `article`, `auth`, `no-script`, `page-cache`, `architecture`, `server` and `my-articles`. Type checks passed for all three packages. All nine includes in the localization guide resolve.
- Chrome at 390 px: English and Deutsch opened the expected Home. A reused profile retained both choices after restart against opposing browser preferences. Document language and viewport width matched. The process timed out after printing the results. A clean browser exit and a full visual review remain unverified.
- Additional checks: two `feed.test.ts` prefetch assertions observed an extra `IdentityApi.avatarResizeEnabled` call. `guides.test.ts` reported a missing `routing.mdx` include at `app/article/[slug]/loading.tsx`. Recheck after the related work lands.
- T025: `CONTEXT.md` updated. Shared README edits, generated docs, global checks and ROADMAP changes are reserved for integration. No release approval.

## Dependencies & Execution Order

Setup → Foundation → US1 and US2 independently, then US3 after US2 → Polish. Serialize edits to shared files. Reuse the same anonymous variant (configured origin, locale, localized pathname and ordered query) for 020 refresh, 021 stream completion and 022 export. Invalidate by locale-neutral path across all variants.

## Parallel Example: User Story 1

After the story prerequisites, run T006 and T007 in parallel. They cover separate files. Finish all story tests before implementation.

## Parallel Example: User Story 2

After the story prerequisites, run T015 and T016 in parallel. They cover separate files. Finish all story tests before implementation.

## Parallel Example: User Story 3

After the story prerequisites, run T020 and T021 in parallel. They cover separate files. Finish all story tests before implementation.

## Implementation Strategy

**MVP**: Complete phases 1–3 and verify US1 independently. Read, publish and update Settings in German without altering authored text (FR-001–002). This checkpoint is not release approval.

**Incremental delivery**: Follow the dependency order above. Run each independent test and repeat earlier checks after integration. Do not release until all P1 stories and privacy checks pass.
