import type { Events } from '@sleekstack/events'
import { Controller, type Gen } from '@sleekstack/start'
import type { NotFound, Unauthorized, ValidationError } from '../../../../../errors'
import type { Profile, Viewer } from '../../../../../modules/identity'
import { Identity } from '../../../../../modules/identity/services/identity'

type Input = { readonly params: { readonly username: string } }
type Answer = { readonly profile: Profile }

export default class extends Controller({ identity: Identity }) {
  /** The viewer follows `username`; following yourself is 422. */
  *POST(input: Input): Gen<Answer, Unauthorized | NotFound | ValidationError, Events | Viewer> {
    return { profile: yield* this.identity.follow(input.params.username) }
  }

  /** The viewer unfollows `username`. */
  *DELETE(input: Input): Gen<Answer, Unauthorized | NotFound, Viewer> {
    return { profile: yield* this.identity.unfollow(input.params.username) }
  }
}
