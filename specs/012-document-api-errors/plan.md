# Implementation Plan: OpenAPI summaries and error responses

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: `specs/012-document-api-errors/spec.md`

## Summary

Show each article operation summary and public failure bodies in both Conduit references. Carry method metadata through server generation and derive script-free HTML from the same OpenAPI document.

## Technical Context

- **Language/Version**: TypeScript ^5.8, Effect ^4.2.1, Node 22.
- **Primary Dependencies**: @sleekstack/analyze reads TypeScript, @sleekstack/ui-vite emits server metadata, @sleekstack/start generates OpenAPI 3.1. Conduit owns public mappings.
- **Roadmap dependencies**: 6.4 extends 1.19; independent of 009 through 011. Derive success from Article rather than hard-coding its fields.
- **Storage**: No new persistence. Generate from discovered Controllers; use local SQLite for HTTP comparisons.
- **Testing**: Vitest 4, Conduit Test app, HTTP requests and browser checks in [quickstart.md](quickstart.md).
- **Target Platform**: Node, Vite development and Standalone server, browsers with and without script.
- **Project Type**: pnpm 11.1.3 and Turbo workspace, framework packages and Conduit.
- **Performance Goals**: Read declarations during analysis, not per request. Group once per operation and reuse shared components.
- **Constraints**: Publish only mapped public Schemas and escaped descriptions. No request values or private notes. Page cache rules are unchanged because both references are Controllers.
- **Scale/Scope**: Class and named Controllers, two existing references and three article methods. No new routes, dispatch or success inference.

## Constitution Check

### Before Phase 0: PASS for planning

I. Conduit outcome: Show each article operation summary and public failure bodies in both Conduit references.

II. @sleekstack/analyze reads TypeScript, @sleekstack/ui-vite emits server metadata, @sleekstack/start generates OpenAPI 3.1. Conduit owns public mappings. Extend existing ownership. No new package or competing implementation. Apply the Wrap TanStack assessment in [research.md](research.md).

III. Keep Effect requirements and failures typed. Decode declared inputs before application logic. No message parsing.

IV. Keep Node and SQLite as the local path. No required remote service.

V. Publish only mapped public Schemas and escaped descriptions. No request values or private notes. Page cache rules are unchanged because both references are Controllers.

**Entry gate**: 6.4 extends 1.19; independent of 009 through 011. Derive success from Article rather than hard-coding its fields. No conditional evaluation item applies. Implementation depends on the named prerequisites passing their acceptance checks.

## Project Structure

### Documentation (this feature)

`specs/012-document-api-errors/` contains [spec.md](spec.md), [plan.md](plan.md), Phase 0 [research.md](research.md) and Phase 1 [data-model.md](data-model.md), [contracts/interface.md](contracts/interface.md) and [quickstart.md](quickstart.md).

### Source Code (repository root)

Implementation order and ownership (planned changes):

- Read method-local descriptions and supported error union members without tightening Controller validation: `packages/analyze/src/controllers.ts`, `packages/analyze/src/typeSchema.ts`
- Forward metadata to the discovered server app and invalidate on documentation edits: `packages/ui-vite/src/server-services.ts`
- Extend optional method metadata. Select declared errors by route and method, group mapped responses and render escaped HTML. Keep legacy responses for unselected methods: `packages/start/src/app.ts`, `packages/start/src/openapi.ts`, `packages/start/src/index.ts`
- Map declared errors using shared public descriptors and existing article JSDoc: `apps/realworld/errors.ts`, `apps/realworld/app/api/_defaults.ts`, `apps/realworld/app/api/_openapi.ts`, `apps/realworld/app/api/articles/[slug]/route.ts`

**Structure Decision**: Class and named Controllers, two existing references and three article methods. No new routes, dispatch or success inference. Retain App Directory and Module conventions. Do not edit generated declarations or API files.

### Verification and release

- Test class and named summaries, missing docs, aliases, unions and opaque failures: `packages/analyze/src/__tests__/controllers.test.ts`, `packages/analyze/src/__tests__/typeSchema.test.ts`
- Check fresh server metadata after a summary-only edit: `packages/ui-vite/src/__tests__/server-services.test.ts`
- Check same-status alternatives, removal, references, escaping and unchanged inputs: `packages/start/src/__tests__/openapi.test.ts`
- Compare the five SC-002 responses plus authenticated missing PUT with both references. Verify 404 and 422 recovery from script-free HTML alone, unchanged responses on unselected methods and no internal fields or private remarks: `apps/realworld/test/rest.test.ts`, `apps/realworld/test/server.test.ts`, `apps/realworld/test/build.test.ts`

Use the scoped commands and acceptance cases in [quickstart.md](quickstart.md). Update `apps/docs/content/docs/controllers.mdx` with `<include>` samples from realworld only, the root and affected package README tables, and regenerate API pages with `pnpm --filter docs generate:api`. Document per-operation opt-in. Only selected methods omit the generic default, including after the last declaration is removed. Keep generated files generator-owned. Record required app changes in `apps/docs/content/docs/upgrading.mdx`. Update `CONTEXT.md` for changed terms. Close the roadmap item and correct its original limitation only after all applicable checks pass. Report failures and skips separately.

### Constitution Check after Phase 1: PASS for design

- I and II: The package and realworld checks above cover the same contract. Existing discovery conventions suffice. Test any changed import rules in `apps/realworld/test/architecture.test.ts`. No new Analyzer diagnostic planned.
- III: [Interface](contracts/interface.md) defines the typed boundary and failure behavior. Test class and named summaries, missing docs, aliases, unions and opaque failures.
- IV: No new persistence. Generate from discovered Controllers; use local SQLite for HTTP comparisons.
- V: Compare five live responses with both references and exclude internal fields and private remarks. No implementation or test pass is implied by this design review.

## Complexity Tracking

No constitutional exceptions requested.
