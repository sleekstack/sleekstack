import type { Effect } from 'effect'
import { type PageClaim, type PageVersions, type RefreshOwner, type Revision, sameRevision } from './cache.js'

const LEASE_MS = 30_000

export const liveOwner = (owner: RefreshOwner | undefined, revision: Revision, now: number) =>
  owner && owner.leaseExpiry > now && sameRevision(owner.revision, revision) ? owner : undefined

interface Change<A> {
  readonly result: A
  readonly owner?: RefreshOwner | null
}

// Run the decision and any resulting change under the same store lock.
type Update = <A>(
  variant: string,
  pathTag: string,
  decide: (current: Revision, live: RefreshOwner | undefined, now: number) => Change<A>,
) => Effect.Effect<A>

export const ownership = (update: Update): Pick<PageVersions, 'claim' | 'renew' | 'release'> => ({
  claim: (variant, revision) =>
    update<PageClaim>(variant, revision.pathTag, (current, live, now) => {
      if (!sameRevision(current, revision)) return { result: { status: 'changed' } }
      if (live) return { result: { status: 'busy' } }
      const owner = { variant, revision: current, token: crypto.randomUUID(), leaseExpiry: now + LEASE_MS }
      return { result: { status: 'owned', owner }, owner }
    }),
  renew: (owner) =>
    update(owner.variant, owner.revision.pathTag, (_, live, now) =>
      live?.token === owner.token
        ? { result: true, owner: { ...live, leaseExpiry: now + LEASE_MS } }
        : { result: false },
    ),
  release: (owner) =>
    update(owner.variant, owner.revision.pathTag, (_, live) =>
      live?.token === owner.token ? { result: undefined, owner: null } : { result: undefined },
    ),
})
