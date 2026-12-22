# 026 data model

## Deployment (server configuration, not persisted)

- `Deployment.driver`: `disk` by default or explicit `s3`. Reject any other value. Only disk uses `CONDUIT_UPLOADS`.
- `Deployment.bucket`: required nonempty private S3 container for one deployment. No browser access, public ACL or shared namespace. Use unversioned test storage.
- `Deployment.region`: nonempty signing region in S3 mode.
- `Deployment.endpoint`: optional absolute HTTPS origin. No credentials, path, query or fragment. HTTP permitted only for the injected loopback fixture.
- `Deployment.forcePathStyle`: boolean, false by default; true for the fixture.
- `Deployment.credentials`: server-only, redacted access key ID and secret as a pair, optional session token; otherwise use the SDK role chain. The fixture always supplies its own pair.

## Upload (existing references)

- `Upload.owner`: authenticated member ID from the server. Only this member may change the associated profile or Saved draft. Never trust submitted keys or allow another member to adopt a local Upload URL.
- `Upload.key`: immutable fresh `avatars/<id>-<uuid>.<ext>` or `article-images/<uuid>.<ext>`. Use checked segments and detected extension. Never reuse keys or accept `_sized/` as an Upload.
- `Upload.data`: nonempty, at most 1,048,576 bytes; detect PNG, JPEG, GIF or WebP. Keep `AVATAR` body limit and separate cover admission. Do not store form metadata as authority.
- `Upload.reference`: avatar URL in `users.image`, private `drafts.cover_key` only for `replace`, or public `articles.cover_key`. Preserve existing article identity and revision checks. A standalone POST can return an unattached avatar.
- `Upload.variants`: zero or more derived `_sized/<imageWidth>/<key>.<webp|avif>` objects. Same access rules as source. Never serve directly.

Stage a fresh key → commit reference → retire old key if no longer used. On failed staging or commit, clean only the new key. On a failed publish retain the acknowledged draft and live cover. On successful publish switch the reference in SQL, consume the draft, then clean. Removal and article deletion follow the same reference checks. No object copy on publication.

## Retirement (SQL)

- `Retirement.key`: exact unique Upload key. Reuse `retired_covers.cover_key`; add `retired_avatars.avatar_key` as a text primary key for deferred cleanup. Queue old owned keys in the reference transaction and failed staged keys after rollback. Recheck all relevant references before deleting. Never enqueue a successful standalone POST as retired.

Block retired, unreferenced reads immediately. Retry failed deletes on subsequent writes and startup. Remove the record only after original and all variants are gone. A late resize must not restore a retired object. Keep an in-use object until its final reference is gone. This is not a migration between backends.

## Preview (transient signed URL)

- `Preview.path`: canonical `/draft-covers/<id>` for the author's current replacement. No aliases.
- `Preview.subject`: authenticated author ID bound to that replacement, rechecked against the database and Session on every read.
- `Preview.variant`: original (no size parameters) or one positive safe integer width plus `webp` or `avif`. Bind exact request values before width rounding.
- `Preview.expires`: canonical integer Unix seconds, floor of Effect Clock time plus five minutes. Valid only while `nowMillis < expires * 1000`.
- `Preview.signature`: base64url HMAC-SHA256 over the canonical read scope in [the contract](contracts/interface.md). Compare in constant time. Never store a signed link in SQL, logs, Shared pages or exports.
