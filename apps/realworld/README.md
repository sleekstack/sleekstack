# realworld

A [RealWorld](https://github.com/realworld-apps/realworld) ("Conduit") app built on SleekStack, over a `node:sqlite` database.

```sh
pnpm --filter realworld dev     # http://localhost:5173
pnpm --filter realworld test
pnpm --filter realworld check   # sleekstack check: no diagnostics
```

The database is `./data/conduit.db` by default; set `CONDUIT_DB` to use another file (`:memory:` in tests). Tokens are signed with `CONDUIT_SECRET`, which a production boot requires.

## Pages

The pages are file routes under `src/routes` (`@sleekstack/ui-vite`'s routes plugin, in `vite.config.ts`), and `src/app.tsx` passes `virtual:sleekstack/routes` to `router()`. `/` is the Global Feed, `/feed` Your Feed and `/tag/:tag` the tag tab: loaders see only the pathname, so tabs are routes and the page number is a client atom. The other pages are `/login`, `/register`, `/settings`, `/editor` and `/editor/:slug` (signed in only; another user's edit page sends them to the article), `/article/:slug`, `/profile/:username` and `/profile/:username/favorites`.

The root `_layout.tsx` renders the header and footer and declares the `viewer` loader for every page. The `(guarded)` group's layout adds `signedIn`, which sends a signed-out visitor to `/login`. `_notFound.tsx` is the page for an unknown path. Files whose names start with `_` are not routes: they hold what several routes share. `src/pages` holds the shared loaders and the form parts. `src/routes/routes.gen.d.ts` is generated and committed, because `tsc` and `sleekstack check` run without Vite. `vite` and `vite build` rewrite it when a route file is added or removed.

An article body is markdown, rendered by `src/modules/articles/presentation/markdown.ts`: headings, paragraphs, fenced code, flat lists, inline code, strong, emphasis and links. It builds ui nodes, and ui has no raw-HTML node, so HTML in a body shows as text. A link that is not relative, `http:`, `https:` or `mailto:` keeps its label as text and loses the link.

The tests in `test/` run the pages in a browser: each page is server-rendered by the real app, hydrated by `startRouter`, and calls the same app through `fetch`.

## Two server surfaces

Both call the same services in `server/`. The infra is Layer Files (`server/db.layer.ts`, SQLite at `CONDUIT_DB`; `token-secret.layer.ts`; `queries.layer.ts`), found and composed by the Vite plugin, so `server/app.ts` is `start({ router: pages, services })` with no `layer`. The browser's `AppLive` and `QueriesLive` stay hand-written in `src/layers.ts`.

- **Server Services** (`POST /_sleek/fn/<Tag>.<method>`) serve the UI. `IdentityApi`, `ArticlesApi` and `CommentsApi` are RPC Files (`server/identity-api.rpc.ts`, `articles-api.rpc.ts`, `comments-api.rpc.ts`): each exported function is a method, and the build generates the Tag, the client and the implementation Layer, with no contract file and no `implement`. Pages and loaders import the Tag from `virtual:sleek/rpc` and call `yield* <Tag>`, a generated client in the browser and the implementation in process on the server. Each file's `wrap` is `asViewer` from `server/session.ts` (with `SESSION`, `secure` and `signIn`), which authenticates with the `HttpOnly` session cookie, read per call; in `identity-api.rpc.ts` it also covers register, login and logout. They never return the token.
- **The REST facade** (`/api/...`) follows the RealWorld API. Each route is a Controller under `server/routes/api`, one file per path (`articles/[slug].controller.ts` is `/api/articles/:slug`), served by `start` with no route table. The article Controllers (articles, feed, comments, favorite, tags) are class Controllers that declare the `Articles` Service; the user and profile ones are named-export Controller Methods. The directory's `_defaults.ts` `wrap` authenticates with `Authorization: Token <jwt>` only and maps every failure to the table below. Without the header the viewer is anonymous. A bad token, or any other scheme, is 401 on every path, unknown ones and the optional-auth routes included.

REST status codes and error bodies:

| Case                                                    | Status | Body                                                    |
| ------------------------------------------------------- | ------ | ------------------------------------------------------- |
| Blank or taken field, non-numeric `limit`/`offset`      | 422    | `{"errors": {"<field>": ["can't be blank"]}}`           |
| Malformed JSON                                          | 422    | `{"errors": {"body": ["is not valid JSON"]}}`           |
| Missing envelope key (`user`, `article`, `comment`)     | 422    | `{"errors": {"user": ["is missing"]}}`                  |
| No token where one is required, bad token               | 401    | `{"errors": {"token": ["is missing" \| "is invalid"]}}` |
| Wrong email or password                                 | 403    | `{"errors": {"email or password": ["is invalid"]}}`     |
| Not the author                                          | 403    | `{"errors": {"article": ["is not yours"]}}`             |
| Unknown article, comment or profile                     | 404    | `{"errors": {"article": ["not found"]}}`                |
| Unknown `/api/` route or method, non-numeric comment id | 404    | `{"errors": {"body": ["not found"]}}`                   |
| Body over 1 MiB                                         | 413    | `{"errors": {"body": ["is too large"]}}`                |
| Body without `Content-Type: application/json`           | 415    | `{"errors": {"body": ["must be application/json"]}}`    |

Register, create article and add comment answer 201. Deleting an article or a comment answers 204 with no body.

## Records

The entities that several pages show are Record Types (`@sleekstack/model`, [ADR 0041](../../docs/adr/0041-records-layer.md)), so every view of one entity reads one value from the Identity Map. A favorite in a list shows on the article page, and a follow on the byline shows on the profile header.

| Record Type | Id                     | Defined in                              | Adapter `find`                                                          |
| ----------- | ---------------------- | --------------------------------------- | ----------------------------------------------------------------------- |
| Article     | the slug               | `src/modules/articles/domain/record.ts` | `ArticlesApi.get`                                                       |
| Profile     | the username           | `src/modules/identity/domain/record.ts` | `IdentityApi.profile`                                                   |
| Account     | the username           | `src/modules/identity/domain/record.ts` | `IdentityApi.current`, and `NotFound` for any other username            |
| Comment     | the number as a string | `src/modules/comments/domain/record.ts` | none: every adapter call is a defect, and comments are filled by `push` |

The Record Types and their Record Adapter Tags are domain. The adapters are Layers in each module's `infrastructure/index.ts`, written by hand over the Server Service Tags from `virtual:sleek/rpc`, so they run in process on the server and through the generated client in the browser. Only `AppLive` in `src/layers.ts` composes them, and `test/architecture.test.ts` checks that placement. Every adapter's `save` is a defect. Article and Comment embed their author rather than a `ref`, because the wire carries it whole. The Account wire is built field by field (`accountWire`), so a token never reaches the map.

### One Store for the app

By default `startRouter` mounts every page in a new Store, so the Identity Map would last one page (`test/records.test.ts` pins this). `src/main.tsx` passes one app Store (the `store` option, [ADR 0058](../../docs/adr/0058-router-app-store.md)), so records outlive a navigation. An atom that no page reads is still dropped, so the home page number starts at zero after a navigation.

Record atoms are not serialized. A server-rendered page's loader data reaches the hydrated page through the router, and the page pushes it into the browser's map on its first render, with no call. The router still reloads a route's loaders on every navigation: the records spare `find` calls and keep views in step, not loader calls.

### How records are filled

The helpers are in each module's `application/record.ts`.

- A page's loader result is pushed the first time the Store sees it, and it replaces what the map holds, so a revisit shows the reloaded value. The exception is an article favorited or saved, or a profile followed or unfollowed, after the load started: a prefetched load can be older than the write, so the write's answer stays. The router does not say when a load started, so the loaders that fill records (`article`, `profile`, each list's first page) are wrapped in `stampLoad`, which stamps the result with the tick the load started at.
- `useArticleList` pushes every article of a fetched list page, except one whose write was acknowledged after the fetch started.
- Writes push their answer: favorite, follow, create, update, a posted comment, login, register and settings. A refused write pushes nothing.
- A rename evicts the old id: a new title gives the article a new slug, and a new username gives the Account a new id. A deleted comment is evicted.
- The editor's and the settings page's Drafts are seeded from the Article and Account records.

Records hold what one viewer sees (`favorited`, `following`). The root `_layout.tsx` compares the viewer of the page being shown with the viewer of the Store's last page. When they differ (sign-in, sign-out, register, a new username), it evicts every Article, Comment and Profile record and every Account but the new viewer's, before the page renders. It runs after the navigation, because a page still on screen would refill from the old viewer's loader data. The first page in a Store, a viewer the browser could not load, and a failed login (which does not navigate) evict nothing.

### What is not a record

- Login and register are `useAction` forms that call `IdentityApi` and push the Account. They are not Record operations.
- Article lists (the feeds, the tag tab, a profile's articles and favorites) keep their loaders and `useArticleList`. Records have no `list`.
- Writes are Server Service calls, not `commit`. `commit` needs the saved record to keep its id, and a new title or username changes it.
- No record is served with `records(...)` ([ADR 0057](../../docs/adr/0057-served-records.md)). It serves a record's wire form as a bare body at an `[id]` route, while the Conduit wire (slug ids, `{ article }` envelopes, viewer-relative fields) is fixed by the RealWorld spec.

### Gaps in `@sleekstack/model`

Nothing was added to the model for this app. These are the gaps the app works around:

- `push` carries no fetch time, so a loaded value cannot be ordered against a pushed one. The identity module's clock gives each load (`stampLoad`) and each acknowledged write a tick, and the modules keep the writes' ticks per Store.
- `evict` takes one id, with no way to evict every record of a type or of a Store. Each module remembers, per Store, every id it pushed, and evicts those.
- `defineRecord` refuses an adapter whose error type is `never` (the Tag is invariant), so `CommentAdapter` declares `unknown`.

## Postman (Newman) run

This run is manual and is not part of CI. Upstream removed the Postman collection in 2026 in favor of Hurl and Bruno suites. The run below pins the classic collection at commit `1fcad4a`, the last one before the v2 error rules. Start the server on a fresh database, then run the collection against it:

```sh
rm -f /tmp/conduit-newman.db
CONDUIT_DB=/tmp/conduit-newman.db pnpm --filter realworld dev --port 5299 --strictPort &

curl -sfLO https://raw.githubusercontent.com/realworld-apps/realworld/1fcad4a244fd322377b4df67b57acd89e04a756b/api/Conduit.postman_collection.json
U=u$(date +%s)
npx newman run Conduit.postman_collection.json \
  --global-var "APIURL=http://localhost:5299/api" \
  --global-var "USERNAME=$U" --global-var "EMAIL=$U@mail.com" --global-var "PASSWORD=password"
```

Result on 2026-10-18: 32 requests and 311 assertions, 0 failed.

The v2 collection (`365fa47`, February 2026) adds error-case requests. Against it, 7 of 487 assertions fail. Each failure comes from a rule this app's spec decided differently:

- A duplicate email or username: v2 expects 409, the spec says 422.
- A wrong login: v2 expects 401 `credentials: ["invalid"]`, the spec says 403 `email or password`.
- A duplicate title: v2 expects 409, while this app gives the article a suffixed slug (`title-2`).
- Not the author: v2 expects the message `forbidden`, this app sends `is not yours`.

A title change gives the article a new slug, and the response carries it. Neither collection changes a title, so neither tests whether the slug stays the same.
