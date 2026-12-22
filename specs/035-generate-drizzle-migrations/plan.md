# Implementation Plan: Review article Migrations

`develop` | 2026-12-15 | [Spec](spec.md)

## Summary

Use Drizzle Kit offline to compare the 033/034 tables with reviewed snapshots. Stage one numbered Effect with both dialects and the next snapshots. Only a maintainer moves it into the existing glob. No product field or change to 0001–0007.

## Technical context

Node 22.20, TypeScript, pnpm, Drizzle ORM 0.45.4, Kit 0.31.11 (development only), Effect 4, Vitest. Compare one nullable article column per review. No database credentials for generation. Exercise a temporary SQLite file and a fresh loopback Docker Postgres 17 database.

## Constitution check (before and after design)

1. Conduit needs review before changing populated articles. 032 confirmed both drivers; the maintainer requested adoption and 033/034 supply the tables.
2. `realworld` owns authoring. Kit owns SQL generation (no TanStack counterpart); `@sleekstack/db` alone runs and records Migrations. No package API, new discovery convention or analyzer changes.
3. The generated default export requires Db and propagates SQL failures. No RPC changes.
4. SQLite remains local. Postgres tests opt in. Test the actual generated module, unchanged generation, rejection, preservation and replay on both drivers.
5. No client, Session or page changes. Keep Kit outside runtime imports. Use synthetic records only.

Design passes these gates. Run focused app, Db and guide tests and type checks. Record broader release checks separately; no global builds, README or roadmap edits in this scope.

## Project structure

- [Research](research.md), [data model](data-model.md), [contract](contracts/interface.md), [quickstart](quickstart.md), [tasks](tasks.md).
- `apps/realworld/drizzle/`: offline tool and reviewed snapshots. `modules/shared/services/article-schema.ts` supplies both definitions. `modules/shared/services/migrations/` supplies numbering only during generation.
- `apps/realworld/test/article-migrations.test.ts`: red first, then review and upgrade proofs. `apps/docs/content/docs/database.mdx`: operator steps.

## Complexity tracking

Two snapshots are necessary because SQLite and Postgres have different metadata and SQL. One Effect keeps a single history. No new driver or automatic promotion.
