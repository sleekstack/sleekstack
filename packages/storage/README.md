# @sleekstack/storage

The app's files: on disk, uploaded from a form, served or signed. A guide is at [`/docs/storage`](../../apps/docs/content/docs/storage.mdx); `apps/realworld/modules/identity/services/avatar.ts` is the example.

| Export                                  | What it does                                                                                     |
| --------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `Storage`, `StorageService`             | The Tag: `put`, `get`, `delete`, `url`, `signedUrl` and `serve` by key                           |
| `diskStorage({ root, publicPath })`     | `Storage` on the local disk; `private` and `secret` serve only signed URLs                       |
| `memoryStorage(options?)`               | `Storage` in memory, empty when built: the fake for tests                                        |
| `imageWidths`                           | The widths `serve` resizes a `?w=` image to (a WebP, by `sharp`), rounded up |
| `readUpload(request, options)`          | The file in a multipart body: `maxSize` checked while reading, `types` read from the file's bytes |
| `UploadError`, `InvalidKey`             | Why an upload was refused; a key that would leave the root                                       |
| `sniff`, `contentTypeOf`                | A file's type from its bytes; a key's type from its extension                                    |
| `Key`, `StoredFile`, `Upload`, `UploadOptions`, `StorageOptions`, `DiskStorageOptions` | The types                                                           |
