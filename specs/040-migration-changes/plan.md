# Implementation Plan: Migration changes

**Branch**: `develop` | **Spec Kit feature**: `040-migration-changes` | **Date**: 2026-12-21 | **Spec**: [040](spec.md)

## Summary

The generator writes text ↔ datetime column changes and named renames, and each generated Migration gets a `down` from the reverse diff. `@sleekstack/db` reports status and rolls back the last Migration, and can build `Db` without migrating. The CLI adds `db:status`, `db:rollback` and `make:migration --check`. Conduit's article dates become datetimes through a generated Migration, and CI runs the check.

## Technical Context

TypeScript, Effect 4, Kysely; SQLite and Postgres. Packages: `@sleekstack/model` (diff), `@sleekstack/db` (status, rollback, skip), `sleekstack` CLI. No new dependency. Design in [research.md](research.md).

## Constitution Check

- **I. Realworld first.** Conduit's article dates use the generated change, its rollback and the CI check. Renames and `db:status` have no Conduit use beyond running in tests; they are the remedies the generator's by-hand messages already point to, and ship with package and CLI tests.
- **II. One way per job.** Extends the existing generator, Migrator and CLI.
- **III. Typed Effects.** Status and rollback are Effects over `Db`.
- **IV. Local defaults.** SQLite stays the default and keeps `TEXT` dates.
- **V. Private data.** Unchanged.

After design: no new package edge or Analyzer code. Docs: `database.mdx` (Change a Model, Migrations), the CLI guide's command list, `CONTEXT.md` (Migration: `down`). No `upgrading.mdx`: existing apps need no change; a Migration without `down` just cannot roll back.

## Project Structure

| Area                                                            | Work                                                                                                            |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `packages/model/src/migrations.ts`                              | Type change, renames (FR-001, FR-002)                                                                           |
| `packages/db/src/sqlite.ts`, `postgres.ts`, new `migrations.ts` | `SLEEK_DB_MIGRATE`, `downsFrom`, `migrationStatus`, `rollback` (FR-004, FR-005)                                 |
| `packages/cli/src/commands.ts`                                  | `--rename`, `down`, `--check`, `db:status`, `db:rollback` (FR-003, FR-006)                                      |
| `apps/realworld`                                                | `ArticleModel` dates, `0010_article_dates`, `db.ts` `downs`, list `since` as a timestamp, upgrade test (FR-007) |
| `.github/workflows/ci.yml`                                      | `make:migration --check` step                                                                                   |
