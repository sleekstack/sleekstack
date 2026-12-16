# Tasks: Optional S3-compatible Storage

[Spec](spec.md) · [Plan](plan.md) · [Research](research.md) · [Model](data-model.md) · [Contract](contracts/interface.md) · [Validation](quickstart.md)

All paths are repository-relative. `[P]` means independent work within the groups below. Both stories are P1. **Blocked at T001.** Nothing here authorizes implementation or deployment.

## Phase 1: Setup

- [ ] T001 Confirm a named deployment cannot persist Uploads locally before starting roadmap 9.2. Record the need, compatible service, credentials strategy and private-access requirements in `specs/026-object-storage/research.md`. Stop without confirmation.
- [ ] T002 Check Node support and dependency risks. Add optional SDK peer and dev dependency in `packages/storage/package.json`, server SDK dependency in `apps/realworld/package.json` and test-only emulator and types in `package.json`; update `pnpm-lock.yaml`.
- [ ] T003 Build `test/s3-fixture.ts` per research, with explicit dummy credentials, loopback port allocation, per-run directory and container, bounded startup and cleanup on partial failure or interruption. Keep it out of production output; accommodate the external test import in `packages/storage/tsconfig.json` without changing the build root in `packages/storage/tsconfig.build.json`.
- [ ] T004 Prove two simultaneous fixtures isolate identical keys in `packages/storage/src/__tests__/s3.test.ts` using direct SDK requests. Verify restart persistence, closed listeners, removed directories, no ambient endpoint lookup and no skipped cases. Stop if the selected SDK and emulator cannot interoperate.

## Phase 2: Foundation

- [ ] T005 [P] Add driver parity cases to `packages/storage/src/__tests__/storage.test.ts` and `packages/storage/src/__tests__/s3.test.ts`: bad keys, generic signed reads, absent objects, denied operations, failed streams, timeouts, overwrite, partial deletes, late resize and both formats. Inject faults around the real HTTP fixture where necessary.
- [ ] T006 [P] Test disk default, invalid opt-in, server-only dynamic imports and absence of SDK, fixture and credentials in browser output in `apps/realworld/test/architecture.test.ts` and `apps/realworld/test/build.test.ts`.
- [ ] T007 In `packages/storage/src/storage.ts` expose internal driver construction to sibling modules only. Introduce tagged failures per contract, distinguish disk ENOENT, await all mutations under the lock, limit deletion concurrency and prevent late variants surviving deletion. Export public errors in `packages/storage/src/index.ts`.
- [ ] T008 Implement scoped S3 I/O in `packages/storage/src/s3.ts` and the server subpath in `packages/storage/package.json` per `data-model.md`: `Deployment.bucket`, `Deployment.region`, `Deployment.endpoint`, `Deployment.forcePathStyle`, `Deployment.credentials`. Bound SDK attempts and request duration. Run T005.
- [ ] T009 Select the Layer in `apps/realworld/modules/shared/services/config.ts` and `apps/realworld/modules/shared/services/storage.layer.ts` per `data-model.md`: `Deployment.driver`, `Deployment.bucket`, `Deployment.region`, `Deployment.endpoint`, `Deployment.forcePathStyle`, `Deployment.credentials`. Fail invalid configuration safely and run T006.
- [ ] T010 Parameterize `testAppOn` in `apps/realworld/test/support.ts` without changing the memory default. Add fresh disk and fixture-backed app runs to `apps/realworld/test/storage-parity.test.ts`, including production selection, reload and no local Upload writes on S3. Verify isolation with separate databases and the test clock.

## Phase 3: US1 Change a profile picture (P1, MVP)

Goal: replace only the member's avatar. Independent check: run quickstart step 2 with two members and compare comment images and backing objects on both drivers.

- [ ] T011 [P] [US1] Exercise Settings RPC, Form, standalone POST, comment reload, unauthorized replacement, wrong type and oversize in `apps/realworld/test/storage-parity.test.ts`. Compare originals and both formats for A and B.
- [ ] T012 [P] [US1] Add failure cases for lost PUT acknowledgement, cancellation, failed commit, post-commit Session failure, concurrent replacement and exhausted deletion retries in `apps/realworld/test/identity.test.ts`. Check durable retry after restart.
- [ ] T013 [US1] Add the next available migration (planned `apps/realworld/modules/shared/services/migrations/0008_retired_avatars.ts`) for `data-model.md` `Retirement.key`. Verify SQLite and disposable PostgreSQL migration discovery.
- [ ] T014 [US1] In `apps/realworld/modules/identity/services/avatar.ts` and `apps/realworld/modules/identity/services/identity.ts` enforce `data-model.md` `Upload.owner`, `Upload.key`, `Upload.data`, `Upload.reference` and `Retirement.key`. Keep existing byte admission, map write failures to typed errors, stage safely and record retirement with the committed change. Preserve standalone uploads and reject foreign local URLs.
- [ ] T015 [US1] In `apps/realworld/modules/identity/services/avatar.ts` and `apps/realworld/app/uploads/[...key]/route.ts` enforce `data-model.md` `Upload.variants` and `Retirement.key`. Recheck references, block retired or failed reads across encoding, require revalidation and retry exact cleanup on startup and subsequent writes via `apps/realworld/modules/shared/services/storage.layer.ts` without a Layer cycle. Run T011 and T012.

## Phase 4: US2 Control access to a cover (P1)

Goal: restrict every private representation to the current author and switch public bytes only on publication. Independent check: quickstart steps 3–4 using the completed 011 flow, without Settings changes.

- [ ] T016 [P] [US2] Add clock, MAC, duplicate parameter, representation substitution and canonical path tests in `packages/storage/src/__tests__/preview.test.ts`. Test exactly before, at and after expiry.
- [ ] T017 [P] [US2] In `apps/realworld/test/responsive-images.test.ts` and `apps/realworld/test/postgres.test.ts` request separately signed sizes, parse IDs from pathnames and test copied, unsigned, expired and stale links. Retain direct alias denials and publication race coverage.
- [ ] T018 [P] [US2] Extend `apps/realworld/test/storage-parity.test.ts` with author, second member and visitor; failed and successful publication, wrong owner/type/size, removal, deletion, retained references, interrupted cleanup and exact backing-key assertions on both drivers.
- [ ] T019 [US2] Add scoped signing and verification in `packages/storage/src/preview.ts` and exports in `packages/storage/src/index.ts` per `data-model.md`: `Preview.path`, `Preview.subject`, `Preview.variant`, `Preview.expires`, `Preview.signature`. Preserve generic signing tests. Run T016.
- [ ] T020 [US2] Decode the optional representation in `apps/realworld/server/drafts-api.rpc.ts` and `apps/realworld/modules/articles/domain/model.ts`. Sign only authorized replacement states in `apps/realworld/modules/articles/services/drafts.ts` using AuthSecret and Effect Clock per `data-model.md` `Preview.subject`, `Preview.path`, `Preview.variant`, `Preview.expires`, `Preview.signature`. Update Effect requirements, not generated files.
- [ ] T021 [US2] Enforce the contract before and after serving in `apps/realworld/app/draft-covers/[id]/route.ts`. Reject aliases, stale ownership, invalid signatures and expiry with private no-store responses. Preserve live-only access in `apps/realworld/app/covers/[id]/route.ts`.
- [ ] T022 [US2] Adapt `apps/realworld/modules/articles/services/articles.ts` and `apps/realworld/modules/articles/services/drafts.ts` to typed I/O failures per `data-model.md` `Upload.reference`, `Upload.variants`, `Retirement.key`. Preserve revision checks, rollback and deferred cleanup. Run T017 and T018.
- [ ] T023 [US2] Update `apps/realworld/test/export.test.ts` and `apps/realworld/test/cover-export.ts` to derive keys from pathnames only and inspect private bytes without assuming disk. Check Shared HTML, encoded Loader data and exports for both drivers, two accounts and a visitor before and after revalidation in `apps/realworld/test/page-cache.test.ts`.

## Phase 5: Polish and release checks

- [ ] T024 [P] Update `CONTEXT.md`, `packages/storage/README.md`, `apps/realworld/.env.example`, `apps/realworld/README.md` and `README.md` for the server-only opt-in, permissions, expiry, cleanup and no automatic migration. Include no usable credentials.
- [ ] T025 [P] Update `apps/docs/content/docs/storage.mdx`, `apps/docs/content/docs/deploy.mdx` and `apps/docs/content/docs/upgrading.mdx` for configuration, typed failures and preview URL changes. Use realworld includes. Check subpath coverage in `apps/docs/scripts/generate-api.mjs` and regenerate the API.
- [ ] T026 Run `specs/026-object-storage/quickstart.md`, record failures, skipped environments, request counts and transaction duration. Verify the dedicated deployment's private access and cleanup. Update `ROADMAP.md` 9.2 only after all acceptance and project gates pass.

## Dependencies and execution order

T001 → T002–T004 → T005/T006 → T007–T010 → US1 and US2 → T024/T025 → T026. Both stories use the same parity file: finish T011 before T018 or serialize those edits. US2 does not require the avatar migration for its own acceptance. Run tests first in each phase, observe the missing behavior, then implement and rerun.

## Parallel examples

- US1: T011 (app parity) and T012 (identity failures) after T010.
- US2: T016 (package), T017 (route/database) and T018 (app parity) after T010, subject to the file constraint above.

## Implementation strategy

Prove the fixture first. Deliver US1 as the first independently testable increment. Use the same infrastructure for US2. Neither increment alone is sufficient for deployment. Keep the default disk path working at each checkpoint.
