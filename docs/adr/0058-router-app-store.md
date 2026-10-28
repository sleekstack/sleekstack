# 0058. Router app Store: `startRouter({ store })` mounts every page into one Store the app owns

## Status

Proposed (draft). Extends ADR 0036 (router); serves ADR 0041, whose Identity Map lives per Store. Planned in spec fn-72.

## Context

`startRouter` hydrates the first page with `hydrateMount` and mounts every later page with `mount`, both without a `store`, so each page makes a Store of its own, disposed when the next page replaces it. The Identity Map (ADR 0041) is one slot per Record Type and id in each Store, so a record pushed on one page is gone on the next (spec fn-72, task 1: `apps/realworld/test/records.test.ts`). The records layer's payoff, one value per record on every view, then holds only within a page. `mount` and `hydrateMount` already take a `store`, which they use and never dispose.

## Decision

- `StartOptions` gains an optional `store` (the ui `Store` service, core's `AtomStore`). With it, the hydrated first page and every page a navigation shows, the not-found page included, mount into that Store.
- Hydration seeds a given store from the `data-sleek-hydrate` state script before the first run, as `hydrateMount` does. A malformed script keeps its `HydratePayloadInvalid` report and seeds nothing.
- The app owns the store: neither a navigation nor `dispose()` disposes it. The app disposes it after `dispose()`, when it is done with it.
- Without `store` nothing changes: each page gets a new Store, disposed when the page goes.

## Consequences

- With a store, what the Store keeps outlives the page that wrote it: records in the Identity Map, `Atom.keepAlive` atoms, and atoms another reader still holds. An atom nobody reads is still dropped when idle, as in any Store, so a plain module-level atom does not carry a value across pages.
- A kept-alive module-level atom that used to reset on every navigation now keeps its last value; an app that opts in resets what a page needs fresh (`evict` for a record). `useLocal` slots and Drafts are per instance and are still released with their instance.
- Realworld passes one Store for the app's lifetime, so its records survive navigation (spec fn-72).
- Tests: `packages/router/src/__tests__/store.test.ts`.

## Rejected

- **Always one Store for the app.** It changes every app's page-atom lifetime with no opt-in: an app that relies on a fresh Store per page would carry state across pages.
- **A `store` factory called per page.** A new Store per page is already the default, and a factory returning one Store is the option itself; nothing needs the cases between.
- **The router disposing a given store in `dispose()`.** The app made the store and may outlive the router (a test, a restarted router); whoever makes a store disposes it, as with `mount`'s `store`.
