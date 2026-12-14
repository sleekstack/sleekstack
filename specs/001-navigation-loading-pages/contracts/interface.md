# Browser navigation contract

## App surface

- Keep `startRouter`, `Navigation.navigate(href)`, `dispose()`, `loading.tsx` and `error.tsx` signatures. No new app configuration. A navigation promise settles on completion or interruption, not when pending first appears.
- A followed link, Back or Forward uses the destination's nearest Loading page. Render it inside its layout instead of the waiting child. The shared header stays mounted, interactive and keyboard accessible. Never display protected content before access is established.
- A ready destination has no minimum delay. Without a Loading page keep the previous behavior. Preview, document loads, native fragments, external links and Intercepting routes keep their existing semantics.
- A pending push creates one history entry so Back can return to the article. Settle or redirect that visit by replacing its reserved entry. Pop does not push. Preserve query, Locale segment, rewrite address and scroll. A new link owns a new visit. A late outcome must not alter any entry.
- Global Feed and tag first-list failures show the applicable Error page with `{ error, retry }`. Retry reloads that destination once without a document request. Optional tag list and pagination failures retain local recovery. Redirect and NotFound never become retry errors.

## Package agreement

`packages/ui-vite/src/routes.ts` supplies optional layout identities and child render functions on generated PageCode for both eager and lazy imports. The normal render remains valid alone. `packages/router/src/resolve.ts` exposes an internal per-hop matched-code notification before awaiting Loaders. `history.ts` owns selection and publication, not `Link` or the generator. Serve the same initial markup on hydration. Do not mark extra Loaders deferred on the server. Keep service requirements inferred for generated and handwritten Pages.
