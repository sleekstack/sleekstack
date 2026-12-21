# Implementation Plan: Shared realtime broker for Notifications

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [Shared Notifications](spec.md)

**Input**: `specs/024-share-notifications/spec.md`, ROADMAP 8.7

## Summary

Offer a server-only PostgreSQL LISTEN/NOTIFY Layer for `Realtime`. Use one scoped listener per web process. Keep memory as the default. On connection, publication and broker recovery, read the authenticated recipient's saved unread count. Preserve numeric SSE and prevent a previous viewer's stream from updating the next viewer's bell.

## Technical Context

- **Language/Version**: TypeScript ^5.8, Effect ^4.2.1, Node 24 ESM.
- **Primary Dependencies**: `@sleekstack/realtime`, `@sleekstack/notifications`, Auth, Db, Jobs and existing browser EventSource. Proposed direct server dependency `@effect/sql-pg` ^4.2.1, already resolved for Db.
- **Storage**: Existing `sleek_notifications` in SQLite or Postgres. Optional Postgres broker stores no inbox state. No Migration.
- **Testing**: Vitest 4, jsdom source lifecycle, test clock, HTTP SSE, independent Node processes and isolated Postgres driver tests.
- **Target Platform**: Node web and Worker, SSE browsers. Default Docker needs no broker.
- **Project Type**: Workspace library driver and Conduit integration.
- **Performance Goals**: Normal delivery before the 30-second fallback read. One shared LISTEN connection per listening process, one read in flight per stream. First recovered count correct without a new publication.
- **Constraints**: Trusted broker database, session-capable connections, bounded publish and reconnect, no replay, no Mail changes or WebSockets.
- **Scale/Scope**: Separate web and Worker, two accounts and visitor, browser and broker outages, one-process parity.

**Dependencies**: Implementation requires 023 (8.6) built roles, shared persistent Db and restart tests. See [023 contract](../023-separate-worker/contracts/interface.md). Extend 1.15 and 1.13. Broker choice resolved as an opt-in proposal only. No deployment. Both roles must use the same broker database and inbox; the two databases need not be the same as each other.

## Constitution Check

Design assessment against `.specify/memory/constitution.md` v1.0.0. Implementation remains gated on 023 and verification.

| Gate                     | Pre-research                                                      | Post-design                                                                                                                                                                                           |
| ------------------------ | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Realworld first       | Pass: Worker follow updates Conduit's bell                        | Pass: real two-process delivery, account switch and both outage scenarios cover SC-001 to SC-003                                                                                                      |
| II. One way per job      | Pass: Realtime owns transport and Notifications owns unread state | Pass: same Tag, Controller and SSE. TanStack has no broker or Node LISTEN implementation. No second inbox or queue.                                                                                   |
| III. Typed Effects       | Pass: keep Session and Schema checks                              | Pass: typed Config and SQL acquisition, scoped transport, decoded envelope and count. GET declares no recipient input. Existing RPC unchanged.                                                        |
| IV. Local defaults       | Pass: optional shared mode only                                   | Pass: absent URL selects memory. Run common Channel, isolation and reconnect cases on both drivers.                                                                                                   |
| V. Privacy               | Pass: server must select recipient                                | Pass: Session on every open, no-store, expired cookie and forged selector tests, sign-in generation guard. No Shared page cache or revalidation change, so the revalidation matrix is not applicable. |
| Architecture and release | Pass for design: 8.7 needs 8.6 plus broker selection              | Pass for design: chosen driver isolated by subpath and architecture tests. Existing Layer File convention. No Analyzer code or generated edits. Do not start implementation before 023.               |

## Project Structure

### Documentation (this feature)

`specs/024-share-notifications/`: [plan](plan.md), [research](research.md), [data model](data-model.md), [contract](contracts/interface.md), [verification](quickstart.md).

### Source Code (repository root)

| Proposed implementation or reuse                                                                                                                                                          | Test paths and coverage                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/realtime/package.json`, `pnpm-lock.yaml`, new `packages/realtime/src/postgres.ts`: scoped driver and server subpath, not a root re-export                                       | New `packages/realtime/src/__tests__/postgres.test.ts`: two pools, confirmed subscription, loss and recovery, invalid envelopes, release and shared driver cases                                                                                                                |
| `packages/realtime/src/realtime.ts`, `packages/realtime/src/index.ts`: optional readiness and snapshot support, preserve raw streams                                                      | `packages/realtime/src/__tests__/realtime.test.ts`: initial race, serialized refresh, duplicate and late values, zero, publisher-only failure fallback, cancellation and raw SSE compatibility                                                                                  |
| `packages/notifications/src/notifications.ts`: retain recipient query and numeric publication after writes                                                                                | `packages/notifications/src/__tests__/notifications.test.tsx`: saved counts, markAllRead and no duplicate insert or Mail during broker loss                                                                                                                                     |
| `apps/realworld/modules/shared/services/config.ts`, `apps/realworld/modules/shared/services/realtime.layer.ts`, `apps/realworld/.env.example`: optional redacted URL and driver selection | `apps/realworld/test/architecture.test.ts`: restrict Postgres import to server services. `apps/realworld/test/build.test.ts`: exclude driver and secret from client, use 023 children and `apps/realworld/modules/identity/services/notify-followed.tsx` for actual publication |
| `apps/realworld/app/live/notifications/route.ts`, `apps/realworld/modules/shared/live.ts`, `apps/realworld/app/layout.tsx`: Session-derived snapshot and viewer lifecycle                 | `apps/realworld/test/server.test.ts`: update first-frame expectations, direct access, expiry, recovery. New `apps/realworld/test/live.test.ts`: sign-out, same-browser switch, late callbacks, Loader fallback and zero                                                         |

**Structure Decision**: Keep server dependencies outside the browser entry. Use existing Layer discovery and the existing bell, not a new route. Include actual realworld sources in `apps/docs/content/docs/realtime.mdx`, `apps/docs/content/docs/notifications.mdx` and `apps/docs/content/docs/deploy.mdx` with `<include>` only. Update `README.md`, `packages/realtime/README.md`, `packages/notifications/README.md` and `apps/realworld/README.md` where relevant. Include the server subpath in API generation via `apps/docs/scripts/generate-api.mjs`, run `pnpm --filter docs generate:api` and verify `apps/docs/test/guides.test.ts`. No required app migration. Only after [verification](quickstart.md) passes, update 8.7 and the shared-broker limitation of 1.15 in `ROADMAP.md`. Keep WebSockets out of scope.

## Complexity Tracking

No constitutional exceptions.
