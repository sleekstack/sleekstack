# Implementation Plan: Model field types and field rules

**Branch**: `develop` | **Spec Kit feature**: `038-model-fields` | **Date**: 2026-12-17 | **Spec**: [038](spec.md)

**Input**: [Roadmap 12.1](../../ROADMAP.md#phase-12-data-api-and-admin-completeness) and [capability map](../capability-map.md).

## Summary

Add datetime, boolean, and JSON fields to Models. Derive write checks without tightening read Schemas. Repositories convert SQL values for both Dialects and enforce Model rules on default writes. Conduit uses the same article title rule across the editor, native form, and REST; migrates comment dates and Saved draft tags; and lets a reader turn off the weekly digest.

## Technical Context

- **Language/version**: TypeScript `^5.8`, Node 22.20+, pnpm `11.1.3`.
- **Primary dependencies**: Effect `^4.2.1`, Kysely `0.29.9`, the existing `Db`, Model, Record, Start, and Conduit packages. No new package, dependency, or SQL client.
- **Storage**: SQLite by default, Postgres by configuration. One hand-written Conduit Migration with populated-data checks and a refreshed Model snapshot.
- **Testing**: Vitest 4 for package, type, Migration, and Conduit behavior; existing browser hydration and native request test harnesses. The same field and upgrade assertions run on both Dialects.
- **Target platform**: Node for Repositories and Migrations; shared driver-free Schemas for browser and server validation.
- **Project type**: pnpm and Turbo monorepo. `@sleekstack/model` owns field declarations, codec metadata, Repositories, and DDL; `@sleekstack/record` owns Serializer and Record Type composition; Conduit owns mappings, translations, and the digest policy.
- **Performance goals**: Apply field codecs in the current query without an extra database round trip. Resolve the digest preference and email together when a Job runs. No new runtime performance threshold.
- **Constraints**: Preserve installed Migrations and public REST shapes. Use only a 200-code-unit article title limit. Do not validate legacy values on read or during unrelated partial updates. Rules do not generate DDL. Keep the editor's Saved draft revision rules and server-side authorization.
- **Scope**: Three field types, write rules on existing fields, one Account preference and one production Migration. No generated type changes, schema indexes, new query operators, broad settings, or OpenAPI constraints.

The design choices and rejected alternatives are recorded in [research.md](research.md).

## Constitution Check

### Before Phase 0: pass

- **I. Realworld first.** Conduit has four concrete uses: publish validation, comment dates, draft tags, and digest opt-out. Package tests alone are not sufficient.
- **II. One way per job.** Extend the current Model and Record packages; keep `Db`, Kysely, Generic views, and existing form transport. TanStack has no counterpart that owns Model field Schemas, Dialect codecs, or Migrations. No conditional feature needs to start.
- **III. Typed Effects.** Use Effect Schemas before Service writes, retain the current field-keyed failure and RPC/Controller decode boundaries, and keep Repository programmer mistakes as defects.
- **IV. Local defaults.** Keep Node and SQLite as the no-service default. Only verification that exercises Postgres needs that service.
- **V. Private data stays private.** Read and save the digest preference only for the authenticated viewer; omit it from shared data and public REST. No page-sharing changes are in scope.

### After Phase 1: pass for design

- [Data model](data-model.md) and [contracts](contracts/model-fields.md) separate read Schemas, write rules, and column metadata. The Model-to-Record handoff is structural; no new package import edge, file convention, Analyzer code, or dependency is needed. Extend the existing architecture checks to prove no SQL driver enters browser code.
- The contract keeps Model persistence authoritative without removing Record Type overrides or permissive Drafts. It places the digest preference in a private Settings Loader and the send decision in the Job, not in browser data or an enqueue-time snapshot. Test two accounts and a signed-out request; the public cache protocol itself does not change.
- [Quickstart](quickstart.md) covers the test gates and a populated Migration on both Dialects. A skipped Postgres run does not satisfy SC-003. Update the database and Records guides, README tables, `CONTEXT.md` term, and generated API reference at implementation. Do not hand-edit generated files. No required downstream app migration is expected for existing Model declarations; document any actual breaking change in `upgrading.mdx`. Close Roadmap 12.1 only after the release checks pass.

## Project Structure

### Documentation (this feature)

`specs/038-model-fields/`: [spec](spec.md), `plan.md`, [research](research.md), [data model](data-model.md), [contract](contracts/model-fields.md), and [quickstart](quickstart.md). `/speckit-tasks` creates `tasks.md` next.

### Source code (repository root)

| Area                                                                 | Existing paths and work                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model declarations, codecs, and DDL (FR-001–003, FR-005–008, FR-010) | `packages/model/src/index.ts`, `server.ts`, and `migrations.ts`: keep read and write Schemas separate; adapt Kysely bindings and results without a new driver; emit the new column types and defaults without adding rule data to snapshots. Extend `packages/model/src/__tests__/` with SQLite, Postgres, and type coverage.                                                                                                                                                                                                                       |
| Serializer and Record Type (FR-003–005, FR-009–010)                  | `packages/record/src/serializer.ts` and `define-record.ts`: use Model create/update checks in Serializer operations, provide structural Record Type defaults, and preserve explicit overrides and Drafts. Extend `packages/record/src/__tests__/`; exercise current Generic view error projection in `packages/start/src/__tests__/`.                                                                                                                                                                                                               |
| Conduit publish and REST (FR-003–005, FR-009, SC-001–002, SC-004)    | `apps/realworld/modules/shared/models.ts`, `modules/articles/domain/record.ts`, `modules/comments/domain/`, respective Services, `errors.ts`, and `modules/shared/form.tsx`: move only existing nonblank rules plus the new title limit. Use a changed-fields patch on the publish edit path in `app/(guarded)/editor/_editor.tsx`. Add the native new-article form method in `server/articles-api.rpc.ts` using the existing form transport and the same publish Service. Preserve author access, existing Saved drafts, and field-local feedback. |
| Conduit datatypes and upgrade (FR-001, FR-006–008, SC-003–004)       | `apps/realworld/modules/shared/models.ts`, `modules/shared/services/migrations/`, `modules/comments/services/comment-repository.ts`, and `modules/articles/services/{draft-repository,drafts}.ts`: convert the fields and keep the joins and upsert on the existing `run` path. Add a dedicated dual-Dialect upgrade scenario in `apps/realworld/test/`. Extend `test/models.test.ts` checks for the new native types.                                                                                                                              |
| Digest opt-out (US3, FR-001, SC-005)                                 | `apps/realworld/app/(guarded)/settings/page.tsx`, `server/identity-api.rpc.ts`, `modules/shared/loaders.ts`, `modules/identity/services/`, `middleware.ts`, and `modules/articles/services/digest.tsx`: expose the viewer-only setting, save explicit `false` through the existing multipart form, and filter dispatch and send eligibility. Use existing English/German messages and a labeled native checkbox. Exercise both form paths, an already queued Job, and private response shapes.                                                      |
| Documentation and verification (SC-006)                              | `apps/docs/content/docs/{database,records}.mdx`, `README.md`, and `CONTEXT.md`. Use `<include>` of realworld source for guide samples. Regenerate API via `pnpm --filter docs generate:api`. Extend `.github/workflows/ci.yml` to provide a separate disposable Postgres database for the populated upgrade test, and add its URL variable to `turbo.json` test environment inputs and cache keys. Do not change application defaults.                                                                                                              |

**Delivery order:** Prove title rules end-to-end first, including legacy partial edits. Then add field codecs and verify own queries and a populated date/tag upgrade. Finish the same Migration with the boolean preference and test both Settings submissions and queued Jobs. Run each affected check after its slice, then the release gates. Keep production code changes out of this planning phase.

## Complexity Tracking

No constitutional exceptions. The server-only Kysely adaptation is needed because typed own queries do not construct Model instances. Keep conversion in that one boundary and do not add another query API.
