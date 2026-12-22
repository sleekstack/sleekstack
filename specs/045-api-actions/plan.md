# Implementation Plan: API actions (first pass)

`packages/start/src/action-set.ts`: `PATCH` in `detailActions` and `DetailMethods`. `packages/cache/src/rateLimit.ts`: `RateLimits`, a Policy class factory. Conduit's `Comments` lists `CommentLimits` after `SignedIn`. Constitution: I. Conduit's comments use the Rate limit; `PATCH` is served by Conduit's article detail route. II. Policies stay the one per-action hook. III. `TooManyRequests` is a typed failure. No breaking change.
