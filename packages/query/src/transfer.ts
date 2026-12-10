import type { StateTransfer } from '@sleekstack/ui'
import { dehydrate, type DehydratedState, hydrate, type QueryClient } from '@tanstack/query-core'

// What the server render hands the client: the scope's cache, as TanStack's `DehydratedState`, the queries that changed
// since the last ask (mutations are sent whole).
export const transfer = (client: QueryClient): StateTransfer => {
  const sent = new Map<string, number>()
  return {
    dehydrate: () => {
      const all = dehydrate(client)
      const queries = all.queries.filter(
        (q) => sent.get(q.queryHash) !== q.state.dataUpdatedAt && (sent.set(q.queryHash, q.state.dataUpdatedAt), true),
      )
      return queries.length > 0 || all.mutations.length > 0 ? { ...all, queries } : undefined
    },
    hydrate: (state) => {
      const s = state as DehydratedState | null
      if (typeof s !== 'object' || s === null || !Array.isArray(s.queries) || !Array.isArray(s.mutations))
        throw new Error('queries is not a DehydratedState')
      hydrate(client, s)
    },
  }
}
