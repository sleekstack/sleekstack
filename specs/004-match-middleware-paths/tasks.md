# Tasks: Match Middleware to guarded paths

**Input**: `specs/004-match-middleware-paths/` on `effect-4`. Use [spec](spec.md), [plan](plan.md), [research](research.md), [model](data-model.md), [contract](contracts/interface.md) and [verification](quickstart.md).

Paths start at the repository root. Citations use the Value row and its named invariant in the model. [P] identifies independent tasks in the same group. Write tests first, confirm new cases fail for the intended reason and rerun after implementation.

## Phase 1: Setup

- [X] T001 Build dependencies and baseline existing start, Settings, language and page cache checks with `specs/004-match-middleware-paths/quickstart.md`. Record existing failures separately.

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T002 [P] Add a request recorder with redirect following disabled to `packages/start/src/__tests__/start.test.ts`. Capture handler invocation, effective URL, request body and response headers separately.
- [X] T003 [P] Add test-scoped counters around the guarded decision in `apps/realworld/test/server.test.ts`. Distinguish guard calls from viewer personalization, and prepare two Sessions and published article `sample` through the app services.

**Checkpoint**: Confirm existing unrestricted requests and direct Settings redirects still pass before changing dispatch.

## Phase 3: User Story 1 - Protect Settings on every visit (Priority: P1)

**Goal**: Restrict the login check without weakening direct, browser or private service access (FR-001–FR-004).

**Independent Test**: Open Settings directly and in the browser signed out and as each of two owners. Check all six outcomes and inspect encoded Loader data. Expire a Session before navigation and verify login without a private render (SC-001).

### Tests for User Story 1

- [X] T004 [P] [US1] Test optional paths, empty paths, exact and variable patterns, duplicate hits, query, near matches, redirects, rewrite ordering, base selection, body preservation and header precedence in `packages/start/src/__tests__/start.test.ts`.
- [X] T005 [P] [US1] Verify root discovery, explicit replacement, service inference and compatibility of one-argument handlers in `packages/start/src/__tests__/discovered.test.ts`.
- [X] T006 [P] [US1] Check direct Settings for all three visitors, redirected and rewritten Settings, overlapping rules and unauthorized private method calls in `apps/realworld/test/server.test.ts`. For SC-001, inspect HTML and encoded Loader data for each owner's settings and My articles. Exclude the other account's data and verify that signed-out visitors receive neither account's data.
- [X] T007 [P] [US1] In `apps/realworld/test/auth.test.ts`, navigate to Settings through `startRouter` as each of two owners (SC-001). Assert that each sees only their own settings and My articles. Verify login without private output for signed-out and expired Sessions. Check distinct owner-only My articles results in `apps/realworld/test/article.test.ts`.
- [X] T008 [P] [US1] Assert Session cache read/write bypass and private, no-store responses in `apps/realworld/test/page-cache.test.ts`. Compare two accounts and a visitor before and after signed-out revalidation.

### Implementation for User Story 1

- [X] T009 [US1] Extend the callable Middleware type and `middleware(run, { paths })` in `packages/start/src/middleware.ts` per `data-model.md` (`Paths.Optional immutable list of router patterns`, `Decision.MiddlewareResult`). Reuse router `match` and `stripBase`, preserve Effect requirements and check the existing exports in `packages/start/src/index.ts`.
- [X] T010 [US1] Pass the selected base to explicit and discovered Middleware in `packages/start/src/start.ts` per `data-model.md` (`Requested URL.Original pathname`, `Requested URL.query`, `Effective Request.Same-origin request`, `Effective Request.method`, `Effective Request.headers`, `Effective Request.body`, `Effective Request.query`, `Locale segment.First configured base`). Preserve the existing `packages/start/src/rules.ts` redirect and header order.
- [X] T011 [US1] Replace Conduit's manual path test in `apps/realworld/middleware.ts` with one restricted login Effect using `data-model.md` (`Paths.generated guarded table values`, `Decision.Response`, `Decision.rewrite`, `Decision.headers`). Keep the language decision outside it and pass any earlier rewrite target and its base to the guard last. Retain the independent `signedIn` check in `apps/realworld/app/(guarded)/layout.tsx` and existing server authorization.

**Checkpoint**: Run T004–T008 and confirm that omitting options still runs ordinary Middleware for every path.

## Phase 4: User Story 2 - Read public articles without a login check (Priority: P2)

**Goal**: Preserve language behavior while skipping guarded work on public requests (FR-002, FR-003, FR-005).

**Independent Test**: Request all five guarded destinations and the public article in English and German. Expect ten single login checks and two public reads with none. Check the direct German Home preference and German article language header (SC-002, SC-003).

### Tests for User Story 2

- [X] T012 [P] [US2] Extend `packages/start/src/__tests__/start.test.ts` with locale-root and `/debug` near-match cases, a missed restricted Effect with no service reads, and an unrestricted header decision surviving a miss.
- [X] T013 [P] [US2] Count checks for `/settings`, `/feed`, `/notifications`, `/editor`, `/editor/sample` and `/article/sample` with and without `/de` in `apps/realworld/test/server.test.ts`. Check localized login locations, `/settings?from=feed`, `/settings-old`, `/article/settings` and the followed redirect separately.
- [X] T014 [P] [US2] Verify the direct German preference redirect, ordinary English link and `Content-Language: de` on public articles in `apps/realworld/test/i18n.test.ts`.

### Implementation for User Story 2

- [X] T015 [US2] Use the effective base from `apps/realworld/server.ts` in the unrestricted language decision and restricted login redirect in `apps/realworld/middleware.ts` per `data-model.md` (`Locale segment.First configured base`, `Decision.Response`, `Decision.headers`). Forward the base through composition, retain language headers on continuation and skip `asViewer` on a miss.
- [X] T016 [US2] Integrate the complete generated guarded set with both editor paths, Settings, Your Feed and Notifications in `apps/realworld/middleware.ts` per `data-model.md` (`Paths.generated guarded table values`, `Decision.MiddlewareResult`). Remove redundant app-side pattern or locale stripping and preserve public personalization.

**Checkpoint**: Run T012–T014, then repeat the six Settings visits and cache checks from US1.

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T017 Update `apps/docs/content/docs/server.mdx` using `<include>` of `apps/realworld/middleware.ts` only for examples. Align `README.md` tables and `CONTEXT.md`. Run `pnpm --filter docs generate:api` without hand-editing generated files.
- [X] T018 Run all focused and release checks in `specs/004-match-middleware-paths/quickstart.md` for start, realworld and docs. Report failed and skipped checks.
- [X] T019 Only after all checks pass, close 5.4 and update the 2.4 limitation in `ROADMAP.md`.

## Dependencies & Execution Order

Setup → foundation → US1 → US2 → polish. US2 uses the matcher and effective-base handoff from US1. Run each story's tests before its implementation, then follow ID order. No external prerequisite. Coordinate edits in `packages/start/src/start.ts` with 003. Later request conditions must preserve the same handoff.

## Parallel Example: User Story 1

After T002–T003, T004–T008 can cover matching, discovery, direct visits, browser visits and cache isolation in different files.

## Parallel Example: User Story 2

After T011, T012, T013 and T014 can exercise package composition, invocation counts and language behavior together.

## Implementation Strategy

**MVP**: Demonstrate US1 with both navigation modes and independent authorization. Validate the public and localized path matrix in US2 before release. Finish with all release checks.
