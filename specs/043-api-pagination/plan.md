# Implementation Plan: API pagination

`packages/start/src/page.ts` holds the page Schemas and readers; `action-set.ts` reads a page for the default list (now `all({ limit, offset })` plus `count()`) and for definitions with `page`. Conduit's `Articles` replaces its own page parsing with `pageFields` and `pageOf`.

Constitution: I. Conduit's REST and RPC lists use the readers; the Controller default has package tests, as Conduit's Controllers have their own `list`. II. One page reader for Controllers and Services. III. Failures are `SchemaError`s at the query field. IV, V: unchanged. A breaking change for apps on the default list: `upgrading.mdx`.

Deferred: cursor pages (`cursor-pages`, conditional), listing page parameters in OpenAPI (with `api-filters`).
