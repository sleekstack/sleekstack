# realworld

A [RealWorld](https://github.com/realworld-apps/realworld) ("Conduit") app built on SleekStack, over a `node:sqlite` database.

```sh
pnpm --filter realworld dev     # http://localhost:5173
pnpm --filter realworld test
pnpm --filter realworld check   # sleekstack check: no diagnostics
```

Settings are read with Effect `Config` in `modules/shared/services/config.ts`; dev loads them from `.env` (copy `.env.example`). The database is `./data/conduit.db` by default; set `CONDUIT_DB` to use another file (`:memory:` in tests). Tokens are signed with `CONDUIT_SECRET`, which a production boot requires.

## Deployment

Run `pnpm --filter realworld build` from the repository root. From `apps/realworld`, use the default command or run both separate roles. Production reads the process environment, not `.env`.

| Role | Command | Readiness |
| --- | --- | --- |
| Web and Worker (default) | `pnpm start` | `/healthz` |
| Web only | `SLEEK_JOBS_WORKER=false pnpm start` | `/healthz` |
| Worker only | `pnpm worker` | `Worker ready` in the log, no HTTP port |

For live bell updates across processes, set `CONDUIT_REALTIME_POSTGRES_URL` to the same Postgres database on web and Worker. Use a connection that preserves sessions. Without this setting, Channels stay in memory even if `CONDUIT_DB` uses Postgres. See [Realtime](../docs/content/docs/realtime.mdx).

By default, Mail links, article Metadata and browser navigation use one origin. Set the same values on web and Worker.

| Origin | Startup settings |
| --- | --- |
| Build default | Leave `SLEEK_RUNTIME_PUBLIC` unset or empty. Setting `PUBLIC_CONDUIT_URL` alone no longer changes Mail links. |
| Runtime override | Set `SLEEK_RUNTIME_PUBLIC=PUBLIC_CONDUIT_URL` and `PUBLIC_CONDUIT_URL=https://east.example`. Restart both processes. |

For a single origin behind a reverse proxy, set `SLEEK_PUBLIC_ORIGIN` to the same origin. For direct HTTP, clear any old Docker pin. A conflicting pin stops startup.

Use the same release, `CONDUIT_SECRET`, Mail settings and persistent `CONDUIT_DB` for both roles. Share one SQLite file on the same host or use Postgres, never `:memory:`. On a new database, wait for web readiness before starting the Worker. See [Deploy](../docs/content/docs/deploy.mdx) for Docker settings.

### Locale domains

Leave `PUBLIC_CONDUIT_DE_URL` unconfigured to keep `/de`. To select both origins at startup, use these settings on web and Worker:

| Setting | Example |
| --- | --- |
| `SLEEK_RUNTIME_PUBLIC` | `PUBLIC_CONDUIT_URL,PUBLIC_CONDUIT_DE_URL` |
| `PUBLIC_CONDUIT_URL` | `https://en.conduit.test` |
| `PUBLIC_CONDUIT_DE_URL` | `https://de.conduit.test` |
| `SLEEK_PUBLIC_ORIGIN` | Unset, including any Docker default |

Use distinct HTTPS hostnames. The proxy must preserve the public `Host` and port. Unknown authorities return 400. Each host selects its language, including on Home, regardless of cookies and `Accept-Language`. Local links and login redirects stay on that host. Article canonical and Open Graph URLs use its configured origin.

The footer links to the other host with the same unprefixed Page path and query. It does not transfer the Session. Sign in separately on each host. A GET or HEAD for `/de/article/test?ref=mail` on either host returns a 308 to `https://de.conduit.test/article/test?ref=mail` with the example settings.

Each host caches its own HTML, Metadata and Loader data. The cache key includes the mapped origin, language, pathname and query in its original order. Anonymous refresh uses that same address. Neither host falls back to a path-only copy. Signed-in requests bypass the page cache.

## Linked avatars and site assets

Leave `CONDUIT_AVATAR_ORIGINS` empty for direct browser requests. To resize Linked avatars on the server, set a comma-separated list of exact HTTPS origins. `/avatars/:username?w=...` looks up the profile URL and returns WebP without storing it. A denied or failed request does not retry the original URL in the browser. Uploads still use `/uploads/`.

| Setting | Default |
| --- | --- |
| `CONDUIT_AVATAR_MAX_BYTES` | 2,097,152 bytes |
| `CONDUIT_AVATAR_MAX_PIXELS` | 4,000,000 pixels |
| `CONDUIT_AVATAR_TIMEOUT_MS` | 3,000 ms including redirects and decoding |

[Vite](vite.config.ts) renders 152 and 180 pixel Touch icons from `/icon.svg`. The basic and German Source Sans Pro Font subsets for weights 400 and 700 are not bundled. With all four absent, Conduit uses full fonts. Installing only some of the four stops startup.

## Pages

The pages live in `app/`, laid out as a Next.js app directory (`@sleekstack/ui-vite`'s routes plugin, in `vite.config.ts`): a `page.tsx` per route folder, `layout.tsx` files and a root `not-found.tsx`. `app.tsx` passes `virtual:sleekstack/routes` to `router()`. `/` is the Global Feed, `/feed` Your Feed and `/tag/:tag` the tag tab: loaders see only the pathname, so tabs are routes and the page number is a client atom. The other pages are `/login`, `/register`, `/settings`, `/editor` and `/editor/:slug` (signed in only; another user's edit page sends them to the article), `/article/:slug`, `/profile/:username` and `/profile/:username/favorites`.

The root `layout.tsx` renders the header and footer and declares the `viewer` loader for every page. The `(guarded)` group's layout adds `signedIn`, which sends a signed-out visitor to `/login`. `not-found.tsx` is the page for an unknown path. Files whose names start with `_` are private: they hold what several pages share. `modules/shared` holds the shared loaders and the form parts. `app/routes.gen.d.ts` is generated and committed, because `tsc` and `sleekstack check` run without Vite. `vite` and `vite build` rewrite it when a route file is added or removed.

| Address or action | What Conduit shows |
| --- | --- |
| `/` and `/tag/:tag` | The [Home layout](app/%28home%29/layout.tsx) renders the `@sidebar` Slot. Home uses `default.tsx`. The tag Page matches `@sidebar/tag/[tag]/page.tsx` and passes the tag to `Sidebar`. |
| `/article/:slug` | The full article and its Metadata arrive without the swap script. Opening an article from Your Feed instead fills `@modal` over the feed. Reloading opens the full Page. |
| `/article/:slug/stream` | The Loading page arrives first. The swap script applies the article and its Metadata later. The canonical URL still points to the full article. A late not-found result cannot change the shell's 200 status. |
| `/de/article/:slug`, `/de/editor`, `/de/settings` | German controls and messages. Article text, comments and profile data stay as written. |
| Footer language button in Locale segment mode | `POST /language` saves `en` or `de` in the `conduit_lang` cookie for one year and redirects to the equivalent local Page with its query. It works without JavaScript. |

In Locale segment mode, on direct `GET /`, [Middleware](middleware.ts) checks the saved Language choice, then `Accept-Language`, then defaults to English. German gets a 302 to `/de` with the query intact. Direct means `Sec-Fetch-Site: none`, or neither that header nor `Referer`. Explicit `/de` addresses and English deep links override the choice without changing it. The choice is separate from the Session and does not personalize Shared pages.

### Shared Home and tag pages

On a signed-out cache miss, the server sends the Loading page before the feed finishes. A later visit can replay the completed response with its Metadata and Loader data. An empty feed is valid. An interrupted or failed feed cannot replace a good copy.

Home and tag copies stay fresh for 60 seconds after completion. For another 30 seconds, visitors can receive the previous copy while one refresh runs. Publication invalidates the affected paths across language and query variants. A Session gets a separate `private, no-store` response.

[Home](app/%28home%29/page.tsx) and [popular tags](app/%28home%29/tag/%5Btag%5D/page.tsx) export `staticParams`. To prepare them, run these commands from the repository root with the web server's database and Public variable settings:

| Mode | Command | Stored paths for Home and an example popular tag |
| --- | --- | --- |
| Locale segments (default) | `pnpm --filter realworld exec sleekstack prerender` | `/`, `/de`, `/tag/travel`, `/de/tag/travel` |
| English domain | `pnpm --filter realworld exec sleekstack prerender https://en.conduit.test` | `/` and `/tag/travel` on the English host |
| German domain | `pnpm --filter realworld exec sleekstack prerender https://de.conduit.test` | `/` and `/tag/travel` on the German host |

Use your configured origins in place of the examples. The command stores completed public responses in the database, not static files. In domain mode, omitting the origin selects nothing. The CLI reports a failed target separately and exits with status 1. A successful target remains available.

### Export a Snapshot

Run `pnpm --filter realworld build` first. Use the same production database, uploads and Public variables for export. Replace the example origin with your configured origin. Include `travel` only if it is a popular tag.

| Mode | Command from the repository root |
| --- | --- |
| Locale segments | `pnpm --filter realworld export --origin https://conduit.example --out dist/snapshot-a / /de /tag/travel /de/tag/travel` |
| German domain | `pnpm --filter realworld export --origin https://de.conduit.test --out dist/snapshot-de / /tag/travel` |

Choose a new directory for each release and each origin. Check the [JSON report](../../packages/cli/README.md#export-a-snapshot) before serving that directory as the site root. Only `complete` paths have files. All readers see the signed-out feed. Unselected articles, account access, favorites and publishing still need live Conduit. See [Export public pages](../docs/content/docs/export.mdx).

### Article covers

The editor saves a cover choice with the author's private text. Choose a PNG, JPEG, GIF or WebP up to 1 MiB. The multipart body limit is 1 MiB plus 64 KiB. Selecting a file uses JavaScript and `DraftsApi.replaceCover`. A text autosave preserves the selection. **Remove cover** takes effect on publication. **Keep published cover** cancels a pending change.

| Address | Access |
| --- | --- |
| `/draft-covers/:id` | Only the author of the current Saved draft. Other requests get 404. Responses are `private, no-store`. |
| `/covers/:id` | Only a currently published image. Replacement, removal or article deletion retires the old URL. The Controller checks the reference again after resizing. |

Publish uses the last acknowledged draft revision. Reload after `DraftConflict`. An update without the editor reference, including a REST edit, keeps the published cover and does not publish private changes. Cleanup can retry later if deleting retired files fails.

The full article uses `coverUrl` and `coverDimensions` only when both are available. Publication checks oriented dimensions and tests AVIF and WebP conversion. The browser chooses from 400 and 800 pixel widths, capped at the source width. Storage retains the converted copies, but the Controller sends `no-store` so a retired URL cannot serve an old copy from the browser cache.

For an existing database, let the normal migrations run. `0006_article_covers` preserves text-only articles and drafts. It keeps unmatched drafts separate from reused slugs. `0007_cover_dimensions` adds nullable dimensions. Conduit measures older covers on read if needed and omits the image if measurement fails.

### Article views

The full article and Your Feed's Intercepting route show the count from `ArticlesApi.readArticle({ slug })` before the current increment. The old `view` flag is gone. Preparation and editing use `ArticlesApi.get({ slug })` without counting.

[ArticleViews](app/_article-views.tsx) registers `ArticlesApi.recordView({ id })` with `onPageShown`. Hydration and updates do not repeat it. Direct streamed requests skip this hook. The public RPC schedules After-work by database id. Independent calls and replays can each count, even without a Page opening. A failed or lost write has no automatic retry. The total counts committed increments, not verified reads or unique people.

An article body is markdown, rendered by `modules/articles/presentation/markdown.ts`: headings, paragraphs, fenced code, flat lists, inline code, strong, emphasis and links. It builds ui nodes, and ui has no raw-HTML node, so HTML in a body shows as text. A link that is not relative, `http:`, `https:` or `mailto:` keeps its label as text and loses the link.

On `/settings`, [My articles](app/%28guarded%29/settings/_my-articles.tsx) uses `useTable` from `@sleekstack/table`. Each row has only `th` or `td` elements as direct children.

| Column | Header and cell content |
| --- | --- |
| Title | `TitleHeader` renders the sort button inside `th`. `TitleLink` opens the article by slug from inside `td`. |
| Published and Favorites | `sortButton` renders the buttons. `publishedCell` and `favoritesCell` return native cells with the formatted date and count. |

Selection follows the article slug when rows move. **Select all** affects only visible rows. **Delete selected** acts on all selected articles, including hidden ones. If the server refuses a delete, the article stays selected and the page shows the error.

`server.ts` matches these rules before `middleware.ts` checks the routed path for guarded pages:

| Requested path | Condition | Result |
| --- | --- | --- |
| `/articles/:slug` | `legacy.example` in segment mode, the German host in domain mode | 308 to `/article/:slug` with the original query |
| `/article/:slug` | `X-Edition: partner` | Adds `X-Conduit-Edition: partner` |
| `/read/:slug` | `read.example` and `X-Edition: partner` | Shows the article at the alias |
| `/read/:slug` | All other requests | Shows Home at the alias |

The tests in `test/` run the pages in a browser: each page is server-rendered by the real app, hydrated by `startRouter`, and calls the same app through `fetch`.

## Settings and avatar uploads

| Submission | Result |
| --- | --- |
| Settings with JavaScript | `multipartPost(IdentityApi, 'settings', event.formData)` saves profile fields and an optional `image` together, then updates the Account record. |
| Settings without JavaScript | The same method redirects to `/` on success or `/settings?attempt=...` for private feedback. Select the file again after a refusal. |
| `POST /uploads` | Requires one `image` and no text fields. Returns a URL without changing the profile. A body over the limit returns 413. Other upload refusals return 422. |

A selected file takes precedence over `imageUrl`. The reader checks PNG, JPEG, GIF or WebP signatures. The file limit is 1 MiB. The whole body limit is 1 MiB plus 64 KiB for the file, text and multipart framing combined. The three paths share a limit of 10 upload attempts per member per hour. A rejected file can consume an attempt. A Settings edit without a file does not.

## Registration without JavaScript

[Registration](app/_auth.tsx) uses the Form fallback for `IdentityApi.register`. Success goes to `/`. On failure the server redirects to `/register?attempt=...` with a separate proof cookie. The return Page reads field reasons once, without putting submitted values in the URL. Feedback expires after two minutes and requires the same server instance. Login still uses the `?error=` fallback. After hydration, the form's `action` handles submission.

## Two server surfaces

Both call the same services, in each module's `services/` folder (`modules/articles/services/articles.ts`); `server/` holds only the RPC Files. The infra is Layer Files beside those services (`modules/shared/services/db.layer.ts`, SQLite at `CONDUIT_DB`; `identity/services/auth-secret.layer.ts`; `shared/services/queries.layer.ts`), found and composed by the Vite plugin, so `server.ts` is `start({ router: pages, services })` with no `layer`. The browser's `AppLive` and `QueriesLive` stay hand-written in `layers.ts`.

- **Server Services** (`POST /_sleek/fn/<Tag>.<method>`) serve the UI. `IdentityApi`, `ArticlesApi`, `DraftsApi` and `CommentsApi` are RPC Files (`server/identity-api.rpc.ts`, `articles-api.rpc.ts`, `drafts-api.rpc.ts`, `comments-api.rpc.ts`): each exported function is a method, and the build generates the Tag, the client and the implementation Layer, with no contract file and no `implement`. Pages and loaders import the Tag from `virtual:sleek/rpc` and call `yield* <Tag>`, a generated client in the browser and the implementation in process on the server. Each file's `wrap` is `asViewer` from `server/session.ts` (with `SESSION`, `secure` and `signIn`), which authenticates with the `HttpOnly` session cookie, read per call; in `identity-api.rpc.ts` it also covers register, login and logout. They never return the token.
- **The REST facade** (`/api/...`) follows the RealWorld API. Each route is a Controller under `app/api`, one `route.ts` per path (`app/api/articles/[slug]/route.ts` is `/api/articles/:slug`), served by `start` with no route table. The article Controllers (articles, feed, comments, favorite, tags) are class Controllers that declare the `Articles` Service; the user and profile ones are named-export Controller Methods. The directory's `_defaults.ts` `wrap` authenticates with `Authorization: Token <jwt>` only and maps every failure to the table below. Without the header the viewer is anonymous. A bad token, or any other scheme, is 401 on every path, unknown ones and the optional-auth routes included.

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

The entities that several pages show are Record Types (`@sleekstack/model`), so every view of one entity reads one value from the Identity Map. A favorite in a list shows on the article page, and a follow on the byline shows on the profile header.

| Record Type | Id                     | Defined in                              | Adapter `find`                                                          |
| ----------- | ---------------------- | --------------------------------------- | ----------------------------------------------------------------------- |
| Article     | the slug               | `modules/articles/domain/record.ts` | `ArticlesApi.get`                                                       |
| Profile     | the username           | `modules/identity/domain/record.ts` | `IdentityApi.profile`                                                   |
| Account     | the username           | `modules/identity/domain/record.ts` | `IdentityApi.current`, and `NotFound` for any other username            |
| Comment     | the number as a string | `modules/comments/domain/record.ts` | none: every adapter call is a defect, and comments are filled by `push` |

The Record Types and their Record Adapter Tags are domain. The adapters are Layers in each module's `infrastructure/index.ts`, written by hand over the Server Service Tags from `virtual:sleek/rpc`, so they run in process on the server and through the generated client in the browser. Only `AppLive` in `layers.ts` composes them, and `test/architecture.test.ts` checks that placement. Every adapter's `save` is a defect. Article and Comment embed their author rather than a `ref`, because the wire carries it whole. The Account wire is built field by field (`accountWire`), so a token never reaches the map.

### One Store for the app

By default `startRouter` mounts every page in a new Store, so the Identity Map would last one page (`test/records.test.ts` pins this). `main.tsx` passes one app Store (the `store` option), so records outlive a navigation. An atom that no page reads is still dropped, so the home page number starts at zero after a navigation.

Record atoms are not serialized. A server-rendered page's loader data reaches the hydrated page through the router, and the page pushes it into the browser's map on its first render, with no call. The router still reloads a route's loaders on every navigation: the records spare `find` calls and keep views in step, not loader calls.

### How records are filled

The helpers are in each module's `application/record.ts`.

- A page's loader result is pushed the first time the Store sees it, and it replaces what the map holds, so a revisit shows the reloaded value. The exception is an article favorited or saved, or a profile followed or unfollowed, after the load started: a prefetched load can be older than the write, so the write's answer stays. The router does not say when a load started, so the loaders that fill records (`article`, `profile`, each list's first page) are wrapped in `stampLoad`, which stamps the result with the tick the load started at.
- `useArticleList` pushes every article of a fetched list page, except one whose write was acknowledged after the fetch started.
- Writes push their answer: favorite, follow, create, update, a posted comment, login, register and settings. A refused write pushes nothing.
- A rename evicts the old id: a new title gives the article a new slug, and a new username gives the Account a new id. A deleted comment is evicted.
- The editor's and the settings page's Drafts are seeded from the Article and Account records.

Records hold what one viewer sees (`favorited`, `following`). The root `layout.tsx` compares the viewer of the page being shown with the viewer of the Store's last page. When they differ (sign-in, sign-out, register, a new username), it evicts every Article, Comment and Profile record and every Account but the new viewer's, before the page renders. It runs after the navigation, because a page still on screen would refill from the old viewer's loader data. The first page in a Store, a viewer the browser could not load, and a failed login (which does not navigate) evict nothing.

### What is not a record

- Login and register are `useAction` forms that call `IdentityApi` and push the Account. They are not Record operations.
- Article lists (the feeds, the tag tab, a profile's articles and favorites) keep their loaders and `useArticleList`. Records have no `list`.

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
