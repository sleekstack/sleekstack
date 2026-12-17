import { Atom, type AtomStore } from '@sleekstack/core'
import { Option } from 'effect'

/** One record's state in a Store. */
export interface Slot<A> {
  readonly value: Option.Option<A>
}

const EMPTY: Slot<never> = { value: Option.none() }

type Slots = Map<string, Atom.Writable<Slot<unknown>>>

// One map per Store, from `[type, id]` to that record's slot. Kept alive, so a record nobody reads stays until the
// Store is disposed; every slot is kept alive too, and `evict` empties a slot instead of removing it, so a type and id
// keep one slot atom for the Store's life.
const registry = Atom.keepAlive(Atom.make((): Slots => new Map()))

export type RecordId = string | number

const keyOf = (type: string, id: RecordId) => JSON.stringify([type, typeof id, String(id)])

const slotIn = (slots: Slots, key: string) => {
  let slot = slots.get(key)
  if (!slot) slots.set(key, (slot = Atom.keepAlive(Atom.make<Slot<unknown>>(EMPTY))))
  return slot
}

/** The ids of `type` with a slot in `store`: every id ever pushed, found or evicted there. */
export const idsOf = (store: AtomStore, type: string): ReadonlyArray<RecordId> =>
  [...store.get(registry).keys()].flatMap((key) => {
    const [t, kind, id] = JSON.parse(key) as [string, string, string]
    return t === type ? [kind === 'number' ? Number(id) : id] : []
  })

/** The slot atom of `type` and `id` in `store`, made on first use. */
export const slotOf = (store: AtomStore, type: string, id: RecordId): Atom.Writable<Slot<unknown>> =>
  slotIn(store.get(registry), keyOf(type, id))

// The reader holds no state, so `family` may reclaim one nobody references: a new reader reads the same slot.
const valueAtom = Atom.family((key: string): Atom.Atom<Option.Option<unknown>> =>
  // `Atom.make` would run an `Option` as an Effect; `writable` returns it as the value. Typed read-only.
  Atom.writable<Option.Option<unknown>, never>(
    (get) => get(slotIn(get(registry), key)).value,
    () => {},
  ),
)

/** The record of `type` and `id` in the reading Store: one atom for a type and id, whichever definition asks. */
export const recordAtom = (type: string, id: RecordId): Atom.Atom<Option.Option<unknown>> => valueAtom(keyOf(type, id))
