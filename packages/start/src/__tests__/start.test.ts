import { loader, router, routes, useLoader } from '@sleekstack/router'
import { el } from '@sleekstack/ui'
import { Context, Effect, Exit, Layer, Schema } from 'effect'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clientAddress,
  type ControllerEntry,
  defaultContentSecurityPolicy,
  Cookies,
  type DiscoveredApp,
  InvalidCookie,
  InvalidStatus,
  Request as RequestTag,
  ResponseStatus,
  start,
} from '../index'
import { requestServices } from '../services'

class Greeting extends Context.Tag('Greeting')<Greeting, string>() {}

const greeted = loader('greeted', Schema.String, Greeting)

const pages = router({
  table: routes({ home: '/', boom: '/boom' }),
  pages: {
    home: { loaders: [greeted], render: () => Effect.map(useLoader(greeted), (g) => el('p', {}, g)) },
    boom: { render: () => Effect.die(new Error('page secret')) },
  },
  notFound: () => Effect.succeed(el('p', {}, 'missing')),
})

const cookies: ControllerEntry = {
  route: 'cookies',
  pattern: '/cookies',
  options: [],
  methods: {
    POST: {
      run: () =>
        Effect.gen(function* () {
          const jar = yield* Cookies
          yield* jar.set('session', 'abc', { path: '/', httpOnly: true, sameSite: 'Lax' })
          yield* jar.set('session', 'admin', { path: '/admin' })
          yield* jar.delete('old')
          const req = yield* RequestTag
          return new Response(`${req.method} ${jar.get('session')} ${jar.get('old')} ${jar.get('keep')}`)
        }),
    },
    PUT: {
      run: () =>
        Effect.gen(function* () {
          yield* (yield* Cookies).set('mark', '1')
          return yield* Effect.die(new Error('controller secret'))
        }),
    },
  },
}

const echo: ControllerEntry = {
  route: 'api/echo',
  pattern: '/api/echo',
  options: [],
  methods: { POST: { run: (input: { body: unknown }) => Effect.succeed(input.body), body: Schema.Unknown } },
}

const discovered: { app: DiscoveredApp } = {
  app: { controllers: [cookies, echo], router: pages, layer: Layer.succeed(Greeting, 'hello') },
}
// Read when `start` loads the app, on its first request.
vi.mock('../discovered', () => ({
  get default() {
    return discovered.app
  },
}))

const server = start()
const call = (path: string, init: RequestInit = {}) => server.fetch(new Request(`http://x.test${path}`, init))

let logged: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  logged = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
  vi.unstubAllEnvs()
})

describe('pages', () => {
  it("a path no Controller matches is the router's page, with the Layer Files' services", async () => {
    const res = await call('/')
    expect([res.status, await res.text()]).toEqual([200, expect.stringContaining('<p>hello</p>')])
  })

  it("an unmatched path is the router's not-found page with 404", async () => {
    const res = await call('/nope')
    expect([res.status, await res.text()]).toEqual([404, expect.stringContaining('<p>missing</p>')])
  })

  it('an explicit router wins over the discovered one', async () => {
    const other = router({
      table: routes({ home: '/' }),
      pages: { home: { render: () => Effect.succeed(el('p', {}, 'explicit')) } },
      notFound: () => Effect.succeed(el('p', {}, 'missing')),
    })
    expect(await (await start({ router: other }).fetch(new Request('http://x.test/'))).text()).toContain('explicit')
  })
})

describe('defects', () => {
  it.each([
    ['a throwing page', '/boom', {}, 'page secret'],
    ['a throwing Controller', '/cookies', { method: 'PUT' }, 'controller secret'],
  ])('%s is logged and answers an empty 500', async (_, path, init, secret) => {
    vi.stubEnv('NODE_ENV', 'production')
    const res = await call(path, init)
    expect([res.status, await res.text()]).toEqual([500, ''])
    expect(logged.mock.calls.flat().map(String).join()).toContain(secret)
  })

  it('cookies staged before a defect still reach the 500', async () => {
    const res = await call('/cookies', { method: 'PUT' })
    expect([res.status, res.headers.getSetCookie()]).toEqual([500, ['mark=1']])
  })
})

describe('request logs', () => {
  it('each request is logged at Info with its method, path and status', async () => {
    const info = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await call('/')
      await call('/nope')
      const lines = info.mock.calls.flat().map(String).join('\n')
      expect(lines).toMatch(/level=INFO .*message="GET \/ 200" request=\d+ms/)
      expect(lines).toContain('GET /nope 404')
    } finally {
      info.mockRestore()
    }
  })
})

describe('request services', () => {
  it('cookie sets and deletes become Set-Cookie', async () => {
    const res = await call('/cookies', { method: 'POST', headers: { cookie: 'old=1; keep=2' } })
    expect(await res.text()).toBe('POST admin undefined 2')
    expect(res.headers.getSetCookie()).toEqual([
      'session=abc; Path=/; HttpOnly; SameSite=Lax',
      'session=admin; Path=/admin',
      'old=; Max-Age=0',
    ])
  })

  it.each([
    ['bad name', 'value', {}, 'name'],
    ['ok', 'semi;colon', {}, 'value'],
    ['ok', 'v', { path: '/; Domain=evil' }, 'path'],
    ['ok', 'v', { domain: 'a;b' }, 'domain'],
    ['ok', 'v', { domain: 'a b' }, 'domain'],
    ['ok', 'v', { domain: '' }, 'domain'],
    ['ok', 'v', { expires: new Date(NaN) }, 'expires'],
    ['ok', 'v', { maxAge: 1.5 }, 'maxAge'],
  ])('set(%j, %j, %j) is an InvalidCookie on its %s', async (name, value, options, part) => {
    const set = Effect.flatMap(Cookies, (c) => c.set(name, value, options))
    const exit = await Effect.runPromiseExit(Effect.provide(set, requestServices(new Request('http://x.test')).layer))
    expect(exit).toEqual(Exit.fail(new InvalidCookie({ name, part: part as InvalidCookie['part'] })))
  })

  it.each([199, 200, 599, 600, 200.5])(
    'ResponseStatus.set(%d) takes an integer from 200 to 599, else dies with InvalidStatus',
    async (n) => {
      const exit = await Effect.runPromiseExit(
        Effect.provide(ResponseStatus.set(n), requestServices(new Request('http://x.test')).layer),
      )
      expect(exit).toEqual(n === 200 || n === 599 ? Exit.void : Exit.die(new InvalidStatus({ status: n })))
    },
  )
})

describe('clientAddress', () => {
  it('is the last X-Forwarded-For entry, undefined without one or outside a request', async () => {
    const of = (headers: HeadersInit) =>
      Effect.runPromise(Effect.provide(clientAddress, requestServices(new Request('http://x.test', { headers })).layer))
    expect(await of({ 'x-forwarded-for': '6.6.6.6, 10.0.0.1' })).toBe('10.0.0.1')
    expect(await of({})).toBeUndefined()
    expect(await Effect.runPromise(clientAddress)).toBeUndefined()
  })
})

describe('security', () => {
  const secure = start({ cors: [{ path: '/api/', origin: '*' }], bodyLimit: 16 })
  const send = (path: string, init: RequestInit = {}) => secure.fetch(new Request(`http://x.test${path}`, init))
  const post = (path: string, headers: Record<string, string>, body = '"hi"') =>
    send(path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body })

  it('every answer carries the security headers; the CSP only in production', async () => {
    const dev = await send('/')
    expect(Object.fromEntries(dev.headers)).toMatchObject({
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'x-frame-options': 'DENY',
      'cross-origin-opener-policy': 'same-origin',
    })
    expect(dev.headers.has('content-security-policy')).toBe(false)
    vi.stubEnv('NODE_ENV', 'production')
    expect((await send('/nope')).headers.get('content-security-policy')).toBe(defaultContentSecurityPolicy)
    const custom = start({ contentSecurityPolicy: "default-src 'none'" })
    expect((await custom.fetch(new Request('https://x.test/'))).headers.get('content-security-policy')).toBe(
      "default-src 'none'",
    )
    expect((await custom.fetch(new Request('https://x.test/'))).headers.get('strict-transport-security')).toMatch(
      /max-age=/,
    )
  })

  it('refuses a cross-site write outside the CORS paths; a same-origin one and a non-browser one pass', async () => {
    expect((await post('/cookies', { 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    expect((await post('/cookies', { origin: 'https://evil.test' })).status).toBe(403)
    expect((await post('/cookies', { 'sec-fetch-site': 'same-origin' })).status).toBe(200)
    expect((await post('/cookies', { origin: 'http://x.test' })).status).toBe(200)
    expect((await post('/cookies', {})).status).toBe(200)
  })

  it('a CORS path answers the preflight and a cross-origin call', async () => {
    const pre = await send('/api/echo', {
      method: 'OPTIONS',
      headers: { origin: 'https://client.test', 'access-control-request-method': 'POST' },
    })
    expect([pre.status, pre.headers.get('access-control-allow-origin')]).toEqual([204, '*'])
    expect(pre.headers.get('access-control-allow-headers')).toBe('Content-Type, Authorization')
    const res = await post('/api/echo', { origin: 'https://client.test', 'sec-fetch-site': 'cross-site' })
    expect([res.status, res.headers.get('access-control-allow-origin'), await res.json()]).toEqual([200, '*', 'hi'])
  })

  it('a body past bodyLimit is 413', async () => {
    expect((await post('/api/echo', {}, JSON.stringify('x'.repeat(32)))).status).toBe(413)
  })
})
