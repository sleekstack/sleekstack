# Multipart interface

## Proposed framework additions

`start({ multipart })` binds a server-only reader and admission Effect by registered method id. Add a client helper `multipartPost(Service, method, formData)` using the generated result codecs and `POST /_sleek/fn/<Tag id>.<method>`. Let fetch set the boundary. Native Settings uses `formPost` with `formenctype="multipart/form-data"`. Both call the same registered Settings method. Reject unsupported encodings for upload-only methods and multipart for unconfigured methods. Existing JSON and text calls are unchanged.

Storage's `readMultipart(request, policy)` yields ordered text pairs and an optional Upload. `readUpload` delegates in required mode. Count raw chunks before parsing, use a parser threshold one byte above the inclusive file cap, and stop on first excess. Reject truncation, missing final boundary, unknown file names, repeated leaves, file/text collisions and undeclared target identifiers. Bound part counts and fields. Cancel streams and release buffers on error or disconnect. No writes during parsing.

Run origin and method checks, resolve Session and admission per the data model, decode text through 009 and the registered Schema, then provide the checked file through a request-scoped Tag. The method independently requires the viewer. Never accept a serialized Upload in JSON.

## Conduit

Settings sends `username`, `email`, `bio`, `password`, optional `imageUrl`, optional file `image` and native `_next`. Preserve blank-password semantics and only apply a linked URL when intentionally changed. Success returns Account via RPC or local 303 via fallback. `/uploads` still returns `{url}` alone.

- RPC: typed Upload refusal with path `image` and code `missing`, `empty`, `duplicate`, `wrong-type`, `malformed`, `file-limit` or `body-limit`. Decode transport refusals before ordinary envelopes. Map 413 separately from 401, 403 and 429. Keep ordinary declared failure envelopes and expose retry seconds for Rate limit.
- Fallback: use 009 private 303 feedback for image and size errors and form-level account or Rate limit failures with retry guidance. Cross-site writes remain direct 403. Use a fixed local success destination without a query. On failure allow only the opaque 009 attempt id on the configured local path. Never copy submitted values, filenames or untrusted query strings into Location or subsequent addresses.
- Controller: preserve existing 422 `errors.image` for file validation, add a machine-readable reason, 413 for total overflow, 401/403 for access, 429 with `Retry-After`. No successful profile update from this route.
