import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Readable, Writable } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { bellFrames } from './bell'
import { Config, ConfigProvider, Deferred, Effect, Redacted, Result, Schema, Stream } from 'effect'
import { validateMappedFields } from '../errors'
import { ArticleModel } from '../modules/shared/models'
import { Realtime } from '@sleekstack/realtime'
import { HEAD_HEADER } from '@sleekstack/router'
// @ts-expect-error jsdom has no bundled declarations
import { JSDOM } from 'jsdom'

// One in-memory database for this file, set before `server.ts` reads it.
vi.hoisted(() => {
  process.env.CONDUIT_DB = ':memory:'
  delete process.env.CONDUIT_REALTIME_POSTGRES_URL
})

const broker = vi.hoisted(() => vi.fn())
vi.mock('@sleekstack/realtime/postgres', async (original) => {
  const api = await original<typeof import('@sleekstack/realtime/postgres')>()
  const postgresRealtime: typeof api.postgresRealtime = (options) => {
    broker()
    // Only the invalid scheme fixture may reach the real driver's URL validation.
    if (!Redacted.value(options.url).startsWith('https:')) throw new Error('Unexpected Postgres broker')
    return api.postgresRealtime(options)
  }
  return { postgresRealtime }
})

const guard = vi.hoisted(() => vi.fn())
vi.mock('@sleekstack/start', async (original) => {
  const api = await original<typeof import('@sleekstack/start')>()
  const middleware: typeof api.middleware = (run, options) =>
    api.middleware(
      ((request: Request, base?: string) => {
        if (options?.paths) guard(new URL(request.url).pathname)
        return run(request, base)
      }) as typeof run,
      options,
    )
  const start: typeof api.start = (options = {}) =>
    api.start({
      ...options,
      redirects: [...(options.redirects ?? []), { source: '/old', destination: '/settings' }],
      rewrites: [
        ...(options.rewrites ?? []),
        { source: '/alias', destination: '/settings' },
        { source: '/alias', destination: '/' },
      ],
    })
  return { ...api, middleware, start }
})

const { app, SESSION } = await import('../server')
const { devMiddleware } = await import('../dev')
const { reading: article } = await import('../modules/shared/loaders')

const heldArticle = async (slug: string, fail = false) => {
  const gate = Effect.runSync(Deferred.make<void>())
  const original = article.load
  const lookup = vi.fn(() => Effect.andThen(Deferred.await(gate), fail ? Effect.die('offline') : original))
  Object.assign(article, { load: Effect.suspend(lookup) })
  try {
    const response = await app.fetch(new Request(`${ORIGIN}/article/${slug}/stream`))
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
    const shell = (await reader.read()).value!
    return {
      response,
      shell,
      lookup,
      finish: async () => {
        await Effect.runPromise(Deferred.succeed(gate, undefined))
        let body = shell
        for (let r = await reader.read(); !r.done; r = await reader.read()) body += r.value
        return body
      },
    }
  } finally {
    Object.assign(article, { load: original })
  }
}
const { isControllerPath } = await import('virtual:sleek/server-app')

const ORIGIN = 'http://conduit.test'

/** Calls Server Service method `id` from the app's own origin, with `cookie` when given. */
const call = async (id: string, input?: unknown, cookie?: string) => {
  const response = await app.fetch(
    new Request(`${ORIGIN}/_sleek/fn/${id}`, {
      method: 'POST',
      headers: { origin: ORIGIN, 'content-type': 'application/json', ...(cookie && { cookie }) },
      body: input === undefined ? undefined : JSON.stringify(input),
    }),
  )
  return { status: response.status, setCookie: response.headers.getSetCookie(), body: await response.json() }
}

/** The `name=value` pair of a `Set-Cookie` line, as the browser sends it back. */
const pair = (setCookie: ReadonlyArray<string>) => setCookie[0]!.split(';')[0]!

const user = (name: string) => ({ username: name, email: `${name}@x.io`, password: 'secret1' })

describe('session cookie', () => {
  it('login sets the HttpOnly session cookie; protected functions need it; logout clears it', async () => {
    await call('IdentityApi.register', user('ann'))
    const signedIn = await call('IdentityApi.login', { email: 'ann@x.io', password: 'secret1' })
    expect(signedIn.body).toEqual({
      _tag: 'Success',
      value: { email: 'ann@x.io', username: 'ann', bio: null, image: null },
    })
    expect(signedIn.setCookie).toEqual([
      expect.stringMatching(
        new RegExp(`^${SESSION}=[\\w-]+\\.[\\w-]+\\.[\\w-]+; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax$`),
      ),
    ])
    const cookie = pair(signedIn.setCookie)

    expect((await call('IdentityApi.current')).body).toEqual({ _tag: 'Failure', error: { _tag: 'Unauthorized' } })
    expect((await call('IdentityApi.current', undefined, cookie)).body).toMatchObject({ value: { username: 'ann' } })
    expect((await call('IdentityApi.current', undefined, `${SESSION}=bad.token.here`)).body).toEqual({
      _tag: 'Failure',
      error: { _tag: 'Unauthorized' },
    })

    const out = await call('IdentityApi.logout', undefined, cookie)
    expect(out.setCookie).toEqual([`${SESSION}=; Path=/; Max-Age=0`])
  })

  it('the session cookie is Secure on https', async () => {
    const https = 'https://conduit.test'
    const response = await app.fetch(
      new Request(`${https}/_sleek/fn/IdentityApi.register`, {
        method: 'POST',
        headers: { origin: https, 'content-type': 'application/json' },
        body: JSON.stringify(user('sec')),
      }),
    )
    expect(response.headers.getSetCookie()).toEqual([
      expect.stringMatching(new RegExp(`^${SESSION}=[^;]+; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax$`)),
    ])
  })

  it('a stale cookie reads as signed out and is cleared; a function that needs a viewer is Unauthorized', async () => {
    const stale = `${SESSION}=bad.token.here`
    const cleared = [`${SESSION}=; Path=/; Max-Age=0`]
    const author = pair((await call('IdentityApi.register', user('eve'))).setCookie)
    await call('ArticlesApi.create', { title: 'Stale cookies', description: 'd', body: 'Still readable' }, author)

    const tags = await call('ArticlesApi.tags', undefined, stale)
    expect([tags.body, tags.setCookie]).toEqual([{ _tag: 'Success', value: expect.any(Array) }, cleared])
    expect((await call('ArticlesApi.get', { slug: 'stale-cookies' }, stale)).body).toMatchObject({
      value: { title: 'Stale cookies', favorited: false },
    })
    expect((await call('IdentityApi.profile', { username: 'eve' }, stale)).body).toMatchObject({
      value: { following: false },
    })
    expect((await call('CommentsApi.list', { slug: 'stale-cookies' }, stale)).body).toEqual({
      _tag: 'Success',
      value: [],
    })
    for (const [id, input] of [
      ['IdentityApi.current', undefined],
      ['ArticlesApi.favorite', { slug: 'stale-cookies' }],
      ['CommentsApi.add', { slug: 'stale-cookies', comment: { body: 'x' } }],
    ] as const) {
      const out = await call(id, input, stale)
      expect([id, out.body, out.setCookie]).toEqual([id, { _tag: 'Failure', error: { _tag: 'Unauthorized' } }, cleared])
    }

    // Pages render their content with the signed-out header, and clear the cookie.
    for (const [path, content] of [
      ['/', 'Stale cookies'],
      ['/profile/eve', 'eve'],
      ['/article/stale-cookies', 'Still readable'],
    ]) {
      const page = await app.fetch(new Request(`${ORIGIN}${path}`, { headers: { cookie: stale, accept: 'text/html' } }))
      const html = await page.text()
      expect([path, page.status, html.includes(content), html.includes('Sign in')]).toEqual([path, 200, true, true])
      expect(page.headers.getSetCookie()).toEqual(cleared)
    }
  })

  it('register signs in; a wrong login is the declared Forbidden', async () => {
    const registered = await call('IdentityApi.register', user('bea'))
    expect(registered.setCookie).toEqual([expect.stringMatching(new RegExp(`^${SESSION}=`))])
    expect((await call('IdentityApi.login', { email: 'bea@x.io', password: 'nope' })).body).toEqual({
      _tag: 'Failure',
      error: { _tag: 'Forbidden', errors: { 'email or password': ['is invalid'] } },
    })
  })

  it('articles, comments and profiles run as the cookie viewer; their domain errors cross typed', async () => {
    const author = pair((await call('IdentityApi.register', user('cal'))).setCookie)
    const reader = pair((await call('IdentityApi.register', user('dee'))).setCookie)
    const created = await call(
      'ArticlesApi.create',
      { title: 'Hi there', description: 'd', body: 'b', tagList: ['x'] },
      author,
    )
    expect(created.body).toMatchObject({ _tag: 'Success', value: { slug: 'hi-there', author: { username: 'cal' } } })
    expect((await call('IdentityApi.follow', { username: 'cal' }, reader)).body).toMatchObject({
      value: { following: true },
    })
    expect((await call('ArticlesApi.feed', {}, reader)).body).toMatchObject({ value: { articlesCount: 1 } })
    expect((await call('CommentsApi.add', { slug: 'hi-there', comment: { body: 'nice' } }, reader)).body).toMatchObject(
      {
        value: { body: 'nice', author: { username: 'dee' } },
      },
    )
    expect((await call('ArticlesApi.delete', { slug: 'hi-there' }, reader)).body).toEqual({
      _tag: 'Failure',
      error: { _tag: 'Forbidden', errors: { article: ['is not yours'] } },
    })
    expect((await call('ArticlesApi.get', { slug: 'nope' })).body).toEqual({
      _tag: 'Failure',
      error: { _tag: 'NotFound', resource: 'article' },
    })
    expect((await call('ArticlesApi.tags')).body).toEqual({ _tag: 'Success', value: ['x'] })
  })
})

describe('request checks', () => {
  it('a cross-origin call is 403', async () => {
    const response = await app.fetch(
      new Request(`${ORIGIN}/_sleek/fn/ArticlesApi.tags`, { method: 'POST', headers: { origin: 'http://evil.test' } }),
    )
    expect(response.status).toBe(403)
  })

  it('a body over 1 MiB is 413', async () => {
    const response = await app.fetch(
      new Request(`${ORIGIN}/_sleek/fn/IdentityApi.login`, {
        method: 'POST',
        headers: { origin: ORIGIN },
        body: JSON.stringify({ email: 'x'.repeat(1024 * 1024), password: 'p' }),
      }),
    )
    expect(response.status).toBe(413)
  })
})

describe('dev middleware', () => {
  const host = 'localhost:5173'
  const documentOf = async (url: string) =>
    `<html data-url="${url}"><head><title>Conduit</title></head><div id="app"></div></html>`
  const respond = (method: string, url: string, accept: string) =>
    new Promise<{ status?: number; body?: string; next: boolean }>((resolve, reject) => {
      const req = Object.assign(Readable.from([]), { method, url, headers: { host, origin: `http://${host}`, accept } })
      const chunks: Buffer[] = []
      const res: Writable & { statusCode: number; setHeader: () => unknown } = Object.assign(
        new Writable({ write: (chunk, _, done) => done(void chunks.push(Buffer.from(chunk))) }),
        { statusCode: 200, setHeader: () => res },
      )
      res.on('finish', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString(), next: false }))
      devMiddleware(async () => app, documentOf, isControllerPath)(req as never, res as never, (error) =>
        error ? reject(error) : resolve({ next: true }),
      )
    })

  it('serves a page navigation server-rendered inside the document', async () => {
    const page = await respond('GET', '/', 'text/html,*/*')
    expect(page.status).toBe(200)
    expect(page.body).toMatch(/^<html lang="en"><head>.*<\/head><div id="app">.*conduit.*<\/div><\/html>$/s)
  })

  it("puts the page's metadata in the document head, its title replacing the document's", async () => {
    const signedIn = await call('IdentityApi.register', user('metadata'))
    const created = await call(
      'ArticlesApi.create',
      { title: 'Heads up', description: 'About <heads>', body: 'b', tagList: [] },
      pair(signedIn.setCookie),
    )
    const slug = created.body.value.slug as string
    const page = await respond('GET', `/article/${slug}`, 'text/html')
    expect(page.body).not.toContain('data-sleek-swap')
    const head = page.body!.slice(0, page.body!.indexOf('<div id="app">'))
    expect(head).toContain(
      `<title>Heads up — Conduit</title><meta name="description" content="About &lt;heads&gt;"><link rel="canonical" href="http://localhost:5173/article/${slug}"><meta property="og:title" content="Heads up">`,
    )
    expect(head.match(/<title>/g)).toHaveLength(1)
    const held = await heldArticle(slug)
    expect(decodeURIComponent(held.response.headers.get(HEAD_HEADER)!)).toContain('<title>Conduit</title>')
    expect(held.shell).toContain('Loading…')
    expect(held.shell).not.toContain('Heads up')
    await new Promise((resolve) => setTimeout(resolve, 2000))
    const body = await held.finish()
    const initial = decodeURIComponent(held.response.headers.get(HEAD_HEADER)!)
    const doc: Document = new JSDOM(`<head>${initial}</head><body><div>${body}</div></body>`, {
      runScripts: 'dangerously',
    }).window.document
    const metadata = (d: Document) =>
      [...d.head.querySelectorAll('title,meta[name=description],link[rel=canonical],meta[property]')]
        .map((el) => el.outerHTML)
        .sort()
    expect(metadata(doc)).toEqual(metadata(new JSDOM(page.body).window.document))
    expect(doc.querySelector('h1')?.textContent).toBe('Heads up')
    expect(held.lookup).toHaveBeenCalledOnce()
    const abandoned = new JSDOM(
      `<head><title>Current</title></head><body><div>${body.slice(held.shell.length)}</div></body>`,
      { runScripts: 'dangerously' },
    )
    expect(abandoned.window.document.title).toBe('Current')
  })

  it('serves /api/ through start and passes modules and assets to Vite', async () => {
    expect(await respond('GET', '/api/tags', 'application/json')).toMatchObject({ next: false, status: 200 })
    expect(await respond('GET', '/main.tsx', '*/*')).toEqual({ next: true })
  })
})

describe('streaming', () => {
  it('replaces the full layout on late absence but keeps the Error page for other failures', async () => {
    for (const fail of [false, true]) {
      const page = await heldArticle('no-such-article', fail)
      expect(page.response.status).toBe(200)
      expect(page.shell).toContain('Loading…')
      const body = await page.finish()
      const head = decodeURIComponent(page.response.headers.get(HEAD_HEADER)!)
      const doc: Document = new JSDOM(`<head>${head}</head><body><main>${body}</main></body>`, {
        runScripts: 'dangerously',
        url: `${ORIGIN}/article/no-such-article/stream`,
      }).window.document
      expect(page.lookup).toHaveBeenCalledOnce()
      expect([...doc.querySelectorAll('h1')].map((h) => h.textContent)).toEqual([
        fail ? 'This article could not be loaded' : 'Page not found',
      ])
      expect(doc.querySelectorAll('nav')).toHaveLength(1)
      expect(doc.querySelector('.loading,.article-content,link[rel=canonical],meta[property]')).toBeNull()
      if (!fail) {
        expect(doc.querySelector('main > template[data-sleek-not-found]')).not.toBeNull()
        expect(doc.querySelector('h1 + a')?.getAttribute('href')).toBe('/')
        expect(body).not.toMatch(/data-sleek-hydrate|data-sleek-to=/)
      }
    }
  })
  it('sends the home page shell, with the feed loading, before the feed and tags; then each in place', async () => {
    const signedIn = await call('IdentityApi.register', user('streamer'))
    const cookie = pair(signedIn.setCookie)
    await call('ArticlesApi.create', { title: 'Streamed', description: 'd', body: 'b', tagList: ['live'] }, cookie)
    // Signed in: a signed-out render goes through the page cache, which reads it whole.
    const page = await app.fetch(new Request(`${ORIGIN}/`, { headers: { accept: 'text/html', cookie } }))
    expect(page.status).toBe(200)
    const reader = page.body!.pipeThrough(new TextDecoderStream()).getReader()
    const shell = (await reader.read()).value!
    expect([shell.includes('navbar-brand'), shell.includes('Loading…'), shell.includes('Streamed')]).toEqual([
      true,
      true,
      false,
    ])
    let rest = ''
    for (let r = await reader.read(); !r.done; r = await reader.read()) rest += r.value
    expect(rest).toMatch(/^<template data-sleek-swap="[a-f0-9-]+:1">.*Streamed.*live.*<\/template><script>/s)
    expect(rest).toContain('data-sleek-hydrate')
  })

  it('a page with no loading file is not streamed', async () => {
    const page = await app.fetch(new Request(`${ORIGIN}/login`, { headers: { accept: 'text/html' } }))
    expect(await page.text()).not.toContain('sleek-p:')
  })
})

const publishOwners = async () => {
  const owners = []
  for (const [name, title] of [
    ['writerone', 'Sample'],
    ['writertwo', 'Second story'],
  ] as const) {
    const cookie = pair((await call('IdentityApi.register', user(name))).setCookie)
    expect(
      (await call('ArticlesApi.create', { title, description: 'd', body: 'Published text' }, cookie)).body._tag,
    ).toBe('Success')
    owners.push({ cookie, email: user(name).email, title })
  }
  return owners
}

let seeded: ReturnType<typeof publishOwners> | undefined
const fixtures = () => (seeded ??= publishOwners())

describe('middleware', () => {
  it('checks each guarded destination once and skips public articles in both languages', async () => {
    await fixtures()
    for (const base of ['', '/de']) {
      for (const path of ['/settings', '/notifications', '/feed', '/editor', '/editor/sample', '/settings?from=feed']) {
        guard.mockClear()
        const res = await app.fetch(new Request(`${ORIGIN}${base}${path}`, { redirect: 'manual' }))
        expect([res.status, res.headers.get('location')]).toEqual([302, `${base}/login`])
        expect(guard.mock.calls).toEqual([[base + path.split('?')[0]]])
      }
      guard.mockClear()
      for (const path of ['/settings-old', '/article/settings', '/article/sample']) {
        const res = await app.fetch(new Request(`${ORIGIN}${base}${path}`))
        if (path === '/article/sample') {
          expect(res.status).toBe(200)
          expect(await res.text()).toContain('Published text')
          expect(res.headers.get('content-language')).toBe(base ? 'de' : 'en')
        }
      }
      expect(guard).not.toHaveBeenCalled()
    }
  })

  it('keeps Settings HTML and Loader data private to each owner', async () => {
    const owners = await fixtures()
    for (const owner of owners) {
      const response = await app.fetch(new Request(`${ORIGIN}/settings`, { headers: { cookie: owner.cookie } }))
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      const body = await response.text()
      const payload = /<script[^>]*data-sleek-hydrate[^>]*>(.*?)<\/script>/s.exec(body)!
      for (const part of [body.replace(payload[0], ''), JSON.stringify(JSON.parse(payload[1]!).transfer.loaders)]) {
        expect(part).toContain(owner.email)
        expect(part).toContain(owner.title)
        for (const other of owners.filter((o) => o !== owner)) {
          expect(part).not.toContain(other.email)
          expect(part).not.toContain(other.title)
        }
      }
    }
    expect((await call('IdentityApi.current')).body.error._tag).toBe('Unauthorized')
    guard.mockClear()
    const moved = await app.fetch(new Request(`${ORIGIN}/old`, { redirect: 'manual' }))
    expect([moved.status, moved.headers.get('location')]).toEqual([307, '/settings'])
    expect(guard).not.toHaveBeenCalled()
    for (const path of ['/alias', '/settings']) {
      const res = await app.fetch(new Request(`${ORIGIN}${path}`))
      expect([res.status, res.headers.get('location'), await res.text()]).toEqual([302, '/login', ''])
    }
    expect(guard.mock.calls).toEqual([['/settings'], ['/settings']])
  })

  it('the root middleware.ts is discovered and answers a guarded direct request before any page runs', async () => {
    const discovered = (await import('virtual:sleek/server-app')).default
    expect(discovered.middleware).toBe((await import('../middleware')).default)
    const page = (path: string, cookie?: string) =>
      app.fetch(new Request(`${ORIGIN}${path}`, { headers: { accept: 'text/html', ...(cookie && { cookie }) } }))
    const anonymous = await page('/settings')
    expect([anonymous.status, anonymous.headers.get('location'), anonymous.headers.get('content-type')]).toEqual([
      302,
      '/login',
      null,
    ])
    const cookie = pair((await call('IdentityApi.register', user('guarded'))).setCookie)
    expect((await page('/settings', cookie)).status).toBe(200)
    expect((await page('/')).status).toBe(200)
  })
})

describe('redirects', () => {
  it('routes one partner alias to the article and the other three to Home', async () => {
    await fixtures()
    const query = '?ref=mail&tag=a&tag=b'
    await (await app.fetch(new Request(`${ORIGIN}/${query}`))).text()
    for (const host of ['read.example', 'conduit.test']) {
      for (const partner of [true, false]) {
        const article = partner && host === 'read.example'
        const res = await app.fetch(
          new Request(`http://${host}/read/sample${query}`, {
            headers: partner ? { 'x-edition': 'partner' } : {},
          }),
        )
        expect([res.status, res.headers.get('location'), res.headers.get('x-conduit-edition')]).toEqual([
          200,
          null,
          null,
        ])
        const html = await res.text()
        expect(html).toContain(
          `data-sleek-rewrite="${encodeURIComponent((article ? '/article/sample' : '/') + query)}"`,
        )
        expect(html).toContain(article ? 'Published text' : 'Global Feed')
      }
    }
  })

  it('labels only the exact partner edition of an article', async () => {
    await fixtures()
    for (const edition of ['partner', undefined, 'public', 'Partner']) {
      const res = await app.fetch(
        new Request(`${ORIGIN}/article/sample`, { headers: edition ? { 'x-edition': edition } : {} }),
      )
      expect(res.headers.get('x-conduit-edition')).toBe(edition === 'partner' ? 'partner' : null)
      expect(await res.text()).toContain('Published text')
    }
  })

  it('redirects old article links only on the legacy host', async () => {
    await fixtures()
    for (const host of ['LEGACY.example:8080', 'read.example', 'legacy.example.other']) {
      const res = await app.fetch(new Request(`http://${host}/articles/sample?ref=mail&tag=a&tag=b`))
      expect([res.status, res.headers.get('location')]).toEqual(
        host === 'LEGACY.example:8080' ? [308, '/article/sample?ref=mail&tag=a&tag=b'] : [404, null],
      )
    }
    // The REST API's `/api/articles/:slug` is not an old page URL.
    expect((await app.fetch(new Request(`${ORIGIN}/api/articles/how-to-train`))).status).toBe(404)
  })
})

describe('health', () => {
  it('/healthz answers 200 while the database answers', async () => {
    const response = await app.fetch(new Request(`${ORIGIN}/healthz`))
    expect([response.status, await response.json()]).toEqual([200, { status: 'ok', checks: { database: 'ok' } }])
  })
})

describe('security', () => {
  it('the REST API answers a preflight from any origin; a page carries the security headers', async () => {
    const preflight = await app.fetch(
      new Request(`${ORIGIN}/api/articles`, {
        method: 'OPTIONS',
        headers: { origin: 'https://client.test', 'access-control-request-method': 'POST' },
      }),
    )
    expect([preflight.status, preflight.headers.get('access-control-allow-origin')]).toEqual([204, '*'])
    const page = await app.fetch(new Request(`${ORIGIN}/`, { headers: { accept: 'text/html' } }))
    expect(page.headers.get('x-frame-options')).toBe('DENY')
  })

  it('a cross-site RPC call is refused', async () => {
    const response = await app.fetch(
      new Request(`${ORIGIN}/_sleek/fn/IdentityApi.logout`, {
        method: 'POST',
        headers: { origin: 'https://evil.test', 'sec-fetch-site': 'cross-site' },
      }),
    )
    expect(response.status).toBe(403)
  })
})

describe('account recovery pages', () => {
  it.each([
    ['/forgot-password', 'Send the link'],
    ['/reset-password/some.token', 'Set the password'],
    ['/verify-email/some.token', 'Confirm my email'],
  ])('%s renders its form', async (path, button) => {
    const page = await app.fetch(new Request(`${ORIGIN}${path}`, { headers: { accept: 'text/html' } }))
    expect([page.status, await page.text()]).toEqual([200, expect.stringContaining(button)])
  })
})

describe('article title validation', () => {
  const content = { description: 'private summary', body: 'private body', tagList: ['quoted "tag"', '😀'] }
  const rest = (method: string, path: string, input: unknown, token?: string) =>
    app.fetch(
      new Request(ORIGIN + path, {
        method,
        headers: { 'content-type': 'application/json', ...(token && { authorization: `Token ${token}` }) },
        body: JSON.stringify(input),
      }),
    )
  const editor = async (path: string, cookie: string) => {
    const response = await app.fetch(new Request(ORIGIN + path, { headers: { cookie, accept: 'text/html' } }))
    expect(response.status).toBe(200)
    return { response, document: new JSDOM(await response.text()).window.document as Document }
  }
  const native = async (path: string, cookie: string, input: Record<string, string>) => {
    const { document } = await editor(path, cookie)
    const form = document.querySelector<HTMLFormElement>('.editor-page form')!
    const button = form.querySelector('button[type="submit"]')!
    const action = button.getAttribute('formaction')
    expect(action).toMatch(/^\/_sleek\/form\//)
    expect(button.getAttribute('formmethod')).toBe('post')
    expect(form.querySelector('[name="title"]')?.hasAttribute('maxlength')).toBe(false)
    const body = new URLSearchParams()
    for (const field of form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input[name], textarea[name]')) {
      if (field.type !== 'file') body.append(field.name, input[field.name] ?? field.value)
    }
    expect(body.getAll('tagListJson')).toHaveLength(1)
    for (const field of ['title', 'description', 'body']) expect(body.has(field)).toBe(true)
    return app.fetch(
      new Request(ORIGIN + action, {
        method: 'POST',
        headers: { cookie, origin: ORIGIN, referer: ORIGIN + path },
        body,
      }),
    )
  }

  it('returns title boundary verdicts on REST and does not change an article after a refused update', async () => {
    const account = await rest('POST', '/api/users', { user: user('title-rest') })
    const {
      user: { token },
    } = await account.json()
    const create = (title: string, fields = content) =>
      rest('POST', '/api/articles', { article: { ...fields, title } }, token)
    const blank = await create('')
    expect(blank.status).toBe(422)
    expect(await blank.json()).toEqual({ errors: { title: ["can't be blank"] } })
    const overlong = '😀'.repeat(100) + 'x'
    const invalid = await create(overlong, { ...content, description: '', body: '' })
    expect(invalid.status).toBe(422)
    expect(await invalid.json()).toEqual({
      errors: { title: ['must be at most 200 characters'], description: ["can't be blank"], body: ["can't be blank"] },
    })
    for (const title of ['X', '😀'.repeat(100)]) {
      const response = await create(title)
      expect(response.status).toBe(201)
      const { article } = await response.json()
      expect(article.title).toBe(title)
      const refused = await rest(
        'PUT',
        `/api/articles/${article.slug}`,
        { article: { title: overlong, body: 'changed' } },
        token,
      )
      expect(refused.status).toBe(422)
      expect(await refused.json()).toEqual({ errors: { title: ['must be at most 200 characters'] } })
      const read = await app.fetch(new Request(`${ORIGIN}/api/articles/${article.slug}`))
      expect((await read.json()).article).toMatchObject({ title, body: content.body })
    }
  })

  it('publishes the rendered form without an existing Saved draft', async () => {
    const cookie = pair((await call('IdentityApi.register', user('titlenativefresh'))).setCookie)
    const response = await native('/editor', cookie, { title: 'Fresh', description: 'd', body: 'b' })
    expect([response.status, response.headers.get('location')]).toEqual([303, '/'])
    expect((await call('ArticlesApi.get', { slug: 'fresh' }, cookie)).body.value).toMatchObject({
      title: 'Fresh',
      tagList: [],
    })
  })

  it('keeps the Record Type message and adds an independent Model issue', async () => {
    const record = Schema.Struct({
      title: Schema.String,
      body: Schema.NonEmptyString.annotate({ message: 'Enter the draft body' }),
    })
    const model = Schema.Struct({ title: ArticleModel.insert.fields.title, body: ArticleModel.insert.fields.body })
    const check = validateMappedFields(record, model, (fields) => fields)
    const result = await Effect.runPromise(Effect.flip(check({ title: 'x'.repeat(201), body: '' })))
    expect(result.errors).toEqual({ title: ['must be at most 200 characters'], body: ['Enter the draft body'] })
  })

  it.each([
    ['', 'Enter a title.', 'Use at most 200 characters.', 'titlenativeen'],
    ['/de', 'Gib einen Titel ein.', 'Verwende höchstens 200 Zeichen.', 'titlenativede'],
  ])(
    'posts the rendered form under %s with private feedback and a checked Saved draft revision',
    async (base, blank, long, name) => {
      const cookie = pair((await call('IdentityApi.register', user(name))).setCookie)
      const path = `${base}/editor`
      const before = (
        await call(
          'DraftsApi.save',
          {
            target: '',
            articleId: '',
            revision: '',
            draft: { ...content, title: 'saved title' },
          },
          cookie,
        )
      ).body.value
      for (const [title, message] of [
        ['', blank],
        ['😀'.repeat(100) + 'x', long],
      ]) {
        const rejected = await native(path, cookie, { title, body: 'not saved' })
        const location = rejected.headers.get('location')!
        expect(rejected.status).toBe(303)
        expect(location).toMatch(new RegExp(`^${path}\\?attempt=[a-f0-9-]{36}$`))
        expect(rejected.headers.get('cache-control')).toBe('private, no-store')
        expect((await editor(location, cookie)).document.querySelector('#title-error')).toBeNull()
        const proof = `${cookie}; ${pair(rejected.headers.getSetCookie())}`
        const { response, document } = await editor(location, proof)
        expect(response.headers.get('cache-control')).toContain('no-store')
        expect(document.querySelector('#title-error')?.textContent).toBe(message)
        expect(document.querySelector('[name="title"]')?.getAttribute('aria-describedby')).toBe('title-error')
        expect(document.querySelector('[name="body"]')?.textContent).toBe(content.body)
        expect((await editor(location, proof)).document.querySelector('#title-error')).toBeNull()
        expect((await call('DraftsApi.get', { target: '' }, cookie)).body.value).toEqual(before)
        expect((await call('ArticlesApi.list', { author: name }, cookie)).body.value.articlesCount).toBe(0)
      }

      const stale = await native(path, cookie, { 'editor[revision]': 'stale' })
      expect(stale.headers.get('location')).toMatch(new RegExp(`^${path}\\?attempt=`))
      expect((await call('DraftsApi.get', { target: '' }, cookie)).body.value).toEqual(before)
      const badTags = await native(path, cookie, { tagListJson: '[1]' })
      expect(badTags.headers.get('location')).toMatch(new RegExp(`^${path}\\?attempt=`))
      expect((await call('DraftsApi.get', { target: '' }, cookie)).body.value).toEqual(before)

      const title = base ? '😀'.repeat(100) : 'Y'
      const published = await native(path, cookie, { title })
      expect([published.status, published.headers.get('location')]).toEqual([303, base ? '/de' : '/'])
      expect((await call('DraftsApi.get', { target: '' }, cookie)).body.value.draft).toBeNull()
      expect((await call('ArticlesApi.list', { author: name }, cookie)).body.value.articles).toMatchObject([
        { ...content, title },
      ])
    },
  )
})

describe('weekly digest Settings', () => {
  const read = (cookie?: string) =>
    app.fetch(
      new Request(`${ORIGIN}/_sleek/fn/IdentityApi.weeklyDigest`, {
        method: 'POST',
        headers: { origin: ORIGIN, 'content-type': 'application/json', ...(cookie && { cookie }) },
      }),
    )
  const page = (cookie?: string, path = '/settings') =>
    app.fetch(new Request(ORIGIN + path, { headers: { accept: 'text/html', ...(cookie && { cookie }) } }))
  const submit = (action: string, body: FormData, cookie?: string, referer = '/settings') =>
    app.fetch(
      new Request(ORIGIN + action, {
        method: 'POST',
        headers: { origin: ORIGIN, referer: ORIGIN + referer, ...(cookie && { cookie }) },
        body,
      }),
    )
  const fields = (name: string) => {
    const body = new FormData()
    for (const [key, value] of Object.entries({ ...user(name), bio: '', password: '' })) body.set(key, value)
    return body
  }
  const preference = async (cookie: string, enabled: boolean) => {
    const response = await read(cookie)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(await response.json()).toEqual({ _tag: 'Success', value: enabled })
  }
  const checkbox = (doc: Document) => doc.querySelector<HTMLInputElement>('input[type=checkbox][name=weeklyDigest]')!
  const rpc = '/_sleek/fn/IdentityApi.settings'

  it('saves a native unchecked checkbox and reloads only the viewer’s preference', async () => {
    const name = 'digest-native'
    const registered = await app.fetch(
      new Request(`${ORIGIN}/api/users`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ user: user(name) }),
      }),
    )
    const {
      user: { token },
    } = await registered.json()
    const rest = () => app.fetch(new Request(`${ORIGIN}/api/user`, { headers: { authorization: `Token ${token}` } }))
    const before = await (await rest()).json()
    expect(before.user).toEqual({ username: name, email: user(name).email, bio: null, image: null, token })
    const cookie = pair((await call('IdentityApi.login', user(name))).setCookie)
    const other = pair((await call('IdentityApi.register', user('digest-other'))).setCookie)
    const response = await page(cookie, '/de/settings')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    const window = new JSDOM(await response.text()).window
    const input = checkbox(window.document)
    expect(input.checked).toBe(true)
    expect(input.labels?.[0]?.textContent?.trim()).toBe('Wöchentliche Zusammenfassung per E-Mail erhalten')
    const button = input.form!.querySelector('button[type=submit]')!
    expect(button.getAttribute('formmethod')).toBe('post')
    expect(button.getAttribute('formenctype')).toBe('multipart/form-data')
    input.checked = false
    const body = new FormData()
    for (const [key, value] of new window.FormData(input.form, button)) {
      if (typeof value === 'string') body.append(key, value)
    }
    expect(body.get('weeklyDigestPresent')).toBe('1')
    expect(body.has('weeklyDigest')).toBe(false)
    const saved = await submit(button.getAttribute('formaction')!, body, cookie, '/de/settings')
    expect([saved.status, saved.headers.get('location')]).toEqual([303, '/de'])
    expect(checkbox(new JSDOM(await (await page(cookie)).text()).window.document).checked).toBe(false)
    expect(checkbox(new JSDOM(await (await page(other)).text()).window.document).checked).toBe(true)
    await preference(cookie, false)
    await preference(other, true)
    expect(await (await rest()).json()).toEqual(before)
    expect((await call('IdentityApi.current', undefined, cookie)).body.value).not.toHaveProperty('weeklyDigest')
    const profile = await app.fetch(new Request(`${ORIGIN}/api/profiles/${name}`))
    expect(await profile.json()).toEqual({ profile: { username: name, bio: null, image: null, following: false } })
    expect(await (await page(cookie, '/')).text()).not.toContain('weeklyDigest')

    expect((await page()).headers.get('location')).toBe('/login')
    const denied = await read()
    expect(denied.headers.get('cache-control')).toBe('private, no-store')
    expect(await denied.json()).toMatchObject({ _tag: 'Failure', error: { _tag: 'Unauthorized' } })
    body.set('weeklyDigest', 'on')
    expect((await submit(rpc, body)).status).toBe(401)
    await preference(cookie, false)
  })

  it('saves the live checkbox through the hydrated Settings action', async () => {
    const cookie = pair((await call('IdentityApi.register', user('digest-hydrated'))).setCookie)
    const html = await (await page(cookie)).text()
    const { builtinEnvironments } = await import('vitest/runtime')
    const { startRouter } = await import('@sleekstack/router')
    const { PublicValues, readPublicValues } = await import('@sleekstack/start/client')
    const { Layer } = await import('effect')
    const { pages } = await import('../app')
    const { AppLive, QueriesLive } = await import('../layers')
    const { publicDeclarations } = await import('../modules/shared/site')
    const { default: ServerServicesLive } = await import('virtual:sleek/server')
    const NativeFormData = FormData
    const browser = await builtinEnvironments.jsdom.setup!(globalThis, { jsdom: { url: ORIGIN + '/settings' } })
    let nav: Awaited<ReturnType<typeof startRouter>> | undefined
    try {
      const container = document.body.appendChild(document.createElement('div'))
      container.innerHTML = html
      window.scrollTo = vi.fn() as never
      const fetch = vi.fn((path: string, init: RequestInit) => {
        const headers = new Headers(init.headers)
        headers.set('cookie', cookie)
        headers.set('origin', ORIGIN)
        let body = init.body
        if (body instanceof FormData) {
          const multipart = new NativeFormData()
          for (const [key, value] of body.entries()) {
            if (typeof value === 'string') multipart.append(key, value)
          }
          body = multipart
        }
        return app.fetch(new Request(new URL(path, ORIGIN), { ...init, headers, body }))
      })
      vi.stubGlobal('fetch', fetch)
      const onError = vi.fn()
      nav = await startRouter(pages, {
        container,
        onError,
        layer: Layer.provideMerge(
          Layer.mergeAll(AppLive, QueriesLive, Layer.succeed(PublicValues, readPublicValues(publicDeclarations, null))),
          ServerServicesLive,
        ),
      })
      const input = checkbox(document)
      expect(input.checked).toBe(true)
      input.click()
      input.form!.requestSubmit(input.form!.querySelector<HTMLButtonElement>('button[type=submit]')!)
      await vi.waitFor(() => expect(location.pathname).toBe('/'))
      expect(onError).not.toHaveBeenCalled()
      const posted = fetch.mock.calls.find(([path]) => path === rpc)?.[1].body as FormData
      expect(posted.get('weeklyDigestPresent')).toBe('1')
      expect(posted.has('weeklyDigest')).toBe(false)
      await preference(cookie, false)
      expect(checkbox(new JSDOM(await (await page(cookie)).text()).window.document).checked).toBe(false)
    } finally {
      await nav?.dispose()
      vi.unstubAllGlobals()
      await browser.teardown(globalThis)
    }
  })

  it('keeps omission distinct from false and rejects bad controls without saving any fields', async () => {
    const name = 'digest-controls'
    const cookie = pair((await call('IdentityApi.register', user(name))).setCookie)
    const unchecked = fields(name)
    unchecked.set('weeklyDigestPresent', '1')
    expect(await (await submit(rpc, unchecked, cookie)).json()).toMatchObject({ _tag: 'Success' })
    expect(await (await submit(rpc, fields(name), cookie)).json()).toMatchObject({ _tag: 'Success' })
    await preference(cookie, false)

    for (const controls of [
      [['weeklyDigest', 'on']],
      [['weeklyDigestPresent', 'yes']],
      [
        ['weeklyDigestPresent', '1'],
        ['weeklyDigest', 'false'],
      ],
      [
        ['weeklyDigestPresent', '1'],
        ['weeklyDigest', 'on'],
        ['weeklyDigest', 'on'],
      ],
      [
        ['weeklyDigestPresent', '1'],
        ['weeklyDigestPresent', '1'],
      ],
      [
        ['weeklyDigestPresent', '1'],
        ['weeklyDigest[value]', 'on'],
      ],
    ] as const) {
      const body = fields(name)
      body.set('bio', 'must not save')
      for (const [key, value] of controls) body.append(key, value)
      const rejected = await submit(rpc, body, cookie)
      expect(await rejected.json()).not.toMatchObject({ _tag: 'Success' })
      expect((await call('IdentityApi.current', undefined, cookie)).body.value.bio).toBeNull()
      await preference(cookie, false)
    }

    const checked = fields(name)
    checked.set('weeklyDigestPresent', '1')
    checked.set('weeklyDigest', 'on')
    expect(await (await submit(rpc, checked, cookie)).json()).toMatchObject({ _tag: 'Success' })
    await preference(cookie, true)
  })
})

describe('uploads', () => {
  const submit = (path: string, cookie: string, body: FormData, origin = ORIGIN) =>
    app.fetch(
      new Request(ORIGIN + path, {
        method: 'POST',
        headers: { cookie, origin, referer: ORIGIN + '/settings?private=1' },
        body,
      }),
    )
  const settings = (name: string, image?: Blob) => {
    const body = new FormData()
    for (const [key, value] of Object.entries({
      ...user(name),
      password: '',
      bio: 'private + bio',
      _next: '/?private=1',
    }))
      body.set(key, value)
    if (image) body.set('image', image, 'private + photo.png')
    return body
  }
  it.each(['fn', 'form'])('updates all four formats and retains uploads on bio edits via %s', async (mode) => {
    const name = 'picture' + mode
    const cookie = pair((await call('IdentityApi.register', user(name))).setCookie)
    const path = `/_sleek/${mode}/IdentityApi.settings`
    let previous = ''
    for (const [extension, data] of Object.entries({
      png: PNG,
      gif: 'GIF89a',
      webp: 'RIFF1234WEBP',
      jpg: Uint8Array.of(255, 216, 255),
    })) {
      const image = new Blob([data])
      const response = await submit(path, cookie, settings(name, image))
      if (mode === 'form') expect([response.status, response.headers.get('location')]).toEqual([303, '/'])
      else expect(await response.json()).toMatchObject({ _tag: 'Success', value: { bio: 'private + bio' } })
      const account = (await call('IdentityApi.current', undefined, cookie)).body.value
      expect(account.bio).toBe('private + bio')
      expect(account.image).toMatch(/^\/uploads\/avatars\//)
      expect(account.image.endsWith('.' + extension)).toBe(true)
      expect(await (await app.fetch(new Request(ORIGIN + account.image))).arrayBuffer()).toEqual(
        await image.arrayBuffer(),
      )
      if (previous) expect((await app.fetch(new Request(ORIGIN + previous))).status).toBe(404)
      previous = account.image
    }
    const edit = settings(name)
    edit.set('bio', 'changed')
    await submit(path, cookie, edit)
    expect((await call('IdentityApi.current', undefined, cookie)).body.value).toMatchObject({
      bio: 'changed',
      image: previous,
    })
    edit.set('imageUrl', 'https://example.org/a.png')
    await submit(path, cookie, edit)
    expect((await call('IdentityApi.current', undefined, cookie)).body.value.image).toBe('https://example.org/a.png')
    expect((await call('IdentityApi.login', user(name))).body._tag).toBe('Success')
  })
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7, 7])
  const post = (file: Blob, cookie?: string) => {
    const body = new FormData()
    body.set('image', file, 'me.png')
    return app.fetch(
      new Request(`${ORIGIN}/uploads`, {
        method: 'POST',
        headers: { origin: ORIGIN, ...(cookie && { cookie }) },
        body,
      }),
    )
  }

  it('rejects a disguised cover with a cover issue, outside the avatar quota', async () => {
    const cookie = pair((await call('IdentityApi.register', user('covercheck'))).setCookie)
    const body = new FormData()
    for (const key of ['target', 'articleId', 'revision']) body.set(key, '')
    body.set('cover', new Blob(['not a picture']), 'fake.png')
    const response = await submit('/_sleek/fn/DraftsApi.replaceCover', cookie, body)
    expect(response.status).toBe(422)
    expect(await response.json()).toMatchObject({ path: ['cover'], reason: 'wrong-type' })
    for (let i = 0; i < 10; i++) expect((await post(new Blob([PNG]), cookie)).ok).toBe(true)
  })

  it('a signed-in viewer uploads a profile picture, served sandboxed from /uploads/', async () => {
    const cookie = pair((await call('IdentityApi.register', user('pic'))).setCookie)
    const uploaded = await post(new Blob([PNG]), cookie)
    const { url } = (await uploaded.json()) as { url: string }
    expect(url).toMatch(/^\/uploads\/avatars\/\d+-[\w-]+\.png$/)
    const served = await app.fetch(new Request(`${ORIGIN}${url}`))
    expect([served.status, served.headers.get('content-type')]).toEqual([200, 'image/png'])
    expect(served.headers.get('content-security-policy')).toContain('sandbox')
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(PNG)
    expect((await app.fetch(new Request(`${ORIGIN}/uploads/avatars/nope.png`))).status).toBe(404)
  })

  it.each(['/uploads', '/_sleek/fn/IdentityApi.settings', '/_sleek/form/IdentityApi.settings'])(
    'checks the same limits and signatures on %s',
    async (path) => {
      const name = path === '/uploads' ? 'limits' : path.includes('/fn/') ? 'limitsfn' : 'limitsform'
      const cookie = pair((await call('IdentityApi.register', user(name))).setCookie)
      const native = path.includes('/form/')
      const body = (image: Blob) => {
        if (path !== '/uploads') return settings(name, image)
        const data = new FormData()
        data.set('image', image, 'private + photo.png')
        return data
      }
      const full = new Blob([PNG, new Uint8Array(1048576 - PNG.length)])
      expect((await submit(path, cookie, body(full))).status).toBe(native ? 303 : 200)
      const before = (await call('IdentityApi.current', undefined, cookie)).body
      const duplicate = body(full.slice(0, 8))
      duplicate.append('image', new Blob(), 'empty')
      for (const [reason, data] of Object.entries({
        duplicate,
        empty: body(new Blob()),
        'wrong-type': body(new Blob(['text'])),
        'file-limit': body(new Blob([full, 'x'])),
        'body-limit': body(new Blob([full, new Uint8Array(65536)])),
      })) {
        const response = await submit(path, cookie, data)
        if (native) {
          expect(response.status).toBe(303)
          expect(response.headers.get('location')).toMatch(/^\/settings\?attempt=[a-f0-9-]{36}$/)
        } else {
          expect(await response.json()).toMatchObject({ reason })
          expect(response.status).toBe(
            reason === 'body-limit' || (reason === 'file-limit' && path !== '/uploads') ? 413 : 422,
          )
        }
      }
      expect((await call('IdentityApi.current', undefined, cookie)).body).toEqual(before)
    },
  )

  it('rejects anonymous, cross-site and forged targets without changing the viewer', async () => {
    const name = 'privatepic'
    const cookie = pair((await call('IdentityApi.register', user(name))).setCookie)
    for (const mode of ['fn', 'form']) {
      const path = `/_sleek/${mode}/IdentityApi.settings`
      const data = settings(name, new Blob([PNG]))
      const anonymous = await submit(path, '', data)
      if (mode === 'fn') expect(anonymous.status).toBe(401)
      else expect(anonymous.headers.get('location')).toMatch(/^\/settings\?attempt=[a-f0-9-]{36}$/)
      expect((await submit(path, cookie, data, 'https://other.test')).status).toBe(403)
      data.set('userId', '2')
      const forged = await submit(path, cookie, data)
      if (mode === 'fn') expect(forged.status).toBe(400)
      else expect(forged.headers.get('location')).toMatch(/^\/settings\?attempt=[a-f0-9-]{36}$/)
    }
    expect((await call('IdentityApi.current', undefined, cookie)).body.value.image).toBeNull()
  })

  it('charges failed and successful selections across all three paths, not bio edits', async () => {
    const name = 'mixedpic'
    const cookie = pair((await call('IdentityApi.register', user(name))).setCookie)
    const rpc = '/_sleek/fn/IdentityApi.settings'
    const native = '/_sleek/form/IdentityApi.settings'
    for (let i = 0; i < 10; i++) {
      expect((await submit(rpc, cookie, settings(name))).status).toBe(200)
      const file = new Blob([i ? PNG : 'text'])
      const response =
        i % 3 === 0 ? await post(file, cookie) : await submit(i % 3 === 1 ? rpc : native, cookie, settings(name, file))
      expect(response.status).toBe(i === 0 ? 422 : i % 3 === 2 ? 303 : 200)
    }
    const file = new Blob([PNG])
    for (const response of [await post(file, cookie), await submit(rpc, cookie, settings(name, file))]) {
      expect(response.status).toBe(429)
      expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0)
    }
    expect((await submit(native, cookie, settings(name, file))).headers.get('location')).toMatch(
      /^\/settings\?attempt=[a-f0-9-]{36}$/,
    )
    const other = pair((await call('IdentityApi.register', user('freshpic'))).setCookie)
    expect((await post(file, other)).status).toBe(200)
  })

  it('one viewer uploads at most 10 pictures an hour', async () => {
    const cookie = pair((await call('IdentityApi.register', user('many'))).setCookie)
    const statuses = []
    for (let i = 0; i < 11; i++) statuses.push((await post(new Blob([PNG]), cookie)).status)
    expect(statuses).toEqual([...Array(10).fill(200), 429])
  })

  it("saving a new picture deletes the replaced upload, never another user's picture", async () => {
    const [mine, theirs] = [
      pair((await call('IdentityApi.register', user('swap'))).setCookie),
      pair((await call('IdentityApi.register', user('kept'))).setCookie),
    ]
    const upload = async (cookie: string) =>
      ((await (await post(new Blob([PNG]), cookie)).json()) as { url: string }).url
    const status = async (url: string) => (await app.fetch(new Request(`${ORIGIN}${url}`))).status
    const [first, second, other] = [await upload(mine), await upload(mine), await upload(theirs)]
    await call('IdentityApi.update', { image: first }, mine)
    await call('IdentityApi.update', { image: second }, mine)
    await call('IdentityApi.update', { image: other }, mine) // their picture, then replaced: still theirs
    await call('IdentityApi.update', { image: null }, mine)
    expect([await status(first), await status(second), await status(other)]).toEqual([404, 404, 200])
  })

  it('a picture is served resized for ?w=, and pages ask for its 1x and 2x sizes', async () => {
    // A 120 px square PNG.
    const photo = Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAIAAAC2BqGFAAAACXBIWXMAAAPoAAAD6AG1e1JrAAABlElEQVR4nO3UUQ1CARTD0Cf0CEUeBviF3ZAmU9B0fbw034fwRNlPVAu0QPunt2W0QJtrmNHm4EqHm6vRAm2uYUabgysdbq5GC7S5hhltDq50uLkaLdDmGma0ObjS4eZqtECba5jR5uBKh5ur0QJtrmFGm4MrHW6uRgu0uYYZbQ6udLi5Gi3Q5hpmtDm40uHmarRAm2uY0ebgSoebq9ECba5hRpuDKx1urkYLtLmGGW0OrnS4uRot0OYaZrQ5uNLh5mq0QJtrmNHm4EqHm6vRAm2uYUabgysdbq5GC7S5hhltDq50uLkaLdDmGma0ObjS4eZqtECba5jR5uBKh5ur0QJtrmFGm4MrHW6uRgu0uYYZbQ6udLi5Gi3Q5hpmtDm40uHmarRAm2uY0ebgSoebq9ECba5hRpuDKx1urkYLtLmGGW0OrnS4uRot0OYaZrQ5uNLh5mq0QJtrmNHm4EqHm6vRAm2uYUabgysdbq5GC7S5hhltDq50uLkaLdDmGma0ObjS4eZqtECba5jR5uBKhznTj3sDrqHgsXo8YtYAAAAASUVORK5CYII=',
      ),
      (c) => c.charCodeAt(0),
    )
    const cookie = pair((await call('IdentityApi.register', user('sized'))).setCookie)
    const { url } = (await (await post(new Blob([photo]), cookie)).json()) as { url: string }
    await call('IdentityApi.update', { image: url }, cookie)
    const small = await app.fetch(new Request(`${ORIGIN}${url}?w=100`))
    const bytes = new Uint8Array(await small.arrayBuffer())
    // A lossy WebP's VP8 frame holds its width in 14 bits at byte 26; 100 rounds up to 128, and a picture is never enlarged.
    const width = (bytes[26]! | (bytes[27]! << 8)) & 0x3fff
    expect([small.headers.get('content-type'), new TextDecoder().decode(bytes.slice(8, 12)), width]).toEqual([
      'image/webp',
      'WEBP',
      120,
    ])
    const page = await (
      await app.fetch(new Request(`${ORIGIN}/profile/sized`, { headers: { accept: 'text/html' } }))
    ).text()
    expect(page).toContain(`srcset="${url}?w=100 1x, ${url}?w=200 2x" loading="lazy"`)
  })

  it('refuses a signed-out, non-image, oversized or cross-site upload', async () => {
    const cookie = pair((await call('IdentityApi.register', user('pic2'))).setCookie)
    expect((await post(new Blob([PNG]))).status).toBe(401)
    const script = await post(new Blob(['<svg onload=alert(1)>'], { type: 'image/png' }), cookie)
    expect([script.status, await script.json()]).toEqual([
      422,
      { reason: 'wrong-type', errors: { image: ['must be a PNG, JPEG, GIF or WebP image'] } },
    ])
    const large = await post(new Blob([PNG, new Uint8Array(1024 * 1024)]), cookie)
    expect([large.status, await large.json()]).toEqual([
      422,
      { reason: 'file-limit', errors: { image: ['must be at most 1 MB'] } },
    ])
    const body = new FormData()
    body.set('image', new Blob([PNG]), 'me.png')
    const crossSite = await app.fetch(
      new Request(`${ORIGIN}/uploads`, { method: 'POST', headers: { origin: 'https://evil.test', cookie }, body }),
    )
    expect(crossSite.status).toBe(403)
  })
})

describe('live bell', () => {
  it('delivers locally to Ben alone and restores his count on reconnect without a broker', async () => {
    const ada = pair((await call('IdentityApi.register', user('localada'))).setCookie)
    const ben = pair((await call('IdentityApi.register', user('localben'))).setCookie)
    const open = async (cookie: string) =>
      bellFrames(await app.fetch(new Request(`${ORIGIN}/live/notifications`, { headers: { cookie } })))
    const other = await open(ada)
    let adaFrame: Promise<string>
    try {
      const recipient = await open(ben)
      try {
        for (const stream of [other, recipient]) {
          expect(await stream.next()).toBe(': open')
          expect(await stream.next()).toBe('data: 0')
        }
        // Keep a read pending until cancellation, rather than sleeping to check for a stray frame.
        adaFrame = other.next().catch((error: Error) => error.message)
        await call('IdentityApi.follow', { username: 'localben' }, ada)
        expect(await recipient.next()).toBe('data: 1')
      } finally {
        await recipient.close()
      }
      const reconnect = await open(ben)
      try {
        expect(await reconnect.next()).toBe(': open')
        expect(await reconnect.next()).toBe('data: 1')
        await call('NotificationsApi.markAllRead', undefined, ben)
        expect(await reconnect.next()).toBe('data: 0')
      } finally {
        await reconnect.close()
      }
      expect(broker).not.toHaveBeenCalled()
    } finally {
      await other.close()
    }
    expect(await adaFrame).toBe('Bell stream ended')
  })

  it('uses local delivery even with a Postgres inbox URL and no broker URL', async () => {
    const { default: realtime } = await import('../modules/shared/services/realtime.layer')
    const messages = await Effect.gen(function* () {
      const service = yield* Realtime
      const stream = yield* service.subscribe('notifications:1')
      yield* service.publish('notifications:2', 9)
      yield* service.publish('notifications:1', 1)
      return yield* Stream.runCollect(Stream.take(stream, 1))
    }).pipe(
      Effect.scoped,
      Effect.provide(realtime),
      Effect.provideService(
        ConfigProvider.ConfigProvider,
        ConfigProvider.fromUnknown({ CONDUIT_DB: 'postgres://inbox.invalid/db' }),
      ),
      Effect.runPromise,
    )
    expect(messages).toEqual(['1'])
    expect(broker).not.toHaveBeenCalled()
  })

  it('rejects an explicit invalid broker URL without exposing credentials', async ({ onTestFinished }) => {
    onTestFinished(() => {
      broker.mockClear()
    })
    const { default: realtime } = await import('../modules/shared/services/realtime.layer')
    const settings = ConfigProvider.fromUnknown({
      CONDUIT_REALTIME_POSTGRES_URL: 'https://user:private-token@broker.invalid/db',
    })
    const result = await Effect.provide(Realtime, realtime).pipe(
      Effect.provideService(ConfigProvider.ConfigProvider, settings),
      Effect.result,
      Effect.runPromise,
    )
    if (Result.isSuccess(result)) throw new Error('Invalid broker settings selected a working driver')
    expect(result.failure).toBeInstanceOf(Config.ConfigError)
    expect(`${result.failure} ${JSON.stringify(result.failure)}`).not.toMatch(/private-token|broker\.invalid/)
  })

  it('parses split and combined events and skips heartbeat comments', async () => {
    const frames = bellFrames(
      new Response(
        new ReadableStream({
          start(controller) {
            for (const part of [': open\n', '\ndata: 1', '2\n\n: ping\n\ndata: 0\n\n'])
              controller.enqueue(new TextEncoder().encode(part))
            controller.close()
          },
        }),
      ),
    )
    try {
      expect(await frames.next()).toBe(': open')
      expect(await frames.next()).toBe('data: 12')
      expect(await frames.next()).toBe('data: 0')
    } finally {
      await frames.close()
    }
  })
  it('the browser receives a new unread count over HTTP while the stream is still open', async () => {
    const middleware = devMiddleware(
      async () => app,
      async () => '',
      isControllerPath,
    )
    const http = createServer((req, res) => middleware(req, res, () => res.writeHead(404).end()))
    await new Promise<void>((resolve) => http.listen(0, resolve))
    try {
      const url = `http://localhost:${(http.address() as AddressInfo).port}/live/notifications`
      const ann = pair((await call('IdentityApi.register', user('live1'))).setCookie)
      const bob = pair((await call('IdentityApi.register', user('live2'))).setCookie)
      const denied = async (cookie = '') => {
        const response = await fetch(url, { headers: { cookie } })
        expect([response.status, await response.text()]).toEqual([401, ''])
      }
      await denied()
      await denied(`${SESSION}=bad.token.here`)
      const response = await fetch(url, { headers: { cookie: ann } })
      expect(response.headers.get('content-type')).toBe('text/event-stream; charset=utf-8')
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(response.headers.get('x-accel-buffering')).toBe('no')
      const { next, close } = bellFrames(response)
      try {
        expect(await next()).toBe(': open')
        expect(await next()).toBe('data: 0')
        await call('IdentityApi.follow', { username: 'live1' }, bob)
        expect(await next()).toBe('data: 1')
        const claims = JSON.parse(Buffer.from(ann.split('.')[1]!, 'base64url').toString())
        const target = claims.sub.split('.')[0]
        const checkOpen = async (cookie: string, count: number) => {
          const frames = bellFrames(
            await fetch(`${url}?recipient=${target}&username=live1&channel=notifications:${target}`, {
              headers: { cookie },
            }),
          )
          try {
            expect(await frames.next()).toBe(': open')
            expect(await frames.next()).toBe(`data: ${count}`)
          } finally {
            await frames.close()
          }
        }
        await checkOpen(ann, 1)
        await checkOpen(bob, 0)
        vi.useFakeTimers({ toFake: ['Date'] })
        try {
          vi.setSystemTime(Date.now() + 31 * 86400000)
          await denied(ann)
        } finally {
          vi.useRealTimers()
        }
        await call('NotificationsApi.markAllRead', undefined, ann)
        expect(await next()).toBe('data: 0')
      } finally {
        await close()
      }
    } finally {
      http.closeAllConnections()
      http.close()
    }
  })
})

describe('OpenAPI', () => {
  it('the REST API documents itself from its Controllers, as JSON and as a page', async () => {
    const response = await app.fetch(new Request(`${ORIGIN}/api/openapi.json`))
    const doc = (await response.json()) as {
      openapi: string
      paths: Record<string, Record<string, any>>
      components: { schemas: object }
    }
    expect([response.status, doc.openapi]).toEqual([200, '3.1.0'])
    expect(Object.keys(doc.paths)).toEqual(expect.arrayContaining(['/api/articles/{slug}', '/api/users/login']))
    expect(Object.keys(doc.paths).some((p) => !p.startsWith('/api/'))).toBe(false)
    expect(Object.keys(doc.paths['/api/articles/{slug}']!)).toEqual(['get', 'put', 'patch', 'delete'])
    const login = doc.paths['/api/users/login']!.post
    expect(login.requestBody.content['application/json'].schema.required).toEqual(['user'])
    expect(login.responses['200'].content['application/json'].schema).toMatchObject({ required: ['user'] })
    const page = await app.fetch(new Request(`${ORIGIN}/api/docs`))
    expect(page.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(await page.text()).toContain('<code>POST /api/users/login</code>')
  })
})
