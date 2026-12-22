# Implementation Plan: API filters

`packages/start/src/page.ts` adds `readOrdering`; `action-set.ts` reads it for a definition with `ordering` and passes `orderBy` to the `all` of the default list. Conduit's articles route declares `ordering: ['createdAt']` and passes the direction to `Articles.list`. Constitution: I. Conduit's REST list orders and refuses; II. one reader; III. decode failures at the query field; IV–V unchanged. No breaking change.
