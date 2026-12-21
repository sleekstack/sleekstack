# Feature Specification: API actions

**Feature Branch**: `develop` (existing branch, feature 045)
**Created**: 2026-12-21
**Status**: Done 2026-12-21
**Module**: `api-actions` in the [capability map](../capability-map.md)

## Clarifications

### Session 2026-12-21

Decided while running the roadmap autonomously; open to revision.

- Q: What does `PATCH` do? → A: The same partial update as `PUT`: an Action Set's `update` already changes only the given fields, so a Detail Controller serves both.
- Q: Where is a Rate limit declared? → A: As a Policy, `RateLimits({ create: { limit, window, key } })` from `@sleekstack/cache`, in the Action Set's `policies`. Policies already run per action before it, in order, so `@sleekstack/start` needs no dependency on the cache.
- Q: Extra actions (favoriting at `/api/articles/:slug/favorite`)? → A: A method of the Action Set, served by `Set.route({ POST: 'favorite', DELETE: 'unfavorite' })`, the base of the route file's class. The route's metadata names the action of each HTTP method, so the analyzer finds the method's types and JSDoc for routes and OpenAPI. Route files stay where the file router reads them; the Action Set is the one declaration of what they serve.

## Requirements

- **FR-001**: A Detail Controller with `update` MUST serve `PATCH` as it serves `PUT`.
- **FR-002**: `RateLimits` MUST limit only the named actions, keyed by action and key, failing with `TooManyRequests`.
- **FR-003**: Conduit MUST declare a Rate limit on posting comments: 30 a minute per reader.
- **FR-004**: `route(methods)` MUST serve extra actions through the Policies and the record envelope; Conduit's favoriting MUST be an `ArticleActions` action at the same address.

## Success Criteria

- **SC-001**: Action Set tests cover `PATCH`; a cache test covers `RateLimits`; a Conduit test refuses the 31st comment in a minute with `TooManyRequests` and accepts another reader's and a later one.
