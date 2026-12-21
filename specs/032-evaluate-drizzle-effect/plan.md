# Implementation Plan: Evaluate Drizzle ORM with Effect 4

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [032](spec.md)

**Input**: `specs/032-evaluate-drizzle-effect/spec.md`

## Summary

Evaluate roadmap 10.1 without replacing Conduit's SQL. Before either story runs on a dialect, prove that the current Effect `Db` executes typed Drizzle statements and that raw SQL sees a Drizzle write inside the same transaction. Verify that rollback removes the write. Compare author lists and mixed transactions on both drivers. Publish one evidence record, not a production integration.

**Dependencies:** `ROADMAP.md` marks 1.20 (Postgres) and 4.1 (Effect 4) done. Recheck both baselines before the trial. Phase 9 and 10.5 are independent. Keep 10.2 to 10.4 closed unless the complete matrix passes.

## Technical Context

**Language/Version**: TypeScript 5, Node 22, pnpm 11.1.3.\
**Primary Dependencies**: `@sleekstack/db`, Effect 4.2.1 `effect/sql`, `@effect/sql-pg` 4.2.1. Trial only: `drizzle-orm@0.45.4`, not installed by this plan.\
**Storage**: `node:sqlite` in memory by default, disposable Postgres 17 for required second run. Existing Migrations only.\
**Testing**: Vitest, TypeScript, `@sleekstack/testing`, Turbo and `sleekstack check`.\
**Target Platform**: Node server and CI.\
**Project Type**: Server package and Conduit integration evaluation.\
**Performance Goals**: No speed claim. Bound tests by runner timeouts and treat deadlock as failure.\
**Constraints**: One transaction context, bound parameters, no new pool, driver, SQL engine, Migration generator or production imports.\
**Scale/Scope**: Two dialects, four read comparisons and eight mixed writes, including four typed failures.

## Constitution Check

`.specify/memory/constitution.md` v1.0.0. Both checks concern the design, not compatibility.

| Principle           | Pre-research                             | Post-design                                                                                                      |
| ------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| I. Realworld first  | Pass: author list and failed publication | Pass: Conduit service oracle and fresh state tests on both drivers                                               |
| II. One way per job | Pass: db owns SQL execution              | Pass: Drizzle builds statements only. `TANSTACK.md` reserves collections for the client. No second database API. |
| III. Typed Effects  | Pass: preserve service Schemas           | Pass: typed select, decoded result and tagged rollback outside the transaction. No RPC change.                   |
| IV. Local defaults  | Pass: retain SQLite                      | Pass: Postgres required for evidence only, not startup                                                           |
| V. Privacy          | Pass: no change to page sharing          | Pass: synthetic viewers, unchanged server Policies and Session/cache rules. No shared output or secrets.         |

Architecture and release: pass for planning. Keep trial imports test-only and enforce this in architecture tests. No discovery, Analyzer, generated files or public API changes. No guide or upgrade change for a discarded experiment. Any later shipping feature needs its own guide with realworld includes, README, generated API and migration notes if breaking. Do not mark the roadmap complete on plan approval.

## Project Structure

### Documentation (this feature)

`specs/032-evaluate-drizzle-effect/`: [spec](spec.md), [plan](plan.md), [research](research.md), [data model](data-model.md), [interface](contracts/interface.md), [quickstart](quickstart.md). Future evidence: `decision.md` in this directory.

### Source Code (repository root)

- `packages/db/src/sqlite.ts` and `packages/db/src/postgres.ts`: unchanged transaction owners. Run `packages/db/src/__tests__/sqlite.test.ts` and `packages/db/src/__tests__/postgres.test.ts`. Proposed `packages/db/src/__tests__/drizzle-trial.test.ts`: compile, bind, decode and test transaction visibility on each driver.
- `apps/realworld/modules/articles/services/articles.ts` and `apps/realworld/modules/articles/domain/model.ts`: reference list and Schema. `apps/realworld/test/support.ts` and `apps/realworld/test/articles-effects.ts`: app Layer and service access.
- Proposed `apps/realworld/test/drizzle-trial.ts`: typed dialect builders and fixtures. Extend `apps/realworld/test/postgres.test.ts` with sequential paired cases. Check `apps/realworld/test/architecture.test.ts` for production import exclusion.

**Structure Decision**: Keep probes in test scope. Do not export a shared bridge. Phase 0 selected the statement boundary. Phase 1 defines the comparison and failure oracle. At trial time, record failed probes and unrun cases before stopping. Apply the decision contract and rerun baseline checks after removing trial dependencies.

## Complexity Tracking

No constitutional exceptions. The trial does not authorize adoption.
