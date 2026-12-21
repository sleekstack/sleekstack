# Feature Specification: API docs

**Feature Branch**: `develop` (existing branch, feature 047)
**Created**: 2026-12-21
**Status**: Done 2026-12-21
**Module**: `api-docs` in the [capability map](../capability-map.md)

## Clarifications

### Session 2026-12-21

Decided while running the roadmap autonomously; open to revision.

- Q: How does the document know which operations need a token? → A: From the error responses it already documents: an operation that can answer 401 needs it. Conduit's list, tags and profiles take a token only to show the viewer's flags, so they stay open.
- Q: Sending a request from `/api/docs`? → A: A form per operation, still without script, posts to the reader; `openApiSend` relays the request through the whole app with a new request service, `Dispatch`, puts the token in the scheme's header (a form cannot set one), and shows the answer beside the operation, `private, no-store`.

## Requirements

- **FR-001**: `OpenApiOptions.security` MUST list its scheme in `components.securitySchemes` and require it on each operation that documents its status.
- **FR-002**: The reader MUST show the scheme and mark each operation that needs it.
- **FR-003**: Conduit MUST declare its `Authorization: Token` scheme.
- **FR-004**: The reader MUST send an operation's request with path parameters, query, body and token, and show its status and body.

## Success Criteria

- **SC-001**: A package test and a Conduit REST test find the scheme, the operations that need it and the reader's marks.
