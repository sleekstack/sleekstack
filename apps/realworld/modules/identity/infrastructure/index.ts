import { Effect, Layer } from 'effect'
import { IdentityApi } from 'virtual:sleek/rpc'
import { NotFound } from '../../../errors'
import { AccountAdapter, ProfileAdapter } from '../domain/ports'
import { accountWire } from '../domain/record'

/** The Profile record's adapter over `IdentityApi`: `find` is `profile`; a follow is a service call. */
export const ProfileAdapterLive = Layer.effect(
  ProfileAdapter,
  Effect.map(IdentityApi, (api) => ({
    find: (username: string) => api.profile({ username }),
  })),
)

/**
 * The Account record's adapter over `IdentityApi`: `find` is `current` when `username` is the signed-in user's, and
 * `NotFound` otherwise; settings are a service call.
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
  })),
)
