import { loader } from '@sleekstack/router'
import { Effect, Schema } from 'effect'
import { IdentityApi } from 'virtual:sleek/rpc'

export const avatarMode = loader(
  'avatarMode',
  Schema.Boolean,
  Effect.flatMap(IdentityApi, (api) => api.avatarResizeEnabled()),
)
