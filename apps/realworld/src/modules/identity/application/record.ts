import type { AtomStore } from '@sleekstack/core'
import { Store, useAtomValue } from '@sleekstack/ui'
import { Effect, Option } from 'effect'
import type { Account, Profile } from '../domain/model'
import { AccountRecord, accountWire, ProfileRecord, profileWire } from '../domain/record'

// As for the Article record: `push` carries no fetch time, so each page entry and each acknowledged follow takes a tick,
// and an entry keeps a profile followed or unfollowed since the entry before it.
let clock = 0

/**
 * Per Store: the tick of the last page entry, of each profile's last acknowledged follow, the loader results pushed, and
 * every Profile and Account id pushed (the model evicts one id at a time, so `evictIdentity` needs them).
 */
interface Order {
  entered: number
  readonly acked: Map<string, number>
  readonly pushed: WeakSet<object>
  readonly profiles: Set<string>
  readonly accounts: Set<string>
}
const orders = new WeakMap<AtomStore, Order>()
const orderOf = (store: AtomStore) => {
  let order = orders.get(store)
  if (!order)
    orders.set(
      store,
      (order = { entered: 0, acked: new Map(), pushed: new WeakSet(), profiles: new Set(), accounts: new Set() }),
    )
  return order
}

// Loaders and services decode a profile with the same Schema, so a `ParseError` here is a defect.
const push = (order: Order, profile: Profile) => {
  order.profiles.add(profile.username)
  return Effect.orDie(ProfileRecord.push(profileWire(profile)))
}

/**
 * Pushes `profiles`, from `loaded` (a page's loader result), the first time the Store sees it: they replace what the map
 * holds, except a profile followed or unfollowed since the previous entry, as the load may be an older prefetch. One
 * call per page: a second would start at the first one's tick.
 */
export const enterProfiles = (loaded: object, profiles: ReadonlyArray<Profile>) =>
  Effect.flatMap(Store, (store) => {
    const order = orderOf(store)
    if (order.pushed.has(loaded)) return Effect.void
    order.pushed.add(loaded)
    const startedAt = order.entered
    order.entered = ++clock
    return Effect.forEach(
      profiles.filter((p) => (order.acked.get(p.username) ?? -Infinity) < startedAt),
      (p) => push(order, p),
      { discard: true },
    )
  })

/** Pushes `profile`, a follow's or unfollow's answer: no page entered after it replaces it with an older load. */
export const pushFollowed = (profile: Profile) =>
  Effect.flatMap(Store, (store) => {
    const order = orderOf(store)
    order.acked.set(profile.username, ++clock)
    return push(order, profile)
  })

// Accounts are decoded with the same Schema too. `accountWire` copies field by field: a token the value carries (the
// in-process `IdentityApi.current` answers the full `User`) never reaches the map.
/** Pushes `account`, a sign-in's or a settings save's answer, or the settings page's loaded account. */
export const pushAccount = (account: Account) =>
  Effect.flatMap(Store, (store) => {
    orderOf(store).accounts.add(account.username)
    return Effect.orDie(AccountRecord.push(accountWire(account)))
  })

/**
 * Evicts every Profile record pushed into the Store, and every Account record but `viewer`'s (the write that made them
 * the viewer pushed it), and forgets the acknowledged follows, so the next entry pushes every profile.
 */
export const evictIdentity = (viewer: string | null) =>
  Effect.flatMap(Store, (store) => {
    const { acked, profiles, accounts } = orderOf(store)
    const gone = [...accounts].filter((name) => name !== viewer)
    const evicted = [...[...profiles].map(ProfileRecord.evict), ...gone.map(AccountRecord.evict)]
    acked.clear()
    profiles.clear()
    for (const name of gone) accounts.delete(name)
    return Effect.all(evicted, { discard: true })
  })

/** Per Store, the loaded accounts already pushed. */
const enteredAccounts = new WeakMap<AtomStore, WeakSet<object>>()

/**
 * Pushes `loaded`, a page's signed-in account, the first time the Store sees it: it replaces what the map holds, as the
 * account changes only by this viewer's saves, and each one navigates to a page that loads it again (never prefetched).
 * A re-render never puts it back over a save's answer.
 */
export const enterAccount = (loaded: Account) =>
  Effect.flatMap(Store, (store) => {
    let seen = enteredAccounts.get(store)
    if (!seen) enteredAccounts.set(store, (seen = new WeakSet()))
    if (seen.has(loaded)) return Effect.void
    seen.add(loaded)
    return pushAccount(loaded)
  })

/** The Profile record of `profile`'s username, else `profile` itself (never pushed, or evicted). */
export const useProfileRecord = (profile: Profile) =>
  Effect.map(
    useAtomValue(ProfileRecord.atom(profile.username)),
    Option.getOrElse((): Profile => profile),
  )
