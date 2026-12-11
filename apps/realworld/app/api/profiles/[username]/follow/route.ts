import type { Events } from '@sleekstack/events'
import { Effect, type Schema } from 'effect'
import type { NotFound, Unauthorized, ValidationError } from '../../../../../errors'
import type { Profile, Viewer } from '../../../../../modules/identity'
import type { Db } from '../../../../../modules/shared/services/db'
import { follow, unfollow } from '../../../../../modules/identity/services/identity'

type Input = { readonly params: { readonly username: string } }
type Answer = { readonly profile: Schema.Schema.Type<typeof Profile> }

/** The viewer follows `username`; following yourself is 422. */
export const POST = (
  input: Input,
): Effect.Effect<Answer, Unauthorized | NotFound | ValidationError, Db | Events | Viewer> =>
  Effect.map(follow(input.params.username), (profile) => ({ profile }))

/** The viewer unfollows `username`. */
export const DELETE = (input: Input): Effect.Effect<Answer, Unauthorized | NotFound, Db | Viewer> =>
  Effect.map(unfollow(input.params.username), (profile) => ({ profile }))
