import { decodeForm } from '../wire'
import { loader, redirect, router, routes, useLoader } from '@sleekstack/router'
import { el } from '@sleekstack/ui'
import { Context, Effect, Layer, Schema, SchemaGetter } from 'effect'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  Cookies,
  CheckedUpload,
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

const choices = vi.fn<(input: { text: string; count: number; checked: boolean }) => void>()
const Choice = Schema.Struct({
  text: Schema.String,
  count: Schema.String.check(Schema.isPattern(/^[+-]?[0-9]+$/)).pipe(
    Schema.decodeTo(Schema.NumberFromString.check(Schema.isInt())),
  ),
  checked: Schema.Literal('on').pipe(
    Schema.decodeTo(Schema.Boolean, {
      decode: SchemaGetter.transform(() => true),
      encode: SchemaGetter.transform(() => 'on' as const),
    }),
    Schema.withDecodingDefaultTypeKey(Effect.succeed(false)),
  ),
})
const methods = {
  attach: (input: typeof Choice.Type) => Effect.map(CheckedUpload, (file) => `${input.count}:${file?.name ?? '-'}`),
  choose: (input: typeof Choice.Type) => Effect.sync(() => choices(input)),
  move: ({ to }: { to: string }) => redirect(to),
  // A `function*` method: its errors and services are read from what it yields.
  *whoami() {
    return `${yield* Viewer} ${(yield* Store).build}`
  },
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
      attach: { input: Choice, success: Schema.String },
      choose: { input: Choice, success: Schema.Void },
      move: { input: Schema.Struct({ to: Schema.String }), success: Schema.Void },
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

it('binds checked files only to opted-in calls and decodes text through the registered schema', async () => {
  const read = vi.fn((request: Request) =>
    Effect.succeed({
      fields: new URLSearchParams('count=12&text=007'),
      upload: request.headers.has('selected')
        ? { name: 'a', data: Uint8Array.of(1), type: 'image/png', extension: 'png' }
        : undefined,
    }),
  )
  const app = start({
    multipart: { 'Comments.attach': { field: 'image', read } },
    formFeedback: {
      'Comments.attach': { path: '/edit', next: '/done', fields: [['image']], project: () => ({ issues: [] }) },
    },
  })
  const send = (path: string, headers = {}) =>
    app.fetch(
      new Request(origin + '/_sleek/' + path, {
        method: 'POST',
        headers: { origin, ...headers },
        body: new FormData(),
      }),
    )
  expect((await send('fn/Comments.attach', { origin: 'https://other.test' })).status).toBe(403)
  expect((await send('fn/Comments.choose')).status).toBe(415)
  expect((await call(app, 'Comments.attach', '{"image":{"data":[1]}}')).status).toBe(415)
  expect(read).not.toHaveBeenCalled()
  const [a, b] = await Promise.all([send('fn/Comments.attach', { selected: 'yes' }), send('fn/Comments.attach')])
  expect(await a.json()).toEqual({ _tag: 'Success', value: '12:a' })
  expect(await b.json()).toEqual({ _tag: 'Success', value: '12:-' })
  expect((await send('form/Comments.attach')).headers.get('location')).toBe('/done')
})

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

  it('builds private targets and proof cookie paths from a single configured Base, not submitted URLs', async () => {
    const app = start({
      bases: ['/de'],
      formFeedback: {
        'Comments.save': { path: '/edit', next: '/done', fields: [['id']], project: () => ({ issues: [] }) },
      },
    })
    for (const [query, base] of [
      ['?base=%2Fde', '/de'],
      ['', ''],
      ['?base=//evil.test', ''],
      ['?base=%2Fde%3Fx%3Dsecret', ''],
      ['?base=/de&base=/de', ''],
      ['?base=/de%2F..%2Fadmin', ''],
    ] as const) {
      const send = (fields: string) =>
        app.fetch(
          new Request(`${origin}/_sleek/form/Comments.save${query}`, {
            method: 'POST',
            headers: { origin },
            body: new URLSearchParams(fields),
          }),
        )
      const failed = await send('_next=/de&_next=//evil.test')
      expect(failed.status).toBe(303)
      expect(failed.headers.get('location')).toMatch(new RegExp(`^${base}/edit\\?attempt=[a-f0-9-]{36}$`))
      expect(failed.headers.getSetCookie().some((line) => line.includes(`Path=${base}/edit;`))).toBe(true)
      const saved = await send('id=a&note[text]=ok&_next=/de/other?secret')
      expect(saved.headers.get('location')).toBe(`${base}/done`)
    }
  })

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

  it('does not follow explicit external or ambiguous redirects', async () => {
    for (const to of ['https://evil.test', '//evil.test', '/\\evil.test', 'https://x.test//evil.test', '/%2fhost'])
      expect((await post('Comments.move', new URLSearchParams({ to }).toString())).headers.get('location')).toBe(
        '/edit?x=1',
      )
  })

  it('_next must be a path on this origin', async () => {
    for (const next of ['//evil.test/x', 'https://evil.test/x', `${origin}//evil.test`, '/\\evil.test'])
      expect(
        (await post('Comments.save', `id=a&note%5Btext%5D=b&_next=${encodeURIComponent(next)}`)).headers.get(
          'location',
        ),
      ).toBe('/edit?x=1')
  })

  it.each([
    ['&checked=on', true],
    ['', false],
  ] as const)('converts only the declared fields: %s', async (box, checked) => {
    choices.mockClear()
    const response = await post('Comments.choose', `text=007&count=12${box}`)
    expect(response.headers.get('location')).toBe('/edit?x=1')
    expect(choices.mock.calls).toEqual([[{ text: '007', count: 12, checked }]])
  })
  it.each([
    ['count=12x', 'count', 'invalid'],
    ['count=', 'count', 'blank'],
    ['', 'count', 'missing'],
    ['count=12&count=13', 'count', 'duplicate'],
    ['count=12&checked=maybe', 'checked', 'invalid'],
    ['count=9007199254740992', 'count', 'invalid'],
    ['count=1e2', 'count', 'invalid'],
    ['count=12&count[x]=1', 'count', 'invalid'],
    ['count[x]=1&count=12', 'count', 'invalid'],
    ['count=12&prototype=x', 'prototype', 'invalid'],
  ])('does not dispatch ambiguous or invalid choices: %s', async (fields, name, reason) => {
    choices.mockClear()
    const body = `text=007&${fields}`
    expect((await post('Comments.choose', body)).headers.get('location')).toBe('/edit?x=1&error=DecodeError')
    expect(choices).not.toHaveBeenCalled()
    expect(Effect.runSync(Effect.flip(decodeForm(Choice, new URLSearchParams(body))))).toEqual([
      { path: [name], reason },
    ])
  })

  it('retains the segments of unsafe paths and rejects reserved control subtrees', () => {
    const body = new URLSearchParams('note[constructor][key]=a&_next[path]=b')
    expect(Effect.runSync(Effect.flip(decodeForm(Choice, body)))).toEqual([
      { path: ['note', 'constructor', 'key'], reason: 'invalid' },
      { path: ['_next', 'path'], reason: 'invalid' },
    ])
  })

  it('reports all missing fields when a struct receives only controls', () => {
    const result = Effect.runSync(Effect.flip(decodeForm(Choice, new URLSearchParams('_next=/'))))
    expect(result).toEqual([
      { path: ['text'], reason: 'missing' },
      { path: ['count'], reason: 'missing' },
    ])
  })

  it('bounds forms and preserves void input', async () => {
    expect((await post('Comments.save', 'x'.repeat(1024 * 1024 + 1))).status).toBe(413)
    expect(await answer(await post('Comments.whoami', '_next=/done'))).toEqual([303, '/done', []])
  })

  it.each([
    'id=b',
    'id[x]=b',
    'note=b',
    'x[]=a',
    '[x]=a',
    'x[y]z=a',
    'constructor=a',
    'x[prototype]=b',
    '__proto__[x]=a',
  ])('rejects %s without calling save', async (extra) => {
    for (const body of [`id=a&note[text]=ok&${extra}`, `${extra}&id=a&note[text]=ok`])
      expect(await answer(await post('Comments.save', body))).toEqual([303, '/edit?x=1&error=DecodeError', []])
  })

  it('keeps distinct reasons and complete paths', () => {
    const schema = Schema.Struct({
      note: Schema.Struct({ text: Schema.NonEmptyString, kind: Schema.Literal('short'), id: Schema.String }),
    })
    const decode = (body: string) => Effect.runSync(Effect.flip(decodeForm(schema, new URLSearchParams(body))))
    expect(decode('note[text]=&note[kind]=bad')).toEqual([
      { path: ['note', 'text'], reason: 'blank' },
      { path: ['note', 'kind'], reason: 'invalid' },
      { path: ['note', 'id'], reason: 'missing' },
    ])
    expect(decode('note[text]=a&note[text]=b&note[text]=c')).toEqual([{ path: ['note', 'text'], reason: 'duplicate' }])
  })

  it('refuses another origin, another method, and an unknown id', async () => {
    expect((await post('Comments.save', 'id=a', { origin: 'https://other.test' })).status).toBe(403)
    expect((await start().fetch(new Request(`${origin}/_sleek/form/Comments.save`))).status).toBe(405)
    expect((await post('Comments.nope', 'id=a')).status).toBe(404)
  })
})

it('runs a `function*` method afresh each time its Effect runs, so a retry is not an exhausted generator', async () => {
  let runs = 0
  const counting = {
    *count() {
      return ++runs
    },
  }
  class Counter extends Context.Service<Counter, GeneratedServiceShape<typeof counting>>()('Counter') {}
  const twice = Effect.flatMap(Counter, (counter) => {
    const once = counter.count()
    return Effect.andThen(once, once)
  })
  expect(await Effect.runPromise(Effect.provide(twice, serviceLayer(Counter, counting)))).toBe(2)
})
