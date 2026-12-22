# Interface: layout-owned Slot Pages

## App Directory (FR-001, FR-002, FR-004)

`apps/realworld/app/(home)/layout.tsx` receives `children` and `sidebar`. The layout renders one sidebar position beside the main feed. `@sidebar/default.tsx` supplies the existing searchable Sidebar. `@sidebar/tag/[tag]/page.tsx` renders the same Sidebar with a label from `Route.params.tag`, even when the feed is empty. Paths here are relative to that layout. Keep `popularTags` on the layout, not duplicated on its Pages. Your Feed retains its own Sidebar and modal layout.

An ordinary Slot Page exports a default Component, reads owner data and scoped Route, and supplies no independent destination, Loader lifecycle, Metadata or cache policy. Do not silently accept unsupported route exports. Preserve existing default and intercept syntax. Compile relative paths against the owner URL prefix. Match the routed pathname without the Locale segment in static, dynamic and splat order. Scope decoded params to the candidate and share the main search. A query change alone cannot change the pattern. With no match render the optional default or nothing. Missing owner or duplicate equivalent pattern fails discovery with file context.

## Generated and runtime contract (FR-003, FR-005)

Extend the existing per-wrapper Slot tuples with owner and ordered candidates. Pass them to `Slot` as optional props so manual uses remain valid. Include a separate type-only inventory of owner, name, pattern and module imports in Vite declarations. Analyzer compares inventory with disk, checks Component services and errors under the actual layout, and rejects stale declarations. No new main `table`, `pages` or `intercepts` entries for ordinary candidates.

Server, hydration and browser navigation use the same matcher. No browser globals in selection. Scope intercept overrides by owner and name. Preserve legacy manual intercepts with their `under` scope. Only an eligible browser intercept retains the previous main Page. It overrides the ordinary match only in that Slot. Other retained Slots use the previous Page match. Normal matches replace it. A Slot-only path returns the main not-found result. On cancellation, apply 001’s current-navigation check to both content and pending state.
