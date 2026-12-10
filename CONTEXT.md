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

**Route File**:
A file under `src/routes`; its path is the route (`article/[slug].tsx` is `/article/:slug`). A name starting with `_` is a shared file, not a route; `_layout` and `_notFound` are special.
_Avoid_: Page component, view

**Loader**:
`loader(key, schema, effect)`: a named Effect a Route File declares in `loaders`. The server runs it and sends its encoded result with the page; the browser runs it on navigation. Read with `useLoader`.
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
A folder under `src/modules` (`identity`, `articles`, `comments`) with `domain`, `application`, `infrastructure` and `presentation` layers, reached only through its `index`.
_Avoid_: Feature, package

**Record Type**:
`defineRecord(type, { fields, adapter })`: one record per id in the Identity Map, read as `atom(id)`, filled by `push` or `find`, emptied by `evict`.
_Avoid_: Entity store, cache

**Identity Map**:
The records of every Record Type in one AtomStore: every view of one entity reads one value.
_Avoid_: Normalized cache

**Record Adapter**:
The service Tag a Record Type reads through (`find(id)`); `src/layers.ts` provides it.
_Avoid_: Repository, fetcher

**Draft**:
`useDraft(spec, source)`: a form's values, one atom per field, validated and converted by `toDto()`.
_Avoid_: Form state, form model

## Server

**RPC File**:
`server/*.rpc.ts`: each exported function is a method the browser calls; the service is named after the file (`comments-api.rpc.ts` is `CommentsApi`). `wrap` runs around every method. The browser imports the Tag from `virtual:sleek/rpc`.
_Avoid_: Server function, server action, endpoint

**Layer File**:
`server/*.layer.ts`: a Layer as its default export. The Layer Files are composed into the server's Layer by what they require.
_Avoid_: Provider file, module

**Controller**:
`server/routes/**/*.controller.ts`: HTTP handlers at the file's path, as exported `GET`/`POST`/... functions or a class extending `Controller(...)`.
_Avoid_: Route handler, API route

**Defaults**:
A `_defaults.ts` under `server/routes`: its `wrap(next, request)` runs around every Controller below it.
_Avoid_: Middleware

## Tooling

**Analyzer**:
`@sleekstack/analyze`, run as `sleekstack check`. Reads the app through the TypeScript checker without running it and reports each problem with a code from `ERROR_CODES`.
_Avoid_: Linter
