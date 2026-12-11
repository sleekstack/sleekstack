import { el } from '@sleekstack/ui'
import { Context, Effect, Layer, Schema } from 'effect'
import { handle, loader, Route, router, routes, startRouter, useLoader, type Router } from '../index'
import { type Params as Params_, Route as Route_, type RouteTable as RouteTable_ } from '../index'

// The matched route's params, typed from `table[name]`.
const params = <T extends RouteTable_, K extends keyof T & string>(_table: T, _name: K) =>
  Effect.map(Route_, (m) => m.params as Params_<T[K]>)

class Db extends Context.Service<Db, { readonly name: string }>()('Db') {}
class Clock extends Context.Service<Clock, { readonly now: number }>()('Clock') {}

declare const container: Element
declare const request: Request
const dbLayer = Layer.succeed(Db, { name: 'db' })
const clockLayer = Layer.succeed(Clock, { now: 0 })

const table = routes({ home: '/', user: '/users/:id' })
const shell = () => Effect.succeed(el('p', {}, 'shell'))

// Pages here render plain Effects. A JSX render (`() => <NeedsDb />`) is out of scope: ui types every JSX
// expression as requirement-free, so its services are checked by `sleekstack check` (R12), not by `R`.

// A page whose render reads a server-only service.
const dbPage = router({
  table,
  pages: { home: { render: () => Effect.as(Db, el('h1', {}, 'db')) }, user: { render: shell } },
  notFound: shell,
})

// A page whose loader reads a server-only service; `params` and `useLoader` add only router-provided services.
const user = loader(
  'user',
  Schema.Struct({ name: Schema.String }),
  Effect.flatMap(params(table, 'user'), ({ id }) => Effect.map(Db, (db) => ({ name: `${db.name} ${id}` }))),
)
const dbLoader = router({
  table,
  pages: {
    home: { render: () => Effect.as(Clock, el('h1', {}, 'home')) },
    user: { render: () => Effect.map(useLoader(user), (u) => el('h1', {}, u.name)), loaders: [user] },
  },
  notFound: shell,
})

// Pages that need nothing beyond what the router provides.
const free = router({
  table,
  pages: { home: { render: shell }, user: { render: () => Effect.as(params(table, 'user'), el('p', {}, 'user')) } },
  notFound: shell,
})

// A not-found page runs where no route matched, so the router gives it no `Route`.
const routeNotFound = router({
  table,
  pages: { home: { render: shell }, user: { render: shell } },
  notFound: () => Effect.as(Route, el('p', {}, 'missing')),
})
const routeLayer = Layer.succeed(Route, { name: 'home', path: '/', params: {}, pathname: '/', search: '' })

export const checks = () => [
  // @ts-expect-error the client layer lacks `Db`, which the page reads
  startRouter(dbPage, { container, layer: Layer.empty }),
  // @ts-expect-error the page needs `Db`, so a layer is required
  startRouter(dbPage, { container }),
  startRouter(dbPage, { container, layer: dbLayer }),

  // @ts-expect-error a loader re-runs in the browser on navigation: a client layer without `Db` is rejected
  startRouter(dbLoader, { container, layer: clockLayer }),
  startRouter(dbLoader, { container, layer: Layer.merge(dbLayer, clockLayer) }),

  // @ts-expect-error `notFound` needs `Route`, which the router does not provide to it
  startRouter(routeNotFound, { container }),
  startRouter(routeNotFound, { container, layer: routeLayer }),

  startRouter(free, { container }),
  handle(free, request),
]

// A router annotated without its requirements keeps today's unchecked layer.
declare const untracked: Router<typeof table>
export const legacy = () => [startRouter(untracked, { container }), handle(untracked, request)]
