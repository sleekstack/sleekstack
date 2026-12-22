# Research: article views

## Read and write separately

**Decision:** Keep the ordinary read-only Article Loader for previews and editing. Replace it on reading surfaces with a fresh `readArticle` Loader that obtains `{ article, id, views }` in one SQL statement. Dispatch a separate decoded increment RPC. Use stable article id for the atomic update, not a delayed slug lookup. Keep REST and the Article Record Type unchanged.

**Rationale and evidence:** `apps/realworld/modules/shared/loaders.ts` sets `view` except in the editor and explicitly notes the hover bug. `apps/realworld/server/articles-api.rpc.ts` schedules After-work during `get`. `apps/realworld/modules/shared/services/migrations/0003_article_views.ts` already supplies the total. `apps/realworld/modules/articles/services/articles.ts` increments in SQL but also changes slugs on title edits. Equal slugs do not prove identity: a rename can let B take A’s slug between two reads. One statement binds the displayed content, count and increment target. Never merge prepared or late slug-keyed data into that result. Favorite changes do not replace the opening’s id or register another increment.

**Alternatives considered:** A read-modify-write loses concurrent opens. A new Migration, Job or reader ledger is unnecessary. A count in every article preview would change unrelated API responses and could be stale after hover.

## Successful openings

**Decision:** Register the increment from the successful article content only. Let the router release one registration per opening after a successful nonstreamed server render or the winning browser mount. Use the existing `after` queue inside the RPC. Do not register during hydration.

**Rationale and evidence:** `packages/router/src/server.ts` distinguishes successful string renders from redirects, errors and missing Pages. `packages/router/src/history.ts` has separate `hydrateMount` and `go` paths and renders an Intercepting route over the retained Page. `packages/start/src/start.ts` drains After-work even on failure, so registering work during a Loader is too early. `apps/realworld/test/views.test.ts` already tests a direct response without script. No TanStack data utility owns these render decisions.

**Alternatives considered:** A mount-only effect misses scriptless responses and can double count hydration. A prefetch flag misses a click that reuses a prepared result. A shell status alone cannot prove deferred content appeared; retain nondeferred direct article rendering for this design.
