# 022 interface: static export

## Proposed command

`sleekstack export --origin <configured-http-origin> --out <new-directory> <path>...` runs from the app root after `sleekstack build`. Require a matching production build and public configuration. No listener or Worker. Reject invalid arguments, existing output, unsafe paths, encoded separators, dot segments, fragments, output collisions and symlink escapes. Do not use cookies, arbitrary headers or user-provided asset hosts. Only local public build files and explicitly allowed anonymous asset/manifest sources qualify. Never follow redirects, copy signed URLs, private Storage, source maps, environment files or server output.

Write one JSON object to stdout with `results` in selection order. Send diagnostics to stderr. Example result shapes:

- `{"path":"/","status":"complete","file":"index.html","assets":["icon.svg"]}` (asset list illustrative).
- `{"path":"/settings","status":"unsupported","reason":"guarded"}`. Other reasons: `dynamic`, `unprepared`, `query`, `unknown`. A concrete article outside the preparation set is unprepared; a pattern is dynamic. Use existing access decisions, never probe private data.
- `{"path":"/tag/travel","status":"incomplete","reason":"invalidated"}`. Other reasons: `render-failed`, `private`, `missing-asset`, `write-failed`, `batch-aborted`.

Exit 0 for all complete, 1 for omissions, 2 for invalid invocation or fatal setup. Mixed output contains only complete Pages and their assets. If none qualify, publish nothing. On a generation conflict omit the entire batch, name affected paths and mark other staged Pages batch-aborted. Never report success before rename.

## Source and reader contract

Start exposes a server-only selected preparation operation extending 019, returning typed outcomes plus a guarded release operation. It runs access checks, then prepares a clean anonymous GET per configured origin, locale and path/query. Require status 200, no cookie, no private response and successful Loader transfer. Compare locale-neutral path and global generations through release. Live Sessions still bypass Shared page reads and writes with `Cache-Control: private, no-store`.

Serve the directory with directory indexes and no catch-all fallback. Included Home, tag and language links work as document visits. Unselected articles, sign-in/account access, favorites and publishing require live Conduit. Do not start hydration or RPC on static visits. External styles and images still need network access. No files change until the operator publishes a new release.
