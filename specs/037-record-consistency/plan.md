# Implementation Plan: Record consistency after a write

**Branch**: `develop` | **Date**: 2026-12-15 | **Spec**: [spec.md](spec.md)

**Input**: [Feature 037](spec.md), implemented production fix following the [036 reproduction](../036-evaluate-tanstack-db/decision.md#what-prevented-the-stale-write).

## Summary

Model uses the current slot state as a request version. Share work only while that state is unchanged. Check the decoded id and version immediately before ingestion. In Conduit, acknowledge both sides of a rename and each successful deletion so earlier lists and Loaders cannot undo those writes. Eviction also protects against pending finds.

## Technical Context

- **Language/Version**: TypeScript ^5.8.0.
- **Primary Dependencies**: Effect ^4.2.1, existing SleekStack core atoms and UI Store.
- **Storage**: In-memory Identity Map and per-Store article ordering. No database changes.
- **Testing**: Vitest ^4.1.12, controlled Deferred replies and Conduit integration tests.
- **Target Platform**: Live application Store in Conduit, Node test environment.
- **Project Type**: Workspace library and reference web app.
- **Performance Goals**: One adapter call for concurrent readers of an unchanged slot. No waiting for superseded work before starting a replacement.
- **Constraints**: Preserve typed failures, Store disposal and existing Model signatures. No new dependency or second record store.
- **Scale/Scope**: One Store, Record Type and id per lookup. Conduit checks each returned article independently.

## Constitution Check

Design review before and after mapping the implementation:

| Principle                     | Result and evidence                                                                                                                                 |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Realworld first            | Conduit editor, article page and Settings use the fix. Delayed reads and mixed deletions have [app tests](acceptance.md).                           |
| II. One way per job           | `@sleekstack/model` owns adapter ingestion. Conduit owns service acknowledgements and list order. No collection replacement or new import boundary. |
| III. Typed Effects            | Adapter and Schema failures propagate. Only obsolete or misdirected successes interrupt. No RPC input changes.                                      |
| IV. Local defaults            | No new service, driver or persistence requirement. Node and SQLite stay available.                                                                  |
| V. Private data stays private | No change to authorization, page sharing or exports. Separate Stores remain isolated. A refused deletion does not evict the record.                 |

No file convention, analyzer diagnostic, generated API change or app migration. The Model README and `find` documentation describe the corrected behavior. Focused evidence is not a release check. See [verification limits](acceptance.md#limits).

## Project Structure

### Documentation (this feature)

`specs/037-record-consistency/` contains the [specification](spec.md), [checklist](checklists/requirements.md), this plan, [research](research.md), [data model](data-model.md), [contract](contracts/interface.md), [quickstart](quickstart.md), [tasks](tasks.md) and [acceptance evidence](acceptance.md).

### Source Code (repository root)

- `packages/model/src/{registry,record,adapter}.ts`: stable slot, state replacement and scoped lookup. Tests: `packages/model/src/__tests__/adapter.test.ts`.
- `apps/realworld/modules/articles/application/record.ts` and `apps/realworld/modules/articles/index.ts`: write helpers and article module exports.
- `apps/realworld/app/`: guarded editor and Settings actions, plus article owner actions. [Tasks](tasks.md) identify the exact paths.
- `apps/realworld/test/`: controlled races, page entry, editor and deletion assertions.

**Structure Decision**: Keep both guards at the write paths. Neither depends on which page is mounted.

## Complexity Tracking

No exception. The existing slot state and article clock provide both ordering signals.
