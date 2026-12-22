<!--
Sync Impact Report
Version: none to 1.0.0 (initial adoption)
Added principles: I. Realworld first; II. One way per job; III. Typed Effects;
IV. Local defaults; V. Private data stays private.
Added sections: Core Principles, Architecture and tooling, Verification and release, Governance.
Modified or removed principles and sections: none.
Deferred items: none.
-->
# SleekStack Constitution

## Core Principles

### I. Realworld first

Every framework feature MUST solve a specific problem in `apps/realworld`. Its specification
MUST describe an observable result in that app. The implementation MUST include the working
use and its tests. A package example alone does not demonstrate that the feature works in an app.

### II. One way per job

Plans MUST identify the package that owns the behavior. Extend that package rather than add a
second way to do the same job. A new package MUST have a distinct responsibility. Use the terms
in `CONTEXT.md` and define new terms there so code, specifications and guides agree.

### III. Typed Effects

Components, Loaders, server methods and HTTP handlers MUST use Effect to describe required
services and expected failures. RPC and Controller inputs MUST be decoded against their declared
Schemas before application logic runs. Callers must be able to handle expected failures without
parsing error strings.

### IV. Local defaults

The default app MUST run on Node and SQLite without a separate service. External databases,
brokers and storage providers MUST be opt-in. A new driver MUST preserve the local path and
pass tests for the behavior it shares with the default driver.

### V. Private data stays private

The server MUST enforce access to private resources independently of browser navigation.
A request with a Session MUST bypass Shared page cache reads and writes and receive
`Cache-Control: private, no-store` for that page. Revalidation MUST run without a Session.
Shared HTML, encoded Loader data and static exports MUST exclude private data. Tests for
changes to page sharing MUST compare two accounts and a signed-out visitor before and after
revalidation. This catches leaks that a single account cannot reveal.

## Architecture and tooling

- New import boundaries MUST have architecture tests. New file conventions MUST have analyzer
  and Vite plugin support so development and production discover the same files.
- Analyzer diagnostics MUST use `AnalyzeCode`. Each new code MUST have an `ERROR_CODES`
  entry and a section on the docs errors page.
- Contributors MUST use the generators for API pages, `routes.gen.d.ts` and `server.gen.d.ts`.
  Hand edits are lost on regeneration.

## Verification and release

1. The plan's Constitution Check MUST identify the realworld use, owning package, affected
   boundaries and tests. Record why any principle does not apply. A conditional roadmap item
   MUST meet its stated start condition before implementation.
2. Each feature MUST have package and realworld tests. Run the checks for each changed area
   in `AGENTS.md`. Report failures and checks not run. A skipped check is not a pass.
3. Feature documentation MUST include the guide, relevant README tables and API reference.
   Guide samples MUST use `<include>` with realworld files, never fenced copies. If an app
   must change, document the migration in `apps/docs/content/docs/upgrading.mdx`.
4. Mark a roadmap item complete only after its acceptance tests and applicable checks pass.
   Update the original limitation when a follow-up resolves it.

## Governance

This constitution governs feature specifications, plans and reviews. `AGENTS.md` supplies the
verification commands. Reviewers MUST check the plan against these principles and verify the
results before marking work complete. If a proposal conflicts with a principle, revise the
proposal or obtain maintainer approval for an amendment before proceeding.

An amendment MUST state the reason, affected rules and migration steps for existing work.
On approval, update this document, the amendment date and any conflicting project guidance.
Use a major version for incompatible changes or removals, a minor version for new principles
or materially expanded guidance, and a patch version for clarifications only.

**Version**: 1.0.0 | **Ratified**: 2026-12-13 | **Last Amended**: 2026-12-13
