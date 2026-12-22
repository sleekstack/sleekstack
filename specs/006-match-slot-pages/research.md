# Research: URL-matched Slots

## Discovery and ownership

**Decision:** Compile ordinary Slot Pages into the owning layout’s Slot descriptors, ordered with `matchOrder`. Keep them out of the main route table and the Intercepting route list. Use the existing router matcher, not another router.

**Rationale and evidence:** `scanSlots` in `packages/ui-vite/src/routes.ts` rejects ordinary Pages today; `moduleCode` already carries per-layout defaults through eager and lazy builds. `routeFiles` in `packages/analyze/src/components.ts` skips all `@` folders. Both need the same classification and a generated type inventory for checking Slot imports separately.

**Alternatives considered:** A standalone route could win over the main Page or turn a missing address into a 200. A global map by Slot name would collide across layouts. An Intercepting route would retain Home instead of changing feeds.

## Render lifetime

**Decision:** Resolve a Slot from the active routed pathname inside the layout render. Read path parameters through a scoped Route. Keep the first use presentation-only, with data from the owning chain. Import these small Components with their layout, without another navigation or history entry.

**Rationale and evidence:** `packages/router/src/slots.ts` currently picks an intercept or a fallback. `packages/router/src/history.ts` hydrates independently of `go` and retains a Page on interception. A common render path covers both. `apps/realworld/app/_home.tsx` owns one Sidebar for three feeds; `apps/realworld/app/(home)/loading.tsx` covers only Home and tag Pages. Move `popularTags` to their layout so its sidebar does not depend on a deferred Page Loader. Keep Your Feed separate.

**Alternatives considered:** A browser location listener misses server HTML and can race Back. A second pending state conflicts with roadmap 5.1. Independent Slot Loaders and Metadata need lifecycle rules outside this sidebar use.
