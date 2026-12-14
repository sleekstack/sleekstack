# Implementation Plan: Multipart RPC and Form fallback

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: `specs/010-multipart-uploads/spec.md`

## Summary

Save a Settings picture and profile together with either submission path. Delegate bounded multipart parsing to Storage and keep one attempt counter across RPC, Form fallback and Controller.

## Technical Context

- **Language/Version**: TypeScript ^5.8, Effect ^4.2.1, Node 22.
- **Primary Dependencies**: @sleekstack/storage owns Upload decoding with a streaming parser (proposed busboy); @sleekstack/start owns transport; identity owns Session and Rate limit.
- **Roadmap dependencies**: 6.2 extends 1.14 and 2.8. Require 009 field paths and private feedback; expose reusable file admission for 011.
- **Storage**: Local disk Storage and Db, memory Storage in tests. No new database or driver.
- **Testing**: Vitest 4, Conduit Test app, HTTP requests and browser checks in [quickstart.md](quickstart.md).
- **Target Platform**: Node, Vite development and Standalone server, browsers with and without script.
- **Project Type**: pnpm 11.1.3 and Turbo workspace, framework packages and Conduit.
- **Performance Goals**: Stop at the first excess byte. One stream pass and bounded file buffer. Ten attempts per viewer per hour.
- **Constraints**: Reject Cross-site writes, unknown targets and missing viewers. Keep 009 private feedback and Session cache bypass. No change to page sharing.
- **Scale/Scope**: One optional Settings image and one required Controller image. Inject the parser on the server to exclude Node and sharp from the client.

## Constitution Check

### Before Phase 0: PASS for planning

I. Conduit outcome: Save a Settings picture and profile together with either submission path.

II. @sleekstack/storage owns Upload decoding with a streaming parser (proposed busboy); @sleekstack/start owns transport; identity owns Session and Rate limit. Extend existing ownership. No new package or competing implementation. Apply the Wrap TanStack assessment in [research.md](research.md).

III. Keep Effect requirements and failures typed. Decode declared inputs before application logic. No message parsing.

IV. Keep Node and SQLite as the local path. No required remote service.

V. Reject Cross-site writes, unknown targets and missing viewers. Keep 009 private feedback and Session cache bypass. No change to page sharing.

**Entry gate**: 6.2 extends 1.14 and 2.8. Require 009 field paths and private feedback; expose reusable file admission for 011. No conditional evaluation item applies. Implementation depends on the named prerequisites passing their acceptance checks.

## Project Structure

### Documentation (this feature)

`specs/010-multipart-uploads/` contains [spec.md](spec.md), [plan.md](plan.md), Phase 0 [research.md](research.md) and Phase 1 [data-model.md](data-model.md), [contracts/interface.md](contracts/interface.md) and [quickstart.md](quickstart.md).

### Source Code (repository root)

Implementation order and ownership (planned changes):

- Stream parts, enforce limits and delegate readUpload: `packages/storage/src/upload.ts`, `packages/storage/src/index.ts`
- Declare parser runtime and types, update workspace lock through pnpm: `packages/storage/package.json`
- Bind per-method policy and request service, reuse result codecs and expose the client helper: `packages/start/src/start.ts`, `packages/start/src/services.ts`, `packages/start/src/serverFn.ts`, `packages/start/src/wire.ts`, `packages/start/src/client.ts`, `packages/start/src/index.ts`
- Share admission, transaction compensation and ownership checks: `apps/realworld/server.ts`, `apps/realworld/modules/identity/services/avatar.ts`, `apps/realworld/modules/identity/services/identity.ts`, `apps/realworld/server/identity-api.rpc.ts`, `apps/realworld/app/uploads/route.ts`
- In US1 enforce byte limits and authenticated admission before validation. Replace the two-stage Settings action, migrate its guide include and remove the helper in that order: `apps/realworld/app/(guarded)/settings/page.tsx`, `apps/realworld/modules/shared/upload.ts`, `apps/realworld/modules/shared/form.tsx`

**Structure Decision**: One optional Settings image and one required Controller image. Inject the parser on the server to exclude Node and sharp from the client. Retain App Directory and Module conventions. Do not edit generated declarations or API files.

### Verification and release

- Verify exact limits, signatures, truncation, duplicate parts and cancellation: `packages/storage/src/__tests__/storage.test.ts`
- Verify both transports, request scope and legacy JSON: `packages/start/src/__tests__/rpc.test.ts`, `packages/start/src/__tests__/client.test.ts`, `packages/start/src/__tests__/node.test.ts`
- Test all formats, shared quota, Session isolation, rollback and ownership on all paths. Check every native redirect and final URL for raw and encoded submitted data: `apps/realworld/test/server.test.ts`, `apps/realworld/test/no-script.test.ts`, `apps/realworld/test/identity.test.ts`, `apps/realworld/test/architecture.test.ts`

Use the scoped commands and acceptance cases in [quickstart.md](quickstart.md). Update `apps/docs/content/docs/forms.mdx`, `apps/docs/content/docs/storage.mdx` with `<include>` samples from realworld only, the root and affected package README tables, and regenerate API pages with `pnpm --filter docs generate:api`. Verify the US1 Settings include and document stricter duplicate and size rules. Record required app changes in `apps/docs/content/docs/upgrading.mdx`. Update `CONTEXT.md` for changed terms. Close the roadmap item and correct its original limitation only after all applicable checks pass. Report failures and skips separately.

### Constitution Check after Phase 1: PASS for design

- I and II: The package and realworld checks above cover the same contract. Existing discovery conventions suffice. Test any changed import rules in `apps/realworld/test/architecture.test.ts`. No new Analyzer diagnostic planned.
- III: [Interface](contracts/interface.md) defines the typed boundary and failure behavior. Verify exact limits, signatures, truncation, duplicate parts and cancellation.
- IV: Local disk Storage and Db, memory Storage in tests. No new database or driver.
- V: Test all formats, shared quota, Session isolation, rollback and ownership on all paths. No implementation or test pass is implied by this design review.

## Complexity Tracking

No constitutional exceptions requested.
