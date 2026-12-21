# Implementation Plan: Optional S3-compatible Storage

**Branch**: `develop` (Spec Kit context) | **Date**: 2026-12-15 | **Spec**: [026](spec.md)

**Status: design only. Implementation blocked** until a deployment owner confirms the need for durable Uploads without local disk (roadmap 9.2). Confirm the target service, permissions and credential source before rollout. Spec 011 is complete; reuse its Article cover flow. Do not reopen it.

## Summary

Keep disk as the default. Select a server-only S3 driver at Layer construction. Keep the same Settings, editor, database references and public routes. Add author-only, expiring preview links on both drivers. Test separate fresh deployments, not a file migration.

## Technical Context

- TypeScript 5.x, Node ESM, Effect 4, pnpm/Turbo. Library and Conduit server. Vitest 4, Effect test clock, Sharp, existing SQLite test database and PostgreSQL regression suite.
- Proposed dependencies: optional `@aws-sdk/client-s3` v3 integration; test-only `s3rver` and `@types/s3rver`. See [research](research.md). No new production service on disk. S3 replaces Upload persistence only, not the database or other disk needs.
- Scope: member avatars and Article covers. Keep multipart admission, 1 MiB file limit, byte detection, 40 MP resize limit, 16 widths and AVIF/WebP. No additional S3 call on disk. Bound retries, I/O time and parallel deletes. Measure requests per change and SQL transaction time, especially `drafts.ts` which writes inside the transaction.
- Success: [SC-001 to SC-003](spec.md) on disk and isolated S3, including negative and clock-boundary cases. No new UI, provider URLs, migration, linked avatar changes or public object access.

## Constitution Check

| Gate                   | Before research                       | After design                                                                                                                                                                      |
| ---------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Realworld first     | Settings and editor exist             | Two-account Controller and service tests plus reloads on both drivers                                                                                                             |
| II. One way per job    | Storage owns bytes                    | Extend `makeStorage`; app owns authorization and references. No TanStack object driver to wrap                                                                                    |
| III. Typed Effects     | Driver rejections need handling       | Tagged I/O failures, existing multipart and RPC Schemas, explicit response mapping                                                                                                |
| IV. Local defaults     | Node/SQLite/disk                      | No provider config or process required; local fixture starts and stops inside tests                                                                                               |
| V. Private data        | Session alone is insufficient for 026 | Session plus exact signature and live reference; test A, B and visitor before/after revalidation and export                                                                       |
| Boundaries and release | Conditional start not established     | Design satisfies principles; **implementation gate remains closed**. Test server-only subpath, generated docs and typed caller upgrade. No new discovery convention or diagnostic |

## Project Structure

- `specs/026-object-storage/`: [research](research.md), [model](data-model.md), [contract](contracts/interface.md), [validation](quickstart.md), [tasks](tasks.md).
- `packages/storage/src/`: `storage.ts` shared driver adapter, proposed `s3.ts` and `preview.ts`, `index.ts` public non-SDK exports, `__tests__/` parity and error cases.
- `test/s3-fixture.ts` (proposed): shared test-only HTTP service. `apps/realworld/test/`: inject Storage into `testAppOn`, exercise production selection separately, retain memory defaults.
- `apps/realworld/modules/shared/services/`: `config.ts`, `storage.layer.ts`, migrations. `modules/identity/services/`: avatar staging and retirement. `modules/articles/services/`: draft authorization, signing and publication. `app/`: existing Upload and cover Controllers.
- `apps/docs/content/docs/` and README tables: document selection, private reads and typed failures. Generate API pages; do not edit generated files.

## Delivery sequence

1. Confirm the gate. Prove local fixture isolation, factor shared error handling and establish both driver configurations.
2. US1: Settings replacement, failure recovery and comment reload. This is the first testable slice, not release approval.
3. US2: signed drafts, live publication, cleanup and export privacy. Test both stories before enabling any deployment.
4. Run [quickstart](quickstart.md). Do not mark 9.2 complete on emulator results alone if provider behavior is unverified.
