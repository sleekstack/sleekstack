import { Effect, Layer } from 'effect'
import { IdentityApi } from 'virtual:sleek/rpc'
import { NotFound } from '../../../errors'
import { AccountAdapter, accountWire, ProfileAdapter, profileWire } from '../domain/record'

/** The Profile record's adapter over `IdentityApi`: `find` is `profile`. A save is a defect: a follow is a service call. */
export const ProfileAdapterLive = Layer.effect(
  ProfileAdapter,
  Effect.map(IdentityApi, (api) => ({
    find: (username: string) => Effect.map(api.profile({ username }), profileWire),
    save: () => Effect.dieMessage('a profile changes through IdentityApi, not commit'),
  })),
)

/**
 * The Account record's adapter over `IdentityApi`: `find` is `current` when `username` is the signed-in user's, and
 * `NotFound` otherwise. A save is a defect: settings are a service call.
 */
export const AccountAdapterLive = Layer.effect(
  AccountAdapter,
  Effect.map(IdentityApi, (api) => ({
    find: (username: string) =>
      Effect.flatMap(api.current(), (account) =>
        account.username === username
          ? Effect.succeed(accountWire(account))
          : Effect.fail(new NotFound({ resource: 'account' })),
      ),
    save: () => Effect.dieMessage('an account is saved through IdentityApi, not commit'),
  })),
)
