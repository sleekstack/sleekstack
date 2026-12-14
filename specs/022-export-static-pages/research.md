# 022 research: selected snapshots

## Source of truth

**Decision:** Add `sleekstack export` to the existing app commands. Ask `@sleekstack/start` for forced, anonymous, completed 019 preparations restricted to selected public paths. Use the production client template and matching production render configuration. Keep a report outside the public directory.

**Rationale and evidence:** `packages/cli/src/commands.ts` loads `server.ts` for prerender without a Worker and builds `dist/client` separately. `packages/start/src/start.ts` currently returns path strings, not eligibility evidence. `packages/router/src/server.ts` enumerates `staticParams`. `apps/realworld/app/(home)/tag/[tag]/page.tsx` reads actual tags. 019 adds Home and localized preparation. A successful GET alone proves neither selection nor eligibility.

**Alternatives considered:** Crawling links can reach guarded Pages and actions. `packages/ui-vite/src/prerender.ts` serves content sites, not the Session and Cache contract. TanStack Query manages application data, not public file publication (Wrap TanStack).

## Documents and assets

**Decision:** Use a completed non-streaming render of the same Page and Loaders, then `inDocument`. Keep inert encoded Loader data, remove executable bootstrap and module hints, and retain ordinary links. Parse HTML with parse5 and CSS with PostCSS and postcss-value-parser as direct CLI dependencies (already in `pnpm-lock.yaml`). Resolve local dependencies transitively, including responsive image candidates and manifest icons. Use a standards-based srcset parser rather than splitting on commas.

**Rationale and evidence:** `packages/start/src/node.ts` inserts Metadata and language. `apps/realworld/index.html` references a manifest, icon, two external stylesheets and the live client. The client can initiate live requests. `apps/realworld/server.ts` permits remote styles and images. Keep remote references unchanged and disclose network requirements; no remote mirroring.

**Alternatives considered:** Copying the whole build can ship unrelated files, source maps and the app entry. Saving a shell requires script execution. A plain file host cannot distinguish image width queries, so materialize each allowed public response under a distinct filename and rewrite its reference.

## Publication boundary

**Decision:** Stage a new directory on the destination filesystem. Hold the same short generation locks as 019 invalidation during final comparison and atomic rename to a previously absent release path. Abort the staged release on a version conflict and report incomplete results. Switch the host to a new release separately.

**Rationale and evidence:** `apps/realworld/modules/shared/services/cache.layer.ts` uses databaseCache. `packages/cache/src/database.ts` currently deletes by tag, which cannot detect a late render or protect a later file rename. A separate CLI process needs shared generations, not process memory. Distributed files cannot be revoked.

**Alternatives considered:** Checking only at render completion misses asset-copy time. Merging into an old tree leaves omitted Pages behind. A long transaction across rendering blocks publishing. Require a common database for concurrent writers or an isolated, immutable source for memory-only runs.
