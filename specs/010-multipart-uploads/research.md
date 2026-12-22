# Research: multipart Uploads

## One bounded reader

**Decision:** Extend Storage with a streaming multipart reader. Use a maintained Node parser such as `busboy` with its type declarations, behind Storage only. Keep `readUpload` as the required-file adapter. Pass the reader into start through a server option, not a browser import.

**Rationale:** `packages/storage/src/upload.ts` bounds the body at file limit plus 64 KiB but buffers to `Response.formData()` and takes only the first file. It cannot stop on the first excess file byte. `packages/start/src/node.ts` exposes a stream. `packages/start/src/start.ts` defaults to 1 MiB, too small for a full avatar plus framing. Use a separate multipart cap of 1,114,112 bytes in Conduit.

**Alternatives considered:** Raising the global limit weakens unrelated routes. Handwritten boundary handling adds avoidable parsing risk. TanStack Form cannot enforce server byte limits. Test parser truncation, split boundaries and cancellation before adoption.

## Transport and authorization

**Decision:** Bind an explicit multipart policy to one RPC method. Decode text with 009 and the file with Storage. Supply the validated Upload as a request service, not a JSON value. Share the authenticated attempt check with the Controller. Use 009 private feedback and fixed return paths from the first native submission. A multipart rejection can occur before text validation, so never construct redirects from submitted fields or filenames.

**Rationale:** `packages/start/src/client.ts` JSON-encodes input; `packages/start/src/rpc.ts` wraps the method, too late to count a rejected type. `apps/realworld/modules/identity/services/avatar.ts` already defines `AVATAR`, `requireViewer` and the per-member Rate limit. Run that check once before validating a selected file, even when its bytes fail.

**Alternatives considered:** Base64 expands the request and cannot support native forms. A second counter permits extra attempts. Never trust a client-supplied member id.

## Commit boundary

**Decision:** Save profile and file through one Settings action. Stage under a fresh owned key, compensate on failure and retire the previous upload only after commit.

**Rationale:** `apps/realworld/app/(guarded)/settings/page.tsx` currently uploads before saving. `apps/realworld/modules/identity/services/identity.ts` checks the previous URL against the member prefix. Keep that protection and move retirement outside the transaction.

**Alternatives considered:** A client cleanup request cannot handle disconnects. Overwriting the old key breaks rollback and immutable caching. Keep `/uploads` as file acceptance only.
