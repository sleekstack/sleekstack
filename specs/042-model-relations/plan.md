# Implementation Plan: Model relations

**Spec**: [042](spec.md) | **Date**: 2026-12-21

## Summary

Models declare `one`, `many` and `through` relations; a Repository loads them for any rows in one query each. Conduit's article list drops its author columns and Dialect-specific tag aggregate for `load(rows, ['author', 'tags'])`.

## Constitution Check

- **I.** Conduit's list and article page use `one` and `through`. `many` has no Conduit use yet; it is the other direction the capability map names and is a few lines beside `one`.
- **II.** Extends `@sleekstack/model`; no second query API. **III.** Effects with `SqlError`; unknown names are defects. **IV.** Same SQL on both Dialects, with one Dialect branch removed. **V.** Unchanged.

Docs: `database.mdx` (Relations), `CONTEXT.md` (Relation), README Model row. No `upgrading.mdx`.

## Project Structure

`packages/model/src/index.ts` (declarations), `server.ts` (`load`, `with`), tests in `repository-operations.test.ts`; `apps/realworld/modules/shared/models.ts`, `modules/articles/services/{article-repository,articles}.ts`, `test/article-relations.test.ts`.
