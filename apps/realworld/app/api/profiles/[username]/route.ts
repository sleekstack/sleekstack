import { DetailController } from '@sleekstack/start'
import type { Profile } from '../../../../modules/identity'
import { Identity } from '../../../../modules/identity/services/identity'

/** `/api/profiles/:username`. */
export default class extends DetailController({
  name: ['profile', 'profiles'],
  dependencies: { identity: Identity },
  serializer: (profile: Profile) => profile,
}) {
  /** `username`'s profile as the viewer sees it. */
  *retrieve({ params }: { readonly params: { readonly username: string } }) {
    return yield* this.identity.profile(params.username)
  }
}
