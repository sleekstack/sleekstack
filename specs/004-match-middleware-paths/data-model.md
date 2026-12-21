# Request and match data

| Value             | Invariant                                                                                                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Requested URL     | Original pathname and query for static rule and response header selection. Never mutate the caller's Request.                                                                              |
| Effective Request | Same-origin request after the first configured rewrite. Keep method, headers, body and query per existing rule behavior. A terminal redirect has no effective destination in this request. |
| Locale segment    | First configured base accepted by `stripBase`, else empty. Keep the segment in the Request and strip it once for matching. `/de` maps to `/`, `/debug` is not German.                      |
| Paths             | Optional immutable list of router patterns, derived in Conduit from generated guarded table values. Omitted means unrestricted. Empty means no match. No query predicates.                 |
| Decision          | `MiddlewareResult`: Response, rewrite and/or headers, or void. A miss returns void without evaluating the restricted Effect.                                                               |

## Order

1. Apply redirect rules to the original URL. Stop on a redirect. Otherwise apply the first configured rewrite and select its base.
2. Run unrestricted language handling. A preference redirect ends this request. Retain German headers for continued requests. Use the final effective path for the guard, including any earlier application rewrite.
3. Match the complete pathname without the Locale segment or query. Collapse overlapping patterns to one boolean. Only a hit evaluates `asViewer`. Missing or expired viewer redirects to localized login. A valid viewer continues.
4. Dispatch through the existing server checks. A Session bypasses Shared page reads and writes and gets private, no-store. Browser navigation skips these Middleware decisions and checks `signedIn` independently. No match state survives a request.
