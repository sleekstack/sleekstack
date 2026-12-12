import { loader, router, routes, useLoader } from '@sleekstack/router'
import { el } from '@sleekstack/ui'
import { Context, Effect, Exit, Layer, Option, Schema } from 'effect'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  after,
  clientAddress,
  type ControllerEntry,
  defaultContentSecurityPolicy,
  Cookies,
  type DiscoveredApp,
  InvalidCookie,
  InvalidStatus,
  middleware,
  type PageStore,
  redirectResponse,
  Request as RequestTag,
  ResponseStatus,
  start,
} from '../index'
import { requestServices } from '../services'

class Greeting extends Context.Service<Greeting, string>()('Greeting') {}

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

class Pages extends Context.Service<Pages, PageStore>()('Pages') {}
const kept = new Map<string, { readonly value: string; readonly tags: ReadonlyArray<string> }>()
const pageStore: PageStore = {
  get: (key) => Effect.sync(() => Option.fromNullishOr(kept.get(key)?.value)),
  set: (key, value, _ttl, tags) => Effect.sync(() => void kept.set(key, { value, tags })),
}

const discovered: { app: DiscoveredApp } = {
  app: {
    controllers: [cookies, echo],
    router: pages,
    layer: Layer.merge(Layer.succeed(Greeting, 'hello'), Layer.succeed(Pages, pageStore)),
  },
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

describe('after', () => {
  it('runs the work once the response is ready, with the services it was called with; a failure is only logged', async () => {
    const log: string[] = []
    const later = router({
      table: routes({ home: '/' }),
      pages: {
        home: {
          render: () =>
            Effect.gen(function* () {
              yield* after(Effect.map(Greeting, (g) => void log.push(`after ${g}`)))
              yield* after(Effect.fail('boom'))
              log.push('render')
              return el('p', {}, 'page')
            }),
        },
      },
      notFound: () => Effect.succeed(el('p', {}, 'missing')),
    })
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await start({ router: later }).fetch(new Request('http://x.test/'))
    expect([res.status, log]).toEqual([200, ['render']])
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(log).toEqual(['render', 'after hello'])
    errors.mockRestore()
  })

  it('starts at once outside a request', async () => {
    let ran = false
    await Effect.runPromise(after(Effect.sync(() => void (ran = true))))
    await new Promise((resolve) => setTimeout(resolve))
    expect(ran).toBe(true)
  })
})

describe('middleware', () => {
  // Reads a cookie through the request's services: `gate=closed` is answered here, `/old` routes `/`, and every other
  // answer gets a header.
  const gated = middleware((request) =>
    Effect.map(Cookies, (cookies) =>
      cookies.get('gate') === 'closed'
        ? redirectResponse('/login')
        : new URL(request.url).pathname === '/old'
          ? { rewrite: '/?middleware=1&source=old', headers: { 'x-routed': 'rewritten' } }
          : { headers: { 'x-routed': 'as-is' } },
    ),
  )
  const app = start({ middleware: gated })
  const get = (path: string, cookie = '') =>
    app.fetch(new Request(`http://x.test${path}`, { headers: cookie ? { cookie } : {} }))

  it('answers before routing, rewrites the routed path, and adds headers to whatever answers', async () => {
    const closed = await get('/', 'gate=closed')
    expect([closed.status, closed.headers.get('location')]).toEqual([302, '/login'])
    const old = await get('/old')
    const html = await old.text()
    expect([old.status, old.headers.get('x-routed'), old.headers.get('location')]).toEqual([200, 'rewritten', null])
    expect(html).toContain('<template data-sleek-rewrite="%2F%3Fmiddleware%3D1%26source%3Dold" data-sleek-base=""></template>')
    expect(html).toContain('<p>hello</p>')
    const missing = await get('/nope')
    expect([missing.status, missing.headers.get('x-routed')]).toEqual([404, 'as-is'])
  })

  it("the discovered app's middleware runs when start is given none", async () => {
    discovered.app = { ...discovered.app, middleware: () => Effect.succeed(redirectResponse('/elsewhere', 307)) }
    try {
      const res = await start().fetch(new Request('http://x.test/'))
      expect([res.status, res.headers.get('location')]).toEqual([307, '/elsewhere'])
    } finally {
      discovered.app = { ...discovered.app, middleware: undefined }
    }
  })
})

describe('page cache', () => {
  let renders = 0
  const shared = router({
    table: routes({ shared: '/shared', flash: '/flash', own: '/own', tag: '/tag/:tag' }),
    pages: {
      shared: {
        revalidate: 60,
        render: () => Effect.map(Cookies, (c) => el('p', {}, `render ${++renders} for ${c.get('who') ?? 'nobody'}`)),
      },
      flash: {
        revalidate: 60,
        render: () => Effect.flatMap(Cookies, (c) => Effect.as(c.set('seen', '1'), el('p', {}, 'flash'))),
      },
      own: { render: () => Effect.succeed(el('p', {}, `own ${++renders}`)) },
      tag: {
        staticParams: Effect.succeed([{ tag: 'a' }, { tag: 'b c' }]),
        render: () => Effect.succeed(el('p', {}, `tag ${++renders}`)),
      },
    },
    notFound: () => Effect.succeed(el('p', {}, 'missing')),
  })
  const app = start({ router: shared, pageCache: { cache: Pages, sessions: ['sid'] }, bases: ['/de'] })
  const get = async (path: string, cookie = '') => {
    const res = await app.fetch(new Request(`http://x.test${path}`, { headers: cookie ? { cookie } : {} }))
    return { cacheControl: res.headers.get('cache-control'), text: /<p>(.*)<\/p>/.exec(await res.text())?.[1] }
  }

  it('signed-out visitors share one render made without cookies; a session gets its own, private and never kept', async () => {
    expect(await get('/shared', 'who=ann')).toEqual({ cacheControl: null, text: 'render 1 for nobody' })
    expect(await get('/shared')).toEqual({ cacheControl: null, text: 'render 1 for nobody' })
    expect(await get('/shared', 'sid=1; who=bob')).toEqual({
      cacheControl: 'private, no-store',
      text: 'render 2 for bob',
    })
    expect(await get('/shared')).toEqual({ cacheControl: null, text: 'render 1 for nobody' })
    expect(kept.get('page:/shared')?.tags).toEqual(['page', 'page:/shared'])
  })

  it('keeps a page under a base apart, tagged with its path without the base', async () => {
    expect((await get('/de/shared')).text).toMatch(/^render \d+ for nobody$/)
    expect(kept.get('page:/de/shared')?.tags).toEqual(['page', 'page:/shared'])
    expect((await get('/de/missing')).text).toBe('missing')
  })

  it('adds the rewrite target to a shared page only when serving its alias', async () => {
    const aliased = start({
      router: shared,
      pageCache: { cache: Pages, sessions: ['sid'] },
      bases: ['/de'],
      rewrites: [{ source: '/alias', destination: '/de/shared' }],
    })
    const getHtml = async (path: string) => (await aliased.fetch(new Request(`http://x.test${path}?ref=alias`))).text()
    const alias = await getHtml('/alias')
    const direct = await getHtml('/de/shared')
    expect(alias).toBe(
      '<template data-sleek-rewrite="%2Fshared%3Fref%3Dalias" data-sleek-base="%2Fde"></template>' + direct,
    )
    expect(direct).not.toContain('data-sleek-rewrite')
    expect(await getHtml('/alias')).toBe(alias)
  })

  it('keeps no page that sets a cookie or has no revalidate', async () => {
    await get('/flash')
    await get('/own')
    expect([kept.has('page:/flash'), kept.has('page:/own')]).toEqual([false, false])
  })

  it('prerender renders each staticParams path signed out, replacing what was kept', async () => {
    expect(await app.prerender('http://x.test')).toEqual(['/tag/a', '/tag/b%20c'])
    const first = await get('/tag/a')
    expect(await app.prerender('http://x.test')).toHaveLength(2)
    expect((await get('/tag/a')).text).not.toBe(first.text)
    expect(kept.has('page:/tag/b%20c')).toBe(true)
  })
})

describe('redirects, rewrites and headers', () => {
  const app = start({
    redirects: [
      { source: '/articles/:slug', destination: '/article/:slug', permanent: true },
      { source: '/docs/*rest', destination: '/guide/*rest' },
    ],
    rewrites: [{ source: '/home', destination: '/' }],
    headers: [
      { source: '/articles/:slug', headers: { 'x-moved': 'yes' } },
      { source: '/home', headers: { 'x-a': '1', 'x-b': '1' } },
      { source: '/home', headers: { 'x-b': '2' } },
    ],
    // Sees the rewritten path.
    middleware: (request) => Effect.succeed({ headers: { 'x-seen': new URL(request.url).pathname } }),
  })
  const get = (path: string) => app.fetch(new Request(`http://x.test${path}`))

  it('redirects with the params and query string, permanent or not, before middleware, with its headers', async () => {
    const moved = await get('/articles/a%20b?ref=1')
    expect([
      moved.status,
      moved.headers.get('location'),
      moved.headers.get('x-moved'),
      moved.headers.get('x-seen'),
    ]).toEqual([308, '/article/a%20b?ref=1', 'yes', null])
    const docs = await get('/docs/a/b%20c')
    expect([docs.status, docs.headers.get('location')]).toEqual([307, '/guide/a/b%20c'])
  })

  it('rewrites before middleware, which sees the new path; header rules merge, later ones winning', async () => {
    const home = await get('/home?ref=%2F&slot=1')
    const html = await home.text()
    expect([home.status, home.headers.get('x-seen'), home.headers.get('location')]).toEqual([200, '/', null])
    expect(html).toContain('<template data-sleek-rewrite="%2F%3Fref%3D%252F%26slot%3D1" data-sleek-base=""></template>')
    expect(html).toContain('<p>hello</p>')
    expect([home.headers.get('x-a'), home.headers.get('x-b')]).toEqual(['1', '2'])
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

  it.each([
    ['a throwing page', '/boom', {}, 'page secret'],
    ['a throwing Controller', '/cookies', { method: 'PUT' }, 'controller secret'],
  ])("%s shows the dev server's error page to a browser, as a page", async (_, path, init, secret) => {
    const key = Symbol.for('@sleekstack/start/devErrorPage')
    const shown: unknown[] = []
    Object.assign(globalThis, { [key]: (error: unknown) => (shown.push(error), `<p>${(error as Error).message}</p>`) })
    try {
      const res = await call(path, { ...init, headers: { accept: 'text/html' } })
      expect([res.status, res.headers.get('x-sleek-head'), await res.text()]).toEqual([500, '', `<p>${secret}</p>`])
      expect(shown).toEqual([expect.objectContaining({ message: secret })])
    } finally {
      delete (globalThis as Record<symbol, unknown>)[key]
    }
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
      expect(lines).toMatch(/INFO .*request=\d+ms:\nGET \/ 200/)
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

  it('a CORS path with listed origins refuses a cross-site write from any other origin', async () => {
    const listed = start({ cors: [{ path: '/api/', origin: ['https://client.test'], credentials: true }] })
    const write = (origin: string) =>
      listed.fetch(
        new Request('http://x.test/api/echo', {
          method: 'POST',
          headers: { origin, 'sec-fetch-site': 'cross-site', 'content-type': 'application/json' },
          body: '"hi"',
        }),
      )
    expect([(await write('https://client.test')).status, (await write('https://evil.test')).status]).toEqual([200, 403])
  })

  it('a body past bodyLimit is 413', async () => {
    expect((await post('/api/echo', {}, JSON.stringify('x'.repeat(32)))).status).toBe(413)
  })
})
