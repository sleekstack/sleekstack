# Feature Specification: Admin

**Feature Branch**: `develop` (existing branch, feature 050)
**Created**: 2026-12-21
**Status**: Done 2026-12-21
**Module**: `admin` in the [capability map](../capability-map.md)

## Clarifications

### Session 2026-12-21

Decided while running the roadmap autonomously; open to revision.

- Q: Pages, Components or server-rendered HTML? → A: Server-rendered HTML from a Controller, with no script and forms that post back, as the OpenAPI reader is: it works under the app's Content Security Policy and needs no browser build. A Component admin can follow if one is asked for.
- Q: How does a refused account see it? → A: As a path without a page. A new `NotFoundPage` failure of `@sleekstack/start` makes a Controller answer with the not-found page, the same status and body.
- Q: Search? → A: One text field per Model, by a new Repository condition, `contains` (case-insensitive, pattern characters literal); 041 had left text search out, and the admin needs it.
- Q: Which writes? → A: Edits of chosen fields through the Repository's `update`, with the Model's rules, and deletion of one row or the selected ones. Creation is left out: Conduit's rows are created by its Services, which set slugs, authors and dates.

## Requirements

- **FR-001**: `@sleekstack/admin` MUST list (20 a page, with the count), search, edit and delete (one or selected) the rows of each section's Repository, and show a form's refusals beside their fields with 422.
- **FR-002**: Every admin path MUST answer as the not-found page when `allow` says no.
- **FR-003**: `NotFoundPage` and the `contains` condition MUST exist in `@sleekstack/start` and `@sleekstack/model`.
- **FR-004**: Conduit MUST serve its admin at `/admin` to moderators: articles and comments.

## Success Criteria

- **SC-001**: A package test lists, pages, searches, edits (refused and saved) and deletes, and refuses everything when `allow` says no.
- **SC-002**: A Conduit test: a moderator finds and edits an article and removes a comment; a signed-out visitor and a reader get the not-found page's exact answer at every admin path, and a reader's delete changes nothing.
