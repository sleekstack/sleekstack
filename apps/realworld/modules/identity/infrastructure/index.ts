import { Effect, Layer } from 'effect'
import { IdentityApi } from 'virtual:sleek/rpc'
import { NotFound } from '../../../errors'
import { accountWire } from '../domain/model'
import { AccountAdapter } from '../domain/ports'
import { ProfileAdapter, profileWire } from '../domain/record'

/** The Profile record's adapter over `IdentityApi`: `find` is `profile`; a follow is a service call. */
export const ProfileAdapterLive = Layer.effect(
  ProfileAdapter,
  Effect.map(IdentityApi, (api) => ({
    find: (username: string) => Effect.map(api.profile({ username }), profileWire),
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
