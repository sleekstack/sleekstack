import { type Gen, Request } from '@sleekstack/start'
import { Effect, type Schema } from 'effect'
import type { Failure, Page, User } from '../../../../schemas'
import { Users } from '../../../../services'

/** The `function*` form of `twin/named/[id]`. */
export function* GET(input: {
  readonly params: { readonly id: number }
  readonly query: Schema.Schema.Type<typeof Page>
}): Gen<Schema.Schema.Type<typeof User>, Failure, Users | Request> {
  const users = yield* Users
  yield* Request
  return { name: users.name(input.params.id) }
}

export function* DELETE(input: { readonly params: { readonly id: number } }): Gen<void> {
  yield* Effect.log(input.params.id)
}
