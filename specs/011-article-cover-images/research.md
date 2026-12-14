# Research: article covers

## Public and private identities

**Decision:** Add optional `coverUrl` only to published Article output. Persist an opaque key on the article row and a separate pending choice on the Saved draft. Serve both through Controllers that check current references, never through an unrestricted Storage URL.

**Rationale:** `apps/realworld/modules/articles/domain/model.ts` separates Article, ArticleDraft and write Schemas. `apps/realworld/modules/articles/services/articles.ts` can rename a slug while retaining the id. `apps/realworld/app/uploads/[...key]/route.ts` currently serves arbitrary Storage keys and `packages/storage/src/storage.ts` caches public files as immutable.

**Alternatives considered:** A slug key breaks on rename. A signed URL alone authorizes whoever copies it. Client-provided keys or URLs let a writer claim someone else's file. Restrict the existing public route to canonical avatar keys and test aliases and Image sizes.

## Publication and cleanup

**Decision:** Promote by moving the reference, not the bytes. Serialize edits per target in Db, recheck Policy and revision, consume the chosen draft in the article transaction, then remove unreferenced keys through Storage. Reuse 010 for staging and its failure cleanup. Restrict aliases before the first upload. Invalidate affected shared paths on the first publication and every subsequent change before acknowledgment. Storage authorization alone cannot remove stale links from cached HTML.

**Rationale:** `apps/realworld/modules/articles/services/drafts.ts` upserts by author and target without checking the article. `apps/realworld/server/articles-api.rpc.ts` discards after writing. `apps/realworld/app/(guarded)/editor/_editor.tsx` flushes throttled autosave but a prior request can still finish late. `packages/storage/src/storage.ts` deletes Image sizes with the original.

**Alternatives considered:** Copying to public Storage before commit exposes failed publications. Deleting before commit loses the previous cover. An in-browser flag cannot reject a stale direct request. Keep the existing TanStack Pacer wrapper for timing, not authorization.

## Local compatibility

**Decision:** Add a forward Migration with nullable keys and defaults, and run the same suite on both Dialects.

**Rationale:** `apps/realworld/modules/shared/services/migrations/0004_drafts.ts` already stores drafts; `apps/realworld/test/postgres.test.ts` uses `testAppOn` and skips Postgres without a URL.

**Alternatives considered:** Editing the initial Migration misses deployed databases. A new external file service would break local setup.
