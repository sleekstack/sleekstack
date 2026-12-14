# Research: OpenAPI summaries and failures

## Method metadata

**Decision:** Extract the attached JSDoc description and readable declared error Schema identities during Controller analysis. Carry optional metadata through the Vite server module only.

**Rationale:** `packages/analyze/src/controllers.ts` uses `errors: 'any'` and keeps input and success only. `packages/analyze/src/typeSchema.ts` knows tagged error Schemas. `packages/ui-vite/src/server-services.ts` maps and prints only selected method fields. The class in `apps/realworld/app/api/articles/[slug]/route.ts` already has three descriptions and distinct `Gen` error types.

**Alternatives considered:** Source scanning at runtime fails in a Standalone server. Enforcing RPC serializability on every Controller would reject valid handlers. Read supported union members independently and ignore opaque ones. TanStack routing does not own TypeScript declarations.

## Public responses

**Decision:** Resolve each declared failure through an optional app-owned mapping to public status, description and body Schema. Share status and body definitions with Defaults. Group by status with `anyOf` for distinct alternatives.

**Rationale:** `apps/realworld/errors.ts` declares `NotFound.resource`, but `apps/realworld/app/api/_defaults.ts` emits `errors[resource]`. `apps/realworld/modules/articles/services/articles.ts` supplies the article-specific forbidden message. Only Conduit knows the resource and status. An invalid token in Defaults is not a declared GET failure.

**Alternatives considered:** Internal tagged JSON is not the wire response. A global error list overstates GET. Last-write wins loses alternatives; `oneOf` rejects valid overlapping shapes.

## One reference

**Decision:** Select declared-error handling by route and method, independently of the current failures. For selected methods render all mapped responses from `openApiOf` without a generic default. Put recovery instructions in the same public descriptions for both references. Preserve success generation everywhere and legacy JSON and HTML response behavior for unselected methods.

**Rationale:** `packages/start/src/openapi.ts` adds a generic default and reads only 200 for HTML. `packages/start/src/__tests__/openapi.test.ts` expects 200 even without content. The article DELETE comment describes actual 204; correcting void-success inference is outside the spec's unchanged-success constraint.

**Alternatives considered:** Global default removal changes unrelated operations. Selecting by failure count brings the default back when the last declaration disappears. Separate HTML descriptions drift. A script-based viewer cannot meet the no-script check.
