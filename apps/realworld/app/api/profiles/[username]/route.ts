import { accessors, DetailView } from '@sleekstack/start'
import type { Profile } from '../../../../modules/identity'
import { Identity } from '../../../../modules/identity/services/identity'

/** `/api/profiles/:username`. */
export default class extends DetailView({
  name: ['profile', 'profiles'],
  serialize: (profile: Profile) => profile,
  /** `username`'s profile as the viewer sees it. */
  retrieve: ({ params }: { readonly params: { readonly username: string } }) =>
    accessors(Identity).profile(params.username),
}) {}
