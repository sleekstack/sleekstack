# Visit state

All state belongs to one `startRouter` instance. No persistent records.

| State          | Fields and invariants                                                                                                                                                                   |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Committed Page | Match, PageCode, active wrapper chain, Loader results, visible address, rewrite target, history key and scroll. A pending render does not become the committed Page.                    |
| Visit          | Unique record identity, mode (`push`, `pop`, `replace`), href, current redirect hop, fiber, optional reserved key and scheduled paint. Only the current record and hop may publish.     |
| Wrapper chain  | Ordered module identities, relevant params, layout services, Slot values and Loading page positions. Preserve the compatible layout prefix. The last destination loading position wins. |
| Loader read    | Loader key and pathname plus visit owner, Held result, prior committed value and optional unused prefetch. Never share an abandoned visit's unfinished read with a new visit.           |

## Transitions

1. Link, retry or history traversal invalidates the previous record before interrupting it. Cancel its paint and discard its staged results. A hover starts no visit.
2. Match and load code. Resolve layout and Page dependencies once. For a wait, keep shared layout reads live. Show only safe wrappers through the selected Loading page. For an unresolved new protected layout, wait for its guard before entering it.
3. Ready before paint skips pending. Otherwise reserve a push once on pending display. A pop already has a key. Save the prior scroll before changing keys. Retain the committed snapshot for Back.
4. Commit success or replay the typed primary failure within the selected Error page scope. Retry starts a new replace visit. Follow redirects within the bound, discard obsolete hop state and use the router's missing Page for NotFound.
5. Recheck ownership before every history, DOM, Head, Loader map, scroll, error or disposal side effect. A superseded or disposed visit is terminal, even if an uninterruptible operation resolves. Dispose only its own scopes.
