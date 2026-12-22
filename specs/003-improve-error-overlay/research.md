# 5.3 research: development reports

## Browser locations

**Decision:** Resolve browser frames on the Vite dev server against the served client module's transform map. Use Node's `node:module` SourceMap with zero-based offsets. Send a mapped location only for an original app source. Keep Vite's editor link.

**Rationale and evidence:** `packages/ui-vite/src/dev-overlay.ts` applies `ssrFixStacktrace` only to server exceptions. `BROWSER_ERRORS` passes raw stacks to ErrorOverlay and suppresses subsequent errors. Browser URLs and transformed lines differ from server frames. Vite 8 is already a dependency in `packages/ui-vite/package.json`; Node supplies map lookup without another runtime dependency. Verify exact coordinates against a transformed `FavoriteButton` in `apps/realworld/modules/articles/presentation/preview.tsx`.

**Alternatives considered:** Applying the SSR map to browser code or guessing offsets can open the wrong line. Fetching arbitrary files from a browser-supplied path is unnecessary. Use only already served app modules.

## Findings and replay

**Decision:** Send a versioned, complete snapshot over a Vite custom event. Subscribe before requesting replay. Keep runtime errors separate from check findings. Present one indexed set with access to every finding and its editor link.

**Rationale and evidence:** `diagnosticsOf` flattens reports, but `devOverlay` selects `[0]`, sends only nonempty results and broadcasts on connection. The serialized child and 300 ms debounce can still return obsolete output after an edit. `packages/ui-vite/src/server-services.ts` injects the module only in dev. Retain that lifecycle.

**Alternatives considered:** Repeated Vite error events replace each other. Incremental deletes require synchronized client state. Invalid JSON is not a successful empty check. TanStack has no role in Vite's diagnostic lifecycle or source maps.

## Late delivery

**Decision:** Use 5.2's unexpected boundary failure classification and a dev-only, response-local report. Emit inert escaped data only on the affected development stream. Consume it before or after the dev module starts. Do not store it in Shared pages.

**Rationale and evidence:** `packages/start/src/start.ts` records failures but can substitute a dev page only for an empty initial 5xx. `apps/realworld/dev.ts` forwards streamed responses via `inDocument`. `apps/realworld/app/(home)/page.tsx` sets `revalidate = 60`; use a Session for the live feed test and keep cached renders free of diagnostics. `apps/realworld/app/_feed.tsx` handles expected failures locally, so inject an unexpected defect, not an ordinary list error.

**Alternatives considered:** A global WebSocket broadcast leaks another document's error. Putting a stack in the public hydration payload and hiding it in production still exposes it. No monitoring service or new Analyzer rules.
