# @sleekstack/storage

The app's files: on disk, uploaded from a form, served or signed. A guide is at [`/docs/storage`](../../apps/docs/content/docs/storage.mdx); `apps/realworld/modules/identity/services/avatar.ts` is the example.

| Export                                                                                 | What it does                                                                                                                                                    |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Storage`, `StorageService`                                                            | The Tag: `put`, `get`, `delete`, `url`, `signedUrl` and `serve` by key                                                                                          |
| `diskStorage({ root, publicPath })`                                                    | `Storage` on the local disk; `private` and `secret` serve only signed URLs                                                                                      |
| `memoryStorage(options?)`                                                              | `Storage` in memory, empty when built: the fake for tests                                                                                                       |
| `imageWidths`, `ImageFormat`                                                           | `serve` rounds `w` up to a supported width, capped at 1920 pixels. `format` selects `avif` or `webp`. Storage keeps separate copies by key, width and format.   |
| `remoteImagePolicy`, `RemoteImagePolicy`                                               | Exact HTTPS origins and byte, pixel and time limits for linked avatars                                                                                          |
| `resizeRemoteImage(source, width, policy, io?, reader?)`                               | Checks the origin and public addresses at each hop, rounds the width to an Image size and returns WebP bytes without storing them. `reader` is an abort signal. |
| `remoteImageIO`, `RemoteImageIO`                                                       | Server DNS, HTTPS, clock and decoder dependencies, replaceable in tests                                                                                         |
| `RemoteDenied`, `RemoteInvalid`, `RemoteLimit`, `RemoteUnavailable`                    | Refused destination, invalid image, exceeded budget or provider failure                                                                                         |
| `readMultipart(request, policy)`, `MultipartPolicy`                                    | Returns ordered text `fields` as `URLSearchParams` and one `upload`, or `undefined` if optional and not selected. `field` defaults to `file`.                   |
| `readUpload(request, options)`                                                         | Requires one Upload and rejects text fields. Use `readMultipart` if the form includes other fields.                                                             |
| `UploadError`, `InvalidKey`                                                            | Why an upload was refused; a key that would leave the root                                                                                                      |
| `sniff`, `contentTypeOf`                                                               | A file's type from its bytes; a key's type from its extension                                                                                                   |
| `Key`, `StoredFile`, `Upload`, `UploadOptions`, `StorageOptions`, `DiskStorageOptions` | The types                                                                                                                                                       |

## Multipart limits

`maxSize` counts the file alone. `bodyLimit` defaults to `maxSize + 65536` and counts the entire body, including text, part headers and boundaries. Both limits are inclusive and apply while reading, even without `Content-Length`. The reader buffers the file in memory. `types` checks the first bytes, not the filename or a full image decode.

Set `required` to choose whether the form needs a file. An optional empty selection is not a named zero-byte file: the latter fails with `empty`. Use `fields` to restrict text names. The optional `admit` Effect runs up front for a required Upload or once a selection is detected for an optional Upload.

If you match `UploadError.reason`, handle `file-limit` and `body-limit` separately, plus `not-multipart`, `missing`, `empty`, `duplicate`, `malformed` and `wrong-type`. In a Controller, leave `body` undeclared so the reader can consume the request stream.

## Image sizes and Article covers

For PNG, JPEG, GIF and WebP sources, `?w=400` requests WebP and can return the original if conversion fails. For a responsive source, use `?w=400&format=avif` or `?w=400&format=webp`. An explicit format requires exactly one positive integer `w` and one supported `format`. Invalid parameters return 400. An unsupported source or failed conversion returns 422 instead of the original.

Storage applies orientation before resizing and never enlarges the image. Replacing or deleting the original clears both formats at every supported width. Use the original key with query parameters. Direct requests for `_sized` keys return 404.

Storage does not decide when an Article cover is public. Conduit's [draft Controller](../../apps/realworld/app/draft-covers/%5Bid%5D/route.ts) checks the author and current Saved draft. The [published Controller](../../apps/realworld/app/covers/%5Bid%5D/route.ts) checks the live reference before and after `serve`, since publication can change during conversion. These checks also apply to resized copies.

## Linked avatars

An empty `origins` list disables remote resizing. Supply exact HTTPS origins, not URL paths or wildcards. The default limits are 2,097,152 bytes, 4,000,000 pixels and 3,000 ms. The deadline covers the initial fetch, up to three redirects and decoding.

[Conduit's Controller](../../apps/realworld/app/avatars/%5Busername%5D/route.ts) accepts a username and one positive integer `w`, never a source URL. It reads the public profile and returns `no-store` responses. Each request can require another provider fetch. Uploaded avatars still use local Storage.
