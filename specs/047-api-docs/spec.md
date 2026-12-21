# Feature Specification: API docs

**Feature Branch**: `develop` (existing branch, feature 047)
**Created**: 2026-12-21
**Status**: Partly done 2026-12-21: authentication schemes. Sending a request from the reference remains.
**Module**: `api-docs` in the [capability map](../capability-map.md)

## Clarifications

### Session 2026-12-21

Decided while running the roadmap autonomously; open to revision.

- Q: How does the document know which operations need a token? → A: From the error responses it already documents: an operation that can answer 401 needs it. Conduit's list, tags and profiles take a token only to show the viewer's flags, so they stay open.
- Q: Sending a request from `/api/docs`? → A: Not in this pass. The reader is rendered without a script, under the app's Content Security Policy, and a form cannot set an `Authorization` header, so sending needs a server-side relay or a script the policy allows. It stays open on Roadmap 12.10.

## Requirements

- **FR-001**: `OpenApiOptions.security` MUST list its scheme in `components.securitySchemes` and require it on each operation that documents its status.
- **FR-002**: The reader MUST show the scheme and mark each operation that needs it.
- **FR-003**: Conduit MUST declare its `Authorization: Token` scheme.

## Success Criteria

- **SC-001**: A package test and a Conduit REST test find the scheme, the operations that need it and the reader's marks.
