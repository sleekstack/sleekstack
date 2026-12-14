import { remoteImageIO, type RemoteImagePolicy, type RemoteImageIO } from '@sleekstack/storage'
import { Context, Layer } from 'effect'
import { avatarPolicy } from '../../shared/services/config'

export class Avatars extends Context.Service<Avatars, { policy: RemoteImagePolicy; io: RemoteImageIO }>()(
  'realworld/identity/Avatars',
) {}

export default Layer.succeed(Avatars, { policy: avatarPolicy, io: remoteImageIO })
