# Implementation Plan: Runtime Public variables

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: `specs/018-runtime-public-values/spec.md`

## Summary

Resolve selected public values once before startup. Use the same validated deployment origin for Mail, server Metadata and browser navigation. Deliver only overrides as inert data. With no selection the build value wins everywhere.

**Dependencies**: 8.1 extends 2.13. No feature prerequisite. Expose the declaration and transfer mechanism to 017. Do not implement domain routing here.

## Technical Context

**Language/Version**: TypeScript ^5.8, Effect ^4.2.1, Node 24 reference runtime.

**Primary Dependencies**: @sleekstack/start owns resolution and document transfer. The CLI wires startup. Conduit declares the allowed keys. Vite retains its existing public build boundary.

**Storage**: Frozen deployment and document values. No persistent client store. Separate cached public output by configured origin.

**Testing**: Vitest 4, jsdom, realworld request tests and Standalone server checks. See [quickstart](quickstart.md).

**Target Platform**: Node and browsers, Vite 8 development and production builds.

**Project Type**: pnpm and Turbo monorepo, framework packages and Conduit reference app.

**Performance Goals**: No extra request before hydration. Resolve once per deployment, not once per Mail or Page.

**Constraints**: Use Effect Config and a Schema for each selected value. Surface typed key-only failures before any listener or Mail action. No change to RPC or Controller inputs.

**Scale/Scope**: One build, default and two selected deployments, three visitor identities and three invalid configurations.

## Constitution Check

### Pre-research gate

- I. Realworld first: Resolve selected public values once before startup. Use the same validated deployment origin for Mail, server Metadata and browser navigation. Deliver only overrides as inert data. With no selection the build value wins everywhere.
- II. One way per job: @sleekstack/start owns resolution and document transfer. The CLI wires startup. Conduit declares the allowed keys. Vite retains its existing public build boundary. Wrap TanStack review: no framework-independent TanStack primitive owns this server and document policy. Keep the existing router, Query integration and Cache.
- III. Typed Effects: Use Effect Config and a Schema for each selected value. Surface typed key-only failures before any listener or Mail action. No change to RPC or Controller inputs.
- IV. Local defaults: Node and SQLite remain sufficient. No new external driver or service.
- V. Privacy: Session requests bypass Shared page reads and writes and receive `Cache-Control: private, no-store`. Revalidation uses fresh anonymous services. Compare both accounts and a signed-out reader before and after it.

**Pre-research result:** Design may proceed under Constitution 1.0.0. The dependency conditions above apply before implementation.

### Post-design gate

- I and II: Require one build to pass five URL checks per selected deployment. Check default Mail, three invalid boots, three visitors and both output streams for disclosure. The package and realworld tests below are release gates, not reported results.
- III and IV: Allow main to consume only the browser-safe site reader and client decoder. Restrict Config and environment access to server code. Test a forbidden server import and preserve the Vite environment checks. Enforce the import rules in `apps/realworld/test/architecture.test.ts`. No new file convention or Analyzer diagnostic is needed. Use existing discovery and generators.
- V: [Interface](contracts/interface.md) separates anonymous variants by configured origin, locale and pathname plus ordered query. Invalidate by locale-neutral pathname across all variants. Test public HTML and encoded Loader data separately. Use the same identity for 020 refresh, 021 completion and 022 export.

**Post-design result:** Pass for design. No exception requested. Implementation and release checks remain pending.

## Project Structure

### Documentation (this feature)

`specs/018-runtime-public-values/` contains [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/interface.md](contracts/interface.md) and [quickstart.md](quickstart.md).

### Source Code (repository root)

- Add `packages/start/src/publicValues.ts` for declaration validation and resolution. Export the server API from `packages/start/src/index.ts` and the safe decoder from `packages/start/src/client.ts`. Wire `packages/start/src/start.ts`, `packages/start/src/node.ts` and `packages/cli/src/commands.ts` before listening. Reuse the same configuration for CLI service startup.
- `apps/realworld/modules/shared/services/config.ts`, `apps/realworld/modules/shared/site.ts`, `apps/realworld/server.ts`, `apps/realworld/dev.ts` and `apps/realworld/main.tsx`: unify build defaults and selected overrides. Align `apps/realworld/Dockerfile` runtime pin documentation. Verify `apps/realworld/modules/identity/services/recovery.tsx` and other conduitConfig.url consumers use the resolved origin.
- `apps/realworld/app/article/[slug]/_metadata.ts` reads the site origin via Effect. Scope cached output in `packages/start/src/pageCache.ts` by configured origin. Do not insert runtime JSON into the shared render itself.
- Extend `packages/start/src/__tests__/node.test.ts`, `packages/start/src/__tests__/client.test.ts`, `packages/start/src/__tests__/start.test.ts` and `packages/cli/src/__tests__/commands.test.ts`. Keep `packages/ui-vite/src/server-services.ts` unchanged; verify its existing guard with `packages/ui-vite/src/__tests__/server-services.test.ts`.
- Extend `apps/realworld/test/build.test.ts`, `apps/realworld/test/mail.test.ts`, `apps/realworld/test/site-files.test.ts`, `apps/realworld/test/article.test.ts` and `apps/realworld/test/page-cache.test.ts`. Capture Mail in isolated test directories or memory, never send externally.

**Structure Decision**: Allow main to consume only the browser-safe site reader and client decoder. Restrict Config and environment access to server code. Test a forbidden server import and preserve the Vite environment checks. Extend the existing packages rather than creating a second implementation.

### Documentation and release

Update `apps/docs/content/docs/config.mdx`, `apps/docs/content/docs/deploy.mdx` using `<include>` of realworld files only. Update `README.md`, the relevant package README tables, `apps/realworld/README.md` and the Public variable entry in `CONTEXT.md`. Regenerate the API reference with `pnpm --filter docs generate:api`. Let Vite generate declarations. Document the Mail behavior change: deployments that previously changed only the runtime URL must select PUBLIC_CONDUIT_URL explicitly and align the transport pin. Record required app changes in `apps/docs/content/docs/upgrading.mdx`. Run [all affected checks](quickstart.md) before updating `ROADMAP.md` and the original limitation.

## Complexity Tracking

No constitutional violations.
