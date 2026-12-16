import { runEffect } from '@sleekstack/runtime'
import { Clock, Duration, Effect, Option, Schema } from 'effect'

interface Revision {
  readonly variant: string
  readonly pathTag: string
  readonly global: number
  readonly path: number
  readonly sequence: number
}

interface RefreshOwner {
  readonly token: string
  readonly variant: string
  readonly revision: Revision
  readonly leaseExpiry: number
}

interface PageVersions {
  readonly publish?: (
    revisions: readonly Revision[],
    rename: () => boolean,
  ) => Effect.Effect<readonly string[] | 'write-failed'>
  readonly read: (
    variant: string,
    tags: ReadonlyArray<string>,
  ) => Effect.Effect<{
    readonly copy: Option.Option<string>
    readonly revision: Revision
    readonly leaseExpiry?: number | undefined
  }>
  readonly commit: (
    variant: string,
    revision: Revision,
    copy: { readonly value: string; readonly hardUntil: number },
    owner?: RefreshOwner,
  ) => Effect.Effect<boolean>
  readonly claim?: (
    variant: string,
    revision: Revision,
  ) => Effect.Effect<
    { readonly status: 'owned'; readonly owner: RefreshOwner } | { readonly status: 'busy' | 'changed' }
  >
  readonly renew?: (owner: RefreshOwner) => Effect.Effect<boolean>
  readonly release?: (owner: RefreshOwner) => Effect.Effect<void>
}

/** A structural subset of CacheStore, so Start does not require the Cache package. */
export interface PageStore {
  readonly pageVersions?: PageVersions
  readonly get: (key: string) => Effect.Effect<Option.Option<string>>
  readonly set: (key: string, value: string, ttl: Duration.Duration, tags: ReadonlyArray<string>) => Effect.Effect<void>
}

/** `start`'s page cache: signed-out renders of the pages with `revalidate` or `staticParams`, shared between visitors. */
export interface PageCacheOptions {
  /** Single-site origin for anonymous renders and keys. Default `start`'s `origin`. Locale domains take precedence. */
  readonly origin?: string
  /** Maps each Locale to its Base for preparation, e.g. `{ en: '', de: '/de' }`. Defaults to unprefixed paths only. */
  readonly prerenderLocales?: Readonly<Record<string, string>>
  /** Seconds a numeric Shared page may be served during refresh. Default zero. */
  readonly stale?: number
  /** The store, from the app's layer: the `Cache` Tag of `@sleekstack/cache`. */
  readonly cache: Effect.Effect<PageStore, never, any>
  /**
   * The session cookies. A request carrying one is signed in: it never reads or writes the cache, and its page answer
   * is `Cache-Control: private, no-store`.
   */
  readonly sessions: ReadonlyArray<string>
}

const Copy = Schema.Struct({
  version: Schema.Literal(1),
  revision: Schema.Struct({
    variant: Schema.String,
    pathTag: Schema.String,
    global: Schema.Int,
    path: Schema.Int,
    sequence: Schema.Int,
  }),
  status: Schema.Literal(200),
  headers: Schema.Array(Schema.Tuple([Schema.String, Schema.String])),
  body: Schema.String,
  transfer: Schema.Array(Schema.String),
  completedAt: Schema.Int,
  freshUntil: Schema.Int,
  hardUntil: Schema.Int,
})
const decode = Schema.decodeOption(Schema.fromJsonString(Copy))

// Only the keys are recorded. The encoded values travel once, inside the HTML.
const transferKeys = (body: string): string[] | undefined => {
  const payload = /<script type="application\/json" data-sleek-hydrate>(.*?)<\/script>$/s.exec(body)?.[1]
  if (!payload) return body.includes('data-sleek-hydrate') ? undefined : []
  try {
    const { v, transfer } = JSON.parse(payload)
    if (v !== 1 || !transfer || typeof transfer !== 'object') return undefined
    return Object.keys(transfer.loaders ?? {})
  } catch {
    return undefined
  }
}

export const privateOutput = (headers: Headers) =>
  headers.has('set-cookie') || /\b(private|no-store)\b/i.test(headers.get('cache-control') ?? '')

const answer = (entry: typeof Copy.Type, expected: Revision, now: number, freshMs: number, staleMs: number) => {
  const { revision, completedAt, freshUntil, hardUntil } = entry
  if (
    revision.variant !== expected.variant ||
    revision.pathTag !== expected.pathTag ||
    revision.global !== expected.global ||
    revision.path !== expected.path ||
    revision.sequence !== expected.sequence ||
    completedAt > now ||
    now >= hardUntil ||
    !Number.isSafeInteger(hardUntil) ||
    freshUntil !== completedAt + freshMs ||
    hardUntil !== freshUntil + staleMs ||
    JSON.stringify(transferKeys(entry.body)) !== JSON.stringify(entry.transfer)
  )
    return
  try {
    const headers = new Headers(entry.headers.map(([key, value]) => [key, value] as [string, string]))
    if (!privateOutput(headers)) return new Response(entry.body, { headers })
  } catch {
    return
  }
}

export const pageKey = (url: URL, locale: string) =>
  JSON.stringify(['page:1', url.origin, locale, url.pathname, url.search])

/** The tag of every shared page at `pathname`: `revalidatePath` of `@sleekstack/cache` drops by it. */
export const pageTag = (pathname: string) => `page:${pathname}`

/** Whether `request` carries one of the `sessions` cookies. */
export const signedIn = (request: globalThis.Request, sessions: ReadonlyArray<string>) =>
  (request.headers.get('cookie') ?? '').split(';').some((pair) => sessions.includes(pair.split('=')[0]!.trim()))

export const validateStore = (store: PageStore, stale: number) => {
  const v = store.pageVersions
  if (stale > 0 && (!v || [v.read, v.commit, v.claim, v.renew, v.release].some((op) => typeof op !== 'function')))
    throw new Error('pageCache.stale requires pageVersions.read, commit, claim, renew and release')
  return store
}

const refresh = (versions: Required<PageVersions>, owner: RefreshOwner, replace: Effect.Effect<Response>) => {
  const renew = Effect.gen(function* () {
    const remaining = owner.leaseExpiry - (yield* Clock.currentTimeMillis)
    const interval = Math.max(1, Math.floor(remaining / 3))
    while (true) {
      yield* Effect.sleep(interval)
      if (!(yield* versions.renew(owner))) return
    }
  })
  // runEffect registers the work with the app runtime, not the visitor's request scope.
  const work = Effect.raceFirst(replace, renew).pipe(
    Effect.ensuring(versions.release(owner)),
    Effect.catchCause(() => Effect.logWarning('Shared page refresh failed')),
  )
  void runEffect(work).catch(() => console.warn('Shared page refresh interrupted'))
}

export type PreparationFailure = 'render' | 'non-200' | 'cookie' | 'incomplete' | 'store'

interface PageRender {
  readonly response: Response
  readonly streamed: boolean
  readonly complete: (body: string) => boolean
  readonly hasCookieWrites?: () => boolean
  readonly status?: () => number | undefined
  readonly finish: () => void
}

// Only the visitor pulls the source. A detached reader could commit after a disconnect.
const capture = (
  attempt: PageRender,
  save: (body: string, signal: AbortSignal) => Promise<unknown>,
  signal?: AbortSignal,
) => {
  const { response } = attempt
  const reader = response.body!.getReader()
  const cancellation = new AbortController()
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true })
  let body = ''
  let finished = false
  let out: ReadableStreamDefaultController<Uint8Array>
  const finish = () => {
    if (finished) return
    finished = true
    signal?.removeEventListener('abort', abort)
    body = ''
    reader.releaseLock()
    attempt.finish()
  }
  const cancel = async (reason: unknown) => {
    cancellation.abort(reason)
    try {
      await reader.cancel(reason)
    } finally {
      finish()
    }
  }
  const abort = () => {
    out.error(signal?.reason)
    void cancel(signal?.reason).catch(() => {})
  }
  const stream = new ReadableStream<Uint8Array>(
    {
      start(controller) {
        out = controller
        if (signal?.aborted) abort()
        else signal?.addEventListener('abort', abort, { once: true })
      },
      async pull(controller) {
        try {
          const next = await reader.read()
          if (cancellation.signal.aborted) return
          if (!next.done) {
            body += decoder.decode(next.value, { stream: true })
            controller.enqueue(next.value)
            return
          }
          await save(body + decoder.decode(), cancellation.signal)
          if (!cancellation.signal.aborted) controller.close()
        } catch (error) {
          controller.error(error)
        }
        finish()
      },
      cancel,
    },
    { highWaterMark: 0 },
  )
  return new Response(stream, response)
}

export const sharedPage = (
  store: PageStore,
  url: URL,
  route: { path: string; locale: string },
  revalidate: number | false,
  stale: number,
  render: Effect.Effect<PageRender>,
  prepared?: (result: boolean | PreparationFailure, committed?: Revision) => void,
  signal?: AbortSignal,
) =>
  Effect.gen(function* () {
    const versions = validateStore(store, stale).pageVersions
    const key = pageKey(url, route.locale)
    const tags = ['page', pageTag(route.path)]
    const freshMs = revalidate === false ? 365 * 86400000 : revalidate * 1000
    const staleMs = revalidate === false ? 0 : stale * 1000
    const save = (attempt: PageRender, body: string, revision: Revision, owner?: RefreshOwner) =>
      Effect.gen(function* () {
        const { response } = attempt
        const transfer = transferKeys(body)
        const cookie = attempt.hasCookieWrites?.() || response.headers.has('set-cookie')
        const non200 = response.status !== 200 || (attempt.status?.() ?? 200) !== 200
        if (cookie || non200 || privateOutput(response.headers) || !transfer || !attempt.complete(body)) {
          prepared?.(cookie ? 'cookie' : non200 ? 'non-200' : 'incomplete')
          if (owner) yield* Effect.logWarning('Shared page refresh discarded: incomplete or non-public response')
          return response
        }
        const completedAt = yield* Clock.currentTimeMillis
        const freshUntil = completedAt + freshMs
        const hardUntil = freshUntil + staleMs
        if (!Number.isSafeInteger(freshUntil) || !Number.isSafeInteger(hardUntil) || hardUntil <= completedAt)
          return response
        const next = { ...revision, sequence: revision.sequence + (versions ? 1 : 0) }
        const value = JSON.stringify({
          version: 1,
          revision: next,
          status: 200,
          headers: [...response.headers],
          body,
          transfer,
          completedAt,
          freshUntil,
          hardUntil,
        })
        if (versions) {
          const stored = yield* versions.commit(key, revision, { value, hardUntil }, owner)
          prepared?.(stored, stored ? next : undefined)
          if (!stored && !attempt.streamed && !prepared && !owner) {
            const winner = yield* versions.read(key, tags)
            const entry = Option.getOrUndefined(Option.flatMap(winner.copy, decode))
            const at = yield* Clock.currentTimeMillis
            return (
              (entry && answer(entry, winner.revision, at, freshMs, staleMs)) ?? new Response(null, { status: 503 })
            )
          }
        } else {
          const remaining = hardUntil - (yield* Clock.currentTimeMillis)
          if (remaining > 0) {
            yield* store.set(key, value, Duration.millis(remaining), tags)
            prepared?.(true)
          }
        }
        return response
      })
    const replace = (revision: Revision, owner?: RefreshOwner) =>
      Effect.gen(function* () {
        const attempt = yield* render.pipe(Effect.onError(() => Effect.sync(() => prepared?.('render'))))
        const { response } = attempt
        if (
          !owner &&
          !prepared &&
          attempt.streamed &&
          response.body &&
          response.status === 200 &&
          !privateOutput(response.headers)
        ) {
          const run = Effect.runPromiseWith(yield* Effect.context<never>())
          return capture(attempt, (body, signal) => run(save(attempt, body, revision), { signal }), signal)
        }
        return yield* Effect.gen(function* () {
          const body = yield* Effect.promise(() => response.text()).pipe(
            Effect.onError(() => Effect.sync(() => prepared?.('incomplete'))),
          )
          const buffered = new Response(response.body ? body : null, response)
          return yield* save({ ...attempt, response: buffered }, body, revision, owner)
        }).pipe(Effect.ensuring(Effect.sync(attempt.finish)))
      })
    const leases = stale > 0 ? (versions as Required<PageVersions>) : undefined
    let delay = 10
    while (true) {
      const snapshot = versions
        ? yield* versions.read(key, tags)
        : {
            revision: { variant: key, pathTag: tags[1]!, global: 0, path: 0, sequence: 0 },
            copy: prepared ? Option.none<string>() : yield* store.get(key),
            leaseExpiry: undefined,
          }
      const { revision, leaseExpiry } = snapshot
      if (prepared) return yield* replace(revision)
      const now = yield* Clock.currentTimeMillis
      const entry = Option.getOrUndefined(Option.flatMap(snapshot.copy, decode))
      if (entry) {
        const hit = answer(entry, revision, now, freshMs, staleMs)
        if (hit && now < entry.freshUntil) return hit
        if (hit && leases) {
          const claim = yield* Effect.uninterruptible(
            Effect.map(leases.claim(key, revision), (claim) => {
              if (claim.status === 'owned') refresh(leases, claim.owner, replace(revision, claim.owner))
              return claim.status
            }),
          )
          if (claim === 'changed' || (yield* Clock.currentTimeMillis) >= entry.hardUntil) continue
          return hit
        }
      }
      if (!leases || leaseExpiry === undefined || leaseExpiry <= now) return yield* replace(revision)
      yield* Effect.sleep(Math.min(delay, leaseExpiry - now))
      delay = Math.min(delay * 2, 250)
    }
  })
