import { Context, Effect, Layer } from 'effect'
import { el, mount } from '@sleekstack/ui'

class Repo extends Context.Tag('Repo')<Repo, string>() {}
class Clock extends Context.Tag('Clock')<Clock, number>() {}

const RepoLive = Layer.succeed(Repo, 'r')

const Child = () => Effect.map(Clock, (n) => el('i', {}, String(n)))
const Parent = () =>
  Effect.gen(function* () {
    const child = yield* Child() // @error MissingDependency
    const repo = yield* Repo
    return el('div', {}, repo, child)
  })

export const a = (c: Element) => mount(Parent(), { layer: RepoLive, container: c })
export const root = (c: Element) => mount(Effect.map(Clock, (n) => el('b', {}, String(n))), { layer: RepoLive, container: c }) // @error MissingDependency
