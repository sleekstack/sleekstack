# Feature Specification: Site feed

**Feature Branch**: `develop` (existing branch, feature 052)
**Created**: 2026-12-21
**Status**: Done 2026-12-21
**Module**: `site-feed` in the [capability map](../capability-map.md)

## Clarifications

### Session 2026-12-21

Decided while running the roadmap autonomously; open to revision.

- Q: RSS or Atom? → A: Atom (RFC 4287): one date format, required ids, and every feed reader reads it.
- Q: How does a reader follow one author? → A: `/feed.xml?author=<username>`, the same filter the article list takes; no second route.

## Requirements

- **FR-001**: `@sleekstack/start` MUST export `atomFeed(feed)`, escaping text and answering `application/atom+xml`.
- **FR-002**: Conduit MUST serve `/feed.xml` with the 20 newest articles and `?author=` for one author's, as anyone sees them.

## Success Criteria

- **SC-001**: A package test escapes text and dates entries; a Conduit test reads both feeds with public absolute URLs.
