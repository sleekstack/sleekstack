# Implementation Plan: Static export of public Conduit pages

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [022](spec.md)

**Input**: `specs/022-export-static-pages/spec.md`

## Summary

Export selected public prerenders to a new directory with complete documents and only required local assets. Report every selection. Prevent publication of invalidated results and leave previous releases untouched.

## Technical Context

**Language/Version**: TypeScript 5.8+, Effect 4.2.x, Vite 8.

**Primary Dependencies**: `sleekstack` CLI, `@sleekstack/start`, `@sleekstack/router`, `@sleekstack/cache`, Node fs. Declare parse5, postcss, postcss-value-parser and parse-srcset for structural asset handling in the CLI only.

**Storage**: Existing source databaseCache generations, same-filesystem staging and immutable release directories. No runtime database on host.

**Testing**: Vitest 4, temporary production build, isolated SQLite, file inspection and non-Node HTTP host.

**Target Platform**: Node at export time, ordinary directory-index file hosting at read time.

**Project Type**: CLI and server library with a Conduit deployment example.

**Performance Goals**: One preparation per selected variant and one materialization per distinct asset source. Zero required local asset misses on four direct visits.

**Constraints**: No hydration, Session, private files, remote crawling or fallback to stale HTML. Only short generation checks and rename under lock.

**Scale/Scope**: Roadmap 8.5 extends 2.7 and 2.15. Four selected English/German documents, two exports and 24 static visits.

**Dependencies**: Requires [019](../019-prerender-locales/spec.md) (8.2), including 016 language behavior. Honor 017 domains and 018 runtime public values when enabled. Use one configured origin per release. Share locale-neutral generation checks with 020, not its stale policy. Use 019's `pageVersions.read` and `pageVersions.commit` without requiring the optional refresh ownership operations. Neither 020 nor 021 is required. Test private draft cover exclusion when 011 is available; it is not a prerequisite. TanStack Query cannot own file publication.

## Constitution Check

| Principle | Pre-research                                                  | Post-design                                                                                                              |
| --------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| I         | Pass: host the four Conduit feeds without Node.               | Pass: real build, mixed selection and file-only acceptance tests.                                                        |
| II        | Pass: CLI owns files; start owns anonymous preparation.       | Pass: extend 019, keep filesystem and parsers out of browser imports. Test boundary in architecture and CLI suites.      |
| III       | Pass: use typed preparation and release Effects.              | Pass: decode command arguments, return discriminated reasons, preserve existing access checks. No new RPC or Controller. |
| IV        | Pass: local build and SQLite.                                 | Pass: no new service; verify shared generations across connections and static host without app.                          |
| V         | Pass: private output forbidden even for signed-in initiators. | Pass: allowlisted sources, inert public transfer, all-file scan and two-account live and static checks.                  |

## Project Structure

### Documentation (this feature)

`specs/022-export-static-pages/`: [plan](plan.md), [research](research.md), [data model](data-model.md), [interface](contracts/interface.md), [verification](quickstart.md).

### Source Code (repository root)

- `packages/cli/src/commands.ts`, proposed `packages/cli/src/export.ts`, `packages/cli/package.json`, `pnpm-lock.yaml`: command, matching production-mode app load, document and asset graph, staging and JSON report. Test in `packages/cli/src/__tests__/commands.test.ts` and proposed `packages/cli/src/__tests__/export.test.ts`.
- `packages/start/src/start.ts`, `packages/start/src/pageCache.ts`, `packages/start/src/node.ts`, `packages/router/src/server.ts`: filter 019 enumeration before rendering, settle Deferred loaders before string rendering, reuse `inDocument` with final Metadata. Test `packages/start/src/__tests__/start.test.ts`, `packages/start/src/__tests__/node.test.ts` and `packages/router/src/__tests__/stream.test.ts`.
- Extend 019 generation coordination in `packages/cache/src/cache.ts`, `packages/cache/src/memory.ts`, `packages/cache/src/database.ts` with a guarded release callback. Verify lock order, failed rename and publication races in `packages/cache/src/__tests__/cache.test.ts`.
- `apps/realworld/package.json`: add an export script forwarding arguments. Use `apps/realworld/server.ts`, `apps/realworld/index.html` and 019 feeds. Test in `apps/realworld/test/build.test.ts`, `apps/realworld/test/page-cache.test.ts`, `apps/realworld/test/architecture.test.ts` and proposed `apps/realworld/test/export.test.ts`.

**Structure Decision**: Load server operations via the existing app loader. No browser dependency on CLI or Node. No discovery convention, Analyzer change or mandatory migration. Define snapshot in `CONTEXT.md`. Update `apps/docs/content/docs/cli.mdx`, `apps/docs/content/docs/deploy.mdx` with realworld `<include>` samples and live-only limits, relevant `README.md` tables and generated API via `generate:api`. Update `ROADMAP.md` 2.7, 2.15 and 8.5 only after acceptance checks pass.

## Integration order

Test denied sources, missing dependencies and generation conflicts before enabling publication. Enforce anonymous preparation and the nested asset allowlist before reading sources. Test staged output and the guarded release with a simulated rename before connecting the command. Repeat with actual release directories and inspect every file.

## Complexity Tracking

No constitutional exceptions.
