import { constructTable, type RowData, type Table, type TableFeatures, type TableOptions } from '@tanstack/table-core'
import { storeReactivityBindings } from '@tanstack/table-core/store-reactivity-bindings'
import { type Store, useEffect, useLocal, useRef } from '@sleekstack/ui'
import { Effect } from 'effect'

/**
 * A TanStack `Table` for the running component, built once from the first run's `options.features` (its reactivity is
 * supplied here) and given each run's options, so a new `data` array is shown on that run. The table owns its state
 * (sorting, filters, selection, ...): a change re-runs the component. Keep `data` and `columns` the same arrays between
 * runs that do not change them: a new array rebuilds the rows.
 */
export const useTable = <TFeatures extends TableFeatures, TData extends RowData>(
  options: TableOptions<TFeatures, TData>,
): Effect.Effect<Table<TFeatures, TData>, never, Store> =>
  Effect.gen(function* () {
    const [, rerender] = yield* useLocal(0)
    const ref = yield* useRef<Table<TFeatures, TData>>(null)
    const table = (ref.current ??= constructTable({
      ...options,
      features: { ...options.features, coreReactivityFeature: storeReactivityBindings() },
    }))
    table.setOptions((previous) => ({ ...previous, ...options, features: previous.features }))
    yield* useEffect(() => {
      const subscription = table.store.subscribe(() => rerender((n) => n + 1))
      return () => subscription.unsubscribe()
    }, [])
    return table
  })
