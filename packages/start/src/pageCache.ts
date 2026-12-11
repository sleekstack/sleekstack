import { Duration, Effect, Option } from 'effect'

/** Where `start` keeps shared pages: the `get` and `set` of a `CacheStore` from `@sleekstack/cache`. */
export interface PageStore {
  readonly get: (key: string) => Effect.Effect<Option.Option<string>>
  readonly set: (key: string, value: string, ttl: Duration.Duration, tags: ReadonlyArray<string>) => Effect.Effect<void>
}

/** `start`'s page cache: signed-out renders of the pages with `revalidate` or `staticParams`, shared between visitors. */
export interface PageCacheOptions {
  /** The store, from the app's layer: the `Cache` Tag of `@sleekstack/cache`. */
  readonly cache: Effect.Effect<PageStore, never, any>
  /**
   * The session cookies. A request carrying one is signed in: it never reads or writes the cache, and its page answer
   * is `Cache-Control: private, no-store`.
   */
  readonly sessions: ReadonlyArray<string>
}

interface Entry {
  readonly status: number
  readonly headers: Array<[string, string]>
  readonly body: string
}

// shortcut: `revalidate = false` keeps a page a year (the database store's expiry is a number); revalidate it sooner.
const UNTIL_REVALIDATED = Duration.days(365)

/** The tag of every shared page at `pathname`: `revalidatePath` of `@sleekstack/cache` drops by it. */
export const pageTag = (pathname: string) => `page:${pathname}`

/** Whether `request` carries one of the `sessions` cookies. */
export const signedIn = (request: globalThis.Request, sessions: ReadonlyArray<string>) =>
  (request.headers.get('cookie') ?? '').split(';').some((pair) => sessions.includes(pair.split('=')[0]!.trim()))

/** `request` as nobody: no cookie reaches the page, so its render is the same for every visitor. */
export const signedOut = (request: globalThis.Request) => {
  const headers = new Headers(request.headers)
  headers.delete('cookie')
  return new Request(request.url, { headers })
}

const answer = (entry: Entry) => new Response(entry.body, { status: entry.status, headers: entry.headers })

/**
 * The shared page at `request`'s URL from `store`, else `render`ed and kept for `revalidate` when it is a 200 that
 * sets no cookie. `fresh` renders even on a hit (a prerender). `path` is the page's path for its tag (without a base),
 * default the URL's: every locale's copy of a page drops with it.
 */
export const sharedPage = <E, R>(
  store: PageStore,
  request: globalThis.Request,
  revalidate: number | false,
  render: Effect.Effect<Response, E, R>,
  fresh = false,
  path?: string,
) =>
  Effect.gen(function* () {
    const url = new URL(request.url)
    const key = `page:${url.pathname}${url.search}`
    if (!fresh) {
      const hit = yield* store.get(key)
      if (Option.isSome(hit)) return answer(JSON.parse(hit.value) as Entry)
    }
    const response = yield* render
    if (response.status !== 200 || response.headers.has('set-cookie')) return response
    // shortcut: a streamed page is read whole before it is kept, so its first render does not stream; tee it if that
    // first visitor matters.
    const entry: Entry = {
      status: 200,
      headers: [...response.headers],
      body: yield* Effect.promise(() => response.text()),
    }
    const ttl = revalidate === false ? UNTIL_REVALIDATED : Duration.seconds(revalidate)
    yield* store.set(key, JSON.stringify(entry), ttl, ['page', pageTag(path ?? url.pathname)])
    return answer(entry)
  })
