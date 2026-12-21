# Implementation Plan: Resize linked avatars safely

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [014](spec.md)

**Input**: `specs/014-resize-remote-avatars/spec.md`, roadmap 7.2.

## Summary

Keep server fetching off by default. When enabled, Conduit resolves a username to its current linked avatar. Storage checks every destination, limits the entire attempt and emits only a completed WebP. Feed rendering never waits for the provider.

## Technical Context

- **Language/Version**: TypeScript 5.8+, Node 24, Effect 4.
- **Primary Dependencies**: `@sleekstack/storage`, Node DNS/HTTPS and child processes, sharp 0.35, new `ipaddr.js` for address parsing. Use Effect Config, Schema and scoped cancellation.
- **Storage**: existing SQLite profile and local uploads. No remote persistence or schema migration.
- **Testing**: Vitest 4, controlled DNS, dial recorder, test clock, sharp and Standalone server smoke test.
- **Target Platform**: Node server, SSR and browser navigation.
- **Project Type**: package extension and Conduit Controller.
- **Performance Goals**: zero outbound requests by default, one total 3 s test deadline, 2 MiB and 4 MP inclusive test ceilings.
- **Constraints**: exact HTTPS approval, no private connections, leaked credentials, partial output or automatic retry. Limit active child decodes to two per process and reject excess work without an unbounded queue.
- **Scale/Scope**: public profile portraits only, up to three checked redirects. Not a general proxy.

## Constitution Check

| Principle           | Before Phase 0                                            | After Phase 1                                                                                                                                        |
| ------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Realworld first  | Pass: feed and profile pictures.                          | Pass: Test app compares default, enabled, rejected and failed pictures with usable author links.                                                     |
| II. One way per job | Pass: Storage owns Image sizes, identity owns the source. | Pass: share width rules and sharp behavior. No TanStack counterpart for network policy or decoding.                                                  |
| III. Typed Effects  | Pass: use a Controller and Config module.                 | Pass: Schema-decode params, settings and Loader result. Map tagged failures to empty responses.                                                      |
| IV. Local defaults  | Pass: no provider required.                               | Pass: empty origins disable fetching. SQLite and uploaded avatars unchanged.                                                                         |
| V. Privacy          | Pass: server must enforce approval.                       | Pass: fresh credential-free requests, direct-request checks and two Session captures. No Shared page changes, so no revalidation comparison applies. |

**Dependencies and gates:** No numbered prerequisite. Reuse 2.9 independently of 013 and 018. Add server/browser boundary tests. Use existing Controller, Layer File and RPC File conventions, Vite generation and Analyzer checks. No new discovery or diagnostic codes. Do not enable until policy, cancellation and packaged decoder tests pass.

## Project Structure

### Documentation (this feature)

`specs/014-resize-remote-avatars/`: [Phase 0 research](research.md), [Phase 1 model](data-model.md), [interface](contracts/interface.md), [verification](quickstart.md) and this plan.

### Source Code (repository root)

| Area             | Source and tests for implementation                                                                                                                                                                                                                                                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Server transport | `packages/storage/package.json`, `packages/storage/src/index.ts`, `packages/storage/src/storage.ts`, new `packages/storage/src/remote-image.ts` and `packages/storage/src/remote-decode.ts`. Share width normalization. Ship decoder as an explicit compiled package entry, resolve from installed package, not the working directory.                                         |
| Package tests    | New `packages/storage/src/__tests__/remote-image.test.ts` checks every connection, limits and cleanup. `packages/storage/src/__tests__/storage.test.ts` protects local behavior.                                                                                                                                                                                               |
| Policy           | `apps/realworld/modules/shared/services/config.ts`, `apps/realworld/.env.example`, new `apps/realworld/modules/identity/services/avatars.layer.ts` and `apps/realworld/app/avatars/[username]/route.ts`. Reuse `apps/realworld/modules/identity/services/identity.ts` for profile lookup.                                                                                      |
| Browser boundary | `apps/realworld/server/identity-api.rpc.ts`, new `apps/realworld/modules/identity/application/avatar-mode.ts` exported by `apps/realworld/modules/identity/index.ts`. Declare Loader in `apps/realworld/app/layout.tsx` and update prefetch lists in `apps/realworld/modules/shared/loaders.ts`. Read the Loader in `apps/realworld/modules/identity/presentation/avatar.tsx`. |
| Callers          | Pass username in `apps/realworld/app/layout.tsx`, `apps/realworld/app/profile/_profile.tsx`, `apps/realworld/app/article/[slug]/page.tsx` and `apps/realworld/modules/articles/presentation/preview.tsx`.                                                                                                                                                                      |
| App tests        | New `apps/realworld/test/remote-avatars.test.ts`, `apps/realworld/test/architecture.test.ts` and `apps/realworld/test/build.test.ts` cover browser isolation, direct calls, hydration and deployment.                                                                                                                                                                          |

**Structure Decision**: Keep transport and cancellation server-only. Separate native decode so a deadline can stop work. Keep policy and user lookup in Conduit. Never import shared Loader collections back into identity.

**Release**: Run quickstart checks, regenerate declarations via Vite and API pages via `generate:api`. Update `apps/docs/content/docs/storage.mdx` and `apps/docs/content/docs/security.mdx` with realworld `<include>` samples only, `README.md`, `packages/storage/README.md` and `CONTEXT.md` for linked avatars. No mandatory migration. Update 2.9 and 7.2 in `ROADMAP.md` only after acceptance.

## Complexity Tracking

No constitutional exceptions.
