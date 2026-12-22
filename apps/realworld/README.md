# realworld

A [RealWorld](https://github.com/realworld-apps/realworld) ("Conduit") app built on SleekStack, with SQLite (`node:sqlite`) by default or Postgres.

```sh
pnpm --filter realworld dev     # http://localhost:5173
pnpm --filter realworld test
pnpm --filter realworld check   # sleekstack check: no diagnostics
```

Settings are read with Effect `Config` in `modules/shared/services/config.ts`; dev loads them from `.env` (copy `.env.example`). The database is `./data/conduit.db` by default; set `CONDUIT_DB` to use another file (`:memory:` in tests). Tokens are signed with `CONDUIT_SECRET`, which a production boot requires.

## Queries and Migration review

Set `CONDUIT_DB` to a `postgres://` URL for Postgres. Each table is a [Model](modules/shared/models.ts) of `@sleekstack/model`, and services, Controllers and Jobs query them through these server-only Repositories:

| Repository                                                             | Examples                                                                                             |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| [`ArticleRepository`](modules/articles/services/article-repository.ts) | Article pages and totals, tag links, view counts and weekly digest articles                          |
| [`DraftRepository`](modules/articles/services/draft-repository.ts)     | Saved drafts, their article's tags and slug renames                                                  |
| [`CoverRepository`](modules/articles/services/cover-repository.ts)     | Retired cover keys, and published and private cover checks                                           |
| [`CommentRepository`](modules/comments/services/comment-repository.ts) | Comment lists and writes, and comment notification lookups                                           |
| [`UserRepository`](modules/identity/services/user-repository.ts)       | Settings, session revocation, password reset and email confirmation, and follow notification lookups |
| [`FollowRepository`](modules/identity/services/follow-repository.ts)   | Follows and unfollows, and digest readers                                                            |

Each is a `Repository` class from `@sleekstack/model/server`, a Service provided by its `*-repository.layer.ts`: the default `get`, `create`, `update` and `delete` act on its Model's table, and its own methods' Kysely queries use `this.selectFrom()` and the other builders of that table, or join the rest by camelCase field names. Each runs its SQL with bound parameters through `Db`, in the current transaction. Only Migrations and the `/healthz` database check use `Db` as a SQL template tag.

Services keep authorization, business rules and transactions that span Repositories. On publish, the `Articles` service puts the article write, tag links and any saved draft changes in one transaction. The Repositories keep the query details private, such as the atomic view increment and the conditional account recovery updates. One query loads a page of articles with authors, tags, favorite counts and viewer flags. A second query counts all matches with the same filters, without pagination.

Each module's `domain/record.ts` takes its Record Types' fields from a Serializer of a Model (`ArticleSerializer`, `CommentSerializer`, `AccountSerializer`, `ProfileSerializer`), and the services turn rows into values with it. REST routes for collections and individual records use Collection Controllers and Detail Controllers. The comments routes extend `Comments.collection()` and `Comments.detail()`. The RPC File uses `Comments.actions()` from the same [`Comments` Action Set](modules/comments/services/comments.ts). The Action Set reads `CommentRepository` through `this.repository` and resolves `Articles` with `yield*` when needed. Both paths use `serializer: toComment` to turn joined rows into public comments. `SignedIn` checks writes before validation or lookup. For deletes, `record` finds the comment on the specified article, then `CommentOwner` checks ownership before `destroy` runs. All other Controllers use `Controller(...)` directly and declare their HTTP methods as generators.

A column change starts in the Models: `pnpm exec sleekstack make:migration <name>` writes the Migration with the DDL for both Dialects and updates the [snapshot](modules/shared/services/migrations/models.json). [`test/models.test.ts`](test/models.test.ts) fails while the Models, the snapshot and the migrated database disagree. See [Change a Model](../docs/content/docs/database.mdx#change-a-model).

## Deployment

Run `pnpm --filter realworld build` from the repository root. From `apps/realworld`, use the default command or run both separate roles. Production reads the process environment, not `.env`.

| Role                     | Command                              | Readiness                               |
| ------------------------ | ------------------------------------ | --------------------------------------- |
| Web and Worker (default) | `pnpm start`                         | `/healthz`                              |
| Web only                 | `SLEEK_JOBS_WORKER=false pnpm start` | `/healthz`                              |
| Worker only              | `pnpm worker`                        | `Worker ready` in the log, no HTTP port |

For live bell updates across processes, set `CONDUIT_REALTIME_POSTGRES_URL` to the same Postgres database on web and Worker. Use a trusted connection that preserves sessions. Messages can be lost. On reconnect, the bell reads the saved inbox rather than replaying messages. Without this setting, Channels stay in memory even if `CONDUIT_DB` uses Postgres. See [Realtime](../docs/content/docs/realtime.mdx).

By default, Mail links, article Metadata and browser navigation use one origin. Set the same values on web and Worker.

| Origin           | Startup settings                                                                                                     |
| ---------------- | -------------------------------------------------------------------------------------------------------------------- |
| Build default    | Leave `SLEEK_RUNTIME_PUBLIC` unset or empty. Setting `PUBLIC_CONDUIT_URL` alone no longer changes Mail links.        |
| Runtime override | Set `SLEEK_RUNTIME_PUBLIC=PUBLIC_CONDUIT_URL` and `PUBLIC_CONDUIT_URL=https://east.example`. Restart both processes. |

For a single origin behind a reverse proxy, set `SLEEK_PUBLIC_ORIGIN` to the same origin. For direct HTTP, clear any old Docker pin. A conflicting pin stops startup.

Use the same release, `CONDUIT_SECRET`, Mail settings and persistent `CONDUIT_DB` for both roles. Share one SQLite file on the same host or use Postgres, never `:memory:`. On a new database, wait for web readiness before starting the Worker. See [Deploy](../docs/content/docs/deploy.mdx) for Docker settings.

### Locale domains

Leave `PUBLIC_CONDUIT_DE_URL` unconfigured to keep `/de`. To select both origins at startup, use these settings on web and Worker:

| Setting                 | Example                                    |
| ----------------------- | ------------------------------------------ |
| `SLEEK_RUNTIME_PUBLIC`  | `PUBLIC_CONDUIT_URL,PUBLIC_CONDUIT_DE_URL` |
| `PUBLIC_CONDUIT_URL`    | `https://en.conduit.test`                  |
| `PUBLIC_CONDUIT_DE_URL` | `https://de.conduit.test`                  |
| `SLEEK_PUBLIC_ORIGIN`   | Unset, including any Docker default        |

Use distinct HTTPS hostnames. The proxy must preserve the public `Host` and port. Unknown authorities return 400. Each host selects its language, including on Home, regardless of cookies and `Accept-Language`. Local links and login redirects stay on that host. Article canonical and Open Graph URLs use its configured origin.

The footer links to the other host with the same unprefixed Page path and query. It does not transfer the Session. Sign in separately on each host. A GET or HEAD for `/de/article/test?ref=mail` on either host returns a 308 to `https://de.conduit.test/article/test?ref=mail` with the example settings.

Each host caches its own HTML, Metadata and Loader data. The cache key includes the mapped origin, language, pathname and query in its original order. Anonymous refresh uses that same address. Neither host falls back to a path-only copy. Signed-in requests bypass the page cache.

## Linked avatars and site assets

Leave `CONDUIT_AVATAR_ORIGINS` empty for direct browser requests. To resize Linked avatars on the server, set a comma-separated list of exact HTTPS origins. `/avatars/:username?w=...` looks up the profile URL and returns WebP without storing it. A denied or failed request does not retry the original URL in the browser. Uploads still use `/uploads/`.

| Setting                     | Default                                   |
| --------------------------- | ----------------------------------------- |
| `CONDUIT_AVATAR_MAX_BYTES`  | 2,097,152 bytes                           |
| `CONDUIT_AVATAR_MAX_PIXELS` | 4,000,000 pixels                          |
| `CONDUIT_AVATAR_TIMEOUT_MS` | 3,000 ms including redirects and decoding |

[Vite](vite.config.ts) renders 152 and 180 pixel Touch icons from `/icon.svg`. Conduit bundles basic and German [Conduit Sans subsets](public/fonts/LICENSE.md) at weights 400 and 700. The browser preloads the regular basic file and loads the German files when needed. See the [regeneration instructions](../../specs/015-font-subsets-icons/quickstart.md) to reproduce them from the original fonts.

## Pages

The pages live in `app/`, the app directory (`@sleekstack/ui-vite`'s routes plugin, in `vite.config.ts`): a `page.tsx` per route folder, `layout.tsx` files and a root `not-found.tsx`. `app.tsx` passes `virtual:sleekstack/routes` to `router()`. `/` is the Global Feed, `/feed` Your Feed and `/tag/:tag` the tag tab: loaders see only the pathname, so tabs are routes and the page number is a client atom. The other pages are `/login`, `/register`, `/settings`, `/editor` and `/editor/:slug` (signed in only; another user's edit page sends them to the article), `/article/:slug`, `/profile/:username` and `/profile/:username/favorites`.

The root `layout.tsx` renders the header and footer and declares the `viewer` loader for every page. The `(guarded)` group's layout adds `signedIn`, which sends a signed-out visitor to `/login`. `not-found.tsx` is the page for an unknown path. Files whose names start with `_` are private: they hold what several pages share. `modules/shared` holds the shared loaders and the form parts. `app/routes.gen.d.ts` is generated and committed, because `tsc` and `sleekstack check` run without Vite. `vite` and `vite build` rewrite it when a route file is added or removed.

| Address or action                                 | What Conduit shows                                                                                                                                                                                            |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/` and `/tag/:tag`                               | The [Home layout](app/%28home%29/layout.tsx) renders the `@sidebar` Slot. Home uses `default.tsx`. The tag Page matches `@sidebar/tag/[tag]/page.tsx` and passes the tag to `Sidebar`.                        |
| `/article/:slug`                                  | The full article and its Metadata arrive without the swap script. Opening an article from Your Feed instead fills `@modal` over the feed. Reloading opens the full Page.                                      |
| `/article/:slug/stream`                           | The Loading page arrives first. The swap script applies the article and its Metadata later. The canonical URL still points to the full article. A late not-found result cannot change the shell's 200 status. |
| `/de/article/:slug`, `/de/editor`, `/de/settings` | German controls and messages. Article text, comments and profile data stay as written.                                                                                                                        |
| Footer language button in Locale segment mode     | `POST /language` saves `en` or `de` in the `conduit_lang` cookie for one year and redirects to the equivalent local Page with its query. It works without JavaScript.                                         |

In Locale segment mode, on direct `GET /`, [Middleware](middleware.ts) checks the saved Language choice, then `Accept-Language`, then defaults to English. German gets a 302 to `/de` with the query intact. Direct means `Sec-Fetch-Site: none`, or neither that header nor `Referer`. Explicit `/de` addresses and English deep links override the choice without changing it. The choice is separate from the Session and does not personalize Shared pages.

### Shared Home and tag pages

On a signed-out cache miss, the server sends the Loading page before the feed finishes. A later visit can replay the completed response with its Metadata and Loader data. An empty feed is valid. An interrupted or failed feed cannot replace a good copy.

Home and tag copies stay fresh for 60 seconds after completion. For another 30 seconds, visitors can receive the previous copy while one refresh runs. Publication invalidates the affected paths across language and query variants. A Session gets a separate `private, no-store` response.

[Home](app/%28home%29/page.tsx) and [popular tags](app/%28home%29/tag/%5Btag%5D/page.tsx) export `staticParams`. To prepare them, run these commands from the repository root with the web server's database and Public variable settings:

| Mode                      | Command                                                                     | Stored paths for Home and an example popular tag |
| ------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------ |
| Locale segments (default) | `pnpm --filter realworld exec sleekstack prerender`                         | `/`, `/de`, `/tag/travel`, `/de/tag/travel`      |
| English domain            | `pnpm --filter realworld exec sleekstack prerender https://en.conduit.test` | `/` and `/tag/travel` on the English host        |
| German domain             | `pnpm --filter realworld exec sleekstack prerender https://de.conduit.test` | `/` and `/tag/travel` on the German host         |

Use your configured origins in place of the examples. The command stores completed public responses in the database, not static files. In domain mode, omitting the origin selects nothing. The CLI reports a failed target separately and exits with status 1. A successful target remains available.

### Export a Snapshot

Run `pnpm --filter realworld build` first. Use the same production database, uploads and Public variables for export. Replace the example origin with your configured origin. Include `travel` only if it is a popular tag.

| Mode            | Command from the repository root                                                                                         |
| --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Locale segments | `pnpm --filter realworld export --origin https://conduit.example --out dist/snapshot-a / /de /tag/travel /de/tag/travel` |
| German domain   | `pnpm --filter realworld export --origin https://de.conduit.test --out dist/snapshot-de / /tag/travel`                   |

Choose a new directory for each release and each origin. Check the [JSON report](../../packages/cli/README.md#export-a-snapshot) before serving that directory as the site root. Only `complete` paths have files. All readers see the signed-out feed. Unselected articles, account access, favorites and publishing still need live Conduit. See [Export public pages](../docs/content/docs/export.mdx).

### Saved draft preview

Select **Preview last save (new tab)** in the editor. `/preview` shows your new article. `/preview/:slug` shows your edits to an article you own. The editor stays open. The preview shows the last saved title, rendered Markdown and tags, not the cover or pending edits. If no save exists, wait for autosave and reload the preview.

Each request checks the current Session. Signed-out visitors go to `/login`. Another author's slug returns 404. Copying the address does not share the draft. The preview does not change the Saved draft, publish it or count a view. Snapshots exclude it.

### Article covers

The editor saves a cover choice with the author's private text. Choose a PNG, JPEG, GIF or WebP up to 1 MiB. The multipart body limit is 1 MiB plus 64 KiB. Selecting a file uses JavaScript and `DraftsApi.replaceCover`. A text autosave preserves the selection. **Remove cover** takes effect on publication. **Keep published cover** cancels a pending change.

| Address             | Access                                                                                                                                                    |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/draft-covers/:id` | Only the author of the current Saved draft. Other requests get 404. Responses are `private, no-store`.                                                    |
| `/covers/:id`       | Only a currently published image. Replacement, removal or article deletion retires the old URL. The Controller checks the reference again after resizing. |

Publish uses the last acknowledged draft revision. Reload after `DraftConflict`. An update without the editor reference, including a REST edit, keeps the published cover and does not publish private changes. Cleanup can retry later if deleting retired files fails.

The full article uses `coverUrl` and `coverDimensions` only when both are available. Publication checks oriented dimensions and tests AVIF and WebP conversion. The browser chooses from 400 and 800 pixel widths, capped at the source width. Storage retains the converted copies, but the Controller sends `no-store` so a retired URL cannot serve an old copy from the browser cache.

For an existing database, let the normal migrations run. `0006_article_covers` preserves text-only articles and drafts. It keeps unmatched drafts separate from reused slugs. `0007_cover_dimensions` adds nullable dimensions. Conduit measures older covers on read if needed and omits the image if measurement fails.

### Article views

The full article and Your Feed's Intercepting route show the count from `ArticlesApi.readArticle({ slug })` before the current increment. The old `view` flag is gone. Preparation and editing use `ArticlesApi.get({ slug })` without counting.

[ArticleViews](app/_article-views.tsx) registers `ArticlesApi.recordView({ id })` with `onPageShown`. Hydration and updates do not repeat it. Direct streamed requests skip this hook. The public RPC schedules After-work by database id. Independent calls and replays can each count, even without a Page opening. A failed or lost write has no automatic retry. The total counts committed increments, not verified reads or unique people.

An article body is markdown, rendered by `modules/articles/presentation/markdown.ts`: headings, paragraphs, fenced code, flat lists, inline code, strong, emphasis and links. It builds ui nodes, and ui has no raw-HTML node, so HTML in a body shows as text. A link that is not relative, `http:`, `https:` or `mailto:` keeps its label as text and loses the link.

On `/settings`, [My articles](app/%28guarded%29/settings/_my-articles.tsx) uses `useTable` from `@sleekstack/table`. Each row has only `th` or `td` elements as direct children.

| Column                  | Header and cell content                                                                                    |
| ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| Title                   | `TitleHeader` renders the sort button inside `th`. `TitleLink` opens the article by slug from inside `td`. |
| Published and Favorites | `sortButton` renders the buttons. The native cells hold the formatted date and count.                      |

Selection follows the article slug when rows move. **Select all** affects only visible rows. **Delete selected** acts on all selected articles, including hidden ones. If the server refuses a delete, the article stays selected and the page shows the error.

`server.ts` matches these rules before `middleware.ts` checks the routed path for guarded pages:

| Requested path    | Condition                                                        | Result                                          |
| ----------------- | ---------------------------------------------------------------- | ----------------------------------------------- |
| `/articles/:slug` | `legacy.example` in segment mode, the German host in domain mode | 308 to `/article/:slug` with the original query |
| `/article/:slug`  | `X-Edition: partner`                                             | Adds `X-Conduit-Edition: partner`               |
| `/read/:slug`     | `read.example` and `X-Edition: partner`                          | Shows the article at the alias                  |
| `/read/:slug`     | All other requests                                               | Shows Home at the alias                         |

The tests in `test/` run the pages in a browser: each page is server-rendered by the real app, hydrated by `startRouter`, and calls the same app through `fetch`.

## Settings and avatar uploads

| Submission                  | Result                                                                                                                                                    |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Settings with JavaScript    | `multipartPost(IdentityApi, 'settings', event.formData)` saves profile fields and an optional `image` together, then updates the Account record.          |
| Settings without JavaScript | The same method redirects to `/` on success or `/settings?attempt=...` for private feedback. Select the file again after a refusal.                       |
| `POST /uploads`             | Requires one `image` and no text fields. Returns a URL without changing the profile. A body over the limit returns 413. Other upload refusals return 422. |

A selected file takes precedence over `imageUrl`. The reader checks PNG, JPEG, GIF or WebP signatures. The file limit is 1 MiB. The whole body limit is 1 MiB plus 64 KiB for the file, text and multipart framing combined. The three paths share a limit of 10 upload attempts per member per hour. A rejected file can consume an attempt. A Settings edit without a file does not.

## Registration without JavaScript

[Registration](app/_auth.tsx) uses the Form fallback for `IdentityApi.register`. Success goes to `/`. On failure the server redirects to `/register?attempt=...` with a separate proof cookie. The return Page reads field reasons once, without putting submitted values in the URL. Feedback expires after two minutes and requires the same server instance. Login still uses the `?error=` fallback. After hydration, the form's `action` handles submission.

## Two server surfaces

Both use the same services and Action Sets in each module's `services/` folder (`modules/articles/services/articles.ts`); `server/` holds only the RPC Files. The infra is Layer Files beside those services (`modules/shared/services/db.layer.ts`, SQLite or Postgres at `CONDUIT_DB`; `identity/services/auth-secret.layer.ts`; `shared/services/queries.layer.ts`), found and composed by the Vite plugin, so `server.ts` is `start({ router: pages, services })` with no `layer`. The browser's `AppLive` and `QueriesLive` stay hand-written in `layers.ts`.

- **Server Services** (`POST /_sleek/fn/<Tag>.<method>`) serve the UI. `IdentityApi`, `ArticlesApi`, `DraftsApi` and `CommentsApi` are RPC Files (`server/identity-api.rpc.ts`, `articles-api.rpc.ts`, `drafts-api.rpc.ts`, `comments-api.rpc.ts`): each exported function is a method, and the build generates the Tag, the client and the implementation Layer, with no contract file and no `implement`. Pages and loaders import the Tag from `virtual:sleek/rpc` and call `yield* <Tag>`, a generated client in the browser and the implementation in process on the server. The `wrap` of [`server/_defaults.ts`](server/_defaults.ts) runs around every method: `asViewer` from [`session.ts`](modules/identity/services/session.ts), which authenticates with the `HttpOnly` session cookie, read per call. They never return the token.
- **The REST facade** (`/api/...`) follows the RealWorld API. Each route is a Controller under `app/api`, one `route.ts` per path (`app/api/articles/[slug]/route.ts` is `/api/articles/:slug`), served by `start` with no route table. The article, feed, comment, tag, user and profile routes use Collection Controllers or Detail Controllers. The comments routes use the `Comments` Action Set. The other routes call the `Articles` and `Identity` services. Login, follow and favorite are class Controllers that declare their service. The directory's `_defaults.ts` `wrap` authenticates with `Authorization: Token <jwt>` only and maps every failure to the table below. Without the header the viewer is anonymous. A bad token, or any other scheme, is 401 on every path, unknown ones and the optional-auth routes included.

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

The Record Types [`Article`](modules/articles/domain/record.ts), [`CommentRecord`](modules/comments/domain/record.ts) and [`AccountRecord`](modules/identity/domain/record.ts) each define Schemas, a Draft spec and Records. They are separate from the Models, whose Repositories query `Db`. They share the Effect validation helpers in [`errors.ts`](errors.ts). The public `Profile` is a projection of `username`, `bio` and `image` from `Account`, plus `following` for the current viewer. `ProfileRecord` keys it by username and is read-only.

The editor uses `Article.draft` to copy writable fields and can save incomplete text. On publish, the editor and `Articles` service each check the supplied fields. The service checks ownership and uses the decoded values, never a caller's author, slug or counts.

Each Record Type shares one value per id in the Identity Map. A favorite in a list shows on the article page, and a follow on the byline shows on the profile header.

| Record Type     | Id                 | Defined in                          | Adapter `find`                                                 |
| --------------- | ------------------ | ----------------------------------- | -------------------------------------------------------------- |
| `Article`       | Slug               | `modules/articles/domain/record.ts` | `ArticlesApi.get`                                              |
| `ProfileRecord` | Username           | `modules/identity/domain/record.ts` | `IdentityApi.profile`                                          |
| `AccountRecord` | Username           | `modules/identity/domain/record.ts` | `IdentityApi.current`, or `NotFound` for a different username  |
| `CommentRecord` | Numeric comment id | `modules/comments/domain/record.ts` | None. The app pushes comments from lists and successful posts. |

`Article` exposes `find`, `where`, `all`, `create`, `update` and `delete` on the same Record Type as `schema`, `draft`, `atom`, `push` and `evict`. `ArticleSchema` is the read Schema alias for the RPC contract. `AccountRecord` and `ProfileRecord` add only `find`. `CommentRecord` has no adapter or adapter Layer.

The [Article](modules/articles/infrastructure/index.ts) and [identity](modules/identity/infrastructure/index.ts) adapter Layers use the Server Service Tags from `virtual:sleek/rpc`. The Tags run in process on the server and through the generated client in the browser. Only `AppLive` in `layers.ts` composes the adapter Layers, and `test/architecture.test.ts` checks that placement. Article and Comment embed their author because the wire carries it whole. `accountWire` copies only Account fields, so credentials do not reach the map.

### One Store for the app

By default `startRouter` mounts every page in a new Store, so the Identity Map would last one page (`test/records.test.ts` pins this). `main.tsx` passes one app Store (the `store` option), so records outlive a navigation. An atom that no page reads is still dropped, so the home page number starts at zero after a navigation.

Record atoms are not serialized. A server-rendered page's loader data reaches the hydrated page through the router, and the page pushes it into the browser's map on its first render, with no call. The router still reloads a route's loaders on every navigation: the records spare `find` calls and keep views in step, not loader calls.

### How records are filled

The helpers are in each module's `application/record.ts`.

- A page's loader result is pushed the first time the Store sees it, and it replaces what the map holds, so a revisit shows the reloaded value. The exception is an article favorited or saved, or a profile followed or unfollowed, after the load started: a prefetched load can be older than the write, so the write's answer stays. The router does not say when a load started, so the loaders that fill records (`article`, `profile`, each list's first page) are wrapped in `stampLoad`, which stamps the result with the tick the load started at.
- `loadArticles` pushes each article from a fetched list page unless the app acknowledged a write to that slug after the fetch started. Both the infinite feed and `useArticleList` use this helper.
- Writes push their answer: favorite, follow, create, update, a posted comment, login, register and settings. A refused write pushes nothing.
- After a rename, `Article.acknowledge(article, { previous })` stamps both slugs at the same tick, evicts the old slug and pushes the accepted Article. The article page and **My articles** call `Article.delete`. `Article.retire(slug)` stamps and evicts each successful deletion. Failed deletions leave the Record and stamp unchanged. Older Loader and list results cannot restore the old Record. Later loads can reuse the slug.
- A username change evicts the old Account id. A deleted comment is evicted.
- The editor seeds its Draft from the Saved draft, then the Article Record if there is no Saved draft, or blank fields for a new article. Settings seeds its Draft from the Account Record.

Records hold what one viewer sees (`favorited`, `following`). The root `layout.tsx` compares the viewer of the page being shown with the viewer of the Store's last page. When they differ (sign-in, sign-out, register, a new username), it evicts every Article, Comment and Profile record and every Account but the new viewer's, before the page renders. It runs after the navigation, because a page still on screen would refill from the old viewer's loader data. The first page in a Store, a viewer the browser could not load, and a failed login (which does not navigate) evict nothing.

### Lists and specialized calls

- The infinite feed uses `Article.where` for browser loads. It receives the page and `articlesCount` from the adapter. `Article.all()` would request one default page, not every article. The route Loader still supplies the initial page when there is no date filter.
- The editor's revision-aware publish stays a direct `ArticlesApi.create` or `ArticlesApi.update` call. Login and register still call `IdentityApi` and push the accepted Account.
- Neither list results nor write results change Records automatically. The application helpers handle those changes. The Record Types and their adapters have no direct database access.

### In-flight finds and late loads

Concurrent `find` calls for the same id share one adapter request in the live Store. `push` and `evict` supersede that request, and a late success interrupts its callers without writing. Conduit still handles these cases:

- `push` carries no fetch time. `@sleekstack/record`'s clock gives each load (`stampLoad`) and each acknowledged write a tick, and each Record Type keeps its writes' ticks per Store.
- `evict` takes one id at a time. `evictAll` clears every Record of a type when the viewer changes.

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
