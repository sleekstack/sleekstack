import { Context, Effect, Layer } from 'effect'
import { el, mount } from '@sleekstack/ui'

class UserRepo extends Context.Service<UserRepo, { get(id: string): Effect.Effect<{ name: string }> }>()('UserRepo') {}
class Clock extends Context.Service<Clock, { now(): number }>()('Clock') {}

const RepoLive = Layer.merge(
  Layer.succeed(UserRepo, { get: (id) => Effect.succeed({ name: id === '1' ? 'Ada' : 'Bo' }) }),
  Layer.succeed(Clock, { now: () => 0 }),
)

const Avatar = ({ name }: { name: string }) => Effect.succeed(el('img', { alt: name }))

const UserCard = ({ id }: { id: string }) =>
  Effect.gen(function* () {
    const { name } = yield* (yield* UserRepo).get(id)
    const avatar = yield* Avatar({ name })
    return el('div', { class: 'card' }, el('h2', {}, name), avatar)
  })

const Stamp = () => Effect.map(Clock, (c) => el('time', {}, String(c.now())))

const app = (ids: readonly string[], wide: boolean) =>
  Effect.gen(function* () {
    const cards = yield* Effect.all(ids.map((id) => UserCard({ id })))
    const stamp = yield* (wide ? Stamp() : Stamp())
    return el('main', {}, ...cards, stamp)
  })

export const run = (container: Element) => mount(app(['1', '2'], true), { layer: RepoLive, container })
