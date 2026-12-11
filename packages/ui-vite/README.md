# @sleekstack/ui-vite

The SleekStack Vite plugins: file routes for `@sleekstack/router`, and the server modules for `@sleekstack/start` (RPC Files, Layer Files and Controllers). A guide is at [`/docs/vite`](../../apps/docs/content/docs/vite.mdx); `apps/realworld/vite.config.ts` is the example.

```ts
import { serverServices, sleekstack } from '@sleekstack/ui-vite'
import { defineConfig } from 'vite'

export default defineConfig({ plugins: [sleekstack()] })
```

`@sleekstack/ui-vite/og` exports `renderOgPng(card, fonts)` and `loadFonts`, the Open Graph card renderer (satori and resvg), for a server Controller too.

`fonts(families)` (`sleekstack:fonts`) self-hosts fonts from the public directory: an `@font-face` per file, a fallback face per family scaled to its metrics (`fontMetrics` reads WOFF2, TTF and OTF), and `preload` links, in `/_sleek/fonts.css`.

`sleekstack(options?)` returns both plugins: `routes` (`sleekstack:routes`) and `serverServices()` (`sleekstack:server-services`). Files that use ui JSX name `/** @jsxImportSource @sleekstack/ui */` on line 1. `serverServices()` also loads the mode's `.env` files into `process.env` for the server code, never over a variable already set, and gives the browser only `PUBLIC_` variables (`envPrefix`): an app file in the browser build reading another fails the build with its file and line. In dev it shows errors in Vite's overlay with file and line: a failed server render (through `start`), an error the page reports (`reportError`, uncaught, rejected), and the first `sleekstack check` error after each edit.

## Options

| Option              | Default               | What it does                                                                                                   |
| ------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------- |
| `appDir`            | `app`                 | The app directory, as in Next.js: pages, layouts and Controllers (`route.ts`), relative to the Vite root.      |
| `serverDir`         | `server`              | The server directory: the RPC Files (`*.rpc.ts`) and nothing else; any other file fails the build.             |
| `modulesDir`        | `modules`             | The modules directory: a module's `services/` folder (`modules/<name>/services/`) is server-only.             |
| `serverDeclaration` | `server.gen.d.ts`     | The declaration of the server modules below.                                                                   |

## The app directory

`virtual:sleekstack/routes` exports `table`, `pages` and `notFound` from the app directory, laid out as in Next.js: a folder with a `page.tsx` is a route, `layout.tsx` wraps the pages below it, `loading.tsx` is their fallback while they suspend and streams them (their own loaders are `deferred`), `error.tsx` renders in their place when they fail (with `{ error, retry }`), and a root `not-found.tsx` and `global-error.tsx` are the 404 page and the last-resort error page. A layout's or page's `metadata` export becomes its head tags. Folders are names, `[param]`, `[...splat]` or `[[...splat]]` (last only), `(group)`, or a `@slot` beside a layout (its `default` file and intercepting pages under `(.)`, `(..)` or `(...)`, exported as `intercepts`); a `_` file or folder is private, and any other file is colocated. Any other folder form, two `page` files in a folder, a nested `not-found` or `global-error` and a page and a Controller at one path fail the build, naming the files. A route's name is its folder (`/users/[id]`). `routes.gen.d.ts` is written into the app directory so the routes are typed.

## Server modules

| Module                          | What it is                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------ |
| `virtual:sleek/rpc`             | The service Tag of each RPC File, safe in the browser                          |
| `virtual:sleek/server`          | In the browser, the Layer of RPC clients; on the server, the RPC Files' Layer  |
| `virtual:sleek/server-registry` | The RPC Files for `start`, with the Layer Files composed under them            |
| `virtual:sleek/server-app`      | The Controllers (`route.ts` in the app directory, each wrapped by the `_defaults.ts` files above it), and `isControllerPath` for a dev server |

A server-only file (`*.rpc.ts`, `*.layer.ts`, a `route.ts` or `_defaults.ts` in the app directory, or a file in a module's `services/` folder) loaded in the browser build fails the build, as `sleekstack check` reports it (`ServerFileInClientGraph`). A Controller at a page route's path fails too.

## Content sites: `sleekContent`

`sleekContent(options)` is a second, separate plugin for documentation-style sites built from a tree of `.md` / `.mdx` pages. MDX pages compile straight to JavaScript against `@sleekstack/ui/jsx-runtime`, so they need no pragma.

Exports: `@sleekstack/ui-vite` (`sleekContent`, `compileMdx`, `createStyleSheet`, `assertLinks`, `findBrokenLinks`, `headingIds`, `headings`, `rebaseLink`, `scanPages`, `contentRouteTable`, `buildSearchIndex`, `searchEntries`, and the search client), `@sleekstack/ui-vite/search-client` and `@sleekstack/ui-vite/og-meta` (both browser-safe), and `@sleekstack/ui-vite/links` and `@sleekstack/ui-vite/content-routes` (Node-only, for scripts that check content links without loading the plugin).

Options: `content` (directory, resolved against the cwd), `base?`, `contentBase?` (the prefix the content's own links are written with, default `/docs`; rewritten to `base`, so the same content builds under any prefix), `app`, `prerender?: { server, client }`, `search?` (`false` turns the index off), `og?: { site, fonts }`. The frontmatter parser reads simple `key: value` lines only. `ui` and `effect` are peer dependencies; the virtual-module types (`virtual:sleek-content`) are not shipped. Void elements and `<Head>` come from `@sleekstack/ui`.

`compileMdx` turns an MDX page into a module that exports its component and `frontmatter`, using the ui JSX runtime.

- `<include>path</include>` expands to a code block read from the file (path relative to the page).
- Code fences are highlighted at build time with shiki (light and dark). Highlighter inline styles become classes; `createStyleSheet().css()` is the one stylesheet for all pages.
- Headings get ids; tables, links and lists are GitHub-flavored markdown.
- Errors read `file:line: reason`, including an unknown fence language and a missing include file.

### Routes, links and the dev entry

`sleekContent({ content, base?, app })` is the Vite plugin. `virtual:sleek-content` exports `routes` (a `@sleekstack/router` table from the content tree and its `meta.json` order, with `base` prefixed) and `pages` (route name to the compiled page loader); `virtual:sleek-content.css` is the highlighting stylesheet. In dev, a page route and `/_sleek/*` go to the `start` fetch handler exported as `app` by the `app` module; a page added, renamed or removed updates the table without a restart, and a content error shows in the overlay until the next good save. The build fails on a broken internal link or anchor (`assertLinks`, `findBrokenLinks`).

### Static build and search

`sleekContent({ ..., prerender: { server, client }, search? })` makes `vite build` write the whole site:

- `client` is the browser entry (the build input). It hydrates `#app` with `hydrateMount`; it must not import `virtual:sleek-content.css`, the plugin writes `assets/sleek-content.css` itself and links it.
- `server` is a module exporting `render(path)`, returning `{ app, layer }` for a route (see `RenderEntry`). The build calls it for every page, renders with `renderToString`, waits for `onHead`, and writes `<route>/index.html` (`/` is `index.html`) with the head tags, the stylesheet and the client script. A page that fails to compile or render fails the build as `prerender /route: reason`. When `base` moves the index page off `/`, a root `index.html` redirects to it.
- Output is plain files and needs no server logic; it never imports `@sleekstack/start`.
- `search-index.json` is written at the end unless `search: false`; the build logs its size. The stylesheet is written last, after every page compiled.

#### Search client

`@sleekstack/ui-vite/search-client` (source `src/search-client.ts`) has no Node imports and is safe in the browser:

```ts
type SearchEntry = { title: string; heading: string; anchor: string; text: string }
type SearchIndex = { version: 1; entries: SearchEntry[] }
type SearchResult = { title: string; heading: string; anchor: string; snippet: string; score: number }

search(index: SearchIndex | null | undefined, query: string, limit = 20): SearchResult[]
loadSearchIndex(url: string, fetcher = fetch): Promise<SearchIndex>
class SearchIndexMissing extends Error
```

`search` ranks by score (title hit 10, heading 5, text 1, per term; every term must hit). `anchor` is the section URL, `/guide/a#configuration`. An empty query returns `[]`; a missing or malformed index throws `SearchIndexMissing`, as does `loadSearchIndex` on a failed request or bad body.

### Open Graph images

`sleekContent({ ..., og: { site, fonts: [{ name, file, weight? }] } })` writes one 1200 by 630 PNG per page at `og/<name>.png` (`og/index.png` for the root) from the page's frontmatter `title` and `description`, rendered with satori and `@resvg/resvg-js`. Font files (TTF, OTF, WOFF; paths relative to the project root) are read at build; a missing file or an empty `site` fails the build. `og` absent or `false` writes no image.

The tags come from the page's own `<Head>`: `@sleekstack/ui-vite/og-meta` (no Node imports, safe in the browser entry) exports `ogMeta({ site, path, name, title, description?, base?, image? })`, the `og:*` and `twitter:card` props with an absolute `og:image`:

```tsx
<Head>
  {ogMeta({ site, path, name, title }).map((t) => (
    <meta {...t} />
  ))}
</Head>
```

`image: false` (images off) drops every `og:image*` tag and sets `twitter:card` to `summary`. `ogMeta` throws on an empty `site`.
