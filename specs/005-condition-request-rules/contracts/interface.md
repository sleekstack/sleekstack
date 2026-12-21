# Interface: start request rules

## Configuration (FR-001, FR-002)

`start({ redirects, rewrites, headers })` retains its three ordered arrays. Extend PathRule and HeaderRule with `readonly host?: string` and `readonly requestHeaders?: Readonly<Record<string, string>>`. RedirectRule inherits them. Do not rename HeaderRule’s `headers`. With no conditions, existing callers behave as before.

Match `new URL(request.url).hostname` against the complete configured hostname, case-insensitive, ignoring URL port. No wildcard, suffix or forwarded-host interpretation. For each valid HTTP field name use `Headers.get(name) === value`. Fetch normalizes names and surrounding whitespace and may combine repeated fields. Do not split, fold values, or match substrings. Missing returns null. Conditions are AND, including the path.

## Conduit outcomes (FR-003 to FR-005)

| Request                                               | Result                                                |
| ----------------------------------------------------- | ----------------------------------------------------- |
| `legacy.example/articles/sample?ref=mail&tag=a&tag=b` | 308, Location `/article/sample?ref=mail&tag=a&tag=b`  |
| Other host or suffix lookalike                        | Continue normal routing, no legacy redirect           |
| `/article/:slug` with `X-Edition: partner`            | Set `X-Conduit-Edition: partner` once; otherwise omit |
| `read.example/read/:slug` with that header            | Internally serve `/article/:slug`                     |
| Other `/read/:slug` requests                          | Later unconditional rewrite serves `/`                |

First eligible redirect wins (307 unless permanent), ahead of any rewrite. For a rewrite, preserve the visible address and raw query, restrict destination to this origin and pass the new Request to Middleware. Do not rescan the destination. Preserve method, body and headers, and retain the rewrite marker through hydration. Header rules still use the original path and request fields; later eligible outputs replace earlier values by name. Apply additions once per answer outside the Shared page cache, including on redirects. Existing security and Session controls take precedence over conflicting additions. Do not treat a partner label as authentication. Test a guarded rewrite separately, not as a new public alias.
