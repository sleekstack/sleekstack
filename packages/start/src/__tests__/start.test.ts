import { loader, Locale, notFound, onPageShown, redirect, router, routes, useLoader } from '@sleekstack/router'
import { runEffect } from '@sleekstack/runtime'
import { el } from '@sleekstack/ui'
import { TestClock } from 'effect/testing'
import { ConfigProvider, Context, Effect, Exit, Layer, Option, Schema } from 'effect'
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
  NotFoundPage,
  type PageStore,
  redirectResponse,
  Request as RequestTag,
  ResponseStatus,
  resolvePublicValues,
  start,
} from '../index'
import { requestServices } from '../services'
import { formFeedback, PublicOrigin } from '../client'

it('validates locale domains and normalizes German pages before redirect rules', async () => {
  const app = start({
    localeDomains: { en: 'https://en.test', de: 'https://DE.test:443/' },
    bases: ['/de'],
    redirects: [{ source: '/de/article/:slug', destination: '/wrong' }],
  })
  for (const method of ['GET', 'HEAD']) {
    for (const host of ['en.test', 'de.test', 'unknown.test']) {
      const res = await app.fetch(new Request(`https://${host}/de/article/test?a=1&a=2`, { method }))
      const unknown = host === 'unknown.test'
      expect(res.status).toBe(unknown ? 400 : 308)
      expect(res.headers.get('location')).toBe(unknown ? null : 'https://de.test/article/test?a=1&a=2')
    }
  }
  for (const path of ['/de/de', '/de/de/a', '/de//other.test', '/de/%2fother.test', '/de/%64e/test']) {
    expect((await app.fetch(new Request('https://en.test' + path))).status).toBe(400)
  }
  for (const path of ['/details', '/en/article/test']) {
    expect((await app.fetch(new Request('https://en.test' + path))).headers.has('location')).toBe(false)
  }
  const conflict = await app.fetch(new Request('https://en.test/de', { headers: { host: 'de.test' } }))
  expect([conflict.status, conflict.headers.get('location')]).toEqual([400, null])
  const write = await app.fetch(
    new Request('https://en.test/de', { method: 'POST', headers: { origin: 'https://de.test' } }),
  )
  expect(write.status).toBe(403)
})

describe('runtime public values', () => {
  const declarations = {
    PUBLIC_SITE: { build: 'https://build.test', schema: PublicOrigin },
    PUBLIC_OTHER: { build: 'default', schema: Schema.String },
  }
  const resolve = () =>
    resolvePublicValues(declarations, 'PUBLIC_SITE').pipe(
      Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnv({ preserveEmptyStrings: true })),
    )
  afterEach(() => vi.unstubAllEnvs())
  it('keeps build values for an empty selection even with invalid runtime values', () => {
    vi.stubEnv('SLEEK_RUNTIME_PUBLIC', '  ')
    vi.stubEnv('PUBLIC_SITE', 'not an origin')
    vi.stubEnv('SLEEK_PUBLIC_ORIGIN', undefined)
    expect(Effect.runSync(resolve())).toEqual({
      values: { PUBLIC_SITE: 'https://build.test', PUBLIC_OTHER: 'default' },
      transfer: {},
    })
  })
  it('only reads selected names and freezes both records', () => {
    vi.stubEnv('SLEEK_RUNTIME_PUBLIC', ' PUBLIC_SITE, PUBLIC_SITE ')
    vi.stubEnv('PUBLIC_SITE', 'https://EAST.test:443/')
    vi.stubEnv('PUBLIC_OTHER', 'unselected')
    vi.stubEnv('SLEEK_PUBLIC_ORIGIN', 'https://east.test')
    const snapshot = Effect.runSync(resolve())
    expect(snapshot.values).toEqual({ PUBLIC_SITE: 'https://east.test', PUBLIC_OTHER: 'default' })
    expect(snapshot.transfer).toEqual({ PUBLIC_SITE: 'https://east.test' })
    expect([snapshot, snapshot.values, snapshot.transfer].every(Object.isFrozen)).toBe(true)
  })
  it.each<[string, string, string?]>([
    ['SECRET', 'not-public'],
    ['PUBLIC_UNKNOWN', 'undeclared'],
    ['PUBLIC_SITE,,PUBLIC_OTHER', 'invalid'],
    ['PUBLIC_SITE', 'missing'],
    ['PUBLIC_SITE', 'invalid', ''],
    ...[
      'https://user:secret@test',
      'https://test/p',
      'https://test?',
      'https://test#',
      'https://test\\path',
      ' https://test',
      'ftp://test',
    ].map((value): [string, string, string] => ['PUBLIC_SITE', 'invalid', value]),
    ['PUBLIC_SITE', 'conflicting-origin', 'https://west.test'],
  ])('rejects %s (%s) without parser input', (selection, reason, value) => {
    vi.stubEnv('SLEEK_RUNTIME_PUBLIC', selection)
    vi.stubEnv('PUBLIC_SITE', value)
    vi.stubEnv('SLEEK_PUBLIC_ORIGIN', 'https://east.test')
    const error = Effect.runSync(Effect.flip(resolve()))
    expect(error.reason).toBe(reason)
    expect(error.key).toBe(selection?.includes(',') ? 'SLEEK_RUNTIME_PUBLIC' : selection)
    if (value) expect(JSON.stringify(error)).not.toContain(value)
  })
})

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

const hidden: ControllerEntry = {
  route: 'hidden',
  pattern: '/hidden',
  options: [],
  methods: { GET: { run: () => Effect.fail(new NotFoundPage()) } },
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
    controllers: [cookies, echo, hidden],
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

describe('private form returns', () => {
  class Taken extends Schema.TaggedError<Taken>()('Taken', { secret: Schema.String }) {}
  class Signup extends Context.Service<Signup, { save: (input: { name: string }) => Effect.Effect<void, Taken> }>()(
    'Signup',
  ) {}
  const original = discovered.app
  beforeEach(() => {
    discovered.app = {
      ...original,
      layer: Layer.merge(
        original.layer!,
        Layer.succeed(Signup, {
          save: ({ name }) => (name === 'free' ? Effect.void : Effect.fail(new Taken({ secret: name }))),
        }),
      ),
    }
  })
  afterEach(() => {
    discovered.app = original
  })
  const joinRouter = router({
    table: routes({ join: '/join' }),
    pages: {
      join: {
        render: () =>
          Effect.gen(function* () {
            const value = yield* formFeedback('Signup.save')
            const other = yield* formFeedback('Signup.other')
            return el('p', {}, `${value?.issues[0]?.reason ?? value?.reason ?? 'clean'}:${other === undefined}`)
          }),
      },
    },
    notFound: () => Effect.succeed(el('p', {}, 'missing')),
  })
  const make = () =>
    start({
      services: [
        {
          tag: Signup,
          methods: { save: { input: Schema.Struct({ name: Schema.String }), success: Schema.Void, error: Taken } },
        },
      ],
      formFeedback: {
        'Signup.save': {
          path: '/join',
          next: '/',
          fields: [['name']],
          project: (e) => ({ issues: e instanceof Taken ? [{ path: ['name'], reason: 'taken' }] : [] }),
        },
      },
      router: joinRouter,
    })
  const post = async (app: ReturnType<typeof make>, cookie = '', body = 'name=secret%40test&_next=//evil.test') => {
    const response = await app.fetch(
      new Request('https://x.test/_sleek/form/Signup.save', {
        method: 'POST',
        headers: { origin: 'https://x.test', referer: 'https://x.test/join?name=secret', cookie },
        body,
      }),
    )
    const proof = response.headers.getSetCookie()[0]!
    return { response, path: response.headers.get('location')!, cookie: proof?.split(';')[0] ?? '', proof }
  }
  const get = (app: ReturnType<typeof make>, path: string, cookie: string) =>
    app.fetch(new Request(`https://x.test${path}`, { headers: { cookie } }))
  it('keeps mismatches private and consumes only once under concurrent reads', async () => {
    const app = make()
    const { path, cookie } = await post(app)
    for (const response of [
      await get(app, path, ''),
      await get(app, path, cookie + 'x'),
      await get(app, path.replace('/join', '/other'), cookie),
      await get(app, path + '&error=taken', cookie),
    ]) {
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      expect(await response.text()).not.toContain('taken:true')
    }
    const results = await Promise.all([get(app, path, cookie), get(app, path, cookie)])
    expect((await Promise.all(results.map((r) => r.text()))).filter((t) => t.includes('taken:true'))).toHaveLength(1)
    expect(await (await get(app, path, cookie)).text()).toContain('clean:true')
  })
  it('supersedes a previous proof on failure and success even if replayed', async () => {
    const app = make()
    const first = await post(app)
    const second = await post(app, first.cookie)
    expect(await (await get(app, first.path, first.cookie)).text()).toContain('clean:true')
    const done = await post(app, second.cookie, 'name=free&_next=https://evil.test')
    expect(done.path).toBe('/')
    expect(done.proof).toContain('Max-Age=0')
    expect(await (await get(app, second.path, second.cookie)).text()).toContain('clean:true')
  })
  it('expires after two minutes', async () => {
    const app = make()
    const { path, cookie } = await post(app)
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 120000)
    try {
      expect(await (await get(app, path, cookie)).text()).toContain('clean:true')
    } finally {
      now.mockRestore()
    }
  })
  it('evicts the oldest unconsumed attempt first', async () => {
    vi.stubEnv('LOG_LEVEL', 'off')
    const app = make()
    const first = await post(app)
    const second = await post(app)
    for (let i = 2; i <= 1024; i++) await post(app)
    expect(await (await get(app, first.path, first.cookie)).text()).toContain('clean:true')
    expect(await (await get(app, second.path, second.cookie)).text()).toContain('taken:true')
    // 1024 posts: about 2s alone, past the 5s default on a loaded CI runner.
  }, 30_000)
  it('uses a form refusal for unknown paths', async () => {
    const app = make()
    const { path, cookie } = await post(app, '', 'name=free&other=x&other=y')
    expect(await (await get(app, path, cookie)).text()).toContain('Failure:true')
  })
  it("takes the rule from the RPC File's options by method name, its fields from the input", async () => {
    const entry = {
      tag: Signup,
      methods: { save: { input: Schema.Struct({ name: Schema.String }), success: Schema.Void, error: Taken } },
    }
    const project = (e: unknown) => ({
      issues: e instanceof Taken ? [{ path: ['name'], reason: 'taken' as const }] : [],
    })
    const withOptions = (name: string) => {
      discovered.app = {
        ...discovered.app,
        services: [
          {
            entry,
            layer: Layer.empty as unknown as Layer.Layer<any, unknown, any>,
            options: { [name]: { formFeedback: { path: '/join', next: '/', project } } },
          },
        ],
      }
      const app = start({ router: joinRouter })
      return app
    }
    const app = withOptions('save')
    const { path, cookie } = await post(app)
    expect(path).toMatch(/^\/join\?attempt=/)
    expect(await (await get(app, path, cookie)).text()).toContain('taken:true')
    await expect(withOptions('missing').fetch(new Request('https://x.test/join'))).rejects.toThrow(
      'options name "missing", which Signup does not export',
    )
  })

  it('projects only the matching method and never echoes the submitted value', async () => {
    const app = make()
    const { response, path, cookie, proof } = await post(app)
    expect(response.status).toBe(303)
    expect(path).toMatch(/^\/join\?attempt=[\w-]+$/)
    expect(proof).toMatch(/Path=\/join; Max-Age=120; HttpOnly; Secure; SameSite=Lax/)
    expect(proof).not.toContain(path.split('=')[1])
    const page = await get(app, path, cookie)
    expect(page.headers.get('cache-control')).toBe('private, no-store')
    expect(page.headers.get('set-cookie')).toContain('Max-Age=0')
    const html = await page.text()
    expect(html).toContain('taken:true')
    expect(path + proof + html).not.toContain('secret')
  })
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

  it('a Controller that fails with NotFoundPage answers as a path without a page', async () => {
    const [hiddenRes, missing] = [await call('/hidden'), await call('/nope')]
    expect([hiddenRes.status, await hiddenRes.text()]).toEqual([missing.status, await missing.text()])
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

  it('queues shown work with the request before the response drains After-work', async () => {
    const log: string[] = []
    const render = () =>
      Effect.gen(function* () {
        yield* onPageShown(
          'visit',
          Effect.gen(function* () {
            log.push('shown')
            yield* after(Effect.fail('write failed'))
            yield* after(Effect.map(RequestTag, (request) => void log.push(request.url)))
          }),
        )
        log.push('render')
        return el('p', {}, 'readable')
      })
    const r = router({ table: routes({ home: '/' }), pages: { home: { render } }, notFound: render })
    const res = await start({ router: r }).fetch(new Request('http://x.test/'))
    expect(log).toEqual(['render', 'shown'])
    expect(await res.text()).toContain('readable')
    await vi.waitFor(() => expect(log).toEqual(['render', 'shown', 'http://x.test/']))
  })

  it('starts at once outside a request', async () => {
    let ran = false
    await Effect.runPromise(after(Effect.sync(() => void (ran = true))))
    await new Promise((resolve) => setTimeout(resolve))
    expect(ran).toBe(true)
  })
})

const recordRequest = () => {
  const seen: Array<[string, string, string, string | null, string]> = []
  const run = (request: Request, base = '') =>
    Effect.promise(async () => {
      seen.push([request.url, base, request.method, request.headers.get('x-input'), await request.text()])
      return new Response(null, { headers: { 'x-result': 'handler' } })
    })
  const send = (app: ReturnType<typeof start>, path: string, init?: RequestInit) =>
    app.fetch(new Request(`http://x.test${path}`, { redirect: 'manual', ...init }))
  return { seen, run, send }
}

describe('middleware', () => {
  it('matches the locale root but not /debug and keeps unrestricted headers on a miss', async () => {
    const read = vi.fn()
    const restricted = middleware(
      () =>
        Effect.map(Cookies, (cookies) => {
          read(cookies.get('session'))
          return new Response('root')
        }),
      { paths: ['/'] },
    )
    const app = start({
      bases: ['/de'],
      middleware: (request, base) =>
        Effect.map(restricted(request, base), (result) => result ?? { headers: { 'x-language': base || 'en' } }),
    })
    expect((await app.fetch(new Request('http://x.test/debug'))).headers.get('x-language')).toBe('en')
    expect(read).not.toHaveBeenCalled()
    expect(await (await app.fetch(new Request('http://x.test/de'))).text()).toBe('root')
    expect(read).toHaveBeenCalledOnce()
  })

  it('runs once on the complete routed path, after redirects and before routing', async () => {
    const { run, send, seen } = recordRequest()
    const app = start({
      bases: ['/de', '/de/editor'],
      redirects: [{ source: '/old', destination: '/settings' }],
      rewrites: [{ source: '/edit/:slug', destination: '/de/editor/:slug' }],
      headers: [{ source: '/edit/:slug', headers: { 'x-result': 'rule' } }],
      middleware: middleware(run, { paths: ['/settings', '/editor/:slug', '/editor/*rest'] }),
    })
    expect((await send(app, '/old')).status).toBe(307)
    await send(app, '/settings-old')
    await send(app, '/settings/more')
    await send(start({ middleware: middleware(run, { paths: [] }) }), '/settings')
    expect(seen).toEqual([])
    const response = await send(app, '/edit/a%20b?q=1', { method: 'POST', body: 'data', headers: { 'x-input': 'yes' } })
    expect(response.headers.get('x-result')).toBe('rule')
    await send(app, '/settings?from=feed')
    await send(start({ middleware: middleware(run) }), '/any')
    expect(seen).toEqual([
      ['http://x.test/de/editor/a%20b?q=1', '/de', 'POST', 'yes', 'data'],
      ['http://x.test/settings?from=feed', '', 'GET', null, ''],
      ['http://x.test/any', '', 'GET', null, ''],
    ])
  })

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
    expect(html).toContain(
      '<template data-sleek-rewrite="%2F%3Fmiddleware%3D1%26source%3Dold" data-sleek-base=""></template>',
    )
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
  it('rejects invalid stale durations during configuration', () => {
    for (const stale of [-1, NaN, Infinity, Number.MAX_SAFE_INTEGER, 0.0001]) {
      expect(() => start({ pageCache: { cache: Pages, sessions: [], stale } })).toThrow(/pageCache.stale/)
    }
  })
  const key = (path: string) =>
    JSON.stringify(['page:1', 'http://x.test', path.startsWith('/de/') ? 'de' : 'en', path, ''])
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
    expect(kept.get(key('/shared'))?.tags).toEqual(['page', 'page:/shared'])
  })

  it('keeps a page under a base apart, tagged with its path without the base', async () => {
    expect((await get('/de/shared')).text).toMatch(/^render \d+ for nobody$/)
    expect(kept.get(key('/de/shared'))?.tags).toEqual(['page', 'page:/shared'])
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
    expect([kept.has(key('/flash')), kept.has(key('/own'))]).toEqual([false, false])
  })

  it('prerender renders each staticParams path signed out, replacing what was kept', async () => {
    expect(await app.prerender('http://x.test')).toEqual(['/tag/a', '/tag/b%20c'])
    const first = await get('/tag/a')
    expect(await app.prerender('http://x.test')).toHaveLength(2)
    expect((await get('/tag/a')).text).not.toBe(first.text)
    expect(kept.has(key('/tag/b%20c'))).toBe(true)
  })
})

describe('versioned Shared pages', () => {
  const original = discovered.app
  beforeEach(() => {
    discovered.app = { ...original, layer: Layer.merge(original.layer!, TestClock.layer()) }
  })
  afterEach(() => {
    discovered.app = original
  })
  const advance = (seconds: number) => runEffect(TestClock.adjust(`${seconds} seconds`))
  const domains = { en: 'https://en.test', de: 'https://de.test' }
  const fixture = (stale?: number, omit: string[] = [], revalidate: number | false = 60, mapped = false) => {
    const tagsFor = new Map<string, readonly string[]>()
    const records = new Map<string, string>()
    const sequences = new Map<string, number>()
    const owners = new Map<string, string>()
    const calls = vi.fn()
    const requests: Request[] = []
    const releases = vi.fn()
    let next = 0
    const versions: Omit<Required<NonNullable<PageStore['pageVersions']>>, 'publish'> = {
      read: (variant, tags) =>
        Effect.sync(() => {
          calls('read', variant)
          tagsFor.set(variant, tags)
          const value = records.get(variant)
          return {
            copy: Option.fromNullishOr(value),
            revision: { variant, pathTag: tags[1]!, global: 0, path: 0, sequence: sequences.get(variant) ?? 0 },
            leaseExpiry: owners.has(variant) ? 200_000 : undefined,
          }
        }),
      commit: (key, revision, copy, owner) =>
        Effect.sync(() => {
          calls('commit', key)
          if (owner && owners.get(key) !== owner.token) return false
          if (revision.sequence !== (sequences.get(key) ?? 0)) return false
          sequences.set(key, revision.sequence + 1)
          records.set(key, copy.value)
          return true
        }),
      claim: (variant, revision) =>
        Effect.sync(() => {
          calls('claim', variant)
          if (owners.has(variant)) return { status: 'busy' as const }
          const token = String(++next)
          owners.set(variant, token)
          return { status: 'owned' as const, owner: { variant, revision, token, leaseExpiry: 90_000 } }
        }),
      renew: ({ variant, token }) => Effect.sync(() => owners.get(variant) === token),
      release: ({ variant, token }) =>
        Effect.sync(() => {
          if (owners.get(variant) === token) owners.delete(variant)
          releases(variant)
        }),
    }
    const store: PageStore = { ...pageStore, pageVersions: { ...versions } }
    for (const key of omit) Reflect.deleteProperty(store.pageVersions!, key)
    const control = { wait: Promise.resolve(), result: 'ok', interrupted: false, middleware: 'ok' }
    const edition = loader(
      'edition',
      Schema.String,
      Effect.gen(function* () {
        return `${yield* Locale}:${(yield* RequestTag).url}`
      }),
    )
    const route = {
      revalidate,
      loaders: mapped ? [edition] : [],
      render: () =>
        Effect.gen(function* () {
          requests.push(yield* RequestTag)
          const n = requests.length
          yield* Effect.promise(() => control.wait).pipe(
            Effect.onInterrupt(() =>
              Effect.sync(() => {
                control.interrupted = true
              }),
            ),
          )
          if (control.result === 'redirect') return yield* redirect('/tag')
          if (control.result === 'missing') return yield* notFound()
          if (control.result === 'cookie') yield* (yield* Cookies).set('test', 'bad')
          if (control.result === 'failure') return yield* Effect.die(new Error('private details'))
          const label = mapped ? yield* useLoader(edition) : ''
          return el('p', {}, `render ${n}${label}`)
        }),
    }
    const site = start({
      localeDomains: mapped ? domains : undefined,
      router: router({
        table: routes({ home: '/', tag: '/tag' }),
        pages: {
          home: { ...route, staticParams: Effect.succeed([{}]) },
          tag: route,
        },
        notFound: () => Effect.succeed(el('p', {}, 'missing')),
      }),
      bases: ['/de'],
      middleware: () =>
        Effect.gen(function* () {
          if (control.middleware === 'negotiated')
            return { privateResponse: true, headers: new Headers({ vary: 'Cookie' }) }
          if (control.middleware === 'redirect') return redirectResponse('/tag')
          if (control.middleware === 'cookie') yield* Effect.orDie((yield* Cookies).set('secret', '1'))
          return { headers: { 'cache-control': control.middleware === 'private' ? 'private' : 'public' } }
        }),
      headers: [{ source: '/', headers: { 'cache-control': 'public' } }],
      pageCache: {
        origin: mapped ? domains.en : undefined,
        stale,
        sessions: ['sid'],
        cache: Effect.sync(() => {
          calls('resolve')
          return store
        }),
      },
    })
    const get = (path = '/', cookie = 'pref=secret') =>
      site.fetch(
        new Request(new URL(path, 'https://x.test'), {
          headers: { cookie, authorization: 'secret', 'x-private': 'secret', ...(mapped ? {} : { host: 'evil.test' }) },
        }),
      )
    const text = async (path?: string) => (await get(path)).text()
    return { get, text, site, records, owners, requests, calls, control, releases, tagsFor, store }
  }

  it('isolates mapped HTML, Loader data and refresh by locale, origin and ordered search', async () => {
    const f = fixture(30, [], 60, true)
    f.records.set('/tag', 'legacy')
    const variants = ['', '?a=1&a=2', '?a=2&a=1'].flatMap((search) =>
      Object.entries(domains).map(([locale, origin]) => ({ locale, origin, search, url: `${origin}/tag${search}` })),
    )
    const check = (body: string, label: string) => {
      expect(body.split('<script')[0]).toContain(label.replaceAll('&', '&amp;'))
      const payload = JSON.parse(/data-sleek-hydrate[^>]*>(.*?)<\/script>/s.exec(body)![1]!)
      expect(payload.transfer.loaders[JSON.stringify(['edition', '/tag'])]).toBe(label)
    }
    for (const { locale, origin, search, url } of variants) {
      const body = await f.text(url)
      check(body, `${locale}:${url}`)
      const key = JSON.stringify(['page:1', origin, locale, '/tag', search])
      expect(f.tagsFor.get(key)).toEqual(['page', 'page:/tag'])
      expect(f.records.has(key)).toBe(true)
    }
    for (const { locale, url } of variants) check(await f.text(url), `${locale}:${url}`)
    expect(f.requests).toHaveLength(6)
    expect(f.calls).not.toHaveBeenCalledWith('read', '/tag')
    await advance(60)
    for (const { url } of variants) await f.text(url)
    await vi.waitFor(() => expect(f.releases).toHaveBeenCalledTimes(6))
    expect(
      f.requests
        .slice(6)
        .map((r) => r.url)
        .sort(),
    ).toEqual(variants.map((v) => v.url).sort())
    expect(f.requests.every((r) => [...r.headers].length === 0)).toBe(true)
    for (const { locale, url } of variants) check(await f.text(url), `${locale}:${url}`)
  })

  it('never resolves a mapped store for unknown origins or Sessions, or commits cookie-setting renders', async () => {
    const f = fixture(30, [], 60, true)
    expect((await f.get('https://other.test/')).status).toBe(400)
    for (const origin of ['https://other.test', 'https://en.test/path', 'https://name@de.test', 'not-an-origin']) {
      expect(await f.site.prerender(origin)).toEqual([])
    }
    for (const origin of Object.values(domains)) {
      const response = await f.get(origin, 'sid=one')
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      await response.text()
    }
    expect(f.calls).not.toHaveBeenCalled()
    f.control.result = 'cookie'
    for (const origin of Object.values(domains)) await f.text(origin)
    expect(f.records.size).toBe(0)
  })

  const localized = (omit: string[] = [], discoveryFails = false) => {
    const discovered = vi.fn()
    const rendered = vi.fn()
    const f = fixture(undefined, omit)
    const versions = f.store.pageVersions!
    const site = start({
      bases: ['/de', '/other'],
      pageCache: {
        origin: 'https://x.test',
        prerenderLocales: { en: '', de: '/de' },
        sessions: ['sid'],
        cache: Effect.succeed(f.store),
      },
      router: router({
        table: routes({ tag: '/tag/:tag' }),
        pages: {
          tag: {
            revalidate: 60,
            staticParams: discoveryFails
              ? Effect.fail('discovery failed')
              : Effect.map(RequestTag, (request) => {
                  discovered(request)
                  return [{ tag: 'b c' }, { tag: 'b c' }, { tag: 'empty' }]
                }),
            render: () =>
              Effect.map(RequestTag, (request) => {
                rendered(request)
                return el('p', {}, 'empty')
              }),
          },
        },
        notFound: () => Effect.succeed(el('p', {}, 'missing')),
      }),
    })
    return { ...f, site, discovered, rendered, versions }
  }

  it('selects once, stores distinct localized targets and reports only successful replacements', async () => {
    const f = localized(['claim', 'renew', 'release'])
    const commit = f.versions.commit
    vi.spyOn(f.versions, 'commit').mockImplementation((key, revision, copy) => {
      if (key.includes('/de/tag/empty')) return Effect.die('private diagnostics')
      if (key.includes('/de/tag/b')) return Effect.succeed(false)
      return commit(key, revision, copy)
    })
    await expect(f.site.prerender('https://other.test')).rejects.toThrow(/origin/)
    expect(f.discovered).not.toHaveBeenCalled()
    expect(await f.site.prerenderReport()).toEqual([
      { path: '/tag/b%20c', status: 'stored' },
      { path: '/de/tag/b%20c', status: 'failed', reason: 'invalidated' },
      { path: '/tag/empty', status: 'stored' },
      { path: '/de/tag/empty', status: 'failed', reason: 'store' },
    ])
    expect(f.discovered).toHaveBeenCalledOnce()
    expect(f.rendered).toHaveBeenCalledTimes(4)
    const requests = [...f.discovered.mock.calls, ...f.rendered.mock.calls].map(([request]) => request)
    expect(new Set(requests).size).toBe(5)
    for (const request of requests) expect([...request.headers]).toEqual([])
    expect([...f.tagsFor.values()].map((tags) => tags[1])).toEqual([
      'page:/tag/b%20c',
      'page:/tag/b%20c',
      'page:/tag/empty',
      'page:/tag/empty',
    ])
    expect(await f.site.prerender()).toEqual(['/tag/b%20c', '/tag/empty'])
    const entry = JSON.parse([...f.records.values()][0]!)
    expect(new Headers(entry.headers).get('content-language')).toBe('en')
    expect(entry.freshUntil - entry.completedAt).toBe(60_000)
  })

  it('distinguishes a discovery failure from an empty selection', async () => {
    const f = localized([], true)
    await expect(f.site.prerenderReport()).rejects.toBeDefined()
    expect(f.rendered).not.toHaveBeenCalled()
  })

  it.each(['read', 'commit'])('rejects localized preparation without %s', async (op) => {
    const f = localized([op])
    await expect(f.site.prerender()).rejects.toThrow(/pageVersions/)
    expect(f.rendered).not.toHaveBeenCalled()
  })

  it('prepares only the requested mapped origin for reuse', async () => {
    const f = fixture(30, [], 60, true)
    for (const [locale, origin] of Object.entries(domains)) {
      expect(await f.site.prerender(origin)).toEqual(['/'])
      expect(await f.text(origin)).toContain(`${locale}:${origin}/`)
    }
    expect(f.requests).toHaveLength(2)
  })

  it('supports base-only preparation, zero stale by default and blocking expiry', async () => {
    const f = fixture(undefined, ['claim', 'renew', 'release'])
    await f.site.prerender('https://x.test')
    expect(await f.text()).toContain('render 1')
    await advance(60)
    expect(await f.text()).toContain('render 2')
    expect(f.calls).not.toHaveBeenCalledWith('claim', expect.anything())
    await f.site.prerender('https://x.test')
    expect(f.requests).toHaveLength(3)
    expect(f.requests.every((request) => [...request.headers].length === 0)).toBe(true)
  })

  it.each(['claim', 'renew', 'release'])('rejects stale mode without %s before rendering', async (operation) => {
    const f = fixture(30, [operation])
    expect((await f.get()).status).toBe(500)
    expect(f.requests).toHaveLength(0)
    await expect(f.site.prerender()).rejects.toThrow(/pageCache.stale/)
  })

  it('keeps negotiated responses private without splitting the anonymous render by preference', async () => {
    const f = fixture(30)
    f.control.middleware = 'negotiated'
    for (const choice of ['de', 'en']) {
      const response = await f.get('/', `conduit_lang=${choice}`)
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      expect(await response.text()).toContain('render 1')
    }
    expect(f.requests).toHaveLength(1)
    expect([...f.requests[0]!.headers]).toEqual([])
  })

  it('never resolves a store for Sessions and protects the final merged headers', async () => {
    const f = fixture(30)
    expect((await f.get('/', 'sid=one')).headers.get('cache-control')).toBe('private, no-store')
    expect(f.calls).not.toHaveBeenCalled()
  })

  it('protects a Session even when Middleware answers before the Page', async () => {
    const f = fixture(30)
    f.control.middleware = 'redirect'
    const response = await f.get('/', 'sid=one')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(f.calls).not.toHaveBeenCalled()
  })

  it.each(['cookie', 'redirect', 'missing', 'failure'])(
    'never writes %s on miss or forced preparation',
    async (result) => {
      const f = fixture(30)
      f.control.result = result
      await f.text()
      const report = await f.site.prerenderReport('https://x.test')
      expect(report).toEqual([{ path: '/', status: 'failed', reason: result === 'cookie' ? 'cookie' : 'non-200' }])
      expect(f.calls).not.toHaveBeenCalledWith('commit', expect.anything())
      f.control.result = 'ok'
      expect(await f.text()).toContain('render 3')
      expect(f.records.size).toBe(1)
    },
  )

  it.each(['redirect', 'cookie', 'private'])('excludes Middleware %s from live and forced writes', async (kind) => {
    const f = fixture(30)
    f.control.middleware = kind
    await f.text()
    expect(await f.site.prerender('https://x.test')).toEqual([])
    expect(f.calls).not.toHaveBeenCalled()
  })

  it('returns the winner of competing cold renders instead of a superseded response', async () => {
    const f = fixture(30)
    let release!: () => void
    f.control.wait = new Promise<void>((resolve) => {
      release = resolve
    })
    const pending = f.text()
    await vi.waitFor(() => expect(f.requests).toHaveLength(1))
    f.control.wait = Promise.resolve()
    const winner = await f.text()
    release()
    expect(await pending).toBe(winner)
    expect(winner).toContain('render 2')
  })

  it('serves ten stale hits while one clean refresh runs and a second variant progresses', async () => {
    const f = fixture(30)
    const first = await f.text()
    await f.text('/tag')
    await advance(59)
    expect(await f.text()).toBe(first)
    expect(f.requests).toHaveLength(2)
    await advance(1)
    let release!: () => void
    f.control.wait = new Promise<void>((resolve) => {
      release = resolve
    })
    const hits = await Promise.all(Array.from({ length: 10 }, () => f.text()))
    expect(hits.every((body) => body === first)).toBe(true)
    await vi.waitFor(() => expect(f.requests).toHaveLength(3))
    expect([...f.requests[2]!.headers]).toEqual([])
    expect(f.requests[2]!.url).toBe('https://x.test/')
    f.control.wait = Promise.resolve()
    expect(await f.text('/tag')).toContain('render 2')
    await vi.waitFor(() => expect(f.releases).toHaveBeenCalledTimes(1))
    expect(await f.text('/tag')).toContain('render 4')
    await advance(5)
    release()
    await vi.waitFor(() => expect(f.releases).toHaveBeenCalledTimes(2))
    expect(await f.text()).toContain('render 3')
    expect(JSON.parse([...f.records.values()][0]!)).toMatchObject({
      completedAt: 65000,
      freshUntil: 125000,
      hardUntil: 155000,
    })
  })

  it('keeps the original deadlines after failure at 65, retries at 89 and joins at 90', async () => {
    const f = fixture(30)
    const first = await f.text()
    const original = [...f.records.values()]
    await advance(65)
    f.control.result = 'failure'
    expect(await f.text()).toBe(first)
    await vi.waitFor(() => expect(f.releases).toHaveBeenCalledTimes(1))
    expect([...f.records.values()]).toEqual(original)
    await advance(24)
    f.control.result = 'ok'
    let release!: () => void
    f.control.wait = new Promise<void>((resolve) => {
      release = resolve
    })
    expect(await f.text()).toBe(first)
    await vi.waitFor(() => expect(f.requests).toHaveLength(3))
    await advance(1)
    let finished = false
    const waiting = f.text().then((body) => {
      finished = true
      return body
    })
    await advance(1)
    expect(finished).toBe(false)
    expect(f.requests).toHaveLength(3)
    release()
    await vi.waitFor(() => expect(f.releases).toHaveBeenCalledTimes(2))
    await advance(1)
    expect(await waiting).toContain('render 3')
    expect(f.requests).toHaveLength(3)
  })

  it('stops a superseded owner before it can commit', async () => {
    const f = fixture(30)
    const first = await f.text()
    await advance(60)
    let release!: () => void
    f.control.wait = new Promise<void>((resolve) => {
      release = resolve
    })
    f.calls.mockClear()
    expect(await f.text()).toBe(first)
    await vi.waitFor(() => expect(f.requests).toHaveLength(2))
    f.owners.clear()
    await advance(11)
    await vi.waitFor(() => expect(f.releases).toHaveBeenCalledOnce())
    await vi.waitFor(() => expect(f.control.interrupted).toBe(true))
    release()
    expect(f.calls).not.toHaveBeenCalledWith('commit', expect.anything())
  })

  it('skips sharing even when Middleware removes the original Session cookie', async () => {
    const cache = vi.fn(() => pageStore)
    const app = start({
      router: router({
        table: routes({ home: '/' }),
        pages: { home: { revalidate: 60, render: () => Effect.succeed(el('p', {}, 'ok')) } },
        notFound: () => Effect.succeed(el('p', {}, 'missing')),
      }),
      middleware: (request) => Effect.sync(() => request.headers.delete('cookie')),
      pageCache: { cache: Effect.sync(cache), sessions: ['sid'] },
    })
    const response = await app.fetch(new Request('https://x.test/', { headers: { cookie: 'sid=one' } }))
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(cache).not.toHaveBeenCalled()
  })

  it('isolates origin, locale and ordered queries, skips malformed copies and bounds false freshness', async () => {
    const f = fixture(30, [], false)
    for (const path of ['/', '/de', '/?a=1&a=2', '/?a=2&a=1', 'https://other.test/']) await f.text(path)
    expect(f.records.size).toBe(5)
    const [key, value] = [...f.records][0]!
    expect(JSON.parse(value)).toMatchObject({ completedAt: 0, freshUntil: 31536000000, hardUntil: 31536000000 })
    f.records.set(key, '{')
    expect(await f.text()).toContain('render 6')
    f.records.set(key, JSON.stringify({ ...JSON.parse(value), hardUntil: 1e30 }))
    expect(await f.text()).toContain('render 7')
  })
})

describe('conditional request rules', () => {
  const source = '/articles/:slug'
  const query = '?ref=%2F&tag=a&tag=b'
  const url = `http://LEGACY.example:8080/articles/a%20b${query}`
  const conditions = { host: 'Legacy.Example', requestHeaders: { 'X-Edition': 'partner', 'X-Empty': '' } }
  const partner = { 'x-edition': 'partner', 'x-empty': '' }
  const cases = [
    [url, partner, true],
    [url, { 'x-edition': 'partner' }, false],
    [url, { ...partner, 'x-edition': 'Partner' }, false],
    [
      url.replace('LEGACY.example', 'legacy.example.other'),
      { ...partner, 'x-forwarded-host': 'legacy.example' },
      false,
    ],
    [url.replace('/articles/', '/other/'), partner, false],
  ] as const

  it('stops at the first eligible redirect or rewrite without rescanning the target', async () => {
    const { run, send, seen } = recordRequest()
    const address = '/read/sample' + query
    const match = { source: '/read/:slug', host: 'x.test', requestHeaders: { 'X-Edition': 'partner' } }
    const permanent = { ...match, destination: '/old/:slug', permanent: true }
    const temporary = { ...match, destination: '/new/:slug' }
    const rewrites = [
      { ...match, host: 'other.test', destination: '/wrong' },
      { ...match, destination: '/article/:slug' },
      { source: '/read/:slug', destination: '/' },
      { source: '/article/:slug', destination: '/wrong' },
    ]
    for (const redirects of [
      [permanent, temporary],
      [temporary, permanent],
    ]) {
      const res = await send(start({ redirects, rewrites, middleware: run }), address, { headers: partner })
      expect([res.status, res.headers.get('location')]).toEqual(
        redirects[0] === permanent ? [308, '/old/sample' + query] : [307, '/new/sample' + query],
      )
    }
    expect(seen).toEqual([])
    const app = start({
      middleware: run,
      rewrites,
      redirects: [{ source: '/article/:slug', destination: '/wrong' }],
      headers: [
        { ...match, headers: { 'x-source': 'alias' } },
        { source: '/article/:slug', headers: { 'x-source': 'target' } },
      ],
    })
    const res = await send(app, address, { method: 'POST', headers: { ...partner, 'x-input': 'one' }, body: 'payload' })
    expect(res.headers.get('x-source')).toBe('alias')
    expect(seen).toEqual([['http://x.test/article/sample' + query, '', 'POST', 'one', 'payload']])
  })

  it('rejects off-origin rewrites before Middleware sees the request', async () => {
    const { run, send, seen } = recordRequest()
    const app = start({ middleware: run, rewrites: [{ source: '/', destination: '//other.test/path' }] })
    expect((await send(app, '/')).status).toBe(400)
    expect(seen).toEqual([])
  })

  it('combines original request matches by field name on redirects and ordinary answers', async () => {
    const app = start({
      redirects: [{ source, ...conditions, destination: '/' }],
      middleware: (request) => {
        request.headers.set('x-edition', 'partner')
        return Effect.succeed(new Response(null, { headers: { 'X-Label': 'handler' } }))
      },
      headers: [
        { source, headers: { 'X-Label': 'default', 'X-Keep': 'yes' } },
        { source, ...conditions, headers: { 'x-label': 'partner' } },
        { source, requestHeaders: { 'X-Edition': 'partner, public' }, headers: { 'X-Label': 'both' } },
      ],
    })
    for (const [address, headers, matches] of cases) {
      const res = await app.fetch(new Request(address, { headers }))
      const wrongPath = address.includes('/other/')
      expect(res.headers.get('x-label')).toBe(wrongPath ? 'handler' : matches ? 'partner' : 'default')
      expect(res.headers.get('x-keep')).toBe(wrongPath ? null : 'yes')
    }
    const headers = new Headers(partner)
    headers.append('X-Edition', 'public')
    expect((await app.fetch(new Request(url, { headers }))).headers.get('x-label')).toBe('both')
  })

  it('keeps security and Session controls ahead of conflicting rule output', async () => {
    const app = start({
      pageCache: { cache: Pages, sessions: ['sid'] },
      headers: [
        { source: '/', headers: { 'Cache-Control': 'public', 'X-Frame-Options': 'ALLOWALL', 'Set-Cookie': 'sid=bad' } },
      ],
    })
    const res = await app.fetch(new Request('http://x.test/', { headers: { cookie: 'sid=one' } }))
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    expect(res.headers.get('x-frame-options')).toBe('DENY')
    expect(res.headers.getSetCookie()).toEqual([])
  })

  it('requires the complete hostname and every header, including present empty values', async () => {
    const app = start({
      redirects: [
        { source, ...conditions, permanent: true, destination: '/article/:slug' },
        { source, destination: '/fallback/:slug' },
      ],
    })
    for (const [address, headers, matches] of cases) {
      const res = await app.fetch(new Request(address, { headers }))
      if (address.includes('/other/')) expect(res.status).toBe(404)
      else
        expect([res.status, res.headers.get('location')]).toEqual(
          matches ? [308, `/article/a%20b${query}`] : [307, `/fallback/a%20b${query}`],
        )
    }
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
