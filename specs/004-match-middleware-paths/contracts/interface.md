# Middleware contract

## Proposed additive TypeScript surface

- `Middleware<R>` remains callable as `(request: Request, base?: string) => Effect.Effect<MiddlewareResult, never, R>`. Existing one-argument handlers and direct calls work. Default base is the empty string.
- `middleware<R>(run: Middleware<R>, options?: { readonly paths?: readonly string[] }): Middleware<R>` preserves service requirements. Omitted paths preserve all-path behavior. With paths, call `run` once if any router pattern matches, otherwise return an Effect of void. An empty array matches nothing.
- `start` supplies the effective base after configured rewrites to either the discovered default export or its explicit replacement. Forward the base when composing. Match on the stripped pathname only. Pass the untouched effective Request to `run`. Keep router semantics for escaped segments, trailing slashes, `:name` and `*rest`.
- A returned Response is final. A Middleware rewrite is not a recursive dispatch. Place any application rewrite before the restricted check and pass its target and base to the check. Conduit's guard returns no rewrite. Keep server authorization independent of the matcher.

## Conduit observations

| Request                                                                       |      Guard calls | Signed-out result                                           |
| ----------------------------------------------------------------------------- | ---------------: | ----------------------------------------------------------- |
| `/settings`, `/feed`, `/notifications`, `/editor`, `/editor/sample`           |           1 each | 302 to `/login`                                             |
| Same paths under `/de`                                                        |           1 each | 302 to `/de/login`                                          |
| `/settings?from=feed` or a configured rewrite to `/settings`                  |           1 each | 302 to `/login`, including overlaps                         |
| `/settings-old`, `/article/settings`, `/article/sample`, `/de/article/sample` |                0 | Normal routing, German article keeps `Content-Language: de` |
| Direct GET `/` with `Sec-Fetch-Site: none` and German preference              |                0 | 302 to `/de`                                                |
| Configured redirect to Settings                                               | 0 until followed | Existing 307 or 308, then one check on the new request      |

Count the guarded decision, not viewer reads for personalization. The restricted function never replaces the guarded layout's Loader or private server method checks.
