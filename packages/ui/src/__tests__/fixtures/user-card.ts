import { Context, Data, Effect, Layer } from 'effect'
import { el } from '../../index'

export class UserNotFound extends Data.TaggedError('UserNotFound')<{ readonly id: string }> {}

export class UserRepo extends Context.Service<
  UserRepo,
  { readonly get: (id: string) => Effect.Effect<{ name: string }, UserNotFound> }
>()('UserRepo') {}

export const UserRepoTest = Layer.succeed(UserRepo, {
  get: (id) => (id === '1' ? Effect.succeed({ name: 'Ada' }) : Effect.fail(new UserNotFound({ id }))),
})

export const UserCard = ({ id }: { id: string }) =>
  Effect.gen(function* () {
    const { name } = yield* (yield* UserRepo).get(id)
    return el('div', { class: 'card' }, el('h2', {}, name), el('span', { class: 'avatar' }, name))
  })

export const app = (id: string) =>
  Effect.catchTag(UserCard({ id }), 'UserNotFound', () => Effect.succeed(el('p', {}, 'Not found')))
