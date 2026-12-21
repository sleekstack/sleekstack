# Streamed article contract

## HTTP and document behavior

| At shell decision               | Response                                  | Final document before hydration                                      |
| ------------------------------- | ----------------------------------------- | -------------------------------------------------------------------- |
| Article ready, blocking control | 200, normal `HEAD_HEADER`                 | Article and effective Metadata                                       |
| Article waiting                 | 200, layout Head and Loading page         | Same article and Head winners as the blocking control                |
| Known NotFound                  | 404, no article shell committed           | One missing Page                                                     |
| NotFound after commit           | Original 200, same response and URL       | One missing Page with navigation, no article details or Loading page |
| Other lookup failure            | Existing pre- or post-commit status rules | Applicable Error page, never inferred missing                        |

Keep `metadata`, `Head`, `handle` and `renderToStream` callers compatible. `HEAD_HEADER` remains shell-only and is consumed by `inDocument`. No client fetch or hydration is required for a swap; the CSP-authorized script must be allowed to execute.

## Internal protocol

1. Keep `data-sleek-swap` templates and paired comments. Associate the stream with its live routed root using a response-local marker. Carry optional Head operations (remove owned key, upsert validated tag, append independent tag) as escaped inert data. No user text in executable code. Keep the existing chunk shape when no delta is needed.
2. Apply only to the matching live root and boundary. Resolve elements by normalized attributes, not interpolated selectors. Update text and attributes safely. Remove transport nodes. Match behavior in the inline `streamScript` and hydration's `swapIn`, including duplicate and stale chunks. Update `streamScriptHash` and test the actual bytes.
3. The router supplies a typed missing-render callback alongside `navigateOn`. Early control returns to `handle` before Response construction. Late missing uses a terminal root replacement, not a nested layout. Put `template[data-sleek-not-found]` directly in the container before `startRouter` selects hydration code, including when swaps remain for hydration. Retain rewrite and base markers.
4. Route unexpected failures through the existing error sink once, distinct from redirects, absence and cancellation. Allow a server-side observer for 003 without putting diagnostics in public chunks. No change to Shared page policy.
