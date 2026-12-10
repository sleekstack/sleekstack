# SleekStack

Full-stack TypeScript on Effect. The terms below are the ones the code, the docs and `apps/realworld` use.

## Effect

**Tag**:
An Effect `Context.Tag` naming a service. SleekStack does not wrap it.
_Avoid_: Token, ServiceTag, key

**Layer**:
An Effect `Layer` that builds services. SleekStack does not wrap it.
_Avoid_: Provider, factory

## Pages

**App Directory**:
The `app` folder at the project root, laid out as a Next.js app directory: each folder is a URL segment (`[param]`, `[...splat]`, `(group)` adds none), and a `_` file or folder is private. Its special files are `page.tsx`, `layout.tsx`, `not-found.tsx` (root only), `route.ts` (a Controller) and `_defaults.ts`.
_Avoid_: Routes folder, pages folder

**Page**:
A `page.tsx` in the App Directory: its default export renders the route at its folder's path, inside the `layout.tsx` files above it. Its route name is its folder, `/article/[slug]`.
_Avoid_: Route file, view

**Loader**:
`loader(key, schema, effect)`: a named Effect a Page or layout declares in `loaders`. The server runs it and sends its encoded result with the page; the browser runs it on navigation. Read with `useLoader`.
_Avoid_: Data fetcher, getServerSideProps

**Component**:
A function or generator (`function*`) that yields Effects and returns JSX. Its services and errors are in its type.
_Avoid_: Effect component, widget

**Atom**:
A piece of state defined once; its value lives in an AtomStore.
_Avoid_: Signal, observable

**AtomStore**:
Where atom state lives. The browser app has one, given to `startRouter`, so state lasts across pages. `Store` is its service Tag.
_Avoid_: Registry

**Result**:
The state of an action or Effect atom: initial, success or failure, with a `waiting` flag.
_Avoid_: AsyncData, status

## Models

**Module**:
A folder under `modules` (`identity`, `articles`, `comments`) with `domain`, `application`, `infrastructure`, `presentation` and `services` (server code) layers, reached only through its `index`; server code may also import its `services`, which is server-only: the build fails when the browser reaches it. `modules/shared` holds what they share.
_Avoid_: Feature, package

**Record Type**:
`defineRecord(type, { fields, adapter })`: one record per id in the Identity Map, read as `atom(id)`, filled by `push` or `find`, emptied by `evict`.
_Avoid_: Entity store, cache

**Identity Map**:
The records of every Record Type in one AtomStore: every view of one entity reads one value.
_Avoid_: Normalized cache

**Record Adapter**:
The service Tag a Record Type reads through (`find(id)`); `layers.ts` provides it.
_Avoid_: Repository, fetcher

**Draft**:
`useDraft(spec, source)`: a form's values, one atom per field, validated and converted by `toDto()`.
_Avoid_: Form state, form model

## Server

**RPC File**:
`server/*.rpc.ts`, the only files in `server/`: each exported function is a method the browser calls; the service is named after the file (`comments-api.rpc.ts` is `CommentsApi`). `wrap` runs around every method. The browser imports the Tag from `virtual:sleek/rpc`.
_Avoid_: Server function, server action, endpoint

**Layer File**:
`*.layer.ts`, in a module's `services/`: a Layer as its default export. The Layer Files are composed into the server's Layer by what they require.
_Avoid_: Provider file, module

**Db**:
The SQL database service of `@sleekstack/db` (`@effect/sql`'s `SqlClient`). `sqlite(options)` provides it over `node:sqlite` and runs the app's Migrations.
_Avoid_: Repository, connection

**Migration**:
An Effect over `Db` under a `<id>_<name>` key (`0001_init`), run once per database, in id order.
_Avoid_: Schema file

**Session**:
The session cookie of `@sleekstack/auth`'s `session(name)`: it holds the signed-in user's token, `HttpOnly`.
_Avoid_: Auth cookie, login state

**Controller**:
A `route.ts` in the App Directory: HTTP handlers at its folder's path, as exported `GET`/`POST`/... functions or a class extending `Controller(...)`.
_Avoid_: Route handler, API route

**Defaults**:
A `_defaults.ts` in the App Directory: its `wrap(next, request)` runs around every Controller in its folder and below.
_Avoid_: Middleware

## Tooling

**Analyzer**:
`@sleekstack/analyze`, run as `sleekstack check`. Reads the app through the TypeScript checker without running it and reports each problem with a code from `ERROR_CODES`.
_Avoid_: Linter
