# Feature Specification: HTTP delivery

**Feature Branch**: `develop` (existing branch, feature 051)
**Created**: 2026-12-21
**Status**: Done 2026-12-21
**Module**: `http-delivery` in the [capability map](../capability-map.md)

## Clarifications

### Session 2026-12-21

Decided while running the roadmap autonomously; open to revision.

- Q: Where does delivery run: in `start`'s `fetch` or in the Node server? → A: The Node server (`serve`), after it places a page in the built `index.html`, since that step reads the body; compressing first would hand it gzip bytes. `deliver` is exported for any other server.
- Q: Which answers get an `ETag`? → A: Complete JSON and XML answers, whose bytes are known; a page may still be streaming. The tag is weak, since the gzip and plain forms share it.
- Q: Which encodings? → A: gzip, through Node's `zlib` with a sync flush per chunk, so a streamed page still arrives in parts; no new dependency. The first version used `CompressionStream`, which held a streamed page's shell back until enough bytes gathered, and `page-stream-build.test.ts` caught it.

## Requirements

- **FR-001**: A `200` `GET` or `HEAD` of a JSON or XML answer MUST carry an `ETag` and answer `304` when `If-None-Match` names it.
- **FR-002**: A compressible answer over 1 KiB, or a streamed one, MUST be sent with gzip when accepted, with `Vary: Accept-Encoding`; an event stream (`text/event-stream`) stays plain.
- **FR-003**: Delivery MUST NOT change `Cache-Control` or any other header the app set.
- **FR-004**: `serve` MUST deliver this way by default, and `delivery` MUST turn either part off.

## Success Criteria

- **SC-001**: Package tests cover `304`, gzip, small and binary answers, writes and failures, and the Node server's gzip.
- **SC-002**: The built Conduit server answers `304` to an unchanged article list, `200` after a new article, sends Home with gzip, and keeps a signed-in answer's `Cache-Control`.
