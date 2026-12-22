# Interface: content inside native cells

## Composition (FR-001, FR-002, FR-005)

Keep `useTable(options)` and TanStack column definitions unchanged. No new public export. A row directly emits keyed `th` or `td` elements. A called renderer may still return a native cell. A JSX Component is a child of the cell and returns its content only. Never invoke a generator Component as a plain renderer.

Proposed local `TitleHeader` props: `label: string`, `direction: false | 'asc' | 'desc'`, `onSort: () => void`. Render the existing button and direction mark. The parent sets `aria-sort` and owns the key. Proposed `TitleLink` props: `slug: string` and `title: string`. Render the existing router Link with encoded slug, route table and article Loaders. Published and Favorites keep called functions and existing formatting. No Component between table sections and rows or between rows and cells.

## Behavioral contract (FR-003, FR-004)

Each header row has four direct header cells. Each article row has four direct data cells: selection, Title, Published, Favorites. The DOM must match the raw response without parser repair. Hydrate existing nodes once. Use current props for each sort, not a direction cached on the initial mount. Keep one checkbox and one correct title link per article. Selection is by slug across all six sorts, even for equal titles. Map false, asc and desc to none, ascending and descending on the owning header. Select-all changes visible rows only. Clearing a filter preserves selection. With zero matches no selection can change. Retain the Settings access check and server authorization for each delete; remove successful slugs from rows and selection, but keep refused rows selected with their typed error. Empty results show the existing empty message outside the table.
