# Tasks: Locale domains

**Input**: `specs/017-locale-domains` on `effect-4`. See [plan](plan.md), [spec](spec.md), [research](research.md), [data model](data-model.md), [contract](contracts/interface.md) and [verification](quickstart.md).

Repository-relative paths. Write the package and realworld tests first. Confirm the new cases fail for the intended reason, then implement and rerun. [P] marks independent work within a group. Model citations use the exact entity and field wording from the linked prose definitions.

## Phase 1: Setup (Shared Infrastructure)

**Dependencies**: 7.5 requires 005 (5.5 host conditions), 016 (7.4 entry rules) and 018 (8.1 trusted public values). Block implementation until all three contracts are available. 019 is not required.

- [X] T001 Verify 005 host rules in `packages/start/src/rules.ts` and the 016 and 018 contracts in `apps/realworld/middleware.ts` and `apps/realworld/modules/shared/site.ts` before enabling mappings.

## Phase 2: Foundational (Blocking Prerequisites)

Complete these tasks before starting any story.

- [X] T002 Test normalized collisions, partial mappings, conflicting pins and unknown authorities before assets in `packages/start/src/__tests__/node.test.ts`. In `packages/start/src/__tests__/start.test.ts` seed a legacy path-only entry and alternate identical paths on both hosts. Require separate HTML and Loader data, same-host hits, no legacy fallback, anonymous revalidation and zero store access for Sessions or unresolved addresses. Check final Session headers are private, no-store.
- [X] T003 Test CLI wiring and rejection before listening in `packages/cli/src/__tests__/commands.test.ts` and browser import restrictions in `apps/realworld/test/architecture.test.ts`
- [X] T004 Extend the deployment declaration with PUBLIC_CONDUIT_DE_URL and validate the immutable pair in `apps/realworld/modules/shared/site.ts` and `apps/realworld/modules/shared/services/config.ts` (`data-model.md` `Locale domain.supported language`) (`data-model.md` `Locale domain.normalized hostname`) (`data-model.md` `Locale domain.effective port`) (`data-model.md` `Locale domain.trusted public origin`)
- [X] T005 Resolve allowed authorities before assets or rules, ignore forwarded values and refuse conflicting targets in `packages/start/src/node.ts` and `packages/start/src/start.ts`. Before enabling mappings, isolate all shared reads, writes and revalidation in `packages/start/src/pageCache.ts` by configured origin, locale, localized pathname and ordered search. Never fall back to path-only keys. Bypass unresolved tuples and Sessions before store resolution. Force private, no-store for Sessions. Use fresh anonymous services and accept only complete public 200 responses without Set-Cookie. (`data-model.md` `Resolved address.locale`) (`data-model.md` `Resolved address.neutral pathname`) (`data-model.md` `Resolved address.ordered search`) (`data-model.md` `Session.current host`) (`data-model.md` `Resolved address.configured origin`) (`data-model.md` `Resolved address.original request address`)
- [X] T006 Require T002 isolation tests to pass after T005 before enabling domain mode. Pass the validated map through `apps/realworld/server.ts` and `packages/cli/src/commands.ts` instead of a single transport pin. Keep mappings disabled by default. (`data-model.md` `Locale domain.trusted public origin`)

## Phase 3: User Story 1 - Follow a link in the intended language (Priority: P1) MVP

**Goal**: Keep article links and Metadata on the intended domain (FR-001–003).

**Independent Test**: Visit Test directly and from Home on both hosts with opposing preferences. Verify four canonical results, switch twice with repeated query pairs and reject an unknown host without a redirect.

### Tests for User Story 1

- [X] T007 [P] [US1] Test locale independent of Base and document navigation in `packages/router/src/__tests__/navigation.test.ts` and `packages/i18n/src/__tests__/i18n.test.ts`
- [X] T008 [P] [US1] Create `apps/realworld/test/locale-domains.test.ts` for mapped article visits, unknown app.fetch authorities and query round trips
- [X] T009 [P] [US1] Check built Node authority handling in `apps/realworld/test/build.test.ts` and browser Metadata in `apps/realworld/test/article.test.ts`

### Implementation for User Story 1

- [X] T010 [US1] Carry the mapped language through `packages/router/src/base.ts` and `packages/router/src/server.ts` and `packages/router/src/history.ts` with the existing segment fallback in `packages/i18n/src/i18n.ts` (`data-model.md` `Resolved address.locale`) (`data-model.md` `Resolved address.Base`)
- [X] T011 [US1] Bind the same language at server render and hydration in `apps/realworld/middleware.ts` and `apps/realworld/main.tsx` and `apps/realworld/server.ts` ahead of preferences. (`data-model.md` `Resolved address.configured origin`) (`data-model.md` `Resolved address.locale`)
- [X] T012 [US1] Build canonical and Open Graph links from the resolved site in `apps/realworld/app/article/[slug]/_metadata.ts` (`data-model.md` `Canonical URL.configured origin`) (`data-model.md` `Canonical URL.localized public pathname`) (`data-model.md` `Canonical URL.Article slug`)
- [X] T013 [US1] Use an opposite-host hreflang link in mapped mode only in `apps/realworld/app/_footer.tsx` without passing credentials. (`data-model.md` `Resolved address.neutral pathname`) (`data-model.md` `Resolved address.ordered search`) (`data-model.md` `Session.destination cookies`)

**Checkpoint**: Run the US1 tests and repeat the independent test without relying on data from another story.

## Phase 4: User Story 2 - Reach the right destination after a redirect (Priority: P1)

**Goal**: Preserve the accepted host and query through redirects and access checks (FR-003–004).

**Independent Test**: Request the legacy article and Settings on both hosts. Only German triggers the legacy rule. Both guards stay local. Disable mappings and verify /de/login and German article links.

### Tests for User Story 2

- [X] T014 [P] [US2] Test early rejection, exact segment boundaries, redirect precedence and repeated query keys in `packages/start/src/__tests__/start.test.ts`
- [X] T015 [P] [US2] Test both legacy requests, unsigned Settings, mapped German segment redirects and unmapped fallback in `apps/realworld/test/i18n.test.ts`

### Implementation for User Story 2

- [X] T016 [US2] Normalize legacy German Page GET and HEAD addresses once after authority validation in `packages/start/src/start.ts` and reject repeated or unsafe segments. (`data-model.md` `Resolved address.neutral pathname`) (`data-model.md` `Resolved address.ordered search`) (`data-model.md` `Resolved address.configured origin`)
- [X] T017 [US2] Apply 005 conditions to the accepted original address in `packages/start/src/rules.ts` and scope the legacy redirect in `apps/realworld/server.ts` (`data-model.md` `Resolved address.original request address`)
- [X] T018 [US2] Keep login redirects local and retain the signedIn Loader in `apps/realworld/middleware.ts` and `apps/realworld/app/(guarded)/layout.tsx` (`data-model.md` `Resolved address.Base`) (`data-model.md` `Session.current host`)

**Checkpoint**: Run the US2 tests and repeat the independent test without relying on data from another story.

## Phase 5: User Story 3 - Keep public feeds separate (Priority: P1)

**Goal**: Keep both public feeds separate and invalidate them together (FR-005–006).

**Independent Test**: Alternate host order for two accounts and an anonymous visitor before and after Lake. Check 12 visits per order and all six updated results. Only Ada sees her favorite.

### Tests for User Story 3

- [X] T019 [P] [US3] Test host and ordered query separation, neutral invalidation and Session bypass in `packages/start/src/__tests__/start.test.ts`
- [X] T020 [P] [US3] Verify HTML, Loader data and private, no-store with separate sign-ins per host in `apps/realworld/test/page-cache.test.ts`

### Implementation for User Story 3

- [X] T021 [US3] Verify T005’s isolated variants in `packages/start/src/pageCache.ts` share global and neutral path tags for publication across both origins and all searches. (`data-model.md` `Resolved address.configured origin`) (`data-model.md` `Resolved address.locale`) (`data-model.md` `Resolved address.neutral pathname`) (`data-model.md` `Resolved address.ordered search`)
- [X] T022 [US3] Verify T005’s trusted address and anonymous service binding through `packages/start/src/start.ts` during publication. Confirm neither Session nor incomplete or cookie-setting results enter shared reuse on either host. (`data-model.md` `Session.current host`) (`data-model.md` `Resolved address.configured origin`)

**Checkpoint**: Run the US3 tests and repeat the independent test without relying on data from another story.

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T023 Update `apps/docs/content/docs/i18n.mdx` and `apps/docs/content/docs/deploy.mdx` with realworld <include> samples only. Document required migrations in `apps/docs/content/docs/upgrading.mdx`
- [X] T024 Update the Locale domain definition in `CONTEXT.md` and the tables in `README.md` `apps/realworld/README.md` `packages/start/README.md` `packages/router/README.md` `packages/i18n/README.md` `packages/cli/README.md`
- [X] T025 Regenerate API pages with pnpm --filter docs generate:api from `apps/docs/package.json` and let Vite generate declarations. Verify guide includes in `apps/docs/test/guides.test.ts`
- [X] T026 Run all focused, package, realworld, Analyzer and docs checks in `specs/017-locale-domains/quickstart.md` and record any failures or skips. Only after all checks pass, update the item and original limitation in `ROADMAP.md`

## Scoped verification

- T002, T005, T006: Start validates the mapped origin before store resolution. The cache key uses the resolved locale, not the empty Base. Both mapped hosts pass cold, replay, refresh, cancellation and forced preparation checks. Invalid preparation origins and Session requests do not resolve the store.
- US1: All four article visits, language switches, browser Metadata and built Node Home replay pass. German Home renders German controls even after English Home was served.
- US2: Both guarded destinations and the German-only redirect pass. Existing 005 conditions and the `signedIn` Loader need no changes.
- US3: Both host orders passed 12 primary visits each. Ada alone saw her favorite in HTML and Loader data. All six later visits per order showed Lake. Publication also invalidated ordered Home searches and the travel tag on both hosts.
- T023–T025: The localization, deployment and upgrading guides cover both modes. The Locale domain definition is in `CONTEXT.md`. All four guide tests passed. README tables and generation remain separate.
- T026: Focused Start (131), router (51), i18n (18), CLI (14) and realworld (114) tests passed. One built-server broker test skipped because its broker URL was unavailable. The first combined run had nine article failures and realworld draft type errors. The isolated article suite, combined rerun and Start and realworld typechecks passed. No global checks, release checks or roadmap edits.

## Dependencies & Execution Order

Setup → Foundation → US1 → US2 and US3 (serialize changes to start.ts and its tests) → Polish. Serialize edits to shared files. Reuse the same anonymous variant (configured origin, locale, localized pathname and ordered query) for 020 refresh, 021 stream completion and 022 export. Invalidate by locale-neutral path across all variants.

## Parallel Example: User Story 1

After the story prerequisites, run T007 and T008 in parallel. They cover separate files. Finish all story tests before implementation.

## Parallel Example: User Story 2

After the story prerequisites, run T014 and T015 in parallel. They cover separate files. Finish all story tests before implementation.

## Parallel Example: User Story 3

After the story prerequisites, run T019 and T020 in parallel. They cover separate files. Finish all story tests before implementation.

## Implementation Strategy

**MVP**: Complete phases 1–3 and verify US1 independently. Keep article links and Metadata on the intended domain (FR-001–003). This checkpoint is not release approval.

**Incremental delivery**: Follow the dependency order above. Run each independent test and repeat earlier checks after integration. Do not release until all P1 stories and privacy checks pass.
