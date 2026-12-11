import { loader, router, routes, useLoader } from '@sleekstack/router'
import { el } from '@sleekstack/ui'
import { Context, Effect, Layer, Schema } from 'effect'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  Cookies,
  type DiscoveredApp,
  type DiscoveredService,
  type GeneratedServiceShape,
  type RpcWrap,
  serviceLayer,
  start,
} from '../index'

// A build-time service: counts the builds of its Layer.
class Store extends Context.Service<Store, { readonly build: number }>()('Store') {}
// A service only the `wrap` provides, read from the request's cookie.
class Viewer extends Context.Service<Viewer, string>()('Viewer') {}
class Missing extends Schema.TaggedError<Missing>()('Missing', { id: Schema.String }) {}

let builds = 0
const StoreLive = Layer.effect(
  Store,
  Effect.sync(() => ({ build: ++builds })),
)

const methods = {
  whoami: (): Effect.Effect<string, never, Store | Viewer> =>
    Effect.gen(function* () {
      return `${yield* Viewer} ${(yield* Store).build}`
    }),
  find: ({ id }: { readonly id: string }): Effect.Effect<string, Missing> => Effect.fail(new Missing({ id })),
  boom: (): Effect.Effect<string, string> => Effect.fail('boom'),
  save: ({ id, note }: { readonly id: string; readonly note: { readonly text: string } }) =>
    Effect.flatMap(Cookies, (c) => Effect.as(Effect.orDie(c.set('saved', `${id}-${note.text}`)), 'ok')),
}
class Comments extends Context.Service<Comments, GeneratedServiceShape<typeof methods>>()('Comments') {}

const wrap: RpcWrap = (next) =>
  Effect.flatMap(Cookies, (cookies) => Effect.provideService(next, Viewer, cookies.get('session') ?? 'anonymous'))

const comments: DiscoveredService = {
  entry: {
    tag: Comments,
    methods: {
      whoami: { input: Schema.Void, success: Schema.String },
      find: { input: Schema.Struct({ id: Schema.String }), success: Schema.String, error: Missing },
      boom: { input: Schema.Void, success: Schema.String },
      save: {
        input: Schema.Struct({ id: Schema.String, note: Schema.Struct({ text: Schema.String }) }),
        success: Schema.String,
      },
    },
  },
  layer: serviceLayer(Comments, methods, wrap),
}

const whoami = loader(
  'whoami',
  Schema.String,
  Effect.flatMap(Comments, (c) => c.whoami()),
)

const discovered: { app: DiscoveredApp } = {
  app: {
    controllers: [],
    router: router({
      table: routes({ home: '/' }),
      pages: { home: { loaders: [whoami], render: () => Effect.map(useLoader(whoami), (s) => el('p', {}, s)) } },
      notFound: () => Effect.succeed(el('p', {}, 'missing')),
    }),
    layer: StoreLive,
    services: [comments],
  },
}
// Read when `start` loads the app, on its first request.
vi.mock('../discovered', () => ({
  get default() {
    return discovered.app
  },
}))

const origin = 'http://x.test'
const call = (
  app: { fetch: (r: Request) => Promise<Response> },
  id: string,
  body?: string,
  headers: Record<string, string> = {},
) => app.fetch(new Request(`${origin}/_sleek/fn/${id}`, { method: 'POST', body, headers: { origin, ...headers } }))

let logged: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  builds = 0
  logged = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => logged.mockRestore())

describe('the generated implementation Layer', () => {
  it('build services resolve once, request services and the wrap per call', async () => {
    const app = start()
    const answers = [
      await (await call(app, 'Comments.whoami', undefined, { cookie: 'session=alice' })).json(),
      await (await call(app, 'Comments.whoami', undefined, { cookie: 'session=bob' })).json(),
    ]
    expect([answers, builds]).toEqual([
      [
        { _tag: 'Success', value: 'alice 1' },
        { _tag: 'Success', value: 'bob 1' },
      ],
      1,
    ])
  })

  it("an in-process call from a page's loader runs inside the wrap", async () => {
    const res = await start().fetch(new Request(`${origin}/`, { headers: { cookie: 'session=carol' } }))
    expect(await res.text()).toContain('<p>carol 1</p>')
  })

  it('a typed error crosses the wire as the Exit failure', async () => {
    const res = await call(start(), 'Comments.find', '{"id":"x"}')
    expect([res.status, await res.json()]).toEqual([200, { _tag: 'Failure', error: { _tag: 'Missing', id: 'x' } }])
  })

  it('an undeclared failure is logged and answers an empty 500', async () => {
    const res = await call(start(), 'Comments.boom')
    expect([res.status, await res.text(), logged.mock.calls.length]).toEqual([500, '', 1])
  })
})

describe('the registry passed to start', () => {
  it('the generated entry listed in services registers once', async () => {
    const res = await call(start({ services: [comments.entry] }), 'Comments.find', '{"id":"y"}')
    expect(res.status).toBe(200)
  })
})

describe('the wire', () => {
  it.each([
    ['https://other.test', 'Comments.find', 403],
    // An unknown id is refused cross-origin before its lookup, so the answer names no id.
    ['https://other.test', 'Comments.unknown', 403],
    [origin, 'Comments.unknown', 404],
  ])('only the same origin may call: %s calling %s answers %i', async (from, id, status) => {
    const res = await call(start(), id, '{"id":"z"}', { origin: from })
    expect([res.status, await res.text()]).toEqual([status, ''])
  })

  it('a body past 1 MiB answers 413', async () => {
    const res = await call(start(), 'Comments.find', JSON.stringify({ id: 'x'.repeat(1024 * 1024) }))
    expect(res.status).toBe(413)
  })
})

describe('forms without JavaScript', () => {
  const post = (id: string, fields: string, headers: Record<string, string> = {}) =>
    start().fetch(
      new Request(`${origin}/_sleek/form/${id}`, {
        method: 'POST',
        body: fields,
        headers: {
          origin,
          referer: `${origin}/edit?x=1`,
          'content-type': 'application/x-www-form-urlencoded',
          ...headers,
        },
      }),
    )
  const answer = async (res: Response) => [res.status, res.headers.get('location'), res.headers.getSetCookie()]

  it('posts the fields (a[b] nested) as the input, then goes to _next with the cookies the method set', async () => {
    expect(await answer(await post('Comments.save', 'id=a&note%5Btext%5D=hi&_next=%2Fdone'))).toEqual([
      303,
      '/done',
      ['saved=a-hi'],
    ])
  })

  it('a declared failure or undecodable input goes back with its tag; back is the Referer on this origin', async () => {
    expect(await answer(await post('Comments.find', 'id=z&_next=/done'))).toEqual([303, '/edit?x=1&error=Missing', []])
    expect(await answer(await post('Comments.save', 'note%5Btext%5D=hi'))).toEqual([
      303,
      '/edit?x=1&error=DecodeError',
      [],
    ])
    const elsewhere = await post('Comments.find', 'id=z', { referer: 'https://other.test/x' })
    expect(await answer(elsewhere)).toEqual([303, '/?error=Missing', []])
  })

  it('_next must be a path on this origin', async () => {
    for (const next of ['//evil.test/x', 'https://evil.test/x', `${origin}//evil.test`, '/\\evil.test'])
      expect(
        (await post('Comments.save', `id=a&note%5Btext%5D=b&_next=${encodeURIComponent(next)}`)).headers.get(
          'location',
        ),
      ).toBe('/edit?x=1')
  })

  it('refuses another origin, another method, and an unknown id', async () => {
    expect((await post('Comments.save', 'id=a', { origin: 'https://other.test' })).status).toBe(403)
    expect((await start().fetch(new Request(`${origin}/_sleek/form/Comments.save`))).status).toBe(405)
    expect((await post('Comments.nope', 'id=a')).status).toBe(404)
  })
})
