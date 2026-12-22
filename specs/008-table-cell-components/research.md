# Research: table content

## Keep native cells in the row

**Decision:** Use explicit JSX Components inside native Title cells. Keep called functions for other columns. The row creates the cells; a Component returns content only.

**Rationale and evidence:** `apps/realworld/app/(guarded)/settings/_my-articles.tsx` already puts `Link` inside `td` but calls `sortHeader` to emit a whole `th`. `packages/ui/src/jsx-runtime.ts` handles JSX children as Effects. `apps/docs/content/docs/table.mdx` already permits a Component inside a cell. Prove the pattern with a package test and correct the guide’s broader restriction.

**Alternatives considered:** A Component returning a whole cell risks a host under `tr` and browser repair. Inferring whether to call a function or mount it hides Component lifecycle and effect requirements. No new renderer API or host-free mode is necessary.

## Keep one state owner

**Decision:** Keep `@tanstack/table-core` v9 as the owner of row models and selection. Pass current sort direction, callback and article values into content. Keep slug keys and the existing partial deletion path.

**Rationale and evidence:** `packages/table/src/table.ts` preserves a table with `useRef` and subscribes to its store. `packages/table/src/__tests__/table.test.tsx` exercises a list rather than hydrated table rows. `apps/realworld/test/article.test.ts` already covers selection and deletion. Add raw HTML and hydration comparisons to distinguish valid output from parser repair.

**Alternatives considered:** Local direction state can diverge from the table. Row indices change on sort and titles can repeat. A second table implementation violates the Wrap TanStack rule in `ROADMAP.md`.
