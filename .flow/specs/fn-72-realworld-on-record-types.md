# Realworld on Record Types

## Goal & Context
<!-- scope: business -->

Realworld shows the same server entities on several pages (an article in a list, on its own page, on its author's profile; an author in the byline, on the profile, in the follow button) and each page holds its own copy. Favoriting in a list does not reach the article page, and following on the profile does not reach the byline, except through cache invalidation and refetching.

This spec moves realworld's shared entities onto the records layer of `@sleekstack/model` (ADR 0041): Article, Comment, Profile and the signed-in Account become Record Types in the Identity Map, with Record Adapters written by hand over the Server Service Tags the app already has. It is the first real app on the records layer, so it also finds where the layer falls short. The served-record path of ADR 0057 does not apply here: the Conduit wire (slug ids, `{ article }` envelopes, viewer-relative fields) is fixed by the RealWorld spec and is not touched.

Target: a reader of the realworld app, and a maintainer who wants a worked example of records over Server Services.

## Architecture & Data Models
<!-- scope: technical -->

- One Record Type per shared entity, defined in the owning module's client-safe domain: Article (id is the slug), Profile and Account (id is the username), Comment (id is the number as a string). A record's wire form is what its adapter returns, so each adapter maps the module's existing Schema value to the record's wire form with `id` set; the existing domain Schemas stay the API contract.
- Adapters call the generated Server Service Tags (`virtual:sleek/rpc`), in process on the server and over the generated client in the browser; they never speak HTTP. They are provided with the client layers. Article and Profile have a `find`; Account's `find` answers the current user when the id matches and fails otherwise; Comment has no single-item read, so it is filled by `push` only and its adapter fails every call as a defect.
- Lists, the feed and tabs keep their loaders and `useArticleList`; every item they return is pushed into the map, so one article is one value on every view.
- Writes are unchanged service calls (favorite, follow, create, update, login, register, settings). After a write succeeds, the answer is pushed into the map, and a rename evicts the old id (a new title gives a new slug, a new username a new id), because `commit` requires the saved record to keep its id.
- Viewer-relative fields (`favorited`, `author.following`) are part of the record. When the viewer changes (sign-in, sign-out, register), every record is evicted so one viewer's flags never show to the next.
- Finding of task 1 (evidence test `apps/realworld/test/records.test.ts`): `startRouter` builds a new Store for every page it shows (`mount` is called without a store), so the Identity Map and the query cache last one page. Server loader data does reach the map within a page. Decision: task 8 adds an opt-in `store` option to `startRouter` (ADR 0058); realworld passes one app-lifetime Store, so records survive navigation. Default behavior of other apps is unchanged.
- Gap found by task 6 (not built): the model can only evict one id (`evict(id)`) and has no way to evict every record of a type or of the Store. Realworld therefore remembers, for each Store, every id its own helpers pushed, and evicts those ids when the viewer changes (`_layout.tsx`, which compares the viewer of the page being shown with the viewer of the Store's last page). A clear-all in `@sleekstack/model` would remove that bookkeeping.

## Edge Cases & Constraints
<!-- scope: technical -->

- Server-rendered HTML and hydration stay as they are: the first render uses loader data, and a hydrated page makes no extra request.
- An article that is not in the map, or was evicted, renders from its loader data the first time and from the map afterwards; a `find` failure shows as the page's existing not-found or error handling.
- An anonymous viewer sees `favorited: false` and `following: false`, as the server returns them; the records hold what the server sent.
- A write that fails leaves the map unchanged (pessimistic). The existing optimistic favorite button keeps its local optimism and reconciles with the pushed answer.
- Realworld's domain modules stay client-safe and layered as the architecture tests require; records are domain, adapters are infrastructure, composed in the client root only.

## Acceptance Criteria
<!-- scope: both -->

- **R1:** The lifetime of the Identity Map under the router and the path from SSR loader data to the client map are established by a working vertical slice (Article record, its adapter, the article page), and recorded in the spec or its ADR note. Errors: if the map is per page, the slice and the report say so, and R3 narrows to what holds within one page; a record that is never filled shows the page's loader data, not a blank.
- **R2:** Article, Comment, Profile and Account are Record Types with adapters over the Server Service Tags, as in the Architecture section; the adapters are provided by the client layers only. Errors: Account `find` with another username fails not found; every Comment adapter call is a defect; a service failure surfaces as the adapter's typed failure, not a defect.
- **R3:** The article page, comments, profile page and article lists read from the map: favoriting an article in any list or on its page updates every other view of that article on the page without a refetch, and following an author updates the byline and the profile header together. Errors: a failed favorite or follow changes nothing; a list item for an article already in the map does not overwrite a newer pushed value with an older response.
- **R4:** Create, update, favorite, follow, login, register and settings keep their service calls and push the answer into the map; renaming an article or changing a username evicts the old id. Errors: a validation failure shows its existing errors and writes nothing to the map; the old slug is gone from the map after a rename.
- **R5:** Where a page already edits through `useDraft`, the Draft is seeded from the record, so the editor's and settings' initial values come from the map. Errors: an editor opened on an unknown slug keeps its existing not-found; settings stay seeded after a rename.
- **R6:** Sign-in, sign-out and register evict every record. Errors: after sign-out an article page shows `favorited: false` and `following: false` for the same data; a failed login evicts nothing.
- **R7:** Server-rendered output and hydration are unchanged: existing server and hydration tests pass and a hydrated list makes no new call. Errors: no error surface beyond R1's.
- **R8:** The existing realworld suites, including the architecture tests, pass; the new tests cover R2 to R6 with named cases; `sleekstack check` for realworld is clean. Errors: no new error surface.
- **R9:** The realworld README names the records, where adapters live and what is deliberately not records (login/register are actions; lists use loaders), and states what R1 found. Errors: no error surface beyond the README.
- **R10:** `startRouter` accepts an optional `store`; every page mounts into it and navigation, `dispose()` and hydration leave it alive and seeded. Without the option a navigation still creates a new Store. Errors: a given store is never disposed by the router; hydration seeds a given store from the server state, and a malformed state script keeps its existing report.

## Boundaries

- No change to the REST or RPC API, the Conduit wire, or the server.
- No use of `records(...)` or ADR 0057 here: the wire is not derivable.
- No `commit` for renames or creates: v1 has no create and requires the id to stay (ADR 0041); writes stay service calls.
- No record-based lists or pagination: records have no `list` in v1, so lists keep their loaders and `useArticleList`.
- No new `@sleekstack/model` features unless task 1 proves one is needed; a need found later becomes a note in the spec, not code here.
- Login and register are actions that push an Account; they are not Record operations.

## Decision Context

Settled with the user on 2026-10-28: all four shared entities as records including the signed-in Account (the user chose the widest scope); writes stay service calls with push and evict; adapters wrap Server Service Tags and lists keep their loaders, pushing items into the map; the map is cleared when the viewer changes.

- Rejected: extending `records` first to make the Conduit wire derivable (reopens ADR 0057's fixed route shape and bare body), and an id-changing `commit` (a second change to ADR 0041).
- Assumption to confirm in review: Account's id is its username, so settings that change the username evict and re-push; there is no separate "current user" pointer, and `Viewer` stays the source of who is signed in.
- The payoff depends on the Store living across navigation; task 1 showed it does not by default, so task 8 (router) comes first. Rejected: always one Store (changes every app's page-atom lifetime) and page-local sharing only (no cross-page payoff, viewer-change eviction moot).

## Quick commands

```bash
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
```

## Early proof point

Task 1 (the Article slice) validates the core approach: that a record filled from loader data on the server-rendered page is the one the hydrated page reads. Its lifetime finding already reshaped the plan (task 8); if the slice fails even with an app Store, re-evaluate before the remaining tasks.

## Requirement coverage

| Req | Description | Task(s) | Gap justification |
| --- | --- | --- | --- |
| R1 | The lifetime of the Identity Map under the router and the path from SSR loader data to the client map are established by a working vertical slice (Article record, its adapter, the article page), and recorded in the spec or its ADR note. Errors: if the map is per page, the slice and the report say so, and R3 narrows to what holds within one page; a record that is never filled shows the page's loader data, not a blank. | fn-72-realworld-on-record-types.1, fn-72-realworld-on-record-types.8 | — |
| R2 | Article, Comment, Profile and Account are Record Types with adapters over the Server Service Tags, as in the Architecture section; the adapters are provided by the client layers only. Errors: Account `find` with another username fails not found; every Comment adapter call is a defect; a service failure surfaces as the adapter's typed failure, not a defect. | fn-72-realworld-on-record-types.1, fn-72-realworld-on-record-types.2 | — |
| R3 | The article page, comments, profile page and article lists read from the map: favoriting an article in any list or on its page updates every other view of that article on the page without a refetch, and following an author updates the byline and the profile header together. Errors: a failed favorite or follow changes nothing; a list item for an article already in the map does not overwrite a newer pushed value with an older response. | fn-72-realworld-on-record-types.3, fn-72-realworld-on-record-types.4 | — |
| R4 | Create, update, favorite, follow, login, register and settings keep their service calls and push the answer into the map; renaming an article or changing a username evicts the old id. Errors: a validation failure shows its existing errors and writes nothing to the map; the old slug is gone from the map after a rename. | fn-72-realworld-on-record-types.5 | — |
| R5 | Where a page already edits through `useDraft`, the Draft is seeded from the record, so the editor's and settings' initial values come from the map. Errors: an editor opened on an unknown slug keeps its existing not-found; settings stay seeded after a rename. | fn-72-realworld-on-record-types.5 | — |
| R6 | Sign-in, sign-out and register evict every record. Errors: after sign-out an article page shows `favorited: false` and `following: false` for the same data; a failed login evicts nothing. | fn-72-realworld-on-record-types.6 | — |
| R7 | Server-rendered output and hydration are unchanged: existing server and hydration tests pass and a hydrated list makes no new call. Errors: no error surface beyond R1's. | fn-72-realworld-on-record-types.1 | — |
| R8 | The existing realworld suites, including the architecture tests, pass; the new tests cover R2 to R6 with named cases; `sleekstack check` for realworld is clean. Errors: no new error surface. | fn-72-realworld-on-record-types.6 | — |
| R9 | The realworld README names the records, where adapters live and what is deliberately not records (login/register are actions; lists use loaders), and states what R1 found. Errors: no error surface beyond the README. | fn-72-realworld-on-record-types.7 | — |
| R10 | `startRouter` accepts an optional `store`; every page mounts into it and navigation, `dispose()` and hydration leave it alive and seeded. Without the option a navigation still creates a new Store. Errors: a given store is never disposed by the router; hydration seeds a given store from the server state, and a malformed state script keeps its existing report. | fn-72-realworld-on-record-types.8 | — |
