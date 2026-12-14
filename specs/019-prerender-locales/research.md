# Research: Localized prerendering

## Enumerate once, render each language

**Decision:** Declare one empty parameter set for Home. Expand the existing selected paths over explicit locale targets in start. Resolve revalidation against the neutral route. Use the same language and Metadata resolution for preparation and live visits.

**Rationale:** packages/router/src/server.ts staticPaths enumerates only staticParams. apps/realworld/app/(home)/page.tsx has only revalidate. apps/realworld/app/(home)/tag/[tag]/page.tsx already enumerates popular tags. packages/start/src/start.ts calls signedOutRender directly, bypassing Middleware headers. packages/start/src/node.ts derives document language from Content-Language.

**Alternatives considered:** Duplicating the tag query for every language adds reads. Sending ordinary Home requests through preference negotiation does not guarantee both copies.

## Make invalidation win over unfinished work

**Decision:** Use the same pageVersions capability as 020. After Session bypass and anonymous request isolation, read global and neutral path generations and the variant write sequence before rendering. End the read transaction before rendering. Commit only a complete public 200 without private headers or Set-Cookie. Return `true` after atomic replacement and sequence advance, `false` on revision conflict. Only the report translates these booleans into path outcomes. Reuse this protocol for live misses and later refresh, stream and export work.

**Rationale:** packages/start/src/pageCache.ts currently sets after reading the body. packages/cache/src/database.ts deletes matching rows on invalidation but cannot delete an unfinished write. apps/realworld/modules/shared/services/cache.layer.ts uses the database store, so CLI and web processes can overlap.

**Alternatives considered:** A process-local counter misses publication in another process. A check followed by a separate set still races invalidation. TTL alone leaves older content available after publishing.

## Report committed work only

**Decision:** Add a per-path result API. Keep the existing path list for successful copies and have the CLI report partial failure. Require a positive completion signal from the router for Deferred loaders.

**Rationale:** packages/start/src/start.ts currently returns all discovered paths even when sharedPage declines storage. packages/cli/src/commands.ts prints that list. packages/router/src/server.ts can send status 200 before a deferred outcome is known. apps/realworld/test/page-cache.test.ts proves reuse by changing a favorite after preparation.

**Alternatives considered:** A status check alone counts failed streams. Aborting at the first failure hides valid sibling results. Empty successful feeds are valid content, not failures.
