# Implementation Plan: Separate Worker entry

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [Separate Worker](spec.md)

**Input**: `specs/023-separate-worker/spec.md`, ROADMAP 8.6

## Summary

Build a dedicated Node Worker alongside the Standalone server. Start the existing discovered Layer without HTTP. Use the existing Jobs switch to keep web dispatch active but stop both scoped loops. Preserve combined Docker startup, Mail retry state and transactional Schedule claims.

## Technical Context

- **Language/Version**: TypeScript ^5.8, Effect ^4.2.1, Node 24 ESM.
- **Primary Dependencies**: `sleekstack` CLI, Vite 8 SSR, `@sleekstack/jobs`, `@sleekstack/db`, Events and Mail. No new runtime dependency.
- **Storage**: Shared file SQLite on one host or existing Postgres. No Migration.
- **Testing**: Vitest 4, test clock, separate runtime scopes, Node child processes, actual Docker image.
- **Target Platform**: Node and the existing node:24-slim image.
- **Project Type**: Workspace CLI build and reference app deployment.
- **Performance Goals**: Preserve one-second default idle polling. No HTTP listener in the Worker. Zero web restarts across both registrations.
- **Constraints**: Same release and persistent data. Stop between settled attempts. No new queue, scheduler or external delivery guarantee.
- **Scale/Scope**: One web process, two overlapping Workers, two accounts and two nightly ticks. Default one process.

**Dependencies**: None outstanding. Extends 2.15 and existing Jobs, Schedule, Mail and CLI discovery. 024 depends on these entries, not the reverse. Coordinate `test/build.test.ts` so both features use one build, not concurrent writers to dist.

## Constitution Check

Design assessment against `.specify/memory/constitution.md` v1.0.0. Pass here means the design meets the rule, not that implementation tests ran.

| Gate                     | Pre-research                                      | Post-design                                                                                                                                                         |
| ------------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Realworld first       | Pass: registration and nightly cleanup in Conduit | Pass: built restart, two-clock-tick and Docker checks cover SC-001 to SC-003                                                                                        |
| II. One way per job      | Pass: CLI owns output, Jobs owns execution        | Pass: reuse discovered Layer and existing Config. No TanStack equivalent for Node startup or SQL claims. Update Worker wording in `CONTEXT.md`.                     |
| III. Typed Effects       | Pass: reuse Layer, Config and Job Schemas         | Pass: acquire and dispose ManagedRuntime at process boundary. No new RPC or Controller input.                                                                       |
| IV. Local defaults       | Pass: split is optional                           | Pass: combined Docker command unchanged, writable preview path, SQLite tests                                                                                        |
| V. Privacy               | Pass: no change to Shared page caching            | Pass: verify account-specific Mail and signed-out Home including Loader data. Revalidation matrix not applicable because sharing rules do not change.               |
| Architecture and release | Pass: 8.6 unconditional                           | Pass: virtual build input only, no new app convention, diagnostics or browser imports. Test server-only output and existing architecture rules. No generated edits. |

## Project Structure

### Documentation (this feature)

`specs/023-separate-worker/`: [plan](plan.md), [research](research.md), [data model](data-model.md), [operator contract](contracts/interface.md), [verification](quickstart.md).

### Source Code (repository root)

| Implementation area                                                                                                                                             | Evidence and test paths                                                                                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/cli/src/commands.ts`: two named virtual inputs, same SSR externalization, help and output, eager Worker lifecycle                                     | `packages/cli/src/__tests__/commands.test.ts`: build configuration, role precedence, readiness, stop, disposal and failure. Keep dev `jobs:work` intact.                    |
| `packages/jobs/src/jobs.ts`: reuse dispatch, claim, settle and tick transaction; `apps/realworld/modules/shared/services/jobs.layer.ts`: preserve Config        | `packages/jobs/src/__tests__/jobs.test.ts`: web-only gating, idle wake, competing scopes, restart after retry and tick rollback                                             |
| `apps/realworld/modules/identity/services/welcome.layer.ts` and `apps/realworld/modules/identity/services/welcome.tsx`: exercise unchanged Listener and handler | `apps/realworld/test/mail.test.ts` for recipient and retry; `apps/realworld/test/build.test.ts` for actual built entries, Home, pending rows, signals and no HTTP in Worker |
| `apps/realworld/modules/articles/services/prune-tags-nightly.layer.ts` and `apps/realworld/modules/articles/services/prune-tags.layer.ts`                       | `apps/realworld/test/articles.test.ts`: independent file connections, test clock, insert counts and River tag retention                                                     |
| `apps/realworld/Dockerfile`: retain CMD and web health check, provide writable preview location for `apps/realworld/modules/shared/services/mailer.layer.ts`    | `apps/realworld/test/architecture.test.ts`, build suite and default Docker smoke in quickstart                                                                              |

**Structure Decision**: Extend the CLI virtual build, not the App Directory. Reuse `virtual:sleek/server-app` as in the dev command. Keep deployment settings in `apps/realworld/.env.example`. Document the Worker health check override and shared volume in `apps/docs/content/docs/deploy.mdx` and `apps/docs/content/docs/jobs.mdx`. Use realworld `<include>` samples only. Update `README.md`, `packages/cli/README.md`, `packages/jobs/README.md` and `apps/realworld/README.md` where relevant. Check API output via `pnpm --filter docs generate:api` and `apps/docs/test/guides.test.ts`. No required app migration. After [verification](quickstart.md), update 2.15's limitation and 8.6 in `ROADMAP.md`.

## Complexity Tracking

No constitutional exceptions.
