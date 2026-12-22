# Implementation Plan: Author-only Saved draft preview

`develop` | 2026-12-15 | [Specification](spec.md)

## Summary

Give Conduit authors a read-only view of saved text for new articles and revisions. Keep the editor open. Request approved; 022 supplies static export.

## Technical Context

TypeScript, SleekStack UI, Router, i18n and Effect on Node/SQLite. One existing draft lookup per preview, no writes, new dependencies, schema changes or public API. Use Vitest and the CLI snapshot writer with isolated output. No shared builds or external services.

## Constitution Check

Before and after design: I/II Realworld owns the editor and preview. Reuse existing route files, Loader and Markdown rather than add a framework abstraction. III/IV Typed `DraftsApi.get` and default SQLite remain unchanged. V Guard the page and independently verify direct RPC access, Session cache bypass, anonymous revalidation and actual export. No package, import boundary, new convention or migration requires a package change. Test the Start and CLI contracts through realworld. Scope excludes global checks, README and roadmap edits.

## Project Structure

See [research](research.md), [model](data-model.md), [contract](contracts/preview.md), [validation](quickstart.md) and [tasks](tasks.md). Work in `apps/realworld/app/(guarded)/editor` and sibling `preview`, `apps/realworld/test` and `apps/docs/content/docs/forms.mdx`.

## Design and complexity

Energy 1, rhythm 2, motion 1. Keep the Conduit banner, spacing and article type so authors can judge the reading layout. Use a secondary link to keep Publish primary. Mark private status in words, not color. No added motion or assets. No exceptions to the design gates.
