# Implementation Plan: Typed Form fallback and field errors

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: `specs/009-typed-form-fallback/spec.md`

## Summary

Show registration failures beside the correct inputs on the first private return. Decode checked field trees with explicit Schema conversions and bind feedback to one browser attempt.

## Technical Context

- **Language/Version**: TypeScript ^5.8, Effect ^4.2.1, Node 22.
- **Primary Dependencies**: @sleekstack/start owns Form fallback and request services; Conduit identity owns field reasons.
- **Roadmap dependencies**: 6.1 extends 2.8; no prerequisite. Expose ordered text decoding and private feedback for 010.
- **Storage**: Bounded ephemeral feedback in Node. Registration continues to use Db with no Migration.
- **Testing**: Vitest 4, Conduit Test app, HTTP requests and browser checks in [quickstart.md](quickstart.md).
- **Target Platform**: Node, Vite development and Standalone server, browsers with and without script.
- **Project Type**: pnpm 11.1.3 and Turbo workspace, framework packages and Conduit.
- **Performance Goals**: One bounded body read and one Schema decode. Consume each feedback entry at most once.
- **Constraints**: Never reflect entries in URLs. Bypass Shared page cache for feedback and Session requests, with private, no-store. Revalidate anonymously.
- **Scale/Scope**: One opted-in registration form, three legacy forms and package-only conversion examples. No multipart work.

## Constitution Check

### Before Phase 0: PASS for planning

I. Conduit outcome: Show registration failures beside the correct inputs on the first private return.

II. @sleekstack/start owns Form fallback and request services; Conduit identity owns field reasons. Extend existing ownership. No new package or competing implementation. Apply the Wrap TanStack assessment in [research.md](research.md).

III. Keep Effect requirements and failures typed. Decode declared inputs before application logic. No message parsing.

IV. Keep Node and SQLite as the local path. No required remote service.

V. Never reflect entries in URLs. Bypass Shared page cache for feedback and Session requests, with private, no-store. Revalidate anonymously.

**Entry gate**: 6.1 extends 2.8; no prerequisite. Expose ordered text decoding and private feedback for 010. No conditional evaluation item applies. Implementation depends on the named prerequisites passing their acceptance checks.

## Project Structure

### Documentation (this feature)

`specs/009-typed-form-fallback/` contains [spec.md](spec.md), [plan.md](plan.md), Phase 0 [research.md](research.md) and Phase 1 [data-model.md](data-model.md), [contracts/interface.md](contracts/interface.md) and [quickstart.md](quickstart.md).

### Source Code (repository root)

Implementation order and ownership (planned changes):

- Before US1, test and implement checked field trees and a single Schema decode that collects all issues. Bind private returns before cache lookup in US1. US3 adds test codecs only: `packages/start/src/wire.ts`, `packages/start/src/start.ts`, `packages/start/src/services.ts`, `packages/start/src/pageCache.ts`, `packages/start/src/index.ts`
- Project typed blank and taken reasons, configure registration: `apps/realworld/errors.ts`, `apps/realworld/modules/identity/services/identity.ts`, `apps/realworld/server/identity-api.rpc.ts`, `apps/realworld/server.ts`
- Read request feedback through a browser-safe default, associate input errors and retain legacy tags: `apps/realworld/app/_auth.tsx`, `apps/realworld/modules/shared/field.tsx`, `apps/realworld/modules/shared/form.tsx`

**Structure Decision**: One opted-in registration form, three legacy forms and package-only conversion examples. No multipart work. Retain App Directory and Module conventions. Do not edit generated declarations or API files.

### Verification and release

- Assert strict conversions, duplicates, nested paths and zero invalid calls: `packages/start/src/__tests__/rpc.test.ts`, `packages/start/src/__tests__/start.test.ts`
- Verify one corrected retry separately after both taken, username alone and blank password. Check throttling and scripted single submission: `apps/realworld/test/identity.test.ts`, `apps/realworld/test/no-script.test.ts`, `apps/realworld/test/auth.test.ts`
- Compare two accounts and an anonymous visitor across revalidation, replay and forged redirects: `apps/realworld/test/page-cache.test.ts`, `apps/realworld/test/no-script.test.ts`, `apps/realworld/test/architecture.test.ts`

Use the scoped commands and acceptance cases in [quickstart.md](quickstart.md). Update `apps/docs/content/docs/forms.mdx` with `<include>` samples from realworld only, the root and affected package README tables, and regenerate API pages with `pnpm --filter docs generate:api`. Document duplicate rejection and the legacy tag compatibility boundary. Record required app changes in `apps/docs/content/docs/upgrading.mdx`. Update `CONTEXT.md` for changed terms. Close the roadmap item and correct its original limitation only after all applicable checks pass. Report failures and skips separately.

### Constitution Check after Phase 1: PASS for design

- I and II: The package and realworld checks above cover the same contract. Existing discovery conventions suffice. Test any changed import rules in `apps/realworld/test/architecture.test.ts`. No new Analyzer diagnostic planned.
- III: [Interface](contracts/interface.md) defines the typed boundary and failure behavior. Assert strict conversions, duplicates, nested paths and zero invalid calls.
- IV: Bounded ephemeral feedback in Node. Registration continues to use Db with no Migration.
- V: Compare two accounts and an anonymous visitor across revalidation, replay and forged redirects. No implementation or test pass is implied by this design review.

## Complexity Tracking

No constitutional exceptions requested.
