# Feature Specification: API actions

**Feature Branch**: `develop` (existing branch, feature 045)
**Created**: 2026-12-21
**Status**: Partly done 2026-12-21: `PATCH` and per-action Rate limits. Extra actions and one declaration for an Action Set's routes remain.
**Module**: `api-actions` in the [capability map](../capability-map.md)

## Clarifications

### Session 2026-12-21

Decided while running the roadmap autonomously; open to revision.

- Q: What does `PATCH` do? → A: The same partial update as `PUT`: an Action Set's `update` already changes only the given fields, so a Detail Controller serves both.
- Q: Where is a Rate limit declared? → A: As a Policy, `RateLimits({ create: { limit, window, key } })` from `@sleekstack/cache`, in the Action Set's `policies`. Policies already run per action before it, in order, so `@sleekstack/start` needs no dependency on the cache.
- Q: Extra actions (favoriting at `/api/articles/:slug/favorite`) and one declaration for an Action Set's routes? → A: Not in this pass. They need a new Controller factory whose method types the analyzer reads for routes and OpenAPI, and Conduit's articles have no Action Set yet. They stay open on Roadmap 12.8.

## Requirements

- **FR-001**: A Detail Controller with `update` MUST serve `PATCH` as it serves `PUT`.
- **FR-002**: `RateLimits` MUST limit only the named actions, keyed by action and key, failing with `TooManyRequests`.
- **FR-003**: Conduit MUST declare a Rate limit on posting comments: 30 a minute per reader.

## Success Criteria

- **SC-001**: Action Set tests cover `PATCH`; a cache test covers `RateLimits`; a Conduit test refuses the 31st comment in a minute with `TooManyRequests` and accepts another reader's and a later one.
