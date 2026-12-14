# Development report state

## Server lifetime

- A dev server owns a session id, edit revision, active child revision, queued rerun and last valid snapshot. Increment revision on add, change or unlink before debounce. Keep one child at a time. Discard a result superseded by an edit. Parse valid JSON even on the CLI's diagnostic exit. Invalid output retains the previous snapshot and logs a tooling failure.
- A snapshot has session, revision and ordered findings. A finding uses normalized file, line, optional column, code and message for identity. Preserve fix suggestions and docs. Distinct messages on one line remain distinct. An empty successful report is authoritative.
- A browser mapping request has a client-local id, served module URL, version, line and column. Validate positive positions, same origin and project membership. Use the matching client transform only. Invalid or stale input yields no original location.

## Document lifetime

- One document owns a check snapshot and a separate list of failure reports (id, kind, message, optional mapped location and stack). Subscribe then request replay. Replace only the findings on a newer revision in the same session. On reconnect establish the current server session and reject old replies.
- Browser throw, rejection and reported errors append immediately. A mapping reply updates only its report. An unmapped report retains its message. Closing a failure does not mark checks fixed.
- Unexpected late failure data belongs only to its originating dev response. Consume each marker once. Ignore control outcomes, cancellation and closed documents. Dispose observers, pending callbacks, timers, watcher and socket handlers and dev hooks on teardown. No durable storage or production report state.
