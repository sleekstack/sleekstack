# Implementation Plan: Drizzle article queries and editing

Branch: develop | 2026-12-15 | [Specification](spec.md)

## Summary

Filter before paging. Order by publication and id in the same direction. Use typed inserts, updates and deletes inside existing author locks, slug savepoints and tag transactions.

## Technical context

Node 22, TypeScript, Effect 4, drizzle-orm 0.45.4, SQLite in memory and optional Postgres 17. Vitest exercises both through the same service. No new pool or Migration.

## Constitution check (before and after design)

032 passed both drivers and the user approved adoption. I–II: Conduit uses @sleekstack/db for execution. III–IV: retain typed failures, transaction scope and the local default. V: no cache or Session change; project public profile fields only. Existing server services boundary; no analyzer or browser convention. Test the package bridge and real service, then check the database guide. README, release tracking and global validation are outside this assignment.

## Project structure and phases

1. [Research](research.md) and [model](data-model.md). Verify the [contract](contracts/interface.md).
2. Test packages/db/src/drizzle.ts and apps/realworld/modules/articles/services/article-queries.ts through Articles in apps/realworld/test. Share modules/shared/services/article-schema.ts with 035.
3. Follow [quickstart](quickstart.md) and update apps/docs/content/docs/database.mdx.
