/**
 * packages/query/src/ui.ts
 *
 * `@sleekstack/query/ui`: TanStack query bindings for `@sleekstack/ui` components. Each observed query's result lives in a writable atom so the
 * existing re-run path re-renders its readers; observers are shared per store and query hash, ref-counted by run scopes.
 */
import { Atom, type AtomStore } from '@sleekstack/core'
import { Store, Transfer, useAtomValue } from '@sleekstack/ui'
import { RenderScope } from '@sleekstack/ui/internal'
import {
  type DefaultedQueryObserverOptions,
  type QueryClient,
  type QueryKey,
  QueryObserver,
  type QueryObserverOptions,
  type QueryObserverResult,
} from '@tanstack/query-core'
import { Effect, Layer, Scope } from 'effect'
import { QueryClientLive, QueryClientTag } from './client.js'
import { transfer } from './transfer.js'

type Entry = {
  observer: QueryObserver<any, any, any, any, any>
  atom: Atom.Writable<any, any>
  refs: number
  unsubscribe: () => void
}

const registries = new WeakMap<AtomStore, Map<string, Entry>>()

// Server render: read the result through a throwaway atom so the component is a `Reactive` instance on the server
// too, matching the client's markup for hydration.
const serverRead = <A>(value: A): Effect.Effect<A, never, Store> => useAtomValue(Atom.make(value))

/** `useQuery` options: TanStack's, without `throwOnError` (an error is a result, never an Effect failure). */
export type UseQueryOptions<TQueryFnData, TError, TData, TQueryKey extends QueryKey> = Omit<
  QueryObserverOptions<TQueryFnData, TError, TData, TQueryFnData, TQueryKey>,
  'throwOnError'
> & {
  throwOnError?: never
}

/**
 * Observes a query and re-renders the running component when its result changes. Under a run scope the observer is
 * shared by every run on the same store and query hash and dropped when the last using scope closes; without one
 * (server render) it reads the cache's current state and never subscribes.
 */
export const useQuery = <
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: UseQueryOptions<TQueryFnData, TError, TData, TQueryKey>,
): Effect.Effect<QueryObserverResult<TData, TError>, never, QueryClientTag | Store> =>
  Effect.gen(function* () {
    const client = yield* QueryClientTag
    const store = yield* Store
    const scope = yield* RenderScope
    const defaulted = client.defaultQueryOptions(options as QueryObserverOptions<any, any, any, any, any>)
    if (!scope)
      return (yield* serverRead(
        new QueryObserver(client, defaulted).getOptimisticResult(defaulted),
      )) as QueryObserverResult<TData, TError>
    const e = yield* retain(client, store, scope, defaulted)
    return (yield* useAtomValue(e.atom)) as QueryObserverResult<TData, TError>
  })

// Shares one observer per store and query hash; the run scope's finalizer drops it when the last user closes.
const retain = (
  client: QueryClient,
  store: AtomStore,
  scope: Scope.Scope,
  defaulted: DefaultedQueryObserverOptions<any, any, any, any, any>,
) =>
  Effect.gen(function* () {
    let registry = registries.get(store)
    if (!registry) registries.set(store, (registry = new Map()))
    const reg = registry
    const hash = defaulted.queryHash
    let e = reg.get(hash)
    if (e) e.observer.setOptions(defaulted)
    else {
      const observer = new QueryObserver(client, defaulted)
      e = {
        observer,
        atom: Atom.make<unknown>(observer.getOptimisticResult(defaulted)),
        refs: 0,
        unsubscribe: () => {},
      }
      reg.set(hash, e)
    }
    const entry = e
    if (entry.refs++ === 0) entry.unsubscribe = entry.observer.subscribe((result) => store.set(entry.atom, result))
    yield* Scope.addFinalizer(
      scope,
      Effect.sync(() => {
        if (--entry.refs > 0) return
        entry.unsubscribe()
        reg.delete(hash)
      }),
    )
    return entry
  })

/**
 * `QueryClientLive` plus the `Transfer` that makes its cache travel with a server render: `renderToString` sends it and
 * `hydrateMount` seeds from it.
 */
export const UiQueryClientLive = (
  config?: Parameters<typeof QueryClientLive>[0],
): Layer.Layer<QueryClientTag | Transfer, unknown> =>
  Layer.effect(Transfer, Effect.map(QueryClientTag, transfer)).pipe(Layer.provideMerge(QueryClientLive(config)))
