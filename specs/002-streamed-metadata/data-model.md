# Stream state

One request owns one stream. No database or cache format change.

| Entity            | Fields and rules                                                                                                                                                                             |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Document          | Render identity scoped to the live root, phase (pre-shell, committed, terminal, cancelled), status, shell Head, active boundary registry and Transfer. No global current title.              |
| Boundary          | Local id, parent id, tree position, fiber, paired markers, active fallback contributions. Children publish only after their parent. Apply at most once to a live matching pair in this root. |
| Head contribution | Owner, depth, stable tree order, validated tag, attributes and text. Key by title, meta name/property, canonical rel or other link rel+href. Preserve independent unkeyed entries.           |
| Outcome           | Content plus Head changes, Redirect target, NotFound, ordinary failure or interruption. Use typed router control, not a string or a numeric status.                                          |

## Lifecycle

- Pre-shell: run blocking Loaders. Serialize layout and fallbacks. Inspect settled exits before commitment without waiting on unresolved ones. A known missing result discards article output, interrupts remaining work and selects the 404 render.
- Committed: freeze status and headers. On success remove the replaced fallback's contributions, add the boundary's marks and diff winners. Deepest wins, then last in tree order, independent of completion order. Preserve unrelated layout and document entries. Flush body and delta together.
- Late missing: terminate the routed tree, cancel siblings and discard article contributions and encoded article results. Use the missing Page's own tree and marker. Send no further article swaps. Redirect follows the existing navigation branch. A normal failure stays on the Error page path.
- End: emit only the surviving hydration state once. Hydration adopts the winners. Cancellation, replaced roots and consumed markers invalidate pending writes and release fibers. Repeated local ids across documents are not authority to write.
